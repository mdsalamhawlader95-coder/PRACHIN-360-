import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { WebSocketServer, WebSocket } from 'ws';
import { and, desc, eq, asc, sql } from 'drizzle-orm';
import { createServer as createViteServer } from 'vite';
import { db } from './src/db/index.ts';
import {
  aiAgentConfig,
  appSettings,
  callLogs,
  chatMembers,
  chatMessages,
  chatStatuses,
  chatThreads,
  customServices,
  orders,
  products,
  users,
  vendors,
  walletTransactions,
} from './src/db/schema.ts';
import { ensureSeedData, seedAllSupplements } from './src/db/seed.ts';
import { ensureSaasSeed } from './src/db/saasSeed.ts';
import { ensurePlatformSeed } from './src/db/platformSeed.ts';
import { saasRouter } from './src/routes/saasRoutes.ts';
import {
  adminSecuritySettings,
  financialLedgers,
  landingPageEvents,
  landingPages,
} from './src/db/platformSchema.ts';
import {
  evaluateVendorAccess,
  getVendorControl,
  getVendorControlMap,
  KV_KEYS,
  kvGet,
  kvSet,
  normalizeVendorHostname,
  pushRecycleBinItem,
  pushVendorEvent,
  setCourierState,
  setVendorLock,
} from './src/lib/kvStore.ts';
import { generateNextUserIdentity } from './src/lib/idGenerator.ts';
import { evaluateTransferSecurityAndAntiTheft } from './src/lib/companyFinancialSecurity.ts';
import { logPlatformAudit } from './src/lib/saas/tenantContext.ts';
import {
  platformRouter,
  stripInternalProductFields,
  UPLOADS_ROOT,
} from './src/routes/platformRoutes.ts';
import {
  canAccessPrachinChat,
  createPrachinConnectRouter,
  getConnectAdminSettings,
} from './src/routes/prachinConnectRoutes.ts';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from './src/lib/firebase-admin.ts';
import { aiAssistantRouter } from './src/routes/aiAssistantController.ts';
import { prachin360Router } from './src/routes/prachin360Routes.ts';
import { multiAgentRouter } from './src/routes/multiAgentRouterRoutes.ts';
import { getVendorLedgerSummary } from './src/lib/vendorLedger.ts';
import {
  isUserMustChangePassword,
  resolveBalanceDisplayForUser,
} from './src/lib/accountOpeningService.ts';
import { findGradePoolCard } from './src/lib/gradeCardPool.ts';
import { startPeriodicAccountingScheduler } from './src/lib/treasuryService.ts';
import {
  accrueSafeMoneyFee,
  recordSettlementEntry,
  SAFE_MONEY_FUND_UID,
  type SourceChannel,
} from './src/lib/dpsAndSafeMoneyService.ts';
import { paymentRouter } from './src/routes/paymentRoutes.ts';
import { masterCatalogRouter } from './src/routes/masterCatalogRoutes.ts';
import { bkashAuthWalletRouter } from './src/routes/bkashAuthWalletRoutes.ts';
import { canUsersCommunicateByHierarchy } from './src/routes/orgOperationsRoutes.ts';
import { routeAiRequest } from './src/lib/saas/aiRouter.ts';
import {
  isSuperAdminUser,
  optionalAuth,
  requireAuth,
  requireSuperAdmin,
  type AuthRequest,
} from './src/middleware/auth.ts';
import {
  getInitialOrderStatus,
  normalizeAndValidateBdPhone,
  validateOptionalAge,
  validateOptionalEmail,
} from './src/lib/validation.ts';
import { notifyNewOrder } from './src/lib/orderNotifications.ts';
import { ai, DEFAULT_GEMINI_MODEL } from './src/lib/gemini.ts';
import {
  ALLOWED_WALLET_TX_TYPES,
  buildWalletIdempotencyTxRef,
  calculateWalletTxFee,
  getWelcomeBonusPolicy,
  hashIdempotencyPayload,
  isSelfRecipient,
  isValidRecipientIdentifier,
  lookupIdempotencyRecord,
  maybeGrantWelcomeBonusToNewUser,
  resolveWalletTxDirection,
  sanitizeIdempotencyKey,
  saveWelcomeBonusPolicy,
  storeIdempotencyRecord,
} from './src/lib/walletHardening.ts';

const app = express();
app.set('trust proxy', 1);
// Strict deployment guard: never expose internal archive/, exports/, or hidden files via HTTP
app.use((req, res, next) => {
  const reqPath = (req.path || '').toLowerCase();
  if (
    reqPath === '/archive' ||
    reqPath.startsWith('/archive/') ||
    reqPath === '/exports' ||
    reqPath.startsWith('/exports/') ||
    (reqPath.startsWith('/.') && !reqPath.startsWith('/.well-known/'))
  ) {
    res.status(404).type('text/plain').send('Not Found');
    return;
  }
  next();
});
app.use(express.json({ limit: '15mb' }));
app.use(
  '/uploads',
  (_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    next();
  },
  express.static(UPLOADS_ROOT, { dotfiles: 'deny', index: false }),
);
app.use('/api/saas', saasRouter);
app.use('/api/platform', platformRouter);
app.use('/api/ai', aiAssistantRouter);
app.use('/api/prachin-ai', aiAssistantRouter);
app.use('/api/v1/prachin-ai', aiAssistantRouter);
app.use('/api/prachin360', prachin360Router);
app.use('/api/multi-agent', multiAgentRouter);
app.use('/api/payments', paymentRouter);
app.use('/api/master-catalog', masterCatalogRouter);
app.use('/api', bkashAuthWalletRouter);

// Helper: sanitize errors
function handleServerError(res: express.Response, err: unknown, fallbackMsg: string) {
  console.error(fallbackMsg, err);
  res.status(500).json({ error: fallbackMsg });
}

// Helper: ensure user row exists with permanent Company User ID, Digital Communication Number & safe QR Token
async function upsertUser(uid: string, email: string, displayName?: string, emailVerified = false) {
  const safeName = (displayName || email.split('@')[0] || 'PRACHIN User').slice(0, 80);
  const isSuperEmail = email.toLowerCase() === 'mdsalamhawlader95@gmail.com';
  const role = isSuperEmail ? 'admin' : 'customer';
  const hierarchyTier = isSuperEmail ? 'company_ownership' : 'customer';
  const [existing] = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
  if (existing) {
    const patch: Record<string, unknown> = { email, updatedAt: new Date() };
    if (!existing.companyUserId || !existing.digitalCommNumber || !existing.qrToken) {
      const generated = await generateNextUserIdentity();
      if (!existing.companyUserId) patch.companyUserId = generated.companyUserId;
      if (!existing.digitalCommNumber) patch.digitalCommNumber = generated.digitalCommNumber;
      if (!existing.qrToken) patch.qrToken = `PQR-${existing.companyUserId || generated.companyUserId}`;
    }
    if (isSuperEmail && existing.hierarchyTier === 'customer') patch.hierarchyTier = 'company_ownership';
    const [updated] = await db.update(users).set(patch).where(eq(users.uid, uid)).returning();
    return updated;
  }
  const { companyUserId, digitalCommNumber, qrToken } = await generateNextUserIdentity();
  const result = await db
    .insert(users)
    .values({
      uid,
      email,
      displayName: safeName,
      role,
      hierarchyTier,
      companyUserId,
      digitalCommNumber,
      qrToken,
      walletBalance: 0,
      availablePoints: 0,
      earnedPoints: 0,
      workPoints: 0,
      frozenPoints: 0,
      redeemedPoints: 0,
    })
    .returning();
  const created = result[0];
  // Additive welcome bonus (default 10 points) ONLY for newly created accounts; never touches walletBalance
  try {
    const bonus = await maybeGrantWelcomeBonusToNewUser(uid, emailVerified);
    if (bonus.granted) {
      const [refreshed] = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
      if (refreshed) return refreshed;
    }
  } catch (bonusErr) {
    console.error('Welcome bonus grant error (non-fatal):', bonusErr);
  }
  return created;
}

function makeSlug(raw: string): string {
  const clean = raw
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .slice(0, 36);
  return `${clean || 'item'}-${crypto.randomBytes(3).toString('hex')}`;
}

function getActorUid(req: AuthRequest, bodyGuestId?: unknown): string {
  if (req.user?.uid) return req.user.uid;
  const headerGuest = req.headers['x-guest-id'];
  const raw = typeof headerGuest === 'string' && headerGuest ? headerGuest : String(bodyGuestId || '');
  const sanitized = raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
  return sanitized ? `guest_${sanitized}` : 'guest_default';
}

function getStrictActorUid(req: AuthRequest, bodyGuestId?: unknown): string | null {
  if (req.user?.uid) return req.user.uid;
  const headerGuest = req.headers['x-guest-id'];
  const raw = typeof headerGuest === 'string' && headerGuest ? headerGuest : String(bodyGuestId || '');
  const sanitized = raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
  if (!sanitized || sanitized === 'default') return null;
  return `guest_${sanitized}`;
}

function sanitizeSafeUrl(raw: unknown): string {
  const s = String(raw || '').trim().slice(0, 600);
  if (!s) return '';
  if (s.startsWith('/')) return s;
  try {
    const u = new URL(s);
    if (u.protocol === 'http:' || u.protocol === 'https:') return u.toString();
    return '';
  } catch {
    return '';
  }
}

function sanitizeStringArray(raw: unknown, maxLen: number, isUrl = false): string[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => (isUrl ? sanitizeSafeUrl(item) : String(item || '').trim().slice(0, 500)))
    .filter(Boolean)
    .slice(0, maxLen);
}

function sanitizeExtraLinks(raw: unknown): Array<{ label: string; url: string }> {
  if (!Array.isArray(raw)) return [];
  const out: Array<{ label: string; url: string }> = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as { label?: unknown; url?: unknown };
    const url = sanitizeSafeUrl(obj.url);
    if (!url) continue;
    const label = String(obj.label || 'লিংক').trim().slice(0, 80) || 'লিংক';
    out.push({ label, url });
    if (out.length >= 20) break;
  }
  return out;
}

function sanitizeLangMode(raw: unknown): 'bn' | 'en' | 'bn_en_mix' {
  const v = String(raw || '').trim().toLowerCase();
  if (v === 'bn' || v === 'en' || v === 'bn_en_mix') return v;
  return 'bn_en_mix';
}

// ==================== WEBSOCKET HUB (PRACHIN CONNECT) ====================
interface WsClientMeta {
  ws: WebSocket;
  userUid: string;
  displayName: string;
  deviceId: string;
  threadId: number | null;
  authUser?: DecodedIdToken;
  chatAllowed: boolean;
}

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });
const wsClients = new Set<WsClientMeta>();

function isUserOnline(uid: string): boolean {
  for (const c of wsClients) {
    if (c.chatAllowed && c.userUid === uid && c.ws.readyState === WebSocket.OPEN) return true;
  }
  return false;
}

function getOnlineUids(): string[] {
  const set = new Set<string>();
  for (const c of wsClients) {
    if (c.chatAllowed && c.ws.readyState === WebSocket.OPEN) set.add(c.userUid);
  }
  return Array.from(set);
}

function recordLastSeen(uid: string) {
  if (!uid || uid.startsWith('guest_')) return;
  kvGet<Record<string, string>>(KV_KEYS.CONNECT_LAST_SEEN, {})
    .then((map) => {
      const next = { ...(map && typeof map === 'object' ? map : {}), [uid]: new Date().toISOString() };
      return kvSet(KV_KEYS.CONNECT_LAST_SEEN, next, 'Connect Last Seen', 'system');
    })
    .catch(() => {
      // non-fatal presence timestamp write
    });
}

function broadcastPresence() {
  const uniqueUsers = new Map<string, string>();
  for (const c of wsClients) {
    if (c.chatAllowed && c.ws.readyState === WebSocket.OPEN) {
      uniqueUsers.set(c.userUid, c.displayName);
    }
  }
  const payload = JSON.stringify({
    type: 'presence:update',
    onlineCount: Math.max(uniqueUsers.size, 0),
    onlineUids: Array.from(uniqueUsers.keys()),
    users: Array.from(uniqueUsers.entries()).map(([uid, name]) => ({ uid, name })),
  });
  for (const c of wsClients) {
    if (c.chatAllowed && c.ws.readyState === WebSocket.OPEN) {
      c.ws.send(payload);
    }
  }
}

function broadcastEvent(event: Record<string, unknown>, _targetThreadId?: number | null) {
  const raw = JSON.stringify(event);
  for (const c of wsClients) {
    if (c.chatAllowed && c.ws.readyState === WebSocket.OPEN) {
      c.ws.send(raw);
    }
  }
}

function sendToUser(targetUid: string, event: Record<string, unknown>): boolean {
  if (!targetUid) return false;
  const raw = JSON.stringify(event);
  let sent = false;
  for (const c of wsClients) {
    if (c.chatAllowed && c.userUid === targetUid && c.ws.readyState === WebSocket.OPEN) {
      c.ws.send(raw);
      sent = true;
    }
  }
  return sent;
}

// Mount Prachin Connect router with live WebSocket hub dependencies
app.use(
  '/api/connect',
  createPrachinConnectRouter({
    broadcastEvent,
    sendToUser,
    isUserOnline,
    getOnlineUids,
  }),
);

wss.on('connection', (ws) => {
  const meta: WsClientMeta = {
    ws,
    userUid: 'guest_' + crypto.randomBytes(3).toString('hex'),
    displayName: 'ভিজিটর',
    deviceId: '',
    threadId: null,
    chatAllowed: false,
  };
  wsClients.add(meta);

  const sendChatDisabled = () => {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(
        JSON.stringify({
          type: 'chat:disabled',
          code: 'CHAT_DISABLED',
          message: 'চ্যাট বর্তমানে বন্ধ (প্রাইভেট) রয়েছে। কেবল অনুমোদিত সুপার অ্যাডমিন ও টেস্টাররাই ব্যবহার করতে পারবেন।',
        }),
      );
    }
  };

  getConnectAdminSettings()
    .then((settings) => {
      if (!wsClients.has(meta)) return;
      meta.chatAllowed = canAccessPrachinChat(meta.authUser, settings);
      if (meta.chatAllowed) {
        broadcastPresence();
      }
    })
    .catch(() => {
      meta.chatAllowed = false;
    });

  ws.on('message', async (data) => {
    try {
      const msg = JSON.parse(data.toString());
      if (msg.type === 'hello') {
        if (typeof msg.idToken === 'string' && msg.idToken.trim()) {
          try {
            meta.authUser = await adminAuth.verifyIdToken(msg.idToken.trim());
          } catch {
            meta.authUser = undefined;
          }
        }
        const settings = await getConnectAdminSettings();
        meta.chatAllowed = canAccessPrachinChat(meta.authUser, settings);
        meta.userUid = meta.authUser?.uid || String(msg.userUid || meta.userUid).slice(0, 80);
        meta.displayName = String(
          msg.displayName || meta.authUser?.name || meta.authUser?.email?.split('@')[0] || 'ভিজিটর',
        ).slice(0, 60);
        meta.deviceId = String(msg.deviceId || '').slice(0, 64);
        if (!meta.chatAllowed) {
          sendChatDisabled();
          return;
        }
        broadcastPresence();
        return;
      }

      if (!meta.chatAllowed) {
        sendChatDisabled();
        return;
      }

      if (msg.type === 'thread:join') {
        meta.threadId = typeof msg.threadId === 'number' ? msg.threadId : null;
      } else if (msg.type === 'typing:update' && typeof msg.threadId === 'number') {
        broadcastEvent({
          type: 'typing:update',
          threadId: msg.threadId,
          userUid: meta.userUid,
          displayName: meta.displayName,
          isTyping: Boolean(msg.isTyping),
        });
      } else if (
        typeof msg.type === 'string' &&
        (msg.type === 'call:invite' ||
          msg.type === 'call:accept' ||
          msg.type === 'call:reject' ||
          msg.type === 'call:end' ||
          msg.type === 'call:busy' ||
          msg.type === 'call:offer' ||
          msg.type === 'call:answer' ||
          msg.type === 'call:ice' ||
          msg.type === 'call:signal')
      ) {
        const targetUid = typeof msg.targetUid === 'string' ? msg.targetUid.trim().slice(0, 80) : '';
        const envelope: Record<string, unknown> = {
          type: msg.type,
          callId: typeof msg.callId === 'string' ? msg.callId.slice(0, 80) : undefined,
          fromUid: meta.userUid,
          fromName: meta.displayName,
          fromPrachinId: typeof msg.fromPrachinId === 'string' ? msg.fromPrachinId.slice(0, 40) : undefined,
          targetUid: targetUid || undefined,
          threadId: msg.threadId ?? null,
          callType: msg.callType === 'video' ? 'video' : 'audio',
          sdp: msg.sdp,
          candidate: msg.candidate,
          signal: msg.signal,
          reason: typeof msg.reason === 'string' ? msg.reason.slice(0, 80) : undefined,
        };
        if (targetUid) {
          const delivered = sendToUser(targetUid, envelope);
          if (!delivered && msg.type === 'call:invite') {
            ws.send(
              JSON.stringify({
                type: 'call:unreachable',
                callId: envelope.callId,
                targetUid,
                reason: 'offline',
              }),
            );
          }
        } else {
          // Thread-level fallback (excluding sender)
          const raw = JSON.stringify(envelope);
          for (const c of wsClients) {
            if (c !== meta && c.chatAllowed && c.ws.readyState === WebSocket.OPEN) {
              c.ws.send(raw);
            }
          }
        }
      }
    } catch {
      // ignore malformed socket frame
    }
  });

  ws.on('close', () => {
    const wasAllowed = meta.chatAllowed;
    wsClients.delete(meta);
    if (wasAllowed) {
      recordLastSeen(meta.userUid);
      broadcastPresence();
    }
  });

  ws.on('error', () => {
    wsClients.delete(meta);
  });
});

