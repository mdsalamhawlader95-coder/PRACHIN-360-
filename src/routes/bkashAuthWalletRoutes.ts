import express from 'express';
import crypto from 'node:crypto';
import nodemailer from 'nodemailer';
import { eq, desc, or, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { users, walletTransactions } from '../db/schema.ts';
import { financialLedgers } from '../db/platformSchema.ts';
import { adminAuth } from '../lib/firebase-admin.ts';
import { KV_KEYS, kvGet, kvSet } from '../lib/kvStore.ts';
import { generateNextUserIdentity } from '../lib/idGenerator.ts';
import {
  ensureUserHas16DigitCardAndReferral,
  getUserSecurityFlagsMap,
  hashPasswordScrypt,
  resolveBalanceDisplayForUser,
  setBalanceDisplayPermission,
  type UserSecurityFlag,
} from '../lib/accountOpeningService.ts';
import { findGradePoolCard, findGradePoolCardByUid } from '../lib/gradeCardPool.ts';
import { SUPER_ADMIN_EMAIL } from '../middleware/auth.ts';
import { verifySuperAdminMfaToken } from '../lib/superAdminMfa.ts';
import { formatProfessionalName } from '../lib/nameFormat.ts';
import { hashDeviceId, signGateSessionToken, verifyGateSessionToken } from '../lib/gateToken.ts';
import {
  buildWalletIdempotencyTxRef,
  hashIdempotencyPayload,
  lookupIdempotencyRecord,
  sanitizeIdempotencyKey,
  storeIdempotencyRecord,
} from '../lib/walletHardening.ts';
import { evaluateTransferSecurityAndAntiTheft } from '../lib/companyFinancialSecurity.ts';
import { getAccountSessionState, registerDeviceLogin } from '../lib/crossDeviceSessionGate.ts';
import { logPlatformAudit } from '../lib/saas/tenantContext.ts';
import {
  ensureUserDpsAccount,
  getUserDpsAccount,
  getAllDpsAccounts,
  depositDpsInstallment,
  processDeathClaimWaiver,
  getSafeMoneyFundState,
  getSafeMoneyPolicy,
  updateSafeMoneyPolicy,
  reverseLedgerEntry,
  getSettlementOverview,
  recordSettlementEntry,
  getGenuineTrialBalanceAndReconciliation,
  getForensicReconciliationProof,
  pairUnpairedTreasuryLedgerEntry,
  resolveLegacyUnbackedWallet,
  runLiveDatabaseVerificationChecks,
} from '../lib/dpsAndSafeMoneyService.ts';

export const bkashAuthWalletRouter = express.Router();

function maskPhoneSafe(phone: string | null | undefined): string {
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.length < 7) return 'সুরক্ষিত';
  return `${digits.slice(0, 3)}****${digits.slice(-4)}`;
}

const OTP_CHALLENGES_KEY = 'sys.auth_otp_challenges';
const GATE_SECRET_KEY = 'sys.gate_session_hmac_secret';

// Zero-cost abuse protection: lightweight in-memory sliding window rate limiter
const otpRateBuckets = new Map<string, number[]>();
function checkOtpRateLimit(bucketKey: string, maxHits: number, windowMs: number): boolean {
  const now = Date.now();
  const prev = otpRateBuckets.get(bucketKey) || [];
  const active = prev.filter((ts) => now - ts < windowMs);
  if (active.length >= maxHits) {
    otpRateBuckets.set(bucketKey, active);
    return false;
  }
  active.push(now);
  otpRateBuckets.set(bucketKey, active);
  if (otpRateBuckets.size > 4000) {
    for (const [k, list] of otpRateBuckets.entries()) {
      const kept = list.filter((ts) => now - ts < windowMs);
      if (kept.length === 0) otpRateBuckets.delete(k);
      else otpRateBuckets.set(k, kept);
    }
  }
  return true;
}

// 0) GET /api/auth/verification-status — Non-sensitive zero-cost verification status
bkashAuthWalletRouter.get('/auth/verification-status', (_req, res) => {
  const smtpConfigured = Boolean(
    (process.env.SMTP_HOST || '').trim() &&
      (process.env.SMTP_USER || '').trim() &&
      (process.env.SMTP_PASS || '').trim(),
  );
  res.json({
    method: 'zero_cost_gmail_otp',
    paidSmsEnabled: false,
    smtpConfigured,
    totpReady: true,
    deviceBoundSession: true,
    futureAiPlanned: true,
  });
});

interface StoredOtpChallenge {
  challengeId: string;
  uid: string;
  email: string;
  maskedGmail: string;
  otpHash: string;
  expiresAt: number;
  attempts: number;
  verified: boolean;
  createdAt: string;
}

const VALID_FUNDS = new Set([
  'wallet_balance',
  'available_points',
  'earned_points',
  'work_points',
] as const);
type FundKey = 'wallet_balance' | 'available_points' | 'earned_points' | 'work_points';

const FUND_LABELS: Record<FundKey, string> = {
  wallet_balance: 'মূল ওয়ালেট ফান্ড (BDT)',
  available_points: 'উপলব্ধ পয়েন্ট ফান্ড (Available Points)',
  earned_points: 'অর্জিত পয়েন্ট ফান্ড (Earned Points)',
  work_points: 'ওয়ার্ক পয়েন্ট ফান্ড (Work Points)',
};

