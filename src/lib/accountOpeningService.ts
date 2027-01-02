import crypto from 'node:crypto';
import { pool } from '../db/index.ts';
import { kvGet, kvSet, KV_KEYS } from './kvStore.ts';
import { generateNextUserIdentity } from './idGenerator.ts';
import {
  computeLuhnCheckDigit,
  findGradePoolCard,
  findGradePoolCardByUid,
  formatCard4x4,
  GRADE_CARD_BANDS,
  getGradeCardPool,
  type GradePoolCard,
} from './gradeCardPool.ts';
import {
  debitCompanyTreasury,
  evaluateAndTriggerReplenishmentAlert,
} from './treasuryService.ts';
import { logPlatformAudit } from './saas/tenantContext.ts';
import { normalizeAndValidateBdPhone } from './validation.ts';
import { formatProfessionalName } from './nameFormat.ts';

/**
 * Account Opening & Bonus Cap Policy:
 * - When `signupBonusEnabled` is true, treasury-backed welcome bonus (`signupBonusPoints`, default 10, max 500 per grant) is drawn strictly from Central Treasury Reserve.
 * - For bonus-free account opening (`signupBonusEnabled: false`) and 200,000-point Starter/Entrepreneur tier onboarding (separate from the locked 1,000,000-point Divisional tier), NO unnecessary hardcoded quota/cap blocks account creation; uniqueness is enforced only via phone/email/NID & referral rules.
 */
export interface AccountSignupPolicy {
  assistedSignupEnabled: boolean;
  signupBonusEnabled: boolean;
  signupBonusPoints: number;
  smsOtpEnabled: false; // Strictly no paid SMS OTP on default signup
  updatedAt: string | null;
  updatedByUid: string;
}

export const DEFAULT_SIGNUP_POLICY: AccountSignupPolicy = {
  assistedSignupEnabled: true,
  signupBonusEnabled: false,
  signupBonusPoints: 0,
  smsOtpEnabled: false,
  updatedAt: null,
  updatedByUid: 'system',
};

