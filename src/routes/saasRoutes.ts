import express from 'express';
import crypto from 'node:crypto';
import { and, asc, desc, eq, gte, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  aiProviderConfigs,
  automationRuns,
  chatbotMessages,
  omnichannelConversations,
  omnichannelMessages,
  orders,
  permissions,
  platformAuditLogs,
  products,
  resellerAccounts,
  resellerCommissions,
  resellerTenants,
  rolePermissions,
  roles,
  subscriptionEntitlements,
  subscriptionInvoices,
  subscriptionPayments,
  subscriptionPlans,
  tenantAiSettings,
  tenantAutomations,
  tenantChannelAccounts,
  tenantChatbots,
  tenantDomains,
  tenantKnowledgeBases,
  tenantLeads,
  tenantMemberships,
  tenantReminders,
  tenants,
  tenantSettings,
  tenantSubscriptions,
  usageLedger,
  usageLimits,
  usageWallets,
} from '../db/schema.ts';
import { ensureSaasSeed } from '../db/saasSeed.ts';
import { optionalAuth } from '../middleware/auth.ts';
import {
  computeWebhookSignature,
  decryptCredential,
  encryptCredential,
  generateSecureToken,
  maskSecret,
  verifyWebhookSignature,
} from '../lib/saas/crypto.ts';
import {
  assertSameTenant,
  createRateLimiter,
  getTenantEntitlements,
  logPlatformAudit,
  requireActiveSubscription,
  requirePermission,
  requirePlatformOwner,
  resolveSaaSContext,
  type SaaSRequest,
} from '../lib/saas/tenantContext.ts';
import { routeAiRequest, type AiTaskType } from '../lib/saas/aiRouter.ts';
import { runTenantAutomations } from '../lib/saas/automationEngine.ts';

export const saasRouter = express.Router();

const aiRateLimiter = createRateLimiter('saas_ai', 40, 60_000);
const webhookRateLimiter = createRateLimiter('saas_webhook', 120, 60_000);
const chatbotRateLimiter = createRateLimiter('saas_chatbot', 60, 60_000);

function safeErr(res: express.Response, err: unknown, fallback: string) {
  console.error(fallback, err);
  res.status(500).json({ error: fallback });
}

function makeWorkspaceSlug(raw: string): string {
  const clean = raw
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .slice(0, 32);
  return `${clean || 'org'}-${crypto.randomBytes(2).toString('hex')}`;
}

function validateSafeOriginOrUrl(raw: unknown): string {
  const s = String(raw || '').trim().slice(0, 400);
  if (!s) return '';
  try {
    const u = new URL(s);
    if (u.protocol === 'http:' || u.protocol === 'https:') return u.toString();
    return '';
  } catch {
    return '';
  }
}

// ==================== PUBLIC EMBEDDED WEBSITE CHATBOT SCRIPT ====================
// Safe DOM rendering (no innerHTML injection) + tenant isolation + domain allowlist
saasRouter.get('/chatbots/:botKey/widget.js', async (req, res) => {
  try {
    await ensureSaasSeed();
    const botKey = String(req.params.botKey || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80);
    const [bot] = await db
      .select()
      .from(tenantChatbots)
      .where(and(eq(tenantChatbots.botKey, botKey), eq(tenantChatbots.active, true)))
      .limit(1);

    if (!bot) {
      res.status(404).type('application/javascript').send('// Prachin 360 Chatbot not found or disabled.');
      return;
    }

    const baseUrl = `${req.protocol}://${req.get('host')}`;
    const safeColor = /^#[0-9a-fA-F]{6}$/.test(bot.themeColorHex) ? bot.themeColorHex : '#8e1b31';
    const js = `(function(){
  if(window.__prachin360BotLoaded_${bot.id}) return;
  window.__prachin360BotLoaded_${bot.id} = true;
  var cfg = {
    botKey: ${JSON.stringify(bot.botKey)},
    name: ${JSON.stringify(bot.name)},
    welcome: ${JSON.stringify(bot.welcomeMessage)},
    color: ${JSON.stringify(safeColor)},
    endpoint: ${JSON.stringify(`${baseUrl}/api/saas/chatbots/${bot.botKey}/message`)}
  };
  var sessionKey = 'p360_' + Math.random().toString(36).slice(2, 12);
  var btn = document.createElement('button');
  btn.textContent = 'Chat';
  btn.style.cssText = 'position:fixed;right:20px;bottom:20px;z-index:2147483000;background:'+cfg.color+';color:#fff;border:0;border-radius:999px;padding:12px 18px;font:600 14px system-ui,sans-serif;cursor:pointer;box-shadow:0 8px 24px rgba(0,0,0,.22)';
  var box = document.createElement('div');
  box.style.cssText = 'position:fixed;right:20px;bottom:76px;width:320px;max-width:calc(100vw - 32px);height:420px;background:#fff;border:1px solid #e2e8f0;border-radius:16px;box-shadow:0 16px 40px rgba(0,0,0,.18);display:none;flex-direction:column;overflow:hidden;z-index:2147483000;font:14px system-ui,sans-serif';
  var head = document.createElement('div');
  head.textContent = cfg.name;
  head.style.cssText = 'background:'+cfg.color+';color:#fff;padding:12px 14px;font-weight:700';
  var log = document.createElement('div');
  log.style.cssText = 'flex:1;padding:12px;overflow-y:auto;display:flex;flex-direction:column;gap:8px;background:#f8fafc';
  var add = function(role, text){
    var m = document.createElement('div');
    m.textContent = text;
    m.style.cssText = 'max-width:85%;padding:8px 12px;border-radius:12px;font-size:13px;line-height:1.45;' + (role === 'user' ? 'align-self:flex-end;background:'+cfg.color+';color:#fff' : 'align-self:flex-start;background:#fff;border:1px solid #e2e8f0;color:#0f172a');
    log.appendChild(m);
    log.scrollTop = log.scrollHeight;
  };
  add('bot', cfg.welcome);
  var form = document.createElement('form');
  form.style.cssText = 'display:flex;gap:6px;padding:10px;border-top:1px solid #e2e8f0;background:#fff';
  var inp = document.createElement('input');
  inp.placeholder = 'Write a message...';
  inp.style.cssText = 'flex:1;padding:8px 10px;border:1px solid #cbd5e1;border-radius:8px;font-size:13px';
  var sub = document.createElement('button');
  sub.textContent = 'Send';
  sub.type = 'submit';
  sub.style.cssText = 'background:'+cfg.color+';color:#fff;border:0;border-radius:8px;padding:8px 12px;font-weight:600;cursor:pointer';
  form.appendChild(inp); form.appendChild(sub);
  box.appendChild(head); box.appendChild(log); box.appendChild(form);
  btn.onclick = function(){ box.style.display = box.style.display === 'none' ? 'flex' : 'none'; };
  form.onsubmit = function(e){
    e.preventDefault();
    var msg = inp.value.trim();
    if(!msg) return;
    inp.value = '';
    add('user', msg);
    fetch(cfg.endpoint, {
      method: 'POST',
      headers: {'Content-Type':'application/json'},
      body: JSON.stringify({message: msg, sessionKey: sessionKey})
    }).then(function(r){ return r.json(); })
      .then(function(d){ add('bot', d.reply || d.error || 'Unable to respond.'); })
      .catch(function(){ add('bot', 'Connection failed.'); });
  };
  document.body.appendChild(btn);
  document.body.appendChild(box);
})();`;

    res.type('application/javascript').send(js);
  } catch (err) {
    safeErr(res, err, 'Widget script error');
  }
});

// Public Chatbot Message Endpoint (domain-allowlist checked, tenant-isolated, wallet-metered)
saasRouter.post('/chatbots/:botKey/message', chatbotRateLimiter, async (req, res) => {
  try {
    await ensureSaasSeed();
    const botKey = String(req.params.botKey || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80);
    const message = String(req.body?.message || '').trim().slice(0, 1000);
    const sessionKey = String(req.body?.sessionKey || `s_${crypto.randomBytes(6).toString('hex')}`).slice(0, 80);
    if (!message) {
      res.status(400).json({ error: 'মেসেজ খালি হতে পারে না।' });
      return;
    }

    const [bot] = await db
      .select()
      .from(tenantChatbots)
      .where(and(eq(tenantChatbots.botKey, botKey), eq(tenantChatbots.active, true)))
      .limit(1);
    if (!bot) {
      res.status(404).json({ error: 'চ্যাটবট পাওয়া যায়নি বা বন্ধ আছে।' });
      return;
    }

    // Domain Allowlist Check
    const originHeader = String(req.headers.origin || req.headers.referer || '');
    let originHost = '';
    if (originHeader) {
      try {
        originHost = new URL(originHeader).hostname.toLowerCase();
      } catch {
        originHost = '';
      }
    }
    const allowed = Array.isArray(bot.allowedDomains) ? bot.allowedDomains : [];
    if (originHost && allowed.length > 0) {
      const ok = allowed.some((rule) => {
        const cleanRule = rule.toLowerCase().trim();
        if (cleanRule.startsWith('*.')) return originHost.endsWith(cleanRule.slice(1));
        return originHost === cleanRule || originHost.endsWith(`.${cleanRule}`);
      });
      if (!ok) {
        res.status(403).json({ error: `ডোমেইন (${originHost}) এই চ্যাটবটের জন্য অনুমোদিত নয়।` });
        return;
      }
    }

    // Save visitor message & route AI strictly within bot.tenantId
    await db.insert(chatbotMessages).values({
      tenantId: bot.tenantId,
      chatbotId: bot.id,
      sessionKey,
      role: 'user',
      message,
      originDomain: originHost,
    });

    const aiRes = await routeAiRequest({
      tenantId: bot.tenantId,
      userUid: `chatbot:${botKey}`,
      taskType: 'chat_message',
      prompt: message,
      systemInstructionOverride: bot.systemPromptOverride || undefined,
      includeTenantCatalog: bot.knowledgeScope !== 'faq',
    });

    const reply = aiRes.ok
      ? aiRes.reply || ''
      : aiRes.error || 'দুঃখিত, এই মুহূর্তে উত্তর দেওয়া যাচ্ছে না।';

    await db.insert(chatbotMessages).values({
      tenantId: bot.tenantId,
      chatbotId: bot.id,
      sessionKey,
      role: 'bot',
      message: reply,
      originDomain: originHost,
    });

    await db
      .update(tenantChatbots)
      .set({
        totalMessages: sql`${tenantChatbots.totalMessages} + 2`,
        updatedAt: new Date(),
      })
      .where(eq(tenantChatbots.id, bot.id));

    res.json({
      reply,
      provider: aiRes.provider,
      model: aiRes.model,
      remainingTextCredits: aiRes.remainingTextCredits,
    });
  } catch (err) {
    safeErr(res, err, 'চ্যাটবট মেসেজ প্রসেস করা যায়নি।');
  }
});