function verifyScryptPassword(plain: string, storedHash: string): boolean {
  const parts = String(storedHash || '').split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, hexDigest] = parts;
  if (!salt || !hexDigest) return false;
  const derived = crypto.scryptSync(plain, salt, 64);
  const expected = Buffer.from(hexDigest, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function hashOtp(challengeId: string, otp: string): string {
  return crypto.createHash('sha256').update(`${challengeId}:${otp.trim()}`).digest('hex');
}

function maskEmail(email: string): string {
  const [userPart, domain] = String(email || '').split('@');
  if (!userPart || !domain) return 'user***@gmail.com';
  const head = userPart.slice(0, 2);
  return `${head}***@${domain}`;
}

async function resolveAuthenticatedUid(req: express.Request): Promise<{
  uid: string;
  email: string;
  authKind: 'firebase' | 'gate';
} | null> {
  const gateHeader = String(req.headers['x-gate-token'] || '').trim();
  const authHeader = String(req.headers.authorization || '').trim();
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';

  const candidateGate = gateHeader || (bearer.startsWith('pgs1.') ? bearer : '');
  if (candidateGate) {
    const deviceId = String(req.headers['x-device-id'] || '').trim();
    const decodedGate = await verifyGateSessionToken(candidateGate, deviceId);
    if (decodedGate) {
      return { uid: decodedGate.uid, email: decodedGate.email, authKind: 'gate' };
    }
  }

  if (bearer && !bearer.startsWith('pgs1.')) {
    try {
      const fb = await adminAuth.verifyIdToken(bearer);
      return { uid: fb.uid, email: fb.email || '', authKind: 'firebase' };
    } catch {
      return null;
    }
  }

  return null;
}

function escapeHtmlBasic(input: string): string {
  return String(input || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

async function trySendGmailOtp(toEmail: string, otpCode: string, userName: string): Promise<boolean> {
  const host = (process.env.SMTP_HOST || '').trim();
  const user = (process.env.SMTP_USER || '').trim();
  const pass = (process.env.SMTP_PASS || '').trim();
  if (!host || !user || !pass || !toEmail.includes('@')) return false;
  try {
    const port = Number(process.env.SMTP_PORT || 587);
    const transporter = nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      auth: { user, pass },
    });
    const safeFromAddr = (process.env.SMTP_FROM || user).trim();
    const safeFrom = safeFromAddr.includes('<') ? safeFromAddr : `"Prachin 360 Security" <${safeFromAddr}>`;
    const safeName = escapeHtmlBasic(userName || 'গ্রাহক');
    const safeOtp = escapeHtmlBasic(otpCode);
    await transporter.sendMail({
      from: safeFrom,
      replyTo: user,
      to: toEmail,
      subject: `${otpCode} — আপনার লগইন ভেরিফিকেশন কোড`,
      text: `প্রিয় ${userName || 'গ্রাহক'},\n\nআপনার লগইন ভেরিফিকেশন কোড: ${otpCode}\nমেয়াদ: ৫ মিনিট। কারও সাথে এই কোড শেয়ার করবেন না।`,
      html: `<div style="font-family:Arial,sans-serif;max-width:440px;margin:0 auto;padding:20px;border:1px solid #e2e8f0;border-radius:12px;">
        <p style="font-size:14px;color:#0f172a;margin:0 0 10px;">প্রিয় ${safeName},</p>
        <p style="font-size:13px;color:#334155;margin:0 0 14px;">আপনার লগইন ভেরিফিকেশন কোড:</p>
        <div style="font-size:28px;font-weight:700;letter-spacing:6px;text-align:center;background:#f1f5f9;color:#0b4da2;padding:12px;border-radius:8px;margin-bottom:14px;">${safeOtp}</div>
        <p style="font-size:12px;color:#64748b;margin:0;">মেয়াদ: ৫ মিনিট। কারও সাথে এই কোড শেয়ার করবেন না।</p>
      </div>`,
    });
    return true;
  } catch (err) {
    console.error('Gmail OTP SMTP delivery failed:', err);
    return false;
  }
}

// 1) POST /api/auth/login-otp — Phone/Account ID + Password -> Send 6-Digit Zero-Cost Gmail OTP
bkashAuthWalletRouter.post('/auth/login-otp', async (req, res) => {
  try {
    const body = (req.body || {}) as Record<string, unknown>;
    const mode = String(body.mode || 'login').trim().toLowerCase();
    const rawIdentifier = String(body.phone || body.identifier || '').trim();
    const password = String(body.password || '');
    const rawName = String(body.name || '').trim().slice(0, 80);
    const rawGmail = String(body.gmail || body.email || '').trim().toLowerCase();

    const ipKey = `otp_req_ip:${String(req.ip || 'unknown')}`;
    const idKey = `otp_req_id:${rawIdentifier.toLowerCase().slice(0, 48)}`;
    if (!checkOtpRateLimit(ipKey, 8, 10 * 60 * 1000) || (rawIdentifier && !checkOtpRateLimit(idKey, 5, 10 * 60 * 1000))) {
      res.status(429).json({
        error: 'অনেকবার চেষ্টা করা হয়েছে। নিরাপত্তার স্বার্থে ১০ মিনিট পর আবার চেষ্টা করুন।',
      });
      return;
    }

    if (!rawIdentifier || rawIdentifier.length < 4) {
      res.status(400).json({ error: 'সঠিক মোবাইল নম্বর বা অ্যাকাউন্ট আইডি দিন।' });
      return;
    }
    if (!password || password.length < 6) {
      res.status(400).json({ error: 'অন্তত ৬ অক্ষরের পাসওয়ার্ড দিন।' });
      return;
    }

    const cleanDigits = rawIdentifier.replace(/\s+/g, '');
    let [matchedUser] = await db
      .select()
      .from(users)
      .where(
        or(
          eq(users.phone, cleanDigits),
          eq(users.companyUserId, rawIdentifier.toUpperCase()),
          eq(users.digitalCommNumber, rawIdentifier),
          eq(users.email, rawIdentifier.toLowerCase()),
        ),
      )
      .limit(1);

    const flagsMap = await getUserSecurityFlagsMap();

    if (mode === 'register') {
      if (!rawGmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawGmail)) {
        res.status(400).json({ error: 'সঠিক Gmail ঠিকানা দিন (OTP পাঠানোর জন্য)।' });
        return;
      }
      if (matchedUser) {
        res.status(409).json({
          error: 'এই মোবাইল নম্বর বা আইডি দিয়ে ইতিমধ্যে অ্যাকাউন্ট তৈরি আছে। লগইন ট্যাবে গিয়ে পাসওয়ার্ড দিয়ে প্রবেশ করুন।',
        });
        return;
      }
      const { companyUserId, digitalCommNumber, qrToken } = await generateNextUserIdentity();
      const newUid = `pcb_${crypto.randomBytes(10).toString('hex')}`;
      const [inserted] = await db
        .insert(users)
        .values({
          uid: newUid,
          email: rawGmail,
          displayName: formatProfessionalName(rawName) || 'নতুন গ্রাহক',
          phone: cleanDigits,
          role: 'customer',
          hierarchyTier: 'customer',
          companyUserId,
          digitalCommNumber,
          qrToken,
          walletBalance: 0,
          availablePoints: 0,
          earnedPoints: 0,
          workPoints: 0,
          frozenPoints: 0,
          redeemedPoints: 0,
        })
        .returning();
      matchedUser = inserted;

      const cleanRefBy = String(body.referredByCode || '').trim().slice(0, 60);
      const assignedCard4x4 = await ensureUserHas16DigitCardAndReferral(newUid, companyUserId);
      if (cleanRefBy) {
        await db.execute(
          sql`UPDATE referral_profiles SET referred_by_code = ${cleanRefBy} WHERE user_uid = ${newUid} AND referred_by_code = ''`,
        ).catch(() => {});
      }
      const nowIso = new Date().toISOString();
      const newFlag: UserSecurityFlag = {
        uid: newUid,
        mustChangePassword: false,
        passwordHash: hashPasswordScrypt(password),
        signupType: 'standard',
        createdByUid: newUid,
        referredByCode: cleanRefBy,
        assignedCard4x4,
        balanceDisplayApproved: false,
        balanceDisplayApprovedAt: null,
        passwordChangedAt: nowIso,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      flagsMap[newUid] = newFlag;
      await kvSet(KV_KEYS.USER_SECURITY_FLAGS, flagsMap, 'User Security Flags', newUid);
      ensureUserDpsAccount({
        uid: newUid,
        displayName: matchedUser.displayName,
        companyUserId: matchedUser.companyUserId,
        role: matchedUser.role,
        hierarchyTier: matchedUser.hierarchyTier,
      }).catch((e) => console.error('Auto-provision DPS on signup error:', e));
    } else {
      if (!matchedUser) {
        res.status(401).json({
          error: 'এই মোবাইল নম্বর বা আইডি খুঁজে পাওয়া যায়নি। নতুন হলে “নতুন অ্যাকাউন্ট” ট্যাবে রেজিস্ট্রেশন করুন।',
        });
        return;
      }
      const secFlag = flagsMap[matchedUser.uid];
      if (!secFlag?.passwordHash) {
        res.status(401).json({
          error: 'এই অ্যাকাউন্টের পাসওয়ার্ড এখনো সেট করা নেই। সুপার অ্যাডমিন বা অ্যাকাউন্ট ওপেনিং থেকে পাসওয়ার্ড সেট করুন।',
        });
        return;
      }
      if (!verifyScryptPassword(password, secFlag.passwordHash)) {
        res.status(401).json({ error: 'মোবাইল নম্বর/আইডি বা পাসওয়ার্ড সঠিক নয়।' });
        return;
      }
      // Allow updating blank email with verified Gmail if supplied during first OTP login
      if (rawGmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawGmail) && !matchedUser.email.includes('@')) {
        const [updated] = await db
          .update(users)
          .set({ email: rawGmail, updatedAt: new Date() })
          .where(eq(users.uid, matchedUser.uid))
          .returning();
        if (updated) matchedUser = updated;
      }
    }

    // Check dual-device lockout before sending OTP
    const sessionState = await getAccountSessionState(matchedUser.uid);
    if (sessionState.globalState === 'LOCKED_BOTH') {
      res.status(403).json({
        error: 'নিরাপত্তার কারণে এই অ্যাকাউন্টটি লক (LOCKED_BOTH) করা আছে। সুপার অ্যাডমিনের অনুমোদন নিন।',
        code: 'LOCKED_BOTH',
      });
      return;
    }

    const targetEmail = (matchedUser.email || rawGmail || '').trim();
    if (!targetEmail.includes('@')) {
      res.status(400).json({ error: 'OTP পাঠানোর জন্য অ্যাকাউন্টে একটি বৈধ Gmail যুক্ত থাকা প্রয়োজন।' });
      return;
    }

    const challengeId = `otp_${crypto.randomBytes(12).toString('hex')}`;
    const otpCode = String(crypto.randomInt(100000, 1000000));
    const maskedGmail = maskEmail(targetEmail);

    const challenges = await kvGet<Record<string, StoredOtpChallenge>>(OTP_CHALLENGES_KEY, {});
    const nowMs = Date.now();
    // Prune expired challenges
    for (const [k, v] of Object.entries(challenges)) {
      if (v.expiresAt < nowMs) delete challenges[k];
    }
    challenges[challengeId] = {
      challengeId,
      uid: matchedUser.uid,
      email: targetEmail,
      maskedGmail,
      otpHash: hashOtp(challengeId, otpCode),
      expiresAt: nowMs + 5 * 60 * 1000,
      attempts: 0,
      verified: false,
      createdAt: new Date().toISOString(),
    };
    await kvSet(OTP_CHALLENGES_KEY, challenges, 'Auth Gmail OTP Challenges', matchedUser.uid);

    const smtpDelivered = await trySendGmailOtp(targetEmail, otpCode, matchedUser.displayName);

    await logPlatformAudit({
      actorUid: matchedUser.uid,
      actorEmail: targetEmail,
      eventType: 'auth.bkash_gate.otp_issued',
      resourceType: 'auth_challenge',
      resourceId: challengeId,
      summary: `Issued 6-digit Gmail OTP to ${maskedGmail} (smtpDelivered=${String(smtpDelivered)})`,
    });

    const isProd = process.env.NODE_ENV === 'production';
    const isPrivilegedTarget =
      matchedUser.role === 'admin' ||
      matchedUser.hierarchyTier === 'company_ownership' ||
      targetEmail.toLowerCase() === SUPER_ADMIN_EMAIL.toLowerCase();
    res.json({
      challengeId,
      maskedGmail,
      smtpDelivered,
      verificationMode: 'zero_cost_gmail_otp',
      expiresInSec: 300,
      // Strictly never expose preview OTP in production OR for privileged/owner/admin accounts
      ...(!isProd && !smtpDelivered && !isPrivilegedTarget ? { stagingOtpNotice: otpCode } : {}),
    });
  } catch (err) {
    console.error('POST /api/auth/login-otp error:', err);
    res.status(500).json({ error: 'লগইন OTP প্রক্রিয়াকরণে সমস্যা হয়েছে।' });
  }
});

