import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { and, asc, desc, eq, ilike, inArray, isNotNull, isNull, or, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  masterCategories,
  masterServices,
  masterSubcategories,
  serviceApplications,
  serviceCategoryMappings,
  serviceFaqs,
  type ServiceDownloadDoc,
  type ServiceInstructions,
  type ServiceInteractions,
} from '../db/masterCatalogSchema.ts';
import { platformAuditLogs, tenantKnowledgeBases } from '../db/saasSchema.ts';
import { ensureMasterCatalogSeed } from '../db/masterCatalogSeed.ts';
import {
  optionalAuth,
  requireAuth,
  requireSuperAdmin,
  type AuthRequest,
} from '../middleware/auth.ts';
import { logPlatformAudit } from '../lib/saas/tenantContext.ts';
import { UPLOADS_ROOT } from './platformRoutes.ts';

export const masterCatalogRouter = express.Router();

const CATALOG_UPLOADS_DIR = path.resolve(UPLOADS_ROOT, 'catalog');
if (!fs.existsSync(CATALOG_UPLOADS_DIR)) {
  fs.mkdirSync(CATALOG_UPLOADS_DIR, { recursive: true });
}

const MAX_BYTES = {
  image: 5 * 1024 * 1024, // 5MB
  audio: 10 * 1024 * 1024, // 10MB
  video: 10 * 1024 * 1024, // 10MB (use YouTube URL for larger HD videos)
  pdf: 8 * 1024 * 1024, // 8MB
} as const;

const ALLOWED_MEDIA: Record<string, { kind: keyof typeof MAX_BYTES; ext: string; magic: (b: Buffer) => boolean }> = {
  'image/jpeg': {
    kind: 'image',
    ext: '.jpg',
    magic: (b) => b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  },
  'image/png': {
    kind: 'image',
    ext: '.png',
    magic: (b) => b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47,
  },
  'image/webp': {
    kind: 'image',
    ext: '.webp',
    magic: (b) =>
      b.length >= 12 &&
      b.subarray(0, 4).toString('ascii') === 'RIFF' &&
      b.subarray(8, 12).toString('ascii') === 'WEBP',
  },
  'image/gif': {
    kind: 'image',
    ext: '.gif',
    magic: (b) => b.length >= 6 && b.subarray(0, 3).toString('ascii') === 'GIF',
  },
  'application/pdf': {
    kind: 'pdf',
    ext: '.pdf',
    magic: (b) => b.length >= 4 && b.subarray(0, 4).toString('ascii') === '%PDF',
  },
  'audio/mpeg': {
    kind: 'audio',
    ext: '.mp3',
    magic: (b) =>
      b.length >= 3 &&
      (b.subarray(0, 3).toString('ascii') === 'ID3' || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0)),
  },
  'audio/wav': {
    kind: 'audio',
    ext: '.wav',
    magic: (b) =>
      b.length >= 12 &&
      b.subarray(0, 4).toString('ascii') === 'RIFF' &&
      b.subarray(8, 12).toString('ascii') === 'WAVE',
  },
  'audio/ogg': {
    kind: 'audio',
    ext: '.ogg',
    magic: (b) => b.length >= 4 && b.subarray(0, 4).toString('ascii') === 'OggS',
  },
  'audio/webm': {
    kind: 'audio',
    ext: '.webm',
    magic: (b) => b.length >= 4 && b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3,
  },
  'audio/mp4': {
    kind: 'audio',
    ext: '.m4a',
    magic: (b) => b.length >= 8 && b.subarray(4, 8).toString('ascii') === 'ftyp',
  },
  'video/mp4': {
    kind: 'video',
    ext: '.mp4',
    magic: (b) => b.length >= 8 && b.subarray(4, 8).toString('ascii') === 'ftyp',
  },
  'video/webm': {
    kind: 'video',
    ext: '.webm',
    magic: (b) => b.length >= 4 && b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3,
  },
  'video/quicktime': {
    kind: 'video',
    ext: '.mov',
    magic: (b) => b.length >= 8 && b.subarray(4, 8).toString('ascii') === 'ftyp',
  },
};

const VALID_VISIBILITIES = new Set(['published', 'draft', 'hidden']);
const VALID_SERVICE_STATUSES = new Set(['draft', 'pending_approval', 'published', 'inactive']);
const VALID_APP_STATUSES = new Set([
  'pending',
  'under_review',
  'approved',
  'processing',
  'completed',
  'rejected',
  'cancelled',
]);

function makeSlug(raw: string, fallbackPrefix: string): string {
  const clean = raw
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 60);
  if (clean) return clean;
  return `${fallbackPrefix}-${crypto.randomBytes(3).toString('hex')}`;
}

function safeUrl(raw: unknown): string {
  const s = String(raw || '').trim().slice(0, 800);
  if (!s) return '';
  if (s.startsWith('/uploads/') || s.startsWith('/assets/')) {
    if (s.includes('..')) return '';
    return s;
  }
  try {
    const u = new URL(s);
    if (u.protocol === 'http:' || u.protocol === 'https:') return u.toString();
    return '';
  } catch {
    return '';
  }
}

function toNumericOrNull(val: unknown): string | null {
  if (val === null || val === undefined || val === '') return null;
  const n = Number(val);
  if (!Number.isFinite(n) || n < 0) return null;
  return n.toFixed(2);
}

function sanitizeInstructions(raw: unknown): ServiceInstructions {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const str = (k: string) => String(o[k] || '').trim().slice(0, 2000);
  return {
    whatIsIt: str('whatIsIt'),
    whyNeeded: str('whyNeeded'),
    whoCanUse: str('whoCanUse'),
    howToApply: str('howToApply'),
    requiredInfo: str('requiredInfo'),
    requiredDocuments: str('requiredDocuments'),
    estimatedTime: str('estimatedTime'),
    costInfo: str('costInfo'),
    afterApplication: str('afterApplication'),
    completionProcess: str('completionProcess'),
    cancellationPolicy: str('cancellationPolicy'),
    refundPolicy: str('refundPolicy'),
  };
}

function sanitizeInteractions(raw: unknown): ServiceInteractions {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const flag = (k: string, def: boolean) => (typeof o[k] === 'boolean' ? (o[k] as boolean) : def);
  return {
    chatNow: flag('chatNow', true),
    aiAssistant: flag('aiAssistant', true),
    callNow: flag('callNow', true),
    whatsapp: flag('whatsapp', true),
    applyNow: flag('applyNow', true),
    bookNow: flag('bookNow', false),
    requestQuotation: flag('requestQuotation', false),
    appointment: flag('appointment', false),
    trackApplication: flag('trackApplication', true),
  };
}

function sanitizeDocs(raw: unknown): ServiceDownloadDoc[] {
  if (!Array.isArray(raw)) return [];
  const out: ServiceDownloadDoc[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const o = item as Record<string, unknown>;
    const url = safeUrl(o.url);
    if (!url) continue;
    out.push({
      title: String(o.title || 'ডকুমেন্ট').trim().slice(0, 120) || 'ডকুমেন্ট',
      url,
      fileType: String(o.fileType || 'pdf').trim().slice(0, 20),
      sizeBytes: Number.isFinite(Number(o.sizeBytes)) ? Math.max(0, Math.round(Number(o.sizeBytes))) : 0,
    });
    if (out.length >= 10) break;
  }
  return out;
}

// Medical claim safety guardrail (never allow guaranteed cure or stop-medicine claims)
const RISKY_CLAIM_PATTERNS = [
  /১০০%\s*(সারে|নিরাময়|ভালো\s*হবে|গ্যারান্টি)/i,
  /100%\s*(cure|guaranteed\s*cure)/i,
  /ওষুধ\s*(বন্ধ|ছেড়ে)\s*(করুন|দিন)/i,
  /stop\s*(taking\s*)?(your\s*)?medicine/i,
];

function detectRiskyClaims(text: string): string | null {
  for (const rx of RISKY_CLAIM_PATTERNS) {
    if (rx.test(text)) {
      return 'সতর্কতা: রোগ সারানোর ১০০% নিশ্চয়তা বা ওষুধ বন্ধ করার দাবি অনুমোদিত নয়। অনুগ্রহ করে লেখাটি সংশোধন করুন।';
    }
  }
  return null;
}

