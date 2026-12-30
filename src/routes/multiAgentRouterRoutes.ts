import express from 'express';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { vendors } from '../db/schema.ts';
import { evaluateVendorAccess, getVendorControl } from '../lib/kvStore.ts';
import {
  MASTER_ROUTER_AGENTS,
  hasPrivilegedRequest,
  runIsolatedVendorAssistant,
  runMasterRouter,
} from '../lib/multiAgentRouter.ts';
import { logPlatformAudit } from '../lib/saas/tenantContext.ts';
import {
  isSuperAdminUser,
  requireAuth,
  requireSuperAdmin,
  type AuthRequest,
} from '../middleware/auth.ts';

export const multiAgentRouter = express.Router();

// List registered agents strictly scoped by caller role
multiAgentRouter.get('/agents', requireAuth, async (req: AuthRequest, res) => {
  const isAdmin = isSuperAdminUser(req.user);
  res.json({
    routerName: 'প্রাচীন অমনিকেয়ার এআই (Multi-Agent Router)',
    role: isAdmin ? 'super_admin' : 'vendor',
    agents: isAdmin
      ? MASTER_ROUTER_AGENTS
      : MASTER_ROUTER_AGENTS.filter((a) => a.scope === 'vendor'),
  });
});

// Super Admin Master Key Router — can route across all agents or target a specific vendor
multiAgentRouter.post('/master-route', requireAuth, requireSuperAdmin, async (req: AuthRequest, res) => {
  try {
    const instruction = String(req.body?.instruction || req.body?.message || '').trim().slice(0, 500);
    if (!instruction) {
      res.status(400).json({ error: 'নির্দেশনা লিখুন।' });
      return;
    }
    const vendorId = req.body?.vendorId ? Number(req.body.vendorId) : null;
    const category = typeof req.body?.category === 'string' ? req.body.category.trim().slice(0, 80) : undefined;
    const result = await runMasterRouter({
      instruction,
      vendorId: vendorId && Number.isInteger(vendorId) ? vendorId : null,
      category,
    });

    await logPlatformAudit({
      actorUid: req.user!.uid,
      actorRole: 'super_admin',
      eventType: 'multi_agent.master_route',
      resourceType: 'router',
      resourceId: result.traceId,
      summary: `Master Router -> ${result.routedAgent} (${result.targetScope})`,
      metadata: { intent: result.intent, routedAgent: result.routedAgent, targetScope: result.targetScope },
    }).catch(() => {});

    res.json(result);
  } catch (err) {
    console.error('master-route error:', err);
    res.status(500).json({ error: 'Master Router নির্দেশনা প্রসেস করা যায়নি।' });
  }
});

// Strictly Tenant-Isolated Vendor AI Assistant
multiAgentRouter.post('/vendor-assistant', requireAuth, async (req: AuthRequest, res) => {
  try {
    const vendorId = Number(req.body?.vendorId);
    const message = String(req.body?.message || '').trim().slice(0, 400);
    if (!Number.isInteger(vendorId) || vendorId <= 0) {
      res.status(400).json({ error: 'সঠিক ভেন্ডর আইডি দিন।' });
      return;
    }
    if (!message) {
      res.status(400).json({ error: 'আপনার প্রশ্ন লিখুন।' });
      return;
    }

    const isAdmin = isSuperAdminUser(req.user);
    const [vendor] = await db.select().from(vendors).where(eq(vendors.id, vendorId)).limit(1);
    if (!vendor) {
      res.status(404).json({ error: 'ভেন্ডর শপ পাওয়া যায়নি।' });
      return;
    }

    // Hard cross-tenant isolation guard
    if (!isAdmin && vendor.ownerUid !== req.user!.uid) {
      res.status(403).json({
        error: 'অন্য ভেন্ডরের ডেটা বা অ্যাসিস্ট্যান্টে প্রবেশের অনুমতি নেই।',
        code: 'CROSS_TENANT_DENIED',
      });
      return;
    }

    // Guard against vendor attempting privileged/cross-tenant instructions
    if (!isAdmin && hasPrivilegedRequest(message)) {
      res.status(403).json({
        error: 'এই অনুরোধটি শুধুমাত্র সুপার অ্যাডমিন মাস্টার কী-এর মাধ্যমে অনুমোদিত।',
        code: 'MASTER_KEY_REQUIRED',
      });
      return;
    }

    const access = evaluateVendorAccess(await getVendorControl(vendor.id));
    if (!isAdmin && access.locked) {
      res.status(403).json({
        error: 'কোম্পানির সাথে যোগাযোগ করুন',
        code: access.isPendingApproval
          ? 'VENDOR_PENDING_APPROVAL'
          : access.autoExpired
            ? 'VENDOR_EXPIRED'
            : 'VENDOR_LOCKED',
        message: access.lockReason,
      });
      return;
    }

    const result = await runIsolatedVendorAssistant({
      vendor: {
        id: vendor.id,
        slug: vendor.slug,
        shopNameBn: vendor.shopNameBn,
        category: vendor.category,
        phone: vendor.phone,
        address: vendor.address,
      },
      message,
    });
    res.json(result);
  } catch (err) {
    console.error('vendor-assistant error:', err);
    res.status(500).json({ error: 'ভেন্ডর এআই অ্যাসিস্ট্যান্ট উত্তর দিতে পারেনি।' });
  }
});
