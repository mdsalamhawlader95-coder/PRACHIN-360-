import crypto from 'node:crypto';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { desc, eq, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { adminSecuritySettings, securityConfigChangeRequests } from '../db/platformSchema.ts';
import { platformAuditLogs } from '../db/saasSchema.ts';
import {
  BASELINE_LIMITS_BY_TIER_AND_KYC,
  buildIdentityFingerprint,
  isSamePersonIdentity,
} from './companyFinancialSecurity.ts';

export type SecurityConfigChangeType =
  | 'tier_limits'
  | 'points_rate'
  | 'security_policy'
  | 'kill_switch';

export const DEFAULT_SESSION_FRESHNESS_MAX_AGE_SECONDS = 900; // 15 minutes
export const DEFAULT_COOLING_OFF_BY_TYPE: Record<SecurityConfigChangeType, number> = {
  tier_limits: 60,
  points_rate: 45,
  security_policy: 60,
  kill_switch: 60,
};

export interface VerifiedActorIdentity {
  uid: string;
  email?: string;
  name?: string;
  authTimeSec?: number;
  issuedAtSec?: number;
}

export function getCoolingOffSecondsForType(changeType: SecurityConfigChangeType): number {
  const envOverride = Number(process.env.SECURITY_CHANGE_COOLING_OFF_SECONDS);
  if (Number.isFinite(envOverride) && envOverride >= 5 && envOverride <= 86400) {
    return Math.round(envOverride);
  }
  return DEFAULT_COOLING_OFF_BY_TYPE[changeType] ?? 60;
}

export function getSessionFreshnessMaxAgeSeconds(): number {
  const envOverride = Number(process.env.SUPER_ADMIN_FRESH_SESSION_MAX_AGE_SECONDS);
  if (Number.isFinite(envOverride) && envOverride >= 60 && envOverride <= 900) {
    return Math.round(envOverride);
  }
  return DEFAULT_SESSION_FRESHNESS_MAX_AGE_SECONDS;
}

export function timingSafeStringMatch(supplied: string, expected: string): boolean {
  if (!supplied || !expected) return false;
  const a = Buffer.from(supplied, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((v) => stableStringify(v)).join(',')}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj)
    .filter((k) => obj[k] !== undefined)
    .sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(obj[k])}`).join(',')}}`;
}

export function hashNormalizedPayload(payload: Record<string, unknown>): string {
  return crypto.createHash('sha256').update(stableStringify(payload)).digest('hex');
}

export async function logSecurityAlertViolation(input: {
  actorUid: string;
  actorEmail?: string;
  actorRole?: string;
  eventType: string;
  resourceType: string;
  resourceId: string;
  summary: string;
  metadata?: Record<string, unknown>;
  ipAddress?: string;
}): Promise<void> {
  try {
    await db.insert(platformAuditLogs).values({
      tenantId: 1,
      actorUid: input.actorUid || 'unknown',
      actorEmail: input.actorEmail || input.actorUid || 'unknown',
      actorRole: input.actorRole || 'super_admin',
      eventType: `SECURITY_ALERT:${input.eventType}`,
      resourceType: input.resourceType,
      resourceId: input.resourceId || 'global',
      summary: `[SECURITY ALERT] ${input.summary}`,
      metadataJson: {
        alertSeverity: 'critical',
        ...(input.metadata || {}),
      },
      ipAddress: input.ipAddress || '',
    });
  } catch (err) {
    console.error('Failed to persist security alert audit log:', err);
  }
}

export function verifyFreshSessionClaim(
  user?: DecodedIdToken | VerifiedActorIdentity,
  maxAgeSeconds = getSessionFreshnessMaxAgeSeconds(),
): { ok: true; ageSeconds: number } | { ok: false; code: 'FRESH_AUTH_REQUIRED'; error: string; ageSeconds: number | null } {
  if (!user) {
    return {
      ok: false,
      code: 'FRESH_AUTH_REQUIRED',
      ageSeconds: null,
      error: 'সংবেদনশীল নিরাপত্তা পরিবর্তনের জন্য সক্রিয় সেশন যাচাই আবশ্যক।',
    };
  }
  const nowSec = Math.floor(Date.now() / 1000);
  const rawAuthTime =
    (user as DecodedIdToken).auth_time ??
    (user as VerifiedActorIdentity).authTimeSec ??
    (user as DecodedIdToken).iat ??
    (user as VerifiedActorIdentity).issuedAtSec;

  const authTime = Number(rawAuthTime);
  if (!Number.isFinite(authTime) || authTime <= 0 || authTime > nowSec + 120) {
    return {
      ok: false,
      code: 'FRESH_AUTH_REQUIRED',
      ageSeconds: null,
      error: 'সেশনের প্রমাণীকরণ সময় (Fresh Auth Claim) পাওয়া যায়নি বা অবৈধ। অনুগ্রহ করে পুনরায় লগইন করুন।',
    };
  }

  const ageSeconds = Math.max(0, nowSec - authTime);
  if (ageSeconds > maxAgeSeconds) {
    return {
      ok: false,
      code: 'FRESH_AUTH_REQUIRED',
      ageSeconds,
      error: `নিরাপত্তা নীতি: এই সেশনটি ${Math.floor(ageSeconds / 60)} মিনিট পুরোনো (সর্বোচ্চ অনুমোদিত ${Math.floor(maxAgeSeconds / 60)} মিনিট)। সংবেদনশীল পরিবর্তনের আগে পুনরায় সাইন-ইন (Re-authenticate) করুন।`,
    };
  }

  return { ok: true, ageSeconds };
}