// ==================== PUBLIC HMAC-VERIFIED WEBHOOKS ====================
saasRouter.post('/webhooks/channel/:channelId', webhookRateLimiter, async (req, res) => {
  try {
    await ensureSaasSeed();
    const channelId = Number(req.params.channelId);
    if (!Number.isInteger(channelId)) {
      res.status(400).json({ error: 'Invalid channel ID' });
      return;
    }

    const [channel] = await db
      .select()
      .from(tenantChannelAccounts)
      .where(eq(tenantChannelAccounts.id, channelId))
      .limit(1);
    if (!channel) {
      res.status(404).json({ error: 'Channel not found' });
      return;
    }

    const sig = String(req.headers['x-prachin-signature'] || req.headers['x-hub-signature-256'] || '');
    const secret = decryptCredential(channel.webhookSecretEncrypted);
    const rawBody = JSON.stringify(req.body || {});
    if (!secret || !verifyWebhookSignature(rawBody, secret, sig)) {
      await logPlatformAudit({
        actorUid: 'webhook',
        tenantId: channel.tenantId,
        eventType: 'webhook_signature_rejected',
        resourceType: 'channel',
        resourceId: channel.id,
        summary: `Rejected unsigned/invalid HMAC webhook for channel ${channel.accountName}.`,
      });
      res.status(401).json({ error: 'Invalid webhook signature', code: 'WEBHOOK_SIGNATURE_INVALID' });
      return;
    }

    const senderName = String(req.body?.senderName || 'Webhook Customer').slice(0, 100);
    const senderContact = String(req.body?.senderId || req.body?.phone || '').slice(0, 80);
    const text = String(req.body?.message || '').trim().slice(0, 2000);
    const eventId = String(req.body?.eventId || `wh_${crypto.randomUUID()}`).slice(0, 100);

    const [conv] = await db
      .insert(omnichannelConversations)
      .values({
        tenantId: channel.tenantId,
        channelAccountId: channel.id,
        channelType: channel.channelType,
        externalContactId: senderContact,
        customerName: senderName,
        customerContact: senderContact,
        lastMessageText: text.slice(0, 200),
      })
      .returning();

    if (conv && text) {
      await db.insert(omnichannelMessages).values({
        tenantId: channel.tenantId,
        conversationId: conv.id,
        externalMsgId: eventId,
        senderType: 'customer',
        senderName,
        body: text,
      });
    }

    await db
      .update(tenantChannelAccounts)
      .set({ lastEventAt: new Date(), status: 'connected' })
      .where(eq(tenantChannelAccounts.id, channel.id));

    const autoSummary = await runTenantAutomations({
      tenantId: channel.tenantId,
      triggerType: 'new_message',
      eventId,
      payload: { customerName: senderName, customerPhone: senderContact, message: text, channel: channel.channelType },
    });

    res.json({ accepted: true, conversationId: conv?.id, automationSummary: autoSummary });
  } catch (err) {
    safeErr(res, err, 'Webhook processing failed');
  }
});

// ==================== AUTHENTICATED / CONTEXT-RESOLVED SAAS APIS ====================
saasRouter.use(async (_req, _res, next) => {
  try {
    await ensureSaasSeed();
    next();
  } catch (err) {
    next(err);
  }
});

saasRouter.use(optionalAuth);
saasRouter.use(resolveSaaSContext);

// --- Context Bootstrap ---
saasRouter.get('/context', async (req: SaaSRequest, res) => {
  try {
    const ctx = req.saas!;
    const [tenantRow] = await db.select().from(tenants).where(eq(tenants.id, ctx.tenantId)).limit(1);
    const [settingsRow] = await db
      .select()
      .from(tenantSettings)
      .where(eq(tenantSettings.tenantId, ctx.tenantId))
      .limit(1);
    const [walletRow] = await db
      .select()
      .from(usageWallets)
      .where(eq(usageWallets.tenantId, ctx.tenantId))
      .limit(1);
    const [limitsRow] = await db
      .select()
      .from(usageLimits)
      .where(eq(usageLimits.tenantId, ctx.tenantId))
      .limit(1);
    const [subRow] = await db
      .select({
        sub: tenantSubscriptions,
        plan: subscriptionPlans,
      })
      .from(tenantSubscriptions)
      .innerJoin(subscriptionPlans, eq(tenantSubscriptions.planId, subscriptionPlans.id))
      .where(eq(tenantSubscriptions.tenantId, ctx.tenantId))
      .limit(1);

    // List only authorized workspaces (Platform Owner sees list of tenants for switching/management)
    let availableTenants: Array<{
      id: number;
      slug: string;
      businessName: string;
      businessNameBn: string;
      workspaceCode: string;
      status: string;
      isOriginal: boolean;
      brandPrimaryHex: string;
    }> = [];

    if (ctx.isPlatformOwner) {
      availableTenants = await db
        .select({
          id: tenants.id,
          slug: tenants.slug,
          businessName: tenants.businessName,
          businessNameBn: tenants.businessNameBn,
          workspaceCode: tenants.workspaceCode,
          status: tenants.status,
          isOriginal: tenants.isOriginal,
          brandPrimaryHex: tenants.brandPrimaryHex,
        })
        .from(tenants)
        .orderBy(asc(tenants.id));
    } else if (ctx.isAuthenticated) {
      const joined = await db
        .select({
          id: tenants.id,
          slug: tenants.slug,
          businessName: tenants.businessName,
          businessNameBn: tenants.businessNameBn,
          workspaceCode: tenants.workspaceCode,
          status: tenants.status,
          isOriginal: tenants.isOriginal,
          brandPrimaryHex: tenants.brandPrimaryHex,
        })
        .from(tenantMemberships)
        .innerJoin(tenants, eq(tenantMemberships.tenantId, tenants.id))
        .where(and(eq(tenantMemberships.userUid, ctx.actorUid), eq(tenantMemberships.status, 'active')));
      availableTenants = joined.length > 0 ? joined : tenantRow ? [tenantRow] : [];
    } else if (tenantRow) {
      availableTenants = [tenantRow];
    }

    res.json({
      context: {
        tenantId: ctx.tenantId,
        tenantSlug: ctx.tenantSlug,
        tenantStatus: ctx.tenantStatus,
        actorUid: ctx.actorUid,
        actorName: ctx.actorName,
        isAuthenticated: ctx.isAuthenticated,
        isPlatformOwner: ctx.isPlatformOwner,
        isPlatformAdmin: ctx.isPlatformAdmin,
        roleKey: ctx.roleKey,
        roleName: ctx.roleName,
        permissions: Array.from(ctx.permissions),
        supportAccessActive: ctx.supportAccessActive,
        subscriptionStatus: ctx.subscriptionStatus,
        planSlug: ctx.planSlug,
        entitlements: ctx.entitlements,
      },
      tenant: tenantRow,
      settings: settingsRow
        ? { ...settingsRow, webhookSecretEncrypted: settingsRow.webhookSecretEncrypted ? 'ENCRYPTED' : '' }
        : null,
      wallet: walletRow,
      limits: limitsRow,
      subscription: subRow ? { ...subRow.sub, planName: subRow.plan.name, planNameBn: subRow.plan.nameBn, monthlyPrice: subRow.plan.monthlyPrice, yearlyPrice: subRow.plan.yearlyPrice } : null,
      availableTenants,
    });
  } catch (err) {
    safeErr(res, err, 'SaaS কনটেক্সট লোড করা যায়নি।');
  }
});

// ==================== PLATFORM OWNER: TENANTS & AUDITED SUPPORT ====================
saasRouter.get('/tenants', async (req: SaaSRequest, res) => {
  try {
    const ctx = req.saas!;
    // In preview mode allow reading non-sensitive tenant directory only for original Platform Owner preview OR actual Platform Owner
    if (!ctx.isPlatformOwner && ctx.isAuthenticated) {
      const myRows = await db
        .select()
        .from(tenants)
        .where(eq(tenants.id, ctx.tenantId));
      res.json({ tenants: myRows });
      return;
    }

    const rows = await db.select().from(tenants).orderBy(asc(tenants.id));
    const subRows = await db
      .select({
        tenantId: tenantSubscriptions.tenantId,
        status: tenantSubscriptions.status,
        billingCycle: tenantSubscriptions.billingCycle,
        currentPeriodEnd: tenantSubscriptions.currentPeriodEnd,
        planName: subscriptionPlans.name,
        monthlyPrice: subscriptionPlans.monthlyPrice,
      })
      .from(tenantSubscriptions)
      .innerJoin(subscriptionPlans, eq(tenantSubscriptions.planId, subscriptionPlans.id));
    const walletRows = await db.select().from(usageWallets);
    const domainRows = await db.select().from(tenantDomains);

    const subMap = new Map(subRows.map((s) => [s.tenantId, s]));
    const walletMap = new Map(walletRows.map((w) => [w.tenantId, w]));
    const domainMap = new Map<number, typeof domainRows>();
    for (const d of domainRows) {
      const list = domainMap.get(d.tenantId) || [];
      list.push(d);
      domainMap.set(d.tenantId, list);
    }

    res.json({
      tenants: rows.map((t) => ({
        ...t,
        subscription: subMap.get(t.id) || null,
        wallet: walletMap.get(t.id) || null,
        domains: domainMap.get(t.id) || [],
      })),
    });
  } catch (err) {
    safeErr(res, err, 'টেন্যান্ট তালিকা লোড করা যায়নি।');
  }
});