// ==================== BOOTSTRAP ====================
app.get('/api/bootstrap', optionalAuth, async (req: AuthRequest, res) => {
  try {
    await ensureSeedData();
    await ensureSaasSeed();
    await ensurePlatformSeed();
    const actorUid = getActorUid(req);

    const [
      settingsRows,
      vendorRows,
      productRows,
      customSvcRows,
      threadRows,
      statusRows,
      callRows,
      aiRows,
    ] = await Promise.all([
      db.select().from(appSettings).where(eq(appSettings.configKey, 'global')).limit(1),
      db.select().from(vendors).orderBy(desc(vendors.createdAt)),
      db.select().from(products).orderBy(asc(products.serialNumber), asc(products.id)),
      db.select().from(customServices).orderBy(desc(customServices.createdAt)),
      db.select().from(chatThreads).orderBy(desc(chatThreads.isPinned), desc(chatThreads.lastMessageAt)),
      db.select().from(chatStatuses).orderBy(desc(chatStatuses.createdAt)).limit(30),
      db.select().from(callLogs).orderBy(desc(callLogs.createdAt)).limit(30),
      db.select().from(aiAgentConfig).where(eq(aiAgentConfig.configKey, 'global')).limit(1),
    ]);

    const vendorMap = new Map(vendorRows.map((v) => [v.id, v.shopNameBn]));
    const isAdmin = isSuperAdminUser(req.user);
    const enrichedProducts = productRows.map((p) => {
      const base = {
        ...p,
        vendorName: (p.vendorId && vendorMap.get(p.vendorId)) || 'PRACHIN 360',
      };
      return isAdmin ? base : stripInternalProductFields(base);
    });
    const strictUid = getStrictActorUid(req);
    const orderRows = isAdmin
      ? await db.select().from(orders).orderBy(desc(orders.createdAt)).limit(100)
      : strictUid
        ? await db
            .select()
            .from(orders)
            .where(eq(orders.userUid, strictUid))
            .orderBy(desc(orders.createdAt))
            .limit(50)
        : [];

    let profile = null;
    if (req.user?.uid) {
      profile = await upsertUser(req.user.uid, req.user.email ?? '', req.user.name);
    }

    const txRows = await db
      .select()
      .from(walletTransactions)
      .where(eq(walletTransactions.userUid, actorUid))
      .orderBy(desc(walletTransactions.createdAt))
      .limit(40);

    // Compute authoritative balance dynamically (1 Point = 1 BDT for digital point accounts)
    let rawWalletBalance = profile
      ? (typeof profile.availablePoints === 'number' && profile.availablePoints > 0
          ? profile.availablePoints
          : profile.walletBalance)
      : 0;
    if (!profile) {
      for (const tx of txRows) {
        if (tx.direction === 'credit') rawWalletBalance += tx.amount;
        else if (tx.direction === 'debit') rawWalletBalance -= tx.amount + tx.fee;
      }
      if (rawWalletBalance < 0) rawWalletBalance = 0;
    }

    const balanceDisplay = profile
      ? await resolveBalanceDisplayForUser({
          uid: profile.uid,
          role: profile.role,
          hierarchyTier: profile.hierarchyTier,
          walletBalance: profile.walletBalance,
          availablePoints: profile.availablePoints,
          earnedPoints: profile.earnedPoints,
          isSuperAdminEmail: isAdmin,
        })
      : { allowed: false, reason: 'pending_permission' as const, balanceDisplayApproved: false, hasIncomingCredit: false };

    const walletBalance = balanceDisplay.allowed ? rawWalletBalance : 0;

    res.json({
      settings: settingsRows[0] ?? {
        appName: 'PRACHIN 360 • প্রাচীন ৩৬০',
        companyName: 'মেসার্স প্রাচীন কেয়ার লিমিটেড',
        hotline: '',
        broadcastEnabled: true,
        broadcastTitle: 'PRACHIN 360',
        broadcastMessage: '',
        primaryColorHex: '#8e1b31',
        disabledServiceIds: [],
      },
      vendors: vendorRows,
      products: enrichedProducts,
      customServices: customSvcRows,
      orders: orderRows,
      walletBalance,
      balanceDisplayAllowed: balanceDisplay.allowed,
      balanceDisplayReason: balanceDisplay.reason,
      transactions: txRows,
      threads: threadRows,
      statuses: statusRows,
      calls: callRows,
      aiConfig: aiRows[0] ?? null,
      profile,
      isAdmin,
    });
  } catch (err) {
    handleServerError(res, err, 'তথ্য লোড করতে সমস্যা হয়েছে। অনুগ্রহ করে পেজটি রিলোড করুন।');
  }
});

// ==================== USER PROFILE & KYC ====================
app.get('/api/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    await ensureSeedData();
    const user = await upsertUser(req.user!.uid, req.user!.email ?? '', req.user!.name);
    res.json({ profile: user, isAdmin: isSuperAdminUser(req.user) });
  } catch (err) {
    handleServerError(res, err, 'প্রোফাইল তথ্য লোড করা যায়নি।');
  }
});

app.put('/api/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const displayName = String(req.body.displayName || '').trim().slice(0, 80);
    const phone = String(req.body.phone || '').trim().slice(0, 30);
    const bio = String(req.body.bio || '').trim().slice(0, 200);
    const nidRaw = String(req.body.nidNumber || '').replace(/[^0-9A-Za-z]/g, '').slice(0, 30);
    const requestKyc = Boolean(req.body.requestKyc);
    const hidePersonalPhone =
      typeof req.body.hidePersonalPhone === 'boolean' ? req.body.hidePersonalPhone : undefined;

    await upsertUser(uid, req.user!.email ?? '', displayName || req.user!.name);
    const updatePayload: Record<string, unknown> = { updatedAt: new Date() };
    if (displayName) updatePayload.displayName = displayName;
    if (phone) updatePayload.phone = phone;
    if (bio) updatePayload.bio = bio;
    if (hidePersonalPhone !== undefined) updatePayload.hidePersonalPhone = hidePersonalPhone;

    if (nidRaw && nidRaw.length >= 8) {
      const secret = process.env.SESSION_SECRET || 'prachin-nid-hmac-v1';
      const hashedNid = crypto.createHmac('sha256', secret).update(nidRaw).digest('hex');
      const [dup] = await db
        .select({ uid: users.uid, companyUserId: users.companyUserId })
        .from(users)
        .where(and(eq(users.nidHash, hashedNid), sql`${users.uid} <> ${uid}`))
        .limit(1);
      if (dup) {
        res.status(409).json({
          error:
            'আপনার পরিচয়পত্র দিয়ে আগে একটি অ্যাকাউন্ট তৈরি করা হয়েছে। নতুন অ্যাকাউন্ট না খুলে আপনার পুরোনো অ্যাকাউন্ট যাচাই ও পুনরুদ্ধার করুন।',
          existingAccountId: dup.companyUserId,
        });
        return;
      }
      updatePayload.nidHash = hashedNid;
    }

    if (requestKyc) updatePayload.kycStatus = 'Pending';

    const updated = await db
      .update(users)
      .set(updatePayload)
      .where(eq(users.uid, uid))
      .returning();

    res.json({ profile: updated[0] });
  } catch (err) {
    const pgErr = err as { code?: string };
    if (pgErr?.code === '23505') {
      res.status(409).json({
        error:
          'আপনার পরিচয়পত্র দিয়ে আগে একটি অ্যাকাউন্ট তৈরি করা হয়েছে। নতুন অ্যাকাউন্ট না খুলে আপনার পুরোনো অ্যাকাউন্ট যাচাই ও পুনরুদ্ধার করুন।',
        recoverySuggested: true,
      });
      return;
    }
    handleServerError(res, err, 'প্রোফাইল আপডেট করা যায়নি।');
  }
});

// ==================== VENDORS (MULTIVENDOR) ====================
app.get('/api/vendors', async (_req, res) => {
  try {
    await ensureSeedData();
    const [rows, controls, prodCounts] = await Promise.all([
      db.select().from(vendors).orderBy(desc(vendors.createdAt)),
      getVendorControlMap(),
      db
        .select({
          vendorId: products.vendorId,
          cnt: sql<number>`count(*)::int`,
        })
        .from(products)
        .where(sql`${products.vendorId} IS NOT NULL AND ${products.publishStatus} <> 'archived'`)
        .groupBy(products.vendorId),
    ]);
    const countMap = new Map(prodCounts.map((r) => [Number(r.vendorId), Number(r.cnt || 0)]));
    res.json({
      vendors: rows.map((v) => {
        const ctrl = controls[String(v.id)];
        const access = evaluateVendorAccess(ctrl);
        return {
          ...v,
          locked: access.locked,
          manualLocked: access.manualLocked,
          autoExpired: access.autoExpired,
          accessMode: access.accessMode,
          expiresAt: access.expiresAt,
          daysRemaining: access.daysRemaining,
          lockReason: access.lockReason,
          lockedAt: access.lockedAt,
          customDomain: access.customDomain,
          village: ctrl?.village || '',
          bazar: ctrl?.bazar || '',
          thana: ctrl?.thana || '',
          area: ctrl?.area || '',
          district: ctrl?.district || '',
          productCount: countMap.get(v.id) ?? 0,
        };
      }),
    });
  } catch (err) {
    handleServerError(res, err, 'ভেন্ডর তালিকা লোড করা যায়নি।');
  }
});

app.get('/api/vendors/resolve-host', async (req, res) => {
  try {
    await ensureSeedData();
    const rawCandidate = String(req.query.host || req.headers['x-forwarded-host'] || req.headers.host || '')
      .split(',')[0]
      .trim()
      .toLowerCase();
    const cleanRaw = rawCandidate.replace(/:\d+$/, '').replace(/\.$/, '');
    const reserved = new Set(['www', 'admin', 'api', 'app', 'mail', 'ftp', 'cdn', 'static']);
    if (!cleanRaw || cleanRaw.endsWith('.run.app') || cleanRaw === 'localhost' || cleanRaw === '127.0.0.1') {
      res.json({ matched: false, host: cleanRaw, mode: 'hash_fallback', exampleUrl: '/#shop/<vendor-slug>' });
      return;
    }
    const normalized = normalizeVendorHostname(cleanRaw);
    if (!normalized) {
      res.json({ matched: false, host: cleanRaw, mode: 'hash_fallback', exampleUrl: '/#shop/<vendor-slug>' });
      return;
    }

    // 1. Check exact custom domain binding saved in Super Admin vendor controls
    const controls = await getVendorControlMap();
    const customMatchIdStr = Object.keys(controls).find(
      (k) => normalizeVendorHostname(controls[k]?.customDomain) === normalized,
    );
    if (customMatchIdStr) {
      const customVendorId = Number(customMatchIdStr);
      if (Number.isInteger(customVendorId) && customVendorId > 0) {
        const [customVendor] = await db.select().from(vendors).where(eq(vendors.id, customVendorId)).limit(1);
        if (customVendor) {
          const access = evaluateVendorAccess(controls[customMatchIdStr]);
          res.json({
            matched: true,
            host: normalized,
            mode: 'custom_domain',
            slug: customVendor.slug,
            vendor: {
              id: customVendor.id,
              slug: customVendor.slug,
              shopNameBn: customVendor.shopNameBn,
              shopNameEn: customVendor.shopNameEn,
              category: customVendor.category,
              locked: access.locked,
              autoExpired: access.autoExpired,
              accessMode: access.accessMode,
              lockReason: access.lockReason,
            },
          });
          return;
        }
      }
    }

    // 2. Fallback to wildcard subdomain (<vendor-slug>.prachin360.com)
    const parts = normalized.split('.');
    const sub = parts[0] || '';
    if (!sub || reserved.has(sub) || parts.length < 3) {
      res.json({ matched: false, host: normalized, mode: 'primary_domain' });
      return;
    }
    const [vendor] = await db.select().from(vendors).where(eq(vendors.slug, sub)).limit(1);
    if (!vendor) {
      res.json({ matched: false, host: normalized, mode: 'subdomain', candidateSlug: sub });
      return;
    }
    const access = evaluateVendorAccess(controls[String(vendor.id)]);
    res.json({
      matched: true,
      host: normalized,
      mode: 'subdomain',
      slug: vendor.slug,
      vendor: {
        id: vendor.id,
        slug: vendor.slug,
        shopNameBn: vendor.shopNameBn,
        shopNameEn: vendor.shopNameEn,
        category: vendor.category,
        locked: access.locked,
        autoExpired: access.autoExpired,
        accessMode: access.accessMode,
        lockReason: access.lockReason,
      },
    });
  } catch (err) {
    handleServerError(res, err, 'হোস্ট যাচাই করা যায়নি।');
  }
});

app.get('/api/vendors/slug/:slug', async (req, res) => {
  try {
    await ensureSeedData();
    const slug = String(req.params.slug || '').trim().toLowerCase();
    const [vendor] = await db.select().from(vendors).where(eq(vendors.slug, slug)).limit(1);
    if (!vendor) {
      res.status(404).json({ error: 'ভেন্ডর শপ পাওয়া যায়নি।' });
      return;
    }
    const [ctrl, vendorProds] = await Promise.all([
      getVendorControl(vendor.id),
      db
        .select()
        .from(products)
        .where(eq(products.vendorId, vendor.id))
        .orderBy(desc(products.updatedAt)),
    ]);
    const access = evaluateVendorAccess(ctrl);
    const liveProducts = vendorProds
      .filter((p) => p.publishStatus !== 'archived' && p.publishStatus !== 'draft' && p.active !== false)
      .map((p) => stripInternalProductFields({ ...p, vendorName: vendor.shopNameBn }));
    res.json({
      vendor: {
        ...vendor,
        locked: access.locked,
        manualLocked: access.manualLocked,
        autoExpired: access.autoExpired,
        accessMode: access.accessMode,
        expiresAt: access.expiresAt,
        daysRemaining: access.daysRemaining,
        lockReason: access.lockReason,
        lockedAt: access.lockedAt,
        customDomain: access.customDomain,
        village: ctrl.village || '',
        bazar: ctrl.bazar || '',
        thana: ctrl.thana || '',
        area: ctrl.area || '',
        district: ctrl.district || '',
        productCount: liveProducts.length,
      },
      products: liveProducts,
    });
  } catch (err) {
    handleServerError(res, err, 'ভেন্ডর শপ লোড করা যায়নি।');
  }
});

app.get('/api/vendors/mine', requireAuth, async (req: AuthRequest, res) => {
  try {
    await ensureSeedData();
    const uid = req.user!.uid;
    const isAdmin = isSuperAdminUser(req.user);
    const [rows, controls] = await Promise.all([
      isAdmin
        ? db.select().from(vendors).orderBy(desc(vendors.createdAt)).limit(50)
        : db.select().from(vendors).where(eq(vendors.ownerUid, uid)).orderBy(desc(vendors.createdAt)),
      getVendorControlMap(),
    ]);
    const vendorIds = new Set(rows.map((v) => v.id));
    const allProds = await db.select().from(products).orderBy(desc(products.updatedAt));
    const myProducts = allProds
      .filter((p) => (p.vendorId && vendorIds.has(p.vendorId)) || (!isAdmin && p.ownerUid === uid))
      .map((p) => stripInternalProductFields(p));

    const enriched = rows.map((v) => {
      const ctrl = controls[String(v.id)];
      const access = evaluateVendorAccess(ctrl);
      return {
        ...v,
        locked: access.locked,
        manualLocked: access.manualLocked,
        autoExpired: access.autoExpired,
        isPendingApproval: access.isPendingApproval,
        accessMode: access.accessMode,
        planTier: access.planTier,
        billingStatus: access.billingStatus,
        commissionRatePercent: access.commissionRatePercent,
        monthlyFeeBdt: access.monthlyFeeBdt,
        paidUntilNote: access.paidUntilNote,
        approvedAt: access.approvedAt,
        expiresAt: access.expiresAt,
        daysRemaining: access.daysRemaining,
        leaseNote: access.leaseNote,
        customDomain: access.customDomain,
        lockReason: access.lockReason,
        lockedAt: access.lockedAt,
        village: ctrl?.village || '',
        bazar: ctrl?.bazar || '',
        thana: ctrl?.thana || '',
        area: ctrl?.area || '',
        district: ctrl?.district || '',
        productCount: myProducts.filter((p) => p.vendorId === v.id).length,
      };
    });

    res.json({ vendors: enriched, products: myProducts });
  } catch (err) {
    handleServerError(res, err, 'আপনার ভেন্ডর ড্যাশবোর্ড লোড করা যায়নি।');
  }
});

app.get('/api/vendors/:id/portal-summary', requireAuth, async (req: AuthRequest, res) => {
  try {
    await ensureSeedData();
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'সঠিক ভেন্ডর আইডি নয়।' });
      return;
    }
    const [vendor] = await db.select().from(vendors).where(eq(vendors.id, id)).limit(1);
    if (!vendor) {
      res.status(404).json({ error: 'ভেন্ডর শপ পাওয়া যায়নি।' });
      return;
    }
    const isAdmin = isSuperAdminUser(req.user);
    if (!isAdmin && vendor.ownerUid !== req.user!.uid) {
      res.status(403).json({
        error: 'অন্য ভেন্ডরের পোর্টাল তথ্যে প্রবেশের অনুমতি নেই।',
        code: 'CROSS_TENANT_DENIED',
      });
      return;
    }
    const ctrl = await getVendorControl(vendor.id);
    const access = evaluateVendorAccess(ctrl);
    const ledger = await getVendorLedgerSummary(vendor.id, ctrl, true);
    res.json({
      vendor: {
        ...vendor,
        locked: access.locked,
        manualLocked: access.manualLocked,
        autoExpired: access.autoExpired,
        isPendingApproval: access.isPendingApproval,
        accessMode: access.accessMode,
        planTier: access.planTier,
        billingStatus: access.billingStatus,
        commissionRatePercent: access.commissionRatePercent,
        monthlyFeeBdt: access.monthlyFeeBdt,
        paidUntilNote: access.paidUntilNote,
        approvedAt: access.approvedAt,
        expiresAt: access.expiresAt,
        daysRemaining: access.daysRemaining,
        leaseNote: access.leaseNote,
        customDomain: access.customDomain,
        lockReason: access.lockReason,
      },
      domainStatus: {
        activeHashUrl: `/#shop/${vendor.slug}`,
        dashboardUrl: '/#vendor-dashboard',
        futureSubdomain: `${vendor.slug}.prachin360.com`,
        customDomain: access.customDomain || null,
        dnsSslStatus: 'manual_dns_ssl_pending',
        resolutionMode: access.customDomain ? 'custom_domain_ready' : 'subdomain_ready_hash_active',
      },
      ledger,
    });
  } catch (err) {
    handleServerError(res, err, 'ভেন্ডর পোর্টাল সারসংক্ষেপ লোড করা যায়নি।');
  }
});

