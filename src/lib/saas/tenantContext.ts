import type { NextFunction, Response } from 'express';
import { and, eq, gt } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  permissions,
  platformAuditLogs,
  rolePermissions,
  roles,
  subscriptionEntitlements,
  subscriptionPlans,
  tenantDomains,
  tenantMemberships,
  tenants,
  tenantSubscriptions,
  tenantUsers,
} from '../../db/schema.ts';
import { isSuperAdminUser, type AuthRequest } from '../../middleware/auth.ts';

export interface SaaSContext {
  tenantId: number;
  tenantSlug: string;
  tenantStatus: string;
  actorUid: string;
  actorEmail: string;
  actorName: string;
  isAuthenticated: boolean;
  isPlatformOwner: boolean;
  isPlatformAdmin: boolean;
  roleKey: string;
  roleName: string;
  permissions: Set<string>;
  supportAccessActive: boolean;
  subscriptionStatus: string;
  planSlug: string;
  entitlements: {
    maxEmployees: number;
    maxChannels: number;
    aiUsageCredits: number;
    imageGenerationCredits: number;
    voiceUsageCredits: number;
    automationLimit: number;
    customerStorageLimit: number;
    websiteChatbotLimit: number;
    apiAccess: boolean;
    whiteLabelAccess: boolean;
    resellerEnabled: boolean;
  };
}

export interface SaaSRequest extends AuthRequest {
  saas?: SaaSContext;
}

// Lightweight in-memory sliding-window rate limiter per IP + bucket
const rateBuckets = new Map<string, number[]>();

export function createRateLimiter(bucket: string, maxRequests: number, windowMs: number) {
  return (req: SaaSRequest, res: Response, next: NextFunction): void => {
    const key = `${bucket}:${req.ip || 'local'}:${req.user?.uid || req.headers['x-guest-id'] || 'anon'}`;
    const now = Date.now();
    const list = (rateBuckets.get(key) || []).filter((ts) => now - ts < windowMs);
    if (list.length >= maxRequests) {
      res.status(429).json({
        error: 'অনুরোধের সীমা অতিক্রম হয়েছে। অনুগ্রহ করে কিছুক্ষণ পর আবার চেষ্টা করুন।',
        code: 'RATE_LIMITED',
      });
      return;
    }
    list.push(now);
    rateBuckets.set(key, list);
    next();
  };
}

export async function logPlatformAudit(entry: {
  actorUid: string;
  actorEmail?: string;
  actorRole?: string;
  tenantId?: number | null;
  eventType: string;
  resourceType?: string;
  resourceId?: string | number;
  summary: string;
  metadata?: Record<string, unknown>;
  ipAddress?: string;
}): Promise<void> {
  try {
    await db.insert(platformAuditLogs).values({
      actorUid: entry.actorUid.slice(0, 120),
      actorEmail: (entry.actorEmail || '').slice(0, 120),
      actorRole: (entry.actorRole || 'user').slice(0, 60),
      tenantId: entry.tenantId ?? null,
      eventType: entry.eventType.slice(0, 80),
      resourceType: (entry.resourceType || '').slice(0, 60),
      resourceId: String(entry.resourceId ?? '').slice(0, 80),
      summary: entry.summary.slice(0, 400),
      metadataJson: entry.metadata || {},
      ipAddress: (entry.ipAddress || '').slice(0, 64),
    });
  } catch (err) {
    console.error('Audit log write failed:', err);
  }
}

export async function hasActiveSupportAccess(actorUid: string, tenantId: number): Promise<boolean> {
  const cutoff = new Date(Date.now() - 2 * 60 * 60 * 1000); // 2-hour audited window
  const rows = await db
    .select({ id: platformAuditLogs.id })
    .from(platformAuditLogs)
    .where(
      and(
        eq(platformAuditLogs.actorUid, actorUid),
        eq(platformAuditLogs.tenantId, tenantId),
        eq(platformAuditLogs.eventType, 'support_access_granted'),
        gt(platformAuditLogs.createdAt, cutoff),
      ),
    )
    .limit(1);
  return rows.length > 0;
}

