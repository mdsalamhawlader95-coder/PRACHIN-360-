import express from 'express';
import crypto from 'node:crypto';
import { and, desc, eq, ilike, or, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { users } from '../db/schema.ts';
import {
  accountRecoveryRequests,
  adminSecuritySettings,
  employeeCompensations,
  financialLedgers,
  roleUpgradeApplications,
  withdrawalRequests,
  workAttendanceLogs,
} from '../db/platformSchema.ts';
import { roles, tenantMemberships } from '../db/saasSchema.ts';
import { generateNextUserIdentity } from '../lib/idGenerator.ts';
import { getAccountStatusMap, pushRecycleBinItem, setAccountStatus } from '../lib/kvStore.ts';
import { logPlatformAudit } from '../lib/saas/tenantContext.ts';
import {
  isRootOwnerUser,
  isSuperAdminUser,
  optionalAuth,
  requireAuth,
  type AuthRequest,
} from '../middleware/auth.ts';
import {
  evaluateGradeTransferPolicy,
  findGradePoolCard,
  findGradePoolCardByUid,
  formatCard4x4,
} from '../lib/gradeCardPool.ts';
import {
  consumeMultiPersonApproval,
  evaluateTransferSecurityAndAntiTheft,
  getEmergencyFreezeState,
} from '../lib/companyFinancialSecurity.ts';
import {
  computeDailyLimitForTier,
  evaluateDailyTransferLimit,
  getTierTransferPolicy,
  saveTierTransferPolicy,
} from '../lib/tierTransferLimits.ts';
import {
  createPrachinAccount,
  ensureUserHas16DigitCardAndReferral,
  generateCustomer16DigitCard,
  getAccountSignupPolicy,
  isUserMustChangePassword,
  markUserPasswordChanged,
  saveAccountSignupPolicy,
} from '../lib/accountOpeningService.ts';
import {
  buildWalletIdempotencyTxRef,
  hashIdempotencyPayload,
  isValidRecipientIdentifier,
  lookupIdempotencyRecord,
  sanitizeIdempotencyKey,
  storeIdempotencyRecord,
} from '../lib/walletHardening.ts';
import {
  authorizeAndConsumeSensitiveConfigChange,
  logSecurityAlertViolation,
} from '../lib/superAdminSecurityAuthority.ts';

export const orgOperationsRouter = express.Router();

export function computeNidHash(nidRaw: string): string {
  const clean = nidRaw.replace(/[^0-9A-Za-z]/g, '').slice(0, 30);
  if (clean.length < 8) return '';
  const secret = process.env.SESSION_SECRET || 'prachin-nid-hmac-v1';
  return crypto.createHmac('sha256', secret).update(clean).digest('hex');
}

export async function getCurrentPointRateBdt(): Promise<number> {
  const [sec] = await db
    .select({ rate: adminSecuritySettings.pointConversionRateBdt })
    .from(adminSecuritySettings)
    .where(eq(adminSecuritySettings.configKey, 'global'))
    .limit(1);
  return Number(sec?.rate ?? 1) || 1;
}

/**
 * Canonical 9-Level Duplicate-Free Organizational Hierarchy:
 * 1. Super Admin / Company Ownership (`company_ownership`)  [sub_tier: `head_office`]
 * 2. Division (`division`)                                  [sub_tier: `divisional_depot`]
 * 3. District (`district`)
 * 4. Thana / Upazila (`thana`)                              [sub_tier: `dealer`]
 * 5. Union / Municipality (`union`)
 * 6. Ward (`ward`)
 * 7. Village (`village`)
 * 8. Marketing Team (`marketing_team`)
 * 9. Customer (`customer`)
 */
export const HIERARCHY_TIERS = [
  { key: 'company_ownership', label: 'Company Ownership (মালিকানা)', roleKey: 'company_owner', rank: 1, canonicalRank: 1, isSubTier: false, subTierOf: null },
  { key: 'head_office', label: 'Head Office (হেড অফিস)', roleKey: 'head_office_admin', rank: 2, canonicalRank: 1, isSubTier: true, subTierOf: 'company_ownership' },
  { key: 'division', label: 'Division (বিভাগীয়)', roleKey: 'division_manager', rank: 3, canonicalRank: 2, isSubTier: false, subTierOf: null },
  { key: 'divisional_depot', label: 'Divisional Depot (বিভাগীয় ডিপো)', roleKey: 'divisional_depot', rank: 4, canonicalRank: 2, isSubTier: true, subTierOf: 'division' },
  { key: 'district', label: 'District (জেলা)', roleKey: 'district_manager', rank: 5, canonicalRank: 3, isSubTier: false, subTierOf: null },
  { key: 'dealer', label: 'Dealer (ডিলার)', roleKey: 'dealer', rank: 6, canonicalRank: 4, isSubTier: true, subTierOf: 'thana' },
  { key: 'thana', label: 'Thana / Upazila (থানা / উপজেলা)', roleKey: 'thana_coordinator', rank: 7, canonicalRank: 4, isSubTier: false, subTierOf: null },
  { key: 'union', label: 'Union / Municipality (ইউনিয়ন / পৌরসভা)', roleKey: 'thana_coordinator', rank: 8, canonicalRank: 5, isSubTier: false, subTierOf: null },
  { key: 'ward', label: 'Ward (ওয়ার্ড)', roleKey: 'village_representative', rank: 9, canonicalRank: 6, isSubTier: false, subTierOf: null },
  { key: 'village', label: 'Village (গ্রাম প্রতিনিধি)', roleKey: 'village_representative', rank: 10, canonicalRank: 7, isSubTier: false, subTierOf: null },
  { key: 'marketing_team', label: 'Marketing Team (মার্কেটিং টিম)', roleKey: 'marketing_agent', rank: 11, canonicalRank: 8, isSubTier: false, subTierOf: null },
  { key: 'customer', label: 'Customer (গ্রাহক)', roleKey: 'customer', rank: 12, canonicalRank: 9, isSubTier: false, subTierOf: null },
] as const;

export const CANONICAL_HIERARCHY_LEVELS = HIERARCHY_TIERS.filter((t) => !t.isSubTier);

export const HIERARCHY_SUB_TIER_MAP: Record<string, string> = {
  head_office: 'company_ownership',
  divisional_depot: 'division',
  dealer: 'thana',
};

const VALID_TIER_SET = new Set<string>(HIERARCHY_TIERS.map((t) => t.key));

function getTierRank(tier: string): number {
  return HIERARCHY_TIERS.find((t) => t.key === tier)?.rank ?? 12;
}

export function canUsersCommunicateByHierarchy(
  sender: {
    uid: string;
    email?: string;
    role: string;
    hierarchyTier: string;
    geoScopeJson: Record<string, string | undefined>;
  },
  target: {
    uid: string;
    email?: string;
    role: string;
    hierarchyTier: string;
    geoScopeJson: Record<string, string | undefined>;
  },
): { allowed: boolean; reason?: string } {
  const superEmail = 'mdsalamhawlader95@gmail.com';
  const senderIsSuper =
    sender.email?.toLowerCase() === superEmail || sender.role === 'admin' || sender.hierarchyTier === 'head_office';
  const targetIsSuper = target.email?.toLowerCase() === superEmail || target.role === 'admin';
  if (senderIsSuper || targetIsSuper) return { allowed: true };

  const sTier = sender.hierarchyTier || 'customer';
  const tTier = target.hierarchyTier || 'customer';
  const sGeo = sender.geoScopeJson || {};
  const tGeo = target.geoScopeJson || {};

  // Company Owners <-> Approved Company Owners & Head Office
  if (sTier === 'company_ownership') {
    if (tTier === 'company_ownership' || tTier === 'head_office' || tTier === 'division') {
      return { allowed: true };
    }
    return { allowed: true }; // Owners have top-level oversight
  }

  // Division & Divisional Depot <-> Same Division members & Head Office
  if (sTier === 'division' || sTier === 'divisional_depot') {
    if (tTier === 'company_ownership' || tTier === 'head_office') return { allowed: true };
    if (sGeo.division && tGeo.division && sGeo.division === tGeo.division) return { allowed: true };
    if (!sGeo.division && (tTier === 'district' || tTier === 'dealer')) return { allowed: true };
    return { allowed: false, reason: 'শুধুমাত্র নিজ বিভাগ, ডিপো বা হেড অফিসের সাথে যোগাযোগ অনুমোদিত।' };
  }

  // District <-> Own District / Division network
  if (sTier === 'district') {
    if (tTier === 'division' || tTier === 'divisional_depot' || tTier === 'head_office') return { allowed: true };
    if (sGeo.district && tGeo.district && sGeo.district === tGeo.district) return { allowed: true };
    if (tGeo.supervisorUid === sender.uid) return { allowed: true };
    return { allowed: false, reason: 'শুধুমাত্র নিজ জেলা নেটওয়ার্ক ও ঊর্ধ্বতন কর্তৃপক্ষের সাথে যোগাযোগ অনুমোদিত।' };
  }

  // Dealer <-> Own Marketing Team, Thana, Village, District, Depot
  if (sTier === 'dealer') {
    if (
      tGeo.dealerUid === sender.uid ||
      tGeo.supervisorUid === sender.uid ||
      tTier === 'district' ||
      tTier === 'divisional_depot' ||
      tTier === 'customer'
    ) {
      return { allowed: true };
    }
    if (sGeo.district && tGeo.district && sGeo.district === tGeo.district) return { allowed: true };
    return { allowed: false, reason: 'ডিলার কেবল নিজস্ব মার্কেটিং টিম, গ্রাহক ও ডিপোর সাথে যোগাযোগ করতে পারবেন।' };
  }

  // Thana, Union, Ward, Marketing Team, Village <-> Own Team, Assigned Dealer, Customers
  if (sTier === 'thana' || sTier === 'union' || sTier === 'ward' || sTier === 'marketing_team' || sTier === 'village') {
    if (
      sGeo.dealerUid === target.uid ||
      sGeo.supervisorUid === target.uid ||
      tTier === 'customer' ||
      (sGeo.dealerUid && sGeo.dealerUid === tGeo.dealerUid) ||
      (sGeo.thana && sGeo.thana === tGeo.thana) ||
      (sGeo.union && sGeo.union === tGeo.union)
    ) {
      return { allowed: true };
    }
    return { allowed: false, reason: 'মার্কেটিং ও মাঠকর্মীরা কেবল নিজ ডিলার, টিম ও গ্রাহকের সাথে যোগাযোগ করতে পারবেন।' };
  }

  // Customer <-> Support, Assigned Dealer / Marketing Team, or General Directory if policy allows
  if (
    tTier === 'marketing_team' ||
    tTier === 'dealer' ||
    tTier === 'village' ||
    tTier === 'ward' ||
    tTier === 'union' ||
    tTier === 'head_office'
  ) {
    return { allowed: true };
  }
  return { allowed: false, reason: 'গ্রাহক একাউন্ট থেকে সরাসরি অন্য স্তরে যোগাযোগ নীতিমালা দ্বারা সীমাবদ্ধ।' };
}

async function getUserWithRoles(uid: string) {
  const [u] = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
  if (!u) return null;
  const memberships = await db
    .select({
      roleKey: roles.key,
      roleNameBn: roles.nameBn,
    })
    .from(tenantMemberships)
    .innerJoin(roles, eq(tenantMemberships.roleId, roles.id))
    .where(eq(tenantMemberships.userUid, uid));
  return { user: u, memberships };
}

async function hasOrgPermission(req: AuthRequest, permKeys: string[]): Promise<boolean> {
  if (!req.user?.uid) return false;
  if (isSuperAdminUser(req.user)) return true;
  const [u] = await db.select().from(users).where(eq(users.uid, req.user.uid)).limit(1);
  if (!u) return false;
  if (permKeys.includes('attendance.verify')) {
    const rank = getTierRank(u.hierarchyTier);
    if (rank <= 6) return true; // company_ownership .. dealer
  }
  if (permKeys.includes('finance.payroll.view') && (u.hierarchyTier === 'company_ownership' || u.hierarchyTier === 'head_office')) {
    return true;
  }
  if (permKeys.includes('ownership.manage') && u.role === 'admin') {
    return true;
  }
  return false;
}

// ==================== B1: WORK-BASED POINT EARNING (ATTENDANCE) ====================
orgOperationsRouter.get('/work/my', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const todayStr = new Date().toISOString().slice(0, 10);
    const monthPrefix = String(req.query.month || todayStr.slice(0, 7)).slice(0, 7);

    const [u] = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    const logs = await db
      .select()
      .from(workAttendanceLogs)
      .where(eq(workAttendanceLogs.userUid, uid))
      .orderBy(desc(workAttendanceLogs.createdAt))
      .limit(90);

    const todayLog = logs.find((l) => l.workDate === todayStr && l.sourceType === 'attendance') ?? null;
    const monthlyLogs = logs.filter((l) => l.workDate.startsWith(monthPrefix));
    const monthlyPointsTotal = monthlyLogs.reduce((acc, l) => acc + (l.status === 'approved' ? l.grantedPoints : 0), 0);
    const monthlyMinutesTotal = monthlyLogs.reduce((acc, l) => acc + (l.actualMinutes || 0), 0);

    const settlements = await db
      .select()
      .from(withdrawalRequests)
      .where(and(eq(withdrawalRequests.userUid, uid), eq(withdrawalRequests.sourceType, 'point_settlement')))
      .orderBy(desc(withdrawalRequests.createdAt))
      .limit(40);

    const currentRateBdt = await getCurrentPointRateBdt();

    res.json({
      pointSummary: {
        availablePoints: u?.availablePoints ?? 0,
        earnedPoints: u?.earnedPoints ?? 0,
        workPoints: u?.workPoints ?? 0,
        frozenPoints: u?.frozenPoints ?? 0,
        redeemedPoints: u?.redeemedPoints ?? 0,
        exchangeRateBdtPerPoint: currentRateBdt,
        exchangeRateText: `১ Point = ৳${currentRateBdt} (সুপার অ্যাডমিন নির্ধারিত)`,
      },
      todayLog,
      logs,
      monthlySummary: {
        month: monthPrefix,
        approvedPoints: monthlyPointsTotal,
        actualMinutes: monthlyMinutesTotal,
        entriesCount: monthlyLogs.length,
      },
      settlements,
    });
  } catch (err) {
    console.error('work/my error:', err);
    res.status(500).json({ error: 'কাজের পয়েন্ট ও উপস্থিতি তথ্য লোড করা যায়নি।' });
  }
});

