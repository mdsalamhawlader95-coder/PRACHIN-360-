import express from 'express';
import { db } from '../db/index.ts';
import { vendors } from '../db/schema.ts';
import { aiChatAuditLogs, aiKnowledgeBases, aiProviderKeys } from '../db/platformSchema.ts';
import {
  ASSISTANT_NAME,
  DEFAULT_LANGUAGE,
  DEFAULT_SPEECH_RATE,
  INTRO_TEXT,
  STATUS_META,
  activeProviderConfig,
  buildSystemInstruction,
  encryptApiKey,
  logAudit,
  maskApiKey,
} from '../lib/saas/prachinAiChatService.ts';
import { routeAiRequest } from '../lib/saas/aiRouter.ts';
import { ai, DEFAULT_GEMINI_MODEL } from '../lib/gemini.ts';
import {
  isSuperAdminUser,
  optionalAuth,
  requireAuth,
  requireSuperAdmin,
  type AuthRequest,
} from '../middleware/auth.ts';
import { eq, desc, and } from 'drizzle-orm';

export const aiAssistantRouter = express.Router();

// Lightweight sliding-window rate limiter per authenticated UID or client IP
const AI_RATE_WINDOW_MS = 60_000;
const AI_RATE_MAX_PER_WINDOW = 12;
const aiRateBuckets = new Map<string, number[]>();

export function checkAiRateLimit(
  actorKey: string,
  maxPerWindow = AI_RATE_MAX_PER_WINDOW,
  windowMs = AI_RATE_WINDOW_MS,
  now = Date.now(),
): { allowed: boolean; remaining: number; retryAfterSec: number } {
  const cutoff = now - windowMs;
  const recent = (aiRateBuckets.get(actorKey) || []).filter((ts) => ts > cutoff);
  if (recent.length >= maxPerWindow) {
    const oldest = recent[0];
    const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    aiRateBuckets.set(actorKey, recent);
    return { allowed: false, remaining: 0, retryAfterSec };
  }
  recent.push(now);
  aiRateBuckets.set(actorKey, recent);
  if (aiRateBuckets.size > 5000) {
    const firstKey = aiRateBuckets.keys().next().value;
    if (firstKey) aiRateBuckets.delete(firstKey);
  }
  return { allowed: true, remaining: Math.max(0, maxPerWindow - recent.length), retryAfterSec: 0 };
}

export function resetAiRateLimitForTests(actorKey?: string): void {
  if (actorKey) aiRateBuckets.delete(actorKey);
  else aiRateBuckets.clear();
}

export async function runAiFallbackChain(params: {
  primaryCall: () => Promise<string>;
  routerFallback: () => Promise<{ ok: boolean; reply?: string; provider: string; model: string; status: string; fallbackFrom?: string }>;
  timeoutMs?: number;
}): Promise<{
  reply: string;
  provider: string;
  model: string;
  routerStatus: string;
  fallbackUsed: boolean;
  fallbackFrom: string;
}> {
  const timeoutMs = params.timeoutMs ?? 12_000;
  let fallbackFrom = '';
  try {
    const timer = new Promise<never>((_resolve, reject) => {
      const t = setTimeout(() => reject(new Error('PRIMARY_TIMEOUT')), timeoutMs);
      if (typeof t.unref === 'function') t.unref();
    });
    const text = await Promise.race([params.primaryCall(), timer]);
    if (text && text.trim()) {
      return {
        reply: text.trim(),
        provider: 'gemini_primary',
        model: DEFAULT_GEMINI_MODEL,
        routerStatus: 'success',
        fallbackUsed: false,
        fallbackFrom: '',
      };
    }
    fallbackFrom = 'gemini_primary_empty';
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'PRIMARY_ERROR';
    fallbackFrom = msg.includes('429') ? 'gemini_429' : msg.includes('TIMEOUT') ? 'gemini_timeout' : 'gemini_primary_error';
  }

  try {
    const routed = await params.routerFallback();
    if (routed.ok && routed.reply) {
      console.warn(`[AI_FALLBACK] fallbackUsed=true from=${fallbackFrom} to=${routed.provider}`);
      return {
        reply: routed.reply,
        provider: routed.provider,
        model: routed.model,
        routerStatus: 'fallback_success',
        fallbackUsed: true,
        fallbackFrom,
      };
    }
    fallbackFrom = routed.fallbackFrom || fallbackFrom;
  } catch {
    fallbackFrom = `${fallbackFrom}->ai_router_error`;
  }

  console.warn(`[AI_FALLBACK] fallbackUsed=true from=${fallbackFrom} to=hotline_fallback`);
  return {
    reply: 'দুঃখিত, এই মুহূর্তে এআই সার্ভারের সাথে সংযোগ স্থাপন করা যাচ্ছে না। অনুগ্রহ করে কিছুক্ষণ পর আবার চেষ্টা করুন।',
    provider: 'hotline_fallback',
    model: 'static_safe',
    routerStatus: 'degraded_fallback',
    fallbackUsed: true,
    fallbackFrom,
  };
}

