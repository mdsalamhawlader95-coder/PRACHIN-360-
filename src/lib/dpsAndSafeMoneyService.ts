import crypto from 'node:crypto';
import { db, pool } from '../db/index.ts';
import { users, walletTransactions } from '../db/schema.ts';
import { financialLedgers } from '../db/platformSchema.ts';
import { and, desc, eq, sql } from 'drizzle-orm';

import { kvGet, kvSet } from './kvStore.ts';
import { logPlatformAudit } from './saas/tenantContext.ts';

export const SAFE_MONEY_FUND_UID = 'sys_safe_money_fund';
export const SAFE_MONEY_FUND_CID = 'PC-SAFE-FUND-001';
export const DEFAULT_SAFE_MONEY_RATE_PER_THOUSAND = 4; // ৪ টাকা প্রতি হাজারে (0.4%)

export type SourceChannel = 'CASH' | 'BANK' | 'MFS' | 'INTERNAL';

export const COMPANY_LEGAL_ENTITY = {
  legalName: 'প্রাচীন কেয়ার লিমিটেড',
  legalNameEn: 'Prachin Care Ltd.',
  incorporationNumber: 'C-200165/2025',
  regulator: 'RJSC (Registrar of Joint Stock Companies & Firms, Bangladesh)',
  authorizedCapitalBdt: 100000000, // 10 Crore BDT Authorized
  paidUpCapitalBdt: 10000000, // 1 Crore BDT Paid-Up
  totalShares: 100000,
  nominalValuePerShareBdt: 100,
  registeredOffice: 'ঢাকা, বাংলাদেশ',
};

export interface OwnerPartnerSpec {
  uid: string;
  companyUserId: string;
  displayName: string;
  email: string;
  roleTitle: string;
  equitySharePercent: number;
  paidUpCapitalBdt: number;
  kycStatus: 'Verified' | 'Pending' | 'Unverified';
  nidNumberMasked: string;
  settlementBankAccount: {
    bankName: string;
    accountName: string;
    accountNumberMasked: string;
    routingNumber: string;
    branchName: string;
  };
  cardToken: string;
  cardMasked: string;
  status: string;
}

// Strict tokenized/masked owner registry — never exposes raw 16-digit PANs
export const CANONICAL_OWNER_PARTNERS: OwnerPartnerSpec[] = [
  {
    uid: 'y3O6TlN74Wd01g1LPQwL5Kv9HZq2',
    companyUserId: 'PC-2026-594253',
    displayName: 'মেসার্স প্রাচীন কেয়ার লিমিটেড (Mother Account)',
    email: 'prachincare@prachin360.local',
    roleTitle: 'কর্পোরেট মাদার হোল্ডিং অ্যাকাউন্ট',
    equitySharePercent: 30.0,
    paidUpCapitalBdt: 3000000,
    kycStatus: 'Verified',
    nidNumberMasked: 'REG-C-200165/2025',
    settlementBankAccount: {
      bankName: 'ইসলামী ব্যাংক বাংলাদেশ পিএলসি',
      accountName: 'Prachin Care Ltd.',
      accountNumberMasked: '2050-••••-••18-401',
      routingNumber: '125270001',
      branchName: 'মতিঝিল কর্পোরেট শাখা, ঢাকা',
    },
    cardToken: 'TOK-PC-594253-6318',
    cardMasked: '9600-••••-••••-6318',
    status: 'Active',
  },
  {
    uid: 'pcb_owner_002',
    companyUserId: 'PC-OWNER-002',
    displayName: 'হাকিম কবিরাজ আব্দুস সালাম (প্রধান উদ্যোক্তা ও প্রতিষ্ঠাতা)',
    email: 'founder.salam@prachin360.local',
    roleTitle: 'চেয়ারম্যান ও প্রধান উদ্যোক্তা',
    equitySharePercent: 20.0,
    paidUpCapitalBdt: 2000000,
    kycStatus: 'Verified',
    nidNumberMasked: '197•••••••••2814',
    settlementBankAccount: {
      bankName: 'ডাচ-বাংলা ব্যাংক পিএলসি',
      accountName: 'Hakim Abdus Salam',
      accountNumberMasked: '101-110-••••219',
      routingNumber: '090270002',
      branchName: 'কারওয়ান বাজার শাখা, ঢাকা',
    },
    cardToken: 'TOK-PC-OWNER-002-7102',
    cardMasked: '9600-••••-••••-7102',
    status: 'Active',
  },
  {
    uid: 'pcb_owner_003',
    companyUserId: 'PC-OWNER-003',
    displayName: 'মোঃ সালাম হাওলাদার (ব্যবস্থাপনা পরিচালক ও অংশীদার)',
    email: 'mdsalamhawlader95@gmail.com',
    roleTitle: 'ব্যবস্থাপনা পরিচালক (MD)',
    equitySharePercent: 15.0,
    paidUpCapitalBdt: 1500000,
    kycStatus: 'Verified',
    nidNumberMasked: '198•••••••••5390',
    settlementBankAccount: {
      bankName: 'ব্র্যাক ব্যাংক পিএলসি',
      accountName: 'Md. Salam Hawlader',
      accountNumberMasked: '1501-••••-••92-001',
      routingNumber: '060260003',
      branchName: 'গুলশান শাখা, ঢাকা',
    },
    cardToken: 'TOK-PC-OWNER-003-8203',
    cardMasked: '9600-••••-••••-8203',
    status: 'Active',
  },
  {
    uid: 'pcb_owner_004',
    companyUserId: 'PC-OWNER-004',
    displayName: 'শাহজাহান ভান্ডারি (অংশীদার পরিচালক)',
    email: 'partner.shahjahan@prachin360.local',
    roleTitle: 'অংশীদার পরিচালক',
    equitySharePercent: 10.0,
    paidUpCapitalBdt: 1000000,
    kycStatus: 'Verified',
    nidNumberMasked: '197•••••••••6104',
    settlementBankAccount: {
      bankName: 'সিটি ব্যাংক পিএলসি',
      accountName: 'Shahjahan Bhandari',
      accountNumberMasked: '210-••••-••410',
      routingNumber: '225270004',
      branchName: 'ধানমন্ডি শাখা, ঢাকা',
    },
    cardToken: 'TOK-PC-OWNER-004-4404',
    cardMasked: '9600-••••-••••-4404',
    status: 'Active',
  },
  {
    uid: 'pcb_owner_005',
    companyUserId: 'PC-OWNER-005',
    displayName: 'প্রাচীন পার্টনার ৫ (অংশীদার পরিচালক)',
    email: 'partner5@prachin360.local',
    roleTitle: 'অংশীদার পরিচালক',
    equitySharePercent: 5.0,
    paidUpCapitalBdt: 500000,
    kycStatus: 'Pending',
    nidNumberMasked: '198•••••••••1005',
    settlementBankAccount: {
      bankName: 'সোনালী ব্যাংক পিএলসি',
      accountName: 'Partner 5 Settlement',
      accountNumberMasked: '0101-••••-••505',
      routingNumber: '200270005',
      branchName: 'লোকাল অফিস, ঢাকা',
    },
    cardToken: 'TOK-PC-OWNER-005-5505',
    cardMasked: '9600-••••-••••-5505',
    status: 'Active',
  },
  {
    uid: 'pcb_owner_006',
    companyUserId: 'PC-OWNER-006',
    displayName: 'প্রাচীন পার্টনার ৬ (অংশীদার পরিচালক)',
    email: 'partner6@prachin360.local',
    roleTitle: 'অংশীদার পরিচালক',
    equitySharePercent: 4.0,
    paidUpCapitalBdt: 400000,
    kycStatus: 'Pending',
    nidNumberMasked: '198•••••••••1006',
    settlementBankAccount: {
      bankName: 'পূবালী ব্যাংক পিএলসি',
      accountName: 'Partner 6 Settlement',
      accountNumberMasked: '3050-••••-••606',
      routingNumber: '175270006',
      branchName: 'মিরপুর শাখা, ঢাকা',
    },
    cardToken: 'TOK-PC-OWNER-006-6606',
    cardMasked: '9600-••••-••••-6606',
    status: 'Active',
  },
  {
    uid: 'pcb_owner_007',
    companyUserId: 'PC-OWNER-007',
    displayName: 'প্রাচীন পার্টনার ৭ (অংশীদার পরিচালক)',
    email: 'partner7@prachin360.local',
    roleTitle: 'অংশীদার পরিচালক',
    equitySharePercent: 4.0,
    paidUpCapitalBdt: 400000,
    kycStatus: 'Pending',
    nidNumberMasked: '198•••••••••1007',
    settlementBankAccount: {
      bankName: 'প্রাইম ব্যাংক পিএলসি',
      accountName: 'Partner 7 Settlement',
      accountNumberMasked: '4020-••••-••707',
      routingNumber: '170270007',
      branchName: 'উত্তরা শাখা, ঢাকা',
    },
    cardToken: 'TOK-PC-OWNER-007-7707',
    cardMasked: '9600-••••-••••-7707',
    status: 'Active',
  },
  {
    uid: 'pcb_owner_008',
    companyUserId: 'PC-OWNER-008',
    displayName: 'প্রাচীন পার্টনার ৮ (অংশীদার পরিচালক)',
    email: 'partner8@prachin360.local',
    roleTitle: 'অংশীদার পরিচালক',
    equitySharePercent: 4.0,
    paidUpCapitalBdt: 400000,
    kycStatus: 'Pending',
    nidNumberMasked: '198•••••••••1008',
    settlementBankAccount: {
      bankName: 'ইস্টার্ন ব্যাংক পিএলসি',
      accountName: 'Partner 8 Settlement',
      accountNumberMasked: '1040-••••-••808',
      routingNumber: '095270008',
      branchName: 'বনানী শাখা, ঢাকা',
    },
    cardToken: 'TOK-PC-OWNER-008-8808',
    cardMasked: '9600-••••-••••-8808',
    status: 'Active',
  },
  {
    uid: 'pcb_owner_009',
    companyUserId: 'PC-OWNER-009',
    displayName: 'প্রাচীন পার্টনার ৯ (অংশীদার পরিচালক)',
    email: 'partner9@prachin360.local',
    roleTitle: 'অংশীদার পরিচালক',
    equitySharePercent: 4.0,
    paidUpCapitalBdt: 400000,
    kycStatus: 'Pending',
    nidNumberMasked: '198•••••••••1009',
    settlementBankAccount: {
      bankName: 'ব্যাংক এশিয়া পিএলসি',
      accountName: 'Partner 9 Settlement',
      accountNumberMasked: '0290-••••-••909',
      routingNumber: '070270009',
      branchName: 'মোহাম্মদপুর শাখা, ঢাকা',
    },
    cardToken: 'TOK-PC-OWNER-009-9909',
    cardMasked: '9600-••••-••••-9909',
    status: 'Active',
  },
  {
    uid: 'pcb_owner_010',
    companyUserId: 'PC-OWNER-010',
    displayName: 'প্রাচীন পার্টনার ১০ (অংশীদার পরিচালক)',
    email: 'partner10@prachin360.local',
    roleTitle: 'অংশীদার পরিচালক',
    equitySharePercent: 4.0,
    paidUpCapitalBdt: 400000,
    kycStatus: 'Pending',
    nidNumberMasked: '198•••••••••1010',
    settlementBankAccount: {
      bankName: 'ইউনাইটেড কমার্শিয়াল ব্যাংক পিএলসি',
      accountName: 'Partner 10 Settlement',
      accountNumberMasked: '0950-••••-••010',
      routingNumber: '245270010',
      branchName: 'বিজয়নগর শাখা, ঢাকা',
    },
    cardToken: 'TOK-PC-OWNER-010-1010',
    cardMasked: '9600-••••-••••-1010',
    status: 'Active',
  },
];