// 2) POST /api/auth/verify-otp — Verify 6-Digit Gmail OTP and Issue Signed Gate Session
bkashAuthWalletRouter.post('/auth/verify-otp', async (req, res) => {
  try {
    const body = (req.body || {}) as Record<string, unknown>;
    const challengeId = String(body.challengeId || '').trim();
    const otp = String(body.otp || '').trim();
    const deviceId = String(body.deviceId || 'web-device').trim().slice(0, 64);
    const platformRaw = String(body.platform || 'mobile').trim();
    const platform = platformRaw === 'desktop' ? 'desktop' : 'mobile';

    const ipVerifyKey = `otp_ver_ip:${String(req.ip || 'unknown')}`;
    if (!checkOtpRateLimit(ipVerifyKey, 15, 10 * 60 * 1000)) {
      res.status(429).json({
        error: 'অনেকবার ভুল চেষ্টা হয়েছে। কিছুক্ষণ পর আবার চেষ্টা করুন।',
      });
      return;
    }

    if (!challengeId || !/^\d{6}$/.test(otp)) {
      res.status(400).json({ error: 'সঠিক ৬-সংখ্যার OTP কোড লিখুন।' });
      return;
    }

    const challenges = await kvGet<Record<string, StoredOtpChallenge>>(OTP_CHALLENGES_KEY, {});
    const rec = challenges[challengeId];
    if (!rec || rec.verified) {
      res.status(401).json({ error: 'OTP সেশনটি পাওয়া যায়নি বা ইতিমধ্যে ব্যবহৃত হয়েছে।' });
      return;
    }
    if (Date.now() > rec.expiresAt) {
      delete challenges[challengeId];
      await kvSet(OTP_CHALLENGES_KEY, challenges, 'Auth Gmail OTP Challenges', rec.uid);
      res.status(401).json({ error: 'OTP কোডের মেয়াদ শেষ হয়ে গেছে। নতুন কোড পাঠান।' });
      return;
    }

    rec.attempts += 1;
    const providedHash = Buffer.from(hashOtp(challengeId, otp), 'hex');
    const expectedHash = Buffer.from(rec.otpHash, 'hex');
    const matched =
      providedHash.length === expectedHash.length &&
      crypto.timingSafeEqual(providedHash, expectedHash);

    if (!matched) {
      if (rec.attempts >= 5) {
        delete challenges[challengeId];
      }
      await kvSet(OTP_CHALLENGES_KEY, challenges, 'Auth Gmail OTP Challenges', rec.uid);
      res.status(401).json({
        error: `ভুল OTP কোড (${rec.attempts}/৫ বার চেষ্টা)।`,
      });
      return;
    }

    rec.verified = true;
    delete challenges[challengeId];
    await kvSet(OTP_CHALLENGES_KEY, challenges, 'Auth Gmail OTP Challenges', rec.uid);

    const devStatus = await registerDeviceLogin(
      rec.uid,
      deviceId,
      platform,
      req.ip || '0.0.0.0',
      rec.uid,
    );
    if (devStatus.status === 'LOCKED_BOTH') {
      res.status(403).json({ error: devStatus.messageBn, code: 'LOCKED_BOTH' });
      return;
    }

    const [userRow] = await db.select().from(users).where(eq(users.uid, rec.uid)).limit(1);
    if (!userRow) {
      res.status(404).json({ error: 'অ্যাকাউন্ট পাওয়া যায়নি।' });
      return;
    }

    const referralCard4x4 = await ensureUserHas16DigitCardAndReferral(userRow.uid, userRow.companyUserId);
    const flagsMap = await getUserSecurityFlagsMap();
    const cardVerified = Boolean(flagsMap[userRow.uid]?.assignedCard4x4 || referralCard4x4);
    const balanceDisplay = await resolveBalanceDisplayForUser({
      uid: userRow.uid,
      role: userRow.role,
      hierarchyTier: userRow.hierarchyTier,
      walletBalance: userRow.walletBalance,
      availablePoints: userRow.availablePoints,
      earnedPoints: userRow.earnedPoints,
      flag: flagsMap[userRow.uid] || null,
      isSuperAdminEmail: (userRow.email || '').toLowerCase() === SUPER_ADMIN_EMAIL.toLowerCase(),
    });

    const nowMs = Date.now();
    const sessionToken = await signGateSessionToken({
      uid: userRow.uid,
      email: userRow.email,
      deviceHash: hashDeviceId(deviceId),
      iat: nowMs,
      exp: nowMs + 2 * 60 * 60 * 1000, // Short-lived 2-hour device-bound session
    });

    await logPlatformAudit({
      actorUid: userRow.uid,
      actorEmail: userRow.email,
      eventType: 'auth.bkash_gate.unlocked',
      resourceType: 'user_account',
      resourceId: userRow.uid,
      summary: `User unlocked app via Gmail 6-digit OTP on ${platform}`,
    });

    res.json({
      sessionToken,
      deviceStatus: devStatus.status,
      user: {
        uid: userRow.uid,
        displayName: userRow.displayName,
        phone: userRow.phone,
        email: userRow.email,
        companyUserId: userRow.companyUserId,
        referralCard4x4,
        walletBalance: balanceDisplay.allowed ? userRow.walletBalance : 0,
        availablePoints: balanceDisplay.allowed ? userRow.availablePoints : 0,
        earnedPoints: balanceDisplay.allowed ? userRow.earnedPoints : 0,
        workPoints: balanceDisplay.allowed ? userRow.workPoints : 0,
        balanceDisplayAllowed: balanceDisplay.allowed,
        balanceDisplayReason: balanceDisplay.reason,
        cardVerified,
      },
    });
  } catch (err) {
    console.error('POST /api/auth/verify-otp error:', err);
    res.status(500).json({ error: 'OTP যাচাই করা যায়নি।' });
  }
});

// 3) GET /api/auth/gate-session — Validate persisted Gate Token and return live balances
bkashAuthWalletRouter.get('/auth/gate-session', async (req, res) => {
  try {
    const resolved = await resolveAuthenticatedUid(req);
    if (!resolved) {
      res.status(401).json({ authenticated: false });
      return;
    }
    const [userRow] = await db.select().from(users).where(eq(users.uid, resolved.uid)).limit(1);
    if (!userRow) {
      res.status(401).json({ authenticated: false });
      return;
    }
    const sessionState = await getAccountSessionState(userRow.uid);
    if (sessionState.globalState === 'LOCKED_BOTH') {
      res.status(403).json({
        authenticated: false,
        code: 'LOCKED_BOTH',
        error: 'নিরাপত্তার কারণে এই অ্যাকাউন্টটি লক করা আছে।',
      });
      return;
    }
    const referralCard4x4 = await ensureUserHas16DigitCardAndReferral(userRow.uid, userRow.companyUserId);
    const flagsMap = await getUserSecurityFlagsMap();
    const balanceDisplay = await resolveBalanceDisplayForUser({
      uid: userRow.uid,
      role: userRow.role,
      hierarchyTier: userRow.hierarchyTier,
      walletBalance: userRow.walletBalance,
      availablePoints: userRow.availablePoints,
      earnedPoints: userRow.earnedPoints,
      flag: flagsMap[userRow.uid] || null,
      isSuperAdminEmail: (userRow.email || '').toLowerCase() === SUPER_ADMIN_EMAIL.toLowerCase(),
    });
    res.json({
      authenticated: true,
      user: {
        uid: userRow.uid,
        displayName: userRow.displayName,
        phone: userRow.phone,
        email: userRow.email,
        companyUserId: userRow.companyUserId,
        referralCard4x4,
        walletBalance: balanceDisplay.allowed ? userRow.walletBalance : 0,
        availablePoints: balanceDisplay.allowed ? userRow.availablePoints : 0,
        earnedPoints: balanceDisplay.allowed ? userRow.earnedPoints : 0,
        workPoints: balanceDisplay.allowed ? userRow.workPoints : 0,
        balanceDisplayAllowed: balanceDisplay.allowed,
        balanceDisplayReason: balanceDisplay.reason,
        cardVerified: Boolean(flagsMap[userRow.uid]?.assignedCard4x4 || referralCard4x4),
      },
    });
  } catch (err) {
    console.error('GET /api/auth/gate-session error:', err);
    res.status(500).json({ authenticated: false });
  }
});

