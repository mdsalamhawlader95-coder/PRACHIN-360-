import { db } from '../../db/index.ts';
import { aiKnowledgeBases, aiProviderKeys, aiChatAuditLogs } from '../../db/platformSchema.ts';
import { and, eq, asc } from 'drizzle-orm';
import crypto from 'node:crypto';
import { getBrandConfig } from '../brandConfig.ts';

export const ASSISTANT_NAME = 'প্রাচীন এআই সহকারী';
export const INTRO_TEXT = 'আসসালামু আলাইকুম। আমি প্রাচীন এআই সহকারী, প্রাচীন কেয়ার-এর পক্ষ থেকে আপনাকে সহায়তা করার জন্য আছি। আমি একটি AI সহকারী (মানুষ নই)। বলুন, কীভাবে আপনাকে সাহায্য করতে পারি?';
export const DEFAULT_SPEECH_RATE = 0.82;
export const DEFAULT_LANGUAGE = 'bn-BD';

export const STATUS_META = {
  HUMAN_STYLE_BN: { label: 'HUMAN_STYLE_BN', color: 'green', actor: 'AI সহকারী' },
  LIVE_HUMAN_AGENT: { label: 'LIVE_HUMAN_AGENT', color: 'blue', actor: 'মানব অপারেটর' },
  AI_PROCESSING: { label: 'AI_PROCESSING', color: 'yellow', actor: 'AI প্রক্রিয়াধীন' },
  WAITING_FOR_HUMAN: { label: 'WAITING_FOR_HUMAN', color: 'orange', actor: 'অপারেটরের অপেক্ষায়' },
};

// AES-256-GCM encryption using server-side env key (with random in-memory fallback when unset)
const RAW_SECRET = (process.env.CREDENTIAL_ENCRYPTION_KEY || process.env.SESSION_SECRET || '').trim();
const FALLBACK_KEY = crypto.randomBytes(32);

function getAesKey(): Buffer {
  if (!RAW_SECRET) return FALLBACK_KEY;
  if (/^[0-9a-fA-F]{64}$/.test(RAW_SECRET)) {
    return Buffer.from(RAW_SECRET, 'hex');
  }
  return crypto.createHash('sha256').update(RAW_SECRET).digest();
}

const GCM_PREFIX = 'gcm:';

export function encryptApiKey(plainText: string): string {
  const key = getAesKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plainText, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${GCM_PREFIX}${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptApiKey(stored: string): string {
  try {
    if (stored.startsWith(GCM_PREFIX)) {
      const body = stored.slice(GCM_PREFIX.length);
      const [ivHex, tagHex, dataHex] = body.split(':');
      if (!ivHex || !tagHex || !dataHex) return '';
      const decipher = crypto.createDecipheriv('aes-256-gcm', getAesKey(), Buffer.from(ivHex, 'hex'));
      decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
      const decrypted = Buffer.concat([
        decipher.update(Buffer.from(dataHex, 'hex')),
        decipher.final(),
      ]);
      return decrypted.toString('utf8');
    }

    // Legacy AES-256-CBC decryption (read-only compatibility for pre-existing rows)
    const parts = stored.split(':');
    if (parts.length !== 2) return '';
    const iv = Buffer.from(parts[0], 'hex');
    const decipher = crypto.createDecipheriv('aes-256-cbc', getAesKey(), iv);
    let decrypted = decipher.update(parts[1], 'hex', 'utf8');
    decrypted += decipher.final('utf8');
    return decrypted;
  } catch {
    return '';
  }
}

export function maskApiKey(rawKey: string | null | undefined): string {
  const clean = String(rawKey || '').trim();
  if (!clean) return 'Not Configured';
  if (clean.length <= 4) return 'Configured';
  return `****${clean.slice(-4)}`;
}

export async function buildSystemInstruction(tenantId = 1): Promise<string> {
  const [knowledgeRows, brand] = await Promise.all([
    db
      .select({
        title: aiKnowledgeBases.title,
        category: aiKnowledgeBases.category,
        content: aiKnowledgeBases.content,
      })
      .from(aiKnowledgeBases)
      .where(and(eq(aiKnowledgeBases.tenantId, tenantId), eq(aiKnowledgeBases.isActive, true)))
      .limit(20),
    getBrandConfig(),
  ]);

  const knowledge = knowledgeRows
    .map((k) => `[${k.category}] ${k.title}: ${k.content.slice(0, 800)}`)
    .join('\n');

  const brandLabel = brand.promptBrandName || 'প্রাচীন কেয়ার (PRACHIN 360)';

  return `তুমি "${brandLabel}"-এর এআই সহকারী। তুমি কখনোই নিজেকে প্রকৃত মানুষ হিসেবে পরিচয় দেবে না; তুমি একটি AI সহকারী, তবে তোমার কথার ধরন হবে মানবিক, শান্ত, মার্জিত ও পেশাদার।
- বাংলাদেশের স্বাভাবিক, স্পষ্ট ও দেশীয় অফিশিয়াল বাংলায় কথা বলবে এবং কাস্টমারকে "আপনি" সম্বোধন করবে।
- ছোট ও সহজ বাক্যে উত্তর দেবে; প্রতিটি বাক্যের শেষে স্বাভাবিক বিরতি রাখবে।
- একই কথোপকথনে পরিচয় পুনরাবৃত্তি করবে না।
- কোনো চিকিৎসা/ওষুধের প্রেসক্রিপশন বা নিশ্চিত রোগ নির্ণয় করবে না (কেবল অর্গানিক ফুড সাপ্লিমেন্ট ও ন্যাচারাল পণ্য সম্পর্কে তথ্য দিন)।

KNOWLEDGE_BASE:
${knowledge}`;
}

export async function activeProviderConfig(tenantId = 1): Promise<{ id: number; provider: string; modelName: string; apiKey: string; isFree: boolean } | null> {
  const [keyRow] = await db
    .select()
    .from(aiProviderKeys)
    .where(and(eq(aiProviderKeys.tenantId, tenantId), eq(aiProviderKeys.isActive, true)))
    .orderBy(asc(aiProviderKeys.priority))
    .limit(1);

  if (!keyRow) return null;

  return {
    id: keyRow.id,
    provider: keyRow.provider,
    modelName: keyRow.modelName,
    apiKey: decryptApiKey(keyRow.encryptedApiKey),
    isFree: keyRow.isFreeTier,
  };
}

export async function logAudit(data: {
  conversationId: string;
  customerId?: number | null;
  tenantId?: number;
  senderType: string;
  styleTag?: string;
  language?: string;
  speechRate?: number;
  voiceProvider?: string;
  introDelivered?: boolean;
  messageStatus?: string;
  humanAgentId?: number | null;
}) {
  const [created] = await db
    .insert(aiChatAuditLogs)
    .values({
      conversationId: data.conversationId,
      customerId: data.customerId ?? null,
      tenantId: data.tenantId ?? 1,
      senderType: data.senderType,
      assistantName: ASSISTANT_NAME,
      styleTag: data.styleTag ?? 'HUMAN_STYLE_BN',
      language: data.language ?? DEFAULT_LANGUAGE,
      speechRate: data.speechRate ?? DEFAULT_SPEECH_RATE,
      voiceProvider: data.voiceProvider ?? 'web_speech_bn_bd',
      introDelivered: data.introDelivered ?? false,
      messageStatus: data.messageStatus ?? 'delivered',
      humanAgentId: data.humanAgentId ?? null,
      updatedAt: new Date(),
    })
    .returning();
  return created;
}
