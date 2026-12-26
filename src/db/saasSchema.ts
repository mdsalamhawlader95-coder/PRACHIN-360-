import {
  boolean,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

// 1. tenants
export const tenants = pgTable(
  'tenants',
  {
    id: serial('id').primaryKey(),
    slug: text('slug').notNull().unique(),
    businessName: text('business_name').notNull(),
    businessNameBn: text('business_name_bn').notNull().default(''),
    logoUrl: text('logo_url').notNull().default(''),
    website: text('website').notNull().default(''),
    contactEmail: text('contact_email').notNull().default(''),
    contactPhone: text('contact_phone').notNull().default(''),
    address: text('address').notNull().default(''),
    category: text('category').notNull().default('General Business'),
    workspaceCode: text('workspace_code').notNull().unique(),
    ownerUid: text('owner_uid').notNull().default(''),
    status: text('status').notNull().default('active'), // active | trial | suspended | archived
    isOriginal: boolean('is_original').notNull().default(false),
    brandPrimaryHex: text('brand_primary_hex').notNull().default('#8e1b31'),
    brandAccentHex: text('brand_accent_hex').notNull().default('#0f766e'),
    defaultLocale: text('default_locale').notNull().default('bn_en_mix'), // bn | en | bn_en_mix
    timezone: text('timezone').notNull().default('Asia/Dhaka'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [index('tenants_status_idx').on(t.status)],
);

// 2. tenant_domains
export const tenantDomains = pgTable(
  'tenant_domains',
  {
    id: serial('id').primaryKey(),
    tenantId: integer('tenant_id')
      .references(() => tenants.id, { onDelete: 'cascade' })
      .notNull(),
    domain: text('domain').notNull().unique(),
    domainType: text('domain_type').notNull().default('custom'), // subdomain | custom | chatbot
    isPrimary: boolean('is_primary').notNull().default(false),
    verified: boolean('verified').notNull().default(false),
    verificationToken: text('verification_token').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('tenant_domains_tenant_idx').on(t.tenantId)],
);

// 3. tenant_settings
export const tenantSettings = pgTable('tenant_settings', {
  id: serial('id').primaryKey(),
  tenantId: integer('tenant_id')
    .references(() => tenants.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  whiteLabelEnabled: boolean('white_label_enabled').notNull().default(false),
  customBrandName: text('custom_brand_name').notNull().default(''),
  customLogoUrl: text('custom_logo_url').notNull().default(''),
  customLoginTitle: text('custom_login_title').notNull().default(''),
  customEmailFrom: text('custom_email_from').notNull().default(''),
  customChatbotBrand: text('custom_chatbot_brand').notNull().default(''),
  currency: text('currency').notNull().default('BDT'),
  dataRetentionDays: integer('data_retention_days').notNull().default(365),
  privacyStrictMode: boolean('privacy_strict_mode').notNull().default(true),
  apiAccessEnabled: boolean('api_access_enabled').notNull().default(false),
  webhookSecretEncrypted: text('webhook_secret_encrypted').notNull().default(''),
  metadataJson: jsonb('metadata_json').$type<Record<string, unknown>>().default({}).notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 4. tenant_users
export const tenantUsers = pgTable(
  'tenant_users',
  {
    id: serial('id').primaryKey(),
    uid: text('uid').notNull().unique(),
    email: text('email').notNull(),
    displayName: text('display_name').notNull(),
    phone: text('phone').notNull().default(''),
    avatarColor: text('avatar_color').notNull().default('#0f766e'),
    isPlatformOwner: boolean('is_platform_owner').notNull().default(false),
    isPlatformAdmin: boolean('is_platform_admin').notNull().default(false),
    status: text('status').notNull().default('active'), // active | invited | suspended
    lastLoginAt: timestamp('last_login_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [index('tenant_users_email_idx').on(t.email)],
);

// 5. roles
export const roles = pgTable('roles', {
  id: serial('id').primaryKey(),
  key: text('key').notNull().unique(),
  name: text('name').notNull(),
  nameBn: text('name_bn').notNull().default(''),
  scope: text('scope').notNull().default('tenant'), // platform | tenant | partner | customer
  description: text('description').notNull().default(''),
  isSystem: boolean('is_system').notNull().default(true),
  priority: integer('priority').notNull().default(50),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 6. permissions
export const permissions = pgTable('permissions', {
  id: serial('id').primaryKey(),
  key: text('key').notNull().unique(),
  module: text('module').notNull(),
  action: text('action').notNull(),
  description: text('description').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 7. role_permissions
export const rolePermissions = pgTable(
  'role_permissions',
  {
    id: serial('id').primaryKey(),
    roleId: integer('role_id')
      .references(() => roles.id, { onDelete: 'cascade' })
      .notNull(),
    permissionId: integer('permission_id')
      .references(() => permissions.id, { onDelete: 'cascade' })
      .notNull(),
    allowed: boolean('allowed').notNull().default(true),
  },
  (t) => [uniqueIndex('role_permissions_pair_idx').on(t.roleId, t.permissionId)],
);

// 8. tenant_memberships
export const tenantMemberships = pgTable(
  'tenant_memberships',
  {
    id: serial('id').primaryKey(),
    tenantId: integer('tenant_id')
      .references(() => tenants.id, { onDelete: 'cascade' })
      .notNull(),
    userUid: text('user_uid').notNull(),
    email: text('email').notNull().default(''),
    displayName: text('display_name').notNull().default(''),
    roleId: integer('role_id')
      .references(() => roles.id, { onDelete: 'restrict' })
      .notNull(),
    department: text('department').notNull().default('Operations'),
    status: text('status').notNull().default('active'), // active | invited | suspended
    invitedByUid: text('invited_by_uid').notNull().default('system'),
    customPermissionsJson: jsonb('custom_permissions_json')
      .$type<Record<string, boolean>>()
      .default({})
      .notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('tenant_memberships_tenant_user_idx').on(t.tenantId, t.userUid),
    index('tenant_memberships_tenant_idx').on(t.tenantId),
    index('tenant_memberships_user_idx').on(t.userUid),
  ],
);

// 9. subscription_plans
export const subscriptionPlans = pgTable('subscription_plans', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  nameBn: text('name_bn').notNull().default(''),
  description: text('description').notNull().default(''),
  monthlyPrice: numeric('monthly_price', { precision: 12, scale: 2 }).notNull().default('0'),
  yearlyPrice: numeric('yearly_price', { precision: 12, scale: 2 }).notNull().default('0'),
  currency: text('currency').notNull().default('BDT'),
  trialDays: integer('trial_days').notNull().default(14),
  graceDays: integer('grace_days').notNull().default(7),
  isPublic: boolean('is_public').notNull().default(true),
  isCustom: boolean('is_custom').notNull().default(false),
  sortOrder: integer('sort_order').notNull().default(1),
  active: boolean('active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 10. subscription_entitlements
export const subscriptionEntitlements = pgTable('subscription_entitlements', {
  id: serial('id').primaryKey(),
  planId: integer('plan_id')
    .references(() => subscriptionPlans.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  maxEmployees: integer('max_employees').notNull().default(3),
  maxChannels: integer('max_channels').notNull().default(1),
  aiUsageCredits: integer('ai_usage_credits').notNull().default(500),
  imageGenerationCredits: integer('image_generation_credits').notNull().default(10),
  voiceUsageCredits: integer('voice_usage_credits').notNull().default(20),
  automationLimit: integer('automation_limit').notNull().default(3),
  customerStorageLimit: integer('customer_storage_limit').notNull().default(500),
  websiteChatbotLimit: integer('website_chatbot_limit').notNull().default(1),
  apiAccess: boolean('api_access').notNull().default(false),
  whiteLabelAccess: boolean('white_label_access').notNull().default(false),
  resellerEnabled: boolean('reseller_enabled').notNull().default(false),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 11. tenant_subscriptions
export const tenantSubscriptions = pgTable(
  'tenant_subscriptions',
  {
    id: serial('id').primaryKey(),
    tenantId: integer('tenant_id')
      .references(() => tenants.id, { onDelete: 'cascade' })
      .notNull(),
    planId: integer('plan_id')
      .references(() => subscriptionPlans.id, { onDelete: 'restrict' })
      .notNull(),
    billingCycle: text('billing_cycle').notNull().default('monthly'), // monthly | yearly
    status: text('status').notNull().default('trial'),
    // trial | active | renewal_pending | payment_pending | past_due | grace_period | suspended | cancelled | expired
    startsAt: timestamp('starts_at').defaultNow().notNull(),
    currentPeriodEnd: timestamp('current_period_end').notNull(),
    trialEndsAt: timestamp('trial_ends_at'),
    graceEndsAt: timestamp('grace_ends_at'),
    autoRenew: boolean('auto_renew').notNull().default(true),
    renewalReminderSentAt: timestamp('renewal_reminder_sent_at'),
    cancelledAt: timestamp('cancelled_at'),
    customOverridesJson: jsonb('custom_overrides_json')
      .$type<Record<string, number | boolean>>()
      .default({})
      .notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [index('tenant_subscriptions_tenant_idx').on(t.tenantId), index('tenant_subscriptions_status_idx').on(t.status)],
);

// 12. subscription_invoices
export const subscriptionInvoices = pgTable(
  'subscription_invoices',
  {
    id: serial('id').primaryKey(),
    invoiceNumber: text('invoice_number').notNull().unique(),
    tenantId: integer('tenant_id')
      .references(() => tenants.id, { onDelete: 'cascade' })
      .notNull(),
    subscriptionId: integer('subscription_id').references(() => tenantSubscriptions.id, {
      onDelete: 'set null',
    }),
    planId: integer('plan_id').references(() => subscriptionPlans.id, { onDelete: 'set null' }),
    billingCycle: text('billing_cycle').notNull().default('monthly'),
    amount: numeric('amount', { precision: 12, scale: 2 }).notNull(),
    taxAmount: numeric('tax_amount', { precision: 12, scale: 2 }).notNull().default('0'),
    totalAmount: numeric('total_amount', { precision: 12, scale: 2 }).notNull(),
    currency: text('currency').notNull().default('BDT'),
    status: text('status').notNull().default('pending'), // pending | paid | failed | refunded | void
    dueDate: timestamp('due_date').notNull(),
    paidAt: timestamp('paid_at'),
    notes: text('notes').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('subscription_invoices_tenant_idx').on(t.tenantId)],
);

// 13. subscription_payments
export const subscriptionPayments = pgTable(
  'subscription_payments',
  {
    id: serial('id').primaryKey(),
    paymentRef: text('payment_ref').notNull().unique(),
    tenantId: integer('tenant_id')
      .references(() => tenants.id, { onDelete: 'cascade' })
      .notNull(),
    invoiceId: integer('invoice_id')
      .references(() => subscriptionInvoices.id, { onDelete: 'cascade' })
      .notNull(),
    gateway: text('gateway').notNull().default('manual_mfs'),
    // manual_mfs | bkash | nagad | rocket | upay | bank_transfer | sslcommerz | stripe
    methodLabel: text('method_label').notNull().default('bKash Manual'),
    transactionId: text('transaction_id').notNull().default(''),
    senderNumber: text('sender_number').notNull().default(''),
    amount: numeric('amount', { precision: 12, scale: 2 }).notNull(),
    currency: text('currency').notNull().default('BDT'),
    status: text('status').notNull().default('pending_verification'),
    // pending_verification | verified | rejected | refunded
    verifiedByUid: text('verified_by_uid').notNull().default(''),
    verifiedAt: timestamp('verified_at'),
    refundReason: text('refund_reason').notNull().default(''),
    refundedAt: timestamp('refunded_at'),
    webhookPayloadJson: jsonb('webhook_payload_json').$type<Record<string, unknown>>().default({}).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('subscription_payments_tenant_idx').on(t.tenantId)],
);

// 14. usage_wallets
export const usageWallets = pgTable('usage_wallets', {
  id: serial('id').primaryKey(),
  tenantId: integer('tenant_id')
    .references(() => tenants.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  textCreditsBalance: integer('text_credits_balance').notNull().default(500),
  imageCreditsBalance: integer('image_credits_balance').notNull().default(10),
  voiceCreditsBalance: integer('voice_credits_balance').notNull().default(20),
  totalCreditsConsumed: integer('total_credits_consumed').notNull().default(0),
  totalEstimatedCostUsd: numeric('total_estimated_cost_usd', { precision: 12, scale: 6 })
    .notNull()
    .default('0'),
  totalActualCostUsd: numeric('total_actual_cost_usd', { precision: 12, scale: 6 })
    .notNull()
    .default('0'),
  lastResetAt: timestamp('last_reset_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 15. usage_limits
export const usageLimits = pgTable('usage_limits', {
  id: serial('id').primaryKey(),
  tenantId: integer('tenant_id')
    .references(() => tenants.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  dailyAiLimit: integer('daily_ai_limit').notNull().default(200),
  monthlyAiLimit: integer('monthly_ai_limit').notNull().default(5000),
  dailyImageLimit: integer('daily_image_limit').notNull().default(10),
  dailyVoiceLimit: integer('daily_voice_limit').notNull().default(20),
  dailyAutomationLimit: integer('daily_automation_limit').notNull().default(100),
  allowPaidProviders: boolean('allow_paid_providers').notNull().default(false),
  hardStopOnLimit: boolean('hard_stop_on_limit').notNull().default(true),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 16. usage_ledger
export const usageLedger = pgTable(
  'usage_ledger',
  {
    id: serial('id').primaryKey(),
    tenantId: integer('tenant_id')
      .references(() => tenants.id, { onDelete: 'cascade' })
      .notNull(),
    userUid: text('user_uid').notNull().default('system'),
    provider: text('provider').notNull(),
    model: text('model').notNull(),
    taskType: text('task_type').notNull(),
    // text_generation | chat_message | image_generation | voice_transcription | tts | video_task | business_advice | automation_run | api_call
    promptTokens: integer('prompt_tokens').notNull().default(0),
    completionTokens: integer('completion_tokens').notNull().default(0),
    totalTokens: integer('total_tokens').notNull().default(0),
    creditsConsumed: integer('credits_consumed').notNull().default(1),
    estimatedCostUsd: numeric('estimated_cost_usd', { precision: 12, scale: 6 }).notNull().default('0'),
    actualCostUsd: numeric('actual_cost_usd', { precision: 12, scale: 6 }).notNull().default('0'),
    fallbackFrom: text('fallback_from').notNull().default(''),
    status: text('status').notNull().default('success'), // success | failed | blocked_quota | fallback_success
    errorMessage: text('error_message').notNull().default(''),
    latencyMs: integer('latency_ms').notNull().default(0),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [
    index('usage_ledger_tenant_idx').on(t.tenantId),
    index('usage_ledger_created_idx').on(t.createdAt),
    index('usage_ledger_provider_idx').on(t.provider),
  ],
);

// 17. ai_provider_configs
export const aiProviderConfigs = pgTable('ai_provider_configs', {
  id: serial('id').primaryKey(),
  providerKey: text('provider_key').notNull().unique(), // gemini | openai | oss_router | local_ollama
  displayName: text('display_name').notNull(),
  providerType: text('provider_type').notNull().default('cloud'), // cloud | open_source | local
  defaultModel: text('default_model').notNull(),
  supportedTasks: jsonb('supported_tasks').$type<string[]>().default([]).notNull(),
  isPaid: boolean('is_paid').notNull().default(false),
  enabled: boolean('enabled').notNull().default(false), // Paid APIs disabled by default
  priority: integer('priority').notNull().default(10),
  freeDailyQuota: integer('free_daily_quota').notNull().default(1000),
  freeUsedToday: integer('free_used_today').notNull().default(0),
  lastQuotaResetDate: text('last_quota_reset_date').notNull().default(''),
  costPer1kTokensUsd: numeric('cost_per_1k_tokens_usd', { precision: 10, scale: 6 })
    .notNull()
    .default('0'),
  privacyTier: text('privacy_tier').notNull().default('standard'), // strict | standard | local_only
  endpointUrl: text('endpoint_url').notNull().default(''),
  status: text('status').notNull().default('standby'), // healthy | degraded | quota_exhausted | disabled | standby
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 18. tenant_ai_settings
export const tenantAiSettings = pgTable('tenant_ai_settings', {
  id: serial('id').primaryKey(),
  tenantId: integer('tenant_id')
    .references(() => tenants.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  agentName: text('agent_name').notNull().default('Prachin 360 AI Agent'),
  businessIdentity: text('business_identity').notNull().default(''),
  language: text('language').notNull().default('bn_en_mix'), // bn | en | bn_en_mix
  personality: text('personality').notNull().default('Professional, warm, respectful, and concise.'),
  businessInstructions: text('business_instructions').notNull().default(''),
  faqText: text('faq_text').notNull().default(''),
  productInfoSummary: text('product_info_summary').notNull().default(''),
  autoReplyEnabled: boolean('auto_reply_enabled').notNull().default(true),
  autoReplyRules: jsonb('auto_reply_rules')
    .$type<Array<{ keyword: string; action: string; replyTemplate: string }>>()
    .default([])
    .notNull(),
  humanHandoffRules: text('human_handoff_rules')
    .notNull()
    .default('Escalate to a human agent when customer requests refund, legal help, urgent complaint, or speaks to manager.'),
  allowedTools: jsonb('allowed_tools')
    .$type<string[]>()
    .default(['chat', 'product_lookup', 'lead_capture', 'order_status'])
    .notNull(),
  preferredProvider: text('preferred_provider').notNull().default('auto'),
  strictPrivacyOnly: boolean('strict_privacy_only').notNull().default(true),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 19. tenant_knowledge_bases
export const tenantKnowledgeBases = pgTable(
  'tenant_knowledge_bases',
  {
    id: serial('id').primaryKey(),
    tenantId: integer('tenant_id')
      .references(() => tenants.id, { onDelete: 'cascade' })
      .notNull(),
    title: text('title').notNull(),
    category: text('category').notNull().default('faq'), // faq | product | policy | script | training
    content: text('content').notNull(),
    tags: jsonb('tags').$type<string[]>().default([]).notNull(),
    language: text('language').notNull().default('bn_en_mix'),
    active: boolean('active').notNull().default(true),
    createdByUid: text('created_by_uid').notNull().default('system'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [index('tenant_kb_tenant_idx').on(t.tenantId)],
);

// 20. tenant_channel_accounts
export const tenantChannelAccounts = pgTable(
  'tenant_channel_accounts',
  {
    id: serial('id').primaryKey(),
    tenantId: integer('tenant_id')
      .references(() => tenants.id, { onDelete: 'cascade' })
      .notNull(),
    channelType: text('channel_type').notNull(),
    // messenger | whatsapp | instagram | tiktok | youtube | web_chat | gmail | custom_webhook
    accountName: text('account_name').notNull(),
    externalAccountId: text('external_account_id').notNull().default(''),
    tokenEncrypted: text('token_encrypted').notNull().default(''), // AES-256-GCM encrypted
    webhookSecretEncrypted: text('webhook_secret_encrypted').notNull().default(''),
    webhookUrl: text('webhook_url').notNull().default(''),
    aiAutoReply: boolean('ai_auto_reply').notNull().default(true),
    status: text('status').notNull().default('configured'), // connected | configured | disconnected | error
    lastEventAt: timestamp('last_event_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [index('tenant_channel_tenant_idx').on(t.tenantId)],
);

// Omnichannel Conversations (supports Unified Inbox, CRM, Lead Capture, Assignment)
export const omnichannelConversations = pgTable(
  'omnichannel_conversations',
  {
    id: serial('id').primaryKey(),
    tenantId: integer('tenant_id')
      .references(() => tenants.id, { onDelete: 'cascade' })
      .notNull(),
    channelAccountId: integer('channel_account_id').references(() => tenantChannelAccounts.id, {
      onDelete: 'set null',
    }),
    channelType: text('channel_type').notNull().default('web_chat'),
    externalContactId: text('external_contact_id').notNull().default(''),
    customerName: text('customer_name').notNull(),
    customerContact: text('customer_contact').notNull().default(''),
    assignedToUid: text('assigned_to_uid').notNull().default(''),
    status: text('status').notNull().default('open'), // open | pending | handed_off | closed
    leadScore: integer('lead_score').notNull().default(0),
    isLead: boolean('is_lead').notNull().default(false),
    aiEnabled: boolean('ai_enabled').notNull().default(true),
    lastMessageText: text('last_message_text').notNull().default(''),
    lastMessageAt: timestamp('last_message_at').defaultNow().notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('omni_conv_tenant_idx').on(t.tenantId)],
);

export const omnichannelMessages = pgTable(
  'omnichannel_messages',
  {
    id: serial('id').primaryKey(),
    tenantId: integer('tenant_id')
      .references(() => tenants.id, { onDelete: 'cascade' })
      .notNull(),
    conversationId: integer('conversation_id')
      .references(() => omnichannelConversations.id, { onDelete: 'cascade' })
      .notNull(),
    externalMsgId: text('external_msg_id').notNull().default(''),
    senderType: text('sender_type').notNull().default('customer'), // customer | ai | agent | system
    senderName: text('sender_name').notNull().default(''),
    body: text('body').notNull(),
    metadataJson: jsonb('metadata_json').$type<Record<string, unknown>>().default({}).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('omni_msg_tenant_conv_idx').on(t.tenantId, t.conversationId)],
);

// 21. tenant_chatbots
export const tenantChatbots = pgTable(
  'tenant_chatbots',
  {
    id: serial('id').primaryKey(),
    tenantId: integer('tenant_id')
      .references(() => tenants.id, { onDelete: 'cascade' })
      .notNull(),
    botKey: text('bot_key').notNull().unique(),
    name: text('name').notNull(),
    welcomeMessage: text('welcome_message').notNull().default('আসসালামু আলাইকুম! কীভাবে সাহায্য করতে পারি?'),
    themeColorHex: text('theme_color_hex').notNull().default('#8e1b31'),
    logoUrl: text('logo_url').notNull().default(''),
    position: text('position').notNull().default('bottom-right'),
    allowedDomains: jsonb('allowed_domains').$type<string[]>().default([]).notNull(),
    knowledgeScope: text('knowledge_scope').notNull().default('all'), // all | faq | product
    systemPromptOverride: text('system_prompt_override').notNull().default(''),
    active: boolean('active').notNull().default(true),
    totalSessions: integer('total_sessions').notNull().default(0),
    totalMessages: integer('total_messages').notNull().default(0),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [index('tenant_chatbots_tenant_idx').on(t.tenantId)],
);

export const chatbotMessages = pgTable(
  'chatbot_messages',
  {
    id: serial('id').primaryKey(),
    tenantId: integer('tenant_id')
      .references(() => tenants.id, { onDelete: 'cascade' })
      .notNull(),
    chatbotId: integer('chatbot_id')
      .references(() => tenantChatbots.id, { onDelete: 'cascade' })
      .notNull(),
    sessionKey: text('session_key').notNull(),
    role: text('role').notNull(), // user | bot
    message: text('message').notNull(),
    originDomain: text('origin_domain').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('chatbot_messages_tenant_idx').on(t.tenantId, t.chatbotId)],
);

// 22. tenant_automations
export const tenantAutomations = pgTable(
  'tenant_automations',
  {
    id: serial('id').primaryKey(),
    tenantId: integer('tenant_id')
      .references(() => tenants.id, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(),
    triggerType: text('trigger_type').notNull(),
    // new_message | new_customer | order_created | payment_reminder | unanswered_message | customer_followup | scheduled_report | custom_webhook
    actionType: text('action_type').notNull(),
    // send_ai_reply | create_lead | create_reminder | assign_employee | send_notification | update_order_status | generate_report | send_whatsapp_template
    conditionsJson: jsonb('conditions_json').$type<Record<string, unknown>>().default({}).notNull(),
    actionConfigJson: jsonb('action_config_json').$type<Record<string, unknown>>().default({}).notNull(),
    enabled: boolean('enabled').notNull().default(true),
    runCount: integer('run_count').notNull().default(0),
    lastRunAt: timestamp('last_run_at'),
    createdByUid: text('created_by_uid').notNull().default('system'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [index('tenant_automations_tenant_idx').on(t.tenantId)],
);

export const automationRuns = pgTable(
  'automation_runs',
  {
    id: serial('id').primaryKey(),
    tenantId: integer('tenant_id')
      .references(() => tenants.id, { onDelete: 'cascade' })
      .notNull(),
    automationId: integer('automation_id')
      .references(() => tenantAutomations.id, { onDelete: 'cascade' })
      .notNull(),
    dedupeKey: text('dedupe_key').notNull().unique(),
    triggerType: text('trigger_type').notNull(),
    depth: integer('depth').notNull().default(0),
    status: text('status').notNull().default('completed'), // completed | skipped_loop | skipped_duplicate | failed
    resultSummary: text('result_summary').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('automation_runs_tenant_idx').on(t.tenantId)],
);

// 23. tenant_reminders
export const tenantReminders = pgTable(
  'tenant_reminders',
  {
    id: serial('id').primaryKey(),
    tenantId: integer('tenant_id')
      .references(() => tenants.id, { onDelete: 'cascade' })
      .notNull(),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    reminderType: text('reminder_type').notNull().default('follow_up'), // follow_up | payment | renewal | report | task
    assignedToUid: text('assigned_to_uid').notNull().default(''),
    customerRef: text('customer_ref').notNull().default(''),
    dueAt: timestamp('due_at').notNull(),
    status: text('status').notNull().default('pending'), // pending | completed | snoozed
    createdByUid: text('created_by_uid').notNull().default('system'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [index('tenant_reminders_tenant_idx').on(t.tenantId)],
);

// Tenant CRM Leads (used by Omnichannel & Automation actions)
export const tenantLeads = pgTable(
  'tenant_leads',
  {
    id: serial('id').primaryKey(),
    tenantId: integer('tenant_id')
      .references(() => tenants.id, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(),
    phone: text('phone').notNull().default(''),
    email: text('email').notNull().default(''),
    sourceChannel: text('source_channel').notNull().default('web_chat'),
    interestNote: text('interest_note').notNull().default(''),
    status: text('status').notNull().default('new'), // new | contacted | qualified | converted | lost
    assignedToUid: text('assigned_to_uid').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('tenant_leads_tenant_idx').on(t.tenantId)],
);

// 24. reseller_accounts
export const resellerAccounts = pgTable('reseller_accounts', {
  id: serial('id').primaryKey(),
  resellerCode: text('reseller_code').notNull().unique(),
  ownerUid: text('owner_uid').notNull(),
  agencyName: text('agency_name').notNull(),
  contactEmail: text('contact_email').notNull(),
  contactPhone: text('contact_phone').notNull().default(''),
  commissionRatePercent: numeric('commission_rate_percent', { precision: 5, scale: 2 })
    .notNull()
    .default('15.00'),
  whiteLabelBrand: text('white_label_brand').notNull().default(''),
  status: text('status').notNull().default('active'), // active | pending | suspended
  totalSalesBdt: numeric('total_sales_bdt', { precision: 12, scale: 2 }).notNull().default('0'),
  totalCommissionBdt: numeric('total_commission_bdt', { precision: 12, scale: 2 }).notNull().default('0'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 25. reseller_tenants
export const resellerTenants = pgTable(
  'reseller_tenants',
  {
    id: serial('id').primaryKey(),
    resellerId: integer('reseller_id')
      .references(() => resellerAccounts.id, { onDelete: 'cascade' })
      .notNull(),
    tenantId: integer('tenant_id')
      .references(() => tenants.id, { onDelete: 'cascade' })
      .notNull()
      .unique(),
    assignedAt: timestamp('assigned_at').defaultNow().notNull(),
  },
  (t) => [index('reseller_tenants_reseller_idx').on(t.resellerId)],
);

// 26. reseller_commissions
export const resellerCommissions = pgTable(
  'reseller_commissions',
  {
    id: serial('id').primaryKey(),
    resellerId: integer('reseller_id')
      .references(() => resellerAccounts.id, { onDelete: 'cascade' })
      .notNull(),
    tenantId: integer('tenant_id')
      .references(() => tenants.id, { onDelete: 'cascade' })
      .notNull(),
    invoiceId: integer('invoice_id').references(() => subscriptionInvoices.id, { onDelete: 'set null' }),
    saleAmount: numeric('sale_amount', { precision: 12, scale: 2 }).notNull(),
    commissionRatePercent: numeric('commission_rate_percent', { precision: 5, scale: 2 }).notNull(),
    commissionAmount: numeric('commission_amount', { precision: 12, scale: 2 }).notNull(),
    status: text('status').notNull().default('pending'), // pending | approved | paid
    paidAt: timestamp('paid_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('reseller_commissions_reseller_idx').on(t.resellerId)],
);

// 27. platform_audit_logs
export const platformAuditLogs = pgTable(
  'platform_audit_logs',
  {
    id: serial('id').primaryKey(),
    actorUid: text('actor_uid').notNull(),
    actorEmail: text('actor_email').notNull().default(''),
    actorRole: text('actor_role').notNull().default('user'),
    tenantId: integer('tenant_id').references(() => tenants.id, { onDelete: 'set null' }),
    eventType: text('event_type').notNull(),
    resourceType: text('resource_type').notNull().default(''),
    resourceId: text('resource_id').notNull().default(''),
    summary: text('summary').notNull(),
    metadataJson: jsonb('metadata_json').$type<Record<string, unknown>>().default({}).notNull(),
    ipAddress: text('ip_address').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [
    index('platform_audit_tenant_idx').on(t.tenantId),
    index('platform_audit_created_idx').on(t.createdAt),
  ],
);