// 4) GET /api/wallet/funds — Returns selectable funds for Fund-to-Fund transfer UI
bkashAuthWalletRouter.get('/wallet/funds', async (req, res) => {
  try {
    const resolved = await resolveAuthenticatedUid(req);
    if (!resolved) {
      res.status(401).json({ error: 'অনুগ্রহ করে আগে লগইন করুন।' });
      return;
    }
    const [userRow] = await db.select().from(users).where(eq(users.uid, resolved.uid)).limit(1);
    if (!userRow) {
      res.status(404).json({ error: 'অ্যাকাউন্ট পাওয়া যায়নি।' });
      return;
    }
    const balanceDisplay = await resolveBalanceDisplayForUser({
      uid: userRow.uid,
      role: userRow.role,
      hierarchyTier: userRow.hierarchyTier,
      walletBalance: userRow.walletBalance,
      availablePoints: userRow.availablePoints,
      earnedPoints: userRow.earnedPoints,
      isSuperAdminEmail: (userRow.email || '').toLowerCase() === SUPER_ADMIN_EMAIL.toLowerCase(),
    });
    res.json({
      balanceDisplayAllowed: balanceDisplay.allowed,
      balanceDisplayReason: balanceDisplay.reason,
      funds: [
        { id: 'wallet_balance', labelBn: FUND_LABELS.wallet_balance, balance: balanceDisplay.allowed ? userRow.walletBalance : 0 },
        { id: 'available_points', labelBn: FUND_LABELS.available_points, balance: balanceDisplay.allowed ? userRow.availablePoints : 0 },
        { id: 'earned_points', labelBn: FUND_LABELS.earned_points, balance: balanceDisplay.allowed ? userRow.earnedPoints : 0 },
        { id: 'work_points', labelBn: FUND_LABELS.work_points, balance: balanceDisplay.allowed ? userRow.workPoints : 0 },
      ],
    });
  } catch (err) {
    console.error('GET /api/wallet/funds error:', err);
    res.status(500).json({ error: 'ফান্ড তথ্য লোড করা যায়নি।' });
  }
});

// 5) POST /api/wallet/transfer-points — Atomic Server-Side Fund-to-Fund Point Transfer
bkashAuthWalletRouter.post('/wallet/transfer-points', async (req, res) => {
  try {
    const resolved = await resolveAuthenticatedUid(req);
    if (!resolved) {
      res.status(401).json({ error: 'অনুগ্রহ করে আগে লগইন করুন।' });
      return;
    }
    const actorUid = resolved.uid;
    const body = (req.body || {}) as Record<string, unknown>;
    const idempotencyKey = sanitizeIdempotencyKey(
      req.headers['idempotency-key'] || body.idempotencyKey,
    );
    if (!idempotencyKey) {
      res.status(400).json({ error: 'ডুপ্লিকেট ট্রান্সফার রোধে Idempotency-Key আবশ্যক।' });
      return;
    }

    const fromFundId = String(body.fromFundId || '').trim() as FundKey;
    const toFundId = String(body.toFundId || '').trim() as FundKey;
    const rawPoints = Number(body.points);
    const points = Math.round(rawPoints);

    if (!VALID_FUNDS.has(fromFundId) || !VALID_FUNDS.has(toFundId) || fromFundId === toFundId) {
      res.status(400).json({ error: 'সঠিক উৎস এবং গন্তব্য ফান্ড নির্বাচন করুন।' });
      return;
    }
    if (!Number.isFinite(rawPoints) || points <= 0 || points > 1000000) {
      res.status(400).json({ error: 'সঠিক পয়েন্টের পরিমাণ লিখুন (১ - ১০,০০,০০০)।' });
      return;
    }

    // Preserve 403 CARD_REQUIRED guard for unverified demo/restricted accounts
    const flagsMap = await getUserSecurityFlagsMap();
    const secFlag = flagsMap[actorUid] as (UserSecurityFlag & { is_demo?: boolean; card_verified?: boolean }) | undefined;
    if (secFlag?.is_demo && secFlag?.card_verified === false) {
      res.status(403).json({
        error: 'কার্ড ভেরিফিকেশন সম্পন্ন না হওয়া পর্যন্ত ফান্ড ট্রান্সফার বন্ধ রয়েছে।',
        code: 'CARD_REQUIRED',
      });
      return;
    }

    const payloadHash = hashIdempotencyPayload({ fromFundId, toFundId, points });
    const scopedKey = `fund:${idempotencyKey}`;
    const idemCheck = await lookupIdempotencyRecord('points_transfer', actorUid, scopedKey, payloadHash);
    if (idemCheck.state === 'CONFLICT') {
      res.status(409).json({ error: 'একই Idempotency-Key ভিন্ন তথ্যে ব্যবহার করা যাবে না।' });
      return;
    }
    if (idemCheck.state === 'HIT') {
      res.status(200).json({ ...idemCheck.record.responseJson, deduplicated: true });
      return;
    }

    const txRef = buildWalletIdempotencyTxRef(actorUid, scopedKey);

    const outcome = await db.transaction(async (tx) => {
      const lockRes = await tx.execute(
        sql`SELECT id, role, wallet_balance, available_points, earned_points, work_points, hierarchy_tier, kyc_status
            FROM users WHERE uid = ${actorUid} FOR UPDATE`,
      );
      const row = (lockRes.rows?.[0] ?? null) as {
        id: number;
        role: string;
        wallet_balance: number;
        available_points: number;
        earned_points: number;
        work_points: number;
        hierarchy_tier: string;
        kyc_status: string;
      } | null;

      if (!row) {
        return { ok: false as const, status: 404, error: 'ব্যবহারকারী অ্যাকাউন্ট পাওয়া যায়নি।' };
      }

      const balances: Record<FundKey, number> = {
        wallet_balance: Number(row.wallet_balance || 0),
        available_points: Number(row.available_points || 0),
        earned_points: Number(row.earned_points || 0),
        work_points: Number(row.work_points || 0),
      };

      const secEval = await evaluateTransferSecurityAndAntiTheft({
        senderUid: actorUid,
        senderTier: row.hierarchy_tier || 'customer',
        senderKycStatus: row.kyc_status || 'Unverified',
        amount: points,
        currentAvailableBalance: balances[fromFundId],
        recipientIdentifier: `fund:${toFundId}`,
        isCompanyAccount: row.hierarchy_tier === 'company_ownership',
        isSuperAdmin: row.role === 'admin',
        isRootOwner: false,
      });
      if (!secEval.allowed) {
        return {
          ok: false as const,
          status: secEval.statusCode || 403,
          error: secEval.error || 'নিরাপত্তা নীতিমালা অনুযায়ী ট্রান্সফার ব্লক করা হয়েছে।',
        };
      }

      if (balances[fromFundId] < points) {
        return {
          ok: false as const,
          status: 400,
          error: `${FUND_LABELS[fromFundId]}-এ পর্যাপ্ত পয়েন্ট/ব্যালেন্স নেই (বর্তমান: ${balances[fromFundId]})।`,
        };
      }

      const prevFrom = balances[fromFundId];
      balances[fromFundId] -= points;
      balances[toFundId] += points;

      await tx
        .update(users)
        .set({
          walletBalance: balances.wallet_balance,
          availablePoints: balances.available_points,
          earnedPoints: balances.earned_points,
          workPoints: balances.work_points,
          updatedAt: new Date(),
        })
        .where(eq(users.uid, actorUid));

      const [walletTxRow] = await tx
        .insert(walletTransactions)
        .values({
          tenantId: 1,
          txRef,
          userUid: actorUid,
          txType: 'fund_transfer',
          serviceName: 'ফান্ড-টু-ফান্ড পয়েন্ট ট্রান্সফার',
          direction: 'debit',
          amount: points,
          fee: 0,
          counterparty: FUND_LABELS[toFundId],
          note: `${FUND_LABELS[fromFundId]} -> ${FUND_LABELS[toFundId]}`,
          status: 'Completed',
        })
        .returning();

      await tx.insert(financialLedgers).values([
        {
          tenantId: 1,
          ledgerType: 'fund_to_fund_point_transfer',
          entryRef: `LED-${txRef}-DR`,
          userUid: actorUid,
          direction: 'debit',
          amount: points,
          previousBalance: prevFrom,
          newBalance: balances[fromFundId],
          reason: `Internal fund-to-fund debit: ${fromFundId} -> ${toFundId}`,
          adminUid: actorUid,
          status: 'verified',
          metaJson: {
            currency: 'BDT',
            idempotencyKey,
            sourceChannel: 'INTERNAL',
            fromFundId,
            toFundId,
            points,
            balancesAfter: balances,
            pairedEntryRef: `LED-${txRef}-CR`,
          },
        },
        {
          tenantId: 1,
          ledgerType: 'fund_to_fund_point_transfer',
          entryRef: `LED-${txRef}-CR`,
          userUid: actorUid,
          direction: 'credit',
          amount: points,
          previousBalance: balances[toFundId] - points,
          newBalance: balances[toFundId],
          reason: `Internal fund-to-fund credit: ${fromFundId} -> ${toFundId}`,
          adminUid: actorUid,
          status: 'verified',
          metaJson: {
            currency: 'BDT',
            idempotencyKey,
            sourceChannel: 'INTERNAL',
            fromFundId,
            toFundId,
            points,
            balancesAfter: balances,
            pairedEntryRef: `LED-${txRef}-DR`,
          },
        },
      ]);

      return {
        ok: true as const,
        balances,
        transaction: walletTxRow,
      };
    });

    if (!outcome.ok) {
      res.status(outcome.status).json({ error: outcome.error });
      return;
    }

    const responseBody = {
      ok: true,
      balances: outcome.balances,
      transaction: outcome.transaction,
    };
    await storeIdempotencyRecord('points_transfer', actorUid, scopedKey, payloadHash, 200, responseBody);

    // Strictly INTERNAL self fund-to-fund move: excluded from Safe Money fee accrual & external bank settlement
    recordSettlementEntry({
      txRef,
      userUid: actorUid,
      ledgerType: 'fund_to_fund_point_transfer',
      sourceChannel: 'INTERNAL',
      gatewayTxnId: '',
      idempotencyKey,
      amountBdt: points,
      status: 'SETTLED',
      counterparty: `${fromFundId} -> ${toFundId}`,
    }).catch(() => {});

    res.json(responseBody);
  } catch (err) {
    console.error('POST /api/wallet/transfer-points error:', err);
    res.status(500).json({ error: 'ফান্ড ট্রান্সফার সম্পন্ন করা যায়নি।' });
  }
});