export async function verifySecurityPinOrMfa(input: {
  pin?: string;
  recoveryCode?: string;
}): Promise<{ ok: true; method: 'pin' | 'recovery_code' } | { ok: false; code: 'SECURITY_PIN_OR_MFA_REQUIRED'; error: string }> {
  const pin = String(input.pin || '').trim();
  const recoveryCode = String(input.recoveryCode || '').trim().toUpperCase();
  const expectedPin = (process.env.FINANCIAL_SECURITY_PIN || '360360').trim();

  if (pin && timingSafeStringMatch(pin, expectedPin)) {
    return { ok: true, method: 'pin' };
  }

  if (recoveryCode) {
    const [sec] = await db
      .select({
        id: adminSecuritySettings.id,
        mfaEnabled: adminSecuritySettings.mfaEnabled,
        recoveryCodesHash: adminSecuritySettings.recoveryCodesHash,
      })
      .from(adminSecuritySettings)
      .where(eq(adminSecuritySettings.configKey, 'global'))
      .limit(1);

    if (sec && Array.isArray(sec.recoveryCodesHash) && sec.recoveryCodesHash.length > 0) {
      const codeHash = crypto.createHash('sha256').update(recoveryCode).digest('hex');
      if (sec.recoveryCodesHash.includes(codeHash)) {
        // Consume recovery code so it is strictly single-use
        const remaining = sec.recoveryCodesHash.filter((h) => h !== codeHash);
        await db
          .update(adminSecuritySettings)
          .set({ recoveryCodesHash: remaining, updatedAt: new Date() })
          .where(eq(adminSecuritySettings.id, sec.id));
        return { ok: true, method: 'recovery_code' };
      }
    }
  }

  return {
    ok: false,
    code: 'SECURITY_PIN_OR_MFA_REQUIRED',
    error: 'সংবেদনশীল কনফিগারেশন পরিবর্তনের জন্য সঠিক মাস্টার সিকিউরিটি পিন অথবা বৈধ MFA রিকভারি কোড প্রদান বাধ্যতামূলক।',
  };
}