export async function getTenantEntitlements(tenantId: number) {
  const subs = await db
    .select({
      sub: tenantSubscriptions,
      plan: subscriptionPlans,
      ent: subscriptionEntitlements,
    })
    .from(tenantSubscriptions)
    .innerJoin(subscriptionPlans, eq(tenantSubscriptions.planId, subscriptionPlans.id))
    .innerJoin(subscriptionEntitlements, eq(subscriptionPlans.id, subscriptionEntitlements.planId))
    .where(eq(tenantSubscriptions.tenantId, tenantId))
    .limit(1);

  if (subs.length === 0) {
    return {
      status: 'expired',
      planSlug: 'free-starter',
      planName: 'Free Starter',
      entitlements: {
        maxEmployees: 2,
        maxChannels: 1,
        aiUsageCredits: 250,
        imageGenerationCredits: 5,
        voiceUsageCredits: 10,
        automationLimit: 2,
        customerStorageLimit: 250,
        websiteChatbotLimit: 1,
        apiAccess: false,
        whiteLabelAccess: false,
        resellerEnabled: false,
      },
    };
  }

  const { sub, plan, ent } = subs[0];
  const ov = sub.customOverridesJson || {};
  return {
    status: sub.status,
    planSlug: plan.slug,
    planName: plan.name,
    entitlements: {
      maxEmployees: typeof ov.maxEmployees === 'number' ? ov.maxEmployees : ent.maxEmployees,
      maxChannels: typeof ov.maxChannels === 'number' ? ov.maxChannels : ent.maxChannels,
      aiUsageCredits: typeof ov.aiUsageCredits === 'number' ? ov.aiUsageCredits : ent.aiUsageCredits,
      imageGenerationCredits:
        typeof ov.imageGenerationCredits === 'number'
          ? ov.imageGenerationCredits
          : ent.imageGenerationCredits,
      voiceUsageCredits:
        typeof ov.voiceUsageCredits === 'number' ? ov.voiceUsageCredits : ent.voiceUsageCredits,
      automationLimit:
        typeof ov.automationLimit === 'number' ? ov.automationLimit : ent.automationLimit,
      customerStorageLimit:
        typeof ov.customerStorageLimit === 'number'
          ? ov.customerStorageLimit
          : ent.customerStorageLimit,
      websiteChatbotLimit:
        typeof ov.websiteChatbotLimit === 'number'
          ? ov.websiteChatbotLimit
          : ent.websiteChatbotLimit,
      apiAccess: typeof ov.apiAccess === 'boolean' ? ov.apiAccess : ent.apiAccess,
      whiteLabelAccess:
        typeof ov.whiteLabelAccess === 'boolean' ? ov.whiteLabelAccess : ent.whiteLabelAccess,
      resellerEnabled:
        typeof ov.resellerEnabled === 'boolean' ? ov.resellerEnabled : ent.resellerEnabled,
    },
  };
}

export async function getPermissionsForRole(roleId: number): Promise<Set<string>> {
  const rows = await db
    .select({ key: permissions.key, allowed: rolePermissions.allowed })
    .from(rolePermissions)
    .innerJoin(permissions, eq(rolePermissions.permissionId, permissions.id))
    .where(eq(rolePermissions.roleId, roleId));
  const set = new Set<string>();
  for (const r of rows) {
    if (r.allowed) set.add(r.key);
  }
  return set;
}

export async function resolveTenantIdFromRequest(req: SaaSRequest): Promise<number> {
  const rawHeader = req.headers['x-tenant-id'];
  const rawQuery = req.query.tenantId;
  const candidate = Number(Array.isArray(rawHeader) ? rawHeader[0] : rawHeader || rawQuery || 0);
  if (Number.isInteger(candidate) && candidate > 0) {
    return candidate;
  }

  // Try host-based domain resolution for white-label custom domains
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '')
    .split(':')[0]
    .toLowerCase();
  if (host && host !== 'localhost' && host !== '127.0.0.1') {
    const domainRow = await db
      .select({ tenantId: tenantDomains.tenantId })
      .from(tenantDomains)
      .where(and(eq(tenantDomains.domain, host), eq(tenantDomains.verified, true)))
      .limit(1);
    if (domainRow.length > 0) return domainRow[0].tenantId;
  }

  // Default to original Prachin Care Limited tenant
  const [original] = await db
    .select({ id: tenants.id })
    .from(tenants)
    .where(eq(tenants.isOriginal, true))
    .limit(1);
  return original?.id ?? 1;
}

export function isPlatformOwnerEmail(email?: string | null): boolean {
  return Boolean(email && email.toLowerCase() === 'mdsalamhawlader95@gmail.com');
}