// 6) GET /api/wallet/qr-recipient/:code — Safe customer QR lookup for Details / Send Money / Cash Out
//    NEVER exposes balance, email, password hash, internal uid, or full private phone.
bkashAuthWalletRouter.get('/wallet/qr-recipient/:code', async (req, res) => {
  try {
    const resolved = await resolveAuthenticatedUid(req);
    if (!resolved) {
      res.status(401).json({ error: 'গ্রাহকের QR তথ্য দেখতে আগে লগইন করুন।' });
      return;
    }
    const rawCode = decodeURIComponent(String(req.params.code || '')).trim().slice(0, 80);
    if (!rawCode || rawCode.length < 4) {
      res.status(400).json({ error: 'সঠিক গ্রাহক QR কোড, কার্ড নম্বর বা আইডি দিন।' });
      return;
    }

    const normalizedDigits = rawCode.replace(/[\s-]/g, '');
    const poolCard = await findGradePoolCard(rawCode);
    const lookupKey = poolCard?.assignedUid || rawCode;

    const [target] = await db
      .select({
        uid: users.uid,
        displayName: users.displayName,
        companyUserId: users.companyUserId,
        digitalCommNumber: users.digitalCommNumber,
        phone: users.phone,
        hierarchyTier: users.hierarchyTier,
      })
      .from(users)
      .where(
        or(
          eq(users.uid, lookupKey),
          eq(users.companyUserId, rawCode.toUpperCase()),
          eq(users.digitalCommNumber, rawCode),
          eq(users.qrToken, rawCode),
          eq(users.phone, normalizedDigits),
        ),
      )
      .limit(1);

    if (!target) {
      res.status(404).json({ error: 'এই QR কোড বা আইডির কোনো গ্রাহক অ্যাকাউন্ট পাওয়া যায়নি।' });
      return;
    }

    const card = poolCard?.assignedUid === target.uid ? poolCard : await findGradePoolCardByUid(target.uid);
    const cardNumber4x4 = card?.displayCard4x4 || '';
    const tierLabelMap: Record<string, string> = {
      company_ownership: 'অফিশিয়াল কোম্পানি অ্যাকাউন্ট',
      divisional: 'বিভাগীয় অ্যাকাউন্ট',
      agent: 'অনুমোদিত এজেন্ট',
      customer: 'গ্রাহক অ্যাকাউন্ট',
    };

    res.json({
      ok: true,
      recipient: {
        displayName: target.displayName,
        companyUserId: target.companyUserId || '',
        cardNumber4x4,
        maskedPhone: maskPhoneSafe(target.phone),
        roleLabelBn: tierLabelMap[target.hierarchyTier || 'customer'] || 'গ্রাহক অ্যাকাউন্ট',
        qrTargetCode: target.companyUserId || cardNumber4x4 || target.digitalCommNumber || normalizedDigits,
      },
    });
  } catch (err) {
    console.error('GET /api/wallet/qr-recipient/:code error:', err);
    res.status(500).json({ error: 'গ্রাহক QR তথ্য লোড করা যায়নি।' });
  }
});

async function requireSuperAdminDual(req: express.Request): Promise<{ uid: string; email: string } | null> {
  // Strictly block Gate / OTP / WhatsApp / Customer tokens from ever escalating into Admin/Treasury endpoints
  const gateHeader = String(req.headers['x-gate-token'] || '').trim();
  const authHeader = String(req.headers.authorization || '').trim();
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice('Bearer '.length).trim() : '';
  if (gateHeader || !bearer || bearer.startsWith('pgs1.')) {
    return null;
  }

  try {
    const decoded = await adminAuth.verifyIdToken(bearer);
    const email = String(decoded.email || '').trim().toLowerCase();
    if (!decoded.uid || !decoded.email_verified || email !== SUPER_ADMIN_EMAIL.toLowerCase()) {
      return null;
    }

    const mfaHeader = String(req.headers['x-super-admin-mfa'] || '').trim();
    const verifiedMfa = await verifySuperAdminMfaToken(mfaHeader, {
      uid: decoded.uid,
      email,
    });
    if (!verifiedMfa) {
      return null;
    }

    return { uid: decoded.uid, email };
  } catch {
    return null;
  }
}

// 7) GET /api/admin/users/balance-visibility — Super Admin list of accounts & balance view permission
bkashAuthWalletRouter.get('/admin/users/balance-visibility', async (req, res) => {
  try {
    const admin = await requireSuperAdminDual(req);
    if (!admin) {
      res.status(403).json({ error: 'শুধু সুপার অ্যাডমিন এই অনুমতি তালিকা দেখতে পারবেন।' });
      return;
    }
    const rows = await db
      .select({
        uid: users.uid,
        displayName: users.displayName,
        companyUserId: users.companyUserId,
        digitalCommNumber: users.digitalCommNumber,
        phone: users.phone,
        email: users.email,
        role: users.role,
        hierarchyTier: users.hierarchyTier,
        walletBalance: users.walletBalance,
        availablePoints: users.availablePoints,
        earnedPoints: users.earnedPoints,
        workPoints: users.workPoints,
        createdAt: users.createdAt,
      })
      .from(users)
      .orderBy(desc(users.createdAt))
      .limit(120);

    const flagsMap = await getUserSecurityFlagsMap();
    const list = await Promise.all(
      rows.map(async (row) => {
        const status = await resolveBalanceDisplayForUser({
          uid: row.uid,
          role: row.role,
          hierarchyTier: row.hierarchyTier,
          walletBalance: row.walletBalance,
          availablePoints: row.availablePoints,
          earnedPoints: row.earnedPoints,
          flag: flagsMap[row.uid] || null,
          isSuperAdminEmail: (row.email || '').toLowerCase() === SUPER_ADMIN_EMAIL.toLowerCase(),
        });
        const card = await findGradePoolCardByUid(row.uid);
        return {
          uid: row.uid,
          displayName: formatProfessionalName(row.displayName),
          companyUserId: row.companyUserId || '',
          digitalCommNumber: row.digitalCommNumber || '',
          cardNumber4x4: card?.displayCard4x4 || '',
          phone: row.phone || '',
          maskedPhone: maskPhoneSafe(row.phone),
          email: row.email || '',
          referredByCode: flagsMap[row.uid]?.referredByCode || '',
          role: row.role,
          hierarchyTier: row.hierarchyTier,
          walletBalance: Number(row.walletBalance || 0),
          availablePoints: Number(row.availablePoints || 0),
          earnedPoints: Number(row.earnedPoints || 0),
          workPoints: Number(row.workPoints || 0),
          balanceDisplayAllowed: status.allowed,
          balanceDisplayApproved: status.balanceDisplayApproved,
          hasIncomingCredit: status.hasIncomingCredit,
          reason: status.reason,
          createdAt: row.createdAt,
        };
      }),
    );

    res.json({ ok: true, accounts: list });
  } catch (err) {
    console.error('GET /api/admin/users/balance-visibility error:', err);
    res.status(500).json({ error: 'অ্যাকাউন্ট তালিকা লোড করা যায়নি।' });
  }
});

