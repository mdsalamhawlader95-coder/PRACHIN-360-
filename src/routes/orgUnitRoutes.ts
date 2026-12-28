import express from 'express';
import crypto from 'node:crypto';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { orders, users, walletTransactions } from '../db/schema.ts';
import {
  financialLedgers,
  orgUnitAdmins,
  orgUnitAiAgents,
  orgUnits,
  withdrawalRequests,
  workAttendanceLogs,
} from '../db/platformSchema.ts';
import { logPlatformAudit } from '../lib/saas/tenantContext.ts';
import { isSuperAdminUser, requireAuth, type AuthRequest } from '../middleware/auth.ts';
import { ai, DEFAULT_GEMINI_MODEL } from '../lib/gemini.ts';

export const orgUnitRouter = express.Router();

export const UNIT_TYPES_EXCLUDING_CUSTOMER = [
  'company_ownership',
  'head_office',
  'division',
  'divisional_depot',
  'district',
  'dealer',
  'thana',
  'marketing_team',
  'village',
] as const;

const VALID_UNIT_TYPE_SET = new Set<string>(UNIT_TYPES_EXCLUDING_CUSTOMER);

function collectDescendantUnitIds(
  rootIds: number[],
  allUnits: Array<typeof orgUnits.$inferSelect>,
): number[] {
  const result = new Set<number>(rootIds);
  let added = true;
  while (added) {
    added = false;
    for (const u of allUnits) {
      if (u.parentUnitId && result.has(u.parentUnitId) && !result.has(u.id)) {
        result.add(u.id);
        added = true;
      }
    }
  }
  return Array.from(result);
}

async function resolveAccessibleUnitsForUser(uid: string, isSuperAdmin: boolean) {
  const allUnits = await db.select().from(orgUnits).orderBy(orgUnits.id);
  if (isSuperAdmin) {
    return { allUnits, accessibleUnitIds: new Set(allUnits.map((u) => u.id)), myAssignments: [] as Array<typeof orgUnitAdmins.$inferSelect> };
  }
  const myAssignments = await db
    .select()
    .from(orgUnitAdmins)
    .where(and(eq(orgUnitAdmins.userUid, uid), eq(orgUnitAdmins.status, 'active')));

  const directIds = myAssignments.map((a) => a.orgUnitId);
  const expandedIds = collectDescendantUnitIds(directIds, allUnits);
  return { allUnits, accessibleUnitIds: new Set(expandedIds), myAssignments };
}

function userMatchesUnitGeo(
  u: {
    geoScopeJson: { division?: string; depotCode?: string; district?: string; thana?: string; village?: string } | null;
    hierarchyTier: string;
  },
  unit: typeof orgUnits.$inferSelect,
): boolean {
  const geo = u.geoScopeJson || {};
  if (unit.unitType === 'company_ownership' || unit.unitType === 'head_office') return true;
  if (unit.village) {
    return Boolean(geo.village && geo.village.toLowerCase() === unit.village.toLowerCase());
  }
  if (unit.thana) {
    return Boolean(geo.thana && geo.thana.toLowerCase() === unit.thana.toLowerCase());
  }
  if (unit.depotCode && unit.unitType === 'divisional_depot') {
    return Boolean(geo.depotCode && geo.depotCode.toLowerCase() === unit.depotCode.toLowerCase());
  }
  if (unit.district) {
    return Boolean(geo.district && geo.district.toLowerCase() === unit.district.toLowerCase());
  }
  if (unit.division) {
    return Boolean(geo.division && geo.division.toLowerCase() === unit.division.toLowerCase());
  }
  return u.hierarchyTier === unit.unitType;
}

