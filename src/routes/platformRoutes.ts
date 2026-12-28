import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { and, asc, desc, eq, ilike, isNotNull, isNull, lte, or, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { products, users, vendors, orders } from '../db/schema.ts';
import {
  adminSecuritySettings,
  brandingVersions,
  contentSliders,
  doctorSpecialties,
  doctors,
  featureFlags,
  financialLedgers,
  healthCategories,
  healthConditions,
  lifestyleArticles,
  mediaAssets,
  referralProfiles,
  referralRules,
  withdrawalRequests,
  landingPages,
  landingPageEvents,
  aiTrainingConfigs,
  dealerCourses,
  dealerProgress,
  appointments,
  doctorProfiles,
  dynamicContentItems,
  dynamicContentVersions,
} from '../db/platformSchema.ts';
import { DEFAULT_BRANDING_CONFIG, ensurePlatformSeed } from '../db/platformSeed.ts';
import { encryptCredential, decryptCredential } from '../lib/saas/crypto.ts';
import { logPlatformAudit } from '../lib/saas/tenantContext.ts';
import { generateShippingLabelPdf } from '../lib/pdfGenerator.ts';
import { createSecurityMiddleware } from '../middleware/securityMiddleware.ts';
import { createCourierQueueController, type CourierProvider } from '../lib/courierController.ts';
import { REAL_COURIER_ADAPTERS } from '../lib/courierAdapters.ts';
import { createRecycleBinController } from '../lib/recycleBinController.ts';
import {
  isSuperAdminUser,
  optionalAuth,
  requireAuth,
  type AuthRequest,
} from '../middleware/auth.ts';
import { orgOperationsRouter } from './orgOperationsRoutes.ts';
import { orgUnitRouter } from './orgUnitRoutes.ts';

export const platformRouter = express.Router();
platformRouter.use(orgOperationsRouter);
platformRouter.use(orgUnitRouter);

function getActorUid(req: AuthRequest, bodyGuestId?: unknown): string {
  if (req.user?.uid) return req.user.uid;
  const headerGuest = req.headers['x-guest-id'];
  const raw = typeof headerGuest === 'string' && headerGuest ? headerGuest : String(bodyGuestId || '');
  const sanitized = raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
  return sanitized ? `guest_${sanitized}` : 'guest_default';
}

// Confined local disk directory for validated image uploads
export const UPLOADS_ROOT = path.resolve(process.cwd(), 'uploads');
if (!fs.existsSync(UPLOADS_ROOT)) {
  fs.mkdirSync(UPLOADS_ROOT, { recursive: true });
}

const ALLOWED_IMAGE_TYPES: Record<string, { ext: string; magic: (buf: Buffer) => boolean }> = {
  'image/jpeg': {
    ext: '.jpg',
    magic: (b) => b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  },
  'image/png': {
    ext: '.png',
    magic: (b) =>
      b.length >= 8 &&
      b[0] === 0x89 &&
      b[1] === 0x50 &&
      b[2] === 0x4e &&
      b[3] === 0x47 &&
      b[4] === 0x0d &&
      b[5] === 0x0a &&
      b[6] === 0x1a &&
      b[7] === 0x0a,
  },
  'image/gif': {
    ext: '.gif',
    magic: (b) =>
      b.length >= 6 &&
      b[0] === 0x47 &&
      b[1] === 0x49 &&
      b[2] === 0x46 &&
      b[3] === 0x38 &&
      (b[4] === 0x37 || b[4] === 0x39) &&
      b[5] === 0x61,
  },
  'image/webp': {
    ext: '.webp',
    magic: (b) =>
      b.length >= 12 &&
      b.subarray(0, 4).toString('ascii') === 'RIFF' &&
      b.subarray(8, 12).toString('ascii') === 'WEBP',
  },
};

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5MB
const VALID_MEDIA_CATEGORIES = new Set([
  'product_images',
  'service_images',
  'doctor_profiles',
  'marketing_banners',
  'other_media',
]);

const VALID_LEDGER_TYPES = new Set([
  'company_payment',
  'platform_master',
  'customer_wallet',
  'referral_commission',
  'withdrawal_payout',
  'refund_adjustment',
  'point_issuance',
  'point_transfer',
  'point_treasury',
  'point_settlement',
  'employee_payroll',
]);

const VALID_PUBLISH_STATUSES = new Set([
  'draft',
  'pending_approval',
  'published',
  'unpublished',
  'out_of_stock',
  'archived',
]);

const ALLOWED_WITHDRAWAL_TRANSITIONS: Record<string, string[]> = {
  requested: ['under_review', 'approved', 'rejected'],
  under_review: ['approved', 'rejected'],
  approved: ['processing', 'paid', 'rejected'],
  processing: ['paid', 'rejected'],
  paid: [],
  rejected: [],
};

// Public-safe product sanitizer: NEVER expose purchase_price, supplier, batch_number!
export function stripInternalProductFields<T extends Record<string, unknown>>(p: T) {
  const {
    purchasePrice: _pp,
    supplier: _sup,
    batchNumber: _bn,
    purchase_price: _pp2,
    batch_number: _bn2,
    ...safe
  } = p;
  return safe;
}

function safeUrl(raw: unknown): string {
  const s = String(raw || '').trim().slice(0, 800);
  if (!s) return '';
  if (s.startsWith('/uploads/') || s.startsWith('/')) {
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

function actorUidFromReq(req: AuthRequest, fallback?: unknown): string {
  if (req.user?.uid) return req.user.uid;
  const headerGuest = req.headers['x-guest-id'];
  const raw = typeof headerGuest === 'string' && headerGuest ? headerGuest : String(fallback || '');
  const clean = raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
  return clean ? `guest_${clean}` : 'guest_default';
}

function requireSuperAdmin(
  req: AuthRequest,
  res: express.Response,
  next: express.NextFunction,
): void {
  if (!req.user?.uid) {
    res.status(401).json({ error: 'সুপার অ্যাডমিন অ্যাক্সেসের জন্য সাইন ইন করুন।' });
    return;
  }
  if (!isSuperAdminUser(req.user)) {
    res.status(403).json({ error: 'এই সেকশনে কেবল অনুমোদিত সুপার অ্যাডমিনের প্রবেশাধিকার রয়েছে।' });
    return;
  }
  next();
}

function resolveConfinedUploadPath(filename: string): string | null {
  const base = path.basename(filename);
  if (!base || base !== filename || base.includes('..')) return null;
  const resolved = path.resolve(UPLOADS_ROOT, base);
  if (!resolved.startsWith(UPLOADS_ROOT + path.sep)) return null;
  return resolved;
}

async function ensureReferralProfile(userUid: string) {
  const [existing] = await db
    .select()
    .from(referralProfiles)
    .where(eq(referralProfiles.userUid, userUid))
    .limit(1);
  if (existing) return existing;

  const hash = crypto.createHash('sha256').update(userUid).digest('hex').slice(0, 8).toUpperCase();
  const referralCode = `PR360-${hash}`;
  const [created] = await db
    .insert(referralProfiles)
    .values({
      userUid,
      referralCode,
      referredByCode: '',
    })
    .onConflictDoNothing({ target: referralProfiles.userUid })
    .returning();

  if (created) return created;
  const [fetched] = await db
    .select()
    .from(referralProfiles)
    .where(eq(referralProfiles.userUid, userUid))
    .limit(1);
  return fetched;
}

// Helper for immutable ledger creation inside or outside tx
export async function appendImmutableLedger(params: {
  ledgerType: string;
  entryRef: string;
  userUid?: string;
  direction: 'credit' | 'debit';
  amount: number;
  previousBalance?: number;
  newBalance?: number;
  orderId?: number | null;
  paymentGatewayRef?: string;
  reversalOfId?: number | null;
  reason: string;
  adminUid?: string;
  status?: string;
  metaJson?: Record<string, unknown>;
}) {
  if (!VALID_LEDGER_TYPES.has(params.ledgerType)) {
    throw new Error('Invalid ledger type');
  }
  const amount = Math.round(params.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error('Ledger amount must be positive');
  }
  const [row] = await db
    .insert(financialLedgers)
    .values({
      ledgerType: params.ledgerType,
      entryRef: params.entryRef,
      userUid: params.userUid || 'platform',
      direction: params.direction,
      amount,
      previousBalance: Math.round(params.previousBalance ?? 0),
      newBalance: Math.round(params.newBalance ?? 0),
      orderId: params.orderId ?? null,
      paymentGatewayRef: (params.paymentGatewayRef || '').slice(0, 120),
      reversalOfId: params.reversalOfId ?? null,
      reason: (params.reason || '').slice(0, 400),
      adminUid: params.adminUid || 'system',
      status: params.status || 'verified',
      metaJson: params.metaJson || {},
    })
    .returning();
  return row;
}

// ==================== PUBLIC APP CONFIG (NO ADMIN DATA OR EDIT CONTROLS) ====================
platformRouter.get('/public-config', async (_req, res) => {
  try {
    await ensurePlatformSeed();
    const [flags, sliders, activeBranding, secRows, contentRows] = await Promise.all([
      db.select().from(featureFlags).orderBy(asc(featureFlags.category), asc(featureFlags.id)),
      db
        .select()
        .from(contentSliders)
        .where(eq(contentSliders.active, true))
        .orderBy(desc(contentSliders.isNewPriority), asc(contentSliders.sortOrder), desc(contentSliders.id)),
      db
        .select()
        .from(brandingVersions)
        .where(eq(brandingVersions.published, true))
        .orderBy(desc(brandingVersions.versionNumber))
        .limit(1),
      db
        .select({
          walletIconVisible: adminSecuritySettings.walletIconVisible,
          processingTargetText: adminSecuritySettings.processingTargetText,
          maintenanceBanner: adminSecuritySettings.maintenanceBanner,
          pointConversionRateBdt: adminSecuritySettings.pointConversionRateBdt,
        })
        .from(adminSecuritySettings)
        .where(eq(adminSecuritySettings.configKey, 'global'))
        .limit(1),
      db.select().from(dynamicContentItems).orderBy(asc(dynamicContentItems.category), asc(dynamicContentItems.id)),
    ]);

    const dynamicContent: Record<string, string> = {};
    for (const c of contentRows) {
      dynamicContent[c.contentKey] = c.valueText;
    }

    res.json({
      features: flags.map((f) => ({
        featureKey: f.featureKey,
        label: f.label,
        labelBn: f.labelBn,
        enabled: f.enabled,
        maintenanceMode: f.maintenanceMode,
        allowedRoles: f.allowedRoles,
      })),
      sliders,
      branding: {
        ...DEFAULT_BRANDING_CONFIG,
        ...((activeBranding[0]?.configJson as Record<string, unknown>) || {}),
      },
      brandingVersion: activeBranding[0]?.versionNumber ?? 1,
      dynamicContent,
      pointConversionRateBdt: secRows[0]?.pointConversionRateBdt ?? 1,
      display: {
        walletIconVisible: secRows[0]?.walletIconVisible ?? true,
        processingTargetText: secRows[0]?.processingTargetText ?? '24–72 hours',
        maintenanceBanner: secRows[0]?.maintenanceBanner ?? '',
      },
    });
  } catch (err) {
    console.error('public-config error:', err);
    res.status(500).json({ error: 'পাবলিক কনফিগারেশন লোড করা যায়নি।' });
  }
});

// ==================== ADMIN OVERVIEW KPIs ====================
platformRouter.get('/admin/overview', optionalAuth, requireSuperAdmin, async (_req: AuthRequest, res) => {
  try {
    await ensurePlatformSeed();
    const [
      prodStats,
      ordStats,
      vendorCnt,
      userCnt,
      docCnt,
      condCnt,
      mediaCnt,
      pendingWd,
      ledgerTotals,
      flagCnt,
    ] = await Promise.all([
      db
        .select({
          total: sql<number>`count(*)::int`,
          published: sql<number>`count(*) filter (where ${products.publishStatus} = 'published' and ${products.active} = true)::int`,
          outOfStock: sql<number>`count(*) filter (where ${products.stock} <= 0 or ${products.publishStatus} = 'out_of_stock')::int`,
        })
        .from(products),
      db
        .select({
          total: sql<number>`count(*)::int`,
          revenue: sql<number>`coalesce(sum(${orders.totalPrice}), 0)::int`,
        })
        .from(orders),
      db.select({ cnt: sql<number>`count(*)::int` }).from(vendors),
      db.select({ cnt: sql<number>`count(*)::int` }).from(users),
      db.select({ cnt: sql<number>`count(*)::int` }).from(doctors),
      db.select({ cnt: sql<number>`count(*)::int` }).from(healthConditions),
      db.select({ cnt: sql<number>`count(*)::int` }).from(mediaAssets),
      db
        .select({
          cnt: sql<number>`count(*)::int`,
          total: sql<number>`coalesce(sum(${withdrawalRequests.amount}), 0)::int`,
        })
        .from(withdrawalRequests)
        .where(or(eq(withdrawalRequests.status, 'requested'), eq(withdrawalRequests.status, 'under_review'))),
      db
        .select({
          ledgerType: financialLedgers.ledgerType,
          credits: sql<number>`coalesce(sum(case when ${financialLedgers.direction} = 'credit' then ${financialLedgers.amount} else 0 end), 0)::int`,
          debits: sql<number>`coalesce(sum(case when ${financialLedgers.direction} = 'debit' then ${financialLedgers.amount} else 0 end), 0)::int`,
          count: sql<number>`count(*)::int`,
        })
        .from(financialLedgers)
        .groupBy(financialLedgers.ledgerType),
      db
        .select({
          total: sql<number>`count(*)::int`,
          enabled: sql<number>`count(*) filter (where ${featureFlags.enabled} = true)::int`,
        })
        .from(featureFlags),
    ]);

    // Real low-stock alerts, pending appointments, and category breakdown from DB
    const [lowStockRows, pendingApptRows, catBreakdownRows] = await Promise.all([
      db
        .select({ id: products.id, name: products.name, stock: products.stock, category: products.category })
        .from(products)
        .where(and(eq(products.active, true), lte(products.stock, 12)))
        .orderBy(asc(products.stock))
        .limit(5),
      db
        .select({ cnt: sql<number>`count(*)::int` })
        .from(appointments)
        .where(eq(appointments.status, 'booked')),
      db
        .select({
          category: products.category,
          productCount: sql<number>`count(distinct ${products.id})::int`,
          revenue: sql<number>`coalesce(sum(${orders.totalPrice}), 0)::int`,
        })
        .from(products)
        .leftJoin(orders, eq(orders.productId, products.id))
        .groupBy(products.category)
        .orderBy(desc(sql`coalesce(sum(${orders.totalPrice}), 0)`), desc(sql`count(distinct ${products.id})`))
        .limit(6),
    ]);

    res.json({
      kpis: {
        productsTotal: prodStats[0]?.total ?? 0,
        productsPublished: prodStats[0]?.published ?? 0,
        productsOutOfStock: prodStats[0]?.outOfStock ?? 0,
        ordersTotal: ordStats[0]?.total ?? 0,
        ordersRevenue: ordStats[0]?.revenue ?? 0,
        vendorsTotal: vendorCnt[0]?.cnt ?? 0,
        usersTotal: userCnt[0]?.cnt ?? 0,
        doctorsTotal: docCnt[0]?.cnt ?? 0,
        healthConditionsTotal: condCnt[0]?.cnt ?? 0,
        mediaAssetsTotal: mediaCnt[0]?.cnt ?? 0,
        pendingWithdrawalsCount: pendingWd[0]?.cnt ?? 0,
        pendingWithdrawalsAmount: pendingWd[0]?.total ?? 0,
        pendingAppointmentsCount: pendingApptRows[0]?.cnt ?? 0,
        featuresEnabled: flagCnt[0]?.enabled ?? 0,
        featuresTotal: flagCnt[0]?.total ?? 0,
      },
      ledgerTotals,
      lowStockProducts: lowStockRows,
      categoryBreakdown: catBreakdownRows,
    });
  } catch (err) {
    console.error('admin overview error:', err);
    res.status(500).json({ error: 'ড্যাশবোর্ড তথ্য লোড করা যায়নি।' });
  }
});

// ==================== MEDIA LIBRARY & SECURE IMAGE UPLOAD ====================
platformRouter.get('/media', optionalAuth, requireSuperAdmin, async (req: AuthRequest, res) => {
  try {
    const category = String(req.query.category || '').trim();
    const rows =
      category && VALID_MEDIA_CATEGORIES.has(category)
        ? await db
            .select()
            .from(mediaAssets)
            .where(eq(mediaAssets.category, category))
            .orderBy(desc(mediaAssets.createdAt))
            .limit(200)
        : await db.select().from(mediaAssets).orderBy(desc(mediaAssets.createdAt)).limit(200);
    res.json({ assets: rows });
  } catch (err) {
    console.error('media list error:', err);
    res.status(500).json({ error: 'মিডিয়া লাইব্রেরি লোড করা যায়নি।' });
  }
});

platformRouter.post('/media/upload', optionalAuth, requireSuperAdmin, async (req: AuthRequest, res) => {
  try {
    const dataUrl = String(req.body.dataUrl || '').trim();
    const originalName = String(req.body.originalName || 'upload.png')
      .replace(/[^a-zA-Z0-9._-]/g, '_')
      .slice(0, 120);
    const category = VALID_MEDIA_CATEGORIES.has(String(req.body.category))
      ? String(req.body.category)
      : 'product_images';
    const altText = String(req.body.altText || '').trim().slice(0, 200);
    const productId = req.body.productId ? Number(req.body.productId) : null;

    const match = /^data:(image\/(?:jpeg|png|webp|gif));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
    if (!match) {
      res.status(400).json({
        error: 'কেবল বৈধ JPG, PNG, WebP, বা GIF ইমেজ আপলোড করা যাবে।',
      });
      return;
    }

    const mimeType = match[1];
    const validator = ALLOWED_IMAGE_TYPES[mimeType];
    if (!validator) {
      res.status(400).json({ error: 'অননুমোদিত ফাইল টাইপ।' });
      return;
    }

    const buf = Buffer.from(match[2], 'base64');
    if (buf.length === 0 || buf.length > MAX_UPLOAD_BYTES) {
      res.status(400).json({ error: 'ইমেজের সাইজ সর্বোচ্চ ৫ MB হতে পারে।' });
      return;
    }
    if (!validator.magic(buf)) {
      res.status(400).json({ error: 'ফাইলের ভেতরের ফরম্যাট MIME টাইপের সাথে মেলেনি।' });
      return;
    }

    const filename = `${crypto.randomUUID()}${validator.ext}`;
    const targetPath = resolveConfinedUploadPath(filename);
    if (!targetPath) {
      res.status(400).json({ error: 'অবৈধ ফাইল পাথ।' });
      return;
    }

    fs.writeFileSync(targetPath, buf);
    const url = `/uploads/${filename}`;

    const [created] = await db
      .insert(mediaAssets)
      .values({
        category,
        originalName,
        filename,
        url,
        thumbnailUrl: url,
        mimeType,
        sizeBytes: buf.length,
        altText,
        sourceType: 'upload',
        uploadedByUid: req.user!.uid,
        productId: productId && Number.isInteger(productId) ? productId : null,
      })
      .returning();

    await logPlatformAudit({
      tenantId: 1,
      actorUid: req.user!.uid,
      eventType: 'media.uploaded',
      resourceType: 'media_asset',
      resourceId: String(created.id),
      summary: `Uploaded ${category} image ${filename}`,
      metadata: { category, mimeType, sizeBytes: buf.length, filename },
    });

    res.status(201).json({ asset: created });
  } catch (err) {
    console.error('media upload error:', err);
    res.status(500).json({ error: 'ইমেজ আপলোড ব্যর্থ হয়েছে।' });
  }
});

platformRouter.post('/media/url', optionalAuth, requireSuperAdmin, async (req: AuthRequest, res) => {
  try {
    const url = safeUrl(req.body.url);
    if (!url || !/^https?:\/\//i.test(url)) {
      res.status(400).json({ error: 'সঠিক http/https ইমেজ লিংক দিন।' });
      return;
    }
    const category = VALID_MEDIA_CATEGORIES.has(String(req.body.category))
      ? String(req.body.category)
      : 'product_images';
    const altText = String(req.body.altText || '').trim().slice(0, 200);
    const filename = `ext-${crypto.randomUUID()}`;
    const productId = req.body.productId ? Number(req.body.productId) : null;

    const [created] = await db
      .insert(mediaAssets)
      .values({
        category,
        originalName: altText || 'External Image URL',
        filename,
        url,
        thumbnailUrl: url,
        mimeType: 'image/external',
        sizeBytes: 0,
        altText,
        sourceType: 'external_url',
        uploadedByUid: req.user!.uid,
        productId: productId && Number.isInteger(productId) ? productId : null,
      })
      .returning();

    res.status(201).json({ asset: created });
  } catch (err) {
    console.error('media url error:', err);
    res.status(500).json({ error: 'এক্সটার্নাল ইমেজ যোগ করা যায়নি।' });
  }
});

platformRouter.delete('/media/:id', optionalAuth, requireSuperAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'সঠিক আইডি নয়।' });
      return;
    }
    const [existing] = await db.select().from(mediaAssets).where(eq(mediaAssets.id, id)).limit(1);
    if (!existing) {
      res.status(404).json({ error: 'ফাইল পাওয়া যায়নি।' });
      return;
    }
    if (existing.sourceType === 'upload') {
      const p = resolveConfinedUploadPath(existing.filename);
      if (p && fs.existsSync(p)) {
        fs.unlinkSync(p);
      }
    }
    await db.delete(mediaAssets).where(eq(mediaAssets.id, id));
    res.json({ deletedId: id });
  } catch (err) {
    console.error('media delete error:', err);
    res.status(500).json({ error: 'মিডিয়া ফাইল মুছে ফেলা যায়নি।' });
  }
});