orgOperationsRouter.post('/work/check-in', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const todayStr = new Date().toISOString().slice(0, 10);
    const [existing] = await db
      .select()
      .from(workAttendanceLogs)
      .where(
        and(
          eq(workAttendanceLogs.userUid, uid),
          eq(workAttendanceLogs.workDate, todayStr),
          eq(workAttendanceLogs.sourceType, 'attendance'),
        ),
      )
      .limit(1);

    if (existing) {
      res.status(409).json({ error: 'আজকের চেক-ইন ইতিমধ্যেই সম্পন্ন হয়েছে।', log: existing });
      return;
    }

    const [created] = await db
      .insert(workAttendanceLogs)
      .values({
        userUid: uid,
        workDate: todayStr,
        checkInAt: new Date(),
        status: 'checked_in',
        sourceType: 'attendance',
      })
      .returning();

    res.status(201).json({ log: created });
  } catch (err) {
    console.error('work/check-in error:', err);
    res.status(500).json({ error: 'চেক-ইন সম্পন্ন করা যায়নি।' });
  }
});

orgOperationsRouter.post('/work/break', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const todayStr = new Date().toISOString().slice(0, 10);
    const [log] = await db
      .select()
      .from(workAttendanceLogs)
      .where(
        and(
          eq(workAttendanceLogs.userUid, uid),
          eq(workAttendanceLogs.workDate, todayStr),
          eq(workAttendanceLogs.sourceType, 'attendance'),
        ),
      )
      .limit(1);

    if (!log || !log.checkInAt || log.checkOutAt) {
      res.status(400).json({ error: 'সক্রিয় কাজের সেশন পাওয়া যায়নি।' });
      return;
    }

    const now = new Date();
    if (log.status === 'on_break' && log.breakStartedAt) {
      const addedMins = Math.max(1, Math.round((now.getTime() - new Date(log.breakStartedAt).getTime()) / 60000));
      const [updated] = await db
        .update(workAttendanceLogs)
        .set({
          status: 'checked_in',
          breakStartedAt: null,
          breakMinutes: log.breakMinutes + addedMins,
          updatedAt: now,
        })
        .where(eq(workAttendanceLogs.id, log.id))
        .returning();
      res.json({ log: updated, action: 'resumed' });
      return;
    }

    const [updated] = await db
      .update(workAttendanceLogs)
      .set({
        status: 'on_break',
        breakStartedAt: now,
        updatedAt: now,
      })
      .where(eq(workAttendanceLogs.id, log.id))
      .returning();

    res.json({ log: updated, action: 'started_break' });
  } catch (err) {
    console.error('work/break error:', err);
    res.status(500).json({ error: 'বিরতি আপডেট করা যায়নি।' });
  }
});

orgOperationsRouter.post('/work/check-out', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const todayStr = new Date().toISOString().slice(0, 10);
    const dailyActivityNote = String(req.body?.dailyActivityNote || '').trim().slice(0, 1000);
    if (dailyActivityNote.length < 5) {
      res.status(400).json({ error: 'আজকের কাজের বিবরণ (কমপক্ষে ৫ অক্ষর) লেখা বাধ্যতামূলক।' });
      return;
    }

    const [log] = await db
      .select()
      .from(workAttendanceLogs)
      .where(
        and(
          eq(workAttendanceLogs.userUid, uid),
          eq(workAttendanceLogs.workDate, todayStr),
          eq(workAttendanceLogs.sourceType, 'attendance'),
        ),
      )
      .limit(1);

    if (!log || !log.checkInAt) {
      res.status(400).json({ error: 'আগে চেক-ইন করুন।' });
      return;
    }
    if (log.checkOutAt) {
      res.status(409).json({ error: 'আজকের চেক-আউট ইতিমধ্যেই জমা দেওয়া হয়েছে।' });
      return;
    }

    const now = new Date();
    let totalBreak = log.breakMinutes;
    if (log.status === 'on_break' && log.breakStartedAt) {
      totalBreak += Math.max(1, Math.round((now.getTime() - new Date(log.breakStartedAt).getTime()) / 60000));
    }
    const elapsedMinutes = Math.max(1, Math.round((now.getTime() - new Date(log.checkInAt).getTime()) / 60000));
    const actualMinutes = Math.max(1, elapsedMinutes - totalBreak);
    // 1 minute = 1 work point reference (PENDING supervisor & Super Admin approval, NEVER passive auto-credit)
    const requestedPoints = Math.min(720, actualMinutes);

    const [updated] = await db
      .update(workAttendanceLogs)
      .set({
        checkOutAt: now,
        breakStartedAt: null,
        breakMinutes: totalBreak,
        actualMinutes,
        dailyActivityNote,
        requestedPoints,
        status: 'submitted',
        updatedAt: now,
      })
      .where(eq(workAttendanceLogs.id, log.id))
      .returning();

    res.json({ log: updated });
  } catch (err) {
    console.error('work/check-out error:', err);
    res.status(500).json({ error: 'চেক-আউট জমা দেওয়া যায়নি।' });
  }
});

orgOperationsRouter.get('/admin/work/logs', requireAuth, async (req: AuthRequest, res) => {
  try {
    const allowed = await hasOrgPermission(req, ['attendance.verify', 'points.distribute.manage']);
    if (!allowed) {
      res.status(403).json({ error: 'উপস্থিতি ও কাজের লগ দেখার অনুমতি নেই।' });
      return;
    }
    const rows = await db
      .select({
        log: workAttendanceLogs,
        userName: users.displayName,
        companyUserId: users.companyUserId,
        digitalCommNumber: users.digitalCommNumber,
        hierarchyTier: users.hierarchyTier,
      })
      .from(workAttendanceLogs)
      .leftJoin(users, eq(workAttendanceLogs.userUid, users.uid))
      .orderBy(desc(workAttendanceLogs.createdAt))
      .limit(150);

    res.json({
      logs: rows.map((r) => ({
        ...r.log,
        userName: r.userName || r.log.userUid,
        companyUserId: r.companyUserId || '',
        digitalCommNumber: r.digitalCommNumber || '',
        hierarchyTier: r.hierarchyTier || 'customer',
      })),
    });
  } catch (err) {
    console.error('admin/work/logs error:', err);
    res.status(500).json({ error: 'কাজের লগ লোড করা যায়নি।' });
  }
});

orgOperationsRouter.post('/admin/work/:id/verify', requireAuth, async (req: AuthRequest, res) => {
  try {
    const allowed = await hasOrgPermission(req, ['attendance.verify']);
    if (!allowed) {
      res.status(403).json({ error: 'সুপারভাইজার যাচাইয়ের অনুমতি নেই।' });
      return;
    }
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'সঠিক লগ আইডি নয়।' });
      return;
    }
    const [existing] = await db.select().from(workAttendanceLogs).where(eq(workAttendanceLogs.id, id)).limit(1);
    if (!existing) {
      res.status(404).json({ error: 'লগ পাওয়া যায়নি।' });
      return;
    }
    if (existing.userUid === req.user!.uid && !isSuperAdminUser(req.user)) {
      res.status(403).json({ error: 'নিজের কাজ নিজে যাচাই করা যাবে না।' });
      return;
    }
    if (existing.status !== 'submitted') {
      res.status(400).json({ error: 'কেবল সাবমিটেড লগ যাচাই করা যাবে।' });
      return;
    }

    const supervisorNote = String(req.body?.supervisorNote || 'Verified by supervisor').trim().slice(0, 300);
    const [updated] = await db
      .update(workAttendanceLogs)
      .set({
        status: 'supervisor_verified',
        supervisorUid: req.user!.uid,
        supervisorNote,
        updatedAt: new Date(),
      })
      .where(eq(workAttendanceLogs.id, id))
      .returning();

    res.json({ log: updated });
  } catch (err) {
    console.error('admin/work/verify error:', err);
    res.status(500).json({ error: 'সুপারভাইজার যাচাই সম্পন্ন হয়নি।' });
  }
});

orgOperationsRouter.post('/admin/work/:id/decide', requireAuth, async (req: AuthRequest, res) => {
  try {
    if (!isSuperAdminUser(req.user)) {
      res.status(403).json({ error: 'পয়েন্ট অনুমোদন বা বাতিল করার অনুমতি কেবল সুপার অ্যাডমিনের।' });
      return;
    }
    const id = Number(req.params.id);
    const decision = req.body?.decision === 'reject' ? 'rejected' : 'approved';
    const overridePoints = req.body?.grantedPoints !== undefined ? Math.round(Number(req.body.grantedPoints)) : null;
    const reason = String(req.body?.reason || '').trim().slice(0, 300);

    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'সঠিক লগ আইডি নয়।' });
      return;
    }

    const result = await db.transaction(async (tx) => {
      const [log] = await tx.select().from(workAttendanceLogs).where(eq(workAttendanceLogs.id, id)).limit(1);
      if (!log) throw new Error('LOG_NOT_FOUND');
      if (log.status === 'approved' || log.status === 'rejected') throw new Error('ALREADY_DECIDED');

      if (decision === 'rejected') {
        const [upd] = await tx
          .update(workAttendanceLogs)
          .set({
            status: 'rejected',
            approvedByUid: req.user!.uid,
            reason: reason || 'Rejected by Super Admin',
            updatedAt: new Date(),
          })
          .where(eq(workAttendanceLogs.id, id))
          .returning();
        return { log: upd, ledger: null };
      }

      const pts = overridePoints !== null && overridePoints > 0 ? Math.min(1000000, overridePoints) : Math.max(1, log.requestedPoints);
      const [u] = await tx.select().from(users).where(eq(users.uid, log.userUid)).limit(1);
      if (!u) throw new Error('USER_NOT_FOUND');

      const prevPts = u.availablePoints;
      const nextPts = prevPts + pts;
      const txId = `TX-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

      await tx
        .update(users)
        .set({
          availablePoints: nextPts,
          earnedPoints: u.earnedPoints + pts,
          workPoints: u.workPoints + pts,
          updatedAt: new Date(),
        })
        .where(eq(users.uid, u.uid));

      const [secRate] = await tx
        .select({ rate: adminSecuritySettings.pointConversionRateBdt })
        .from(adminSecuritySettings)
        .where(eq(adminSecuritySettings.configKey, 'global'))
        .limit(1);
      const rateSnapshot = Number(secRate?.rate ?? 1) || 1;

      const [led] = await tx
        .insert(financialLedgers)
        .values({
          ledgerType: 'point_issuance',
          entryRef: txId,
          userUid: u.uid,
          direction: 'credit',
          amount: pts,
          previousBalance: prevPts,
          newBalance: nextPts,
          reason: reason || `Verified work points (${log.workDate}, ${log.actualMinutes}m): ${log.dailyActivityNote.slice(0, 120)}`,
          adminUid: req.user!.uid,
          status: 'verified',
          metaJson: { workLogId: log.id, workDate: log.workDate, actualMinutes: log.actualMinutes, rateBdtPerPoint: rateSnapshot },
        })
        .returning();

      const [upd] = await tx
        .update(workAttendanceLogs)
        .set({
          status: 'approved',
          approvedByUid: req.user!.uid,
          grantedPoints: pts,
          txId,
          reason: reason || log.reason || 'Approved daily work activity',
          updatedAt: new Date(),
        })
        .where(eq(workAttendanceLogs.id, id))
        .returning();

      return { log: upd, ledger: led };
    });

    await logPlatformAudit({
      tenantId: 1,
      actorUid: req.user!.uid,
      eventType: `work_point.${decision}`,
      resourceType: 'work_attendance_log',
      resourceId: String(id),
      summary: `Work log #${id} ${decision} (${result.log.grantedPoints} pts, TX=${result.log.txId})`,
      metadata: { grantedPoints: result.log.grantedPoints, txId: result.log.txId },
    });

    res.json(result);
  } catch (err) {
    if (err instanceof Error) {
      if (err.message === 'LOG_NOT_FOUND') { res.status(404).json({ error: 'লগ পাওয়া যায়নি।' }); return; }
      if (err.message === 'ALREADY_DECIDED') { res.status(400).json({ error: 'এই লগটি ইতিমধ্যেই নিষ্পত্তি হয়েছে।' }); return; }
      if (err.message === 'USER_NOT_FOUND') { res.status(404).json({ error: 'ব্যবহারকারী পাওয়া যায়নি।' }); return; }
    }
    console.error('admin/work/decide error:', err);
    res.status(500).json({ error: 'সিদ্ধান্ত সংরক্ষণ করা যায়নি।' });
  }
});