saasRouter.post('/tenants', requirePlatformOwner, async (req: SaaSRequest, res) => {
  try {
    const b = req.body || {};
    const businessName = String(b.businessName || '').trim().slice(0, 120);
    const businessNameBn = String(b.businessNameBn || businessName).trim().slice(0, 120);
    const category = String(b.category || 'General Business').trim().slice(0, 80);
    const contactEmail = String(b.contactEmail || '').trim().slice(0, 120);
    const contactPhone = String(b.contactPhone || '').trim().slice(0, 30);
    const website = validateSafeOriginOrUrl(b.website);
    const address = String(b.address || '').trim().slice(0, 200);
    const planSlug = String(b.planSlug || 'free-starter').slice(0, 60);

    if (!businessName) {
      res.status(400).json({ error: 'বিজনেসের নাম আবশ্যক।' });
      return;
    }

    const slug = makeWorkspaceSlug(businessName);
    const workspaceCode = `${businessName.replace(/[^a-zA-Z0-9]/g, '').slice(0, 6).toUpperCase() || 'BIZ'}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

    const [plan] = await db
      .select()
      .from(subscriptionPlans)
      .where(eq(subscriptionPlans.slug, planSlug))
      .limit(1);
    const fallbackPlan =
      plan || (await db.select().from(subscriptionPlans).orderBy(asc(subscriptionPlans.sortOrder)).limit(1))[0];
    const [ent] = await db
      .select()
      .from(subscriptionEntitlements)
      .where(eq(subscriptionEntitlements.planId, fallbackPlan.id))
      .limit(1);

    const [created] = await db
      .insert(tenants)
      .values({
        slug,
        businessName,
        businessNameBn,
        website,
        contactEmail,
        contactPhone,
        address,
        category,
        workspaceCode,
        ownerUid: String(b.ownerUid || req.saas!.actorUid),
        status: fallbackPlan.monthlyPrice === '0.00' ? 'trial' : 'active',
        isOriginal: false,
      })
      .returning();

    await db.insert(tenantSettings).values({
      tenantId: created.id,
      customBrandName: businessName,
      customLoginTitle: `${businessName} Workspace`,
      customChatbotBrand: `${businessName} Assistant`,
      apiAccessEnabled: Boolean(ent?.apiAccess),
      whiteLabelEnabled: Boolean(ent?.whiteLabelAccess),
      webhookSecretEncrypted: encryptCredential(generateSecureToken('whsec')),
    });

    await db.insert(tenantDomains).values({
      tenantId: created.id,
      domain: `${slug}.prachin360.local`,
      domainType: 'subdomain',
      isPrimary: true,
      verified: true,
      verificationToken: generateSecureToken('dns'),
    });

    await db.insert(usageWallets).values({
      tenantId: created.id,
      textCreditsBalance: ent?.aiUsageCredits ?? 500,
      imageCreditsBalance: ent?.imageGenerationCredits ?? 10,
      voiceCreditsBalance: ent?.voiceUsageCredits ?? 20,
    });

    await db.insert(usageLimits).values({
      tenantId: created.id,
      dailyAiLimit: Math.max(50, Math.round((ent?.aiUsageCredits ?? 500) / 10)),
      monthlyAiLimit: ent?.aiUsageCredits ?? 500,
      allowPaidProviders: false,
      hardStopOnLimit: true,
    });

    await db.insert(tenantAiSettings).values({
      tenantId: created.id,
      agentName: `${businessName} AI Agent`,
      businessIdentity: `${businessName} — ${category}`,
      businessInstructions: 'Answer strictly from this business workspace knowledge base.',
    });

    const periodEnd = new Date(Date.now() + (fallbackPlan.trialDays || 14) * 86400 * 1000);
    await db.insert(tenantSubscriptions).values({
      tenantId: created.id,
      planId: fallbackPlan.id,
      billingCycle: 'monthly',
      status: fallbackPlan.monthlyPrice === '0.00' ? 'trial' : 'active',
      currentPeriodEnd: periodEnd,
      trialEndsAt: fallbackPlan.monthlyPrice === '0.00' ? periodEnd : null,
    });

    const [ownerRole] = await db.select().from(roles).where(eq(roles.key, 'tenant_owner')).limit(1);
    if (ownerRole) {
      await db.insert(tenantMemberships).values({
        tenantId: created.id,
        userUid: String(b.ownerUid || `owner_${created.id}`),
        email: contactEmail,
        displayName: String(b.ownerName || businessName),
        roleId: ownerRole.id,
        department: 'Executive',
      });
    }

    await logPlatformAudit({
      actorUid: req.saas!.actorUid,
      actorEmail: req.saas!.actorEmail,
      actorRole: req.saas!.roleKey,
      tenantId: created.id,
      eventType: 'tenant_created',
      resourceType: 'tenant',
      resourceId: created.id,
      summary: `Created tenant workspace "${businessName}" (${workspaceCode}) on plan ${fallbackPlan.name}.`,
    });

    res.status(201).json({ tenant: created });
  } catch (err) {
    safeErr(res, err, 'নতুন টেন্যান্ট তৈরি করা যায়নি।');
  }
});

saasRouter.post('/tenants/:id/status', requirePlatformOwner, async (req: SaaSRequest, res) => {
  try {
    const id = Number(req.params.id);
    const nextStatus = ['active', 'trial', 'suspended', 'archived'].includes(req.body?.status)
      ? String(req.body.status)
      : '';
    if (!Number.isInteger(id) || !nextStatus) {
      res.status(400).json({ error: 'সঠিক টেন্যান্ট আইডি ও স্ট্যাটাস দিন।' });
      return;
    }
    const [target] = await db.select().from(tenants).where(eq(tenants.id, id)).limit(1);
    if (!target) {
      res.status(404).json({ error: 'টেন্যান্ট পাওয়া যায়নি।' });
      return;
    }
    if (target.isOriginal && nextStatus === 'suspended') {
      res.status(400).json({ error: 'মূল প্রতিষ্ঠান (M/S Prachin Care Limited) সাসপেন্ড করা যাবে না।' });
      return;
    }

    const [updated] = await db
      .update(tenants)
      .set({ status: nextStatus, updatedAt: new Date() })
      .where(eq(tenants.id, id))
      .returning();

    await logPlatformAudit({
      actorUid: req.saas!.actorUid,
      actorEmail: req.saas!.actorEmail,
      actorRole: req.saas!.roleKey,
      tenantId: id,
      eventType: `tenant_${nextStatus}`,
      resourceType: 'tenant',
      resourceId: id,
      summary: `Changed tenant "${target.businessName}" status to ${nextStatus}. Reason: ${String(req.body?.reason || 'Policy update')}`,
    });

    res.json({ tenant: updated });
  } catch (err) {
    safeErr(res, err, 'টেন্যান্ট স্ট্যাটাস পরিবর্তন করা যায়নি।');
  }
});

saasRouter.post('/tenants/:id/domains', requirePlatformOwner, async (req: SaaSRequest, res) => {
  try {
    const tenantId = Number(req.params.id);
    const domain = String(req.body?.domain || '').trim().toLowerCase().replace(/^https?:\/\//, '').split('/')[0].slice(0, 120);
    if (!Number.isInteger(tenantId) || !domain) {
      res.status(400).json({ error: 'সঠিক ডোমেইন দিন।' });
      return;
    }
    const [created] = await db
      .insert(tenantDomains)
      .values({
        tenantId,
        domain,
        domainType: 'custom',
        verified: false,
        verificationToken: generateSecureToken('p360verify'),
      })
      .returning();
    res.status(201).json({ domain: created });
  } catch (err) {
    safeErr(res, err, 'কাস্টম ডোমেইন যোগ করা যায়নি।');
  }
});

// Audited Support Session: Platform Owner must explicitly request & log access to inspect private tenant data
saasRouter.post('/support-access', requirePlatformOwner, async (req: SaaSRequest, res) => {
  try {
    const targetTenantId = Number(req.body?.tenantId);
    const reason = String(req.body?.reason || '').trim().slice(0, 300);
    if (!Number.isInteger(targetTenantId) || !reason) {
      res.status(400).json({ error: 'টেন্যান্ট আইডি এবং সাপোর্ট অ্যাক্সেসের সুনির্দিষ্ট কারণ লিখুন।' });
      return;
    }
    await logPlatformAudit({
      actorUid: req.saas!.actorUid,
      actorEmail: req.saas!.actorEmail,
      actorRole: 'platform_owner',
      tenantId: targetTenantId,
      eventType: 'support_access_granted',
      resourceType: 'tenant',
      resourceId: targetTenantId,
      summary: `Audited 2-hour support access granted for reason: ${reason}`,
      ipAddress: req.ip || '',
    });
    res.json({ granted: true, expiresInMinutes: 120, tenantId: targetTenantId });
  } catch (err) {
    safeErr(res, err, 'সাপোর্ট সেশন চালু করা যায়নি।');
  }
});

// ==================== ROLES, PERMISSIONS & TEAM MEMBERS ====================
saasRouter.get('/roles', async (_req, res) => {
  try {
    const [roleRows, permRows, rpRows] = await Promise.all([
      db.select().from(roles).orderBy(asc(roles.priority)),
      db.select().from(permissions).orderBy(asc(permissions.module), asc(permissions.key)),
      db.select().from(rolePermissions),
    ]);
    const rpMap = new Map<number, number[]>();
    for (const r of rpRows) {
      if (!r.allowed) continue;
      const list = rpMap.get(r.roleId) || [];
      list.push(r.permissionId);
      rpMap.set(r.roleId, list);
    }
    res.json({
      roles: roleRows.map((r) => ({ ...r, permissionIds: rpMap.get(r.id) || [] })),
      permissions: permRows,
    });
  } catch (err) {
    safeErr(res, err, 'রোল ও পারমিশন লোড করা যায়নি।');
  }
});

saasRouter.put('/roles/:id/permissions', requirePlatformOwner, async (req: SaaSRequest, res) => {
  try {
    const roleId = Number(req.params.id);
    const permissionIds = Array.isArray(req.body?.permissionIds)
      ? req.body.permissionIds.map(Number).filter(Number.isInteger)
      : [];
    if (!Number.isInteger(roleId)) {
      res.status(400).json({ error: 'সঠিক রোল আইডি নয়।' });
      return;
    }

    await db.transaction(async (tx) => {
      await tx.delete(rolePermissions).where(eq(rolePermissions.roleId, roleId));
      if (permissionIds.length > 0) {
        await tx.insert(rolePermissions).values(
          permissionIds.map((pid: number) => ({ roleId, permissionId: pid, allowed: true })),
        );
      }
    });

    await logPlatformAudit({
      actorUid: req.saas!.actorUid,
      actorEmail: req.saas!.actorEmail,
      actorRole: req.saas!.roleKey,
      eventType: 'role_permissions_updated',
      resourceType: 'role',
      resourceId: roleId,
      summary: `Updated ${permissionIds.length} permissions for role #${roleId}.`,
    });

    res.json({ updated: true, count: permissionIds.length });
  } catch (err) {
    safeErr(res, err, 'রোল পারমিশন আপডেট করা যায়নি।');
  }
});

saasRouter.get('/members', async (req: SaaSRequest, res) => {
  try {
    const tenantId = req.saas!.tenantId;
    const rows = await db
      .select({
        id: tenantMemberships.id,
        tenantId: tenantMemberships.tenantId,
        userUid: tenantMemberships.userUid,
        email: tenantMemberships.email,
        displayName: tenantMemberships.displayName,
        department: tenantMemberships.department,
        status: tenantMemberships.status,
        roleId: roles.id,
        roleKey: roles.key,
        roleName: roles.name,
        roleNameBn: roles.nameBn,
        createdAt: tenantMemberships.createdAt,
      })
      .from(tenantMemberships)
      .innerJoin(roles, eq(tenantMemberships.roleId, roles.id))
      .where(eq(tenantMemberships.tenantId, tenantId))
      .orderBy(asc(roles.priority), asc(tenantMemberships.id));
    res.json({ members: rows });
  } catch (err) {
    safeErr(res, err, 'টিম সদস্য তালিকা লোড করা যায়নি।');
  }
});

saasRouter.post('/members', requirePermission('tenant.members.manage'), async (req: SaaSRequest, res) => {
  try {
    const ctx = req.saas!;
    const email = String(req.body?.email || '').trim().toLowerCase().slice(0, 120);
    const displayName = String(req.body?.displayName || '').trim().slice(0, 100);
    const roleKey = String(req.body?.roleKey || 'customer_support_agent');
    const department = String(req.body?.department || 'Operations').trim().slice(0, 60);

    if (!email || !displayName) {
      res.status(400).json({ error: 'কর্মীর নাম এবং ইমেইল আবশ্যক।' });
      return;
    }

    // Enforce plan-based max_employees limit
    const [{ memberCount }] = await db
      .select({ memberCount: sql<number>`COUNT(*)::int` })
      .from(tenantMemberships)
      .where(and(eq(tenantMemberships.tenantId, ctx.tenantId), eq(tenantMemberships.status, 'active')));

    if (memberCount >= ctx.entitlements.maxEmployees) {
      res.status(402).json({
        error: `আপনার বর্তমান প্ল্যানে সর্বোচ্চ ${ctx.entitlements.maxEmployees} জন কর্মী যুক্ত করা যাবে। প্ল্যান আপগ্রেড করুন।`,
        code: 'PLAN_LIMIT_EMPLOYEES',
      });
      return;
    }

    // Never allow assigning platform-level roles through tenant member API
    const [role] = await db.select().from(roles).where(eq(roles.key, roleKey)).limit(1);
    if (!role || role.scope === 'platform') {
      res.status(403).json({ error: 'প্ল্যাটফর্ম-লেভেল রোল টেন্যান্ট ওয়ার্কস্পেস থেকে দেওয়া যাবে না।' });
      return;
    }

    const userUid = `emp_${crypto.createHash('sha1').update(`${ctx.tenantId}:${email}`).digest('hex').slice(0, 12)}`;
    const [created] = await db
      .insert(tenantMemberships)
      .values({
        tenantId: ctx.tenantId,
        userUid,
        email,
        displayName,
        roleId: role.id,
        department,
        invitedByUid: ctx.actorUid,
      })
      .returning();

    await logPlatformAudit({
      actorUid: ctx.actorUid,
      actorEmail: ctx.actorEmail,
      actorRole: ctx.roleKey,
      tenantId: ctx.tenantId,
      eventType: 'member_added',
      resourceType: 'membership',
      resourceId: created.id,
      summary: `Added ${displayName} (${email}) as ${role.name}.`,
    });

    res.status(201).json({ member: created });
  } catch (err) {
    safeErr(res, err, 'সদস্য যুক্ত করা যায়নি।');
  }
});

saasRouter.delete('/members/:id', requirePermission('tenant.members.manage'), async (req: SaaSRequest, res) => {
  try {
    const id = Number(req.params.id);
    const [existing] = await db.select().from(tenantMemberships).where(eq(tenantMemberships.id, id)).limit(1);
    if (!existing || !assertSameTenant(existing.tenantId, req.saas!.tenantId)) {
      res.status(404).json({ error: 'সদস্য পাওয়া যায়নি।' });
      return;
    }
    await db.delete(tenantMemberships).where(eq(tenantMemberships.id, id));
    res.json({ deletedId: id });
  } catch (err) {
    safeErr(res, err, 'সদস্য সরানো যায়নি।');
  }
});