app.post('/api/vendors/delete-request', requireAuth, async (req: AuthRequest, res) => {
  try {
    const productId = Number(req.body?.productId);
    if (!Number.isInteger(productId) || productId <= 0) {
      res.status(400).json({ error: 'সঠিক পণ্য আইডি নয়।' });
      return;
    }
    const [prod] = await db.select().from(products).where(eq(products.id, productId)).limit(1);
    if (!prod) {
      res.status(404).json({ error: 'পণ্য পাওয়া যায়নি।' });
      return;
    }
    if (!isSuperAdminUser(req.user) && prod.ownerUid !== req.user!.uid) {
      res.status(403).json({ error: 'এই পণ্যের জন্য ডিলিট অনুরোধ পাঠানোর অনুমতি নেই।' });
      return;
    }
    let shopNameBn = 'PRACHIN 360';
    if (prod.vendorId) {
      const [v] = await db.select().from(vendors).where(eq(vendors.id, prod.vendorId)).limit(1);
      if (v) shopNameBn = v.shopNameBn;
    }
    const reason = String(req.body?.reason || '').trim().slice(0, 240);
    await Promise.allSettled([
      pushVendorEvent({
        eventType: 'vendor.delete_request',
        vendorId: prod.vendorId ?? null,
        shopNameBn,
        productId: prod.id,
        productName: prod.name,
        actorUid: req.user!.uid,
        actorRole: isSuperAdminUser(req.user) ? 'super_admin' : 'vendor',
        status: 'pending',
        summary: `"${prod.name}" পণ্য ডিলিট করার অনুরোধ (${shopNameBn})${reason ? ` — কারণ: ${reason}` : ''}`,
      }),
      logPlatformAudit({
        actorUid: req.user!.uid,
        actorRole: isSuperAdminUser(req.user) ? 'super_admin' : 'vendor',
        eventType: 'vendor.delete_request',
        resourceType: 'product',
        resourceId: String(prod.id),
        summary: `ভেন্ডর "${prod.name}" পণ্য ডিলিট করার অনুরোধ পাঠিয়েছেন`,
        metadata: { productId: prod.id, productName: prod.name, vendorId: prod.vendorId, shopNameBn, reason },
      }),
    ]);

    res.status(201).json({
      ok: true,
      message: 'ডিলিট অনুরোধ সুপার অ্যাডমিনের হিস্ট্রিতে পাঠানো হয়েছে। যাচাইয়ের পর সুপার অ্যাডমিন ব্যবস্থা নেবেন।',
    });
  } catch (err) {
    handleServerError(res, err, 'ডিলিট অনুরোধ পাঠানো যায়নি।');
  }
});

app.post('/api/vendors', requireAuth, async (req: AuthRequest, res) => {
  try {
    await ensureSeedData();
    const ownerUid = getActorUid(req, req.body.guestId);
    if (!isSuperAdminUser(req.user)) {
      const [existingOwned, controls] = await Promise.all([
        db.select({ id: vendors.id }).from(vendors).where(eq(vendors.ownerUid, ownerUid)),
        getVendorControlMap(),
      ]);
      const lockedEval = existingOwned
        .map((v) => evaluateVendorAccess(controls[String(v.id)]))
        .find((a) => a.locked);
      if (lockedEval) {
        res.status(403).json({
          error: 'কোম্পানির সাথে যোগাযোগ করুন',
          code: lockedEval.isPendingApproval ? 'VENDOR_PENDING_APPROVAL' : lockedEval.autoExpired ? 'VENDOR_EXPIRED' : 'VENDOR_LOCKED',
          message: lockedEval.isPendingApproval || lockedEval.autoExpired
            ? lockedEval.lockReason
            : 'আপনার শপ অ্যাকাউন্টটি লক করা আছে। নতুন শপ খুলতে বা আপডেট করতে কোম্পানির সাথে যোগাযোগ করুন।',
        });
        return;
      }
    }

    const shopNameBn = String(req.body.shopNameBn || '').trim().slice(0, 100);
    const shopNameEn = String(req.body.shopNameEn || shopNameBn).trim().slice(0, 100);
    const category = String(req.body.category || 'সাধারণ শপ').trim().slice(0, 80);
    const phone = String(req.body.phone || '').trim().slice(0, 30);
    const village = String(req.body.village || '').trim().slice(0, 80);
    const bazar = String(req.body.bazar || '').trim().slice(0, 80);
    const thana = String(req.body.thana || '').trim().slice(0, 80);
    const area = String(req.body.area || '').trim().slice(0, 80);
    const district = String(req.body.district || '').trim().slice(0, 80);
    const combinedAddress = String(
      req.body.address || [village, bazar, area, thana, district].filter(Boolean).join(', '),
    )
      .trim()
      .slice(0, 200);
    const description = String(req.body.description || '').trim().slice(0, 400);
    const accentHex = /^#[0-9a-fA-F]{6}$/.test(String(req.body.accentHex || ''))
      ? String(req.body.accentHex)
      : '#0f766e';

    if (!shopNameBn || !phone || !combinedAddress) {
      res.status(400).json({ error: 'দোকানের নাম, মোবাইল নম্বর এবং এলাকা/জেলা আবশ্যক।' });
      return;
    }

    const [created] = await db
      .insert(vendors)
      .values({
        ownerUid,
        slug: makeSlug(shopNameEn),
        shopNameBn,
        shopNameEn,
        category,
        phone,
        address: combinedAddress,
        description,
        verified: Boolean(req.user?.uid),
        accentHex,
      })
      .returning();

    if (village || bazar || thana || area || district) {
      await setVendorLock(created.id, false, ownerUid, '', { village, bazar, thana, area, district }).catch(() => {});
    }

    await Promise.allSettled([
      pushVendorEvent({
        eventType: 'vendor.registered',
        vendorId: created.id,
        shopNameBn: created.shopNameBn,
        actorUid: ownerUid,
        actorRole: isSuperAdminUser(req.user) ? 'super_admin' : 'vendor',
        summary: `নতুন ভেন্ডর শপ নিবন্ধিত: ${created.shopNameBn} (${category} · ${combinedAddress})`,
      }),
      logPlatformAudit({
        actorUid: ownerUid,
        actorRole: isSuperAdminUser(req.user) ? 'super_admin' : 'vendor',
        eventType: 'vendor.registered',
        resourceType: 'vendor',
        resourceId: String(created.id),
        summary: `নতুন ভেন্ডর শপ চালু: ${created.shopNameBn}`,
        metadata: { slug: created.slug, category, phone, address: combinedAddress },
      }),
    ]);

    // Auto-create a Chat vendor thread so buyers can message this new shop immediately!
    const avatarText = shopNameBn.slice(0, 2);
    const [chatThread] = await db
      .insert(chatThreads)
      .values({
        slug: `vendor-${created.slug}`,
        title: shopNameBn,
        threadType: 'vendor',
        subtitle: `${category} · ${combinedAddress}`,
        avatarText,
        avatarColor: accentHex,
        createdByUid: ownerUid,
        lastMessageText: `${shopNameBn} স্টোরে আপনাকে স্বাগতম! যেকোনো পণ্যের জন্য মেসেজ করুন।`,
      })
      .returning();

    if (chatThread) {
      await db.insert(chatMessages).values({
        threadId: chatThread.id,
        clientMsgId: `welcome-${crypto.randomUUID()}`,
        senderUid: ownerUid,
        senderName: shopNameBn,
        msgType: 'text',
        body: `${shopNameBn} স্টোরে আপনাকে স্বাগতম! অর্ডার বা পণ্যের তথ্যের জন্য এখানে মেসেজ করুন।`,
        status: 'sent',
      });
      broadcastEvent({ type: 'thread:created', thread: chatThread });
    }

    res.status(201).json({
      vendor: { ...created, locked: false, lockReason: '', village, bazar, thana, area, district, productCount: 0 },
      thread: chatThread,
    });
  } catch (err) {
    handleServerError(res, err, 'ভেন্ডর স্টোর তৈরি করা যায়নি।');
  }
});

// ==================== PRODUCTS ====================
app.get('/api/products', async (_req, res) => {
  try {
    await ensureSeedData();
    const [productRows, vendorRows] = await Promise.all([
      db.select().from(products).orderBy(asc(products.serialNumber), asc(products.id)),
      db.select().from(vendors),
    ]);
    const vendorMap = new Map(vendorRows.map((v) => [v.id, v.shopNameBn]));
    const publicOnly = productRows.filter((p) => p.publishStatus !== 'archived' && p.publishStatus !== 'draft');
    res.json({
      products: publicOnly.map((p) =>
        stripInternalProductFields({
          ...p,
          vendorName: (p.vendorId && vendorMap.get(p.vendorId)) || 'PRACHIN 360',
        }),
      ),
    });
  } catch (err) {
    handleServerError(res, err, 'পণ্য তালিকা লোড করা যায়নি।');
  }
});

app.post('/api/products', requireAuth, async (req: AuthRequest, res) => {
  try {
    await ensureSeedData();
    const name = String(req.body.name || '').trim().slice(0, 140);
    const formType = String(req.body.formType || '').trim().slice(0, 80);
    const serialNumber = Math.max(0, Math.round(Number(req.body.serialNumber) || 0));
    const category = String(req.body.category || 'ফুড সাপ্লিমেন্ট').trim().slice(0, 80);
    const price = Math.max(1, Math.round(Number(req.body.price) || 0));
    const oldPrice = Math.max(price, Math.round(Number(req.body.oldPrice) || price));
    const discountPercent = oldPrice > price ? Math.round(((oldPrice - price) / oldPrice) * 100) : 0;
    const shortDesc = String(req.body.shortDesc || req.body.whyBuy || '').trim().slice(0, 260);
    const details = String(req.body.details || shortDesc).trim().slice(0, 1500);
    const dosagePrimary = String(req.body.dosagePrimary || '').trim().slice(0, 200);
    const dosageMax = String(req.body.dosageMax || '').trim().slice(0, 240);
    const whyBuy = String(req.body.whyBuy || shortDesc).trim().slice(0, 300);
    const contactName = String(req.body.contactName || 'হাকিম কবিরাজ আব্দুস সালাম').trim().slice(0, 100);
    const contactPhone = String(req.body.contactPhone || '').trim().slice(0, 30);
    const imageUrls = sanitizeStringArray(req.body.imageUrls, 12, true);
    const imageDescriptions = sanitizeStringArray(req.body.imageDescriptions, 6, false);
    const videoUrl = sanitizeSafeUrl(req.body.videoUrl);
    const youtubeUrl = sanitizeSafeUrl(req.body.youtubeUrl);
    const facebookUrl = sanitizeSafeUrl(req.body.facebookUrl);
    const tiktokUrl = sanitizeSafeUrl(req.body.tiktokUrl);
    const businessUrl = sanitizeSafeUrl(req.body.businessUrl);
    const useDirectLinkOnly = Boolean(req.body.useDirectLinkOnly);
    const extraLinks = sanitizeExtraLinks(req.body.extraLinks);
    const giftNote = String(req.body.giftNote || '').trim().slice(0, 120);
    const vendorId = req.body.vendorId ? Number(req.body.vendorId) : null;
    const whatsappNumber = String(req.body.whatsappNumber || '').replace(/\D/g, '').slice(0, 20);
    const accentTone = ['emerald', 'amber', 'crimson', 'slate'].includes(req.body.accentTone)
      ? req.body.accentTone
      : 'emerald';

    if (!name || price <= 0) {
      res.status(400).json({ error: 'পণ্যের নাম এবং সঠিক মূল্য লিখুন।' });
      return;
    }

    const ownerUid = getActorUid(req, req.body.guestId);
    if (!isSuperAdminUser(req.user)) {
      if (vendorId && Number.isFinite(vendorId)) {
        const [targetVendor] = await db.select().from(vendors).where(eq(vendors.id, vendorId)).limit(1);
        if (!targetVendor || targetVendor.ownerUid !== ownerUid) {
          res.status(403).json({ error: 'এই শপে পণ্য যুক্ত করার অনুমতি নেই।' });
          return;
        }
        const access = evaluateVendorAccess(await getVendorControl(targetVendor.id));
        if (access.locked) {
          res.status(403).json({
            error: 'কোম্পানির সাথে যোগাযোগ করুন',
            code: access.isPendingApproval ? 'VENDOR_PENDING_APPROVAL' : access.autoExpired ? 'VENDOR_EXPIRED' : 'VENDOR_LOCKED',
            message: access.isPendingApproval || access.autoExpired
              ? access.lockReason
              : 'আপনার শপটি সুপার অ্যাডমিন কর্তৃক লক করা আছে। নতুন পণ্য আপলোড করতে কোম্পানির সাথে যোগাযোগ করুন।',
          });
          return;
        }
      } else {
        const [ownedVendors, controls] = await Promise.all([
          db.select({ id: vendors.id }).from(vendors).where(eq(vendors.ownerUid, ownerUid)),
          getVendorControlMap(),
        ]);
        const blocked = ownedVendors
          .map((v) => evaluateVendorAccess(controls[String(v.id)]))
          .find((a) => a.locked);
        if (blocked) {
          res.status(403).json({
            error: 'কোম্পানির সাথে যোগাযোগ করুন',
            code: blocked.isPendingApproval ? 'VENDOR_PENDING_APPROVAL' : blocked.autoExpired ? 'VENDOR_EXPIRED' : 'VENDOR_LOCKED',
            message: blocked.isPendingApproval || blocked.autoExpired
              ? blocked.lockReason
              : 'আপনার শপটি সুপার অ্যাডমিন কর্তৃক লক করা আছে। নতুন পণ্য আপলোড করতে কোম্পানির সাথে যোগাযোগ করুন।',
          });
          return;
        }
      }
    }

    const providedSlug = String(req.body.slug || '').trim().toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 60);
    const [created] = await db
      .insert(products)
      .values({
        vendorId: vendorId && Number.isFinite(vendorId) ? vendorId : null,
        ownerUid,
        slug: providedSlug || makeSlug(name),
        serialNumber,
        name,
        formType,
        category,
        price,
        oldPrice,
        discountPercent,
        shortDesc,
        details,
        dosagePrimary,
        dosageMax,
        whyBuy,
        contactName,
        contactPhone,
        imageUrls,
        imageDescriptions,
        videoUrl,
        youtubeUrl,
        facebookUrl,
        tiktokUrl,
        businessUrl,
        useDirectLinkOnly,
        extraLinks,
        giftNote,
        badgeText: discountPercent > 0 ? `${discountPercent}% ছাড়` : 'নতুন',
        accentTone,
        whatsappNumber: whatsappNumber || '',
        titleBn: String(req.body.titleBn ?? req.body.title_bn ?? name).trim().slice(0, 180),
        titleEn: String(req.body.titleEn ?? req.body.title_en ?? '').trim().slice(0, 180),
        formulaBn: String(req.body.formulaBn ?? req.body.formula_bn ?? '').trim().slice(0, 1000),
        formulaEn: String(req.body.formulaEn ?? req.body.formula_en ?? '').trim().slice(0, 1000),
        efficacyBn: String(req.body.efficacyBn ?? req.body.efficacy_bn ?? '').trim().slice(0, 1000),
        efficacyEn: String(req.body.efficacyEn ?? req.body.efficacy_en ?? '').trim().slice(0, 1000),
        benefitsBn: String(req.body.benefitsBn ?? req.body.benefits_bn ?? whyBuy).trim().slice(0, 1000),
        benefitsEn: String(req.body.benefitsEn ?? req.body.benefits_en ?? '').trim().slice(0, 1000),
        dosageEn: String(req.body.dosageEn ?? req.body.dosage_en ?? '').trim().slice(0, 400),
        warningBn: String(req.body.warningBn ?? req.body.warning_bn ?? '').trim().slice(0, 500),
        warningEn: String(req.body.warningEn ?? req.body.warning_en ?? '').trim().slice(0, 500),
        displayLangMode: sanitizeLangMode(req.body.displayLangMode ?? req.body.display_lang_mode),
        stock: Math.max(0, Math.round(Number(req.body.stock) || 50)),
        publishStatus: 'published',
        visibilityScope: 'public',
        active: req.body.active !== undefined ? Boolean(req.body.active) : true,
      })
      .returning();

    let vendorName = 'PRACHIN 360';
    if (created.vendorId) {
      const [v] = await db.select().from(vendors).where(eq(vendors.id, created.vendorId)).limit(1);
      if (v) vendorName = v.shopNameBn;
    }

    await Promise.allSettled([
      pushVendorEvent({
        eventType: 'vendor.product_created',
        vendorId: created.vendorId ?? null,
        shopNameBn: vendorName,
        productId: created.id,
        productName: created.name,
        actorUid: ownerUid,
        actorRole: isSuperAdminUser(req.user) ? 'super_admin' : 'vendor',
        summary: `নতুন পণ্য পুশ: "${created.name}" (${created.category} · ৳${created.price}) — ${vendorName}`,
      }),
      logPlatformAudit({
        actorUid: ownerUid,
        actorRole: isSuperAdminUser(req.user) ? 'super_admin' : 'vendor',
        eventType: 'vendor.product_created',
        resourceType: 'product',
        resourceId: String(created.id),
        summary: `নতুন পণ্য লাইভ হয়েছে: ${created.name}`,
        metadata: { vendorId: created.vendorId, vendorName, category: created.category, price: created.price },
      }),
    ]);

    res.status(201).json({ product: stripInternalProductFields({ ...created, vendorName }) });
  } catch (err) {
    handleServerError(res, err, 'নতুন পণ্য যোগ করা যায়নি।');
  }
});