export interface UserSecurityFlag {
  uid: string;
  mustChangePassword: boolean;
  passwordHash?: string; // Only scrypt salted hash if password set server-side; NEVER plain-text
  signupType: 'standard' | 'assisted';
  createdByUid: string;
  referredByCode: string;
  assignedCard4x4: string;
  balanceDisplayApproved?: boolean; // Super Admin permission to view balance before first incoming transfer
  balanceDisplayApprovedAt?: string | null;
  balanceDisplayApprovedByUid?: string;
  whatsappUnlocked?: boolean; // Must verify auto-generated 16-digit card number to unlock Prachin WhatsApp
  whatsappUnlockedAt?: string | null;
  whatsappUnlockedByUid?: string;
  whatsappUnlockDeviceHash?: string;
  passwordChangedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export type BalanceDisplayReason =
  | 'super_admin'
  | 'admin_approved'
  | 'transfer_received'
  | 'pending_permission';

export interface BalanceDisplayStatus {
  allowed: boolean;
  reason: BalanceDisplayReason;
  balanceDisplayApproved: boolean;
  hasIncomingCredit: boolean;
}

export async function hasIncomingCreditTransaction(uid: string): Promise<boolean> {
  if (!uid || uid.startsWith('guest_')) return false;
  try {
    const wtRes = await pool.query(
      `SELECT 1 FROM wallet_transactions WHERE user_uid = $1 AND direction = 'credit' AND amount > 0 LIMIT 1`,
      [uid],
    );
    if (wtRes.rows.length > 0) return true;
    const flRes = await pool.query(
      `SELECT 1 FROM financial_ledgers WHERE user_uid = $1 AND direction = 'credit' AND amount > 0 LIMIT 1`,
      [uid],
    );
    return flRes.rows.length > 0;
  } catch {
    return false;
  }
}

export async function resolveBalanceDisplayForUser(input: {
  uid: string;
  role?: string | null;
  hierarchyTier?: string | null;
  walletBalance?: number | null;
  availablePoints?: number | null;
  earnedPoints?: number | null;
  flag?: UserSecurityFlag | null;
  isSuperAdminEmail?: boolean;
}): Promise<BalanceDisplayStatus> {
  const flag = input.flag !== undefined ? input.flag : await getUserSecurityFlag(input.uid);
  const adminApproved = Boolean(flag?.balanceDisplayApproved);
  const isOwnerOrAdmin =
    Boolean(input.isSuperAdminEmail) ||
    input.role === 'admin' ||
    input.hierarchyTier === 'company_ownership';

  const positiveBalance =
    Number(input.walletBalance || 0) > 0 ||
    Number(input.availablePoints || 0) > 0 ||
    Number(input.earnedPoints || 0) > 0;

  if (isOwnerOrAdmin) {
    return {
      allowed: true,
      reason: 'super_admin',
      balanceDisplayApproved: adminApproved,
      hasIncomingCredit: positiveBalance,
    };
  }
  if (adminApproved) {
    return {
      allowed: true,
      reason: 'admin_approved',
      balanceDisplayApproved: true,
      hasIncomingCredit: positiveBalance,
    };
  }
  const hasCreditTx = positiveBalance ? true : await hasIncomingCreditTransaction(input.uid);
  if (hasCreditTx) {
    return {
      allowed: true,
      reason: 'transfer_received',
      balanceDisplayApproved: false,
      hasIncomingCredit: true,
    };
  }
  return {
    allowed: false,
    reason: 'pending_permission',
    balanceDisplayApproved: false,
    hasIncomingCredit: false,
  };
}

export async function setBalanceDisplayPermission(
  targetUid: string,
  approved: boolean,
  adminUid: string,
): Promise<UserSecurityFlag> {
  const map = await getUserSecurityFlagsMap();
  const curr = map[targetUid];
  const now = new Date().toISOString();
  const next: UserSecurityFlag = curr
    ? {
        ...curr,
        balanceDisplayApproved: approved,
        balanceDisplayApprovedAt: approved ? now : null,
        balanceDisplayApprovedByUid: adminUid,
        updatedAt: now,
      }
    : {
        uid: targetUid,
        mustChangePassword: false,
        signupType: 'standard',
        createdByUid: targetUid,
        referredByCode: '',
        assignedCard4x4: '',
        balanceDisplayApproved: approved,
        balanceDisplayApprovedAt: approved ? now : null,
        balanceDisplayApprovedByUid: adminUid,
        passwordChangedAt: null,
        createdAt: now,
        updatedAt: now,
      };
  map[targetUid] = next;
  await kvSet(KV_KEYS.USER_SECURITY_FLAGS, map, 'User Security Flags', adminUid);
  return next;
}

export async function getAccountSignupPolicy(): Promise<AccountSignupPolicy> {
  const stored = await kvGet<Partial<AccountSignupPolicy>>(KV_KEYS.ACCOUNT_SIGNUP_POLICY, {});
  const bonusPts = Number(stored?.signupBonusPoints);
  return {
    assistedSignupEnabled:
      typeof stored?.assistedSignupEnabled === 'boolean'
        ? stored.assistedSignupEnabled
        : DEFAULT_SIGNUP_POLICY.assistedSignupEnabled,
    signupBonusEnabled:
      typeof stored?.signupBonusEnabled === 'boolean'
        ? stored.signupBonusEnabled
        : DEFAULT_SIGNUP_POLICY.signupBonusEnabled,
    signupBonusPoints:
      Number.isFinite(bonusPts) && bonusPts >= 0 && bonusPts <= 500
        ? Math.round(bonusPts)
        : DEFAULT_SIGNUP_POLICY.signupBonusPoints,
    smsOtpEnabled: false,
    updatedAt: typeof stored?.updatedAt === 'string' ? stored.updatedAt : null,
    updatedByUid: typeof stored?.updatedByUid === 'string' ? stored.updatedByUid : 'system',
  };
}

export async function saveAccountSignupPolicy(
  patch: Partial<AccountSignupPolicy>,
  actorUid: string,
): Promise<AccountSignupPolicy> {
  const curr = await getAccountSignupPolicy();
  const nextPts =
    patch.signupBonusPoints !== undefined && Number.isFinite(Number(patch.signupBonusPoints))
      ? Math.min(500, Math.max(0, Math.round(Number(patch.signupBonusPoints))))
      : curr.signupBonusPoints;
  const next: AccountSignupPolicy = {
    assistedSignupEnabled:
      typeof patch.assistedSignupEnabled === 'boolean'
        ? patch.assistedSignupEnabled
        : curr.assistedSignupEnabled,
    signupBonusEnabled:
      typeof patch.signupBonusEnabled === 'boolean'
        ? patch.signupBonusEnabled
        : curr.signupBonusEnabled,
    signupBonusPoints: nextPts,
    smsOtpEnabled: false,
    updatedAt: new Date().toISOString(),
    updatedByUid: actorUid,
  };
  await kvSet(KV_KEYS.ACCOUNT_SIGNUP_POLICY, next, 'Account Signup Policy', actorUid);
  return next;
}

export async function getUserSecurityFlagsMap(): Promise<Record<string, UserSecurityFlag>> {
  const stored = await kvGet<Record<string, UserSecurityFlag>>(KV_KEYS.USER_SECURITY_FLAGS, {});
  return stored && typeof stored === 'object' ? stored : {};
}

export async function getUserSecurityFlag(uid: string): Promise<UserSecurityFlag | null> {
  if (!uid) return null;
  const map = await getUserSecurityFlagsMap();
  return map[uid] || null;
}

export async function isUserMustChangePassword(uid: string): Promise<boolean> {
  const flag = await getUserSecurityFlag(uid);
  return Boolean(flag?.mustChangePassword);
}

export async function markUserPasswordChanged(uid: string): Promise<UserSecurityFlag | null> {
  const map = await getUserSecurityFlagsMap();
  const curr = map[uid];
  const now = new Date().toISOString();
  const next: UserSecurityFlag = curr
    ? {
        ...curr,
        mustChangePassword: false,
        passwordChangedAt: now,
        updatedAt: now,
      }
    : {
        uid,
        mustChangePassword: false,
        signupType: 'standard',
        createdByUid: uid,
        referredByCode: '',
        assignedCard4x4: '',
        passwordChangedAt: now,
        createdAt: now,
        updatedAt: now,
      };
  map[uid] = next;
  await kvSet(KV_KEYS.USER_SECURITY_FLAGS, map, 'User Security Flags', uid);
  return next;
}

export function hashPasswordScrypt(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

export function generateCustomer16DigitCard(seedInput?: string): string {
  const band = GRADE_CARD_BANDS.customer.bandPrefix; // '9600'
  const randomDigits = crypto
    .createHash('sha256')
    .update(`${seedInput || Date.now()}:${crypto.randomBytes(8).toString('hex')}`)
    .digest('hex')
    .replace(/[^0-9]/g, '3')
    .slice(0, 11)
    .padEnd(11, '8');
  const base15 = `${band}${randomDigits}`;
  return `${base15}${computeLuhnCheckDigit(base15)}`;
}

export interface CreateAccountInput {
  signupType: 'standard' | 'assisted';
  firebaseUid?: string; // If already authenticated via Firebase Auth on client
  displayName: string;
  phone: string;
  email?: string;
  password?: string; // Used only for server scrypt hashing if no Firebase UID; never stored plain-text
  useTempPassword?: boolean;
  referralId: string;
  createdByUid?: string;
  createdByCompanyUserId?: string;
  idempotencyKey?: string;
}

export interface CreateAccountResult {
  ok: true;
  uid: string;
  displayName: string;
  displayAccountId: string; // Pure 16-digit 4x4 card display (no PC- prefix)
  companyUserId: string; // Internal backward-compatible reference only
  digitalCommNumber: string;
  qrToken: string;
  cardNumber4x4: string;
  referredByCode: string;
  mustChangePassword: boolean;
  bonusGrantedPoints: number;
  signupType: 'standard' | 'assisted';
  hidePersonalPhone: true;
}

export async function createPrachinAccount(
  input: CreateAccountInput,
): Promise<CreateAccountResult | { ok: false; status: number; code: string; error: string }> {
  const policy = await getAccountSignupPolicy();

  if (input.signupType === 'assisted' && !policy.assistedSignupEnabled) {
    return {
      ok: false,
      status: 403,
      code: 'ASSISTED_SIGNUP_DISABLED',
      error: 'অ্যাসিস্টেড সাইনআপ ("অ্যাকাউন্ট খুলুন") বর্তমানে সুপার অ্যাডমিন কর্তৃক বন্ধ রাখা হয়েছে।',
    };
  }

  const cleanName = formatProfessionalName(String(input.displayName || '').trim().slice(0, 80));
  if (cleanName.length < 2) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_NAME',
      error: 'সঠিক পূর্ণ নাম লিখুন (ন্যূনতম ২ অক্ষর)।',
    };
  }