async function syncServiceToKnowledgeBase(serviceId: number) {
  try {
    const [svc] = await db.select().from(masterServices).where(eq(masterServices.id, serviceId)).limit(1);
    if (!svc) return;
    const tagMarker = `service_code:${svc.serviceCode}`;

    // Find existing KB entry for this service
    const existingRows = await db
      .select({ id: tenantKnowledgeBases.id, tags: tenantKnowledgeBases.tags })
      .from(tenantKnowledgeBases)
      .where(eq(tenantKnowledgeBases.tenantId, 1));
    const existing = existingRows.find((r) => Array.isArray(r.tags) && r.tags.includes(tagMarker));

    const shouldBeActive =
      svc.aiSyncEnabled && svc.isActive && svc.status === 'published' && !svc.deletedAt;

    if (!shouldBeActive) {
      if (existing) {
        await db
          .update(tenantKnowledgeBases)
          .set({ active: false, updatedAt: new Date() })
          .where(eq(tenantKnowledgeBases.id, existing.id));
      }
      return;
    }

    const faqs = await db
      .select()
      .from(serviceFaqs)
      .where(and(eq(serviceFaqs.serviceId, serviceId), eq(serviceFaqs.isActive, true)))
      .orderBy(asc(serviceFaqs.displayOrder), asc(serviceFaqs.id));

    const priceLine = svc.isFreeService
      ? 'মূল্য: ফ্রি সেবা'
      : svc.isCustomQuotation
        ? 'মূল্য: কাস্টম কোটেশন'
        : svc.priceVisible
          ? svc.fixedPrice
            ? `নির্ধারিত মূল্য: ৳${svc.fixedPrice}`
            : svc.minPrice || svc.maxPrice
              ? `মূল্য পরিসর: ৳${svc.minPrice ?? '0'} – ৳${svc.maxPrice ?? 'আলোচনা সাপেক্ষে'}`
              : 'মূল্য: যোগাযোগ সাপেক্ষে'
          : 'মূল্য: গোপন/অনুরোধে প্রদেয়';

    const inst = svc.instructionsJson;
    const kbLines = [
      `সার্ভিস আইডি: ${svc.serviceCode}`,
      `নাম: ${svc.nameBn}${svc.nameEn ? ` (${svc.nameEn})` : ''}`,
      svc.shortDescription ? `সংক্ষিপ্ত বিবরণ: ${svc.shortDescription}` : '',
      svc.fullDescription ? `বিস্তারিত: ${svc.fullDescription}` : '',
      priceLine,
      svc.serviceLocation ? `এলাকা: ${svc.serviceLocation}` : '',
      svc.serviceAvailability ? `সময়সূচি: ${svc.serviceAvailability}` : '',
      svc.providerInfo ? `সেবাদাতা: ${svc.providerInfo}` : '',
      inst?.whatIsIt ? `সার্ভিসটি কী: ${inst.whatIsIt}` : '',
      inst?.howToApply ? `আবেদন পদ্ধতি: ${inst.howToApply}` : '',
      inst?.requiredDocuments ? `প্রয়োজনীয় ডকুমেন্ট: ${inst.requiredDocuments}` : '',
      inst?.estimatedTime ? `সময় লাগে: ${inst.estimatedTime}` : '',
      inst?.cancellationPolicy ? `বাতিলের নিয়ম: ${inst.cancellationPolicy}` : '',
      inst?.refundPolicy ? `রিফান্ড নীতি: ${inst.refundPolicy}` : '',
      faqs.length > 0
        ? `সাধারণ প্রশ্নোত্তর (FAQ):\n${faqs.map((f, i) => `${i + 1}. প্রশ্ন: ${f.questionBn}\n   উত্তর: ${f.answerBn}`).join('\n')}`
        : '',
    ].filter(Boolean);

    const kbContent = kbLines.join('\n').slice(0, 12000);
    if (existing) {
      await db
        .update(tenantKnowledgeBases)
        .set({
          title: `[সার্ভিস] ${svc.nameBn} (${svc.serviceCode})`,
          category: 'service',
          content: kbContent,
          tags: [tagMarker, 'master_service', ...(svc.tags || []).slice(0, 8)],
          active: true,
          updatedAt: new Date(),
        })
        .where(eq(tenantKnowledgeBases.id, existing.id));
    } else {
      await db.insert(tenantKnowledgeBases).values({
        tenantId: 1,
        title: `[সার্ভিস] ${svc.nameBn} (${svc.serviceCode})`,
        category: 'service',
        content: kbContent,
        tags: [tagMarker, 'master_service', ...(svc.tags || []).slice(0, 8)],
        language: 'bn_en_mix',
        active: true,
        createdByUid: 'master_catalog_sync',
      });
    }
  } catch (err) {
    console.error('AI KB sync error for service', serviceId, err);
  }
}

async function generateUniqueServiceCode(): Promise<string> {
  const [res] = await db
    .select({ maxId: sql<number>`coalesce(max(${masterServices.id}), 0)` })
    .from(masterServices);
  const next = Number(res?.maxId || 0) + 101;
  return `SRV-${String(next).padStart(6, '0')}`;
}

async function generateUniqueApplicationCode(): Promise<string> {
  const year = new Date().getFullYear();
  const [res] = await db
    .select({ maxId: sql<number>`coalesce(max(${serviceApplications.id}), 0)` })
    .from(serviceApplications);
  const next = Number(res?.maxId || 0) + 1;
  return `APP-${year}-${String(next).padStart(6, '0')}`;
}

// ==================== PUBLIC READ-ONLY ENDPOINTS (For Customer Site & AI Sync) ====================

masterCatalogRouter.get('/public/categories', async (_req, res) => {
  try {
    await ensureMasterCatalogSeed();
    const [cats, subs, mappings, activeServices] = await Promise.all([
      db
        .select()
        .from(masterCategories)
        .where(
          and(
            isNull(masterCategories.deletedAt),
            eq(masterCategories.isActive, true),
            eq(masterCategories.visibility, 'published'),
          ),
        )
        .orderBy(asc(masterCategories.displayOrder), asc(masterCategories.id)),
      db
        .select()
        .from(masterSubcategories)
        .where(
          and(
            isNull(masterSubcategories.deletedAt),
            eq(masterSubcategories.isActive, true),
            eq(masterSubcategories.visibility, 'published'),
          ),
        )
        .orderBy(asc(masterSubcategories.displayOrder), asc(masterSubcategories.id)),
      db.select().from(serviceCategoryMappings),
      db
        .select({
          id: masterServices.id,
          primaryCategoryId: masterServices.primaryCategoryId,
          primarySubcategoryId: masterServices.primarySubcategoryId,
        })
        .from(masterServices)
        .where(
          and(
            isNull(masterServices.deletedAt),
            eq(masterServices.isActive, true),
            eq(masterServices.status, 'published'),
          ),
        ),
    ]);

    const publishedIds = new Set(activeServices.map((s) => s.id));
    const catCount = new Map<number, Set<number>>();
    const subCount = new Map<number, Set<number>>();

    for (const s of activeServices) {
      if (s.primaryCategoryId) {
        if (!catCount.has(s.primaryCategoryId)) catCount.set(s.primaryCategoryId, new Set());
        catCount.get(s.primaryCategoryId)!.add(s.id);
      }
      if (s.primarySubcategoryId) {
        if (!subCount.has(s.primarySubcategoryId)) subCount.set(s.primarySubcategoryId, new Set());
        subCount.get(s.primarySubcategoryId)!.add(s.id);
      }
    }
    for (const m of mappings) {
      if (!publishedIds.has(m.serviceId)) continue;
      if (!catCount.has(m.categoryId)) catCount.set(m.categoryId, new Set());
      catCount.get(m.categoryId)!.add(m.serviceId);
      if (m.subcategoryId) {
        if (!subCount.has(m.subcategoryId)) subCount.set(m.subcategoryId, new Set());
        subCount.get(m.subcategoryId)!.add(m.serviceId);
      }
    }

    const data = cats.map((c) => {
      const catSubs = subs
        .filter((s) => s.categoryId === c.id)
        .map((s) => ({
          ...s,
          serviceCount: subCount.get(s.id)?.size ?? 0,
        }));
      return {
        ...c,
        subcategoryCount: catSubs.length,
        serviceCount: catCount.get(c.id)?.size ?? 0,
        subcategories: catSubs,
      };
    });

    res.json({ categories: data });
  } catch (err) {
    console.error('Public categories error:', err);
    res.status(500).json({ error: 'ক্যাটাগরি লোড করতে সমস্যা হয়েছে।' });
  }
});

masterCatalogRouter.get('/public/services', async (req, res) => {
  try {
    await ensureMasterCatalogSeed();
    const categoryId = Number(req.query.categoryId) || 0;
    const subcategoryId = Number(req.query.subcategoryId) || 0;
    const search = String(req.query.search || '').trim();
    const sort = String(req.query.sort || 'order');
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 24));

    const conditions = [
      isNull(masterServices.deletedAt),
      eq(masterServices.isActive, true),
      eq(masterServices.status, 'published'),
    ];

    if (search) {
      conditions.push(
        or(
          ilike(masterServices.nameBn, `%${search}%`),
          ilike(masterServices.nameEn, `%${search}%`),
          ilike(masterServices.searchKeywords, `%${search}%`),
          ilike(masterServices.shortDescription, `%${search}%`),
        )!,
      );
    }

    if (categoryId > 0 || subcategoryId > 0) {
      const mapConds = [];
      if (categoryId > 0) mapConds.push(eq(serviceCategoryMappings.categoryId, categoryId));
      if (subcategoryId > 0) mapConds.push(eq(serviceCategoryMappings.subcategoryId, subcategoryId));
      const mapped = await db
        .select({ serviceId: serviceCategoryMappings.serviceId })
        .from(serviceCategoryMappings)
        .where(and(...mapConds));
      const ids = Array.from(new Set(mapped.map((m) => m.serviceId)));
      if (categoryId > 0 && subcategoryId > 0) {
        const cond =
          ids.length > 0
            ? or(
                and(
                  eq(masterServices.primaryCategoryId, categoryId),
                  eq(masterServices.primarySubcategoryId, subcategoryId),
                ),
                inArray(masterServices.id, ids),
              )
            : and(
                eq(masterServices.primaryCategoryId, categoryId),
                eq(masterServices.primarySubcategoryId, subcategoryId),
              );
        conditions.push(cond!);
      } else if (categoryId > 0) {
        const cond =
          ids.length > 0
            ? or(eq(masterServices.primaryCategoryId, categoryId), inArray(masterServices.id, ids))
            : eq(masterServices.primaryCategoryId, categoryId);
        conditions.push(cond!);
      } else {
        const cond =
          ids.length > 0
            ? or(eq(masterServices.primarySubcategoryId, subcategoryId), inArray(masterServices.id, ids))
            : eq(masterServices.primarySubcategoryId, subcategoryId);
        conditions.push(cond!);
      }
    }

    const whereClause = and(...conditions);
    const [{ total }] = await db
      .select({ total: sql<number>`count(*)::int` })
      .from(masterServices)
      .where(whereClause);

    const orderByClause =
      sort === 'price_asc'
        ? [asc(masterServices.minPrice), asc(masterServices.fixedPrice)]
        : sort === 'price_desc'
          ? [desc(masterServices.maxPrice), desc(masterServices.fixedPrice)]
          : sort === 'newest'
            ? [desc(masterServices.createdAt)]
            : [asc(masterServices.displayOrder), desc(masterServices.isFeatured), desc(masterServices.id)];

    const rows = await db
      .select()
      .from(masterServices)
      .where(whereClause)
      .orderBy(...orderByClause)
      .limit(limit)
      .offset((page - 1) * limit);

    res.json({
      services: rows.map((s) => ({
        ...s,
        platformCommission: undefined, // Never leak commission % publicly
        assignedStaffUid: undefined,
      })),
      total: Number(total || 0),
      page,
      limit,
    });
  } catch (err) {
    console.error('Public services error:', err);
    res.status(500).json({ error: 'সার্ভিস তালিকা লোড করতে সমস্যা হয়েছে।' });
  }
});