app.patch('/api/products/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    await ensureSeedData();
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'সঠিক পণ্য আইডি নয়।' });
      return;
    }
    const [existing] = await db.select().from(products).where(eq(products.id, id)).limit(1);
    if (!existing) {
      res.status(404).json({ error: 'পণ্য পাওয়া যায়নি।' });
      return;
    }
    if (!isSuperAdminUser(req.user) && existing.ownerUid !== req.user?.uid) {
      res.status(403).json({ error: 'এই পণ্যটি পরিবর্তন করার অনুমতি নেই।' });
      return;
    }
    if (!isSuperAdminUser(req.user)) {
      if (existing.vendorId) {
        const access = evaluateVendorAccess(await getVendorControl(existing.vendorId));
        if (access.locked) {
          res.status(403).json({
            error: 'কোম্পানির সাথে যোগাযোগ করুন',
            code: access.isPendingApproval ? 'VENDOR_PENDING_APPROVAL' : access.autoExpired ? 'VENDOR_EXPIRED' : 'VENDOR_LOCKED',
            message: access.isPendingApproval || access.autoExpired
              ? access.lockReason
              : 'আপনার শপটি লক করা আছে। পণ্য আপডেট করতে কোম্পানির সাথে যোগাযোগ করুন।',
          });
          return;
        }
      } else {
        const [ownedVendors, controls] = await Promise.all([
          db.select({ id: vendors.id }).from(vendors).where(eq(vendors.ownerUid, req.user!.uid)),
          getVendorControlMap(),
        ]);
        const blocked = ownedVendors
          .map((v) => evaluateVendorAccess(controls[String(v.id)]))
          .find((a) => a.locked);
        if (blocked) {
          res.status(403).json({
            error: 'কোম্পানির সাথে যোগাযোগ করুন',
            code: blocked.isPendingApproval ? 'VENDOR_PENDING_APPROVAL' : blocked.autoExpired ? 'VENDOR_EXPIRED' : 'VENDOR_LOCKED',
            message: blocked.isPendingApproval || blocked.autoExpired
              ? blocked.lockReason
              : 'আপনার শপটি লক করা আছে। পণ্য আপডেট করতে কোম্পানির সাথে যোগাযোগ করুন।',
          });
          return;
        }
      }
    }

    const patch: Record<string, unknown> = { updatedAt: new Date() };
    const b = req.body || {};

    if (typeof b.active === 'boolean') patch.active = b.active;
    if (b.name !== undefined) {
      const n = String(b.name).trim().slice(0, 140);
      if (n) patch.name = n;
    }
    if (b.formType !== undefined) patch.formType = String(b.formType).trim().slice(0, 80);
    if (b.category !== undefined) patch.category = String(b.category).trim().slice(0, 80);
    if (b.serialNumber !== undefined) patch.serialNumber = Math.max(0, Math.round(Number(b.serialNumber) || 0));

    const nextPrice = b.price !== undefined ? Math.max(1, Math.round(Number(b.price) || existing.price)) : existing.price;
    const nextOldPrice = b.oldPrice !== undefined ? Math.max(nextPrice, Math.round(Number(b.oldPrice) || nextPrice)) : Math.max(nextPrice, existing.oldPrice);
    if (b.price !== undefined || b.oldPrice !== undefined) {
      patch.price = nextPrice;
      patch.oldPrice = nextOldPrice;
      const disc = nextOldPrice > nextPrice ? Math.round(((nextOldPrice - nextPrice) / nextOldPrice) * 100) : 0;
      patch.discountPercent = b.discountPercent !== undefined ? Math.min(95, Math.max(0, Math.round(Number(b.discountPercent) || 0))) : disc;
      patch.badgeText = Number(patch.discountPercent) > 0 ? `${patch.discountPercent}% ছাড়` : existing.badgeText === 'নতুন' ? 'নতুন' : '';
    } else if (b.discountPercent !== undefined) {
      const disc = Math.min(95, Math.max(0, Math.round(Number(b.discountPercent) || 0)));
      patch.discountPercent = disc;
      patch.badgeText = disc > 0 ? `${disc}% ছাড়` : '';
    }

    if (b.badgeText !== undefined) patch.badgeText = String(b.badgeText).trim().slice(0, 40);
    if (b.shortDesc !== undefined) patch.shortDesc = String(b.shortDesc).trim().slice(0, 260);
    if (b.details !== undefined) patch.details = String(b.details).trim().slice(0, 2000);
    if (b.dosagePrimary !== undefined) patch.dosagePrimary = String(b.dosagePrimary).trim().slice(0, 200);
    if (b.dosageMax !== undefined) patch.dosageMax = String(b.dosageMax).trim().slice(0, 240);
    if (b.whyBuy !== undefined) {
      const wb = String(b.whyBuy).trim().slice(0, 300);
      patch.whyBuy = wb;
      if (b.shortDesc === undefined) patch.shortDesc = wb;
    }
    if (b.contactName !== undefined) patch.contactName = String(b.contactName).trim().slice(0, 100);
    if (b.contactPhone !== undefined) patch.contactPhone = String(b.contactPhone).trim().slice(0, 30);
    if (b.whatsappNumber !== undefined) patch.whatsappNumber = String(b.whatsappNumber).replace(/\D/g, '').slice(0, 20) || '';
    if (b.giftNote !== undefined) patch.giftNote = String(b.giftNote).trim().slice(0, 120);
    if (b.stock !== undefined) patch.stock = Math.max(0, Math.round(Number(b.stock) || 0));
    if (['emerald', 'amber', 'crimson', 'slate'].includes(b.accentTone)) patch.accentTone = b.accentTone;

    if (b.imageUrls !== undefined) patch.imageUrls = sanitizeStringArray(b.imageUrls, 12, true);
    if (b.imageDescriptions !== undefined) patch.imageDescriptions = sanitizeStringArray(b.imageDescriptions, 6, false);
    if (b.videoUrl !== undefined) patch.videoUrl = sanitizeSafeUrl(b.videoUrl);
    if (b.youtubeUrl !== undefined) patch.youtubeUrl = sanitizeSafeUrl(b.youtubeUrl);
    if (b.facebookUrl !== undefined) patch.facebookUrl = sanitizeSafeUrl(b.facebookUrl);
    if (b.tiktokUrl !== undefined) patch.tiktokUrl = sanitizeSafeUrl(b.tiktokUrl);
    if (b.businessUrl !== undefined) patch.businessUrl = sanitizeSafeUrl(b.businessUrl);
    if (typeof b.useDirectLinkOnly === 'boolean') patch.useDirectLinkOnly = b.useDirectLinkOnly;
    if (b.extraLinks !== undefined) patch.extraLinks = sanitizeExtraLinks(b.extraLinks);

    if (b.titleBn !== undefined || b.title_bn !== undefined) {
      patch.titleBn = String(b.titleBn ?? b.title_bn).trim().slice(0, 180);
    }
    if (b.titleEn !== undefined || b.title_en !== undefined) {
      patch.titleEn = String(b.titleEn ?? b.title_en).trim().slice(0, 180);
    }
    if (b.formulaBn !== undefined || b.formula_bn !== undefined) {
      patch.formulaBn = String(b.formulaBn ?? b.formula_bn).trim().slice(0, 1000);
    }
    if (b.formulaEn !== undefined || b.formula_en !== undefined) {
      patch.formulaEn = String(b.formulaEn ?? b.formula_en).trim().slice(0, 1000);
    }
    if (b.efficacyBn !== undefined || b.efficacy_bn !== undefined) {
      patch.efficacyBn = String(b.efficacyBn ?? b.efficacy_bn).trim().slice(0, 1000);
    }
    if (b.efficacyEn !== undefined || b.efficacy_en !== undefined) {
      patch.efficacyEn = String(b.efficacyEn ?? b.efficacy_en).trim().slice(0, 1000);
    }
    if (b.benefitsBn !== undefined || b.benefits_bn !== undefined) {
      patch.benefitsBn = String(b.benefitsBn ?? b.benefits_bn).trim().slice(0, 1000);
    }
    if (b.benefitsEn !== undefined || b.benefits_en !== undefined) {
      patch.benefitsEn = String(b.benefitsEn ?? b.benefits_en).trim().slice(0, 1000);
    }
    if (b.dosageEn !== undefined || b.dosage_en !== undefined) {
      patch.dosageEn = String(b.dosageEn ?? b.dosage_en).trim().slice(0, 400);
    }
    if (b.warningBn !== undefined || b.warning_bn !== undefined) {
      patch.warningBn = String(b.warningBn ?? b.warning_bn).trim().slice(0, 500);
    }
    if (b.warningEn !== undefined || b.warning_en !== undefined) {
      patch.warningEn = String(b.warningEn ?? b.warning_en).trim().slice(0, 500);
    }
    if (b.displayLangMode !== undefined || b.display_lang_mode !== undefined) {
      patch.displayLangMode = sanitizeLangMode(b.displayLangMode ?? b.display_lang_mode);
    }

    const [updated] = await db.update(products).set(patch).where(eq(products.id, id)).returning();
    let vendorName = 'PRACHIN 360';
    if (updated.vendorId) {
      const [v] = await db.select().from(vendors).where(eq(vendors.id, updated.vendorId)).limit(1);
      if (v) vendorName = v.shopNameBn;
    }

    await Promise.allSettled([
      pushVendorEvent({
        eventType: 'vendor.product_updated',
        vendorId: updated.vendorId ?? null,
        shopNameBn: vendorName,
        productId: updated.id,
        productName: updated.name,
        actorUid: req.user!.uid,
        actorRole: isSuperAdminUser(req.user) ? 'super_admin' : 'vendor',
        summary: `পণ্য আপডেট: "${updated.name}" (${updated.category} · ৳${updated.price}) — ${vendorName}`,
      }),
      logPlatformAudit({
        actorUid: req.user!.uid,
        actorRole: isSuperAdminUser(req.user) ? 'super_admin' : 'vendor',
        eventType: 'vendor.product_updated',
        resourceType: 'product',
        resourceId: String(updated.id),
        summary: `পণ্য আপডেট হয়েছে: ${updated.name}`,
        metadata: { vendorId: updated.vendorId, vendorName, category: updated.category, price: updated.price },
      }),
    ]);

    res.json({ product: stripInternalProductFields({ ...updated, vendorName }) });
  } catch (err) {
    handleServerError(res, err, 'পণ্য আপডেট করা যায়নি।');
  }
});

app.post('/api/products/bulk', requireAuth, requireSuperAdmin, async (req: AuthRequest, res) => {
  try {
    await ensureSeedData();
    const rawItems = Array.isArray(req.body.items) ? req.body.items : [];
    if (rawItems.length === 0) {
      res.status(400).json({ error: 'কমপক্ষে একটি প্রোডাক্ট তথ্য দিন।' });
      return;
    }
    if (rawItems.length > 2500) {
      res.status(400).json({ error: 'একবারে সর্বোচ্চ ২,৫০০টি প্রোডাক্ট আপডেট করা যাবে।' });
      return;
    }

    const existingVendors = await db.select().from(vendors).limit(1);
    const defaultVendorId = existingVendors[0]?.id ?? null;
    const ownerUid = getActorUid(req, req.body.guestId);
    const tones = ['emerald', 'amber', 'crimson', 'slate'] as const;

    const prepared: Array<typeof products.$inferInsert> = [];
    for (let idx = 0; idx < rawItems.length; idx++) {
      const item = (rawItems[idx] || {}) as Record<string, unknown>;
      const name = String(item.name || '').trim().slice(0, 140);
      if (!name) continue;
      const serialNumber = Math.max(0, Math.round(Number(item.serialNumber) || 0));
      const slugBase = String(item.slug || '').trim().toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 60);
        const hash = crypto.createHash('md5').update(name).digest('hex').slice(0, 8);
        const slug =
          slugBase ||
          (serialNumber > 0
            ? `supplement-${String(serialNumber).padStart(3, '0')}`
            : `bulk-${hash}-${idx}`);
        const price = Math.max(1, Math.round(Number(item.price) || 500));
        const oldPrice = Math.max(price, Math.round(Number(item.oldPrice) || Math.round(price * 1.2)));
        const discountPercent = oldPrice > price ? Math.round(((oldPrice - price) / oldPrice) * 100) : 0;
        const formType = String(item.formType || 'ট্যাবলেট').trim().slice(0, 80);
        const category = String(item.category || 'ফুড সাপ্লিমেন্ট').trim().slice(0, 80);
        const details = String(item.details || '').trim().slice(0, 2000);
        const dosagePrimary = String(item.dosagePrimary || '').trim().slice(0, 200);
        const dosageMax = String(item.dosageMax || '').trim().slice(0, 240);
        const whyBuy = String(item.whyBuy || item.shortDesc || '').trim().slice(0, 300);
        const contactName = String(item.contactName || 'হাকিম কবিরাজ আব্দুস সালাম').trim().slice(0, 100);
        const contactPhone = String(item.contactPhone || '').trim().slice(0, 30);
        const imageUrls = Array.isArray(item.imageUrls)
          ? sanitizeStringArray(item.imageUrls, 12, true)
          : String(item.imageUrls || '')
              .split(',')
              .map((u) => sanitizeSafeUrl(u))
              .filter(Boolean)
              .slice(0, 12);
        const imageDescriptions = sanitizeStringArray(item.imageDescriptions, 6, false);
        const videoUrl = sanitizeSafeUrl(item.videoUrl);
        const youtubeUrl = sanitizeSafeUrl(item.youtubeUrl);
        const facebookUrl = sanitizeSafeUrl(item.facebookUrl);
        const tiktokUrl = sanitizeSafeUrl(item.tiktokUrl);
        const businessUrl = sanitizeSafeUrl(item.businessUrl);
        const useDirectLinkOnly = Boolean(item.useDirectLinkOnly);
        const extraLinks = sanitizeExtraLinks(item.extraLinks);
        const stock = Math.max(0, Math.round(Number(item.stock ?? 100)));
        const active = item.active === false || String(item.active).toLowerCase() === 'false' ? false : true;

        prepared.push({
          vendorId: defaultVendorId,
          ownerUid,
          slug,
          serialNumber,
          name,
          formType,
          category,
          price,
          oldPrice,
          discountPercent,
          shortDesc: whyBuy || details.slice(0, 160),
          details,
          dosagePrimary,
          dosageMax,
          whyBuy,
          contactName,
          contactPhone,
          imageUrls,
          imageDescriptions,
          videoUrl,
          youtubeUrl,
          facebookUrl,
          tiktokUrl,
          businessUrl,
          useDirectLinkOnly,
          extraLinks,
          giftNote: String(item.giftNote || '').trim().slice(0, 120),
          badgeText: discountPercent > 0 ? `${discountPercent}% ছাড়` : '',
          accentTone: tones.includes(item.accentTone as (typeof tones)[number])
            ? (item.accentTone as string)
            : tones[idx % tones.length],
          whatsappNumber: '',
          titleBn: String(item.titleBn ?? item.title_bn ?? name).trim().slice(0, 180),
          titleEn: String(item.titleEn ?? item.title_en ?? '').trim().slice(0, 180),
          formulaBn: String(item.formulaBn ?? item.formula_bn ?? '').trim().slice(0, 1000),
          formulaEn: String(item.formulaEn ?? item.formula_en ?? '').trim().slice(0, 1000),
          efficacyBn: String(item.efficacyBn ?? item.efficacy_bn ?? '').trim().slice(0, 1000),
          efficacyEn: String(item.efficacyEn ?? item.efficacy_en ?? '').trim().slice(0, 1000),
          benefitsBn: String(item.benefitsBn ?? item.benefits_bn ?? whyBuy).trim().slice(0, 1000),
          benefitsEn: String(item.benefitsEn ?? item.benefits_en ?? '').trim().slice(0, 1000),
          dosageEn: String(item.dosageEn ?? item.dosage_en ?? '').trim().slice(0, 400),
          warningBn: String(item.warningBn ?? item.warning_bn ?? '').trim().slice(0, 500),
          warningEn: String(item.warningEn ?? item.warning_en ?? '').trim().slice(0, 500),
          displayLangMode: sanitizeLangMode(item.displayLangMode ?? item.display_lang_mode ?? req.body.defaultLangMode),
          stock,
          active,
          updatedAt: new Date(),
        });
    }

    // Deduplicate by slug within batch so Postgres ON CONFLICT never hits the same row twice
    const uniqueBySlug = new Map<string, typeof products.$inferInsert>();
    for (const row of prepared) {
      uniqueBySlug.set(row.slug, row);
    }
    const deduped = Array.from(uniqueBySlug.values());

    const chunkSize = 100;
    for (let i = 0; i < deduped.length; i += chunkSize) {
      const chunk = deduped.slice(i, i + chunkSize);
      await db
        .insert(products)
        .values(chunk)
        .onConflictDoUpdate({
          target: products.slug,
          set: {
            serialNumber: sql`excluded.serial_number`,
            name: sql`excluded.name`,
            formType: sql`excluded.form_type`,
            category: sql`excluded.category`,
            price: sql`excluded.price`,
            oldPrice: sql`excluded.old_price`,
            discountPercent: sql`excluded.discount_percent`,
            shortDesc: sql`excluded.short_desc`,
            details: sql`excluded.details`,
            dosagePrimary: sql`excluded.dosage_primary`,
            dosageMax: sql`excluded.dosage_max`,
            whyBuy: sql`excluded.why_buy`,
            contactName: sql`excluded.contact_name`,
            contactPhone: sql`excluded.contact_phone`,
            imageUrls: sql`CASE WHEN jsonb_array_length(excluded.image_urls) > 0 THEN excluded.image_urls ELSE ${products.imageUrls} END`,
            imageDescriptions: sql`CASE WHEN jsonb_array_length(excluded.image_descriptions) > 0 THEN excluded.image_descriptions ELSE ${products.imageDescriptions} END`,
            videoUrl: sql`CASE WHEN excluded.video_url <> '' THEN excluded.video_url ELSE ${products.videoUrl} END`,
            youtubeUrl: sql`CASE WHEN excluded.youtube_url <> '' THEN excluded.youtube_url ELSE ${products.youtubeUrl} END`,
            facebookUrl: sql`CASE WHEN excluded.facebook_url <> '' THEN excluded.facebook_url ELSE ${products.facebookUrl} END`,
            tiktokUrl: sql`CASE WHEN excluded.tiktok_url <> '' THEN excluded.tiktok_url ELSE ${products.tiktokUrl} END`,
            businessUrl: sql`CASE WHEN excluded.business_url <> '' THEN excluded.business_url ELSE ${products.businessUrl} END`,
            useDirectLinkOnly: sql`excluded.use_direct_link_only`,
            badgeText: sql`excluded.badge_text`,
            titleBn: sql`CASE WHEN excluded.title_bn <> '' THEN excluded.title_bn ELSE ${products.titleBn} END`,
            titleEn: sql`CASE WHEN excluded.title_en <> '' THEN excluded.title_en ELSE ${products.titleEn} END`,
            formulaBn: sql`CASE WHEN excluded.formula_bn <> '' THEN excluded.formula_bn ELSE ${products.formulaBn} END`,
            formulaEn: sql`CASE WHEN excluded.formula_en <> '' THEN excluded.formula_en ELSE ${products.formulaEn} END`,
            efficacyBn: sql`CASE WHEN excluded.efficacy_bn <> '' THEN excluded.efficacy_bn ELSE ${products.efficacyBn} END`,
            efficacyEn: sql`CASE WHEN excluded.efficacy_en <> '' THEN excluded.efficacy_en ELSE ${products.efficacyEn} END`,
            benefitsBn: sql`CASE WHEN excluded.benefits_bn <> '' THEN excluded.benefits_bn ELSE ${products.benefitsBn} END`,
            benefitsEn: sql`CASE WHEN excluded.benefits_en <> '' THEN excluded.benefits_en ELSE ${products.benefitsEn} END`,
            dosageEn: sql`CASE WHEN excluded.dosage_en <> '' THEN excluded.dosage_en ELSE ${products.dosageEn} END`,
            warningBn: sql`CASE WHEN excluded.warning_bn <> '' THEN excluded.warning_bn ELSE ${products.warningBn} END`,
            warningEn: sql`CASE WHEN excluded.warning_en <> '' THEN excluded.warning_en ELSE ${products.warningEn} END`,
            displayLangMode: sql`excluded.display_lang_mode`,
            stock: sql`excluded.stock`,
            active: sql`excluded.active`,
            updatedAt: new Date(),
          },
        });
    }

    const [allRows, vendorRows] = await Promise.all([
      db.select().from(products).orderBy(asc(products.serialNumber), asc(products.id)),
      db.select().from(vendors),
    ]);
    const vendorMap = new Map(vendorRows.map((v) => [v.id, v.shopNameBn]));

    res.json({
      processed: deduped.length,
      total: allRows.length,
      products: allRows.map((p) => ({
        ...p,
        vendorName: (p.vendorId && vendorMap.get(p.vendorId)) || 'PRACHIN 360',
      })),
    });
  } catch (err) {
    handleServerError(res, err, 'বাল্ক প্রোডাক্ট আপডেট করতে সমস্যা হয়েছে।');
  }
});

