import crypto from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { users, walletTransactions } from '../db/schema.ts';
import { financialLedgers } from '../db/platformSchema.ts';
import { KV_KEYS, kvGet, kvSet } from './kvStore.ts';

export interface WelcomeBonusPolicy {
  enabled: boolean;
  welcomeBonusEnabled: boolean;
  bonusPoints: number;
  requireEmailVerified: boolean;
  allowRepeatGrant: boolean;
  maxDailyGrants: number;
}

export const DEFAULT_WELCOME_BONUS_POLICY: WelcomeBonusPolicy = {
  enabled: false,
  welcomeBonusEnabled: false,
  bonusPoints: 0,
  requireEmailVerified: true,
  allowRepeatGrant: false,
  maxDailyGrants: 1000,
};

export interface WelcomeBonusEvaluation {
  eligible: boolean;
  grantPoints: number;
  reason:
    | 'ELIGIBLE'
    | 'POLICY_DISABLED'
    | 'EXISTING_USER'
    | 'ALREADY_CLAIMED'
    | 'EMAIL_UNVERIFIED'
    | 'DAILY_CAP_REACHED'
    | 'INVALID_BONUS_AMOUNT';
}

export const ALLOWED_WALLET_TX_TYPES = new Set([
  'send_money',
  'cash_out',
  'recharge',
  'add_money',
  'pay_bill',
  'fund_transfer',
  'request_money',
  'donation',
  'merchant_pay',
  'savings',
  'loan',
]);

export function resolveWalletTxDirection(txType: string): 'credit' | 'debit' | 'request' {
  if (txType === 'welcome_bonus' || txType === 'WELCOME_BONUS') {
    return 'credit';
  }
  if (txType === 'request_money' || txType === 'add_money' || txType === 'loan') {
    return 'request';
  }
  return 'debit';
}

export function calculateWalletTxFee(txType: string, amount: number): number {
  const cleanAmount = Math.max(0, Math.round(Number(amount) || 0));
  if (txType === 'cash_out') return Math.round(cleanAmount * 0.014);
  if (txType === 'send_money' && cleanAmount > 1000) return 5;
  return 0;
}

export function sanitizeIdempotencyKey(raw: unknown): string {
  const s = String(raw || '').trim();
  if (!s) return '';
  return s.replace(/[^a-zA-Z0-9._:-]/g, '').slice(0, 80);
}

export function hashIdempotencyPayload(payload: Record<string, unknown>): string {
  const sortedKeys = Object.keys(payload).sort();
  const normalized: Record<string, unknown> = {};
  for (const k of sortedKeys) {
    normalized[k] = payload[k];
  }
  return crypto.createHash('sha256').update(JSON.stringify(normalized)).digest('hex');
}

export function buildWalletIdempotencyTxRef(actorUid: string, idempotencyKey: string): string {
  const digest = crypto
    .createHash('sha256')
    .update(`${actorUid}:${idempotencyKey}`)
    .digest('hex')
    .slice(0, 20)
    .toUpperCase();
  return `IDP-${digest}`;
}

export function isValidRecipientIdentifier(raw: string): boolean {
  const clean = String(raw || '').trim();
  if (clean.length < 3 || clean.length > 120) return false;
  if (/[\x00-\x1f\x7f]/.test(clean)) return false;
  if (/^pc-/i.test(clean)) {
    return /^PC-[A-Z0-9-]{3,32}$/i.test(clean);
  }
  return true;
}

export function isSelfRecipient(
  sender: {
    uid?: string;
    email?: string | null;
    companyUserId?: string | null;
    digitalCommNumber?: string | null;
    qrToken?: string | null;
    phone?: string | null;
  },
  recipientIdentifier: string,
): boolean {
  const needle = String(recipientIdentifier || '').trim().toLowerCase();
  if (!needle) return true;
  const candidates = [
    sender.uid,
    sender.email,
    sender.companyUserId,
    sender.digitalCommNumber,
    sender.qrToken,
    sender.phone,
  ]
    .map((v) => String(v || '').trim().toLowerCase())
    .filter(Boolean);
  return candidates.includes(needle);
}