// ==================== B2: DAILY POINT DISTRIBUTION & COMPANY POINT TREASURY ====================
orgOperationsRouter.get('/admin/points/treasury', requireAuth, async (req: AuthRequest, res) => {
  try {
    if (!isSuperAdminUser(req.user)) {
      res.status(403).json({ error: 'কেবল সুপার অ্যাডমিন ট্রেজারি দেখতে পারবেন।' });
      return;
    }

    const [pointSums, wdStats, recentDistributions] = await Promise.all([
      db
        .select({
          circulatingPoints: sql<number>`coalesce(sum(${users.availablePoints}), 0)::int`,
          totalEarnedPoints: sql<number>`coalesce(sum(${users.earnedPoints}), 0)::int`,
          totalWorkPoints: sql<number>`coalesce(sum(${users.workPoints}), 0)::int`,
          frozenPoints: sql<number>`coalesce(sum(${users.frozenPoints}), 0)::int`,
          redeemedPoints: sql<number>`coalesce(sum(${users.redeemedPoints}), 0)::int`,
        })
        .from(users),
      db
        .select({
          pendingSettlementAmount: sql<number>`coalesce(sum(case when ${withdrawalRequests.sourceType} = 'point_settlement' and ${withdrawalRequests.status} in ('requested','under_review','approved','processing') then ${withdrawalRequests.amount} else 0 end), 0)::int`,
          paidSettlementAmount: sql<number>`coalesce(sum(case when ${withdrawalRequests.sourceType} = 'point_settlement' and ${withdrawalRequests.status} = 'paid' then ${withdrawalRequests.amount} else 0 end), 0)::int`,
        })
        .from(withdrawalRequests),
      db
        .select({
          log: workAttendanceLogs,
          userName: users.displayName,
          companyUserId: users.companyUserId,
          digitalCommNumber: users.digitalCommNumber,
        })
        .from(workAttendanceLogs)
        .leftJoin(users, eq(workAttendanceLogs.userUid, users.uid))
        .orderBy(desc(workAttendanceLogs.createdAt))
        .limit(80),
    ]);

    const ps = pointSums[0] || {
      circulatingPoints: 0,
      totalEarnedPoints: 0,
      totalWorkPoints: 0,
      frozenPoints: 0,
      redeemedPoints: 0,
    };
    const wd = wdStats[0] || { pendingSettlementAmount: 0, paidSettlementAmount: 0 };
    const currentRateBdt = await getCurrentPointRateBdt();

    res.json({
      treasury: {
        exchangeRateBdtPerPoint: currentRateBdt,
        circulatingPoints: ps.circulatingPoints,
        totalIssuedPoints: ps.totalEarnedPoints,
        totalWorkPoints: ps.totalWorkPoints,
        treasuryFrozenPoints: ps.frozenPoints,
        totalRedeemedPoints: ps.redeemedPoints,
        pendingSettlementBdt: Math.round(wd.pendingSettlementAmount * currentRateBdt),
        paidCashSettlementBdt: Math.round(wd.paidSettlementAmount * currentRateBdt),
        totalCashLiabilityBdt: Math.round((ps.circulatingPoints + wd.pendingSettlementAmount) * currentRateBdt),
      },
      distributions: recentDistributions.map((r) => ({
        ...r.log,
        userName: r.userName || r.log.userUid,
        companyUserId: r.companyUserId || '',
        digitalCommNumber: r.digitalCommNumber || '',
      })),
    });
  } catch (err) {
    console.error('admin/points/treasury error:', err);
    res.status(500).json({ error: 'কোম্পানি পয়েন্ট ট্রেজারি লোড করা যায়নি।' });
  }
});

