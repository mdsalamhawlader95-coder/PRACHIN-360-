import crypto from 'node:crypto';

// Encryption key sourced strictly from server environment with an ephemeral CSPRNG fallback.
// Never hardcoded in source code or exposed to the browser.
const EPHEMERAL_FALLBACK_KEY = crypto.randomBytes(32);

function getEncryptionKey(): Buffer {
  const envVal = process.env.CREDENTIAL_ENCRYPTION_KEY;
  if (envVal && envVal.trim().length > 0) {
    return crypto.createHash('sha256').update(envVal.trim()).digest();
  }
  return EPHEMERAL_FALLBACK_KEY;
}

export function encryptCredential(plaintext: string): string {
  const trimmed = plaintext.trim();
  if (!trimmed) return '';
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(trimmed, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `v1:${iv.toString('base64')}:${authTag.toString('base64')}:${encrypted.toString('base64')}`;
}

export function decryptCredential(ciphertext: string): string {
  if (!ciphertext || !ciphertext.startsWith('v1:')) return '';
  const parts = ciphertext.split(':');
  if (parts.length !== 4) return '';
  try {
    const [, ivB64, tagB64, dataB64] = parts;
    const key = getEncryptionKey();
    const iv = Buffer.from(ivB64, 'base64');
    const authTag = Buffer.from(tagB64, 'base64');
    const data = Buffer.from(dataB64, 'base64');
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(authTag);
    const decrypted = Buffer.concat([decipher.update(data), decipher.final()]);
    return decrypted.toString('utf8');
  } catch {
    return '';
  }
}

export function maskSecret(value: string): string {
  if (!value) return '';
  if (value.length <= 6) return '••••••';
  return `${value.slice(0, 2)}••••••${value.slice(-2)}`;
}

export function computeWebhookSignature(rawPayload: string, secret: string): string {
  return crypto.createHmac('sha256', secret).update(rawPayload, 'utf8').digest('hex');
}

export function verifyWebhookSignature(
  rawPayload: string,
  secret: string,
  providedSignature: string,
): boolean {
  if (!secret || !providedSignature) return false;
  const normalized = providedSignature.replace(/^sha256=/i, '').trim();
  const expected = computeWebhookSignature(rawPayload, secret);
  try {
    const a = Buffer.from(expected, 'hex');
    const b = Buffer.from(normalized, 'hex');
    if (a.length === 0 || a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

export function generateSecureToken(prefix = 'tok'): string {
  return `${prefix}_${crypto.randomBytes(18).toString('base64url')}`;
}