masterCatalogRouter.get('/public/services/:slugOrId', async (req, res) => {
  try {
    const raw = String(req.params.slugOrId || '').trim();
    const numericId = Number(raw);
    const whereCond =
      Number.isInteger(numericId) && numericId > 0
        ? eq(masterServices.id, numericId)
        : eq(masterServices.slug, raw);

    const [svc] = await db
      .select()
      .from(masterServices)
      .where(
        and(
          whereCond,
          isNull(masterServices.deletedAt),
          eq(masterServices.isActive, true),
          eq(masterServices.status, 'published'),
        ),
      )
      .limit(1);

    if (!svc) {
      res.status(404).json({ error: 'সার্ভিসটি পাওয়া যায়নি।' });
      return;
    }

    const [faqs, mappings] = await Promise.all([
      db
        .select()
        .from(serviceFaqs)
        .where(and(eq(serviceFaqs.serviceId, svc.id), eq(serviceFaqs.isActive, true)))
        .orderBy(asc(serviceFaqs.displayOrder), asc(serviceFaqs.id)),
      db.select().from(serviceCategoryMappings).where(eq(serviceCategoryMappings.serviceId, svc.id)),
    ]);

    res.json({
      service: {
        ...svc,
        platformCommission: undefined,
        assignedStaffUid: undefined,
      },
      faqs,
      mappings,
    });
  } catch (err) {
    console.error('Public service details error:', err);
    res.status(500).json({ error: 'সার্ভিসের বিস্তারিত লোড করা যায়নি।' });
  }
});

// Public / Customer Service Application submission
masterCatalogRouter.post('/applications', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const serviceId = Number(req.body?.serviceId);
    if (!Number.isInteger(serviceId) || serviceId <= 0) {
      res.status(400).json({ error: 'সঠিক সার্ভিস নির্বাচন করুন।' });
      return;
    }
    const [svc] = await db
      .select()
      .from(masterServices)
      .where(
        and(
          eq(masterServices.id, serviceId),
          isNull(masterServices.deletedAt),
          eq(masterServices.isActive, true),
          eq(masterServices.status, 'published'),
        ),
      )
      .limit(1);
    if (!svc) {
      res.status(404).json({ error: 'নির্বাচিত সার্ভিসটি বর্তমানে চালু নেই।' });
      return;
    }

    const customerName = String(req.body?.customerName || '').trim().slice(0, 120);
    const customerPhone = String(req.body?.customerPhone || '').trim().slice(0, 30);
    const customerEmail = String(req.body?.customerEmail || '').trim().slice(0, 120);
    const customerLocation = String(req.body?.customerLocation || '').trim().slice(0, 200);
    const requestSummary = String(req.body?.requestSummary || '').trim().slice(0, 1500);
    const rawType = String(req.body?.applicationType || 'apply');
    const applicationType = ['apply', 'booking', 'quotation', 'appointment'].includes(rawType)
      ? rawType
      : 'apply';

    if (customerName.length < 2 || customerPhone.length < 6) {
      res.status(400).json({ error: 'নাম এবং সঠিক মোবাইল নম্বর দেওয়া বাধ্যতামূলক।' });
      return;
    }

    const applicationCode = await generateUniqueApplicationCode();
    const customerUid = req.user?.uid || `guest_${crypto.randomBytes(4).toString('hex')}`;
    const [created] = await db
      .insert(serviceApplications)
      .values({
        tenantId: 1,
        applicationCode,
        serviceId: svc.id,
        serviceNameSnapshot: svc.nameBn,
        customerUid,
        customerName,
        customerPhone,
        customerEmail,
        customerLocation,
        applicationType,
        requestSummary,
        status: 'pending',
        historyJson: [
          {
            at: new Date().toISOString(),
            status: 'pending',
            actor: customerName,
            note: 'কাস্টমার নতুন আবেদন জমা দিয়েছেন।',
          },
        ],
      })
      .returning();

    res.status(201).json({ application: created });
  } catch (err) {
    console.error('Create application error:', err);
    res.status(500).json({ error: 'আবেদন জমা দেওয়া যায়নি।' });
  }
});

// ==================== SUPER ADMIN AUTHENTICATED ROUTES ====================

// Summary stats for Super Admin overview
masterCatalogRouter.get('/admin/stats', requireAuth, requireSuperAdmin, async (_req, res) => {
  try {
    await ensureMasterCatalogSeed();
    const [catRow, subRow, srvRow, pubSrvRow, appRow, trashCat, trashSub, trashSrv, trashApp] =
      await Promise.all([
        db.select({ n: sql<number>`count(*)::int` }).from(masterCategories).where(isNull(masterCategories.deletedAt)),
        db.select({ n: sql<number>`count(*)::int` }).from(masterSubcategories).where(isNull(masterSubcategories.deletedAt)),
        db.select({ n: sql<number>`count(*)::int` }).from(masterServices).where(isNull(masterServices.deletedAt)),
        db
          .select({ n: sql<number>`count(*)::int` })
          .from(masterServices)
          .where(and(isNull(masterServices.deletedAt), eq(masterServices.status, 'published'), eq(masterServices.isActive, true))),
        db
          .select({ n: sql<number>`count(*)::int` })
          .from(serviceApplications)
          .where(isNull(serviceApplications.deletedAt)),
        db.select({ n: sql<number>`count(*)::int` }).from(masterCategories).where(isNotNull(masterCategories.deletedAt)),
        db.select({ n: sql<number>`count(*)::int` }).from(masterSubcategories).where(isNotNull(masterSubcategories.deletedAt)),
        db.select({ n: sql<number>`count(*)::int` }).from(masterServices).where(isNotNull(masterServices.deletedAt)),
        db.select({ n: sql<number>`count(*)::int` }).from(serviceApplications).where(isNotNull(serviceApplications.deletedAt)),
      ]);

    res.json({
      categoriesTotal: Number(catRow[0]?.n || 0),
      subcategoriesTotal: Number(subRow[0]?.n || 0),
      servicesTotal: Number(srvRow[0]?.n || 0),
      servicesPublished: Number(pubSrvRow[0]?.n || 0),
      applicationsTotal: Number(appRow[0]?.n || 0),
      recycleBinTotal:
        Number(trashCat[0]?.n || 0) +
        Number(trashSub[0]?.n || 0) +
        Number(trashSrv[0]?.n || 0) +
        Number(trashApp[0]?.n || 0),
    });
  } catch (err) {
    console.error('Admin catalog stats error:', err);
    res.status(500).json({ error: 'পরিসংখ্যান লোড করা যায়নি।' });
  }
});

// ----- MEDIA UPLOAD (Image / Audio / Video / PDF with magic-byte validation) -----
masterCatalogRouter.post(
  '/admin/media/upload',
  express.json({ limit: '16mb' }),
  requireAuth,
  requireSuperAdmin,
  async (req: AuthRequest, res) => {
    try {
      const dataUrl = String(req.body?.dataUrl || '');
      const originalName = String(req.body?.fileName || 'file').trim().slice(0, 140);
      const match = /^data:([a-zA-Z0-9.+/-]+);base64,([A-Za-z0-9+/=\s]+)$/.exec(dataUrl);
      if (!match) {
        res.status(400).json({ error: 'অবৈধ ফাইল ফরম্যাট।' });
        return;
      }
      const mimeType = match[1].toLowerCase();
      const spec = ALLOWED_MEDIA[mimeType];
      if (!spec) {
        res.status(400).json({
          error:
            'অনুমোদিত ফাইল টাইপ: ছবি (JPG/PNG/WEBP/GIF), অডিও (MP3/WAV/OGG/M4A/WEBM), ভিডিও (MP4/WEBM/MOV) বা PDF।',
        });
        return;
      }
      const buf = Buffer.from(match[2].replace(/\s+/g, ''), 'base64');
      if (buf.length === 0 || buf.length > MAX_BYTES[spec.kind]) {
        const mb = Math.round(MAX_BYTES[spec.kind] / (1024 * 1024));
        res.status(400).json({ error: `${spec.kind.toUpperCase()} ফাইলের সর্বোচ্চ সাইজ ${mb}MB।` });
        return;
      }
      if (!spec.magic(buf)) {
        res.status(400).json({ error: 'ফাইলের আসল কনটেন্ট ও টাইপ মিলছে না (সিকিউরিটি চেক ব্যর্থ)।' });
        return;
      }

      const filename = `${spec.kind}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}${spec.ext}`;
      const targetPath = path.resolve(CATALOG_UPLOADS_DIR, filename);
      if (!targetPath.startsWith(CATALOG_UPLOADS_DIR + path.sep)) {
        res.status(400).json({ error: 'অবৈধ ফাইল পাথ।' });
        return;
      }
      fs.writeFileSync(targetPath, buf);

      const url = `/uploads/catalog/${filename}`;
      await logPlatformAudit({
        actorUid: req.user!.uid,
        actorEmail: req.user!.email || '',
        actorRole: 'super_admin',
        tenantId: 1,
        eventType: 'catalog.media_uploaded',
        resourceType: spec.kind,
        resourceId: filename,
        summary: `ক্যাটালগ মিডিয়া আপলোড: ${originalName} (${Math.round(buf.length / 1024)}KB)`,
      });

      res.status(201).json({
        url,
        fileName: originalName,
        mimeType,
        kind: spec.kind,
        sizeBytes: buf.length,
      });
    } catch (err) {
      console.error('Catalog media upload error:', err);
      res.status(500).json({ error: 'ফাইল আপলোড ব্যর্থ হয়েছে।' });
    }
  },
);