export function normalizeAndValidateConfigPayload(
  changeType: SecurityConfigChangeType,
  rawBody: Record<string, unknown>,
):
  | { ok: true; payload: Record<string, unknown>; payloadHash: string }
  | { ok: false; status: 400 | 403; code: string; error: string } {
  const b = rawBody || {};

  // Reject any attempt to tamper with immutable core financial policies
  const forbiddenKeys = [
    'disableMultiPersonApproval',
    'bypassMultiPersonApproval',
    'disableCompanyReserveProtection',
    'disableEmergencyFreeze',
    'disableKillSwitch',
    'bypassTransferLimit',
    'maxSingleTransferCap',
    'companyReserveFloorPercent',
    'overrideBaselineLimits',
    'allowSingleAdminDrain',
  ];
  for (const fk of forbiddenKeys) {
    if (b[fk] !== undefined) {
      return {
        ok: false,
        status: 403,
        code: 'CORE_POLICY_IMMUTABLE',
        error: `কোর আর্থিক নিরাপত্তা নীতিমালা (${fk}) পরিবর্তন বা শিথিল করা সম্পূর্ণ নিষিদ্ধ।`,
      };
    }
  }

  if (changeType === 'tier_limits') {
    const normalized: Record<string, unknown> = {};
    if (b.customerBaselineDailyLimit !== undefined) {
      const val = Number(b.customerBaselineDailyLimit);
      if (!Number.isFinite(val) || val < 10 || val > 2500) {
        return {
          ok: false,
          status: 403,
          code: 'CORE_POLICY_IMMUTABLE',
          error: 'কাস্টমার দৈনিক বেসলাইন সীমা ১০ থেকে সর্বোচ্চ ২,৫০০ পয়েন্টের মধ্যে রাখতে হবে (নিরাপত্তা বেসলাইন লঙ্ঘন অনুমোদিত নয়)।',
        };
      }
      normalized.customerBaselineDailyLimit = Math.round(val);
    }
    if (b.headOfficeMaxDailyLimit !== undefined) {
      const val = Number(b.headOfficeMaxDailyLimit);
      const maxCorporateCeiling = BASELINE_LIMITS_BY_TIER_AND_KYC.corporate_ownership.daily; // 5,000,000
      if (!Number.isFinite(val) || val < 1000 || val > maxCorporateCeiling) {
        return {
          ok: false,
          status: 403,
          code: 'CORE_POLICY_IMMUTABLE',
          error: `হেড অফিস সর্বোচ্চ দৈনিক সীমা ১,০০০ থেকে সর্বোচ্চ ${maxCorporateCeiling.toLocaleString('en-US')} পয়েন্টের মধ্যে থাকতে হবে।`,
        };
      }
      normalized.headOfficeMaxDailyLimit = Math.round(val);
    }
    if (b.multiplierMode !== undefined) {
      const mode = String(b.multiplierMode).trim();
      if (!['alternating_4x_5x', 'fixed_4x', 'fixed_5x'].includes(mode)) {
        return {
          ok: false,
          status: 400,
          code: 'INVALID_MULTIPLIER_MODE',
          error: 'অবৈধ স্তর মাল্টিপ্লায়ার মোড।',
        };
      }
      normalized.multiplierMode = mode;
    }

    if (Object.keys(normalized).length === 0) {
      return {
        ok: false,
        status: 400,
        code: 'EMPTY_CHANGE_PAYLOAD',
        error: 'পরিবর্তনের জন্য কমপক্ষে একটি বৈধ সীমা প্যারামিটার প্রদান করুন।',
      };
    }

    return { ok: true, payload: normalized, payloadHash: hashNormalizedPayload(normalized) };
  }

  if (changeType === 'points_rate') {
    const nextRate = Number(b.pointConversionRateBdt);
    if (!Number.isFinite(nextRate) || nextRate < 0.01 || nextRate > 1000) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_POINT_RATE',
        error: 'পয়েন্ট বিনিময় হার ০.০১ থেকে ১,০০০ টাকার মধ্যে হতে হবে।',
      };
    }
    const normalized = {
      pointConversionRateBdt: Math.round(nextRate * 100) / 100,
    };
    return { ok: true, payload: normalized, payloadHash: hashNormalizedPayload(normalized) };
  }

  if (changeType === 'security_policy') {
    if (b.mfaEnabled === false) {
      return {
        ok: false,
        status: 403,
        code: 'CORE_POLICY_IMMUTABLE',
        error: 'প্ল্যাটফর্মের MFA নিরাপত্তা সক্রিয় থাকলে তা এককভাবে বা সাধারণ সিকিউরিটি আপডেটের মাধ্যমে বন্ধ করা সম্পূর্ণ নিষিদ্ধ।',
      };
    }
    const normalized: Record<string, unknown> = {};
    if (b.adminSubdomain !== undefined) {
      normalized.adminSubdomain = String(b.adminSubdomain).trim().slice(0, 120);
    }
    if (b.portalPath !== undefined) {
      const p = String(b.portalPath).trim().slice(0, 80);
      normalized.portalPath = p.startsWith('/') ? p : '/super-admin';
    }
    if (b.processingTargetText !== undefined) {
      normalized.processingTargetText = String(b.processingTargetText).trim().slice(0, 60);
    }
    if (b.maintenanceBanner !== undefined) {
      normalized.maintenanceBanner = String(b.maintenanceBanner).trim().slice(0, 300);
    }
    if (typeof b.walletIconVisible === 'boolean') {
      normalized.walletIconVisible = b.walletIconVisible;
    }
    if (b.setupMfa === true) {
      normalized.setupMfa = true;
    }
    if (Object.keys(normalized).length === 0) {
      return {
        ok: false,
        status: 400,
        code: 'EMPTY_CHANGE_PAYLOAD',
        error: 'সিকিউরিটি নীতিতে পরিবর্তনের জন্য কমপক্ষে একটি বৈধ ক্ষেত্র প্রদান করুন।',
      };
    }
    return { ok: true, payload: normalized, payloadHash: hashNormalizedPayload(normalized) };
  }

  if (changeType === 'kill_switch') {
    const normalized = {
      hideIcons: b.hideIcons !== undefined ? Boolean(b.hideIcons) : true,
      serviceMode: String(b.serviceMode || 'locked').trim().slice(0, 32),
    };
    return { ok: true, payload: normalized, payloadHash: hashNormalizedPayload(normalized) };
  }

  return {
    ok: false,
    status: 400,
    code: 'UNSUPPORTED_CHANGE_TYPE',
    error: 'অসমর্থিত কনফিগারেশন পরিবর্তন ধরন।',
  };
}

export async function createPendingSecurityChangeRequest(input: {
  actor: DecodedIdToken;
  changeType: SecurityConfigChangeType;
  targetEndpoint: string;
  rawBody: Record<string, unknown>;
  pin?: string;
  recoveryCode?: string;
  reason?: string;
  ipAddress?: string;
}): Promise<
  | { ok: true; request: typeof securityConfigChangeRequests.$inferSelect }
  | { ok: false; status: number; code: string; error: string }
