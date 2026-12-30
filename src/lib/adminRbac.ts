import { KV_KEYS, kvGet, kvSet } from './kvStore.ts';
import { logPlatformAudit } from './saas/tenantContext.ts';

export type AdminTier = 'ROOT_OWNER' | 'TENANT_SUPER_ADMIN' | 'SUB_ADMIN';
export type AdminMembershipStatus = 'active' | 'disabled';

export const ROOT_OWNER_EMAIL = 'mdsalamhawlader95@gmail.com';

export interface AdminMembership {
  id: string;
  uid: string;
  email: string;
  displayName: string;
  tenantId: number;
  tier: AdminTier;
  permissions: string[];
  status: AdminMembershipStatus;
  protected: boolean;
  sessionInvalidBeforeMs: number;
  createdByUid: string;
  createdAt: string;
  updatedAt: string;
  disabledAt: string | null;
  disabledByUid: string | null;
  disabledReason: string;
}

export interface AdminScopeContext {
  tier: AdminTier;
  tenantId: number;
  permissions: string[];
  isRootOwner: boolean;
  membershipId: string;
}

export const TENANT_ADMIN_DEFAULT_PERMISSIONS = [
  'admins.view',
  'admins.manage',
  'audit.view',
  'vendors.manage',
  'products.manage',
  'orders.manage',
  'analytics.view',
];

export const ALLOWED_SUB_ADMIN_PERMISSIONS = new Set([
  'admins.view',
  'audit.view',
  'vendors.manage',
  'products.manage',
  'orders.manage',
  'analytics.view',
]);

export function buildRootOwnerMembership(): AdminMembership {
  return {
    id: 'adm_root_owner',
    uid: 'root_owner',
    email: ROOT_OWNER_EMAIL.toLowerCase(),
    displayName: 'Root Owner',
    tenantId: 1,
    tier: 'ROOT_OWNER',
    permissions: ['*'],
    status: 'active',
    protected: true,
    sessionInvalidBeforeMs: 0,
    createdByUid: 'system',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    disabledAt: null,
    disabledByUid: null,
    disabledReason: '',
  };
}

export function isRootOwnerIdentity(identity: { email?: string | null; email_verified?: boolean; tier?: string | null; protected?: boolean }): boolean {
  if (identity.protected === true) return true;
  if (identity.tier === 'ROOT_OWNER') return true;
  const email = String(identity.email || '').trim().toLowerCase();
  return Boolean(email && email === ROOT_OWNER_EMAIL.toLowerCase());
}

export function isVerifiedRootOwnerToken(user?: { email?: string; email_verified?: boolean }): boolean {
  return Boolean(
    user?.email &&
      user.email_verified &&
      user.email.trim().toLowerCase() === ROOT_OWNER_EMAIL.toLowerCase(),
  );
}

/**
 * Pure RBAC decision engine used by both Express middleware and verification tests.
 * Never trusts client-supplied x-tenant-id for non-Root actors.
 */
export function evaluateTenantAdminAccess(input: {
  isAuthenticated: boolean;
  userUid?: string;
  userEmail?: string;
  emailVerified?: boolean;
  tokenIssuedAtSec?: number;
  requestedTenantId?: number | null;
  requiredPermission?: string;
  memberships: AdminMembership[];
}):
  | { ok: true; scope: AdminScopeContext }
  | {
      ok: false;
      status: 401 | 403;
      code:
        | 'AUTH_REQUIRED'
        | 'ADMIN_DISABLED'
        | 'ADMIN_ACCESS_DENIED'
        | 'CROSS_TENANT_DENIED'
        | 'PERMISSION_DENIED';
      error: string;
    } {
  if (!input.isAuthenticated || !input.userUid) {
    return {
      ok: false,
      status: 401,
      code: 'AUTH_REQUIRED',
      error: 'অনুগ্রহ করে আগে সাইন ইন করুন।',
    };
  }

  // Root Owner has verified platform-wide control
  if (isVerifiedRootOwnerToken({ email: input.userEmail, email_verified: input.emailVerified })) {
    const resolvedTenant =
      input.requestedTenantId && Number.isInteger(input.requestedTenantId) && input.requestedTenantId > 0
        ? input.requestedTenantId
        : 1;
    return {
      ok: true,
      scope: {
        tier: 'ROOT_OWNER',
        tenantId: resolvedTenant,
        permissions: ['*'],
        isRootOwner: true,
        membershipId: 'adm_root_owner',
      },
    };
  }

  const normalizedEmail = String(input.userEmail || '').trim().toLowerCase();
  const membership = input.memberships.find(
    (m) =>
      m.uid === input.userUid ||
      (Boolean(normalizedEmail) && Boolean(input.emailVerified) && m.email.toLowerCase() === normalizedEmail),
  );

  if (!membership) {
    return {
      ok: false,
      status: 403,
      code: 'ADMIN_ACCESS_DENIED',
      error: 'এই অংশে প্রবেশের জন্য অনুমোদিত অ্যাডমিন মেম্বারশিপ প্রয়োজন।',
    };
  }

  if (membership.status === 'disabled' || membership.disabledAt) {
    return {
      ok: false,
      status: 403,
      code: 'ADMIN_DISABLED',
      error: 'আপনার অ্যাডমিন অ্যাক্সেস নিষ্ক্রিয় করা হয়েছে এবং সেশন বাতিল হয়েছে।',
    };
  }

  const issuedMs = Number(input.tokenIssuedAtSec || 0) * 1000;
  if (membership.sessionInvalidBeforeMs > 0 && issuedMs > 0 && issuedMs < membership.sessionInvalidBeforeMs) {
    return {
      ok: false,
      status: 403,
      code: 'ADMIN_DISABLED',
      error: 'আপনার পূর্ববর্তী অ্যাডমিন সেশন বাতিল করা হয়েছে। অনুগ্রহ করে পুনরায় লগইন করুন।',
    };
  }

  // Strict server-side tenant lock: reject any mismatched client-supplied tenantId
  if (
    input.requestedTenantId !== null &&
    input.requestedTenantId !== undefined &&
    input.requestedTenantId !== membership.tenantId
  ) {
    return {
      ok: false,
      status: 403,
      code: 'CROSS_TENANT_DENIED',
      error: 'অন্য টেন্যান্টের ডেটা বা অ্যাডমিন প্যানেলে প্রবেশের অনুমতি নেই।',
    };
  }

  if (input.requiredPermission) {
    const perms = new Set(membership.permissions || []);
    if (!perms.has('*') && !perms.has(input.requiredPermission)) {
      return {
        ok: false,
        status: 403,
        code: 'PERMISSION_DENIED',
        error: `এই কাজের জন্য '${input.requiredPermission}' অনুমতি প্রয়োজন।`,
      };
    }
  }

  return {
    ok: true,
    scope: {
      tier: membership.tier,
      tenantId: membership.tenantId,
      permissions: membership.permissions,
      isRootOwner: false,
      membershipId: membership.id,
    },
  };
}