// 1. List Organizational Units (Super Admin sees all; Unit Admin sees strictly own + descendant units; Customers 403)
orgUnitRouter.get('/org-units', requireAuth, async (req: AuthRequest, res) => {
  try {
    const isAdmin = isSuperAdminUser(req.user);
    const { allUnits, accessibleUnitIds, myAssignments } = await resolveAccessibleUnitsForUser(req.user!.uid, isAdmin);

    if (!isAdmin && myAssignments.length === 0) {
      res.status(403).json({ error: 'কোনো সাংগঠনিক ইউনিটে আপনার অ্যাডমিন অ্যাসাইনমেন্ট নেই।' });
      return;
    }

    const visibleUnits = allUnits.filter((u) => accessibleUnitIds.has(u.id));
    const visibleIds = visibleUnits.map((u) => u.id);

    const [adminRows, agentRows] = visibleIds.length
      ? await Promise.all([
          db
            .select({
              assignment: orgUnitAdmins,
              displayName: users.displayName,
              email: users.email,
              companyUserId: users.companyUserId,
              digitalCommNumber: users.digitalCommNumber,
            })
            .from(orgUnitAdmins)
            .leftJoin(users, eq(orgUnitAdmins.userUid, users.uid))
            .where(inArray(orgUnitAdmins.orgUnitId, visibleIds)),
          db
            .select()
            .from(orgUnitAiAgents)
            .where(inArray(orgUnitAiAgents.orgUnitId, visibleIds)),
        ])
      : [[], []];

    res.json({
      unitTypes: UNIT_TYPES_EXCLUDING_CUSTOMER,
      units: visibleUnits.map((u) => ({
        ...u,
        admins: adminRows
          .filter((a) => a.assignment.orgUnitId === u.id)
          .map((a) => ({
            ...a.assignment,
            displayName: a.displayName || a.assignment.userUid,
            email: a.email || '',
            companyUserId: a.companyUserId || '',
            digitalCommNumber: a.digitalCommNumber || '',
          })),
        aiAgents: agentRows
          .filter((ag) => ag.orgUnitId === u.id && (isAdmin || ag.adminUid === req.user!.uid))
          .map((ag) => ({ ...ag, canApproveFinances: false, payrollIsolated: true })),
      })),
    });
  } catch (err) {
    console.error('GET /org-units error:', err);
    res.status(500).json({ error: 'সাংগঠনিক ইউনিট তালিকা লোড করা যায়নি।' });
  }
});