// ----- CATEGORIES CRUD -----
masterCatalogRouter.get('/admin/categories', requireAuth, requireSuperAdmin, async (_req, res) => {
  try {
    await ensureMasterCatalogSeed();
    const [cats, subs, services, mappings] = await Promise.all([
      db
        .select()
        .from(masterCategories)
        .where(isNull(masterCategories.deletedAt))
        .orderBy(asc(masterCategories.displayOrder), asc(masterCategories.id)),
      db
        .select()
        .from(masterSubcategories)
        .where(isNull(masterSubcategories.deletedAt))
        .orderBy(asc(masterSubcategories.displayOrder), asc(masterSubcategories.id)),
      db
        .select({
          id: masterServices.id,
          primaryCategoryId: masterServices.primaryCategoryId,
          primarySubcategoryId: masterServices.primarySubcategoryId,
        })
        .from(masterServices)
        .where(isNull(masterServices.deletedAt)),
      db.select().from(serviceCategoryMappings),
    ]);

    const aliveIds = new Set(services.map((s) => s.id));
    const catSrv = new Map<number, Set<number>>();
    const subSrv = new Map<number, Set<number>>();

    for (const s of services) {
      if (s.primaryCategoryId) {
        if (!catSrv.has(s.primaryCategoryId)) catSrv.set(s.primaryCategoryId, new Set());
        catSrv.get(s.primaryCategoryId)!.add(s.id);
      }
      if (s.primarySubcategoryId) {
        if (!subSrv.has(s.primarySubcategoryId)) subSrv.set(s.primarySubcategoryId, new Set());
        subSrv.get(s.primarySubcategoryId)!.add(s.id);
      }
    }
    for (const m of mappings) {
      if (!aliveIds.has(m.serviceId)) continue;
      if (!catSrv.has(m.categoryId)) catSrv.set(m.categoryId, new Set());
      catSrv.get(m.categoryId)!.add(m.serviceId);
      if (m.subcategoryId) {
        if (!subSrv.has(m.subcategoryId)) subSrv.set(m.subcategoryId, new Set());
        subSrv.get(m.subcategoryId)!.add(m.serviceId);
      }
    }

    const categories = cats.map((c) => {
      const catSubs = subs
        .filter((s) => s.categoryId === c.id)
        .map((s) => ({
          ...s,
          serviceCount: subSrv.get(s.id)?.size ?? 0,
        }));
      return {
        ...c,
        subcategoryCount: catSubs.length,
        serviceCount: catSrv.get(c.id)?.size ?? 0,
        subcategories: catSubs,
      };
    });

    res.json({ categories });
  } catch (err) {
    console.error('Admin categories list error:', err);
    res.status(500).json({ error: 'ক্যাটাগরি তালিকা লোড করা যায়নি।' });
  }
});

masterCatalogRouter.post('/admin/categories', requireAuth, requireSuperAdmin, async (req: AuthRequest, res) => {
  try {
    const b = req.body || {};
    const nameBn = String(b.nameBn || '').trim().slice(0, 120);
    const nameEn = String(b.nameEn || '').trim().slice(0, 120);
    if (!nameBn) {
      res.status(400).json({ error: 'ক্যাটাগরির বাংলা নাম বাধ্যতামূলক।' });
      return;
    }
    const baseSlug = makeSlug(String(b.slug || nameEn || nameBn), 'cat');
    const [dup] = await db
      .select({ id: masterCategories.id })
      .from(masterCategories)
      .where(eq(masterCategories.slug, baseSlug))
      .limit(1);
    const slug = dup ? `${baseSlug}-${crypto.randomBytes(2).toString('hex')}` : baseSlug;

    const visibility = VALID_VISIBILITIES.has(String(b.visibility)) ? String(b.visibility) : 'published';
    const [created] = await db
      .insert(masterCategories)
      .values({
        tenantId: 1,
        nameBn,
        nameEn,
        slug,
        description: String(b.description || '').trim().slice(0, 1000),
        iconUrl: safeUrl(b.iconUrl),
        iconKey: String(b.iconKey || 'Layers').trim().slice(0, 40),
        bannerUrl: safeUrl(b.bannerUrl),
        seoTitle: String(b.seoTitle || '').trim().slice(0, 160),
        seoDescription: String(b.seoDescription || '').trim().slice(0, 320),
        displayOrder: Math.max(0, Math.round(Number(b.displayOrder) || 1)),
        isFeatured: Boolean(b.isFeatured),
        isActive: b.isActive !== false,
        visibility,
        colorHex: /^#[0-9a-fA-F]{6}$/.test(String(b.colorHex || '')) ? String(b.colorHex) : '#0F172A',
        createdByUid: req.user!.uid,
      })
      .returning();

    await logPlatformAudit({
      actorUid: req.user!.uid,
      actorEmail: req.user!.email || '',
      actorRole: 'super_admin',
      tenantId: 1,
      eventType: 'category.created',
      resourceType: 'master_category',
      resourceId: String(created.id),
      summary: `নতুন ক্যাটাগরি তৈরি: ${created.nameBn} (${created.slug})`,
    });

    res.status(201).json({ category: { ...created, subcategoryCount: 0, serviceCount: 0, subcategories: [] } });
  } catch (err) {
    console.error('Create category error:', err);
    res.status(500).json({ error: 'ক্যাটাগরি তৈরি করা যায়নি।' });
  }
});

masterCatalogRouter.put('/admin/categories/:id', requireAuth, requireSuperAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'অবৈধ ক্যাটাগরি আইডি।' });
      return;
    }
    const [existing] = await db.select().from(masterCategories).where(eq(masterCategories.id, id)).limit(1);
    if (!existing) {
      res.status(404).json({ error: 'ক্যাটাগরি পাওয়া যায়নি।' });
      return;
    }

    const b = req.body || {};
    const patch: Record<string, unknown> = { updatedAt: new Date() };
    if (b.nameBn !== undefined) {
      const v = String(b.nameBn).trim().slice(0, 120);
      if (!v) {
        res.status(400).json({ error: 'বাংলা নাম খালি রাখা যাবে না।' });
        return;
      }
      patch.nameBn = v;
    }
    if (b.nameEn !== undefined) patch.nameEn = String(b.nameEn).trim().slice(0, 120);
    if (b.slug !== undefined && String(b.slug).trim()) {
      const candidate = makeSlug(String(b.slug), 'cat');
      if (candidate !== existing.slug) {
        const [dup] = await db
          .select({ id: masterCategories.id })
          .from(masterCategories)
          .where(eq(masterCategories.slug, candidate))
          .limit(1);
        patch.slug = dup ? `${candidate}-${crypto.randomBytes(2).toString('hex')}` : candidate;
      }
    }
    if (b.description !== undefined) patch.description = String(b.description).trim().slice(0, 1000);
    if (b.iconUrl !== undefined) patch.iconUrl = safeUrl(b.iconUrl);
    if (b.iconKey !== undefined) patch.iconKey = String(b.iconKey).trim().slice(0, 40) || 'Layers';
    if (b.bannerUrl !== undefined) patch.bannerUrl = safeUrl(b.bannerUrl);
    if (b.seoTitle !== undefined) patch.seoTitle = String(b.seoTitle).trim().slice(0, 160);
    if (b.seoDescription !== undefined) patch.seoDescription = String(b.seoDescription).trim().slice(0, 320);
    if (b.displayOrder !== undefined) patch.displayOrder = Math.max(0, Math.round(Number(b.displayOrder) || 0));
    if (typeof b.isFeatured === 'boolean') patch.isFeatured = b.isFeatured;
    if (typeof b.isActive === 'boolean') patch.isActive = b.isActive;
    if (b.visibility !== undefined && VALID_VISIBILITIES.has(String(b.visibility))) {
      patch.visibility = String(b.visibility);
    }
    if (b.colorHex !== undefined && /^#[0-9a-fA-F]{6}$/.test(String(b.colorHex))) {
      patch.colorHex = String(b.colorHex);
    }

    const [updated] = await db
      .update(masterCategories)
      .set(patch)
      .where(eq(masterCategories.id, id))
      .returning();

    await logPlatformAudit({
      actorUid: req.user!.uid,
      actorEmail: req.user!.email || '',
      actorRole: 'super_admin',
      tenantId: 1,
      eventType: 'category.updated',
      resourceType: 'master_category',
      resourceId: String(id),
      summary: `ক্যাটাগরি আপডেট: ${updated.nameBn}`,
    });

    res.json({ category: updated });
  } catch (err) {
    console.error('Update category error:', err);
    res.status(500).json({ error: 'ক্যাটাগরি আপডেট করা যায়নি।' });
  }
});

masterCatalogRouter.delete('/admin/categories/:id', requireAuth, requireSuperAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'অবৈধ ক্যাটাগরি আইডি।' });
      return;
    }
    const [updated] = await db
      .update(masterCategories)
      .set({ deletedAt: new Date(), deletedByUid: req.user!.uid, isActive: false, updatedAt: new Date() })
      .where(eq(masterCategories.id, id))
      .returning();
    if (!updated) {
      res.status(404).json({ error: 'ক্যাটাগরি পাওয়া যায়নি।' });
      return;
    }
    await logPlatformAudit({
      actorUid: req.user!.uid,
      actorEmail: req.user!.email || '',
      actorRole: 'super_admin',
      tenantId: 1,
      eventType: 'category.soft_deleted',
      resourceType: 'master_category',
      resourceId: String(id),
      summary: `ক্যাটাগরি রিসাইকেল বিনে পাঠানো হয়েছে (৩০ দিন রিকভারি): ${updated.nameBn}`,
    });
    res.json({ deletedId: id, softDeleted: true });
  } catch (err) {
    console.error('Soft delete category error:', err);
    res.status(500).json({ error: 'ক্যাটাগরি মোছা যায়নি।' });
  }
});

// ----- SUBCATEGORIES CRUD -----
masterCatalogRouter.post('/admin/subcategories', requireAuth, requireSuperAdmin, async (req: AuthRequest, res) => {
  try {
    const b = req.body || {};
    const categoryId = Number(b.categoryId);
    const nameBn = String(b.nameBn || '').trim().slice(0, 120);
    if (!Number.isInteger(categoryId) || categoryId <= 0 || !nameBn) {
      res.status(400).json({ error: 'মূল ক্যাটাগরি এবং সাবক্যাটাগরির বাংলা নাম বাধ্যতামূলক।' });
      return;
    }
    const [parent] = await db
      .select({ id: masterCategories.id, nameBn: masterCategories.nameBn })
      .from(masterCategories)
      .where(and(eq(masterCategories.id, categoryId), isNull(masterCategories.deletedAt)))
      .limit(1);
    if (!parent) {
      res.status(404).json({ error: 'মূল ক্যাটাগরি পাওয়া যায়নি।' });
      return;
    }

    const baseSlug = makeSlug(String(b.slug || b.nameEn || nameBn), 'sub');
    const [dup] = await db
      .select({ id: masterSubcategories.id })
      .from(masterSubcategories)
      .where(eq(masterSubcategories.slug, baseSlug))
      .limit(1);
    const slug = dup ? `${baseSlug}-${crypto.randomBytes(2).toString('hex')}` : baseSlug;
    const visibility = VALID_VISIBILITIES.has(String(b.visibility)) ? String(b.visibility) : 'published';

    const [created] = await db
      .insert(masterSubcategories)
      .values({
        tenantId: 1,
        categoryId,
        nameBn,
        nameEn: String(b.nameEn || '').trim().slice(0, 120),
        slug,
        description: String(b.description || '').trim().slice(0, 800),
        iconUrl: safeUrl(b.iconUrl),
        iconKey: String(b.iconKey || 'FolderOpen').trim().slice(0, 40),
        bannerUrl: safeUrl(b.bannerUrl),
        seoTitle: String(b.seoTitle || '').trim().slice(0, 160),
        seoDescription: String(b.seoDescription || '').trim().slice(0, 320),
        displayOrder: Math.max(0, Math.round(Number(b.displayOrder) || 1)),
        isFeatured: Boolean(b.isFeatured),
        isActive: b.isActive !== false,
        visibility,
        createdByUid: req.user!.uid,
      })
      .returning();

    await logPlatformAudit({
      actorUid: req.user!.uid,
      actorEmail: req.user!.email || '',
      actorRole: 'super_admin',
      tenantId: 1,
      eventType: 'subcategory.created',
      resourceType: 'master_subcategory',
      resourceId: String(created.id),
      summary: `নতুন সাবক্যাটাগরি তৈরি: ${created.nameBn} (${parent.nameBn})`,
    });

    res.status(201).json({ subcategory: { ...created, serviceCount: 0 } });
  } catch (err) {
    console.error('Create subcategory error:', err);
    res.status(500).json({ error: 'সাবক্যাটাগরি তৈরি করা যায়নি।' });
  }
});