// 1. Send Message / AI Chat (customer-accessible with rate limit, cross-tenant guard & fallback chain)
aiAssistantRouter.post('/message', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const { conversation_id, message, customer_id, voice_provider, speech_rate, vendorId, vendor_id } = req.body || {};
    if (!conversation_id || !message) {
      return res.status(400).json({ error: 'conversation_id and message are required.' });
    }

    // Strict cross-tenant / vendor-scope isolation guard
    const rawVendorId = req.headers['x-vendor-id'] ?? vendorId ?? vendor_id;
    const requestedVendorId = rawVendorId !== undefined && rawVendorId !== null && String(rawVendorId).trim() !== ''
      ? Number(rawVendorId)
      : null;
    if (requestedVendorId !== null) {
      if (!Number.isInteger(requestedVendorId) || requestedVendorId <= 0) {
        return res.status(400).json({ error: 'সঠিক ভেন্ডর আইডি নয়।' });
      }
      const [vendor] = await db.select().from(vendors).where(eq(vendors.id, requestedVendorId)).limit(1);
      if (!vendor) {
        return res.status(404).json({ error: 'ভেন্ডর পাওয়া যায়নি।' });
      }
      if (!isSuperAdminUser(req.user) && (!req.user?.uid || vendor.ownerUid !== req.user.uid)) {
        return res.status(403).json({
          error: 'অন্য ভেন্ডরের এআই সেশনে প্রবেশের অনুমতি নেই।',
          code: 'CROSS_TENANT_DENIED',
        });
      }
    }

    const headerTenantId = req.headers['x-tenant-id'];
    const tenantId = headerTenantId !== undefined ? Number(headerTenantId) : 1;
    if (!Number.isInteger(tenantId) || tenantId <= 0) {
      return res.status(400).json({ error: 'সঠিক tenantId নয়।' });
    }
    if (tenantId !== 1 && !isSuperAdminUser(req.user)) {
      return res.status(403).json({
        error: 'অন্য টেন্যান্টের এআই কনটেক্সটে প্রবেশের অনুমতি নেই।',
        code: 'CROSS_TENANT_DENIED',
      });
    }

    const rateKey = req.user?.uid
      ? `uid:${req.user.uid}`
      : `ip:${String(req.ip || req.headers['x-forwarded-for'] || 'unknown').split(',')[0].trim()}`;
    const rate = checkAiRateLimit(rateKey);
    res.setHeader('X-RateLimit-Remaining', String(rate.remaining));
    if (!rate.allowed) {
      res.setHeader('Retry-After', String(rate.retryAfterSec));
      return res.status(429).json({
        error: `অনুগ্রহ করে ${rate.retryAfterSec} সেকেন্ড পর আবার চেষ্টা করুন। (রেট-লিমিট অতিক্রম হয়েছে)`,
        code: 'RATE_LIMITED',
        retry_after_sec: rate.retryAfterSec,
      });
    }

    const sRate = typeof speech_rate === 'number' ? speech_rate : DEFAULT_SPEECH_RATE;
    const vProvider = String(voice_provider || 'web_speech_bn_bd');

    const [existingIntro] = await db
      .select()
      .from(aiChatAuditLogs)
      .where(
        and(
          eq(aiChatAuditLogs.tenantId, tenantId),
          eq(aiChatAuditLogs.conversationId, String(conversation_id)),
          eq(aiChatAuditLogs.introDelivered, true),
        ),
      )
      .limit(1);

    const introToDeliver = !existingIntro ? INTRO_TEXT : null;

    await logAudit({
      conversationId: String(conversation_id),
      customerId: customer_id ? Number(customer_id) : null,
      tenantId,
      senderType: 'customer',
      styleTag: 'AI_PROCESSING',
      speechRate: sRate,
      voiceProvider: vProvider,
      introDelivered: false,
      messageStatus: 'processing',
    });

    const providerCfg = await activeProviderConfig(tenantId);
    const systemInstruction = await buildSystemInstruction(tenantId);
    const promptText = String(message).slice(0, 2000);
    const fullSystem = `${systemInstruction}\n\n${introToDeliver ? `Intro to deliver first time: ${introToDeliver}` : ''}`;

    const chainResult = await runAiFallbackChain({
      primaryCall: async () => {
        const modelName = providerCfg?.modelName || DEFAULT_GEMINI_MODEL;
        const chat = ai.chats.create({
          model: modelName,
          config: { systemInstruction: fullSystem },
        });
        const result = await chat.sendMessage({ message: promptText });
        return result.text || '';
      },
      routerFallback: () =>
        routeAiRequest({
          tenantId,
          userUid: req.user?.uid || 'guest_assistant',
          taskType: 'chat_message',
          prompt: promptText,
          systemInstructionOverride: fullSystem,
          includeTenantCatalog: false,
        }),
    });

    const audit = await logAudit({
      conversationId: String(conversation_id),
      customerId: customer_id ? Number(customer_id) : null,
      tenantId,
      senderType: 'ai_assistant',
      styleTag: 'HUMAN_STYLE_BN',
      speechRate: sRate,
      voiceProvider: vProvider,
      introDelivered: Boolean(introToDeliver),
      messageStatus: chainResult.fallbackUsed ? 'delivered_fallback' : 'delivered',
    });

    return res.json({
      conversation_id,
      assistant_name: ASSISTANT_NAME,
      intro_text: introToDeliver,
      reply_text: chainResult.reply,
      style_tag: 'HUMAN_STYLE_BN',
      voice_config: { lang: DEFAULT_LANGUAGE, rate: sRate, pitch: 1.0, auto_play: false },
      provider: chainResult.provider,
      model: chainResult.model || undefined,
      fallbackUsed: chainResult.fallbackUsed,
      fallback_from: chainResult.fallbackFrom || undefined,
      router_status: chainResult.routerStatus,
      rate_limit_remaining: rate.remaining,
      audit_id: audit.id,
    });
  } catch (err) {
    console.error('ai assistant message error:', err);
    return res.status(500).json({ error: 'চ্যাট প্রসেস করা যায়নি।' });
  }
});