app.post('/api/products/seed-supplements', requireAuth, requireSuperAdmin, async (_req, res) => {
  try {
    await ensureSeedData();
    const seeded = await seedAllSupplements();
    const [allRows, vendorRows] = await Promise.all([
      db.select().from(products).orderBy(asc(products.serialNumber), asc(products.id)),
      db.select().from(vendors),
    ]);
    const vendorMap = new Map(vendorRows.map((v) => [v.id, v.shopNameBn]));
    res.json({
      seeded,
      total: allRows.length,
      products: allRows.map((p) => ({
        ...p,
        vendorName: (p.vendorId && vendorMap.get(p.vendorId)) || 'PRACHIN 360',
      })),
    });
  } catch (err) {
    handleServerError(res, err, '১০০টি ফুড সাপ্লিমেন্ট সিড করা যায়নি।');
  }
});

app.delete('/api/products/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'সঠিক পণ্য আইডি নয়।' });
      return;
    }
    const [existing] = await db.select().from(products).where(eq(products.id, id)).limit(1);
    if (!existing) {
      res.status(404).json({ error: 'পণ্য পাওয়া যায়নি।' });
      return;
    }
    if (!isSuperAdminUser(req.user)) {
      res.status(403).json({
        error: 'পণ্য সেভ হওয়ার পর সরাসরি ডিলিট করা যাবে না। ডিলিট করতে সুপার অ্যাডমিনের সাথে যোগাযোগ করুন।',
        code: 'VENDOR_DELETE_LOCKED',
      });
      return;
    }

    await db
      .update(products)
      .set({ active: false, publishStatus: 'archived', updatedAt: new Date() })
      .where(eq(products.id, id));

    const archived = await pushRecycleBinItem({
      tenantId: existing.tenantId ?? 1,
      entityType: 'product',
      entityId: existing.id,
      entityUid: existing.slug,
      titleSnapshot: existing.name,
      subtitleSnapshot: existing.slug,
      originalParentPath: '/products',
      snapshotJson: {
        id: existing.id,
        slug: existing.slug,
        name: existing.name,
        category: existing.category,
        price: existing.price,
        stock: existing.stock,
        previousPublishStatus: existing.publishStatus,
      },
      deletedByUid: req.user!.uid,
      deletedByRole: isSuperAdminUser(req.user) ? 'super_admin' : 'vendor',
    });

    res.json({ deletedId: id, archived: true, recycleBinId: archived.id, expiresAt: archived.expiresAt });
  } catch (err) {
    handleServerError(res, err, 'পণ্য রিসাইকেল বিনে পাঠানো যায়নি।');
  }
});

// ==================== ORDERS ====================
app.get('/api/orders', optionalAuth, async (req: AuthRequest, res) => {
  try {
    await ensureSeedData();
    const isAdmin = isSuperAdminUser(req.user);
    const strictUid = getStrictActorUid(req);
    const rows = isAdmin
      ? await db.select().from(orders).orderBy(desc(orders.createdAt)).limit(200)
      : strictUid
        ? await db
            .select()
            .from(orders)
            .where(eq(orders.userUid, strictUid))
            .orderBy(desc(orders.createdAt))
            .limit(50)
        : [];
    res.json({ orders: rows });
  } catch (err) {
    handleServerError(res, err, 'অর্ডার তালিকা লোড করা যায়নি।');
  }
});

app.post('/api/orders', optionalAuth, async (req: AuthRequest, res) => {
  try {
    await ensureSeedData();
    const actorUid = getStrictActorUid(req, req.body?.guestId) || getActorUid(req, req.body?.guestId);
    const rawProductId = req.body?.productId ? Number(req.body.productId) : null;
    const productId = rawProductId && Number.isInteger(rawProductId) && rawProductId > 0 ? rawProductId : null;
    const rawQty = Number(req.body?.quantity);
    if (!Number.isInteger(rawQty) || rawQty < 1 || rawQty > 99) {
      res.status(400).json({ error: 'পণ্যের পরিমাণ অবশ্যই ১ থেকে ৯৯-এর মধ্যে পূর্ণসংখ্যা হতে হবে।' });
      return;
    }
    const quantity = rawQty;

    const customerName = String(req.body?.customerName || '').trim().slice(0, 100);
    const phoneCheck = normalizeAndValidateBdPhone(req.body?.customerPhone);
    const ageCheck = validateOptionalAge(req.body?.customerAge);
    const emailCheck = validateOptionalEmail(req.body?.customerEmail);
    const customerAddress = String(req.body?.customerAddress || '').trim().slice(0, 300);
    const division = String(req.body?.division || '').trim().slice(0, 60);
    const district = String(req.body?.district || '').trim().slice(0, 60);
    const upazila = String(req.body?.upazila || '').trim().slice(0, 60);
    const variantNote = String(req.body?.variantNote || '').trim().slice(0, 120);
    const rawDelivery = Number(req.body?.deliveryCharge);
    const deliveryCharge = Number.isFinite(rawDelivery) && rawDelivery >= 0 && rawDelivery <= 2000 ? Math.round(rawDelivery) : 0;
    const idempotencyKey = String(req.body?.idempotencyKey || '').trim().slice(0, 80);
    const landingPageIdRaw = req.body?.landingPageId ? Number(req.body.landingPageId) : null;
    const landingPageId = landingPageIdRaw && Number.isInteger(landingPageIdRaw) && landingPageIdRaw > 0 ? landingPageIdRaw : null;
    const landingSlug = String(req.body?.landingSlug || '').trim().slice(0, 80);
    const issueNote = String(req.body?.issueNote || '').trim().slice(0, 400);
    const paymentMethod = String(req.body?.paymentMethod || 'ক্যাশ অন ডেলিভারি').trim().slice(0, 120);

    if (!customerName || customerName.length < 2) {
      res.status(400).json({ error: 'সঠিক নাম লিখুন।' });
      return;
    }
    if (!phoneCheck.valid) {
      res.status(400).json({ error: 'সঠিক বাংলাদেশি মোবাইল নম্বর দিন (যেমন: 017XXXXXXXX)।' });
      return;
    }
    if (!ageCheck.valid) {
      res.status(400).json({ error: ageCheck.error || 'বয়স অবশ্যই ১ থেকে ১২০-এর মধ্যে হতে হবে।' });
      return;
    }
    if (!emailCheck.valid) {
      res.status(400).json({ error: 'সঠিক ইমেইল ঠিকানা লিখুন অথবা ঘরটি খালি রাখুন।' });
      return;
    }
    if (!customerAddress || customerAddress.length < 5) {
      res.status(400).json({ error: 'সম্পূর্ণ ডেলিভারি ঠিকানা লিখুন।' });
      return;
    }

    // Duplicate submission protection (idempotencyKey or same phone+product within 25 seconds)
    if (idempotencyKey) {
      const [dup] = await db
        .select()
        .from(orders)
        .where(eq(orders.idempotencyKey, idempotencyKey))
        .limit(1);
      if (dup) {
        res.status(200).json({ order: dup, deduplicated: true });
        return;
      }
    } else if (productId) {
      const recentCutoff = new Date(Date.now() - 25_000);
      const [recentDup] = await db
        .select()
        .from(orders)
        .where(
          and(
            eq(orders.customerPhone, phoneCheck.normalized),
            eq(orders.productId, productId),
            sql`${orders.createdAt} >= ${recentCutoff}`,
          ),
        )
        .limit(1);
      if (recentDup) {
        res.status(200).json({ order: recentDup, deduplicated: true });
        return;
      }
    }

    const initialStatus = getInitialOrderStatus(paymentMethod);
    const orderCode = `ORD-${Math.floor(100000 + Math.random() * 900000)}-${crypto.randomBytes(1).toString('hex').toUpperCase()}`;

    const txResult = await db.transaction(async (tx) => {
      if (!productId) {
        return { error: 'পণ্য নির্বাচন করা আবশ্যক।', status: 400 as const };
      }

      const [prod] = await tx.select().from(products).where(eq(products.id, productId)).limit(1);
      if (!prod || !prod.active) {
        return { error: 'নির্বাচিত পণ্যটি বর্তমানে পাওয়া যাচ্ছে না।', status: 404 as const };
      }

      // Atomic stock check & decrement inside transaction to prevent overselling
      const [decremented] = await tx
        .update(products)
        .set({
          stock: sql`${products.stock} - ${quantity}`,
          updatedAt: new Date(),
        })
        .where(and(eq(products.id, prod.id), sql`${products.stock} >= ${quantity}`))
        .returning({ id: products.id, stock: products.stock });

      if (!decremented) {
        return {
          error: `পর্যাপ্ত স্টক নেই। বর্তমানে স্টকে আছে ${prod.stock}টি।`,
          status: 409 as const,
        };
      }

      const unitPrice = prod.price;
      const totalPrice = unitPrice * quantity + deliveryCharge;
      const composedAddress = [customerAddress, upazila, district, division].filter(Boolean).join(', ');

      const [created] = await tx
        .insert(orders)
        .values({
          orderCode,
          userUid: actorUid,
          productId: prod.id,
          vendorId: prod.vendorId,
          productName: variantNote ? `${prod.name} (${variantNote})` : prod.name,
          quantity,
          unitPrice,
          totalPrice,
          customerName,
          customerPhone: phoneCheck.normalized,
          customerAge: ageCheck.normalized,
          customerAddress: composedAddress.slice(0, 350),
          issueNote,
          paymentMethod,
          status: initialStatus,
          idempotencyKey,
          division,
          district,
          upazila,
          variantNote,
          deliveryCharge,
          landingPageId,
          landingSlug,
        })
        .returning();

      return { order: created, remainingStock: decremented.stock };
    });

    if (txResult.error || !txResult.order) {
      res.status(txResult.status ?? 400).json({ error: txResult.error || 'অর্ডার তৈরি করা যায়নি।' });
      return;
    }

    const createdOrder = txResult.order;

    // Record real landing page order conversion event if linked
    if (landingPageId || landingSlug) {
      try {
        let lpId = landingPageId;
        if (!lpId && landingSlug) {
          const [lp] = await db.select({ id: landingPages.id }).from(landingPages).where(eq(landingPages.slug, landingSlug)).limit(1);
          lpId = lp?.id ?? null;
        }
        if (lpId) {
          await db.insert(landingPageEvents).values({
            landingPageId: lpId,
            visitorHash: crypto.createHash('sha256').update(actorUid).digest('hex').slice(0, 24),
            eventType: 'order',
            deviceType: String(req.body?.deviceType || 'web').slice(0, 20),
            campaignSource: String(req.body?.campaignSource || 'landing').slice(0, 60),
            orderCode: createdOrder.orderCode,
            orderAmount: createdOrder.totalPrice,
          });
        }
      } catch {
        // Non-fatal analytics write
      }
    }

    // Non-blocking notification pipeline (Admin email + Customer email + Meta WhatsApp Cloud API)
    notifyNewOrder({
      orderCode: createdOrder.orderCode,
      productName: createdOrder.productName,
      quantity: createdOrder.quantity,
      unitPrice: createdOrder.unitPrice,
      totalPrice: createdOrder.totalPrice,
      customerName: createdOrder.customerName,
      customerPhone: createdOrder.customerPhone,
      customerEmail: emailCheck.normalized || undefined,
      customerAddress: createdOrder.customerAddress,
      customerAge: createdOrder.customerAge || undefined,
      issueNote: createdOrder.issueNote || undefined,
      paymentMethod: createdOrder.paymentMethod,
      status: createdOrder.status,
    }).catch((err) => {
      console.error('Order notification dispatch error (non-blocking):', err);
    });

    res.status(201).json({
      order: createdOrder,
      remainingStock: txResult.remainingStock,
      paymentMode: initialStatus === 'Pending Payment' ? 'sandbox_pending_verification' : 'cod',
    });
  } catch (err) {
    handleServerError(res, err, 'অর্ডার জমা দেওয়া যায়নি। আবার চেষ্টা করুন।');
  }
});