// 8) POST /api/admin/users/:uid/balance-visibility — Super Admin grants/revokes balance viewing permission
bkashAuthWalletRouter.post('/admin/users/:uid/balance-visibility', async (req, res) => {
  try {
    const admin = await requireSuperAdminDual(req);
    if (!admin) {
      res.status(403).json({ error: 'শুধু সুপার অ্যাডমিন ব্যালেন্স দেখার অনুমতি দিতে পারবেন।' });
      return;
    }
    const targetUid = String(req.params.uid || '').trim().slice(0, 128);
    const approved = Boolean(req.body?.approved);
    if (!targetUid) {
      res.status(400).json({ error: 'সঠিক অ্যাকাউন্ট আইডি দিন।' });
      return;
    }

    const [target] = await db
      .select({ uid: users.uid, displayName: users.displayName, companyUserId: users.companyUserId })
      .from(users)
      .where(eq(users.uid, targetUid))
      .limit(1);
    if (!target) {
      res.status(404).json({ error: 'অ্যাকাউন্টটি পাওয়া যায়নি।' });
      return;
    }

    const updatedFlag = await setBalanceDisplayPermission(targetUid, approved, admin.uid);
    await logPlatformAudit({
      tenantId: 1,
      actorUid: admin.uid,
      actorEmail: admin.email,
      actorRole: 'super_admin',
      eventType: 'BALANCE_DISPLAY_PERMISSION_UPDATED',
      resourceType: 'user_account',
      resourceId: targetUid,
      summary: `${target.displayName} (${target.companyUserId || targetUid}) ব্যালেন্স দেখার অনুমতি: ${approved ? 'অনুমোদিত' : 'বন্ধ'}`,
      metadata: { targetUid, approved, adminUid: admin.uid },
    });

    res.json({
      ok: true,
      uid: targetUid,
      balanceDisplayApproved: Boolean(updatedFlag.balanceDisplayApproved),
    });
  } catch (err) {
    console.error('POST /api/admin/users/:uid/balance-visibility error:', err);
    res.status(500).json({ error: 'অনুমতি আপডেট করা যায়নি।' });
  }
});

// Helper: resolve the user's own system-issued 16-digit card digits (never exposes full card to client)
async function getUserAssignedCardDigits(uid: string, companyUserId?: string | null): Promise<string> {
  const flagsMap = await getUserSecurityFlagsMap();
  const fromFlag = String(flagsMap[uid]?.assignedCard4x4 || '').replace(/\D/g, '');
  if (fromFlag.length === 16) return fromFlag;
  const fromPool = await findGradePoolCardByUid(uid).catch(() => null);
  const poolDigits = String(fromPool?.cardNumber16 || '').replace(/\D/g, '');
  if (poolDigits.length === 16) return poolDigits;
  if (companyUserId) {
    const ensured = await ensureUserHas16DigitCardAndReferral(uid, companyUserId).catch(() => '');
    const ensuredDigits = String(ensured || '').replace(/\D/g, '');
    if (ensuredDigits.length === 16) return ensuredDigits;
  }
  return '';
}

function timingSafeDigitsEqual(aRaw: string, bRaw: string): boolean {
  const a = Buffer.from(aRaw, 'utf8');
  const b = Buffer.from(bRaw, 'utf8');
  if (a.length !== b.length || a.length === 0) return false;
  return crypto.timingSafeEqual(a, b);
}

// 9) GET /api/whatsapp/lock-status — Check whether current account holder has unlocked Prachin WhatsApp via 16-digit card
bkashAuthWalletRouter.get('/whatsapp/lock-status', async (req, res) => {
  try {
    const resolved = await resolveAuthenticatedUid(req);
    if (!resolved) {
      res.status(401).json({ error: 'আগে লগইন করুন।', unlocked: false, eligible: false });
      return;
    }
    const [userRow] = await db
      .select({ uid: users.uid, companyUserId: users.companyUserId })
      .from(users)
      .where(eq(users.uid, resolved.uid))
      .limit(1);
    if (!userRow) {
      res.status(404).json({ error: 'অ্যাকাউন্ট পাওয়া যায়নি।', unlocked: false, eligible: false });
      return;
    }
    const flagsMap = await getUserSecurityFlagsMap();
    const flag = flagsMap[userRow.uid];
    const cardDigits = await getUserAssignedCardDigits(userRow.uid, userRow.companyUserId);
    const eligible = cardDigits.length === 16;
    const unlocked = eligible && Boolean(flag?.whatsappUnlocked);
    res.json({
      unlocked,
      eligible,
      unlockedAt: unlocked ? flag?.whatsappUnlockedAt || null : null,
      cardHintMasked: eligible ? `****-****-****-${cardDigits.slice(-4)}` : null,
    });
  } catch (err) {
    console.error('GET /api/whatsapp/lock-status error:', err);
    res.status(500).json({ error: 'হোয়াটসঅ্যাপ স্ট্যাটাস যাচাই করা যায়নি।' });
  }
});

// 10) POST /api/whatsapp/unlock — Verify user's own auto-generated 16-digit card to unlock Prachin WhatsApp + record audit
bkashAuthWalletRouter.post('/whatsapp/unlock', async (req, res) => {
  try {
    const resolved = await resolveAuthenticatedUid(req);
    if (!resolved) {
      res.status(401).json({ error: 'আগে লগইন করুন।' });
      return;
    }
    const ipUidKey = `wa_unlock:${resolved.uid}:${String(req.ip || 'unknown')}`;
    if (!checkOtpRateLimit(ipUidKey, 6, 10 * 60 * 1000)) {
      res.status(429).json({
        error: 'অনেকবার ভুল চেষ্টা হয়েছে। ১০ মিনিট পর আবার চেষ্টা করুন।',
      });
      return;
    }

    const inputDigits = String(req.body?.cardNumber || '').replace(/\D/g, '');
    if (inputDigits.length !== 16) {
      res.status(400).json({ error: 'সঠিক ১৬-ডিজিট কার্ড নম্বরটি সম্পূর্ণ লিখুন।' });
      return;
    }

    const [userRow] = await db
      .select({ uid: users.uid, email: users.email, displayName: users.displayName, companyUserId: users.companyUserId })
      .from(users)
      .where(eq(users.uid, resolved.uid))
      .limit(1);
    if (!userRow) {
      res.status(404).json({ error: 'অ্যাকাউন্ট পাওয়া যায়নি।' });
      return;
    }

    const assignedDigits = await getUserAssignedCardDigits(userRow.uid, userRow.companyUserId);
    if (assignedDigits.length !== 16) {
      res.status(403).json({
        code: 'CARD_REQUIRED',
        error: 'আপনার অ্যাকাউন্টে এখনো ১৬-ডিজিট কার্ড তৈরি হয়নি।',
      });
      return;
    }

    if (!timingSafeDigitsEqual(inputDigits, assignedDigits)) {
      await logPlatformAudit({
        actorUid: userRow.uid,
        actorEmail: userRow.email,
        eventType: 'whatsapp.card_unlock_failed',
        resourceType: 'user_account',
        resourceId: userRow.uid,
        summary: 'Failed 16-digit card verification attempt for Prachin WhatsApp unlock',
      });
      res.status(403).json({
        code: 'INVALID_CARD_NUMBER',
        error: 'কার্ড নম্বরটি মেলেনি। আপনার নিজের ১৬-ডিজিট কার্ড নম্বরটি দিন।',
      });
      return;
    }

    const nowIso = new Date().toISOString();
    const deviceId = String(req.headers['x-device-id'] || 'web-device').trim().slice(0, 64);
    const deviceHash = hashDeviceId(deviceId);
    const flagsMap = await getUserSecurityFlagsMap();
    const existing = flagsMap[userRow.uid];
    flagsMap[userRow.uid] = {
      uid: userRow.uid,
      mustChangePassword: existing?.mustChangePassword ?? false,
      passwordHash: existing?.passwordHash,
      signupType: existing?.signupType ?? 'standard',
      createdByUid: existing?.createdByUid ?? userRow.uid,
      referredByCode: existing?.referredByCode ?? '',
      assignedCard4x4:
        existing?.assignedCard4x4 ||
        `${assignedDigits.slice(0, 4)}-${assignedDigits.slice(4, 8)}-${assignedDigits.slice(8, 12)}-${assignedDigits.slice(12, 16)}`,
      balanceDisplayApproved: existing?.balanceDisplayApproved ?? false,
      balanceDisplayApprovedAt: existing?.balanceDisplayApprovedAt ?? null,
      balanceDisplayApprovedByUid: existing?.balanceDisplayApprovedByUid,
      whatsappUnlocked: true,
      whatsappUnlockedAt: nowIso,
      whatsappUnlockedByUid: userRow.uid,
      whatsappUnlockDeviceHash: deviceHash,
      passwordChangedAt: existing?.passwordChangedAt ?? null,
      createdAt: existing?.createdAt ?? nowIso,
      updatedAt: nowIso,
    };
    await kvSet(KV_KEYS.USER_SECURITY_FLAGS, flagsMap, 'User Security Flags', userRow.uid);

    await logPlatformAudit({
      actorUid: userRow.uid,
      actorEmail: userRow.email,
      eventType: 'whatsapp.card_unlocked',
      resourceType: 'user_account',
      resourceId: userRow.uid,
      summary: `Account holder verified 16-digit card (****${assignedDigits.slice(-4)}) and unlocked Prachin WhatsApp`,
      metadata: { deviceHash, unlockedAt: nowIso },
    });

    res.json({
      ok: true,
      unlocked: true,
      unlockedAt: nowIso,
      cardHintMasked: `****-****-****-${assignedDigits.slice(-4)}`,
    });
  } catch (err) {
    console.error('POST /api/whatsapp/unlock error:', err);
    res.status(500).json({ error: 'কার্ড যাচাই করা যায়নি।' });
  }
});