masterCatalogRouter.put('/admin/subcategories/:id', requireAuth, requireSuperAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'অবৈধ সাবক্যাটাগরি আইডি।' });
      return;
    }
    const [existing] = await db.select().from(masterSubcategories).where(eq(masterSubcategories.id, id)).limit(1);
    if (!existing) {
      res.status(404).json({ error: 'সাবক্যাটাগরি পাওয়া যায়নি।' });
      return;
    }
    const b = req.body || {};
    const patch: Record<string, unknown> = { updatedAt: new Date() };
    if (b.categoryId !== undefined && Number.isInteger(Number(b.categoryId))) {
      patch.categoryId = Number(b.categoryId);
    }
    if (b.nameBn !== undefined) {
      const v = String(b.nameBn).trim().slice(0, 120);
      if (!v) {
        res.status(400).json({ error: 'বাংলা নাম খালি রাখা যাবে না।' });
        return;
      }
      patch.nameBn = v;
    }
    if (b.nameEn !== undefined) patch.nameEn = String(b.nameEn).trim().slice(0, 120);
    if (b.description !== undefined) patch.description = String(b.description).trim().slice(0, 800);
    if (b.iconUrl !== undefined) patch.iconUrl = safeUrl(b.iconUrl);
    if (b.iconKey !== undefined) patch.iconKey = String(b.iconKey).trim().slice(0, 40) || 'FolderOpen';
    if (b.bannerUrl !== undefined) patch.bannerUrl = safeUrl(b.bannerUrl);
    if (b.seoTitle !== undefined) patch.seoTitle = String(b.seoTitle).trim().slice(0, 160);
    if (b.seoDescription !== undefined) patch.seoDescription = String(b.seoDescription).trim().slice(0, 320);
    if (b.displayOrder !== undefined) patch.displayOrder = Math.max(0, Math.round(Number(b.displayOrder) || 0));
    if (typeof b.isFeatured === 'boolean') patch.isFeatured = b.isFeatured;
    if (typeof b.isActive === 'boolean') patch.isActive = b.isActive;
    if (b.visibility !== undefined && VALID_VISIBILITIES.has(String(b.visibility))) {
      patch.visibility = String(b.visibility);
    }

    const [updated] = await db
      .update(masterSubcategories)
      .set(patch)
      .where(eq(masterSubcategories.id, id))
      .returning();

    await logPlatformAudit({
      actorUid: req.user!.uid,
      actorEmail: req.user!.email || '',
      actorRole: 'super_admin',
      tenantId: 1,
      eventType: 'subcategory.updated',
      resourceType: 'master_subcategory',
      resourceId: String(id),
      summary: `সাবক্যাটাগরি আপডেট: ${updated.nameBn}`,
    });

    res.json({ subcategory: updated });
  } catch (err) {
    console.error('Update subcategory error:', err);
    res.status(500).json({ error: 'সাবক্যাটাগরি আপডেট করা যায়নি।' });
  }
});

masterCatalogRouter.delete('/admin/subcategories/:id', requireAuth, requireSuperAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'অবৈধ সাবক্যাটাগরি আইডি।' });
      return;
    }
    const [updated] = await db
      .update(masterSubcategories)
      .set({ deletedAt: new Date(), deletedByUid: req.user!.uid, isActive: false, updatedAt: new Date() })
      .where(eq(masterSubcategories.id, id))
      .returning();
    if (!updated) {
      res.status(404).json({ error: 'সাবক্যাটাগরি পাওয়া যায়নি।' });
      return;
    }
    await logPlatformAudit({
      actorUid: req.user!.uid,
      actorEmail: req.user!.email || '',
      actorRole: 'super_admin',
      tenantId: 1,
      eventType: 'subcategory.soft_deleted',
      resourceType: 'master_subcategory',
      resourceId: String(id),
      summary: `সাবক্যাটাগরি রিসাইকেল বিনে পাঠানো হয়েছে: ${updated.nameBn}`,
    });
    res.json({ deletedId: id, softDeleted: true });
  } catch (err) {
    console.error('Soft delete subcategory error:', err);
    res.status(500).json({ error: 'সাবক্যাটাগরি মোছা যায়নি।' });
  }
});

// ----- MASTER SERVICES CRUD -----
masterCatalogRouter.get('/admin/services', requireAuth, requireSuperAdmin, async (req, res) => {
  try {
    await ensureMasterCatalogSeed();
    const search = String(req.query.search || '').trim();
    const status = String(req.query.status || '').trim();
    const categoryId = Number(req.query.categoryId) || 0;
    const subcategoryId = Number(req.query.subcategoryId) || 0;
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 25));

    const conds = [isNull(masterServices.deletedAt)];
    if (status && VALID_SERVICE_STATUSES.has(status)) {
      conds.push(eq(masterServices.status, status));
    }
    if (search) {
      conds.push(
        or(
          ilike(masterServices.nameBn, `%${search}%`),
          ilike(masterServices.nameEn, `%${search}%`),
          ilike(masterServices.serviceCode, `%${search}%`),
          ilike(masterServices.searchKeywords, `%${search}%`),
        )!,
      );
    }
    if (categoryId > 0) {
      const mapped = await db
        .select({ serviceId: serviceCategoryMappings.serviceId })
        .from(serviceCategoryMappings)
        .where(eq(serviceCategoryMappings.categoryId, categoryId));
      const ids = Array.from(new Set(mapped.map((m) => m.serviceId)));
      conds.push(
        ids.length > 0
          ? or(eq(masterServices.primaryCategoryId, categoryId), inArray(masterServices.id, ids))!
          : eq(masterServices.primaryCategoryId, categoryId),
      );
    }
    if (subcategoryId > 0) {
      const mapped = await db
        .select({ serviceId: serviceCategoryMappings.serviceId })
        .from(serviceCategoryMappings)
        .where(eq(serviceCategoryMappings.subcategoryId, subcategoryId));
      const ids = Array.from(new Set(mapped.map((m) => m.serviceId)));
      conds.push(
        ids.length > 0
          ? or(eq(masterServices.primarySubcategoryId, subcategoryId), inArray(masterServices.id, ids))!
          : eq(masterServices.primarySubcategoryId, subcategoryId),
      );
    }

    const whereClause = and(...conds);
    const [{ total }] = await db
      .select({ total: sql<number>`count(*)::int` })
      .from(masterServices)
      .where(whereClause);

    const rows = await db
      .select()
      .from(masterServices)
      .where(whereClause)
      .orderBy(asc(masterServices.displayOrder), desc(masterServices.id))
      .limit(limit)
      .offset((page - 1) * limit);

    const serviceIds = rows.map((r) => r.id);
    const [faqCounts, mappings] =
      serviceIds.length > 0
        ? await Promise.all([
            db
              .select({
                serviceId: serviceFaqs.serviceId,
                count: sql<number>`count(*)::int`,
              })
              .from(serviceFaqs)
              .where(inArray(serviceFaqs.serviceId, serviceIds))
              .groupBy(serviceFaqs.serviceId),
            db
              .select()
              .from(serviceCategoryMappings)
              .where(inArray(serviceCategoryMappings.serviceId, serviceIds)),
          ])
        : [[], []];

    const faqMap = new Map(faqCounts.map((f) => [f.serviceId, Number(f.count)]));
    const mapByService = new Map<number, Array<{ categoryId: number; subcategoryId: number | null; isPrimary: boolean }>>();
    for (const m of mappings) {
      if (!mapByService.has(m.serviceId)) mapByService.set(m.serviceId, []);
      mapByService.get(m.serviceId)!.push({
        categoryId: m.categoryId,
        subcategoryId: m.subcategoryId,
        isPrimary: m.isPrimary,
      });
    }

    res.json({
      services: rows.map((s) => ({
        ...s,
        faqCount: faqMap.get(s.id) ?? 0,
        categoryMappings: mapByService.get(s.id) ?? [],
      })),
      total: Number(total || 0),
      page,
      limit,
    });
  } catch (err) {
    console.error('Admin services list error:', err);
    res.status(500).json({ error: 'সার্ভিস তালিকা লোড করা যায়নি।' });
  }
});

masterCatalogRouter.get('/admin/services/:id', requireAuth, requireSuperAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'অবৈধ সার্ভিস আইডি।' });
      return;
    }
    const [svc] = await db.select().from(masterServices).where(eq(masterServices.id, id)).limit(1);
    if (!svc) {
      res.status(404).json({ error: 'সার্ভিস পাওয়া যায়নি।' });
      return;
    }
    const [faqs, mappings] = await Promise.all([
      db
        .select()
        .from(serviceFaqs)
        .where(eq(serviceFaqs.serviceId, id))
        .orderBy(asc(serviceFaqs.displayOrder), asc(serviceFaqs.id)),
      db.select().from(serviceCategoryMappings).where(eq(serviceCategoryMappings.serviceId, id)),
    ]);
    res.json({ service: svc, faqs, mappings });
  } catch (err) {
    console.error('Admin service details error:', err);
    res.status(500).json({ error: 'সার্ভিসের তথ্য লোড করা যায়নি।' });
  }
});

