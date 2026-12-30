import express from 'express';
import { desc, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { platformAuditLogs } from '../db/saasSchema.ts';
import { adminAuth } from '../lib/firebase-admin.ts';
import {
  getBrandConfig,
  resetBrandConfig,
  saveBrandConfig,
} from '../lib/brandConfig.ts';
import {
  ALLOWED_SUB_ADMIN_PERMISSIONS,
  TENANT_ADMIN_DEFAULT_PERMISSIONS,
  evaluateAdminMutationGuard,
  getAdminMemberships,
  isRootOwnerIdentity,
  recordAdminAuditLog,
  saveAdminMemberships,
  type AdminMembership,
  type AdminTier,
} from '../lib/adminRbac.ts';
import {
  requireAuth,
  requireRootOwner,
  requireTenantAdmin,
  type AuthRequest,
} from '../middleware/auth.ts';

export const brandConfigRouter = express.Router();
export const adminRbacRouter = express.Router();

function getClientIp(req: express.Request): string {
  return String(req.headers['x-forwarded-for'] || req.ip || '').split(',')[0].trim().slice(0, 64);
}

// ==================== DYNAMIC WHITE-LABEL BRAND CONFIG ====================
// Public read: safe display layer only, defaults to "PRACHIN 360"
brandConfigRouter.get('/', async (_req, res) => {
  try {
    const config = await getBrandConfig();
    res.json({ ok: true, brand: config });
  } catch (err) {
    console.error('GET /api/platform/brand-config error:', err);
    res.status(500).json({ error: 'ব্র্যান্ড কনফিগ লোড করা যায়নি।' });
  }
});

// Root Owner only: update white-label display config without changing repo/env/DB/API prefix
brandConfigRouter.patch('/', requireAuth, requireRootOwner, async (req: AuthRequest, res) => {
  try {
    const actorUid = req.user!.uid;
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const updated = await saveBrandConfig(body, actorUid);

    await recordAdminAuditLog({
      actorUid,
      actorEmail: req.user?.email || '',
      actorRole: 'ROOT_OWNER',
      tenantId: 1,
      eventType: 'brand_config.updated',
      resourceId: 'sys.brand_config',
      summary: `ডাইনামিক ব্র্যান্ড কনফিগ আপডেট হয়েছে: ${updated.displayName}`,
      metadata: {
        displayName: updated.displayName,
        chatTitle: updated.chatTitle,
        headerTitle: updated.headerTitle,
        isWhiteLabeled: updated.isWhiteLabeled,
      },
      ipAddress: getClientIp(req),
    });

    res.json({ ok: true, brand: updated });
  } catch (err) {
    console.error('PATCH /api/platform/brand-config error:', err);
    res.status(500).json({ error: 'ব্র্যান্ড কনফিগ আপডেট করা যায়নি।' });
  }
});

// Root Owner only: reset back to default "PRACHIN 360"
brandConfigRouter.post('/reset', requireAuth, requireRootOwner, async (req: AuthRequest, res) => {
  try {
    const actorUid = req.user!.uid;
    const reset = await resetBrandConfig(actorUid);

    await recordAdminAuditLog({
      actorUid,
      actorEmail: req.user?.email || '',
      actorRole: 'ROOT_OWNER',
      tenantId: 1,
      eventType: 'brand_config.reset',
      resourceId: 'sys.brand_config',
      summary: 'ডাইনামিক ব্র্যান্ড কনফিগ ডিফল্ট PRACHIN 360-এ রিসেট হয়েছে।',
      ipAddress: getClientIp(req),
    });

    res.json({ ok: true, brand: reset });
  } catch (err) {
    console.error('POST /api/platform/brand-config/reset error:', err);
    res.status(500).json({ error: 'ব্র্যান্ড কনফিগ রিসেট করা যায়নি।' });
  }
});

// ==================== MULTI-TIER ADMIN RBAC (ROOT OWNER vs TENANT SUPER ADMIN) ====================
adminRbacRouter.get('/me', requireAuth, requireTenantAdmin(), async (req: AuthRequest, res) => {
  res.json({
    ok: true,
    scope: req.adminScope,
  });
});

adminRbacRouter.get(
  '/memberships',
  requireAuth,
  requireTenantAdmin('admins.view'),
  async (req: AuthRequest, res) => {
    try {
      const scope = req.adminScope!;
      const all = await getAdminMemberships();
      const visible = scope.isRootOwner
        ? all
        : all.filter((m) => !m.protected && m.tenantId === scope.tenantId);
      res.json({
        ok: true,
        tenantId: scope.tenantId,
        memberships: visible,
      });
    } catch (err) {
      console.error('GET /admin-rbac/memberships error:', err);
      res.status(500).json({ error: 'অ্যাডমিন তালিকা লোড করা যায়নি।' });
    }
  },
);

adminRbacRouter.post(
  '/memberships',
  requireAuth,
  requireTenantAdmin('admins.manage'),
  async (req: AuthRequest, res) => {
    try {
      const scope = req.adminScope!;
      const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
      const email = String(body.email || '').trim().toLowerCase();
      const uid = String(body.uid || '').trim().slice(0, 128);
      const displayName = String(body.displayName || email.split('@')[0] || 'Admin').trim().slice(0, 80);
      const rawTier = String(body.tier || 'SUB_ADMIN').trim().toUpperCase() as AdminTier;
      const requestedTenantId =
        body.tenantId !== undefined ? Number(body.tenantId) : scope.tenantId;

      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        res.status(400).json({ error: 'সঠিক ইমেইল দিন।' });
        return;
      }
      if (!Number.isInteger(requestedTenantId) || requestedTenantId <= 0) {
        res.status(400).json({ error: 'সঠিক tenantId দিন।' });
        return;
      }
      if (!['ROOT_OWNER', 'TENANT_SUPER_ADMIN', 'SUB_ADMIN'].includes(rawTier)) {
        res.status(400).json({ error: 'অবৈধ অ্যাডমিন টায়ার।' });
        return;
      }

      // Block creating or spoofing ROOT_OWNER or cross-tenant records
      const guard = evaluateAdminMutationGuard({
        actor: scope,
        target: isRootOwnerIdentity({ email }) ? { email, protected: true, tier: 'ROOT_OWNER' } : null,
        requestedTier: rawTier,
        requestedTenantId,
        action: 'create',
      });
      if (guard.ok === false) {
        await recordAdminAuditLog({
          actorUid: req.user!.uid,
          actorEmail: req.user?.email || '',
          actorRole: scope.tier,
          tenantId: scope.tenantId,
          eventType: guard.code === 'ROOT_PROTECTED' ? 'admin.root_protection_blocked' : 'admin.cross_tenant_blocked',
          resourceId: email,
          summary: `${guard.code}: ${email} (${rawTier}, tenant=${requestedTenantId}) তৈরির চেষ্টা ব্লকড`,
          ipAddress: getClientIp(req),
        });
        res.status(guard.status).json({ error: guard.error, code: guard.code });
        return;
      }

      const rawPerms = Array.isArray(body.permissions) ? body.permissions.map((p) => String(p).trim()) : [];
      const permissions =
        rawTier === 'TENANT_SUPER_ADMIN'
          ? TENANT_ADMIN_DEFAULT_PERMISSIONS
          : rawPerms.filter((p) => ALLOWED_SUB_ADMIN_PERMISSIONS.has(p));

      const memberships = await getAdminMemberships();
      if (memberships.some((m) => m.email.toLowerCase() === email)) {
        res.status(409).json({ error: 'এই ইমেইলের জন্য আগে থেকেই অ্যাডমিন মেম্বারশিপ রয়েছে।', code: 'ALREADY_EXISTS' });
        return;
      }

      const now = new Date().toISOString();
      const lockedTenantId = scope.isRootOwner ? requestedTenantId : scope.tenantId;
      const entry: AdminMembership = {
        id: `adm_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        uid: uid || `pending_${email}`,
        email,
        displayName,
        tenantId: lockedTenantId,
        tier: rawTier,
        permissions: permissions.length > 0 ? permissions : ['vendors.manage', 'orders.manage'],
        status: 'active',
        protected: false,
        sessionInvalidBeforeMs: 0,
        createdByUid: req.user!.uid,
        createdAt: now,
        updatedAt: now,
        disabledAt: null,
        disabledByUid: null,
        disabledReason: '',
      };

      await saveAdminMemberships([...memberships, entry], req.user!.uid);
      await recordAdminAuditLog({
        actorUid: req.user!.uid,
        actorEmail: req.user?.email || '',
        actorRole: scope.tier,
        tenantId: lockedTenantId,
        eventType: 'admin_membership.created',
        resourceId: entry.id,
        summary: `নতুন ${rawTier} যুক্ত করা হয়েছে: ${email} (tenant=${lockedTenantId})`,
        metadata: { tier: rawTier, permissions: entry.permissions },
        ipAddress: getClientIp(req),
      });

      res.status(201).json({ ok: true, membership: entry });
    } catch (err) {
      console.error('POST /admin-rbac/memberships error:', err);
      res.status(500).json({ error: 'অ্যাডমিন তৈরি করা যায়নি।' });
    }
  },
);

adminRbacRouter.patch(
  '/memberships/:targetKey/status',
  requireAuth,
  requireTenantAdmin('admins.manage'),
  async (req: AuthRequest, res) => {
    try {
      const scope = req.adminScope!;
      const targetKey = decodeURIComponent(String(req.params.targetKey || '')).trim();
      const status = String(req.body?.status || '').trim().toLowerCase();
      const reason = String(req.body?.reason || '').trim().slice(0, 240);

      if (status !== 'active' && status !== 'disabled') {
        res.status(400).json({ error: 'status অবশ্যই active অথবা disabled হতে হবে।' });
        return;
      }

      const memberships = await getAdminMemberships();
      const idx = memberships.findIndex(
        (m) =>
          m.id === targetKey ||
          m.uid === targetKey ||
          m.email.toLowerCase() === targetKey.toLowerCase(),
      );

      // Protect Root Owner even if addressed by raw email/id
      if (isRootOwnerIdentity({ email: targetKey }) || (idx !== -1 && isRootOwnerIdentity(memberships[idx]))) {
        await recordAdminAuditLog({
          actorUid: req.user!.uid,
          actorEmail: req.user?.email || '',
          actorRole: scope.tier,
          tenantId: scope.tenantId,
          eventType: 'admin.root_protection_blocked',
          resourceId: targetKey,
          summary: `ROOT_PROTECTED: Root Owner স্ট্যাটাস পরিবর্তনের (${status}) চেষ্টা ব্লক করা হয়েছে।`,
          ipAddress: getClientIp(req),
        });
        res.status(403).json({
          error: 'Root Owner অ্যাকাউন্ট সুরক্ষিত — এটি পরিবর্তন, নিষ্ক্রিয় বা মুছে ফেলা যাবে না।',
          code: 'ROOT_PROTECTED',
        });
        return;
      }

      if (idx === -1) {
        res.status(404).json({ error: 'অ্যাডমিন মেম্বারশিপ পাওয়া যায়নি।' });
        return;
      }

      const target = memberships[idx];
      const guard = evaluateAdminMutationGuard({
        actor: scope,
        target,
        action: status === 'disabled' ? 'disable' : 'enable',
      });
      if (guard.ok === false) {
        res.status(guard.status).json({ error: guard.error, code: guard.code });
        return;
      }

      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      const updated: AdminMembership = {
        ...target,
        status,
        updatedAt: nowIso,
        disabledAt: status === 'disabled' ? nowIso : null,
        disabledByUid: status === 'disabled' ? req.user!.uid : null,
        disabledReason: status === 'disabled' ? reason || 'প্রশাসনিক সিদ্ধান্তে নিষ্ক্রিয় করা হয়েছে।' : '',
        sessionInvalidBeforeMs: status === 'disabled' ? nowMs : target.sessionInvalidBeforeMs,
      };

      const nextList = [...memberships];
      nextList[idx] = updated;
      await saveAdminMemberships(nextList, req.user!.uid);

      // Best-effort Firebase refresh token revocation when disabling a real UID
      let firebaseRevoked = false;
      if (status === 'disabled' && target.uid && !target.uid.startsWith('pending_')) {
        try {
          await adminAuth.revokeRefreshTokens(target.uid);
          firebaseRevoked = true;
        } catch {
          firebaseRevoked = false;
        }
      }

      await recordAdminAuditLog({
        actorUid: req.user!.uid,
        actorEmail: req.user?.email || '',
        actorRole: scope.tier,
        tenantId: target.tenantId,
        eventType: status === 'disabled' ? 'admin_membership.disabled' : 'admin_membership.enabled',
        resourceId: target.id,
        summary:
          status === 'disabled'
            ? `সাব-অ্যাডমিন নিষ্ক্রিয় ও সেশন বাতিল: ${target.email} (tenant=${target.tenantId})`
            : `সাব-অ্যাডমিন পুনরায় সক্রিয়: ${target.email} (tenant=${target.tenantId})`,
        metadata: {
          reason: updated.disabledReason,
          sessionInvalidBeforeMs: updated.sessionInvalidBeforeMs,
          firebaseRevoked,
        },
        ipAddress: getClientIp(req),
      });

      res.json({
        ok: true,
        membership: updated,
        sessionRevoked: status === 'disabled',
        firebaseRevoked,
      });
    } catch (err) {
      console.error('PATCH /admin-rbac/memberships/:targetKey/status error:', err);
      res.status(500).json({ error: 'অ্যাডমিন স্ট্যাটাস আপডেট করা যায়নি।' });
    }
  },
);

adminRbacRouter.patch(
  '/memberships/:targetKey',
  requireAuth,
  requireTenantAdmin('admins.manage'),
  async (req: AuthRequest, res) => {
    try {
      const scope = req.adminScope!;
      const targetKey = decodeURIComponent(String(req.params.targetKey || '')).trim();
      const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
      const memberships = await getAdminMemberships();
      const idx = memberships.findIndex(
        (m) =>
          m.id === targetKey ||
          m.uid === targetKey ||
          m.email.toLowerCase() === targetKey.toLowerCase(),
      );

      if (isRootOwnerIdentity({ email: targetKey }) || (idx !== -1 && isRootOwnerIdentity(memberships[idx]))) {
        res.status(403).json({
          error: 'Root Owner অ্যাকাউন্ট সুরক্ষিত — এটি পরিবর্তন করা যাবে না।',
          code: 'ROOT_PROTECTED',
        });
        return;
      }

      if (idx === -1) {
        res.status(404).json({ error: 'অ্যাডমিন মেম্বারশিপ পাওয়া যায়নি।' });
        return;
      }

      const target = memberships[idx];
      const requestedTier = body.tier ? (String(body.tier).trim().toUpperCase() as AdminTier) : undefined;
      const requestedTenantId = body.tenantId !== undefined ? Number(body.tenantId) : undefined;

      const guard = evaluateAdminMutationGuard({
        actor: scope,
        target,
        requestedTier,
        requestedTenantId,
        action: 'update',
      });
      if (guard.ok === false) {
        res.status(guard.status).json({ error: guard.error, code: guard.code });
        return;
      }

      const nextPerms = Array.isArray(body.permissions)
        ? body.permissions
            .map((p) => String(p).trim())
            .filter((p) =>
              (requestedTier || target.tier) === 'TENANT_SUPER_ADMIN'
                ? TENANT_ADMIN_DEFAULT_PERMISSIONS.includes(p)
                : ALLOWED_SUB_ADMIN_PERMISSIONS.has(p),
            )
        : target.permissions;

      const updated: AdminMembership = {
        ...target,
        displayName: body.displayName ? String(body.displayName).trim().slice(0, 80) : target.displayName,
        tier: scope.isRootOwner && requestedTier ? requestedTier : target.tier,
        tenantId: scope.isRootOwner && requestedTenantId ? requestedTenantId : target.tenantId,
        permissions: nextPerms,
        updatedAt: new Date().toISOString(),
      };

      const nextList = [...memberships];
      nextList[idx] = updated;
      await saveAdminMemberships(nextList, req.user!.uid);
      await recordAdminAuditLog({
        actorUid: req.user!.uid,
        actorEmail: req.user?.email || '',
        actorRole: scope.tier,
        tenantId: updated.tenantId,
        eventType: 'admin_membership.updated',
        resourceId: updated.id,
        summary: `অ্যাডমিন মেম্বারশিপ আপডেট: ${updated.email} (tier=${updated.tier}, tenant=${updated.tenantId})`,
        metadata: { permissions: updated.permissions },
        ipAddress: getClientIp(req),
      });

      res.json({ ok: true, membership: updated });
    } catch (err) {
      console.error('PATCH /admin-rbac/memberships/:targetKey error:', err);
      res.status(500).json({ error: 'অ্যাডমিন তথ্য আপডেট করা যায়নি।' });
    }
  },
);

adminRbacRouter.get(
  '/audit-logs',
  requireAuth,
  requireTenantAdmin('audit.view'),
  async (req: AuthRequest, res) => {
    try {
      const scope = req.adminScope!;
      const rows = scope.isRootOwner
        ? await db.select().from(platformAuditLogs).orderBy(desc(platformAuditLogs.createdAt)).limit(100)
        : await db
            .select()
            .from(platformAuditLogs)
            .where(eq(platformAuditLogs.tenantId, scope.tenantId))
            .orderBy(desc(platformAuditLogs.createdAt))
            .limit(100);
      res.json({ ok: true, tenantId: scope.tenantId, logs: rows });
    } catch (err) {
      console.error('GET /admin-rbac/audit-logs error:', err);
      res.status(500).json({ error: 'অডিট লগ লোড করা যায়নি।' });
    }
  },
);