// 11) POST /api/whatsapp/lock — Allow account holder to manually re-lock Prachin WhatsApp anytime
bkashAuthWalletRouter.post('/whatsapp/lock', async (req, res) => {
  try {
    const resolved = await resolveAuthenticatedUid(req);
    if (!resolved) {
      res.status(401).json({ error: 'আগে লগইন করুন।' });
      return;
    }
    const flagsMap = await getUserSecurityFlagsMap();
    const existing = flagsMap[resolved.uid];
    if (existing) {
      flagsMap[resolved.uid] = {
        ...existing,
        whatsappUnlocked: false,
        updatedAt: new Date().toISOString(),
      };
      await kvSet(KV_KEYS.USER_SECURITY_FLAGS, flagsMap, 'User Security Flags', resolved.uid);
    }
    await logPlatformAudit({
      actorUid: resolved.uid,
      actorEmail: resolved.email,
      eventType: 'whatsapp.card_locked',
      resourceType: 'user_account',
      resourceId: resolved.uid,
      summary: 'Account holder locked Prachin WhatsApp manually',
    });
    res.json({ ok: true, unlocked: false });
  } catch (err) {
    console.error('POST /api/whatsapp/lock error:', err);
    res.status(500).json({ error: 'হোয়াটসঅ্যাপ লক করা যায়নি।' });
  }
});

// 12) POST /api/admin/smtp/test-otp — Super Admin only live Gmail SMTP verification test
bkashAuthWalletRouter.post('/admin/smtp/test-otp', async (req, res) => {
  try {
    const admin = await requireSuperAdminDual(req);
    if (!admin) {
      res.status(403).json({ error: 'শুধু সুপার অ্যাডমিন SMTP টেস্ট করতে পারবেন।' });
      return;
    }
    const host = (process.env.SMTP_HOST || '').trim();
    const user = (process.env.SMTP_USER || '').trim();
    const pass = (process.env.SMTP_PASS || '').trim();
    if (!host || !user || !pass) {
      res.status(400).json({
        smtpConfigured: false,
        delivered: false,
        messageBn: 'সার্ভারে SMTP_HOST, SMTP_USER বা SMTP_PASS এখনো সেট করা নেই। ফ্রি Gmail App Password সেট করে আবার চেষ্টা করুন।',
      });
      return;
    }
    const requestedEmail = String(req.body?.targetEmail || '').trim().toLowerCase();
    const targetEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(requestedEmail) ? requestedEmail : admin.email;
    const testOtp = String(crypto.randomInt(100000, 1000000));
    const delivered = await trySendGmailOtp(targetEmail, testOtp, 'Super Admin Test');
    await logPlatformAudit({
      actorUid: admin.uid,
      actorEmail: admin.email,
      actorRole: 'super_admin',
      eventType: 'admin.smtp_test_otp',
      resourceType: 'system_config',
      resourceId: 'gmail_smtp',
      summary: `Live Gmail OTP SMTP test to ${maskEmail(targetEmail)} delivered=${String(delivered)}`,
    });
    res.json({
      smtpConfigured: true,
      delivered,
      maskedTarget: maskEmail(targetEmail),
      messageBn: delivered
        ? `${maskEmail(targetEmail)} ঠিকানায় একটি আসল ৬-সংখ্যার টেস্ট OTP পাঠানো হয়েছে। ইনবক্স ও Spam ফোল্ডার যাচাই করুন।`
        : 'SMTP কানেকশন ব্যর্থ হয়েছে। Gmail App Password (১৬ অক্ষর) ও SMTP_HOST=smtp.gmail.com যাচাই করুন।',
    });
  } catch (err) {
    console.error('POST /api/admin/smtp/test-otp error:', err);
    res.status(500).json({ error: 'SMTP টেস্ট সম্পন্ন করা যায়নি।' });
  }
});

// 13) GET /api/dps/my-account — Live user mandatory DPS and death insurance profile
bkashAuthWalletRouter.get('/dps/my-account', async (req, res) => {
  try {
    const resolved = await resolveAuthenticatedUid(req);
    if (!resolved) {
      res.status(401).json({ error: 'ডিপিএস দেখতে আগে লগইন করুন।' });
      return;
    }
    const dps = await getUserDpsAccount(resolved.uid);
    const safeFund = await getSafeMoneyFundState();
    res.json({ ok: true, dps, safeMoneyFundBalance: safeFund.balanceBdt });
  } catch (err) {
    console.error('GET /api/dps/my-account error:', err);
    res.status(500).json({ error: 'ডিপিএস তথ্য লোড করা যায়নি।' });
  }
});

// 14) POST /api/dps/deposit — Deposit DPS monthly installment (with 4 BDT/1,000 safe fee)
bkashAuthWalletRouter.post('/dps/deposit', async (req, res) => {
  try {
    const resolved = await resolveAuthenticatedUid(req);
    if (!resolved) {
      res.status(401).json({ error: 'আগে লগইন করুন।' });
      return;
    }
    const amount = Number(req.body?.amount || 500);
    const result = await depositDpsInstallment(resolved.uid, amount, resolved.uid);
    res.json(result);
  } catch (err: any) {
    console.error('POST /api/dps/deposit error:', err);
    res.status(400).json({ error: err?.message || 'ডিপিএস কিস্তি জমা ব্যর্থ হয়েছে।' });
  }
});

// 15) GET /api/dps/safe-money-fund — Live company safe money fund status
bkashAuthWalletRouter.get('/dps/safe-money-fund', async (_req, res) => {
  try {
    const state = await getSafeMoneyFundState();
    res.json({ ok: true, fund: state });
  } catch (err) {
    console.error('GET /api/dps/safe-money-fund error:', err);
    res.status(500).json({ error: 'সেফ মানি ফান্ড তথ্য লোড করা যায়নি।' });
  }
});

// 16) GET /api/admin/dps/all — Super Admin overview of all DPS & insurance records
bkashAuthWalletRouter.get('/admin/dps/all', async (req, res) => {
  try {
    const admin = await requireSuperAdminDual(req);
    if (!admin) {
      res.status(403).json({ error: 'অননুমোদিত অ্যাক্সেস।' });
      return;
    }
    const data = await getAllDpsAccounts();
    res.json({ ok: true, ...data });
  } catch (err) {
    console.error('GET /api/admin/dps/all error:', err);
    res.status(500).json({ error: 'ডিপিএস ডেটা লোড করা যায়নি।' });
  }
});

// 17) POST /api/admin/dps/waive-death-claim — Super Admin waives debt & processes death claim
bkashAuthWalletRouter.post('/admin/dps/waive-death-claim', async (req, res) => {
  try {
    const admin = await requireSuperAdminDual(req);
    if (!admin) {
      res.status(403).json({ error: 'অননুমোদিত অ্যাক্সেস।' });
      return;
    }
    const { targetUid, waivedAmount, note } = req.body || {};
    if (!targetUid) {
      res.status(400).json({ error: 'টার্গেট অ্যাকাউন্ট আইডি দিন।' });
      return;
    }
    const result = await processDeathClaimWaiver(
      String(targetUid),
      Number(waivedAmount || 0),
      admin.uid,
      admin.email,
      String(note || ''),
    );
    res.json(result);
  } catch (err: any) {
    console.error('POST /api/admin/dps/waive-death-claim error:', err);
    res.status(500).json({ error: err?.message || 'মৃত্যু দাবি প্রক্রিয়া করা যায়নি।' });
  }
});