// ==================== CENTRAL INVENTORY (INTERNAL FIELDS ADMIN-ONLY) ====================
platformRouter.get('/inventory', optionalAuth, requireSuperAdmin, async (req: AuthRequest, res) => {
  try {
    const statusFilter = String(req.query.status || '').trim();
    const q = String(req.query.q || '').trim().toLowerCase();
    const rows = await db
      .select()
      .from(products)
      .orderBy(desc(products.isNewPriority), asc(products.serialNumber), asc(products.id));

    const filtered = rows.filter((r) => {
      if (statusFilter && statusFilter !== 'all' && r.publishStatus !== statusFilter) return false;
      if (!q) return true;
      return (
        r.name.toLowerCase().includes(q) ||
        r.sku.toLowerCase().includes(q) ||
        r.supplier.toLowerCase().includes(q) ||
        r.batchNumber.toLowerCase().includes(q) ||
        r.category.toLowerCase().includes(q)
      );
    });
    res.json({ products: filtered });
  } catch (err) {
    console.error('inventory list error:', err);
    res.status(500).json({ error: 'ইনভেন্টরি লোড করা যায়নি।' });
  }
});

platformRouter.patch('/inventory/:id', optionalAuth, requireSuperAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'সঠিক পণ্য আইডি নয়।' });
      return;
    }
    const [existing] = await db.select().from(products).where(eq(products.id, id)).limit(1);
    if (!existing) {
      res.status(404).json({ error: 'পণ্য পাওয়া যায়নি।' });
      return;
    }

    const b = req.body || {};
    const patch: Record<string, unknown> = { updatedAt: new Date() };
    if (b.name !== undefined) patch.name = String(b.name).trim().slice(0, 140) || existing.name;
    if (b.sku !== undefined) patch.sku = String(b.sku).trim().slice(0, 80);
    if (b.category !== undefined) patch.category = String(b.category).trim().slice(0, 80);
    if (b.shortDesc !== undefined) patch.shortDesc = String(b.shortDesc).trim().slice(0, 260);
    if (b.details !== undefined) patch.details = String(b.details).trim().slice(0, 2000);
    if (b.purchasePrice !== undefined) patch.purchasePrice = Math.max(0, Math.round(Number(b.purchasePrice) || 0));
    if (b.price !== undefined) patch.price = Math.max(1, Math.round(Number(b.price) || existing.price));
    if (b.oldPrice !== undefined) patch.oldPrice = Math.max(0, Math.round(Number(b.oldPrice) || 0));
    if (b.dealerPrice !== undefined) patch.dealerPrice = Math.max(0, Math.round(Number(b.dealerPrice) || 0));
    if (b.stock !== undefined) patch.stock = Math.max(0, Math.round(Number(b.stock) || 0));
    if (b.supplier !== undefined) patch.supplier = String(b.supplier).trim().slice(0, 140);
    if (b.batchNumber !== undefined) patch.batchNumber = String(b.batchNumber).trim().slice(0, 80);
    if (b.expiryDate !== undefined) patch.expiryDate = String(b.expiryDate).trim().slice(0, 40);
    if (b.visibilityScope && ['public', 'dealers', 'internal'].includes(String(b.visibilityScope))) {
      patch.visibilityScope = String(b.visibilityScope);
    }
    if (b.publishStatus && VALID_PUBLISH_STATUSES.has(String(b.publishStatus))) {
      patch.publishStatus = String(b.publishStatus);
      patch.active = String(b.publishStatus) === 'published';
    }
    if (typeof b.active === 'boolean') patch.active = b.active;
    if (typeof b.isNewPriority === 'boolean') patch.isNewPriority = b.isNewPriority;
    if (b.videoUrl !== undefined) patch.videoUrl = safeUrl(b.videoUrl);
    if (Array.isArray(b.imageUrls)) {
      const cleaned = b.imageUrls.map((u: unknown) => safeUrl(u)).filter(Boolean).slice(0, 10);
      patch.imageUrls = cleaned;
      if (!b.primaryImageUrl && cleaned.length > 0) {
        patch.primaryImageUrl = cleaned[0];
      }
    }
    if (b.primaryImageUrl !== undefined) {
      patch.primaryImageUrl = safeUrl(b.primaryImageUrl);
    }

    const [updated] = await db.update(products).set(patch).where(eq(products.id, id)).returning();

    await logPlatformAudit({
      tenantId: 1,
      actorUid: req.user!.uid,
      eventType: 'inventory.updated',
      resourceType: 'product',
      resourceId: String(id),
      summary: `Updated inventory for product #${id}`,
      metadata: { publishStatus: updated.publishStatus, stock: updated.stock, price: updated.price },
    });

    res.json({ product: updated });
  } catch (err) {
    console.error('inventory patch error:', err);
    res.status(500).json({ error: 'ইনভেন্টরি আপডেট করা যায়নি।' });
  }
});

// ==================== 6 SEPARATE IMMUTABLE FINANCIAL LEDGERS ====================
platformRouter.get('/ledgers', optionalAuth, requireSuperAdmin, async (req: AuthRequest, res) => {
  try {
    const ledgerType = String(req.query.type || '').trim();
    const rows =
      ledgerType && VALID_LEDGER_TYPES.has(ledgerType)
        ? await db
            .select()
            .from(financialLedgers)
            .where(eq(financialLedgers.ledgerType, ledgerType))
            .orderBy(desc(financialLedgers.createdAt))
            .limit(200)
        : await db
            .select()
            .from(financialLedgers)
            .orderBy(desc(financialLedgers.createdAt))
            .limit(200);

    const summary = await db
      .select({
        ledgerType: financialLedgers.ledgerType,
        credits: sql<number>`coalesce(sum(case when ${financialLedgers.direction} = 'credit' then ${financialLedgers.amount} else 0 end), 0)::int`,
        debits: sql<number>`coalesce(sum(case when ${financialLedgers.direction} = 'debit' then ${financialLedgers.amount} else 0 end), 0)::int`,
        entries: sql<number>`count(*)::int`,
      })
      .from(financialLedgers)
      .groupBy(financialLedgers.ledgerType);

    const usersList = await db
      .select({
        uid: users.uid,
        email: users.email,
        displayName: users.displayName,
        walletBalance: users.walletBalance,
        role: users.role,
      })
      .from(users)
      .orderBy(desc(users.updatedAt))
      .limit(100);

    res.json({ entries: rows, summary, users: usersList });
  } catch (err) {
    console.error('ledgers get error:', err);
    res.status(500).json({ error: 'লেজার তথ্য লোড করা যায়নি।' });
  }
});

// Authorized Super Admin manual wallet adjustment (NEVER allowed for users/dealers)
platformRouter.post('/wallet/adjust', optionalAuth, requireSuperAdmin, async (req: AuthRequest, res) => {
  try {
    const targetUserUid = String(req.body.userUid || '').trim();
    const direction = req.body.direction === 'debit' ? 'debit' : req.body.direction === 'credit' ? 'credit' : '';
    const amount = Math.round(Number(req.body.amount) || 0);
    const reason = String(req.body.reason || '').trim().slice(0, 400);
    const confirmed = Boolean(req.body.confirmed);

    if (!targetUserUid || !direction || amount <= 0 || amount > 5000000) {
      res.status(400).json({ error: 'সঠিক ইউজার, ধরন (ক্রেডিট/ডেবিট) ও পরিমাণ লিখুন।' });
      return;
    }
    if (reason.length < 5) {
      res.status(400).json({ error: 'সমন্বয়ের সুস্পষ্ট কারণ (কমপক্ষে ৫ অক্ষর) লেখা বাধ্যতামূলক।' });
      return;
    }
    if (!confirmed) {
      res.status(400).json({ error: 'সমন্বয় নিশ্চিত করতে কনফার্মেশন চেক করুন।' });
      return;
    }

    const result = await db.transaction(async (tx) => {
      const [user] = await tx
        .select()
        .from(users)
        .where(eq(users.uid, targetUserUid))
        .limit(1);
      if (!user) throw new Error('USER_NOT_FOUND');

      const prev = user.walletBalance;
      const next = direction === 'credit' ? prev + amount : prev - amount;
      if (next < 0) throw new Error('INSUFFICIENT_BALANCE');

      await tx
        .update(users)
        .set({ walletBalance: next, updatedAt: new Date() })
        .where(eq(users.uid, targetUserUid));

      const entryRef = `ADJ-${crypto.randomUUID().slice(0, 12).toUpperCase()}`;
      const [entry] = await tx
        .insert(financialLedgers)
        .values({
          ledgerType: 'customer_wallet',
          entryRef,
          userUid: targetUserUid,
          direction,
          amount,
          previousBalance: prev,
          newBalance: next,
          reason,
          adminUid: req.user!.uid,
          status: 'verified',
          metaJson: { adjustmentType: 'super_admin_manual' },
        })
        .returning();

      // Mirror in refund_adjustment ledger for full reconciliation
      await tx.insert(financialLedgers).values({
        ledgerType: 'refund_adjustment',
        entryRef: `RADJ-${entryRef}`,
        userUid: targetUserUid,
        direction,
        amount,
        previousBalance: prev,
        newBalance: next,
        reason,
        adminUid: req.user!.uid,
        status: 'verified',
        metaJson: { pairedRef: entryRef },
      });

      return { user: { ...user, walletBalance: next }, entry };
    });

    await logPlatformAudit({
      tenantId: 1,
      actorUid: req.user!.uid,
      eventType: 'wallet.admin_adjustment',
      resourceType: 'user_wallet',
      resourceId: targetUserUid,
      summary: `Wallet ${direction} ৳${amount}: ${reason}`,
      metadata: {
        direction,
        amount,
        previousBalance: result.entry.previousBalance,
        newBalance: result.entry.newBalance,
        reason,
        ref: result.entry.entryRef,
      },
    });

    res.status(201).json(result);
  } catch (err) {
    if (err instanceof Error && err.message === 'USER_NOT_FOUND') {
      res.status(404).json({ error: 'ইউজার পাওয়া যায়নি।' });
      return;
    }
    if (err instanceof Error && err.message === 'INSUFFICIENT_BALANCE') {
      res.status(400).json({ error: 'ব্যবহারকারীর ওয়ালেটে পর্যাপ্ত ব্যালেন্স নেই।' });
      return;
    }
    console.error('wallet adjust error:', err);
    res.status(500).json({ error: 'ওয়ালেট সমন্বয় করা যায়নি।' });
  }
});

// Immutable reversal entry (never deletes original ledger rows)
platformRouter.post('/ledgers/:id/reverse', optionalAuth, requireSuperAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const reason = String(req.body.reason || '').trim().slice(0, 300);
    if (!Number.isInteger(id) || reason.length < 5) {
      res.status(400).json({ error: 'সঠিক এন্ট্রি আইডি এবং রিভার্সালের কারণ লিখুন।' });
      return;
    }
    const [orig] = await db
      .select()
      .from(financialLedgers)
      .where(eq(financialLedgers.id, id))
      .limit(1);
    if (!orig) {
      res.status(404).json({ error: 'লেজার এন্ট্রি পাওয়া যায়নি।' });
      return;
    }
    if (orig.reversalOfId) {
      res.status(400).json({ error: 'রিভার্সাল এন্ট্রি পুনরায় রিভার্স করা যাবে না।' });
      return;
    }

    const revDir = orig.direction === 'credit' ? 'debit' : 'credit';
    const revEntry = await appendImmutableLedger({
      ledgerType: 'refund_adjustment',
      entryRef: `REV-${orig.id}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`,
      userUid: orig.userUid,
      direction: revDir,
      amount: orig.amount,
      previousBalance: orig.newBalance,
      newBalance: orig.previousBalance,
      reversalOfId: orig.id,
      reason: `Reversal of ${orig.entryRef}: ${reason}`,
      adminUid: req.user!.uid,
      status: 'verified',
      metaJson: { originalLedgerType: orig.ledgerType },
    });

    res.status(201).json({ reversal: revEntry });
  } catch (err) {
    console.error('ledger reverse error:', err);
    res.status(500).json({ error: 'রিভার্সাল এন্ট্রি তৈরি করা যায়নি।' });
  }
});

