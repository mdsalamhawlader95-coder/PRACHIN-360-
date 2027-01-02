import express from 'express';
import { desc, eq, sql } from 'drizzle-orm';
import { db, pool } from '../db/index.ts';
import { users } from '../db/schema.ts';
import {
  ensureCompanyTreasury,
  getTreasuryBalance,
  debitCompanyTreasury,
  creditCompanyTreasury,
  ensureSmartCardForUser,
  findSmartCard,
  setSmartCardStatus,
  validateSourceProof,
  getReplenishmentState,
  updateReplenishmentConfig,
  evaluateAndTriggerReplenishmentAlert,
  markRefillRequestResolved,
  getUnifiedPeriodicRollups,
  type SmartFamilyCardEntry,
} from '../lib/treasuryService.ts';
import { requireAuth, requireRootOwner, requireSuperAdminMfa, isRootOwnerUser, type AuthRequest } from '../middleware/auth.ts';
import { recordAdminAuditLog } from '../lib/adminRbac.ts';
import {
  GRADE_CARD_BANDS,
  DIVISIONAL_MINIMUM_POINTS,
  getGradeCardPool,
  seedDivisionalCardPool,
  assignDivisionalCardFromPool,
  validateGradeCard16,
} from '../lib/gradeCardPool.ts';
import { getEmergencyFreezeState } from '../lib/companyFinancialSecurity.ts';

export const treasuryRouter = express.Router();

function getClientIp(req: express.Request): string {
  return String(req.headers['x-forwarded-for'] || req.ip || '').split(',')[0].trim().slice(0, 64);
}

const MAX_STATIC_QR_CHARGE_POINTS = 5000;

function verifySupervisorPinApproval(pinInput: string, req: AuthRequest): boolean {
  const configured = (process.env.POS_SUPERVISOR_PIN || '').trim();
  if (configured && pinInput && pinInput === configured) return true;
  if (isRootOwnerUser(req.user) && Boolean(req.body?.supervisorOverride)) return true;
  return false;
}

// 1. Transparent Central Treasury Policy & Rules
treasuryRouter.get('/policy', async (_req, res) => {
  res.json({
    ok: true,
    policyName: 'Prachin 360 Central Treasury & Anti-Fraud Ledger Policy',
    version: '2026.1',
    treasuryReservePoints: 200000000, // 20 Crore BDT points backing
    currencyRatio: '1 Point = 1 BDT',
    unfreezeRules: {
      requiredRole: 'ROOT_OWNER',
      mandatoryHeaders: ['Idempotency-Key'],
      concurrencyControl: 'PostgreSQL FOR UPDATE row-level lock on customer account',
      backingSource: 'Central Treasury Vault deduction (100% reserve backed)',
      auditLogging: 'platform_audit_logs with full immutable ledger history',
    },
    posSmartCardRules: {
      supportedIdentifiers: ['smartCardNumber', 'qrToken', 'companyUserId', 'userUid'],
      validStatuses: ['active'],
      restrictedStatuses: ['frozen', 'blocked', 'expired'],
      maxTransactionWithoutSupervisorPin: MAX_STATIC_QR_CHARGE_POINTS,
      antiCloneMitigation:
        'Large POS charges (> 5,000 pts) require supervisor PIN verification to prevent offline static QR cloning exploitation.',
      receiptIdentifierFormat: 'POS-REC-{TIMESTAMP}-{HASH}',
    },
    inactivityThresholdDays: 365,
  });
});

// 2. Central Treasury Vault Overview (Root Owner + MFA)
treasuryRouter.get('/vault', requireAuth, requireRootOwner, requireSuperAdminMfa, async (req: AuthRequest, res) => {
  try {
    const treasury = await ensureCompanyTreasury();
    const [userCount] = await db.select({ c: sql<number>`count(*)::int` }).from(users);

    res.json({
      ok: true,
      vault: {
        accountName: treasury.accountName,
        balancePoints: treasury.balancePoints,
        initialReservePoints: 200000000,
        status: treasury.status,
        updatedAt: treasury.updatedAt,
      },
      stats: {
        registeredUsers: userCount?.c ?? 0,
      },
    });
  } catch (err) {
    console.error('GET /api/platform/treasury/vault error:', err);
    res.status(500).json({ error: 'ট্রেজারি ভল্ট তথ্য লোড করা যায়নি।' });
  }
});

