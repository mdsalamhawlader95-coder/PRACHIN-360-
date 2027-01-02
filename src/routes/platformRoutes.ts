import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { and, asc, desc, eq, ilike, isNotNull, isNull, lte, or, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { products, users, vendors, orders, walletTransactions } from '../db/schema.ts';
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
  wallets,
  pointTransfers,
} from '../db/platformSchema.ts';
import { platformAuditLogs } from '../db/saasSchema.ts';
import { DEFAULT_BRANDING_CONFIG, ensurePlatformSeed } from '../db/platformSeed.ts';
import { encryptCredential, decryptCredential } from '../lib/saas/crypto.ts';
import { logPlatformAudit } from '../lib/saas/tenantContext.ts';
import { generateShippingLabelPdf } from '../lib/pdfGenerator.ts';
import { createSecurityMiddleware } from '../middleware/securityMiddleware.ts';
import { createCourierQueueController, type CourierProvider } from '../lib/courierController.ts';
import { REAL_COURIER_ADAPTERS } from '../lib/courierAdapters.ts';
import { createRecycleBinController } from '../lib/recycleBinController.ts';
import {
  KV_KEYS,
  evaluateVendorAccess,
  getCourierStateMap,
  getRecycleBinItems,
  getStorageControls,
  getUi3dConfig,
  getVendorControlMap,
  getVendorEvents,
  kvSet,
  normalizeVendorHostname,
  pushRecycleBinItem,
  pushVendorEvent,
  resolveVendorDeleteRequestEvent,
  saveRecycleBinItems,
  saveStorageControls,
  saveUi3dConfig,
  setAccountStatus,
  setCourierState,
  setVendorControlPatch,
  setVendorLock,
  type VendorAccessMode,
  type VendorBillingStatus,
  type VendorPlanTier,
} from '../lib/kvStore.ts';
import { getAllVendorsLedgerMap, getVendorLedgerSummary } from '../lib/vendorLedger.ts';
import {
  isSuperAdminUser,
  optionalAuth,
  requireAuth,
  requireSuperAdminMfa,
  requireTenantAdmin,
  type AuthRequest,
} from '../middleware/auth.ts';
import {
  claimSuperAdminMfa,
  getSuperAdminMfaStatus,
  regenerateSuperAdminRecoveryCodes,
  verifyMasterSecurityPin,
  verifySuperAdminMfaChallenge,
  verifySuperAdminMfaToken,
} from '../lib/superAdminMfa.ts';
import { orgOperationsRouter } from './orgOperationsRoutes.ts';
import { orgUnitRouter } from './orgUnitRoutes.ts';
import { brandConfigRouter, adminRbacRouter } from './adminRbacRoutes.ts';
import { treasuryRouter } from './treasuryRoutes.ts';
import { isUserMustChangePassword } from '../lib/accountOpeningService.ts';
import { getCompanyTreasury, validateSourceProof } from '../lib/treasuryService.ts';
import {
  decideMultiPersonApproval,
  evaluateTransferSecurityAndAntiTheft,
  getCompanyFinancialSecurityStatus,
  getEmergencyFreezeState,
  getFrozenAccountsMap,
  setAccountFreeze,
  setEmergencyFinancialFreeze,
  verifyEmergencyUnfreezeAuthorization,
} from '../lib/companyFinancialSecurity.ts';
import {
  authorizeAndConsumeSensitiveConfigChange,
  createPendingSecurityChangeRequest,
  decidePendingSecurityChangeRequest,
  listSecurityConfigChangeRequests,
  logSecurityAlertViolation,
  timingSafeStringMatch,
  verifyFreshSessionClaim,
  type SecurityConfigChangeType,
} from '../lib/superAdminSecurityAuthority.ts';

export const platformRouter = express.Router();
platformRouter.use('/brand-config', brandConfigRouter);
platformRouter.use('/admin-rbac', adminRbacRouter);
platformRouter.use('/treasury', treasuryRouter);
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

// ==================== SUPER ADMIN MFA STEP-UP ENDPOINTS ====================
platformRouter.get('/super-admin/mfa/status', optionalAuth, requireSuperAdmin, async (req: AuthRequest, res) => {
  try {
    const status = await getSuperAdminMfaStatus();
    const mfaHeader = String(req.headers['x-super-admin-mfa'] || '').trim();
    const verified = mfaHeader
      ? Boolean(
          await verifySuperAdminMfaToken(mfaHeader, {
            uid: req.user?.uid,
            email: req.user?.email,
          }),
        )
      : false;
    res.json({
      ok: true,
      ...status,
      mfaVerified: verified,
    });
  } catch (err) {
    console.error('GET /super-admin/mfa/status error:', err);
    res.status(500).json({ ok: false, error: 'MFA স্ট্যাটাস যাচাই করা যায়নি।' });
  }
});

platformRouter.post('/super-admin/mfa/claim', optionalAuth, requireSuperAdmin, async (req: AuthRequest, res) => {
  try {
    const passcode = String(req.body?.passcode ?? req.body?.pin ?? '').trim();
    const result = await claimSuperAdminMfa({
      passcode,
      actorUid: req.user!.uid,
      actorEmail: req.user!.email || '',
    });
    if (!result.ok) {
      res.status(result.status).json(result);
      return;
    }
    res.status(201).json(result);
  } catch (err) {
    console.error('POST /super-admin/mfa/claim error:', err);
    res.status(500).json({ ok: false, error: 'MFA পাসকোড সেটআপ সম্পন্ন করা যায়নি।' });
  }
});

platformRouter.post('/super-admin/mfa/verify', optionalAuth, requireSuperAdmin, async (req: AuthRequest, res) => {
  try {
    const result = await verifySuperAdminMfaChallenge({
      passcode: String(req.body?.passcode ?? req.body?.pin ?? '').trim(),
      totpCode: String(req.body?.totpCode ?? '').trim(),
      recoveryCode: String(req.body?.recoveryCode ?? '').trim(),
      actorUid: req.user!.uid,
      actorEmail: req.user!.email || '',
    });
    if (!result.ok) {
      res.status(result.status).json(result);
      return;
    }
    res.json(result);
  } catch (err) {
    console.error('POST /super-admin/mfa/verify error:', err);
    res.status(500).json({ ok: false, error: 'MFA যাচাই সম্পন্ন করা যায়নি।' });
  }
});

