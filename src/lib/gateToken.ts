import crypto from 'node:crypto';
import { kvGet, kvSet } from './kvStore.ts';

const GATE_SECRET_KEY = 'sys.gate_session_hmac_secret';

async function getGateHmacSecret(): Promise<string> {
  const envSecret = (process.env.GATE_SESSION_SECRET || process.env.SESSION_SECRET || '').trim();
  if (envSecret.length >= 16) return envSecret;
  const stored = await kvGet<{ secret?: string }>(GATE_SECRET_KEY, {});
  if (stored?.secret && stored.secret.length >= 32) return stored.secret;
  const generated = crypto.randomBytes(32).toString('hex');
  await kvSet(GATE_SECRET_KEY, { secret: generated }, 'Gate Session HMAC Secret', 'system');
  return generated;
}

export function hashDeviceId(deviceId: string): string {
  return crypto
    .createHash('sha256')
    .update(String(deviceId || '').trim() || 'unknown-device')
    .digest('hex')
    .slice(0, 32);
}

export async function signGateSessionToken(payload: {
  uid: string;
  email: string;
  deviceHash?: string;
  iat: number;
  exp: number;
}): Promise<string> {
  const secret = await getGateHmacSecret();
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(body).digest('hex');
  return `pgs1.${body}.${sig}`;
}

export async function verifyGateSessionToken(
  token: string,
  expectedDeviceId?: string,
): Promise<{ uid: string; email: string; deviceHash?: string; iat?: number; exp: number } | null> {
  const parts = String(token || '').split('.');
  if (parts.length !== 3 || parts[0] !== 'pgs1') return null;
  const [, body, sig] = parts;
  if (!body || !sig) return null;
  const secret = await getGateHmacSecret();
  const expectedSig = crypto.createHmac('sha256', secret).update(body).digest('hex');
  const a = Buffer.from(sig, 'hex');
  const b = Buffer.from(expectedSig, 'hex');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as {
      uid: string;
      email: string;
      deviceHash?: string;
      iat?: number;
      exp: number;
    };
    if (!parsed?.uid || Date.now() > Number(parsed.exp || 0)) return null;
    if (parsed.deviceHash) {
      if (!expectedDeviceId || hashDeviceId(expectedDeviceId) !== parsed.deviceHash) {
        return null;
      }
    }
    return parsed;
  } catch {
    return null;
  }
}