// 3. Unfreeze Customer Points (Root Owner + MFA + Row-Level Lock + Idempotency-Key)
treasuryRouter.post('/unfreeze-account', requireAuth, requireRootOwner, requireSuperAdminMfa, async (req: AuthRequest, res) => {
  const freezeState = await getEmergencyFreezeState();
  if (freezeState.active) {
    return res.status(403).json({
      ok: false,
      code: 'EMERGENCY_FINANCIAL_FREEZE_ACTIVE',
      error: `জরুরি আর্থিক ফ্রিজ চালু থাকায় ট্রেজারি আনফ্রিজ বা বহির্গামী বিতরণ স্থগিত রয়েছে। (${freezeState.reason})`,
    });
  }
  const idempotencyKey = String(req.headers['idempotency-key'] || '').trim();
  if (!idempotencyKey) {
    return res.status(400).json({
      ok: false,
      code: 'MISSING_IDEMPOTENCY_KEY',
      error: 'পয়েন্ট আনফ্রিজ করার জন্য Idempotency-Key হেডার পাঠানো বাধ্যতামূলক।',
    });
  }

  const targetUid = String(req.body?.targetUid || '').trim();
  const rawPoints = Number(req.body?.pointsToUnfreeze);
  const reason = String(req.body?.reason || 'Root Owner authorized points unfreeze').trim().slice(0, 300);

  if (!targetUid || isNaN(rawPoints) || rawPoints <= 0) {
    return res.status(400).json({
      ok: false,
      error: 'সঠিক টার্গেট ইউজার এবং পয়েন্টের পরিমাণ (ধনাত্মক পূর্ণসংখ্যা) প্রদান করুন।',
    });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Check if idempotency key already processed in financial_ledgers
    const existingLedger = await client.query(
      `SELECT id, entry_ref, user_uid, amount, new_balance, created_at FROM financial_ledgers WHERE entry_ref = $1 LIMIT 1`,
      [idempotencyKey],
    );

    if (existingLedger.rows.length > 0) {
      await client.query('ROLLBACK');
      const row = existingLedger.rows[0];
      return res.json({
        ok: true,
        idempotentReplay: true,
        message: 'অনুরোধটি পূর্বে সফলভাবে সম্পন্ন হয়েছে।',
        targetUid: row.user_uid,
        unfrozenPoints: Number(row.amount),
        newAvailablePoints: Number(row.new_balance),
        processedAt: row.created_at,
      });
    }

    // Acquire PostgreSQL FOR UPDATE row lock on target user
    const userRes = await client.query(
      `SELECT id, uid, email, company_user_id, available_points, frozen_points, wallet_balance FROM users WHERE uid = $1 FOR UPDATE`,
      [targetUid],
    );

    if (userRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ ok: false, error: 'টার্গেট ব্যবহারকারী সিস্টেমে পাওয়া যায়নি।' });
    }

    const user = userRes.rows[0];
    const currentFrozen = Number(user.frozen_points) || 0;
    const currentAvailable = Number(user.available_points) || 0;

    const pointsToTransfer = Math.min(currentFrozen, Math.round(rawPoints));
    if (pointsToTransfer <= 0) {
      await client.query('ROLLBACK');
      return res.status(400).json({
        ok: false,
        error: 'এই অ্যাকাউন্টে আনফ্রিজ করার মতো কোনো স্থগিত পয়েন্ট নেই।',
        frozenPoints: currentFrozen,
      });
    }

    // Debit central treasury to back the unfreeze
    const actorUid = req.user?.uid || 'root_owner';
    const treasuryDebit = await debitCompanyTreasury(pointsToTransfer, actorUid);
    if (!treasuryDebit.ok) {
      await client.query('ROLLBACK');
      return res.status(400).json({
        ok: false,
        code: 'INSUFFICIENT_TREASURY_RESERVE',
        error: 'সেন্ট্রাল ট্রেজারিতে পর্যাপ্ত রিজার্ভ পয়েন্ট নেই।',
        treasuryRemaining: treasuryDebit.remaining,
      });
    }

    const nextFrozen = Math.max(0, currentFrozen - pointsToTransfer);
    const nextAvailable = currentAvailable + pointsToTransfer;

    // Update user balances atomically
    await client.query(
      `UPDATE users SET frozen_points = $1, available_points = $2, updated_at = NOW() WHERE uid = $3`,
      [nextFrozen, nextAvailable, targetUid],
    );

    // Record immutable financial ledger row
    await client.query(
      `INSERT INTO financial_ledgers (
        tenant_id, ledger_type, entry_ref, user_uid, direction, amount,
        previous_balance, new_balance, reason, admin_uid, status, meta_json
      ) VALUES (
        1, 'point_unfreeze', $1, $2, 'credit', $3,
        $4, $5, $6, $7, 'verified', $8
      )`,
      [
        idempotencyKey,
        targetUid,
        pointsToTransfer,
        currentAvailable,
        nextAvailable,
        reason,
        actorUid,
        JSON.stringify({
          companyUserId: user.company_user_id,
          email: user.email,
          previousFrozen: currentFrozen,
          remainingFrozen: nextFrozen,
          treasuryRemaining: treasuryDebit.remaining,
        }),
      ],
    );

    await client.query('COMMIT');

    // Record audit log
    await recordAdminAuditLog({
      actorUid,
      actorEmail: req.user?.email,
      actorRole: 'ROOT_OWNER',
      eventType: 'TREASURY_POINTS_UNFROZEN',
      resourceId: targetUid,
      summary: `ট্রেজারি থেকে ${pointsToTransfer} পয়েন্ট আনফ্রিজ করা হয়েছে (ইউজার: ${user.company_user_id || targetUid})`,
      metadata: {
        idempotencyKey,
        targetUid,
        companyUserId: user.company_user_id,
        pointsToTransfer,
        remainingFrozen: nextFrozen,
        newAvailable: nextAvailable,
        remainingTreasury: treasuryDebit.remaining,
      },
      ipAddress: getClientIp(req),
    });

    const alertEval = await evaluateAndTriggerReplenishmentAlert(
      treasuryDebit.remaining,
      'sys.company_treasury',
      'Company Central Treasury Vault',
      actorUid,
    );
    if (alertEval.triggered && alertEval.alert) {
      await recordAdminAuditLog({
        actorUid: 'system',
        actorRole: 'SYSTEM_GUARD',
        eventType: 'REPLENISHMENT_ALERT',
        resourceId: alertEval.alert.id,
        summary: `সেন্ট্রাল ট্রেজারি ভল্ট লো-ব্যালেন্স অ্যালার্ট: বর্তমান ব্যালেন্স ${treasuryDebit.remaining} (< ${alertEval.thresholdPoints}) — ROOT_OWNER প্রুফসহ অনুমোদন প্রয়োজন।`,
        metadata: { alert: alertEval.alert },
      });
    }

    res.json({
      ok: true,
      message: `${pointsToTransfer} পয়েন্ট সফলভাবে আনফ্রিজ করে উপলব্ধ ব্যালেন্সে স্থানান্তর করা হয়েছে।`,
      targetUid,
      companyUserId: user.company_user_id,
      unfrozenPoints: pointsToTransfer,
      newAvailablePoints: nextAvailable,
      remainingFrozenPoints: nextFrozen,
      treasuryBalance: treasuryDebit.remaining,
      idempotencyKey,
      replenishmentAlert: alertEval.alert,
    });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('POST /api/platform/treasury/unfreeze-account error:', err);
    res.status(500).json({ ok: false, error: 'পয়েন্ট আনফ্রিজ প্রক্রিয়া সম্পন্ন করা যায়নি।' });
  } finally {
    client.release();
  }
});