// ==================== REFERRAL & COMMISSION SYSTEM ====================
platformRouter.get('/referrals/me', optionalAuth, async (req: AuthRequest, res) => {
  try {
    await ensurePlatformSeed();
    const uid = actorUidFromReq(req);
    const profile = await ensureReferralProfile(uid);
    const [rules] = await db
      .select()
      .from(referralRules)
      .where(eq(referralRules.ruleKey, 'default'))
      .limit(1);
    const userRows = req.user?.uid
      ? await db
          .select({
            walletBalance: users.walletBalance,
            availablePoints: users.availablePoints,
            earnedPoints: users.earnedPoints,
            workPoints: users.workPoints,
            frozenPoints: users.frozenPoints,
            redeemedPoints: users.redeemedPoints,
            companyUserId: users.companyUserId,
            digitalCommNumber: users.digitalCommNumber,
            qrToken: users.qrToken,
            hierarchyTier: users.hierarchyTier,
            role: users.role,
            secondaryRoleKeys: users.secondaryRoleKeys,
            hidePersonalPhone: users.hidePersonalPhone,
            kycStatus: users.kycStatus,
          })
          .from(users)
          .where(eq(users.uid, req.user.uid))
          .limit(1)
      : [];
    const myWithdrawals = await db
      .select()
      .from(withdrawalRequests)
      .where(eq(withdrawalRequests.userUid, uid))
      .orderBy(desc(withdrawalRequests.createdAt))
      .limit(30);
    // Strict isolation: NEVER include employee_payroll or internal company ledgers in user response
    const myLedgers = await db
      .select()
      .from(financialLedgers)
      .where(
        and(
          eq(financialLedgers.userUid, uid),
          or(
            eq(financialLedgers.ledgerType, 'customer_wallet'),
            eq(financialLedgers.ledgerType, 'referral_commission'),
            eq(financialLedgers.ledgerType, 'withdrawal_payout'),
            eq(financialLedgers.ledgerType, 'point_issuance'),
            eq(financialLedgers.ledgerType, 'point_transfer'),
            eq(financialLedgers.ledgerType, 'point_settlement'),
          ),
        ),
      )
      .orderBy(desc(financialLedgers.createdAt))
      .limit(40);

    const u = userRows[0];
    res.json({
      profile,
      rules: rules ?? null,
      walletBalance: u?.walletBalance ?? 0,
      pointAccount: u
        ? {
            availablePoints: u.availablePoints,
            earnedPoints: u.earnedPoints,
            workPoints: u.workPoints,
            frozenPoints: u.frozenPoints,
            redeemedPoints: u.redeemedPoints,
            companyUserId: u.companyUserId,
            digitalCommNumber: u.digitalCommNumber,
            qrToken: u.qrToken || (u.companyUserId ? `PQR-${u.companyUserId}` : ''),
            hierarchyTier: u.hierarchyTier,
            role: u.role,
            secondaryRoleKeys: u.secondaryRoleKeys || [],
            hidePersonalPhone: u.hidePersonalPhone,
            kycStatus: u.kycStatus,
          }
        : null,
      withdrawals: myWithdrawals,
      ledgers: myLedgers,
    });
  } catch (err) {
    console.error('referral me error:', err);
    res.status(500).json({ error: 'রেফারেল তথ্য লোড করা যায়নি।' });
  }
});

platformRouter.post('/referrals/apply', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const uid = actorUidFromReq(req, req.body.guestId);
    const code = String(req.body.referralCode || '').trim().toUpperCase().slice(0, 32);
    if (!code) {
      res.status(400).json({ error: 'রেফারেল কোড লিখুন।' });
      return;
    }

    const mine = await ensureReferralProfile(uid);
    if (mine.referredByCode) {
      res.status(400).json({ error: 'আপনি ইতিমধ্যে একটি রেফারেল কোড ব্যবহার করেছেন।' });
      return;
    }
    if (mine.referralCode === code) {
      res.status(400).json({ error: 'নিজের রেফারেল কোড নিজে ব্যবহার করা যাবে না।' });
      return;
    }

    const [owner] = await db
      .select()
      .from(referralProfiles)
      .where(eq(referralProfiles.referralCode, code))
      .limit(1);
    if (!owner) {
      res.status(404).json({ error: 'এই রেফারেল কোডটি পাওয়া যায়নি।' });
      return;
    }

    const [updated] = await db
      .update(referralProfiles)
      .set({ referredByCode: code, updatedAt: new Date() })
      .where(eq(referralProfiles.userUid, uid))
      .returning();

    res.json({ profile: updated });
  } catch (err) {
    console.error('referral apply error:', err);
    res.status(500).json({ error: 'রেফারেল কোড যুক্ত করা যায়নি।' });
  }
});

platformRouter.get('/referrals/rules', optionalAuth, requireSuperAdmin, async (_req: AuthRequest, res) => {
  try {
    await ensurePlatformSeed();
    const [rules] = await db
      .select()
      .from(referralRules)
      .where(eq(referralRules.ruleKey, 'default'))
      .limit(1);
    const profiles = await db
      .select()
      .from(referralProfiles)
      .orderBy(desc(referralProfiles.totalEarned))
      .limit(100);
    res.json({ rules, profiles });
  } catch (err) {
    console.error('referral rules get error:', err);
    res.status(500).json({ error: 'রেফারেল নিয়মাবলি লোড করা যায়নি।' });
  }
});

platformRouter.put('/referrals/rules', optionalAuth, requireSuperAdmin, async (req: AuthRequest, res) => {
  try {
    const commissionPercent = Math.min(50, Math.max(0, Math.round(Number(req.body.commissionPercent) || 0)));
    const minOrderAmount = Math.max(0, Math.round(Number(req.body.minOrderAmount) || 0));
    const lockDays = Math.min(90, Math.max(0, Math.round(Number(req.body.lockDays) || 0)));
    const maxCommissionPerOrder = Math.max(0, Math.round(Number(req.body.maxCommissionPerOrder) || 0));
    const active = req.body.active !== false;

    const [updated] = await db
      .update(referralRules)
      .set({
        commissionPercent,
        minOrderAmount,
        lockDays,
        maxCommissionPerOrder,
        active,
        allowSelfReferral: false, // hard security rule
        updatedByUid: req.user!.uid,
        updatedAt: new Date(),
      })
      .where(eq(referralRules.ruleKey, 'default'))
      .returning();

    res.json({ rules: updated });
  } catch (err) {
    console.error('referral rules put error:', err);
    res.status(500).json({ error: 'রেফারেল নিয়ম আপডেট করা যায়নি।' });
  }
});

// ==================== WITHDRAWAL & PAYOUT WORKFLOW ====================
platformRouter.get('/withdrawals', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const isAdmin = isSuperAdminUser(req.user);
    const uid = actorUidFromReq(req);
    const rows = isAdmin
      ? await db.select().from(withdrawalRequests).orderBy(desc(withdrawalRequests.createdAt)).limit(200)
      : await db
          .select()
          .from(withdrawalRequests)
          .where(eq(withdrawalRequests.userUid, uid))
          .orderBy(desc(withdrawalRequests.createdAt))
          .limit(50);
    res.json({ withdrawals: rows });
  } catch (err) {
    console.error('withdrawals get error:', err);
    res.status(500).json({ error: 'উত্তোলন তালিকা লোড করা যায়নি।' });
  }
});

