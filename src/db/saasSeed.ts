import { count, eq } from 'drizzle-orm';
import { db } from './index.ts';
import {
  aiProviderConfigs,
  omnichannelConversations,
  omnichannelMessages,
  permissions,
  platformAuditLogs,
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
  tenantUsers,
  usageLimits,
  usageWallets,
} from './schema.ts';
import { encryptCredential, generateSecureToken } from '../lib/saas/crypto.ts';

let saasSeedPromise: Promise<void> | null = null;

const ROLE_DEFS = [
  { key: 'platform_owner', name: 'Platform Owner', nameBn: 'প্ল্যাটফর্ম মালিক', scope: 'platform', priority: 1, description: 'Full global control owned by M/S Prachin Care Limited.' },
  { key: 'platform_admin', name: 'Platform Administrator', nameBn: 'প্ল্যাটফর্ম অ্যাডমিন', scope: 'platform', priority: 5, description: 'Operates global tenants, plans, and providers.' },
  { key: 'tenant_owner', name: 'Tenant Owner', nameBn: 'ব্যবসার মালিক', scope: 'tenant', priority: 10, description: 'Owns a business workspace and billing.' },
  { key: 'tenant_admin', name: 'Tenant Administrator', nameBn: 'বিজনেস অ্যাডমিন', scope: 'tenant', priority: 15, description: 'Manages employees, products, channels, and AI.' },
  { key: 'business_manager', name: 'Business Manager', nameBn: 'বিজনেস ম্যানেজার', scope: 'tenant', priority: 25, description: 'Oversees orders, CRM, and daily reports.' },
  { key: 'supervisor', name: 'Supervisor', nameBn: 'সুপারভাইজার', scope: 'tenant', priority: 35, description: 'Supervises support and sales agents.' },
  { key: 'customer_support_agent', name: 'Customer Support Agent', nameBn: 'কাস্টমার সাপোর্ট এজেন্ট', scope: 'tenant', priority: 45, description: 'Handles omnichannel inbox and handoffs.' },
  { key: 'sales_agent', name: 'Sales Agent', nameBn: 'সেলস এজেন্ট', scope: 'tenant', priority: 50, description: 'Manages leads, follow-ups, and conversions.' },
  { key: 'order_manager', name: 'Order Manager', nameBn: 'অর্ডার ম্যানেজার', scope: 'tenant', priority: 55, description: 'Confirms orders and books couriers.' },
  { key: 'marketing_agent', name: 'Marketing Agent', nameBn: 'মার্কেটিং এজেন্ট', scope: 'tenant', priority: 60, description: 'Runs AI marketing content and automations.' },
  { key: 'company_owner', name: 'Company Owner', nameBn: 'কোম্পানি মালিক (সীমাহীন)', scope: 'platform', priority: 2, description: 'Approved co-owner with permanent Company ID and owner communications.' },
  { key: 'head_office_admin', name: 'Head Office Administrator', nameBn: 'হেড অফিস প্রশাসক', scope: 'platform', priority: 8, description: 'Central head office operations across divisions.' },
  { key: 'division_manager', name: 'Divisional Manager', nameBn: 'বিভাগীয় ম্যানেজার', scope: 'tenant', priority: 20, description: 'Supervises assigned division operations and teams.' },
  { key: 'divisional_depot', name: 'Divisional Depot', nameBn: 'বিভাগীয় ডিপো', scope: 'partner', priority: 22, description: 'Manages divisional depot inventory, districts, and dealers.' },
  { key: 'district_manager', name: 'District Manager', nameBn: 'জেলা ম্যানেজার', scope: 'tenant', priority: 30, description: 'Oversees district dealers and thana teams.' },
  { key: 'dealer', name: 'Dealer', nameBn: 'জেলা ডিলার', scope: 'partner', priority: 70, description: 'Wholesale dealer managing thana & marketing team.' },
  { key: 'sub_dealer', name: 'Sub-Dealer', nameBn: 'সাব-ডিলার', scope: 'partner', priority: 80, description: 'Regional sub-dealer catalog and orders.' },
  { key: 'thana_coordinator', name: 'Thana Coordinator', nameBn: 'থানা সমন্বয়কারী', scope: 'tenant', priority: 82, description: 'Coordinates thana-level marketing agents and villages.' },
  { key: 'village_representative', name: 'Village Representative', nameBn: 'গ্রাম প্রতিনিধি', scope: 'partner', priority: 85, description: 'Village-level field outreach and customer support.' },
  { key: 'customer', name: 'Customer', nameBn: 'কাস্টমার', scope: 'customer', priority: 90, description: 'End customer purchasing products and chatting.' },
];