export async function resolveSaaSContext(
  req: SaaSRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const requestedTenantId = await resolveTenantIdFromRequest(req);
    const [tenant] = await db
      .select()
      .from(tenants)
      .where(eq(tenants.id, requestedTenantId))
      .limit(1);

    if (!tenant) {
      res.status(404).json({ error: 'নির্বাচিত বিজনেস ওয়ার্কস্পেস পাওয়া যায়নি।', code: 'TENANT_NOT_FOUND' });
      return;
    }

    const headerGuest = req.headers['x-guest-id'];
    const guestClean = String(Array.isArray(headerGuest) ? headerGuest[0] : headerGuest || '')
      .replace(/[^a-zA-Z0-9_-]/g, '')
      .slice(0, 48);
    const actorUid = req.user?.uid || (guestClean ? `guest_${guestClean}` : 'guest_default');
    const actorEmail = req.user?.email || '';
    const actorName = req.user?.name || actorEmail.split('@')[0] || 'Workspace Preview';
    const isAuthenticated = Boolean(req.user?.uid);

    // Check DB user flags for platform owner/admin
    let isPlatformOwner = isSuperAdminUser(req.user);
    let isPlatformAdmin = isPlatformOwner;

    if (isAuthenticated && req.user?.uid) {
      const [u] = await db
        .select()
        .from(tenantUsers)
        .where(eq(tenantUsers.uid, req.user.uid))
        .limit(1);
      if (u) {
        isPlatformOwner = isPlatformOwner || u.isPlatformOwner;
        isPlatformAdmin = isPlatformAdmin || u.isPlatformAdmin || u.isPlatformOwner;
      } else {
        await db
          .insert(tenantUsers)
          .values({
            uid: req.user.uid,
            email: actorEmail,
            displayName: actorName.slice(0, 80),
            isPlatformOwner,
            isPlatformAdmin,
          })
          .onConflictDoNothing();
      }
    }

    // Strict Membership Check:
    // - If authenticated, look up explicit membership in requested tenant.
    // - Platform Owner can inspect non-original tenants ONLY with explicit audited support access for private ops.
    let roleKey = 'guest_viewer';
    let roleName = 'Preview Viewer';
    let permSet = new Set<string>();
    let supportAccessActive = false;

    if (isAuthenticated && req.user?.uid) {
      const membershipRows = await db
        .select({ membership: tenantMemberships, role: roles })
        .from(tenantMemberships)
        .innerJoin(roles, eq(tenantMemberships.roleId, roles.id))
        .where(
          and(
            eq(tenantMemberships.tenantId, tenant.id),
            eq(tenantMemberships.userUid, req.user.uid),
            eq(tenantMemberships.status, 'active'),
          ),
        )
        .limit(1);

      if (membershipRows.length > 0) {
        const { membership, role } = membershipRows[0];
        roleKey = role.key;
        roleName = role.name;
        permSet = await getPermissionsForRole(role.id);
        for (const [k, v] of Object.entries(membership.customPermissionsJson || {})) {
          if (v) permSet.add(k);
          else permSet.delete(k);
        }
      } else if (isPlatformOwner) {
        supportAccessActive = await hasActiveSupportAccess(req.user.uid, tenant.id);
        roleKey = supportAccessActive ? 'platform_support' : 'platform_owner';
        roleName = supportAccessActive ? 'Audited Support Session' : 'Platform Owner';
        // Platform Owner automatically has platform.* permissions,
        // and tenant data permissions ONLY on original tenant or during an audited support session.
        permSet = new Set<string>([
          'platform.tenants.manage',
          'platform.plans.manage',
          'platform.providers.manage',
          'platform.resellers.manage',
          'platform.analytics.view',
          'platform.audit.view',
          'platform.roles.manage',
        ]);
        if (tenant.isOriginal || supportAccessActive) {
          for (const p of [
            'tenant.settings.manage',
            'tenant.members.manage',
            'tenant.products.manage',
            'tenant.orders.manage',
            'tenant.ai.manage',
            'tenant.kb.manage',
            'tenant.channels.manage',
            'tenant.inbox.manage',
            'tenant.chatbots.manage',
            'tenant.automations.manage',
            'tenant.reminders.manage',
            'tenant.billing.view',
            'tenant.analytics.view',
            'tenant.data.export',
          ]) {
            permSet.add(p);
          }
        }
      } else if (tenant.isOriginal) {
        // Non-owner signed-in customer on the original public store gets customer read-only rights
        roleKey = 'customer';
        roleName = 'Customer';
        permSet = new Set<string>(['tenant.products.view', 'tenant.orders.create']);
      } else {
        // Signed-in user attempting to access another tenant they do NOT belong to
        res.status(403).json({
          error: 'এই বিজনেস ওয়ার্কস্পেসে আপনার প্রবেশের অনুমতি নেই। (Cross-tenant access denied)',
          code: 'TENANT_ISOLATION_DENIED',
        });
        return;
      }
    } else {
      // Unauthenticated preview mode: strictly scoped to the original tenant (read-safe demo preview)
      if (!tenant.isOriginal) {
        res.status(401).json({
          error: 'অন্য বিজনেস ওয়ার্কস্পেস দেখার জন্য অনুগ্রহ করে সাইন ইন করুন।',
          code: 'AUTH_REQUIRED_FOR_TENANT',
        });
        return;
      }
      roleKey = 'preview_owner';
      roleName = 'Prachin 360 Preview';
      permSet = new Set<string>([
        'tenant.analytics.view',
        'tenant.billing.view',
        'tenant.products.view',
        'tenant.ai.use',
        'tenant.kb.view',
        'tenant.inbox.view',
        'tenant.chatbots.view',
        'tenant.automations.view',
        'tenant.reminders.view',
      ]);
    }

    const entInfo = await getTenantEntitlements(tenant.id);

    req.saas = {
      tenantId: tenant.id,
      tenantSlug: tenant.slug,
      tenantStatus: tenant.status,
      actorUid,
      actorEmail,
      actorName,
      isAuthenticated,
      isPlatformOwner,
      isPlatformAdmin,
      roleKey,
      roleName,
      permissions: permSet,
      supportAccessActive,
      subscriptionStatus: entInfo.status,
      planSlug: entInfo.planSlug,
      entitlements: entInfo.entitlements,
    };
    next();
  } catch (err) {
    console.error('Tenant context resolution error:', err);
    res.status(500).json({ error: 'ওয়ার্কস্পেস তথ্য যাচাই করা যায়নি।' });
  }
}