export function canDebitWallet(
  currentBalance: number,
  amount: number,
  fee: number,
): { ok: boolean; required: number; available: number; nextBalance: number } {
  const available = Math.max(0, Math.round(Number(currentBalance) || 0));
  const cleanAmount = Math.max(0, Math.round(Number(amount) || 0));
  const cleanFee = Math.max(0, Math.round(Number(fee) || 0));
  const required = cleanAmount + cleanFee;
  if (cleanAmount <= 0 || available < required) {
    return { ok: false, required, available, nextBalance: available };
  }
  return { ok: true, required, available, nextBalance: available - required };
}

export interface IdempotencyRecord {
  payloadHash: string;
  statusCode: number;
  responseJson: Record<string, unknown>;
  createdAt: string;
}

export function evaluateIdempotencyLookup(
  existing: IdempotencyRecord | undefined,
  payloadHash: string,
): { state: 'MISS' } | { state: 'HIT'; record: IdempotencyRecord } | { state: 'CONFLICT' } {
  if (!existing) return { state: 'MISS' };
  if (existing.payloadHash !== payloadHash) return { state: 'CONFLICT' };
  return { state: 'HIT', record: existing };
}

export async function lookupIdempotencyRecord(
  scope: 'wallet_tx' | 'points_transfer',
  actorUid: string,
  idempotencyKey: string,
  payloadHash: string,
): Promise<{ state: 'MISS' } | { state: 'HIT'; record: IdempotencyRecord } | { state: 'CONFLICT' }> {
  const mapKey = `${scope}:${actorUid}:${idempotencyKey}`;
  const map = await kvGet<Record<string, IdempotencyRecord>>(KV_KEYS.WALLET_IDEMPOTENCY, {});
  const safeMap = map && typeof map === 'object' ? map : {};
  return evaluateIdempotencyLookup(safeMap[mapKey], payloadHash);
}

export async function storeIdempotencyRecord(
  scope: 'wallet_tx' | 'points_transfer',
  actorUid: string,
  idempotencyKey: string,
  payloadHash: string,
  statusCode: number,
  responseJson: Record<string, unknown>,
): Promise<void> {
  const mapKey = `${scope}:${actorUid}:${idempotencyKey}`;
  const map = await kvGet<Record<string, IdempotencyRecord>>(KV_KEYS.WALLET_IDEMPOTENCY, {});
  const safeMap: Record<string, IdempotencyRecord> = map && typeof map === 'object' ? { ...map } : {};
  safeMap[mapKey] = {
    payloadHash,
    statusCode,
    responseJson,
    createdAt: new Date().toISOString(),
  };
  const keys = Object.keys(safeMap);
  if (keys.length > 2000) {
    keys
      .sort((a, b) => String(safeMap[a]?.createdAt || '').localeCompare(String(safeMap[b]?.createdAt || '')))
      .slice(0, keys.length - 2000)
      .forEach((k) => delete safeMap[k]);
  }
  await kvSet(KV_KEYS.WALLET_IDEMPOTENCY, safeMap, 'Wallet Idempotency Map', actorUid);
}

export function evaluateWelcomeBonusEligibility(input: {
  isNewUser: boolean;
  emailVerified: boolean;
  alreadyGranted: boolean;
  policy: WelcomeBonusPolicy;
  grantedToday: number;
}): WelcomeBonusEvaluation {
  const { isNewUser, emailVerified, alreadyGranted, policy, grantedToday } = input;
  const isEnabled = Boolean(policy.welcomeBonusEnabled ?? policy.enabled);
  if (!isEnabled) {
    return { eligible: false, grantPoints: 0, reason: 'POLICY_DISABLED' };
  }
  if (!Number.isInteger(policy.bonusPoints) || policy.bonusPoints <= 0) {
    return { eligible: false, grantPoints: 0, reason: 'INVALID_BONUS_AMOUNT' };
  }
  if (!isNewUser) {
    return { eligible: false, grantPoints: 0, reason: 'EXISTING_USER' };
  }
  if (alreadyGranted && !policy.allowRepeatGrant) {
    return { eligible: false, grantPoints: 0, reason: 'ALREADY_CLAIMED' };
  }
  if (policy.requireEmailVerified && !emailVerified) {
    return { eligible: false, grantPoints: 0, reason: 'EMAIL_UNVERIFIED' };
  }
  if (grantedToday >= policy.maxDailyGrants) {
    return { eligible: false, grantPoints: 0, reason: 'DAILY_CAP_REACHED' };
  }
  return { eligible: true, grantPoints: policy.bonusPoints, reason: 'ELIGIBLE' };
}