app.patch('/api/orders/:id', requireAuth, requireSuperAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'সঠিক অর্ডার আইডি নয়।' });
      return;
    }

    const [existing] = await db.select().from(orders).where(eq(orders.id, id)).limit(1);
    if (!existing) {
      res.status(404).json({ error: 'অর্ডার পাওয়া যায়নি।' });
      return;
    }

    const allowedStatuses = [
      'Pending',
      'Pending Confirmation',
      'Pending Payment',
      'Confirmed',
      'Confirmed (24-72h)',
      'Courier Booked',
      'Delivered',
      'Cancelled',
    ];
    const ORDER_TRANSITIONS: Record<string, string[]> = {
      Pending: ['Pending Confirmation', 'Pending Payment', 'Confirmed', 'Confirmed (24-72h)', 'Courier Booked', 'Cancelled'],
      'Pending Confirmation': ['Pending Payment', 'Confirmed', 'Confirmed (24-72h)', 'Courier Booked', 'Cancelled'],
      'Pending Payment': ['Confirmed', 'Confirmed (24-72h)', 'Cancelled'],
      Confirmed: ['Confirmed (24-72h)', 'Courier Booked', 'Delivered', 'Cancelled'],
      'Confirmed (24-72h)': ['Confirmed', 'Courier Booked', 'Delivered', 'Cancelled'],
      'Courier Booked': ['Delivered', 'Cancelled'],
      Delivered: [],
      Cancelled: ['Pending Confirmation'],
    };

    const requestedStatus = allowedStatuses.includes(req.body?.status) ? req.body.status : existing.status;
    if (requestedStatus !== existing.status) {
      const allowedNext = ORDER_TRANSITIONS[existing.status] ?? allowedStatuses;
      if (!allowedNext.includes(requestedStatus)) {
        res.status(409).json({
          error: `"${existing.status}" অবস্থা থেকে "${requestedStatus}" অবস্থায় পরিবর্তন করা যাবে না।`,
        });
        return;
      }
    }

    const courier = typeof req.body?.courier === 'string' ? req.body.courier.slice(0, 60) : existing.courier;
    const trackingId =
      typeof req.body?.trackingId === 'string' && req.body.trackingId.trim()
        ? req.body.trackingId.trim().slice(0, 80)
        : existing.trackingId;

    const actorAdminUid = req.user?.uid || 'super_admin';
    const orderSourceChannel: SourceChannel = existing.paymentMethod.includes('ক্যাশ') || existing.paymentMethod.toLowerCase().includes('cash')
      ? 'CASH'
      : 'MFS';

    const updated = await db.transaction(async (tx) => {
      // Restore inventory stock when transitioning into Cancelled from a non-cancelled order
      if (requestedStatus === 'Cancelled' && existing.status !== 'Cancelled' && existing.productId) {
        await tx
          .update(products)
          .set({
            stock: sql`${products.stock} + ${existing.quantity}`,
            updatedAt: new Date(),
          })
          .where(eq(products.id, existing.productId));
      }

      // Record balanced double-entry revenue & collection pair when order transitions to Delivered (cash/MFS collected)
      if (requestedStatus === 'Delivered' && existing.status !== 'Delivered' && existing.totalPrice > 0) {
        const [alreadyLedgered] = await tx
          .select({ id: financialLedgers.id })
          .from(financialLedgers)
          .where(and(eq(financialLedgers.orderId, existing.id), eq(financialLedgers.ledgerType, 'company_payment')))
          .limit(1);
        if (!alreadyLedgered) {
          const ordRef = `ORD-SETTLE-${existing.orderCode}`;
          await tx.insert(financialLedgers).values([
            {
              tenantId: existing.tenantId,
              ledgerType: 'order_collection_clearing',
              entryRef: `${ordRef}-DR`,
              userUid: existing.userUid,
              direction: 'debit',
              amount: existing.totalPrice,
              previousBalance: 0,
              newBalance: 0,
              orderId: existing.id,
              paymentGatewayRef: existing.trackingId || existing.orderCode,
              reason: `Order ${existing.orderCode} (${existing.paymentMethod}) collection clearing`,
              adminUid: actorAdminUid,
              status: 'verified',
              metaJson: {
                currency: 'BDT',
                idempotencyKey: ordRef,
                sourceChannel: orderSourceChannel,
                orderCode: existing.orderCode,
                pairedEntryRef: `${ordRef}-CR`,
              },
            },
            {
              tenantId: existing.tenantId,
              ledgerType: 'company_payment',
              entryRef: `${ordRef}-CR`,
              userUid: 'platform',
              direction: 'credit',
              amount: existing.totalPrice,
              previousBalance: 0,
              newBalance: 0,
              orderId: existing.id,
              paymentGatewayRef: existing.trackingId || existing.orderCode,
              reason: `Order ${existing.orderCode} delivered & settled (${existing.productName})`,
              adminUid: actorAdminUid,
              status: 'verified',
              metaJson: {
                currency: 'BDT',
                idempotencyKey: ordRef,
                sourceChannel: orderSourceChannel,
                orderCode: existing.orderCode,
                pairedEntryRef: `${ordRef}-DR`,
              },
            },
          ]);
        }
      }

      const [row] = await tx
        .update(orders)
        .set({
          status: requestedStatus,
          courier,
          trackingId,
          updatedAt: new Date(),
        })
        .where(eq(orders.id, id))
        .returning();
      return row;
    });

    if (requestedStatus === 'Delivered' && existing.status !== 'Delivered' && existing.totalPrice > 0) {
      recordSettlementEntry({
        txRef: `ORD-SETTLE-${existing.orderCode}`,
        userUid: existing.userUid,
        ledgerType: 'company_payment',
        sourceChannel: orderSourceChannel,
        gatewayTxnId: existing.trackingId || existing.orderCode,
        idempotencyKey: `ORD-SETTLE-${existing.orderCode}`,
        amountBdt: existing.totalPrice,
        status: 'SETTLED',
        counterparty: existing.customerPhone || existing.customerName,
      }).catch(() => {});
    }

    if (requestedStatus === 'Courier Booked') {
      await setCourierState(id, 'booked', '', actorAdminUid);
    }

    res.json({ order: updated, stockRestored: requestedStatus === 'Cancelled' && existing.status !== 'Cancelled' && Boolean(existing.productId) });
  } catch (err) {
    handleServerError(res, err, 'অর্ডার স্ট্যাটাস আপডেট করা যায়নি।');
  }
});

// ==================== WALLET & FINTECH TRANSACTIONS ====================
app.get('/api/wallet/bonus-policy', async (_req, res) => {
  try {
    const policy = await getWelcomeBonusPolicy();
    res.json({ policy });
  } catch (err) {
    handleServerError(res, err, 'ওয়েলকাম বোনাস নীতি লোড করা যায়নি।');
  }
});

const handleUpdateBonusPolicy = async (req: AuthRequest, res: express.Response) => {
  try {
    const updated = await saveWelcomeBonusPolicy(req.body || {}, req.user?.uid || 'admin');
    await logPlatformAudit({
      tenantId: 1,
      actorUid: req.user?.uid || 'admin',
      actorEmail: req.user?.email,
      eventType: 'wallet.bonus_policy_updated',
      resourceType: 'welcome_bonus_policy',
      resourceId: 'global',
      summary: `Welcome bonus policy updated (enabled=${updated.welcomeBonusEnabled}, points=${updated.bonusPoints})`,
      metadata: updated as unknown as Record<string, unknown>,
    });
    res.json({ policy: updated });
  } catch (err) {
    handleServerError(res, err, 'ওয়েলকাম বোনাস নীতি সংরক্ষণ করা যায়নি।');
  }
};
app.put('/api/wallet/bonus-policy', requireAuth, requireSuperAdmin, handleUpdateBonusPolicy);
app.patch('/api/wallet/bonus-policy', requireAuth, requireSuperAdmin, handleUpdateBonusPolicy);

app.post('/api/wallet/welcome-bonus/claim', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    await upsertUser(uid, req.user?.email ?? '', req.user?.name, Boolean(req.user?.email_verified));
    const bonus = await maybeGrantWelcomeBonusToNewUser(uid, Boolean(req.user?.email_verified), true);
    if (!bonus.granted) {
      if (bonus.reason === 'ALREADY_CLAIMED') {
        res.status(409).json({
          error: 'আপনি ইতিমধ্যেই ১০-পয়েন্ট ওয়েলকাম বোনাস সংগ্রহ করেছেন।',
          code: 'ALREADY_CLAIMED',
        });
        return;
      }
      if (bonus.reason === 'POLICY_DISABLED') {
        res.status(403).json({
          error: 'ওয়েলকাম বোনাস বর্তমানে বন্ধ রয়েছে।',
          code: 'WELCOME_BONUS_DISABLED',
        });
        return;
      }
      if (bonus.reason === 'EMAIL_UNVERIFIED') {
        res.status(403).json({
          error: 'বোনাস সংগ্রহের জন্য ইমেইল ভেরিফাই করা আবশ্যক।',
          code: 'EMAIL_UNVERIFIED',
        });
        return;
      }
      res.status(400).json({ error: 'ওয়েলকাম বোনাস সংগ্রহ করা যায়নি।', code: bonus.reason });
      return;
    }
    const [u] = await db
      .select({ walletBalance: users.walletBalance, availablePoints: users.availablePoints })
      .from(users)
      .where(eq(users.uid, uid))
      .limit(1);
    res.status(201).json({
      granted: true,
      points: bonus.points,
      txRef: bonus.txRef,
      txType: 'WELCOME_BONUS',
      walletBalance: u?.walletBalance ?? 0,
      availablePoints: u?.availablePoints ?? 0,
    });
  } catch (err) {
    handleServerError(res, err, 'ওয়েলকাম বোনাস সংগ্রহ ব্যর্থ হয়েছে।');
  }
});

app.get('/api/wallet', optionalAuth, async (req: AuthRequest, res) => {
  try {
    await ensureSeedData();
    const actorUid = getActorUid(req);
    const txRows = await db
      .select()
      .from(walletTransactions)
      .where(eq(walletTransactions.userUid, actorUid))
      .orderBy(desc(walletTransactions.createdAt))
      .limit(50);

    let balance = 0;
    let availablePoints = 0;
    let balanceDisplayAllowed = false;
    let balanceDisplayReason: string = 'pending_permission';
    if (req.user?.uid) {
      const profile = await upsertUser(
        req.user.uid,
        req.user.email ?? '',
        req.user.name,
        Boolean(req.user.email_verified),
      );
      const disp = await resolveBalanceDisplayForUser({
        uid: profile.uid,
        role: profile.role,
        hierarchyTier: profile.hierarchyTier,
        walletBalance: profile.walletBalance,
        availablePoints: profile.availablePoints,
        earnedPoints: profile.earnedPoints,
        isSuperAdminEmail: isSuperAdminUser(req.user),
      });
      balanceDisplayAllowed = disp.allowed;
      balanceDisplayReason = disp.reason;
      balance = disp.allowed ? profile.walletBalance : 0;
      availablePoints = disp.allowed ? profile.availablePoints : 0;
    } else {
      for (const tx of txRows) {
        if (tx.direction === 'credit') balance += tx.amount;
        else if (tx.direction === 'debit') balance -= tx.amount + tx.fee;
      }
      if (balance < 0) balance = 0;
    }

    const bonusPolicy = await getWelcomeBonusPolicy();
    res.json({
      balance,
      availablePoints,
      balanceDisplayAllowed,
      balanceDisplayReason,
      bonusPolicy,
      transactions: txRows,
    });
  } catch (err) {
    handleServerError(res, err, 'ওয়ালেট তথ্য লোড করা যায়নি।');
  }
});