orgOperationsRouter.post('/admin/points/distribute', requireAuth, async (req: AuthRequest, res) => {
  try {
    if (!isSuperAdminUser(req.user)) {
      res.status(403).json({ error: 'দৈনিক পয়েন্ট বরাদ্দের অনুমতি কেবল সুপার অ্যাডমিনের।' });
      return;
    }

    const userUid = String(req.body?.userUid || '').trim();
    const workDate = String(req.body?.workDate || new Date().toISOString().slice(0, 10)).trim().slice(0, 20);
    const points = Math.round(Number(req.body?.points) || 0);
    const workDescription = String(req.body?.workDescription || '').trim().slice(0, 500);
    const reason = String(req.body?.reason || '').trim().slice(0, 300);
    const initialStatus = req.body?.status === 'pending' ? 'submitted' : 'approved';

    if (!userUid || points <= 0 || points > 1000000) {
      res.status(400).json({ error: 'সঠিক কর্মী এবং পয়েন্টের পরিমাণ (১ - ১০,০০,০০০) দিন।' });
      return;
    }
    if (workDescription.length < 4 || reason.length < 4) {
      res.status(400).json({ error: 'কাজের বিবরণ এবং পয়েন্ট প্রদানের কারণ স্পষ্টভাবে লিখুন।' });
      return;
    }

    const txId = `TX-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

    const result = await db.transaction(async (tx) => {
      const [u] = await tx.select().from(users).where(eq(users.uid, userUid)).limit(1);
      if (!u) throw new Error('USER_NOT_FOUND');

      let ledger = null;
      if (initialStatus === 'approved') {
        const prevPts = u.availablePoints;
        const nextPts = prevPts + points;
        await tx
          .update(users)
          .set({
            availablePoints: nextPts,
            earnedPoints: u.earnedPoints + points,
            workPoints: u.workPoints + points,
            updatedAt: new Date(),
          })
          .where(eq(users.uid, userUid));

        const [secRate] = await tx
          .select({ rate: adminSecuritySettings.pointConversionRateBdt })
          .from(adminSecuritySettings)
          .where(eq(adminSecuritySettings.configKey, 'global'))
          .limit(1);
        const rateSnapshot = Number(secRate?.rate ?? 1) || 1;

        const [led] = await tx
          .insert(financialLedgers)
          .values({
            ledgerType: 'point_issuance',
            entryRef: txId,
            userUid,
            direction: 'credit',
            amount: points,
            previousBalance: prevPts,
            newBalance: nextPts,
            reason: `Daily Point Distribution (${workDate}): ${reason} — ${workDescription}`,
            adminUid: req.user!.uid,
            status: 'verified',
            metaJson: { source: 'super_admin_daily_distribution', workDate, rateBdtPerPoint: rateSnapshot },
          })
          .returning();
        ledger = led;
      }

      const [log] = await tx
        .insert(workAttendanceLogs)
        .values({
          userUid,
          workDate,
          dailyActivityNote: workDescription,
          status: initialStatus,
          approvedByUid: initialStatus === 'approved' ? req.user!.uid : '',
          requestedPoints: points,
          grantedPoints: initialStatus === 'approved' ? points : 0,
          txId: initialStatus === 'approved' ? txId : '',
          sourceType: 'manual_distribution',
          reason,
        })
        .returning();

      return { log, ledger };
    });

    await logPlatformAudit({
      tenantId: 1,
      actorUid: req.user!.uid,
      eventType: 'points.daily_distributed',
      resourceType: 'work_attendance_log',
      resourceId: String(result.log.id),
      summary: `Distributed ${points} pts (${initialStatus}) to ${userUid} for ${workDate}`,
      metadata: { points, workDate, txId: result.log.txId, reason },
    });

    res.status(201).json(result);
  } catch (err) {
    if (err instanceof Error && err.message === 'USER_NOT_FOUND') {
      res.status(404).json({ error: 'নির্বাচিত সদস্য পাওয়া যায়নি।' });
      return;
    }
    console.error('admin/points/distribute error:', err);
    res.status(500).json({ error: 'দৈনিক পয়েন্ট বরাদ্দ করা যায়নি।' });
  }
});

// Member-to-member authorized Point Transfer (Atomic FOR UPDATE + Mandatory Idempotency-Key)
orgOperationsRouter.post('/points/transfer', requireAuth, async (req: AuthRequest, res) => {
  try {
    const senderUid = req.user!.uid;
    const idempotencyKey = sanitizeIdempotencyKey(
      req.headers['idempotency-key'] || req.body?.idempotencyKey,
    );
    if (!idempotencyKey) {
      res.status(400).json({
        error: 'ডুপ্লিকেট ট্রান্সফার রোধে Idempotency-Key আবশ্যক।',
        code: 'MISSING_IDEMPOTENCY_KEY',
      });
      return;
    }

    const recipientIdentifier = String(req.body?.recipientIdentifier || req.body?.toCard || '').trim();
    const amount = Math.round(Number(req.body?.amount ?? req.body?.points) || 0);
    const note = String(req.body?.note || 'Member Point Transfer').trim().slice(0, 200);
    const rootOverrideRequested = Boolean(req.body?.rootOverride);
    const overrideReason = String(req.body?.overrideReason || '').trim().slice(0, 300);

    if (!recipientIdentifier || !isValidRecipientIdentifier(recipientIdentifier)) {
      res.status(400).json({
        error: 'সঠিক প্রাপক ১৬-ডিজিট ৪x৪ কার্ড নম্বর বা ডিজিটাল যোগাযোগ নম্বর দিন।',
        code: 'INVALID_RECIPIENT',
      });
      return;
    }
    if (amount <= 0 || amount > 20000000) {
      res.status(400).json({ error: 'সঠিক পয়েন্টের পরিমাণ দিন।' });
      return;
    }

    // Resolve optional 16-digit grade pool card before transaction
    const matchedPoolCard = await findGradePoolCard(recipientIdentifier);
    if (matchedPoolCard && (!matchedPoolCard.assignedUid || matchedPoolCard.status !== 'assigned')) {
      res.status(400).json({
        error: 'এই ১৬-ডিজিট কার্ডটি এখনো কোনো অ্যাকাউন্টে অ্যাসাইন করা হয়নি বা সক্রিয় নয়।',
        code: 'UNASSIGNED_GRADE_CARD',
      });
      return;
    }
    const resolvedRecipientId = matchedPoolCard?.assignedUid || recipientIdentifier;

    const payloadHash = hashIdempotencyPayload({
      recipientIdentifier,
      amount,
      note,
      rootOverrideRequested,
    });
    const idemCheck = await lookupIdempotencyRecord('points_transfer', senderUid, idempotencyKey, payloadHash);
    if (idemCheck.state === 'CONFLICT') {
      res.status(409).json({
        error: 'একই Idempotency-Key ভিন্ন তথ্য দিয়ে ব্যবহার করা যাবে না।',
        code: 'IDEMPOTENCY_CONFLICT',
      });
      return;
    }
    if (idemCheck.state === 'HIT') {
      res.status(200).json({
        ...idemCheck.record.responseJson,
        deduplicated: true,
      });
      return;
    }

    const txRef = buildWalletIdempotencyTxRef(senderUid, idempotencyKey);
    const isCallerRoot = isRootOwnerUser(req.user);

    if (amount > 500 && (await isUserMustChangePassword(senderUid))) {
      res.status(403).json({
        error: 'নিরাপত্তার স্বার্থে প্রথম লগইনে সাময়িক পাসওয়ার্ড পরিবর্তন না করা পর্যন্ত ৫০০ পয়েন্টের বেশি ট্রান্সফার লক করা হয়েছে।',
        code: 'MUST_CHANGE_PASSWORD',
      });
      return;
    }

    const result = await db.transaction(async (tx) => {
      // Lock sender row first with FOR UPDATE to prevent concurrent double-spend races
      await tx.execute(sql`SELECT id FROM users WHERE uid = ${senderUid} FOR UPDATE`);

      // Check deterministic ledger entryRef inside FOR UPDATE transaction to prevent concurrent same-key race
      const [dupLedger] = await tx
        .select()
        .from(financialLedgers)
        .where(eq(financialLedgers.entryRef, `${txRef}-OUT`))
        .limit(1);
      if (dupLedger) {
        const [currSender] = await tx.select({ availablePoints: users.availablePoints }).from(users).where(eq(users.uid, senderUid)).limit(1);
        return {
          txRef,
          amount: dupLedger.amount,
          senderBalance: currSender?.availablePoints ?? dupLedger.newBalance,
          recipientName: String((dupLedger.metaJson as Record<string, unknown>)?.counterpartyUid || recipientIdentifier),
          recipientDigitalNumber: String((dupLedger.metaJson as Record<string, unknown>)?.counterpartyUid || recipientIdentifier),
          overrideUsed: Boolean((dupLedger.metaJson as Record<string, unknown>)?.overrideUsed),
          headOfficeOverrideUsed: Boolean((dupLedger.metaJson as Record<string, unknown>)?.headOfficeOverrideUsed),
          dailyLimit: Number((dupLedger.metaJson as Record<string, unknown>)?.dailyLimitApplied ?? 0),
          remainingToday: 0,
          senderUid,
          recipientUid: String((dupLedger.metaJson as Record<string, unknown>)?.counterpartyUid || ''),
          senderTier: String((dupLedger.metaJson as Record<string, unknown>)?.senderTier || ''),
          recipientTier: String((dupLedger.metaJson as Record<string, unknown>)?.recipientTier || ''),
          deduplicated: true,
        };
      }

      const [sender] = await tx.select().from(users).where(eq(users.uid, senderUid)).limit(1);
      if (!sender) throw new Error('SENDER_NOT_FOUND');

      const [recipient] = await tx
        .select()
        .from(users)
        .where(
          or(
            eq(users.companyUserId, resolvedRecipientId),
            eq(users.digitalCommNumber, resolvedRecipientId),
            eq(users.qrToken, resolvedRecipientId),
            eq(users.uid, resolvedRecipientId),
          ),
        )
        .limit(1);

      if (!recipient) throw new Error('INVALID_RECIPIENT');
      if (recipient.uid === sender.uid) throw new Error('INVALID_RECIPIENT');

      // Lock recipient row as well for deterministic balance update
      await tx.execute(sql`SELECT id FROM users WHERE uid = ${recipient.uid} FOR UPDATE`);

      // Evaluate Grade-Locked Transfer & 1,000,000 (10 Lakh) Divisional Minimum Policy
      const policy = evaluateGradeTransferPolicy({
        senderTier: sender.hierarchyTier,
        recipientTier: recipient.hierarchyTier,
        senderBalanceBefore: sender.availablePoints,
        transferAmount: amount,
        isCallerRootOwner: isCallerRoot,
        rootOverrideRequested,
        overrideReason,
      });

      if (!policy.allowed) {
        const errObj = new Error(`POLICY_BLOCKED:${policy.status || 403}:${policy.code || 'GRADE_POLICY_DENIED'}:${policy.error}`);
        throw errObj;
      }

      const pendingApprovalId =
        typeof req.body?.pendingApprovalId === 'string' ? req.body.pendingApprovalId.trim() : undefined;

      // Enforce Company Financial Protection Policy & Anti-Theft Validation Engine
      const securityEval = await evaluateTransferSecurityAndAntiTheft({
        senderUid: sender.uid,
        senderTier: sender.hierarchyTier,
        senderKycStatus: sender.kycStatus,
        amount,
        currentAvailableBalance: sender.availablePoints,
        recipientIdentifier: recipient.uid,
        isCompanyAccount: sender.hierarchyTier === 'company_ownership',
        isSuperAdmin: req.user?.role === 'admin',
        isRootOwner: isCallerRoot,
        pendingApprovalId,
      });

      if (!securityEval.allowed) {
        throw new Error(`POLICY_BLOCKED:${securityEval.statusCode}:${securityEval.code}:${securityEval.error}`);
      }
      if (pendingApprovalId) {
        await consumeMultiPersonApproval(pendingApprovalId, sender.uid);
      }

      // Enforce Tier-Based Daily Transfer Limits (250 Customer Baseline -> 500,000 Head Office Cap & 4x/5x Escalation)
      const [dailyRows] = await tx
        .select({
          totalToday: sql<number>`COALESCE(SUM(${financialLedgers.amount}), 0)::int`,
        })
        .from(financialLedgers)
        .where(
          and(
            eq(financialLedgers.userUid, sender.uid),
            eq(financialLedgers.ledgerType, 'point_transfer'),
            eq(financialLedgers.direction, 'debit'),
            sql`${financialLedgers.createdAt} >= CURRENT_DATE`,
          ),
        );
      const todayTransferredPoints = Number(dailyRows?.totalToday ?? 0);
      const tierLimitPolicy = await getTierTransferPolicy();
      const dailyEval = evaluateDailyTransferLimit({
        senderTier: sender.hierarchyTier,
        todayTransferredPoints,
        amount,
        isCallerRootOwner: isCallerRoot,
        headOfficeApproved: Boolean(req.body?.headOfficeApproved || rootOverrideRequested),
        policy: tierLimitPolicy,
      });
      if (!dailyEval.allowed) {
        throw new Error(`POLICY_BLOCKED:403:DAILY_TIER_LIMIT_EXCEEDED:${dailyEval.error}`);
      }

      // Strict atomic conditional debit (NO GREATEST(0, ...) clamping)
      const [debitedSender] = await tx
        .update(users)
        .set({
          availablePoints: sql`${users.availablePoints} - ${amount}`,
          updatedAt: new Date(),
        })
        .where(and(eq(users.uid, sender.uid), sql`${users.availablePoints} >= ${amount}`))
        .returning({ availablePoints: users.availablePoints });

      if (!debitedSender) throw new Error('INSUFFICIENT_POINTS');

      const [creditedRecipient] = await tx
        .update(users)
        .set({
          availablePoints: sql`${users.availablePoints} + ${amount}`,
          earnedPoints: sql`${users.earnedPoints} + ${amount}`,
          updatedAt: new Date(),
        })
        .where(eq(users.uid, recipient.uid))
        .returning({ availablePoints: users.availablePoints });

      const nextSenderPts = debitedSender.availablePoints;
      const nextRecipPts = creditedRecipient?.availablePoints ?? recipient.availablePoints + amount;

      await tx.insert(financialLedgers).values([
        {
          ledgerType: 'point_transfer',
          entryRef: `${txRef}-OUT`,
          userUid: sender.uid,
          direction: 'debit',
          amount,
          previousBalance: nextSenderPts + amount,
          newBalance: nextSenderPts,
          reason: `Sent ${amount} pts to ${recipient.displayName} (${recipient.digitalCommNumber || recipient.uid}): ${note}`,
          adminUid: sender.uid,
          status: 'verified',
          metaJson: {
            txRef,
            counterpartyUid: recipient.uid,
            senderTier: sender.hierarchyTier,
            recipientTier: recipient.hierarchyTier,
            overrideUsed: policy.overrideUsed,
            headOfficeOverrideUsed: dailyEval.headOfficeOverrideUsed,
            dailyLimitApplied: dailyEval.dailyLimit,
            overrideReason: policy.overrideUsed ? overrideReason : undefined,
          },
        },
        {
          ledgerType: 'point_transfer',
          entryRef: `${txRef}-IN`,
          userUid: recipient.uid,
          direction: 'credit',
          amount,
          previousBalance: nextRecipPts - amount,
          newBalance: nextRecipPts,
          reason: `Received ${amount} pts from ${sender.displayName} (${sender.digitalCommNumber || sender.uid}): ${note}`,
          adminUid: sender.uid,
          status: 'verified',
          metaJson: {
            txRef,
            counterpartyUid: sender.uid,
            senderTier: sender.hierarchyTier,
            recipientTier: recipient.hierarchyTier,
            overrideUsed: policy.overrideUsed,
            headOfficeOverrideUsed: dailyEval.headOfficeOverrideUsed,
          },
        },
      ]);

      return {
        txRef,
        amount,
        senderBalance: nextSenderPts,
        recipientName: recipient.displayName,
        recipientDigitalNumber: recipient.digitalCommNumber || recipient.uid,
        overrideUsed: policy.overrideUsed,
        headOfficeOverrideUsed: dailyEval.headOfficeOverrideUsed,
        dailyLimit: dailyEval.dailyLimit,
        remainingToday: dailyEval.remainingToday,
        senderUid: sender.uid,
        recipientUid: recipient.uid,
        senderTier: sender.hierarchyTier,
        recipientTier: recipient.hierarchyTier,
      };
    });

    if (result.overrideUsed) {
      await logPlatformAudit({
        tenantId: 1,
        actorUid: req.user!.uid,
        actorEmail: req.user?.email,
        actorRole: 'ROOT_OWNER',
        eventType: 'GRADE_TRANSFER_ROOT_OVERRIDE',
        resourceType: 'point_transfer',
        resourceId: result.txRef,
        summary: `ROOT_OWNER override approved for ${result.amount} pts transfer (${result.senderTier} -> ${result.recipientTier}): ${overrideReason}`,
        metadata: {
          txRef: result.txRef,
          senderUid: result.senderUid,
          recipientUid: result.recipientUid,
          amount: result.amount,
          senderBalanceAfter: result.senderBalance,
          overrideReason,
        },
      });
    }

    await storeIdempotencyRecord('points_transfer', senderUid, idempotencyKey, payloadHash, 201, result);
    res.status(201).json(result);
  } catch (err) {
    if (err instanceof Error) {
      if (err.message.startsWith('POLICY_BLOCKED:')) {
        const [, statusStr, code, ...msgParts] = err.message.split(':');
        res.status(Number(statusStr) || 403).json({
          error: msgParts.join(':'),
          code,
        });
        return;
      }
      if (err.message === 'INSUFFICIENT_POINTS') {
        res.status(409).json({
          error: 'আপনার পর্যাপ্ত উত্তোলনযোগ্য পয়েন্ট নেই।',
          code: 'INSUFFICIENT_BALANCE',
        });
        return;
      }
      if (err.message === 'INVALID_RECIPIENT') {
        res.status(400).json({
          error: 'অকার্যকর প্রাপক আইডি বা নিজের অ্যাকাউন্টে পয়েন্ট পাঠানো যাবে না।',
          code: 'INVALID_RECIPIENT',
        });
        return;
      }
      if (err.message === 'SENDER_NOT_FOUND') {
        res.status(404).json({ error: 'প্রেরক অ্যাকাউন্ট পাওয়া যায়নি।' });
        return;
      }
    }
    console.error('points/transfer error:', err);
    res.status(500).json({ error: 'পয়েন্ট ট্রান্সফার সম্পন্ন হয়নি।' });
  }
});

orgOperationsRouter.get('/points/tier-limits', optionalAuth, async (_req, res) => {
  try {
    const policy = await getTierTransferPolicy();
    const tiersWithLimits = HIERARCHY_TIERS.map((tier) => {
      const calc = computeDailyLimitForTier(tier.key, policy);
      return {
        ...tier,
        dailyLimit: calc.dailyLimit,
        step: calc.step,
        ruleDescription: calc.appliedFactorDescription,
      };
    });
    res.json({
      ok: true,
      policy,
      tiers: tiersWithLimits,
      canonicalLevels: CANONICAL_HIERARCHY_LEVELS.map((t) => {
        const calc = computeDailyLimitForTier(t.key, policy);
        return { ...t, dailyLimit: calc.dailyLimit, step: calc.step, ruleDescription: calc.appliedFactorDescription };
      }),
      subTierMapping: HIERARCHY_SUB_TIER_MAP,
    });
  } catch (err) {
    console.error('GET /points/tier-limits error:', err);
    res.status(500).json({ ok: false, error: 'দৈনিক স্তর সীমা নীতি লোড করা যায়নি।' });
  }
});

orgOperationsRouter.patch('/points/tier-limits', requireAuth, async (req: AuthRequest, res) => {
  try {
    if (!isSuperAdminUser(req.user)) {
      await logSecurityAlertViolation({
        actorUid: req.user?.uid || 'unknown',
        actorEmail: req.user?.email,
        actorRole: 'non_super_admin',
        eventType: 'UNAUTHORIZED_TIER_LIMITS_MUTATION',
        resourceType: 'tier_transfer_limits',
        resourceId: 'global',
        summary: `Blocked non-Super-Admin attempt to modify tier transfer limits by ${req.user?.uid || 'unknown'}`,
        ipAddress: req.ip,
      });
      res.status(403).json({ ok: false, code: 'SUPER_ADMIN_REQUIRED', error: 'কেবল সুপার অ্যাডমিন / Root Owner দৈনিক ট্রান্সফার সীমা নির্ধারণ করতে পারবেন।' });
      return;
    }

    const authz = await authorizeAndConsumeSensitiveConfigChange({
      actor: req.user,
      changeType: 'tier_limits',
      targetEndpoint: 'PATCH /api/platform/points/tier-limits',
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

    const payload = authz.approvedPayload;
    const updated = await saveTierTransferPolicy(
      {
        customerBaselineDailyLimit:
          payload.customerBaselineDailyLimit !== undefined ? Number(payload.customerBaselineDailyLimit) : undefined,
        headOfficeMaxDailyLimit:
          payload.headOfficeMaxDailyLimit !== undefined ? Number(payload.headOfficeMaxDailyLimit) : undefined,
        multiplierMode: payload.multiplierMode as 'alternating_4x_5x' | 'fixed_4x' | 'fixed_5x' | undefined,
      },
      req.user!.uid,
    );
    await logPlatformAudit({
      tenantId: 1,
      actorUid: req.user!.uid,
      actorEmail: req.user?.email,
      eventType: 'points.tier_limits_updated',
      resourceType: 'tier_transfer_limits',
      resourceId: authz.requestCode,
      summary: `Tier daily transfer policy updated by ${req.user!.uid} with co-signer ${authz.approverUid} (request=${authz.requestCode}, baseline=${updated.customerBaselineDailyLimit}, headOfficeMax=${updated.headOfficeMaxDailyLimit})`,
      metadata: {
        ...(updated as unknown as Record<string, unknown>),
        changeRequestId: authz.requestCode,
        approverUid: authz.approverUid,
        approverEmail: authz.approverEmail,
      },
    });
    const tiersWithLimits = HIERARCHY_TIERS.map((tier) => {
      const calc = computeDailyLimitForTier(tier.key, updated);
      return {
        ...tier,
        dailyLimit: calc.dailyLimit,
        step: calc.step,
        ruleDescription: calc.appliedFactorDescription,
      };
    });
    res.json({
      ok: true,
      changeRequestId: authz.requestCode,
      approvedByUid: authz.approverUid,
      policy: updated,
      tiers: tiersWithLimits,
    });
  } catch (err) {
    console.error('PATCH /points/tier-limits error:', err);
    res.status(500).json({ ok: false, error: 'দৈনিক ট্রান্সফার সীমা নীতি আপডেট করা যায়নি।' });
  }
});

// ==================== B4: CONFIDENTIAL EMPLOYEE COMPENSATION & PAYROLL ====================
orgOperationsRouter.get('/admin/payroll', requireAuth, async (req: AuthRequest, res) => {
  try {
    const canView = await hasOrgPermission(req, ['finance.payroll.view', 'finance.payroll.manage']);
    if (!canView) {
      res.status(403).json({ error: 'বেতন ও কর্মী পারিশ্রমিক তথ্য সম্পূর্ণ গোপনীয় — শুধুমাত্র অনুমোদিত অর্থ কর্তৃপক্ষ দেখতে পারবেন।' });
      return;
    }

    const [schedules, payrollEntries, allUsers] = await Promise.all([
      db
        .select({
          comp: employeeCompensations,
          displayName: users.displayName,
          email: users.email,
          companyUserId: users.companyUserId,
          hierarchyTier: users.hierarchyTier,
          role: users.role,
        })
        .from(employeeCompensations)
        .leftJoin(users, eq(employeeCompensations.userUid, users.uid))
        .orderBy(desc(employeeCompensations.updatedAt)),
      db
        .select()
        .from(financialLedgers)
        .where(eq(financialLedgers.ledgerType, 'employee_payroll'))
        .orderBy(desc(financialLedgers.createdAt))
        .limit(80),
      db
        .select({
          uid: users.uid,
          displayName: users.displayName,
          email: users.email,
          companyUserId: users.companyUserId,
          hierarchyTier: users.hierarchyTier,
        })
        .from(users)
        .orderBy(desc(users.createdAt))
        .limit(200),
    ]);

    res.json({
      schedules: schedules.map((s) => ({
        ...s.comp,
        displayName: s.displayName || s.comp.userUid,
        email: s.email || '',
        companyUserId: s.companyUserId || '',
        hierarchyTier: s.hierarchyTier || 'customer',
      })),
      payrollEntries,
      staffDirectory: allUsers,
    });
  } catch (err) {
    console.error('admin/payroll get error:', err);
    res.status(500).json({ error: 'গোপনীয় পেরোল তথ্য লোড করা যায়নি।' });
  }
});

orgOperationsRouter.post('/admin/payroll', requireAuth, async (req: AuthRequest, res) => {
  try {
    if (!isSuperAdminUser(req.user)) {
      res.status(403).json({ error: 'বেতন কাঠামো পরিবর্তনের অনুমতি কেবল সুপার অ্যাডমিনের।' });
      return;
    }
    const b = req.body || {};
    const userUid = String(b.userUid || '').trim();
    const salaryMonthlyBdt = Math.max(0, Math.min(5000000, Math.round(Number(b.salaryMonthlyBdt) || 0)));
    if (!userUid) {
      res.status(400).json({ error: 'সদস্য/কর্মী নির্বাচন করুন।' });
      return;
    }

    const payload = {
      userUid,
      designation: String(b.designation || 'Staff').trim().slice(0, 80),
      department: String(b.department || 'Operations').trim().slice(0, 80),
      salaryMonthlyBdt,
      commissionRuleNote: String(b.commissionRuleNote || '').trim().slice(0, 300),
      payrollCycle: ['monthly', 'biweekly', 'weekly'].includes(String(b.payrollCycle)) ? String(b.payrollCycle) : 'monthly',
      payoutMethod: ['bank', 'bkash', 'nagad'].includes(String(b.payoutMethod)) ? String(b.payoutMethod) : 'bank',
      bankOrMfsAccount: String(b.bankOrMfsAccount || '').trim().slice(0, 120),
      financeNotes: String(b.financeNotes || '').trim().slice(0, 300),
      status: b.status === 'paused' ? 'paused' : 'active',
      createdByUid: req.user!.uid,
      updatedByUid: req.user!.uid,
      updatedAt: new Date(),
    };

    const [saved] = await db
      .insert(employeeCompensations)
      .values(payload)
      .onConflictDoUpdate({
        target: employeeCompensations.userUid,
        set: {
          designation: payload.designation,
          department: payload.department,
          salaryMonthlyBdt: payload.salaryMonthlyBdt,
          commissionRuleNote: payload.commissionRuleNote,
          payrollCycle: payload.payrollCycle,
          payoutMethod: payload.payoutMethod,
          bankOrMfsAccount: payload.bankOrMfsAccount,
          financeNotes: payload.financeNotes,
          status: payload.status,
          updatedByUid: req.user!.uid,
          updatedAt: new Date(),
        },
      })
      .returning();

    await logPlatformAudit({
      tenantId: 1,
      actorUid: req.user!.uid,
      eventType: 'payroll.compensation_saved',
      resourceType: 'employee_compensation',
      resourceId: String(saved.id),
      summary: `Confidential compensation updated for ${userUid} (${saved.designation})`,
      metadata: { department: saved.department, payrollCycle: saved.payrollCycle },
    });

    res.status(201).json({ schedule: saved });
  } catch (err) {
    console.error('admin/payroll post error:', err);
    res.status(500).json({ error: 'কর্মী বেতন তথ্য সেভ করা যায়নি।' });
  }
});

orgOperationsRouter.post('/admin/payroll/:id/pay', requireAuth, async (req: AuthRequest, res) => {
  try {
    if (!isSuperAdminUser(req.user)) {
      res.status(403).json({ error: 'বেতন পরিশোধ রেকর্ডের অনুমতি কেবল সুপার অ্যাডমিনের।' });
      return;
    }
    const freezeState = await getEmergencyFreezeState();
    if (freezeState.active) {
      res.status(403).json({
        ok: false,
        code: 'EMERGENCY_FINANCIAL_FREEZE_ACTIVE',
        error: `জরুরি আর্থিক ফ্রিজ চালু থাকায় পেরোল বা কোনো বহির্গামী পেমেন্ট সম্পন্ন করা যাবে না। (${freezeState.reason})`,
      });
      return;
    }
    const id = Number(req.params.id);
    const amount = Math.round(Number(req.body?.amount) || 0);
    const payoutReference = String(req.body?.payoutReference || '').trim().slice(0, 120);
    const monthLabel = String(req.body?.monthLabel || new Date().toISOString().slice(0, 7)).trim().slice(0, 20);

    if (!Number.isInteger(id) || amount <= 0 || !payoutReference) {
      res.status(400).json({ error: 'সঠিক পরিমাণ ও প্রকৃত ব্যাংক/MFS TrxID দিন।' });
      return;
    }

    const [sched] = await db.select().from(employeeCompensations).where(eq(employeeCompensations.id, id)).limit(1);
    if (!sched) {
      res.status(404).json({ error: 'বেতন রেকর্ড পাওয়া যায়নি।' });
      return;
    }

    const entryRef = `SAL-${monthLabel.replace(/[^0-9A-Z]/gi, '')}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const [entry] = await db
      .insert(financialLedgers)
      .values({
        ledgerType: 'employee_payroll',
        entryRef,
        userUid: sched.userUid,
        direction: 'debit',
        amount,
        paymentGatewayRef: payoutReference,
        reason: `Confidential Payroll (${monthLabel}) — ${sched.designation} (${sched.payoutMethod.toUpperCase()})`,
        adminUid: req.user!.uid,
        status: 'verified',
        metaJson: { confidential: true, scheduleId: sched.id, payoutMethod: sched.payoutMethod },
      })
      .returning();

    await logPlatformAudit({
      tenantId: 1,
      actorUid: req.user!.uid,
      eventType: 'payroll.disbursed',
      resourceType: 'financial_ledger',
      resourceId: String(entry.id),
      summary: `Confidential salary payout ৳${amount} recorded for ${sched.userUid}`,
      metadata: { entryRef, payoutReference, monthLabel },
    });

    res.status(201).json({ entry });
  } catch (err) {
    console.error('admin/payroll/pay error:', err);
    res.status(500).json({ error: 'বেতন পরিশোধ রেকর্ড করা যায়নি।' });
  }
});

