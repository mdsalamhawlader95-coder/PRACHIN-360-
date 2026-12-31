import { kvGet, kvSet, KV_KEYS } from './kvStore.ts';

export type TierMultiplierMode = 'alternating_4x_5x' | 'fixed_4x' | 'fixed_5x';

export interface TierTransferPolicyConfig {
  customerBaselineDailyLimit: number; // Default 250 points/day
  headOfficeMaxDailyLimit: number; // Default 500,000 points/day with office/head-office approval
  multiplierMode: TierMultiplierMode;
  mustChangePasswordTransferThreshold: number; // Default 500 points (allows small <= 500 pt activation transfers)
  updatedAt: string | null;
  updatedByUid: string;
}

export const DEFAULT_TIER_TRANSFER_POLICY: TierTransferPolicyConfig = {
  customerBaselineDailyLimit: 250,
  headOfficeMaxDailyLimit: 500000,
  multiplierMode: 'alternating_4x_5x',
  mustChangePasswordTransferThreshold: 500,
  updatedAt: null,
  updatedByUid: 'system',
};

// 9 canonical hierarchy escalation steps (0..8) with sub_tier parity:
// head_office -> company_ownership (8), divisional_depot -> division (7), dealer -> thana (5)
const TIER_MULTIPLIER_STEP: Record<string, number> = {
  customer: 0,
  marketing_team: 1,
  village: 2,
  ward: 3,
  union: 4,
  thana: 5,
  dealer: 5,
  district: 6,
  divisional_depot: 7,
  division: 7,
  head_office: 8,
  company_ownership: 8,
};

export async function getTierTransferPolicy(): Promise<TierTransferPolicyConfig> {
  const stored = await kvGet<Partial<TierTransferPolicyConfig>>(KV_KEYS.TIER_TRANSFER_POLICY, {});
  const baseline = Number(stored?.customerBaselineDailyLimit);
  const headMax = Number(stored?.headOfficeMaxDailyLimit);
  const mode = stored?.multiplierMode;
  return {
    customerBaselineDailyLimit:
      Number.isFinite(baseline) && baseline >= 10 && baseline <= 10000
        ? Math.round(baseline)
        : DEFAULT_TIER_TRANSFER_POLICY.customerBaselineDailyLimit,
    headOfficeMaxDailyLimit:
      Number.isFinite(headMax) && headMax >= 1000 && headMax <= 5000000
        ? Math.round(headMax)
        : DEFAULT_TIER_TRANSFER_POLICY.headOfficeMaxDailyLimit,
    multiplierMode:
      mode === 'fixed_4x' || mode === 'fixed_5x' || mode === 'alternating_4x_5x'
        ? mode
        : DEFAULT_TIER_TRANSFER_POLICY.multiplierMode,
    mustChangePasswordTransferThreshold: 500,
    updatedAt: typeof stored?.updatedAt === 'string' ? stored.updatedAt : null,
    updatedByUid: typeof stored?.updatedByUid === 'string' ? stored.updatedByUid : 'system',
  };
}

export async function saveTierTransferPolicy(
  patch: Partial<TierTransferPolicyConfig>,
  actorUid: string,
): Promise<TierTransferPolicyConfig> {
  const curr = await getTierTransferPolicy();
  const next: TierTransferPolicyConfig = {
    customerBaselineDailyLimit:
      patch.customerBaselineDailyLimit !== undefined && Number.isFinite(Number(patch.customerBaselineDailyLimit))
        ? Math.min(10000, Math.max(10, Math.round(Number(patch.customerBaselineDailyLimit))))
        : curr.customerBaselineDailyLimit,
    headOfficeMaxDailyLimit:
      patch.headOfficeMaxDailyLimit !== undefined && Number.isFinite(Number(patch.headOfficeMaxDailyLimit))
        ? Math.min(5000000, Math.max(1000, Math.round(Number(patch.headOfficeMaxDailyLimit))))
        : curr.headOfficeMaxDailyLimit,
    multiplierMode:
      patch.multiplierMode === 'fixed_4x' ||
      patch.multiplierMode === 'fixed_5x' ||
      patch.multiplierMode === 'alternating_4x_5x'
        ? patch.multiplierMode
        : curr.multiplierMode,
    mustChangePasswordTransferThreshold: 500,
    updatedAt: new Date().toISOString(),
    updatedByUid: actorUid,
  };
  await kvSet(KV_KEYS.TIER_TRANSFER_POLICY, next, 'Tier Daily Transfer Limit Policy', actorUid);
  return next;
}