// 4. Merchant Super Shop POS Charge (Smart Card / QR Code Scan)
treasuryRouter.post('/pos/charge', requireAuth, async (req: AuthRequest, res) => {
  const freezeState = await getEmergencyFreezeState();
  if (freezeState.active) {
    return res.status(403).json({
      ok: false,
      code: 'EMERGENCY_FINANCIAL_FREEZE_ACTIVE',
      error: `জরুরি আর্থিক ফ্রিজ চালু থাকায় POS চার্জ সাময়িকভাবে বন্ধ রয়েছে। (${freezeState.reason})`,
    });
  }
  const idempotencyKey = String(req.headers['idempotency-key'] || '').trim();
  if (!idempotencyKey) {
    return res.status(400).json({
      ok: false,
      code: 'MISSING_IDEMPOTENCY_KEY',
      error: 'POS লেনদেনের জন্য Idempotency-Key হেডার আবশ্যক।',
    });
  }

  const cardIdentifier = String(req.body?.cardIdentifier || '').trim();
  const rawAmount = Number(req.body?.amount);
  const supervisorPin = String(req.body?.supervisorPin || '').trim();
  const orderRef = String(req.body?.orderReference || 'In-store POS checkout').trim().slice(0, 100);

  if (!cardIdentifier || isNaN(rawAmount) || rawAmount <= 0) {
    return res.status(400).json({
      ok: false,
      error: 'সঠিক কার্ড নম্বর বা কিউআর কোড এবং চার্জের পরিমাণ দিন।',
    });
  }

  const chargePoints = Math.round(rawAmount);

  // Anti-Clone Guard: Charges > 5,000 points require configured supervisor approval
  if (chargePoints > MAX_STATIC_QR_CHARGE_POINTS && !verifySupervisorPinApproval(supervisorPin, req)) {
    return res.status(400).json({
      ok: false,
      code: 'SUPERVISOR_PIN_REQUIRED',
      error: `৫,০০০ পয়েন্টের বেশি চার্জ করার জন্য সুপারভাইজার পিন/অনুমোদন প্রয়োজন (স্ট্যাটিক কিউআর ক্লোনিং প্রতিরোধ)।`,
      maxPointsWithoutPin: MAX_STATIC_QR_CHARGE_POINTS,
    });
  }

  // 1. Locate Smart Card
  const card = await findSmartCard(cardIdentifier);
  if (!card) {
    return res.status(404).json({
      ok: false,
      error: 'স্মার্ট ফ্যামিলি কার্ড বা কিউআর টোকেন পাওয়া যায়নি।',
    });
  }

  // 2. Strict Freeze / Revocation Status Verification
  if (card.cardStatus !== 'active') {
    return res.status(403).json({
      ok: false,
      code: 'CARD_STATUS_RESTRICTED',
      error: `স্মার্ট কার্ডটি বর্তমানে ${card.cardStatus === 'blocked' ? 'ব্লক' : card.cardStatus === 'frozen' ? 'স্থগিত' : 'মেয়াদোত্তীর্ণ'} অবস্থায় রয়েছে। পেমেন্ট সম্পন্ন করা সম্ভব নয়।`,
      cardStatus: card.cardStatus,
      statusReason: card.statusReason || '',
    });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Check for idempotency replay
    const existingLedger = await client.query(
      `SELECT id, entry_ref, user_uid, amount, new_balance, created_at, meta_json FROM financial_ledgers WHERE entry_ref = $1 LIMIT 1`,
      [idempotencyKey],
    );

    if (existingLedger.rows.length > 0) {
      await client.query('ROLLBACK');
      const row = existingLedger.rows[0];
      return res.json({
        ok: true,
        idempotentReplay: true,
        message: 'লেনদেনটি পূর্বে সম্পন্ন হয়েছে।',
        receiptId: (row.meta_json as Record<string, unknown>)?.receiptId || idempotencyKey,
        amount: Number(row.amount),
        remainingPoints: Number(row.new_balance),
        processedAt: row.created_at,
      });
    }

    // Acquire lock on user account
    const userRes = await client.query(
      `SELECT id, uid, email, company_user_id, available_points, wallet_balance FROM users WHERE uid = $1 FOR UPDATE`,
      [card.userUid],
    );

    if (userRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ ok: false, error: 'গ্রাহকের অ্যাকাউন্ট ডাটাবেসে পাওয়া যায়নি।' });
    }

    const customer = userRes.rows[0];
    const currentPoints = Number(customer.available_points) || 0;

    if (currentPoints < chargePoints) {
      await client.query('ROLLBACK');
      return res.status(400).json({
        ok: false,
        code: 'INSUFFICIENT_POINTS',
        error: `পর্যাপ্ত পয়েন্ট ব্যালেন্স নেই। বর্তমান ব্যালেন্স: ${currentPoints} পয়েন্ট, প্রয়োজন: ${chargePoints} পয়েন্ট।`,
        availablePoints: currentPoints,
      });
    }

    const nextPoints = currentPoints - chargePoints;
    const receiptId = `POS-REC-${Date.now()}-${Math.random().toString(36).substring(2, 7).toUpperCase()}`;

    // Atomically debit points
    await client.query(
      `UPDATE users SET available_points = $1, updated_at = NOW() WHERE uid = $2`,
      [nextPoints, card.userUid],
    );

    // Record immutable financial ledger entry
    await client.query(
      `INSERT INTO financial_ledgers (
        tenant_id, ledger_type, entry_ref, user_uid, direction, amount,
        previous_balance, new_balance, reason, admin_uid, status, meta_json
      ) VALUES (
        1, 'pos_payment', $1, $2, 'debit', $3,
        $4, $5, $6, $7, 'verified', $8
      )`,
      [
        idempotencyKey,
        card.userUid,
        chargePoints,
        currentPoints,
        nextPoints,
        `POS সুপার শপ পেমেন্ট: ${orderRef}`,
        req.user?.uid || 'merchant',
        JSON.stringify({
          receiptId,
          smartCardNumber: card.smartCardNumber,
          companyUserId: card.companyUserId,
          tier: card.tier,
          merchantUid: req.user?.uid || 'merchant',
          orderReference: orderRef,
        }),
      ],
    );

    await client.query('COMMIT');

    // Audit log
    await recordAdminAuditLog({
      actorUid: req.user?.uid || 'merchant',
      actorEmail: req.user?.email,
      actorRole: 'merchant',
      eventType: 'POS_CHARGE_COMPLETED',
      resourceId: card.smartCardNumber,
      summary: `সুপার শপ POS চার্জ সম্পন্ন: ${chargePoints} পয়েন্ট (কার্ড: ${card.smartCardNumber}, রসিদ: ${receiptId})`,
      metadata: {
        receiptId,
        idempotencyKey,
        chargePoints,
        cardIdentifier,
        remainingPoints: nextPoints,
        orderReference: orderRef,
      },
      ipAddress: getClientIp(req),
    });

    res.json({
      ok: true,
      receiptId,
      chargeAmount: chargePoints,
      remainingPoints: nextPoints,
      card: {
        smartCardNumber: card.smartCardNumber,
        companyUserId: card.companyUserId,
        tier: card.tier,
      },
      timestamp: new Date().toISOString(),
      orderReference: orderRef,
    });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('POST /api/platform/treasury/pos/charge error:', err);
    res.status(500).json({ ok: false, error: 'POS পেমেন্ট প্রক্রিয়াকরণ সম্পন্ন করা যায়নি।' });
  } finally {
    client.release();
  }
});