// ==================== B5, B6, B8: HIERARCHY, UNLIMITED OWNERSHIP & ROLE UPGRADES ====================
orgOperationsRouter.get('/hierarchy/meta', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const [sec] = await db
      .select({
        allowMultiRoleGlobal: adminSecuritySettings.allowMultiRoleGlobal,
        restrictPublicContactSearch: adminSecuritySettings.restrictPublicContactSearch,
      })
      .from(adminSecuritySettings)
      .where(eq(adminSecuritySettings.configKey, 'global'))
      .limit(1);

    let myApplications: Array<typeof roleUpgradeApplications.$inferSelect> = [];
    let myOrgProfile: {
      companyUserId: string;
      digitalCommNumber: string;
      qrToken: string;
      hierarchyTier: string;
      role: string;
      secondaryRoleKeys: string[];
      geoScopeJson: Record<string, string | undefined>;
      hidePersonalPhone: boolean;
    } | null = null;

    if (req.user?.uid) {
      const [u] = await db.select().from(users).where(eq(users.uid, req.user.uid)).limit(1);
      if (u) {
        myOrgProfile = {
          companyUserId: u.companyUserId,
          digitalCommNumber: u.digitalCommNumber,
          qrToken: u.qrToken,
          hierarchyTier: u.hierarchyTier,
          role: u.role,
          secondaryRoleKeys: u.secondaryRoleKeys || [],
          geoScopeJson: u.geoScopeJson || {},
          hidePersonalPhone: u.hidePersonalPhone,
        };
      }
      myApplications = await db
        .select()
        .from(roleUpgradeApplications)
        .where(eq(roleUpgradeApplications.userUid, req.user.uid))
        .orderBy(desc(roleUpgradeApplications.appliedAt))
        .limit(20);
    }

    res.json({
      tiers: HIERARCHY_TIERS,
      canonicalLevels: CANONICAL_HIERARCHY_LEVELS,
      subTierMapping: HIERARCHY_SUB_TIER_MAP,
      allowMultiRoleGlobal: sec?.allowMultiRoleGlobal ?? false,
      restrictPublicContactSearch: sec?.restrictPublicContactSearch ?? false,
      myOrgProfile,
      myApplications,
    });
  } catch (err) {
    console.error('hierarchy/meta error:', err);
    res.status(500).json({ error: 'হায়ারার্কি তথ্য লোড করা যায়নি।' });
  }
});

