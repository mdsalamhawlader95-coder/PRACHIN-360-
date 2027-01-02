import crypto from 'node:crypto';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { adminSecuritySettings } from '../db/platformSchema.ts';
import { ensurePlatformSeed } from '../db/platformSeed.ts';
import { kvGet, kvSet } from './kvStore.ts';
import { decryptCredential, encryptCredential } from './saas/crypto.ts';
import { logPlatformAudit } from './saas/tenantContext.ts';

const MFA_CREDENTIAL_KEY = 'sys.super_admin_mfa_credential';
const MFA_HMAC_KEY = 'sys.super_admin_mfa_hmac_secret';
const MFA_TOKEN_TTL_MS = 60 * 60 * 1000; // 60 minutes
const RECOVERY_CODES_COUNT = 8;

const WEAK_DISALLOWED_PASSCODES = new Set([
  '360360',
  '123456',
  '000000',
  '111111',
  '654321',
  '12345678',
  'password',
  'admin123',
]);

export interface SuperAdminMfaCredentialRecord {
  passcodeSalt: string;
  passcodeHash: string;
  totpSecret?: string;
  totpSecretEncrypted?: string;
  recoveryCodesHash?: string[];
  sessionRevokedBefore?: number;
  claimedByUid: string;
  claimedByEmail: string;
  claimedAt: string;
}

const mfaFailureTracker = new Map<string, { count: number; resetAt: number }>();
const usedTotpTracker = new Map<string, number>();

function checkMfaRateLimit(key: string): boolean {
  const now = Date.now();
  const cur = mfaFailureTracker.get(key);
  if (!cur || now > cur.resetAt) {
    return true;
  }
  return cur.count < 8;
}

function recordMfaFailure(key: string): void {
  const now = Date.now();
  const cur = mfaFailureTracker.get(key);
  if (!cur || now > cur.resetAt) {
    mfaFailureTracker.set(key, { count: 1, resetAt: now + 10 * 60 * 1000 });
    return;
  }
  cur.count += 1;
}

function clearMfaFailures(key: string): void {
  mfaFailureTracker.delete(key);
}

export function checkAndMarkTotpReplay(actorUid: string, code: string): boolean {
  const now = Date.now();
  for (const [key, exp] of usedTotpTracker.entries()) {
    if (now > exp) usedTotpTracker.delete(key);
  }
  const key = `${actorUid}:${code}`;
  if (usedTotpTracker.has(key)) {
    return false;
  }
  usedTotpTracker.set(key, now + 90 * 1000);
  return true;
}