// 18) GET /api/admin/owners/reconciliation — Genuine Bank-Grade Trial Balance & Corporate Equity Registry
bkashAuthWalletRouter.get('/admin/owners/reconciliation', async (req, res) => {
  try {
    const admin = await requireSuperAdminDual(req);
    if (!admin) {
      res.status(403).json({ error: 'অননুমোদিত অ্যাক্সেস।' });
      return;
    }
    const report = await getGenuineTrialBalanceAndReconciliation(false, admin.uid, admin.email);
    res.json(report);
  } catch (err) {
    console.error('GET /api/admin/owners/reconciliation error:', err);
    res.status(500).json({ error: 'রিকনসিলিয়েশন রিপোর্ট লোড করা যায়নি।' });
  }
});

// 19) POST /api/admin/owners/reconcile-circulation — Run Genuine DB Trial Balance & Corporate Audit Verification
bkashAuthWalletRouter.post('/admin/owners/reconcile-circulation', async (req, res) => {
  try {
    const admin = await requireSuperAdminDual(req);
    if (!admin) {
      res.status(403).json({ error: 'অননুমোদিত অ্যাক্সেস।' });
      return;
    }
    const report = await getGenuineTrialBalanceAndReconciliation(true, admin.uid, admin.email);
    res.json(report);
  } catch (err: any) {
    console.error('POST /api/admin/owners/reconcile-circulation error:', err);
    res.status(500).json({ error: err?.message || 'অডিট ভেরিফিকেশন ব্যর্থ হয়েছে।' });
  }
});

// 20) GET /api/admin/safe-money/policy — View configurable Safe Money policy (default 4 BDT / 1,000 BDT)
bkashAuthWalletRouter.get('/admin/safe-money/policy', async (req, res) => {
  try {
    const admin = await requireSuperAdminDual(req);
    if (!admin) {
      res.status(403).json({ error: 'অননুমোদিত অ্যাক্সেস।' });
      return;
    }
    const policy = await getSafeMoneyPolicy();
    res.json({ ok: true, policy });
  } catch (err) {
    console.error('GET /api/admin/safe-money/policy error:', err);
    res.status(500).json({ error: 'সেফ মানি পলিসি লোড করা যায়নি।' });
  }
});

// 21) POST /api/admin/safe-money/policy — Update Safe Money fee rate & eligible channels
bkashAuthWalletRouter.post('/admin/safe-money/policy', async (req, res) => {
  try {
    const admin = await requireSuperAdminDual(req);
    if (!admin) {
      res.status(403).json({ error: 'অননুমোদিত অ্যাক্সেস।' });
      return;
    }
    const body = (req.body || {}) as Record<string, unknown>;
    const updated = await updateSafeMoneyPolicy(
      {
        ratePerThousand: body.ratePerThousand !== undefined ? Number(body.ratePerThousand) : undefined,
        enabled: body.enabled !== undefined ? Boolean(body.enabled) : undefined,
        minAmountBdt: body.minAmountBdt !== undefined ? Number(body.minAmountBdt) : undefined,
        eligibleChannels: Array.isArray(body.eligibleChannels)
          ? (body.eligibleChannels as Array<'CASH' | 'BANK' | 'MFS'>)
          : undefined,
      },
      admin.uid,
      admin.email,
    );
    res.json({ ok: true, policy: updated });
  } catch (err: any) {
    console.error('POST /api/admin/safe-money/policy error:', err);
    res.status(400).json({ error: err?.message || 'সেফ মানি পলিসি আপডেট করা যায়নি।' });
  }
});

// 22) POST /api/admin/ledger/reverse — Create immutable Reversal Entry for an erroneous ledger row
bkashAuthWalletRouter.post('/admin/ledger/reverse', async (req, res) => {
  try {
    const admin = await requireSuperAdminDual(req);
    if (!admin) {
      res.status(403).json({ error: 'অননুমোদিত অ্যাক্সেস।' });
      return;
    }
    const ledgerId = Number(req.body?.ledgerId);
    const reason = String(req.body?.reason || '').trim();
    if (!Number.isInteger(ledgerId) || ledgerId <= 0) {
      res.status(400).json({ error: 'সঠিক লেজার আইডি দিন।' });
      return;
    }
    const result = await reverseLedgerEntry(ledgerId, reason, admin.uid, admin.email);
    res.json(result);
  } catch (err: any) {
    console.error('POST /api/admin/ledger/reverse error:', err);
    res.status(400).json({ error: err?.message || 'লেজার রিভার্সাল সম্পন্ন করা যায়নি।' });
  }
});

// 23) GET /api/admin/settlements — Separated Bank/MFS/Cash Settlement Records & Dealer Credit Limits
bkashAuthWalletRouter.get('/admin/settlements', async (req, res) => {
  try {
    const admin = await requireSuperAdminDual(req);
    if (!admin) {
      res.status(403).json({ error: 'অননুমোদিত অ্যাক্সেস।' });
      return;
    }
    const overview = await getSettlementOverview();
    res.json({ ok: true, ...overview });
  } catch (err) {
    console.error('GET /api/admin/settlements error:', err);
    res.status(500).json({ error: 'সেটেলমেন্ট তথ্য লোড করা যায়নি।' });
  }
});

// 24) GET /api/admin/audit/forensic-reconciliation — Source-to-Ledger Provenance Verification (Read-Only)
bkashAuthWalletRouter.get('/admin/audit/forensic-reconciliation', async (req, res) => {
  try {
    const admin = await requireSuperAdminDual(req);
    if (!admin) {
      res.status(403).json({ error: 'অননুমোদিত অ্যাক্সেস।' });
      return;
    }
    const [forensic, dbVerificationProof] = await Promise.all([
      getForensicReconciliationProof(),
      runLiveDatabaseVerificationChecks(),
    ]);
    res.json({ ok: true, ...forensic, dbVerificationProof });
  } catch (err) {
    console.error('GET /api/admin/audit/forensic-reconciliation error:', err);
    res.status(500).json({ error: 'ফরেনসিক রিকনসিলিয়েশন প্রমাণ লোড করা যায়নি।' });
  }
});

// 25) POST /api/admin/audit/pair-unpaired-ledger — Complete missing counter-entry for single-sided treasury entry
bkashAuthWalletRouter.post('/admin/audit/pair-unpaired-ledger', async (req, res) => {
  try {
    const admin = await requireSuperAdminDual(req);
    if (!admin) {
      res.status(403).json({ error: 'অননুমোদিত অ্যাক্সেস।' });
      return;
    }
    const ledgerId = Number(req.body?.ledgerId);
    if (!Number.isInteger(ledgerId) || ledgerId <= 0) {
      res.status(400).json({ error: 'সঠিক লেজার আইডি দিন।' });
      return;
    }
    const result = await pairUnpairedTreasuryLedgerEntry(ledgerId, admin.uid, admin.email);
    res.json(result);
  } catch (err: any) {
    console.error('POST /api/admin/audit/pair-unpaired-ledger error:', err);
    res.status(400).json({ error: err?.message || 'একতরফা লেজার পেয়ার করা যায়নি।' });
  }
});

// 26) POST /api/admin/audit/resolve-legacy-wallet — Explicit Super Admin resolution of LEGACY_UNBACKED_RESIDUAL wallet
bkashAuthWalletRouter.post('/admin/audit/resolve-legacy-wallet', async (req, res) => {
  try {
    const admin = await requireSuperAdminDual(req);
    if (!admin) {
      res.status(403).json({ error: 'অননুমোদিত অ্যাক্সেস।' });
      return;
    }
    const targetUid = String(req.body?.targetUid || '').trim();
    const action = req.body?.action === 'CAPITALIZE_BANK_DEPOSIT' ? 'CAPITALIZE_BANK_DEPOSIT' : 'WRITE_OFF_DEMO';
    const referenceNo = String(req.body?.referenceNo || '').trim();
    const note = String(req.body?.note || '').trim();
    const result = await resolveLegacyUnbackedWallet(
      targetUid,
      action,
      referenceNo,
      note,
      admin.uid,
      admin.email,
    );
    res.json(result);
  } catch (err: any) {
    console.error('POST /api/admin/audit/resolve-legacy-wallet error:', err);
    res.status(400).json({ error: err?.message || 'লিগ্যাসি ওয়ালেট সমন্বয় সম্পন্ন করা যায়নি।' });
  }
});