// 2. Create Organizational Unit (Super Admin only; rejects 'customer')
orgUnitRouter.post('/org-units', requireAuth, async (req: AuthRequest, res) => {
  try {
    if (!isSuperAdminUser(req.user)) {
      res.status(403).json({ error: 'নতুন সাংগঠনিক ইউনিট তৈরির অনুমতি কেবল সুপার অ্যাডমিনের।' });
      return;
    }

    const b = req.body || {};
    const unitName = String(b.unitName || '').trim().slice(0, 120);
    const unitType = String(b.unitType || '').trim();
    if (!unitName || !VALID_UNIT_TYPE_SET.has(unitType)) {
      res.status(400).json({ error: 'সঠিক ইউনিটের নাম এবং সাংগঠনিক ধরন নির্বাচন করুন (গ্রাহক ইউনিট হিসেবে যোগ করা যাবে না)।' });
      return;
    }

    const parentUnitId = b.parentUnitId ? Number(b.parentUnitId) : null;
    if (parentUnitId !== null && !Number.isInteger(parentUnitId)) {
      res.status(400).json({ error: 'সঠিক প্যারেন্ট ইউনিট আইডি দিন।' });
      return;
    }

    const unitCode = String(
      b.unitCode || `OU-${unitType.slice(0, 4).toUpperCase()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
    )
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, '')
      .slice(0, 40);

    const [created] = await db
      .insert(orgUnits)
      .values({
        tenantId: 1,
        unitCode,
        unitName,
        unitType,
        parentUnitId,
        division: String(b.division || '').trim().slice(0, 60),
        depotCode: String(b.depotCode || '').trim().slice(0, 40),
        district: String(b.district || '').trim().slice(0, 60),
        thana: String(b.thana || '').trim().slice(0, 60),
        village: String(b.village || '').trim().slice(0, 60),
        status: b.status === 'suspended' ? 'suspended' : 'active',
        createdByUid: req.user!.uid,
      })
      .returning();

    await logPlatformAudit({
      tenantId: 1,
      actorUid: req.user!.uid,
      eventType: 'org_unit.created',
      resourceType: 'org_unit',
      resourceId: String(created.id),
      summary: `Created org unit ${created.unitName} (${created.unitType}, ${created.unitCode})`,
      metadata: { unitType: created.unitType, unitCode: created.unitCode },
    });

    res.status(201).json({ unit: created });
  } catch (err) {
    console.error('POST /org-units error:', err);
    res.status(500).json({ error: 'সাংগঠনিক ইউনিট তৈরি করা যায়নি।' });
  }
});

// 3. Assign Unit Admin / Assistant Admin + Auto-provision 1:1 Individual AI Agent (Super Admin only)
orgUnitRouter.post('/org-units/:id/admins', requireAuth, async (req: AuthRequest, res) => {
  try {
    if (!isSuperAdminUser(req.user)) {
      res.status(403).json({ error: 'ইউনিট অ্যাডমিন নিয়োগের অনুমতি কেবল সুপার অ্যাডমিনের।' });
      return;
    }

    const orgUnitId = Number(req.params.id);
    const userUid = String(req.body?.userUid || '').trim();
    const adminRole = req.body?.adminRole === 'assistant_admin' ? 'assistant_admin' : 'admin';
    const customAgentName = String(req.body?.agentName || '').trim().slice(0, 100);

    if (!Number.isInteger(orgUnitId) || !userUid) {
      res.status(400).json({ error: 'সঠিক ইউনিট ও অ্যাডমিন ব্যবহারকারী নির্বাচন করুন।' });
      return;
    }

    const [unit] = await db.select().from(orgUnits).where(eq(orgUnits.id, orgUnitId)).limit(1);
    if (!unit) {
      res.status(404).json({ error: 'সাংগঠনিক ইউনিট পাওয়া যায়নি।' });
      return;
    }
    const [targetUser] = await db.select().from(users).where(eq(users.uid, userUid)).limit(1);
    if (!targetUser) {
      res.status(404).json({ error: 'নির্বাচিত সদস্য পাওয়া যায়নি।' });
      return;
    }

    const result = await db.transaction(async (tx) => {
      const [assignment] = await tx
        .insert(orgUnitAdmins)
        .values({
          tenantId: 1,
          orgUnitId,
          userUid,
          adminRole,
          assignedByUid: req.user!.uid,
          status: 'active',
        })
        .onConflictDoUpdate({
          target: [orgUnitAdmins.orgUnitId, orgUnitAdmins.userUid],
          set: { adminRole, status: 'active', updatedAt: new Date() },
        })
        .returning();

      // Strictly 1:1 Dedicated Individual AI Agent per (orgUnitId, adminUid) — never shared or duplicated
      const [existingAgent] = await tx
        .select()
        .from(orgUnitAiAgents)
        .where(and(eq(orgUnitAiAgents.orgUnitId, orgUnitId), eq(orgUnitAiAgents.adminUid, userUid)))
        .limit(1);

      let aiAgent = existingAgent;
      if (!aiAgent) {
        const agentCode = `UAI-${unit.id}-${assignment.id}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
        const defaultName = customAgentName || `${unit.unitName} · ${targetUser.displayName} AI`;
        const [createdAgent] = await tx
          .insert(orgUnitAiAgents)
          .values({
            tenantId: 1,
            orgUnitId,
            adminUid: userUid,
            agentCode,
            agentName: defaultName.slice(0, 100),
            modelName: DEFAULT_GEMINI_MODEL,
            instructions: `Dedicated advisory assistant strictly isolated to unit "${unit.unitName}" (${unit.unitType}) for admin ${targetUser.displayName}. Zero financial approval or payroll access.`,
            status: 'active',
            createdByUid: req.user!.uid,
          })
          .returning();
        aiAgent = createdAgent;
      }

      return { assignment, aiAgent };
    });

    await logPlatformAudit({
      tenantId: 1,
      actorUid: req.user!.uid,
      eventType: 'org_unit.admin_assigned',
      resourceType: 'org_unit',
      resourceId: String(orgUnitId),
      summary: `Assigned ${adminRole} ${targetUser.displayName} to ${unit.unitName} with 1:1 AI Agent ${result.aiAgent.agentCode}`,
      metadata: { userUid, adminRole, agentCode: result.aiAgent.agentCode },
    });

    res.status(201).json(result);
  } catch (err) {
    console.error('POST /org-units/:id/admins error:', err);
    res.status(500).json({ error: 'ইউনিট অ্যাডমিন ও AI এজেন্ট নির্ধারণ করা যায়নি।' });
  }
});

