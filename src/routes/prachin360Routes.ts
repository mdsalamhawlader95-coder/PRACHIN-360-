import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { and, asc, desc, eq } from 'drizzle-orm';
import { GoogleGenAI } from '@google/genai';
import { db } from '../db/index.ts';
import { customServices } from '../db/schema.ts';
import { tenants } from '../db/saasSchema.ts';
import {
  adminSecuritySettings,
  aiKnowledgeBases,
  aiProviderKeys,
  featureFlags,
} from '../db/platformSchema.ts';
import {
  ASSISTANT_NAME,
  DEFAULT_LANGUAGE,
  DEFAULT_SPEECH_RATE,
  INTRO_TEXT,
  STATUS_META,
  activeProviderConfig,
  buildSystemInstruction,
  encryptApiKey,
  logAudit,
  maskApiKey,
} from '../lib/saas/prachinAiChatService.ts';
import { ai, DEFAULT_GEMINI_MODEL } from '../lib/gemini.ts';
import {
  isSuperAdminUser,
  optionalAuth,
  type AuthRequest,
} from '../middleware/auth.ts';

export const prachin360Router = express.Router();

// Confined local storage directories (ignored by Vite watcher)
const DATA_ROOT = path.resolve(process.cwd(), 'data');
const INBOX_DIR = path.resolve(DATA_ROOT, 'inbox');
const CUSTOMERS_DIR = path.resolve(DATA_ROOT, 'customers');
const EXPORTS_ROOT = path.resolve(process.cwd(), 'exports');
const SERVICE_CONTROL_FILE = path.resolve(DATA_ROOT, 'service-control.json');

for (const dir of [DATA_ROOT, INBOX_DIR, CUSTOMERS_DIR, EXPORTS_ROOT]) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function sanitizeId(raw: unknown, fallback = 'default'): string {
  const cleaned = String(raw ?? '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 80);
  return cleaned || fallback;
}

function sanitizeFilename(raw: unknown): string {
  const base = path.basename(String(raw ?? 'file.txt'));
  const cleaned = base.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120);
  return cleaned || `batch_${Date.now()}.txt`;
}

function ensureInside(baseDir: string, targetPath: string): string {
  const resolved = path.resolve(targetPath);
  const base = path.resolve(baseDir);
  if (resolved !== base && !resolved.startsWith(base + path.sep)) {
    throw new Error('Invalid file path');
  }
  return resolved;
}

function parseTenantId(req: express.Request): number {
  const raw = req.headers['x-tenant-id'] ?? req.query.tenant_id ?? (req.body && req.body.tenant_id) ?? 1;
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 && n < 1000000 ? n : 1;
}

function requireSuperAdmin(req: AuthRequest, res: express.Response, next: express.NextFunction): void {
  if (!req.user) {
    res.status(401).json({ error: 'অনুগ্রহ করে আগে Super Admin অ্যাকাউন্টে সাইন ইন করুন।' });
    return;
  }
  if (!isSuperAdminUser(req.user)) {
    res.status(403).json({ error: 'এই অংশে কেবল অনুমোদিত Super Admin প্রবেশ করতে পারবেন।' });
    return;
  }
  next();
}

export type StyleTag = 'HUMAN_STYLE_BN' | 'LIVE_HUMAN_AGENT' | 'AI_PROCESSING' | 'WAITING_FOR_HUMAN';

const VALID_STYLE_TAGS = new Set<StyleTag>([
  'HUMAN_STYLE_BN',
  'LIVE_HUMAN_AGENT',
  'AI_PROCESSING',
  'WAITING_FOR_HUMAN',
]);

interface InboxRecord {
  id: string;
  conversationId: string;
  tenantId: number;
  customerId: number | null;
  customerLabel: string;
  senderType: 'customer' | 'ai_assistant' | 'human_agent' | 'system';
  senderName: string;
  text: string;
  styleTag: StyleTag;
  introDelivered: boolean;
  attachments?: string[];
  language: string;
  speechRate: number;
  voiceProvider: string;
  createdAt: string;
}

interface CustomerBatchFile {
  id: string;
  customerId: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  note: string;
  storedPath: string;
  uploadedBy: string;
  createdAt: string;
}

interface ServiceOverride {
  label?: string;
  labelBn?: string;
  description?: string;
  enabled?: boolean;
  maintenanceMode?: boolean;
  updatedAt?: string;
}

interface ServiceControlState {
  masterKillSwitch: boolean; // true = all icons/services OFF (locked)
  serviceMode: 'normal' | 'locked';
  updatedBy: string;
  updatedAt: string;
  overrides: Record<string, ServiceOverride>;
}

function getInboxFile(tenantId: number): string {
  return ensureInside(INBOX_DIR, path.join(INBOX_DIR, `tenant_${tenantId}.ndjson`));
}

function readInboxRecords(tenantId: number): InboxRecord[] {
  const file = getInboxFile(tenantId);
  if (!fs.existsSync(file)) return [];
  const raw = fs.readFileSync(file, 'utf8');
  const lines = raw.split('\n').filter((l) => l.trim().length > 0);
  const rows: InboxRecord[] = [];
  for (const line of lines) {
    try {
      rows.push(JSON.parse(line) as InboxRecord);
    } catch {
      // skip malformed line
    }
  }
  return rows;
}

function appendInboxRecord(record: InboxRecord): void {
  const file = getInboxFile(record.tenantId);
  fs.appendFileSync(file, JSON.stringify(record) + '\n', 'utf8');
}