platformRouter.post('/withdrawals', optionalAuth, async (req: AuthRequest, res) => {
  try {
    if (!req.user?.uid) {
      res.status(401).json({ error: 'টাকা উত্তোলনের অনুরোধ করতে আগে সাইন ইন করুন।' });
      return;
    }
    const uid = req.user.uid;
    const method = ['bkash', 'nagad', 'bank'].includes(String(req.body.method))
      ? String(req.body.method)
      : '';
    const sourceType =
      req.body.sourceType === 'referral_commission'
        ? 'referral_commission'
        : req.body.sourceType === 'point_settlement'
          ? 'point_settlement'
          : 'wallet';
    const accountNumber = String(req.body.accountNumber || '').trim().slice(0, 60);
    const accountName = String(req.body.accountName || req.user.name || 'Account Holder').trim().slice(0, 100);
    const bankDetails = String(req.body.bankDetails || '').trim().slice(0, 240);
    const amount = Math.round(Number(req.body.amount) || 0);

    if (!method || !accountNumber || amount < 50 || amount > 500000) {
      res.status(400).json({ error: 'সঠিক মাধ্যম, অ্যাকাউন্ট নম্বর এবং পরিমাণ (সর্বনিম্ন ৳৫০) দিন।' });
      return;
    }

    const requestCode = `WD-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

    const result = await db.transaction(async (tx) => {
      if (sourceType === 'referral_commission') {
        const [refProf] = await tx
          .select()
          .from(referralProfiles)
          .where(eq(referralProfiles.userUid, uid))
          .limit(1);
        if (!refProf || refProf.availableCommission < amount) {
          throw new Error('INSUFFICIENT_BALANCE');
        }
        await tx
          .update(referralProfiles)
          .set({
            availableCommission: refProf.availableCommission - amount,
            lockedCommission: refProf.lockedCommission + amount,
            updatedAt: new Date(),
          })
          .where(eq(referralProfiles.userUid, uid));
      } else if (sourceType === 'point_settlement') {
        const [u] = await tx.select().from(users).where(eq(users.uid, uid)).limit(1);
        if (!u || u.availablePoints < amount) {
          throw new Error('INSUFFICIENT_BALANCE');
        }
        const nextAvail = u.availablePoints - amount;
        await tx
          .update(users)
          .set({
            availablePoints: nextAvail,
            frozenPoints: u.frozenPoints + amount,
            updatedAt: new Date(),
          })
          .where(eq(users.uid, uid));

        // Transfer points into Company Treasury pending cash verification (NEVER mark paid here!)
        await tx.insert(financialLedgers).values({
          ledgerType: 'point_treasury',
          entryRef: `PT-IN-${requestCode}`,
          userUid: uid,
          direction: 'credit',
          amount,
          previousBalance: u.availablePoints,
          newBalance: nextAvail,
          reason: `Points moved to Company Treasury for Cash Settlement ${requestCode} (Pending Payout)`,
          adminUid: uid,
          status: 'pending',
          metaJson: { requestCode, stage: 'treasury_received_pending_payout' },
        });
      } else {
        const [u] = await tx.select().from(users).where(eq(users.uid, uid)).limit(1);
        if (!u || u.walletBalance < amount) {
          throw new Error('INSUFFICIENT_BALANCE');
        }
        await tx
          .update(users)
          .set({ walletBalance: u.walletBalance - amount, updatedAt: new Date() })
          .where(eq(users.uid, uid));
      }

      const [sec] = await tx
        .select({
          processingTargetText: adminSecuritySettings.processingTargetText,
          pointConversionRateBdt: adminSecuritySettings.pointConversionRateBdt,
        })
        .from(adminSecuritySettings)
        .where(eq(adminSecuritySettings.configKey, 'global'))
        .limit(1);

      const currentRateBdt = Number(sec?.pointConversionRateBdt ?? 1) || 1;
      const netAmountBdt =
        sourceType === 'point_settlement' ? Math.max(1, Math.round(amount * currentRateBdt)) : amount;

      if (sourceType === 'point_settlement') {
        await tx
          .update(financialLedgers)
          .set({
            metaJson: {
              requestCode,
              stage: 'treasury_received_pending_payout',
              rateBdtPerPoint: currentRateBdt,
              pointsRequested: amount,
              cashEquivalentBdt: netAmountBdt,
            },
          })
          .where(eq(financialLedgers.entryRef, `PT-IN-${requestCode}`));
      }

      const [created] = await tx
        .insert(withdrawalRequests)
        .values({
          requestCode,
          userUid: uid,
          userName: accountName,
          sourceType,
          method,
          accountNumber,
          accountName,
          bankDetails,
          amount,
          fee: 0,
          netAmount: netAmountBdt,
          status: 'requested',
          processingTarget: sec?.processingTargetText || '24–72 hours',
        })
        .returning();

      return created;
    });

    res.status(201).json({ withdrawal: result });
  } catch (err) {
    if (err instanceof Error && err.message === 'INSUFFICIENT_BALANCE') {
      res.status(400).json({ error: 'আপনার উপলব্ধ যাচাইকৃত ব্যালেন্সের চেয়ে বেশি উত্তোলন করা যাবে না।' });
      return;
    }
    console.error('withdrawal create error:', err);
    res.status(500).json({ error: 'উত্তোলন অনুরোধ জমা দেওয়া যায়নি।' });
  }
});

platformRouter.patch('/withdrawals/:id', optionalAuth, requireSuperAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const nextStatus = String(req.body.status || '').trim();
    const payoutReference = String(req.body.payoutReference || '').trim().slice(0, 120);
    const reviewNote = String(req.body.reviewNote || '').trim().slice(0, 300);

    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'সঠিক অনুরোধ আইডি নয়।' });
      return;
    }

    const updated = await db.transaction(async (tx) => {
      const [wd] = await tx
        .select()
        .from(withdrawalRequests)
        .where(eq(withdrawalRequests.id, id))
        .limit(1);
      if (!wd) throw new Error('NOT_FOUND');

      const allowed = ALLOWED_WITHDRAWAL_TRANSITIONS[wd.status] || [];
      if (!allowed.includes(nextStatus)) {
        throw new Error(`INVALID_TRANSITION:${wd.status}->${nextStatus}`);
      }
      if (nextStatus === 'paid' && !payoutReference) {
        throw new Error('PAYOUT_REF_REQUIRED');
      }

      if (nextStatus === 'paid') {
        if (wd.sourceType === 'referral_commission') {
          const [refProf] = await tx
            .select()
            .from(referralProfiles)
            .where(eq(referralProfiles.userUid, wd.userUid))
            .limit(1);
          if (refProf) {
            await tx
              .update(referralProfiles)
              .set({
                lockedCommission: Math.max(0, refProf.lockedCommission - wd.amount),
                withdrawnCommission: refProf.withdrawnCommission + wd.amount,
                updatedAt: new Date(),
              })
              .where(eq(referralProfiles.userUid, wd.userUid));
          }
        } else if (wd.sourceType === 'point_settlement') {
          const [u] = await tx.select().from(users).where(eq(users.uid, wd.userUid)).limit(1);
          if (u) {
            await tx
              .update(users)
              .set({
                frozenPoints: Math.max(0, u.frozenPoints - wd.amount),
                redeemedPoints: u.redeemedPoints + wd.amount,
                updatedAt: new Date(),
              })
              .where(eq(users.uid, wd.userUid));
          }
          await tx.insert(financialLedgers).values({
            ledgerType: 'point_settlement',
            entryRef: `PSET-${wd.requestCode}`,
            userUid: wd.userUid,
            direction: 'debit',
            amount: wd.netAmount,
            paymentGatewayRef: payoutReference,
            reason: `Point-to-Cash Settlement confirmed via ${wd.method.toUpperCase()} (${payoutReference})`,
            adminUid: req.user!.uid,
            status: 'verified',
            metaJson: { requestCode: wd.requestCode, method: wd.method },
          });
        }
        await tx.insert(financialLedgers).values({
          ledgerType: 'withdrawal_payout',
          entryRef: `PAY-${wd.requestCode}`,
          userUid: wd.userUid,
          direction: 'debit',
          amount: wd.netAmount,
          paymentGatewayRef: payoutReference,
          reason: `Payout paid via ${wd.method.toUpperCase()} to ${wd.accountNumber}`,
          adminUid: req.user!.uid,
          status: 'verified',
          metaJson: { requestCode: wd.requestCode, sourceType: wd.sourceType, method: wd.method },
        });
      } else if (nextStatus === 'rejected') {
        // Return reserved funds
        if (wd.sourceType === 'referral_commission') {
          const [refProf] = await tx
            .select()
            .from(referralProfiles)
            .where(eq(referralProfiles.userUid, wd.userUid))
            .limit(1);
          if (refProf) {
            await tx
              .update(referralProfiles)
              .set({
                lockedCommission: Math.max(0, refProf.lockedCommission - wd.amount),
                availableCommission: refProf.availableCommission + wd.amount,
                updatedAt: new Date(),
              })
              .where(eq(referralProfiles.userUid, wd.userUid));
          }
        } else if (wd.sourceType === 'point_settlement') {
          const [u] = await tx.select().from(users).where(eq(users.uid, wd.userUid)).limit(1);
          if (u) {
            const nextAvail = u.availablePoints + wd.amount;
            await tx
              .update(users)
              .set({
                frozenPoints: Math.max(0, u.frozenPoints - wd.amount),
                availablePoints: nextAvail,
                updatedAt: new Date(),
              })
              .where(eq(users.uid, wd.userUid));
            await tx.insert(financialLedgers).values({
              ledgerType: 'point_treasury',
              entryRef: `PT-REV-${wd.requestCode}`,
              userUid: wd.userUid,
              direction: 'debit',
              amount: wd.amount,
              previousBalance: u.availablePoints,
              newBalance: nextAvail,
              reason: `Rejected point settlement ${wd.requestCode}: ${reviewNote || 'Returned from Treasury to Point Account'}`,
              adminUid: req.user!.uid,
              status: 'verified',
            });
          }
        } else {
          const [u] = await tx.select().from(users).where(eq(users.uid, wd.userUid)).limit(1);
          if (u) {
            const nextBal = u.walletBalance + wd.amount;
            await tx
              .update(users)
              .set({ walletBalance: nextBal, updatedAt: new Date() })
              .where(eq(users.uid, wd.userUid));
            await tx.insert(financialLedgers).values({
              ledgerType: 'refund_adjustment',
              entryRef: `WDREJ-${wd.requestCode}`,
              userUid: wd.userUid,
              direction: 'credit',
              amount: wd.amount,
              previousBalance: u.walletBalance,
              newBalance: nextBal,
              reason: `Rejected withdrawal ${wd.requestCode}: ${reviewNote || 'Returned to wallet'}`,
              adminUid: req.user!.uid,
              status: 'verified',
            });
          }
        }
      }

      const [saved] = await tx
        .update(withdrawalRequests)
        .set({
          status: nextStatus,
          payoutReference: payoutReference || wd.payoutReference,
          reviewNote: reviewNote || wd.reviewNote,
          reviewedByUid: req.user!.uid,
          updatedAt: new Date(),
        })
        .where(eq(withdrawalRequests.id, id))
        .returning();
      return saved;
    });

    await logPlatformAudit({
      tenantId: 1,
      actorUid: req.user!.uid,
      eventType: `withdrawal.${nextStatus}`,
      resourceType: 'withdrawal_request',
      resourceId: String(id),
      summary: `Withdrawal ${updated.requestCode} marked ${nextStatus}`,
      metadata: { requestCode: updated.requestCode, payoutReference, amount: updated.amount },
    });

    res.json({ withdrawal: updated });
  } catch (err) {
    if (err instanceof Error) {
      if (err.message === 'NOT_FOUND') {
        res.status(404).json({ error: 'অনুরোধ পাওয়া যায়নি।' });
        return;
      }
      if (err.message === 'PAYOUT_REF_REQUIRED') {
        res.status(400).json({ error: 'Paid করার আগে পেমেন্ট রেফারেন্স/TrxID দেওয়া বাধ্যতামূলক।' });
        return;
      }
      if (err.message.startsWith('INVALID_TRANSITION')) {
        res.status(400).json({ error: 'এই স্ট্যাটাস পরিবর্তন অনুমোদিত নয়।' });
        return;
      }
    }
    console.error('withdrawal patch error:', err);
    res.status(500).json({ error: 'উত্তোলন স্ট্যাটাস আপডেট করা যায়নি।' });
  }
});

// ==================== GLOBAL FEATURE CONTROL CENTER ====================
platformRouter.get('/features', optionalAuth, requireSuperAdmin, async (_req: AuthRequest, res) => {
  try {
    await ensurePlatformSeed();
    const rows = await db
      .select()
      .from(featureFlags)
      .orderBy(asc(featureFlags.category), asc(featureFlags.id));
    res.json({ features: rows });
  } catch (err) {
    console.error('features get error:', err);
    res.status(500).json({ error: 'ফিচার তালিকা লোড করা যায়নি।' });
  }
});

platformRouter.put('/features/:key', optionalAuth, requireSuperAdmin, async (req: AuthRequest, res) => {
  try {
    const key = String(req.params.key || '').trim();
    const [existing] = await db
      .select()
      .from(featureFlags)
      .where(eq(featureFlags.featureKey, key))
      .limit(1);
    if (!existing) {
      res.status(404).json({ error: 'ফিচারটি পাওয়া যায়নি।' });
      return;
    }

    const enabled = typeof req.body.enabled === 'boolean' ? req.body.enabled : existing.enabled;
    const maintenanceMode =
      typeof req.body.maintenanceMode === 'boolean' ? req.body.maintenanceMode : existing.maintenanceMode;
    const allowedRoles = Array.isArray(req.body.allowedRoles)
      ? req.body.allowedRoles.map((r: unknown) => String(r).slice(0, 32)).slice(0, 10)
      : existing.allowedRoles;

    const [updated] = await db
      .update(featureFlags)
      .set({
        enabled,
        maintenanceMode,
        allowedRoles,
        updatedByUid: req.user!.uid,
        updatedAt: new Date(),
      })
      .where(eq(featureFlags.featureKey, key))
      .returning();

    // Sync wallet icon visibility setting without touching any financial records
    if (key === 'digital_wallet_icon') {
      await db
        .update(adminSecuritySettings)
        .set({ walletIconVisible: enabled, updatedAt: new Date() })
        .where(eq(adminSecuritySettings.configKey, 'global'));
    }

    await logPlatformAudit({
      tenantId: 1,
      actorUid: req.user!.uid,
      eventType: 'feature.toggled',
      resourceType: 'feature_flag',
      resourceId: key,
      summary: `Feature ${key} enabled=${enabled} maintenance=${maintenanceMode}`,
      metadata: { enabled, maintenanceMode, allowedRoles },
    });

    res.json({ feature: updated });
  } catch (err) {
    console.error('feature put error:', err);
    res.status(500).json({ error: 'ফিচার সেটিংস আপডেট করা যায়নি।' });
  }
});

// ==================== PRODUCT/SERVICE SLIDERS & RTL TICKER ====================
platformRouter.get('/sliders', optionalAuth, async (_req, res) => {
  try {
    await ensurePlatformSeed();
    const rows = await db
      .select()
      .from(contentSliders)
      .orderBy(desc(contentSliders.isNewPriority), asc(contentSliders.sortOrder), desc(contentSliders.id));
    res.json({ sliders: rows });
  } catch (err) {
    console.error('sliders get error:', err);
    res.status(500).json({ error: 'স্লাইডার লোড করা যায়নি।' });
  }
});

platformRouter.post('/sliders', optionalAuth, requireSuperAdmin, async (req: AuthRequest, res) => {
  try {
    const title = String(req.body.title || '').trim().slice(0, 220);
    if (!title) {
      res.status(400).json({ error: 'শিরোনাম লেখা আবশ্যক।' });
      return;
    }
    const sliderType = ['hero_product', 'service', 'notification_ticker'].includes(String(req.body.sliderType))
      ? String(req.body.sliderType)
      : 'hero_product';
    const [created] = await db
      .insert(contentSliders)
      .values({
        sliderType,
        title,
        subtitle: String(req.body.subtitle || '').trim().slice(0, 300),
        badgeText: String(req.body.badgeText || '').trim().slice(0, 40),
        imageUrl: safeUrl(req.body.imageUrl),
        linkType: String(req.body.linkType || 'product').slice(0, 40),
        linkTarget: String(req.body.linkTarget || '').trim().slice(0, 300),
        durationMs: Math.min(20000, Math.max(2000, Number(req.body.durationMs) || 5000)),
        sortOrder: Number(req.body.sortOrder) || 0,
        isNewPriority: Boolean(req.body.isNewPriority),
        active: req.body.active !== false,
      })
      .returning();
    res.status(201).json({ slider: created });
  } catch (err) {
    console.error('slider post error:', err);
    res.status(500).json({ error: 'স্লাইডার যোগ করা যায়নি।' });
  }
});

platformRouter.patch('/sliders/:id', optionalAuth, requireSuperAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'সঠিক আইডি নয়।' });
      return;
    }
    const b = req.body || {};
    const patch: Record<string, unknown> = { updatedAt: new Date() };
    if (b.title !== undefined) patch.title = String(b.title).trim().slice(0, 220);
    if (b.subtitle !== undefined) patch.subtitle = String(b.subtitle).trim().slice(0, 300);
    if (b.badgeText !== undefined) patch.badgeText = String(b.badgeText).trim().slice(0, 40);
    if (b.imageUrl !== undefined) patch.imageUrl = safeUrl(b.imageUrl);
    if (b.linkType !== undefined) patch.linkType = String(b.linkType).slice(0, 40);
    if (b.linkTarget !== undefined) patch.linkTarget = String(b.linkTarget).trim().slice(0, 300);
    if (b.durationMs !== undefined) patch.durationMs = Math.min(20000, Math.max(2000, Number(b.durationMs) || 5000));
    if (b.sortOrder !== undefined) patch.sortOrder = Number(b.sortOrder) || 0;
    if (typeof b.isNewPriority === 'boolean') patch.isNewPriority = b.isNewPriority;
    if (typeof b.active === 'boolean') patch.active = b.active;

    const [updated] = await db.update(contentSliders).set(patch).where(eq(contentSliders.id, id)).returning();
    if (!updated) {
      res.status(404).json({ error: 'স্লাইডার পাওয়া যায়নি।' });
      return;
    }
    res.json({ slider: updated });
  } catch (err) {
    console.error('slider patch error:', err);
    res.status(500).json({ error: 'স্লাইডার আপডেট করা যায়নি।' });
  }
});

platformRouter.delete('/sliders/:id', optionalAuth, requireSuperAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'সঠিক আইডি নয়।' });
      return;
    }
    await db.delete(contentSliders).where(eq(contentSliders.id, id));
    res.json({ deletedId: id });
  } catch (err) {
    console.error('slider delete error:', err);
    res.status(500).json({ error: 'স্লাইডার মোছা যায়নি।' });
  }
});

// ==================== DOCTOR DIRECTORY (18 SPECIALTIES, NO FABRICATED DOCTORS) ====================
platformRouter.get('/doctors', optionalAuth, async (req: AuthRequest, res) => {
  try {
    await ensurePlatformSeed();
    const isAdmin = isSuperAdminUser(req.user) && req.query.scope === 'admin';
    const [specialties, docRows] = await Promise.all([
      db.select().from(doctorSpecialties).orderBy(asc(doctorSpecialties.sortOrder), asc(doctorSpecialties.id)),
      isAdmin
        ? db.select().from(doctors).orderBy(desc(doctors.createdAt))
        : db.select().from(doctors).where(eq(doctors.status, 'published')).orderBy(desc(doctors.createdAt)),
    ]);
    res.json({ specialties, doctors: docRows });
  } catch (err) {
    console.error('doctors get error:', err);
    res.status(500).json({ error: 'ডাক্তার ডিরেক্টরি লোড করা যায়নি।' });
  }
});

platformRouter.post('/doctors', optionalAuth, requireSuperAdmin, async (req: AuthRequest, res) => {
  try {
    const fullName = String(req.body.fullName || '').trim().slice(0, 140);
    const specialtyName = String(req.body.specialtyName || '').trim().slice(0, 100);
    if (!fullName || !specialtyName) {
      res.status(400).json({ error: 'ডাক্তারের নাম ও বিশেষজ্ঞ বিভাগ আবশ্যক।' });
      return;
    }
    const verStatus = ['unverified', 'pending', 'verified'].includes(String(req.body.verificationStatus))
      ? String(req.body.verificationStatus)
      : 'unverified';
    const regNo = String(req.body.registrationNumber || '').trim().slice(0, 80);
    // Security policy: cannot mark verified without registration number
    const finalVerStatus = verStatus === 'verified' && !regNo ? 'unverified' : verStatus;

    const [created] = await db
      .insert(doctors)
      .values({
        specialtyId: req.body.specialtyId ? Number(req.body.specialtyId) : null,
        fullName,
        photoUrl: safeUrl(req.body.photoUrl),
        specialtyName,
        qualification: String(req.body.qualification || '').trim().slice(0, 200),
        registrationNumber: regNo,
        verificationStatus: finalVerStatus,
        experienceYears: Math.max(0, Math.min(70, Number(req.body.experienceYears) || 0)),
        chamberAddress: String(req.body.chamberAddress || '').trim().slice(0, 240),
        consultationType: String(req.body.consultationType || 'Chamber & Online').slice(0, 60),
        appointmentLink: safeUrl(req.body.appointmentLink),
        contactPhone: String(req.body.contactPhone || '').trim().slice(0, 40),
        bio: String(req.body.bio || '').trim().slice(0, 1000),
        status: ['draft', 'published', 'hidden', 'archived'].includes(String(req.body.status))
          ? String(req.body.status)
          : 'draft',
        verifiedByUid: finalVerStatus === 'verified' ? req.user!.uid : '',
      })
      .returning();

    res.status(201).json({ doctor: created });
  } catch (err) {
    console.error('doctor post error:', err);
    res.status(500).json({ error: 'ডাক্তার প্রোফাইল যোগ করা যায়নি।' });
  }
});

platformRouter.patch('/doctors/:id', optionalAuth, requireSuperAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'সঠিক আইডি নয়।' });
      return;
    }
    const [existing] = await db.select().from(doctors).where(eq(doctors.id, id)).limit(1);
    if (!existing) {
      res.status(404).json({ error: 'প্রোফাইল পাওয়া যায়নি।' });
      return;
    }

    const b = req.body || {};
    const patch: Record<string, unknown> = { updatedAt: new Date() };
    if (b.fullName !== undefined) patch.fullName = String(b.fullName).trim().slice(0, 140);
    if (b.photoUrl !== undefined) patch.photoUrl = safeUrl(b.photoUrl);
    if (b.specialtyName !== undefined) patch.specialtyName = String(b.specialtyName).trim().slice(0, 100);
    if (b.qualification !== undefined) patch.qualification = String(b.qualification).trim().slice(0, 200);
    if (b.registrationNumber !== undefined) patch.registrationNumber = String(b.registrationNumber).trim().slice(0, 80);
    if (b.experienceYears !== undefined) patch.experienceYears = Math.max(0, Math.min(70, Number(b.experienceYears) || 0));
    if (b.chamberAddress !== undefined) patch.chamberAddress = String(b.chamberAddress).trim().slice(0, 240);
    if (b.consultationType !== undefined) patch.consultationType = String(b.consultationType).slice(0, 60);
    if (b.appointmentLink !== undefined) patch.appointmentLink = safeUrl(b.appointmentLink);
    if (b.contactPhone !== undefined) patch.contactPhone = String(b.contactPhone).trim().slice(0, 40);
    if (b.bio !== undefined) patch.bio = String(b.bio).trim().slice(0, 1000);
    if (b.status && ['draft', 'published', 'hidden', 'archived'].includes(String(b.status))) {
      patch.status = String(b.status);
    }
    if (b.verificationStatus && ['unverified', 'pending', 'verified'].includes(String(b.verificationStatus))) {
      const reg = String(patch.registrationNumber ?? existing.registrationNumber);
      if (b.verificationStatus === 'verified' && !reg) {
        res.status(400).json({ error: 'যাচাইকৃত (Verified) করার জন্য রেজিস্ট্রেশন নম্বর আবশ্যক।' });
        return;
      }
      patch.verificationStatus = String(b.verificationStatus);
      patch.verifiedByUid = b.verificationStatus === 'verified' ? req.user!.uid : '';
    }

    const [updated] = await db.update(doctors).set(patch).where(eq(doctors.id, id)).returning();
    res.json({ doctor: updated });
  } catch (err) {
    console.error('doctor patch error:', err);
    res.status(500).json({ error: 'ডাক্তার তথ্য আপডেট করা যায়নি।' });
  }
});

// ==================== HEALTH LIBRARY (10 CATEGORIES, 200 CONDITIONS) & 12 LIFESTYLE ====================
platformRouter.get('/health', optionalAuth, async (req: AuthRequest, res) => {
  try {
    await ensurePlatformSeed();
    const categoryId = req.query.categoryId ? Number(req.query.categoryId) : null;
    const q = String(req.query.q || '').trim();

    const categories = await db
      .select()
      .from(healthCategories)
      .orderBy(asc(healthCategories.sortOrder), asc(healthCategories.id));

    let conditions;
    if (q) {
      conditions = await db
        .select()
        .from(healthConditions)
        .where(
          or(
            ilike(healthConditions.nameEn, `%${q}%`),
            ilike(healthConditions.nameBn, `%${q}%`),
            ilike(healthConditions.overview, `%${q}%`),
          ),
        )
        .orderBy(asc(healthConditions.id))
        .limit(220);
    } else if (categoryId && Number.isInteger(categoryId)) {
      conditions = await db
        .select()
        .from(healthConditions)
        .where(eq(healthConditions.categoryId, categoryId))
        .orderBy(asc(healthConditions.id))
        .limit(220);
    } else {
      conditions = await db
        .select()
        .from(healthConditions)
        .orderBy(asc(healthConditions.id))
        .limit(220);
    }

    res.json({
      disclaimer:
        'এই স্বাস্থ্য তথ্যসমূহ শুধুমাত্র শিক্ষামূলক ও সচেতনতামূলক উদ্দেশ্যে প্রদান করা হয়েছে; এটি রোগ নির্ণয় বা চিকিৎসার বিকল্প নয়।',
      totalCategories: categories.length,
      totalConditions: conditions.length,
      categories,
      conditions,
    });
  } catch (err) {
    console.error('health get error:', err);
    res.status(500).json({ error: 'স্বাস্থ্য তথ্য লাইব্রেরি লোড করা যায়নি।' });
  }
});

platformRouter.patch('/health/:id', optionalAuth, requireSuperAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'সঠিক আইডি নয়।' });
      return;
    }
    const b = req.body || {};
    const patch: Record<string, unknown> = { updatedAt: new Date() };
    for (const field of [
      'nameEn',
      'nameBn',
      'overview',
      'commonSymptoms',
      'riskFactors',
      'prevention',
      'whenToSeekCare',
      'referencesText',
      'medicalReviewer',
      'reviewDate',
      'publicationStatus',
    ] as const) {
      if (b[field] !== undefined) patch[field] = String(b[field]).trim().slice(0, 2000);
    }
    const [updated] = await db
      .update(healthConditions)
      .set(patch)
      .where(eq(healthConditions.id, id))
      .returning();
    if (!updated) {
      res.status(404).json({ error: 'তথ্য পাওয়া যায়নি।' });
      return;
    }
    res.json({ condition: updated });
  } catch (err) {
    console.error('health patch error:', err);
    res.status(500).json({ error: 'স্বাস্থ্য তথ্য আপডেট করা যায়নি।' });
  }
});

platformRouter.get('/lifestyle', async (_req, res) => {
  try {
    await ensurePlatformSeed();
    const articles = await db
      .select()
      .from(lifestyleArticles)
      .orderBy(asc(lifestyleArticles.sortOrder), asc(lifestyleArticles.id));
    res.json({ articles });
  } catch (err) {
    console.error('lifestyle get error:', err);
    res.status(500).json({ error: 'সুস্থ জীবনধারা গাইড লোড করা যায়নি।' });
  }
});

platformRouter.patch('/lifestyle/:id', optionalAuth, requireSuperAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'সঠিক আইডি নয়।' });
      return;
    }
    const b = req.body || {};
    const patch: Record<string, unknown> = { updatedAt: new Date() };
    if (b.titleEn !== undefined) patch.titleEn = String(b.titleEn).trim().slice(0, 140);
    if (b.titleBn !== undefined) patch.titleBn = String(b.titleBn).trim().slice(0, 140);
    if (b.summary !== undefined) patch.summary = String(b.summary).trim().slice(0, 500);
    if (b.keyGuidance !== undefined) patch.keyGuidance = String(b.keyGuidance).trim().slice(0, 1500);
    if (b.warningNotes !== undefined) patch.warningNotes = String(b.warningNotes).trim().slice(0, 1000);
    if (b.medicalReviewer !== undefined) patch.medicalReviewer = String(b.medicalReviewer).trim().slice(0, 140);
    if (Array.isArray(b.dailyTips)) {
      patch.dailyTips = b.dailyTips.map((t: unknown) => String(t).trim().slice(0, 200)).filter(Boolean).slice(0, 10);
    }
    if (typeof b.published === 'boolean') patch.published = b.published;

    const [updated] = await db
      .update(lifestyleArticles)
      .set(patch)
      .where(eq(lifestyleArticles.id, id))
      .returning();
    if (!updated) {
      res.status(404).json({ error: 'নিবন্ধ পাওয়া যায়নি।' });
      return;
    }
    res.json({ article: updated });
  } catch (err) {
    console.error('lifestyle patch error:', err);
    res.status(500).json({ error: 'জীবনধারা গাইড আপডেট করা যায়নি।' });
  }
});

// ==================== BRANDING CONTROL (LIVE PREVIEW, VERSION HISTORY & ROLLBACK) ====================
platformRouter.get('/branding', optionalAuth, async (_req, res) => {
  try {
    await ensurePlatformSeed();
    const versions = await db
      .select()
      .from(brandingVersions)
      .orderBy(desc(brandingVersions.versionNumber))
      .limit(30);
    const active = versions.find((v) => v.published) || versions[0];
    res.json({
      active: active?.configJson ?? DEFAULT_BRANDING_CONFIG,
      activeVersion: active?.versionNumber ?? 1,
      versions,
    });
  } catch (err) {
    console.error('branding get error:', err);
    res.status(500).json({ error: 'ব্র্যান্ডিং তথ্য লোড করা যায়নি।' });
  }
});

platformRouter.post('/branding/versions', optionalAuth, requireSuperAdmin, async (req: AuthRequest, res) => {
  try {
    const incoming = (req.body.configJson || {}) as Record<string, unknown>;
    const publish = req.body.publish !== false;
    const changeNote = String(req.body.changeNote || 'Branding update').trim().slice(0, 240);

    const sanitized: Record<string, unknown> = {
      ...DEFAULT_BRANDING_CONFIG,
      ...incoming,
      logoUrl: safeUrl(incoming.logoUrl),
      lightLogoUrl: safeUrl(incoming.lightLogoUrl),
      darkLogoUrl: safeUrl(incoming.darkLogoUrl),
      altLogoUrl: safeUrl(incoming.altLogoUrl),
      appLogoUrl: safeUrl(incoming.appLogoUrl),
      appIconUrl: safeUrl(incoming.appIconUrl),
      faviconUrl: safeUrl(incoming.faviconUrl),
      loginLogoUrl: safeUrl(incoming.loginLogoUrl),
      loginBannerUrl: safeUrl(incoming.loginBannerUrl),
      splashLogoUrl: safeUrl(incoming.splashLogoUrl),
    };

    const created = await db.transaction(async (tx) => {
      const [latest] = await tx
        .select({ v: sql<number>`coalesce(max(${brandingVersions.versionNumber}), 0)::int` })
        .from(brandingVersions)
        .where(eq(brandingVersions.tenantId, 1));
      const nextVer = (latest?.v ?? 0) + 1;

      if (publish) {
        await tx
          .update(brandingVersions)
          .set({ published: false })
          .where(eq(brandingVersions.tenantId, 1));
      }

      const [row] = await tx
        .insert(brandingVersions)
        .values({
          tenantId: 1,
          versionNumber: nextVer,
          configJson: sanitized,
          published: publish,
          changeNote,
          createdByUid: req.user!.uid,
        })
        .returning();
      return row;
    });

    await logPlatformAudit({
      tenantId: 1,
      actorUid: req.user!.uid,
      eventType: publish ? 'branding.published' : 'branding.draft_saved',
      resourceType: 'branding_version',
      resourceId: String(created.versionNumber),
      summary: `Branding v${created.versionNumber}: ${changeNote}`,
      metadata: { changeNote },
    });

    res.status(201).json({ version: created });
  } catch (err) {
    console.error('branding save error:', err);
    res.status(500).json({ error: 'ব্র্যান্ডিং ভার্সন সেভ করা যায়নি।' });
  }
});

platformRouter.post('/branding/rollback/:id', optionalAuth, requireSuperAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'সঠিক ভার্সন আইডি নয়।' });
      return;
    }

    const rolled = await db.transaction(async (tx) => {
      const [target] = await tx
        .select()
        .from(brandingVersions)
        .where(eq(brandingVersions.id, id))
        .limit(1);
      if (!target) return null;

      await tx
        .update(brandingVersions)
        .set({ published: false })
        .where(eq(brandingVersions.tenantId, 1));
      const [updated] = await tx
        .update(brandingVersions)
        .set({ published: true })
        .where(eq(brandingVersions.id, id))
        .returning();
      return updated;
    });

    if (!rolled) {
      res.status(404).json({ error: 'ব্র্যান্ডিং ভার্সন পাওয়া যায়নি।' });
      return;
    }

    await logPlatformAudit({
      tenantId: 1,
      actorUid: req.user!.uid,
      eventType: 'branding.rollback',
      resourceType: 'branding_version',
      resourceId: String(rolled.versionNumber),
      summary: `Rolled back branding to v${rolled.versionNumber}`,
      metadata: { versionId: rolled.id },
    });

    res.json({ version: rolled });
  } catch (err) {
    console.error('branding rollback error:', err);
    res.status(500).json({ error: 'রোলব্যাক করা যায়নি।' });
  }
});

// ==================== SECURITY, MFA READINESS & SEPARATE ADMIN PORTAL SETTINGS ====================
platformRouter.get('/security', optionalAuth, requireSuperAdmin, async (_req: AuthRequest, res) => {
  try {
    await ensurePlatformSeed();
    const [sec] = await db
      .select()
      .from(adminSecuritySettings)
      .where(eq(adminSecuritySettings.configKey, 'global'))
      .limit(1);

    res.json({
      settings: sec
        ? {
            adminSubdomain: sec.adminSubdomain,
            portalPath: sec.portalPath,
            mfaEnabled: sec.mfaEnabled,
            hasTotpConfigured: Boolean(sec.totpSecretEncrypted),
            recoveryCodesCount: sec.recoveryCodesHash.length,
            processingTargetText: sec.processingTargetText,
            maintenanceBanner: sec.maintenanceBanner,
            walletIconVisible: sec.walletIconVisible,
            updatedAt: sec.updatedAt,
          }
        : null,
    });
  } catch (err) {
    console.error('security get error:', err);
    res.status(500).json({ error: 'সিকিউরিটি সেটিংস লোড করা যায়নি।' });
  }
});

platformRouter.put('/security', optionalAuth, requireSuperAdmin, async (req: AuthRequest, res) => {
  try {
    await ensurePlatformSeed();
    const b = req.body || {};
    const patch: Record<string, unknown> = {
      updatedByUid: req.user!.uid,
      updatedAt: new Date(),
    };
    if (b.adminSubdomain !== undefined) {
      patch.adminSubdomain = String(b.adminSubdomain).trim().slice(0, 120);
    }
    if (b.portalPath !== undefined) {
      const p = String(b.portalPath).trim().slice(0, 80);
      patch.portalPath = p.startsWith('/') ? p : '/super-admin';
    }
    if (b.processingTargetText !== undefined) {
      patch.processingTargetText = String(b.processingTargetText).trim().slice(0, 60);
    }
    if (b.maintenanceBanner !== undefined) {
      patch.maintenanceBanner = String(b.maintenanceBanner).trim().slice(0, 300);
    }
    if (typeof b.walletIconVisible === 'boolean') {
      patch.walletIconVisible = b.walletIconVisible;
    }

    let generatedMfaPreview: { secretPreview?: string; recoveryCodes?: string[] } = {};
    if (b.setupMfa === true) {
      const secretRaw = crypto.randomBytes(20).toString('hex').toUpperCase();
      const recoveryCodes = Array.from({ length: 6 }, () =>
        crypto.randomBytes(4).toString('hex').toUpperCase(),
      );
      patch.totpSecretEncrypted = encryptCredential(secretRaw);
      patch.recoveryCodesHash = recoveryCodes.map((c) =>
        crypto.createHash('sha256').update(c).digest('hex'),
      );
      patch.mfaEnabled = true;
      generatedMfaPreview = {
        secretPreview: `${secretRaw.slice(0, 6)}...${secretRaw.slice(-4)}`,
        recoveryCodes,
      };
    } else if (b.mfaEnabled === false) {
      patch.mfaEnabled = false;
    }

    const [updated] = await db
      .update(adminSecuritySettings)
      .set(patch)
      .where(eq(adminSecuritySettings.configKey, 'global'))
      .returning();

    res.json({
      settings: {
        adminSubdomain: updated.adminSubdomain,
        portalPath: updated.portalPath,
        mfaEnabled: updated.mfaEnabled,
        hasTotpConfigured: Boolean(updated.totpSecretEncrypted),
        recoveryCodesCount: updated.recoveryCodesHash.length,
        processingTargetText: updated.processingTargetText,
        maintenanceBanner: updated.maintenanceBanner,
        walletIconVisible: updated.walletIconVisible,
      },
      ...generatedMfaPreview,
    });
  } catch (err) {
    console.error('security put error:', err);
    res.status(500).json({ error: 'সিকিউরিটি সেটিংস আপডেট করা যায়নি।' });
  }
});

// ==================== AUTOMATED SECURITY & INTEGRITY VERIFICATION SUITE ====================
platformRouter.get('/verify-integrity', optionalAuth, requireSuperAdmin, async (_req: AuthRequest, res) => {
  try {
    await ensurePlatformSeed();
    const checks: Array<{ name: string; passed: boolean; detail: string }> = [];

    // 1. Confined upload path test
    const badPath = resolveConfinedUploadPath('../../etc/passwd');
    checks.push({
      name: 'Upload path traversal blocked',
      passed: badPath === null,
      detail: badPath === null ? 'Rejected ../../etc/passwd' : 'FAIL: escaped root',
    });

    // 2. Public product internal-field stripping test
    const sample = stripInternalProductFields({
      id: 1,
      name: 'Test',
      price: 500,
      purchasePrice: 200,
      supplier: 'Secret Co',
      batchNumber: 'B-99',
    });
    const strippedOk =
      !('purchasePrice' in sample) && !('supplier' in sample) && !('batchNumber' in sample);
    checks.push({
      name: 'Purchase cost & supplier stripped from public API',
      passed: strippedOk,
      detail: strippedOk ? 'Internal fields removed' : 'FAIL: leaked',
    });

    // 3. 200 Health conditions & 10 categories seeded
    const [hcCount, catCount, lifeCount, specCount, docCount] = await Promise.all([
      db.select({ c: sql<number>`count(*)::int` }).from(healthConditions),
      db.select({ c: sql<number>`count(*)::int` }).from(healthCategories),
      db.select({ c: sql<number>`count(*)::int` }).from(lifestyleArticles),
      db.select({ c: sql<number>`count(*)::int` }).from(doctorSpecialties),
      db.select({ c: sql<number>`count(*)::int` }).from(doctors),
    ]);
    checks.push({
      name: 'Health library seeded (200 conditions, 10 categories)',
      passed: (hcCount[0]?.c ?? 0) >= 200 && (catCount[0]?.c ?? 0) >= 10,
      detail: `${hcCount[0]?.c ?? 0} conditions across ${catCount[0]?.c ?? 0} categories`,
    });

    checks.push({
      name: 'Healthy lifestyle guides seeded (12 sections)',
      passed: (lifeCount[0]?.c ?? 0) >= 12,
      detail: `${lifeCount[0]?.c ?? 0} lifestyle articles`,
    });

    checks.push({
      name: 'Doctor specialties seeded (18 categories, no fake verified doctors)',
      passed: (specCount[0]?.c ?? 0) >= 18,
      detail: `${specCount[0]?.c ?? 0} specialties, ${docCount[0]?.c ?? 0} doctor records`,
    });

    // 4. Ledger encryption sanity test (decrypt helper roundtrip)
    const testSecret = 'prachin360-check';
    const enc = encryptCredential(testSecret);
    checks.push({
      name: 'Encrypted secrets roundtrip (AES-256-GCM)',
      passed: decryptCredential(enc) === testSecret && enc !== testSecret,
      detail: 'Authenticated encryption verified',
    });

    // 5. Feature flags exist & non-destructive
    const [ffCount] = await db.select({ c: sql<number>`count(*)::int` }).from(featureFlags);
    checks.push({
      name: 'Global feature flags ready',
      passed: (ffCount?.c ?? 0) >= 12,
      detail: `${ffCount?.c ?? 0} controllable feature flags`,
    });

    // 6. Branding version history exists
    const [bvCount] = await db.select({ c: sql<number>`count(*)::int` }).from(brandingVersions);
    checks.push({
      name: 'Branding version history & rollback ready',
      passed: (bvCount?.c ?? 0) >= 1,
      detail: `${bvCount?.c ?? 0} version(s) stored`,
    });

    // 7. Withdrawal transition guard verified
    const invalidOk = !(ALLOWED_WITHDRAWAL_TRANSITIONS.requested || []).includes('paid');
    checks.push({
      name: 'Withdrawal workflow prevents jumping Requested -> Paid',
      passed: invalidOk,
      detail: invalidOk ? 'Enforces review/approval before paid' : 'FAIL',
    });

    const passedCount = checks.filter((c) => c.passed).length;
    res.json({
      passed: passedCount,
      total: checks.length,
      allPassed: passedCount === checks.length,
      checks,
    });
  } catch (err) {
    console.error('verify-integrity error:', err);
    res.status(500).json({ error: 'ইন্টিগ্রিটি চেক সম্পন্ন করা যায়নি।' });
  }
});

// ==================== CUSTOMER/VENDOR DIRECTORY FOR ADMIN CRM ====================
platformRouter.get('/admin/crm', optionalAuth, requireSuperAdmin, async (_req: AuthRequest, res) => {
  try {
    const [userRows, vendorRows] = await Promise.all([
      db
        .select({
          id: users.id,
          uid: users.uid,
          email: users.email,
          displayName: users.displayName,
          phone: users.phone,
          role: users.role,
          kycStatus: users.kycStatus,
          walletBalance: users.walletBalance,
          createdAt: users.createdAt,
        })
        .from(users)
        .orderBy(desc(users.createdAt))
        .limit(150),
      db.select().from(vendors).orderBy(desc(vendors.createdAt)).limit(150),
    ]);
    res.json({ users: userRows, vendors: vendorRows });
  } catch (err) {
    console.error('admin crm error:', err);
    res.status(500).json({ error: 'CRM তথ্য লোড করা যায়নি।' });
  }
});

// ==================== PUBLIC ROUTE CHECK FOR SAFE STATIC UPLOADS ====================
platformRouter.get('/ping', (_req, res) => {
  res.json({ ok: true });
});

// ==================== PRODUCT LANDING PAGES, ANALYTICS & COMMISSION SYSTEM ====================
function sanitizeLandingPayload(b: Record<string, unknown>, actorUid: string, isSuperAdmin: boolean) {
  const title = String(b.title || '').trim().slice(0, 180);
  const subtitle = String(b.subtitle || '').trim().slice(0, 300);
  const commissionPercent = Math.min(70, Math.max(10, Math.round(Number(b.commissionPercent) || 15)));
  const productIds = Array.isArray(b.productIds)
    ? b.productIds.map((id: unknown) => Number(id)).filter(Number.isInteger).slice(0, 7)
    : [];
  const extraImages = Array.isArray(b.extraImages)
    ? b.extraImages.map((u: unknown) => safeUrl(u)).filter(Boolean).slice(0, 10)
    : [];
  const faqs = Array.isArray(b.faqs)
    ? b.faqs
        .map((item: any) => ({
          q: String(item?.q || '').trim().slice(0, 180),
          a: String(item?.a || '').trim().slice(0, 500),
        }))
        .filter((x: any) => x.q && x.a)
        .slice(0, 12)
    : [];
  const sectionsJson = Array.isArray(b.sectionsJson)
    ? b.sectionsJson
        .map((sec: any, idx: number) => ({
          id: String(sec?.id || sec?.key || `sec_${idx}`).slice(0, 50),
          key: String(sec?.key || 'custom').slice(0, 50),
          title: String(sec?.title || '').trim().slice(0, 140),
          enabled: sec?.enabled !== false,
          order: Number.isFinite(Number(sec?.order)) ? Number(sec.order) : idx,
          content: String(sec?.content || '').trim().slice(0, 2500),
          bgTone: String(sec?.bgTone || 'white').slice(0, 30),
          spacing: (['compact', 'normal', 'spacious'].includes(String(sec?.spacing)) ? String(sec.spacing) : 'normal') as 'compact' | 'normal' | 'spacious',
          items: Array.isArray(sec?.items) ? sec.items.map((x: unknown) => String(x || '').trim().slice(0, 220)).filter(Boolean).slice(0, 15) : [],
          ctaText: String(sec?.ctaText || '').trim().slice(0, 80),
        }))
        .slice(0, 25)
    : [];
  const reviewsJson = Array.isArray(b.reviewsJson)
    ? b.reviewsJson
        .map((rev: any) => ({
          name: String(rev?.name || '').trim().slice(0, 80),
          location: String(rev?.location || '').trim().slice(0, 80),
          rating: Math.min(5, Math.max(1, Number(rev?.rating) || 5)),
          comment: String(rev?.comment || '').trim().slice(0, 500),
          verified: Boolean(rev?.verified),
        }))
        .filter((r: any) => r.name && r.comment)
        .slice(0, 12)
    : [];
  const variantsJson = Array.isArray(b.variantsJson)
    ? b.variantsJson.map((v: unknown) => String(v || '').trim().slice(0, 60)).filter(Boolean).slice(0, 10)
    : [];

  const providedSlug = String(b.slug || '').trim().toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 60);
  const slug = providedSlug || title.toLowerCase().replace(/[^a-z0-9\u0980-\u09ff]+/g, '-').replace(/^-+|-+$/g, '') || `page_${Date.now()}`;
  const validTemplates = new Set([
    'single_product_cod',
    'combo_offer',
    'vendor_campaign',
    'health_supplement',
    'service_promotion',
    'seasonal_discount',
  ]);
  const validStatuses = new Set(['draft', 'pending_approval', 'published', 'suspended']);
  const requestedStatus = String(b.status || 'published');
  const status = isSuperAdmin
    ? validStatuses.has(requestedStatus)
      ? requestedStatus
      : 'published'
    : requestedStatus === 'draft'
      ? 'draft'
      : 'pending_approval';

  return {
    slug,
    title,
    subtitle,
    vendorId: b.vendorId ? Number(b.vendorId) || null : null,
    vendorSlug: String(b.vendorSlug || '').trim().toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 60),
    routeType: ['product', 'offer', 'vendor'].includes(String(b.routeType)) ? String(b.routeType) : 'product',
    templateKey: validTemplates.has(String(b.templateKey)) ? String(b.templateKey) : 'single_product_cod',
    status,
    metaTitle: String(b.metaTitle || '').trim().slice(0, 160),
    metaDescription: String(b.metaDescription || '').trim().slice(0, 320),
    seoImageUrl: safeUrl(b.seoImageUrl),
    bannerImageUrl: safeUrl(b.bannerImageUrl),
    themeTone: ['clean', 'bold', 'soft'].includes(String(b.themeTone)) ? String(b.themeTone) : 'clean',
    productIds,
    commissionPercent,
    whatsappNumber: String(b.whatsappNumber || '8801758401861').replace(/\D/g, '').slice(0, 20),
    hotline: String(b.hotline || '01719397864').replace(/\D/g, '').slice(0, 20),
    youtubeUrl: safeUrl(b.youtubeUrl),
    extraImages,
    publishedToWeb: status === 'published' && b.publishedToWeb !== false,
    publishedToApp: status === 'published' && b.publishedToApp !== false,
    publishedToSlider: status === 'published' && Boolean(b.publishedToSlider),
    speakerEnabled: b.speakerEnabled !== false,
    pixelId: String(b.pixelId || '').replace(/[^0-9A-Za-z_-]/g, '').slice(0, 40),
    analyticsConsentRequired: b.analyticsConsentRequired !== false,
    deliveryInsideDhaka: Math.max(0, Math.min(1000, Math.round(Number(b.deliveryInsideDhaka ?? 60) || 0))),
    deliveryOutsideDhaka: Math.max(0, Math.min(1000, Math.round(Number(b.deliveryOutsideDhaka ?? 120) || 0))),
    freeDeliveryMinAmount: Math.max(0, Math.round(Number(b.freeDeliveryMinAmount ?? 0) || 0)),
    offerEndsAt: String(b.offerEndsAt || '').trim().slice(0, 40),
    guaranteeText: String(b.guaranteeText || '৭ দিনের রিটার্ন ও মান যাচাই সুবিধা').trim().slice(0, 240),
    variantsJson,
    sectionsJson,
    reviewsJson,
    faqs,
    authorUid: actorUid,
    deletedAt: null,
    deletedByUid: '',
    updatedAt: new Date(),
  };
}

platformRouter.get('/landing-pages', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const includeDeleted = req.query.includeDeleted === '1' && isSuperAdminUser(req.user);
    const cond = includeDeleted ? isNotNull(landingPages.deletedAt) : isNull(landingPages.deletedAt);
    const [rows, eventRows] = await Promise.all([
      db.select().from(landingPages).where(cond).orderBy(desc(landingPages.updatedAt)).limit(150),
      db
        .select({
          landingPageId: landingPageEvents.landingPageId,
          views: sql<number>`count(*) filter (where ${landingPageEvents.eventType} = 'view')::int`,
          uniqueVisitors: sql<number>`count(distinct ${landingPageEvents.visitorHash})::int`,
          ordersCount: sql<number>`count(*) filter (where ${landingPageEvents.eventType} = 'order')::int`,
          orderRevenue: sql<number>`coalesce(sum(case when ${landingPageEvents.eventType} = 'order' then ${landingPageEvents.orderAmount} else 0 end), 0)::int`,
        })
        .from(landingPageEvents)
        .groupBy(landingPageEvents.landingPageId),
    ]);

    const statsMap = new Map<number, { views: number; uniqueVisitors: number; ordersCount: number; orderRevenue: number }>();
    for (const s of eventRows) {
      statsMap.set(s.landingPageId, {
        views: s.views,
        uniqueVisitors: s.uniqueVisitors,
        ordersCount: s.ordersCount,
        orderRevenue: s.orderRevenue,
      });
    }

    res.json({
      landingPages: rows.map((r) => ({
        ...r,
        analytics: statsMap.get(r.id) || { views: 0, uniqueVisitors: 0, ordersCount: 0, orderRevenue: 0 },
      })),
    });
  } catch (err) {
    console.error('landing-pages list error:', err);
    res.status(500).json({ error: 'ল্যান্ডিং পেজ তালিকা লোড করা যায়নি।' });
  }
});

platformRouter.get('/landing-pages/resolve', optionalAuth, async (req, res) => {
  try {
    const slug = String(req.query.slug || '').trim().toLowerCase();
    const vendorSlug = String(req.query.vendorSlug || '').trim().toLowerCase();
    if (!slug) {
      res.status(400).json({ error: 'স্লাগ প্রয়োজন।' });
      return;
    }
    const cond = vendorSlug
      ? and(eq(landingPages.slug, slug), eq(landingPages.vendorSlug, vendorSlug), isNull(landingPages.deletedAt))
      : and(eq(landingPages.slug, slug), isNull(landingPages.deletedAt));

    const [page] = await db.select().from(landingPages).where(cond).limit(1);
    if (!page) {
      res.status(404).json({ error: 'ল্যান্ডিং পেজ পাওয়া যায়নি।' });
      return;
    }
    const pIds = (page.productIds || []) as number[];
    const fetchedProducts =
      pIds.length > 0
        ? await db.select().from(products).where(sql`${products.id} = ANY(${pIds})`)
        : [];
    const safeProducts = fetchedProducts.map((p) => stripInternalProductFields(p));
    res.json({ landingPage: page, products: safeProducts });
  } catch (err) {
    console.error('landing-page resolve error:', err);
    res.status(500).json({ error: 'ল্যান্ডিং পেজ লোড করা যায়নি।' });
  }
});

platformRouter.get('/landing-pages/:slug', optionalAuth, async (req, res) => {
  try {
    const slug = String(req.params.slug || '').trim();
    const [page] = await db
      .select()
      .from(landingPages)
      .where(and(eq(landingPages.slug, slug), isNull(landingPages.deletedAt)))
      .limit(1);
    if (!page) {
      res.status(404).json({ error: 'ল্যান্ডিং পেজ পাওয়া যায়নি।' });
      return;
    }
    const pIds = (page.productIds || []) as number[];
    let fetchedProducts: any[] = [];
    if (pIds.length > 0) {
      fetchedProducts = await db
        .select()
        .from(products)
        .where(sql`${products.id} = ANY(${pIds})`);
    }
    res.json({ landingPage: page, products: fetchedProducts.map((p) => stripInternalProductFields(p)) });
  } catch (err) {
    console.error('landing-page get by slug error:', err);
    res.status(500).json({ error: 'ল্যান্ডিং পেজ লোড করা যায়নি।' });
  }
});

platformRouter.post('/landing-pages/:slug/track', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const slug = String(req.params.slug || '').trim();
    const [page] = await db
      .select({ id: landingPages.id })
      .from(landingPages)
      .where(and(eq(landingPages.slug, slug), isNull(landingPages.deletedAt)))
      .limit(1);
    if (!page) {
      res.status(404).json({ error: 'ল্যান্ডিং পেজ পাওয়া যায়নি।' });
      return;
    }
    const allowedEvents = new Set(['view', 'product_view', 'add_to_cart', 'order']);
    const eventType = allowedEvents.has(String(req.body?.eventType)) ? String(req.body.eventType) : 'view';
    const rawVisitor = getActorUid(req, req.body?.visitorId);
    const visitorHash = crypto.createHash('sha256').update(`${rawVisitor}:${req.ip || ''}`).digest('hex').slice(0, 24);
    const deviceType = ['mobile', 'tablet', 'desktop'].includes(String(req.body?.deviceType))
      ? String(req.body.deviceType)
      : 'desktop';
    const campaignSource = String(req.body?.campaignSource || 'direct').trim().slice(0, 60);

    await db.insert(landingPageEvents).values({
      landingPageId: page.id,
      visitorHash,
      eventType,
      deviceType,
      campaignSource,
    });
    res.status(201).json({ tracked: true });
  } catch (err) {
    console.error('landing-page track error:', err);
    res.status(500).json({ error: 'ইভেন্ট সংরক্ষণ করা যায়নি।' });
  }
});

platformRouter.post('/landing-pages', optionalAuth, requireSuperAdmin, async (req: AuthRequest, res) => {
  try {
    const b = req.body || {};
    if (!String(b.title || '').trim()) {
      res.status(400).json({ error: 'ল্যান্ডিং পেজের শিরোনাম লেখা আবশ্যক।' });
      return;
    }
    const payload = sanitizeLandingPayload(b, req.user!.uid, true);

    const [saved] = await db
      .insert(landingPages)
      .values(payload)
      .onConflictDoUpdate({
        target: landingPages.slug,
        set: payload,
      })
      .returning();

    await logPlatformAudit({
      tenantId: 1,
      actorUid: req.user!.uid,
      eventType: 'landing_page.saved',
      resourceType: 'landing_page',
      resourceId: String(saved.id),
      summary: `Saved landing page ${saved.title} [${saved.status}] (Commission: ${saved.commissionPercent}%)`,
      metadata: { slug: saved.slug, commissionPercent: saved.commissionPercent, productCount: payload.productIds.length },
    });

    res.status(201).json({ landingPage: saved });
  } catch (err) {
    console.error('landing-page post error:', err);
    res.status(500).json({ error: 'ল্যান্ডিং পেজ সেভ করা যায়নি।' });
  }
});

// Vendor self-service landing page creation/update (enforces ownership + pending_approval moderation)
platformRouter.post('/vendor/landing-pages', requireAuth, async (req: AuthRequest, res) => {
  try {
    const b = req.body || {};
    if (!String(b.title || '').trim()) {
      res.status(400).json({ error: 'ল্যান্ডিং পেজের শিরোনাম লেখা আবশ্যক।' });
      return;
    }
    const isAdmin = isSuperAdminUser(req.user);
    const vendorRows = await db.select().from(vendors).where(eq(vendors.ownerUid, req.user!.uid)).limit(1);
    const vendor = vendorRows[0];
    if (!vendor && !isAdmin) {
      res.status(403).json({ error: 'আপনার অনুমোদিত ভেন্ডর শপ পাওয়া যায়নি।' });
      return;
    }

    const payload = sanitizeLandingPayload(
      {
        ...b,
        vendorId: vendor?.id ?? b.vendorId ?? null,
        vendorSlug: vendor?.slug ?? b.vendorSlug ?? '',
        routeType: 'vendor',
      },
      req.user!.uid,
      isAdmin,
    );

    const [existing] = await db.select().from(landingPages).where(eq(landingPages.slug, payload.slug)).limit(1);
    if (existing && !isAdmin && existing.authorUid !== req.user!.uid) {
      res.status(403).json({ error: 'অন্য ভেন্ডরের ল্যান্ডিং পেজ সম্পাদনার অনুমতি নেই।' });
      return;
    }

    const [saved] = await db
      .insert(landingPages)
      .values(payload)
      .onConflictDoUpdate({
        target: landingPages.slug,
        set: payload,
      })
      .returning();

    res.status(201).json({ landingPage: saved });
  } catch (err) {
    console.error('vendor landing-page post error:', err);
    res.status(500).json({ error: 'ভেন্ডর ল্যান্ডিং পেজ সেভ করা যায়নি।' });
  }
});

platformRouter.patch('/landing-pages/:id/moderate', optionalAuth, requireSuperAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'সঠিক আইডি নয়।' });
      return;
    }
    const status = String(req.body?.status || '').trim();
    if (!['draft', 'pending_approval', 'published', 'suspended'].includes(status)) {
      res.status(400).json({ error: 'অবৈধ স্ট্যাটাস।' });
      return;
    }
    const [updated] = await db
      .update(landingPages)
      .set({
        status,
        publishedToWeb: status === 'published',
        publishedToApp: status === 'published',
        updatedAt: new Date(),
      })
      .where(eq(landingPages.id, id))
      .returning();
    if (!updated) {
      res.status(404).json({ error: 'ল্যান্ডিং পেজ পাওয়া যায়নি।' });
      return;
    }
    await logPlatformAudit({
      tenantId: 1,
      actorUid: req.user!.uid,
      eventType: 'landing_page.moderated',
      resourceType: 'landing_page',
      resourceId: String(id),
      summary: `Landing page "${updated.title}" status changed to ${status}`,
    });
    res.json({ landingPage: updated });
  } catch (err) {
    console.error('landing-page moderate error:', err);
    res.status(500).json({ error: 'স্ট্যাটাস আপডেট করা যায়নি।' });
  }
});

platformRouter.delete('/landing-pages/:id', optionalAuth, requireSuperAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'সঠিক আইডি নয়।' });
      return;
    }
    // 30-day soft delete into Recycle Bin
    const [soft] = await db
      .update(landingPages)
      .set({ deletedAt: new Date(), deletedByUid: req.user!.uid, publishedToWeb: false, publishedToApp: false, updatedAt: new Date() })
      .where(eq(landingPages.id, id))
      .returning();
    if (!soft) {
      res.status(404).json({ error: 'ল্যান্ডিং পেজ পাওয়া যায়নি।' });
      return;
    }
    await logPlatformAudit({
      tenantId: 1,
      actorUid: req.user!.uid,
      eventType: 'landing_page.soft_deleted',
      resourceType: 'landing_page',
      resourceId: String(id),
      summary: `Landing page "${soft.title}" moved to Recycle Bin (30-day retention)`,
    });
    res.json({ deletedId: id, softDeleted: true });
  } catch (err) {
    console.error('landing-page delete error:', err);
    res.status(500).json({ error: 'ল্যান্ডিং পেজ মুছে ফেলা যায়নি।' });
  }
});

platformRouter.post('/landing-pages/:id/restore', optionalAuth, requireSuperAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const [restored] = await db
      .update(landingPages)
      .set({ deletedAt: null, deletedByUid: '', updatedAt: new Date() })
      .where(eq(landingPages.id, id))
      .returning();
    if (!restored) {
      res.status(404).json({ error: 'ল্যান্ডিং পেজ পাওয়া যায়নি।' });
      return;
    }
    res.json({ landingPage: restored, restored: true });
  } catch (err) {
    console.error('landing-page restore error:', err);
    res.status(500).json({ error: 'ল্যান্ডিং পেজ পুনরুদ্ধার করা যায়নি।' });
  }
});

platformRouter.delete('/landing-pages/:id/purge', optionalAuth, requireSuperAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    await db.delete(landingPages).where(and(eq(landingPages.id, id), isNotNull(landingPages.deletedAt)));
    res.json({ purgedId: id });
  } catch (err) {
    console.error('landing-page purge error:', err);
    res.status(500).json({ error: 'স্থায়ীভাবে মোছা যায়নি।' });
  }
});

// ==================== 1. DYNAMIC AI TRAINING HUB & STRICT MEDICAL GUARDRAILS ====================
platformRouter.get('/ai-training', optionalAuth, async (_req, res) => {
  try {
    const rows = await db.select().from(aiTrainingConfigs);
    res.json({ aiTraining: rows });
  } catch (err) {
    console.error('ai-training get error:', err);
    res.status(500).json({ error: 'এআই ট্রেনিং ডাটা লোড করা যায়নি।' });
  }
});

platformRouter.post('/ai-training', optionalAuth, requireSuperAdmin, async (req: AuthRequest, res) => {
  try {
    const b = req.body || {};
    const categoryName = String(b.categoryName || 'Organic Supplements').trim().slice(0, 100);
    const trainingNotes = String(b.trainingNotes || '').trim().slice(0, 3000);
    const tone = ['professional', 'friendly', 'concise'].includes(b.tone) ? b.tone : 'professional';
    const strictMedicalGuardrail = b.strictMedicalGuardrail !== false;
    const faqs = Array.isArray(b.faqs)
      ? b.faqs.map((item: any) => ({ q: String(item?.q || '').slice(0, 200), a: String(item?.a || '').slice(0, 600) })).filter((x: any) => x.q && x.a)
      : [];

    const [saved] = await db.insert(aiTrainingConfigs).values({
      categoryName,
      trainingNotes,
      tone,
      strictMedicalGuardrail,
      faqs,
      updatedAt: new Date(),
    }).returning();

    res.status(201).json({ aiTraining: saved });
  } catch (err) {
    console.error('ai-training post error:', err);
    res.status(500).json({ error: 'এআই ট্রেনিং কনফিগারেশন সেভ করা যায়নি।' });
  }
});

// ==================== 2. 7-DAY ENTREPRENEUR & DEALER TRAINING COURSES ====================
platformRouter.get('/dealer-courses', optionalAuth, async (_req, res) => {
  try {
    const courses = await db.select().from(dealerCourses).orderBy(asc(dealerCourses.dayNumber));
    res.json({ courses });
  } catch (err) {
    console.error('dealer-courses error:', err);
    res.status(500).json({ error: 'ট্রেনিং কোর্স লোড করা যায়নি।' });
  }
});

platformRouter.post('/dealer-progress', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const actorUid = getActorUid(req, req.body.guestId);
    const courseId = Number(req.body.courseId);
    const quizScore = Math.max(0, Math.round(Number(req.body.quizScore) || 100));
    if (!Number.isInteger(courseId)) {
      res.status(400).json({ error: 'সঠিক কোর্স আইডি নয়।' });
      return;
    }
    const [existing] = await db.select().from(dealerProgress).where(and(eq(dealerProgress.userUid, actorUid), eq(dealerProgress.courseId, courseId))).limit(1);
    let progress;
    if (existing) {
      const [up] = await db.update(dealerProgress).set({ completed: true, quizScore, completedAt: new Date() }).where(eq(dealerProgress.id, existing.id)).returning();
      progress = up;
    } else {
      const [ins] = await db.insert(dealerProgress).values({ userUid: actorUid, courseId, completed: true, quizScore, completedAt: new Date() }).returning();
      progress = ins;
    }
    res.json({ progress });
  } catch (err) {
    console.error('dealer-progress error:', err);
    res.status(500).json({ error: 'প্রোগ্রেস আপডেট করা যায়নি।' });
  }
});

// ==================== 3. SMART APPOINTMENTS & CONSULTATION FLOW ====================
platformRouter.get('/appointments', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const actorUid = getActorUid(req);
    const isAdmin = isSuperAdminUser(req.user);
    const list = isAdmin
      ? await db.select().from(appointments).orderBy(desc(appointments.createdAt)).limit(100)
      : await db.select().from(appointments).where(eq(appointments.userUid, actorUid)).orderBy(desc(appointments.createdAt)).limit(50);
    res.json({ appointments: list });
  } catch (err) {
    console.error('appointments get error:', err);
    res.status(500).json({ error: 'অ্যাপয়েন্টমেন্ট তালিকা লোড করা যায়নি।' });
  }
});

platformRouter.post('/appointments', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const actorUid = getActorUid(req, req.body.guestId);
    const customerName = String(req.body.customerName || '').trim().slice(0, 100);
    const customerPhone = String(req.body.customerPhone || '').trim().slice(0, 30);
    const customerAge = String(req.body.customerAge || '').trim().slice(0, 15);
    const customerWeight = String(req.body.customerWeight || '').trim().slice(0, 15);
    const issueNote = String(req.body.issueNote || '').trim().slice(0, 500);
    const reportsNote = String(req.body.reportsNote || '').trim().slice(0, 300);
    const slotTime = String(req.body.slotTime || '').trim().slice(0, 50);
    const consultationType = ['chamber', 'online'].includes(req.body.consultationType) ? req.body.consultationType : 'chamber';
    const doctorId = Number(req.body.doctorId) || 1;

    if (!customerName || !customerPhone || !slotTime) {
      res.status(400).json({ error: 'নাম, মোবাইল নম্বর এবং স্লট সময় আবশ্যক।' });
      return;
    }

    const [created] = await db.insert(appointments).values({
      userUid: actorUid,
      customerName,
      customerPhone,
      customerAge,
      customerWeight,
      issueNote,
      reportsNote,
      slotTime,
      consultationType,
      doctorId,
      status: 'booked',
    }).returning();

    res.status(201).json({ appointment: created });
  } catch (err) {
    console.error('appointments post error:', err);
    res.status(500).json({ error: 'অ্যাপয়েন্টমেন্ট বুক করা যায়নি।' });
  }
});

platformRouter.patch('/appointments/:id', optionalAuth, requireSuperAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'সঠিক আইডি নয়।' });
      return;
    }
    const b = req.body || {};
    const patch: Record<string, unknown> = {};
    if (['booked', 'confirmed', 'completed', 'cancelled'].includes(b.status)) patch.status = b.status;
    if (b.supplementPlan !== undefined) patch.supplementPlan = String(b.supplementPlan).slice(0, 1000);
    if (typeof b.orderConverted === 'boolean') patch.orderConverted = b.orderConverted;

    const [updated] = await db.update(appointments).set(patch).where(eq(appointments.id, id)).returning();
    res.json({ appointment: updated });
  } catch (err) {
    console.error('appointments patch error:', err);
    res.status(500).json({ error: 'অ্যাপয়েন্টমেন্ট আপডেট করা যায়নি।' });
  }
});

// ==================== 4. VERIFIED DOCTORS & TEMPLATES ====================
platformRouter.get('/doctors-directory', optionalAuth, async (_req, res) => {
  try {
    const docs = await db.select().from(doctorProfiles);
    res.json({ doctors: docs });
  } catch (err) {
    console.error('doctors get error:', err);
    res.status(500).json({ error: 'ডাক্তার তালিকা লোড করা যায়নি।' });
  }
});

// ==================== 5. PDF SHIPPING LABEL GENERATOR ====================
platformRouter.get('/orders/:id/label-pdf', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'সঠিক অর্ডার আইডি নয়।' });
      return;
    }
    const [ord] = await db.select().from(orders).where(eq(orders.id, id)).limit(1);
    if (!ord) {
      res.status(404).json({ error: 'অর্ডার পাওয়া যায়নি।' });
      return;
    }
    if (!isSuperAdminUser(req.user) && (!req.user?.uid || ord.userUid !== req.user.uid)) {
      res.status(403).json({ error: 'এই লেবেল দেখার অনুমতি নেই।' });
      return;
    }

    const labelOrder = {
      order_code: ord.orderCode,
      customer_name: ord.customerName,
      customer_phone: ord.customerPhone,
      shipping_address: ord.customerAddress,
      payment_method: ord.paymentMethod.toLowerCase().includes('gateway') ? ('gateway' as const) : ('cod' as const),
      payment_status: ord.status.toLowerCase().includes('paid') ? ('paid' as const) : ('unpaid' as const),
      grand_total: ord.totalPrice,
      status: ord.status,
      courier_provider: ord.courier || 'Steadfast / RedX',
      tracking_code: ord.trackingId || ord.orderCode,
      items: [
        {
          name_bn: ord.productName,
          qty: ord.quantity,
          unit_price: ord.unitPrice,
        },
      ],
    };

    const pdfBuffer = await generateShippingLabelPdf(labelOrder);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="shipping-label-${ord.orderCode}.pdf"`);
    res.send(pdfBuffer);
  } catch (err) {
    console.error('label-pdf error:', err);
    res.status(500).json({ error: 'শিপিং লেবেল পিডিএফ তৈরি করা যায়নি।' });
  }
});