// 5. Look up Smart Card by Identifier (Number, QR Token, or Company User ID)
treasuryRouter.get('/smart-card/lookup/:identifier', requireAuth, async (req: AuthRequest, res) => {
  try {
    const identifier = decodeURIComponent(req.params.identifier || '').trim();
    if (!identifier) {
      return res.status(400).json({ error: 'কার্ড নম্বর বা কিউআর কোড প্রদান করুন।' });
    }

    const card = await findSmartCard(identifier);
    if (!card) {
      return res.status(404).json({ error: 'স্মার্ট ফ্যামিলি কার্ড পাওয়া যায়নি।' });
    }

    // Return card without sensitive full token if requested by non-admin
    res.json({
      ok: true,
      card: {
        smartCardNumber: card.smartCardNumber,
        companyUserId: card.companyUserId,
        cardStatus: card.cardStatus,
        tier: card.tier,
        creditLimitPoints: card.creditLimitPoints,
        issuedAt: card.issuedAt,
        statusReason: card.statusReason || null,
      },
    });
  } catch (err) {
    console.error('GET /api/platform/treasury/smart-card/lookup error:', err);
    res.status(500).json({ error: 'স্মার্ট কার্ড যাচাই করা যায়নি।' });
  }
});

// 6. Update Card Status (Freeze / Block / Revoke / Reactivate)
treasuryRouter.patch('/smart-card/:identifier/status', requireAuth, requireRootOwner, requireSuperAdminMfa, async (req: AuthRequest, res) => {
  try {
    const identifier = decodeURIComponent(req.params.identifier || '').trim();
    const newStatus = req.body?.status;
    const reason = String(req.body?.reason || 'Status updated by Root Owner').trim().slice(0, 200);

    const validStatuses = ['active', 'blocked', 'frozen', 'expired'];
    if (!validStatuses.includes(newStatus)) {
      return res.status(400).json({
        ok: false,
        error: `অবৈধ স্ট্যাটাস। গ্রহণযোগ্য স্ট্যাটাস: ${validStatuses.join(', ')}`,
      });
    }

    const updated = await setSmartCardStatus(
      identifier,
      newStatus as 'active' | 'blocked' | 'frozen' | 'expired',
      reason,
      req.user?.uid || 'root_owner',
    );

    if (!updated) {
      return res.status(404).json({ ok: false, error: 'স্মার্ট কার্ড পাওয়া যায়নি।' });
    }

    await recordAdminAuditLog({
      actorUid: req.user?.uid || 'root_owner',
      actorEmail: req.user?.email,
      actorRole: 'ROOT_OWNER',
      eventType: 'SMART_CARD_STATUS_UPDATED',
      resourceId: updated.smartCardNumber,
      summary: `স্মার্ট কার্ড স্ট্যাটাস পরিবর্তিত: ${updated.smartCardNumber} -> ${newStatus} (${reason})`,
      metadata: { newStatus, reason, smartCardNumber: updated.smartCardNumber },
      ipAddress: getClientIp(req),
    });

    res.json({
      ok: true,
      message: `স্মার্ট কার্ডের স্ট্যাটাস সফলভাবে '${newStatus}'-এ আপডেট করা হয়েছে।`,
      card: updated,
    });
  } catch (err) {
    console.error('PATCH /smart-card/status error:', err);
    res.status(500).json({ ok: false, error: 'স্মার্ট কার্ড স্ট্যাটাস আপডেট করা যায়নি।' });
  }
});

// 7. Issue or Re-fetch Smart Card for User
treasuryRouter.post('/smart-card/issue', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userUid = req.user?.uid;
    if (!userUid) {
      return res.status(401).json({ error: 'লগইন করুন।' });
    }

    const [user] = await db.select().from(users).where(eq(users.uid, userUid)).limit(1);
    if (!user) {
      return res.status(404).json({ error: 'ব্যবহারকারী পাওয়া যায়নি।' });
    }

    const card = await ensureSmartCardForUser(
      user.uid,
      user.companyUserId || `PC-${user.id}`,
      req.user?.uid || 'system',
    );

    res.json({
      ok: true,
      card,
    });
  } catch (err) {
    console.error('POST /api/platform/treasury/smart-card/issue error:', err);
    res.status(500).json({ error: 'স্মার্ট কার্ড ইস্যু করা যায়নি।' });
  }
});

// 8. Inactive Accounts & Point Refund Audit (365 days inactivity policy)
treasuryRouter.get('/inactive-accounts', requireAuth, requireRootOwner, requireSuperAdminMfa, async (_req: AuthRequest, res) => {
  try {
    const allUsers = await db.select().from(users).limit(200);
    const now = Date.now();

    const inactiveList = allUsers
      .map((u) => {
        const updatedAtMs = u.updatedAt ? new Date(u.updatedAt).getTime() : now;
        const inactiveDays = Math.floor((now - updatedAtMs) / 86400000);
        const isInactive = inactiveDays >= 365;
        return {
          uid: u.uid,
          email: u.email,
          companyUserId: u.companyUserId,
          walletBalance: u.walletBalance,
          availablePoints: u.availablePoints,
          frozenPoints: u.frozenPoints,
          inactiveDays,
          status: isInactive ? 'inactive_eligible_for_refund' : 'active',
        };
      })
      .filter((x) => x.status === 'inactive_eligible_for_refund');

    res.json({
      ok: true,
      inactiveThresholdDays: 365,
      inactiveAccountsCount: inactiveList.length,
      inactiveAccounts: inactiveList,
    });
  } catch (err) {
    console.error('GET /api/platform/treasury/inactive-accounts error:', err);
    res.status(500).json({ error: 'নিষ্ক্রিয় অ্যাকাউন্ট তালিকা লোড করা যায়নি।' });
  }
});

// 9. Grade-Based 16-Digit (4x4) Card Bands Specification (Public Policy Reference, No PC Prefix)
treasuryRouter.get('/grade-cards/bands', (_req, res) => {
  res.json({
    ok: true,
    format: 'XXXX-XXXX-XXXX-XXXX (Pure 16-digit Luhn validated, strictly NO "PC" prefix)',
    divisionalMinimumPoints: DIVISIONAL_MINIMUM_POINTS,
    bands: Object.values(GRADE_CARD_BANDS),
  });
});

// 10. Validate a 16-Digit Display Card Number
treasuryRouter.post('/grade-cards/validate', requireAuth, (req: AuthRequest, res) => {
  const cardNumber = String(req.body?.cardNumber || '').trim();
  const result = validateGradeCard16(cardNumber);
  res.status(result.valid ? 200 : 400).json({
    ok: result.valid,
    ...result,
  });
});

