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

export const bkashAuthWalletRouter = express.Router();

function maskPhoneSafe(phone: string | null | undefined): string {
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.length < 7) return 'সুরক্ষিত';
  return `${digits.slice(0, 3)}****${digits.slice(-4)}`;
}

const OTP_CHALLENGES_KEY = 'sys.auth_otp_challenges';
const GATE_SECRET_KEY = 'sys.gate_session_hmac_secret';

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
    await transporter.sendMail({
      from: (process.env.SMTP_FROM || user).trim(),
      to: toEmail,
      subject: 'Prachin Chat Book — আপনার ৬-সংখ্যার লগইন OTP কোড',
      text: `প্রিয় ${userName},\n\nআপনার Prachin Chat Book লগইন ভেরিফিকেশন কোড হলো: ${otpCode}\nএই কোডটি ৫ মিনিটের জন্য বৈধ থাকবে। কারও সাথে কোডটি শেয়ার করবেন না।`,
    });
    return true;
  } catch (err) {
    console.error('Gmail OTP SMTP delivery failed:', err);
    return false;
  }
}

// 1) POST /api/auth/login-otp — Phone/Account ID + Password -> Send 6-Digit Gmail OTP
bkashAuthWalletRouter.post('/auth/login-otp', async (req, res) => {
  try {
    const body = (req.body || {}) as Record<string, unknown>;
    const mode = String(body.mode || 'login').trim().toLowerCase();
    const rawIdentifier = String(body.phone || body.identifier || '').trim();
    const password = String(body.password || '');
    const rawName = String(body.name || '').trim().slice(0, 80);
    const rawGmail = String(body.gmail || body.email || '').trim().toLowerCase();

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
          displayName: formatProfessionalName(rawName) || 'হাকিম কবিরাজ আব্দুস সালাম',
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
    res.json({
      challengeId,
      maskedGmail,
      smtpDelivered,
      expiresInSec: 300,
      // Strictly never expose preview OTP in NODE_ENV=production
      ...(!isProd && !smtpDelivered ? { stagingOtpNotice: otpCode } : {}),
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

      await tx.insert(financialLedgers).values({
        tenantId: 1,
        ledgerType: 'fund_to_fund_point_transfer',
        entryRef: `LED-${txRef}`,
        userUid: actorUid,
        direction: 'debit',
        amount: points,
        previousBalance: prevFrom,
        newBalance: balances[fromFundId],
        reason: `Atomic transfer ${fromFundId} -> ${toFundId}`,
        adminUid: actorUid,
        status: 'verified',
        metaJson: { fromFundId, toFundId, points, balancesAfter: balances },
      });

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
  const resolved = await resolveAuthenticatedUid(req);
  if (!resolved) return null;
  if (resolved.email && resolved.email.toLowerCase() === SUPER_ADMIN_EMAIL.toLowerCase()) {
    return { uid: resolved.uid, email: resolved.email };
  }
  const [u] = await db
    .select({ uid: users.uid, email: users.email, role: users.role, hierarchyTier: users.hierarchyTier })
    .from(users)
    .where(eq(users.uid, resolved.uid))
    .limit(1);
  if (!u) return null;
  if (
    u.role === 'admin' ||
    u.hierarchyTier === 'company_ownership' ||
    (u.email || '').toLowerCase() === SUPER_ADMIN_EMAIL.toLowerCase()
  ) {
    return { uid: u.uid, email: u.email };
  }
  return null;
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