export function requirePermission(permissionKey: string) {
  return (req: SaaSRequest, res: Response, next: NextFunction): void => {
    const ctx = req.saas;
    if (!ctx) {
      res.status(401).json({ error: 'অননুমোদিত অনুরোধ।' });
      return;
    }
    if (!ctx.permissions.has(permissionKey)) {
      res.status(403).json({
        error: `এই কাজের জন্য আপনার প্রয়োজনীয় অনুমতি নেই (${permissionKey})।`,
        code: 'PERMISSION_DENIED',
        requiredPermission: permissionKey,
      });
      return;
    }
    next();
  };
}

export function requirePlatformOwner(req: SaaSRequest, res: Response, next: NextFunction): void {
  const ctx = req.saas;
  if (!ctx || !ctx.isAuthenticated || !ctx.isPlatformOwner) {
    res.status(403).json({
      error: 'কেবল Platform Owner (Prachin Care Limited) এই অপারেশন পরিচালনা করতে পারবেন।',
      code: 'PLATFORM_OWNER_REQUIRED',
    });
    return;
  }
  next();
}

export function requireActiveSubscription(req: SaaSRequest, res: Response, next: NextFunction): void {
  const ctx = req.saas;
  if (!ctx) {
    res.status(401).json({ error: 'অননুমোদিত অনুরোধ।' });
    return;
  }
  const allowed = ['trial', 'active', 'grace_period', 'renewal_pending'];
  if (!allowed.includes(ctx.subscriptionStatus)) {
    res.status(402).json({
      error: 'আপনার সাবস্ক্রিপশন সক্রিয় নয়। ডেটা নিরাপদ আছে—রিনিউ করলে সব ফিচার পুনরায় চালু হবে।',
      code: 'SUBSCRIPTION_INACTIVE',
      subscriptionStatus: ctx.subscriptionStatus,
    });
    return;
  }
  next();
}

export function assertSameTenant(recordTenantId: number, requestTenantId: number): boolean {
  return Number.isInteger(recordTenantId) && recordTenantId === requestTenantId;
}