const PERMISSION_DEFS = [
  { key: 'platform.tenants.manage', module: 'platform', action: 'manage', description: 'Create, suspend, activate tenants' },
  { key: 'platform.plans.manage', module: 'platform', action: 'manage', description: 'Configure subscription plans & quotas' },
  { key: 'platform.providers.manage', module: 'platform', action: 'manage', description: 'Manage global AI providers and routing' },
  { key: 'platform.roles.manage', module: 'platform', action: 'manage', description: 'Configure RBAC roles & permissions' },
  { key: 'platform.resellers.manage', module: 'platform', action: 'manage', description: 'Manage resellers and commissions' },
  { key: 'platform.analytics.view', module: 'platform', action: 'view', description: 'View global SaaS KPIs & reports' },
  { key: 'platform.audit.view', module: 'platform', action: 'view', description: 'Inspect immutable audit logs' },
  { key: 'ownership.manage', module: 'platform', action: 'manage', description: 'Approve unlimited company owners & hierarchy upgrades' },
  { key: 'points.distribute.manage', module: 'finance', action: 'manage', description: 'Distribute & approve verified daily work points' },
  { key: 'attendance.verify', module: 'operations', action: 'manage', description: 'Supervisor verification of daily attendance logs' },
  { key: 'finance.payroll.view', module: 'finance', action: 'view', description: 'View strictly confidential employee compensation & payroll' },
  { key: 'finance.payroll.manage', module: 'finance', action: 'manage', description: 'Manage confidential employee salary & payroll payouts' },
  { key: 'hierarchy.comm.all', module: 'communication', action: 'manage', description: 'Communicate across all hierarchy tiers per policy' },
  { key: 'tenant.settings.manage', module: 'tenant', action: 'manage', description: 'Edit business workspace & white-label settings' },
  { key: 'tenant.members.manage', module: 'tenant', action: 'manage', description: 'Add/remove employees and roles' },
  { key: 'tenant.products.view', module: 'catalog', action: 'view', description: 'View tenant product catalog' },
  { key: 'tenant.products.manage', module: 'catalog', action: 'manage', description: 'Create/update tenant products' },
  { key: 'tenant.orders.create', module: 'orders', action: 'create', description: 'Place customer orders' },
  { key: 'tenant.orders.manage', module: 'orders', action: 'manage', description: 'Update order and courier status' },
  { key: 'tenant.ai.use', module: 'ai', action: 'use', description: 'Use routed AI agent & tools' },
  { key: 'tenant.ai.manage', module: 'ai', action: 'manage', description: 'Configure AI personality & handoff rules' },
  { key: 'tenant.kb.view', module: 'ai', action: 'view', description: 'View tenant knowledge base' },
  { key: 'tenant.kb.manage', module: 'ai', action: 'manage', description: 'Edit tenant knowledge base' },
  { key: 'tenant.channels.manage', module: 'omnichannel', action: 'manage', description: 'Connect Messenger/WhatsApp/IG/Gmail' },
  { key: 'tenant.inbox.view', module: 'omnichannel', action: 'view', description: 'View unified omnichannel inbox' },
  { key: 'tenant.inbox.manage', module: 'omnichannel', action: 'manage', description: 'Reply and assign conversations' },
  { key: 'tenant.chatbots.view', module: 'chatbot', action: 'view', description: 'View website chatbots' },
  { key: 'tenant.chatbots.manage', module: 'chatbot', action: 'manage', description: 'Create/update embeddable chatbots' },
  { key: 'tenant.automations.view', module: 'automation', action: 'view', description: 'View automation workflows' },
  { key: 'tenant.automations.manage', module: 'automation', action: 'manage', description: 'Create/run automations' },
  { key: 'tenant.reminders.view', module: 'automation', action: 'view', description: 'View reminders' },
  { key: 'tenant.reminders.manage', module: 'automation', action: 'manage', description: 'Create/complete reminders' },
  { key: 'tenant.billing.view', module: 'billing', action: 'view', description: 'View subscription invoices & usage wallet' },
  { key: 'tenant.analytics.view', module: 'analytics', action: 'view', description: 'View tenant-level reports' },
  { key: 'tenant.data.export', module: 'compliance', action: 'export', description: 'Export workspace data archive' },
];

const PLAN_DEFS = [
  {
    slug: 'free-starter',
    name: 'Free Starter',
    nameBn: 'ফ্রি স্টার্টার',
    description: 'Ideal for testing Prachin 360 AI SaaS for micro-businesses.',
    monthlyPrice: '0.00',
    yearlyPrice: '0.00',
    trialDays: 14,
    graceDays: 5,
    isPublic: true,
    isCustom: false,
    sortOrder: 1,
    entitlements: {
      maxEmployees: 3,
      maxChannels: 2,
      aiUsageCredits: 500,
      imageGenerationCredits: 10,
      voiceUsageCredits: 20,
      automationLimit: 3,
      customerStorageLimit: 500,
      websiteChatbotLimit: 1,
      apiAccess: false,
      whiteLabelAccess: false,
      resellerEnabled: false,
    },
  },
  {
    slug: 'business-growth',
    name: 'Business Growth',
    nameBn: 'বিজনেস গ্রোথ',
    description: 'For growing e-commerce, health, and retail shops needing omnichannel automation.',
    monthlyPrice: '1500.00',
    yearlyPrice: '15000.00',
    trialDays: 14,
    graceDays: 7,
    isPublic: true,
    isCustom: false,
    sortOrder: 2,
    entitlements: {
      maxEmployees: 10,
      maxChannels: 5,
      aiUsageCredits: 5000,
      imageGenerationCredits: 60,
      voiceUsageCredits: 150,
      automationLimit: 15,
      customerStorageLimit: 5000,
      websiteChatbotLimit: 3,
      apiAccess: false,
      whiteLabelAccess: false,
      resellerEnabled: false,
    },
  },
  {
    slug: 'professional',
    name: 'Professional',
    nameBn: 'প্রফেশনাল',
    description: 'Full AI Agent, CRM, API access, and multi-agent unified inbox.',
    monthlyPrice: '3900.00',
    yearlyPrice: '39000.00',
    trialDays: 14,
    graceDays: 7,
    isPublic: true,
    isCustom: false,
    sortOrder: 3,
    entitlements: {
      maxEmployees: 30,
      maxChannels: 10,
      aiUsageCredits: 20000,
      imageGenerationCredits: 250,
      voiceUsageCredits: 600,
      automationLimit: 60,
      customerStorageLimit: 25000,
      websiteChatbotLimit: 10,
      apiAccess: true,
      whiteLabelAccess: false,
      resellerEnabled: false,
    },
  },
  {
    slug: 'enterprise',
    name: 'Enterprise',
    nameBn: 'এন্টারপ্রাইজ',
    description: 'Multi-branch brands with White-Label branding, Reseller tools, and priority AI routing.',
    monthlyPrice: '9900.00',
    yearlyPrice: '99000.00',
    trialDays: 30,
    graceDays: 14,
    isPublic: true,
    isCustom: false,
    sortOrder: 4,
    entitlements: {
      maxEmployees: 200,
      maxChannels: 40,
      aiUsageCredits: 100000,
      imageGenerationCredits: 1500,
      voiceUsageCredits: 3000,
      automationLimit: 300,
      customerStorageLimit: 250000,
      websiteChatbotLimit: 50,
      apiAccess: true,
      whiteLabelAccess: true,
      resellerEnabled: true,
    },
  },
  {
    slug: 'custom-plan',
    name: 'Custom Plan',
    nameBn: 'কাস্টম প্ল্যান',
    description: 'Tailored SLA, custom AI models, and negotiated volume quotas.',
    monthlyPrice: '0.00',
    yearlyPrice: '0.00',
    trialDays: 30,
    graceDays: 14,
    isPublic: false,
    isCustom: true,
    sortOrder: 5,
    entitlements: {
      maxEmployees: 500,
      maxChannels: 100,
      aiUsageCredits: 250000,
      imageGenerationCredits: 5000,
      voiceUsageCredits: 10000,
      automationLimit: 1000,
      customerStorageLimit: 1000000,
      websiteChatbotLimit: 100,
      apiAccess: true,
      whiteLabelAccess: true,
      resellerEnabled: true,
    },
  },
];