// 2. Handoff to Human (auth required; claiming LIVE_HUMAN_AGENT requires Super Admin)
aiAssistantRouter.post('/handoff', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { conversation_id, customer_id, status, human_agent_id } = req.body || {};
    if (!conversation_id || !['WAITING_FOR_HUMAN', 'LIVE_HUMAN_AGENT'].includes(status)) {
      return res.status(400).json({ error: 'Invalid handoff parameters.' });
    }
    if (status === 'LIVE_HUMAN_AGENT' && !isSuperAdminUser(req.user)) {
      return res.status(403).json({ error: 'কেবল অনুমোদিত অ্যাডমিন LIVE_HUMAN_AGENT স্ট্যাটাস নিতে পারবেন।' });
    }
    const tenantId = Number(req.headers['x-tenant-id'] || 1);

    const audit = await logAudit({
      conversationId: String(conversation_id),
      customerId: customer_id ? Number(customer_id) : null,
      tenantId,
      senderType: status === 'LIVE_HUMAN_AGENT' ? 'human_agent' : 'system',
      styleTag: status,
      introDelivered: false,
      messageStatus: 'handed_off',
      humanAgentId: human_agent_id ? Number(human_agent_id) : null,
    });

    return res.json({ conversation_id, style_tag: status, audit_id: audit.id });
  } catch (err) {
    console.error('handoff error:', err);
    return res.status(500).json({ error: 'হ্যান্ডঅফ করা যায়নি।' });
  }
});