export function computeDailyLimitForTier(
  tier: string,
  policy: TierTransferPolicyConfig = DEFAULT_TIER_TRANSFER_POLICY,
): { dailyLimit: number; step: number; appliedFactorDescription: string } {
  const normalized = String(tier || 'customer').toLowerCase();
  const step = TIER_MULTIPLIER_STEP[normalized] ?? 0;
  let limit = policy.customerBaselineDailyLimit;

  for (let s = 1; s <= step; s++) {
    const factor =
      policy.multiplierMode === 'fixed_4x'
        ? 4
        : policy.multiplierMode === 'fixed_5x'
          ? 5
          : s % 2 === 1
            ? 4
            : 5;
    limit *= factor;
  }

  // Head Office / Ownership cap
  const capped = normalized === 'head_office' || normalized === 'company_ownership' ? Math.max(limit, 20000000) : limit;
  return {
    dailyLimit: Math.round(capped),
    step,
    appliedFactorDescription:
      step === 0
        ? `Customer baseline (${policy.customerBaselineDailyLimit}/day; max ${policy.headOfficeMaxDailyLimit.toLocaleString('en-US')} with Head Office approval)`
        : `${policy.multiplierMode} step ${step} -> ${Math.round(capped).toLocaleString('en-US')}/day`,
  };
}

export function evaluateDailyTransferLimit(input: {
  senderTier: string;
  todayTransferredPoints: number;
  amount: number;
  isCallerRootOwner: boolean;
  headOfficeApproved?: boolean;
  policy: TierTransferPolicyConfig;
}): {
  allowed: boolean;
  dailyLimit: number;
  remainingToday: number;
  headOfficeOverrideUsed: boolean;
  error?: string;
} {
  const { dailyLimit } = computeDailyLimitForTier(input.senderTier, input.policy);
  const projectedTotal = Math.max(0, input.todayTransferredPoints) + input.amount;

  if (projectedTotal <= dailyLimit) {
    return {
      allowed: true,
      dailyLimit,
      remainingToday: Math.max(0, dailyLimit - projectedTotal),
      headOfficeOverrideUsed: false,
    };
  }

  // Office / Head Office approved expansion up to 500,000 for customer / capped tiers
  if (
    input.isCallerRootOwner &&
    input.headOfficeApproved &&
    projectedTotal <= Math.max(dailyLimit, input.policy.headOfficeMaxDailyLimit)
  ) {
    return {
      allowed: true,
      dailyLimit: Math.max(dailyLimit, input.policy.headOfficeMaxDailyLimit),
      remainingToday: Math.max(0, Math.max(dailyLimit, input.policy.headOfficeMaxDailyLimit) - projectedTotal),
      headOfficeOverrideUsed: true,
    };
  }

  return {
    allowed: false,
    dailyLimit,
    remainingToday: Math.max(0, dailyLimit - input.todayTransferredPoints),
    headOfficeOverrideUsed: false,
    error: `দৈনিক স্তর-ভিত্তিক ট্রান্সফার সীমা অতিক্রম করেছে (${input.senderTier} সীমা: ${dailyLimit.toLocaleString('en-US')} পয়েন্ট/দিন, আজ ব্যবহৃত: ${input.todayTransferredPoints.toLocaleString('en-US')} পয়েন্ট)। কাস্টমার সর্বোচ্চ ${input.policy.headOfficeMaxDailyLimit.toLocaleString('en-US')} পয়েন্টের জন্য হেড অফিস অনুমোদন প্রয়োজন।`,
  };
}