// 4. Dedicated 1:1 Individual AI Agent Creation Guard (Rejects Duplicate or Unassigned Admin with 409/403)
orgUnitRouter.post('/org-units/:id/ai-agent', requireAuth, async (req: AuthRequest, res) => {
  try {
    if (!isSuperAdminUser(req.user)) {
      res.status(403).json({ error: 'AI এজেন্ট কনফিগার করার অনুমতি কেবল সুপার অ্যাডমিনের।' });
      return;
    }
    const orgUnitId = Number(req.params.id);
    const adminUid = String(req.body?.adminUid || '').trim();
    const agentName = String(req.body?.agentName || '').trim().slice(0, 100);
    if (!Number.isInteger(orgUnitId) || !adminUid || !agentName) {
      res.status(400).json({ error: 'সঠিক ইউনিট, অ্যাডমিন এবং এজেন্টের নাম দিন।' });
      return;
    }

    const [assigned] = await db
      .select()
      .from(orgUnitAdmins)
      .where(and(eq(orgUnitAdmins.orgUnitId, orgUnitId), eq(orgUnitAdmins.userUid, adminUid), eq(orgUnitAdmins.status, 'active')))
      .limit(1);
    if (!assigned) {
      res.status(400).json({ error: 'এই ব্যবহারকারী উক্ত ইউনিটের অনুমোদিত অ্যাডমিন নন।' });
      return;
    }

    const [duplicate] = await db
      .select()
      .from(orgUnitAiAgents)
      .where(and(eq(orgUnitAiAgents.orgUnitId, orgUnitId), eq(orgUnitAiAgents.adminUid, adminUid)))
      .limit(1);
    if (duplicate) {
      res.status(409).json({
        error: 'এই ইউনিট ও অ্যাডমিনের জন্য ইতিমধ্যেই একটি স্বতন্ত্র Individual AI Agent রয়েছে। ডুপ্লিকেট এজেন্ট তৈরি করা যাবে না।',
        existingAgent: duplicate,
      });
      return;
    }

    const agentCode = `UAI-${orgUnitId}-${assigned.id}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    const [created] = await db
      .insert(orgUnitAiAgents)
      .values({
        tenantId: 1,
        orgUnitId,
        adminUid,
        agentCode,
        agentName,
        modelName: DEFAULT_GEMINI_MODEL,
        instructions: String(req.body?.instructions || '').trim().slice(0, 600),
        status: 'active',
        createdByUid: req.user!.uid,
      })
      .returning();

    res.status(201).json({ aiAgent: created });
  } catch (err) {
    const pgErr = err as { code?: string };
    if (pgErr?.code === '23505') {
      res.status(409).json({ error: 'ডুপ্লিকেট Individual AI Agent অনুমোদিত নয়।' });
      return;
    }
    console.error('POST /org-units/:id/ai-agent error:', err);
    res.status(500).json({ error: 'AI এজেন্ট তৈরি করা যায়নি।' });
  }
});

// Helper to compute strictly scoped 18-metric daily unit accounting (NEVER touches employeeCompensations or payroll!)
async function computeUnitDailyAccounting18(unit: typeof orgUnits.$inferSelect) {
  const todayStr = new Date().toISOString().slice(0, 10);
  const startOfToday = new Date(`${todayStr}T00:00:00.000Z`);
  const monthAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

  const allUsers = await db
    .select({
      uid: users.uid,
      hierarchyTier: users.hierarchyTier,
      geoScopeJson: users.geoScopeJson,
      kycStatus: users.kycStatus,
      availablePoints: users.availablePoints,
      createdAt: users.createdAt,
    })
    .from(users);

  const scopedUsers = allUsers.filter((u) => userMatchesUnitGeo(u, unit));
  const scopedUids = scopedUsers.map((u) => u.uid);

  const adminUsers = await db
    .select({ userUid: orgUnitAdmins.userUid })
    .from(orgUnitAdmins)
    .where(and(eq(orgUnitAdmins.orgUnitId, unit.id), eq(orgUnitAdmins.status, 'active')));
  for (const au of adminUsers) {
    if (!scopedUids.includes(au.userUid)) scopedUids.push(au.userUid);
  }

  const totalMembers = scopedUsers.length;
  const activeMembers = scopedUsers.filter((u) => u.kycStatus === 'Verified' || u.availablePoints > 0).length;
  const inactiveMembers = Math.max(0, totalMembers - activeMembers);
  const newCustomerRegistrationsToday = scopedUsers.filter(
    (u) => u.hierarchyTier === 'customer' && new Date(u.createdAt) >= startOfToday,
  ).length;

  if (scopedUids.length === 0) {
    return {
      date: todayStr,
      totalMembers: 0,
      activeMembers: 0,
      inactiveMembers: 0,
      dailyAttendanceCount: 0,
      dailyWorkActivitiesCount: 0,
      newCustomerRegistrationsToday: 0,
      customerTransactionsToday: 0,
      dailySalesBdt: 0,
      dailyOrdersCount: 0,
      dailyPointsEarned: 0,
      dailyPointsReceived: 0,
      dailyPointsSent: 0,
      pendingPointApprovalsCount: 0,
      withdrawalRequestsCount: 0,
      settlementRequestsCount: 0,
      dailyTeamPerformanceScore: 0,
      monthlyTeamPerformanceScore: 0,
      cashbackTodayBdt: 0,
    };
  }

  const [workTodayRows, workMonthRows, pendingWorkRows, orderRowsToday, walletTxRowsToday, ledgerRowsToday, wdRows] =
    await Promise.all([
      db
        .select()
        .from(workAttendanceLogs)
        .where(and(inArray(workAttendanceLogs.userUid, scopedUids), eq(workAttendanceLogs.workDate, todayStr))),
      db
        .select({ status: workAttendanceLogs.status, grantedPoints: workAttendanceLogs.grantedPoints })
        .from(workAttendanceLogs)
        .where(and(inArray(workAttendanceLogs.userUid, scopedUids), sql`${workAttendanceLogs.createdAt} >= ${monthAgo}`)),
      db
        .select({ cnt: sql<number>`count(*)::int` })
        .from(workAttendanceLogs)
        .where(
          and(
            inArray(workAttendanceLogs.userUid, scopedUids),
            inArray(workAttendanceLogs.status, ['submitted', 'supervisor_verified']),
          ),
        ),
      db
        .select({
          cnt: sql<number>`count(*)::int`,
          total: sql<number>`coalesce(sum(${orders.totalPrice}), 0)::int`,
        })
        .from(orders)
        .where(and(inArray(orders.userUid, scopedUids), sql`${orders.createdAt} >= ${startOfToday}`)),
      db
        .select({ cnt: sql<number>`count(*)::int` })
        .from(walletTransactions)
        .where(and(inArray(walletTransactions.userUid, scopedUids), sql`${walletTransactions.createdAt} >= ${startOfToday}`)),
      db
        .select()
        .from(financialLedgers)
        .where(and(inArray(financialLedgers.userUid, scopedUids), sql`${financialLedgers.createdAt} >= ${startOfToday}`)),
      db
        .select({
          sourceType: withdrawalRequests.sourceType,
          status: withdrawalRequests.status,
          createdAt: withdrawalRequests.createdAt,
        })
        .from(withdrawalRequests)
        .where(inArray(withdrawalRequests.userUid, scopedUids)),
    ]);

  const dailyAttendanceCount = workTodayRows.filter((w) => w.sourceType === 'attendance').length;
  const dailyWorkActivitiesCount = workTodayRows.filter((w) => w.dailyActivityNote.trim().length > 0).length;
  const dailyPointsEarned = workTodayRows
    .filter((w) => w.status === 'approved')
    .reduce((acc, w) => acc + w.grantedPoints, 0);

  const dailyPointsReceived = ledgerRowsToday
    .filter((l) => l.ledgerType === 'point_transfer' && l.direction === 'credit')
    .reduce((acc, l) => acc + l.amount, 0);
  const dailyPointsSent = ledgerRowsToday
    .filter((l) => l.ledgerType === 'point_transfer' && l.direction === 'debit')
    .reduce((acc, l) => acc + l.amount, 0);
  const cashbackTodayBdt = ledgerRowsToday
    .filter((l) => l.ledgerType === 'customer_wallet' && l.direction === 'credit')
    .reduce((acc, l) => acc + l.amount, 0);

  const customerTransactionsToday = walletTxRowsToday[0]?.cnt ?? 0;
  const dailyOrdersCount = orderRowsToday[0]?.cnt ?? 0;
  const dailySalesBdt = orderRowsToday[0]?.total ?? 0;
  const pendingPointApprovalsCount = pendingWorkRows[0]?.cnt ?? 0;

  const withdrawalRequestsCount = wdRows.filter(
    (w) => w.sourceType !== 'point_settlement' && (w.status === 'requested' || w.status === 'under_review' || new Date(w.createdAt) >= startOfToday),
  ).length;
  const settlementRequestsCount = wdRows.filter(
    (w) => w.sourceType === 'point_settlement' && (w.status === 'requested' || w.status === 'under_review' || new Date(w.createdAt) >= startOfToday),
  ).length;

  const dailyApproved = workTodayRows.filter((w) => w.status === 'approved').length;
  const dailyTeamPerformanceScore =
    totalMembers > 0
      ? Math.min(100, Math.round(((dailyAttendanceCount + dailyApproved + dailyOrdersCount) / Math.max(1, totalMembers)) * 50))
      : 0;
  const monthlyApproved = workMonthRows.filter((w) => w.status === 'approved').length;
  const monthlyTeamPerformanceScore =
    workMonthRows.length > 0 ? Math.min(100, Math.round((monthlyApproved / workMonthRows.length) * 100)) : 0;

  return {
    date: todayStr,
    totalMembers,
    activeMembers,
    inactiveMembers,
    dailyAttendanceCount,
    dailyWorkActivitiesCount,
    newCustomerRegistrationsToday,
    customerTransactionsToday,
    dailySalesBdt,
    dailyOrdersCount,
    dailyPointsEarned,
    dailyPointsReceived,
    dailyPointsSent,
    pendingPointApprovalsCount,
    withdrawalRequestsCount,
    settlementRequestsCount,
    dailyTeamPerformanceScore,
    monthlyTeamPerformanceScore,
    cashbackTodayBdt,
  };
}

// 5. Unit Admin Daily Accounting 18-Metric Dashboard (Strictly Isolated per Unit)
orgUnitRouter.get('/unit-admin/dashboard', requireAuth, async (req: AuthRequest, res) => {
  try {
    const isAdmin = isSuperAdminUser(req.user);
    const { allUnits, accessibleUnitIds, myAssignments } = await resolveAccessibleUnitsForUser(req.user!.uid, isAdmin);
    if (!isAdmin && myAssignments.length === 0) {
      res.status(403).json({ error: 'আপনার কোনো ইউনিট অ্যাডমিন ড্যাশবোর্ড অ্যাক্সেস নেই।' });
      return;
    }

    const requestedUnitId = req.query.unitId ? Number(req.query.unitId) : null;
    let targetUnit =
      requestedUnitId !== null
        ? allUnits.find((u) => u.id === requestedUnitId)
        : allUnits.find((u) => accessibleUnitIds.has(u.id));

    if (!targetUnit) {
      res.status(404).json({ error: 'কোনো সক্রিয় সাংগঠনিক ইউনিট পাওয়া যায়নি।' });
      return;
    }
    if (!accessibleUnitIds.has(targetUnit.id)) {
      res.status(403).json({ error: 'অন্য ইউনিটের হিসাব বা ড্যাশবোর্ড দেখার অনুমতি নেই (Strict Unit Isolation)।' });
      return;
    }

    const metrics18 = await computeUnitDailyAccounting18(targetUnit);

    const [unitAdminsList, agentRows] = await Promise.all([
      db
        .select({
          assignment: orgUnitAdmins,
          displayName: users.displayName,
          companyUserId: users.companyUserId,
          digitalCommNumber: users.digitalCommNumber,
        })
        .from(orgUnitAdmins)
        .leftJoin(users, eq(orgUnitAdmins.userUid, users.uid))
        .where(eq(orgUnitAdmins.orgUnitId, targetUnit.id)),
      db
        .select()
        .from(orgUnitAiAgents)
        .where(eq(orgUnitAiAgents.orgUnitId, targetUnit.id)),
    ]);

    const visibleAgents = isAdmin ? agentRows : agentRows.filter((ag) => ag.adminUid === req.user!.uid);

    res.json({
      unit: targetUnit,
      metrics18,
      admins: unitAdminsList.map((a) => ({
        ...a.assignment,
        displayName: a.displayName || a.assignment.userUid,
        companyUserId: a.companyUserId || '',
        digitalCommNumber: a.digitalCommNumber || '',
      })),
      aiAgents: visibleAgents.map((ag) => ({
        ...ag,
        canApproveFinances: false,
        payrollIsolated: true,
      })),
      securityNotice: 'Confidential payroll/salary data & autonomous financial approval are strictly blocked for Unit Admins & AI Agents.',
    });
  } catch (err) {
    console.error('GET /unit-admin/dashboard error:', err);
    res.status(500).json({ error: 'ইউনিট দৈনিক হিসাব লোড করা যায়নি।' });
  }
});

// 6. Trigger Individual AI Agent Daily Summary & Anomaly Alert (Uses @google/genai ai.interactions.create; NEVER approves finances!)
orgUnitRouter.post('/unit-admin/ai-agent/analyze', requireAuth, async (req: AuthRequest, res) => {
  try {
    const isAdmin = isSuperAdminUser(req.user);
    const orgUnitId = Number(req.body?.orgUnitId);
    const customQuestion = String(req.body?.question || '').trim().slice(0, 500);

    if (!Number.isInteger(orgUnitId)) {
      res.status(400).json({ error: 'সঠিক সাংগঠনিক ইউনিট নির্বাচন করুন।' });
      return;
    }

    const { allUnits, accessibleUnitIds } = await resolveAccessibleUnitsForUser(req.user!.uid, isAdmin);
    if (!accessibleUnitIds.has(orgUnitId)) {
      res.status(403).json({ error: 'অন্য ইউনিটের AI এজেন্ট ব্যবহারের অনুমতি নেই।' });
      return;
    }

    const unit = allUnits.find((u) => u.id === orgUnitId);
    if (!unit) {
      res.status(404).json({ error: 'ইউনিট পাওয়া যায়নি।' });
      return;
    }

    // Locate strictly the 1:1 Individual AI Agent for this unit & admin (or specified adminUid by Super Admin)
    const targetAdminUid = isAdmin && req.body?.adminUid ? String(req.body.adminUid).trim() : req.user!.uid;
    let [agent] = await db
      .select()
      .from(orgUnitAiAgents)
      .where(and(eq(orgUnitAiAgents.orgUnitId, orgUnitId), eq(orgUnitAiAgents.adminUid, targetAdminUid)))
      .limit(1);

    if (!agent && isAdmin) {
      const [firstUnitAgent] = await db
        .select()
        .from(orgUnitAiAgents)
        .where(eq(orgUnitAiAgents.orgUnitId, orgUnitId))
        .limit(1);
      agent = firstUnitAgent;
    }

    if (!agent) {
      res.status(404).json({ error: 'এই ইউনিট অ্যাডমিনের জন্য এখনো কোনো স্বতন্ত্র Individual AI Agent বরাদ্দ হয়নি।' });
      return;
    }

    const metrics18 = await computeUnitDailyAccounting18(unit);

    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({
        error: 'GEMINI_API_KEY কনফিগার করা না থাকায় লাইভ AI বিশ্লেষণ চালানো সম্ভব হয়নি।',
        code: 'GEMINI_API_KEY_MISSING',
        metrics18,
      });
      return;
    }

    const promptInput = [
      `Unit Name: ${unit.unitName} (${unit.unitType}, Code: ${unit.unitCode})`,
      `Agent Code: ${agent.agentCode} (Strictly isolated to this single unit; ZERO authority to approve financial transactions, point transfers, withdrawals, or view employee payroll).`,
      `Daily 18-Metric Snapshot (${metrics18.date}): ${JSON.stringify(metrics18)}`,
      customQuestion ? `Admin Inquiry: ${customQuestion}` : 'Provide a concise Bangla & English daily summary with any operational anomalies and non-binding suggestions.',
    ].join('\n');

    const interaction = await ai.interactions.create({
      model: agent.modelName || DEFAULT_GEMINI_MODEL,
      input: promptInput,
      system_instruction:
        'You are a strictly isolated unit accounting & operations AI assistant for PRACHIN 360. Summarize ONLY the provided metrics for this single organizational unit in clean Bangla. Explicitly note anomalies (like high pending point approvals, inactive members, or withdrawal/settlement spikes). NEVER claim authority to approve points, money, salaries, or payroll.',
      store: false,
    });

    const summaryText = interaction.output_text?.trim();
    if (!summaryText) {
      res.status(502).json({ error: 'AI মডেল থেকে কোনো উত্তর পাওয়া যায়নি।' });
      return;
    }

    const [updatedAgent] = await db
      .update(orgUnitAiAgents)
      .set({
        lastReportText: summaryText,
        lastMetricsJson: metrics18,
        lastAnalyzedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(orgUnitAiAgents.id, agent.id))
      .returning();

    res.json({
      agent: { ...updatedAgent, canApproveFinances: false, payrollIsolated: true },
      summaryText,
      metrics18,
      canApproveFinances: false,
    });
  } catch (err) {
    console.error('POST /unit-admin/ai-agent/analyze error:', err);
    res.status(502).json({
      error: 'AI বিশ্লেষণ সার্ভারে সাময়িক ত্রুটি হয়েছে। অনুগ্রহ করে API Key বা সংযোগ পরীক্ষা করুন।',
    });
  }
});

// 7. Super Admin Global Registry of All Unit AI Agents
orgUnitRouter.get('/admin/ai-agents', requireAuth, async (req: AuthRequest, res) => {
  try {
    if (!isSuperAdminUser(req.user)) {
      res.status(403).json({ error: 'সকল ইউনিটের AI এজেন্ট দেখার অনুমতি কেবল সুপার অ্যাডমিনের।' });
      return;
    }

    const rows = await db
      .select({
        agent: orgUnitAiAgents,
        unitName: orgUnits.unitName,
        unitType: orgUnits.unitType,
        unitCode: orgUnits.unitCode,
        adminName: users.displayName,
        adminCompanyId: users.companyUserId,
      })
      .from(orgUnitAiAgents)
      .leftJoin(orgUnits, eq(orgUnitAiAgents.orgUnitId, orgUnits.id))
      .leftJoin(users, eq(orgUnitAiAgents.adminUid, users.uid))
      .orderBy(desc(orgUnitAiAgents.updatedAt));

    res.json({
      agents: rows.map((r) => ({
        ...r.agent,
        unitName: r.unitName || `Unit #${r.agent.orgUnitId}`,
        unitType: r.unitType || '',
        unitCode: r.unitCode || '',
        adminName: r.adminName || r.agent.adminUid,
        adminCompanyId: r.adminCompanyId || '',
        canApproveFinances: false,
        payrollIsolated: true,
      })),
    });
  } catch (err) {
    console.error('GET /admin/ai-agents error:', err);
    res.status(500).json({ error: 'AI এজেন্ট রেজিস্ট্রি লোড করা যায়নি।' });
  }
});