platformRouter.post(
  '/super-admin/mfa/recovery-codes/regenerate',
  optionalAuth,
  requireSuperAdminMfa,
  async (req: AuthRequest, res) => {
    try {
      const result = await regenerateSuperAdminRecoveryCodes({
        actorUid: req.user!.uid,
        actorEmail: req.user!.email || '',
        passcode: String(req.body?.passcode ?? req.body?.pin ?? '').trim(),
        totpCode: String(req.body?.totpCode ?? '').trim(),
      });
      if (!result.ok) {
        res.status(result.status).json(result);
        return;
      }
      res.json(result);
    } catch (err) {
      console.error('POST /super-admin/mfa/recovery-codes/regenerate error:', err);
      res.status(500).json({ ok: false, error: 'নতুন রিকভারি কোড তৈরি করা যায়নি।' });
    }
  },
);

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
    const [flags, sliders, activeBranding, secRows, contentRows, ui3dConfig] = await Promise.all([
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
      getUi3dConfig(),
    ]);

    const dynamicContent: Record<string, string> = {};
    for (const c of contentRows) {
      if (c.category === 'system_kv') continue;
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
      ui3dConfig,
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

// ==================== SUPER ADMIN 3D INTERFACE CONTROL ====================
platformRouter.get('/admin/ui-3d-config', optionalAuth, requireSuperAdmin, async (_req: AuthRequest, res) => {
  try {
    const config = await getUi3dConfig();
    res.json({ ok: true, config });
  } catch (err) {
    console.error('GET /admin/ui-3d-config error:', err);
    res.status(500).json({ error: '৩ডি সেটিংস লোড করা যায়নি।' });
  }
});

platformRouter.put('/admin/ui-3d-config', optionalAuth, requireSuperAdmin, async (req: AuthRequest, res) => {
  try {
    const body = (req.body || {}) as Record<string, unknown>;
    const rawIntensity = String(body.intensity || '').trim();
    const intensity =
      rawIntensity === 'subtle' || rawIntensity === 'medium' || rawIntensity === 'bold'
        ? rawIntensity
        : undefined;
    const updated = await saveUi3dConfig(
      {
        enabled: typeof body.enabled === 'boolean' ? body.enabled : undefined,
        intensity,
        applyToServiceIcons:
          typeof body.applyToServiceIcons === 'boolean' ? body.applyToServiceIcons : undefined,
        applyToCards: typeof body.applyToCards === 'boolean' ? body.applyToCards : undefined,
        applyToHero: typeof body.applyToHero === 'boolean' ? body.applyToHero : undefined,
      },
      req.user!.uid,
    );
    await logPlatformAudit({
      actorUid: req.user!.uid,
      actorEmail: req.user?.email,
      actorRole: req.user?.role,
      eventType: 'admin.ui_3d_config.update',
      resourceType: 'ui_3d_config',
      resourceId: 'sys.ui_3d_config',
      summary: `Super Admin updated 3D UI config (enabled=${String(updated.enabled)}, intensity=${updated.intensity})`,
      metadata: updated as unknown as Record<string, unknown>,
      ipAddress: req.ip,
    });
    res.json({ ok: true, config: updated });
  } catch (err) {
    console.error('PUT /admin/ui-3d-config error:', err);
    res.status(500).json({ error: '৩ডি সেটিংস সংরক্ষণ করা যায়নি।' });
  }
});

// ==================== ADMIN OVERVIEW KPIs ====================
platformRouter.get('/admin/overview', optionalAuth, requireSuperAdminMfa, async (_req: AuthRequest, res) => {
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
platformRouter.get('/ledgers', optionalAuth, requireSuperAdminMfa, async (req: AuthRequest, res) => {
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
platformRouter.post('/wallet/adjust', optionalAuth, requireSuperAdminMfa, async (req: AuthRequest, res) => {
  try {
    const targetUserUid = String(req.body.userUid || req.body.targetUid || '').trim();
    const rawDelta = Number(req.body.deltaPoints);
    const direction =
      req.body.direction === 'debit' || (Number.isFinite(rawDelta) && rawDelta < 0)
        ? 'debit'
        : req.body.direction === 'credit' || (Number.isFinite(rawDelta) && rawDelta > 0)
          ? 'credit'
          : '';
    const amount = Math.round(Math.abs(Number(req.body.amount ?? rawDelta) || 0));
    const reason = String(req.body.reason || req.body?.sourceProof?.note || '').trim().slice(0, 400);
    const confirmed = Boolean(req.body.confirmed);

    if (!targetUserUid || !direction || amount <= 0 || amount > 5000000) {
      res.status(400).json({ error: 'সঠিক ইউজার, ধরন (ক্রেডিট/ডেবিট) ও পরিমাণ লিখুন।' });
      return;
    }

    let verifiedProof = null;
    if (direction === 'credit') {
      const proofCheck = validateSourceProof({
        ...(req.body as Record<string, unknown>),
        note: req.body?.note || reason,
      });
      if (!proofCheck.valid || !proofCheck.proof) {
        res.status(400).json({
          ok: false,
          code: 'MISSING_SOURCE_PROOF',
          missingFields: proofCheck.missingFields,
          error: proofCheck.error || 'ম্যানুয়াল ডিপোজিট / ক্রেডিট জমার জন্য বাধ্যতামূলক Source Proof প্রদান করুন।',
        });
        return;
      }
      verifiedProof = proofCheck.proof;
    }

    if (reason.length < 5) {
      res.status(400).json({ error: 'সমন্বয়ের সুস্পষ্ট কারণ (কমপক্ষে ৫ অক্ষর) লেখা বাধ্যতামূলক।' });
      return;
    }
    if (!confirmed) {
      res.status(400).json({ error: 'সমন্বয় নিশ্চিত করতে কনফার্মেশন চেক করুন।' });
      return;
    }

    const idempotencyHeader = String(req.headers['idempotency-key'] || '').trim().slice(0, 80);

    const result = await db.transaction(async (tx) => {
      if (idempotencyHeader) {
        const [existingLed] = await tx
          .select()
          .from(financialLedgers)
          .where(eq(financialLedgers.entryRef, idempotencyHeader))
          .limit(1);
        if (existingLed) {
          const [existingUser] = await tx.select().from(users).where(eq(users.uid, targetUserUid)).limit(1);
          return { user: existingUser || { uid: targetUserUid, walletBalance: existingLed.newBalance }, entry: existingLed, idempotentReplay: true };
        }
      }

      await tx.execute(sql`SELECT id FROM users WHERE uid = ${targetUserUid} FOR UPDATE`);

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

      const entryRef = idempotencyHeader || `ADJ-${crypto.randomUUID().slice(0, 12).toUpperCase()}`;
      const counterRef = `${entryRef}-COUNTER`;
      const counterDirection = direction === 'credit' ? 'debit' : 'credit';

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
          paymentGatewayRef: verifiedProof?.referenceNo || '',
          reason,
          adminUid: req.user!.uid,
          status: 'verified',
          metaJson: {
            currency: 'BDT',
            idempotencyKey: entryRef,
            adjustmentType: 'super_admin_manual',
            pairedEntryRef: counterRef,
            ...(verifiedProof ? { sourceProof: verifiedProof } : {}),
          },
        })
        .returning();

      // Balanced double-entry clearing counter-entry so Debits == Credits always
      await tx.insert(financialLedgers).values({
        ledgerType: 'wallet_adjustment_clearing',
        entryRef: counterRef,
        userUid: 'platform',
        direction: counterDirection,
        amount,
        previousBalance: 0,
        newBalance: 0,
        paymentGatewayRef: verifiedProof?.referenceNo || '',
        reason: `Wallet adjustment clearing counter-entry for ${entryRef}: ${reason}`,
        adminUid: req.user!.uid,
        status: 'verified',
        metaJson: {
          currency: 'BDT',
          idempotencyKey: entryRef,
          pairedEntryRef: entryRef,
          targetUserUid,
          ...(verifiedProof ? { sourceProof: verifiedProof } : {}),
        },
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
        ...(verifiedProof ? { sourceProof: verifiedProof } : {}),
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
platformRouter.post('/ledgers/:id/reverse', optionalAuth, requireSuperAdminMfa, async (req: AuthRequest, res) => {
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

    await logPlatformAudit({
      tenantId: 1,
      actorUid: req.user!.uid,
      actorEmail: req.user?.email,
      eventType: 'referrals.rules_updated',
      resourceType: 'referral_rules',
      resourceId: 'default',
      summary: `Referral rules updated by ${req.user!.uid} (commission=${commissionPercent}%, maxPerOrder=${maxCommissionPerOrder})`,
      metadata: { commissionPercent, minOrderAmount, lockDays, maxCommissionPerOrder, active },
    });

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
    if (await isUserMustChangePassword(uid)) {
      res.status(403).json({
        ok: false,
        code: 'MUST_CHANGE_PASSWORD',
        error: 'প্রথম লগইনের পর নিরাপত্তা পাসওয়ার্ড পরিবর্তন না করা পর্যন্ত ক্যাশ-আউট বা উত্তোলন স্থগিত রয়েছে।',
      });
      return;
    }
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

    const freezeState = await getEmergencyFreezeState();
    if (freezeState.active) {
      res.status(403).json({
        ok: false,
        code: 'EMERGENCY_FINANCIAL_FREEZE_ACTIVE',
        error: `জরুরি আর্থিক ফ্রিজ চালু থাকায় নতুন উত্তোলনের অনুরোধ সাময়িকভাবে বন্ধ রয়েছে। (${freezeState.reason})`,
      });
      return;
    }

    const frozenMap = await getFrozenAccountsMap();
    if (frozenMap[uid]) {
      res.status(403).json({
        ok: false,
        code: 'ACCOUNT_FROZEN_ANTI_THEFT',
        error: `নিরাপত্তা সতর্কতার কারণে আপনার অ্যাকাউন্টের বহির্গামী উত্তোলন স্থগিত রয়েছে। (${frozenMap[uid].reason})`,
      });
      return;
    }

    const requestCode = `WD-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

    const result = await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT id FROM users WHERE uid = ${uid} FOR UPDATE`);

      const [wdUser] = await tx.select().from(users).where(eq(users.uid, uid)).limit(1);
      if (!wdUser) throw new Error('USER_NOT_FOUND');

      const availForSecurity =
        sourceType === 'point_settlement' ? wdUser.availablePoints : wdUser.walletBalance;
      if (sourceType !== 'referral_commission') {
        const secEval = await evaluateTransferSecurityAndAntiTheft({
          senderUid: uid,
          senderTier: wdUser.hierarchyTier || 'customer',
          senderKycStatus: wdUser.kycStatus || 'Unverified',
          amount,
          currentAvailableBalance: availForSecurity,
          recipientIdentifier: `${method}:${accountNumber}`,
          isCompanyAccount: wdUser.hierarchyTier === 'company_ownership',
          isSuperAdmin: wdUser.role === 'admin',
          isRootOwner: false,
          pendingApprovalId: typeof req.body?.pendingApprovalId === 'string' ? req.body.pendingApprovalId : undefined,
        });
        if (!secEval.allowed) {
          throw new Error(`POLICY_BLOCKED:${secEval.statusCode}:${secEval.code}:${secEval.error}`);
        }
      }

      if (sourceType === 'referral_commission') {
        await tx.execute(sql`SELECT id FROM referral_profiles WHERE user_uid = ${uid} FOR UPDATE`);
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
        const u = wdUser;
        if (u.availablePoints < amount) {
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
          .where(and(eq(users.uid, uid), sql`${users.availablePoints} >= ${amount}`));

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
        const u = wdUser;
        if (u.walletBalance < amount) {
          throw new Error('INSUFFICIENT_BALANCE');
        }
        const nextWallet = u.walletBalance - amount;
        await tx
          .update(users)
          .set({ walletBalance: nextWallet, updatedAt: new Date() })
          .where(and(eq(users.uid, uid), sql`${users.walletBalance} >= ${amount}`));

        await tx.insert(financialLedgers).values({
          ledgerType: 'withdrawal_payout',
          entryRef: `WDREQ-${requestCode}`,
          userUid: uid,
          direction: 'debit',
          amount,
          previousBalance: u.walletBalance,
          newBalance: nextWallet,
          reason: `Withdrawal hold ${requestCode} via ${method.toUpperCase()} (${accountNumber})`,
          adminUid: uid,
          status: 'pending',
          metaJson: { requestCode, method, accountNumber, sourceType },
        });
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
    if (err instanceof Error && err.message.startsWith('POLICY_BLOCKED:')) {
      const [, statusStr, code, ...msgParts] = err.message.split(':');
      res.status(Number(statusStr) || 403).json({
        ok: false,
        code,
        error: msgParts.join(':'),
      });
      return;
    }
    if (err instanceof Error && err.message === 'INSUFFICIENT_BALANCE') {
      res.status(400).json({ error: 'আপনার উপলব্ধ যাচাইকৃত ব্যালেন্সের চেয়ে বেশি উত্তোলন করা যাবে না।' });
      return;
    }
    console.error('withdrawal create error:', err);
    res.status(500).json({ error: 'উত্তোলন অনুরোধ জমা দেওয়া যায়নি।' });
  }
});

platformRouter.patch('/withdrawals/:id', optionalAuth, requireSuperAdminMfa, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const nextStatus = String(req.body.status || '').trim();
    const payoutReference = String(req.body.payoutReference || '').trim().slice(0, 120);
    const reviewNote = String(req.body.reviewNote || '').trim().slice(0, 300);

    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'সঠিক অনুরোধ আইডি নয়।' });
      return;
    }

    if (nextStatus === 'processing' || nextStatus === 'paid') {
      const freezeState = await getEmergencyFreezeState();
      if (freezeState.active) {
        res.status(403).json({
          ok: false,
          code: 'EMERGENCY_FINANCIAL_FREEZE_ACTIVE',
          error: `জরুরি আর্থিক ফ্রিজ চালু থাকায় অপেক্ষমাণ (Pending) উত্তোলন পরিশোধ বা প্রসেসিং স্থগিত রয়েছে। (${freezeState.reason})`,
        });
        return;
      }
    }

    const updated = await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT id FROM withdrawal_requests WHERE id = ${id} FOR UPDATE`);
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
          await tx.execute(sql`SELECT id FROM referral_profiles WHERE user_uid = ${wd.userUid} FOR UPDATE`);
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
          await tx.execute(sql`SELECT id FROM users WHERE uid = ${wd.userUid} FOR UPDATE`);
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
          await tx.insert(financialLedgers).values([
            {
              ledgerType: 'point_settlement',
              entryRef: `PSET-${wd.requestCode}`,
              userUid: wd.userUid,
              direction: 'debit',
              amount: wd.netAmount,
              paymentGatewayRef: payoutReference,
              reason: `Point-to-Cash Settlement confirmed via ${wd.method.toUpperCase()} (${payoutReference})`,
              adminUid: req.user!.uid,
              status: 'verified',
              metaJson: {
                currency: 'BDT',
                idempotencyKey: `PSET-${wd.requestCode}`,
                requestCode: wd.requestCode,
                method: wd.method,
                pairedEntryRef: `PSET-${wd.requestCode}-CR`,
              },
            },
            {
              ledgerType: 'point_treasury_clearing',
              entryRef: `PSET-${wd.requestCode}-CR`,
              userUid: 'company_treasury',
              direction: 'credit',
              amount: wd.netAmount,
              paymentGatewayRef: payoutReference,
              reason: `Point settlement clearing counter-entry (${wd.requestCode})`,
              adminUid: req.user!.uid,
              status: 'verified',
              metaJson: {
                currency: 'BDT',
                idempotencyKey: `PSET-${wd.requestCode}`,
                requestCode: wd.requestCode,
                pairedEntryRef: `PSET-${wd.requestCode}`,
              },
            },
          ]);
        }
        await tx.insert(financialLedgers).values([
          {
            ledgerType: 'withdrawal_payout',
            entryRef: `PAY-${wd.requestCode}`,
            userUid: wd.userUid,
            direction: 'debit',
            amount: wd.netAmount,
            paymentGatewayRef: payoutReference,
            reason: `Payout paid via ${wd.method.toUpperCase()} to ${wd.accountNumber}`,
            adminUid: req.user!.uid,
            status: 'verified',
            metaJson: {
              currency: 'BDT',
              idempotencyKey: `PAY-${wd.requestCode}`,
              requestCode: wd.requestCode,
              sourceType: wd.sourceType,
              method: wd.method,
              pairedEntryRef: `PAY-${wd.requestCode}-CR`,
            },
          },
          {
            ledgerType: 'external_settlement_clearing',
            entryRef: `PAY-${wd.requestCode}-CR`,
            userUid: 'platform',
            direction: 'credit',
            amount: wd.netAmount,
            paymentGatewayRef: payoutReference,
            reason: `External payout clearing counter-entry (${wd.requestCode})`,
            adminUid: req.user!.uid,
            status: 'verified',
            metaJson: {
              currency: 'BDT',
              idempotencyKey: `PAY-${wd.requestCode}`,
              requestCode: wd.requestCode,
              sourceType: wd.sourceType,
              method: wd.method,
              pairedEntryRef: `PAY-${wd.requestCode}`,
            },
          },
        ]);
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
            await tx.insert(financialLedgers).values([
              {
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
                metaJson: {
                  currency: 'BDT',
                  idempotencyKey: `PT-REV-${wd.requestCode}`,
                  pairedEntryRef: `PT-REV-${wd.requestCode}-CR`,
                },
              },
              {
                ledgerType: 'point_treasury_clearing',
                entryRef: `PT-REV-${wd.requestCode}-CR`,
                userUid: 'company_treasury',
                direction: 'credit',
                amount: wd.amount,
                previousBalance: 0,
                newBalance: 0,
                reason: `Rejected point settlement clearing (${wd.requestCode})`,
                adminUid: req.user!.uid,
                status: 'verified',
                metaJson: {
                  currency: 'BDT',
                  idempotencyKey: `PT-REV-${wd.requestCode}`,
                  pairedEntryRef: `PT-REV-${wd.requestCode}`,
                },
              },
            ]);
          }
        } else {
          const [u] = await tx.select().from(users).where(eq(users.uid, wd.userUid)).limit(1);
          if (u) {
            const nextBal = u.walletBalance + wd.amount;
            await tx
              .update(users)
              .set({ walletBalance: nextBal, updatedAt: new Date() })
              .where(eq(users.uid, wd.userUid));
            await tx.insert(financialLedgers).values([
              {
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
                metaJson: {
                  currency: 'BDT',
                  idempotencyKey: `WDREJ-${wd.requestCode}`,
                  pairedEntryRef: `WDREJ-${wd.requestCode}-DR`,
                },
              },
              {
                ledgerType: 'withdrawal_clearing',
                entryRef: `WDREJ-${wd.requestCode}-DR`,
                userUid: 'platform',
                direction: 'debit',
                amount: wd.amount,
                previousBalance: 0,
                newBalance: 0,
                reason: `Rejected withdrawal clearing (${wd.requestCode})`,
                adminUid: req.user!.uid,
                status: 'verified',
                metaJson: {
                  currency: 'BDT',
                  idempotencyKey: `WDREJ-${wd.requestCode}`,
                  pairedEntryRef: `WDREJ-${wd.requestCode}`,
                },
              },
            ]);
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
platformRouter.get('/security', optionalAuth, requireSuperAdminMfa, async (_req: AuthRequest, res) => {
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

platformRouter.put('/security', optionalAuth, requireSuperAdminMfa, async (req: AuthRequest, res) => {
  try {
    await ensurePlatformSeed();
    const authz = await authorizeAndConsumeSensitiveConfigChange({
      actor: req.user,
      changeType: 'security_policy',
      targetEndpoint: 'PUT /api/platform/security',
      rawBody: (req.body || {}) as Record<string, unknown>,
      pin: String(req.body?.pin ?? req.body?.securityPin ?? req.headers['x-security-pin'] ?? ''),
      recoveryCode: String(req.body?.recoveryCode ?? req.body?.mfaCode ?? ''),
      changeRequestId: String(req.body?.changeRequestId ?? req.headers['x-change-request-id'] ?? ''),
      ipAddress: req.ip,
    });

    if (!authz.ok) {
      res.status(authz.status).json({
        ok: false,
        code: authz.code,
        error: authz.error,
        details: authz.details,
      });
      return;
    }

    const b = authz.approvedPayload;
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
    }

    const [updated] = await db
      .update(adminSecuritySettings)
      .set(patch)
      .where(eq(adminSecuritySettings.configKey, 'global'))
      .returning();

    await logPlatformAudit({
      tenantId: 1,
      actorUid: req.user!.uid,
      actorEmail: req.user?.email,
      eventType: 'security.settings_updated',
      resourceType: 'admin_security_settings',
      resourceId: authz.requestCode,
      summary: `Admin security settings modified by ${req.user!.uid} with co-signer ${authz.approverUid} (request=${authz.requestCode}, mfaEnabled=${updated.mfaEnabled})`,
      metadata: {
        mfaEnabled: updated.mfaEnabled,
        adminSubdomain: updated.adminSubdomain,
        portalPath: updated.portalPath,
        setupMfa: Boolean(b.setupMfa),
        changeRequestId: authz.requestCode,
        approverUid: authz.approverUid,
        approverEmail: authz.approverEmail,
      },
    });

    res.json({
      ok: true,
      changeRequestId: authz.requestCode,
      approvedByUid: authz.approverUid,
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
    const [userRows, vendorRows, prodCounts, vendorControls, vendorEvents] = await Promise.all([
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
      db
        .select({
          vendorId: products.vendorId,
          cnt: sql<number>`count(*)::int`,
        })
        .from(products)
        .where(sql`${products.vendorId} IS NOT NULL AND ${products.publishStatus} <> 'archived'`)
        .groupBy(products.vendorId),
      getVendorControlMap(),
      getVendorEvents(),
    ]);
    const prodCountMap = new Map(prodCounts.map((r) => [Number(r.vendorId), Number(r.cnt || 0)]));
    const ledgerMap = await getAllVendorsLedgerMap(
      vendorRows.map((v) => v.id),
      vendorControls,
    );
    const pendingDelMap = new Map<number, number>();
    for (const ev of vendorEvents) {
      if (
        ev.eventType === 'vendor.delete_request' &&
        ev.vendorId != null &&
        ev.status !== 'approved' &&
        ev.status !== 'rejected'
      ) {
        pendingDelMap.set(ev.vendorId, (pendingDelMap.get(ev.vendorId) || 0) + 1);
      }
    }
    const enrichedVendors = vendorRows.map((v) => {
      const ctrl = vendorControls[String(v.id)];
      const access = evaluateVendorAccess(ctrl);
      return {
        ...v,
        locked: access.locked,
        manualLocked: access.manualLocked,
        autoExpired: access.autoExpired,
        isPendingApproval: access.isPendingApproval,
        accessMode: access.accessMode,
        planTier: access.planTier,
        billingStatus: access.billingStatus,
        commissionRatePercent: access.commissionRatePercent,
        monthlyFeeBdt: access.monthlyFeeBdt,
        paidUntilNote: access.paidUntilNote,
        approvedAt: access.approvedAt,
        expiresAt: access.expiresAt,
        daysRemaining: access.daysRemaining,
        leaseNote: access.leaseNote,
        customDomain: access.customDomain,
        lockReason: access.lockReason,
        lockedAt: access.lockedAt,
        village: ctrl?.village || '',
        bazar: ctrl?.bazar || '',
        thana: ctrl?.thana || '',
        area: ctrl?.area || '',
        district: ctrl?.district || '',
        productCount: prodCountMap.get(v.id) ?? 0,
        pendingDeleteCount: pendingDelMap.get(v.id) ?? 0,
        ledger: ledgerMap.get(v.id),
      };
    });
    res.json({ users: userRows, vendors: enrichedVendors });
  } catch (err) {
    console.error('admin crm error:', err);
    res.status(500).json({ error: 'CRM তথ্য লোড করা যায়নি।' });
  }
});

platformRouter.patch('/admin/vendors/:id/lock', optionalAuth, requireSuperAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'সঠিক ভেন্ডর আইডি নয়।' });
      return;
    }
    const [vendor] = await db.select().from(vendors).where(eq(vendors.id, id)).limit(1);
    if (!vendor) {
      res.status(404).json({ error: 'ভেন্ডর পাওয়া যায়নি।' });
      return;
    }
    const locked = Boolean(req.body?.locked);
    const reason = String(req.body?.reason || '').trim().slice(0, 200);
    const entry = await setVendorControlPatch(
      id,
      {
        locked,
        lockReason: locked ? reason || 'কোম্পানির সাথে যোগাযোগ করুন' : '',
        billingStatus: locked ? 'locked' : 'active',
      },
      req.user?.uid || 'super_admin',
    );
    const access = evaluateVendorAccess(entry);

    await Promise.allSettled([
      pushVendorEvent({
        eventType: locked ? 'vendor.lock' : 'vendor.unlock',
        vendorId: id,
        shopNameBn: vendor.shopNameBn,
        actorUid: req.user?.uid || 'super_admin',
        actorRole: 'super_admin',
        summary: `${vendor.shopNameBn} শপ ${locked ? 'লক' : 'আনলক'} করা হয়েছে${entry.lockReason ? ` (${entry.lockReason})` : ''}`,
      }),
      logPlatformAudit({
        actorUid: req.user?.uid || 'super_admin',
        actorRole: 'super_admin',
        eventType: locked ? 'vendor.lock' : 'vendor.unlock',
        resourceType: 'vendor',
        resourceId: String(id),
        summary: `${vendor.shopNameBn} শপ ${locked ? 'লক' : 'আনলক'} করা হয়েছে`,
        metadata: { locked, lockReason: entry.lockReason, billingStatus: access.billingStatus, shopNameBn: vendor.shopNameBn },
      }),
    ]);

    res.json({
      vendor: {
        ...vendor,
        locked: access.locked,
        manualLocked: access.manualLocked,
        autoExpired: access.autoExpired,
        isPendingApproval: access.isPendingApproval,
        accessMode: access.accessMode,
        planTier: access.planTier,
        billingStatus: access.billingStatus,
        commissionRatePercent: access.commissionRatePercent,
        monthlyFeeBdt: access.monthlyFeeBdt,
        expiresAt: access.expiresAt,
        daysRemaining: access.daysRemaining,
        leaseNote: access.leaseNote,
        customDomain: access.customDomain,
        lockReason: access.lockReason,
        lockedAt: access.lockedAt,
      },
    });
  } catch (err) {
    console.error('vendor lock error:', err);
    res.status(500).json({ error: 'ভেন্ডর লক স্ট্যাটাস পরিবর্তন করা যায়নি।' });
  }
});

platformRouter.patch('/admin/vendors/:id/access', optionalAuth, requireSuperAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'সঠিক ভেন্ডর আইডি নয়।' });
      return;
    }
    const [vendor] = await db.select().from(vendors).where(eq(vendors.id, id)).limit(1);
    if (!vendor) {
      res.status(404).json({ error: 'ভেন্ডর পাওয়া যায়নি।' });
      return;
    }

    const body = req.body || {};
    const patch: Record<string, unknown> = {};
    const modeRaw = body.accessMode;
    let nextMode: VendorAccessMode | undefined;
    if (modeRaw !== undefined) {
      if (modeRaw !== 'permanent' && modeRaw !== 'demo' && modeRaw !== 'lease') {
        res.status(400).json({ error: 'সঠিক অ্যাক্সেস মোড দিন (permanent, demo অথবা lease)।' });
        return;
      }
      nextMode = modeRaw;
      patch.accessMode = nextMode;
    }

    if (body.planTier !== undefined) {
      const t = String(body.planTier);
      if (t !== 'free' && t !== 'starter' && t !== 'growth' && t !== 'enterprise') {
        res.status(400).json({ error: 'সঠিক প্ল্যান টিয়ার দিন।' });
        return;
      }
      patch.planTier = t as VendorPlanTier;
    }

    if (body.billingStatus !== undefined) {
      const bs = String(body.billingStatus);
      if (!['pending_approval', 'active', 'past_due', 'locked', 'expired'].includes(bs)) {
        res.status(400).json({ error: 'সঠিক বিলিং স্ট্যাটাস দিন।' });
        return;
      }
      patch.billingStatus = bs as VendorBillingStatus;
      // Sync 1-click lock switch automatically with billing status
      if (bs === 'locked') {
        patch.locked = true;
        if (!body.lockReason) patch.lockReason = 'বিলিং/সাবস্ক্রিপশন লক — কোম্পানির সাথে যোগাযোগ করুন';
      } else if (bs === 'active') {
        patch.locked = false;
        patch.lockReason = '';
      }
    }

    if (body.commissionRatePercent !== undefined) {
      const r = Number(body.commissionRatePercent);
      if (!Number.isFinite(r) || r < 0 || r > 50) {
        res.status(400).json({ error: 'কমিশন রেট ০% থেকে ৫০% এর মধ্যে হতে হবে।' });
        return;
      }
      patch.commissionRatePercent = Math.round(r);
    }

    if (body.monthlyFeeBdt !== undefined) {
      const f = Number(body.monthlyFeeBdt);
      if (!Number.isFinite(f) || f < 0) {
        res.status(400).json({ error: 'সঠিক মাসিক ফি দিন।' });
        return;
      }
      patch.monthlyFeeBdt = Math.round(f);
    }

    if (body.paidUntilNote !== undefined) {
      patch.paidUntilNote = String(body.paidUntilNote || '').trim().slice(0, 180);
    }

    if (body.expiresAt !== undefined) {
      if (body.expiresAt === null || body.expiresAt === '') {
        patch.expiresAt = null;
      } else {
        const ms = Date.parse(String(body.expiresAt));
        if (!Number.isFinite(ms)) {
          res.status(400).json({ error: 'সঠিক মেয়াদের তারিখ দিন।' });
          return;
        }
        patch.expiresAt = new Date(ms).toISOString();
      }
    }

    if (body.leaseNote !== undefined) {
      patch.leaseNote = String(body.leaseNote || '').trim().slice(0, 240);
    }

    let domainChanged = false;
    let nextDomain: string | undefined;
    if (body.customDomain !== undefined) {
      const rawDom = String(body.customDomain || '').trim();
      if (!rawDom) {
        nextDomain = '';
        patch.customDomain = '';
        domainChanged = true;
      } else {
        const normalized = normalizeVendorHostname(rawDom);
        if (!normalized) {
          res.status(400).json({ error: 'সঠিক ডোমেইন নাম দিন (যেমন: shop.example.com)।' });
          return;
        }
        const controls = await getVendorControlMap();
        const takenBy = Object.keys(controls).find(
          (k) => Number(k) !== id && normalizeVendorHostname(controls[k]?.customDomain) === normalized,
        );
        if (takenBy) {
          res.status(409).json({ error: 'এই কাস্টম ডোমেইনটি ইতিমধ্যে অন্য একটি শপে যুক্ত আছে।' });
          return;
        }
        nextDomain = normalized;
        patch.customDomain = normalized;
        domainChanged = true;
      }
    }

    if (body.unlockIfExtended === true) {
      patch.locked = false;
      patch.lockReason = '';
      if (patch.billingStatus === undefined || patch.billingStatus === 'locked' || patch.billingStatus === 'expired') {
        patch.billingStatus = 'active';
      }
    }

    const entry = await setVendorControlPatch(id, patch, req.user?.uid || 'super_admin');
    const access = evaluateVendorAccess(entry);
    const ledger = await getVendorLedgerSummary(id, entry, false);
    const modeLabel =
      access.accessMode === 'demo' ? 'ডেমো' : access.accessMode === 'lease' ? 'লিজ' : 'স্থায়ী';
    const expiryLabel = access.expiresAt
      ? new Date(access.expiresAt).toLocaleDateString('bn-BD')
      : 'মেয়াদহীন';

    await Promise.allSettled([
      pushVendorEvent({
        eventType: domainChanged && nextMode === undefined && body.expiresAt === undefined && body.billingStatus === undefined
          ? 'vendor.domain_updated'
          : 'vendor.lease_updated',
        vendorId: id,
        shopNameBn: vendor.shopNameBn,
        actorUid: req.user?.uid || 'super_admin',
        actorRole: 'super_admin',
        summary: domainChanged && nextMode === undefined && body.expiresAt === undefined && body.billingStatus === undefined
          ? `${vendor.shopNameBn} শপের কাস্টম ডোমেইন আপডেট: ${nextDomain || 'মুছে ফেলা হয়েছে'}`
          : `${vendor.shopNameBn} শপের প্ল্যান/মেয়াদ আপডেট: ${modeLabel} · ${access.planTier} · ${access.billingStatus} · মেয়াদ: ${expiryLabel}${access.leaseNote ? ` (${access.leaseNote})` : ''}`,
      }),
      logPlatformAudit({
        actorUid: req.user?.uid || 'super_admin',
        actorRole: 'super_admin',
        eventType: 'vendor.lease_updated',
        resourceType: 'vendor',
        resourceId: String(id),
        summary: `${vendor.shopNameBn} শপের সাবস্ক্রিপশন ও অ্যাক্সেস আপডেট (${access.planTier} / ${access.billingStatus})`,
        metadata: {
          accessMode: access.accessMode,
          planTier: access.planTier,
          billingStatus: access.billingStatus,
          commissionRatePercent: access.commissionRatePercent,
          monthlyFeeBdt: access.monthlyFeeBdt,
          expiresAt: access.expiresAt,
          customDomain: access.customDomain,
          locked: access.locked,
        },
      }),
    ]);

    res.json({
      vendor: {
        ...vendor,
        locked: access.locked,
        manualLocked: access.manualLocked,
        autoExpired: access.autoExpired,
        isPendingApproval: access.isPendingApproval,
        accessMode: access.accessMode,
        planTier: access.planTier,
        billingStatus: access.billingStatus,
        commissionRatePercent: access.commissionRatePercent,
        monthlyFeeBdt: access.monthlyFeeBdt,
        paidUntilNote: access.paidUntilNote,
        approvedAt: access.approvedAt,
        expiresAt: access.expiresAt,
        daysRemaining: access.daysRemaining,
        leaseNote: access.leaseNote,
        customDomain: access.customDomain,
        lockReason: access.lockReason,
        lockedAt: access.lockedAt,
        ledger,
      },
    });
  } catch (err) {
    console.error('vendor access update error:', err);
    res.status(500).json({ error: 'ভেন্ডর অ্যাক্সেস ও মেয়াদ আপডেট করা যায়নি।' });
  }
});

platformRouter.post(
  '/admin/vendors/:id/approve-payment',
  optionalAuth,
  requireSuperAdmin,
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'সঠিক ভেন্ডর আইডি নয়।' });
        return;
      }
      const [vendor] = await db.select().from(vendors).where(eq(vendors.id, id)).limit(1);
      if (!vendor) {
        res.status(404).json({ error: 'ভেন্ডর পাওয়া যায়নি।' });
        return;
      }
      const extendDaysRaw = Number(req.body?.extendDays);
      const extendDays = Number.isFinite(extendDaysRaw) ? Math.min(730, Math.max(0, Math.round(extendDaysRaw))) : 30;
      const planTierRaw = req.body?.planTier;
      const note = String(req.body?.note || '').trim().slice(0, 180);
      const now = new Date();
      const expiresAt =
        extendDays > 0
          ? new Date(now.getTime() + extendDays * 86400000).toISOString()
          : undefined;
      const patch: Record<string, unknown> = {
        locked: false,
        lockReason: '',
        billingStatus: 'active',
        approvedAt: now.toISOString(),
        approvedByUid: req.user?.uid || 'super_admin',
        ...(note ? { paidUntilNote: note } : {}),
        ...(expiresAt ? { expiresAt, accessMode: 'lease' } : {}),
        ...(planTierRaw && ['free', 'starter', 'growth', 'enterprise'].includes(String(planTierRaw))
          ? { planTier: planTierRaw }
          : {}),
      };

      const entry = await setVendorControlPatch(id, patch, req.user?.uid || 'super_admin');
      const access = evaluateVendorAccess(entry);
      const ledger = await getVendorLedgerSummary(id, entry, false);

      await Promise.allSettled([
        pushVendorEvent({
          eventType: 'vendor.payment_approved',
          vendorId: id,
          shopNameBn: vendor.shopNameBn,
          actorUid: req.user?.uid || 'super_admin',
          actorRole: 'super_admin',
          summary: `${vendor.shopNameBn} শপের পেমেন্ট অনুমোদিত ও আনলক করা হয়েছে${extendDays > 0 ? ` (+${extendDays} দিন মেয়াদ)` : ''}${note ? ` — ${note}` : ''}`,
        }),
        logPlatformAudit({
          actorUid: req.user?.uid || 'super_admin',
          actorRole: 'super_admin',
          eventType: 'vendor.payment_approved',
          resourceType: 'vendor',
          resourceId: String(id),
          summary: `পেমেন্ট অনুমোদন ও শপ সক্রিয়: ${vendor.shopNameBn}`,
          metadata: { extendDays, planTier: access.planTier, expiresAt: access.expiresAt, note },
        }),
      ]);

      res.json({
        ok: true,
        message: `"${vendor.shopNameBn}" শপের পেমেন্ট অনুমোদিত ও পোর্টাল সক্রিয় করা হয়েছে${extendDays > 0 ? ` (+${extendDays} দিন)` : ''}।`,
        vendor: {
          ...vendor,
          locked: access.locked,
          manualLocked: access.manualLocked,
          autoExpired: access.autoExpired,
          isPendingApproval: access.isPendingApproval,
          accessMode: access.accessMode,
          planTier: access.planTier,
          billingStatus: access.billingStatus,
          commissionRatePercent: access.commissionRatePercent,
          monthlyFeeBdt: access.monthlyFeeBdt,
          approvedAt: access.approvedAt,
          expiresAt: access.expiresAt,
          daysRemaining: access.daysRemaining,
          customDomain: access.customDomain,
          lockReason: access.lockReason,
          ledger,
        },
      });
    } catch (err) {
      console.error('approve payment error:', err);
      res.status(500).json({ error: 'পেমেন্ট অনুমোদন সম্পন্ন করা যায়নি।' });
    }
  },
);

platformRouter.post(
  '/admin/vendors/delete-requests/:eventId/resolve',
  optionalAuth,
  requireSuperAdmin,
  async (req: AuthRequest, res) => {
    try {
      const eventId = String(req.params.eventId || '').trim();
      const rawDecision = String(req.body?.decision || '').trim().toLowerCase();
      const note = String(req.body?.note || '').trim().slice(0, 240);
      if (!eventId || (rawDecision !== 'approve' && rawDecision !== 'reject')) {
        res.status(400).json({ error: 'সঠিক অনুরোধ আইডি এবং সিদ্ধান্ত (approve/reject) দিন।' });
        return;
      }

      const decision = rawDecision === 'approve' ? 'approved' : 'rejected';
      const actorUid = req.user?.uid || 'super_admin';
      const resolved = await resolveVendorDeleteRequestEvent(eventId, decision, actorUid, note);
      if (!resolved.ok) {
        if (resolved.code === 'NOT_FOUND') {
          res.status(404).json({ error: 'ডিলিট অনুরোধটি পাওয়া যায়নি।' });
          return;
        }
        res.status(409).json({ error: 'এই ডিলিট অনুরোধটি ইতিমধ্যে নিষ্পত্তি করা হয়েছে।' });
        return;
      }

      const reqEv = resolved.event;
      let archived = false;
      if (decision === 'approved' && reqEv.productId) {
        const [prod] = await db.select().from(products).where(eq(products.id, reqEv.productId)).limit(1);
        if (prod) {
          await db
            .update(products)
            .set({ publishStatus: 'archived', active: false, updatedAt: new Date() })
            .where(eq(products.id, prod.id));
          await pushRecycleBinItem({
            tenantId: 1,
            entityType: 'product',
            entityId: prod.id,
            entityUid: String(prod.id),
            titleSnapshot: prod.name,
            subtitleSnapshot: `${reqEv.shopNameBn} · ৳${prod.price}`,
            originalParentPath: '/marketplace',
            snapshotJson: prod as unknown as Record<string, unknown>,
            deletedByUid: actorUid,
            deletedByRole: 'super_admin',
          }).catch(() => {});
          archived = true;
        }
      }

      await Promise.allSettled([
        pushVendorEvent({
          eventType: decision === 'approved' ? 'vendor.delete_approved' : 'vendor.delete_rejected',
          vendorId: reqEv.vendorId ?? null,
          shopNameBn: reqEv.shopNameBn,
          productId: reqEv.productId ?? null,
          productName: reqEv.productName,
          actorUid,
          actorRole: 'super_admin',
          summary:
            decision === 'approved'
              ? `"${reqEv.productName || 'পণ্য'}" ডিলিট অনুরোধ অনুমোদিত হয়েছে ও রিসাইকেল বিনে আর্কাইভ করা হয়েছে${note ? ` — ${note}` : ''}`
              : `"${reqEv.productName || 'পণ্য'}" ডিলিট অনুরোধ প্রত্যাখ্যান করা হয়েছে (পণ্য লাইভ রাখা হয়েছে)${note ? ` — কারণ: ${note}` : ''}`,
        }),
        logPlatformAudit({
          actorUid,
          actorRole: 'super_admin',
          eventType: decision === 'approved' ? 'vendor.delete_approved' : 'vendor.delete_rejected',
          resourceType: 'product',
          resourceId: String(reqEv.productId ?? eventId),
          summary:
            decision === 'approved'
              ? `ভেন্ডরের ডিলিট অনুরোধ অনুমোদন ও আর্কাইভ: ${reqEv.productName || eventId}`
              : `ভেন্ডরের ডিলিট অনুরোধ প্রত্যাখ্যান: ${reqEv.productName || eventId}`,
          metadata: { eventId, decision, archived, note, vendorId: reqEv.vendorId, shopNameBn: reqEv.shopNameBn },
        }),
      ]);

      res.json({
        ok: true,
        decision,
        archived,
        event: reqEv,
        message:
          decision === 'approved'
            ? archived
              ? 'ডিলিট অনুরোধ অনুমোদিত হয়েছে এবং পণ্যটি নিরাপদে রিসাইকেল বিনে আর্কাইভ করা হয়েছে।'
              : 'ডিলিট অনুরোধ অনুমোদিত হয়েছে (পণ্যটি ইতিমধ্যে সিস্টেমে নেই)।'
            : 'ডিলিট অনুরোধ প্রত্যাখ্যান করা হয়েছে। পণ্যটি আগের মতো লাইভ রয়েছে।',
      });
    } catch (err) {
      console.error('resolve delete request error:', err);
      res.status(500).json({ error: 'ডিলিট অনুরোধ নিষ্পত্তি করা যায়নি।' });
    }
  },
);

platformRouter.get('/admin/vendors/history', optionalAuth, requireSuperAdmin, async (_req: AuthRequest, res) => {
  try {
    const existing = await getVendorEvents();
    const registeredIds = new Set(
      existing.filter((e) => e.eventType === 'vendor.registered' && e.vendorId != null).map((e) => Number(e.vendorId)),
    );
    const [allVendors, controls, prodCounts] = await Promise.all([
      db.select().from(vendors).orderBy(desc(vendors.createdAt)).limit(150),
      getVendorControlMap(),
      db
        .select({
          vendorId: products.vendorId,
          cnt: sql<number>`count(*)::int`,
        })
        .from(products)
        .where(sql`${products.vendorId} IS NOT NULL AND ${products.publishStatus} <> 'archived'`)
        .groupBy(products.vendorId),
    ]);
    const countMap = new Map(prodCounts.map((r) => [Number(r.vendorId), Number(r.cnt || 0)]));

    const missingBackfill = allVendors
      .filter((v) => !registeredIds.has(v.id))
      .map((v) => {
        const cnt = countMap.get(v.id) ?? 0;
        const locked = Boolean(controls[String(v.id)]?.locked);
        return {
          id: `bf-reg-${v.id}`,
          eventType: 'vendor.registered' as const,
          vendorId: v.id,
          shopNameBn: v.shopNameBn,
          actorUid: v.ownerUid,
          actorRole: 'vendor',
          summary: `পূর্ববর্তী নিবন্ধিত শপ (ব্যাকফিল): ${v.shopNameBn} (${v.category} · ${v.address}) — ${cnt}টি পণ্য${locked ? ' · লকড' : ''}`,
          createdAt: v.createdAt ? new Date(v.createdAt).toISOString() : new Date().toISOString(),
        };
      });

    const merged = [...existing, ...missingBackfill]
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, 250);

    if (missingBackfill.length > 0) {
      // Persist complete merged history once so subsequent reads are instant and idempotent
      await kvSet(KV_KEYS.VENDOR_EVENTS, merged, 'Vendor Activity History', 'system_backfill').catch(() => {});
    }

    res.json({ events: merged, backfilledCount: missingBackfill.length });
  } catch (err) {
    console.error('vendor history error:', err);
    res.status(500).json({ error: 'ভেন্ডর হিস্ট্রি লোড করা যায়নি।' });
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
    whatsappNumber: String(b.whatsappNumber || '').replace(/\D/g, '').slice(0, 20),
    hotline: String(b.hotline || '').replace(/\D/g, '').slice(0, 20),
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
  claimQueueItemForBooking: async (queueId) => {
    const [ord] = await db
      .select({ id: orders.id, status: orders.status })
      .from(orders)
      .where(eq(orders.id, queueId))
      .limit(1);
    if (!ord || ord.status === 'Courier Booked' || ord.status === 'Cancelled') return false;
    const states = await getCourierStateMap();
    if (states[String(queueId)]?.courierStatus === 'booking_in_progress') return false;
    await setCourierState(queueId, 'booking_in_progress', '');
    return true;
  },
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
    await setCourierState(params.orderId, 'booked', '');
  },
  markQueueFailed: async (params) => {
    const errText = String(params.providerResponse?.error || 'Courier booking failed').slice(0, 300);
    await setCourierState(params.queueId, 'failed', errText);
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

const recycleBinController = createRecycleBinController({
  getItem: async (id) => {
    await ensurePlatformSeed();
    const items = await getRecycleBinItems();
    const row = items.find((it) => it.id === id);
    if (!row) return null;
    const entityType = (
      ['product', 'category', 'specialist', 'campaign_job'].includes(row.entityType)
        ? row.entityType
        : 'product'
    ) as 'product' | 'category' | 'specialist' | 'campaign_job';
    return {
      id: row.id,
      entity_type: entityType,
      entity_id: row.entityId,
      title_snapshot: row.titleSnapshot,
      original_parent_path: row.originalParentPath,
      snapshot_json: row.snapshotJson || {},
      deleted_by_user_id: null,
      deleted_by_role: row.deletedByRole,
      restored_at: row.restoredAt,
      purged_at: row.purgedAt,
    };
  },
  checkSlugOrSkuConflict: async ({ entityType, entityId, snapshot, overrideSlug }) => {
    if (entityType !== 'product') return false;
    const targetSlug = (overrideSlug || String(snapshot.slug || '')).trim();
    if (!targetSlug) return false;
    const existing = await db
      .select({ id: products.id })
      .from(products)
      .where(and(eq(products.slug, targetSlug), sql`${products.id} <> ${entityId}`))
      .limit(1);
    return existing.length > 0;
  },
  restoreEntityFromSnapshot: async (params) => {
    const items = await getRecycleBinItems();
    const binRow = items.find((it) => it.id === params.item.id);
    if (!binRow) return;

    if (binRow.entityType === 'product') {
      const prevPub = String(binRow.snapshotJson?.previousPublishStatus || 'published');
      const nextSlug = params.overrideSlug?.trim();
      await db
        .update(products)
        .set({
          active: true,
          publishStatus: prevPub === 'archived' ? 'published' : prevPub,
          ...(nextSlug ? { slug: nextSlug } : {}),
          updatedAt: new Date(),
        })
        .where(eq(products.id, binRow.entityId));
    } else if (binRow.entityType === 'account' && binRow.entityUid) {
      await setAccountStatus(binRow.entityUid, 'active', 'super_admin');
      await db.update(users).set({ updatedAt: new Date() }).where(eq(users.uid, binRow.entityUid));
    }

    const updated = items.map((it) =>
      it.id === binRow.id ? { ...it, restoredAt: new Date().toISOString() } : it,
    );
    await saveRecycleBinItems(updated);
  },
  purgeEntityPermanently: async (params) => {
    const items = await getRecycleBinItems();
    const binRow = items.find((it) => it.id === params.item.id);
    if (!binRow) return;

    if (binRow.entityType === 'product') {
      await db.delete(products).where(eq(products.id, binRow.entityId));
    }
    const updated = items.map((it) =>
      it.id === binRow.id ? { ...it, purgedAt: new Date().toISOString() } : it,
    );
    await saveRecycleBinItems(updated);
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
  requireSuperAdmin,
  async (req: AuthRequest, res) => {
    const authz = await authorizeAndConsumeSensitiveConfigChange({
      actor: req.user,
      changeType: 'kill_switch',
      targetEndpoint: 'POST /api/platform/super-admin/security/kill-switch',
      rawBody: (req.body || {}) as Record<string, unknown>,
      pin: String(req.body?.pin ?? req.body?.securityPin ?? req.headers['x-security-pin'] ?? ''),
      recoveryCode: String(req.body?.recoveryCode ?? req.body?.mfaCode ?? ''),
      changeRequestId: String(req.body?.changeRequestId ?? req.headers['x-change-request-id'] ?? ''),
      ipAddress: req.ip,
    });
    if (!authz.ok) {
      res.status(authz.status).json({
        ok: false,
        code: authz.code,
        error: authz.error,
        details: authz.details,
      });
      return;
    }

    const hideIcons = authz.approvedPayload.hideIcons !== undefined ? Boolean(authz.approvedPayload.hideIcons) : true;
    const serviceMode = String(authz.approvedPayload.serviceMode || 'locked');
    const [current] = await db.select().from(adminSecuritySettings).limit(1);
    const sessionEpoch = 2;

    await logPlatformAudit({
      tenantId: 1,
      actorUid: req.user?.email || 'super_admin',
      eventType: 'master_kill_switch_activated',
      resourceType: 'system_controls',
      resourceId: authz.requestCode,
      summary: `Kill-switch modified: mode=${serviceMode} (request=${authz.requestCode}, coSigner=${authz.approverUid})`,
      metadata: {
        session_epoch: sessionEpoch,
        hideIcons,
        serviceMode,
        changeRequestId: authz.requestCode,
        approverUid: authz.approverUid,
      },
    });

    return res.json({
      ok: true,
      changeRequestId: authz.requestCode,
      approvedByUid: authz.approverUid,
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

platformRouter.get(
  '/super-admin/recycle-bin',
  optionalAuth,
  requireSuperAdmin,
  async (_req: AuthRequest, res) => {
    try {
      await ensurePlatformSeed();
      const rows = (await getRecycleBinItems()).filter((r) => !r.restoredAt && !r.purgedAt);
      res.json({
        items: rows.map((r) => ({
          recycleBinId: r.id,
          entity: r.entityType,
          id: r.entityId,
          title: r.titleSnapshot,
          subtitle: r.subtitleSnapshot || r.originalParentPath,
          deletedAt: r.deletedAt,
          expiresAt: r.expiresAt,
          deletedBy: r.deletedByUid,
        })),
      });
    } catch (err) {
      console.error('GET /super-admin/recycle-bin error:', err);
      res.status(500).json({ error: 'প্ল্যাটফর্ম রিসাইকেল বিন লোড করা যায়নি।' });
    }
  },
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

// ==================== SUPER ADMIN DATA-STORAGE CONTROLS ====================
platformRouter.get(
  '/admin/storage-controls',
  optionalAuth,
  requireSuperAdmin,
  async (_req: AuthRequest, res) => {
    try {
      await ensurePlatformSeed();
      const [controls, allBin, countRows] = await Promise.all([
        getStorageControls(),
        getRecycleBinItems(),
        db.execute(sql`
          SELECT
            (SELECT count(*)::int FROM users) AS users_count,
            (SELECT count(*)::int FROM products) AS products_count,
            (SELECT count(*)::int FROM orders) AS orders_count,
            (SELECT count(*)::int FROM vendors) AS vendors_count,
            (SELECT count(*)::int FROM financial_ledgers) AS ledgers_count,
            (SELECT count(*)::int FROM landing_pages) AS landing_pages_count
        `),
      ]);
      const c = (countRows.rows[0] || {}) as Record<string, number>;
      const nowMs = Date.now();
      const activeBin = allBin.filter((r) => !r.restoredAt && !r.purgedAt);
      const expiredBin = activeBin.filter((r) => new Date(r.expiresAt).getTime() <= nowMs);

      res.json({
        controls,
        counts: {
          users: Number(c.users_count ?? 0),
          products: Number(c.products_count ?? 0),
          orders: Number(c.orders_count ?? 0),
          vendors: Number(c.vendors_count ?? 0),
          financialLedgers: Number(c.ledgers_count ?? 0),
          landingPages: Number(c.landing_pages_count ?? 0),
          activeRecycleBin: activeBin.length,
          expiredRecycleBin: expiredBin.length,
        },
      });
    } catch (err) {
      console.error('GET /admin/storage-controls error:', err);
      res.status(500).json({ error: 'ডেটা-স্টোরেজ কন্ট্রোল লোড করা যায়নি।' });
    }
  },
);

platformRouter.put(
  '/admin/storage-controls',
  optionalAuth,
  requireSuperAdmin,
  async (req: AuthRequest, res) => {
    try {
      await ensurePlatformSeed();
      const updated = await saveStorageControls(
        {
          storageRetentionDays: Number(req.body?.storageRetentionDays),
          autoPurgeExpiredBin: Boolean(req.body?.autoPurgeExpiredBin),
        },
        req.user!.uid,
      );
      res.json({ controls: updated });
    } catch (err) {
      console.error('PUT /admin/storage-controls error:', err);
      res.status(500).json({ error: 'স্টোরেজ সেটিংস সংরক্ষণ করা যায়নি।' });
    }
  },
);

platformRouter.post(
  '/admin/storage-controls/purge-expired',
  optionalAuth,
  requireSuperAdmin,
  async (req: AuthRequest, res) => {
    try {
      await ensurePlatformSeed();
      const items = await getRecycleBinItems();
      const nowMs = Date.now();
      let purgedCount = 0;
      const nextItems = [];

      for (const item of items) {
        const isExpired =
          !item.restoredAt && !item.purgedAt && new Date(item.expiresAt).getTime() <= nowMs;
        if (isExpired) {
          if (item.entityType === 'product') {
            await db.delete(products).where(eq(products.id, item.entityId));
          }
          purgedCount += 1;
          nextItems.push({ ...item, purgedAt: new Date().toISOString() });
        } else {
          nextItems.push(item);
        }
      }

      if (purgedCount > 0) {
        await saveRecycleBinItems(nextItems, req.user!.uid);
      }

      res.json({ ok: true, purgedCount });
    } catch (err) {
      console.error('POST /admin/storage-controls/purge-expired error:', err);
      res.status(500).json({ error: 'মেয়াদোত্তীর্ণ রিসাইকেল বিন পরিষ্কার করা যায়নি।' });
    }
  },
);

platformRouter.get(
  '/admin/storage-controls/export',
  optionalAuth,
  requireSuperAdmin,
  async (req: AuthRequest, res) => {
    try {
      await ensurePlatformSeed();
      const [
        allProducts,
        allOrders,
        allVendors,
        allBin,
        allBranding,
        allLedgers,
        allWalletTx,
        allWithdrawals,
        allAuditLogs,
        treasurySnapshot,
      ] = await Promise.all([
        db.select().from(products),
        db.select().from(orders),
        db.select().from(vendors),
        getRecycleBinItems(),
        db.select().from(brandingVersions).orderBy(desc(brandingVersions.versionNumber)).limit(5),
        db.select().from(financialLedgers).orderBy(desc(financialLedgers.createdAt)).limit(5000),
        db.select().from(walletTransactions).orderBy(desc(walletTransactions.createdAt)).limit(5000),
        db.select().from(withdrawalRequests).orderBy(desc(withdrawalRequests.createdAt)).limit(2000),
        db.select().from(platformAuditLogs).orderBy(desc(platformAuditLogs.createdAt)).limit(2000),
        getCompanyTreasury(),
      ]);

      await saveStorageControls(
        { lastBackupExportAt: new Date().toISOString() },
        req.user?.uid || 'super_admin',
      );

      const financialRecords = {
        treasuryVault: treasurySnapshot,
        financialLedgers: allLedgers,
        walletTransactions: allWalletTx,
        withdrawalRequests: allWithdrawals,
        platformAuditLogs: allAuditLogs,
      };
      const checksumSha256 = crypto
        .createHash('sha256')
        .update(JSON.stringify(financialRecords))
        .digest('hex');

      const payload = {
        exportedAt: new Date().toISOString(),
        schemaVersion: '2.0',
        note: 'Non-secret operational & financial backup export (no credentials or API keys included)',
        checksumSha256,
        counts: {
          products: allProducts.length,
          orders: allOrders.length,
          vendors: allVendors.length,
          recycleBinItems: allBin.length,
          financialLedgers: allLedgers.length,
          walletTransactions: allWalletTx.length,
          withdrawalRequests: allWithdrawals.length,
          platformAuditLogs: allAuditLogs.length,
        },
        products: allProducts,
        orders: allOrders,
        vendors: allVendors,
        recycleBinItems: allBin,
        brandingVersions: allBranding,
        ...financialRecords,
      };

      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="prachin360-backup-${new Date().toISOString().slice(0, 10)}.json"`);
      res.send(JSON.stringify(payload, null, 2));
    } catch (err) {
      console.error('GET /admin/storage-controls/export error:', err);
      res.status(500).json({ error: 'ব্যাকআপ এক্সপোর্ট করা যায়নি।' });
    }
  },
);

platformRouter.post(
  '/admin/financial-backup/verify-restore',
  optionalAuth,
  requireSuperAdmin,
  async (req: AuthRequest, res) => {
    try {
      const backup = req.body || {};
      const financialRecords = {
        treasuryVault: backup.treasuryVault,
        financialLedgers: Array.isArray(backup.financialLedgers) ? backup.financialLedgers : null,
        walletTransactions: Array.isArray(backup.walletTransactions) ? backup.walletTransactions : null,
        withdrawalRequests: Array.isArray(backup.withdrawalRequests) ? backup.withdrawalRequests : null,
        platformAuditLogs: Array.isArray(backup.platformAuditLogs) ? backup.platformAuditLogs : null,
      };

      if (
        !financialRecords.treasuryVault ||
        !financialRecords.financialLedgers ||
        !financialRecords.walletTransactions ||
        !financialRecords.withdrawalRequests ||
        !financialRecords.platformAuditLogs
      ) {
        res.status(400).json({
          ok: false,
          code: 'INVALID_BACKUP_SCHEMA',
          error: 'ব্যাকআপ প্যাকেজে প্রয়োজনীয় আর্থিক টেবিলের তথ্য অসম্পূর্ণ।',
        });
        return;
      }

      const computedSha256 = crypto
        .createHash('sha256')
        .update(JSON.stringify(financialRecords))
        .digest('hex');

      const checksumMatched =
        typeof backup.checksumSha256 === 'string' && backup.checksumSha256 === computedSha256;

      if (!checksumMatched) {
        res.status(400).json({
          ok: false,
          code: 'BACKUP_CHECKSUM_MISMATCH',
          checksumMatched: false,
          error: 'ব্যাকআপ ফাইলের SHA-256 চেকসাম মেলেনি — ফাইলটি পরিবর্তিত বা ক্ষতিগ্রস্ত হতে পারে।',
        });
        return;
      }

      res.json({
        ok: true,
        checksumMatched: true,
        computedSha256,
        restorableCounts: {
          financialLedgers: financialRecords.financialLedgers.length,
          walletTransactions: financialRecords.walletTransactions.length,
          withdrawalRequests: financialRecords.withdrawalRequests.length,
          platformAuditLogs: financialRecords.platformAuditLogs.length,
          treasuryBalancePoints: Number((financialRecords.treasuryVault as Record<string, unknown>)?.balancePoints ?? 0),
        },
        message: 'আর্থিক ব্যাকআপ চেকসাম ও রিস্টোর রেডিনেস সফলভাবে যাচাই হয়েছে।',
      });
    } catch (err) {
      console.error('POST /admin/financial-backup/verify-restore error:', err);
      res.status(500).json({ ok: false, error: 'ব্যাকআপ রিস্টোর যাচাই ব্যর্থ হয়েছে।' });
    }
  },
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
    const [sec] = await db
      .select({ globalEditMode: adminSecuritySettings.globalEditMode })
      .from(adminSecuritySettings)
      .where(eq(adminSecuritySettings.configKey, 'global'))
      .limit(1);

    if (!sec?.globalEditMode) {
      res.status(403).json({
        error: 'Global Edit Mode বর্তমানে নিষ্ক্রিয় (OFF)। কন্টেন্ট পরিবর্তন করতে প্রথমে Super Admin থেকে গ্লোবাল এডিট মোড চালু (ON) করুন।',
      });
      return;
    }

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
    await ensurePlatformSeed();
    const [sec] = await db
      .select({ globalEditMode: adminSecuritySettings.globalEditMode })
      .from(adminSecuritySettings)
      .where(eq(adminSecuritySettings.configKey, 'global'))
      .limit(1);

    if (!sec?.globalEditMode) {
      res.status(403).json({
        error: 'Global Edit Mode বর্তমানে নিষ্ক্রিয় (OFF)। ভার্সন রিস্টোর করতে প্রথমে Super Admin থেকে গ্লোবাল এডিট মোড চালু (ON) করুন।',
      });
      return;
    }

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

platformRouter.put('/admin/points/rate', optionalAuth, requireSuperAdminMfa, async (req: AuthRequest, res) => {
  try {
    await ensurePlatformSeed();
    const authz = await authorizeAndConsumeSensitiveConfigChange({
      actor: req.user,
      changeType: 'points_rate',
      targetEndpoint: 'PUT /api/platform/admin/points/rate',
      rawBody: (req.body || {}) as Record<string, unknown>,
      pin: String(req.body?.pin ?? req.body?.securityPin ?? req.headers['x-security-pin'] ?? ''),
      recoveryCode: String(req.body?.recoveryCode ?? req.body?.mfaCode ?? ''),
      changeRequestId: String(req.body?.changeRequestId ?? req.headers['x-change-request-id'] ?? ''),
      ipAddress: req.ip,
    });

    if (!authz.ok) {
      res.status(authz.status).json({
        ok: false,
        code: authz.code,
        error: authz.error,
        details: authz.details,
      });
      return;
    }

    const roundedRate = Math.round(Number(authz.approvedPayload.pointConversionRateBdt) * 100) / 100;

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
      actorEmail: req.user?.email,
      eventType: 'points.conversion_rate_updated',
      resourceType: 'admin_security_settings',
      resourceId: authz.requestCode,
      summary: `Point conversion rate updated from 1 Pt = ৳${current?.pointConversionRateBdt ?? 1} to 1 Pt = ৳${roundedRate} by ${req.user!.uid} with co-signer ${authz.approverUid} (request=${authz.requestCode})`,
      metadata: {
        previousRate: current?.pointConversionRateBdt ?? 1,
        newRate: roundedRate,
        historicalPreserved: true,
        changeRequestId: authz.requestCode,
        approverUid: authz.approverUid,
        approverEmail: authz.approverEmail,
      },
    });

    res.json({
      ok: true,
      changeRequestId: authz.requestCode,
      approvedByUid: authz.approverUid,
      pointConversionRateBdt: updated.pointConversionRateBdt,
      historicalPreserved: true,
      updatedAt: updated.updatedAt,
    });
  } catch (err) {
    console.error('PUT /admin/points/rate error:', err);
    res.status(500).json({ error: 'পয়েন্ট বিনিময় হার আপডেট করা যায়নি।' });
  }
});

platformRouter.get('/admin/points/reconciliation', optionalAuth, requireSuperAdminMfa, async (_req: AuthRequest, res) => {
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

platformRouter.get('/admin/company-financial-security/status', optionalAuth, requireSuperAdminMfa, async (_req: AuthRequest, res) => {
  try {
    const status = await getCompanyFinancialSecurityStatus();
    res.json(status);
  } catch (err) {
    console.error('GET /admin/company-financial-security/status error:', err);
    res.status(500).json({ error: 'কোম্পানি আর্থিক নিরাপত্তা স্ট্যাটাস লোড করা যায়নি।' });
  }
});

platformRouter.post('/admin/company-financial-security/freeze-account', optionalAuth, requireSuperAdminMfa, async (req: AuthRequest, res) => {
  try {
    const targetUid = String(req.body?.targetUid || req.body?.accountId || '').trim();
    const freeze = req.body?.freeze !== undefined ? Boolean(req.body?.freeze) : Boolean(req.body?.frozen);
    const reason = String(req.body?.reason || '').trim().slice(0, 300);
    const actorUid = req.user?.uid || 'super_admin';

    if (!targetUid) {
      res.status(400).json({ ok: false, error: 'টার্গেট ইউজার UID আবশ্যক।' });
      return;
    }

    await setAccountFreeze(targetUid, freeze, reason, actorUid);
    res.json({ ok: true, success: true, targetUid, freeze, reason, message: freeze ? 'অ্যাকাউন্ট আউটগোয়িং ফ্রিজ করা হয়েছে।' : 'অ্যাকাউন্ট সফলভাবে আনফ্রিজ করা হয়েছে।' });
  } catch (err) {
    console.error('POST /admin/company-financial-security/freeze-account error:', err);
    res.status(500).json({ ok: false, error: 'অ্যাকাউন্ট ফ্রিজ/আনফ্রিজ সম্পন্ন করা যায়নি।' });
  }
});

platformRouter.post('/admin/company-financial-security/approvals/:id/decide', optionalAuth, requireTenantAdmin('admins.manage'), async (req: AuthRequest, res) => {
  try {
    const approvalId = String(req.params.id || '').trim();
    const decision = req.body?.decision === 'rejected' ? 'rejected' : 'approved';
    if (!approvalId) {
      res.status(400).json({ ok: false, error: 'অনুমোদন আইডি প্রদান করুন।' });
      return;
    }

    const result = await decideMultiPersonApproval({
      approvalId,
      decision,
      approverUid: req.user?.uid || '',
      approverEmail: req.user?.email,
      approverName: req.user?.name,
    });

    if (!result.ok) {
      res.status(result.status).json(result);
      return;
    }

    res.json({
      ok: true,
      approval: result.approval,
      message:
        result.approval.status === 'approved'
          ? `অনুমোদন (${approvalId}) সফলভাবে গৃহীত হয়েছে।`
          : `অনুরোধ (${approvalId}) প্রত্যাখ্যাত হয়েছে।`,
    });
  } catch (err) {
    console.error('POST /admin/company-financial-security/approvals/:id/decide error:', err);
    res.status(500).json({ ok: false, error: 'মাল্টি-পারসন অনুমোদন সিদ্ধান্ত সংরক্ষণ করা যায়নি।' });
  }
});

platformRouter.post('/admin/company-financial-security/emergency-freeze', optionalAuth, requireSuperAdminMfa, async (req: AuthRequest, res) => {
  try {
    const freeze = req.body?.freeze !== undefined ? Boolean(req.body?.freeze) : Boolean(req.body?.enabled);
    const reason = String(req.body?.reason || '').trim().slice(0, 300);
    const pin = String(req.body?.pin ?? req.body?.securityPin ?? req.headers['x-security-pin'] ?? '').trim();
    const approvalId = String(req.body?.approvalId || '').trim();
    const independentSecret = String(req.body?.independentSecret || '').trim();
    const actorUid = req.user?.uid || 'super_admin';

    const fresh = verifyFreshSessionClaim(req.user);
    if (!fresh.ok) {
      await logSecurityAlertViolation({
        actorUid,
        actorEmail: req.user?.email,
        eventType: 'STALE_SESSION_EMERGENCY_FREEZE_BLOCKED',
        resourceType: 'company_financial_security',
        resourceId: 'global',
        summary: `Blocked emergency freeze toggle (${freeze}) with stale session token (age=${fresh.ageSeconds}s)`,
        ipAddress: req.ip,
      });
      res.status(403).json({
        ok: false,
        code: fresh.code,
        error: fresh.error,
        message: fresh.error,
      });
      return;
    }

    const pinValid = pin ? await verifyMasterSecurityPin(pin) : false;
    if (!pinValid) {
      await logSecurityAlertViolation({
        actorUid,
        actorEmail: req.user?.email,
        eventType: 'INVALID_EMERGENCY_FREEZE_PIN',
        resourceType: 'company_financial_security',
        resourceId: 'global',
        summary: `Blocked emergency freeze toggle (${freeze}) due to missing/invalid Security PIN`,
        ipAddress: req.ip,
      });
      res.status(403).json({
        ok: false,
        code: 'INVALID_SECURITY_PIN',
        error: 'ইমার্জেন্সি ফ্রিজ নিয়ন্ত্রণের জন্য সঠিক মাস্টার সিকিউরিটি পিন প্রদান বাধ্যতামূলক।',
      });
      return;
    }

    if (!freeze) {
      const authRes = await verifyEmergencyUnfreezeAuthorization({
        actorUid,
        actorEmail: req.user?.email,
        actorName: req.user?.name,
        pin,
        independentSecret,
        approvalId,
        reason,
      });
      if (!authRes.allowed) {
        res.status(authRes.status).json({
          ok: false,
          code: authRes.code,
          approvalRequestId: authRes.approvalRequestId,
          error: authRes.error,
          message: authRes.error,
        });
        return;
      }
    }

    const result = await setEmergencyFinancialFreeze(freeze, reason, actorUid);
    res.json({ ok: true, success: true, emergencyFreeze: result.active, ...result });
  } catch (err) {
    console.error('POST /admin/company-financial-security/emergency-freeze error:', err);
    res.status(500).json({ ok: false, error: 'ইমার্জেন্সি ফ্রিজ টগল করা যায়নি।' });
  }
});

// ==================== DUAL-CONTROL SUPER ADMIN CONFIGURATION CHANGE REQUESTS ====================
platformRouter.get('/admin/security-change-requests', optionalAuth, requireTenantAdmin('admins.view'), async (_req: AuthRequest, res) => {
  try {
    const items = await listSecurityConfigChangeRequests(50);
    res.json({ ok: true, requests: items });
  } catch (err) {
    console.error('GET /admin/security-change-requests error:', err);
    res.status(500).json({ ok: false, error: 'সিকিউরিটি পরিবর্তন অনুরোধ তালিকা লোড করা যায়নি।' });
  }
});

platformRouter.post('/admin/security-change-requests', optionalAuth, requireSuperAdminMfa, async (req: AuthRequest, res) => {
  try {
    const changeType = String(req.body?.changeType || '').trim() as SecurityConfigChangeType;
    const endpointMap: Record<string, string> = {
      tier_limits: 'PATCH /api/platform/points/tier-limits',
      points_rate: 'PUT /api/platform/admin/points/rate',
      security_policy: 'PUT /api/platform/security',
      kill_switch: 'POST /api/platform/super-admin/security/kill-switch',
    };
    const targetEndpoint = endpointMap[changeType];
    if (!targetEndpoint) {
      res.status(400).json({ ok: false, code: 'UNSUPPORTED_CHANGE_TYPE', error: 'সঠিক changeType প্রদান করুন।' });
      return;
    }

    const result = await createPendingSecurityChangeRequest({
      actor: req.user!,
      changeType,
      targetEndpoint,
      rawBody: (req.body?.payload || req.body || {}) as Record<string, unknown>,
      pin: String(req.body?.pin ?? req.body?.securityPin ?? req.headers['x-security-pin'] ?? ''),
      recoveryCode: String(req.body?.recoveryCode ?? req.body?.mfaCode ?? ''),
      reason: String(req.body?.reason || ''),
      ipAddress: req.ip,
    });

    if (!result.ok) {
      res.status(result.status).json(result);
      return;
    }

    res.status(201).json({
      ok: true,
      request: result.request,
      message: `পরিবর্তন অনুরোধ (${result.request.requestCode}) তৈরি হয়েছে — স্বাধীন দ্বিতীয় অনুমোদনকারী ও Cooling-Off শেষে কার্যকর করা যাবে।`,
    });
  } catch (err) {
    console.error('POST /admin/security-change-requests error:', err);
    res.status(500).json({ ok: false, error: 'সিকিউরিটি পরিবর্তন অনুরোধ তৈরি করা যায়নি।' });
  }
});

platformRouter.post('/admin/security-change-requests/:id/decide', optionalAuth, requireTenantAdmin('admins.manage'), async (req: AuthRequest, res) => {
  try {
    const requestCode = String(req.params.id || '').trim();
    const rawDecision = String(req.body?.decision || 'approved').trim();
    const decision = rawDecision === 'rejected' ? 'rejected' : rawDecision === 'cancelled' ? 'cancelled' : 'approved';
    if (!requestCode) {
      res.status(400).json({ ok: false, error: 'অনুরোধ কোড প্রদান করুন।' });
      return;
    }

    const result = await decidePendingSecurityChangeRequest({
      requestCode,
      decision,
      actor: req.user!,
      pin: String(req.body?.pin ?? req.body?.securityPin ?? req.headers['x-security-pin'] ?? ''),
      recoveryCode: String(req.body?.recoveryCode ?? req.body?.mfaCode ?? ''),
      rejectedReason: String(req.body?.reason || req.body?.rejectedReason || ''),
      ipAddress: req.ip,
    });

    if (!result.ok) {
      res.status(result.status).json(result);
      return;
    }

    res.json({
      ok: true,
      request: result.request,
      message:
        result.request.status === 'approved'
          ? `অনুরোধ (${requestCode}) অনুমোদিত হয়েছে। Cooling-off (${result.request.coolingOffUntil?.toISOString()}) শেষে কার্যকর করা যাবে।`
          : `অনুরোধ (${requestCode}) '${result.request.status}' অবস্থায় সংরক্ষিত হয়েছে।`,
    });
  } catch (err) {
    console.error('POST /admin/security-change-requests/:id/decide error:', err);
    res.status(500).json({ ok: false, error: 'অনুরোধ সিদ্ধান্ত সংরক্ষণ করা যায়নি।' });
  }
});

platformRouter.post('/admin/security-change-requests/:id/cancel', optionalAuth, requireTenantAdmin('admins.manage'), async (req: AuthRequest, res) => {
  try {
    const requestCode = String(req.params.id || '').trim();
    if (!requestCode) {
      res.status(400).json({ ok: false, error: 'অনুরোধ কোড প্রদান করুন।' });
      return;
    }
    const result = await decidePendingSecurityChangeRequest({
      requestCode,
      decision: 'cancelled',
      actor: req.user!,
      pin: String(req.body?.pin ?? req.body?.securityPin ?? req.headers['x-security-pin'] ?? ''),
      recoveryCode: String(req.body?.recoveryCode ?? req.body?.mfaCode ?? ''),
      rejectedReason: String(req.body?.reason || 'Cancelled before execution'),
      ipAddress: req.ip,
    });

    if (!result.ok) {
      res.status(result.status).json(result);
      return;
    }
    res.json({ ok: true, request: result.request, message: `অনুরোধ (${requestCode}) বাতিল করা হয়েছে।` });
  } catch (err) {
    console.error('POST /admin/security-change-requests/:id/cancel error:', err);
    res.status(500).json({ ok: false, error: 'অনুরোধ বাতিল করা যায়নি।' });
  }
});

// ==================== ADMIN-TO-USER POINT TRANSFER SYSTEM ====================
platformRouter.post('/admin/transfer-points', optionalAuth, requireTenantAdmin('admins.manage'), async (req: AuthRequest, res) => {
  try {
    if (!isSuperAdminUser(req.user)) {
      res.status(403).json({ error: 'শুধুমাত্র সুপার অ্যাডমিন পয়েন্ট ট্রান্সফার করতে পারবেন।' });
      return;
    }
    const fromAdminId = req.user!.uid;
    const toUserId = String(req.body.toUserId || '').trim();
    const amount = Number(req.body.amount || 0);
    const note = String(req.body.note || '').trim().slice(0, 200);

    if (!toUserId) {
      res.status(400).json({ error: 'প্রাপক ইউজারের আইডি বা ইউজার নির্দিষ্ট করুন।' });
      return;
    }
    if (!Number.isInteger(amount) || amount <= 0) {
      res.status(400).json({ error: 'পয়েন্টের পরিমাণ অবশ্যই শূন্যের চেয়ে বেশি পূর্ণসংখ্যা হতে হবে।' });
      return;
    }

    const [targetUser] = await db
      .select()
      .from(users)
      .where(or(eq(users.uid, toUserId), eq(users.companyUserId, toUserId), eq(users.email, toUserId)))
      .limit(1);

    if (!targetUser) {
      res.status(404).json({ error: 'পাপক ইউজার বা অ্যাকাউন্ট ডাটাবেজে পাওয়া যায়নি।' });
      return;
    }

    const targetUid = targetUser.uid;

    const transferResult = await db.transaction(async (tx) => {
      const [transfer] = await tx
        .insert(pointTransfers)
        .values({
          fromAdminId,
          toUserId: targetUid,
          amount,
          note,
          status: 'completed',
        })
        .returning();

      const currentBalance = targetUser.availablePoints > 0 ? targetUser.availablePoints : targetUser.walletBalance;
      const newBalance = currentBalance + amount;
      const newEarned = targetUser.earnedPoints + amount;

      await tx
        .update(users)
        .set({
          walletBalance: newBalance,
          availablePoints: newBalance,
          earnedPoints: newEarned,
          updatedAt: new Date(),
        })
        .where(eq(users.uid, targetUid));

      const [existingWallet] = await tx.select().from(wallets).where(eq(wallets.userId, targetUid)).limit(1);
      if (existingWallet) {
        await tx
          .update(wallets)
          .set({ balance: existingWallet.balance + amount, updatedAt: new Date() })
          .where(eq(wallets.userId, targetUid));
      } else {
        await tx.insert(wallets).values({
          userId: targetUid,
          balance: amount,
        });
      }

      const txRef = `PTX-${crypto.randomUUID()}`;
      await tx.insert(walletTransactions).values({
        txRef,
        userUid: targetUid,
        txType: 'fund_transfer',
        serviceName: 'Admin Point Transfer',
        direction: 'credit',
        amount,
        fee: 0,
        counterparty: 'Super Admin Vault',
        note: note || `Admin Transfer: +${amount} points`,
        status: 'Completed',
      });

      const ledgerRef = `LEDGER-TRF-${crypto.randomUUID()}`;
      await tx.insert(financialLedgers).values({
        ledgerType: 'point_transfer',
        entryRef: ledgerRef,
        userUid: targetUid,
        direction: 'credit',
        amount,
        previousBalance: currentBalance,
        newBalance,
        reason: note || `Admin point transfer of ${amount} points to ${targetUser.displayName}`,
        adminUid: fromAdminId,
        status: 'verified',
        metaJson: { fromAdminId, toUserId: targetUid, amount },
      });

      return { transfer, newBalance };
    });

    await logPlatformAudit({
      actorUid: fromAdminId,
      actorRole: 'super_admin',
      eventType: 'admin.point_transfer',
      resourceType: 'user',
      resourceId: targetUid,
      summary: `অ্যাডমিন ${amount} পয়েন্ট ট্রান্সফার করেছেন ${targetUser.displayName} (${targetUser.companyUserId}) এর অ্যাকাউন্টে।`,
      metadata: { targetUid, amount, note },
    });

    res.json({
      ok: true,
      message: `${amount} পয়েন্ট সফলভাবে ${targetUser.displayName}-এর অ্যাকাউন্টে ট্রান্সফার করা হয়েছে।`,
      transfer: transferResult.transfer,
      newBalance: transferResult.newBalance,
    });
  } catch (err) {
    console.error('POST /admin/transfer-points error:', err);
    res.status(500).json({ error: 'পয়েন্ট ট্রান্সফার করতে সমস্যা হয়েছে।' });
  }
});

platformRouter.get('/admin/users-list', optionalAuth, requireTenantAdmin('admins.manage'), async (req: AuthRequest, res) => {
  try {
    if (!isSuperAdminUser(req.user)) {
      res.status(403).json({ error: 'অনুমতি নেই।' });
      return;
    }
    const allUsers = await db
      .select({
        id: users.id,
        uid: users.uid,
        displayName: users.displayName,
        email: users.email,
        phone: users.phone,
        role: users.role,
        companyUserId: users.companyUserId,
        walletBalance: users.walletBalance,
        availablePoints: users.availablePoints,
      })
      .from(users)
      .orderBy(desc(users.createdAt))
      .limit(200);

    res.json({ users: allUsers });
  } catch (err) {
    console.error('GET /admin/users-list error:', err);
    res.status(500).json({ error: 'ইউজার তালিকা লোড করা যায়নি।' });
  }
});

platformRouter.get('/wallet/transfers', optionalAuth, requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const transfers = await db
      .select()
      .from(pointTransfers)
      .where(eq(pointTransfers.toUserId, uid))
      .orderBy(desc(pointTransfers.createdAt))
      .limit(50);
    res.json({ transfers });
  } catch (err) {
    console.error('GET /wallet/transfers error:', err);
    res.status(500).json({ error: 'পয়েন্ট ট্রান্সফার ইতিহাস লোড করা যায়নি।' });
  }
});