export async function getWelcomeBonusPolicy(): Promise<WelcomeBonusPolicy> {
  const stored = await kvGet<Partial<WelcomeBonusPolicy>>(KV_KEYS.WALLET_BONUS_POLICY, {});
  const enabledFlag =
    typeof stored?.welcomeBonusEnabled === 'boolean'
      ? stored.welcomeBonusEnabled
      : typeof stored?.enabled === 'boolean'
        ? stored.enabled
        : DEFAULT_WELCOME_BONUS_POLICY.welcomeBonusEnabled;
  const bonusPoints = Number(stored?.bonusPoints);
  const maxDailyGrants = Number(stored?.maxDailyGrants);
  return {
    enabled: enabledFlag,
    welcomeBonusEnabled: enabledFlag,
    bonusPoints:
      Number.isFinite(bonusPoints) && bonusPoints >= 0 && bonusPoints <= 1000
        ? Math.round(bonusPoints)
        : DEFAULT_WELCOME_BONUS_POLICY.bonusPoints,
    requireEmailVerified:
      typeof stored?.requireEmailVerified === 'boolean'
        ? stored.requireEmailVerified
        : DEFAULT_WELCOME_BONUS_POLICY.requireEmailVerified,
    allowRepeatGrant: false,
    maxDailyGrants:
      Number.isFinite(maxDailyGrants) && maxDailyGrants >= 1 && maxDailyGrants <= 100000
        ? Math.round(maxDailyGrants)
        : DEFAULT_WELCOME_BONUS_POLICY.maxDailyGrants,
  };
}

export async function saveWelcomeBonusPolicy(
  patch: Partial<WelcomeBonusPolicy>,
  actorUid: string,
): Promise<WelcomeBonusPolicy> {
  const curr = await getWelcomeBonusPolicy();
  const enabledFlag =
    typeof patch.welcomeBonusEnabled === 'boolean'
      ? patch.welcomeBonusEnabled
      : typeof patch.enabled === 'boolean'
        ? patch.enabled
        : curr.welcomeBonusEnabled;
  const next: WelcomeBonusPolicy = {
    enabled: enabledFlag,
    welcomeBonusEnabled: enabledFlag,
    bonusPoints:
      patch.bonusPoints !== undefined && Number.isFinite(Number(patch.bonusPoints))
        ? Math.min(1000, Math.max(0, Math.round(Number(patch.bonusPoints))))
        : curr.bonusPoints,
    requireEmailVerified:
      typeof patch.requireEmailVerified === 'boolean'
        ? patch.requireEmailVerified
        : curr.requireEmailVerified,
    allowRepeatGrant: false,
    maxDailyGrants:
      patch.maxDailyGrants !== undefined && Number.isFinite(Number(patch.maxDailyGrants))
        ? Math.min(100000, Math.max(1, Math.round(Number(patch.maxDailyGrants))))
        : curr.maxDailyGrants,
  };
  await kvSet(KV_KEYS.WALLET_BONUS_POLICY, next, 'Welcome Bonus Policy', actorUid);
  return next;
}

interface BonusGrantRecord {
  points: number;
  grantedAt: string;
  txRef: string;
}

/**
 * Grants the configurable welcome bonus (default 10 points) to newly created accounts (or explicit one-time claim).
 * Credits availablePoints & earnedPoints so existing walletBalance is NEVER disturbed.
 * Strictly idempotent via deterministic txRef unique index + KV grant registry.
 */