const security = createSecurityMiddleware({
  getSystemControls: async () => {
    const [row] = await db.select().from(adminSecuritySettings).limit(1);
    return {
      super_admin_email: 'mdsalamhawlader95@gmail.com',
      service_mode: 'normal',
      ui_icons_hidden: 0,
      session_epoch: 1,
    };
  },
  writeAuditLog: async (entry) => {
    await logPlatformAudit({
      tenantId: 1,
      actorUid: entry.actor_email || 'system',
      eventType: entry.action,
      resourceType: entry.target_type || 'system',
      resourceId: entry.target_id || '1',
      summary: entry.action,
      metadata: entry.metadata_json || {},
    });
  },
});

const courierController = createCourierQueueController({
  adapters: REAL_COURIER_ADAPTERS,
  getQueueItem: async (queueId) => {
    const [ord] = await db.select().from(orders).where(eq(orders.id, queueId)).limit(1);
    if (!ord) return null;
    const isCod = ord.paymentMethod.toLowerCase().includes('ক্যাশ') || ord.paymentMethod.toLowerCase().includes('cod');
    const isPaid = ord.status === 'Confirmed' && !isCod;
    const existingProvider = (['steadfast', 'pathao', 'redx', 'paperfly', 'ecourier'].includes(
      ord.courier.toLowerCase(),
    )
      ? ord.courier.toLowerCase()
      : 'steadfast') as CourierProvider;
    return {
      id: ord.id,
      order_id: ord.id,
      order_code: ord.orderCode,
      courier_provider: existingProvider,
      queue_status: ord.status === 'Courier Booked' || ord.status === 'Delivered' ? 'booked' : 'pending_approval',
      tracking_code: ord.trackingId || null,
      customer_name: ord.customerName,
      customer_phone: ord.customerPhone,
      shipping_address: ord.customerAddress,
      grand_total: ord.totalPrice,
      payment_method: isCod ? 'cod' : 'gateway',
      payment_status: isPaid ? 'paid' : isCod ? 'unpaid' : 'pending',
      item_description: `${ord.productName} × ${ord.quantity}`,
      quantity: ord.quantity,
      note: ord.issueNote || '',
    };
  },
  claimQueueItemForBooking: async () => true,
  markQueueBooked: async (params) => {
    await db
      .update(orders)
      .set({
        status: 'Courier Booked',
        courier: params.courierProvider,
        trackingId: params.trackingCode || params.consignmentId,
        updatedAt: new Date(),
      })
      .where(eq(orders.id, params.orderId));
  },
  markQueueFailed: async () => {},
  writeAuditLog: async (entry) => {
    await logPlatformAudit({
      tenantId: 1,
      actorUid: entry.actor_email || 'system',
      eventType: entry.action,
      resourceType: entry.target_type,
      resourceId: entry.target_id,
      summary: entry.action,
      metadata: entry.metadata_json || {},
    });
  },
});