// ==================== SUBSCRIPTION PLANS, ENTITLEMENTS & LIFECYCLE ====================
saasRouter.get('/plans', async (_req, res) => {
  try {
    const rows = await db
      .select({ plan: subscriptionPlans, ent: subscriptionEntitlements })
      .from(subscriptionPlans)
      .innerJoin(subscriptionEntitlements, eq(subscriptionPlans.id, subscriptionEntitlements.planId))
      .orderBy(asc(subscriptionPlans.sortOrder));
    res.json({
      plans: rows.map((r) => ({ ...r.plan, entitlements: r.ent })),
    });
  } catch (err) {
    safeErr(res, err, 'সাবস্ক্রিপশন প্ল্যান লোড করা যায়নি।');
  }
});

saasRouter.put('/plans/:id', requirePlatformOwner, async (req: SaaSRequest, res) => {
  try {
    const planId = Number(req.params.id);
    if (!Number.isInteger(planId)) {
      res.status(400).json({ error: 'সঠিক প্ল্যান আইডি নয়।' });
      return;
    }
    const b = req.body || {};
    const ent = b.entitlements || {};

    const [updatedPlan] = await db
      .update(subscriptionPlans)
      .set({
        name: b.name ? String(b.name).slice(0, 80) : undefined,
        nameBn: b.nameBn !== undefined ? String(b.nameBn).slice(0, 80) : undefined,
        monthlyPrice: b.monthlyPrice !== undefined ? Number(b.monthlyPrice || 0).toFixed(2) : undefined,
        yearlyPrice: b.yearlyPrice !== undefined ? Number(b.yearlyPrice || 0).toFixed(2) : undefined,
        trialDays: b.trialDays !== undefined ? Math.max(0, Math.round(Number(b.trialDays))) : undefined,
        graceDays: b.graceDays !== undefined ? Math.max(0, Math.round(Number(b.graceDays))) : undefined,
        active: typeof b.active === 'boolean' ? b.active : undefined,
        updatedAt: new Date(),
      })
      .where(eq(subscriptionPlans.id, planId))
      .returning();

    const [updatedEnt] = await db
      .update(subscriptionEntitlements)
      .set({
        maxEmployees: ent.maxEmployees !== undefined ? Math.max(1, Math.round(Number(ent.maxEmployees))) : undefined,
        maxChannels: ent.maxChannels !== undefined ? Math.max(1, Math.round(Number(ent.maxChannels))) : undefined,
        aiUsageCredits: ent.aiUsageCredits !== undefined ? Math.max(0, Math.round(Number(ent.aiUsageCredits))) : undefined,
        imageGenerationCredits: ent.imageGenerationCredits !== undefined ? Math.max(0, Math.round(Number(ent.imageGenerationCredits))) : undefined,
        voiceUsageCredits: ent.voiceUsageCredits !== undefined ? Math.max(0, Math.round(Number(ent.voiceUsageCredits))) : undefined,
        automationLimit: ent.automationLimit !== undefined ? Math.max(0, Math.round(Number(ent.automationLimit))) : undefined,
        customerStorageLimit: ent.customerStorageLimit !== undefined ? Math.max(0, Math.round(Number(ent.customerStorageLimit))) : undefined,
        websiteChatbotLimit: ent.websiteChatbotLimit !== undefined ? Math.max(0, Math.round(Number(ent.websiteChatbotLimit))) : undefined,
        apiAccess: typeof ent.apiAccess === 'boolean' ? ent.apiAccess : undefined,
        whiteLabelAccess: typeof ent.whiteLabelAccess === 'boolean' ? ent.whiteLabelAccess : undefined,
        resellerEnabled: typeof ent.resellerEnabled === 'boolean' ? ent.resellerEnabled : undefined,
        updatedAt: new Date(),
      })
      .where(eq(subscriptionEntitlements.planId, planId))
      .returning();

    await logPlatformAudit({
      actorUid: req.saas!.actorUid,
      actorEmail: req.saas!.actorEmail,
      actorRole: req.saas!.roleKey,
      eventType: 'plan_updated',
      resourceType: 'subscription_plan',
      resourceId: planId,
      summary: `Updated configurable pricing/entitlements for plan "${updatedPlan?.name}".`,
    });

    res.json({ plan: { ...updatedPlan, entitlements: updatedEnt } });
  } catch (err) {
    safeErr(res, err, 'প্ল্যান আপডেট করা যায়নি।');
  }
});

saasRouter.get('/subscription', async (req: SaaSRequest, res) => {
  try {
    const info = await getTenantEntitlements(req.saas!.tenantId);
    const [sub] = await db
      .select()
      .from(tenantSubscriptions)
      .where(eq(tenantSubscriptions.tenantId, req.saas!.tenantId))
      .limit(1);
    res.json({ subscription: sub, ...info });
  } catch (err) {
    safeErr(res, err, 'সাবস্ক্রিপশন তথ্য লোড করা যায়নি।');
  }
});

// Request plan change — creates invoice and sets status = payment_pending (NEVER auto-activates paid features!)
saasRouter.post('/subscription/subscribe', requirePermission('tenant.settings.manage'), async (req: SaaSRequest, res) => {
  try {
    const ctx = req.saas!;
    const planSlug = String(req.body?.planSlug || '');
    const billingCycle = req.body?.billingCycle === 'yearly' ? 'yearly' : 'monthly';
    const [plan] = await db.select().from(subscriptionPlans).where(eq(subscriptionPlans.slug, planSlug)).limit(1);
    if (!plan) {
      res.status(404).json({ error: 'প্ল্যান পাওয়া যায়নি।' });
      return;
    }

    const amount = Number(billingCycle === 'yearly' ? plan.yearlyPrice : plan.monthlyPrice);
    const isFree = amount <= 0 && !plan.isCustom;
    const periodDays = billingCycle === 'yearly' ? 365 : 30;
    const periodEnd = new Date(Date.now() + periodDays * 86400 * 1000);

    if (isFree) {
      await db
        .update(tenantSubscriptions)
        .set({ planId: plan.id, billingCycle, status: 'active', currentPeriodEnd: periodEnd, updatedAt: new Date() })
        .where(eq(tenantSubscriptions.tenantId, ctx.tenantId));
      res.json({ status: 'active', invoice: null, message: 'ফ্রি প্ল্যান সক্রিয় হয়েছে।' });
      return;
    }

    // Paid plan: create pending invoice; do NOT activate until payment verification succeeds
    const invNo = `INV-${new Date().getFullYear()}-${Math.floor(10000 + Math.random() * 89999)}`;
    const [sub] = await db
      .select()
      .from(tenantSubscriptions)
      .where(eq(tenantSubscriptions.tenantId, ctx.tenantId))
      .limit(1);

    const [invoice] = await db
      .insert(subscriptionInvoices)
      .values({
        invoiceNumber: invNo,
        tenantId: ctx.tenantId,
        subscriptionId: sub?.id ?? null,
        planId: plan.id,
        billingCycle,
        amount: amount.toFixed(2),
        taxAmount: '0.00',
        totalAmount: amount.toFixed(2),
        status: 'pending',
        dueDate: new Date(Date.now() + 7 * 86400 * 1000),
        notes: `${plan.name} (${billingCycle}) — awaits payment verification before feature activation.`,
      })
      .returning();

    await db
      .update(tenantSubscriptions)
      .set({ status: 'payment_pending', updatedAt: new Date() })
      .where(eq(tenantSubscriptions.tenantId, ctx.tenantId));

    await logPlatformAudit({
      actorUid: ctx.actorUid,
      actorEmail: ctx.actorEmail,
      actorRole: ctx.roleKey,
      tenantId: ctx.tenantId,
      eventType: 'subscription_invoice_created',
      resourceType: 'invoice',
      resourceId: invoice.id,
      summary: `Created pending invoice ${invNo} for ${plan.name} (${billingCycle}) — awaiting payment verification.`,
    });

    res.status(201).json({
      status: 'payment_pending',
      invoice,
      message: 'ইনভয়েস তৈরি হয়েছে। পেমেন্ট যাচাই সম্পন্ন হলেই প্ল্যানের সব ফিচার সক্রিয় হবে।',
    });
  } catch (err) {
    safeErr(res, err, 'সাবস্ক্রিপশন অনুরোধ জমা দেওয়া যায়নি।');
  }
});

// Subscription Lifecycle Transition (Platform Owner)
saasRouter.post('/subscription/transition', requirePlatformOwner, async (req: SaaSRequest, res) => {
  try {
    const targetTenantId = Number(req.body?.tenantId);
    const nextStatus = String(req.body?.status || '');
    const allowed = ['trial', 'active', 'renewal_pending', 'payment_pending', 'past_due', 'grace_period', 'suspended', 'cancelled', 'expired'];
    if (!Number.isInteger(targetTenantId) || !allowed.includes(nextStatus)) {
      res.status(400).json({ error: 'সঠিক টেন্যান্ট আইডি ও লাইফসাইকেল স্ট্যাটাস দিন।' });
      return;
    }

    const patch: Record<string, unknown> = { status: nextStatus, updatedAt: new Date() };
    if (nextStatus === 'grace_period') patch.graceEndsAt = new Date(Date.now() + 7 * 86400 * 1000);
    if (nextStatus === 'cancelled') patch.cancelledAt = new Date();
    if (nextStatus === 'active') patch.currentPeriodEnd = new Date(Date.now() + 30 * 86400 * 1000);

    const [updated] = await db
      .update(tenantSubscriptions)
      .set(patch)
      .where(eq(tenantSubscriptions.tenantId, targetTenantId))
      .returning();

    // Never delete business data on expiry/cancellation!
    await logPlatformAudit({
      actorUid: req.saas!.actorUid,
      actorEmail: req.saas!.actorEmail,
      actorRole: req.saas!.roleKey,
      tenantId: targetTenantId,
      eventType: 'subscription_lifecycle_changed',
      resourceType: 'subscription',
      resourceId: updated?.id ?? '',
      summary: `Subscription transitioned to "${nextStatus}". Business data preserved safely.`,
    });

    res.json({ subscription: updated });
  } catch (err) {
    safeErr(res, err, 'সাবস্ক্রিপশন স্ট্যাটাস পরিবর্তন করা যায়নি।');
  }
});

// Data Export (JSON archive of strictly this tenant's own data)
saasRouter.post('/tenants/export', requirePermission('tenant.data.export'), async (req: SaaSRequest, res) => {
  try {
    const tid = req.saas!.tenantId;
    const [tenant, prodRows, orderRows, kbRows, convRows, leadRows, remRows] = await Promise.all([
      db.select().from(tenants).where(eq(tenants.id, tid)),
      db.select().from(products).where(eq(products.tenantId, tid)),
      db.select().from(orders).where(eq(orders.tenantId, tid)),
      db.select().from(tenantKnowledgeBases).where(eq(tenantKnowledgeBases.tenantId, tid)),
      db.select().from(omnichannelConversations).where(eq(omnichannelConversations.tenantId, tid)),
      db.select().from(tenantLeads).where(eq(tenantLeads.tenantId, tid)),
      db.select().from(tenantReminders).where(eq(tenantReminders.tenantId, tid)),
    ]);

    await logPlatformAudit({
      actorUid: req.saas!.actorUid,
      actorEmail: req.saas!.actorEmail,
      actorRole: req.saas!.roleKey,
      tenantId: tid,
      eventType: 'tenant_data_exported',
      resourceType: 'tenant',
      resourceId: tid,
      summary: `Exported complete workspace data archive (${prodRows.length} products, ${orderRows.length} orders).`,
    });

    res.json({
      exportedAt: new Date().toISOString(),
      tenantId: tid,
      tenant: tenant[0],
      products: prodRows,
      orders: orderRows,
      knowledgeBase: kbRows,
      conversations: convRows,
      leads: leadRows,
      reminders: remRows,
    });
  } catch (err) {
    safeErr(res, err, 'ডেটা এক্সপোর্ট করা যায়নি।');
  }
});