async function saveCategoryMappings(
  serviceId: number,
  primaryCategoryId: number | null,
  primarySubcategoryId: number | null,
  extraMappings: unknown,
) {
  await db.delete(serviceCategoryMappings).where(eq(serviceCategoryMappings.serviceId, serviceId));
  const seen = new Set<string>();
  const rows: Array<{
    serviceId: number;
    categoryId: number;
    subcategoryId: number | null;
    isPrimary: boolean;
  }> = [];

  if (primaryCategoryId && primaryCategoryId > 0) {
    const key = `${primaryCategoryId}:${primarySubcategoryId || 0}`;
    seen.add(key);
    rows.push({
      serviceId,
      categoryId: primaryCategoryId,
      subcategoryId: primarySubcategoryId || null,
      isPrimary: true,
    });
  }

  if (Array.isArray(extraMappings)) {
    for (const m of extraMappings) {
      if (!m || typeof m !== 'object') continue;
      const o = m as { categoryId?: unknown; subcategoryId?: unknown };
      const cId = Number(o.categoryId);
      const sId = o.subcategoryId ? Number(o.subcategoryId) : null;
      if (!Number.isInteger(cId) || cId <= 0) continue;
      const key = `${cId}:${sId || 0}`;
      if (seen.has(key)) continue;
      seen.add(key);
      rows.push({ serviceId, categoryId: cId, subcategoryId: sId && sId > 0 ? sId : null, isPrimary: false });
      if (rows.length >= 20) break;
    }
  }

  if (rows.length > 0) {
    await db.insert(serviceCategoryMappings).values(rows).onConflictDoNothing();
  }
}

masterCatalogRouter.post('/admin/services', requireAuth, requireSuperAdmin, async (req: AuthRequest, res) => {
  try {
    const b = req.body || {};
    const nameBn = String(b.nameBn || '').trim().slice(0, 180);
    if (!nameBn) {
      res.status(400).json({ error: 'সার্ভিসের বাংলা নাম বাধ্যতামূলক।' });
      return;
    }

    const fullTextToCheck = `${nameBn} ${b.shortDescription || ''} ${b.fullDescription || ''} ${b.customerBenefits || ''}`;
    const riskyWarning = detectRiskyClaims(fullTextToCheck);
    if (riskyWarning) {
      res.status(400).json({ error: riskyWarning });
      return;
    }

    const serviceCode = await generateUniqueServiceCode();
    const baseSlug = makeSlug(String(b.slug || b.nameEn || nameBn), 'service');
    const [dup] = await db
      .select({ id: masterServices.id })
      .from(masterServices)
      .where(eq(masterServices.slug, baseSlug))
      .limit(1);
    const slug = dup ? `${baseSlug}-${crypto.randomBytes(2).toString('hex')}` : baseSlug;

    const primaryCategoryId = b.primaryCategoryId ? Number(b.primaryCategoryId) : null;
    const primarySubcategoryId = b.primarySubcategoryId ? Number(b.primarySubcategoryId) : null;
    const galleryImages = Array.isArray(b.galleryImages)
      ? b.galleryImages.map((u: unknown) => safeUrl(u)).filter(Boolean).slice(0, 8)
      : [];
    const tags = Array.isArray(b.tags)
      ? b.tags.map((t: unknown) => String(t || '').trim().slice(0, 40)).filter(Boolean).slice(0, 20)
      : String(b.tags || '')
          .split(',')
          .map((t) => t.trim().slice(0, 40))
          .filter(Boolean)
          .slice(0, 20);
    const status = VALID_SERVICE_STATUSES.has(String(b.status)) ? String(b.status) : 'draft';

    const [created] = await db
      .insert(masterServices)
      .values({
        tenantId: 1,
        serviceCode,
        slug,
        primaryCategoryId: primaryCategoryId && primaryCategoryId > 0 ? primaryCategoryId : null,
        primarySubcategoryId: primarySubcategoryId && primarySubcategoryId > 0 ? primarySubcategoryId : null,
        nameBn,
        nameEn: String(b.nameEn || '').trim().slice(0, 180),
        shortDescription: String(b.shortDescription || '').trim().slice(0, 500),
        fullDescription: String(b.fullDescription || '').trim().slice(0, 6000),
        servicePurpose: String(b.servicePurpose || '').trim().slice(0, 1000),
        customerBenefits: String(b.customerBenefits || '').trim().slice(0, 2000),
        whoCanUse: String(b.whoCanUse || '').trim().slice(0, 1000),
        howItWorks: String(b.howItWorks || '').trim().slice(0, 2000),
        providerInfo: String(b.providerInfo || '').trim().slice(0, 600),
        providerPhone: String(b.providerPhone || '').trim().slice(0, 30),
        providerWhatsapp: String(b.providerWhatsapp || '').replace(/\D/g, '').slice(0, 20),
        serviceLocation: String(b.serviceLocation || '').trim().slice(0, 300),
        serviceAvailability: String(b.serviceAvailability || '').trim().slice(0, 200),
        searchKeywords: String(b.searchKeywords || '').trim().slice(0, 500),
        tags,
        minPrice: toNumericOrNull(b.minPrice),
        maxPrice: toNumericOrNull(b.maxPrice),
        fixedPrice: toNumericOrNull(b.fixedPrice),
        serviceCharge: toNumericOrNull(b.serviceCharge) ?? '0',
        platformCommission: toNumericOrNull(b.platformCommission) ?? '0',
        discountAmount: toNumericOrNull(b.discountAmount) ?? '0',
        promotionalPrice: toNumericOrNull(b.promotionalPrice),
        isFreeService: Boolean(b.isFreeService),
        isCustomQuotation: Boolean(b.isCustomQuotation),
        priceVisible: b.priceVisible !== false,
        vatTaxInfo: String(b.vatTaxInfo || '').trim().slice(0, 200),
        additionalCharges: String(b.additionalCharges || '').trim().slice(0, 400),
        coverImageUrl: safeUrl(b.coverImageUrl),
        galleryImages,
        videoUploadUrl: safeUrl(b.videoUploadUrl),
        youtubeVideoUrl: safeUrl(b.youtubeVideoUrl),
        audioUploadUrl: safeUrl(b.audioUploadUrl),
        audioExternalUrl: safeUrl(b.audioExternalUrl),
        pdfInfoSheetUrl: safeUrl(b.pdfInfoSheetUrl),
        downloadableDocs: sanitizeDocs(b.downloadableDocs),
        instructionsJson: sanitizeInstructions(b.instructionsJson),
        interactionsJson: sanitizeInteractions(b.interactionsJson),
        status,
        isActive: b.isActive !== false,
        isFeatured: Boolean(b.isFeatured),
        displayOrder: Math.max(0, Math.round(Number(b.displayOrder) || 1)),
        termsAndConditions: String(b.termsAndConditions || '').trim().slice(0, 4000),
        aiSyncEnabled: b.aiSyncEnabled !== false,
        aiKnowledgeSummary: String(b.aiKnowledgeSummary || '').trim().slice(0, 2000),
        assignedStaffUid: String(b.assignedStaffUid || '').trim().slice(0, 100),
        createdByUid: req.user!.uid,
      })
      .returning();

    await saveCategoryMappings(
      created.id,
      created.primaryCategoryId,
      created.primarySubcategoryId,
      b.categoryMappings,
    );
    await syncServiceToKnowledgeBase(created.id);

    await logPlatformAudit({
      actorUid: req.user!.uid,
      actorEmail: req.user!.email || '',
      actorRole: 'super_admin',
      tenantId: 1,
      eventType: 'service.created',
      resourceType: 'master_service',
      resourceId: String(created.id),
      summary: `নতুন সার্ভিস তৈরি: ${created.nameBn} (${created.serviceCode}) [${created.status}]`,
    });

    res.status(201).json({ service: created });
  } catch (err) {
    console.error('Create service error:', err);
    res.status(500).json({ error: 'সার্ভিস তৈরি করা যায়নি।' });
  }
});

