import { and, asc, eq, gte, sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  aiProviderConfigs,
  tenantAiSettings,
  tenantKnowledgeBases,
  tenants,
  usageLedger,
  usageLimits,
  usageWallets,
  products,
} from '../../db/schema.ts';
import { ai } from '../gemini.ts';

export type AiTaskType =
  | 'text_generation'
  | 'chat_message'
  | 'image_generation'
  | 'voice_transcription'
  | 'tts'
  | 'video_task'
  | 'business_advice'
  | 'automation_run'
  | 'api_call';

export interface RouteAiRequest {
  tenantId: number;
  userUid: string;
  taskType: AiTaskType;
  prompt: string;
  systemInstructionOverride?: string;
  preferredProvider?: string;
  requireStrictPrivacy?: boolean;
  creditsCost?: number;
  includeTenantCatalog?: boolean;
}

export interface RouteAiResult {
  ok: boolean;
  reply?: string;
  provider: string;
  model: string;
  fallbackFrom: string;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  creditsConsumed: number;
  estimatedCostUsd: number;
  latencyMs: number;
  status: 'success' | 'fallback_success' | 'blocked_quota' | 'failed';
  error?: string;
  remainingTextCredits?: number;
}

function todayDateStr(): string {
  return new Date().toISOString().slice(0, 10);
}

function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil(text.length / 4));
}

async function ensureDailyReset(providerId: number, lastDate: string) {
  const today = todayDateStr();
  if (lastDate !== today) {
    await db
      .update(aiProviderConfigs)
      .set({ freeUsedToday: 0, lastQuotaResetDate: today, updatedAt: new Date() })
      .where(eq(aiProviderConfigs.id, providerId));
  }
}