orgOperationsRouter.post('/hierarchy/apply', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const requestedTier = String(req.body?.requestedTier || '').trim();
    const justification = String(req.body?.justification || '').trim().slice(0, 600);
    const targetGeo = req.body?.targetGeoJson && typeof req.body.targetGeoJson === 'object' ? req.body.targetGeoJson : {};

    const tierObj = HIERARCHY_TIERS.find((t) => t.key === requestedTier);
    if (!tierObj || requestedTier === 'customer') {
      res.status(400).json({ error: 'উন্নীত হওয়ার জন্য সঠিক পদবি/স্তর নির্বাচন করুন।' });
      return;
    }
    if (justification.length < 10) {
      res.status(400).json({ error: 'আবেদনের কারণ ও যোগ্যতা কমপক্ষে ১০ অক্ষরে লিখুন।' });
      return;
    }

    const [u] = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    if (!u) {
      res.status(404).json({ error: 'ইউজার প্রোফাইল পাওয়া যায়নি।' });
      return;
    }

    const [existingPending] = await db
      .select()
      .from(roleUpgradeApplications)
      .where(and(eq(roleUpgradeApplications.userUid, uid), eq(roleUpgradeApplications.status, 'pending')))
      .limit(1);
    if (existingPending) {
      res.status(409).json({ error: 'আপনার একটি পদবি উন্নয়ন আবেদন ইতিমধ্যেই পর্যালোচনাধীন রয়েছে।' });
      return;
    }

    const applicationCode = `RUG-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    const [created] = await db
      .insert(roleUpgradeApplications)
      .values({
        applicationCode,
        userUid: uid,
        currentRole: u.role,
        currentTier: u.hierarchyTier || 'customer',
        requestedRole: tierObj.roleKey,
        requestedTier: tierObj.key,
        targetGeoJson: {
          division: String(targetGeo.division || '').trim().slice(0, 60),
          depotCode: String(targetGeo.depotCode || '').trim().slice(0, 40),
          district: String(targetGeo.district || '').trim().slice(0, 60),
          thana: String(targetGeo.thana || '').trim().slice(0, 60),
          union: String(targetGeo.union || '').trim().slice(0, 60),
          ward: String(targetGeo.ward || '').trim().slice(0, 60),
          village: String(targetGeo.village || '').trim().slice(0, 60),
        },
        justification,
        isOwnershipRequest: tierObj.key === 'company_ownership',
        status: 'pending',
      })
      .returning();

    res.status(201).json({ application: created });
  } catch (err) {
    console.error('hierarchy/apply error:', err);
    res.status(500).json({ error: 'পদবি উন্নয়ন আবেদন জমা দেওয়া যায়নি।' });
  }
});

orgOperationsRouter.get('/admin/hierarchy/overview', requireAuth, async (req: AuthRequest, res) => {
  try {
    if (!isSuperAdminUser(req.user)) {
      res.status(403).json({ error: 'কেবল সুপার অ্যাডমিন সাংগঠনিক কাঠামো নিয়ন্ত্রণ করতে পারবেন।' });
      return;
    }

    const [allUsers, applications, sec, availableRoles] = await Promise.all([
      db
        .select({
          uid: users.uid,
          email: users.email,
          displayName: users.displayName,
          role: users.role,
          kycStatus: users.kycStatus,
          companyUserId: users.companyUserId,
          digitalCommNumber: users.digitalCommNumber,
          hierarchyTier: users.hierarchyTier,
          geoScopeJson: users.geoScopeJson,
          secondaryRoleKeys: users.secondaryRoleKeys,
          allowMultiRole: users.allowMultiRole,
          availablePoints: users.availablePoints,
          walletBalance: users.walletBalance,
        })
        .from(users)
        .orderBy(desc(users.updatedAt))
        .limit(300),
      db
        .select({
          app: roleUpgradeApplications,
          userName: users.displayName,
          companyUserId: users.companyUserId,
          digitalCommNumber: users.digitalCommNumber,
          kycStatus: users.kycStatus,
        })
        .from(roleUpgradeApplications)
        .leftJoin(users, eq(roleUpgradeApplications.userUid, users.uid))
        .orderBy(desc(roleUpgradeApplications.appliedAt))
        .limit(100),
      db
        .select({
          allowMultiRoleGlobal: adminSecuritySettings.allowMultiRoleGlobal,
          restrictPublicContactSearch: adminSecuritySettings.restrictPublicContactSearch,
        })
        .from(adminSecuritySettings)
        .where(eq(adminSecuritySettings.configKey, 'global'))
        .limit(1),
      db.select().from(roles),
    ]);

    const owners = allUsers.filter(
      (u) => u.hierarchyTier === 'company_ownership' || u.role === 'admin' || (u.secondaryRoleKeys || []).includes('company_owner'),
    );

    res.json({
      tiers: HIERARCHY_TIERS,
      roles: availableRoles,
      allowMultiRoleGlobal: sec[0]?.allowMultiRoleGlobal ?? false,
      restrictPublicContactSearch: sec[0]?.restrictPublicContactSearch ?? false,
      owners,
      users: allUsers,
      applications: applications.map((a) => ({
        ...a.app,
        userName: a.userName || a.app.userUid,
        companyUserId: a.companyUserId || '',
        digitalCommNumber: a.digitalCommNumber || '',
        kycStatus: a.kycStatus || 'Unverified',
      })),
    });
  } catch (err) {
    console.error('admin/hierarchy/overview error:', err);
    res.status(500).json({ error: 'হায়ারার্কি ও মালিকানা তথ্য লোড করা যায়নি।' });
  }
});

orgOperationsRouter.patch('/admin/hierarchy/applications/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    if (!isSuperAdminUser(req.user)) {
      res.status(403).json({ error: 'কেবল সুপার অ্যাডমিন অনুমোদন দিতে পারবেন।' });
      return;
    }
    const id = Number(req.params.id);
    const nextStatus = req.body?.status === 'approved' ? 'approved' : req.body?.status === 'rejected' ? 'rejected' : '';
    const reviewNote = String(req.body?.reviewNote || '').trim().slice(0, 300);

    if (!Number.isInteger(id) || !nextStatus) {
      res.status(400).json({ error: 'সঠিক আবেদন আইডি এবং সিদ্ধান্ত দিন।' });
      return;
    }

    const updatedApp = await db.transaction(async (tx) => {
      const [appRow] = await tx.select().from(roleUpgradeApplications).where(eq(roleUpgradeApplications.id, id)).limit(1);
      if (!appRow) throw new Error('NOT_FOUND');
      if (appRow.status !== 'pending' && appRow.status !== 'under_review') throw new Error('ALREADY_DECIDED');

      if (nextStatus === 'approved') {
        const [u] = await tx.select().from(users).where(eq(users.uid, appRow.userUid)).limit(1);
        if (!u) throw new Error('USER_NOT_FOUND');

        // CRITICAL PRESERVATION: Only update role, hierarchyTier & geoScopeJson.
        // companyUserId, digitalCommNumber, kycStatus, walletBalance, availablePoints, and transaction history remain 100% intact!
        const legacyRole =
          appRow.requestedTier === 'company_ownership' || appRow.requestedTier === 'head_office'
            ? 'admin'
            : appRow.requestedTier === 'dealer' || appRow.requestedTier === 'divisional_depot'
              ? 'vendor'
              : appRow.requestedRole;

        await tx
          .update(users)
          .set({
            role: legacyRole,
            hierarchyTier: appRow.requestedTier,
            geoScopeJson: { ...(u.geoScopeJson || {}), ...(appRow.targetGeoJson || {}) },
            updatedAt: new Date(),
          })
          .where(eq(users.uid, appRow.userUid));

        const [targetRole] = await tx.select().from(roles).where(eq(roles.key, appRow.requestedRole)).limit(1);
        if (targetRole) {
          await tx
            .insert(tenantMemberships)
            .values({
              tenantId: 1,
              userUid: appRow.userUid,
              roleId: targetRole.id,
              department: appRow.requestedTier,
              status: 'active',
            })
            .onConflictDoUpdate({
              target: [tenantMemberships.tenantId, tenantMemberships.userUid],
              set: { roleId: targetRole.id, department: appRow.requestedTier, status: 'active' },
            });
        }
      }

      const [saved] = await tx
        .update(roleUpgradeApplications)
        .set({
          status: nextStatus,
          reviewedByUid: req.user!.uid,
          reviewNote,
          decidedAt: new Date(),
        })
        .where(eq(roleUpgradeApplications.id, id))
        .returning();

      return saved;
    });

    await logPlatformAudit({
      tenantId: 1,
      actorUid: req.user!.uid,
      eventType: `hierarchy.application_${nextStatus}`,
      resourceType: 'role_upgrade_application',
      resourceId: String(id),
      summary: `Application ${updatedApp.applicationCode} (${updatedApp.requestedTier}) ${nextStatus} — User ID & Balances preserved`,
      metadata: { userUid: updatedApp.userUid, requestedTier: updatedApp.requestedTier },
    });

    res.json({ application: updatedApp });
  } catch (err) {
    if (err instanceof Error) {
      if (err.message === 'NOT_FOUND') { res.status(404).json({ error: 'আবেদন পাওয়া যায়নি।' }); return; }
      if (err.message === 'ALREADY_DECIDED') { res.status(400).json({ error: 'আবেদনটি ইতিমধ্যেই নিষ্পত্তি হয়েছে।' }); return; }
    }
    console.error('admin/hierarchy/applications patch error:', err);
    res.status(500).json({ error: 'আবেদন সিদ্ধান্ত সংরক্ষণ করা যায়নি।' });
  }
});

orgOperationsRouter.post('/admin/hierarchy/assign', requireAuth, async (req: AuthRequest, res) => {
  try {
    if (!isSuperAdminUser(req.user)) {
      res.status(403).json({ error: 'পদবি, মালিকানা ও এলাকা নির্ধারণের অনুমতি কেবল সুপার অ্যাডমিনের।' });
      return;
    }
    const b = req.body || {};
    const userUid = String(b.userUid || '').trim();
    const hierarchyTier = String(b.hierarchyTier || '').trim();
    if (!userUid || !VALID_TIER_SET.has(hierarchyTier)) {
      res.status(400).json({ error: 'সঠিক সদস্য এবং হায়ারার্কি স্তর নির্বাচন করুন।' });
      return;
    }

    const tierObj = HIERARCHY_TIERS.find((t) => t.key === hierarchyTier)!;
    const [sec] = await db
      .select({ allowMultiRoleGlobal: adminSecuritySettings.allowMultiRoleGlobal })
      .from(adminSecuritySettings)
      .where(eq(adminSecuritySettings.configKey, 'global'))
      .limit(1);

    const allowMultiRole = Boolean(b.allowMultiRole);
    const canAssignMulti = (sec?.allowMultiRoleGlobal ?? false) || allowMultiRole;
    const secondaryRoleKeys =
      canAssignMulti && Array.isArray(b.secondaryRoleKeys)
        ? b.secondaryRoleKeys.map((x: unknown) => String(x || '').trim()).filter(Boolean).slice(0, 6)
        : [];

    const geoScope = b.geoScopeJson && typeof b.geoScopeJson === 'object' ? b.geoScopeJson : {};

    const [u] = await db.select().from(users).where(eq(users.uid, userUid)).limit(1);
    if (!u) {
      res.status(404).json({ error: 'সদস্য পাওয়া যায়নি।' });
      return;
    }

    const legacyRole =
      hierarchyTier === 'company_ownership' || hierarchyTier === 'head_office'
        ? 'admin'
        : hierarchyTier === 'dealer' || hierarchyTier === 'divisional_depot'
          ? 'vendor'
          : tierObj.roleKey;

    const [updated] = await db
      .update(users)
      .set({
        role: legacyRole,
        hierarchyTier,
        geoScopeJson: {
          division: String(geoScope.division || '').trim().slice(0, 60),
          depotCode: String(geoScope.depotCode || '').trim().slice(0, 40),
          district: String(geoScope.district || '').trim().slice(0, 60),
          thana: String(geoScope.thana || '').trim().slice(0, 60),
          union: String(geoScope.union || '').trim().slice(0, 60),
          ward: String(geoScope.ward || '').trim().slice(0, 60),
          village: String(geoScope.village || '').trim().slice(0, 60),
          supervisorUid: String(geoScope.supervisorUid || '').trim().slice(0, 80),
          dealerUid: String(geoScope.dealerUid || '').trim().slice(0, 80),
        },
        secondaryRoleKeys,
        allowMultiRole,
        updatedAt: new Date(),
      })
      .where(eq(users.uid, userUid))
      .returning();

    const [targetRole] = await db.select().from(roles).where(eq(roles.key, tierObj.roleKey)).limit(1);
    if (targetRole) {
      await db
        .insert(tenantMemberships)
        .values({
          tenantId: 1,
          userUid,
          roleId: targetRole.id,
          department: hierarchyTier,
          status: 'active',
        })
        .onConflictDoUpdate({
          target: [tenantMemberships.tenantId, tenantMemberships.userUid],
          set: { roleId: targetRole.id, department: hierarchyTier, status: 'active' },
        });
    }

    await logPlatformAudit({
      tenantId: 1,
      actorUid: req.user!.uid,
      eventType: 'hierarchy.assigned',
      resourceType: 'user',
      resourceId: userUid,
      summary: `Assigned tier ${hierarchyTier} & geo scope to ${updated.displayName} (ID ${updated.companyUserId} intact)`,
      metadata: { hierarchyTier, secondaryRoleKeys, allowMultiRole },
    });

    res.json({ user: updated });
  } catch (err) {
    console.error('admin/hierarchy/assign error:', err);
    res.status(500).json({ error: 'পদবি ও দায়িত্ব আপডেট করা যায়নি।' });
  }
});

orgOperationsRouter.put('/admin/hierarchy/policy', requireAuth, async (req: AuthRequest, res) => {
  try {
    if (!isSuperAdminUser(req.user)) {
      res.status(403).json({ error: 'নীতিমালা পরিবর্তনের অনুমতি কেবল সুপার অ্যাডমিনের।' });
      return;
    }
    const patch: Record<string, unknown> = { updatedByUid: req.user!.uid, updatedAt: new Date() };
    if (typeof req.body?.allowMultiRoleGlobal === 'boolean') {
      patch.allowMultiRoleGlobal = req.body.allowMultiRoleGlobal;
    }
    if (typeof req.body?.restrictPublicContactSearch === 'boolean') {
      patch.restrictPublicContactSearch = req.body.restrictPublicContactSearch;
    }
    const [updated] = await db
      .update(adminSecuritySettings)
      .set(patch)
      .where(eq(adminSecuritySettings.configKey, 'global'))
      .returning();

    await logPlatformAudit({
      tenantId: 1,
      actorUid: req.user!.uid,
      eventType: 'hierarchy.policy_updated',
      resourceType: 'admin_security_settings',
      resourceId: 'global',
      summary: `Updated org multi-role=${updated.allowMultiRoleGlobal}, restrictSearch=${updated.restrictPublicContactSearch}`,
    });

    res.json({
      allowMultiRoleGlobal: updated.allowMultiRoleGlobal,
      restrictPublicContactSearch: updated.restrictPublicContactSearch,
    });
  } catch (err) {
    console.error('admin/hierarchy/policy error:', err);
    res.status(500).json({ error: 'নীতিমালা আপডেট করা যায়নি।' });
  }
});

// ==================== B9: MEMBER-ONLY DIGITAL COMMUNICATION NUMBER & QR DIRECTORY SEARCH ====================
orgOperationsRouter.get('/directory/members', requireAuth, async (req: AuthRequest, res) => {
  try {
    const q = String(req.query.q || '').trim().slice(0, 80);
    const [sec] = await db
      .select({ restrictPublicContactSearch: adminSecuritySettings.restrictPublicContactSearch })
      .from(adminSecuritySettings)
      .where(eq(adminSecuritySettings.configKey, 'global'))
      .limit(1);

    const [senderRow] = await db.select().from(users).where(eq(users.uid, req.user!.uid)).limit(1);
    if (!senderRow) {
      res.status(404).json({ error: 'আগে আপনার অ্যাকাউন্ট প্রোফাইল সম্পূর্ণ করুন।' });
      return;
    }

    if (sec?.restrictPublicContactSearch && !isSuperAdminUser(req.user) && getTierRank(senderRow.hierarchyTier) > 8) {
      res.status(403).json({ error: 'পাবলিক ডিরেক্টরি অনুসন্ধান বর্তমানে সুপার অ্যাডমিন কর্তৃক সীমাবদ্ধ।' });
      return;
    }

    const pattern = q ? `%${q}%` : '';
    const rows = q
      ? await db
          .select({
            uid: users.uid,
            email: users.email,
            displayName: users.displayName,
            role: users.role,
            kycStatus: users.kycStatus,
            avatarColor: users.avatarColor,
            companyUserId: users.companyUserId,
            digitalCommNumber: users.digitalCommNumber,
            qrToken: users.qrToken,
            hierarchyTier: users.hierarchyTier,
            geoScopeJson: users.geoScopeJson,
            hidePersonalPhone: users.hidePersonalPhone,
          })
          .from(users)
          .where(
            or(
              ilike(users.displayName, pattern),
              ilike(users.companyUserId, pattern),
              ilike(users.digitalCommNumber, pattern),
              ilike(users.qrToken, pattern),
            ),
          )
          .limit(30)
      : await db
          .select({
            uid: users.uid,
            email: users.email,
            displayName: users.displayName,
            role: users.role,
            kycStatus: users.kycStatus,
            avatarColor: users.avatarColor,
            companyUserId: users.companyUserId,
            digitalCommNumber: users.digitalCommNumber,
            qrToken: users.qrToken,
            hierarchyTier: users.hierarchyTier,
            geoScopeJson: users.geoScopeJson,
            hidePersonalPhone: users.hidePersonalPhone,
          })
          .from(users)
          .orderBy(desc(users.updatedAt))
          .limit(25);

    const members = rows
      .filter((r) => r.uid !== senderRow.uid)
      .map((r) => {
        const comm = canUsersCommunicateByHierarchy(
          {
            uid: senderRow.uid,
            email: senderRow.email,
            role: senderRow.role,
            hierarchyTier: senderRow.hierarchyTier,
            geoScopeJson: senderRow.geoScopeJson || {},
          },
          {
            uid: r.uid,
            email: r.email,
            role: r.role,
            hierarchyTier: r.hierarchyTier,
            geoScopeJson: r.geoScopeJson || {},
          },
        );
        return {
          uid: r.uid,
          displayName: r.displayName,
          companyUserId: r.companyUserId,
          digitalCommNumber: r.digitalCommNumber,
          qrToken: r.qrToken || (r.companyUserId ? `PQR-${r.companyUserId}` : ''),
          kycStatus: r.kycStatus,
          avatarColor: r.avatarColor,
          hierarchyTier: r.hierarchyTier,
          division: r.geoScopeJson?.division || '',
          district: r.geoScopeJson?.district || '',
          personalPhoneHidden: true, // Strictly never expose raw personal phone in directory search
          canMessage: comm.allowed,
          blockReason: comm.reason || '',
        };
      });

    res.json({ members });
  } catch (err) {
    console.error('directory/members error:', err);
    res.status(500).json({ error: 'মেম্বার ডিরেক্টরি অনুসন্ধান করা যায়নি।' });
  }
});

// ==================== PART G: DUPLICATE ACCOUNT PREVENTION & ACCOUNT RECOVERY ====================
const recoveryAttemptsByIp = new Map<string, number[]>();
const RECOVERY_RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000; // 10 minutes
const RECOVERY_MAX_ATTEMPTS = 5;

function checkRecoveryRateLimit(ip: string): boolean {
  const now = Date.now();
  const history = recoveryAttemptsByIp.get(ip) || [];
  const valid = history.filter((ts) => now - ts < RECOVERY_RATE_LIMIT_WINDOW_MS);
  if (valid.length >= RECOVERY_MAX_ATTEMPTS) {
    recoveryAttemptsByIp.set(ip, valid);
    return false;
  }
  valid.push(now);
  recoveryAttemptsByIp.set(ip, valid);
  return true;
}

orgOperationsRouter.post('/accounts/recover', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const clientIp = String(req.headers['x-forwarded-for'] || req.ip || '').split(',')[0].trim().slice(0, 64) || 'unknown';
    if (!checkRecoveryRateLimit(clientIp)) {
      res.status(429).json({
        ok: false,
        code: 'TOO_MANY_REQUESTS',
        error: 'অত্যধিক চেষ্টার কারণে অ্যাকাউন্ট রিকভারি সাময়িকভাবে স্থগিত। ১০ মিনিট পর পুনরায় চেষ্টা করুন।',
      });
      return;
    }

    const nidRaw = String(req.body?.nidNumber || '');
    const email = String(req.body?.email || '').trim().toLowerCase().slice(0, 120);
    const phone = String(req.body?.phone || '').trim().slice(0, 30);
    const companyUserId = String(req.body?.companyUserId || '').trim().slice(0, 40);
    const reason = String(req.body?.reason || 'Account recovery verification').trim().slice(0, 400);

    const hashedNid = computeNidHash(nidRaw);
    if (!hashedNid && !email && !companyUserId) {
      res.status(400).json({ ok: false, error: 'পুরোনো অ্যাকাউন্ট খুঁজতে জাতীয় পরিচয়পত্র (NID), ইমেইল অথবা কোম্পানি ইউজার আইডি দিন।' });
      return;
    }

    const conditions = [];
    if (hashedNid) conditions.push(eq(users.nidHash, hashedNid));
    if (email) conditions.push(eq(users.email, email));
    if (companyUserId) conditions.push(eq(users.companyUserId, companyUserId));

    const [matched] = await db
      .select({
        uid: users.uid,
        companyUserId: users.companyUserId,
        digitalCommNumber: users.digitalCommNumber,
        displayName: users.displayName,
        kycStatus: users.kycStatus,
        hierarchyTier: users.hierarchyTier,
      })
      .from(users)
      .where(or(...conditions))
      .limit(1);

    if (!matched) {
      res.status(404).json({ ok: false, error: 'প্রদত্ত তথ্যে কোনো বিদ্যমান অ্যাকাউন্ট খুঁজে পাওয়া যায়নি।' });
      return;
    }

    const recoveryCode = `REC-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    await db
      .insert(accountRecoveryRequests)
      .values({
        tenantId: 1,
        recoveryCode,
        matchedUserUid: matched.uid,
        matchedCompanyUserId: matched.companyUserId,
        requestedEmail: email,
        requestedPhone: phone,
        nidHash: hashedNid,
        reason,
        status: 'pending',
      });

    // Zero-Enumeration Privacy: Strictly return only confirmation and recoveryCode
    res.status(201).json({
      ok: true,
      recoveryCode,
      message: 'আপনার বিদ্যমান অ্যাকাউন্টের সাথে সংযোগ পুনরুদ্ধারের অনুরোধ সফলভাবে জমা হয়েছে। অ্যাকাউন্টটি রিভিউ করা হচ্ছে।',
    });
  } catch (err) {
    console.error('POST /accounts/recover error:', err);
    res.status(500).json({ ok: false, error: 'অ্যাকাউন্ট পুনরুদ্ধারের অনুরোধ জমা দেওয়া যায়নি।' });
  }
});