> {
  // 1. Fresh auth
  const fresh = verifyFreshSessionClaim(input.actor);
  if (!fresh.ok) {
    await logSecurityAlertViolation({
      actorUid: input.actor.uid,
      actorEmail: input.actor.email,
      eventType: 'STALE_SESSION_CREATE_CHANGE_BLOCKED',
      resourceType: 'security_config_change_requests',
      resourceId: input.changeType,
      summary: `Blocked security change request creation due to stale session (age=${fresh.ageSeconds}s)`,
      ipAddress: input.ipAddress,
    });
    return { ok: false, status: 403, code: fresh.code, error: fresh.error };
  }

  // 2. PIN or MFA
  const pinCheck = await verifySecurityPinOrMfa({ pin: input.pin, recoveryCode: input.recoveryCode });
  if (!pinCheck.ok) {
    await logSecurityAlertViolation({
      actorUid: input.actor.uid,
      actorEmail: input.actor.email,
      eventType: 'INVALID_PIN_CREATE_CHANGE_BLOCKED',
      resourceType: 'security_config_change_requests',
      resourceId: input.changeType,
      summary: `Blocked security change request creation due to missing/invalid Security PIN or MFA`,
      ipAddress: input.ipAddress,
    });
    return { ok: false, status: 403, code: pinCheck.code, error: pinCheck.error };
  }

  // 3. Validate bounds & immutable policies
  const validated = normalizeAndValidateConfigPayload(input.changeType, input.rawBody);
  if (!validated.ok) {
    if (validated.status === 403) {
      await logSecurityAlertViolation({
        actorUid: input.actor.uid,
        actorEmail: input.actor.email,
        eventType: 'CORE_POLICY_BYPASS_ATTEMPT_BLOCKED',
        resourceType: 'security_config_change_requests',
        resourceId: input.changeType,
        summary: `Blocked core policy violation in change request: ${validated.error}`,
        metadata: { rawBody: input.rawBody },
        ipAddress: input.ipAddress,
      });
    }
    return validated;
  }

  const requesterFp = await buildIdentityFingerprint(input.actor.uid, input.actor.email);
  const requestCode = `SCR-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const coolingOffSeconds = getCoolingOffSecondsForType(input.changeType);
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

  const [created] = await db
    .insert(securityConfigChangeRequests)
    .values({
      tenantId: 1,
      requestCode,
      changeType: input.changeType,
      targetEndpoint: input.targetEndpoint,
      payloadJson: validated.payload,
      payloadHash: validated.payloadHash,
      reason: String(input.reason || `Pending dual-control change for ${input.changeType}`).trim().slice(0, 300),
      requesterUid: input.actor.uid,
      requesterEmail: requesterFp.canonicalEmail || input.actor.email || '',
      requesterFingerprint: JSON.stringify(requesterFp),
      status: 'pending',
      coolingOffSeconds,
      expiresAt,
    })
    .returning();

  await db.insert(platformAuditLogs).values({
    tenantId: 1,
    actorUid: input.actor.uid,
    actorEmail: requesterFp.canonicalEmail || input.actor.email || input.actor.uid,
    actorRole: 'super_admin',
    eventType: 'SECURITY_CONFIG_CHANGE_REQUESTED',
    resourceType: 'security_config_change_requests',
    resourceId: created.requestCode,
    summary: `Pending security change request ${created.requestCode} created for ${input.changeType} (coolingOff=${coolingOffSeconds}s)`,
    metadataJson: {
      requestCode: created.requestCode,
      changeType: input.changeType,
      payloadHash: validated.payloadHash,
      coolingOffSeconds,
    },
    ipAddress: input.ipAddress || '',
  });

  return { ok: true, request: created };
}

export async function decidePendingSecurityChangeRequest(input: {
  requestCode: string;
  decision: 'approved' | 'rejected' | 'cancelled';
  actor: DecodedIdToken;
  pin?: string;
  recoveryCode?: string;
  rejectedReason?: string;
  ipAddress?: string;
}): Promise<
  | { ok: true; request: typeof securityConfigChangeRequests.$inferSelect }
  | { ok: false; status: number; code: string; error: string }
> {
  // 1. Fresh auth check on co-signer / actor
  const fresh = verifyFreshSessionClaim(input.actor);
  if (!fresh.ok) {
    await logSecurityAlertViolation({
      actorUid: input.actor.uid,
      actorEmail: input.actor.email,
      actorRole: 'admin',
      eventType: 'STALE_SESSION_APPROVAL_BLOCKED',
      resourceType: 'security_config_change_requests',
      resourceId: input.requestCode,
      summary: `Blocked approval decision on ${input.requestCode} due to stale session`,
      ipAddress: input.ipAddress,
    });
    return { ok: false, status: 403, code: fresh.code, error: fresh.error };
  }

  // 2. PIN or MFA check on co-signer / actor (for approvals; cancel/reject also verified)
  const pinCheck = await verifySecurityPinOrMfa({ pin: input.pin, recoveryCode: input.recoveryCode });
  if (!pinCheck.ok) {
    await logSecurityAlertViolation({
      actorUid: input.actor.uid,
      actorEmail: input.actor.email,
      actorRole: 'admin',
      eventType: 'INVALID_PIN_APPROVAL_BLOCKED',
      resourceType: 'security_config_change_requests',
      resourceId: input.requestCode,
      summary: `Blocked decision on ${input.requestCode} due to missing/invalid Security PIN or MFA`,
      ipAddress: input.ipAddress,
    });
    return { ok: false, status: 403, code: pinCheck.code, error: pinCheck.error };
  }

  const approverFp = await buildIdentityFingerprint(input.actor.uid, input.actor.email);

  const txResult = await db.transaction(async (tx) => {
    const lockedRows = await tx.execute(
      sql`SELECT * FROM security_config_change_requests WHERE request_code = ${input.requestCode} FOR UPDATE`,
    );
    const raw = lockedRows.rows[0] as Record<string, unknown> | undefined;
    if (!raw) {
      return {
        ok: false as const,
        status: 404,
        code: 'CHANGE_REQUEST_NOT_FOUND',
        error: 'পরিবর্তন অনুরোধটি পাওয়া যায়নি।',
      };
    }

    const currentStatus = String(raw.status || '');
    const expiresAt = raw.expires_at ? new Date(String(raw.expires_at)) : null;

    if (input.decision === 'cancelled') {
      if (currentStatus === 'executed') {
        return {
          ok: false as const,
          status: 403,
          code: 'CHANGE_REQUEST_ALREADY_EXECUTED',
          error: 'ইতিমধ্যেই কার্যকর হওয়া পরিবর্তন অনুরোধ বাতিল করা যায় না।',
        };
      }
      if (currentStatus === 'cancelled' || currentStatus === 'rejected') {
        return {
          ok: false as const,
          status: 400,
          code: 'CHANGE_REQUEST_ALREADY_CLOSED',
          error: `অনুরোধটি ইতিমধ্যেই '${currentStatus}' অবস্থায় রয়েছে।`,
        };
      }
      const [updated] = await tx
        .update(securityConfigChangeRequests)
        .set({
          status: 'cancelled',
          rejectedReason: String(input.rejectedReason || 'Cancelled by authorized admin').slice(0, 300),
          updatedAt: new Date(),
        })
        .where(eq(securityConfigChangeRequests.requestCode, input.requestCode))
        .returning();
      return { ok: true as const, request: updated, auditEvent: 'SECURITY_CONFIG_CHANGE_CANCELLED' };
    }

    if (currentStatus !== 'pending') {
      return {
        ok: false as const,
        status: 403,
        code: 'CHANGE_REQUEST_NOT_PENDING',
        error: `অনুরোধটি বর্তমানে '${currentStatus}' অবস্থায় রয়েছে; নতুন করে অনুমোদন দেওয়া যাবে না।`,
      };
    }

    if (expiresAt && expiresAt.getTime() <= Date.now()) {
      return {
        ok: false as const,
        status: 403,
        code: 'CHANGE_REQUEST_EXPIRED',
        error: 'অনুরোধের মেয়াদ শেষ হয়ে গেছে। নতুন অনুরোধ জমা দিন।',
      };
    }

    if (input.decision === 'rejected') {
      const [updated] = await tx
        .update(securityConfigChangeRequests)
        .set({
          status: 'rejected',
          approverUid: input.actor.uid,
          approverEmail: approverFp.canonicalEmail || input.actor.email || '',
          approverFingerprint: JSON.stringify(approverFp),
          rejectedReason: String(input.rejectedReason || 'Rejected by second authority').slice(0, 300),
          updatedAt: new Date(),
        })
        .where(eq(securityConfigChangeRequests.requestCode, input.requestCode))
        .returning();
      return { ok: true as const, request: updated, auditEvent: 'SECURITY_CONFIG_CHANGE_REJECTED' };
    }

    // Strict independent second approver verification
    let requesterFp = {
      uid: String(raw.requester_uid || ''),
      canonicalEmail: String(raw.requester_email || ''),
      phone: '',
      nidHash: '',
      digitalCommNumber: '',
    };
    if (raw.requester_fingerprint) {
      try {
        requesterFp = JSON.parse(String(raw.requester_fingerprint));
      } catch {
        // fallback above
      }
    }

    const sameCheck = isSamePersonIdentity(requesterFp, approverFp);
    if (sameCheck.same) {
      return {
        ok: false as const,
        status: 403,
        code: 'DUPLICATE_PERSON_APPROVAL_BLOCKED',
        error: sameCheck.reason || 'প্রস্তাবকারী নিজে বা একই পরিচয়ের অন্য অ্যাকাউন্ট দিয়ে দ্বিতীয় অনুমোদন দেওয়া সম্পূর্ণ নিষিদ্ধ।',
      };
    }

    const coolingOffSeconds = Number(raw.cooling_off_seconds ?? 60);
    const now = new Date();
    const coolingOffUntil = new Date(now.getTime() + coolingOffSeconds * 1000);

    const [updated] = await tx
      .update(securityConfigChangeRequests)
      .set({
        status: 'approved',
        approverUid: input.actor.uid,
        approverEmail: approverFp.canonicalEmail || input.actor.email || '',
        approverFingerprint: JSON.stringify(approverFp),
        approvedAt: now,
        coolingOffUntil,
        updatedAt: now,
      })
      .where(eq(securityConfigChangeRequests.requestCode, input.requestCode))
      .returning();

    return { ok: true as const, request: updated, auditEvent: 'SECURITY_CONFIG_CHANGE_APPROVED' };
  });

  if (!txResult.ok) {
    if (txResult.code === 'DUPLICATE_PERSON_APPROVAL_BLOCKED') {
      await logSecurityAlertViolation({
        actorUid: input.actor.uid,
        actorEmail: approverFp.canonicalEmail || input.actor.email,
        actorRole: 'admin',
        eventType: 'DUPLICATE_PERSON_APPROVAL_BLOCKED',
        resourceType: 'security_config_change_requests',
        resourceId: input.requestCode,
        summary: `Blocked same-person / duplicate-identity approval on ${input.requestCode}: ${txResult.error}`,
        metadata: { requestCode: input.requestCode, approverUid: input.actor.uid },
        ipAddress: input.ipAddress,
      });
    }
    return txResult;
  }

  await db.insert(platformAuditLogs).values({
    tenantId: 1,
    actorUid: input.actor.uid,
    actorEmail: approverFp.canonicalEmail || input.actor.email || input.actor.uid,
    actorRole: 'admin',
    eventType: txResult.auditEvent,
    resourceType: 'security_config_change_requests',
    resourceId: input.requestCode,
    summary: `Security change request ${input.requestCode} marked '${txResult.request.status}' by ${input.actor.uid}`,
    metadataJson: {
      requestCode: input.requestCode,
      status: txResult.request.status,
      coolingOffUntil: txResult.request.coolingOffUntil?.toISOString() ?? null,
    },
    ipAddress: input.ipAddress || '',
  });

  return { ok: true, request: txResult.request };
}

export async function authorizeAndConsumeSensitiveConfigChange(input: {
  actor: DecodedIdToken | undefined;
  changeType: SecurityConfigChangeType;
  targetEndpoint: string;
  rawBody: Record<string, unknown>;
  pin?: string;
  recoveryCode?: string;
  changeRequestId?: string;
  ipAddress?: string;
}): Promise<
  | {
      ok: true;
      requestCode: string;
      approvedPayload: Record<string, unknown>;
      approverUid: string;
      approverEmail: string;
    }
  | { ok: false; status: number; code: string; error: string; details?: Record<string, unknown> }
> {
  if (!input.actor) {
    return {
      ok: false,
      status: 401,
      code: 'AUTH_REQUIRED',
      error: 'অনুগ্রহ করে আগে Super Admin অ্যাকাউন্টে সাইন ইন করুন।',
    };
  }

  // 1. Fresh Auth verification
  const fresh = verifyFreshSessionClaim(input.actor);
  if (!fresh.ok) {
    await logSecurityAlertViolation({
      actorUid: input.actor.uid,
      actorEmail: input.actor.email,
      eventType: 'STALE_SUPER_ADMIN_SESSION_BLOCKED',
      resourceType: input.changeType,
      resourceId: input.targetEndpoint,
      summary: `Blocked ${input.targetEndpoint} mutation with stale session token (age=${fresh.ageSeconds}s)`,
      metadata: { targetEndpoint: input.targetEndpoint, ageSeconds: fresh.ageSeconds },
      ipAddress: input.ipAddress,
    });
    return { ok: false, status: 403, code: fresh.code, error: fresh.error };
  }

  // 2. Security PIN or MFA Verification
  const pinCheck = await verifySecurityPinOrMfa({ pin: input.pin, recoveryCode: input.recoveryCode });
  if (!pinCheck.ok) {
    await logSecurityAlertViolation({
      actorUid: input.actor.uid,
      actorEmail: input.actor.email,
      eventType: 'MISSING_OR_INVALID_SECURITY_PIN',
      resourceType: input.changeType,
      resourceId: input.targetEndpoint,
      summary: `Blocked ${input.targetEndpoint} mutation: missing or invalid Security PIN / MFA`,
      metadata: { targetEndpoint: input.targetEndpoint },
      ipAddress: input.ipAddress,
    });
    return { ok: false, status: 403, code: pinCheck.code, error: pinCheck.error };
  }

  // 3. Immutable core policy & parameter bounds check
  const validated = normalizeAndValidateConfigPayload(input.changeType, input.rawBody);
  if (!validated.ok) {
    if (validated.status === 403) {
      await logSecurityAlertViolation({
        actorUid: input.actor.uid,
        actorEmail: input.actor.email,
        eventType: 'CORE_POLICY_BYPASS_ATTEMPT_BLOCKED',
        resourceType: input.changeType,
        resourceId: input.targetEndpoint,
        summary: `Blocked ${input.targetEndpoint} core policy override attempt: ${validated.error}`,
        metadata: { targetEndpoint: input.targetEndpoint, rawBody: input.rawBody },
        ipAddress: input.ipAddress,
      });
    }
    return validated;
  }

  // 4. Require explicit approved Dual-Control Change Request ID
  const requestCode = String(input.changeRequestId || '').trim();
  if (!requestCode) {
    await logSecurityAlertViolation({
      actorUid: input.actor.uid,
      actorEmail: input.actor.email,
      eventType: 'UNAUTHORIZED_SINGLE_SESSION_CONFIG_ATTEMPT',
      resourceType: input.changeType,
      resourceId: input.targetEndpoint,
      summary: `Blocked direct single-session change on ${input.targetEndpoint} without second-approver Change Request ID`,
      metadata: { targetEndpoint: input.targetEndpoint, payloadHash: validated.payloadHash },
      ipAddress: input.ipAddress,
    });
    return {
      ok: false,
      status: 403,
      code: 'DUAL_APPROVAL_REQUIRED',
      error: 'একক সেশন দিয়ে সরাসরি এই পরিবর্তন অনুমোদিত নয়। আগে Pending Change Request তৈরি করে স্বাধীন দ্বিতীয় অনুমোদনকারী (Co-Signer) ও Cooling-Off সম্পন্ন করুন।',
    };
  }

  // 5. Atomic DB transaction with PostgreSQL FOR UPDATE row lock
  const txOutcome = await db.transaction(async (tx) => {
    const locked = await tx.execute(
      sql`SELECT * FROM security_config_change_requests WHERE request_code = ${requestCode} FOR UPDATE`,
    );
    const row = locked.rows[0] as Record<string, unknown> | undefined;

    if (!row) {
      return {
        ok: false as const,
        status: 403,
        code: 'CHANGE_REQUEST_NOT_FOUND',
        auditEvent: 'UNKNOWN_CHANGE_REQUEST_BLOCKED',
        error: `অনুমোদন অনুরোধ (${requestCode}) পাওয়া যায়নি।`,
      };
    }

    if (String(row.change_type || '') !== input.changeType) {
      return {
        ok: false as const,
        status: 403,
        code: 'CHANGE_TYPE_MISMATCH',
        auditEvent: 'CHANGE_TYPE_MISMATCH_BLOCKED',
        error: `অনুরোধ (${requestCode}) এই কনফিগারেশন ধরনের (${input.changeType}) জন্য নয়।`,
      };
    }

    const status = String(row.status || '');
    if (status === 'executed') {
      return {
        ok: false as const,
        status: 403,
        code: 'CHANGE_REQUEST_ALREADY_EXECUTED',
        auditEvent: 'CHANGE_REQUEST_REPLAY_BLOCKED',
        error: `অনুমোদন অনুরোধ (${requestCode}) ইতিমধ্যেই একবার ব্যবহৃত হয়েছে। একই অনুমোদন পুনরায় ব্যবহার করা যাবে না।`,
      };
    }
    if (status === 'cancelled' || status === 'rejected') {
      return {
        ok: false as const,
        status: 403,
        code: 'CHANGE_REQUEST_NOT_ACTIVE',
        auditEvent: 'CANCELLED_CHANGE_REQUEST_BLOCKED',
        error: `বাতিল বা প্রত্যাখ্যাত অনুরোধ (${requestCode}) দিয়ে পরিবর্তন কার্যকর করা যাবে না। নতুন অনুরোধ ও অনুমোদন প্রয়োজন।`,
      };
    }
    if (status !== 'approved') {
      return {
        ok: false as const,
        status: 403,
        code: 'DUAL_APPROVAL_REQUIRED',
        auditEvent: 'UNAPPROVED_CHANGE_REQUEST_BLOCKED',
        error: `অনুরোধ (${requestCode}) এখনো দ্বিতীয় স্বাধীন অনুমোদনকারী দ্বারা অনুমোদিত হয়নি (বর্তমান অবস্থা: ${status})।`,
      };
    }

    const expiresAt = row.expires_at ? new Date(String(row.expires_at)) : null;
    if (expiresAt && expiresAt.getTime() <= Date.now()) {
      return {
        ok: false as const,
        status: 403,
        code: 'CHANGE_REQUEST_EXPIRED',
        auditEvent: 'EXPIRED_CHANGE_REQUEST_BLOCKED',
        error: `অনুরোধ (${requestCode})-এর মেয়াদ উত্তীর্ণ হয়েছে।`,
      };
    }

    // Re-verify distinct identities at execution time
    let requesterFp = {
      uid: String(row.requester_uid || ''),
      canonicalEmail: String(row.requester_email || ''),
      phone: '',
      nidHash: '',
      digitalCommNumber: '',
    };
    let approverFp = {
      uid: String(row.approver_uid || ''),
      canonicalEmail: String(row.approver_email || ''),
      phone: '',
      nidHash: '',
      digitalCommNumber: '',
    };
    try {
      if (row.requester_fingerprint) requesterFp = JSON.parse(String(row.requester_fingerprint));
      if (row.approver_fingerprint) approverFp = JSON.parse(String(row.approver_fingerprint));
    } catch {
      // ignore parse fallback
    }

    const samePersonAtExec = isSamePersonIdentity(requesterFp, approverFp);
    if (!approverFp.uid || samePersonAtExec.same) {
      return {
        ok: false as const,
        status: 403,
        code: 'DUPLICATE_PERSON_APPROVAL_BLOCKED',
        auditEvent: 'DUPLICATE_PERSON_EXECUTION_BLOCKED',
        error: 'প্রস্তাবকারী ও অনুমোদনকারী সম্পূর্ণ ভিন্ন ব্যক্তি হওয়া বাধ্যতামূলক।',
      };
    }

    // Payload integrity check: cannot swap approved payload for malicious values
    if (String(row.payload_hash || '') !== validated.payloadHash) {
      return {
        ok: false as const,
        status: 403,
        code: 'PAYLOAD_MISMATCH_BLOCKED',
        auditEvent: 'PAYLOAD_TAMPERING_BLOCKED',
        error: `অনুমোদিত পেলোডের সাথে প্রেরিত তথ্যের মিল নেই (${requestCode})। পরিবর্তন ব্লক করা হয়েছে।`,
      };
    }

    // Enforce Cooling-off Period before execution becomes active
    const coolingOffUntil = row.cooling_off_until ? new Date(String(row.cooling_off_until)) : null;
    if (!coolingOffUntil || coolingOffUntil.getTime() > Date.now()) {
      const remainingSeconds = coolingOffUntil
        ? Math.max(1, Math.ceil((coolingOffUntil.getTime() - Date.now()) / 1000))
        : Number(row.cooling_off_seconds ?? 60);
      return {
        ok: false as const,
        status: 403,
        code: 'COOLING_OFF_ACTIVE',
        auditEvent: 'COOLING_OFF_VIOLATION_BLOCKED',
        details: {
          coolingOffUntil: coolingOffUntil?.toISOString() ?? null,
          remainingSeconds,
        },
        error: `কুলিং-অফ পিরিয়ড চলমান রয়েছে। চূড়ান্ত কার্যকর করার আগে আরও ${remainingSeconds} সেকেন্ড অপেক্ষা করুন (${coolingOffUntil?.toISOString() || ''})।`,
      };
    }

    // Consume approved change request atomically (strict single-use)
    const now = new Date();
    await tx
      .update(securityConfigChangeRequests)
      .set({
        status: 'executed',
        executedByUid: input.actor!.uid,
        executedAt: now,
        updatedAt: now,
      })
      .where(eq(securityConfigChangeRequests.requestCode, requestCode));

    return {
      ok: true as const,
      requestCode,
      approvedPayload: (row.payload_json as Record<string, unknown>) || validated.payload,
      approverUid: approverFp.uid,
      approverEmail: approverFp.canonicalEmail,
    };
  });

  if (!txOutcome.ok) {
    await logSecurityAlertViolation({
      actorUid: input.actor.uid,
      actorEmail: input.actor.email,
      eventType: txOutcome.auditEvent,
      resourceType: input.changeType,
      resourceId: requestCode,
      summary: `Blocked execution of ${requestCode} on ${input.targetEndpoint}: ${txOutcome.error}`,
      metadata: {
        targetEndpoint: input.targetEndpoint,
        requestCode,
        code: txOutcome.code,
        ...(txOutcome.details || {}),
      },
      ipAddress: input.ipAddress,
    });
    return {
      ok: false,
      status: txOutcome.status,
      code: txOutcome.code,
      error: txOutcome.error,
      details: txOutcome.details,
    };
  }

  return txOutcome;
}

export async function listSecurityConfigChangeRequests(limit = 40) {
  return await db
    .select()
    .from(securityConfigChangeRequests)
    .orderBy(desc(securityConfigChangeRequests.createdAt))
    .limit(limit);
}