export async function buildTenantAiSystemPrompt(
  tenantId: number,
  includeCatalog = true,
  overrideInstruction?: string,
): Promise<string> {
  const [tenant] = await db.select().from(tenants).where(eq(tenants.id, tenantId)).limit(1);
  const [settings] = await db
    .select()
    .from(tenantAiSettings)
    .where(eq(tenantAiSettings.tenantId, tenantId))
    .limit(1);
  const kbRows = await db
    .select()
    .from(tenantKnowledgeBases)
    .where(and(eq(tenantKnowledgeBases.tenantId, tenantId), eq(tenantKnowledgeBases.active, true)))
    .limit(40);

  let catalogBlock = '';
  if (includeCatalog) {
    const prodRows = await db
      .select({
        serialNumber: products.serialNumber,
        name: products.name,
        formType: products.formType,
        price: products.price,
        shortDesc: products.shortDesc,
      })
      .from(products)
      .where(and(eq(products.tenantId, tenantId), eq(products.active, true)))
      .orderBy(asc(products.serialNumber), asc(products.id))
      .limit(80);
    if (prodRows.length > 0) {
      catalogBlock =
        `\n\nTenant Product Catalog (${prodRows.length} items):\n` +
        prodRows
          .map((p) => `- ${p.serialNumber ? `#${p.serialNumber} ` : ''}${p.name} ${p.formType ? `(${p.formType})` : ''} | ৳${p.price} | ${p.shortDesc}`)
          .join('\n');
    }
  }

  const kbBlock =
    kbRows.length > 0
      ? `\n\nTenant Knowledge Base (strictly isolated to ${tenant?.businessName || `Tenant #${tenantId}`}):\n` +
        kbRows.map((k) => `[${k.category.toUpperCase()}] ${k.title}: ${k.content}`).join('\n')
      : '';

  const langHint =
    settings?.language === 'en'
      ? 'Respond in crisp, professional English.'
      : settings?.language === 'bn'
        ? 'সম্পূর্ণ পরিচ্ছন্ন ও ভদ্র বাংলায় উত্তর দাও।'
        : 'Respond clearly in Bangla with clean English technical terms where helpful.';

  return [
    `You are ${settings?.agentName || 'Prachin 360 AI Agent'} serving ONLY "${tenant?.businessName || 'this business'}" (Tenant ID: ${tenantId}).`,
    `STRICT ISOLATION: Never mention, infer, or reveal data belonging to any other business or tenant.`,
    settings?.businessIdentity ? `Business Identity: ${settings.businessIdentity}` : '',
    settings?.personality ? `Personality: ${settings.personality}` : '',
    langHint,
    overrideInstruction || settings?.businessInstructions || '',
    settings?.faqText ? `FAQ:\n${settings.faqText}` : '',
    settings?.productInfoSummary ? `Product Summary:\n${settings.productInfoSummary}` : '',
    settings?.humanHandoffRules ? `Human Handoff Rules: ${settings.humanHandoffRules}` : '',
    kbBlock,
    catalogBlock,
  ]
    .filter(Boolean)
    .join('\n\n');
}

export async function routeAiRequest(req: RouteAiRequest): Promise<RouteAiResult> {
  const startMs = Date.now();
  const creditsCost = Math.max(1, req.creditsCost ?? (req.taskType === 'image_generation' ? 5 : req.taskType === 'voice_transcription' ? 3 : 1));

  // 1. Check tenant wallet & usage limits strictly isolated by tenant_id
  const [wallet] = await db
    .select()
    .from(usageWallets)
    .where(eq(usageWallets.tenantId, req.tenantId))
    .limit(1);
  const [limits] = await db
    .select()
    .from(usageLimits)
    .where(eq(usageLimits.tenantId, req.tenantId))
    .limit(1);
  const [aiSettings] = await db
    .select()
    .from(tenantAiSettings)
    .where(eq(tenantAiSettings.tenantId, req.tenantId))
    .limit(1);

  if (!wallet) {
    return {
      ok: false,
      provider: 'none',
      model: 'none',
      fallbackFrom: '',
      promptTokens: 0,
      completionTokens: 0,
      totalTokens: 0,
      creditsConsumed: 0,
      estimatedCostUsd: 0,
      latencyMs: Date.now() - startMs,
      status: 'blocked_quota',
      error: 'এই বিজনেসের AI Usage Wallet পাওয়া যায়নি।',
    };
  }

  // Daily usage check
  const startOfDay = new Date();
  startOfDay.setUTCHours(0, 0, 0, 0);
  const [{ usedToday }] = await db
    .select({ usedToday: sql<number>`COALESCE(SUM(${usageLedger.creditsConsumed}), 0)::int` })
    .from(usageLedger)
    .where(
      and(
        eq(usageLedger.tenantId, req.tenantId),
        gte(usageLedger.createdAt, startOfDay),
        sql`${usageLedger.status} IN ('success', 'fallback_success')`,
      ),
    );

  const hardStop = limits?.hardStopOnLimit ?? true;
  if (hardStop && limits && usedToday + creditsCost > limits.dailyAiLimit) {
    await db.insert(usageLedger).values({
      tenantId: req.tenantId,
      userUid: req.userUid,
      provider: 'router_guard',
      model: 'quota_policy',
      taskType: req.taskType,
      creditsConsumed: 0,
      status: 'blocked_quota',
      errorMessage: `Daily AI limit (${limits.dailyAiLimit}) reached.`,
      latencyMs: Date.now() - startMs,
    });
    return {
      ok: false,
      provider: 'router_guard',
      model: 'quota_policy',
      fallbackFrom: '',
      promptTokens: 0,
      completionTokens: 0,
      totalTokens: 0,
      creditsConsumed: 0,
      estimatedCostUsd: 0,
      latencyMs: Date.now() - startMs,
      status: 'blocked_quota',
      error: `দৈনিক AI ক্রেডিট সীমা (${limits.dailyAiLimit}) শেষ হয়েছে। প্ল্যান আপগ্রেড করুন অথবা আগামীকাল আবার চেষ্টা করুন।`,
      remainingTextCredits: wallet.textCreditsBalance,
    };
  }

  const targetBalance =
    req.taskType === 'image_generation'
      ? wallet.imageCreditsBalance
      : req.taskType === 'voice_transcription' || req.taskType === 'tts'
        ? wallet.voiceCreditsBalance
        : wallet.textCreditsBalance;

  if (hardStop && targetBalance < creditsCost) {
    await db.insert(usageLedger).values({
      tenantId: req.tenantId,
      userUid: req.userUid,
      provider: 'router_guard',
      model: 'wallet_balance',
      taskType: req.taskType,
      creditsConsumed: 0,
      status: 'blocked_quota',
      errorMessage: 'Insufficient tenant wallet credits.',
      latencyMs: Date.now() - startMs,
    });
    return {
      ok: false,
      provider: 'router_guard',
      model: 'wallet_balance',
      fallbackFrom: '',
      promptTokens: 0,
      completionTokens: 0,
      totalTokens: 0,
      creditsConsumed: 0,
      estimatedCostUsd: 0,
      latencyMs: Date.now() - startMs,
      status: 'blocked_quota',
      error: 'AI Usage Wallet-এ পর্যাপ্ত ক্রেডিট নেই। ওয়ালেট টপ-আপ বা প্ল্যান আপগ্রেড করুন।',
      remainingTextCredits: wallet.textCreditsBalance,
    };
  }

  // 2. Select eligible providers following routing rules:
  //    task compatibility -> enabled -> free quota / paid policy -> privacy tier -> priority
  const allProviders = await db
    .select()
    .from(aiProviderConfigs)
    .orderBy(asc(aiProviderConfigs.priority));

  const allowPaid = Boolean(limits?.allowPaidProviders);
  const strictPrivacy = req.requireStrictPrivacy ?? Boolean(aiSettings?.strictPrivacyOnly);
  const preferred = req.preferredProvider || aiSettings?.preferredProvider || 'auto';

  const eligible: typeof allProviders = [];
  let skippedReason = '';

  for (const p of allProviders) {
    await ensureDailyReset(p.id, p.lastQuotaResetDate);
    if (!p.enabled) continue;
    if (p.isPaid && !allowPaid) {
      skippedReason = `Paid provider (${p.displayName}) is disabled by tenant/platform policy.`;
      continue;
    }
    const tasks = Array.isArray(p.supportedTasks) ? p.supportedTasks : [];
    if (tasks.length > 0 && !tasks.includes(req.taskType) && !tasks.includes('all')) {
      continue;
    }
    if (strictPrivacy && p.privacyTier === 'relaxed') {
      continue;
    }
    if (!p.isPaid && p.freeUsedToday >= p.freeDailyQuota) {
      skippedReason = `Provider ${p.displayName} reached authorized daily free quota.`;
      continue;
    }
    eligible.push(p);
  }

  if (preferred && preferred !== 'auto') {
    eligible.sort((a, b) => (a.providerKey === preferred ? -1 : b.providerKey === preferred ? 1 : a.priority - b.priority));
  }

  if (eligible.length === 0) {
    await db.insert(usageLedger).values({
      tenantId: req.tenantId,
      userUid: req.userUid,
      provider: 'none',
      model: 'none',
      taskType: req.taskType,
      creditsConsumed: 0,
      status: 'failed',
      errorMessage: skippedReason || 'No eligible AI provider is currently enabled/available.',
      latencyMs: Date.now() - startMs,
    });
    return {
      ok: false,
      provider: 'none',
      model: 'none',
      fallbackFrom: '',
      promptTokens: 0,
      completionTokens: 0,
      totalTokens: 0,
      creditsConsumed: 0,
      estimatedCostUsd: 0,
      latencyMs: Date.now() - startMs,
      status: 'failed',
      error:
        skippedReason ||
        'এই মুহূর্তে কোনো অনুমোদিত AI প্রোভাইডার সক্রিয় নেই। অনুগ্রহ করে অ্যাডমিন প্যানেলে প্রোভাইডার সেটিংস যাচাই করুন।',
    };
  }

  const systemInstruction = await buildTenantAiSystemPrompt(
    req.tenantId,
    req.includeTenantCatalog ?? true,
    req.systemInstructionOverride,
  );

  // 3. Try eligible providers in order and record fallback events honestly
  let fallbackFrom = '';
  let lastError = '';

  for (let i = 0; i < eligible.length; i++) {
    const prov = eligible[i];
    try {
      let reply = '';

      if (prov.providerKey === 'gemini') {
        if (!process.env.GEMINI_API_KEY) {
          throw new Error('GEMINI_API_KEY server environment variable is not configured.');
        }
        const interaction = await ai.interactions.create({
          model: prov.defaultModel || 'gemini-helium',
          input: req.prompt,
          system_instruction: systemInstruction,
          generation_config: { thinking_level: 'low' },
          store: false,
        });
        reply = interaction.output_text?.trim() || '';
        if (!reply) throw new Error('Gemini returned empty output.');
      } else {
        // Other providers (OpenAI / OSS / Local) stay explicitly unconfigured unless API endpoint is wired
        throw new Error(`Provider ${prov.displayName} is configured as standby and not live-connected yet.`);
      }

      const promptTokens = estimateTokens(`${systemInstruction}\n${req.prompt}`);
      const completionTokens = estimateTokens(reply);
      const totalTokens = promptTokens + completionTokens;
      const estimatedCostUsd = prov.isPaid
        ? Number(((totalTokens / 1000) * Number(prov.costPer1kTokensUsd || 0)).toFixed(6))
        : 0;
      const status: 'success' | 'fallback_success' = fallbackFrom ? 'fallback_success' : 'success';

      // Atomic wallet deduction + ledger entry + provider quota increment
      const remaining = await db.transaction(async (tx) => {
        const balanceField =
          req.taskType === 'image_generation'
            ? { imageCreditsBalance: sql`GREATEST(0, ${usageWallets.imageCreditsBalance} - ${creditsCost})` }
            : req.taskType === 'voice_transcription' || req.taskType === 'tts'
              ? { voiceCreditsBalance: sql`GREATEST(0, ${usageWallets.voiceCreditsBalance} - ${creditsCost})` }
              : { textCreditsBalance: sql`GREATEST(0, ${usageWallets.textCreditsBalance} - ${creditsCost})` };

        const [updatedWallet] = await tx
          .update(usageWallets)
          .set({
            ...balanceField,
            totalCreditsConsumed: sql`${usageWallets.totalCreditsConsumed} + ${creditsCost}`,
            totalEstimatedCostUsd: sql`(${usageWallets.totalEstimatedCostUsd}::numeric + ${estimatedCostUsd})::numeric(12,6)`,
            updatedAt: new Date(),
          })
          .where(eq(usageWallets.tenantId, req.tenantId))
          .returning();

        await tx.insert(usageLedger).values({
          tenantId: req.tenantId,
          userUid: req.userUid,
          provider: prov.providerKey,
          model: prov.defaultModel,
          taskType: req.taskType,
          promptTokens,
          completionTokens,
          totalTokens,
          creditsConsumed: creditsCost,
          estimatedCostUsd: estimatedCostUsd.toFixed(6),
          actualCostUsd: '0.000000',
          fallbackFrom,
          status,
          latencyMs: Date.now() - startMs,
        });

        await tx
          .update(aiProviderConfigs)
          .set({
            freeUsedToday: sql`${aiProviderConfigs.freeUsedToday} + 1`,
            status: 'healthy',
            updatedAt: new Date(),
          })
          .where(eq(aiProviderConfigs.id, prov.id));

        return updatedWallet?.textCreditsBalance ?? 0;
      });

      return {
        ok: true,
        reply,
        provider: prov.providerKey,
        model: prov.defaultModel,
        fallbackFrom,
        promptTokens,
        completionTokens,
        totalTokens,
        creditsConsumed: creditsCost,
        estimatedCostUsd,
        latencyMs: Date.now() - startMs,
        status,
        remainingTextCredits: remaining,
      };
    } catch (err) {
      lastError = err instanceof Error ? err.message : 'Provider request failed.';
      if (!fallbackFrom) fallbackFrom = prov.providerKey;
      await db.insert(usageLedger).values({
        tenantId: req.tenantId,
        userUid: req.userUid,
        provider: prov.providerKey,
        model: prov.defaultModel,
        taskType: req.taskType,
        creditsConsumed: 0,
        status: 'failed',
        errorMessage: lastError.slice(0, 300),
        latencyMs: Date.now() - startMs,
      });
    }
  }

  return {
    ok: false,
    provider: fallbackFrom || 'none',
    model: 'none',
    fallbackFrom,
    promptTokens: 0,
    completionTokens: 0,
    totalTokens: 0,
    creditsConsumed: 0,
    estimatedCostUsd: 0,
    latencyMs: Date.now() - startMs,
    status: 'failed',
    error: lastError || 'সকল অনুমোদিত AI প্রোভাইডার ব্যর্থ হয়েছে। অনুগ্রহ করে পরে আবার চেষ্টা করুন।',
  };
}