orgOperationsRouter.get('/admin/accounts/recovery', requireAuth, async (req: AuthRequest, res) => {
  try {
    if (!isSuperAdminUser(req.user)) {
      res.status(403).json({ error: 'কেবল সুপার অ্যাডমিন অ্যাকাউন্ট পুনরুদ্ধার অনুরোধ দেখতে পারবেন।' });
      return;
    }
    const rows = await db
      .select({
        req: accountRecoveryRequests,
        displayName: users.displayName,
        email: users.email,
        digitalCommNumber: users.digitalCommNumber,
      })
      .from(accountRecoveryRequests)
      .leftJoin(users, eq(accountRecoveryRequests.matchedUserUid, users.uid))
      .orderBy(desc(accountRecoveryRequests.createdAt))
      .limit(100);

    res.json({
      requests: rows.map((r) => ({
        ...r.req,
        matchedDisplayName: r.displayName || '',
        matchedEmail: r.email || '',
        matchedDigitalNumber: r.digitalCommNumber || '',
      })),
    });
  } catch (err) {
    console.error('GET /admin/accounts/recovery error:', err);
    res.status(500).json({ error: 'পুনরুদ্ধার তালিকা লোড করা যায়নি।' });
  }
});

orgOperationsRouter.patch('/admin/accounts/recovery/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    if (!isSuperAdminUser(req.user)) {
      res.status(403).json({ error: 'কেবল সুপার অ্যাডমিন পুনরুদ্ধার অনুমোদন করতে পারবেন।' });
      return;
    }
    const id = Number(req.params.id);
    const status = req.body?.status === 'approved' ? 'approved' : req.body?.status === 'rejected' ? 'rejected' : '';
    const reviewNote = String(req.body?.reviewNote || '').trim().slice(0, 300);

    if (!Number.isInteger(id) || !status) {
      res.status(400).json({ error: 'সঠিক অনুরোধ আইডি এবং সিদ্ধান্ত দিন।' });
      return;
    }

    const updated = await db.transaction(async (tx) => {
      const [row] = await tx
        .update(accountRecoveryRequests)
        .set({
          status,
          reviewNote,
          reviewedByUid: req.user!.uid,
          decidedAt: new Date(),
        })
        .where(eq(accountRecoveryRequests.id, id))
        .returning();

      if (!row) return null;
      return row;
    });

    // Actually reactivate matched account in KV lifecycle map when recovery request is approved
    if (updated && status === 'approved' && updated.matchedUserUid) {
      await setAccountStatus(updated.matchedUserUid, 'active', req.user!.uid);
      await db
        .update(users)
        .set({ updatedAt: new Date() })
        .where(eq(users.uid, updated.matchedUserUid));
    }

    if (!updated) {
      res.status(404).json({ error: 'পুনরুদ্ধার অনুরোধ পাওয়া যায়নি।' });
      return;
    }

    await logPlatformAudit({
      tenantId: 1,
      actorUid: req.user!.uid,
      eventType: `account_recovery.${status}`,
      resourceType: 'account_recovery_request',
      resourceId: String(id),
      summary: `Recovery ${updated.recoveryCode} for ${updated.matchedCompanyUserId} marked ${status}`,
      metadata: { matchedUserUid: updated.matchedUserUid, status, accountReactivated: status === 'approved' },
    });

    res.json({ request: updated, accountReactivated: status === 'approved' });
  } catch (err) {
    console.error('PATCH /admin/accounts/recovery/:id error:', err);
    res.status(500).json({ error: 'পুনরুদ্ধার সিদ্ধান্ত সংরক্ষণ করা যায়নি।' });
  }
});

// Core Account Lifecycle Status (active | inactive | archived -> snapshots into recycle_bin_items)
orgOperationsRouter.patch('/admin/accounts/:uid/status', requireAuth, async (req: AuthRequest, res) => {
  try {
    if (!isSuperAdminUser(req.user)) {
      res.status(403).json({ error: 'কেবল সুপার অ্যাডমিন অ্যাকাউন্ট স্ট্যাটাস পরিবর্তন করতে পারবেন।' });
      return;
    }
    const targetUid = String(req.params.uid || '').trim();
    const nextStatus = String(req.body?.status || '').trim();
    if (!['active', 'inactive', 'archived'].includes(nextStatus)) {
      res.status(400).json({ error: 'স্ট্যাটাস অবশ্যই active, inactive অথবা archived হতে হবে।' });
      return;
    }

    const [existing] = await db.select().from(users).where(eq(users.uid, targetUid)).limit(1);
    if (!existing) {
      res.status(404).json({ error: 'সদস্য অ্যাকাউন্ট পাওয়া যায়নি।' });
      return;
    }

    const statusMap = await getAccountStatusMap();
    const prevStatus = statusMap[targetUid]?.status ?? 'active';
    const nextEntry = await setAccountStatus(
      targetUid,
      nextStatus as 'active' | 'inactive' | 'archived',
      req.user!.uid,
    );
    await db.update(users).set({ updatedAt: new Date() }).where(eq(users.uid, targetUid));

    let recycleBinId: number | null = null;
    if (nextStatus === 'archived') {
      const bin = await pushRecycleBinItem({
        tenantId: 1,
        entityType: 'account',
        entityId: existing.id,
        entityUid: existing.uid,
        titleSnapshot: existing.displayName || existing.email,
        subtitleSnapshot: existing.companyUserId || existing.email,
        originalParentPath: '/accounts',
        snapshotJson: {
          id: existing.id,
          uid: existing.uid,
          email: existing.email,
          companyUserId: existing.companyUserId,
          hierarchyTier: existing.hierarchyTier,
          previousAccountStatus: prevStatus,
        },
        deletedByUid: req.user!.uid,
        deletedByRole: 'super_admin',
      });
      recycleBinId = bin.id;
    }

    res.json({
      user: {
        ...existing,
        accountStatus: nextEntry.status,
        archivedAt: nextEntry.archivedAt,
      },
      recycleBinId,
    });
  } catch (err) {
    console.error('PATCH /admin/accounts/:uid/status error:', err);
    res.status(500).json({ error: 'অ্যাকাউন্ট স্ট্যাটাস পরিবর্তন করা যায়নি।' });
  }
});