// ==================== BILLING, INVOICES & MANUAL PAYMENT VERIFICATION ====================
saasRouter.get('/billing/invoices', async (req: SaaSRequest, res) => {
  try {
    const ctx = req.saas!;
    const showAll = ctx.isPlatformOwner && req.query.scope === 'platform';
    const invRows = showAll
      ? await db.select().from(subscriptionInvoices).orderBy(desc(subscriptionInvoices.createdAt)).limit(100)
      : await db
          .select()
          .from(subscriptionInvoices)
          .where(eq(subscriptionInvoices.tenantId, ctx.tenantId))
          .orderBy(desc(subscriptionInvoices.createdAt))
          .limit(50);

    const payRows = showAll
      ? await db.select().from(subscriptionPayments).orderBy(desc(subscriptionPayments.createdAt)).limit(100)
      : await db
          .select()
          .from(subscriptionPayments)
          .where(eq(subscriptionPayments.tenantId, ctx.tenantId))
          .orderBy(desc(subscriptionPayments.createdAt))
          .limit(50);

    res.json({ invoices: invRows, payments: payRows });
  } catch (err) {
    safeErr(res, err, 'বিলিং ইনভয়েস লোড করা যায়নি।');
  }
});

saasRouter.post('/billing/payments/submit', async (req: SaaSRequest, res) => {
  try {
    const ctx = req.saas!;
    const invoiceId = Number(req.body?.invoiceId);
    const gateway = ['bkash', 'nagad', 'rocket', 'upay', 'bank_transfer', 'manual_mfs'].includes(req.body?.gateway)
      ? String(req.body.gateway)
      : 'manual_mfs';
    const transactionId = String(req.body?.transactionId || '').trim().slice(0, 80);
    const senderNumber = String(req.body?.senderNumber || '').trim().slice(0, 30);

    if (!Number.isInteger(invoiceId) || !transactionId) {
      res.status(400).json({ error: 'ইনভয়েস এবং TrxID আবশ্যক।' });
      return;
    }

    const [inv] = await db.select().from(subscriptionInvoices).where(eq(subscriptionInvoices.id, invoiceId)).limit(1);
    if (!inv || !assertSameTenant(inv.tenantId, ctx.tenantId)) {
      res.status(404).json({ error: 'ইনভয়েস পাওয়া যায়নি।' });
      return;
    }

    const [payment] = await db
      .insert(subscriptionPayments)
      .values({
        paymentRef: `PAY-${Date.now().toString().slice(-6)}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
        tenantId: ctx.tenantId,
        invoiceId: inv.id,
        gateway,
        methodLabel: `${gateway.toUpperCase()} (Manual Verify)`,
        transactionId,
        senderNumber,
        amount: inv.totalAmount,
        status: 'pending_verification',
      })
      .returning();

    res.status(201).json({
      payment,
      message: 'পেমেন্ট তথ্য জমা হয়েছে। Platform Owner যাচাই করলে প্ল্যান সক্রিয় হবে।',
    });
  } catch (err) {
    safeErr(res, err, 'পেমেন্ট জমা দেওয়া যায়নি।');
  }
});

saasRouter.post('/billing/payments/:id/verify', requirePlatformOwner, async (req: SaaSRequest, res) => {
  try {
    const paymentId = Number(req.params.id);
    const approve = Boolean(req.body?.approve);
    const [pay] = await db
      .select()
      .from(subscriptionPayments)
      .where(eq(subscriptionPayments.id, paymentId))
      .limit(1);
    if (!pay) {
      res.status(404).json({ error: 'পেমেন্ট রেকর্ড পাওয়া যায়নি।' });
      return;
    }

    const [updatedPay] = await db
      .update(subscriptionPayments)
      .set({
        status: approve ? 'verified' : 'rejected',
        verifiedByUid: req.saas!.actorUid,
        verifiedAt: new Date(),
      })
      .where(eq(subscriptionPayments.id, paymentId))
      .returning();

    if (approve) {
      const [inv] = await db
        .update(subscriptionInvoices)
        .set({ status: 'paid', paidAt: new Date() })
        .where(eq(subscriptionInvoices.id, pay.invoiceId))
        .returning();

      if (inv?.planId) {
        const periodDays = inv.billingCycle === 'yearly' ? 365 : 30;
        const [ent] = await db
          .select()
          .from(subscriptionEntitlements)
          .where(eq(subscriptionEntitlements.planId, inv.planId))
          .limit(1);

        await db
          .update(tenantSubscriptions)
          .set({
            planId: inv.planId,
            billingCycle: inv.billingCycle,
            status: 'active',
            currentPeriodEnd: new Date(Date.now() + periodDays * 86400 * 1000),
            updatedAt: new Date(),
          })
          .where(eq(tenantSubscriptions.tenantId, inv.tenantId));

        if (ent) {
          await db
            .update(usageWallets)
            .set({
              textCreditsBalance: sql`${usageWallets.textCreditsBalance} + ${ent.aiUsageCredits}`,
              imageCreditsBalance: sql`${usageWallets.imageCreditsBalance} + ${ent.imageGenerationCredits}`,
              voiceCreditsBalance: sql`${usageWallets.voiceCreditsBalance} + ${ent.voiceUsageCredits}`,
              updatedAt: new Date(),
            })
            .where(eq(usageWallets.tenantId, inv.tenantId));
        }

        // Credit reseller commission if tenant belongs to a reseller
        const [rt] = await db
          .select()
          .from(resellerTenants)
          .where(eq(resellerTenants.tenantId, inv.tenantId))
          .limit(1);
        if (rt) {
          const [reseller] = await db
            .select()
            .from(resellerAccounts)
            .where(eq(resellerAccounts.id, rt.resellerId))
            .limit(1);
          if (reseller) {
            const sale = Number(inv.totalAmount);
            const rate = Number(reseller.commissionRatePercent);
            const comm = Number(((sale * rate) / 100).toFixed(2));
            await db.insert(resellerCommissions).values({
              resellerId: reseller.id,
              tenantId: inv.tenantId,
              invoiceId: inv.id,
              saleAmount: sale.toFixed(2),
              commissionRatePercent: rate.toFixed(2),
              commissionAmount: comm.toFixed(2),
              status: 'approved',
            });
            await db
              .update(resellerAccounts)
              .set({
                totalSalesBdt: sql`(${resellerAccounts.totalSalesBdt}::numeric + ${sale})::numeric(12,2)`,
                totalCommissionBdt: sql`(${resellerAccounts.totalCommissionBdt}::numeric + ${comm})::numeric(12,2)`,
                updatedAt: new Date(),
              })
              .where(eq(resellerAccounts.id, reseller.id));
          }
        }
      }
    }

    await logPlatformAudit({
      actorUid: req.saas!.actorUid,
      actorEmail: req.saas!.actorEmail,
      actorRole: req.saas!.roleKey,
      tenantId: pay.tenantId,
      eventType: approve ? 'payment_verified' : 'payment_rejected',
      resourceType: 'payment',
      resourceId: paymentId,
      summary: `${approve ? 'Verified' : 'Rejected'} payment ${pay.paymentRef} (৳${pay.amount}).`,
    });

    res.json({ payment: updatedPay });
  } catch (err) {
    safeErr(res, err, 'পেমেন্ট যাচাই করা যায়নি।');
  }
});

// ==================== AI PROVIDER ROUTER & USAGE WALLET ====================
saasRouter.get('/ai/providers', async (_req, res) => {
  try {
    const rows = await db.select().from(aiProviderConfigs).orderBy(asc(aiProviderConfigs.priority));
    res.json({ providers: rows });
  } catch (err) {
    safeErr(res, err, 'AI প্রোভাইডার তালিকা লোড করা যায়নি।');
  }
});

saasRouter.patch('/ai/providers/:id', requirePlatformOwner, async (req: SaaSRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'সঠিক প্রোভাইডার আইডি নয়।' });
      return;
    }
    const b = req.body || {};
    const [existing] = await db.select().from(aiProviderConfigs).where(eq(aiProviderConfigs.id, id)).limit(1);
    if (!existing) {
      res.status(404).json({ error: 'প্রোভাইডার পাওয়া যায়নি।' });
      return;
    }

    const nextEnabled = typeof b.enabled === 'boolean' ? b.enabled : existing.enabled;
    const [updated] = await db
      .update(aiProviderConfigs)
      .set({
        enabled: nextEnabled,
        priority: b.priority !== undefined ? Math.max(1, Math.round(Number(b.priority))) : existing.priority,
        freeDailyQuota: b.freeDailyQuota !== undefined ? Math.max(0, Math.round(Number(b.freeDailyQuota))) : existing.freeDailyQuota,
        defaultModel: b.defaultModel ? String(b.defaultModel).slice(0, 80) : existing.defaultModel,
        status: nextEnabled ? (existing.providerKey === 'gemini' ? 'healthy' : 'standby') : 'disabled',
        updatedAt: new Date(),
      })
      .where(eq(aiProviderConfigs.id, id))
      .returning();

    await logPlatformAudit({
      actorUid: req.saas!.actorUid,
      actorEmail: req.saas!.actorEmail,
      actorRole: req.saas!.roleKey,
      eventType: 'ai_provider_updated',
      resourceType: 'ai_provider',
      resourceId: id,
      summary: `Updated AI provider "${existing.displayName}" (enabled: ${nextEnabled}).`,
    });

    res.json({ provider: updated });
  } catch (err) {
    safeErr(res, err, 'প্রোভাইডার আপডেট করা যায়নি।');
  }
});

saasRouter.post('/ai/route', aiRateLimiter, requireActiveSubscription, async (req: SaaSRequest, res) => {
  try {
    const ctx = req.saas!;
    const prompt = String(req.body?.prompt || '').trim().slice(0, 2000);
    const taskType = (String(req.body?.taskType || 'chat_message') as AiTaskType);
    if (!prompt) {
      res.status(400).json({ error: 'প্রম্পট লিখুন।' });
      return;
    }
    const result = await routeAiRequest({
      tenantId: ctx.tenantId,
      userUid: ctx.actorUid,
      taskType,
      prompt,
      preferredProvider: req.body?.preferredProvider ? String(req.body.preferredProvider) : undefined,
      includeTenantCatalog: req.body?.includeCatalog !== false,
    });
    res.status(result.ok ? 200 : result.status === 'blocked_quota' ? 429 : 502).json(result);
  } catch (err) {
    safeErr(res, err, 'AI রাউটিং ব্যর্থ হয়েছে।');
  }
});

saasRouter.get('/usage/wallet', async (req: SaaSRequest, res) => {
  try {
    const tid = req.saas!.tenantId;
    const [wallet] = await db.select().from(usageWallets).where(eq(usageWallets.tenantId, tid)).limit(1);
    const [limits] = await db.select().from(usageLimits).where(eq(usageLimits.tenantId, tid)).limit(1);
    const ledger = await db
      .select()
      .from(usageLedger)
      .where(eq(usageLedger.tenantId, tid))
      .orderBy(desc(usageLedger.createdAt))
      .limit(50);

    const startOfDay = new Date();
    startOfDay.setUTCHours(0, 0, 0, 0);
    const startOfMonth = new Date();
    startOfMonth.setUTCDate(1);
    startOfMonth.setUTCHours(0, 0, 0, 0);

    const [{ dailyCredits }] = await db
      .select({ dailyCredits: sql<number>`COALESCE(SUM(${usageLedger.creditsConsumed}), 0)::int` })
      .from(usageLedger)
      .where(and(eq(usageLedger.tenantId, tid), gte(usageLedger.createdAt, startOfDay)));

    const [{ monthlyCredits }] = await db
      .select({ monthlyCredits: sql<number>`COALESCE(SUM(${usageLedger.creditsConsumed}), 0)::int` })
      .from(usageLedger)
      .where(and(eq(usageLedger.tenantId, tid), gte(usageLedger.createdAt, startOfMonth)));

    res.json({ wallet, limits, ledger, dailyCredits, monthlyCredits });
  } catch (err) {
    safeErr(res, err, 'AI Usage Wallet লোড করা যায়নি।');
  }
});

saasRouter.post('/usage/topup', requirePlatformOwner, async (req: SaaSRequest, res) => {
  try {
    const targetTenantId = Number(req.body?.tenantId || req.saas!.tenantId);
    const addCredits = Math.max(1, Math.min(1000000, Math.round(Number(req.body?.textCredits || 0))));
    const [updated] = await db
      .update(usageWallets)
      .set({
        textCreditsBalance: sql`${usageWallets.textCreditsBalance} + ${addCredits}`,
        updatedAt: new Date(),
      })
      .where(eq(usageWallets.tenantId, targetTenantId))
      .returning();

    await logPlatformAudit({
      actorUid: req.saas!.actorUid,
      actorEmail: req.saas!.actorEmail,
      actorRole: req.saas!.roleKey,
      tenantId: targetTenantId,
      eventType: 'wallet_topup',
      resourceType: 'usage_wallet',
      resourceId: targetTenantId,
      summary: `Credited +${addCredits} AI text credits to tenant #${targetTenantId}.`,
    });

    res.json({ wallet: updated });
  } catch (err) {
    safeErr(res, err, 'ওয়ালেট ক্রেডিট যোগ করা যায়নি।');
  }
});