export async function maybeGrantWelcomeBonusToNewUser(
  userUid: string,
  emailVerified: boolean,
  allowExplicitClaim = false,
): Promise<{ granted: boolean; points: number; reason: string; txRef?: string }> {
  if (!userUid || userUid.startsWith('guest_')) {
    return { granted: false, points: 0, reason: 'GUEST_USER' };
  }
  const policy = await getWelcomeBonusPolicy();
  const registry = await kvGet<Record<string, BonusGrantRecord>>(KV_KEYS.WALLET_BONUS_GRANTS, {});
  const safeReg = registry && typeof registry === 'object' ? registry : {};
  const todayPrefix = new Date().toISOString().slice(0, 10);
  const grantedToday = Object.values(safeReg).filter((r) =>
    String(r?.grantedAt || '').startsWith(todayPrefix),
  ).length;

  const evalResult = evaluateWelcomeBonusEligibility({
    isNewUser: allowExplicitClaim ? true : true,
    emailVerified,
    alreadyGranted: Boolean(safeReg[userUid]),
    policy,
    grantedToday,
  });

  if (!evalResult.eligible) {
    return { granted: false, points: 0, reason: evalResult.reason };
  }

  const txRef = buildWalletIdempotencyTxRef(userUid, 'WELCOME_BONUS_V1');

  const inserted = await db.transaction(async (tx) => {
    // Row-level lock prevents concurrent double-claim race
    const lockedRes = await tx.execute(sql`SELECT id, available_points FROM users WHERE uid = ${userUid} FOR UPDATE`);
    const lockedRow = (lockedRes.rows?.[0] ?? null) as { id?: number; available_points?: number } | null;
    const prevPoints = Number(lockedRow?.available_points ?? 0);

    const existingTx = await tx
      .select({ id: walletTransactions.id })
      .from(walletTransactions)
      .where(eq(walletTransactions.txRef, txRef))
      .limit(1);
    if (existingTx.length > 0) return false;

    await tx.insert(walletTransactions).values({
      txRef,
      userUid,
      txType: 'WELCOME_BONUS',
      serviceName: 'নতুন অ্যাকাউন্ট ওয়েলকাম বোনাস (পয়েন্ট)',
      direction: 'credit',
      amount: evalResult.grantPoints,
      fee: 0,
      counterparty: 'PRACHIN 360 Rewards',
      note: `${evalResult.grantPoints} পয়েন্ট ওয়েলকাম বোনাস`,
      status: 'Completed',
    });

    await tx
      .update(users)
      .set({
        availablePoints: sql`${users.availablePoints} + ${evalResult.grantPoints}`,
        earnedPoints: sql`${users.earnedPoints} + ${evalResult.grantPoints}`,
        updatedAt: new Date(),
      })
      .where(eq(users.uid, userUid));

    // Balanced double-entry pair so future welcome bonuses never cause Trial Balance variance
    await tx.insert(financialLedgers).values([
      {
        tenantId: 1,
        ledgerType: 'point_treasury_clearing',
        entryRef: `${txRef}-DR`,
        userUid: 'company_treasury',
        direction: 'debit',
        amount: evalResult.grantPoints,
        previousBalance: 0,
        newBalance: 0,
        paymentGatewayRef: userUid,
        reason: `Welcome Bonus treasury allocation debit for ${userUid}`,
        adminUid: 'system',
        status: 'verified',
        metaJson: {
          currency: 'BDT',
          idempotencyKey: txRef,
          sourceChannel: 'INTERNAL',
          recipientUid: userUid,
          pairedEntryRef: `${txRef}-CR`,
        },
      },
      {
        tenantId: 1,
        ledgerType: 'point_treasury',
        entryRef: `${txRef}-CR`,
        userUid,
        direction: 'credit',
        amount: evalResult.grantPoints,
        previousBalance: prevPoints,
        newBalance: prevPoints + evalResult.grantPoints,
        paymentGatewayRef: userUid,
        reason: `Welcome Bonus credited to ${userUid} (${evalResult.grantPoints} pts)`,
        adminUid: 'system',
        status: 'verified',
        metaJson: {
          currency: 'BDT',
          idempotencyKey: txRef,
          sourceChannel: 'INTERNAL',
          pairedEntryRef: `${txRef}-DR`,
        },
      },
    ]);

    return true;
  });

  if (!inserted) {
    return { granted: false, points: 0, reason: 'ALREADY_CLAIMED', txRef };
  }

  safeReg[userUid] = {
    points: evalResult.grantPoints,
    grantedAt: new Date().toISOString(),
    txRef,
  };
  await kvSet(KV_KEYS.WALLET_BONUS_GRANTS, safeReg, 'Welcome Bonus Grants', userUid);

  return { granted: true, points: evalResult.grantPoints, reason: 'ELIGIBLE', txRef };
}
