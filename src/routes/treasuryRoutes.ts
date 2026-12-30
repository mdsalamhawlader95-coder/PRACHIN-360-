import express from 'express';
import { desc, eq, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { companyTreasuryAccounts, smartFamilyCards, biometricCredentials } from '../db/platformSchema.ts';
import { users } from '../db/schema.ts';
import { ensureCompanyTreasury, getTreasuryBalance, debitTreasuryPoints, creditTreasuryPoints, ensureSmartCardForUser } from '../lib/treasuryService.ts';
import { requireAuth, requireRootOwner, type AuthRequest } from '../middleware/auth.ts';
import { recordAdminAuditLog } from '../lib/adminRbac.ts';

export const treasuryRouter = express.Router();

function getClientIp(req: express.Request): string {
  return String(req.headers['x-forwarded-for'] || req.ip || '').split(',')[0].trim().slice(0, 64);
}

// 1. Get Treasury Account Status & Balance (Root Owner only + PIN verification header or query)
treasuryRouter.get('/vault', requireAuth, requireRootOwner, async (req: AuthRequest, res) => {
  try {
    const treasury = await ensureCompanyTreasury();
    const [cardCount] = await db.select({ c: sql<number>`count(*)::int` }).from(smartFamilyCards);
    const [userCount] = await db.select({ c: sql<number>`count(*)::int` }).from(users);

    res.json({
      ok: true,
      vault: {
        accountName: treasury.accountName,
        balancePoints: treasury.balancePoints,
        initialReservePoints: 200000000,
        status: 'active',
      },
      stats: {
        registeredUsers: userCount?.c ?? 0,
        activeSmartCards: cardCount?.c ?? 0,
      },
    });
  } catch (err) {
    console.error('GET /api/platform/treasury/vault error:', err);
    res.status(500).json({ error: 'ট্রেজারি ভল্ট তথ্য লোড করা যায়নি।' });
  }
});

// 2. Inactive Accounts & Point Refund Audit (365 days inactivity policy)
treasuryRouter.get('/inactive-accounts', requireAuth, requireRootOwner, async (req: AuthRequest, res) => {
  try {
    const allUsers = await db.select().from(users).limit(200);
    const now = Date.now();
    const oneYearMs = 365 * 86400000;

    const inactiveList = allUsers.map((u) => {
      const updatedAtMs = u.updatedAt ? new Date(u.updatedAt).getTime() : now;
      const inactiveDays = Math.floor((now - updatedAtMs) / 86400000);
      const isInactive = inactiveDays >= 365;
      return {
        uid: u.uid,
        email: u.email,
        companyUserId: u.companyUserId,
        walletBalance: u.walletBalance,
        inactiveDays,
        status: isInactive ? 'inactive_eligible_for_refund' : 'active',
      };
    }).filter((x) => x.status === 'inactive_eligible_for_refund');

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

// 3. Smart Family Card Lookup & Registration
treasuryRouter.get('/smart-card/:companyUserId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const companyUserId = decodeURIComponent(req.params.companyUserId || '').trim();
    if (!companyUserId) {
      return res.status(400).json({ error: 'সঠিক ইউজার আইডি দিন।' });
    }

    const [card] = await db
      .select()
      .from(smartFamilyCards)
      .where(eq(smartFamilyCards.companyUserId, companyUserId))
      .limit(1);

    if (!card) {
      return res.status(404).json({ error: 'স্মার্ট ফ্যামিলি কার্ড পাওয়া যায়নি।' });
    }

    res.json({ ok: true, card });
  } catch (err) {
    console.error('GET /api/platform/treasury/smart-card error:', err);
    res.status(500).json({ error: 'স্মার্ট কার্ড যাচাই করা যায়নি।' });
  }
});