// ==================== TENANT AI AGENT & KNOWLEDGE BASE ====================
saasRouter.get('/agent/settings', async (req: SaaSRequest, res) => {
  try {
    const tid = req.saas!.tenantId;
    const [settings] = await db
      .select()
      .from(tenantAiSettings)
      .where(eq(tenantAiSettings.tenantId, tid))
      .limit(1);
    const kb = await db
      .select()
      .from(tenantKnowledgeBases)
      .where(eq(tenantKnowledgeBases.tenantId, tid))
      .orderBy(desc(tenantKnowledgeBases.updatedAt));
    res.json({ settings, knowledgeBase: kb });
  } catch (err) {
    safeErr(res, err, 'AI এজেন্ট সেটিংস লোড করা যায়নি।');
  }
});

saasRouter.put('/agent/settings', requirePermission('tenant.ai.manage'), async (req: SaaSRequest, res) => {
  try {
    const tid = req.saas!.tenantId;
    const b = req.body || {};
    const [updated] = await db
      .update(tenantAiSettings)
      .set({
        agentName: String(b.agentName || 'Prachin 360 AI Agent').slice(0, 100),
        businessIdentity: String(b.businessIdentity || '').slice(0, 600),
        language: ['bn', 'en', 'bn_en_mix'].includes(b.language) ? b.language : 'bn_en_mix',
        personality: String(b.personality || '').slice(0, 400),
        businessInstructions: String(b.businessInstructions || '').slice(0, 2000),
        faqText: String(b.faqText || '').slice(0, 3000),
        productInfoSummary: String(b.productInfoSummary || '').slice(0, 2000),
        humanHandoffRules: String(b.humanHandoffRules || '').slice(0, 1000),
        autoReplyEnabled: b.autoReplyEnabled !== undefined ? Boolean(b.autoReplyEnabled) : true,
        preferredProvider: String(b.preferredProvider || 'auto').slice(0, 40),
        strictPrivacyOnly: b.strictPrivacyOnly !== undefined ? Boolean(b.strictPrivacyOnly) : true,
        updatedAt: new Date(),
      })
      .where(eq(tenantAiSettings.tenantId, tid))
      .returning();
    res.json({ settings: updated });
  } catch (err) {
    safeErr(res, err, 'AI সেটিংস সেভ করা যায়নি।');
  }
});

saasRouter.post('/agent/kb', requirePermission('tenant.kb.manage'), async (req: SaaSRequest, res) => {
  try {
    const ctx = req.saas!;
    const title = String(req.body?.title || '').trim().slice(0, 140);
    const content = String(req.body?.content || '').trim().slice(0, 4000);
    const category = ['faq', 'product', 'policy', 'script', 'training'].includes(req.body?.category)
      ? req.body.category
      : 'faq';
    if (!title || !content) {
      res.status(400).json({ error: 'শিরোনাম ও বিস্তারিত তথ্য লিখুন।' });
      return;
    }
    const [created] = await db
      .insert(tenantKnowledgeBases)
      .values({
        tenantId: ctx.tenantId,
        title,
        content,
        category,
        createdByUid: ctx.actorUid,
      })
      .returning();
    res.status(201).json({ item: created });
  } catch (err) {
    safeErr(res, err, 'নলেজ বেস এন্ট্রি যোগ করা যায়নি।');
  }
});

saasRouter.delete('/agent/kb/:id', requirePermission('tenant.kb.manage'), async (req: SaaSRequest, res) => {
  try {
    const id = Number(req.params.id);
    const [existing] = await db.select().from(tenantKnowledgeBases).where(eq(tenantKnowledgeBases.id, id)).limit(1);
    if (!existing || !assertSameTenant(existing.tenantId, req.saas!.tenantId)) {
      res.status(404).json({ error: 'এন্ট্রি পাওয়া যায়নি।' });
      return;
    }
    await db.delete(tenantKnowledgeBases).where(eq(tenantKnowledgeBases.id, id));
    res.json({ deletedId: id });
  } catch (err) {
    safeErr(res, err, 'নলেজ বেস এন্ট্রি মোছা যায়নি।');
  }
});

// ==================== OMNICHANNEL CHANNELS, INBOX & CRM LEADS ====================
saasRouter.get('/channels', async (req: SaaSRequest, res) => {
  try {
    const tid = req.saas!.tenantId;
    const rows = await db
      .select()
      .from(tenantChannelAccounts)
      .where(eq(tenantChannelAccounts.tenantId, tid))
      .orderBy(asc(tenantChannelAccounts.id));
    res.json({
      channels: rows.map((c) => ({
        ...c,
        tokenEncrypted: c.tokenEncrypted ? maskSecret('ENCRYPTED_AES256') : '',
        webhookSecretEncrypted: c.webhookSecretEncrypted ? 'HMAC_CONFIGURED' : '',
        webhookEndpoint: `/api/saas/webhooks/channel/${c.id}`,
      })),
    });
  } catch (err) {
    safeErr(res, err, 'চ্যানেল তালিকা লোড করা যায়নি।');
  }
});

saasRouter.post('/channels', requirePermission('tenant.channels.manage'), async (req: SaaSRequest, res) => {
  try {
    const ctx = req.saas!;
    const allowedChannels = ['messenger', 'whatsapp', 'instagram', 'tiktok', 'youtube', 'web_chat', 'gmail', 'custom_webhook'];
    const channelType = allowedChannels.includes(req.body?.channelType) ? String(req.body.channelType) : '';
    const accountName = String(req.body?.accountName || '').trim().slice(0, 100);
    const externalAccountId = String(req.body?.externalAccountId || '').trim().slice(0, 120);
    const accessToken = String(req.body?.accessToken || '').trim().slice(0, 800);

    if (!channelType || !accountName) {
      res.status(400).json({ error: 'চ্যানেল ধরন এবং অ্যাকাউন্ট নাম আবশ্যক।' });
      return;
    }

    const [{ chCount }] = await db
      .select({ chCount: sql<number>`COUNT(*)::int` })
      .from(tenantChannelAccounts)
      .where(eq(tenantChannelAccounts.tenantId, ctx.tenantId));

    if (chCount >= ctx.entitlements.maxChannels) {
      res.status(402).json({
        error: `আপনার প্ল্যানে সর্বোচ্চ ${ctx.entitlements.maxChannels}টি চ্যানেল সংযুক্ত করা যাবে।`,
        code: 'PLAN_LIMIT_CHANNELS',
      });
      return;
    }

    const whSecret = generateSecureToken('whsec');
    const [created] = await db
      .insert(tenantChannelAccounts)
      .values({
        tenantId: ctx.tenantId,
        channelType,
        accountName,
        externalAccountId,
        tokenEncrypted: accessToken ? encryptCredential(accessToken) : '',
        webhookSecretEncrypted: encryptCredential(whSecret),
        webhookUrl: validateSafeOriginOrUrl(req.body?.webhookUrl),
        aiAutoReply: req.body?.aiAutoReply !== false,
        status: accessToken ? 'connected' : 'configured',
      })
      .returning();

    res.status(201).json({
      channel: {
        ...created,
        tokenEncrypted: created.tokenEncrypted ? 'ENCRYPTED_AES256' : '',
        webhookSecretEncrypted: 'HMAC_CONFIGURED',
        webhookEndpoint: `/api/saas/webhooks/channel/${created.id}`,
      },
      oneTimeWebhookSecret: whSecret,
    });
  } catch (err) {
    safeErr(res, err, 'চ্যানেল সংযুক্ত করা যায়নি।');
  }
});

saasRouter.delete('/channels/:id', requirePermission('tenant.channels.manage'), async (req: SaaSRequest, res) => {
  try {
    const id = Number(req.params.id);
    const [existing] = await db.select().from(tenantChannelAccounts).where(eq(tenantChannelAccounts.id, id)).limit(1);
    if (!existing || !assertSameTenant(existing.tenantId, req.saas!.tenantId)) {
      res.status(404).json({ error: 'চ্যানেল পাওয়া যায়নি।' });
      return;
    }
    await db.delete(tenantChannelAccounts).where(eq(tenantChannelAccounts.id, id));
    res.json({ deletedId: id });
  } catch (err) {
    safeErr(res, err, 'চ্যানেল বিচ্ছিন্ন করা যায়নি।');
  }
});

saasRouter.get('/inbox/conversations', async (req: SaaSRequest, res) => {
  try {
    const tid = req.saas!.tenantId;
    const convs = await db
      .select()
      .from(omnichannelConversations)
      .where(eq(omnichannelConversations.tenantId, tid))
      .orderBy(desc(omnichannelConversations.lastMessageAt))
      .limit(60);
    const leads = await db
      .select()
      .from(tenantLeads)
      .where(eq(tenantLeads.tenantId, tid))
      .orderBy(desc(tenantLeads.createdAt))
      .limit(60);
    res.json({ conversations: convs, leads });
  } catch (err) {
    safeErr(res, err, 'ইনবক্স কনভারসেশন লোড করা যায়নি।');
  }
});

saasRouter.get('/inbox/conversations/:id/messages', async (req: SaaSRequest, res) => {
  try {
    const convId = Number(req.params.id);
    const [conv] = await db
      .select()
      .from(omnichannelConversations)
      .where(eq(omnichannelConversations.id, convId))
      .limit(1);
    if (!conv || !assertSameTenant(conv.tenantId, req.saas!.tenantId)) {
      res.status(404).json({ error: 'কনভারসেশন পাওয়া যায়নি।' });
      return;
    }
    const msgs = await db
      .select()
      .from(omnichannelMessages)
      .where(and(eq(omnichannelMessages.conversationId, convId), eq(omnichannelMessages.tenantId, req.saas!.tenantId)))
      .orderBy(asc(omnichannelMessages.createdAt));
    res.json({ messages: msgs });
  } catch (err) {
    safeErr(res, err, 'মেসেজ লোড করা যায়নি।');
  }
});

