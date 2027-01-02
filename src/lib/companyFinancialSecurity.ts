import { eq, and, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { users } from '../db/schema.ts';
import { financialLedgers } from '../db/platformSchema.ts';
import { platformAuditLogs } from '../db/saasSchema.ts';
import { kvGet, kvSet, KV_KEYS } from './kvStore.ts';
import { verifyMasterSecurityPin } from './superAdminMfa.ts';

export type VerificationLevel = 'tier_0_unverified' | 'tier_1_kyc_basic' | 'tier_2_verified' | 'tier_3_corporate';
export type RiskLevel = 'low' | 'medium' | 'high' | 'critical';
export type ApprovalStatus = 'approved' | 'pending_approval' | 'restricted' | 'frozen';

export interface AccountFinancialProfile {
  uid: string;
  displayName: string;
  role: string;
  hierarchyTier: string;
  kycStatus: string;
  availableBalance: number;
  pendingBalance: number;
  dailyTransferLimit: number;
  weeklyTransferLimit: number;
  monthlyTransferLimit: number;
  singleTransactionLimit: number;
  remainingDailyLimit: number;
  remainingWeeklyLimit: number;
  remainingMonthlyLimit: number;
  accountVerificationLevel: VerificationLevel;
  accountRiskLevel: RiskLevel;
  companyApprovalStatus: ApprovalStatus;
  isFrozen: boolean;
  frozenReason: string;
  consecutiveOverlimitAttempts: number;
  coolingOffUntil: string | null;
}

export interface SecurityViolationAttemptRecord {
  uid: string;
  count: number;
  lastAttemptAt: string;
  lastRequestedAmount: number;
  lastLimit: number;
  history: Array<{
    amount: number;
    limit: number;
    timestamp: string;
    reason: string;
  }>;
}

import { getCompanyTreasury } from './treasuryService.ts';

export interface PendingTransferApproval {
  id: string;
  transferType: 'points' | 'wallet_tx' | 'emergency_unfreeze';
  senderUid: string;
  senderName: string;
  senderEmail?: string;
  senderIdentityFingerprint?: string;
  recipientIdentifier: string;
  amount: number;
  note: string;
  requestedAt: string;
  status: 'pending' | 'approved' | 'rejected' | 'consumed';
  approvals: Array<{
    approverUid: string;
    approverName: string;
    approverEmail?: string;
    approverIdentityFingerprint?: string;
    approvedAt: string;
  }>;
  requiredApprovals: number;
}

export interface EmergencyFreezeState {
  active: boolean;
  reason: string;
  activatedBy: string;
  activatedAt: string | null;
}

export interface CompanyFinancialSecurityStatus {
  companyAvailableBalance: number;
  companyReserveBalance: number;
  totalOutgoingTransfersToday: number;
  dailyTransferLimit: number;
  remainingDailyLimit: number;
  pendingApprovalsCount: number;
  largeTransferAttemptsCount: number;
  suspiciousTransactionsCount: number;
  kycPendingAccountsCount: number;
  frozenAccountsCount: number;
  securityAlertsCount: number;
  emergencyFreezeActive: boolean;
  emergencyFreezeReason: string;
  lastEmergencyFreezeBy: string;
  lastEmergencyFreezeAt: string | null;
  recentAuditLogs: Array<{ id: number; action: string; actor: string; details: string; timestamp: string }>;
  pendingApprovals: PendingTransferApproval[];
  frozenAccountsList: Array<{ uid: string; reason: string; frozenAt: string }>;
}

export const BASELINE_LIMITS_BY_TIER_AND_KYC: Record<
  string,
  { single: number; daily: number; weekly: number; monthly: number }
> = {
  // Unverified / Tier 0
  unverified: { single: 100, daily: 250, weekly: 1000, monthly: 3000 },
  // Basic KYC Customer
  customer_kyc: { single: 1000, daily: 2500, weekly: 10000, monthly: 25000 },
  // Customer Verified Standard
  customer_verified: { single: 10000, daily: 25000, weekly: 100000, monthly: 250000 },
  // Field Operations (Village, Ward, Union)
  field_operator: { single: 25000, daily: 50000, weekly: 200000, monthly: 500000 },
  // Dealer / Thana
  dealer_thana: { single: 100000, daily: 250000, weekly: 1000000, monthly: 2500000 },
  // District & Division
  district_division: { single: 500000, daily: 1000000, weekly: 3000000, monthly: 10000000 },
  // Corporate / Head Office / Ownership
  corporate_ownership: { single: 1000000, daily: 5000000, weekly: 15000000, monthly: 40000000 },
};

/**
 * Resolves limits configuration for a given user profile.
 */
export function resolveTierLimitsConfig(tier: string, kycStatus: string): {
  single: number;
  daily: number;
  weekly: number;
  monthly: number;
  verificationLevel: VerificationLevel;
} {
  const normTier = String(tier || 'customer').toLowerCase();
  const isKyc = String(kycStatus || '').toLowerCase() === 'verified';

  if (normTier === 'company_ownership' || normTier === 'head_office') {
    return { ...BASELINE_LIMITS_BY_TIER_AND_KYC.corporate_ownership, verificationLevel: 'tier_3_corporate' };
  }
  if (normTier === 'division' || normTier === 'divisional_depot' || normTier === 'district') {
    return { ...BASELINE_LIMITS_BY_TIER_AND_KYC.district_division, verificationLevel: 'tier_2_verified' };
  }
  if (normTier === 'dealer' || normTier === 'thana') {
    return { ...BASELINE_LIMITS_BY_TIER_AND_KYC.dealer_thana, verificationLevel: 'tier_2_verified' };
  }
  if (normTier === 'union' || normTier === 'ward' || normTier === 'village' || normTier === 'marketing_team') {
    return { ...BASELINE_LIMITS_BY_TIER_AND_KYC.field_operator, verificationLevel: isKyc ? 'tier_2_verified' : 'tier_1_kyc_basic' };
  }
  if (isKyc) {
    return { ...BASELINE_LIMITS_BY_TIER_AND_KYC.customer_verified, verificationLevel: 'tier_2_verified' };
  }
  return { ...BASELINE_LIMITS_BY_TIER_AND_KYC.unverified, verificationLevel: 'tier_0_unverified' };
}

/**
 * Checks if emergency financial freeze is currently active.
 */
export async function getEmergencyFreezeState(): Promise<EmergencyFreezeState> {
  return await kvGet<EmergencyFreezeState>(KV_KEYS.EMERGENCY_FINANCIAL_FREEZE, {
    active: false,
    reason: '',
    activatedBy: '',
    activatedAt: null,
  });
}

/**
 * Toggles emergency financial freeze platform-wide.
 */
export async function setEmergencyFinancialFreeze(
  active: boolean,
  reason: string,
  actorUid: string,
): Promise<EmergencyFreezeState> {
  const next: EmergencyFreezeState = {
    active,
    reason: active ? reason || 'Company Emergency Outbound Financial Freeze Active' : '',
    activatedBy: actorUid,
    activatedAt: active ? new Date().toISOString() : null,
  };
  await kvSet(KV_KEYS.EMERGENCY_FINANCIAL_FREEZE, next, 'Emergency Financial Freeze State', actorUid);

  try {
    await db.insert(platformAuditLogs).values({
      actorUid: actorUid || 'super_admin',
      actorEmail: actorUid || 'super_admin',
      actorRole: 'super_admin',
      eventType: active ? 'EMERGENCY_FREEZE_ACTIVATED' : 'EMERGENCY_FREEZE_DEACTIVATED',
      resourceType: 'company_financial_security',
      resourceId: 'global',
      summary: `Emergency Financial Freeze was ${active ? 'ACTIVATED' : 'DEACTIVATED'} by ${actorUid}. Reason: ${reason}`,
      metadataJson: { active, reason, actorUid },
    });
  } catch (e) {
    console.error('Failed to write audit log for emergency freeze:', e);
  }

  return next;
}

/**
 * Gets map of frozen accounts.
 */
export async function getFrozenAccountsMap(): Promise<Record<string, { reason: string; frozenAt: string }>> {
  return await kvGet<Record<string, { reason: string; frozenAt: string }>>(KV_KEYS.FROZEN_ACCOUNTS, {});
}

/**
 * Freezes or unfreezes a specific account.
 */
export async function setAccountFreeze(
  uid: string,
  freeze: boolean,
  reason: string,
  actorUid: string,
): Promise<void> {
  const currentMap = await getFrozenAccountsMap();
  if (freeze) {
    currentMap[uid] = {
      reason: reason || 'Company Anti-Theft / Financial Security Policy Freeze',
      frozenAt: new Date().toISOString(),
    };
  } else {
    delete currentMap[uid];
    // Reset attempt records on unfreeze
    const attemptsMap = await kvGet<Record<string, SecurityViolationAttemptRecord>>(
      KV_KEYS.SECURITY_VIOLATION_ATTEMPTS,
      {},
    );
    if (attemptsMap[uid]) {
      delete attemptsMap[uid];
      await kvSet(KV_KEYS.SECURITY_VIOLATION_ATTEMPTS, attemptsMap, 'Security Violation Attempts', actorUid);
    }
  }
  await kvSet(KV_KEYS.FROZEN_ACCOUNTS, currentMap, 'Frozen Accounts Map', actorUid);

  try {
    await db.insert(platformAuditLogs).values({
      actorUid: actorUid || 'super_admin',
      actorEmail: actorUid || 'super_admin',
      actorRole: 'super_admin',
      eventType: freeze ? 'ACCOUNT_FINANCIAL_FREEZE' : 'ACCOUNT_FINANCIAL_UNFREEZE',
      resourceType: 'user_account',
      resourceId: uid,
      summary: `Account ${uid} was ${freeze ? 'FROZEN' : 'UNFROZEN'} by ${actorUid}. Reason: ${reason}`,
      metadataJson: { uid, freeze, reason, actorUid },
    });
  } catch (e) {
    console.error('Failed to log account freeze:', e);
  }
}

/**
 * Evaluates full account financial profile and remaining limits.
 */
export async function getAccountFinancialProfile(
  uid: string,
  userRow?: {
    displayName?: string;
    role?: string;
    hierarchyTier?: string;
    kycStatus?: string;
    availablePoints?: number;
    walletBalance?: number;
  },
): Promise<AccountFinancialProfile> {
  let targetUser = userRow;
  if (!targetUser) {
    const [dbUser] = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    targetUser = dbUser;
  }

  const displayName = targetUser?.displayName || 'User';
  const role = targetUser?.role || 'customer';
  const hierarchyTier = targetUser?.hierarchyTier || 'customer';
  const kycStatus = targetUser?.kycStatus || 'Unverified';
  const availableBalance = Number(targetUser?.availablePoints ?? targetUser?.walletBalance ?? 0);

  const limitsConfig = resolveTierLimitsConfig(hierarchyTier, kycStatus);
  const frozenMap = await getFrozenAccountsMap();
  const isFrozen = Boolean(frozenMap[uid]);
  const frozenReason = frozenMap[uid]?.reason || '';

  // Calculate today's, this week's, and this month's outbound transfers across points, wallet debits, withdrawals, and company payments
  const [windowUsage] = await db
    .select({
      todayTotal: sql<number>`COALESCE(SUM(CASE WHEN ${financialLedgers.createdAt} >= CURRENT_DATE THEN ${financialLedgers.amount} ELSE 0 END), 0)::int`,
      weekTotal: sql<number>`COALESCE(SUM(CASE WHEN ${financialLedgers.createdAt} >= (CURRENT_DATE - INTERVAL '7 days') THEN ${financialLedgers.amount} ELSE 0 END), 0)::int`,
      monthTotal: sql<number>`COALESCE(SUM(CASE WHEN ${financialLedgers.createdAt} >= (CURRENT_DATE - INTERVAL '30 days') THEN ${financialLedgers.amount} ELSE 0 END), 0)::int`,
    })
    .from(financialLedgers)
    .where(
      and(
        eq(financialLedgers.userUid, uid),
        eq(financialLedgers.direction, 'debit'),
        sql`${financialLedgers.ledgerType} in ('point_transfer', 'withdrawal_payout', 'company_payment', 'customer_wallet', 'pos_payment')`,
      ),
    );

  const todayUsed = Number(windowUsage?.todayTotal ?? 0);
  const weekUsed = Number(windowUsage?.weekTotal ?? 0);
  const monthUsed = Number(windowUsage?.monthTotal ?? 0);

  const remainingDaily = Math.max(0, limitsConfig.daily - todayUsed);
  const remainingWeekly = Math.max(0, limitsConfig.weekly - weekUsed);
  const remainingMonthly = Math.max(0, limitsConfig.monthly - monthUsed);

  // Attempt violation records
  const attemptsMap = await kvGet<Record<string, SecurityViolationAttemptRecord>>(
    KV_KEYS.SECURITY_VIOLATION_ATTEMPTS,
    {},
  );
  const consecutiveAttempts = attemptsMap[uid]?.count || 0;

  let riskLevel: RiskLevel = 'low';
  if (isFrozen || consecutiveAttempts >= 3) riskLevel = 'critical';
  else if (consecutiveAttempts === 2) riskLevel = 'high';
  else if (consecutiveAttempts === 1 || kycStatus.toLowerCase() !== 'verified') riskLevel = 'medium';

  let approvalStatus: ApprovalStatus = 'approved';
  if (isFrozen) approvalStatus = 'frozen';
  else if (riskLevel === 'high') approvalStatus = 'restricted';
  else if (limitsConfig.verificationLevel === 'tier_0_unverified') approvalStatus = 'pending_approval';

  return {
    uid,
    displayName,
    role,
    hierarchyTier,
    kycStatus,
    availableBalance,
    pendingBalance: 0,
    dailyTransferLimit: limitsConfig.daily,
    weeklyTransferLimit: limitsConfig.weekly,
    monthlyTransferLimit: limitsConfig.monthly,
    singleTransactionLimit: limitsConfig.single,
    remainingDailyLimit: remainingDaily,
    remainingWeeklyLimit: remainingWeekly,
    remainingMonthlyLimit: remainingMonthly,
    accountVerificationLevel: limitsConfig.verificationLevel,
    accountRiskLevel: riskLevel,
    companyApprovalStatus: approvalStatus,
    isFrozen,
    frozenReason,
    consecutiveOverlimitAttempts: consecutiveAttempts,
    coolingOffUntil: null,
  };
}

export function normalizeCanonicalEmail(rawEmail?: string | null): string {
  const clean = String(rawEmail || '').trim().toLowerCase();
  if (!clean || !clean.includes('@')) return clean;
  const [localPart, domain] = clean.split('@');
  if (domain === 'gmail.com' || domain === 'googlemail.com') {
    const base = localPart.split('+')[0].replace(/\./g, '');
    return `${base}@gmail.com`;
  }
  return `${localPart.split('+')[0]}@${domain}`;
}

export async function buildIdentityFingerprint(uid: string, emailHint?: string): Promise<{
  uid: string;
  canonicalEmail: string;
  phone: string;
  nidHash: string;
  digitalCommNumber: string;
  displayName: string;
}> {
  const [u] = await db
    .select({
      uid: users.uid,
      email: users.email,
      phone: users.phone,
      nidHash: users.nidHash,
      digitalCommNumber: users.digitalCommNumber,
      displayName: users.displayName,
    })
    .from(users)
    .where(eq(users.uid, uid))
    .limit(1);

  return {
    uid,
    canonicalEmail: normalizeCanonicalEmail(u?.email || emailHint || ''),
    phone: String(u?.phone || '').replace(/\D/g, ''),
    nidHash: String(u?.nidHash || '').trim(),
    digitalCommNumber: String(u?.digitalCommNumber || '').trim(),
    displayName: u?.displayName || uid,
  };
}

export function isSamePersonIdentity(
  a: { uid: string; canonicalEmail: string; phone: string; nidHash: string; digitalCommNumber: string },
  b: { uid: string; canonicalEmail: string; phone: string; nidHash: string; digitalCommNumber: string },
): { same: boolean; reason?: string } {
  if (a.uid && b.uid && a.uid === b.uid) {
    return { same: true, reason: 'একই ব্যবহারকারী (UID) নিজের অনুরোধে দ্বিতীয় অনুমোদন দিতে পারবেন না।' };
  }
  if (a.canonicalEmail && b.canonicalEmail && a.canonicalEmail === b.canonicalEmail) {
    return { same: true, reason: 'একই ব্যক্তির ইমেইল বা ইমেইল অ্যালিয়াস দিয়ে দ্বিতীয় অনুমোদন দেওয়া যাবে না।' };
  }
  if (a.phone && b.phone && a.phone.length >= 6 && a.phone === b.phone) {
    return { same: true, reason: 'একই মোবাইল নম্বর যুক্ত দ্বিতীয় অ্যাকাউন্ট অনুমোদন দিতে পারবেন না।' };
  }
  if (a.nidHash && b.nidHash && a.nidHash === b.nidHash) {
    return { same: true, reason: 'একই জাতীয় পরিচয়পত্র (NID) দিয়ে একাধিক পরিচয়ে অনুমোদন দেওয়া নিষিদ্ধ।' };
  }
  if (a.digitalCommNumber && b.digitalCommNumber && a.digitalCommNumber === b.digitalCommNumber) {
    return { same: true, reason: 'একই ডিজিটাল কমিউনিকেশন নম্বর দিয়ে দ্বিতীয় অনুমোদন দেওয়া যাবে না।' };
  }
  return { same: false };
}

export async function createOrGetMultiPersonApproval(input: {
  transferType: 'points' | 'wallet_tx' | 'emergency_unfreeze';
  senderUid: string;
  senderName: string;
  senderEmail?: string;
  recipientIdentifier: string;
  amount: number;
  note: string;
}): Promise<PendingTransferApproval> {
  const map = await kvGet<Record<string, PendingTransferApproval>>(KV_KEYS.COMPANY_PENDING_APPROVALS, {});
  const existing = Object.values(map).find(
    (p) =>
      p.status === 'pending' &&
      p.transferType === input.transferType &&
      p.senderUid === input.senderUid &&
      p.recipientIdentifier === input.recipientIdentifier &&
      p.amount === input.amount,
  );
  if (existing) return existing;

  const fp = await buildIdentityFingerprint(input.senderUid, input.senderEmail);
  const id = `APR-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
  const reqItem: PendingTransferApproval = {
    id,
    transferType: input.transferType,
    senderUid: input.senderUid,
    senderName: input.senderName || fp.displayName,
    senderEmail: fp.canonicalEmail,
    senderIdentityFingerprint: JSON.stringify(fp),
    recipientIdentifier: input.recipientIdentifier,
    amount: input.amount,
    note: input.note,
    requestedAt: new Date().toISOString(),
    status: 'pending',
    approvals: [],
    requiredApprovals: 2,
  };
  map[id] = reqItem;
  await kvSet(KV_KEYS.COMPANY_PENDING_APPROVALS, map, 'Company Pending Multi-Person Approvals', input.senderUid);

  try {
    await db.insert(platformAuditLogs).values({
      actorUid: input.senderUid,
      actorEmail: fp.canonicalEmail || input.senderUid,
      actorRole: 'admin',
      eventType: 'MULTI_PERSON_APPROVAL_REQUESTED',
      resourceType: 'company_financial_security',
      resourceId: id,
      summary: `Multi-Person Approval requested (${id}) for ${input.transferType}: ${input.amount} -> ${input.recipientIdentifier}`,
      metadataJson: { id, transferType: input.transferType, amount: input.amount, recipientIdentifier: input.recipientIdentifier },
    });
  } catch (e) {
    console.error('Failed to audit approval request:', e);
  }

  return reqItem;
}

export async function decideMultiPersonApproval(input: {
  approvalId: string;
  decision: 'approved' | 'rejected';
  approverUid: string;
  approverEmail?: string;
  approverName?: string;
}): Promise<{ ok: true; approval: PendingTransferApproval } | { ok: false; status: number; code: string; error: string }> {
  const map = await kvGet<Record<string, PendingTransferApproval>>(KV_KEYS.COMPANY_PENDING_APPROVALS, {});
  const item = map[input.approvalId];
  if (!item) {
    return { ok: false, status: 404, code: 'APPROVAL_NOT_FOUND', error: 'অনুমোদন অনুরোধটি পাওয়া যায়নি।' };
  }
  if (item.status !== 'pending') {
    return { ok: false, status: 400, code: 'APPROVAL_ALREADY_DECIDED', error: `এই অনুরোধটি ইতিমধ্যেই '${item.status}' অবস্থায় রয়েছে।` };
  }

  const approverFp = await buildIdentityFingerprint(input.approverUid, input.approverEmail);
  let requesterFp = {
    uid: item.senderUid,
    canonicalEmail: normalizeCanonicalEmail(item.senderEmail || ''),
    phone: '',
    nidHash: '',
    digitalCommNumber: '',
  };
  if (item.senderIdentityFingerprint) {
    try {
      requesterFp = JSON.parse(item.senderIdentityFingerprint);
    } catch {
      // ignore parse fallback
    }
  } else {
    requesterFp = await buildIdentityFingerprint(item.senderUid, item.senderEmail);
  }

  // Strictly block requester from approving own request (even via secondary email/phone/NID)
  const sameAsRequester = isSamePersonIdentity(requesterFp, approverFp);
  if (sameAsRequester.same && input.decision === 'approved') {
    try {
      await db.insert(platformAuditLogs).values({
        actorUid: input.approverUid,
        actorEmail: approverFp.canonicalEmail || input.approverUid,
        actorRole: 'admin',
        eventType: 'DUPLICATE_PERSON_APPROVAL_BLOCKED',
        resourceType: 'company_financial_security',
        resourceId: item.id,
        summary: `Blocked self/duplicate-identity approval attempt by ${input.approverUid} on ${item.id}: ${sameAsRequester.reason}`,
        metadataJson: { approvalId: item.id, requesterUid: item.senderUid, approverUid: input.approverUid },
      });
    } catch {
      // non-fatal
    }
    return {
      ok: false,
      status: 403,
      code: 'DUPLICATE_PERSON_APPROVAL_BLOCKED',
      error: sameAsRequester.reason || 'প্রস্তাবকারী নিজে বা একই পরিচয়ের অন্য অ্যাকাউন্ট দিয়ে অনুমোদন দিতে পারবেন না।',
    };
  }

  // Strictly block duplicate vote from the same person among existing approvers
  for (const prev of item.approvals || []) {
    let prevFp = {
      uid: prev.approverUid,
      canonicalEmail: normalizeCanonicalEmail(prev.approverEmail || ''),
      phone: '',
      nidHash: '',
      digitalCommNumber: '',
    };
    if (prev.approverIdentityFingerprint) {
      try {
        prevFp = JSON.parse(prev.approverIdentityFingerprint);
      } catch {
        // ignore
      }
    }
    const sameAsPrev = isSamePersonIdentity(prevFp, approverFp);
    if (sameAsPrev.same) {
      return {
        ok: false,
        status: 403,
        code: 'DUPLICATE_PERSON_APPROVAL_BLOCKED',
        error: sameAsPrev.reason || 'একই ব্যক্তি একাধিকবার বা ভিন্ন পরিচয়ে একই লেনদেন অনুমোদন করতে পারবেন না।',
      };
    }
  }

  if (input.decision === 'rejected') {
    item.status = 'rejected';
  } else {
    item.approvals.push({
      approverUid: input.approverUid,
      approverName: input.approverName || approverFp.displayName,
      approverEmail: approverFp.canonicalEmail,
      approverIdentityFingerprint: JSON.stringify(approverFp),
      approvedAt: new Date().toISOString(),
    });
    // Requester count (1) + distinct independent approvers >= requiredApprovals (2)
    if (1 + item.approvals.length >= item.requiredApprovals) {
      item.status = 'approved';
    }
  }

  map[item.id] = item;
  await kvSet(KV_KEYS.COMPANY_PENDING_APPROVALS, map, 'Company Pending Multi-Person Approvals', input.approverUid);

  try {
    await db.insert(platformAuditLogs).values({
      actorUid: input.approverUid,
      actorEmail: approverFp.canonicalEmail || input.approverUid,
      actorRole: 'admin',
      eventType: item.status === 'approved' ? 'MULTI_PERSON_APPROVAL_GRANTED' : 'MULTI_PERSON_APPROVAL_REJECTED',
      resourceType: 'company_financial_security',
      resourceId: item.id,
      summary: `Multi-Person Approval ${item.id} ${item.status} by distinct co-signer ${input.approverUid}`,
      metadataJson: { approvalId: item.id, status: item.status, approvalsCount: item.approvals.length },
    });
  } catch (e) {
    console.error('Failed to audit approval decision:', e);
  }

  return { ok: true, approval: item };
}

/**
 * PART 5: Large Amount Detection & Anti-Theft Validation Engine
 * 1st attempt over limit: Reject -> "Company Permission Required" + Audit log
 * 2nd attempt over limit: Reject + Security warning + Additional verification required
 * 3rd attempt over limit: Temporarily FREEZE outbound transfers for that specific account + Security Alert
 */
export async function evaluateTransferSecurityAndAntiTheft(input: {
  senderUid: string;
  senderTier: string;
  senderKycStatus: string;
  amount: number;
  currentAvailableBalance: number;
  recipientIdentifier: string;
  isCompanyAccount?: boolean;
  isSuperAdmin?: boolean;
  isRootOwner?: boolean;
  pendingApprovalId?: string;
}): Promise<{
  allowed: boolean;
  statusCode: number;
  code: string;
  error?: string;
  profile: AccountFinancialProfile;
  requiresMultiApproval?: boolean;
  approvalRequestId?: string;
}> {
  // 1. Check Global Emergency Financial Freeze
  const freezeState = await getEmergencyFreezeState();
  if (freezeState.active) {
    const profile = await getAccountFinancialProfile(input.senderUid);
    return {
      allowed: false,
      statusCode: 403,
      code: 'EMERGENCY_FINANCIAL_FREEZE_ACTIVE',
      error: `কোম্পানির আর্থিক নিরাপত্তা নীতিমালার অধীনে বহির্গামী ট্রান্সফার সিস্টেম সাময়িকভাবে স্থগিত রয়েছে। কারণ: ${freezeState.reason}`,
      profile,
    };
  }

  const profile = await getAccountFinancialProfile(input.senderUid, {
    hierarchyTier: input.senderTier,
    kycStatus: input.senderKycStatus,
    availablePoints: input.currentAvailableBalance,
  });

  // 2. Check if this specific account is frozen
  if (profile.isFrozen) {
    return {
      allowed: false,
      statusCode: 403,
      code: 'ACCOUNT_FROZEN_ANTI_THEFT',
      error: `নিরাপত্তা সতর্কতার কারণে আপনার অ্যাকাউন্টের বহির্গামী ট্রান্সফার সাময়িকভাবে স্থগিত (ফ্রিজ) রয়েছে। (${profile.frozenReason})। অনুমোদনের জন্য কোম্পানির সিকিউরিটি অথরিটির সাথে যোগাযোগ করুন।`,
      profile,
    };
  }

  // 3. Company Account Protection (PART 4):
  // Prohibit transferring 100% of company balance at once & enforce 20% single-tx cap.
  // Super Admin alone CANNOT bypass Multi-Person Approval (> 100,000 pts).
  if (input.isCompanyAccount || input.senderTier === 'company_ownership') {
    if (input.currentAvailableBalance > 0 && input.amount >= input.currentAvailableBalance) {
      return {
        allowed: false,
        statusCode: 400,
        code: 'COMPANY_FULL_BALANCE_DRAIN_PROHIBITED',
        error: 'কোম্পানি প্রোটেকশন পলিসি: কোম্পানির সম্পূর্ণ ব্যালেন্স একবারে স্থানান্তর করা সম্পূর্ণ নিষিদ্ধ। দৈনন্দিন পরিচালনা ও রিজার্ভ ব্যালেন্স পৃথক রাখা বাধ্যতামূলক।',
        profile,
      };
    }
    const maxSingle20Pct = Math.floor(input.currentAvailableBalance * 0.20);
    if (input.currentAvailableBalance > 0 && input.amount > maxSingle20Pct && maxSingle20Pct >= 1) {
      return {
        allowed: false,
        statusCode: 403,
        code: 'COMPANY_20_PERCENT_CAP_EXCEEDED',
        error: `কোম্পানি সুরক্ষা নীতি: একক লেনদেনে কোম্পানি ব্যালেন্সের সর্বোচ্চ ২০% (${maxSingle20Pct.toLocaleString('en-US')}) এর বেশি স্থানান্তর করা যাবে না।`,
        profile,
      };
    }
    // High-value company transfer (> 100,000 pts) ALWAYS requires Multi-Person Approval (even for Root Owner)
    if (input.amount > 100000) {
      const approvalsMap = await kvGet<Record<string, PendingTransferApproval>>(
        KV_KEYS.COMPANY_PENDING_APPROVALS,
        {},
      );
      const suppliedApproval = input.pendingApprovalId ? approvalsMap[input.pendingApprovalId] : undefined;
      const isApprovalValid =
        suppliedApproval &&
        suppliedApproval.status === 'approved' &&
        suppliedApproval.senderUid === input.senderUid &&
        suppliedApproval.amount === input.amount &&
        suppliedApproval.approvals.length >= 1;

      if (!isApprovalValid) {
        const pendingReq = await createOrGetMultiPersonApproval({
          transferType: 'points',
          senderUid: input.senderUid,
          senderName: profile.displayName,
          recipientIdentifier: input.recipientIdentifier,
          amount: input.amount,
          note: `Company transfer > 100,000 requiring independent co-signer`,
        });
        return {
          allowed: false,
          statusCode: 403,
          code: 'MULTI_PERSON_APPROVAL_REQUIRED',
          error: `কোম্পানি সুরক্ষা নীতি: ১,০০,০০০-এর অধিক কোম্পানি ট্রান্সফারে অন্য একজন স্বাধীন অনুমোদনকারীর (Multi-Person Approval) সম্মতি আবশ্যক। অনুরোধ আইডি: ${pendingReq.id}`,
          profile,
          requiresMultiApproval: true,
          approvalRequestId: pendingReq.id,
        };
      }
    }
  }

  // 4. Balance check
  if (input.amount > input.currentAvailableBalance) {
    return {
      allowed: false,
      statusCode: 409,
      code: 'INSUFFICIENT_BALANCE',
      error: `পর্যাপ্ত ব্যালেন্স নেই। আপনার ব্যালেন্স: ${input.currentAvailableBalance.toLocaleString('en-US')}, কিন্তু ট্রান্সফার করতে চেয়েছেন: ${input.amount.toLocaleString('en-US')}।`,
      profile,
    };
  }

  // 5. Transfer Limit Engine Check (Single, Daily, Weekly & Monthly Limits)
  const isOverSingleLimit = input.amount > profile.singleTransactionLimit;
  const isOverDailyLimit = input.amount > profile.remainingDailyLimit;
  const isOverWeeklyLimit = input.amount > profile.remainingWeeklyLimit;
  const isOverMonthlyLimit = input.amount > profile.remainingMonthlyLimit;

  if (isOverSingleLimit || isOverDailyLimit || isOverWeeklyLimit || isOverMonthlyLimit) {
    const violatedLimitValue = isOverSingleLimit
      ? profile.singleTransactionLimit
      : isOverDailyLimit
        ? profile.remainingDailyLimit
        : isOverWeeklyLimit
          ? profile.remainingWeeklyLimit
          : profile.remainingMonthlyLimit;
    const violatedReason = isOverSingleLimit
      ? 'Exceeded Single Transaction Limit'
      : isOverDailyLimit
        ? 'Exceeded Daily Transfer Limit'
        : isOverWeeklyLimit
          ? 'Exceeded Weekly Transfer Limit'
          : 'Exceeded Monthly Transfer Limit';

    // Record violation attempt
    const attemptsMap = await kvGet<Record<string, SecurityViolationAttemptRecord>>(
      KV_KEYS.SECURITY_VIOLATION_ATTEMPTS,
      {},
    );
    const existing = attemptsMap[input.senderUid] || {
      uid: input.senderUid,
      count: 0,
      lastAttemptAt: new Date().toISOString(),
      lastRequestedAmount: input.amount,
      lastLimit: violatedLimitValue,
      history: [],
    };

    const newCount = existing.count + 1;
    existing.count = newCount;
    existing.lastAttemptAt = new Date().toISOString();
    existing.lastRequestedAmount = input.amount;
    existing.lastLimit = violatedLimitValue;
    existing.history.push({
      amount: input.amount,
      limit: violatedLimitValue,
      timestamp: new Date().toISOString(),
      reason: violatedReason,
    });
    attemptsMap[input.senderUid] = existing;
    await kvSet(KV_KEYS.SECURITY_VIOLATION_ATTEMPTS, attemptsMap, 'Security Violation Attempts', input.senderUid);

    // Write security audit log
    try {
      await db.insert(platformAuditLogs).values({
        actorUid: input.senderUid,
        actorEmail: input.senderUid,
        actorRole: profile.role || 'user',
        eventType: 'TRANSFER_LIMIT_VIOLATION_ATTEMPT',
        resourceType: 'financial_security',
        resourceId: input.senderUid,
        summary: `Attempt ${newCount}: User ${input.senderUid} attempted overlimit transfer of ${input.amount} (${violatedReason}; Limit: ${violatedLimitValue}).`,
        metadataJson: {
          attempt: newCount,
          amount: input.amount,
          violatedReason,
          singleLimit: profile.singleTransactionLimit,
          remainingDaily: profile.remainingDailyLimit,
          remainingWeekly: profile.remainingWeeklyLimit,
          remainingMonthly: profile.remainingMonthlyLimit,
          senderTier: input.senderTier,
        },
      });
    } catch (e) {
      console.error('Failed to log violation audit:', e);
    }

    // 1st Attempt: Reject with "Company Permission Required"
    if (newCount === 1) {
      return {
        allowed: false,
        statusCode: 403,
        code: 'COMPANY_PERMISSION_REQUIRED',
        error: `Company Permission Required: নির্ধারিত সীমার অতিরিক্ত ট্রান্সফার অনুমোদিত নয় (${violatedReason}; একক সীমা: ${profile.singleTransactionLimit.toLocaleString('en-US')}, দৈনিক অবশিষ্ট: ${profile.remainingDailyLimit.toLocaleString('en-US')}, সাপ্তাহিক অবশিষ্ট: ${profile.remainingWeeklyLimit.toLocaleString('en-US')}, মাসিক অবশিষ্ট: ${profile.remainingMonthlyLimit.toLocaleString('en-US')})। সীমা বৃদ্ধির জন্য কোম্পানির অনুমোদন প্রয়োজন।`,
        profile: { ...profile, consecutiveOverlimitAttempts: 1 },
      };
    }

    // 2nd Attempt: Reject + Security Warning + Additional Verification
    if (newCount === 2) {
      return {
        allowed: false,
        statusCode: 403,
        code: 'SECURITY_WARNING_LIMIT_EXCEEDED',
        error: `নিরাপত্তা সতর্কতা: সীমার বাইরে দ্বিতীয় প্রচেষ্টা রেকর্ড করা হয়েছে। পরবর্তী অননুমোদিত বড় অঙ্কের প্রচেষ্টায় অ্যাকাউন্ট সাময়িকভাবে ফ্রিজ হবে। অতিরিক্ত পরিচয় ও কোম্পানি অনুমোদন সম্পন্ন করুন।`,
        profile: { ...profile, consecutiveOverlimitAttempts: 2, accountRiskLevel: 'high' },
      };
    }

    // 3rd Attempt: Automatically FREEZE this specific account
    if (newCount >= 3) {
      await setAccountFreeze(
        input.senderUid,
        true,
        'Anti-Theft System: ৩ বার অনুমোদিত সীমার অতিরিক্ত অর্থ স্থানান্তরের চেষ্টার কারণে বহির্গামী ট্রান্সফার সাময়িকভাবে স্থগিত করা হয়েছে।',
        'SYSTEM_ANTI_THEFT',
      );

      return {
        allowed: false,
        statusCode: 403,
        code: 'ACCOUNT_FROZEN_ON_THIRD_ATTEMPT',
        error: `নিরাপত্তা ইন্টারভেনশন: ৩ বার অননুমোদিত বড় অঙ্কের অর্থ স্থানান্তরের চেষ্টার কারণে আপনার অ্যাকাউন্টের বহির্গামী ট্রান্সফার সাময়িকভাবে ফ্রিজ করা হয়েছে। নিরাপত্তা কর্তৃপক্ষের সাথে যোগাযোগ করুন।`,
        profile: { ...profile, isFrozen: true, consecutiveOverlimitAttempts: 3, accountRiskLevel: 'critical' },
      };
    }
  }

  // Valid and allowed within limits
  return {
    allowed: true,
    statusCode: 200,
    code: 'TRANSFER_ALLOWED',
    profile,
  };
}

export async function consumeMultiPersonApproval(approvalId: string, actorUid: string): Promise<void> {
  if (!approvalId) return;
  const map = await kvGet<Record<string, PendingTransferApproval>>(KV_KEYS.COMPANY_PENDING_APPROVALS, {});
  if (map[approvalId] && map[approvalId].status === 'approved') {
    map[approvalId].status = 'consumed';
    await kvSet(KV_KEYS.COMPANY_PENDING_APPROVALS, map, 'Company Pending Multi-Person Approvals', actorUid);
  }
}

export async function verifyEmergencyUnfreezeAuthorization(input: {
  actorUid: string;
  actorEmail?: string;
  actorName?: string;
  pin: string;
  independentSecret?: string;
  approvalId?: string;
  reason?: string;
}): Promise<
  | { allowed: true; method: 'independent_secret' | 'multi_person_approval' }
  | { allowed: false; status: number; code: string; error: string; approvalRequestId?: string }
> {
  const { createHash, timingSafeEqual } = await import('node:crypto');
  const safeEq = (a: string, b: string) => {
    if (!a || !b) return false;
    const ha = createHash('sha256').update(a).digest();
    const hb = createHash('sha256').update(b).digest();
    return timingSafeEqual(ha, hb);
  };

  const pinValid = input.pin ? await verifyMasterSecurityPin(input.pin.trim()) : false;
  if (!pinValid) {
    try {
      await db.insert(platformAuditLogs).values({
        actorUid: input.actorUid,
        actorEmail: input.actorEmail || input.actorUid,
        actorRole: 'super_admin',
        eventType: 'SECURITY_ALERT:INVALID_EMERGENCY_UNFREEZE_PIN',
        resourceType: 'company_financial_security',
        resourceId: 'global',
        summary: `[SECURITY ALERT] Invalid Security PIN submitted for emergency unfreeze by ${input.actorUid}`,
        metadataJson: { actorUid: input.actorUid },
      });
    } catch {
      // non-fatal
    }
    return {
      allowed: false,
      status: 403,
      code: 'INVALID_SECURITY_PIN',
      error: 'ইমার্জেন্সি ফ্রিজ পরিবর্তনের জন্য সঠিক মাস্টার সিকিউরিটি পিন প্রদান বাধ্যতামূলক।',
    };
  }

  const configuredUnfreezeSecret = (process.env.EMERGENCY_UNFREEZE_SECRET || '').trim();
  if (configuredUnfreezeSecret && input.independentSecret && safeEq(input.independentSecret.trim(), configuredUnfreezeSecret)) {
    return { allowed: true, method: 'independent_secret' };
  }

  const approvalsMap = await kvGet<Record<string, PendingTransferApproval>>(KV_KEYS.COMPANY_PENDING_APPROVALS, {});
  const supplied = input.approvalId ? approvalsMap[input.approvalId.trim()] : undefined;
  if (
    supplied &&
    supplied.transferType === 'emergency_unfreeze' &&
    supplied.status === 'approved' &&
    Array.isArray(supplied.approvals) &&
    supplied.approvals.length >= 1
  ) {
    await consumeMultiPersonApproval(supplied.id, input.actorUid);
    return { allowed: true, method: 'multi_person_approval' };
  }

  const pendingReq = await createOrGetMultiPersonApproval({
    transferType: 'emergency_unfreeze',
    senderUid: input.actorUid,
    senderName: input.actorName || input.actorUid,
    senderEmail: input.actorEmail,
    recipientIdentifier: 'GLOBAL_EMERGENCY_UNFREEZE',
    amount: 0,
    note: input.reason || 'Request to lift global Emergency Financial Freeze',
  });

  try {
    await db.insert(platformAuditLogs).values({
      actorUid: input.actorUid,
      actorEmail: input.actorEmail || input.actorUid,
      actorRole: 'super_admin',
      eventType: 'EMERGENCY_UNFREEZE_BLOCKED_PENDING_APPROVAL',
      resourceType: 'company_financial_security',
      resourceId: pendingReq.id,
      summary: `Single-actor emergency unfreeze blocked; independent co-signer approval required (${pendingReq.id})`,
      metadataJson: { approvalId: pendingReq.id, actorUid: input.actorUid },
    });
  } catch {
    // non-fatal
  }

  return {
    allowed: false,
    status: 403,
    code: 'INDEPENDENT_APPROVAL_REQUIRED',
    approvalRequestId: pendingReq.id,
    error: `ইমার্জেন্সি ফ্রিজ প্রত্যাহারে একক সিদ্ধান্ত অনুমোদিত নয়। অনুগ্রহ করে দ্বিতীয় স্বাধীন অনুমোদনকারীর (Co-Signer) সম্মতি নিন। অনুমোদন আইডি: ${pendingReq.id}`,
  };
}

/**
 * Retrieves aggregate Company Financial Security Status for the Super Admin dashboard.
 */
export async function getCompanyFinancialSecurityStatus(): Promise<
  CompanyFinancialSecurityStatus & {
    ok: boolean;
    companyMetrics: {
      availableBalance: number;
      reserveBalance: number;
      totalBalance: number;
      reservePercent: number;
      dailyOutgoingToday: number;
      dailyRemainingLimit: number;
      dailyLimitMax: number;
      singleTransferMax: number;
    };
    emergencyFreeze: boolean;
    frozenAccounts: Array<{ accountId: string; frozenAt: string; reason: string; frozenBy: string }>;
    violationAttempts: Array<{
      accountId: string;
      count: number;
      lastAttemptAt: string;
      lastAmount: number;
      history: Array<{ timestamp: string; amount: number; actionTaken: string }>;
    }>;
    auditLogs: Array<{ id: string; timestamp: string; action: string; accountId: string; details: string; severity: 'low' | 'medium' | 'high' | 'critical' }>;
  }
> {
  const [companyUserRows, treasuryState] = await Promise.all([
    db
      .select({
        points: users.availablePoints,
        wallet: users.walletBalance,
      })
      .from(users)
      .where(sql`${users.hierarchyTier} = 'company_ownership' OR ${users.role} = 'admin'`)
      .limit(5),
    getCompanyTreasury(),
  ]);

  const companyAvailableBalance = companyUserRows.reduce(
    (sum, u) => sum + Math.max(0, Number(u?.points ?? 0)),
    0,
  );
  const companyReserveBalance = Math.max(0, Number(treasuryState?.balancePoints ?? 0));

  // Today's outgoing transfers platform-wide
  const [outgoingToday] = await db
    .select({
      total: sql<number>`COALESCE(SUM(${financialLedgers.amount}), 0)::int`,
    })
    .from(financialLedgers)
    .where(
      and(
        eq(financialLedgers.direction, 'debit'),
        sql`${financialLedgers.createdAt} >= CURRENT_DATE`,
        sql`${financialLedgers.ledgerType} in ('point_transfer', 'withdrawal_payout', 'company_payment', 'customer_wallet', 'pos_payment')`,
      ),
    );

  const totalOutgoingTransfersToday = Number(outgoingToday?.total ?? 0);
  const dailyTransferLimit = BASELINE_LIMITS_BY_TIER_AND_KYC.corporate_ownership.daily;
  const remainingDailyLimit = Math.max(0, dailyTransferLimit - totalOutgoingTransfersToday);

  // Violations & Frozen accounts count
  const frozenMap = await getFrozenAccountsMap();
  const frozenUids = Object.keys(frozenMap);
  const frozenAccountsList = frozenUids.map((u) => ({
    uid: u,
    reason: frozenMap[u]?.reason || 'Security Policy Freeze',
    frozenAt: frozenMap[u]?.frozenAt || new Date().toISOString(),
  }));

  const attemptsMap = await kvGet<Record<string, SecurityViolationAttemptRecord>>(
    KV_KEYS.SECURITY_VIOLATION_ATTEMPTS,
    {},
  );
  const largeTransferAttemptsCount = Object.values(attemptsMap).reduce(
    (sum, a) => sum + (a.history?.length || 0),
    0,
  );

  const [kycPending] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(users)
    .where(eq(users.kycStatus, 'Pending'));
  const kycPendingAccountsCount = Number(kycPending?.count ?? 0);

  const freezeState = await getEmergencyFreezeState();

  // Recent Security Audit Logs
  const recentAudit = await db
    .select({
      id: platformAuditLogs.id,
      action: platformAuditLogs.eventType,
      actor: platformAuditLogs.actorEmail,
      actorUid: platformAuditLogs.actorUid,
      resourceId: platformAuditLogs.resourceId,
      details: platformAuditLogs.summary,
      createdAt: platformAuditLogs.createdAt,
    })
    .from(platformAuditLogs)
    .orderBy(sql`${platformAuditLogs.createdAt} DESC`)
    .limit(20);

  const recentAuditLogs = recentAudit.map((a) => ({
    id: a.id,
    action: a.action,
    actor: a.actor || a.actorUid,
    details: a.details,
    timestamp: a.createdAt?.toISOString() || new Date().toISOString(),
  }));

  // Pending Approvals
  const pendingApprovalsMap = await kvGet<Record<string, PendingTransferApproval>>(
    KV_KEYS.COMPANY_PENDING_APPROVALS,
    {},
  );
  const pendingApprovalsRaw = Object.values(pendingApprovalsMap).filter((p) => p.status === 'pending');

  const totalCombined = companyAvailableBalance + companyReserveBalance;
  const reservePercent = totalCombined > 0 ? Math.round((companyReserveBalance / totalCombined) * 100) : 0;

  return {
    ok: true,
    companyAvailableBalance,
    companyReserveBalance,
    totalOutgoingTransfersToday,
    dailyTransferLimit,
    remainingDailyLimit,
    pendingApprovalsCount: pendingApprovalsRaw.length,
    largeTransferAttemptsCount,
    suspiciousTransactionsCount: largeTransferAttemptsCount + frozenUids.length,
    kycPendingAccountsCount,
    frozenAccountsCount: frozenUids.length,
    securityAlertsCount: frozenUids.length + (freezeState.active ? 1 : 0),
    emergencyFreezeActive: freezeState.active,
    emergencyFreezeReason: freezeState.reason,
    lastEmergencyFreezeBy: freezeState.activatedBy,
    lastEmergencyFreezeAt: freezeState.activatedAt,
    recentAuditLogs,
    pendingApprovals: pendingApprovalsRaw.map((p) => ({
      ...p,
      senderId: p.senderUid,
      recipientId: p.recipientIdentifier,
      currency: p.transferType === 'emergency_unfreeze' ? 'SYSTEM' : 'Pts',
      reason: p.note,
    })) as PendingTransferApproval[],
    frozenAccountsList,
    companyMetrics: {
      availableBalance: companyAvailableBalance,
      reserveBalance: companyReserveBalance,
      totalBalance: totalCombined,
      reservePercent,
      dailyOutgoingToday: totalOutgoingTransfersToday,
      dailyRemainingLimit: remainingDailyLimit,
      dailyLimitMax: dailyTransferLimit,
      singleTransferMax: BASELINE_LIMITS_BY_TIER_AND_KYC.corporate_ownership.single,
    },
    emergencyFreeze: freezeState.active,
    frozenAccounts: frozenAccountsList.map((f) => ({
      accountId: f.uid,
      frozenAt: f.frozenAt,
      reason: f.reason,
      frozenBy: 'Security Guard',
    })),
    violationAttempts: Object.values(attemptsMap).map((v) => ({
      accountId: v.uid,
      count: v.count,
      lastAttemptAt: v.lastAttemptAt,
      lastAmount: v.lastRequestedAmount,
      history: (v.history || []).map((h) => ({
        timestamp: h.timestamp,
        amount: h.amount,
        actionTaken: h.reason,
      })),
    })),
    auditLogs: recentAudit.map((a) => ({
      id: String(a.id),
      timestamp: a.createdAt?.toISOString() || new Date().toISOString(),
      action: a.action,
      accountId: a.resourceId || a.actorUid,
      details: a.details,
      severity:
        a.action.includes('FREEZE') || a.action.includes('BLOCKED')
          ? 'critical'
          : a.action.includes('VIOLATION')
            ? 'high'
            : 'medium',
    })),
  };
}