function readServiceControl(): ServiceControlState {
  const fallback: ServiceControlState = {
    masterKillSwitch: false,
    serviceMode: 'normal',
    updatedBy: 'system',
    updatedAt: new Date().toISOString(),
    overrides: {},
  };
  if (!fs.existsSync(SERVICE_CONTROL_FILE)) return fallback;
  try {
    const parsed = JSON.parse(fs.readFileSync(SERVICE_CONTROL_FILE, 'utf8')) as Partial<ServiceControlState>;
    return {
      masterKillSwitch: Boolean(parsed.masterKillSwitch),
      serviceMode: parsed.masterKillSwitch ? 'locked' : 'normal',
      updatedBy: String(parsed.updatedBy || 'system'),
      updatedAt: String(parsed.updatedAt || new Date().toISOString()),
      overrides: parsed.overrides && typeof parsed.overrides === 'object' ? parsed.overrides : {},
    };
  } catch {
    return fallback;
  }
}

function writeServiceControl(state: ServiceControlState): void {
  fs.writeFileSync(SERVICE_CONTROL_FILE, JSON.stringify(state, null, 2), 'utf8');
}

function listCustomerBatches(): Array<{ customerId: string; files: CustomerBatchFile[] }> {
  if (!fs.existsSync(CUSTOMERS_DIR)) return [];
  const dirs = fs
    .readdirSync(CUSTOMERS_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();

  const out: Array<{ customerId: string; files: CustomerBatchFile[] }> = [];
  for (const dirName of dirs) {
    const safeId = sanitizeId(dirName);
    const metaPath = ensureInside(CUSTOMERS_DIR, path.join(CUSTOMERS_DIR, safeId, 'manifest.json'));
    if (!fs.existsSync(metaPath)) {
      out.push({ customerId: safeId, files: [] });
      continue;
    }
    try {
      const files = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as CustomerBatchFile[];
      out.push({ customerId: safeId, files: Array.isArray(files) ? files : [] });
    } catch {
      out.push({ customerId: safeId, files: [] });
    }
  }
  return out;
}

function groupThreads(records: InboxRecord[]) {
  const map = new Map<string, InboxRecord[]>();
  for (const r of records) {
    const list = map.get(r.conversationId) || [];
    list.push(r);
    map.set(r.conversationId, list);
  }
  return Array.from(map.entries())
    .map(([conversationId, msgs]) => {
      const sorted = msgs.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      const latest = sorted[sorted.length - 1];
      const styleTag: StyleTag = VALID_STYLE_TAGS.has(latest.styleTag) ? latest.styleTag : 'HUMAN_STYLE_BN';
      return {
        conversation_id: conversationId,
        tenant_id: latest.tenantId,
        customer_label: sorted.find((m) => m.senderType === 'customer')?.customerLabel || 'কাস্টমার',
        message_count: sorted.length,
        last_message: latest.text.slice(0, 140),
        last_sender: latest.senderType,
        style_tag: styleTag,
        badge: STATUS_META[styleTag],
        intro_delivered: sorted.some((m) => m.introDelivered),
        speech_rate: latest.speechRate,
        voice_provider: latest.voiceProvider,
        updated_at: latest.createdAt,
      };
    })
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
}

// ==================== LAYER 1: SUPER ADMIN (TENANTS, BATCH ARCHIVE, NDJSON) ====================

prachin360Router.get('/tenants', optionalAuth, requireSuperAdmin, async (_req, res) => {
  try {
    const rows = await db
      .select({
        id: tenants.id,
        slug: tenants.slug,
        businessName: tenants.businessName,
        businessNameBn: tenants.businessNameBn,
        category: tenants.category,
        workspaceCode: tenants.workspaceCode,
        status: tenants.status,
        contactPhone: tenants.contactPhone,
        isOriginal: tenants.isOriginal,
      })
      .from(tenants)
      .orderBy(asc(tenants.id))
      .limit(100);

    if (rows.length > 0) {
      res.json({ tenants: rows });
      return;
    }
    res.json({
      tenants: [
        {
          id: 1,
          slug: 'prachin-care',
          businessName: 'Prachin Care Limited',
          businessNameBn: 'মেসার্স প্রাচীন কেয়ার লিমিটেড',
          category: 'Healthcare & Organic',
          workspaceCode: 'PRACHIN-360',
          status: 'active',
          contactPhone: '01758401861',
          isOriginal: true,
        },
      ],
    });
  } catch (err) {
    console.error('prachin360 tenants error:', err);
    res.json({
      tenants: [
        {
          id: 1,
          slug: 'prachin-care',
          businessName: 'Prachin Care Limited',
          businessNameBn: 'মেসার্স প্রাচীন কেয়ার লিমিটেড',
          category: 'Healthcare & Organic',
          workspaceCode: 'PRACHIN-360',
          status: 'active',
          contactPhone: '01758401861',
          isOriginal: true,
        },
      ],
    });
  }
});

prachin360Router.get('/archive/customers', optionalAuth, requireSuperAdmin, (_req, res) => {
  try {
    res.json({ customers: listCustomerBatches(), storageRoot: 'data/customers' });
  } catch (err) {
    console.error('archive list error:', err);
    res.status(500).json({ error: 'কাস্টমার আর্কাইভ তালিকা লোড করা যায়নি।' });
  }
});

prachin360Router.post('/archive/batch-upload', optionalAuth, requireSuperAdmin, (req: AuthRequest, res) => {
  try {
    const customerId = sanitizeId(req.body?.customerId, '');
    if (!customerId) {
      res.status(400).json({ error: 'সঠিক Customer ID দিন (ইংরেজি অক্ষর, সংখ্যা, - বা _)।' });
      return;
    }
    const note = String(req.body?.note || '').slice(0, 500);
    const incomingFiles = Array.isArray(req.body?.files) ? req.body.files.slice(0, 50) : [];
    if (incomingFiles.length === 0) {
      res.status(400).json({ error: 'কমপক্ষে একটি ফাইল নির্বাচন করুন।' });
      return;
    }

    const customerDir = ensureInside(CUSTOMERS_DIR, path.join(CUSTOMERS_DIR, customerId));
    if (!fs.existsSync(customerDir)) {
      fs.mkdirSync(customerDir, { recursive: true });
    }

    const manifestPath = ensureInside(customerDir, path.join(customerDir, 'manifest.json'));
    let existing: CustomerBatchFile[] = [];
    if (fs.existsSync(manifestPath)) {
      try {
        existing = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as CustomerBatchFile[];
      } catch {
        existing = [];
      }
    }

    const saved: CustomerBatchFile[] = [];
    for (const f of incomingFiles) {
      const safeName = `${Date.now()}_${sanitizeFilename(f?.name)}`;
      const mimeType = String(f?.type || 'application/octet-stream').slice(0, 100);
      const sizeBytes = Math.max(0, Math.min(50 * 1024 * 1024, Number(f?.size) || 0));
      const storedPath = ensureInside(customerDir, path.join(customerDir, safeName));

      // Save optional text/metadata preview safely without executing untrusted binaries
      if (typeof f?.textContent === 'string' && f.textContent.length > 0 && f.textContent.length <= 200_000) {
        fs.writeFileSync(storedPath, f.textContent, 'utf8');
      } else {
        fs.writeFileSync(
          ensureInside(customerDir, path.join(customerDir, `${safeName}.meta.json`)),
          JSON.stringify(
            {
              customerId,
              originalName: sanitizeFilename(f?.name),
              mimeType,
              sizeBytes,
              note,
              uploadedBy: req.user?.email || 'super_admin',
              createdAt: new Date().toISOString(),
            },
            null,
            2,
          ),
          'utf8',
        );
      }

      const item: CustomerBatchFile = {
        id: crypto.randomUUID(),
        customerId,
        filename: sanitizeFilename(f?.name),
        mimeType,
        sizeBytes,
        note,
        storedPath: `data/customers/${customerId}/${safeName}`,
        uploadedBy: req.user?.email || 'super_admin',
        createdAt: new Date().toISOString(),
      };
      existing.unshift(item);
      saved.push(item);
    }

    fs.writeFileSync(manifestPath, JSON.stringify(existing.slice(0, 500), null, 2), 'utf8');
    res.status(201).json({ ok: true, customerId, savedCount: saved.length, saved });
  } catch (err) {
    console.error('batch upload error:', err);
    res.status(500).json({ error: 'ব্যাচ ফাইল সংরক্ষণ করা যায়নি।' });
  }
});

prachin360Router.get('/archive/export.ndjson', optionalAuth, requireSuperAdmin, async (req: AuthRequest, res) => {
  try {
    const tenantId = parseTenantId(req);
    const lines: string[] = [];
    const pushLine = (type: string, payload: unknown) => {
      lines.push(JSON.stringify({ type, tenant_id: tenantId, exported_at: new Date().toISOString(), data: payload }));
    };

    const tenantRows = await db
      .select({
        id: tenants.id,
        slug: tenants.slug,
        businessName: tenants.businessName,
        status: tenants.status,
      })
      .from(tenants)
      .limit(100)
      .catch(() => []);
    for (const t of tenantRows) pushLine('tenant', t);

    for (const c of listCustomerBatches()) pushLine('customer_batch', c);
    for (const msg of readInboxRecords(tenantId)) pushLine('inbox_message', msg);

    const kbRows = await db
      .select({
        id: aiKnowledgeBases.id,
        title: aiKnowledgeBases.title,
        category: aiKnowledgeBases.category,
        sourceType: aiKnowledgeBases.sourceType,
        content: aiKnowledgeBases.content,
        isActive: aiKnowledgeBases.isActive,
      })
      .from(aiKnowledgeBases)
      .where(eq(aiKnowledgeBases.tenantId, tenantId))
      .catch(() => []);
    for (const kb of kbRows) pushLine('knowledge_base', kb);

    // Keys metadata ONLY — never export encrypted or raw keys
    const keyMeta = await db
      .select({
        id: aiProviderKeys.id,
        provider: aiProviderKeys.provider,
        label: aiProviderKeys.label,
        modelName: aiProviderKeys.modelName,
        keyHint: aiProviderKeys.keyHint,
        isFreeTier: aiProviderKeys.isFreeTier,
        isActive: aiProviderKeys.isActive,
      })
      .from(aiProviderKeys)
      .where(eq(aiProviderKeys.tenantId, tenantId))
      .catch(() => []);
    for (const k of keyMeta) pushLine('provider_key_meta', k);

    pushLine('service_control', readServiceControl());

    const ndjson = lines.join('\n') + (lines.length ? '\n' : '');
    const exportFile = ensureInside(EXPORTS_ROOT, path.join(EXPORTS_ROOT, `prachin360_t${tenantId}.ndjson`));
    fs.writeFileSync(exportFile, ndjson, 'utf8');

    res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="prachin360-archive-tenant-${tenantId}.ndjson"`);
    res.send(ndjson);
  } catch (err) {
    console.error('ndjson export error:', err);
    res.status(500).json({ error: 'NDJSON আর্কাইভ তৈরি করা যায়নি।' });
  }
});

// ==================== LAYER 2: AI CONTROL ADMIN (LIVE INBOX, KEYS, KNOWLEDGE) ====================

prachin360Router.get('/inbox/threads', optionalAuth, requireSuperAdmin, (req, res) => {
  const tenantId = parseTenantId(req);
  const records = readInboxRecords(tenantId);
  res.json({ tenant_id: tenantId, threads: groupThreads(records), status_meta: STATUS_META });
});

prachin360Router.get('/inbox/threads/:conversationId', optionalAuth, (req: AuthRequest, res) => {
  const tenantId = parseTenantId(req);
  const convId = sanitizeId(req.params.conversationId, '');
  if (!convId) {
    res.status(400).json({ error: 'Invalid conversation_id' });
    return;
  }
  const records = readInboxRecords(tenantId)
    .filter((r) => r.conversationId === convId)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));

  const latest = records[records.length - 1];
  const styleTag: StyleTag = latest && VALID_STYLE_TAGS.has(latest.styleTag) ? latest.styleTag : 'HUMAN_STYLE_BN';
  res.json({
    conversation_id: convId,
    tenant_id: tenantId,
    assistant_name: ASSISTANT_NAME,
    style_tag: styleTag,
    badge: STATUS_META[styleTag],
    intro_delivered: records.some((r) => r.introDelivered),
    voice_config: {
      lang: DEFAULT_LANGUAGE,
      rate: DEFAULT_SPEECH_RATE,
      pitch: 1.0,
      autoPlay: false,
    },
    messages: records,
  });
});

prachin360Router.post('/inbox/chat', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const tenantId = parseTenantId(req);
    const convId = sanitizeId(req.body?.conversation_id, '');
    const message = String(req.body?.message || '').trim().slice(0, 4000);
    const customerLabel = String(req.body?.customer_label || req.user?.name || req.user?.email || 'কাস্টমার').slice(0, 80);
    const attachments = Array.isArray(req.body?.attachments)
      ? req.body.attachments.slice(0, 20).map((x: unknown) => String(x).slice(0, 120))
      : [];
    const voiceProvider = String(req.body?.voice_provider || 'web_speech_bn_bd').slice(0, 60);
    const speechRateRaw = Number(req.body?.speech_rate);
    const speechRate = Number.isFinite(speechRateRaw) ? Math.min(1.5, Math.max(0.5, speechRateRaw)) : DEFAULT_SPEECH_RATE;

    if (!convId || (!message && attachments.length === 0)) {
      res.status(400).json({ error: 'conversation_id এবং message আবশ্যক।' });
      return;
    }

    const existing = readInboxRecords(tenantId).filter((r) => r.conversationId === convId);
    const introAlreadySent = existing.some((r) => r.introDelivered);
    const introToDeliver = !introAlreadySent ? INTRO_TEXT : null;

    // 1. Save customer message under same conversation_id & tenant_id
    const customerRec: InboxRecord = {
      id: crypto.randomUUID(),
      conversationId: convId,
      tenantId,
      customerId: null,
      customerLabel,
      senderType: 'customer',
      senderName: customerLabel,
      text: message || `[${attachments.length}টি সংযুক্তি]`,
      styleTag: 'AI_PROCESSING',
      introDelivered: false,
      attachments: attachments.length > 0 ? attachments : undefined,
      language: DEFAULT_LANGUAGE,
      speechRate,
      voiceProvider,
      createdAt: new Date().toISOString(),
    };
    appendInboxRecord(customerRec);

    await logAudit({
      conversationId: convId,
      tenantId,
      senderType: 'customer',
      styleTag: 'AI_PROCESSING',
      speechRate,
      voiceProvider,
      introDelivered: false,
      messageStatus: 'processing',
    }).catch(() => {});

    // 2. Check if thread is currently taken over by a live human agent
    const latestBefore = existing[existing.length - 1];
    if (latestBefore?.styleTag === 'LIVE_HUMAN_AGENT') {
      res.json({
        conversation_id: convId,
        tenant_id: tenantId,
        assistant_name: ASSISTANT_NAME,
        intro_text: null,
        reply_text: 'আমাদের মানব প্রতিনিধি এই কথোপকথনে যুক্ত আছেন। আপনার বার্তাটি পৌঁছে গেছে, অনুগ্রহ করে একটু অপেক্ষা করুন।',
        style_tag: 'LIVE_HUMAN_AGENT',
        badge: STATUS_META.LIVE_HUMAN_AGENT,
        voice_config: { lang: DEFAULT_LANGUAGE, rate: speechRate, pitch: 1.0, autoPlay: false },
      });
      return;
    }

    // 3. Build AI reply using knowledge base + medical guardrail + active provider key
    let aiReply = '';
    const providerCfg = await activeProviderConfig(tenantId).catch(() => null);
    const sysInstruction = await buildSystemInstruction(tenantId).catch(
      () =>
        `তুমি "${ASSISTANT_NAME}"। তুমি কখনোই নিজেকে প্রকৃত মানুষ হিসেবে পরিচয় দেবে না; তুমি একটি AI সহকারী। স্বাভাবিক ও মার্জিত বাংলায় উত্তর দাও। কোনো ওষুধ প্রেসক্রাইব করবে না; কেবল অর্গানিক ফুড সাপ্লিমেন্ট ও ন্যাচারাল পণ্য সম্পর্কে তথ্য দাও এবং প্রয়োজনে চিকিৎসক/হাকিমের পরামর্শ নিতে বলো।`,
    );

    const promptText =
      attachments.length > 0
        ? `${message || 'সংযুক্ত ছবি/রিপোর্টগুলো পর্যালোচনা করুন।'}\nসংযুক্ত ফাইল: ${attachments.join(', ')}`
        : message;

    const historyHint = existing
      .slice(-6)
      .map((m) => `${m.senderType === 'customer' ? 'কাস্টমার' : m.senderType === 'human_agent' ? 'অ্যাডমিন' : 'AI'}: ${m.text.slice(0, 300)}`)
      .join('\n');

    try {
      const modelName = providerCfg?.modelName || DEFAULT_GEMINI_MODEL;
      const client =
        providerCfg?.provider === 'gemini' && providerCfg.apiKey
          ? new GoogleGenAI({ apiKey: providerCfg.apiKey })
          : ai;

      const chat = client.chats.create({
        model: modelName.includes('gemini') ? modelName : DEFAULT_GEMINI_MODEL,
        config: {
          systemInstruction: `${sysInstruction}\n\n${introToDeliver ? `এটি নতুন কথোপকথন; শুরুতে একবার নিজেকে "প্রাচীন এআই সহকারী" হিসেবে পরিচয় দাও। কখনো নিজেকে প্রকৃত মানুষ বলবে না।` : 'আগেই পরিচয় দেওয়া হয়েছে; আবার পরিচয় দেবে না।'}\n${historyHint ? `\nপূর্ববর্তী সংক্ষিপ্ত বার্তা:\n${historyHint}` : ''}`,
        },
      });
      const result = await chat.sendMessage({ message: promptText });
      aiReply = result.text?.trim() || 'আপনার বার্তাটি গ্রহণ করা হয়েছে। বিস্তারিত জানতে হটলাইনে কল করুন: 01719397864।';
    } catch (err) {
      console.error('prachin360 ai reply error:', err);
      aiReply =
        'আমি প্রাচীন এআই সহকারী। আপনার প্রশ্নটি নোট করা হয়েছে। এই মুহূর্তে স্বয়ংক্রিয় উত্তর তৈরি করতে সাময়িক সমস্যা হচ্ছে—প্রয়োজনে আমাদের হটলাইনে যোগাযোগ করুন: 01719397864।';
    }

    // Never duplicate intro if already delivered
    const fullReply = introToDeliver && !aiReply.includes(ASSISTANT_NAME) ? `${introToDeliver}\n\n${aiReply}` : aiReply;

    const aiRec: InboxRecord = {
      id: crypto.randomUUID(),
      conversationId: convId,
      tenantId,
      customerId: null,
      customerLabel,
      senderType: 'ai_assistant',
      senderName: ASSISTANT_NAME,
      text: fullReply,
      styleTag: 'HUMAN_STYLE_BN',
      introDelivered: Boolean(introToDeliver),
      language: DEFAULT_LANGUAGE,
      speechRate,
      voiceProvider,
      createdAt: new Date().toISOString(),
    };
    appendInboxRecord(aiRec);

    await logAudit({
      conversationId: convId,
      tenantId,
      senderType: 'ai_assistant',
      styleTag: 'HUMAN_STYLE_BN',
      speechRate,
      voiceProvider,
      introDelivered: Boolean(introToDeliver),
      messageStatus: 'delivered',
    }).catch(() => {});

    res.json({
      conversation_id: convId,
      tenant_id: tenantId,
      assistant_name: ASSISTANT_NAME,
      intro_text: introToDeliver,
      reply_text: fullReply,
      style_tag: 'HUMAN_STYLE_BN',
      badge: STATUS_META.HUMAN_STYLE_BN,
      voice_config: { lang: DEFAULT_LANGUAGE, rate: speechRate, pitch: 1.0, autoPlay: false },
      message: aiRec,
    });
  } catch (err) {
    console.error('prachin360 chat error:', err);
    res.status(500).json({ error: 'চ্যাট প্রসেস করা যায়নি।' });
  }
});

prachin360Router.post('/inbox/threads/:conversationId/reply', optionalAuth, requireSuperAdmin, async (req: AuthRequest, res) => {
  try {
    const tenantId = parseTenantId(req);
    const convId = sanitizeId(req.params.conversationId, '');
    const text = String(req.body?.text || '').trim().slice(0, 4000);
    if (!convId || !text) {
      res.status(400).json({ error: 'উত্তরের টেক্সট লিখুন।' });
      return;
    }

    const existing = readInboxRecords(tenantId).filter((r) => r.conversationId === convId);
    const customerLabel = existing.find((m) => m.senderType === 'customer')?.customerLabel || 'কাস্টমার';

    const replyRec: InboxRecord = {
      id: crypto.randomUUID(),
      conversationId: convId,
      tenantId,
      customerId: null,
      customerLabel,
      senderType: 'human_agent',
      senderName: req.user?.name || 'প্রাচীন সুপার অ্যাডমিন',
      text,
      styleTag: 'LIVE_HUMAN_AGENT',
      introDelivered: false,
      language: DEFAULT_LANGUAGE,
      speechRate: DEFAULT_SPEECH_RATE,
      voiceProvider: 'human_operator',
      createdAt: new Date().toISOString(),
    };
    appendInboxRecord(replyRec);

    await logAudit({
      conversationId: convId,
      tenantId,
      senderType: 'human_agent',
      styleTag: 'LIVE_HUMAN_AGENT',
      introDelivered: false,
      messageStatus: 'delivered',
    }).catch(() => {});

    res.status(201).json({ ok: true, message: replyRec, style_tag: 'LIVE_HUMAN_AGENT', badge: STATUS_META.LIVE_HUMAN_AGENT });
  } catch (err) {
    console.error('admin reply error:', err);
    res.status(500).json({ error: 'রিপ্লাই পাঠানো যায়নি।' });
  }
});

prachin360Router.post('/inbox/threads/:conversationId/status', optionalAuth, requireSuperAdmin, async (req: AuthRequest, res) => {
  const tenantId = parseTenantId(req);
  const convId = sanitizeId(req.params.conversationId, '');
  const styleTag = String(req.body?.style_tag || '') as StyleTag;
  if (!convId || !VALID_STYLE_TAGS.has(styleTag)) {
    res.status(400).json({ error: 'সঠিক স্ট্যাটাস ট্যাগ দিন।' });
    return;
  }

  const existing = readInboxRecords(tenantId).filter((r) => r.conversationId === convId);
  const customerLabel = existing.find((m) => m.senderType === 'customer')?.customerLabel || 'কাস্টমার';

  const rec: InboxRecord = {
    id: crypto.randomUUID(),
    conversationId: convId,
    tenantId,
    customerId: null,
    customerLabel,
    senderType: 'system',
    senderName: 'সিস্টেম',
    text: `স্ট্যাটাস পরিবর্তিত হয়েছে: ${styleTag} (${STATUS_META[styleTag].actor})`,
    styleTag,
    introDelivered: false,
    language: DEFAULT_LANGUAGE,
    speechRate: DEFAULT_SPEECH_RATE,
    voiceProvider: 'system',
    createdAt: new Date().toISOString(),
  };
  appendInboxRecord(rec);

  await logAudit({
    conversationId: convId,
    tenantId,
    senderType: 'system',
    styleTag,
    messageStatus: 'status_changed',
  }).catch(() => {});

  res.json({ ok: true, style_tag: styleTag, badge: STATUS_META[styleTag] });
});

// Encrypted API Key Vault (never expose encryptedApiKey or raw key)
prachin360Router.get('/keys', optionalAuth, requireSuperAdmin, async (req, res) => {
  try {
    const tenantId = parseTenantId(req);
    const rows = await db
      .select({
        id: aiProviderKeys.id,
        tenantId: aiProviderKeys.tenantId,
        provider: aiProviderKeys.provider,
        label: aiProviderKeys.label,
        modelName: aiProviderKeys.modelName,
        keyHint: aiProviderKeys.keyHint,
        isFreeTier: aiProviderKeys.isFreeTier,
        isActive: aiProviderKeys.isActive,
        priority: aiProviderKeys.priority,
        updatedAt: aiProviderKeys.updatedAt,
      })
      .from(aiProviderKeys)
      .where(eq(aiProviderKeys.tenantId, tenantId))
      .orderBy(desc(aiProviderKeys.isActive), asc(aiProviderKeys.priority));

    res.json({ keys: rows });
  } catch (err) {
    console.error('list keys error:', err);
    res.status(500).json({ error: 'API Key তালিকা লোড করা যায়নি।' });
  }
});

prachin360Router.post('/keys', optionalAuth, requireSuperAdmin, async (req, res) => {
  try {
    const tenantId = parseTenantId(req);
    const provider = String(req.body?.provider || '').trim().toLowerCase().slice(0, 40);
    const label = String(req.body?.label || '').trim().slice(0, 100);
    const modelName = String(req.body?.model_name || '').trim().slice(0, 100);
    const apiKey = String(req.body?.api_key || '').trim();
    const isFreeTier = req.body?.is_free_tier !== false;
    const isActive = Boolean(req.body?.is_active);
    const priority = Math.max(1, Math.min(99, Number(req.body?.priority) || 1));

    if (!provider || !label || !modelName || apiKey.length < 8) {
      res.status(400).json({ error: 'Provider, Label, Model ও সঠিক API Key আবশ্যক।' });
      return;
    }

    if (isActive) {
      await db.update(aiProviderKeys).set({ isActive: false }).where(eq(aiProviderKeys.tenantId, tenantId));
    }

    const encryptedApiKey = encryptApiKey(apiKey);
    const keyHint = maskApiKey(apiKey);

    const [row] = await db
      .insert(aiProviderKeys)
      .values({
        tenantId,
        provider,
        label,
        modelName,
        encryptedApiKey,
        keyHint,
        isFreeTier,
        isActive,
        priority,
        updatedAt: new Date(),
      })
      .returning({
        id: aiProviderKeys.id,
        tenantId: aiProviderKeys.tenantId,
        provider: aiProviderKeys.provider,
        label: aiProviderKeys.label,
        modelName: aiProviderKeys.modelName,
        keyHint: aiProviderKeys.keyHint,
        isFreeTier: aiProviderKeys.isFreeTier,
        isActive: aiProviderKeys.isActive,
        priority: aiProviderKeys.priority,
        updatedAt: aiProviderKeys.updatedAt,
      });

    res.status(201).json({ key: row });
  } catch (err) {
    console.error('create key error:', err);
    res.status(500).json({ error: 'API Key সংরক্ষণ করা যায়নি।' });
  }
});

prachin360Router.patch('/keys/:id/activate', optionalAuth, requireSuperAdmin, async (req, res) => {
  try {
    const tenantId = parseTenantId(req);
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid key id' });
      return;
    }
    await db.update(aiProviderKeys).set({ isActive: false }).where(eq(aiProviderKeys.tenantId, tenantId));
    const [updated] = await db
      .update(aiProviderKeys)
      .set({ isActive: true, updatedAt: new Date() })
      .where(and(eq(aiProviderKeys.id, id), eq(aiProviderKeys.tenantId, tenantId)))
      .returning({ id: aiProviderKeys.id, isActive: aiProviderKeys.isActive, keyHint: aiProviderKeys.keyHint });
    if (!updated) {
      res.status(404).json({ error: 'Key পাওয়া যায়নি।' });
      return;
    }
    res.json({ ok: true, key: updated });
  } catch (err) {
    console.error('activate key error:', err);
    res.status(500).json({ error: 'Key সক্রিয় করা যায়নি।' });
  }
});

prachin360Router.delete('/keys/:id', optionalAuth, requireSuperAdmin, async (req, res) => {
  try {
    const tenantId = parseTenantId(req);
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid key id' });
      return;
    }
    await db.delete(aiProviderKeys).where(and(eq(aiProviderKeys.id, id), eq(aiProviderKeys.tenantId, tenantId)));
    res.json({ ok: true });
  } catch (err) {
    console.error('delete key error:', err);
    res.status(500).json({ error: 'Key মুছে ফেলা যায়নি।' });
  }
});

// Knowledge Base CRUD
prachin360Router.get('/knowledge', optionalAuth, requireSuperAdmin, async (req, res) => {
  try {
    const tenantId = parseTenantId(req);
    const items = await db
      .select()
      .from(aiKnowledgeBases)
      .where(eq(aiKnowledgeBases.tenantId, tenantId))
      .orderBy(desc(aiKnowledgeBases.updatedAt));
    res.json({ items });
  } catch (err) {
    console.error('list knowledge error:', err);
    res.status(500).json({ error: 'নলেজ বেইজ লোড করা যায়নি।' });
  }
});

prachin360Router.post('/knowledge', optionalAuth, requireSuperAdmin, async (req, res) => {
  try {
    const tenantId = parseTenantId(req);
    const title = String(req.body?.title || '').trim().slice(0, 180);
    const category = String(req.body?.category || 'general').trim().slice(0, 40);
    const sourceType = String(req.body?.source_type || 'text').trim().slice(0, 40);
    const content = String(req.body?.content || '').trim().slice(0, 20000);
    const isActive = req.body?.is_active !== false;
    if (!title || !content) {
      res.status(400).json({ error: 'শিরোনাম ও কন্টেন্ট আবশ্যক।' });
      return;
    }
    const [item] = await db
      .insert(aiKnowledgeBases)
      .values({ tenantId, title, category, sourceType, content, isActive, updatedAt: new Date() })
      .returning();
    res.status(201).json({ item });
  } catch (err) {
    console.error('create knowledge error:', err);
    res.status(500).json({ error: 'নলেজ বেইজ সংরক্ষণ করা যায়নি।' });
  }
});

prachin360Router.put('/knowledge/:id', optionalAuth, requireSuperAdmin, async (req, res) => {
  try {
    const tenantId = parseTenantId(req);
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid knowledge id' });
      return;
    }
    const title = String(req.body?.title || '').trim().slice(0, 180);
    const category = String(req.body?.category || 'general').trim().slice(0, 40);
    const content = String(req.body?.content || '').trim().slice(0, 20000);
    const isActive = req.body?.is_active !== false;
    if (!title || !content) {
      res.status(400).json({ error: 'শিরোনাম ও কন্টেন্ট আবশ্যক।' });
      return;
    }
    const [item] = await db
      .update(aiKnowledgeBases)
      .set({ title, category, content, isActive, updatedAt: new Date() })
      .where(and(eq(aiKnowledgeBases.id, id), eq(aiKnowledgeBases.tenantId, tenantId)))
      .returning();
    if (!item) {
      res.status(404).json({ error: 'তথ্য পাওয়া যায়নি।' });
      return;
    }
    res.json({ item });
  } catch (err) {
    console.error('update knowledge error:', err);
    res.status(500).json({ error: 'নলেজ বেইজ আপডেট করা যায়নি।' });
  }
});

prachin360Router.patch('/knowledge/:id/toggle', optionalAuth, requireSuperAdmin, async (req, res) => {
  try {
    const tenantId = parseTenantId(req);
    const id = Number(req.params.id);
    const [current] = await db
      .select()
      .from(aiKnowledgeBases)
      .where(and(eq(aiKnowledgeBases.id, id), eq(aiKnowledgeBases.tenantId, tenantId)))
      .limit(1);
    if (!current) {
      res.status(404).json({ error: 'তথ্য পাওয়া যায়নি।' });
      return;
    }
    const [item] = await db
      .update(aiKnowledgeBases)
      .set({ isActive: !current.isActive, updatedAt: new Date() })
      .where(eq(aiKnowledgeBases.id, id))
      .returning();
    res.json({ item });
  } catch (err) {
    console.error('toggle knowledge error:', err);
    res.status(500).json({ error: 'স্ট্যাটাস পরিবর্তন করা যায়নি।' });
  }
});

prachin360Router.delete('/knowledge/:id', optionalAuth, requireSuperAdmin, async (req, res) => {
  try {
    const tenantId = parseTenantId(req);
    const id = Number(req.params.id);
    await db.delete(aiKnowledgeBases).where(and(eq(aiKnowledgeBases.id, id), eq(aiKnowledgeBases.tenantId, tenantId)));
    res.json({ ok: true });
  } catch (err) {
    console.error('delete knowledge error:', err);
    res.status(500).json({ error: 'নলেজ বেইজ মুছে ফেলা যায়নি।' });
  }
});

// ==================== LAYER 3: MASTER KILL SWITCH & SERVICE CONTROLLER ====================

prachin360Router.get('/services/public-status', (_req, res) => {
  const control = readServiceControl();
  res.json({
    masterKillSwitch: control.masterKillSwitch,
    serviceMode: control.serviceMode,
    updatedAt: control.updatedAt,
    overrides: control.overrides,
  });
});

prachin360Router.get('/services/control', optionalAuth, requireSuperAdmin, async (_req, res) => {
  try {
    const control = readServiceControl();
    const flags = await db.select().from(featureFlags).orderBy(asc(featureFlags.category), asc(featureFlags.id)).catch(() => []);
    const services = await db.select().from(customServices).orderBy(asc(customServices.id)).limit(150).catch(() => []);

    const mergedFeatures = flags.map((f) => {
      const ov = control.overrides[f.featureKey];
      return {
        featureKey: f.featureKey,
        label: ov?.label ?? f.label,
        labelBn: ov?.labelBn ?? f.labelBn,
        category: f.category,
        description: ov?.description ?? f.description,
        enabled: control.masterKillSwitch ? false : (ov?.enabled ?? f.enabled),
        rawEnabled: ov?.enabled ?? f.enabled,
        maintenanceMode: ov?.maintenanceMode ?? f.maintenanceMode,
      };
    });

    // Ensure key core icons exist even if featureFlags wasn't seeded yet
    const existingKeys = new Set(mergedFeatures.map((x) => x.featureKey));
    const coreDefaults = [
      { featureKey: 'ai_assistant', label: 'AI Assistant', labelBn: 'প্রাচীন এআই সহকারী', category: 'ai', description: 'ফ্লোটিং চ্যাট, স্পিকার ও লাইভ ইনবক্স' },
      { featureKey: 'supplements_store', label: 'Supplements Store', labelBn: '১০০ ফুড সাপ্লিমেন্ট স্টোর', category: 'commerce', description: 'সাপ্লিমেন্ট ক্যাটালগ ও অর্ডার' },
      { featureKey: 'entrepreneur_kit', label: 'Entrepreneur Kit', labelBn: 'উদ্যোক্তা কিট ও ডিলারশিপ', category: 'commerce', description: '৬টি মেগা প্যাকেজ ও ৭ দিনের প্রশিক্ষণ' },
      { featureKey: 'doctor_directory', label: 'Doctor Consultation', labelBn: 'ডাক্তার ও হাকিম অ্যাপয়েন্টমেন্ট', category: 'health', description: 'চেম্বার ও অনলাইন পরামর্শ বুকিং' },
      { featureKey: 'wallet_referral', label: 'Wallet & Referral', labelBn: 'ওয়ালেট ও রেফারেল কমিশন', category: 'finance', description: 'ব্যালেন্স, কমিশন ও পেআউট' },
      { featureKey: 'landing_pages', label: 'Landing Pages', labelBn: 'প্রোডাক্ট ল্যান্ডিং পেজ', category: 'marketing', description: 'কাস্টম প্রমোশনাল ল্যান্ডিং পেজ' },
    ];
    for (const def of coreDefaults) {
      if (!existingKeys.has(def.featureKey)) {
        const ov = control.overrides[def.featureKey];
        mergedFeatures.push({
          ...def,
          label: ov?.label ?? def.label,
          labelBn: ov?.labelBn ?? def.labelBn,
          description: ov?.description ?? def.description,
          enabled: control.masterKillSwitch ? false : (ov?.enabled ?? true),
          rawEnabled: ov?.enabled ?? true,
          maintenanceMode: ov?.maintenanceMode ?? false,
        });
      }
    }

    res.json({
      control,
      features: mergedFeatures,
      customServicesCount: services.length,
    });
  } catch (err) {
    console.error('services control error:', err);
    res.status(500).json({ error: 'সার্ভিস কন্ট্রোলার ডাটা লোড করা যায়নি।' });
  }
});

prachin360Router.post('/services/kill-switch', optionalAuth, requireSuperAdmin, async (req: AuthRequest, res) => {
  try {
    const active = Boolean(req.body?.active); // true = kill switch ON (all OFF)
    const control = readServiceControl();
    control.masterKillSwitch = active;
    control.serviceMode = active ? 'locked' : 'normal';
    control.updatedBy = req.user?.email || 'super_admin';
    control.updatedAt = new Date().toISOString();
    writeServiceControl(control);

    await db
      .update(adminSecuritySettings)
      .set({
        walletIconVisible: !active,
        maintenanceBanner: active ? 'সিস্টেম সাময়িকভাবে সুপার অ্যাডমিন দ্বারা বন্ধ রাখা হয়েছে।' : '',
        updatedByUid: req.user?.email || 'super_admin',
        updatedAt: new Date(),
      })
      .catch(() => {});

    res.json({ ok: true, control });
  } catch (err) {
    console.error('kill switch error:', err);
    res.status(500).json({ error: 'Master Kill Switch আপডেট করা যায়নি।' });
  }
});

prachin360Router.put('/services/:featureKey', optionalAuth, requireSuperAdmin, async (req: AuthRequest, res) => {
  try {
    const featureKey = sanitizeId(req.params.featureKey, '');
    if (!featureKey) {
      res.status(400).json({ error: 'Invalid featureKey' });
      return;
    }

    const control = readServiceControl();
    const prev = control.overrides[featureKey] || {};
    const nextOverride: ServiceOverride = {
      label: typeof req.body?.label === 'string' ? req.body.label.trim().slice(0, 120) : prev.label,
      labelBn: typeof req.body?.labelBn === 'string' ? req.body.labelBn.trim().slice(0, 120) : prev.labelBn,
      description: typeof req.body?.description === 'string' ? req.body.description.trim().slice(0, 400) : prev.description,
      enabled: typeof req.body?.enabled === 'boolean' ? req.body.enabled : (prev.enabled ?? true),
      maintenanceMode: typeof req.body?.maintenanceMode === 'boolean' ? req.body.maintenanceMode : (prev.maintenanceMode ?? false),
      updatedAt: new Date().toISOString(),
    };
    control.overrides[featureKey] = nextOverride;
    control.updatedBy = req.user?.email || 'super_admin';
    control.updatedAt = new Date().toISOString();
    writeServiceControl(control);

    // Also update DB featureFlags row if present (non-destructive)
    await db
      .update(featureFlags)
      .set({
        ...(nextOverride.label ? { label: nextOverride.label } : {}),
        ...(nextOverride.labelBn ? { labelBn: nextOverride.labelBn } : {}),
        ...(nextOverride.description !== undefined ? { description: nextOverride.description } : {}),
        ...(typeof nextOverride.enabled === 'boolean' ? { enabled: nextOverride.enabled } : {}),
        ...(typeof nextOverride.maintenanceMode === 'boolean' ? { maintenanceMode: nextOverride.maintenanceMode } : {}),
        updatedByUid: req.user?.email || 'super_admin',
        updatedAt: new Date(),
      })
      .where(eq(featureFlags.featureKey, featureKey))
      .catch(() => {});

    res.json({ ok: true, featureKey, override: nextOverride });
  } catch (err) {
    console.error('service update error:', err);
    res.status(500).json({ error: 'সার্ভিস আপডেট করা যায়নি।' });
  }
});