// 11. List Grade Card Pool (Root Owner + MFA)
treasuryRouter.get('/grade-cards/pool', requireAuth, requireRootOwner, requireSuperAdminMfa, async (_req: AuthRequest, res) => {
  try {
    const poolList = await getGradeCardPool();
    res.json({
      ok: true,
      total: poolList.length,
      availableToAssign: poolList.filter((c) => c.status === 'available_to_assign').length,
      assigned: poolList.filter((c) => c.status === 'assigned').length,
      cards: poolList,
    });
  } catch (err) {
    console.error('GET /grade-cards/pool error:', err);
    res.status(500).json({ error: 'গ্রেড কার্ড পুল লোড করা যায়নি।' });
  }
});

// 12. Idempotently Seed 10 Pre-Generated Divisional Ownership Cards (Root Owner + MFA)
treasuryRouter.post('/grade-cards/seed', requireAuth, requireRootOwner, requireSuperAdminMfa, async (req: AuthRequest, res) => {
  try {
    const seeded = await seedDivisionalCardPool(req.user?.uid || 'root_owner');
    await recordAdminAuditLog({
      actorUid: req.user?.uid || 'root_owner',
      actorEmail: req.user?.email,
      actorRole: 'ROOT_OWNER',
      eventType: 'DIVISIONAL_CARD_POOL_SEEDED',
      resourceId: 'sys.grade_card_pool',
      summary: `বিভাগীয় মালিকানা কার্ড পুল সিড: ${seeded.seededCount} টি নতুন, মোট ${seeded.divisionalCards.length} টি কার্ড।`,
      metadata: { seededCount: seeded.seededCount, totalPool: seeded.totalPoolCount },
      ipAddress: getClientIp(req),
    });
    res.json({
      ok: true,
      ...seeded,
    });
  } catch (err) {
    console.error('POST /grade-cards/seed error:', err);
    res.status(500).json({ error: 'বিভাগীয় কার্ড পুল সিডিং ব্যর্থ হয়েছে।' });
  }
});

// 13. Server-Side RBAC Assignment of Pre-Generated Divisional Card (Never Client Self-Selected)
treasuryRouter.post('/grade-cards/assign', requireAuth, requireRootOwner, requireSuperAdminMfa, async (req: AuthRequest, res) => {
  const cardNumber = String(req.body?.cardNumber || '').trim();
  const targetUid = String(req.body?.targetUid || '').trim();
  const divisionName = String(req.body?.divisionName || '').trim().slice(0, 60);

  if (!cardNumber || !targetUid) {
    return res.status(400).json({ ok: false, error: '১৬-ডিজিট কার্ড নম্বর এবং টার্গেট ইউজার UID প্রদান করুন।' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const uRes = await client.query(
      `SELECT id, uid, email, hierarchy_tier, geo_scope_json, available_points FROM users WHERE uid = $1 FOR UPDATE`,
      [targetUid],
    );
    if (uRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ ok: false, error: 'টার্গেট ইউজার ডাটাবেসে পাওয়া যায়নি।' });
    }

    const assignResult = await assignDivisionalCardFromPool({
      cardNumber16: cardNumber,
      targetUid,
      actorUid: req.user?.uid || 'root_owner',
    });
    if (!assignResult.ok) {
      await client.query('ROLLBACK');
      return res.status(assignResult.status).json(assignResult);
    }

    const userRow = uRes.rows[0];
    const currentGeo = (userRow.geo_scope_json || {}) as Record<string, unknown>;
    const nextGeo = divisionName ? { ...currentGeo, division: divisionName } : currentGeo;

    await client.query(
      `UPDATE users SET hierarchy_tier = $1, role = 'vendor', geo_scope_json = $2, updated_at = NOW() WHERE uid = $3`,
      [assignResult.card.grade, JSON.stringify(nextGeo), targetUid],
    );

    await client.query('COMMIT');

    await recordAdminAuditLog({
      actorUid: req.user?.uid || 'root_owner',
      actorEmail: req.user?.email,
      actorRole: 'ROOT_OWNER',
      eventType: 'GRADE_CARD_ASSIGNED',
      resourceId: assignResult.card.displayCard4x4,
      summary: `বিভাগীয় ১৬-ডিজিট কার্ড ${assignResult.card.displayCard4x4} ইউজার ${targetUid}-কে অ্যাসাইন করা হয়েছে।`,
      metadata: {
        targetUid,
        grade: assignResult.card.grade,
        divisionName,
        minRequiredPoints: assignResult.card.minRequiredPoints,
      },
      ipAddress: getClientIp(req),
    });

    res.json({
      ok: true,
      message: `কার্ড ${assignResult.card.displayCard4x4} সফলভাবে অনুমোদিত হয়েছে এবং ইউজারের গ্রেড '${assignResult.card.grade}'-এ বাইন্ড হয়েছে।`,
      card: assignResult.card,
    });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('POST /grade-cards/assign error:', err);
    res.status(500).json({ ok: false, error: 'কার্ড অ্যাসাইনমেন্ট সম্পন্ন করা যায়নি।' });
  } finally {
    client.release();
  }
});

