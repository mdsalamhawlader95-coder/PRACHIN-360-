import express from 'express';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { orders } from '../db/schema.ts';
import {
  getPaymentGatewayStatuses,
  initiatePayment,
  normalizeGatewayId,
  verifyWebhookSignature,
} from '../lib/paymentGateway.ts';
import { getCourierConfigStatuses } from '../lib/courierAdapters.ts';
import { getNotificationStatus } from '../lib/orderNotifications.ts';
import { isSuperAdminUser, optionalAuth, type AuthRequest } from '../middleware/auth.ts';

export const paymentRouter = express.Router();

function getActorUid(req: AuthRequest, bodyGuestId?: unknown): string | null {
  if (req.user?.uid) return req.user.uid;
  const headerGuest = req.headers['x-guest-id'];
  const raw = typeof headerGuest === 'string' && headerGuest ? headerGuest : String(bodyGuestId || '');
  const sanitized = raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
  return sanitized ? `guest_${sanitized}` : null;
}

// Public safe status of gateways (never exposes secrets)
paymentRouter.get('/providers', (_req, res) => {
  res.json({
    gateways: getPaymentGatewayStatuses().map(({ gateway, label, mode, configured }) => ({
      gateway,
      label,
      mode,
      configured,
    })),
  });
});

// Admin-only full integration health (shows missing env var names only, never secret values)
paymentRouter.get('/admin/integration-status', optionalAuth, (req: AuthRequest, res) => {
  if (!req.user || !isSuperAdminUser(req.user)) {
    res.status(403).json({ error: 'এই তথ্য কেবল আমার বাজার কন্ট্রোল (Super Admin)-এর জন্য সংরক্ষিত।' });
    return;
  }
  res.json({
    payments: getPaymentGatewayStatuses(),
    couriers: getCourierConfigStatuses(),
    notifications: getNotificationStatus(),
  });
});

// Initiate payment for an existing order owned by caller (or admin)
paymentRouter.post('/init', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const orderCode = String(req.body?.orderCode || '').trim().slice(0, 40);
    if (!orderCode) {
      res.status(400).json({ error: 'orderCode আবশ্যক।' });
      return;
    }

    const [ord] = await db.select().from(orders).where(eq(orders.orderCode, orderCode)).limit(1);
    if (!ord) {
      res.status(404).json({ error: 'অর্ডার পাওয়া যায়নি।' });
      return;
    }

    const actorUid = getActorUid(req, req.body?.guestId);
    if (!isSuperAdminUser(req.user) && (!actorUid || ord.userUid !== actorUid)) {
      res.status(403).json({ error: 'এই অর্ডারের পেমেন্ট শুরু করার অনুমতি নেই।' });
      return;
    }

    const gateway = normalizeGatewayId(req.body?.gateway || ord.paymentMethod);
    const appBase = (process.env.APP_URL || `${req.protocol}://${req.get('host')}`).replace(/\/+$/, '');
    const result = await initiatePayment({
      orderCode: ord.orderCode,
      amount: ord.totalPrice,
      gateway,
      customerName: ord.customerName,
      customerPhone: ord.customerPhone,
      callbackUrl: `${appBase}/api/payments/callback`,
    });

    res.status(result.ok ? 200 : 502).json(result);
  } catch (err) {
    console.error('payment init error:', err);
    res.status(500).json({ error: 'পেমেন্ট প্রক্রিয়া শুরু করা যায়নি।' });
  }
});

// Callback endpoint (validates server-side; never trusts client query string alone for live confirmation)
async function handleCallback(req: express.Request, res: express.Response) {
  const orderCode = String(req.query?.order || req.body?.tran_id || req.body?.orderCode || '').trim();
  const state = String(req.query?.state || req.body?.status || '').toLowerCase();
  if (!orderCode) {
    res.status(400).json({ ok: false, error: 'Missing order reference.' });
    return;
  }

  // Only webhook with valid HMAC secret may auto-mark an order Confirmed.
  // Redirect callbacks stay Pending Payment until server-to-server validation or admin verification.
  if (state === 'fail' || state === 'cancel') {
    res.json({
      ok: false,
      orderCode,
      status: 'Pending Payment',
      message: 'পেমেন্ট সম্পন্ন হয়নি। অর্ডারটি Pending Payment অবস্থায় রয়েছে।',
    });
    return;
  }

  res.json({
    ok: true,
    orderCode,
    status: 'Pending Payment',
    message: 'পেমেন্ট কলব্যাক গৃহীত হয়েছে। গেটওয়ে ওয়েবহুক বা অ্যাডমিন যাচাইয়ের পর অর্ডার Confirmed হবে।',
  });
}

paymentRouter.get('/callback', handleCallback);
paymentRouter.post('/callback', handleCallback);

// Verified Webhook endpoint: confirms order ONLY when HMAC signature matches PAYMENT_WEBHOOK_SECRET
paymentRouter.post('/webhook', async (req, res) => {
  try {
    const rawBody = JSON.stringify(req.body || {});
    const signature = req.headers['x-webhook-signature'] as string | undefined;

    if (!verifyWebhookSignature(rawBody, signature)) {
      res.status(401).json({ ok: false, error: 'Webhook signature invalid or PAYMENT_WEBHOOK_SECRET not configured.' });
      return;
    }

    const orderCode = String(req.body?.orderCode || req.body?.tran_id || '').trim();
    const paymentStatus = String(req.body?.status || '').toUpperCase();
    const paidAmount = Number(req.body?.amount || 0);

    if (!orderCode) {
      res.status(400).json({ ok: false, error: 'orderCode missing.' });
      return;
    }

    const [ord] = await db.select().from(orders).where(eq(orders.orderCode, orderCode)).limit(1);
    if (!ord) {
      res.status(404).json({ ok: false, error: 'Order not found.' });
      return;
    }

    if (paymentStatus === 'VALID' || paymentStatus === 'PAID' || paymentStatus === 'COMPLETED') {
      if (paidAmount < ord.totalPrice) {
        res.status(400).json({ ok: false, error: 'Paid amount mismatch.' });
        return;
      }
      await db
        .update(orders)
        .set({ status: 'Confirmed', updatedAt: new Date() })
        .where(eq(orders.id, ord.id));
      res.json({ ok: true, orderCode, status: 'Confirmed' });
      return;
    }

    res.json({ ok: true, orderCode, status: ord.status, ignored: true });
  } catch (err) {
    console.error('payment webhook error:', err);
    res.status(500).json({ ok: false, error: 'Webhook processing failed.' });
  }
});