masterCatalogRouter.put('/admin/services/:id', requireAuth, requireSuperAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'অবৈধ সার্ভিস আইডি।' });
      return;
    }
    const [existing] = await db.select().from(masterServices).where(eq(masterServices.id, id)).limit(1);
    if (!existing) {
      res.status(404).json({ error: 'সার্ভিস পাওয়া যায়নি।' });
      return;
    }

    const b = req.body || {};
    const combinedCheck = `${b.nameBn ?? existing.nameBn} ${b.shortDescription ?? ''} ${b.fullDescription ?? ''} ${b.customerBenefits ?? ''}`;
    const riskyWarning = detectRiskyClaims(combinedCheck);
    if (riskyWarning) {
      res.status(400).json({ error: riskyWarning });
      return;
    }

    const patch: Record<string, unknown> = { updatedAt: new Date() };
    if (b.nameBn !== undefined) {
      const v = String(b.nameBn).trim().slice(0, 180);
      if (!v) {
        res.status(400).json({ error: 'সার্ভিসের বাংলা নাম খালি রাখা যাবে না।' });
        return;
      }
      patch.nameBn = v;
    }
    if (b.nameEn !== undefined) patch.nameEn = String(b.nameEn).trim().slice(0, 180);
    if (b.primaryCategoryId !== undefined) {
      const v = Number(b.primaryCategoryId);
      patch.primaryCategoryId = Number.isInteger(v) && v > 0 ? v : null;
    }
    if (b.primarySubcategoryId !== undefined) {
      const v = Number(b.primarySubcategoryId);
      patch.primarySubcategoryId = Number.isInteger(v) && v > 0 ? v : null;
    }
    if (b.shortDescription !== undefined) patch.shortDescription = String(b.shortDescription).trim().slice(0, 500);
    if (b.fullDescription !== undefined) patch.fullDescription = String(b.fullDescription).trim().slice(0, 6000);
    if (b.servicePurpose !== undefined) patch.servicePurpose = String(b.servicePurpose).trim().slice(0, 1000);
    if (b.customerBenefits !== undefined) patch.customerBenefits = String(b.customerBenefits).trim().slice(0, 2000);
    if (b.whoCanUse !== undefined) patch.whoCanUse = String(b.whoCanUse).trim().slice(0, 1000);
    if (b.howItWorks !== undefined) patch.howItWorks = String(b.howItWorks).trim().slice(0, 2000);
    if (b.providerInfo !== undefined) patch.providerInfo = String(b.providerInfo).trim().slice(0, 600);
    if (b.providerPhone !== undefined) patch.providerPhone = String(b.providerPhone).trim().slice(0, 30);
    if (b.providerWhatsapp !== undefined) patch.providerWhatsapp = String(b.providerWhatsapp).replace(/\D/g, '').slice(0, 20);
    if (b.serviceLocation !== undefined) patch.serviceLocation = String(b.serviceLocation).trim().slice(0, 300);
    if (b.serviceAvailability !== undefined) patch.serviceAvailability = String(b.serviceAvailability).trim().slice(0, 200);
    if (b.searchKeywords !== undefined) patch.searchKeywords = String(b.searchKeywords).trim().slice(0, 500);
    if (b.tags !== undefined) {
      patch.tags = Array.isArray(b.tags)
        ? b.tags.map((t: unknown) => String(t || '').trim().slice(0, 40)).filter(Boolean).slice(0, 20)
        : String(b.tags)
            .split(',')
            .map((t) => t.trim().slice(0, 40))
            .filter(Boolean)
            .slice(0, 20);
    }

    if (b.minPrice !== undefined) patch.minPrice = toNumericOrNull(b.minPrice);
    if (b.maxPrice !== undefined) patch.maxPrice = toNumericOrNull(b.maxPrice);
    if (b.fixedPrice !== undefined) patch.fixedPrice = toNumericOrNull(b.fixedPrice);
    if (b.serviceCharge !== undefined) patch.serviceCharge = toNumericOrNull(b.serviceCharge) ?? '0';
    if (b.platformCommission !== undefined) patch.platformCommission = toNumericOrNull(b.platformCommission) ?? '0';
    if (b.discountAmount !== undefined) patch.discountAmount = toNumericOrNull(b.discountAmount) ?? '0';
    if (b.promotionalPrice !== undefined) patch.promotionalPrice = toNumericOrNull(b.promotionalPrice);
    if (typeof b.isFreeService === 'boolean') patch.isFreeService = b.isFreeService;
    if (typeof b.isCustomQuotation === 'boolean') patch.isCustomQuotation = b.isCustomQuotation;
    if (typeof b.priceVisible === 'boolean') patch.priceVisible = b.priceVisible;
    if (b.vatTaxInfo !== undefined) patch.vatTaxInfo = String(b.vatTaxInfo).trim().slice(0, 200);
    if (b.additionalCharges !== undefined) patch.additionalCharges = String(b.additionalCharges).trim().slice(0, 400);

    if (b.coverImageUrl !== undefined) patch.coverImageUrl = safeUrl(b.coverImageUrl);
    if (b.galleryImages !== undefined && Array.isArray(b.galleryImages)) {
      patch.galleryImages = b.galleryImages.map((u: unknown) => safeUrl(u)).filter(Boolean).slice(0, 8);
    }
    if (b.videoUploadUrl !== undefined) patch.videoUploadUrl = safeUrl(b.videoUploadUrl);
    if (b.youtubeVideoUrl !== undefined) patch.youtubeVideoUrl = safeUrl(b.youtubeVideoUrl);
    if (b.audioUploadUrl !== undefined) patch.audioUploadUrl = safeUrl(b.audioUploadUrl);
    if (b.audioExternalUrl !== undefined) patch.audioExternalUrl = safeUrl(b.audioExternalUrl);
    if (b.pdfInfoSheetUrl !== undefined) patch.pdfInfoSheetUrl = safeUrl(b.pdfInfoSheetUrl);
    if (b.downloadableDocs !== undefined) patch.downloadableDocs = sanitizeDocs(b.downloadableDocs);

    if (b.instructionsJson !== undefined) patch.instructionsJson = sanitizeInstructions(b.instructionsJson);
    if (b.interactionsJson !== undefined) patch.interactionsJson = sanitizeInteractions(b.interactionsJson);

    if (b.status !== undefined && VALID_SERVICE_STATUSES.has(String(b.status))) patch.status = String(b.status);
    if (typeof b.isActive === 'boolean') patch.isActive = b.isActive;
    if (typeof b.isFeatured === 'boolean') patch.isFeatured = b.isFeatured;
    if (b.displayOrder !== undefined) patch.displayOrder = Math.max(0, Math.round(Number(b.displayOrder) || 0));
    if (b.termsAndConditions !== undefined) patch.termsAndConditions = String(b.termsAndConditions).trim().slice(0, 4000);
    if (typeof b.aiSyncEnabled === 'boolean') patch.aiSyncEnabled = b.aiSyncEnabled;
    if (b.aiKnowledgeSummary !== undefined) patch.aiKnowledgeSummary = String(b.aiKnowledgeSummary).trim().slice(0, 2000);
    if (b.assignedStaffUid !== undefined) patch.assignedStaffUid = String(b.assignedStaffUid).trim().slice(0, 100);

    const [updated] = await db.update(masterServices).set(patch).where(eq(masterServices.id, id)).returning();

    if (
      b.categoryMappings !== undefined ||
      b.primaryCategoryId !== undefined ||
      b.primarySubcategoryId !== undefined
    ) {
      await saveCategoryMappings(
        updated.id,
        updated.primaryCategoryId,
        updated.primarySubcategoryId,
        b.categoryMappings,
      );
    }

    await syncServiceToKnowledgeBase(updated.id);

    await logPlatformAudit({
      actorUid: req.user!.uid,
      actorEmail: req.user!.email || '',
      actorRole: 'super_admin',
      tenantId: 1,
      eventType: 'service.updated',
      resourceType: 'master_service',
      resourceId: String(id),
      summary: `সার্ভিস আপডেট: ${updated.nameBn} (${updated.serviceCode}) [${updated.status}]`,
    });

    res.json({ service: updated });
  } catch (err) {
    console.error('Update service error:', err);
    res.status(500).json({ error: 'সার্ভিস আপডেট করা যায়নি।' });
  }
});

masterCatalogRouter.delete('/admin/services/:id', requireAuth, requireSuperAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'অবৈধ সার্ভিস আইডি।' });
      return;
    }
    const [updated] = await db
      .update(masterServices)
      .set({ deletedAt: new Date(), deletedByUid: req.user!.uid, isActive: false, status: 'inactive', updatedAt: new Date() })
      .where(eq(masterServices.id, id))
      .returning();
    if (!updated) {
      res.status(404).json({ error: 'সার্ভিস পাওয়া যায়নি।' });
      return;
    }
    await syncServiceToKnowledgeBase(id);
    await logPlatformAudit({
      actorUid: req.user!.uid,
      actorEmail: req.user!.email || '',
      actorRole: 'super_admin',
      tenantId: 1,
      eventType: 'service.soft_deleted',
      resourceType: 'master_service',
      resourceId: String(id),
      summary: `সার্ভিস রিসাইকেল বিনে পাঠানো হয়েছে (৩০ দিন রিকভারি): ${updated.nameBn} (${updated.serviceCode})`,
    });
    res.json({ deletedId: id, softDeleted: true });
  } catch (err) {
    console.error('Soft delete service error:', err);
    res.status(500).json({ error: 'সার্ভিস মোছা যায়নি।' });
  }
});

// ----- SERVICE FAQs CRUD -----
masterCatalogRouter.post('/admin/services/:serviceId/faqs', requireAuth, requireSuperAdmin, async (req: AuthRequest, res) => {
  try {
    const serviceId = Number(req.params.serviceId);
    const b = req.body || {};
    const questionBn = String(b.questionBn || '').trim().slice(0, 400);
    const answerBn = String(b.answerBn || '').trim().slice(0, 2000);
    if (!Number.isInteger(serviceId) || serviceId <= 0 || !questionBn || !answerBn) {
      res.status(400).json({ error: 'প্রশ্ন ও উত্তর (বাংলা) বাধ্যতামূলক।' });
      return;
    }
    const [created] = await db
      .insert(serviceFaqs)
      .values({
        serviceId,
        questionBn,
        questionEn: String(b.questionEn || '').trim().slice(0, 400),
        answerBn,
        answerEn: String(b.answerEn || '').trim().slice(0, 2000),
        audioUrl: safeUrl(b.audioUrl),
        videoUrl: safeUrl(b.videoUrl),
        displayOrder: Math.max(0, Math.round(Number(b.displayOrder) || 1)),
        isActive: b.isActive !== false,
      })
      .returning();

    await syncServiceToKnowledgeBase(serviceId);
    res.status(201).json({ faq: created });
  } catch (err) {
    console.error('Create FAQ error:', err);
    res.status(500).json({ error: 'FAQ যোগ করা যায়নি।' });
  }
});

masterCatalogRouter.put('/admin/faqs/:id', requireAuth, requireSuperAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const b = req.body || {};
    const patch: Record<string, unknown> = { updatedAt: new Date() };
    if (b.questionBn !== undefined) patch.questionBn = String(b.questionBn).trim().slice(0, 400);
    if (b.questionEn !== undefined) patch.questionEn = String(b.questionEn).trim().slice(0, 400);
    if (b.answerBn !== undefined) patch.answerBn = String(b.answerBn).trim().slice(0, 2000);
    if (b.answerEn !== undefined) patch.answerEn = String(b.answerEn).trim().slice(0, 2000);
    if (b.audioUrl !== undefined) patch.audioUrl = safeUrl(b.audioUrl);
    if (b.videoUrl !== undefined) patch.videoUrl = safeUrl(b.videoUrl);
    if (b.displayOrder !== undefined) patch.displayOrder = Math.max(0, Math.round(Number(b.displayOrder) || 0));
    if (typeof b.isActive === 'boolean') patch.isActive = b.isActive;

    const [updated] = await db.update(serviceFaqs).set(patch).where(eq(serviceFaqs.id, id)).returning();
    if (!updated) {
      res.status(404).json({ error: 'FAQ পাওয়া যায়নি।' });
      return;
    }
    await syncServiceToKnowledgeBase(updated.serviceId);
    res.json({ faq: updated });
  } catch (err) {
    console.error('Update FAQ error:', err);
    res.status(500).json({ error: 'FAQ আপডেট করা যায়নি।' });
  }
});

masterCatalogRouter.delete('/admin/faqs/:id', requireAuth, requireSuperAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const [deleted] = await db.delete(serviceFaqs).where(eq(serviceFaqs.id, id)).returning();
    if (!deleted) {
      res.status(404).json({ error: 'FAQ পাওয়া যায়নি।' });
      return;
    }
    await syncServiceToKnowledgeBase(deleted.serviceId);
    res.json({ deletedId: id });
  } catch (err) {
    console.error('Delete FAQ error:', err);
    res.status(500).json({ error: 'FAQ মোছা যায়নি।' });
  }
});