  const phoneCheck = normalizeAndValidateBdPhone(input.phone);
  if (!phoneCheck.valid) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_PHONE',
      error: 'সঠিক বাংলাদেশি মোবাইল নম্বর দিন (যেমন: 017XXXXXXXX)।',
    };
  }

  const cleanReferral = String(input.referralId || '').trim().slice(0, 60);
  if (!cleanReferral) {
    return {
      ok: false,
      status: 400,
      code: 'REFERRAL_REQUIRED',
      error: 'অ্যাকাউন্ট খোলার জন্য রেফার আইডি (১৬-ডিজিট কার্ড নম্বর বা রেফারেল কোড) দেওয়া বাধ্যতামূলক।',
    };
  }

  const cleanPassword = String(input.password || '');
  if (!input.firebaseUid && cleanPassword.length < 6) {
    return {
      ok: false,
      status: 400,
      code: 'WEAK_PASSWORD',
      error: 'ন্যূনতম ৬ অক্ষরের নিরাপদ পাসওয়ার্ড দিন।',
    };
  }

  const mustChangePassword = input.signupType === 'assisted' && Boolean(input.useTempPassword);
  const passwordHash = cleanPassword ? hashPasswordScrypt(cleanPassword) : undefined;
  const cleanEmail = String(input.email || '').trim().toLowerCase().slice(0, 120);

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // 1. Validate referral ID via 16-digit grade card pool OR users/referral_profiles
    const poolCardMatch = await findGradePoolCard(cleanReferral);
    const refLookupKey = poolCardMatch?.assignedUid || cleanReferral;

    const refLookup = await client.query(
      `SELECT u.uid, u.company_user_id, u.digital_comm_number, rp.referral_code
       FROM users u
       LEFT JOIN referral_profiles rp ON rp.user_uid = u.uid
       WHERE UPPER(u.company_user_id) = UPPER($1)
          OR UPPER(u.digital_comm_number) = UPPER($1)
          OR UPPER(rp.referral_code) = UPPER($1)
          OR u.uid = $1
       LIMIT 1`,
      [refLookupKey],
    );

    if (refLookup.rows.length === 0) {
      await client.query('ROLLBACK');
      return {
        ok: false,
        status: 404,
        code: 'INVALID_REFERRAL_ID',
        error: 'প্রদত্ত রেফার আইডিটি সিস্টেমে পাওয়া যায়নি। সঠিক রেফারার আইডি দিন।',
      };
    }
    const referrer = refLookup.rows[0];
    const resolvedReferralCode = poolCardMatch?.displayCard4x4 || referrer.referral_code || referrer.uid;

    // 2. Check duplicate phone or email
    const dupRes = await client.query(
      `SELECT uid, company_user_id FROM users WHERE phone = $1 OR ($2 <> '' AND LOWER(email) = LOWER($2)) LIMIT 1`,
      [phoneCheck.normalized, cleanEmail],
    );
    if (dupRes.rows.length > 0 && dupRes.rows[0].uid !== input.firebaseUid) {
      await client.query('ROLLBACK');
      return {
        ok: false,
        status: 409,
        code: 'DUPLICATE_ACCOUNT',
        error: 'এই মোবাইল নম্বর বা ইমেইল দিয়ে ইতিমধ্যেই একটি অ্যাকাউন্ট খোলা রয়েছে।',
      };
    }

    // 3. Generate permanent sequential Company ID + Digital Number + 16-Digit Customer Card
    const generated = await generateNextUserIdentity();
    const uid = input.firebaseUid || `usr_${crypto.randomBytes(8).toString('hex')}`;
    const effectiveEmail = cleanEmail || `${generated.companyUserId.toLowerCase()}@member.prachin360.local`;
    const card16 = generateCustomer16DigitCard(uid);
    const displayCard4x4 = formatCard4x4(card16);

    // 4. Insert user row (always locked to 'customer' tier; never self-elevated)
    const userExistsRes = await client.query(`SELECT id, available_points FROM users WHERE uid = $1 FOR UPDATE`, [uid]);
    let initialPoints = 0;

    if (userExistsRes.rows.length === 0) {
      await client.query(
        `INSERT INTO users (
          uid, email, display_name, phone, role, hierarchy_tier,
          company_user_id, digital_comm_number, qr_token, hide_personal_phone,
          available_points, earned_points, work_points, frozen_points, redeemed_points, wallet_balance
        ) VALUES (
          $1, $2, $3, $4, 'customer', 'customer',
          $5, $6, $7, true,
          0, 0, 0, 0, 0, 0
        )`,
        [
          uid,
          effectiveEmail,
          cleanName,
          phoneCheck.normalized,
          generated.companyUserId,
          generated.digitalCommNumber,
          generated.qrToken,
        ],
      );
    } else {
      initialPoints = Number(userExistsRes.rows[0].available_points) || 0;
    }

    // 5. Create immutable referral profile linked to referrer
    const newRefCode = `REF-${generated.companyUserId.replace(/[^A-Z0-9]/g, '')}`;
    await client.query(
      `INSERT INTO referral_profiles (tenant_id, user_uid, referral_code, referred_by_code)
       VALUES (1, $1, $2, $3)
       ON CONFLICT (user_uid) DO NOTHING`,
      [uid, newRefCode, resolvedReferralCode],
    );

    // 6. Permanent Owner Rule: Every new account opens strictly at 0-0-0 balance.
    //    Funds may only appear after Super Admin permission or an incoming transfer instruction.
    const bonusGrantedPoints = 0;
    void initialPoints;

    await client.query('COMMIT');

    // 7. Store 16-digit customer card in card pool & security flag in KV (no plain-text password!)
    const poolList = await getGradeCardPool();
    const newPoolCard: GradePoolCard = {
      cardNumber16: card16,
      displayCard4x4,
      grade: 'customer',
      bandPrefix: GRADE_CARD_BANDS.customer.bandPrefix,
      slotIndex: poolList.length + 1,
      divisionLabel: 'Customer Account Opening Issuance',
      status: 'assigned',
      assignedUid: uid,
      assignedByUid: input.createdByUid || uid,
      assignedAt: new Date().toISOString(),
      minRequiredPoints: 0,
      createdAt: new Date().toISOString(),
    };
    await kvSet(
      KV_KEYS.GRADE_CARD_POOL,
      [...poolList, newPoolCard],
      '16-Digit Grade Card Pool',
      input.createdByUid || uid,
    );

    const flagsMap = await getUserSecurityFlagsMap();
    const nowIso = new Date().toISOString();
    flagsMap[uid] = {
      uid,
      mustChangePassword,
      ...(passwordHash ? { passwordHash } : {}),
      signupType: input.signupType,
      createdByUid: input.createdByUid || uid,
      referredByCode: resolvedReferralCode,
      assignedCard4x4: displayCard4x4,
      balanceDisplayApproved: false,
      balanceDisplayApprovedAt: null,
      passwordChangedAt: mustChangePassword ? null : nowIso,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    await kvSet(KV_KEYS.USER_SECURITY_FLAGS, flagsMap, 'User Security Flags', input.createdByUid || uid);

    // 8. Record immutable audit log
    await logPlatformAudit({
      tenantId: 1,
      actorUid: input.createdByUid || uid,
      actorRole: input.signupType === 'assisted' ? 'agent_or_member' : 'customer',
      eventType: input.signupType === 'assisted' ? 'ASSISTED_ACCOUNT_CREATED' : 'STANDARD_ACCOUNT_CREATED',
      resourceType: 'user_account',
      resourceId: uid,
      summary: `${input.signupType === 'assisted' ? 'অ্যাসিস্টেড' : 'সাধারণ'} সাইনআপ: কার্ড ${displayCard4x4} (UID: ${uid.slice(0, 12)}, রেফারার: ${resolvedReferralCode})`,
      metadata: {
        createdBy: input.createdByUid || uid,
        createdByCompanyUserId: input.createdByCompanyUserId || null,
        targetUid: uid,
        displayAccountId: displayCard4x4,
        companyUserId: generated.companyUserId,
        referralId: resolvedReferralCode,
        signupType: input.signupType,
        mustChangePassword,
        bonusGrantedPoints,
        timestamp: nowIso,
      },
    });

    return {
      ok: true,
      uid,
      displayName: cleanName,
      displayAccountId: displayCard4x4,
      companyUserId: generated.companyUserId,
      digitalCommNumber: generated.digitalCommNumber,
      qrToken: generated.qrToken,
      cardNumber4x4: displayCard4x4,
      referredByCode: resolvedReferralCode,
      mustChangePassword,
      bonusGrantedPoints,
      signupType: input.signupType,
      hidePersonalPhone: true,
    };
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('createPrachinAccount error:', err);
    return {
      ok: false,
      status: 500,
      code: 'SIGNUP_FAILED',
      error: 'অ্যাকাউন্ট তৈরি প্রক্রিয়া সম্পন্ন করা যায়নি।',
    };
  } finally {
    client.release();
  }
}