// Super Admin Verified Account Creation / Migration (Strictly blocks duplicate NID or duplicate Email with 409)
orgOperationsRouter.post('/admin/accounts/create', requireAuth, async (req: AuthRequest, res) => {
  try {
    if (!isSuperAdminUser(req.user)) {
      res.status(403).json({ error: 'নতুন ভেরিফায়েড অ্যাকাউন্ট তৈরির অনুমতি কেবল সুপার অ্যাডমিনের।' });
      return;
    }
    const b = req.body || {};
    const email = String(b.email || '').trim().toLowerCase().slice(0, 120);
    const displayName = String(b.displayName || '').trim().slice(0, 80);
    const phone = String(b.phone || '').trim().slice(0, 30);
    const nidRaw = String(b.nidNumber || '');
    const hierarchyTier = VALID_TIER_SET.has(String(b.hierarchyTier || '')) ? String(b.hierarchyTier) : 'customer';

    if (!email || !displayName) {
      res.status(400).json({ error: 'নাম এবং ইমেইল ঠিকানা আবশ্যক।' });
      return;
    }

    const nidHash = computeNidHash(nidRaw);

    const existingMatches = await db
      .select({ uid: users.uid, email: users.email, companyUserId: users.companyUserId, nidHash: users.nidHash })
      .from(users)
      .where(nidHash ? or(eq(users.email, email), eq(users.nidHash, nidHash)) : eq(users.email, email))
      .limit(1);

    if (existingMatches.length > 0) {
      const m = existingMatches[0];
      const byNid = nidHash && m.nidHash === nidHash;
      res.status(409).json({
        error: byNid
          ? 'আপনার পরিচয়পত্র দিয়ে আগে একটি অ্যাকাউন্ট তৈরি করা হয়েছে। নতুন অ্যাকাউন্ট না খুলে আপনার পুরোনো অ্যাকাউন্ট যাচাই ও পুনরুদ্ধার করুন।'
          : 'এই ইমেইল দিয়ে ইতিমধ্যেই একটি স্থায়ী অ্যাকাউন্ট রয়েছে।',
        existingAccountId: m.companyUserId,
        recoverySuggested: true,
      });
      return;
    }

    const uid = `admin_created_${crypto.randomBytes(6).toString('hex')}`;
    const [created] = await db.transaction(async (tx) => {
      const { companyUserId, digitalCommNumber, qrToken } = await generateNextUserIdentity(tx);
      const tierObj = HIERARCHY_TIERS.find((t) => t.key === hierarchyTier)!;

      return tx
        .insert(users)
        .values({
          uid,
          email,
          displayName,
          phone,
          role: tierObj.roleKey === 'company_owner' ? 'admin' : tierObj.roleKey,
          kycStatus: nidHash ? 'Verified' : 'Unverified',
          companyUserId,
          digitalCommNumber,
          qrToken,
          nidHash,
          hierarchyTier,
          walletBalance: 0,
          availablePoints: 0,
          earnedPoints: 0,
          workPoints: 0,
          frozenPoints: 0,
          redeemedPoints: 0,
        })
        .returning();
    });

    await logPlatformAudit({
      tenantId: 1,
      actorUid: req.user!.uid,
      eventType: 'account.created_by_admin',
      resourceType: 'user',
      resourceId: created.uid,
      summary: `Created verified single account ${created.companyUserId} (${created.email})`,
      metadata: { companyUserId: created.companyUserId, hierarchyTier },
    });

    res.status(201).json({ user: created });
  } catch (err) {
    const pgErr = err as { code?: string };
    if (pgErr?.code === '23505') {
      res.status(409).json({
        error: 'ডুপ্লিকেট পরিচয়পত্র (NID) বা ইউনিক আইডি সনাক্ত হয়েছে — নতুন অ্যাকাউন্ট তৈরি ব্লক করা হয়েছে।',
        recoverySuggested: true,
      });
      return;
    }
    console.error('POST /admin/accounts/create error:', err);
    res.status(500).json({ error: 'অ্যাকাউন্ট তৈরি করা যায়নি।' });
  }
});

// ==================== PART H: TWO-PATH ACCOUNT OPENING (STANDARD + ASSISTED SIGNUP) ====================
orgOperationsRouter.get('/accounts/signup-policy', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const policy = await getAccountSignupPolicy();
    const suggestedCard4x4 = formatCard4x4(generateCustomer16DigitCard(`preview-${Date.now()}`));

    let myContext: {
      uid: string;
      displayCard4x4: string | null;
      referralCode: string;
      mustChangePassword: boolean;
    } | null = null;

    if (req.user?.uid) {
      const [u] = await db
        .select({ uid: users.uid, companyUserId: users.companyUserId, digitalCommNumber: users.digitalCommNumber })
        .from(users)
        .where(eq(users.uid, req.user.uid))
        .limit(1);
      if (u) {
        const [mustChange, card4x4] = await Promise.all([
          isUserMustChangePassword(u.uid),
          ensureUserHas16DigitCardAndReferral(u.uid, u.companyUserId),
        ]);
        const cleanCommDigits = String(u.digitalCommNumber || '').replace(/[\s-]/g, '');
        const resolvedDisplayRef =
          card4x4 ||
          (/^\d{16}$/.test(cleanCommDigits) ? formatCard4x4(cleanCommDigits) : '') ||
          u.companyUserId ||
          u.uid;
        myContext = {
          uid: u.uid,
          displayCard4x4: card4x4 || (/^\d{16}$/.test(cleanCommDigits) ? formatCard4x4(cleanCommDigits) : null),
          referralCode: resolvedDisplayRef,
          mustChangePassword: mustChange,
        };
      }
    }

    res.json({
      ok: true,
      policy,
      suggestedCard4x4,
      myContext,
    });
  } catch (err) {
    console.error('GET /accounts/signup-policy error:', err);
    res.status(500).json({ ok: false, error: 'সাইনআপ নীতি লোড করা যায়নি।' });
  }
});

orgOperationsRouter.patch('/accounts/signup-policy', requireAuth, async (req: AuthRequest, res) => {
  try {
    if (!isSuperAdminUser(req.user)) {
      res.status(403).json({ ok: false, error: 'কেবল সুপার অ্যাডমিন / Root Owner সাইনআপ সেটিংস পরিবর্তন করতে পারবেন।' });
      return;
    }
    const updated = await saveAccountSignupPolicy(
      {
        assistedSignupEnabled:
          typeof req.body?.assistedSignupEnabled === 'boolean' ? req.body.assistedSignupEnabled : undefined,
        signupBonusEnabled:
          typeof req.body?.signupBonusEnabled === 'boolean' ? req.body.signupBonusEnabled : undefined,
        signupBonusPoints:
          req.body?.signupBonusPoints !== undefined ? Number(req.body.signupBonusPoints) : undefined,
      },
      req.user!.uid,
    );

    await logPlatformAudit({
      tenantId: 1,
      actorUid: req.user!.uid,
      actorEmail: req.user?.email,
      actorRole: 'ROOT_OWNER',
      eventType: 'SIGNUP_POLICY_UPDATED',
      resourceType: 'account_signup_policy',
      resourceId: 'sys.account_signup_policy',
      summary: `সাইনআপ নীতি আপডেট: Assisted=${updated.assistedSignupEnabled}, Bonus=${updated.signupBonusEnabled} (${updated.signupBonusPoints} pts)`,
      metadata: { ...updated },
    });

    res.json({ ok: true, policy: updated });
  } catch (err) {
    console.error('PATCH /accounts/signup-policy error:', err);
    res.status(500).json({ ok: false, error: 'সাইনআপ সেটিংস আপডেট করা যায়নি।' });
  }
});

orgOperationsRouter.post('/accounts/signup', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const clientIp = String(req.headers['x-forwarded-for'] || req.ip || '').split(',')[0].trim().slice(0, 64) || 'unknown';
    if (!checkRecoveryRateLimit(`signup:${clientIp}`)) {
      res.status(429).json({
        ok: false,
        code: 'TOO_MANY_REQUESTS',
        error: 'অত্যধিক সাইনআপ অনুরোধের কারণে সাময়িকভাবে স্থগিত। কিছুক্ষণ পর চেষ্টা করুন।',
      });
      return;
    }

    const idempotencyKey = sanitizeIdempotencyKey(req.headers['idempotency-key'] || req.body?.idempotencyKey);
    const result = await createPrachinAccount({
      signupType: 'standard',
      firebaseUid: req.user?.uid,
      displayName: String(req.body?.displayName || ''),
      phone: String(req.body?.phone || ''),
      email: req.user?.email || (req.body?.email ? String(req.body.email) : undefined),
      password: req.body?.password ? String(req.body.password) : undefined,
      referralId: String(req.body?.referralId || ''),
      idempotencyKey: idempotencyKey || undefined,
    });

    if (!result.ok) {
      res.status(result.status).json(result);
      return;
    }
    res.status(201).json(result);
  } catch (err) {
    console.error('POST /accounts/signup error:', err);
    res.status(500).json({ ok: false, error: 'সাধারণ সাইনআপ সম্পন্ন করা যায়নি।' });
  }
});

orgOperationsRouter.post('/accounts/assisted-signup', requireAuth, async (req: AuthRequest, res) => {
  try {
    const creatorUid = req.user!.uid;
    const [creator] = await db
      .select({ uid: users.uid, companyUserId: users.companyUserId })
      .from(users)
      .where(eq(users.uid, creatorUid))
      .limit(1);

    const creatorCard4x4 = await ensureUserHas16DigitCardAndReferral(
      creatorUid,
      creator?.companyUserId || undefined,
    );
    const autoReferralId = creatorCard4x4 || creator?.companyUserId || creatorUid;
    const idempotencyKey = sanitizeIdempotencyKey(req.headers['idempotency-key'] || req.body?.idempotencyKey);

    const result = await createPrachinAccount({
      signupType: 'assisted',
      firebaseUid: req.body?.newUserFirebaseUid ? String(req.body.newUserFirebaseUid).trim() : undefined,
      displayName: String(req.body?.displayName || ''),
      phone: String(req.body?.phone || ''),
      email: req.body?.email ? String(req.body.email) : undefined,
      password: req.body?.password ? String(req.body.password) : undefined,
      useTempPassword: Boolean(req.body?.useTempPassword),
      referralId: autoReferralId, // Always locked to logged-in agent/member's own referral ID
      createdByUid: creatorUid,
      createdByCompanyUserId: creator?.companyUserId || '',
      idempotencyKey: idempotencyKey || undefined,
    });

    if (!result.ok) {
      res.status(result.status).json(result);
      return;
    }

    // Strict Session Isolation: NEVER emit tokens or passwords in assisted-signup response
    res.status(201).json(result);
  } catch (err) {
    console.error('POST /accounts/assisted-signup error:', err);
    res.status(500).json({ ok: false, error: 'অ্যাসিস্টেড সাইনআপ সম্পন্ন করা যায়নি।' });
  }
});

orgOperationsRouter.post('/accounts/complete-password-change', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const updated = await markUserPasswordChanged(uid);

    await logPlatformAudit({
      tenantId: 1,
      actorUid: uid,
      actorEmail: req.user?.email,
      actorRole: 'member',
      eventType: 'PASSWORD_CHANGE_COMPLETED',
      resourceType: 'user_account',
      resourceId: uid,
      summary: `প্রথম লগইনে সাময়িক পাসওয়ার্ড পরিবর্তন সম্পন্ন (mustChangePassword আনলক)।`,
      metadata: { uid, passwordChangedAt: updated?.passwordChangedAt },
    });

    res.json({
      ok: true,
      mustChangePassword: false,
      message: 'পাসওয়ার্ড নিরাপদে আপডেট হয়েছে। বড় ট্রান্সফার ও ক্যাশ-আউট সুবিধা আনলক করা হয়েছে।',
    });
  } catch (err) {
    console.error('POST /accounts/complete-password-change error:', err);
    res.status(500).json({ ok: false, error: 'পাসওয়ার্ড পরিবর্তনের স্থিতি আপডেট করা যায়নি।' });
  }
});

