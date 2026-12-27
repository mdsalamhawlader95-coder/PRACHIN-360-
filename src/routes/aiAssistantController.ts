import express from 'express';
import { db } from '../db/index.ts';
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

// 1. Send Message / AI Chat (customer-accessible)
aiAssistantRouter.post('/message', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const { conversation_id, message, customer_id, voice_provider, speech_rate } = req.body || {};
    if (!conversation_id || !message) {
      return res.status(400).json({ error: 'conversation_id and message are required.' });
    }

    const tenantId = Number(req.headers['x-tenant-id'] || 1);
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

    let aiReply = '';
    try {
      const modelName = providerCfg?.modelName || DEFAULT_GEMINI_MODEL;
      const chat = ai.chats.create({
        model: modelName,
        config: {
          systemInstruction: `${systemInstruction}\n\n${introToDeliver ? `Intro to deliver first time: ${introToDeliver}` : ''}`,
        },
      });
      const result = await chat.sendMessage({ message: String(message).slice(0, 2000) });
      aiReply = result.text || 'ধন্যবাদ, আপনার বিষয়টি নোট করা হয়েছে।';
    } catch (err) {
      console.error('Gemini chat error:', err);
      aiReply = 'দুঃখিত, এই মুহূর্তে এআই সার্ভারের সাথে সংযোগ স্থাপন করা যাচ্ছে না। অনুগ্রহ করে হটলাইনে কল করুন: 01719397864।';
    }

    const audit = await logAudit({
      conversationId: String(conversation_id),
      customerId: customer_id ? Number(customer_id) : null,
      tenantId,
      senderType: 'ai_assistant',
      styleTag: 'HUMAN_STYLE_BN',
      speechRate: sRate,
      voiceProvider: vProvider,
      introDelivered: Boolean(introToDeliver),
      messageStatus: 'delivered',
    });

    return res.json({
      conversation_id,
      assistant_name: ASSISTANT_NAME,
      intro_text: introToDeliver,
      reply_text: aiReply,
      style_tag: 'HUMAN_STYLE_BN',
      voice_config: { lang: DEFAULT_LANGUAGE, rate: sRate, pitch: 1.0, auto_play: false },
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