app.post('/api/wallet/tx', requireAuth, async (req: AuthRequest, res) => {
  try {
    await ensureSeedData();
    const actorUid = req.user!.uid;

    // 1. Mandatory Idempotency-Key check
    const idempotencyKey = sanitizeIdempotencyKey(
      req.headers['idempotency-key'] || req.body?.idempotencyKey,
    );
    if (!idempotencyKey) {
      res.status(400).json({
        error: 'ডুপ্লিকেট লেনদেন রোধে Idempotency-Key আবশ্যক।',
        code: 'MISSING_IDEMPOTENCY_KEY',
      });
      return;
    }

    const txType = String(req.body?.txType || 'send_money').trim().slice(0, 40);
    if (!ALLOWED_WALLET_TX_TYPES.has(txType)) {
      res.status(400).json({ error: 'অননুমোদিত লেনদেনের ধরন।' });
      return;
    }
    const serviceName = String(req.body?.serviceName || 'লেনদেন').trim().slice(0, 80);
    const rawAmount = Number(req.body?.amount);
    if (!Number.isFinite(rawAmount) || !Number.isInteger(Math.round(rawAmount)) || Math.round(rawAmount) <= 0 || Math.round(rawAmount) > 500000) {
      res.status(400).json({ error: 'সঠিক টাকার পরিমাণ লিখুন (৳১ - ৳৫,০০,০০০)।' });
      return;
    }
    const amount = Math.round(rawAmount);
    if ((amount > 500 || txType === 'cash_out') && (await isUserMustChangePassword(actorUid))) {
      res.status(403).json({
        ok: false,
        code: 'MUST_CHANGE_PASSWORD',
        error: 'প্রথম লগইনের পাসওয়ার্ড পরিবর্তন না করা পর্যন্ত ৫০০ টাকার বেশি লেনদেন বা ক্যাশ-আউট বন্ধ রয়েছে।',
      });
      return;
    }
    const counterparty = String(req.body?.counterparty || '').trim().slice(0, 100);
    const note = String(req.body?.note || '').trim().slice(0, 200);
    const rawChannel = String(req.body?.sourceChannel || '').trim().toUpperCase();
    const sourceChannel: SourceChannel =
      txType === 'fund_transfer'
        ? 'INTERNAL'
        : rawChannel === 'CASH' || rawChannel === 'BANK' || rawChannel === 'MFS' || rawChannel === 'INTERNAL'
          ? (rawChannel as SourceChannel)
          : 'MFS';
    const gatewayTxnId = String(req.body?.gatewayTxnId || req.body?.paymentGatewayRef || '').trim().slice(0, 80);

    if (!isValidRecipientIdentifier(counterparty)) {
      res.status(400).json({
        error: 'প্রাপকের সঠিক নম্বর বা বৈধ PC-... আইডি লিখুন।',
        code: 'INVALID_RECIPIENT',
      });
      return;
    }

    const senderProfile = await upsertUser(
      actorUid,
      req.user?.email ?? '',
      req.user?.name,
      Boolean(req.user?.email_verified),
    );

    // 2. Block self-transfer on transfer/send/cash-out style operations
    const selfRecipient = isSelfRecipient(senderProfile, counterparty);
    if (
      (txType === 'send_money' || txType === 'fund_transfer' || txType === 'cash_out') &&
      selfRecipient
    ) {
      res.status(400).json({
        error: 'নিজের অ্যাকাউন্টে লেনদেন/ট্রান্সফার করা যাবে না।',
        code: 'INVALID_RECIPIENT',
      });
      return;
    }

    // 3. Payload-hashed idempotency check (retry returns cached response; conflict returns 409)
    const payloadHash = hashIdempotencyPayload({
      txType,
      amount,
      counterparty,
      note,
      sourceChannel,
      gatewayTxnId,
    });
    const idemCheck = await lookupIdempotencyRecord('wallet_tx', actorUid, idempotencyKey, payloadHash);
    if (idemCheck.state === 'CONFLICT') {
      res.status(409).json({
        error: 'একই Idempotency-Key ভিন্ন তথ্য দিয়ে পুনরায় ব্যবহার করা যাবে না।',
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

    const direction = resolveWalletTxDirection(txType);
    const fee = calculateWalletTxFee(txType, amount);
    const txRef = buildWalletIdempotencyTxRef(actorUid, idempotencyKey);

    // 4. Atomic transaction with PostgreSQL row-level FOR UPDATE lock (NO GREATEST(0, ...) clamping)
    const txOutcome = await db.transaction(async (tx) => {
      const lockRes = await tx.execute(
        sql`SELECT id, wallet_balance FROM users WHERE uid = ${actorUid} FOR UPDATE`,
      );
      const lockedRow = (lockRes.rows?.[0] ?? null) as { id?: number; wallet_balance?: number } | null;
      const lockedBalance = Number(lockedRow?.wallet_balance ?? 0);

      const [dupInTx] = await tx
        .select()
        .from(walletTransactions)
        .where(eq(walletTransactions.txRef, txRef))
        .limit(1);
      if (dupInTx) {
        return { ok: true as const, transaction: dupInTx, balance: lockedBalance, deduplicated: true };
      }

      let nextBalance = lockedBalance;
      if (direction === 'debit') {
        const [senderUser] = await tx
          .select({
            hierarchyTier: users.hierarchyTier,
            kycStatus: users.kycStatus,
            role: users.role,
          })
          .from(users)
          .where(eq(users.uid, actorUid))
          .limit(1);

        const securityEval = await evaluateTransferSecurityAndAntiTheft({
          senderUid: actorUid,
          senderTier: senderUser?.hierarchyTier || 'customer',
          senderKycStatus: senderUser?.kycStatus || 'Unverified',
          amount,
          currentAvailableBalance: lockedBalance,
          recipientIdentifier: counterparty || 'wallet_out',
          isCompanyAccount: senderUser?.hierarchyTier === 'company_ownership',
          isSuperAdmin: senderUser?.role === 'admin',
          isRootOwner: false,
          pendingApprovalId: typeof req.body?.pendingApprovalId === 'string' ? req.body.pendingApprovalId : undefined,
        });

        if (!securityEval.allowed) {
          return {
            ok: false as const,
            status: securityEval.statusCode as 400 | 403 | 409,
            code: securityEval.code,
            error: securityEval.error || 'আর্থিক নিরাপত্তা নীতিমালার কারণে লেনদেন প্রত্যাখ্যাত হয়েছে।',
          };
        }

        const requiredTotal = amount + fee;
        if (lockedBalance < requiredTotal) {
          return {
            ok: false as const,
            status: 409 as const,
            code: 'INSUFFICIENT_BALANCE',
            error: `পর্যাপ্ত ব্যালেন্স নেই। প্রয়োজন ৳${requiredTotal} (ফি ৳${fee} সহ), আপনার ব্যালেন্স ৳${lockedBalance}।`,
            required: requiredTotal,
            available: lockedBalance,
          };
        }
        const [debited] = await tx
          .update(users)
          .set({
            walletBalance: sql`${users.walletBalance} - ${requiredTotal}`,
            updatedAt: new Date(),
          })
          .where(and(eq(users.uid, actorUid), sql`${users.walletBalance} >= ${requiredTotal}`))
          .returning({ walletBalance: users.walletBalance });

        if (!debited) {
          return {
            ok: false as const,
            status: 409 as const,
            code: 'INSUFFICIENT_BALANCE',
            error: `পর্যাপ্ত ব্যালেন্স নেই। প্রয়োজন ৳${requiredTotal} (ফি ৳${fee} সহ), আপনার ব্যালেন্স ৳${lockedBalance}।`,
            required: requiredTotal,
            available: lockedBalance,
          };
        }
        nextBalance = debited.walletBalance;

        type RecipientLockRow = {
          uid: string;
          wallet_balance: number;
          display_name: string;
          company_user_id: string | null;
        };
        let creditedRecipient = false;
        let recipientRow: RecipientLockRow | null = null;

        // If sending money / merchant paying a registered PRACHIN user, atomically credit recipient
        if (txType === 'send_money' || txType === 'merchant_pay' || txType === 'fund_transfer') {
          const cleanCpDigits = counterparty.replace(/[\s-]/g, '');
          const matchedCard = await findGradePoolCard(counterparty);
          const lookupUid = matchedCard?.assignedUid || counterparty;
          const recRes = await tx.execute(
            sql`SELECT uid, wallet_balance, display_name, company_user_id
                FROM users
                WHERE uid = ${lookupUid}
                   OR UPPER(company_user_id) = UPPER(${counterparty})
                   OR digital_comm_number = ${counterparty}
                   OR qr_token = ${counterparty}
                   OR phone = ${cleanCpDigits}
                LIMIT 1
                FOR UPDATE`,
          );
          recipientRow = (recRes.rows?.[0] ?? null) as RecipientLockRow | null;
          if (recipientRow && recipientRow.uid !== actorUid) {
            creditedRecipient = true;
          }
        }

        const pairedCreditRef = creditedRecipient ? `${txRef}-CR` : `${txRef}-CLEARING-CR`;

        await tx.insert(financialLedgers).values({
          ledgerType: 'customer_wallet',
          entryRef: txRef,
          userUid: actorUid,
          direction: 'debit',
          amount: requiredTotal,
          previousBalance: lockedBalance,
          newBalance: nextBalance,
          paymentGatewayRef: gatewayTxnId,
          reason: `${serviceName} (${txType}) to ${counterparty || 'counterparty'}${note ? `: ${note}` : ''}`,
          adminUid: actorUid,
          status: 'verified',
          metaJson: {
            currency: 'BDT',
            idempotencyKey,
            sourceChannel,
            gatewayTxnId,
            txType,
            baseAmount: amount,
            fee,
            counterparty,
            pairedEntryRef: pairedCreditRef,
          },
        });

        if (creditedRecipient && recipientRow) {
          const recPrev = Number(recipientRow.wallet_balance || 0);
          const recNext = recPrev + amount;
          await tx
            .update(users)
            .set({
              walletBalance: recNext,
              updatedAt: new Date(),
            })
            .where(eq(users.uid, recipientRow.uid));

          await tx.insert(walletTransactions).values({
            txRef: `${txRef}-CR`,
            userUid: recipientRow.uid,
            txType: 'receive_money',
            serviceName: `${serviceName} (প্রাপ্ত)`,
            direction: 'credit',
            amount,
            fee: 0,
            counterparty: senderProfile.companyUserId || senderProfile.displayName || 'প্রেরক',
            note: note || `${senderProfile.displayName} থেকে প্রাপ্ত`,
            status: 'Completed',
          });

          await tx.insert(financialLedgers).values({
            ledgerType: 'customer_wallet',
            entryRef: `${txRef}-CR`,
            userUid: recipientRow.uid,
            direction: 'credit',
            amount,
            previousBalance: recPrev,
            newBalance: recNext,
            paymentGatewayRef: gatewayTxnId,
            reason: `Incoming ${txType} from ${senderProfile.companyUserId || actorUid}${note ? `: ${note}` : ''}`,
            adminUid: actorUid,
            status: 'verified',
            metaJson: {
              currency: 'BDT',
              idempotencyKey,
              sourceChannel,
              gatewayTxnId,
              txType: 'receive_money',
              senderUid: actorUid,
              baseAmount: amount,
              pairedEntryRef: txRef,
            },
          });

          if (fee > 0) {
            await tx.insert(financialLedgers).values({
              ledgerType: 'platform_fee_clearing',
              entryRef: `${txRef}-FEE-CR`,
              userUid: 'platform',
              direction: 'credit',
              amount: fee,
              previousBalance: 0,
              newBalance: 0,
              paymentGatewayRef: gatewayTxnId,
              reason: `Platform service fee (${txType}) from ${txRef}`,
              adminUid: actorUid,
              status: 'verified',
              metaJson: {
                currency: 'BDT',
                idempotencyKey,
                sourceChannel,
                gatewayTxnId,
                txType,
                fee,
                pairedEntryRef: txRef,
              },
            });
          }
        } else {
          // External clearing counter-entry so every wallet outflow stays double-entry balanced (Debits == Credits)
          await tx.insert(financialLedgers).values({
            ledgerType: 'external_settlement_clearing',
            entryRef: pairedCreditRef,
            userUid: 'platform',
            direction: 'credit',
            amount: requiredTotal,
            previousBalance: 0,
            newBalance: 0,
            paymentGatewayRef: gatewayTxnId,
            reason: `Settlement clearing for ${txType} (${sourceChannel}) to ${counterparty || 'external'}`,
            adminUid: actorUid,
            status: 'verified',
            metaJson: {
              currency: 'BDT',
              idempotencyKey,
              sourceChannel,
              gatewayTxnId,
              txType,
              baseAmount: amount,
              fee,
              counterparty,
              pairedEntryRef: txRef,
            },
          });
        }
      }

      const [created] = await tx
        .insert(walletTransactions)
        .values({
          txRef,
          userUid: actorUid,
          txType,
          serviceName,
          direction,
          amount,
          fee,
          counterparty,
          note,
          status: direction === 'request' ? 'Pending Verification' : 'Completed',
        })
        .returning();

      return { ok: true as const, transaction: created, balance: nextBalance, deduplicated: false };
    });

    if (!txOutcome.ok) {
      res.status(txOutcome.status).json({
        error: txOutcome.error,
        code: txOutcome.code,
        required: txOutcome.required,
        available: txOutcome.available,
      });
      return;
    }

    const responsePayload = {
      transaction: txOutcome.transaction,
      balance: txOutcome.balance,
      fee,
      sourceChannel,
      deduplicated: txOutcome.deduplicated,
    };

    if (!txOutcome.deduplicated) {
      await storeIdempotencyRecord('wallet_tx', actorUid, idempotencyKey, payloadHash, 201, responsePayload);

      // Record separated settlement record (Settled vs Pending, Channel separation)
      recordSettlementEntry({
        txRef,
        userUid: actorUid,
        ledgerType: txType,
        sourceChannel,
        gatewayTxnId,
        idempotencyKey,
        amountBdt: amount,
        status: txOutcome.transaction.status === 'Pending Verification' ? 'PENDING' : 'SETTLED',
        counterparty,
      }).catch(() => {});

      // Accrue configurable Safe Money fee ONLY for settled non-internal external transactions
      if (
        direction === 'debit' &&
        txOutcome.transaction.status !== 'Pending Verification' &&
        actorUid !== SAFE_MONEY_FUND_UID &&
        amount > 0 &&
        sourceChannel !== 'INTERNAL' &&
        !selfRecipient &&
        txType !== 'fund_transfer'
      ) {
        accrueSafeMoneyFee(amount, txRef, actorUid, {
          sourceChannel,
          isSelfOrInternal: false,
          idempotencyKey,
          gatewayTxnId,
        }).catch((e) => console.error('Safe money fee accrual error:', e));
      }
    }

    res.status(txOutcome.deduplicated ? 200 : 201).json(responsePayload);
  } catch (err: unknown) {
    const pgCode = (err as { code?: string; cause?: { code?: string } })?.code ||
      (err as { cause?: { code?: string } })?.cause?.code;
    if (pgCode === '23505') {
      const idempotencyKey = sanitizeIdempotencyKey(
        req.headers['idempotency-key'] || req.body?.idempotencyKey,
      );
      if (idempotencyKey && req.user?.uid) {
        const txRef = buildWalletIdempotencyTxRef(req.user.uid, idempotencyKey);
        const [existingDup] = await db
          .select()
          .from(walletTransactions)
          .where(eq(walletTransactions.txRef, txRef))
          .limit(1);
        const [u] = await db
          .select({ walletBalance: users.walletBalance })
          .from(users)
          .where(eq(users.uid, req.user.uid))
          .limit(1);
        if (existingDup) {
          res.status(200).json({ transaction: existingDup, balance: u?.walletBalance ?? 0, deduplicated: true });
          return;
        }
      }
    }
    handleServerError(res, err, 'লেনদেন সম্পন্ন করা যায়নি।');
  }
});

// ==================== CUSTOM SERVICES & APP SETTINGS ====================
app.post('/api/services/custom', requireAuth, async (req: AuthRequest, res) => {
  try {
    const nameBn = String(req.body.nameBn || '').trim().slice(0, 60);
    const nameEn = String(req.body.nameEn || nameBn).trim().slice(0, 60);
    const categoryId = String(req.body.categoryId || 'business').slice(0, 40);
    const iconKey = String(req.body.iconKey || 'Store').slice(0, 40);
    const url = String(req.body.url || '').trim().slice(0, 300);
    const notes = String(req.body.notes || '').trim().slice(0, 200);
    const badge = String(req.body.badge || '').trim().slice(0, 12);

    if (!nameBn) {
      res.status(400).json({ error: 'সার্ভিসের বাংলা নাম আবশ্যক।' });
      return;
    }

    const ownerUid = getActorUid(req, req.body.guestId);
    const [created] = await db
      .insert(customServices)
      .values({
        ownerUid,
        categoryId,
        nameBn,
        nameEn,
        iconKey,
        url,
        notes,
        serviceType: url ? 'link' : 'info',
        badge,
        enabled: true,
      })
      .returning();

    res.status(201).json({ service: created });
  } catch (err) {
    handleServerError(res, err, 'নতুন সার্ভিস যোগ করা যায়নি।');
  }
});

app.patch('/api/services/custom/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'সঠিক আইডি নয়।' });
      return;
    }
    const [existing] = await db.select().from(customServices).where(eq(customServices.id, id)).limit(1);
    if (!existing) {
      res.status(404).json({ error: 'সার্ভিস পাওয়া যায়নি।' });
      return;
    }
    if (!isSuperAdminUser(req.user) && existing.ownerUid !== req.user!.uid) {
      res.status(403).json({ error: 'অনুমতি নেই।' });
      return;
    }
    const [updated] = await db
      .update(customServices)
      .set({ enabled: Boolean(req.body.enabled) })
      .where(eq(customServices.id, id))
      .returning();
    res.json({ service: updated });
  } catch (err) {
    handleServerError(res, err, 'সার্ভিস আপডেট করা যায়নি।');
  }
});

app.delete('/api/services/custom/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'সঠিক আইডি নয়।' });
      return;
    }
    const [existing] = await db.select().from(customServices).where(eq(customServices.id, id)).limit(1);
    if (!existing) {
      res.status(404).json({ error: 'সার্ভিস পাওয়া যায়নি।' });
      return;
    }
    if (!isSuperAdminUser(req.user) && existing.ownerUid !== req.user!.uid) {
      res.status(403).json({ error: 'অনুমতি নেই।' });
      return;
    }
    await db.delete(customServices).where(eq(customServices.id, id));
    res.json({ deletedId: id });
  } catch (err) {
    handleServerError(res, err, 'সার্ভিস মুছে ফেলা যায়নি।');
  }
});

app.put('/api/settings', requireAuth, async (req: AuthRequest, res) => {
  try {
    if (!isSuperAdminUser(req.user)) {
      res.status(403).json({ error: 'সুপার অ্যাডমিন সেটিংস পরিবর্তনের অনুমতি কেবল অ্যাডমিনের আছে।' });
      return;
    }
    await ensureSeedData();
    const appName = String(req.body.appName || 'PRACHIN 360 • প্রাচীন ৩৬০').slice(0, 80);
    const companyName = String(req.body.companyName || 'মেসার্স প্রাচীন কেয়ার লিমিটেড').slice(0, 100);
    const hotline = String(req.body.hotline || '').slice(0, 30);
    const broadcastEnabled = Boolean(req.body.broadcastEnabled);
    const broadcastTitle = String(req.body.broadcastTitle || '').slice(0, 120);
    const broadcastMessage = String(req.body.broadcastMessage || '').slice(0, 300);
    const primaryColorHex = /^#[0-9a-fA-F]{6}$/.test(String(req.body.primaryColorHex || ''))
      ? String(req.body.primaryColorHex)
      : '#8e1b31';
    const disabledServiceIds = Array.isArray(req.body.disabledServiceIds)
      ? req.body.disabledServiceIds.map(String).slice(0, 120)
      : [];

    const [updated] = await db
      .update(appSettings)
      .set({
        appName,
        companyName,
        hotline,
        broadcastEnabled,
        broadcastTitle,
        broadcastMessage,
        primaryColorHex,
        disabledServiceIds,
        updatedAt: new Date(),
      })
      .where(eq(appSettings.configKey, 'global'))
      .returning();

    res.json({ settings: updated });
  } catch (err) {
    handleServerError(res, err, 'সেটিংস সেভ করা যায়নি।');
  }
});

// ==================== REAL-TIME CHAT ("চ্যাট") ====================
app.get('/api/chat/threads', async (_req, res) => {
  try {
    await ensureSeedData();
    const rows = await db
      .select()
      .from(chatThreads)
      .orderBy(desc(chatThreads.isPinned), desc(chatThreads.lastMessageAt));
    res.json({ threads: rows });
  } catch (err) {
    handleServerError(res, err, 'চ্যাট তালিকা লোড করা যায়নি।');
  }
});

app.post('/api/chat/threads', optionalAuth, async (req: AuthRequest, res) => {
  try {
    await ensureSeedData();
    const title = String(req.body.title || '').trim().slice(0, 80);
    const threadType = ['direct', 'group', 'channel', 'vendor', 'support'].includes(req.body.threadType)
      ? req.body.threadType
      : 'group';
    const subtitle = String(req.body.subtitle || '').trim().slice(0, 120);
    const avatarColor = /^#[0-9a-fA-F]{6}$/.test(String(req.body.avatarColor || ''))
      ? String(req.body.avatarColor)
      : '#0f766e';

    if (!title) {
      res.status(400).json({ error: 'চ্যাট বা গ্রুপের নাম লিখুন।' });
      return;
    }

    const creatorUid = getActorUid(req, req.body.guestId);
    const creatorName = String(req.user?.name || req.body.displayName || 'আপনি').slice(0, 60);

    const [created] = await db
      .insert(chatThreads)
      .values({
        slug: makeSlug(title),
        title,
        threadType,
        subtitle:
          subtitle ||
          (threadType === 'group'
            ? 'নতুন গ্রুপ চ্যাট'
            : threadType === 'channel'
              ? 'ব্রডকাস্ট চ্যানেল'
              : 'সরাসরি চ্যাট'),
        avatarText: title.slice(0, 2),
        avatarColor,
        createdByUid: creatorUid,
        lastMessageText: `${creatorName} এই চ্যাটটি শুরু করেছেন।`,
      })
      .returning();

    await db
      .insert(chatMembers)
      .values({
        threadId: created.id,
        userUid: creatorUid,
        displayName: creatorName,
        role: 'owner',
      })
      .onConflictDoNothing();

    await db.insert(chatMessages).values({
      threadId: created.id,
      clientMsgId: `sys-${crypto.randomUUID()}`,
      senderUid: 'system',
      senderName: 'সিস্টেম',
      msgType: 'system',
      body: `${creatorName} "${title}" তৈরি করেছেন।`,
      status: 'read',
    });

    broadcastEvent({ type: 'thread:created', thread: created });
    res.status(201).json({ thread: created });
  } catch (err) {
    handleServerError(res, err, 'নতুন চ্যাট তৈরি করা যায়নি।');
  }
});

// Hierarchy-based Member Direct Chat (Search by Digital Comm Number / Company User ID / QR Token / UID)
app.post('/api/chat/direct', requireAuth, async (req: AuthRequest, res) => {
  try {
    const identifier = String(req.body?.identifier || '').trim().slice(0, 80);
    if (!identifier) {
      res.status(400).json({ error: 'সদস্যের ডিজিটাল নম্বর বা আইডি দিন।' });
      return;
    }

    const sender = await upsertUser(req.user!.uid, req.user!.email ?? '', req.user!.name);
    const [target] = await db
      .select()
      .from(users)
      .where(
        sql`${users.uid} = ${identifier} OR ${users.companyUserId} = ${identifier} OR ${users.digitalCommNumber} = ${identifier} OR ${users.qrToken} = ${identifier}`,
      )
      .limit(1);

    if (!target) {
      res.status(404).json({ error: 'নিবন্ধিত সদস্য খুঁজে পাওয়া যায়নি।' });
      return;
    }
    if (target.uid === sender.uid) {
      res.status(400).json({ error: 'নিজের সাথে সরাসরি চ্যাট শুরু করা যাবে না।' });
      return;
    }

    const policy = canUsersCommunicateByHierarchy(
      {
        uid: sender.uid,
        email: sender.email,
        role: sender.role,
        hierarchyTier: sender.hierarchyTier,
        geoScopeJson: sender.geoScopeJson || {},
      },
      {
        uid: target.uid,
        email: target.email,
        role: target.role,
        hierarchyTier: target.hierarchyTier,
        geoScopeJson: target.geoScopeJson || {},
      },
    );

    if (!policy.allowed) {
      res.status(403).json({ error: policy.reason || 'সাংগঠনিক যোগাযোগ নীতিমালা অনুযায়ী এই স্তরে সরাসরি চ্যাট অনুমোদিত নয়।' });
      return;
    }

    const pairKey = [sender.uid, target.uid].sort().join(':');
    const slug = `dm-${crypto.createHash('sha256').update(pairKey).digest('hex').slice(0, 16)}`;

    const [existingThread] = await db.select().from(chatThreads).where(eq(chatThreads.slug, slug)).limit(1);
    if (existingThread) {
      res.json({ thread: existingThread, existed: true });
      return;
    }

    const [created] = await db
      .insert(chatThreads)
      .values({
        slug,
        title: `${target.displayName} (${target.digitalCommNumber || target.companyUserId})`,
        threadType: 'direct',
        subtitle: `ডিজিটাল নম্বর: ${target.digitalCommNumber || target.companyUserId} · ${target.hierarchyTier}`,
        avatarText: target.displayName.slice(0, 2),
        avatarColor: target.avatarColor || '#0f766e',
        createdByUid: sender.uid,
        lastMessageText: `${sender.displayName} নিরাপদ অভ্যন্তরীণ চ্যাট শুরু করেছেন।`,
      })
      .returning();

    await db
      .insert(chatMembers)
      .values([
        { threadId: created.id, userUid: sender.uid, displayName: sender.displayName, role: 'owner' },
        { threadId: created.id, userUid: target.uid, displayName: target.displayName, role: 'member' },
      ])
      .onConflictDoNothing();

    await db.insert(chatMessages).values({
      threadId: created.id,
      clientMsgId: `sys-${crypto.randomUUID()}`,
      senderUid: 'system',
      senderName: 'সিস্টেম',
      msgType: 'system',
      body: `ডিজিটাল নম্বর ${target.digitalCommNumber || target.companyUserId}-এর সাথে অভ্যন্তরীণ যোগাযোগ শুরু হয়েছে (ব্যক্তিগত মোবাইল নম্বর গোপন)।`,
      status: 'read',
    });

    broadcastEvent({ type: 'thread:created', thread: created });
    res.status(201).json({ thread: created });
  } catch (err) {
    handleServerError(res, err, 'সদস্যের সাথে চ্যাট শুরু করা যায়নি।');
  }
});