// 14. Treasury-Backed Mint / Adjustment Ledger Entry (Mandatory Source Proof + Idempotency-Key + FOR UPDATE)
treasuryRouter.post('/mint-adjustment', requireAuth, requireRootOwner, requireSuperAdminMfa, async (req: AuthRequest, res) => {
  const freezeState = await getEmergencyFreezeState();
  if (freezeState.active) {
    return res.status(403).json({
      ok: false,
      code: 'EMERGENCY_FINANCIAL_FREEZE_ACTIVE',
      error: `জরুরি আর্থিক ফ্রিজ চালু থাকায় ট্রেজারি Mint/Adjustment সাময়িকভাবে বন্ধ রয়েছে। (${freezeState.reason})`,
    });
  }
  const idempotencyKey = String(req.headers['idempotency-key'] || '').trim();
  if (!idempotencyKey) {
    return res.status(400).json({
      ok: false,
      code: 'MISSING_IDEMPOTENCY_KEY',
      error: 'ট্রেজারি Mint/Adjustment-এর জন্য Idempotency-Key হেডার বাধ্যতামূলক।',
    });
  }

  const proofCheck = validateSourceProof(req.body as Record<string, unknown>);
  if (!proofCheck.valid || !proofCheck.proof) {
    return res.status(400).json({
      ok: false,
      code: 'MISSING_SOURCE_PROOF',
      missingFields: proofCheck.missingFields,
      error: proofCheck.error || 'বাধ্যতামূলক সোর্স প্রুফ (Source Proof) ছাড়া কোনো পয়েন্ট জমা করা যাবে না।',
    });
  }
  const sourceProof = proofCheck.proof;

  const targetUid = String(req.body?.targetUid || '').trim();
  const rawInputPoints = Number(req.body?.points ?? req.body?.deltaPoints);
  const direction =
    req.body?.direction === 'debit' || (Number.isFinite(rawInputPoints) && rawInputPoints < 0)
      ? 'debit'
      : 'credit';
  const rawPoints = Math.round(Math.abs(rawInputPoints || 0));
  const reason = String(req.body?.reason || sourceProof.note || '').trim().slice(0, 300);

  if (!targetUid || rawPoints <= 0 || reason.length < 4) {
    return res.status(400).json({
      ok: false,
      error: 'সঠিক টার্গেট ইউজার, পয়েন্টের পরিমাণ (>0) এবং সুস্পষ্ট নোট/কারণ উল্লেখ করুন।',
    });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const existingLedger = await client.query(
      `SELECT id, entry_ref, user_uid, direction, amount, new_balance, created_at FROM financial_ledgers WHERE entry_ref = $1 LIMIT 1`,
      [idempotencyKey],
    );

    if (existingLedger.rows.length > 0) {
      await client.query('ROLLBACK');
      const row = existingLedger.rows[0];
      return res.json({
        ok: true,
        idempotentReplay: true,
        entryRef: row.entry_ref,
        targetUid: row.user_uid,
        direction: row.direction,
        amount: Number(row.amount),
        newAvailablePoints: Number(row.new_balance),
      });
    }

    const userRes = await client.query(
      `SELECT id, uid, email, company_user_id, available_points FROM users WHERE uid = $1 FOR UPDATE`,
      [targetUid],
    );

    if (userRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ ok: false, error: 'টার্গেট ইউজার পাওয়া যায়নি।' });
    }

    const targetUser = userRes.rows[0];
    const prevPoints = Number(targetUser.available_points) || 0;
    const actorUid = req.user?.uid || 'root_owner';
    let nextPoints = prevPoints;
    let treasuryRemaining = await getTreasuryBalance();

    if (direction === 'credit') {
      const debitRes = await debitCompanyTreasury(rawPoints, actorUid);
      if (!debitRes.ok) {
        await client.query('ROLLBACK');
        return res.status(400).json({
          ok: false,
          code: 'INSUFFICIENT_TREASURY_RESERVE',
          error: 'সেন্ট্রাল ট্রেজারি ভল্টে পর্যাপ্ত রিজার্ভ নেই।',
          treasuryRemaining: debitRes.remaining,
        });
      }
      treasuryRemaining = debitRes.remaining;
      nextPoints = prevPoints + rawPoints;
    } else {
      if (prevPoints < rawPoints) {
        await client.query('ROLLBACK');
        return res.status(409).json({
          ok: false,
          code: 'INSUFFICIENT_BALANCE',
          error: 'অ্যাডজাস্টমেন্ট ডেবিট করার মতো পর্যাপ্ত পয়েন্ট ইউজারের অ্যাকাউন্টে নেই।',
        });
      }
      treasuryRemaining = await creditCompanyTreasury(rawPoints, actorUid);
      nextPoints = prevPoints - rawPoints;
    }

    await client.query(
      `UPDATE users SET available_points = $1, earned_points = CASE WHEN $2 = 'credit' THEN earned_points + $3 ELSE earned_points END, updated_at = NOW() WHERE uid = $4`,
      [nextPoints, direction, rawPoints, targetUid],
    );

    await client.query(
      `INSERT INTO financial_ledgers (
        tenant_id, ledger_type, entry_ref, user_uid, direction, amount,
        previous_balance, new_balance, payment_gateway_ref, reason, admin_uid, status, meta_json
      ) VALUES (
        1, 'point_treasury', $1, $2, $3, $4,
        $5, $6, $7, $8, $9, 'verified', $10
      )`,
      [
        idempotencyKey,
        targetUid,
        direction,
        rawPoints,
        prevPoints,
        nextPoints,
        sourceProof.referenceNo,
        `${sourceProof.sourceType} | ${sourceProof.businessUnit}: ${reason}`,
        actorUid,
        JSON.stringify({
          currency: 'BDT',
          idempotencyKey,
          companyUserId: targetUser.company_user_id,
          treasuryRemaining,
          adjustmentType: direction === 'credit' ? 'TREASURY_MINT' : 'TREASURY_CLAWBACK',
          sourceProof,
          pairedEntryRef: `${idempotencyKey}-COUNTER`,
        }),
      ],
    );

    const counterDir = direction === 'credit' ? 'debit' : 'credit';
    const prevTreasury = direction === 'credit' ? treasuryRemaining + rawPoints : Math.max(0, treasuryRemaining - rawPoints);
    await client.query(
      `INSERT INTO financial_ledgers (
        tenant_id, ledger_type, entry_ref, user_uid, direction, amount,
        previous_balance, new_balance, payment_gateway_ref, reason, admin_uid, status, meta_json
      ) VALUES (
        1, 'point_treasury_clearing', $1, 'company_treasury', $2, $3,
        $4, $5, $6, $7, $8, 'verified', $9
      )`,
      [
        `${idempotencyKey}-COUNTER`,
        counterDir,
        rawPoints,
        prevTreasury,
        treasuryRemaining,
        sourceProof.referenceNo,
        `Treasury Vault counter-entry (${sourceProof.sourceType} | ${sourceProof.businessUnit}): ${reason}`,
        actorUid,
        JSON.stringify({
          currency: 'BDT',
          idempotencyKey,
          companyUserId: targetUser.company_user_id,
          treasuryRemaining,
          pairedEntryRef: idempotencyKey,
        }),
      ],
    );

    await client.query('COMMIT');

    await recordAdminAuditLog({
      actorUid,
      actorEmail: req.user?.email,
      actorRole: 'ROOT_OWNER',
      eventType: direction === 'credit' ? 'TREASURY_MINT_ISSUED' : 'TREASURY_CLAWBACK_ADJUSTED',
      resourceId: targetUid,
      summary: `ট্রেজারি ${direction === 'credit' ? 'Mint' : 'Adjustment'}: ${rawPoints} পয়েন্ট (খাত: ${sourceProof.sourceType}, ফান্ড: ${sourceProof.businessUnit}, রেফ: ${sourceProof.referenceNo})`,
      metadata: {
        idempotencyKey,
        direction,
        rawPoints,
        prevPoints,
        nextPoints,
        treasuryRemaining,
        sourceProof,
      },
      ipAddress: getClientIp(req),
    });

    // Check Low-Balance Replenishment Threshold (Never auto-mints!)
    const alertEval = await evaluateAndTriggerReplenishmentAlert(
      treasuryRemaining,
      'sys.company_treasury',
      'Company Central Treasury Vault',
      actorUid,
    );
    if (alertEval.triggered && alertEval.alert) {
      await recordAdminAuditLog({
        actorUid: 'system',
        actorRole: 'SYSTEM_GUARD',
        eventType: 'REPLENISHMENT_ALERT',
        resourceId: alertEval.alert.id,
        summary: `সেন্ট্রাল ট্রেজারি ভল্ট লো-ব্যালেন্স অ্যালার্ট: বর্তমান ব্যালেন্স ${treasuryRemaining} (< ${alertEval.thresholdPoints}) — ROOT_OWNER প্রুফসহ অনুমোদন প্রয়োজন।`,
        metadata: { alert: alertEval.alert },
      });
    }

    res.status(201).json({
      ok: true,
      entryRef: idempotencyKey,
      targetUid,
      direction,
      amount: rawPoints,
      previousPoints: prevPoints,
      newAvailablePoints: nextPoints,
      treasuryBalance: treasuryRemaining,
      sourceProof,
      replenishmentAlert: alertEval.alert,
    });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('POST /api/platform/treasury/mint-adjustment error:', err);
    res.status(500).json({ ok: false, error: 'ট্রেজারি Mint/Adjustment সম্পন্ন করা যায়নি।' });
  } finally {
    client.release();
  }
});