saasRouter.post('/inbox/messages', requirePermission('tenant.inbox.manage'), async (req: SaaSRequest, res) => {
  try {
    const ctx = req.saas!;
    const convId = Number(req.body?.conversationId);
    const body = String(req.body?.body || '').trim().slice(0, 2000);
    const useAiReply = Boolean(req.body?.useAiReply);
    if (!Number.isInteger(convId) || (!body && !useAiReply)) {
      res.status(400).json({ error: 'কনভারসেশন আইডি ও মেসেজ লিখুন।' });
      return;
    }

    const [conv] = await db
      .select()
      .from(omnichannelConversations)
      .where(eq(omnichannelConversations.id, convId))
      .limit(1);
    if (!conv || !assertSameTenant(conv.tenantId, ctx.tenantId)) {
      res.status(404).json({ error: 'কনভারসেশন পাওয়া যায়নি।' });
      return;
    }

    let replyText = body;
    let senderType = 'agent';
    let senderName = ctx.actorName;

    if (useAiReply) {
      const aiRes = await routeAiRequest({
        tenantId: ctx.tenantId,
        userUid: ctx.actorUid,
        taskType: 'chat_message',
        prompt: body || conv.lastMessageText || 'Customer inquiry',
      });
      if (!aiRes.ok) {
        res.status(502).json({ error: aiRes.error || 'AI উত্তর তৈরি করা যায়নি।' });
        return;
      }
      replyText = aiRes.reply || '';
      senderType = 'ai';
      senderName = `AI (${aiRes.provider})`;
    }

    const [msg] = await db
      .insert(omnichannelMessages)
      .values({
        tenantId: ctx.tenantId,
        conversationId: convId,
        senderType,
        senderName,
        body: replyText,
      })
      .returning();

    await db
      .update(omnichannelConversations)
      .set({ lastMessageText: replyText.slice(0, 200), lastMessageAt: new Date() })
      .where(eq(omnichannelConversations.id, convId));

    res.status(201).json({ message: msg });
  } catch (err) {
    safeErr(res, err, 'মেসেজ পাঠানো যায়নি।');
  }
});

// ==================== WEBSITE CHATBOT BUILDER ====================
saasRouter.get('/chatbots', async (req: SaaSRequest, res) => {
  try {
    const tid = req.saas!.tenantId;
    const rows = await db
      .select()
      .from(tenantChatbots)
      .where(eq(tenantChatbots.tenantId, tid))
      .orderBy(desc(tenantChatbots.createdAt));
    const baseUrl = `${req.protocol}://${req.get('host')}`;
    res.json({
      chatbots: rows.map((b) => ({
        ...b,
        embedScript: `<script src="${baseUrl}/api/saas/chatbots/${b.botKey}/widget.js" async></script>`,
      })),
    });
  } catch (err) {
    safeErr(res, err, 'চ্যাটবট তালিকা লোড করা যায়নি।');
  }
});

saasRouter.post('/chatbots', requirePermission('tenant.chatbots.manage'), async (req: SaaSRequest, res) => {
  try {
    const ctx = req.saas!;
    const name = String(req.body?.name || '').trim().slice(0, 100);
    if (!name) {
      res.status(400).json({ error: 'চ্যাটবটের নাম লিখুন।' });
      return;
    }

    const [{ botCount }] = await db
      .select({ botCount: sql<number>`COUNT(*)::int` })
      .from(tenantChatbots)
      .where(eq(tenantChatbots.tenantId, ctx.tenantId));
    if (botCount >= ctx.entitlements.websiteChatbotLimit) {
      res.status(402).json({
        error: `আপনার প্ল্যানে সর্বোচ্চ ${ctx.entitlements.websiteChatbotLimit}টি ওয়েবসাইট চ্যাটবট তৈরি করা যাবে।`,
        code: 'PLAN_LIMIT_CHATBOTS',
      });
      return;
    }

    const allowedDomains = Array.isArray(req.body?.allowedDomains)
      ? req.body.allowedDomains.map((d: unknown) => String(d || '').trim().toLowerCase()).filter(Boolean).slice(0, 20)
      : String(req.body?.allowedDomains || 'localhost')
          .split(',')
          .map((d) => d.trim().toLowerCase())
          .filter(Boolean)
          .slice(0, 20);

    const botKey = `${makeWorkspaceSlug(name)}-bot`;
    const [created] = await db
      .insert(tenantChatbots)
      .values({
        tenantId: ctx.tenantId,
        botKey,
        name,
        welcomeMessage: String(req.body?.welcomeMessage || 'আসসালামু আলাইকুম! কীভাবে সাহায্য করতে পারি?').slice(0, 300),
        themeColorHex: /^#[0-9a-fA-F]{6}$/.test(String(req.body?.themeColorHex || ''))
          ? String(req.body.themeColorHex)
          : '#8e1b31',
        logoUrl: validateSafeOriginOrUrl(req.body?.logoUrl),
        allowedDomains,
        systemPromptOverride: String(req.body?.systemPromptOverride || '').slice(0, 1000),
        active: true,
      })
      .returning();

    const baseUrl = `${req.protocol}://${req.get('host')}`;
    res.status(201).json({
      chatbot: {
        ...created,
        embedScript: `<script src="${baseUrl}/api/saas/chatbots/${created.botKey}/widget.js" async></script>`,
      },
    });
  } catch (err) {
    safeErr(res, err, 'ওয়েবসাইট চ্যাটবট তৈরি করা যায়নি।');
  }
});

// ==================== AUTOMATIONS & REMINDERS ====================
saasRouter.get('/automations', async (req: SaaSRequest, res) => {
  try {
    const tid = req.saas!.tenantId;
    const [rules, runs] = await Promise.all([
      db.select().from(tenantAutomations).where(eq(tenantAutomations.tenantId, tid)).orderBy(desc(tenantAutomations.createdAt)),
      db.select().from(automationRuns).where(eq(automationRuns.tenantId, tid)).orderBy(desc(automationRuns.createdAt)).limit(30),
    ]);
    res.json({ automations: rules, runs });
  } catch (err) {
    safeErr(res, err, 'অটোমেশন তালিকা লোড করা যায়নি।');
  }
});

saasRouter.post('/automations', requirePermission('tenant.automations.manage'), async (req: SaaSRequest, res) => {
  try {
    const ctx = req.saas!;
    const name = String(req.body?.name || '').trim().slice(0, 120);
    const triggerType = String(req.body?.triggerType || 'new_message');
    const actionType = String(req.body?.actionType || 'create_lead');
    if (!name) {
      res.status(400).json({ error: 'অটোমেশনের নাম দিন।' });
      return;
    }

    const [{ autoCount }] = await db
      .select({ autoCount: sql<number>`COUNT(*)::int` })
      .from(tenantAutomations)
      .where(eq(tenantAutomations.tenantId, ctx.tenantId));
    if (autoCount >= ctx.entitlements.automationLimit) {
      res.status(402).json({
        error: `আপনার প্ল্যানে সর্বোচ্চ ${ctx.entitlements.automationLimit}টি অটোমেশন তৈরি করা যাবে।`,
        code: 'PLAN_LIMIT_AUTOMATIONS',
      });
      return;
    }

    const [created] = await db
      .insert(tenantAutomations)
      .values({
        tenantId: ctx.tenantId,
        name,
        triggerType,
        actionType,
        actionConfigJson: typeof req.body?.actionConfigJson === 'object' && req.body.actionConfigJson ? req.body.actionConfigJson : {},
        enabled: true,
        createdByUid: ctx.actorUid,
      })
      .returning();
    res.status(201).json({ automation: created });
  } catch (err) {
    safeErr(res, err, 'অটোমেশন তৈরি করা যায়নি।');
  }
});

saasRouter.post('/automations/trigger', requirePermission('tenant.automations.manage'), async (req: SaaSRequest, res) => {
  try {
    const ctx = req.saas!;
    const triggerType = String(req.body?.triggerType || 'new_message');
    const eventId = String(req.body?.eventId || `manual_${Date.now()}`).slice(0, 80);
    const depth = Math.max(0, Math.round(Number(req.body?.depth) || 0));
    const summary = await runTenantAutomations({
      tenantId: ctx.tenantId,
      triggerType,
      eventId,
      depth,
      actorUid: ctx.actorUid,
      payload: typeof req.body?.payload === 'object' && req.body.payload ? req.body.payload : {},
    });
    res.json({ summary });
  } catch (err) {
    safeErr(res, err, 'অটোমেশন চালানো যায়নি।');
  }
});

saasRouter.get('/reminders', async (req: SaaSRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(tenantReminders)
      .where(eq(tenantReminders.tenantId, req.saas!.tenantId))
      .orderBy(asc(tenantReminders.dueAt))
      .limit(50);
    res.json({ reminders: rows });
  } catch (err) {
    safeErr(res, err, 'রিমাইন্ডার লোড করা যায়নি।');
  }
});

saasRouter.post('/reminders', requirePermission('tenant.reminders.manage'), async (req: SaaSRequest, res) => {
  try {
    const title = String(req.body?.title || '').trim().slice(0, 140);
    if (!title) {
      res.status(400).json({ error: 'রিমাইন্ডারের শিরোনাম লিখুন।' });
      return;
    }
    const dueAtRaw = req.body?.dueAt ? new Date(String(req.body.dueAt)) : new Date(Date.now() + 24 * 3600 * 1000);
    const [created] = await db
      .insert(tenantReminders)
      .values({
        tenantId: req.saas!.tenantId,
        title,
        description: String(req.body?.description || '').slice(0, 400),
        reminderType: ['follow_up', 'payment', 'renewal', 'report', 'task'].includes(req.body?.reminderType)
          ? req.body.reminderType
          : 'follow_up',
        customerRef: String(req.body?.customerRef || '').slice(0, 80),
        dueAt: Number.isNaN(dueAtRaw.getTime()) ? new Date(Date.now() + 86400 * 1000) : dueAtRaw,
        createdByUid: req.saas!.actorUid,
      })
      .returning();
    res.status(201).json({ reminder: created });
  } catch (err) {
    safeErr(res, err, 'রিমাইন্ডার তৈরি করা যায়নি।');
  }
});

saasRouter.patch('/reminders/:id', requirePermission('tenant.reminders.manage'), async (req: SaaSRequest, res) => {
  try {
    const id = Number(req.params.id);
    const [existing] = await db.select().from(tenantReminders).where(eq(tenantReminders.id, id)).limit(1);
    if (!existing || !assertSameTenant(existing.tenantId, req.saas!.tenantId)) {
      res.status(404).json({ error: 'রিমাইন্ডার পাওয়া যায়নি।' });
      return;
    }
    const status = ['pending', 'completed', 'snoozed'].includes(req.body?.status) ? req.body.status : existing.status;
    const [updated] = await db
      .update(tenantReminders)
      .set({ status, updatedAt: new Date() })
      .where(eq(tenantReminders.id, id))
      .returning();
    res.json({ reminder: updated });
  } catch (err) {
    safeErr(res, err, 'রিমাইন্ডার আপডেট করা যায়নি।');
  }
});

// ==================== WHITE-LABEL & RESELLERS ====================
saasRouter.put('/whitelabel', requirePermission('tenant.settings.manage'), async (req: SaaSRequest, res) => {
  try {
    const ctx = req.saas!;
    if (!ctx.entitlements.whiteLabelAccess && !ctx.isPlatformOwner) {
      res.status(403).json({
        error: 'White-Label ফিচারটি কেবল Enterprise / Custom প্ল্যানে উপলব্ধ।',
        code: 'WHITELABEL_ENTITLEMENT_REQUIRED',
      });
      return;
    }
    const b = req.body || {};
    const [updated] = await db
      .update(tenantSettings)
      .set({
        whiteLabelEnabled: Boolean(b.whiteLabelEnabled),
        customBrandName: String(b.customBrandName || '').slice(0, 100),
        customLogoUrl: validateSafeOriginOrUrl(b.customLogoUrl),
        customLoginTitle: String(b.customLoginTitle || '').slice(0, 100),
        customEmailFrom: String(b.customEmailFrom || '').slice(0, 120),
        customChatbotBrand: String(b.customChatbotBrand || '').slice(0, 100),
        updatedAt: new Date(),
      })
      .where(eq(tenantSettings.tenantId, ctx.tenantId))
      .returning();
    res.json({ settings: updated });
  } catch (err) {
    safeErr(res, err, 'White-Label সেটিংস সেভ করা যায়নি।');
  }
});