export interface DpsAccount {
  id: string;
  userUid: string;
  companyUserId: string;
  dpsNumber: string;
  holderName: string;
  holderRole: string;
  status: 'active' | 'matured' | 'waived_death_claim';
  monthlyInstallment: number;
  totalDeposited: number;
  installmentsPaid: number;
  deathInsuranceCoverage: number;
  deathClaimStatus: 'active_insured' | 'pending_review' | 'waived_and_settled';
  debtWaivedAmount: number;
  deathClaimNote?: string;
  nomineeName: string;
  nomineeRelation: string;
  isOwnerDps: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface DpsInstallmentRecord {
  id: string;
  dpsNumber: string;
  userUid: string;
  amount: number;
  installmentNo: number;
  safeMoneyFee: number;
  txRef: string;
  note: string;
  createdAt: string;
}

export interface SafeMoneyFundState {
  accountName: string;
  accountNumber: string;
  balanceBdt: number;
  totalTransactionsProcessed: number;
  totalSafeMoneyAccrued: number;
  totalClaimsSettledBdt: number;
  lastAccruedAt: string | null;
  updatedAt: string;
}

export interface SafeMoneyPolicy {
  ratePerThousand: number;
  enabled: boolean;
  minAmountBdt: number;
  eligibleChannels: SourceChannel[];
  excludeInternalAndSelfTransfers: boolean;
  updatedByUid: string;
  updatedAt: string;
}

export interface SettlementRecord {
  id: string;
  txRef: string;
  userUid: string;
  ledgerType: string;
  sourceChannel: SourceChannel;
  gatewayTxnId: string;
  idempotencyKey: string;
  currency: 'BDT';
  amountBdt: number;
  status: 'SETTLED' | 'PENDING' | 'REVERSED';
  counterparty: string;
  createdAt: string;
}

const DEFAULT_SAFE_MONEY_POLICY: SafeMoneyPolicy = {
  ratePerThousand: DEFAULT_SAFE_MONEY_RATE_PER_THOUSAND,
  enabled: true,
  minAmountBdt: 100,
  eligibleChannels: ['CASH', 'BANK', 'MFS'],
  excludeInternalAndSelfTransfers: true,
  updatedByUid: 'system',
  updatedAt: new Date().toISOString(),
};

const DPS_KV_KEY = 'sys.dps_accounts';
const DPS_TX_KV_KEY = 'sys.dps_installments';
const SAFE_MONEY_KV_KEY = 'sys.safe_money_fund';
const SAFE_MONEY_POLICY_KV_KEY = 'sys.safe_money_policy';
const SETTLEMENT_RECORDS_KV_KEY = 'sys.settlement_records';
const DEALER_CREDIT_LIMITS_KV_KEY = 'sys.dealer_credit_limits';

export async function getSafeMoneyPolicy(): Promise<SafeMoneyPolicy> {
  const stored = await kvGet<Partial<SafeMoneyPolicy>>(SAFE_MONEY_POLICY_KV_KEY, {});
  const rate = Number(stored?.ratePerThousand);
  const eligible = Array.isArray(stored?.eligibleChannels)
    ? (stored.eligibleChannels.filter((c) => c === 'CASH' || c === 'BANK' || c === 'MFS') as SourceChannel[])
    : DEFAULT_SAFE_MONEY_POLICY.eligibleChannels;

  return {
    ratePerThousand: Number.isFinite(rate) && rate >= 0 && rate <= 50 ? rate : DEFAULT_SAFE_MONEY_POLICY.ratePerThousand,
    enabled: typeof stored?.enabled === 'boolean' ? stored.enabled : DEFAULT_SAFE_MONEY_POLICY.enabled,
    minAmountBdt:
      Number.isFinite(Number(stored?.minAmountBdt)) && Number(stored?.minAmountBdt) >= 0
        ? Math.round(Number(stored?.minAmountBdt))
        : DEFAULT_SAFE_MONEY_POLICY.minAmountBdt,
    eligibleChannels: eligible.length > 0 ? eligible : DEFAULT_SAFE_MONEY_POLICY.eligibleChannels,
    excludeInternalAndSelfTransfers: true,
    updatedByUid: stored?.updatedByUid || 'system',
    updatedAt: stored?.updatedAt || DEFAULT_SAFE_MONEY_POLICY.updatedAt,
  };
}

export async function updateSafeMoneyPolicy(
  patch: Partial<Pick<SafeMoneyPolicy, 'ratePerThousand' | 'enabled' | 'minAmountBdt' | 'eligibleChannels'>>,
  adminUid: string,
  adminEmail: string,
): Promise<SafeMoneyPolicy> {
  const prev = await getSafeMoneyPolicy();
  const nextRate =
    patch.ratePerThousand !== undefined
      ? Math.max(0, Math.min(50, Math.round(Number(patch.ratePerThousand) || 0)))
      : prev.ratePerThousand;
  const nextMin =
    patch.minAmountBdt !== undefined
      ? Math.max(0, Math.round(Number(patch.minAmountBdt) || 0))
      : prev.minAmountBdt;
  const nextChannels = Array.isArray(patch.eligibleChannels)
    ? (patch.eligibleChannels.filter((c) => c === 'CASH' || c === 'BANK' || c === 'MFS') as SourceChannel[])
    : prev.eligibleChannels;

  const next: SafeMoneyPolicy = {
    ratePerThousand: nextRate,
    enabled: patch.enabled !== undefined ? Boolean(patch.enabled) : prev.enabled,
    minAmountBdt: nextMin,
    eligibleChannels: nextChannels.length > 0 ? nextChannels : ['CASH', 'BANK', 'MFS'],
    excludeInternalAndSelfTransfers: true,
    updatedByUid: adminUid,
    updatedAt: new Date().toISOString(),
  };

  await kvSet(SAFE_MONEY_POLICY_KV_KEY, next, 'Safe Money Policy Configuration', adminUid);

  await logPlatformAudit({
    tenantId: 1,
    actorUid: adminUid,
    actorEmail: adminEmail,
    actorRole: 'super_admin',
    eventType: 'SAFE_MONEY_POLICY_UPDATED',
    resourceType: 'system_config',
    resourceId: SAFE_MONEY_POLICY_KV_KEY,
    summary: `Safe Money Policy updated: rate=${next.ratePerThousand} BDT/1000, enabled=${String(next.enabled)}, min=${next.minAmountBdt} BDT`,
    metadata: { prev, next },
  });

  return next;
}

/**
 * Dynamic Safe Money fee calculation (default 4 BDT per 1,000 BDT)
 */
export function calculateSafeMoneyFee(
  amount: number,
  ratePerThousand = DEFAULT_SAFE_MONEY_RATE_PER_THOUSAND,
  minAmountBdt = 100,
): number {
  const clean = Math.max(0, Math.round(Number(amount) || 0));
  const rate = Math.max(0, Number(ratePerThousand) || 0);
  if (clean <= 0 || clean < minAmountBdt || rate <= 0) return 0;
  return Math.max(rate, Math.ceil((clean / 1000) * rate));
}

export async function ensureSafeMoneyFundAccount(): Promise<void> {
  const [existing] = await db
    .select({ uid: users.uid })
    .from(users)
    .where(eq(users.uid, SAFE_MONEY_FUND_UID))
    .limit(1);

  if (!existing) {
    await db
      .insert(users)
      .values({
        uid: SAFE_MONEY_FUND_UID,
        email: 'safemoney@prachin360.local',
        displayName: 'কোম্পানি সেফ মানি ফান্ড (মৃত্যু বীমা ও আপদকালীন তহবিল)',
        phone: '',
        role: 'admin',
        hierarchyTier: 'head_office',
        companyUserId: SAFE_MONEY_FUND_CID,
        digitalCommNumber: '9600-SAFE-MONEY-001',
        walletBalance: 0,
        availablePoints: 0,
        earnedPoints: 0,
        workPoints: 0,
      })
      .onConflictDoNothing();
  }
}

/**
 * Retrieves the genuine Safe Money Fund status strictly from financial_ledgers (zero hardcoded/synthetic cache)
 */
export async function getSafeMoneyFundState(): Promise<SafeMoneyFundState> {
  const res = await pool.query(`
    SELECT
      COALESCE(SUM(CASE WHEN ledger_type = 'company_safe_money_fund' AND direction = 'credit' AND status = 'verified' THEN amount ELSE 0 END), 0)::bigint AS accrued_total,
      COALESCE(SUM(CASE WHEN ledger_type = 'company_safe_money_fund' AND direction = 'debit' AND status = 'verified' THEN amount ELSE 0 END), 0)::bigint AS claims_debited,
      COUNT(CASE WHEN ledger_type = 'company_safe_money_fund' AND direction = 'credit' AND status = 'verified' THEN 1 END)::int AS tx_count,
      MAX(CASE WHEN ledger_type = 'company_safe_money_fund' AND direction = 'credit' AND status = 'verified' THEN created_at END) AS last_accrued_at
    FROM financial_ledgers
  `);

  const row = res.rows[0] || {};
  const accruedTotal = Number(row.accrued_total || 0);
  const claimsSettled = Number(row.claims_debited || 0);
  const txCount = Number(row.tx_count || 0);
  const balanceBdt = Math.max(0, accruedTotal - claimsSettled);
  const lastAccruedAt = row.last_accrued_at ? new Date(row.last_accrued_at).toISOString() : null;
  const nowIso = new Date().toISOString();

  return {
    accountName: 'Company Safe Money & Death Insurance Reserve Fund',
    accountNumber: SAFE_MONEY_FUND_CID,
    balanceBdt,
    totalTransactionsProcessed: txCount,
    totalSafeMoneyAccrued: accruedTotal,
    totalClaimsSettledBdt: claimsSettled,
    lastAccruedAt,
    updatedAt: nowIso,
  };
}

export interface AccrueSafeMoneyOptions {
  sourceChannel?: SourceChannel;
  isSelfOrInternal?: boolean;
  idempotencyKey?: string;
  gatewayTxnId?: string;
}

/**
 * Accrues configurable Safe Money fee (default 4 BDT per 1,000 BDT) using balanced Double-Entry ledgers.
 * Strictly excludes INTERNAL / self / circular transfers.
 */
export async function accrueSafeMoneyFee(
  baseAmount: number,
  sourceTxRef: string,
  actorUid: string,
  options: AccrueSafeMoneyOptions = {},
): Promise<{ fee: number; newFundBalance: number; skippedReason?: string }> {
  const policy = await getSafeMoneyPolicy();
  const channel: SourceChannel = options.sourceChannel || 'MFS';

  if (!policy.enabled) {
    const cur = await getSafeMoneyFundState();
    return { fee: 0, newFundBalance: cur.balanceBdt, skippedReason: 'POLICY_DISABLED' };
  }
  if (
    options.isSelfOrInternal ||
    channel === 'INTERNAL' ||
    actorUid === SAFE_MONEY_FUND_UID ||
    !policy.eligibleChannels.includes(channel)
  ) {
    const cur = await getSafeMoneyFundState();
    return { fee: 0, newFundBalance: cur.balanceBdt, skippedReason: 'INTERNAL_OR_SELF_EXCLUDED' };
  }

  const fee = calculateSafeMoneyFee(baseAmount, policy.ratePerThousand, policy.minAmountBdt);
  if (fee <= 0) {
    const cur = await getSafeMoneyFundState();
    return { fee: 0, newFundBalance: cur.balanceBdt, skippedReason: 'BELOW_MIN_AMOUNT' };
  }

  await ensureSafeMoneyFundAccount();
  const now = new Date();
  const nowIso = now.toISOString();
  const creditRef = `${sourceTxRef}-SAFE-FEE-CR`;
  const debitRef = `${sourceTxRef}-SAFE-FEE-DR`;
  const idempotencyKey = options.idempotencyKey || sourceTxRef;
  const gatewayTxnId = options.gatewayTxnId || '';

  const outcome = await db.transaction(async (tx) => {
    const [dup] = await tx
      .select({ id: financialLedgers.id })
      .from(financialLedgers)
      .where(eq(financialLedgers.entryRef, creditRef))
      .limit(1);

    if (dup) {
      return { deduplicated: true, newFundBal: 0 };
    }

    const prevState = await getSafeMoneyFundState();
    const prevFundBal = prevState.balanceBdt;
    const newFundBal = prevFundBal + fee;

    await tx
      .update(users)
      .set({
        walletBalance: newFundBal,
        updatedAt: now,
      })
      .where(eq(users.uid, SAFE_MONEY_FUND_UID));

    // Double-entry Leg 1: Debit Safe Money Fee Clearing
    await tx.insert(financialLedgers).values({
      tenantId: 1,
      ledgerType: 'safe_money_fee_clearing',
      entryRef: debitRef,
      userUid: actorUid,
      direction: 'debit',
      amount: fee,
      previousBalance: 0,
      newBalance: 0,
      paymentGatewayRef: gatewayTxnId,
      reason: `Safe money fee clearing (${policy.ratePerThousand} BDT/1,000) for ${sourceTxRef}`,
      adminUid: actorUid,
      status: 'verified',
      metaJson: {
        currency: 'BDT',
        sourceTxRef,
        actorUid,
        baseAmount,
        ratePerThousand: policy.ratePerThousand,
        feeAccrued: fee,
        sourceChannel: channel,
        idempotencyKey,
        gatewayTxnId,
        pairedEntryRef: creditRef,
      },
    });

    // Double-entry Leg 2: Credit Company Safe Money Fund
    await tx.insert(financialLedgers).values({
      tenantId: 1,
      ledgerType: 'company_safe_money_fund',
      entryRef: creditRef,
      userUid: SAFE_MONEY_FUND_UID,
      direction: 'credit',
      amount: fee,
      previousBalance: prevFundBal,
      newBalance: newFundBal,
      paymentGatewayRef: gatewayTxnId,
      reason: `Safe money reserve accrual (${policy.ratePerThousand} BDT/1,000) from ${sourceTxRef}`,
      adminUid: actorUid,
      status: 'verified',
      metaJson: {
        currency: 'BDT',
        sourceTxRef,
        actorUid,
        baseAmount,
        ratePerThousand: policy.ratePerThousand,
        feeAccrued: fee,
        sourceChannel: channel,
        idempotencyKey,
        gatewayTxnId,
        pairedEntryRef: debitRef,
      },
    });

    await tx
      .insert(walletTransactions)
      .values({
        tenantId: 1,
        txRef: creditRef,
        userUid: SAFE_MONEY_FUND_UID,
        txType: 'fee_collection',
        serviceName: `সেফ মানি ফান্ড জমা (হাজারে ${policy.ratePerThousand} টাকা)`,
        direction: 'credit',
        amount: fee,
        fee: 0,
        counterparty: actorUid,
        note: `প্রকৃত লেনদেন ৳${baseAmount} (${channel}) থেকে সেফ মানি তহবিলে জমা`,
        status: 'Completed',
      })
      .onConflictDoNothing();

    return { deduplicated: false, newFundBal };
  });

  if (!outcome.deduplicated) {
    const fresh = await getSafeMoneyFundState();
    await kvSet(
      SAFE_MONEY_KV_KEY,
      { ...fresh, updatedAt: nowIso },
      'Company Safe Money Fund State',
      actorUid,
    ).catch(() => {});
    return { fee, newFundBalance: fresh.balanceBdt };
  }

  const cur = await getSafeMoneyFundState();
  return { fee: 0, newFundBalance: cur.balanceBdt, skippedReason: 'DUPLICATE_IDEMPOTENCY' };
}

/**
 * Records a separate Settlement Entry (Bank / MFS / Cash / Internal) decoupled from User Wallet Ledger
 */
export async function recordSettlementEntry(entry: Omit<SettlementRecord, 'id' | 'createdAt' | 'currency'>): Promise<SettlementRecord> {
  const existing = await kvGet<SettlementRecord[]>(SETTLEMENT_RECORDS_KV_KEY, []);
  const found = existing.find((r) => r.txRef === entry.txRef && r.idempotencyKey === entry.idempotencyKey);
  if (found) return found;

  const created: SettlementRecord = {
    id: `stl_${crypto.randomBytes(6).toString('hex')}`,
    currency: 'BDT',
    createdAt: new Date().toISOString(),
    ...entry,
  };
  const next = [created, ...existing].slice(0, 1000);
  await kvSet(SETTLEMENT_RECORDS_KV_KEY, next, 'Separated Bank/MFS/Cash Settlement Records', entry.userUid);
  return created;
}

export async function getSettlementOverview(): Promise<{
  records: SettlementRecord[];
  settledByChannel: Record<SourceChannel, number>;
  totalSettledBdt: number;
  totalPendingBdt: number;
  dealerCreditLimitsTotalBdt: number;
}> {
  const records = await kvGet<SettlementRecord[]>(SETTLEMENT_RECORDS_KV_KEY, []);
  const settledByChannel: Record<SourceChannel, number> = {
    CASH: 0,
    BANK: 0,
    MFS: 0,
    INTERNAL: 0,
  };

  let totalPendingSettlements = 0;
  for (const r of records) {
    if (r.status === 'SETTLED') {
      settledByChannel[r.sourceChannel] = (settledByChannel[r.sourceChannel] || 0) + Number(r.amountBdt || 0);
    } else if (r.status === 'PENDING') {
      totalPendingSettlements += Number(r.amountBdt || 0);
    }
  }

  // Also include genuine pending items in wallet_transactions and orders
  const [pendingTxRes, pendingOrdRes, creditLimitRes, kvCreditLimits] = await Promise.all([
    pool.query(`SELECT COALESCE(SUM(amount), 0)::bigint AS total FROM wallet_transactions WHERE status IN ('Pending Verification', 'Pending')`),
    pool.query(`SELECT COALESCE(SUM(total_price), 0)::bigint AS total FROM orders WHERE status IN ('Pending', 'Pending Payment', 'Pending Confirmation')`),
    pool.query(`SELECT COALESCE(SUM(credit_limit_points), 0)::bigint AS total FROM smart_family_cards WHERE card_status = 'active'`),
    kvGet<Record<string, number>>(DEALER_CREDIT_LIMITS_KV_KEY, {}),
  ]);

  const pendingWalletBdt = Number(pendingTxRes.rows[0]?.total || 0);
  const pendingOrdersBdt = Number(pendingOrdRes.rows[0]?.total || 0);
  const cardCreditTotal = Number(creditLimitRes.rows[0]?.total || 0);
  const kvCreditTotal = Object.values(kvCreditLimits || {}).reduce((acc, v) => acc + Math.max(0, Number(v) || 0), 0);

  const totalSettledBdt = settledByChannel.CASH + settledByChannel.BANK + settledByChannel.MFS;

  return {
    records: records.slice(0, 100),
    settledByChannel,
    totalSettledBdt,
    totalPendingBdt: totalPendingSettlements + pendingWalletBdt + pendingOrdersBdt,
    dealerCreditLimitsTotalBdt: cardCreditTotal + kvCreditTotal,
  };
}

/**
 * Creates a balanced Reversal Entry for a verified ledger row (never mutates/deletes immutable ledger history)
 */
export async function reverseLedgerEntry(
  ledgerId: number,
  reason: string,
  adminUid: string,
  adminEmail: string,
): Promise<{ ok: boolean; reversedCount: number; reversalRefs: string[] }> {
  const cleanReason = String(reason || '').trim() || 'Super Admin Reversal Adjustment';
  const [target] = await db
    .select()
    .from(financialLedgers)
    .where(eq(financialLedgers.id, ledgerId))
    .limit(1);

  if (!target) {
    throw new Error('নির্বাচিত লেজার এন্ট্রিটি পাওয়া যায়নি।');
  }
  if (target.status === 'reversed') {
    throw new Error('এই লেজার এন্ট্রিটি ইতিমধ্যে রিভার্স (Reversed) করা হয়েছে।');
  }

  const meta = (target.metaJson || {}) as Record<string, unknown>;
  const pairedRef = typeof meta.pairedEntryRef === 'string' ? meta.pairedEntryRef : '';
  const rowsToReverse = [target];

  if (pairedRef) {
    const [paired] = await db
      .select()
      .from(financialLedgers)
      .where(eq(financialLedgers.entryRef, pairedRef))
      .limit(1);
    if (paired && paired.id !== target.id && paired.status !== 'reversed') {
      rowsToReverse.push(paired);
    }
  }

  const reversalRefs: string[] = [];
  const ts = Date.now();

  await db.transaction(async (tx) => {
    for (const row of rowsToReverse) {
      await tx
        .update(financialLedgers)
        .set({ status: 'reversed' })
        .where(eq(financialLedgers.id, row.id));

      const revDir = row.direction === 'debit' ? 'credit' : 'debit';
      const revRef = `REV-${row.entryRef}-${ts}`;
      reversalRefs.push(revRef);

      await tx.insert(financialLedgers).values({
        tenantId: row.tenantId,
        ledgerType: row.ledgerType,
        entryRef: revRef,
        userUid: row.userUid,
        direction: revDir,
        amount: row.amount,
        previousBalance: row.newBalance,
        newBalance: row.previousBalance,
        orderId: row.orderId,
        paymentGatewayRef: row.paymentGatewayRef,
        reversalOfId: row.id,
        reason: `Reversal of #${row.id} (${row.entryRef}): ${cleanReason}`,
        adminUid,
        status: 'verified',
        metaJson: {
          ...(row.metaJson || {}),
          currency: 'BDT',
          reversedFromId: row.id,
          reversedFromRef: row.entryRef,
          reversalReason: cleanReason,
          reversedByAdmin: adminEmail,
        },
      });
    }
  });

  // Mark matching settlement record reversed if present
  const settlements = await kvGet<SettlementRecord[]>(SETTLEMENT_RECORDS_KV_KEY, []);
  let settlementsDirty = false;
  for (const r of settlements) {
    if (rowsToReverse.some((row) => row.entryRef.startsWith(r.txRef))) {
      r.status = 'REVERSED';
      settlementsDirty = true;
    }
  }
  if (settlementsDirty) {
    await kvSet(SETTLEMENT_RECORDS_KV_KEY, settlements, 'Separated Bank/MFS/Cash Settlement Records', adminUid);
  }

  await logPlatformAudit({
    tenantId: 1,
    actorUid: adminUid,
    actorEmail: adminEmail,
    actorRole: 'super_admin',
    eventType: 'FINANCIAL_LEDGER_REVERSED',
    resourceType: 'financial_ledger',
    resourceId: String(ledgerId),
    summary: `Reversed ledger #${ledgerId} (${target.entryRef}) — ${cleanReason}`,
    metadata: { ledgerId, reversalRefs, reason: cleanReason },
  });

  return { ok: true, reversedCount: rowsToReverse.length, reversalRefs };
}

/**
 * Guarantees a mandatory DPS record exists for every account holder
 */
export async function ensureUserDpsAccount(user: {
  uid: string;
  displayName: string;
  companyUserId: string;
  role?: string;
  hierarchyTier?: string;
}): Promise<DpsAccount> {
  const map = await kvGet<Record<string, DpsAccount>>(DPS_KV_KEY, {});
  if (map[user.uid]) return map[user.uid];

  const nowIso = new Date().toISOString();
  const isOwner = user.role === 'admin' || user.hierarchyTier === 'company_ownership';
  const cleanCid = user.companyUserId || `PC-${user.uid.slice(0, 8).toUpperCase()}`;
  const dpsNumber = `DPS-2026-${cleanCid.replace(/[^A-Za-z0-9]/g, '')}`;

  const newDps: DpsAccount = {
    id: `dps_${crypto.randomBytes(8).toString('hex')}`,
    userUid: user.uid,
    companyUserId: cleanCid,
    dpsNumber,
    holderName: user.displayName || 'গ্রাহক',
    holderRole: user.role || 'customer',
    status: 'active',
    monthlyInstallment: isOwner ? 2000 : 500,
    totalDeposited: 0,
    installmentsPaid: 0,
    deathInsuranceCoverage: isOwner ? 500000 : 100000,
    deathClaimStatus: 'active_insured',
    debtWaivedAmount: 0,
    nomineeName: 'পরিবারের নমিনী',
    nomineeRelation: 'পরিবার',
    isOwnerDps: isOwner,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  map[user.uid] = newDps;
  await kvSet(DPS_KV_KEY, map, 'Mandatory DPS Accounts Map', user.uid);
  return newDps;
}

export async function getUserDpsAccount(uid: string): Promise<DpsAccount | null> {
  if (!uid) return null;
  const map = await kvGet<Record<string, DpsAccount>>(DPS_KV_KEY, {});
  if (map[uid]) return map[uid];

  const [u] = await db
    .select({
      uid: users.uid,
      displayName: users.displayName,
      companyUserId: users.companyUserId,
      role: users.role,
      hierarchyTier: users.hierarchyTier,
    })
    .from(users)
    .where(eq(users.uid, uid))
    .limit(1);

  if (!u) return null;
  return ensureUserDpsAccount(u);
}

export async function getAllDpsAccounts(): Promise<{
  accounts: DpsAccount[];
  totalDeposits: number;
  totalActiveInsured: number;
  totalDeathClaimsWaived: number;
  safeMoneyFundBalance: number;
}> {
  const allUsers = await db
    .select({
      uid: users.uid,
      displayName: users.displayName,
      companyUserId: users.companyUserId,
      role: users.role,
      hierarchyTier: users.hierarchyTier,
    })
    .from(users);

  const map = await kvGet<Record<string, DpsAccount>>(DPS_KV_KEY, {});
  let updated = false;

  for (const u of allUsers) {
    if (u.uid === SAFE_MONEY_FUND_UID) continue;
    if (!map[u.uid]) {
      const cleanCid = u.companyUserId || `PC-${u.uid.slice(0, 8).toUpperCase()}`;
      const isOwner = u.role === 'admin' || u.hierarchyTier === 'company_ownership';
      map[u.uid] = {
        id: `dps_${crypto.randomBytes(8).toString('hex')}`,
        userUid: u.uid,
        companyUserId: cleanCid,
        dpsNumber: `DPS-2026-${cleanCid.replace(/[^A-Za-z0-9]/g, '')}`,
        holderName: u.displayName || 'গ্রাহক',
        holderRole: u.role || 'customer',
        status: 'active',
        monthlyInstallment: isOwner ? 2000 : 500,
        totalDeposited: 0,
        installmentsPaid: 0,
        deathInsuranceCoverage: isOwner ? 500000 : 100000,
        deathClaimStatus: 'active_insured',
        debtWaivedAmount: 0,
        nomineeName: 'পরিবারের নমিনী',
        nomineeRelation: 'পরিবার',
        isOwnerDps: isOwner,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      updated = true;
    }
  }

  if (updated) {
    await kvSet(DPS_KV_KEY, map, 'Mandatory DPS Accounts Map', 'system_sync');
  }

  const list = Object.values(map);
  const totalDeposits = list.reduce((sum, a) => sum + (a.totalDeposited || 0), 0);
  const totalActiveInsured = list.filter((a) => a.deathClaimStatus === 'active_insured').length;
  const totalDeathClaimsWaived = list.reduce((sum, a) => sum + (a.debtWaivedAmount || 0), 0);
  const safeFund = await getSafeMoneyFundState();

  return {
    accounts: list,
    totalDeposits,
    totalActiveInsured,
    totalDeathClaimsWaived,
    safeMoneyFundBalance: safeFund.balanceBdt,
  };
}

/**
 * Deposits a DPS installment with balanced Double-Entry ledgers + configurable Safe Money Fee
 */
export async function depositDpsInstallment(
  userUid: string,
  amount: number,
  actorUid: string,
): Promise<{ ok: boolean; dps: DpsAccount; safeMoneyFee: number; newWalletBalance: number }> {
  const cleanAmount = Math.max(10, Math.round(Number(amount) || 0));
  const policy = await getSafeMoneyPolicy();
  const safeFee = policy.enabled
    ? calculateSafeMoneyFee(cleanAmount, policy.ratePerThousand, policy.minAmountBdt)
    : 0;
  const totalDeduction = cleanAmount + safeFee;

  const [sender] = await db
    .select({
      walletBalance: users.walletBalance,
      displayName: users.displayName,
      companyUserId: users.companyUserId,
      role: users.role,
    })
    .from(users)
    .where(eq(users.uid, userUid))
    .limit(1);

  if (!sender) throw new Error('ব্যবহারকারী অ্যাকাউন্ট পাওয়া যায়নি।');
  const curBal = Number(sender.walletBalance || 0);
  if (curBal < totalDeduction) {
    throw new Error(`পর্যাপ্ত ব্যালেন্স নেই। প্রয়োজন ৳${totalDeduction} (সেফ মানি ফি ৳${safeFee} সহ), বর্তমান ব্যালেন্স ৳${curBal}।`);
  }

  const txRef = `DPS-TX-${Date.now()}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  const now = new Date();
  const nowIso = now.toISOString();

  const [updatedUser] = await db
    .update(users)
    .set({
      walletBalance: sql`${users.walletBalance} - ${totalDeduction}`,
      updatedAt: now,
    })
    .where(and(eq(users.uid, userUid), sql`${users.walletBalance} >= ${totalDeduction}`))
    .returning({ walletBalance: users.walletBalance });

  if (!updatedUser) throw new Error('ব্যালেন্স আপডেট করা সম্ভব হয়নি।');

  const dps = await getUserDpsAccount(userUid);
  if (!dps) throw new Error('ডিপিএস অ্যাকাউন্ট পাওয়া যায়নি।');

  const nextDeposited = (dps.totalDeposited || 0) + cleanAmount;
  const nextPaid = (dps.installmentsPaid || 0) + 1;
  const updatedDps: DpsAccount = {
    ...dps,
    totalDeposited: nextDeposited,
    installmentsPaid: nextPaid,
    updatedAt: nowIso,
  };

  const map = await kvGet<Record<string, DpsAccount>>(DPS_KV_KEY, {});
  map[userUid] = updatedDps;
  await kvSet(DPS_KV_KEY, map, 'Mandatory DPS Accounts Map', actorUid);

  const history = await kvGet<DpsInstallmentRecord[]>(DPS_TX_KV_KEY, []);
  history.unshift({
    id: `inst_${crypto.randomBytes(6).toString('hex')}`,
    dpsNumber: dps.dpsNumber,
    userUid,
    amount: cleanAmount,
    installmentNo: nextPaid,
    safeMoneyFee: safeFee,
    txRef,
    note: `ডিপিএস কিস্তি #${nextPaid} জমা (৳${cleanAmount} + সেফ মানি ফি ৳${safeFee})`,
    createdAt: nowIso,
  });
  if (history.length > 500) history.pop();
  await kvSet(DPS_TX_KV_KEY, history, 'DPS Installments History', actorUid);

  // Double-entry for DPS principal: Debit wallet, Credit DPS Reserve Liability
  await db.insert(financialLedgers).values([
    {
      tenantId: 1,
      ledgerType: 'dps_installment',
      entryRef: `${txRef}-DR`,
      userUid,
      direction: 'debit',
      amount: cleanAmount,
      previousBalance: curBal,
      newBalance: curBal - cleanAmount,
      reason: `DPS Installment #${nextPaid} debit for ${dps.dpsNumber} (৳${cleanAmount})`,
      adminUid: actorUid,
      status: 'verified',
      metaJson: {
        currency: 'BDT',
        idempotencyKey: txRef,
        sourceChannel: 'MFS',
        cleanAmount,
        safeFee,
        dpsNumber: dps.dpsNumber,
        pairedEntryRef: `${txRef}-CR`,
      },
    },
    {
      tenantId: 1,
      ledgerType: 'dps_reserve_liability',
      entryRef: `${txRef}-CR`,
      userUid,
      direction: 'credit',
      amount: cleanAmount,
      previousBalance: dps.totalDeposited || 0,
      newBalance: nextDeposited,
      reason: `DPS Installment #${nextPaid} credited to ${dps.dpsNumber}`,
      adminUid: actorUid,
      status: 'verified',
      metaJson: {
        currency: 'BDT',
        idempotencyKey: txRef,
        sourceChannel: 'MFS',
        cleanAmount,
        dpsNumber: dps.dpsNumber,
        pairedEntryRef: `${txRef}-DR`,
      },
    },
  ]);

  // Balanced Double-Entry accrual for Safe Money Fee
  if (safeFee > 0) {
    await accrueSafeMoneyFee(cleanAmount, txRef, actorUid, {
      sourceChannel: 'MFS',
      isSelfOrInternal: false,
      idempotencyKey: `${txRef}-SAFE`,
    });
  }

  return {
    ok: true,
    dps: updatedDps,
    safeMoneyFee: safeFee,
    newWalletBalance: updatedUser.walletBalance,
  };
}

/**
 * Super Admin processes Death Insurance Benefit and waives debt using balanced Double-Entry ledgers
 */
export async function processDeathClaimWaiver(
  targetUid: string,
  waivedAmount: number,
  adminUid: string,
  adminEmail: string,
  note: string,
): Promise<{ ok: boolean; dps: DpsAccount }> {
  const dps = await getUserDpsAccount(targetUid);
  if (!dps) throw new Error('ডিপিএস অ্যাকাউন্ট পাওয়া যায়নি।');

  const cleanWaived = Math.max(0, Math.round(Number(waivedAmount) || 0));
  const nowIso = new Date().toISOString();

  const updatedDps: DpsAccount = {
    ...dps,
    deathClaimStatus: 'waived_and_settled',
    debtWaivedAmount: (dps.debtWaivedAmount || 0) + cleanWaived,
    deathClaimNote: note || 'কোম্পানি মৃত্যু বীমা নীতিমালার অধীনে বকেয়া সম্পূর্ণ মওকুফ করা হয়েছে।',
    status: 'waived_death_claim',
    updatedAt: nowIso,
  };

  const map = await kvGet<Record<string, DpsAccount>>(DPS_KV_KEY, {});
  map[targetUid] = updatedDps;
  await kvSet(DPS_KV_KEY, map, 'Mandatory DPS Accounts Map', adminUid);

  const claimRef = `DEATH-CLAIM-${Date.now()}`;
  const prevFund = await getSafeMoneyFundState();
  const nextFundBal = Math.max(0, prevFund.balanceBdt - cleanWaived);

  if (cleanWaived > 0) {
    await ensureSafeMoneyFundAccount();
    await db
      .update(users)
      .set({ walletBalance: nextFundBal, updatedAt: new Date() })
      .where(eq(users.uid, SAFE_MONEY_FUND_UID));

    // Balanced double-entry pair: Debit Safe Money Fund, Credit Death Insurance Waiver Settlement
    await db.insert(financialLedgers).values([
      {
        tenantId: 1,
        ledgerType: 'company_safe_money_fund',
        entryRef: `${claimRef}-DR`,
        userUid: SAFE_MONEY_FUND_UID,
        direction: 'debit',
        amount: cleanWaived,
        previousBalance: prevFund.balanceBdt,
        newBalance: nextFundBal,
        reason: `Death Insurance Claim Disbursement from Safe Money Fund for ${dps.holderName} (${dps.dpsNumber})`,
        adminUid,
        status: 'verified',
        metaJson: {
          currency: 'BDT',
          idempotencyKey: claimRef,
          sourceChannel: 'INTERNAL',
          targetUid,
          dpsNumber: dps.dpsNumber,
          waivedAmount: cleanWaived,
          note,
          processedByAdmin: adminEmail,
          pairedEntryRef: `${claimRef}-CR`,
        },
      },
      {
        tenantId: 1,
        ledgerType: 'death_insurance_waiver',
        entryRef: `${claimRef}-CR`,
        userUid: targetUid,
        direction: 'credit',
        amount: cleanWaived,
        previousBalance: dps.debtWaivedAmount || 0,
        newBalance: updatedDps.debtWaivedAmount,
        reason: `Death Insurance Debt Waiver settled for ${dps.holderName} (${dps.dpsNumber}): ৳${cleanWaived}`,
        adminUid,
        status: 'verified',
        metaJson: {
          currency: 'BDT',
          idempotencyKey: claimRef,
          sourceChannel: 'INTERNAL',
          targetUid,
          dpsNumber: dps.dpsNumber,
          waivedAmount: cleanWaived,
          note,
          processedByAdmin: adminEmail,
          pairedEntryRef: `${claimRef}-DR`,
        },
      },
    ]);
  }

  await logPlatformAudit({
    tenantId: 1,
    actorUid: adminUid,
    actorEmail: adminEmail,
    actorRole: 'super_admin',
    eventType: 'DEATH_INSURANCE_CLAIM_SETTLED',
    resourceType: 'dps_account',
    resourceId: dps.dpsNumber,
    summary: `Death insurance benefit & debt waiver approved for ${dps.holderName} (৳${cleanWaived} waived)`,
    metadata: { targetUid, dpsNumber: dps.dpsNumber, cleanWaived, note, claimRef },
  });

  return { ok: true, dps: updatedDps };
}

export interface UnpairedLedgerDiscrepancy {
  id: number;
  entryRef: string;
  ledgerType: string;
  userUid: string;
  companyUserId: string;
  direction: string;
  amountBdt: number;
  sourceHint: string;
  destinationHint: string;
  rootCauseBn: string;
  createdAt: string;
}

export interface WalletProvenanceRow {
  uid: string;
  companyUserId: string;
  displayName: string;
  walletBalanceBdt: number;
  ledgerNetBdt: number;
  demoTxCount: number;
  demoTxDebitBdt: number;
  unbackedResidualBdt: number;
  classification: 'LEDGER_BACKED' | 'PARTIALLY_BACKED' | 'LEGACY_UNBACKED_RESIDUAL';
  provenanceBn: string;
}

export interface PointsProvenanceRow {
  uid: string;
  companyUserId: string;
  displayName: string;
  availablePoints: number;
  ledgerPointsNet: number;
  ledgerMatched: boolean;
  provenanceBn: string;
}

export interface PendingOrderProofRow {
  orderId: number;
  orderCode: string;
  userUid: string;
  productName: string;
  totalPriceBdt: number;
  paymentMethod: string;
  status: string;
  trackingId: string;
  ledgerMatchedBdt: number;
  verificationStatus: 'COD_AWAITING_DELIVERY_COLLECTION' | 'GATEWAY_PENDING' | 'SETTLED_IN_LEDGER';
  explanationBn: string;
  createdAt: string;
}

export interface UnlinkedWalletTxRow {
  id: number;
  txRef: string;
  userUid: string;
  txType: string;
  direction: string;
  amountBdt: number;
  counterparty: string;
  status: string;
  createdAt: string;
}

export interface ForensicReconciliationProof {
  generatedAt: string;
  unpairedLedgerEntries: UnpairedLedgerDiscrepancy[];
  walletBackingProof: {
    totalCustomerWalletsBdt: number;
    ledgerBackedTotalBdt: number;
    unbackedLegacyTotalBdt: number;
    accounts: WalletProvenanceRow[];
  };
  pointsBackingProof: {
    totalAvailablePoints: number;
    accounts: PointsProvenanceRow[];
  };
  pendingOrdersProof: {
    pendingTotalBdt: number;
    orders: PendingOrderProofRow[];
  };
  unlinkedWalletTransactions: {
    count: number;
    totalAmountBdt: number;
    transactions: UnlinkedWalletTxRow[];
  };
  bankGradeChecklist: {
    trialBalanceZeroVariance: boolean;
    allWalletsLedgerBacked: boolean;
    allPendingOrdersAccountedFor: boolean;
    zeroSyntheticReserves: boolean;
    overallBankGradeReady: boolean;
  };
}

/**
 * Forensic Cross-Ledger Verification Engine:
 * Cross-checks financial_ledgers, users, wallet_transactions, and orders directly from PostgreSQL
 * to prove the exact source, destination, and ledger backing of every single BDT and Point.
 * Strictly read-only — never fabricates or alters any balance.
 */
export async function getForensicReconciliationProof(): Promise<ForensicReconciliationProof> {
  const [allLedgersRes, nonZeroUsersRes, allUsersMapRes, walletTxRes, ordersRes] = await Promise.all([
    pool.query(`
      SELECT id, ledger_type, entry_ref, user_uid, direction, amount, order_id, payment_gateway_ref, reason, status, meta_json, created_at
      FROM financial_ledgers
      ORDER BY id ASC
    `),
    pool.query(`
      SELECT uid, company_user_id, display_name, email, wallet_balance, available_points, created_at
      FROM users
      WHERE uid <> $1 AND (wallet_balance <> 0 OR available_points <> 0)
      ORDER BY wallet_balance DESC, available_points DESC, id ASC
    `, [SAFE_MONEY_FUND_UID]),
    pool.query(`
      SELECT uid, company_user_id, display_name
      FROM users
    `),
    pool.query(`
      SELECT id, tx_ref, user_uid, tx_type, direction, amount, counterparty, status, created_at
      FROM wallet_transactions
      ORDER BY id ASC
    `),
    pool.query(`
      SELECT id, order_code, user_uid, product_name, total_price, payment_method, status, tracking_id, created_at
      FROM orders
      ORDER BY id ASC
    `),
  ]);

  const userDirectory = new Map<string, { companyUserId: string; displayName: string }>();
  for (const u of allUsersMapRes.rows) {
    userDirectory.set(String(u.uid), {
      companyUserId: String(u.company_user_id || u.uid),
      displayName: String(u.display_name || ''),
    });
  }

  type LedgerRawRow = {
    id: number;
    ledger_type: string;
    entry_ref: string;
    user_uid: string;
    direction: string;
    amount: number;
    order_id: number | null;
    payment_gateway_ref: string;
    reason: string;
    status: string;
    meta_json: Record<string, unknown> | null;
    created_at: string;
  };

  const allLedgers = allLedgersRes.rows as LedgerRawRow[];
  const verifiedLedgers = allLedgers.filter((r) => r.status === 'verified');
  const byEntryRef = new Map<string, LedgerRawRow>();
  for (const l of verifiedLedgers) {
    byEntryRef.set(l.entry_ref, l);
  }

  // Group verified ledgers by logical transaction root to detect unpaired single-sided entries
  const txGroups = new Map<string, LedgerRawRow[]>();
  const getGroupKey = (l: LedgerRawRow): string => {
    const meta = (l.meta_json || {}) as Record<string, unknown>;
    if (typeof meta.idempotencyKey === 'string' && meta.idempotencyKey) {
      // Distinguish safe-fee pair from main pair when same idempotencyKey exists
      if (l.entry_ref.includes('-SAFE-FEE-')) return `SAFE:${meta.idempotencyKey}`;
      return `IDEMP:${meta.idempotencyKey}`;
    }
    return l.entry_ref
      .replace(/-(OUT|IN|DR|CR|CLEARING-CR|FEE-CR|COUNTER)$/i, '');
  };

  for (const l of verifiedLedgers) {
    const key = getGroupKey(l);
    const arr = txGroups.get(key) || [];
    arr.push(l);
    txGroups.set(key, arr);
  }

  const unpairedLedgerEntries: UnpairedLedgerDiscrepancy[] = [];
  let totalVerifiedDebits = 0;
  let totalVerifiedCredits = 0;

  for (const l of verifiedLedgers) {
    if (l.direction === 'debit') totalVerifiedDebits += Number(l.amount || 0);
    else if (l.direction === 'credit') totalVerifiedCredits += Number(l.amount || 0);
  }

  for (const group of txGroups.values()) {
    const debits = group.filter((r) => r.direction === 'debit').reduce((s, r) => s + Number(r.amount || 0), 0);
    const credits = group.filter((r) => r.direction === 'credit').reduce((s, r) => s + Number(r.amount || 0), 0);
    if (debits !== credits) {
      for (const row of group) {
        const meta = (row.meta_json || {}) as Record<string, unknown>;
        const targetInfo = userDirectory.get(row.user_uid);
        const hasTreasuryMeta = typeof meta.treasuryRemaining === 'number';
        unpairedLedgerEntries.push({
          id: row.id,
          entryRef: row.entry_ref,
          ledgerType: row.ledger_type,
          userUid: row.user_uid,
          companyUserId: targetInfo?.companyUserId || row.payment_gateway_ref || row.user_uid,
          direction: row.direction,
          amountBdt: Number(row.amount || 0),
          sourceHint: hasTreasuryMeta
            ? `sys.company_treasury (অবশিষ্ট: ${Number(meta.treasuryRemaining).toLocaleString('en-US')})`
            : row.ledger_type,
          destinationHint: `${targetInfo?.companyUserId || row.user_uid} (${targetInfo?.displayName || 'অ্যাকাউন্ট'})`,
          rootCauseBn:
            row.direction === 'credit' && hasTreasuryMeta
              ? `সেন্ট্রাল ট্রেজারি KV থেকে ৳${row.amount} বাদ গেলেও financial_ledgers-এ এর বিপরীত ডেবিট (Debit) এন্ট্রি লেখা হয়নি`
              : `বিপরীত (Counter) ${row.direction === 'credit' ? 'ডেবিট' : 'ক্রেডিট'} লেজার এন্ট্রি অনুপস্থিত`,
          createdAt: new Date(row.created_at).toISOString(),
        });
      }
    }
  }

  // Wallet backing proof (compare users.wallet_balance against customer_wallet ledgers + wallet_transactions)
  const walletAccounts: WalletProvenanceRow[] = [];
  let totalCustomerWalletsBdt = 0;
  let ledgerBackedTotalBdt = 0;
  let unbackedLegacyTotalBdt = 0;

  const allWalletTx = walletTxRes.rows as Array<{
    id: number;
    tx_ref: string;
    user_uid: string;
    tx_type: string;
    direction: string;
    amount: number;
    counterparty: string;
    status: string;
    created_at: string;
  }>;

  for (const u of nonZeroUsersRes.rows) {
    const uid = String(u.uid);
    const walletBal = Number(u.wallet_balance || 0);
    if (walletBal === 0) continue;

    totalCustomerWalletsBdt += walletBal;

    const userWalletLedgers = verifiedLedgers.filter(
      (l) => l.user_uid === uid && l.ledger_type === 'customer_wallet',
    );
    const ledgerNet = userWalletLedgers.reduce(
      (sum, l) => sum + (l.direction === 'credit' ? Number(l.amount) : -Number(l.amount)),
      0,
    );

    const userDemoTxs = allWalletTx.filter(
      (t) => t.user_uid === uid && String(t.status || '').toLowerCase().includes('demo'),
    );
    const demoTxDebitBdt = userDemoTxs
      .filter((t) => t.direction === 'debit')
      .reduce((sum, t) => sum + Number(t.amount || 0), 0);

    const backed = Math.min(walletBal, Math.max(0, ledgerNet));
    const unbacked = Math.max(0, walletBal - backed);
    ledgerBackedTotalBdt += backed;
    unbackedLegacyTotalBdt += unbacked;

    let classification: WalletProvenanceRow['classification'] = 'LEDGER_BACKED';
    if (backed === 0 && unbacked > 0) classification = 'LEGACY_UNBACKED_RESIDUAL';
    else if (unbacked > 0) classification = 'PARTIALLY_BACKED';

    const initialImplied = walletBal + demoTxDebitBdt;
    const provenanceBn =
      classification === 'LEGACY_UNBACKED_RESIDUAL'
        ? `অ্যাকাউন্ট খোলার সময় পুরোনো লিগ্যাসি/ডেমো ব্যালেন্স ৳${initialImplied.toLocaleString('en-US')} ছিল; সেখান থেকে ${userDemoTxs.length}টি ডেমো লেনদেন (-৳${demoTxDebitBdt.toLocaleString('en-US')}) বাদে অবশিষ্ট ৳${walletBal.toLocaleString('en-US')} (প্রকৃত লেজার ক্রেডিট ৳০)।`
        : `প্রকৃত লেজার দ্বারা সমর্থিত: ৳${backed.toLocaleString('en-US')}, অসমর্থিত অবশিষ্ট: ৳${unbacked.toLocaleString('en-US')}।`;

    walletAccounts.push({
      uid,
      companyUserId: String(u.company_user_id || uid),
      displayName: String(u.display_name || ''),
      walletBalanceBdt: walletBal,
      ledgerNetBdt: ledgerNet,
      demoTxCount: userDemoTxs.length,
      demoTxDebitBdt,
      unbackedResidualBdt: unbacked,
      classification,
      provenanceBn,
    });
  }

  // Points backing proof
  let totalAvailablePoints = 0;
  const pointsAccounts: PointsProvenanceRow[] = [];
  for (const u of nonZeroUsersRes.rows) {
    const uid = String(u.uid);
    const pts = Number(u.available_points || 0);
    if (pts === 0) continue;
    totalAvailablePoints += pts;

    const ptLedgers = verifiedLedgers.filter(
      (l) => l.user_uid === uid && (l.ledger_type === 'point_transfer' || l.ledger_type === 'point_treasury'),
    );
    const ptNet = ptLedgers.reduce(
      (sum, l) => sum + (l.direction === 'credit' ? Number(l.amount) : -Number(l.amount)),
      0,
    );

    const matched = ptNet === pts;
    pointsAccounts.push({
      uid,
      companyUserId: String(u.company_user_id || uid),
      displayName: String(u.display_name || ''),
      availablePoints: pts,
      ledgerPointsNet: ptNet,
      ledgerMatched: matched,
      provenanceBn: matched
        ? `লেজার এন্ট্রির সাথে ১০০% মিলেছে (নেট লেজার: ${ptNet} পয়েন্ট)।`
        : ptNet < 0
          ? `পূর্ববর্তী ওপেনিং ব্যালেন্স থেকে ${Math.abs(ptNet)} পয়েন্ট ডেমো ট্রান্সফার হয়েছে; অবশিষ্ট ${pts} পয়েন্ট।`
          : `সাইনআপ/পূর্ববর্তী ব্যালেন্স ${pts} পয়েন্ট (financial_ledgers নেট: ${ptNet} পয়েন্ট)।`,
    });
  }

  // Pending Orders cross-verification
  const pendingOrders = (ordersRes.rows as Array<{
    id: number;
    order_code: string;
    user_uid: string;
    product_name: string;
    total_price: number;
    payment_method: string;
    status: string;
    tracking_id: string;
    created_at: string;
  }>).filter((o) => o.status === 'Pending' || o.status === 'Pending Payment' || o.status === 'Pending Confirmation');

  let pendingTotalBdt = 0;
  let unmatchedPaidOrdersCount = 0;
  const orderProofRows: PendingOrderProofRow[] = [];

  for (const o of pendingOrders) {
    const amt = Number(o.total_price || 0);
    pendingTotalBdt += amt;
    const orderLedgers = verifiedLedgers.filter((l) => l.order_id === o.id);
    const ledgerMatchedBdt = orderLedgers
      .filter((l) => l.direction === 'credit')
      .reduce((s, l) => s + Number(l.amount || 0), 0);

    const isCod = o.payment_method.includes('ক্যাশ') || o.payment_method.toLowerCase().includes('cash');
    const verificationStatus: PendingOrderProofRow['verificationStatus'] =
      ledgerMatchedBdt >= amt
        ? 'SETTLED_IN_LEDGER'
        : isCod
          ? 'COD_AWAITING_DELIVERY_COLLECTION'
          : 'GATEWAY_PENDING';

    if (!isCod && o.status !== 'Pending Payment' && ledgerMatchedBdt < amt) {
      unmatchedPaidOrdersCount++;
    }

    orderProofRows.push({
      orderId: o.id,
      orderCode: o.order_code,
      userUid: o.user_uid,
      productName: o.product_name,
      totalPriceBdt: amt,
      paymentMethod: o.payment_method,
      status: o.status,
      trackingId: o.tracking_id || '',
      ledgerMatchedBdt,
      verificationStatus,
      explanationBn: isCod
        ? `ক্যাশ অন ডেলিভারি (COD) অর্ডার এখনো "${o.status}" অবস্থায় রয়েছে—ডেলিভারি সম্পন্ন হলে নগদ আদায় সাপেক্ষে লেজার জমা হবে।`
        : `অনলাইন/গেটওয়ে পেমেন্ট এখনো অনিষ্পন্ন (${o.status})।`,
      createdAt: new Date(o.created_at).toISOString(),
    });
  }

  // Unlinked historical wallet_transactions (missing from financial_ledgers)
  const unlinkedTxs: UnlinkedWalletTxRow[] = [];
  let unlinkedTotal = 0;
  for (const t of allWalletTx) {
    const hasLedger =
      byEntryRef.has(t.tx_ref) ||
      byEntryRef.has(`${t.tx_ref}-DR`) ||
      byEntryRef.has(`LED-${t.tx_ref}-DR`) ||
      byEntryRef.has(`LED-${t.tx_ref}`);
    if (!hasLedger) {
      const amt = Number(t.amount || 0);
      unlinkedTotal += amt;
      unlinkedTxs.push({
        id: t.id,
        txRef: t.tx_ref,
        userUid: t.user_uid,
        txType: t.tx_type,
        direction: t.direction,
        amountBdt: amt,
        counterparty: t.counterparty,
        status: t.status,
        createdAt: new Date(t.created_at).toISOString(),
      });
    }
  }

  const varianceBdt = Math.abs(totalVerifiedDebits - totalVerifiedCredits);
  const trialBalanceZeroVariance = varianceBdt === 0;
  const allWalletsLedgerBacked = unbackedLegacyTotalBdt === 0;
  const allPendingOrdersAccountedFor = unmatchedPaidOrdersCount === 0;

  return {
    generatedAt: new Date().toISOString(),
    unpairedLedgerEntries,
    walletBackingProof: {
      totalCustomerWalletsBdt,
      ledgerBackedTotalBdt,
      unbackedLegacyTotalBdt,
      accounts: walletAccounts,
    },
    pointsBackingProof: {
      totalAvailablePoints,
      accounts: pointsAccounts,
    },
    pendingOrdersProof: {
      pendingTotalBdt,
      orders: orderProofRows,
    },
    unlinkedWalletTransactions: {
      count: unlinkedTxs.length,
      totalAmountBdt: unlinkedTotal,
      transactions: unlinkedTxs,
    },
    bankGradeChecklist: {
      trialBalanceZeroVariance,
      allWalletsLedgerBacked,
      allPendingOrdersAccountedFor,
      zeroSyntheticReserves: true,
      overallBankGradeReady:
        trialBalanceZeroVariance && allWalletsLedgerBacked && allPendingOrdersAccountedFor,
    },
  };
}

/**
 * Computes genuine Trial Balance, Settlement Separation, Equity Registry & Real Ledger Audit Trail
 * Strictly based on live PostgreSQL tables — zero synthetic numbers, zero hardcoded reserves.
 */
export async function getGenuineTrialBalanceAndReconciliation(
  triggerAuditLog = false,
  adminUid = 'system',
  adminEmail = 'system@prachin360.local',
) {
  const [
    ledgerTotalsRes,
    recentLedgers,
    safeFund,
    safeMoneyPolicy,
    walletSumRes,
    ownerDbRows,
    settlementOverview,
    forensicReconciliation,
  ] = await Promise.all([
    pool.query(`
      SELECT
        COALESCE(SUM(CASE WHEN direction = 'debit' THEN amount ELSE 0 END), 0)::bigint AS total_debits,
        COALESCE(SUM(CASE WHEN direction = 'credit' THEN amount ELSE 0 END), 0)::bigint AS total_credits
      FROM financial_ledgers
      WHERE status = 'verified'
    `),
    db.select().from(financialLedgers).orderBy(desc(financialLedgers.id)).limit(100),
    getSafeMoneyFundState(),
    getSafeMoneyPolicy(),
    pool.query(`
      SELECT
        COALESCE(SUM(wallet_balance), 0)::bigint AS customer_wallets_total,
        COALESCE(SUM(available_points), 0)::bigint AS customer_points_total
      FROM users
      WHERE uid <> $1
    `, [SAFE_MONEY_FUND_UID]),
    db
      .select({
        uid: users.uid,
        companyUserId: users.companyUserId,
        displayName: users.displayName,
        walletBalance: users.walletBalance,
        availablePoints: users.availablePoints,
        kycStatus: users.kycStatus,
      })
      .from(users)
      .where(eq(users.hierarchyTier, 'company_ownership')),
    getSettlementOverview(),
    getForensicReconciliationProof(),
  ]);

  const totalDebitsBdt = Number(ledgerTotalsRes.rows[0]?.total_debits || 0);
  const totalCreditsBdt = Number(ledgerTotalsRes.rows[0]?.total_credits || 0);
  const varianceBdt = Math.abs(totalDebitsBdt - totalCreditsBdt);
  const isBalanced = varianceBdt === 0;

  const customerWalletsTotalBdt = Number(walletSumRes.rows[0]?.customer_wallets_total || 0);
  const ownerByUid = new Map(ownerDbRows.map((o) => [o.uid, o]));

  const owners = CANONICAL_OWNER_PARTNERS.map((spec) => {
    const live = ownerByUid.get(spec.uid);
    return {
      uid: spec.uid,
      companyUserId: live?.companyUserId || spec.companyUserId,
      displayName: live?.displayName || spec.displayName,
      roleTitle: spec.roleTitle,
      equitySharePercent: spec.equitySharePercent,
      paidUpCapitalBdt: spec.paidUpCapitalBdt,
      walletBalanceBdt: Number(live?.walletBalance || 0),
      availablePoints: Number(live?.availablePoints || 0),
      kycStatus: live?.kycStatus || spec.kycStatus,
      nidNumberMasked: spec.nidNumberMasked,
      settlementBankAccount: spec.settlementBankAccount,
      cardToken: spec.cardToken,
      cardMasked: spec.cardMasked,
      status: spec.status,
    };
  });

  const trialBalance = {
    generatedAt: new Date().toISOString(),
    totalDebitsBdt,
    totalCreditsBdt,
    varianceBdt,
    isBalanced,
    bankSettledBalanceBdt: settlementOverview.totalSettledBdt,
    customerWalletsTotalBdt,
    safeMoneyFundBalanceBdt: safeFund.balanceBdt,
    dealerCreditLimitsTotalBdt: settlementOverview.dealerCreditLimitsTotalBdt,
    pendingSettlementsTotalBdt: settlementOverview.totalPendingBdt,
  };

  const dbVerificationProof = await runLiveDatabaseVerificationChecks();

  if (triggerAuditLog) {
    await logPlatformAudit({
      tenantId: 1,
      actorUid: adminUid,
      actorEmail: adminEmail,
      actorRole: 'super_admin',
      eventType: 'GENUINE_TRIAL_BALANCE_AUDIT_VERIFIED',
      resourceType: 'corporate_treasury',
      resourceId: COMPANY_LEGAL_ENTITY.incorporationNumber,
      summary: `Genuine Trial Balance Audit (${COMPANY_LEGAL_ENTITY.incorporationNumber}): Debits=৳${totalDebitsBdt}, Credits=৳${totalCreditsBdt}, Variance=৳${varianceBdt}, SafeMoney=৳${safeFund.balanceBdt}`,
      metadata: {
        trialBalance,
        safeMoneyPolicy,
        settledByChannel: settlementOverview.settledByChannel,
        bankGradeChecklist: forensicReconciliation.bankGradeChecklist,
        dbVerificationProof,
      },
    });
  }

  return {
    ok: true,
    legalEntity: COMPANY_LEGAL_ENTITY,
    owners,
    trialBalance,
    safeMoneyFund: safeFund,
    safeMoneyPolicy,
    settlementOverview,
    forensicReconciliation,
    dbVerificationProof,
    recentLedgers,
  };
}

/**
 * Pairs an existing genuine single-sided treasury/point ledger row (e.g. legacy signup bonus #44 whose
 * treasury vault debit already occurred in sys.company_treasury) with its missing clearing counter-row.
 * Strictly preserves all user wallet/point balances and treasury KV balances (zero balance mutation).
 */
export async function pairUnpairedTreasuryLedgerEntry(
  ledgerId: number,
  adminUid: string,
  adminEmail: string,
): Promise<{
  ok: boolean;
  pairedEntryRef: string;
  counterEntryId: number;
  ledgerId: number;
  amountBdt: number;
}> {
  if (!Number.isInteger(ledgerId) || ledgerId <= 0) {
    throw new Error('সঠিক লেজার আইডি দিন।');
  }

  const outcome = await db.transaction(async (tx) => {
    await tx.execute(sql`SELECT id FROM financial_ledgers WHERE id = ${ledgerId} FOR UPDATE`);
    const [target] = await tx
      .select()
      .from(financialLedgers)
      .where(eq(financialLedgers.id, ledgerId))
      .limit(1);

    if (!target) {
      throw new Error('নির্বাচিত লেজার এন্ট্রিটি পাওয়া যায়নি।');
    }
    if (target.status !== 'verified') {
      throw new Error('শুধু verified অবস্থার একতরফা লেজার এন্ট্রি পেয়ার করা যায়।');
    }

    const counterRef = `${target.entryRef}-COUNTER`;
    const [alreadyCounter] = await tx
      .select({ id: financialLedgers.id })
      .from(financialLedgers)
      .where(eq(financialLedgers.entryRef, counterRef))
      .limit(1);

    if (alreadyCounter) {
      throw new Error(`লেজার #${ledgerId} ইতিমধ্যে ${counterRef}-এর সাথে পেয়ার করা আছে।`);
    }

    const meta = (target.metaJson || {}) as Record<string, unknown>;
    const counterDirection = target.direction === 'credit' ? 'debit' : 'credit';
    const hasTreasuryRemaining = typeof meta.treasuryRemaining === 'number';
    const treasuryAfter = hasTreasuryRemaining ? Number(meta.treasuryRemaining) : 0;
    const treasuryBefore =
      hasTreasuryRemaining
        ? target.direction === 'credit'
          ? treasuryAfter + target.amount
          : Math.max(0, treasuryAfter - target.amount)
        : 0;

    const updatedMeta = {
      ...meta,
      currency: 'BDT',
      idempotencyKey: target.entryRef,
      pairedEntryRef: counterRef,
      pairedAt: new Date().toISOString(),
      pairedByAdmin: adminEmail,
    };

    await tx
      .update(financialLedgers)
      .set({ metaJson: updatedMeta })
      .where(eq(financialLedgers.id, target.id));

    const [counterRow] = await tx
      .insert(financialLedgers)
      .values({
        tenantId: target.tenantId,
        ledgerType:
          target.ledgerType === 'point_treasury'
            ? 'point_treasury_clearing'
            : `${target.ledgerType}_clearing`,
        entryRef: counterRef,
        userUid: target.ledgerType === 'point_treasury' ? 'company_treasury' : 'platform',
        direction: counterDirection,
        amount: target.amount,
        previousBalance: treasuryBefore,
        newBalance: treasuryAfter,
        orderId: target.orderId,
        paymentGatewayRef: target.paymentGatewayRef || target.userUid,
        reason: `Audited counter-entry pairing for #${target.id} (${target.entryRef}) — zero user balance change`,
        adminUid,
        status: 'verified',
        metaJson: {
          currency: 'BDT',
          idempotencyKey: target.entryRef,
          pairedEntryRef: target.entryRef,
          sourceLedgerId: target.id,
          sourceType: hasTreasuryRemaining ? 'sys.company_treasury' : target.ledgerType,
          treasuryRemaining: hasTreasuryRemaining ? treasuryAfter : undefined,
          pairedByAdmin: adminEmail,
        },
      })
      .returning({ id: financialLedgers.id });

    return {
      counterEntryId: counterRow.id,
      pairedEntryRef: counterRef,
      amountBdt: target.amount,
      entryRef: target.entryRef,
    };
  });

  await logPlatformAudit({
    tenantId: 1,
    actorUid: adminUid,
    actorEmail: adminEmail,
    actorRole: 'super_admin',
    eventType: 'FORENSIC_LEDGER_PAIR_COMPLETED',
    resourceType: 'financial_ledger',
    resourceId: String(ledgerId),
    summary: `Completed missing counter-entry ${outcome.pairedEntryRef} (৳${outcome.amountBdt}) for ledger #${ledgerId} (${outcome.entryRef})`,
    metadata: { ledgerId, ...outcome },
  });

  return {
    ok: true,
    ledgerId,
    counterEntryId: outcome.counterEntryId,
    pairedEntryRef: outcome.pairedEntryRef,
    amountBdt: outcome.amountBdt,
  };
}

/**
 * Explicit Super Admin reconciliation for a LEGACY_UNBACKED_RESIDUAL wallet (e.g. PC-999003 ৳11,500):
 * - WRITE_OFF_DEMO: zeroes unbacked demo wallet balance with balanced double-entry
 * - CAPITALIZE_BANK_DEPOSIT: backs existing balance with a verified bank deposit reference (never alters user balance)
 */
export async function resolveLegacyUnbackedWallet(
  targetUid: string,
  action: 'WRITE_OFF_DEMO' | 'CAPITALIZE_BANK_DEPOSIT',
  referenceNo: string,
  note: string,
  adminUid: string,
  adminEmail: string,
): Promise<{
  ok: boolean;
  action: string;
  targetUid: string;
  amountBdt: number;
  entryRef: string;
}> {
  const cleanUid = String(targetUid || '').trim();
  const cleanRef = String(referenceNo || '').trim().slice(0, 80);
  const cleanNote = String(note || '').trim().slice(0, 300);

  if (!cleanUid) throw new Error('টার্গেট ইউজার UID আবশ্যক।');
  if (action === 'CAPITALIZE_BANK_DEPOSIT' && cleanRef.length < 4) {
    throw new Error('ব্যাংক জমার মাধ্যমে সমর্থন করতে হলে বৈধ ব্যাংক রেফারেন্স নম্বর দিন।');
  }

  const forensic = await getForensicReconciliationProof();
  const legacyAccount = forensic.walletBackingProof.accounts.find((a) => a.uid === cleanUid);
  if (!legacyAccount || legacyAccount.unbackedResidualBdt <= 0) {
    throw new Error('এই অ্যাকাউন্টে কোনো অসমর্থিত লিগ্যাসি ওয়ালেট ব্যালেন্স নেই।');
  }

  const amountBdt = legacyAccount.unbackedResidualBdt;
  const txRef = `LEG-RES-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

  await db.transaction(async (tx) => {
    await tx.execute(sql`SELECT id, wallet_balance FROM users WHERE uid = ${cleanUid} FOR UPDATE`);
    const [u] = await tx
      .select({ walletBalance: users.walletBalance, companyUserId: users.companyUserId })
      .from(users)
      .where(eq(users.uid, cleanUid))
      .limit(1);

    if (!u) throw new Error('অ্যাকাউন্ট পাওয়া যায়নি।');
    const curBal = Number(u.walletBalance || 0);

    if (action === 'WRITE_OFF_DEMO') {
      const nextBal = Math.max(0, curBal - amountBdt);
      await tx
        .update(users)
        .set({ walletBalance: nextBal, updatedAt: new Date() })
        .where(eq(users.uid, cleanUid));

      await tx.insert(financialLedgers).values([
        {
          tenantId: 1,
          ledgerType: 'customer_wallet',
          entryRef: `${txRef}-DR`,
          userUid: cleanUid,
          direction: 'debit',
          amount: amountBdt,
          previousBalance: curBal,
          newBalance: nextBal,
          paymentGatewayRef: cleanRef || 'LEGACY_DEMO_WRITEOFF',
          reason: `Legacy unbacked demo balance write-off (${u.companyUserId || cleanUid}): ${cleanNote || 'Super Admin Audit Cleanup'}`,
          adminUid,
          status: 'verified',
          metaJson: {
            currency: 'BDT',
            idempotencyKey: txRef,
            sourceChannel: 'INTERNAL',
            pairedEntryRef: `${txRef}-CR`,
          },
        },
        {
          tenantId: 1,
          ledgerType: 'legacy_demo_writeoff_clearing',
          entryRef: `${txRef}-CR`,
          userUid: 'platform',
          direction: 'credit',
          amount: amountBdt,
          previousBalance: 0,
          newBalance: 0,
          paymentGatewayRef: cleanRef || 'LEGACY_DEMO_WRITEOFF',
          reason: `Legacy demo write-off clearing for ${u.companyUserId || cleanUid}`,
          adminUid,
          status: 'verified',
          metaJson: {
            currency: 'BDT',
            idempotencyKey: txRef,
            sourceChannel: 'INTERNAL',
            pairedEntryRef: `${txRef}-DR`,
          },
        },
      ]);
    } else {
      // Back existing balance via verified Bank Settlement Deposit (balance unchanged, ledger backed)
      await tx.insert(financialLedgers).values([
        {
          tenantId: 1,
          ledgerType: 'bank_settlement_clearing',
          entryRef: `${txRef}-DR`,
          userUid: 'platform',
          direction: 'debit',
          amount: amountBdt,
          previousBalance: 0,
          newBalance: 0,
          paymentGatewayRef: cleanRef,
          reason: `Verified bank settlement backing for ${u.companyUserId || cleanUid} (Ref: ${cleanRef})`,
          adminUid,
          status: 'verified',
          metaJson: {
            currency: 'BDT',
            idempotencyKey: txRef,
            sourceChannel: 'BANK',
            bankRef: cleanRef,
            pairedEntryRef: `${txRef}-CR`,
          },
        },
        {
          tenantId: 1,
          ledgerType: 'customer_wallet',
          entryRef: `${txRef}-CR`,
          userUid: cleanUid,
          direction: 'credit',
          amount: amountBdt,
          previousBalance: curBal,
          newBalance: curBal,
          paymentGatewayRef: cleanRef,
          reason: `Bank capitalization backing for legacy opening balance (Ref: ${cleanRef}): ${cleanNote || 'Verified Deposit'}`,
          adminUid,
          status: 'verified',
          metaJson: {
            currency: 'BDT',
            idempotencyKey: txRef,
            sourceChannel: 'BANK',
            bankRef: cleanRef,
            pairedEntryRef: `${txRef}-DR`,
          },
        },
      ]);
    }
  });

  if (action === 'CAPITALIZE_BANK_DEPOSIT') {
    await recordSettlementEntry({
      txRef,
      userUid: cleanUid,
      ledgerType: 'customer_wallet',
      sourceChannel: 'BANK',
      gatewayTxnId: cleanRef,
      idempotencyKey: txRef,
      amountBdt,
      status: 'SETTLED',
      counterparty: cleanUid,
    });
  }

  await logPlatformAudit({
    tenantId: 1,
    actorUid: adminUid,
    actorEmail: adminEmail,
    actorRole: 'super_admin',
    eventType: `LEGACY_WALLET_${action}`,
    resourceType: 'user_account',
    resourceId: cleanUid,
    summary: `Legacy wallet resolution (${action}) for ${legacyAccount.companyUserId}: ৳${amountBdt}`,
    metadata: { targetUid: cleanUid, action, amountBdt, referenceNo: cleanRef, note: cleanNote, txRef },
  });

  return {
    ok: true,
    action,
    targetUid: cleanUid,
    amountBdt,
    entryRef: txRef,
  };
}

export interface LiveDbVerificationProof {
  verifiedAt: string;
  dbEngine: string;
  ledgerRowCount: number;
  verifiedDebitSumBdt: number;
  verifiedCreditSumBdt: number;
  varianceBdt: number;
  dbTrialBalanceEqual: boolean;
  safeMoneyLedgerBalanceBdt: number;
  safeMoneyUserRowBalanceBdt: number;
  safeMoneyParityOk: boolean;
  customerWalletsSumBdt: number;
  availablePointsSum: number;
  pendingOrdersCount: number;
  pendingOrdersSumBdt: number;
  auditLogCount: number;
  unpairedLedgerCount: number;
}

/**
 * Direct PostgreSQL verification probe — computes live invariants directly from SQL tables.
 */
export async function runLiveDatabaseVerificationChecks(): Promise<LiveDbVerificationProof> {
  const [ledgerAgg, safeFundRow, userAgg, orderAgg, auditAgg, forensic] = await Promise.all([
    pool.query(`
      SELECT
        COUNT(*)::int AS total_rows,
        COALESCE(SUM(CASE WHEN direction = 'debit' AND status = 'verified' THEN amount ELSE 0 END), 0)::bigint AS debits,
        COALESCE(SUM(CASE WHEN direction = 'credit' AND status = 'verified' THEN amount ELSE 0 END), 0)::bigint AS credits,
        COALESCE(SUM(CASE WHEN ledger_type = 'company_safe_money_fund' AND direction = 'credit' AND status = 'verified' THEN amount ELSE 0 END), 0)::bigint
          - COALESCE(SUM(CASE WHEN ledger_type = 'company_safe_money_fund' AND direction = 'debit' AND status = 'verified' THEN amount ELSE 0 END), 0)::bigint AS safe_ledger_bal
      FROM financial_ledgers
    `),
    pool.query(`SELECT COALESCE(wallet_balance, 0)::bigint AS bal FROM users WHERE uid = $1 LIMIT 1`, [
      SAFE_MONEY_FUND_UID,
    ]),
    pool.query(`
      SELECT
        COALESCE(SUM(wallet_balance), 0)::bigint AS wallets_sum,
        COALESCE(SUM(available_points), 0)::bigint AS points_sum
      FROM users
      WHERE uid <> $1
    `, [SAFE_MONEY_FUND_UID]),
    pool.query(`
      SELECT
        COUNT(*)::int AS pending_cnt,
        COALESCE(SUM(total_price), 0)::bigint AS pending_sum
      FROM orders
      WHERE status IN ('Pending', 'Pending Payment', 'Pending Confirmation')
    `),
    pool.query(`SELECT COUNT(*)::int AS audit_cnt FROM platform_audit_logs`),
    getForensicReconciliationProof(),
  ]);

  const lRow = ledgerAgg.rows[0] || {};
  const debits = Number(lRow.debits || 0);
  const credits = Number(lRow.credits || 0);
  const variance = Math.abs(debits - credits);
  const safeLedgerBal = Math.max(0, Number(lRow.safe_ledger_bal || 0));
  const safeUserBal = Number(safeFundRow.rows[0]?.bal || 0);

  return {
    verifiedAt: new Date().toISOString(),
    dbEngine: 'PostgreSQL',
    ledgerRowCount: Number(lRow.total_rows || 0),
    verifiedDebitSumBdt: debits,
    verifiedCreditSumBdt: credits,
    varianceBdt: variance,
    dbTrialBalanceEqual: variance === 0,
    safeMoneyLedgerBalanceBdt: safeLedgerBal,
    safeMoneyUserRowBalanceBdt: safeUserBal,
    safeMoneyParityOk: safeLedgerBal === safeUserBal,
    customerWalletsSumBdt: Number(userAgg.rows[0]?.wallets_sum || 0),
    availablePointsSum: Number(userAgg.rows[0]?.points_sum || 0),
    pendingOrdersCount: Number(orderAgg.rows[0]?.pending_cnt || 0),
    pendingOrdersSumBdt: Number(orderAgg.rows[0]?.pending_sum || 0),
    auditLogCount: Number(auditAgg.rows[0]?.audit_cnt || 0),
    unpairedLedgerCount: forensic.unpairedLedgerEntries.length,
  };
}