async function runSaasSeed() {
  // 1. Roles
  for (const r of ROLE_DEFS) {
    await db.insert(roles).values(r).onConflictDoNothing({ target: roles.key });
  }
  // 2. Permissions
  for (const p of PERMISSION_DEFS) {
    await db.insert(permissions).values(p).onConflictDoNothing({ target: permissions.key });
  }

  const allRoles = await db.select().from(roles);
  const allPerms = await db.select().from(permissions);
  const roleMap = new Map(allRoles.map((r) => [r.key, r.id]));
  const permMap = new Map(allPerms.map((p) => [p.key, p.id]));

  const tenantAllKeys = PERMISSION_DEFS.filter((p) => p.module !== 'platform').map((p) => p.key);
  const matrix: Record<string, string[]> = {
    platform_owner: PERMISSION_DEFS.map((p) => p.key),
    company_owner: ['platform.analytics.view', 'platform.audit.view', 'ownership.manage', 'points.distribute.manage', 'attendance.verify', 'finance.payroll.view', 'hierarchy.comm.all', ...tenantAllKeys],
    platform_admin: PERMISSION_DEFS.filter((p) => p.key !== 'platform.roles.manage' && p.key !== 'ownership.manage').map((p) => p.key),
    head_office_admin: ['platform.analytics.view', 'attendance.verify', 'points.distribute.manage', 'finance.payroll.view', 'hierarchy.comm.all', ...tenantAllKeys],
    tenant_owner: tenantAllKeys,
    tenant_admin: tenantAllKeys.filter((k) => k !== 'tenant.data.export'),
    division_manager: ['attendance.verify', 'hierarchy.comm.all', 'tenant.products.view', 'tenant.orders.manage', 'tenant.analytics.view', 'tenant.inbox.view'],
    divisional_depot: ['attendance.verify', 'tenant.products.view', 'tenant.orders.manage', 'tenant.analytics.view'],
    district_manager: ['attendance.verify', 'tenant.products.view', 'tenant.orders.manage', 'tenant.analytics.view'],
    business_manager: ['attendance.verify', 'tenant.products.view', 'tenant.products.manage', 'tenant.orders.manage', 'tenant.ai.use', 'tenant.kb.view', 'tenant.inbox.view', 'tenant.inbox.manage', 'tenant.automations.view', 'tenant.reminders.view', 'tenant.reminders.manage', 'tenant.analytics.view'],
    supervisor: ['attendance.verify', 'tenant.products.view', 'tenant.orders.manage', 'tenant.ai.use', 'tenant.inbox.view', 'tenant.inbox.manage', 'tenant.reminders.view', 'tenant.reminders.manage'],
    customer_support_agent: ['tenant.products.view', 'tenant.ai.use', 'tenant.kb.view', 'tenant.inbox.view', 'tenant.inbox.manage', 'tenant.reminders.view'],
    sales_agent: ['tenant.products.view', 'tenant.orders.create', 'tenant.ai.use', 'tenant.inbox.view', 'tenant.inbox.manage', 'tenant.reminders.manage'],
    order_manager: ['tenant.products.view', 'tenant.orders.manage', 'tenant.reminders.view'],
    marketing_agent: ['tenant.products.view', 'tenant.orders.create', 'tenant.ai.use', 'tenant.chatbots.view', 'tenant.automations.view', 'tenant.automations.manage', 'tenant.analytics.view'],
    dealer: ['attendance.verify', 'tenant.products.view', 'tenant.orders.create', 'tenant.orders.manage', 'tenant.analytics.view'],
    sub_dealer: ['tenant.products.view', 'tenant.orders.create'],
    thana_coordinator: ['tenant.products.view', 'tenant.orders.create', 'tenant.analytics.view'],
    village_representative: ['tenant.products.view', 'tenant.orders.create'],
    customer: ['tenant.products.view', 'tenant.orders.create'],
  };

  const inserts: Array<{ roleId: number; permissionId: number; allowed: boolean }> = [];
  for (const [rKey, pKeys] of Object.entries(matrix)) {
    const rId = roleMap.get(rKey);
    if (!rId) continue;
    for (const pKey of pKeys) {
      const pId = permMap.get(pKey);
      if (pId) inserts.push({ roleId: rId, permissionId: pId, allowed: true });
    }
  }
  if (inserts.length > 0) {
    await db.insert(rolePermissions).values(inserts).onConflictDoNothing();
  }

  // 3. Subscription Plans & Entitlements
  const planIdBySlug = new Map<string, number>();
  for (const planDef of PLAN_DEFS) {
    const [existingPlan] = await db
      .select()
      .from(subscriptionPlans)
      .where(eq(subscriptionPlans.slug, planDef.slug))
      .limit(1);
    let planId: number;
    if (existingPlan) {
      planId = existingPlan.id;
    } else {
      const [created] = await db
        .insert(subscriptionPlans)
        .values({
          slug: planDef.slug,
          name: planDef.name,
          nameBn: planDef.nameBn,
          description: planDef.description,
          monthlyPrice: planDef.monthlyPrice,
          yearlyPrice: planDef.yearlyPrice,
          trialDays: planDef.trialDays,
          graceDays: planDef.graceDays,
          isPublic: planDef.isPublic,
          isCustom: planDef.isCustom,
          sortOrder: planDef.sortOrder,
          active: true,
        })
        .returning();
      planId = created.id;
    }
    planIdBySlug.set(planDef.slug, planId);
    await db
      .insert(subscriptionEntitlements)
      .values({ planId, ...planDef.entitlements })
      .onConflictDoNothing({ target: subscriptionEntitlements.planId });
  }

  // 4. AI Provider Configs (Paid APIs disabled by default!)
  const today = new Date().toISOString().slice(0, 10);
  const providerDefs = [
    {
      providerKey: 'gemini',
      displayName: 'Google Gemini API (Free Tier)',
      providerType: 'cloud',
      defaultModel: 'gemini-helium',
      supportedTasks: ['all', 'text_generation', 'chat_message', 'business_advice', 'automation_run', 'api_call'],
      isPaid: false,
      enabled: true,
      priority: 1,
      freeDailyQuota: 1500,
      lastQuotaResetDate: today,
      costPer1kTokensUsd: '0.000000',
      privacyTier: 'strict',
      status: 'healthy',
    },
    {
      providerKey: 'openai',
      displayName: 'OpenAI API (Paid — Disabled by Default)',
      providerType: 'cloud',
      defaultModel: 'gpt-4o-mini',
      supportedTasks: ['text_generation', 'chat_message', 'business_advice'],
      isPaid: true,
      enabled: false,
      priority: 20,
      freeDailyQuota: 0,
      lastQuotaResetDate: today,
      costPer1kTokensUsd: '0.000400',
      privacyTier: 'standard',
      status: 'disabled',
    },
    {
      providerKey: 'oss_router',
      displayName: 'Approved Open-Source Models (Standby)',
      providerType: 'open_source',
      defaultModel: 'llama-3.3-70b-instruct',
      supportedTasks: ['text_generation', 'chat_message', 'automation_run'],
      isPaid: false,
      enabled: false,
      priority: 30,
      freeDailyQuota: 500,
      lastQuotaResetDate: today,
      costPer1kTokensUsd: '0.000000',
      privacyTier: 'strict',
      status: 'standby',
    },
    {
      providerKey: 'local_ollama',
      displayName: 'Local AI Models (On-Premise Standby)',
      providerType: 'local',
      defaultModel: 'local-bn-assistant',
      supportedTasks: ['text_generation', 'chat_message'],
      isPaid: false,
      enabled: false,
      priority: 40,
      freeDailyQuota: 10000,
      lastQuotaResetDate: today,
      costPer1kTokensUsd: '0.000000',
      privacyTier: 'local_only',
      status: 'standby',
    },
  ];
  for (const pd of providerDefs) {
    await db
      .insert(aiProviderConfigs)
      .values(pd)
      .onConflictDoNothing({ target: aiProviderConfigs.providerKey });
  }

  // 5. Seed Tenants (Tenant #1 = M/S Prachin Care Limited original tenant)
  const [{ value: tenantCount }] = await db.select({ value: count() }).from(tenants);
  let mainTenantId = 1;
  let pharmacyTenantId = 2;
  let agroTenantId = 3;

  if (tenantCount === 0) {
    const inserted = await db
      .insert(tenants)
      .values([
        {
          slug: 'prachin-care',
          businessName: 'M/S Prachin Care Limited',
          businessNameBn: 'মেসার্স প্রাচীন কেয়ার লিমিটেড',
          website: 'https://prachin360.com',
          contactEmail: 'mdsalamhawlader95@gmail.com',
          contactPhone: '01758401861',
          address: 'Dhaka, Bangladesh',
          category: 'Health, Supplements & Super-App',
          workspaceCode: 'PRACHIN-HQ',
          ownerUid: 'seed_prachin',
          status: 'active',
          isOriginal: true,
          brandPrimaryHex: '#8e1b31',
          brandAccentHex: '#0f766e',
          defaultLocale: 'bn_en_mix',
        },
        {
          slug: 'sheba-pharmacy',
          businessName: 'Sheba Digital Pharmacy',
          businessNameBn: 'সেবা ডিজিটাল ফার্মেসি',
          website: 'https://shebapharmacy.example',
          contactEmail: 'hello@shebapharmacy.example',
          contactPhone: '01719397864',
          address: 'Dhanmondi, Dhaka',
          category: 'Pharmacy & Diagnostics',
          workspaceCode: 'SHEBA-PHARM',
          ownerUid: 'seed_pharmacy',
          status: 'active',
          isOriginal: false,
          brandPrimaryHex: '#0f766e',
          brandAccentHex: '#1d4ed8',
          defaultLocale: 'bn_en_mix',
        },
        {
          slug: 'bangla-organic',
          businessName: 'Bangla Organic Bazar',
          businessNameBn: 'বাংলা অর্গানিক বাজার',
          website: 'https://banglaorganic.example',
          contactEmail: 'sales@banglaorganic.example',
          contactPhone: '01800000000',
          address: 'Bogura Sadar, Bangladesh',
          category: 'Agro & Organic Foods',
          workspaceCode: 'BANGLA-ORG',
          ownerUid: 'seed_agro',
          status: 'trial',
          isOriginal: false,
          brandPrimaryHex: '#b45309',
          brandAccentHex: '#15803d',
          defaultLocale: 'bn',
        },
      ])
      .returning();
    mainTenantId = inserted[0].id;
    pharmacyTenantId = inserted[1].id;
    agroTenantId = inserted[2].id;
  } else {
    const existing = await db.select().from(tenants);
    mainTenantId = existing.find((t) => t.isOriginal)?.id ?? existing[0].id;
    pharmacyTenantId = existing[1]?.id ?? mainTenantId;
    agroTenantId = existing[2]?.id ?? mainTenantId;
  }

  // Ensure platform owner record exists
  await db
    .insert(tenantUsers)
    .values({
      uid: 'seed_prachin',
      email: 'mdsalamhawlader95@gmail.com',
      displayName: 'Hakim Abdus Salam',
      phone: '01758401861',
      isPlatformOwner: true,
      isPlatformAdmin: true,
      status: 'active',
    })
    .onConflictDoNothing({ target: tenantUsers.uid });

  const ownerRoleId = roleMap.get('tenant_owner')!;
  const managerRoleId = roleMap.get('business_manager')!;
  const supportRoleId = roleMap.get('customer_support_agent')!;

  // Provision per-tenant settings, wallets, limits, subscriptions, AI configs
  const periodEnd30 = new Date(Date.now() + 30 * 86400 * 1000);
  const trialEnd14 = new Date(Date.now() + 14 * 86400 * 1000);

  const tenantBootstrapList = [
    {
      tenantId: mainTenantId,
      planSlug: 'enterprise',
      subStatus: 'active',
      periodEnd: periodEnd30,
      trialEnd: null as Date | null,
      credits: 95000,
      imgCredits: 1200,
      voiceCredits: 2800,
      dailyLimit: 5000,
      monthlyLimit: 100000,
      whiteLabel: true,
      brand: 'Prachin 360',
      domain: 'prachin360.local',
      agentName: 'Prachin 360 AI Agent',
      identity: 'M/S Prachin Care Limited — 100 food supplements & Entrepreneur Kit (01758401861 / 01719397864).',
      ownerUid: 'seed_prachin',
      ownerEmail: 'mdsalamhawlader95@gmail.com',
      ownerName: 'Hakim Abdus Salam',
    },
    {
      tenantId: pharmacyTenantId,
      planSlug: 'business-growth',
      subStatus: 'active',
      periodEnd: periodEnd30,
      trialEnd: null as Date | null,
      credits: 4800,
      imgCredits: 55,
      voiceCredits: 140,
      dailyLimit: 500,
      monthlyLimit: 5000,
      whiteLabel: false,
      brand: 'Sheba Pharmacy AI',
      domain: 'sheba.prachin360.local',
      agentName: 'Sheba Care Assistant',
      identity: 'Sheba Digital Pharmacy — 24/7 medicines, home lab collection & health desk.',
      ownerUid: 'seed_pharmacy',
      ownerEmail: 'hello@shebapharmacy.example',
      ownerName: 'Dr. Rafiqul Islam',
    },
    {
      tenantId: agroTenantId,
      planSlug: 'free-starter',
      subStatus: 'trial',
      periodEnd: trialEnd14,
      trialEnd: trialEnd14,
      credits: 480,
      imgCredits: 10,
      voiceCredits: 20,
      dailyLimit: 150,
      monthlyLimit: 500,
      whiteLabel: false,
      brand: 'Bangla Organic AI',
      domain: 'organic.prachin360.local',
      agentName: 'Organic Bazar Assistant',
      identity: 'Bangla Organic Bazar — pure Sundarban honey, ghee & farm-direct spices.',
      ownerUid: 'seed_agro',
      ownerEmail: 'sales@banglaorganic.example',
      ownerName: 'Mahmudul Hasan',
    },
  ];

  for (const cfg of tenantBootstrapList) {
    await db
      .insert(tenantSettings)
      .values({
        tenantId: cfg.tenantId,
        whiteLabelEnabled: cfg.whiteLabel,
        customBrandName: cfg.brand,
        customLoginTitle: `${cfg.brand} Workspace`,
        customChatbotBrand: `${cfg.brand} Live Help`,
        apiAccessEnabled: cfg.planSlug === 'enterprise' || cfg.planSlug === 'professional',
        webhookSecretEncrypted: encryptCredential(generateSecureToken('whsec')),
      })
      .onConflictDoNothing({ target: tenantSettings.tenantId });

    await db
      .insert(tenantDomains)
      .values({
        tenantId: cfg.tenantId,
        domain: cfg.domain,
        domainType: 'subdomain',
        isPrimary: true,
        verified: true,
        verificationToken: generateSecureToken('dns'),
      })
      .onConflictDoNothing({ target: tenantDomains.domain });

    await db
      .insert(usageWallets)
      .values({
        tenantId: cfg.tenantId,
        textCreditsBalance: cfg.credits,
        imageCreditsBalance: cfg.imgCredits,
        voiceCreditsBalance: cfg.voiceCredits,
      })
      .onConflictDoNothing({ target: usageWallets.tenantId });

    await db
      .insert(usageLimits)
      .values({
        tenantId: cfg.tenantId,
        dailyAiLimit: cfg.dailyLimit,
        monthlyAiLimit: cfg.monthlyLimit,
        allowPaidProviders: false,
        hardStopOnLimit: true,
      })
      .onConflictDoNothing({ target: usageLimits.tenantId });

    await db
      .insert(tenantAiSettings)
      .values({
        tenantId: cfg.tenantId,
        agentName: cfg.agentName,
        businessIdentity: cfg.identity,
        language: 'bn_en_mix',
        businessInstructions: 'Answer strictly from this tenant workspace knowledge base and product catalog. Be courteous and accurate.',
        autoReplyEnabled: true,
        autoReplyRules: [
          { keyword: 'price', action: 'quote_catalog', replyTemplate: 'আমাদের পণ্যের দাম ও বিস্তারিত জানাচ্ছি।' },
          { keyword: 'refund', action: 'handoff_human', replyTemplate: 'আপনার অনুরোধটি একজন মানব প্রতিনিধির কাছে পাঠানো হচ্ছে।' },
        ],
      })
      .onConflictDoNothing({ target: tenantAiSettings.tenantId });

    const existingSub = await db
      .select({ id: tenantSubscriptions.id })
      .from(tenantSubscriptions)
      .where(eq(tenantSubscriptions.tenantId, cfg.tenantId))
      .limit(1);
    if (existingSub.length === 0) {
      await db.insert(tenantSubscriptions).values({
        tenantId: cfg.tenantId,
        planId: planIdBySlug.get(cfg.planSlug)!,
        billingCycle: 'monthly',
        status: cfg.subStatus,
        currentPeriodEnd: cfg.periodEnd,
        trialEndsAt: cfg.trialEnd,
      });
    }

    await db
      .insert(tenantMemberships)
      .values({
        tenantId: cfg.tenantId,
        userUid: cfg.ownerUid,
        email: cfg.ownerEmail,
        displayName: cfg.ownerName,
        roleId: ownerRoleId,
        department: 'Executive',
        status: 'active',
      })
      .onConflictDoNothing();
  }

  // Add sample team members for Tenant #1
  await db
    .insert(tenantMemberships)
    .values([
      {
        tenantId: mainTenantId,
        userUid: 'staff_manager_1',
        email: 'manager@prachincare.example',
        displayName: 'Kamrul Islam',
        roleId: managerRoleId,
        department: 'Operations',
        status: 'active',
      },
      {
        tenantId: mainTenantId,
        userUid: 'staff_support_1',
        email: 'support@prachincare.example',
        displayName: 'Nusrat Jahan',
        roleId: supportRoleId,
        department: 'Customer Support',
        status: 'active',
      },
    ])
    .onConflictDoNothing();

  // Knowledge Bases (strictly isolated per tenant)
  const [{ value: kbCount }] = await db.select({ value: count() }).from(tenantKnowledgeBases);
  if (kbCount === 0) {
    await db.insert(tenantKnowledgeBases).values([
      {
        tenantId: mainTenantId,
        title: 'Prachin Care Payment & Hotline Policy',
        category: 'policy',
        content: 'Single official contact & payment number: 01758401861 (bKash, Nagad, Rocket, Upay, Bank). Hotline: 01719397864. Operated by Hakim Abdus Salam.',
        tags: ['payment', 'hotline', 'official'],
      },
      {
        tenantId: mainTenantId,
        title: 'Entrepreneur Kit 6 Mega Packages',
        category: 'product',
        content: '6 tiers from ৳100 (Super Mini Starter Guide) to ৳1,20,000 (Master Dealer & Franchise) plus 100 modular services.',
        tags: ['kit', 'dealer', 'training'],
      },
      {
        tenantId: pharmacyTenantId,
        title: 'Sheba Pharmacy Delivery SLA',
        category: 'policy',
        content: 'SECRET-SHEBA-SLA: Emergency medicine dispatch within 45 minutes inside Dhanmondi, Dhaka. Prescriptions required for controlled medicines.',
        tags: ['delivery', 'sla'],
      },
      {
        tenantId: agroTenantId,
        title: 'Sundarban Honey Purity Guarantee',
        category: 'product',
        content: 'SECRET-ORGANIC-ORIGIN: Lab-tested raw forest honey harvested seasonally from Sundarbans collectors.',
        tags: ['honey', 'organic'],
      },
    ]);
  }

  // Channel Accounts (tokens encrypted with AES-256-GCM)
  const [{ value: chCount }] = await db.select({ value: count() }).from(tenantChannelAccounts);
  let mainWaChannelId: number | null = null;
  if (chCount === 0) {
    const insertedChannels = await db
      .insert(tenantChannelAccounts)
      .values([
        {
          tenantId: mainTenantId,
          channelType: 'whatsapp',
          accountName: 'Prachin 360 WhatsApp Business',
          externalAccountId: '8801758401861',
          tokenEncrypted: encryptCredential(generateSecureToken('wa_demo')),
          webhookSecretEncrypted: encryptCredential(generateSecureToken('whsec')),
          aiAutoReply: true,
          status: 'connected',
        },
        {
          tenantId: mainTenantId,
          channelType: 'messenger',
          accountName: 'Prachin Care FB Page',
          externalAccountId: 'fb_page_prachin360',
          tokenEncrypted: encryptCredential(generateSecureToken('fb_demo')),
          webhookSecretEncrypted: encryptCredential(generateSecureToken('whsec')),
          aiAutoReply: true,
          status: 'connected',
        },
        {
          tenantId: mainTenantId,
          channelType: 'web_chat',
          accountName: 'Prachin 360 Website Widget',
          externalAccountId: 'web_prachin360',
          aiAutoReply: true,
          status: 'connected',
        },
        {
          tenantId: pharmacyTenantId,
          channelType: 'whatsapp',
          accountName: 'Sheba Pharmacy Hotline',
          externalAccountId: '8801719397864',
          tokenEncrypted: encryptCredential(generateSecureToken('wa_sheba')),
          webhookSecretEncrypted: encryptCredential(generateSecureToken('whsec')),
          aiAutoReply: true,
          status: 'configured',
        },
      ])
      .returning();
    mainWaChannelId = insertedChannels[0]?.id ?? null;
  }

  // Omnichannel Conversations
  const [{ value: convCount }] = await db.select({ value: count() }).from(omnichannelConversations);
  if (convCount === 0) {
    const [c1, c2] = await db
      .insert(omnichannelConversations)
      .values([
        {
          tenantId: mainTenantId,
          channelAccountId: mainWaChannelId,
          channelType: 'whatsapp',
          externalContactId: '8801700001122',
          customerName: 'Tanvir Ahmed',
          customerContact: '01700001122',
          status: 'open',
          leadScore: 82,
          isLead: true,
          aiEnabled: true,
          lastMessageText: 'ডাই কেয়ার + এর দাম ও ডেলিভারি সময় জানতে চাই।',
        },
        {
          tenantId: pharmacyTenantId,
          channelType: 'messenger',
          externalContactId: 'fb_sheba_cust_1',
          customerName: 'Farhana Yasmin',
          customerContact: '01800002233',
          status: 'open',
          leadScore: 65,
          isLead: true,
          aiEnabled: true,
          lastMessageText: 'Need home sample collection tomorrow morning.',
        },
      ])
      .returning();
    if (c1) {
      await db.insert(omnichannelMessages).values([
        {
          tenantId: mainTenantId,
          conversationId: c1.id,
          senderType: 'customer',
          senderName: 'Tanvir Ahmed',
          body: 'ডাই কেয়ার + এর দাম ও ডেলিভারি সময় জানতে চাই।',
        },
        {
          tenantId: mainTenantId,
          conversationId: c1.id,
          senderType: 'ai',
          senderName: 'Prachin 360 AI Agent',
          body: 'ডাই কেয়ার + এখন ৪০% ছাড়ে ৳৫৭৬ টাকা এবং ২টি উপহার সম্পূর্ণ ফ্রি। সারাদেশে ২৪–৭২ ঘণ্টায় ডেলিভারি।',
        },
      ]);
    }
    if (c2) {
      await db.insert(omnichannelMessages).values({
        tenantId: pharmacyTenantId,
        conversationId: c2.id,
        senderType: 'customer',
        senderName: 'Farhana Yasmin',
        body: 'Need home sample collection tomorrow morning.',
      });
    }
  }

  // Website Chatbots
  const [{ value: botCount }] = await db.select({ value: count() }).from(tenantChatbots);
  if (botCount === 0) {
    await db.insert(tenantChatbots).values([
      {
        tenantId: mainTenantId,
        botKey: 'prachin-care-bot',
        name: 'Prachin 360 Main Website Bot',
        welcomeMessage: 'আসসালামু আলাইকুম! প্রাচীন ৩৬০-এ স্বাগতম। সাপ্লিমেন্ট বা উদ্যোক্তা কিট নিয়ে প্রশ্ন করুন।',
        themeColorHex: '#8e1b31',
        allowedDomains: ['localhost', '127.0.0.1', '*.run.app', 'prachin360.com'],
        knowledgeScope: 'all',
        active: true,
        totalSessions: 42,
        totalMessages: 168,
      },
      {
        tenantId: pharmacyTenantId,
        botKey: 'sheba-pharm-bot',
        name: 'Sheba Pharmacy Desk Bot',
        welcomeMessage: 'Hello! Welcome to Sheba Digital Pharmacy. Ask about medicines or lab tests.',
        themeColorHex: '#0f766e',
        allowedDomains: ['localhost', 'shebapharmacy.example'],
        knowledgeScope: 'all',
        active: true,
        totalSessions: 12,
        totalMessages: 39,
      },
    ]);
  }

  // Automations & Reminders
  const [{ value: autoCount }] = await db.select({ value: count() }).from(tenantAutomations);
  if (autoCount === 0) {
    await db.insert(tenantAutomations).values([
      {
        tenantId: mainTenantId,
        name: 'Auto-Capture Lead on New Message',
        triggerType: 'new_message',
        actionType: 'create_lead',
        conditionsJson: { minMessageLength: 5 },
        actionConfigJson: { defaultName: 'Inbound Prospect' },
        enabled: true,
        runCount: 14,
      },
      {
        tenantId: mainTenantId,
        name: '24h Payment Follow-Up Reminder',
        triggerType: 'order_created',
        actionType: 'create_reminder',
        actionConfigJson: { delayHours: 24, title: 'Confirm delivery & COD payment' },
        enabled: true,
        runCount: 9,
      },
      {
        tenantId: mainTenantId,
        name: 'Unanswered Message AI Fallback',
        triggerType: 'unanswered_message',
        actionType: 'send_ai_reply',
        actionConfigJson: { maxWaitMinutes: 5 },
        enabled: true,
        runCount: 6,
      },
    ]);
  }

  const [{ value: remCount }] = await db.select({ value: count() }).from(tenantReminders);
  if (remCount === 0) {
    await db.insert(tenantReminders).values([
      {
        tenantId: mainTenantId,
        title: 'Call Wholesale Dealer Applicant (Dhaka)',
        description: 'Review Master Dealer package requirements and send agreement PDF.',
        reminderType: 'follow_up',
        customerRef: '01758401861',
        dueAt: new Date(Date.now() + 6 * 3600 * 1000),
        status: 'pending',
      },
      {
        tenantId: mainTenantId,
        title: 'Monthly Subscription Renewal Check',
        description: 'Verify Business Growth renewal invoices for partner tenants.',
        reminderType: 'renewal',
        dueAt: new Date(Date.now() + 48 * 3600 * 1000),
        status: 'pending',
      },
    ]);
  }

  // CRM Leads
  const [{ value: leadCount }] = await db.select({ value: count() }).from(tenantLeads);
  if (leadCount === 0) {
    await db.insert(tenantLeads).values([
      {
        tenantId: mainTenantId,
        name: 'Tanvir Ahmed',
        phone: '01700001122',
        sourceChannel: 'whatsapp',
        interestNote: 'Interested in Di-Care+ family combo & dealer terms.',
        status: 'qualified',
      },
      {
        tenantId: pharmacyTenantId,
        name: 'Farhana Yasmin',
        phone: '01800002233',
        sourceChannel: 'messenger',
        interestNote: 'Lab test home collection inquiry.',
        status: 'new',
      },
    ]);
  }

  // Billing Invoice & Payment History sample
  const [{ value: invCount }] = await db.select({ value: count() }).from(subscriptionInvoices);
  if (invCount === 0) {
    const [inv] = await db
      .insert(subscriptionInvoices)
      .values({
        invoiceNumber: 'INV-2026-0001',
        tenantId: pharmacyTenantId,
        planId: planIdBySlug.get('business-growth')!,
        billingCycle: 'monthly',
        amount: '1500.00',
        taxAmount: '0.00',
        totalAmount: '1500.00',
        status: 'paid',
        dueDate: new Date(),
        paidAt: new Date(),
        notes: 'Business Growth monthly subscription — verified by Platform Owner.',
      })
      .returning();
    if (inv) {
      await db.insert(subscriptionPayments).values({
        paymentRef: 'PAY-2026-0001',
        tenantId: pharmacyTenantId,
        invoiceId: inv.id,
        gateway: 'bkash',
        methodLabel: 'bKash Merchant',
        transactionId: 'BKX99887766',
        senderNumber: '01719397864',
        amount: '1500.00',
        status: 'verified',
        verifiedByUid: 'seed_prachin',
        verifiedAt: new Date(),
      });
    }
  }

  // Reseller Accounts & Commission Sample
  const [{ value: resCount }] = await db.select({ value: count() }).from(resellerAccounts);
  if (resCount === 0) {
    const [reseller] = await db
      .insert(resellerAccounts)
      .values({
        resellerCode: 'AGY-DHAKA-01',
        ownerUid: 'reseller_dhaka_1',
        agencyName: 'Dhaka Digital Growth Agency',
        contactEmail: 'partner@dhakadigital.example',
        contactPhone: '01758401861',
        commissionRatePercent: '15.00',
        whiteLabelBrand: 'DhakaGrowth AI',
        status: 'active',
        totalSalesBdt: '1500.00',
        totalCommissionBdt: '225.00',
      })
      .returning();
    if (reseller) {
      await db
        .insert(resellerTenants)
        .values({ resellerId: reseller.id, tenantId: pharmacyTenantId })
        .onConflictDoNothing();
      await db.insert(resellerCommissions).values({
        resellerId: reseller.id,
        tenantId: pharmacyTenantId,
        saleAmount: '1500.00',
        commissionRatePercent: '15.00',
        commissionAmount: '225.00',
        status: 'approved',
      });
    }
  }

  // Initial Audit Log entry
  const [{ value: auditCount }] = await db.select({ value: count() }).from(platformAuditLogs);
  if (auditCount === 0) {
    await db.insert(platformAuditLogs).values({
      actorUid: 'system',
      actorEmail: 'system@prachin360.local',
      actorRole: 'platform_system',
      tenantId: mainTenantId,
      eventType: 'saas_platform_initialized',
      resourceType: 'platform',
      resourceId: String(mainTenantId),
      summary: 'Prachin 360 upgraded to Multi-Tenant AI SaaS architecture with strict tenant isolation.',
    });
  }
}

export function ensureSaasSeed(): Promise<void> {
  if (!saasSeedPromise) {
    saasSeedPromise = runSaasSeed().catch((err) => {
      console.error('SaaS seed failed:', err);
      saasSeedPromise = null;
      throw err;
    });
  }
  return saasSeedPromise;
}