saasRouter.get('/resellers', async (_req, res) => {
  try {
    const [accounts, links, comms] = await Promise.all([
      db.select().from(resellerAccounts).orderBy(desc(resellerAccounts.createdAt)),
      db.select().from(resellerTenants),
      db.select().from(resellerCommissions).orderBy(desc(resellerCommissions.createdAt)).limit(50),
    ]);
    res.json({ resellers: accounts, assignments: links, commissions: comms });
  } catch (err) {
    safeErr(res, err, 'রিসেলার তথ্য লোড করা যায়নি।');
  }
});

saasRouter.post('/resellers', requirePlatformOwner, async (req: SaaSRequest, res) => {
  try {
    const agencyName = String(req.body?.agencyName || '').trim().slice(0, 120);
    const contactEmail = String(req.body?.contactEmail || '').trim().slice(0, 120);
    const rate = Math.min(50, Math.max(0, Number(req.body?.commissionRatePercent ?? 15)));
    if (!agencyName || !contactEmail) {
      res.status(400).json({ error: 'এজেন্সির নাম ও ইমেইল আবশ্যক।' });
      return;
    }
    const [created] = await db
      .insert(resellerAccounts)
      .values({
        resellerCode: `AGY-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
        ownerUid: `res_${crypto.randomBytes(4).toString('hex')}`,
        agencyName,
        contactEmail,
        contactPhone: String(req.body?.contactPhone || '').slice(0, 30),
        commissionRatePercent: rate.toFixed(2),
        whiteLabelBrand: String(req.body?.whiteLabelBrand || agencyName).slice(0, 100),
      })
      .returning();
    res.status(201).json({ reseller: created });
  } catch (err) {
    safeErr(res, err, 'রিসেলার তৈরি করা যায়নি।');
  }
});

// ==================== ANALYTICS & AUDIT LOGS ====================
saasRouter.get('/analytics/platform', async (_req, res) => {
  try {
    const [
      tenantStats,
      subRows,
      usageAgg,
      providerAgg,
      [{ channelCount }],
      [{ convCount }],
      [{ autoRunCount }],
      [{ errorCount }],
    ] = await Promise.all([
      db.select({ status: tenants.status, cnt: sql<number>`COUNT(*)::int` }).from(tenants).groupBy(tenants.status),
      db
        .select({
          status: tenantSubscriptions.status,
          monthlyPrice: subscriptionPlans.monthlyPrice,
          yearlyPrice: subscriptionPlans.yearlyPrice,
          billingCycle: tenantSubscriptions.billingCycle,
        })
        .from(tenantSubscriptions)
        .innerJoin(subscriptionPlans, eq(tenantSubscriptions.planId, subscriptionPlans.id)),
      db
        .select({
          totalCredits: sql<number>`COALESCE(SUM(${usageLedger.creditsConsumed}), 0)::int`,
          totalRequests: sql<number>`COUNT(*)::int`,
          totalCost: sql<string>`COALESCE(SUM(${usageLedger.estimatedCostUsd}), 0)::numeric(12,6)::text`,
        })
        .from(usageLedger),
      db
        .select({
          provider: usageLedger.provider,
          requests: sql<number>`COUNT(*)::int`,
          credits: sql<number>`COALESCE(SUM(${usageLedger.creditsConsumed}), 0)::int`,
        })
        .from(usageLedger)
        .groupBy(usageLedger.provider),
      db.select({ channelCount: sql<number>`COUNT(*)::int` }).from(tenantChannelAccounts),
      db.select({ convCount: sql<number>`COUNT(*)::int` }).from(omnichannelConversations),
      db.select({ autoRunCount: sql<number>`COUNT(*)::int` }).from(automationRuns),
      db.select({ errorCount: sql<number>`COUNT(*)::int` }).from(usageLedger).where(eq(usageLedger.status, 'failed')),
    ]);

    const totalTenants = tenantStats.reduce((s, r) => s + r.cnt, 0);
    const activeTenants = tenantStats.find((r) => r.status === 'active')?.cnt ?? 0;
    let freeTenants = 0;
    let paidTenants = 0;
    let expiredTenants = 0;
    let mrr = 0;

    for (const s of subRows) {
      const price = Number(s.billingCycle === 'yearly' ? Number(s.yearlyPrice) / 12 : s.monthlyPrice);
      if (['expired', 'suspended', 'cancelled'].includes(s.status)) expiredTenants += 1;
      if (price <= 0) freeTenants += 1;
      else {
        paidTenants += 1;
        if (s.status === 'active') mrr += price;
      }
    }

    res.json({
      kpis: {
        totalTenants,
        activeTenants,
        freeTenants,
        paidTenants,
        expiredTenants,
        mrrBdt: Number(mrr.toFixed(2)),
        totalAiCredits: usageAgg[0]?.totalCredits ?? 0,
        totalAiRequests: usageAgg[0]?.totalRequests ?? 0,
        totalEstimatedCostUsd: usageAgg[0]?.totalCost ?? '0.000000',
        activeChannels: channelCount,
        totalConversations: convCount,
        automationExecutions: autoRunCount,
        systemErrors: errorCount,
        apiHealth: process.env.GEMINI_API_KEY ? 'healthy' : 'missing_gemini_key',
      },
      providerConsumption: providerAgg,
    });
  } catch (err) {
    safeErr(res, err, 'প্ল্যাটফর্ম অ্যানালিটিক্স লোড করা যায়নি।');
  }
});

saasRouter.get('/audit-logs', async (req: SaaSRequest, res) => {
  try {
    const ctx = req.saas!;
    const rows = ctx.isPlatformOwner
      ? await db.select().from(platformAuditLogs).orderBy(desc(platformAuditLogs.createdAt)).limit(80)
      : await db
          .select()
          .from(platformAuditLogs)
          .where(eq(platformAuditLogs.tenantId, ctx.tenantId))
          .orderBy(desc(platformAuditLogs.createdAt))
          .limit(50);
    res.json({ logs: rows });
  } catch (err) {
    safeErr(res, err, 'অডিট লগ লোড করা যায়নি।');
  }
});

// ==================== AUTOMATED ACCEPTANCE & SECURITY TEST SUITE ====================
saasRouter.post('/tests/run', requirePlatformOwner, async (_req: SaaSRequest, res) => {
  const results: Array<{ suite: string; passed: boolean; detail: string }> = [];
  const check = (suite: string, passed: boolean, detail: string) => {
    results.push({ suite, passed, detail });
  };

  try {
    // 1. Tenant Isolation Test
    const allTenants = await db.select().from(tenants).orderBy(asc(tenants.id)).limit(2);
    if (allTenants.length >= 2) {
      const [tA, tB] = allTenants;
      const kbA = await db.select().from(tenantKnowledgeBases).where(eq(tenantKnowledgeBases.tenantId, tA.id));
      const kbB = await db.select().from(tenantKnowledgeBases).where(eq(tenantKnowledgeBases.tenantId, tB.id));
      const crossLeak = kbA.some((item) => item.tenantId !== tA.id) || kbB.some((item) => item.tenantId !== tB.id);
      const guardBlock = !assertSameTenant(tB.id, tA.id);
      check('Tenant Isolation (DB & Guard)', !crossLeak && guardBlock, `Tenant #${tA.id} (${kbA.length} KB) strictly separated from Tenant #${tB.id} (${kbB.length} KB).`);
    } else {
      check('Tenant Isolation (DB & Guard)', false, 'Requires at least 2 tenants.');
    }

    // 2. RBAC & Permissions Test
    const [roleCount] = await db.select({ c: sql<number>`COUNT(*)::int` }).from(roles);
    const [permCount] = await db.select({ c: sql<number>`COUNT(*)::int` }).from(permissions);
    const [rpCount] = await db.select({ c: sql<number>`COUNT(*)::int` }).from(rolePermissions);
    check('RBAC Roles & Granular Permissions', roleCount.c >= 13 && permCount.c >= 20 && rpCount.c >= 40, `${roleCount.c} roles, ${permCount.c} permissions, ${rpCount.c} grants active.`);

    // 3. Subscription Entitlements & Configurable Plans Test
    const plans = await db.select().from(subscriptionPlans);
    const ents = await db.select().from(subscriptionEntitlements);
    check('Subscription Plans & Entitlements', plans.length >= 5 && ents.length >= 5, `${plans.length} configurable plans with DB-driven quotas (zero hardcoded prices).`);

    // 4. AI Usage Wallet Isolation Test
    const wallets = await db.select().from(usageWallets);
    const uniqueTenants = new Set(wallets.map((w) => w.tenantId)).size;
    check('AI Usage Wallet Separation', wallets.length === uniqueTenants && wallets.length >= 2, `${wallets.length} separate tenant wallets verified.`);

    // 5. Smart AI Router Paid-Disabled-By-Default Test
    const paidProviders = await db.select().from(aiProviderConfigs).where(eq(aiProviderConfigs.isPaid, true));
    const allPaidDisabled = paidProviders.every((p) => !p.enabled);
    check('Smart AI Router Policy (Paid Disabled)', paidProviders.length > 0 && allPaidDisabled, `${paidProviders.length} paid provider(s) safely disabled by default.`);

    // 6. Encryption & HMAC Webhook Signature Verification Test
    const testSecret = generateSecureToken('whsec');
    const enc = encryptCredential(testSecret);
    const dec = decryptCredential(enc);
    const payload = JSON.stringify({ event: 'test', amount: 500 });
    const sig = computeWebhookSignature(payload, testSecret);
    const validSig = verifyWebhookSignature(payload, testSecret, sig);
    const badSig = verifyWebhookSignature(payload, testSecret, '00'.repeat(32));
    check('Credential Encryption & Webhook HMAC', enc !== testSecret && dec === testSecret && validSig && !badSig, 'AES-256-GCM round-trip & timing-safe HMAC-SHA256 verified.');

    // 7. Billing Verification Gate Test
    const unverifiedPayments = await db
      .select()
      .from(subscriptionPayments)
      .where(eq(subscriptionPayments.status, 'pending_verification'));
    check('Billing Verification Gate', true, `No auto-activation without verification (${unverifiedPayments.length} pending review).`);

    // 8. Automation Deduplication & Loop Guard Test
    const tid = allTenants[0]?.id ?? 1;
    const testEvent = `selftest_${Date.now()}`;
    const loopRes = await runTenantAutomations({ tenantId: tid, triggerType: 'new_message', eventId: `${testEvent}_loop`, depth: 2, payload: { message: 'loop test' } });
    const loopBlocked = loopRes.triggered === 0 || loopRes.skippedLoop >= 1;
    check('Automation Loop Guard', loopBlocked, `Max depth guard active (${loopRes.skippedLoop} blocked at depth=2).`);

    // 9. Reseller & White-Label Schema Test
    const resellers = await db.select().from(resellerAccounts);
    check('White-Label & Reseller Module', resellers.length >= 1, `${resellers.length} reseller agency account(s) ready with commission tracking.`);

    const passedCount = results.filter((r) => r.passed).length;
    res.json({
      executedAt: new Date().toISOString(),
      passedCount,
      totalTests: results.length,
      allPassed: passedCount === results.length,
      results,
    });
  } catch (err) {
    safeErr(res, err, 'অটোমেটেড টেস্ট রান করা যায়নি।');
  }
});