// 3. Admin Monitor (Super Admin only)
aiAssistantRouter.get('/admin-monitor', requireAuth, requireSuperAdmin, async (req: AuthRequest, res) => {
  try {
    const tenantId = Number(req.headers['x-tenant-id'] || 1);
    const logs = await db
      .select()
      .from(aiChatAuditLogs)
      .where(eq(aiChatAuditLogs.tenantId, tenantId))
      .orderBy(desc(aiChatAuditLogs.createdAt))
      .limit(100);

    const grouped = new Map<string, typeof logs>();
    for (const l of logs) {
      const list = grouped.get(l.conversationId) || [];
      list.push(l);
      grouped.set(l.conversationId, list);
    }

    const conversations = Array.from(grouped.entries()).map(([convId, rows]) => {
      const latest = rows[0];
      return {
        conversation_id: convId,
        style_tag: latest.styleTag,
        badge: STATUS_META[latest.styleTag as keyof typeof STATUS_META] || null,
        speech_rate: latest.speechRate,
        voice_provider: latest.voiceProvider,
        intro_delivered: rows.some((r) => r.introDelivered),
        updated_at: latest.updatedAt,
      };
    });

    return res.json({ conversations });
  } catch (err) {
    console.error('admin monitor error:', err);
    return res.status(500).json({ error: 'মনিটর ডাটা লোড করা যায়নি।' });
  }
});

// 4. Store Provider Key (AES-256-GCM encrypted, Super Admin only)
aiAssistantRouter.post('/provider-key', requireAuth, requireSuperAdmin, async (req: AuthRequest, res) => {
  try {
    const { provider, label, model_name, api_key, is_free_tier, is_active, priority } = req.body || {};
    if (!provider || !label || !model_name || !api_key || String(api_key).trim().length < 8) {
      return res.status(400).json({ error: 'সব প্রয়োজনীয় ফিল্ড ও সঠিক API Key পূরণ করুন।' });
    }
    const tenantId = Number(req.headers['x-tenant-id'] || 1);

    if (is_active) {
      await db.update(aiProviderKeys).set({ isActive: false }).where(eq(aiProviderKeys.tenantId, tenantId));
    }

    const rawKey = String(api_key).trim();
    const encryptedApiKey = encryptApiKey(rawKey);
    const keyHint = maskApiKey(rawKey);

    const [row] = await db
      .insert(aiProviderKeys)
      .values({
        tenantId,
        provider: String(provider).slice(0, 60),
        label: String(label).slice(0, 100),
        modelName: String(model_name).slice(0, 100),
        encryptedApiKey,
        keyHint,
        isFreeTier: is_free_tier !== false,
        isActive: is_active !== false,
        priority: Math.max(1, Math.min(99, Number(priority) || 1)),
        updatedAt: new Date(),
      })
      .returning({
        id: aiProviderKeys.id,
        provider: aiProviderKeys.provider,
        keyHint: aiProviderKeys.keyHint,
        isActive: aiProviderKeys.isActive,
      });

    return res.status(201).json({ id: row.id, provider: row.provider, key_hint: row.keyHint, status: 'Configured', is_active: row.isActive });
  } catch (err) {
    console.error('store provider key error:', err);
    return res.status(500).json({ error: 'এপিআই কি সংরক্ষণ করা যায়নি।' });
  }
});

// 5. Store Knowledge Base (Super Admin only)
aiAssistantRouter.post('/knowledge', requireAuth, requireSuperAdmin, async (req: AuthRequest, res) => {
  try {
    const { title, category, source_type, content, is_active } = req.body || {};
    if (!title || !content) {
      return res.status(400).json({ error: 'শিরোনাম ও কন্টেন্ট আবশ্যক।' });
    }
    const tenantId = Number(req.headers['x-tenant-id'] || 1);

    const [item] = await db
      .insert(aiKnowledgeBases)
      .values({
        tenantId,
        title: String(title).slice(0, 180),
        category: String(category || 'general').slice(0, 40),
        sourceType: String(source_type || 'text').slice(0, 40),
        content: String(content).slice(0, 20000),
        isActive: is_active !== false,
        updatedAt: new Date(),
      })
      .returning();

    return res.status(201).json(item);
  } catch (err) {
    console.error('store knowledge error:', err);
    return res.status(500).json({ error: 'নলেজ বেইজ সেভ করা যায়নি।' });
  }
});