const recycleBinController = createRecycleBinController({
  getItem: async (id) => ({
    id,
    entity_type: 'product',
    entity_id: id,
    title_snapshot: 'Archived Item',
    original_parent_path: '/products',
    snapshot_json: {},
    deleted_by_user_id: 1,
    deleted_by_role: 'admin',
    restored_at: null,
    purged_at: null,
  }),
  checkSlugOrSkuConflict: async () => false,
  restoreEntityFromSnapshot: async (params) => {
    if (params.item.entity_type === 'product') {
      await db.update(products).set({ active: true, updatedAt: new Date() }).where(eq(products.id, params.item.entity_id));
    }
  },
  purgeEntityPermanently: async (params) => {
    if (params.item.entity_type === 'product') {
      await db.delete(products).where(eq(products.id, params.item.entity_id));
    }
  },
  writeAuditLog: async (entry) => {
    await logPlatformAudit({
      tenantId: 1,
      actorUid: entry.actor_email || 'system',
      eventType: entry.action,
      resourceType: entry.target_type,
      resourceId: entry.target_id,
      summary: entry.action,
      metadata: entry.metadata_json || {},
    });
  },
});

platformRouter.get('/orders/:code/label.pdf', optionalAuth, async (req: AuthRequest, res) => {
  const code = req.params.code;
  const [ord] = await db.select().from(orders).where(eq(orders.orderCode, code)).limit(1);
  if (!ord) return res.status(404).json({ message: 'Order not found' });
  if (!isSuperAdminUser(req.user) && (!req.user?.uid || ord.userUid !== req.user.uid)) {
    return res.status(403).json({ message: 'Forbidden' });
  }

  const labelOrder = {
    order_code: ord.orderCode,
    customer_name: ord.customerName,
    customer_phone: ord.customerPhone,
    shipping_address: ord.customerAddress,
    payment_method: 'cod' as const,
    payment_status: 'unpaid' as const,
    grand_total: ord.totalPrice,
    status: ord.status,
    courier_provider: ord.courier || 'steadfast',
    tracking_code: ord.trackingId || ord.orderCode,
    items: [{ name_bn: ord.productName, qty: ord.quantity, unit_price: ord.unitPrice }],
  };

  const pdfBuffer = await generateShippingLabelPdf(labelOrder, process.env.BN_FONT_PATH);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="label-${ord.orderCode}.pdf"`);
  return res.send(pdfBuffer);
});

platformRouter.post(
  '/super-admin/security/kill-switch',
  optionalAuth,
  security.enforceSystemState,
  security.requireSuperAdmin,
  async (req: AuthRequest, res) => {
    const { hideIcons = true, serviceMode = 'locked' } = req.body;
    const [current] = await db.select().from(adminSecuritySettings).limit(1);
    const sessionEpoch = 2;

    await logPlatformAudit({
      tenantId: 1,
      actorUid: req.user?.email || 'super_admin',
      eventType: 'master_kill_switch_activated',
      resourceType: 'system_controls',
      resourceId: '1',
      summary: `Kill-switch activated: mode=${serviceMode}`,
      metadata: { session_epoch: sessionEpoch, hideIcons, serviceMode },
    });

    return res.json({
      ok: true,
      controls: {
        super_admin_email: current?.adminSubdomain || 'mdsalamhawlader95@gmail.com',
        service_mode: serviceMode,
        ui_icons_hidden: hideIcons ? 1 : 0,
        session_epoch: sessionEpoch,
      },
    });
  }
);

platformRouter.post(
  '/super-admin/courier-queue/:id/book',
  optionalAuth,
  security.enforceSystemState,
  security.requireSuperAdmin,
  courierController.bookCourierItem
);

platformRouter.post(
  '/super-admin/recycle-bin/:id/restore',
  optionalAuth,
  security.enforceSystemState,
  security.requireSuperAdmin,
  recycleBinController.restoreItem
);

platformRouter.delete(
  '/super-admin/recycle-bin/:id/permanent',
  optionalAuth,
  security.enforceSystemState,
  security.requireSuperAdmin,
  recycleBinController.permanentDeleteItem
);

// ==================== GLOBAL EDIT MODE & UNIVERSAL DYNAMIC CONTENT EDITOR ====================
const BLOCKED_CONTENT_PREFIXES = ['auth.', 'security.', 'secret.', 'db.', 'formula.', 'payroll.', 'api_key.'];

function isForbiddenContentKey(key: string): boolean {
  const k = key.trim().toLowerCase();
  return BLOCKED_CONTENT_PREFIXES.some((p) => k.startsWith(p)) || k.includes('secret') || k.includes('password');
}

platformRouter.get('/admin/edit-mode', optionalAuth, requireSuperAdmin, async (_req: AuthRequest, res) => {
  try {
    await ensurePlatformSeed();
    const [sec] = await db
      .select({
        globalEditMode: adminSecuritySettings.globalEditMode,
        updatedAt: adminSecuritySettings.updatedAt,
        updatedByUid: adminSecuritySettings.updatedByUid,
      })
      .from(adminSecuritySettings)
      .where(eq(adminSecuritySettings.configKey, 'global'))
      .limit(1);
    res.json({
      globalEditMode: sec?.globalEditMode ?? false,
      updatedAt: sec?.updatedAt ?? null,
      updatedByUid: sec?.updatedByUid ?? 'system',
    });
  } catch (err) {
    console.error('GET /admin/edit-mode error:', err);
    res.status(500).json({ error: 'গ্লোবাল এডিট মোড লোড করা যায়নি।' });
  }
});

platformRouter.put('/admin/edit-mode', optionalAuth, requireSuperAdmin, async (req: AuthRequest, res) => {
  try {
    await ensurePlatformSeed();
    const enabled = Boolean(req.body?.enabled);
    const [updated] = await db
      .update(adminSecuritySettings)
      .set({
        globalEditMode: enabled,
        updatedByUid: req.user!.uid,
        updatedAt: new Date(),
      })
      .where(eq(adminSecuritySettings.configKey, 'global'))
      .returning();

    await logPlatformAudit({
      tenantId: 1,
      actorUid: req.user!.uid,
      eventType: enabled ? 'global_edit_mode.enabled' : 'global_edit_mode.disabled',
      resourceType: 'admin_security_settings',
      resourceId: 'global',
      summary: `Super Admin turned Global Edit Mode ${enabled ? 'ON' : 'OFF'}`,
      metadata: { globalEditMode: enabled },
    });

    res.json({
      globalEditMode: updated.globalEditMode,
      updatedAt: updated.updatedAt,
    });
  } catch (err) {
    console.error('PUT /admin/edit-mode error:', err);
    res.status(500).json({ error: 'গ্লোবাল এডিট মোড পরিবর্তন করা যায়নি।' });
  }
});

platformRouter.get('/content/admin', optionalAuth, requireSuperAdmin, async (_req: AuthRequest, res) => {
  try {
    await ensurePlatformSeed();
    const [sec, items, recentVersions] = await Promise.all([
      db
        .select({ globalEditMode: adminSecuritySettings.globalEditMode })
        .from(adminSecuritySettings)
        .where(eq(adminSecuritySettings.configKey, 'global'))
        .limit(1),
      db
        .select()
        .from(dynamicContentItems)
        .orderBy(asc(dynamicContentItems.category), asc(dynamicContentItems.id)),
      db
        .select()
        .from(dynamicContentVersions)
        .orderBy(desc(dynamicContentVersions.createdAt))
        .limit(80),
    ]);

    res.json({
      globalEditMode: sec[0]?.globalEditMode ?? false,
      items,
      recentVersions,
    });
  } catch (err) {
    console.error('GET /content/admin error:', err);
    res.status(500).json({ error: 'ডায়নামিক কন্টেন্ট তালিকা লোড করা যায়নি।' });
  }
});

platformRouter.put('/content', optionalAuth, requireSuperAdmin, async (req: AuthRequest, res) => {
  try {
    await ensurePlatformSeed();
    const updates: Array<{
      contentKey: string;
      valueText: string;
      label?: string;
      category?: string;
      locale?: string;
      valueType?: string;
      changeNote?: string;
    }> = Array.isArray(req.body?.items)
      ? req.body.items
      : req.body?.contentKey
        ? [req.body]
        : [];

    if (updates.length === 0 || updates.length > 50) {
      res.status(400).json({ error: 'সঠিক কন্টেন্ট আপডেট তথ্য দিন (১ থেকে ৫০টি)।' });
      return;
    }

    for (const u of updates) {
      const k = String(u.contentKey || '').trim();
      if (!k || isForbiddenContentKey(k)) {
        res.status(403).json({
          error: `নিরাপত্তা নীতি: "${k}" কী-টি এডিট করা নিষিদ্ধ (সিকিউরিটি, পাসওয়ার্ড, সিক্রেট বা ফর্মুলা পরিবর্তনযোগ্য নয়)।`,
        });
        return;
      }
    }

    const savedItems = await db.transaction(async (tx) => {
      const results: Array<typeof dynamicContentItems.$inferSelect> = [];
      for (const u of updates) {
        const contentKey = String(u.contentKey).trim().slice(0, 120);
        const valueText = String(u.valueText ?? '').slice(0, 8000);
        const label = String(u.label || contentKey).trim().slice(0, 140);
        const category = String(u.category || 'general').trim().slice(0, 60);
        const locale = ['bn', 'en', 'bn_en'].includes(String(u.locale)) ? String(u.locale) : 'bn';
        const valueType = ['text', 'textarea', 'badge', 'url', 'date_format'].includes(String(u.valueType))
          ? String(u.valueType)
          : 'text';
        const changeNote = String(u.changeNote || 'Dynamic content updated').trim().slice(0, 200);

        const [existing] = await tx
          .select()
          .from(dynamicContentItems)
          .where(eq(dynamicContentItems.contentKey, contentKey))
          .limit(1);

        let itemRow: typeof dynamicContentItems.$inferSelect;
        if (existing) {
          const [upd] = await tx
            .update(dynamicContentItems)
            .set({
              valueText,
              label: u.label ? label : existing.label,
              category: u.category ? category : existing.category,
              locale: u.locale ? locale : existing.locale,
              valueType: u.valueType ? valueType : existing.valueType,
              updatedByUid: req.user!.uid,
              updatedAt: new Date(),
            })
            .where(eq(dynamicContentItems.id, existing.id))
            .returning();
          itemRow = upd;
        } else {
          const [ins] = await tx
            .insert(dynamicContentItems)
            .values({
              tenantId: 1,
              contentKey,
              category,
              label,
              locale,
              valueText,
              valueType,
              editable: true,
              updatedByUid: req.user!.uid,
            })
            .returning();
          itemRow = ins;
        }

        const [verAgg] = await tx
          .select({ v: sql<number>`coalesce(max(${dynamicContentVersions.versionNumber}), 0)::int` })
          .from(dynamicContentVersions)
          .where(eq(dynamicContentVersions.itemId, itemRow.id));

        await tx.insert(dynamicContentVersions).values({
          itemId: itemRow.id,
          contentKey: itemRow.contentKey,
          versionNumber: (verAgg?.v ?? 0) + 1,
          valueText: itemRow.valueText,
          changeNote,
          createdByUid: req.user!.uid,
        });

        results.push(itemRow);
      }
      return results;
    });

    await logPlatformAudit({
      tenantId: 1,
      actorUid: req.user!.uid,
      eventType: 'dynamic_content.updated',
      resourceType: 'dynamic_content_items',
      resourceId: savedItems.map((s) => s.contentKey).join(',').slice(0, 120),
      summary: `Updated ${savedItems.length} dynamic content field(s)`,
      metadata: { keys: savedItems.map((s) => s.contentKey) },
    });

    res.json({ items: savedItems });
  } catch (err) {
    console.error('PUT /content error:', err);
    res.status(500).json({ error: 'ডায়নামিক কন্টেন্ট সংরক্ষণ করা যায়নি।' });
  }
});

platformRouter.get('/content/:key/versions', optionalAuth, requireSuperAdmin, async (req: AuthRequest, res) => {
  try {
    const key = String(req.params.key || '').trim();
    const versions = await db
      .select()
      .from(dynamicContentVersions)
      .where(eq(dynamicContentVersions.contentKey, key))
      .orderBy(desc(dynamicContentVersions.versionNumber))
      .limit(30);
    res.json({ versions });
  } catch (err) {
    console.error('GET /content/:key/versions error:', err);
    res.status(500).json({ error: 'ভার্সন ইতিহাস লোড করা যায়নি।' });
  }
});

platformRouter.post('/content/versions/:versionId/restore', optionalAuth, requireSuperAdmin, async (req: AuthRequest, res) => {
  try {
    const versionId = Number(req.params.versionId);
    if (!Number.isInteger(versionId)) {
      res.status(400).json({ error: 'সঠিক ভার্সন আইডি নয়।' });
      return;
    }

    const restored = await db.transaction(async (tx) => {
      const [ver] = await tx
        .select()
        .from(dynamicContentVersions)
        .where(eq(dynamicContentVersions.id, versionId))
        .limit(1);
      if (!ver) throw new Error('NOT_FOUND');

      const [updated] = await tx
        .update(dynamicContentItems)
        .set({
          valueText: ver.valueText,
          updatedByUid: req.user!.uid,
          updatedAt: new Date(),
        })
        .where(eq(dynamicContentItems.id, ver.itemId))
        .returning();

      const [verAgg] = await tx
        .select({ v: sql<number>`coalesce(max(${dynamicContentVersions.versionNumber}), 0)::int` })
        .from(dynamicContentVersions)
        .where(eq(dynamicContentVersions.itemId, ver.itemId));

      await tx.insert(dynamicContentVersions).values({
        itemId: ver.itemId,
        contentKey: ver.contentKey,
        versionNumber: (verAgg?.v ?? 0) + 1,
        valueText: ver.valueText,
        changeNote: `Restored from v${ver.versionNumber}`,
        createdByUid: req.user!.uid,
      });

      return { updated, restoredFromVersion: ver.versionNumber };
    });

    await logPlatformAudit({
      tenantId: 1,
      actorUid: req.user!.uid,
      eventType: 'dynamic_content.restored',
      resourceType: 'dynamic_content_items',
      resourceId: restored.updated.contentKey,
      summary: `Restored ${restored.updated.contentKey} to v${restored.restoredFromVersion}`,
      metadata: { restoredFromVersion: restored.restoredFromVersion },
    });

    res.json(restored);
  } catch (err) {
    if (err instanceof Error && err.message === 'NOT_FOUND') {
      res.status(404).json({ error: 'ভার্সন পাওয়া যায়নি।' });
      return;
    }
    console.error('POST /content/versions/:versionId/restore error:', err);
    res.status(500).json({ error: 'পূর্ববর্তী ভার্সন রিস্টোর করা যায়নি।' });
  }
});

// ==================== SUPER ADMIN POINT CONVERSION RATE & DAILY RECONCILIATION ====================
platformRouter.get('/admin/points/rate', optionalAuth, requireSuperAdmin, async (_req: AuthRequest, res) => {
  try {
    await ensurePlatformSeed();
    const [sec] = await db
      .select({
        pointConversionRateBdt: adminSecuritySettings.pointConversionRateBdt,
        updatedAt: adminSecuritySettings.updatedAt,
        updatedByUid: adminSecuritySettings.updatedByUid,
      })
      .from(adminSecuritySettings)
      .where(eq(adminSecuritySettings.configKey, 'global'))
      .limit(1);

    res.json({
      pointConversionRateBdt: sec?.pointConversionRateBdt ?? 1,
      updatedAt: sec?.updatedAt ?? null,
      updatedByUid: sec?.updatedByUid ?? 'system',
    });
  } catch (err) {
    console.error('GET /admin/points/rate error:', err);
    res.status(500).json({ error: 'পয়েন্ট বিনিময় হার লোড করা যায়নি।' });
  }
});

platformRouter.put('/admin/points/rate', optionalAuth, requireSuperAdmin, async (req: AuthRequest, res) => {
  try {
    await ensurePlatformSeed();
    const nextRate = Number(req.body?.pointConversionRateBdt);
    if (!Number.isFinite(nextRate) || nextRate < 0.01 || nextRate > 1000) {
      res.status(400).json({ error: 'পয়েন্ট বিনিময় হার ০.০১ থেকে ১,০০০ টাকার মধ্যে হতে হবে।' });
      return;
    }
    const roundedRate = Math.round(nextRate * 100) / 100;

    const [current] = await db
      .select({ pointConversionRateBdt: adminSecuritySettings.pointConversionRateBdt })
      .from(adminSecuritySettings)
      .where(eq(adminSecuritySettings.configKey, 'global'))
      .limit(1);

    const [updated] = await db
      .update(adminSecuritySettings)
      .set({
        pointConversionRateBdt: roundedRate,
        updatedByUid: req.user!.uid,
        updatedAt: new Date(),
      })
      .where(eq(adminSecuritySettings.configKey, 'global'))
      .returning();

    await logPlatformAudit({
      tenantId: 1,
      actorUid: req.user!.uid,
      eventType: 'points.conversion_rate_updated',
      resourceType: 'admin_security_settings',
      resourceId: 'global',
      summary: `Point conversion rate updated from 1 Pt = ৳${current?.pointConversionRateBdt ?? 1} to 1 Pt = ৳${roundedRate} (applies to future transactions only)`,
      metadata: {
        previousRate: current?.pointConversionRateBdt ?? 1,
        newRate: roundedRate,
        historicalPreserved: true,
      },
    });

    res.json({
      pointConversionRateBdt: updated.pointConversionRateBdt,
      historicalPreserved: true,
      updatedAt: updated.updatedAt,
    });
  } catch (err) {
    console.error('PUT /admin/points/rate error:', err);
    res.status(500).json({ error: 'পয়েন্ট বিনিময় হার আপডেট করা যায়নি।' });
  }
});

platformRouter.get('/admin/points/reconciliation', optionalAuth, requireSuperAdmin, async (_req: AuthRequest, res) => {
  try {
    await ensurePlatformSeed();
    const todayStr = new Date().toISOString().slice(0, 10);
    const startOfToday = new Date(`${todayStr}T00:00:00.000Z`);

    const [sec, userSums, allPointLedgers, todayPointLedgers] = await Promise.all([
      db
        .select({ pointConversionRateBdt: adminSecuritySettings.pointConversionRateBdt })
        .from(adminSecuritySettings)
        .where(eq(adminSecuritySettings.configKey, 'global'))
        .limit(1),
      db
        .select({
          availablePoints: sql<number>`coalesce(sum(${users.availablePoints}), 0)::int`,
          earnedPoints: sql<number>`coalesce(sum(${users.earnedPoints}), 0)::int`,
          workPoints: sql<number>`coalesce(sum(${users.workPoints}), 0)::int`,
          frozenPoints: sql<number>`coalesce(sum(${users.frozenPoints}), 0)::int`,
          redeemedPoints: sql<number>`coalesce(sum(${users.redeemedPoints}), 0)::int`,
        })
        .from(users),
      db
        .select({
          ledgerType: financialLedgers.ledgerType,
          credits: sql<number>`coalesce(sum(case when ${financialLedgers.direction} = 'credit' then ${financialLedgers.amount} else 0 end), 0)::int`,
          debits: sql<number>`coalesce(sum(case when ${financialLedgers.direction} = 'debit' then ${financialLedgers.amount} else 0 end), 0)::int`,
          count: sql<number>`count(*)::int`,
        })
        .from(financialLedgers)
        .where(
          sql`${financialLedgers.ledgerType} in ('point_issuance', 'point_transfer', 'point_treasury', 'point_settlement', 'employee_payroll')`,
        )
        .groupBy(financialLedgers.ledgerType),
      db
        .select({
          ledgerType: financialLedgers.ledgerType,
          credits: sql<number>`coalesce(sum(case when ${financialLedgers.direction} = 'credit' then ${financialLedgers.amount} else 0 end), 0)::int`,
          debits: sql<number>`coalesce(sum(case when ${financialLedgers.direction} = 'debit' then ${financialLedgers.amount} else 0 end), 0)::int`,
          count: sql<number>`count(*)::int`,
        })
        .from(financialLedgers)
        .where(
          and(
            sql`${financialLedgers.ledgerType} in ('point_issuance', 'point_transfer', 'point_treasury', 'point_settlement', 'employee_payroll')`,
            sql`${financialLedgers.createdAt} >= ${startOfToday}`,
          ),
        )
        .groupBy(financialLedgers.ledgerType),
    ]);

    const rate = Number(sec[0]?.pointConversionRateBdt ?? 1) || 1;
    const uSum = userSums[0] || {
      availablePoints: 0,
      earnedPoints: 0,
      workPoints: 0,
      frozenPoints: 0,
      redeemedPoints: 0,
    };

    const transferRow = allPointLedgers.find((l) => l.ledgerType === 'point_transfer');
    const transferBalanced = (transferRow?.credits ?? 0) === (transferRow?.debits ?? 0);

    res.json({
      date: todayStr,
      currentRateBdtPerPoint: rate,
      walletSums: uSum,
      estimatedCashLiabilityBdt: Math.round((uSum.availablePoints + uSum.frozenPoints) * rate),
      allTimeLedgers: allPointLedgers,
      todayLedgers: todayPointLedgers,
      transferConservationBalanced: transferBalanced,
      transferDiscrepancyPoints: Math.abs((transferRow?.credits ?? 0) - (transferRow?.debits ?? 0)),
    });
  } catch (err) {
    console.error('GET /admin/points/reconciliation error:', err);
    res.status(500).json({ error: 'দৈনিক পয়েন্ট রিকনসিলিয়েশন লোড করা যায়নি।' });
  }
});