function timingSafeStrEq(aRaw: string, bRaw: string): boolean {
  const a = Buffer.from(String(aRaw || ''), 'utf8');
  const b = Buffer.from(String(bRaw || ''), 'utf8');
  if (a.length === 0 || a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function normalizeRecoveryCode(raw: unknown): string {
  return String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .trim();
}

function hashRecoveryCode(normalizedCode: string): string {
  return crypto.createHash('sha256').update(normalizedCode).digest('hex');
}

function generateRecoveryCodeBatch(count = RECOVERY_CODES_COUNT): {
  displayCodes: string[];
  hashes: string[];
} {
  const seen = new Set<string>();
  const displayCodes: string[] = [];
  const hashes: string[] = [];

  while (displayCodes.length < count) {
    const rawHex = crypto.randomBytes(4).toString('hex').toUpperCase();
    if (seen.has(rawHex)) continue;
    seen.add(rawHex);
    const formatted = `${rawHex.slice(0, 4)}-${rawHex.slice(4, 8)}`;
    displayCodes.push(formatted);
    hashes.push(hashRecoveryCode(rawHex));
  }

  return { displayCodes, hashes };
}

async function getMfaHmacSecret(): Promise<string> {
  const envSecret = (
    process.env.SUPER_ADMIN_MFA_SECRET ||
    process.env.SESSION_SECRET ||
    process.env.CREDENTIAL_ENCRYPTION_KEY ||
    ''
  ).trim();
  if (envSecret.length >= 16) return envSecret;

  const stored = await kvGet<{ secret?: string }>(MFA_HMAC_KEY, {});
  if (stored?.secret && stored.secret.length >= 32) {
    return stored.secret;
  }
  const generated = crypto.randomBytes(32).toString('hex');
  await kvSet(MFA_HMAC_KEY, { secret: generated }, 'Super Admin MFA HMAC Secret', 'system');
  return generated;
}

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function encodeBase32(buf: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = '';
  for (let i = 0; i < buf.length; i += 1) {
    value = (value << 8) | buf[i];
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

function decodeBase32(input: string): Buffer {
  const cleaned = String(input || '').toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (let i = 0; i < cleaned.length; i += 1) {
    const idx = BASE32_ALPHABET.indexOf(cleaned[i]);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

function computeTotp(secretBase32: string, stepOffset = 0): string {
  const key = decodeBase32(secretBase32);
  if (key.length === 0) return '';
  const counter = Math.floor(Date.now() / 1000 / 30) + stepOffset;
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(BigInt(counter));
  const hmac = crypto.createHmac('sha1', key).update(buf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(binary % 1_000_000).padStart(6, '0');
}

export function verifyTotpCode(secretBase32: string, code: string): boolean {
  const normalized = String(code || '').replace(/\s+/g, '');
  if (!/^\d{6}$/.test(normalized)) return false;
  for (const offset of [-1, 0, 1]) {
    const expected = computeTotp(secretBase32, offset);
    if (expected && timingSafeStrEq(normalized, expected)) {
      return true;
    }
  }
  return false;
}

function hashPasscodeScrypt(passcode: string, saltHex: string): string {
  return crypto.scryptSync(passcode, Buffer.from(saltHex, 'hex'), 32).toString('hex');
}

function verifyPasscodeScrypt(passcode: string, saltHex: string, expectedHex: string): boolean {
  if (!passcode || !saltHex || !expectedHex) return false;
  const actual = Buffer.from(hashPasscodeScrypt(passcode, saltHex), 'hex');
  const expected = Buffer.from(expectedHex, 'hex');
  if (actual.length === 0 || actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

export async function getStoredMfaCredential(): Promise<SuperAdminMfaCredentialRecord | null> {
  const rec = await kvGet<SuperAdminMfaCredentialRecord | null>(MFA_CREDENTIAL_KEY, null);
  if (!rec || !rec.passcodeHash || !rec.passcodeSalt) return null;
  let decryptedTotp = rec.totpSecret || '';
  if (!decryptedTotp && rec.totpSecretEncrypted) {
    decryptedTotp = decryptCredential(rec.totpSecretEncrypted);
  }
  return {
    ...rec,
    totpSecret: decryptedTotp,
  };
}

export async function getSuperAdminMfaStatus(): Promise<{
  envPinConfigured: boolean;
  claimed: boolean;
  totpConfigured: boolean;
  recoveryCodesRemaining: number;
  claimedAt: string | null;
}> {
  const envPinConfigured = Boolean((process.env.FINANCIAL_SECURITY_PIN || '').trim());
  const stored = await getStoredMfaCredential();
  let dbRecoveryCount = 0;
  try {
    const [sec] = await db
      .select({ recoveryCodesHash: adminSecuritySettings.recoveryCodesHash })
      .from(adminSecuritySettings)
      .where(eq(adminSecuritySettings.configKey, 'global'))
      .limit(1);
    if (sec && Array.isArray(sec.recoveryCodesHash)) {
      dbRecoveryCount = sec.recoveryCodesHash.length;
    }
  } catch {
    dbRecoveryCount = 0;
  }
  const kvRecoveryCount = Array.isArray(stored?.recoveryCodesHash)
    ? stored.recoveryCodesHash.length
    : 0;
  return {
    envPinConfigured,
    claimed: envPinConfigured || Boolean(stored),
    totpConfigured: Boolean(stored?.totpSecret),
    recoveryCodesRemaining: dbRecoveryCount > 0 ? dbRecoveryCount : kvRecoveryCount,
    claimedAt: stored?.claimedAt || null,
  };
}

export async function verifyMasterSecurityPin(pinInput: string): Promise<boolean> {
  const pin = String(pinInput || '').trim();
  if (!pin) return false;
  const envPin = (process.env.FINANCIAL_SECURITY_PIN || '').trim();
  if (envPin) {
    return timingSafeStrEq(pin, envPin);
  }
  const stored = await getStoredMfaCredential();
  if (!stored) return false;
  return verifyPasscodeScrypt(pin, stored.passcodeSalt, stored.passcodeHash);
}

export async function claimSuperAdminMfa(input: {
  passcode: string;
  actorUid: string;
  actorEmail: string;
}): Promise<
  | {
      ok: true;
      mfaToken: string;
      expiresAt: string;
      totpSecret: string;
      otpauthUrl: string;
      recoveryCodes: string[];
    }
  | { ok: false; status: number; code: string; error: string }
> {
  const passcode = String(input.passcode || '').trim();
  if (passcode.length < 6 || passcode.length > 64) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_PASSCODE',
      error: 'সুপার অ্যাডমিন মাস্টার পাসকোড কমপক্ষে ৬ অক্ষরের হতে হবে।',
    };
  }
  if (WEAK_DISALLOWED_PASSCODES.has(passcode.toLowerCase())) {
    return {
      ok: false,
      status: 400,
      code: 'WEAK_PASSCODE',
      error: 'সহজ বা অনুমানযোগ্য পাসকোড (যেমন 360360 বা 123456) অনুমোদিত নয়। অনুগ্রহ করে শক্তিশালী পাসকোড দিন।',
    };
  }

  const status = await getSuperAdminMfaStatus();
  if (status.claimed) {
    return {
      ok: false,
      status: 409,
      code: 'ALREADY_CLAIMED',
      error: 'সুপার অ্যাডমিন MFA ইতিমধ্যে সেটআপ করা আছে। দ্বিতীয়বার সেটআপ অনুমোদিত নয়।',
    };
  }

  const passcodeSalt = crypto.randomBytes(16).toString('hex');
  const passcodeHash = hashPasscodeScrypt(passcode, passcodeSalt);
  const totpSecret = encodeBase32(crypto.randomBytes(20));
  const totpSecretEncrypted = encryptCredential(totpSecret);
  const recoveryBatch = generateRecoveryCodeBatch(RECOVERY_CODES_COUNT);
  const nowIso = new Date().toISOString();

  const record: SuperAdminMfaCredentialRecord = {
    passcodeSalt,
    passcodeHash,
    totpSecretEncrypted,
    recoveryCodesHash: recoveryBatch.hashes,
    sessionRevokedBefore: Date.now(),
    claimedByUid: input.actorUid,
    claimedByEmail: input.actorEmail,
    claimedAt: nowIso,
  };

  await kvSet(MFA_CREDENTIAL_KEY, record, 'Super Admin MFA Credential', input.actorUid);

  await ensurePlatformSeed();
  await db
    .update(adminSecuritySettings)
    .set({
      mfaEnabled: true,
      totpSecretEncrypted,
      recoveryCodesHash: recoveryBatch.hashes,
      updatedByUid: input.actorUid,
      updatedAt: new Date(),
    })
    .where(eq(adminSecuritySettings.configKey, 'global'));

  const signed = await signSuperAdminMfaToken({
    uid: input.actorUid,
    email: input.actorEmail,
  });

  await logPlatformAudit({
    actorUid: input.actorUid,
    actorEmail: input.actorEmail,
    actorRole: 'super_admin',
    eventType: 'SECURITY:SUPER_ADMIN_MFA_CLAIMED',
    resourceType: 'super_admin_mfa',
    resourceId: input.actorUid,
    summary: `Super Admin MFA credential, TOTP secret, and ${recoveryBatch.displayCodes.length} single-use recovery codes initialized for ${input.actorEmail}`,
  });

  const label = encodeURIComponent(`Prachin360:${input.actorEmail}`);
  const otpauthUrl = `otpauth://totp/${label}?secret=${totpSecret}&issuer=Prachin360`;

  return {
    ok: true,
    mfaToken: signed.token,
    expiresAt: new Date(signed.exp).toISOString(),
    totpSecret,
    otpauthUrl,
    recoveryCodes: recoveryBatch.displayCodes,
  };
}

export async function signSuperAdminMfaToken(input: {
  uid: string;
  email: string;
}): Promise<{ token: string; exp: number }> {
  const secret = await getMfaHmacSecret();
  const iat = Date.now();
  const exp = iat + MFA_TOKEN_TTL_MS;
  const payload = {
    uid: input.uid,
    email: input.email.toLowerCase(),
    iat,
    exp,
    purpose: 'super_admin_mfa',
  };
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(body).digest('hex');
  return { token: `samfa1.${body}.${sig}`, exp };
}

export async function verifySuperAdminMfaToken(
  rawToken: unknown,
  expectedActor: { uid?: string; email?: string },
): Promise<{ uid: string; email: string; iat: number; exp: number } | null> {
  const token = String(rawToken || '').trim();
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== 'samfa1') return null;
  const [, body, sig] = parts;
  if (!body || !sig) return null;

  const secret = await getMfaHmacSecret();
  const expectedSig = crypto.createHmac('sha256', secret).update(body).digest('hex');
  const a = Buffer.from(sig, 'hex');
  const b = Buffer.from(expectedSig, 'hex');
  if (a.length === 0 || a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as {
      uid: string;
      email: string;
      iat: number;
      exp: number;
      purpose?: string;
    };
    if (parsed.purpose !== 'super_admin_mfa') return null;
    if (!parsed.uid || !parsed.email || Date.now() > Number(parsed.exp || 0)) return null;
    if (!expectedActor.uid || parsed.uid !== expectedActor.uid) return null;
    if (!expectedActor.email || parsed.email.toLowerCase() !== expectedActor.email.toLowerCase()) return null;

    const stored = await getStoredMfaCredential();
    if (stored?.sessionRevokedBefore && parsed.iat < stored.sessionRevokedBefore) {
      return null;
    }

    return parsed;
  } catch {
    return null;
  }
}

export async function verifySuperAdminMfaChallenge(input: {
  passcode?: string;
  totpCode?: string;
  recoveryCode?: string;
  actorUid: string;
  actorEmail: string;
}): Promise<
  | {
      ok: true;
      method: 'passcode' | 'totp' | 'recovery_code';
      mfaToken: string;
      expiresAt: string;
      recoveryCodesRemaining?: number;
    }
  | { ok: false; status: number; code: string; error: string }
> {
  const rateKey = `mfa_verify:${input.actorUid}`;
  if (!checkMfaRateLimit(rateKey)) {
    return {
      ok: false,
      status: 429,
      code: 'MFA_RATE_LIMITED',
      error: 'অনেকবার ভুল MFA কোড দেওয়া হয়েছে। ১০ মিনিট পর আবার চেষ্টা করুন।',
    };
  }

  const passcode = String(input.passcode || '').trim();
  const totpCode = String(input.totpCode || '').replace(/\s+/g, '').trim();
  const recoveryCodeNorm = normalizeRecoveryCode(input.recoveryCode);

  const status = await getSuperAdminMfaStatus();
  if (!status.claimed) {
    return {
      ok: false,
      status: 428,
      code: 'MFA_SETUP_REQUIRED',
      error: 'সুপার অ্যাডমিন MFA এখনো সেটআপ করা হয়নি। প্রথমবার মাস্টার পাসকোড সেট করুন।',
    };
  }

  let matchedMethod: 'passcode' | 'totp' | 'recovery_code' | null = null;
  let recoveryCodesRemaining: number | undefined;

  if (passcode && (await verifyMasterSecurityPin(passcode))) {
    matchedMethod = 'passcode';
  } else if (totpCode) {
    const stored = await getStoredMfaCredential();
    if (stored?.totpSecret && verifyTotpCode(stored.totpSecret, totpCode)) {
      if (!checkAndMarkTotpReplay(input.actorUid, totpCode)) {
        return {
          ok: false,
          status: 403,
          code: 'TOTP_ALREADY_USED',
          error: 'এই TOTP কোডটি ইতিমধ্যে ব্যবহার করা হয়েছে। পরবর্তী ৩০ সেকেন্ড পর নতুন কোড দিন।',
        };
      }
      matchedMethod = 'totp';
    }
  } else if (recoveryCodeNorm) {
    const codeHash = hashRecoveryCode(recoveryCodeNorm);
    const [sec] = await db
      .select({
        id: adminSecuritySettings.id,
        recoveryCodesHash: adminSecuritySettings.recoveryCodesHash,
      })
      .from(adminSecuritySettings)
      .where(eq(adminSecuritySettings.configKey, 'global'))
      .limit(1);

    const stored = await getStoredMfaCredential();
    const inDb = Boolean(sec && Array.isArray(sec.recoveryCodesHash) && sec.recoveryCodesHash.includes(codeHash));
    const inKv = Boolean(
      stored && Array.isArray(stored.recoveryCodesHash) && stored.recoveryCodesHash.includes(codeHash),
    );

    if (inDb || inKv) {
      if (inDb && sec) {
        const remainingDb = sec.recoveryCodesHash.filter((h) => h !== codeHash);
        await db
          .update(adminSecuritySettings)
          .set({ recoveryCodesHash: remainingDb, updatedAt: new Date() })
          .where(eq(adminSecuritySettings.id, sec.id));
        recoveryCodesRemaining = remainingDb.length;
      }
      if (inKv && stored) {
        const remainingKv = (stored.recoveryCodesHash || []).filter((h) => h !== codeHash);
        const { totpSecret: _plaintext, ...safeRecord } = stored;
        await kvSet(
          MFA_CREDENTIAL_KEY,
          { ...safeRecord, recoveryCodesHash: remainingKv },
          'Super Admin MFA Credential',
          input.actorUid,
        );
        if (recoveryCodesRemaining === undefined) {
          recoveryCodesRemaining = remainingKv.length;
        }
      }
      matchedMethod = 'recovery_code';
    }
  }

  if (!matchedMethod) {
    recordMfaFailure(rateKey);
    await logPlatformAudit({
      actorUid: input.actorUid,
      actorEmail: input.actorEmail,
      actorRole: 'super_admin',
      eventType: 'SECURITY_ALERT:SUPER_ADMIN_MFA_FAILED',
      resourceType: 'super_admin_mfa',
      resourceId: input.actorUid,
      summary: `Failed Super Admin MFA verification attempt for ${input.actorEmail}`,
    });
    return {
      ok: false,
      status: 403,
      code: 'INVALID_MFA',
      error: 'পাসকোড, ৬-সংখ্যার অথেনটিকেটর কোড অথবা রিকভারি কোড সঠিক নয়।',
    };
  }

  clearMfaFailures(rateKey);
  const signed = await signSuperAdminMfaToken({
    uid: input.actorUid,
    email: input.actorEmail,
  });

  await logPlatformAudit({
    actorUid: input.actorUid,
    actorEmail: input.actorEmail,
    actorRole: 'super_admin',
    eventType: 'SECURITY:SUPER_ADMIN_MFA_VERIFIED',
    resourceType: 'super_admin_mfa',
    resourceId: input.actorUid,
    summary: `Super Admin MFA verified via ${matchedMethod}`,
    metadata: {
      method: matchedMethod,
      ...(recoveryCodesRemaining !== undefined ? { recoveryCodesRemaining } : {}),
    },
  });

  return {
    ok: true,
    method: matchedMethod,
    mfaToken: signed.token,
    expiresAt: new Date(signed.exp).toISOString(),
    ...(recoveryCodesRemaining !== undefined ? { recoveryCodesRemaining } : {}),
  };
}

export async function regenerateSuperAdminRecoveryCodes(input: {
  actorUid: string;
  actorEmail: string;
  passcode?: string;
  totpCode?: string;
}): Promise<
  | { ok: true; recoveryCodes: string[]; recoveryCodesRemaining: number }
  | { ok: false; status: number; code: string; error: string }
> {
  const status = await getSuperAdminMfaStatus();
  if (!status.claimed) {
    return {
      ok: false,
      status: 428,
      code: 'MFA_SETUP_REQUIRED',
      error: 'MFA এখনো সেটআপ করা হয়নি।',
    };
  }

  const passcode = String(input.passcode || '').trim();
  const totpCode = String(input.totpCode || '').replace(/\s+/g, '').trim();
  const stored = await getStoredMfaCredential();

  let verified = false;
  if (passcode && (await verifyMasterSecurityPin(passcode))) {
    verified = true;
  } else if (totpCode && stored?.totpSecret && verifyTotpCode(stored.totpSecret, totpCode)) {
    verified = true;
  }

  if (!verified) {
    return {
      ok: false,
      status: 403,
      code: 'INVALID_MFA',
      error: 'নতুন রিকভারি কোড তৈরি করতে সঠিক মাস্টার পাসকোড বা TOTP কোড দিন।',
    };
  }

  const batch = generateRecoveryCodeBatch(RECOVERY_CODES_COUNT);

  if (stored) {
    const { totpSecret: _plaintext, ...safeRecord } = stored;
    await kvSet(
      MFA_CREDENTIAL_KEY,
      {
        ...safeRecord,
        recoveryCodesHash: batch.hashes,
        sessionRevokedBefore: Date.now(),
      },
      'Super Admin MFA Credential',
      input.actorUid,
    );
  }

  await ensurePlatformSeed();
  await db
    .update(adminSecuritySettings)
    .set({
      recoveryCodesHash: batch.hashes,
      updatedByUid: input.actorUid,
      updatedAt: new Date(),
    })
    .where(eq(adminSecuritySettings.configKey, 'global'));

  await logPlatformAudit({
    actorUid: input.actorUid,
    actorEmail: input.actorEmail,
    actorRole: 'super_admin',
    eventType: 'SECURITY:SUPER_ADMIN_RECOVERY_CODES_REGENERATED',
    resourceType: 'super_admin_mfa',
    resourceId: input.actorUid,
    summary: `Generated ${batch.displayCodes.length} fresh single-use Super Admin recovery codes for ${input.actorEmail}`,
  });

  return {
    ok: true,
    recoveryCodes: batch.displayCodes,
    recoveryCodesRemaining: batch.hashes.length,
  };
}