app.get('/api/chat/threads/:id/messages', async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'সঠিক চ্যাট আইডি নয়।' });
      return;
    }
    const rows = await db
      .select()
      .from(chatMessages)
      .where(eq(chatMessages.threadId, id))
      .orderBy(asc(chatMessages.createdAt))
      .limit(200);
    res.json({ messages: rows });
  } catch (err) {
    handleServerError(res, err, 'মেসেজ লোড করা যায়নি।');
  }
});

app.post('/api/chat/threads/:id/messages', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const threadId = Number(req.params.id);
    if (!Number.isInteger(threadId)) {
      res.status(400).json({ error: 'সঠিক চ্যাট আইডি নয়।' });
      return;
    }
    const senderUid = getActorUid(req, req.body.guestId);
    const senderName = String(req.user?.name || req.body.senderName || 'আপনি').slice(0, 60);
    const msgType = [
      'text',
      'audio',
      'image',
      'video',
      'file',
      'pdf',
      'gif',
      'contact',
      'location',
      'product',
      'payment',
      'system',
    ].includes(req.body.msgType)
      ? req.body.msgType
      : 'text';
    const body = String(req.body.body || '').trim().slice(0, 2000);
    const metaJson =
      req.body.metaJson && typeof req.body.metaJson === 'object' ? req.body.metaJson : {};
    const replyToId = req.body.replyToId ? Number(req.body.replyToId) : null;
    const replySnippet = String(req.body.replySnippet || '').slice(0, 120);
    const clientMsgId = String(req.body.clientMsgId || `msg-${crypto.randomUUID()}`).slice(0, 80);

    if (!body && msgType === 'text') {
      res.status(400).json({ error: 'মেসেজ খালি হতে পারে না।' });
      return;
    }

    const previewText =
      msgType === 'audio'
        ? 'ভয়েস / অডিও মেসেজ'
        : msgType === 'image'
          ? 'ছবি পাঠানো হয়েছে'
          : msgType === 'video'
            ? 'ভিডিও পাঠানো হয়েছে'
            : msgType === 'pdf'
              ? `PDF ফাইল: ${body || 'ডকুমেন্ট'}`
              : msgType === 'file'
                ? `ফাইল: ${body || 'ডকুমেন্ট'}`
                : msgType === 'gif'
                  ? 'GIF পাঠানো হয়েছে'
                  : msgType === 'contact'
                    ? `কন্টাক্ট: ${body || 'শেয়ার করা হয়েছে'}`
                    : msgType === 'location'
                      ? `লোকেশন: ${body || 'শেয়ার করা হয়েছে'}`
                      : msgType === 'product'
                        ? `পণ্য: ${body}`
                        : msgType === 'payment'
                          ? `পেমেন্ট অনুরোধ: ${body}`
                          : body;

    const inserted = await db
      .insert(chatMessages)
      .values({
        threadId,
        clientMsgId,
        senderUid,
        senderName,
        msgType,
        body: body || previewText,
        metaJson,
        replyToId: replyToId && Number.isInteger(replyToId) ? replyToId : null,
        replySnippet,
        status: 'delivered',
      })
      .onConflictDoNothing({ target: chatMessages.clientMsgId })
      .returning();

    let message = inserted[0];
    if (!message) {
      const [existing] = await db
        .select()
        .from(chatMessages)
        .where(eq(chatMessages.clientMsgId, clientMsgId))
        .limit(1);
      message = existing;
    } else {
      await db
        .update(chatThreads)
        .set({
          lastMessageText: previewText.slice(0, 120),
          lastMessageAt: new Date(),
        })
        .where(eq(chatThreads.id, threadId));

      broadcastEvent({ type: 'message:new', threadId, message }, threadId);
    }

    res.status(201).json({ message });
  } catch (err) {
    handleServerError(res, err, 'মেসেজ পাঠানো যায়নি।');
  }
});

// Statuses
app.get('/api/chat/statuses', async (_req, res) => {
  try {
    await ensureSeedData();
    const rows = await db.select().from(chatStatuses).orderBy(desc(chatStatuses.createdAt)).limit(30);
    res.json({ statuses: rows });
  } catch (err) {
    handleServerError(res, err, 'স্ট্যাটাস লোড করা যায়নি।');
  }
});

app.post('/api/chat/statuses', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const content = String(req.body.content || '').trim().slice(0, 320);
    const bgTone = /^#[0-9a-fA-F]{6}$/.test(String(req.body.bgTone || ''))
      ? String(req.body.bgTone)
      : '#0f766e';
    if (!content) {
      res.status(400).json({ error: 'স্ট্যাটাস টেক্সট লিখুন।' });
      return;
    }
    const authorUid = getActorUid(req, req.body.guestId);
    const authorName = String(req.user?.name || req.body.authorName || 'আপনি').slice(0, 60);

    const [created] = await db
      .insert(chatStatuses)
      .values({ authorUid, authorName, content, bgTone, viewCount: 1 })
      .returning();

    broadcastEvent({ type: 'status:new', status: created });
    res.status(201).json({ status: created });
  } catch (err) {
    handleServerError(res, err, 'স্ট্যাটাস পোস্ট করা যায়নি।');
  }
});

app.post('/api/chat/statuses/:id/view', async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'সঠিক আইডি নয়।' });
      return;
    }
    const [updated] = await db
      .update(chatStatuses)
      .set({ viewCount: sql`${chatStatuses.viewCount} + 1` })
      .where(eq(chatStatuses.id, id))
      .returning();
    res.json({ status: updated });
  } catch (err) {
    handleServerError(res, err, 'ভিউ আপডেট করা যায়নি।');
  }
});

// Calls
app.get('/api/chat/calls', async (_req, res) => {
  try {
    await ensureSeedData();
    const rows = await db.select().from(callLogs).orderBy(desc(callLogs.createdAt)).limit(30);
    res.json({ calls: rows });
  } catch (err) {
    handleServerError(res, err, 'কল লগ লোড করা যায়নি।');
  }
});

app.post('/api/chat/calls', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const callerUid = getActorUid(req, req.body.guestId);
    const callerName = String(req.user?.name || req.body.callerName || 'আপনি').slice(0, 60);
    const calleeName = String(req.body.calleeName || 'প্রাচীন ৩৬০ সাপোর্ট').slice(0, 80);
    const callType = req.body.callType === 'video' ? 'video' : 'audio';
    const durationSeconds = Math.max(0, Math.round(Number(req.body.durationSeconds) || 0));
    const threadId = req.body.threadId ? Number(req.body.threadId) : null;

    const direction = ['outgoing', 'incoming', 'missed'].includes(req.body.direction)
      ? req.body.direction
      : 'outgoing';
    const allowedCallStatus = ['Completed', 'Cancelled', 'Missed', 'Rejected'].includes(req.body.status)
      ? req.body.status
      : direction === 'missed'
        ? 'Missed'
        : durationSeconds > 0
          ? 'Completed'
          : 'Cancelled';

    const [created] = await db
      .insert(callLogs)
      .values({
        threadId: threadId && Number.isInteger(threadId) ? threadId : null,
        callerUid,
        callerName,
        calleeName,
        callType,
        direction,
        durationSeconds,
        status: allowedCallStatus,
      })
      .returning();

    broadcastEvent({ type: 'call:logged', call: created });
    res.status(201).json({ call: created });
  } catch (err) {
    handleServerError(res, err, 'কল লগ সেভ করা যায়নি।');
  }
});

// ==================== AI AGENT MANAGER (SERVER-SIDE GEMINI) ====================
app.get('/api/ai-agent/config', async (_req, res) => {
  try {
    await ensureSeedData();
    const [row] = await db
      .select()
      .from(aiAgentConfig)
      .where(eq(aiAgentConfig.configKey, 'global'))
      .limit(1);
    res.json({ config: row ?? null });
  } catch (err) {
    handleServerError(res, err, 'AI এজেন্ট তথ্য লোড করা যায়নি।');
  }
});

app.put('/api/ai-agent/config', requireAuth, requireSuperAdmin, async (req: AuthRequest, res) => {
  try {
    await ensureSeedData();
    const priceList = String(req.body.priceList || '').slice(0, 3000);
    const ingredients = String(req.body.ingredients || '').slice(0, 2000);
    const colorsSizes = String(req.body.colorsSizes || '').slice(0, 1000);
    const doctorsInfo = String(req.body.doctorsInfo || '').slice(0, 2000);
    const mediaLinks = String(req.body.mediaLinks || '').slice(0, 1000);
    const updatedByUid = getActorUid(req, req.body.guestId);

    const [updated] = await db
      .insert(aiAgentConfig)
      .values({
        configKey: 'global',
        priceList,
        ingredients,
        colorsSizes,
        doctorsInfo,
        mediaLinks,
        updatedByUid,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: aiAgentConfig.configKey,
        set: {
          priceList,
          ingredients,
          colorsSizes,
          doctorsInfo,
          mediaLinks,
          updatedByUid,
          updatedAt: new Date(),
        },
      })
      .returning();

    res.json({ config: updated });
  } catch (err) {
    handleServerError(res, err, 'AI ট্রেনিং তথ্য সেভ করা যায়নি।');
  }
});

app.post('/api/ai-agent/chat', async (req, res) => {
  try {
    await ensureSeedData();
    const message = String(req.body.message || '').trim().slice(0, 1000);
    if (!message) {
      res.status(400).json({ error: 'প্রশ্ন লিখুন।' });
      return;
    }

    const [cfg] = await db
      .select()
      .from(aiAgentConfig)
      .where(eq(aiAgentConfig.configKey, 'global'))
      .limit(1);
    const prodRows = await db
      .select()
      .from(products)
      .where(eq(products.active, true))
      .orderBy(asc(products.serialNumber), asc(products.id))
      .limit(120);
    const catalogSummary = prodRows
      .map((p) => {
        const prefix = p.serialNumber > 0 ? `#${p.serialNumber} ` : '';
        const form = p.formType ? ` (${p.formType})` : '';
        const dose = p.dosagePrimary ? ` | প্রাথমিক ডোজ: ${p.dosagePrimary}` : '';
        return `${prefix}${p.name}${form} | ৳${p.price} | ${p.details || p.shortDesc}${dose}`;
      })
      .join('\n');

    const systemInstruction = `তুমি PRACHIN 360 (মেসার্স প্রাচীন কেয়ার লিমিটেড / প্রাচীন কেয়ার ৩৬০)-এর ভদ্র ও সহায়ক বাংলা ওয়েলকাম AI সহকারী।
স্লোগান: "টাকা নয়, সেবাই আমাদের প্রধান লক্ষ্য"।
কাস্টমারদের ১০০টি ফুড সাপ্লিমেন্ট এবং "প্রাচীন ৩৬০ উদ্যোক্তা কিট" (৬টি মেগা প্যাকেজ ৳১০০–৳১,২০,০০০ এবং ১০০টি সাব-সার্ভিস) থেকে সঠিক পণ্য/প্যাকেজ খুঁজে দিতে সাহায্য করো।
একক যোগাযোগ ও পেমেন্ট নম্বর:  (বিকাশ, নগদ, রকেট, উপায়, এবং ব্যাংক ট্রান্সফার — পরিচালনায়: হাকিম কবিরাজ আব্দুস সালাম)।
সতর্কতা: যেকোনো ফুড সাপ্লিমেন্টের প্রাথমিক ও সর্বোচ্চ ডোজ ব্যক্তিবিশেষে ভিন্ন হতে পারে—অবশ্যই রেজিস্টার্ড চিকিৎসকের পরামর্শ অনুযায়ী গ্রহণ করতে বলবে।
কেবল নিচের তথ্য থেকে উত্তর দেবে; সংক্ষিপ্ত, স্পষ্ট ও প্রাকৃতিক বাংলায় উত্তর দাও।

প্রাচীন ৩৬০ উদ্যোক্তা কিট (মূল ৬টি মেগা প্যাকেজ):
- সুপার মিনি স্টার্টার গাইড: ৳১০০ (পিডিএফ গাইড ও আইডিয়া সেশন)
- মাইক্রো উদ্যোক্তা ট্রেনিং: ৳৫০০ (অনলাইন ব্যবসা ও ১ম সেলস গাইড + বেসিক সার্টিফিকেট)
- স্টার্টআপ অনলাইন কিট: ৳২,৫০০ (ফেসবুক পেজ সেটআপ, মার্কেটিং + ভেরিফায়েড সার্টিফিকেট)
- সাব-ডিলার স্টার্টার প্যাক: ৳১০,০০০ (স্যাম্পল কিট + অফিশিয়াল ডিলারশিপ সার্টিফিকেট)
- জেলা এজেন্ট প্যাকেজ: ৳৩৫,০০০ (বৃহৎ স্টক, ব্র্যান্ডিং, ট্রেনিং + আইনি চুক্তি)
- মাস্টার ডিলার ও ফ্র্যাঞ্চাইজি: ৳১,২০,০০০ (শোরুম সেটআপ, ১ বছরের মেন্টরশিপ + গোল্ডেন সার্টিফিকেট)
এছাড়াও ৫টি ক্যাটাগরিতে ১০০টি উদ্যোক্তা সার্ভিস রয়েছে (৳১০০ থেকে ৳১,২০,০০০)।

সক্রিয় ফুড সাপ্লিমেন্ট ও পণ্য তালিকা (${prodRows.length} টি):
${catalogSummary}

অতিরিক্ত ট্রেনিং তথ্য:
দাম: ${cfg?.priceList || ''}
উপাদান: ${cfg?.ingredients || ''}
রং/সাইজ: ${cfg?.colorsSizes || ''}
চিকিৎসক: ${cfg?.doctorsInfo || ''}
লিংক ও যোগাযোগ: ${cfg?.mediaLinks || ''}`;

    const routed = await routeAiRequest({
      tenantId: 1,
      userUid: 'prachin_public_chat',
      taskType: 'chat_message',
      prompt: message,
      systemInstructionOverride: systemInstruction,
      includeTenantCatalog: false,
    });

    if (!routed.ok) {
      res.status(routed.status === 'blocked_quota' ? 429 : 502).json({
        error: routed.error || 'AI সহকারীর সাথে সংযোগ করা যায়নি। অনুগ্রহ করে পরে চেষ্টা করুন।',
      });
      return;
    }

    res.json({
      reply: routed.reply || 'দুঃখিত, এই মুহূর্তে উত্তর তৈরি করা যায়নি।',
      provider: routed.provider,
      model: routed.model,
    });
  } catch (err) {
    console.error('AI Agent chat error:', err);
    res.status(502).json({
      error: 'AI সহকারীর সাথে সংযোগ করা যায়নি। অনুগ্রহ করে পরে চেষ্টা করুন।',
    });
  }
});

app.post('/api/ai-agent/post', async (req, res) => {
  try {
    const productName = String(req.body.productName || '').trim().slice(0, 120);
    const offerNote = String(req.body.offerNote || '').trim().slice(0, 200);
    if (!productName) {
      res.status(400).json({ error: 'পণ্যের নাম লিখুন।' });
      return;
    }

    const interaction = await ai.interactions.create({
      model: DEFAULT_GEMINI_MODEL,
      input: `নিচের পণ্যের জন্য একটি আকর্ষণীয়, বিশ্বাসযোগ্য এবং স্পষ্ট বাংলা ফেসবুক পোস্ট লিখে দাও।
পণ্য: ${productName}
অফার / তথ্য: ${offerNote || 'মানসম্মত পণ্য ও সারাদেশে ক্যাশ অন ডেলিভারি'}
ব্র্যান্ড: PRACHIN 360 • মেসার্স প্রাচীন কেয়ার লিমিটেড (হটলাইন: )`,
      system_instruction: 'তুমি বাংলা ডিজিটাল মার্কেটিং কপিরাইটার। সংক্ষিপ্ত, পরিচ্ছন্ন এবং অতিরিক্ত ইমোজি ছাড়া পোস্ট লিখবে।',
      generation_config: { thinking_level: 'low' },
      store: false,
    });

    res.json({ post: interaction.output_text?.trim() || '' });
  } catch (err) {
    console.error('AI content studio error:', err);
    res.status(502).json({ error: 'পোস্ট তৈরি করা যায়নি। পরে আবার চেষ্টা করুন।' });
  }
});

// ==================== VITE / STATIC SERVING ====================
async function startServer() {
  const port = Number(process.env.PORT || 3000);
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  server.listen(port, '0.0.0.0', () => {
    console.log(`PRACHIN 360 server listening on http://0.0.0.0:${port}`);
    startPeriodicAccountingScheduler();
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