/**
 * Pure guard preventing any actor (even Root via mutation endpoint) from disabling,
 * demoting, deleting, or reassigning the Root Owner account.
 */
export function evaluateAdminMutationGuard(input: {
  actor: AdminScopeContext;
  target?: Partial<AdminMembership> | null;
  requestedTier?: AdminTier;
  requestedTenantId?: number;
  action: 'create' | 'update' | 'disable' | 'enable' | 'delete';
}): { ok: true } | { ok: false; status: 403; code: 'ROOT_PROTECTED' | 'CROSS_TENANT_DENIED' | 'PERMISSION_DENIED'; error: string } {
  // Never allow creating or elevating any account to ROOT_OWNER
  if (input.requestedTier === 'ROOT_OWNER') {
    return {
      ok: false,
      status: 403,
      code: 'ROOT_PROTECTED',
      error: 'ROOT_OWNER রোল সুরক্ষিত — এটি তৈরি, পরিবর্তন বা স্থানান্তর করা যাবে না।',
    };
  }

  if (input.target && isRootOwnerIdentity(input.target)) {
    return {
      ok: false,
      status: 403,
      code: 'ROOT_PROTECTED',
      error: 'Root Owner অ্যাকাউন্ট সুরক্ষিত — এটি পরিবর্তন, নিষ্ক্রিয় বা মুছে ফেলা যাবে না।',
    };
  }

  if (!input.actor.isRootOwner) {
    const targetTenant = input.target?.tenantId ?? input.requestedTenantId;
    if (targetTenant !== undefined && targetTenant !== input.actor.tenantId) {
      return {
        ok: false,
        status: 403,
        code: 'CROSS_TENANT_DENIED',
        error: 'অন্য টেন্যান্টের অ্যাডমিন পরিচালনা করার অনুমতি নেই।',
      };
    }
    if (input.requestedTenantId !== undefined && input.requestedTenantId !== input.actor.tenantId) {
      return {
        ok: false,
        status: 403,
        code: 'CROSS_TENANT_DENIED',
        error: 'অ্যাডমিনকে অন্য টেন্যান্টে স্থানান্তর করা যাবে না।',
      };
    }
    if (input.actor.tier === 'SUB_ADMIN') {
      return {
        ok: false,
        status: 403,
        code: 'PERMISSION_DENIED',
        error: 'সাব-অ্যাডমিন অন্য অ্যাডমিন পরিচালনা করতে পারবেন না।',
      };
    }
    if (input.requestedTier === 'TENANT_SUPER_ADMIN' || input.target?.tier === 'TENANT_SUPER_ADMIN') {
      return {
        ok: false,
        status: 403,
        code: 'PERMISSION_DENIED',
        error: 'কেবল Root Owner টেন্যান্ট সুপার অ্যাডমিন তৈরি বা পরিবর্তন করতে পারবেন।',
      };
    }
  }

  return { ok: true };
}

export async function getAdminMemberships(): Promise<AdminMembership[]> {
  const stored = await kvGet<AdminMembership[]>(KV_KEYS.ADMIN_MEMBERSHIPS, []);
  const list = Array.isArray(stored) ? stored.filter((m) => m && typeof m.id === 'string') : [];
  const withoutRoot = list.filter((m) => m.id !== 'adm_root_owner' && !isRootOwnerIdentity(m));
  return [buildRootOwnerMembership(), ...withoutRoot];
}

export async function saveAdminMemberships(list: AdminMembership[], actorUid: string): Promise<void> {
  const nonRoot = list.filter((m) => m.id !== 'adm_root_owner' && !isRootOwnerIdentity(m));
  await kvSet(KV_KEYS.ADMIN_MEMBERSHIPS, nonRoot.slice(0, 500), 'Multi-Tier Admin Memberships', actorUid);
}

export async function recordAdminAuditLog(params: {
  actorUid: string;
  actorEmail?: string;
  actorRole?: string;
  tenantId?: number | null;
  eventType: string;
  resourceId?: string;
  summary: string;
  metadata?: Record<string, unknown>;
  ipAddress?: string;
}): Promise<void> {
  await logPlatformAudit({
    actorUid: params.actorUid,
    actorEmail: params.actorEmail,
    actorRole: params.actorRole || 'admin',
    tenantId: params.tenantId ?? 1,
    eventType: params.eventType,
    resourceType: 'admin_membership',
    resourceId: params.resourceId || '',
    summary: params.summary,
    metadata: params.metadata || {},
    ipAddress: params.ipAddress || '',
  });
}