// 15. Unified Periodic Income & Reserve Rollup (Shared Handler for /income-summary & /period-rollups)
async function handleGetPeriodicRollups(req: AuthRequest, res: express.Response) {
  try {
    const useCachedOnly = String(req.query?.cached || '') === '1';
    const snapshot = await getUnifiedPeriodicRollups(useCachedOnly);
    res.json(snapshot);
  } catch (err) {
    console.error('GET periodic rollup error:', err);
    res.status(500).json({ ok: false, error: 'পিরিয়ডিক ইনকাম ও রিজার্ভ রিপোর্ট তৈরি করা যায়নি।' });
  }
}

treasuryRouter.get('/income-summary', requireAuth, requireRootOwner, requireSuperAdminMfa, handleGetPeriodicRollups);
treasuryRouter.get('/period-rollups', requireAuth, requireRootOwner, requireSuperAdminMfa, handleGetPeriodicRollups);

// 16. Low-Balance Replenishment Alerts & Capped Reserve-Pool Refill (No Unbacked Auto-Minting)
treasuryRouter.get('/replenishment', requireAuth, requireRootOwner, requireSuperAdminMfa, async (req: AuthRequest, res) => {
  try {
    const treasury = await ensureCompanyTreasury();
    const evalRes = await evaluateAndTriggerReplenishmentAlert(
      treasury.balancePoints,
      'sys.company_treasury',
      treasury.accountName,
      req.user?.uid || 'system',
    );
    if (evalRes.triggered && evalRes.alert) {
      await recordAdminAuditLog({
        actorUid: 'system',
        actorRole: 'SYSTEM_GUARD',
        eventType: 'REPLENISHMENT_ALERT',
        resourceId: evalRes.alert.id,
        summary: `সেন্ট্রাল ট্রেজারি লো-ব্যালেন্স অ্যালার্ট (${treasury.balancePoints} < ${evalRes.thresholdPoints}) — বাস্তব প্রুফসহ ROOT_OWNER অনুমোদন প্রয়োজন।`,
        metadata: { alert: evalRes.alert },
      });
    }
    const state = await getReplenishmentState();
    res.json({
      ok: true,
      treasuryBalancePoints: treasury.balancePoints,
      thresholdPoints: state.thresholdPoints,
      maxRefillCapPoints: state.maxRefillCapPoints,
      approvedReservePoolPoints: state.approvedReservePoolPoints,
      autoMintAllowed: false,
      pendingRefillRequests: state.alerts.filter((a) => a.status === 'pending_refill_request'),
      history: state.alerts,
    });
  } catch (err) {
    console.error('GET /api/platform/treasury/replenishment error:', err);
    res.status(500).json({ ok: false, error: 'রিফিল ও অ্যালার্ট তথ্য লোড করা যায়নি।' });
  }
});

treasuryRouter.patch('/replenishment/config', requireAuth, requireRootOwner, requireSuperAdminMfa, async (req: AuthRequest, res) => {
  try {
    const rawThreshold = req.body?.thresholdPoints !== undefined ? Number(req.body.thresholdPoints) : undefined;
    const rawCap = req.body?.maxRefillCapPoints !== undefined ? Number(req.body.maxRefillCapPoints) : undefined;
    const rawReservePool =
      req.body?.approvedReservePoolPoints !== undefined ? Number(req.body.approvedReservePoolPoints) : undefined;

    if (rawThreshold !== undefined && (!Number.isFinite(rawThreshold) || rawThreshold < 1000)) {
      return res.status(400).json({ ok: false, error: 'থ্রেশহোল্ড অবশ্যই ন্যূনতম ১,০০০ পয়েন্ট হতে হবে।' });
    }
    if (rawCap !== undefined && (!Number.isFinite(rawCap) || rawCap < 1000)) {
      return res.status(400).json({ ok: false, error: 'রিফিল ক্যাপ অবশ্যই ন্যূনতম ১,০০০ পয়েন্ট হতে হবে।' });
    }
    if (rawReservePool !== undefined && (!Number.isFinite(rawReservePool) || rawReservePool < 0)) {
      return res.status(400).json({ ok: false, error: 'অনুমোদিত রিজার্ভ পুল ঋণাত্মক হতে পারবে না।' });
    }

    const updated = await updateReplenishmentConfig(
      {
        thresholdPoints: rawThreshold,
        maxRefillCapPoints: rawCap,
        approvedReservePoolPoints: rawReservePool,
      },
      req.user?.uid || 'root_owner',
    );
    const treasury = await ensureCompanyTreasury();
    const evalRes = await evaluateAndTriggerReplenishmentAlert(
      treasury.balancePoints,
      'sys.company_treasury',
      treasury.accountName,
      req.user?.uid || 'root_owner',
    );
    if (evalRes.triggered && evalRes.alert) {
      await recordAdminAuditLog({
        actorUid: 'system',
        actorRole: 'SYSTEM_GUARD',
        eventType: 'REPLENISHMENT_ALERT',
        resourceId: evalRes.alert.id,
        summary: `নতুন থ্রেশহোল্ড (${updated.thresholdPoints}) অনুযায়ী ট্রেজারি লো-ব্যালেন্স অ্যালার্ট সক্রিয়।`,
        metadata: { alert: evalRes.alert },
      });
    }
    res.json({
      ok: true,
      thresholdPoints: updated.thresholdPoints,
      maxRefillCapPoints: updated.maxRefillCapPoints,
      approvedReservePoolPoints: updated.approvedReservePoolPoints,
      autoMintAllowed: false,
      alertTriggered: evalRes.triggered,
      activeAlert: evalRes.alert,
    });
  } catch (err) {
    console.error('PATCH /replenishment/config error:', err);
    res.status(500).json({ ok: false, error: 'রিফিল কনফিগারেশন আপডেট করা যায়নি।' });
  }
});