// ----- SERVICE APPLICATIONS MANAGEMENT -----
masterCatalogRouter.get('/admin/applications', requireAuth, requireSuperAdmin, async (req, res) => {
  try {
    const status = String(req.query.status || '').trim();
    const search = String(req.query.search || '').trim();
    const conds = [isNull(serviceApplications.deletedAt)];
    if (status && VALID_APP_STATUSES.has(status)) {
      conds.push(eq(serviceApplications.status, status));
    }
    if (search) {
      conds.push(
        or(
          ilike(serviceApplications.applicationCode, `%${search}%`),
          ilike(serviceApplications.customerName, `%${search}%`),
          ilike(serviceApplications.customerPhone, `%${search}%`),
          ilike(serviceApplications.serviceNameSnapshot, `%${search}%`),
        )!,
      );
    }
    const rows = await db
      .select()
      .from(serviceApplications)
      .where(and(...conds))
      .orderBy(desc(serviceApplications.createdAt))
      .limit(200);
    res.json({ applications: rows });
  } catch (err) {
    console.error('Admin applications list error:', err);
    res.status(500).json({ error: 'আবেদন তালিকা লোড করা যায়নি।' });
  }
});

masterCatalogRouter.put('/admin/applications/:id', requireAuth, requireSuperAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const [existing] = await db.select().from(serviceApplications).where(eq(serviceApplications.id, id)).limit(1);
    if (!existing) {
      res.status(404).json({ error: 'আবেদন পাওয়া যায়নি।' });
      return;
    }
    const b = req.body || {};
    const nextStatus = b.status && VALID_APP_STATUSES.has(String(b.status)) ? String(b.status) : existing.status;
    const noteText = String(b.historyNote || b.adminNotes || '').trim().slice(0, 500);
    const nextHistory = [
      ...(existing.historyJson || []),
      ...(nextStatus !== existing.status || b.historyNote
        ? [
            {
              at: new Date().toISOString(),
              status: nextStatus,
              actor: req.user!.email || 'super_admin',
              note: noteText || `অবস্থা পরিবর্তন: ${existing.status} → ${nextStatus}`,
            },
          ]
        : []),
    ];

    const [updated] = await db
      .update(serviceApplications)
      .set({
        status: nextStatus,
        assignedStaffUid: b.assignedStaffUid !== undefined ? String(b.assignedStaffUid).slice(0, 100) : existing.assignedStaffUid,
        assignedStaffName: b.assignedStaffName !== undefined ? String(b.assignedStaffName).slice(0, 100) : existing.assignedStaffName,
        adminNotes: b.adminNotes !== undefined ? String(b.adminNotes).slice(0, 2000) : existing.adminNotes,
        customerNotification:
          b.customerNotification !== undefined
            ? String(b.customerNotification).slice(0, 1000)
            : existing.customerNotification,
        historyJson: nextHistory,
        updatedAt: new Date(),
      })
      .where(eq(serviceApplications.id, id))
      .returning();

    await logPlatformAudit({
      actorUid: req.user!.uid,
      actorEmail: req.user!.email || '',
      actorRole: 'super_admin',
      tenantId: 1,
      eventType: 'application.updated',
      resourceType: 'service_application',
      resourceId: String(id),
      summary: `আবেদন আপডেট: ${updated.applicationCode} → ${updated.status}`,
    });

    res.json({ application: updated });
  } catch (err) {
    console.error('Update application error:', err);
    res.status(500).json({ error: 'আবেদন আপডেট করা যায়নি।' });
  }
});

masterCatalogRouter.delete('/admin/applications/:id', requireAuth, requireSuperAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const [updated] = await db
      .update(serviceApplications)
      .set({ deletedAt: new Date(), deletedByUid: req.user!.uid, updatedAt: new Date() })
      .where(eq(serviceApplications.id, id))
      .returning();
    if (!updated) {
      res.status(404).json({ error: 'আবেদন পাওয়া যায়নি।' });
      return;
    }
    res.json({ deletedId: id, softDeleted: true });
  } catch (err) {
    console.error('Delete application error:', err);
    res.status(500).json({ error: 'আবেদন রিসাইকেল বিনে পাঠানো যায়নি।' });
  }
});

// ----- 30-DAY RECYCLE BIN (RESTORE & PERMANENT DELETE) -----
masterCatalogRouter.get('/admin/recycle-bin', requireAuth, requireSuperAdmin, async (_req, res) => {
  try {
    const [cats, subs, srvs, apps] = await Promise.all([
      db.select().from(masterCategories).where(isNotNull(masterCategories.deletedAt)).orderBy(desc(masterCategories.deletedAt)),
      db.select().from(masterSubcategories).where(isNotNull(masterSubcategories.deletedAt)).orderBy(desc(masterSubcategories.deletedAt)),
      db.select().from(masterServices).where(isNotNull(masterServices.deletedAt)).orderBy(desc(masterServices.deletedAt)),
      db.select().from(serviceApplications).where(isNotNull(serviceApplications.deletedAt)).orderBy(desc(serviceApplications.deletedAt)),
    ]);

    const items = [
      ...cats.map((c) => ({ entity: 'category', id: c.id, title: c.nameBn, subtitle: c.slug, deletedAt: c.deletedAt, deletedBy: c.deletedByUid })),
      ...subs.map((s) => ({ entity: 'subcategory', id: s.id, title: s.nameBn, subtitle: s.slug, deletedAt: s.deletedAt, deletedBy: s.deletedByUid })),
      ...srvs.map((s) => ({ entity: 'service', id: s.id, title: s.nameBn, subtitle: s.serviceCode, deletedAt: s.deletedAt, deletedBy: s.deletedByUid })),
      ...apps.map((a) => ({ entity: 'application', id: a.id, title: a.serviceNameSnapshot, subtitle: a.applicationCode, deletedAt: a.deletedAt, deletedBy: a.deletedByUid })),
    ].sort((a, b) => new Date(b.deletedAt!).getTime() - new Date(a.deletedAt!).getTime());

    res.json({ items });
  } catch (err) {
    console.error('Recycle bin fetch error:', err);
    res.status(500).json({ error: 'রিসাইকেল বিন লোড করা যায়নি।' });
  }
});

masterCatalogRouter.post('/admin/recycle-bin/restore', requireAuth, requireSuperAdmin, async (req: AuthRequest, res) => {
  try {
    const entity = String(req.body?.entity || '');
    const id = Number(req.body?.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'অবৈধ আইডি।' });
      return;
    }

    if (entity === 'category') {
      await db.update(masterCategories).set({ deletedAt: null, deletedByUid: '', isActive: true, updatedAt: new Date() }).where(eq(masterCategories.id, id));
    } else if (entity === 'subcategory') {
      await db.update(masterSubcategories).set({ deletedAt: null, deletedByUid: '', isActive: true, updatedAt: new Date() }).where(eq(masterSubcategories.id, id));
    } else if (entity === 'service') {
      await db.update(masterServices).set({ deletedAt: null, deletedByUid: '', isActive: true, updatedAt: new Date() }).where(eq(masterServices.id, id));
      await syncServiceToKnowledgeBase(id);
    } else if (entity === 'application') {
      await db.update(serviceApplications).set({ deletedAt: null, deletedByUid: '', updatedAt: new Date() }).where(eq(serviceApplications.id, id));
    } else {
      res.status(400).json({ error: 'অজানা ধরন।' });
      return;
    }

    await logPlatformAudit({
      actorUid: req.user!.uid,
      actorEmail: req.user!.email || '',
      actorRole: 'super_admin',
      tenantId: 1,
      eventType: `${entity}.restored`,
      resourceType: entity,
      resourceId: String(id),
      summary: `রিসাইকেল বিন থেকে পুনরুদ্ধার: ${entity} #${id}`,
    });

    res.json({ restored: true, entity, id });
  } catch (err) {
    console.error('Restore error:', err);
    res.status(500).json({ error: 'পুনরুদ্ধার করা যায়নি।' });
  }
});

masterCatalogRouter.post('/admin/recycle-bin/purge', requireAuth, requireSuperAdmin, async (req: AuthRequest, res) => {
  try {
    const entity = String(req.body?.entity || '');
    const id = Number(req.body?.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'অবৈধ আইডি।' });
      return;
    }

    if (entity === 'category') {
      await db.delete(masterCategories).where(and(eq(masterCategories.id, id), isNotNull(masterCategories.deletedAt)));
    } else if (entity === 'subcategory') {
      await db.delete(masterSubcategories).where(and(eq(masterSubcategories.id, id), isNotNull(masterSubcategories.deletedAt)));
    } else if (entity === 'service') {
      await db.delete(masterServices).where(and(eq(masterServices.id, id), isNotNull(masterServices.deletedAt)));
    } else if (entity === 'application') {
      await db.delete(serviceApplications).where(and(eq(serviceApplications.id, id), isNotNull(serviceApplications.deletedAt)));
    } else {
      res.status(400).json({ error: 'অজানা ধরন।' });
      return;
    }

    await logPlatformAudit({
      actorUid: req.user!.uid,
      actorEmail: req.user!.email || '',
      actorRole: 'super_admin',
      tenantId: 1,
      eventType: `${entity}.purged`,
      resourceType: entity,
      resourceId: String(id),
      summary: `স্থায়ীভাবে মুছে ফেলা হয়েছে: ${entity} #${id}`,
    });

    res.json({ purged: true, entity, id });
  } catch (err) {
    console.error('Purge error:', err);
    res.status(500).json({ error: 'স্থায়ীভাবে মোছা যায়নি।' });
  }
});

// ----- AUDIT LOGS VIEWER -----
masterCatalogRouter.get('/admin/audit-logs', requireAuth, requireSuperAdmin, async (req, res) => {
  try {
    const limit = Math.min(200, Math.max(10, Number(req.query.limit) || 100));
    const logs = await db
      .select()
      .from(platformAuditLogs)
      .orderBy(desc(platformAuditLogs.createdAt))
      .limit(limit);
    res.json({ logs });
  } catch (err) {
    console.error('Audit logs error:', err);
    res.status(500).json({ error: 'অডিট লগ লোড করা যায়নি।' });
  }
});