/**
 * Ensures any customer account (whether created via bKash login gate, Account Opening, or Google sign-in)
 * has a permanent 16-digit 4x4 card (9600-XXXX-XXXX-XXXX) usable as their Refer ID.
 */
export async function ensureUserHas16DigitCardAndReferral(
  uid: string,
  companyUserIdHint?: string,
): Promise<string> {
  if (!uid || uid.startsWith('guest_')) return '';
  const existing = await findGradePoolCardByUid(uid);
  if (existing?.displayCard4x4) {
    return existing.displayCard4x4;
  }

  const card16 = generateCustomer16DigitCard(uid);
  const displayCard4x4 = formatCard4x4(card16);
  const nowIso = new Date().toISOString();

  const poolList = await getGradeCardPool();
  const newPoolCard: GradePoolCard = {
    cardNumber16: card16,
    displayCard4x4,
    grade: 'customer',
    bandPrefix: GRADE_CARD_BANDS.customer.bandPrefix,
    slotIndex: poolList.length + 1,
    divisionLabel: 'Customer Account Opening Issuance',
    status: 'assigned',
    assignedUid: uid,
    assignedByUid: uid,
    assignedAt: nowIso,
    minRequiredPoints: 0,
    createdAt: nowIso,
  };
  await kvSet(
    KV_KEYS.GRADE_CARD_POOL,
    [...poolList, newPoolCard],
    '16-Digit Grade Card Pool',
    uid,
  );

  const flagsMap = await getUserSecurityFlagsMap();
  if (flagsMap[uid] && !flagsMap[uid].assignedCard4x4) {
    flagsMap[uid] = { ...flagsMap[uid], assignedCard4x4: displayCard4x4, updatedAt: nowIso };
    await kvSet(KV_KEYS.USER_SECURITY_FLAGS, flagsMap, 'User Security Flags', uid);
  }

  const cleanRef = companyUserIdHint
    ? `REF-${companyUserIdHint.replace(/[^A-Z0-9]/gi, '')}`
    : `REF-${uid.slice(0, 12).toUpperCase()}`;
  await pool
    .query(
      `INSERT INTO referral_profiles (tenant_id, user_uid, referral_code, referred_by_code)
       VALUES (1, $1, $2, '')
       ON CONFLICT (user_uid) DO NOTHING`,
      [uid, cleanRef],
    )
    .catch(() => {});

  return displayCard4x4;
}