treasuryRouter.post('/replenishment/:id/approve', requireAuth, requireRootOwner, requireSuperAdminMfa, async (req: AuthRequest, res) => {
  const idempotencyKey = String(req.headers['idempotency-key'] || '').trim();
  if (!idempotencyKey) {
    return res.status(400).json({
      ok: false,
      code: 'MISSING_IDEMPOTENCY_KEY',
      error: 'ট্রেজারি রিফিল অনুমোদনের জন্য Idempotency-Key আবশ্যক।',
    });
  }

  const proofCheck = validateSourceProof(req.body as Record<string, unknown>);
  if (!proofCheck.valid || !proofCheck.proof) {
    return res.status(400).json({
      ok: false,
      code: 'MISSING_SOURCE_PROOF',
      missingFields: proofCheck.missingFields,
      error: proofCheck.error,
    });
  }

  const refillPoints = Math.round(Number(req.body?.points) || 0);
  if (refillPoints <= 0) {
    return res.status(400).json({ ok: false, error: 'রিফিল পয়েন্টের পরিমাণ (ধনাত্মক) প্রদান করুন।' });
  }

  const requestId = decodeURIComponent(req.params.id || '').trim();
  const state = await getReplenishmentState();
  const targetReq = state.alerts.find((a) => a.id === requestId && a.status === 'pending_refill_request');
  if (!targetReq) {
    return res.status(404).json({ ok: false, error: 'বকেয়া রিফিল অনুরোধ পাওয়া যায়নি বা ইতিমধ্যেই নিষ্পত্তি হয়েছে।' });
  }

  if (refillPoints > state.maxRefillCapPoints) {
    return res.status(400).json({
      ok: false,
      code: 'EXCEEDS_REFILL_CAP',
      maxRefillCapPoints: state.maxRefillCapPoints,
      error: `অনুমোদিত রিফিল ক্যাপ (${state.maxRefillCapPoints} পয়েন্ট)-এর বেশি একবারে রিফিল করা যাবে না।`,
    });
  }

  if (refillPoints > state.approvedReservePoolPoints) {
    return res.status(400).json({
      ok: false,
      code: 'INSUFFICIENT_APPROVED_RESERVE_POOL',
      approvedReservePoolPoints: state.approvedReservePoolPoints,
      error: `অনুমোদিত রিজার্ভ পুলে পর্যাপ্ত ব্যাকিং নেই (উপলব্ধ: ${state.approvedReservePoolPoints} পয়েন্ট)।`,
    });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Lock treasury & replenishment state rows via FOR UPDATE
    await client.query(
      `SELECT content_key FROM dynamic_content_items WHERE content_key IN ('sys.company_treasury', 'sys.treasury_replenishment') FOR UPDATE`,
    );

    const existing = await client.query(`SELECT id, entry_ref FROM financial_ledgers WHERE entry_ref = $1 LIMIT 1`, [idempotencyKey]);
    if (existing.rows.length > 0) {
      await client.query('ROLLBACK');
      return res.json({ ok: true, idempotentReplay: true, entryRef: idempotencyKey });
    }

    const prevTreasury = await getTreasuryBalance();
    const actorUid = req.user?.uid || 'root_owner';
    const nextTreasury = await creditCompanyTreasury(refillPoints, actorUid);

    await client.query(
      `INSERT INTO financial_ledgers (
        tenant_id, ledger_type, entry_ref, user_uid, direction, amount,
        previous_balance, new_balance, payment_gateway_ref, reason, admin_uid, status, meta_json
      ) VALUES (
        1, 'point_treasury', $1, 'company_treasury', 'credit', $2,
        $3, $4, $5, $6, $7, 'verified', $8
      )`,
      [
        idempotencyKey,
        refillPoints,
        prevTreasury,
        nextTreasury,
        proofCheck.proof.referenceNo,
        `Capped Reserve Refill (${requestId}): ${proofCheck.proof.sourceType} — ${proofCheck.proof.note}`,
        actorUid,
        JSON.stringify({
          requestId,
          maxRefillCapPoints: state.maxRefillCapPoints,
          previousReservePoolPoints: state.approvedReservePoolPoints,
          remainingReservePoolPoints: state.approvedReservePoolPoints - refillPoints,
          sourceProof: proofCheck.proof,
        }),
      ],
    );
    await client.query('COMMIT');

    const resolvedRes = await markRefillRequestResolved(
      requestId,
      'approved',
      actorUid,
      idempotencyKey,
      proofCheck.proof,
      refillPoints,
    );
    await recordAdminAuditLog({
      actorUid,
      actorEmail: req.user?.email,
      actorRole: 'ROOT_OWNER',
      eventType: 'TREASURY_CAPPED_REFILL_APPROVED',
      resourceId: requestId,
      summary: `অনুমোদিত রিজার্ভ পুল থেকে ক্যাপড রিফিল (${requestId}): +${refillPoints} পয়েন্ট (খাত: ${proofCheck.proof.sourceType}, রেফ: ${proofCheck.proof.referenceNo})`,
      metadata: {
        idempotencyKey,
        refillPoints,
        prevTreasury,
        nextTreasury,
        maxRefillCapPoints: state.maxRefillCapPoints,
        remainingReservePoolPoints: resolvedRes.state.approvedReservePoolPoints,
        sourceProof: proofCheck.proof,
      },
      ipAddress: getClientIp(req),
    });

    res.status(201).json({
      ok: true,
      request: resolvedRes.updated,
      treasuryBalancePoints: nextTreasury,
      approvedReservePoolPoints: resolvedRes.state.approvedReservePoolPoints,
      maxRefillCapPoints: resolvedRes.state.maxRefillCapPoints,
      entryRef: idempotencyKey,
    });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('POST /replenishment/:id/approve error:', err);
    res.status(500).json({ ok: false, error: 'রিফিল অনুমোদন সম্পন্ন করা যায়নি।' });
  } finally {
    client.release();
  }
});
