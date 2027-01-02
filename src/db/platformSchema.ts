import {
  boolean,
  integer,
  jsonb,
  pgTable,
  real,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

// 1. Central Media Library (5 categories: product_images, service_images, doctor_profiles, marketing_banners, other_media)
export const mediaAssets = pgTable('media_assets', {
  id: serial('id').primaryKey(),
  tenantId: integer('tenant_id').notNull().default(1),
  category: text('category').notNull().default('product_images'),
  originalName: text('original_name').notNull(),
  filename: text('filename').notNull().unique(),
  url: text('url').notNull(),
  thumbnailUrl: text('thumbnail_url').notNull().default(''),
  mimeType: text('mime_type').notNull(),
  sizeBytes: integer('size_bytes').notNull().default(0),
  altText: text('alt_text').notNull().default(''),
  sourceType: text('source_type').notNull().default('upload'), // upload | external_url
  uploadedByUid: text('uploaded_by_uid').notNull().default('system'),
  productId: integer('product_id'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 2. Six Separate Immutable Financial Ledgers:
// company_payment | platform_master | customer_wallet | referral_commission | withdrawal_payout | refund_adjustment
export const financialLedgers = pgTable('financial_ledgers', {
  id: serial('id').primaryKey(),
  tenantId: integer('tenant_id').notNull().default(1),
  ledgerType: text('ledger_type').notNull(),
  entryRef: text('entry_ref').notNull().unique(), // idempotency / dedupe key
  userUid: text('user_uid').notNull().default('platform'),
  direction: text('direction').notNull(), // credit | debit
  amount: integer('amount').notNull(), // always positive BDT integer
  previousBalance: integer('previous_balance').notNull().default(0),
  newBalance: integer('new_balance').notNull().default(0),
  orderId: integer('order_id'),
  paymentGatewayRef: text('payment_gateway_ref').notNull().default(''),
  reversalOfId: integer('reversal_of_id'),
  reason: text('reason').notNull().default(''),
  adminUid: text('admin_uid').notNull().default('system'),
  status: text('status').notNull().default('verified'), // verified | reversed | pending
  metaJson: jsonb('meta_json').$type<Record<string, unknown>>().default({}).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 3. Unique Non-Editable Referral IDs & Commission Balances
export const referralProfiles = pgTable('referral_profiles', {
  id: serial('id').primaryKey(),
  tenantId: integer('tenant_id').notNull().default(1),
  userUid: text('user_uid').notNull().unique(),
  referralCode: text('referral_code').notNull().unique(), // immutable system-generated ID
  referredByCode: text('referred_by_code').notNull().default(''),
  totalEarned: integer('total_earned').notNull().default(0),
  pendingCommission: integer('pending_commission').notNull().default(0),
  availableCommission: integer('available_commission').notNull().default(0),
  lockedCommission: integer('locked_commission').notNull().default(0),
  withdrawnCommission: integer('withdrawn_commission').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const referralRules = pgTable('referral_rules', {
  id: serial('id').primaryKey(),
  ruleKey: text('rule_key').notNull().unique(),
  commissionPercent: integer('commission_percent').notNull().default(5),
  minOrderAmount: integer('min_order_amount').notNull().default(100),
  lockDays: integer('lock_days').notNull().default(7),
  maxCommissionPerOrder: integer('max_commission_per_order').notNull().default(5000),
  active: boolean('active').notNull().default(true),
  allowSelfReferral: boolean('allow_self_referral').notNull().default(false),
  updatedByUid: text('updated_by_uid').notNull().default('system'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 4. Withdrawal & Payout Requests (bKash, Nagad, Bank)
export const withdrawalRequests = pgTable('withdrawal_requests', {
  id: serial('id').primaryKey(),
  tenantId: integer('tenant_id').notNull().default(1),
  requestCode: text('request_code').notNull().unique(),
  userUid: text('user_uid').notNull(),
  userName: text('user_name').notNull().default('Customer'),
  sourceType: text('source_type').notNull().default('wallet'), // wallet | referral_commission
  method: text('method').notNull(), // bkash | nagad | bank
  accountNumber: text('account_number').notNull(),
  accountName: text('account_name').notNull().default(''),
  bankDetails: text('bank_details').notNull().default(''),
  amount: integer('amount').notNull(),
  fee: integer('fee').notNull().default(0),
  netAmount: integer('net_amount').notNull(),
  // requested -> under_review -> approved -> processing -> paid | rejected
  status: text('status').notNull().default('requested'),
  payoutReference: text('payout_reference').notNull().default(''), // mandatory TrxID when marked paid
  processingTarget: text('processing_target').notNull().default('24–72 hours'),
  reviewedByUid: text('reviewed_by_uid').notNull().default(''),
  reviewNote: text('review_note').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 5. Global Feature Control Center
export const featureFlags = pgTable('feature_flags', {
  id: serial('id').primaryKey(),
  featureKey: text('feature_key').notNull().unique(),
  label: text('label').notNull(),
  labelBn: text('label_bn').notNull(),
  category: text('category').notNull().default('core'),
  enabled: boolean('enabled').notNull().default(true),
  maintenanceMode: boolean('maintenance_mode').notNull().default(false),
  allowedRoles: jsonb('allowed_roles').$type<string[]>().default(['customer', 'vendor', 'dealer', 'admin']).notNull(),
  scheduledStartAt: timestamp('scheduled_start_at'),
  scheduledEndAt: timestamp('scheduled_end_at'),
  description: text('description').notNull().default(''),
  updatedByUid: text('updated_by_uid').notNull().default('system'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 6. Product & Service Sliders + RTL Notification Ticker
export const contentSliders = pgTable('content_sliders', {
  id: serial('id').primaryKey(),
  tenantId: integer('tenant_id').notNull().default(1),
  sliderType: text('slider_type').notNull().default('hero_product'), // hero_product | service | notification_ticker
  title: text('title').notNull(),
  subtitle: text('subtitle').notNull().default(''),
  badgeText: text('badge_text').notNull().default(''),
  imageUrl: text('image_url').notNull().default(''),
  linkType: text('link_type').notNull().default('product'), // product | service | url | health | doctors
  linkTarget: text('link_target').notNull().default(''),
  durationMs: integer('duration_ms').notNull().default(5000),
  sortOrder: integer('sort_order').notNull().default(0),
  isNewPriority: boolean('is_new_priority').notNull().default(false),
  active: boolean('active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 7. Doctor Specialties (18 Editable Categories) & Doctor Directory (Zero Fabricated Doctors)
export const doctorSpecialties = pgTable('doctor_specialties', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  nameEn: text('name_en').notNull(),
  nameBn: text('name_bn').notNull(),
  description: text('description').notNull().default(''),
  sortOrder: integer('sort_order').notNull().default(0),
  active: boolean('active').notNull().default(true),
});

export const doctors = pgTable('doctors', {
  id: serial('id').primaryKey(),
  tenantId: integer('tenant_id').notNull().default(1),
  specialtyId: integer('specialty_id').references(() => doctorSpecialties.id, { onDelete: 'set null' }),
  fullName: text('full_name').notNull(),
  photoUrl: text('photo_url').notNull().default(''),
  specialtyName: text('specialty_name').notNull(),
  qualification: text('qualification').notNull().default(''),
  registrationNumber: text('registration_number').notNull().default(''),
  verificationStatus: text('verification_status').notNull().default('unverified'), // unverified | pending | verified
  experienceYears: integer('experience_years').notNull().default(0),
  chamberAddress: text('chamber_address').notNull().default(''),
  consultationType: text('consultation_type').notNull().default('Chamber & Online'), // Chamber | Online | Chamber & Online
  appointmentLink: text('appointment_link').notNull().default(''),
  contactPhone: text('contact_phone').notNull().default(''),
  bio: text('bio').notNull().default(''),
  status: text('status').notNull().default('draft'), // draft | published | hidden | archived
  verifiedByUid: text('verified_by_uid').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 8. Health Information Library (10 Categories, 200 Conditions) & 12 Lifestyle Articles
export const healthCategories = pgTable('health_categories', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  nameEn: text('name_en').notNull(),
  nameBn: text('name_bn').notNull(),
  description: text('description').notNull().default(''),
  sortOrder: integer('sort_order').notNull().default(0),
  active: boolean('active').notNull().default(true),
});

export const healthConditions = pgTable('health_conditions', {
  id: serial('id').primaryKey(),
  categoryId: integer('category_id')
    .references(() => healthCategories.id, { onDelete: 'cascade' })
    .notNull(),
  code: text('code').notNull().unique(),
  nameEn: text('name_en').notNull(),
  nameBn: text('name_bn').notNull(),
  overview: text('overview').notNull().default(''),
  commonSymptoms: text('common_symptoms').notNull().default(''),
  riskFactors: text('risk_factors').notNull().default(''),
  prevention: text('prevention').notNull().default(''),
  whenToSeekCare: text('when_to_seek_care').notNull().default(''),
  referencesText: text('references_text').notNull().default(''),
  medicalReviewer: text('medical_reviewer').notNull().default('Pending qualified reviewer'),
  reviewDate: text('review_date').notNull().default(''),
  publicationStatus: text('publication_status').notNull().default('educational_reference'), // draft | educational_reference | medically_reviewed | hidden
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const lifestyleArticles = pgTable('lifestyle_articles', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  titleEn: text('title_en').notNull(),
  titleBn: text('title_bn').notNull(),
  summary: text('summary').notNull().default(''),
  keyGuidance: text('key_guidance').notNull().default(''),
  dailyTips: jsonb('daily_tips').$type<string[]>().default([]).notNull(),
  warningNotes: text('warning_notes').notNull().default(''),
  medicalReviewer: text('medical_reviewer').notNull().default('Pending qualified reviewer'),
  sortOrder: integer('sort_order').notNull().default(0),
  published: boolean('published').notNull().default(true),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 9. Branding Control with Version History, Live Preview & Rollback
export const brandingVersions = pgTable(
  'branding_versions',
  {
    id: serial('id').primaryKey(),
    tenantId: integer('tenant_id').notNull().default(1),
    versionNumber: integer('version_number').notNull(),
    configJson: jsonb('config_json').$type<Record<string, unknown>>().notNull(),
    published: boolean('published').notNull().default(false),
    changeNote: text('change_note').notNull().default(''),
    createdByUid: text('created_by_uid').notNull().default('system'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('branding_versions_tenant_ver_idx').on(table.tenantId, table.versionNumber)],
);

// 10. Separate Admin Portal Security & MFA Readiness Settings
export const adminSecuritySettings = pgTable('admin_security_settings', {
  id: serial('id').primaryKey(),
  configKey: text('config_key').notNull().unique(),
  adminSubdomain: text('admin_subdomain').notNull().default('admin.prachin360.local'),
  portalPath: text('portal_path').notNull().default('/super-admin'),
  mfaEnabled: boolean('mfa_enabled').notNull().default(false),
  totpSecretEncrypted: text('totp_secret_encrypted').notNull().default(''),
  recoveryCodesHash: jsonb('recovery_codes_hash').$type<string[]>().default([]).notNull(),
  processingTargetText: text('processing_target_text').notNull().default('24–72 hours'),
  maintenanceBanner: text('maintenance_banner').notNull().default(''),
  walletIconVisible: boolean('wallet_icon_visible').notNull().default(true),
  allowMultiRoleGlobal: boolean('allow_multi_role_global').notNull().default(false),
  restrictPublicContactSearch: boolean('restrict_public_contact_search').notNull().default(false),
  globalEditMode: boolean('global_edit_mode').notNull().default(false),
  pointConversionRateBdt: real('point_conversion_rate_bdt').notNull().default(1),
  updatedByUid: text('updated_by_uid').notNull().default('system'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 11. Product Landing Pages & Commission Management System + Analytics
export const landingPages = pgTable('landing_pages', {
  id: serial('id').primaryKey(),
  tenantId: integer('tenant_id').notNull().default(1),
  vendorId: integer('vendor_id'),
  vendorSlug: text('vendor_slug').notNull().default(''),
  routeType: text('route_type').notNull().default('product'), // product | offer | vendor
  templateKey: text('template_key').notNull().default('single_product_cod'), // single_product_cod | combo_offer | vendor_campaign | health_supplement | service_promotion | seasonal_discount
  status: text('status').notNull().default('published'), // draft | pending_approval | published | suspended
  slug: text('slug').notNull().unique(),
  title: text('title').notNull(),
  subtitle: text('subtitle').notNull().default(''),
  metaTitle: text('meta_title').notNull().default(''),
  metaDescription: text('meta_description').notNull().default(''),
  seoImageUrl: text('seo_image_url').notNull().default(''),
  bannerImageUrl: text('banner_image_url').notNull().default(''),
  themeTone: text('theme_tone').notNull().default('clean'), // clean | bold | soft
  productIds: jsonb('product_ids').$type<number[]>().default([]).notNull(), // 1 to 7 products
  commissionPercent: integer('commission_percent').notNull().default(15), // 10% to 70% max
  whatsappNumber: text('whatsapp_number').notNull().default(''),
  hotline: text('hotline').notNull().default(''),
  youtubeUrl: text('youtube_url').notNull().default(''),
  extraImages: jsonb('extra_images').$type<string[]>().default([]).notNull(),
  publishedToWeb: boolean('published_to_web').notNull().default(true),
  publishedToApp: boolean('published_to_app').notNull().default(true),
  publishedToSlider: boolean('published_to_slider').notNull().default(false),
  speakerEnabled: boolean('speaker_enabled').notNull().default(true),
  pixelId: text('pixel_id').notNull().default(''),
  analyticsConsentRequired: boolean('analytics_consent_required').notNull().default(true),
  deliveryInsideDhaka: integer('delivery_inside_dhaka').notNull().default(60),
  deliveryOutsideDhaka: integer('delivery_outside_dhaka').notNull().default(120),
  freeDeliveryMinAmount: integer('free_delivery_min_amount').notNull().default(0),
  offerEndsAt: text('offer_ends_at').notNull().default(''),
  guaranteeText: text('guarantee_text').notNull().default('৭ দিনের রিটার্ন ও মান যাচাই সুবিধা'),
  variantsJson: jsonb('variants_json').$type<string[]>().default([]).notNull(),
  sectionsJson: jsonb('sections_json')
    .$type<
      Array<{
        id: string;
        key: string;
        title: string;
        enabled: boolean;
        order: number;
        content: string;
        bgTone?: string;
        spacing?: 'compact' | 'normal' | 'spacious';
        items?: string[];
        ctaText?: string;
      }>
    >()
    .default([])
    .notNull(),
  reviewsJson: jsonb('reviews_json')
    .$type<Array<{ name: string; location: string; rating: number; comment: string; verified?: boolean }>>()
    .default([])
    .notNull(),
  faqs: jsonb('faqs').$type<Array<{ q: string; a: string }>>().default([]).notNull(),
  authorUid: text('author_uid').notNull().default('system'),
  deletedAt: timestamp('deleted_at'),
  deletedByUid: text('deleted_by_uid').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const landingPageEvents = pgTable('landing_page_events', {
  id: serial('id').primaryKey(),
  landingPageId: integer('landing_page_id')
    .references(() => landingPages.id, { onDelete: 'cascade' })
    .notNull(),
  visitorHash: text('visitor_hash').notNull(),
  eventType: text('event_type').notNull().default('view'), // view | product_view | add_to_cart | order
  deviceType: text('device_type').notNull().default('desktop'), // desktop | tablet | mobile
  campaignSource: text('campaign_source').notNull().default('direct'),
  orderCode: text('order_code').notNull().default(''),
  orderAmount: integer('order_amount').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 12. Dynamic AI Training Hub & Strict Medical Guardrails
export const aiTrainingConfigs = pgTable('ai_training_configs', {
  id: serial('id').primaryKey(),
  tenantId: integer('tenant_id').notNull().default(1),
  categoryName: text('category_name').notNull(), // e.g. Organic Supplements, Electrical, Real Estate
  trainingNotes: text('training_notes').notNull().default(''),
  faqs: jsonb('faqs').$type<Array<{ q: string; a: string }>>().default([]).notNull(),
  tone: text('tone').notNull().default('professional'), // professional | friendly | concise
  strictMedicalGuardrail: boolean('strict_medical_guardrail').notNull().default(true), // No medicine prescription, organic supplements only
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 13. 7-Day Entrepreneur & Dealer Training Courses
export const dealerCourses = pgTable('dealer_courses', {
  id: serial('id').primaryKey(),
  dayNumber: integer('day_number').notNull(), // 1 to 7
  titleBn: text('title_bn').notNull(),
  titleEn: text('title_en').notNull(),
  videoUrl: text('video_url').notNull().default(''),
  content: text('content').notNull().default(''),
  quiz: jsonb('quiz').$type<Array<{ question: string; options: string[]; answerIdx: number }>>().default([]).notNull(),
  published: boolean('published').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 14. Dealer Progress & Certificate Tracking
export const dealerProgress = pgTable('dealer_progress', {
  id: serial('id').primaryKey(),
  userUid: text('user_uid').notNull(),
  courseId: integer('course_id').references(() => dealerCourses.id, { onDelete: 'cascade' }).notNull(),
  completed: boolean('completed').notNull().default(false),
  quizScore: integer('quiz_score').notNull().default(0),
  completedAt: timestamp('completed_at').defaultNow(),
});

// 15. Smart Appointment Booking & Consultation Flow
export const appointments = pgTable('appointments', {
  id: serial('id').primaryKey(),
  tenantId: integer('tenant_id').notNull().default(1),
  userUid: text('user_uid').notNull().default('guest'),
  customerName: text('customer_name').notNull(),
  customerPhone: text('customer_phone').notNull(),
  customerAge: text('customer_age').notNull().default(''),
  customerWeight: text('customer_weight').notNull().default(''),
  issueNote: text('issue_note').notNull().default(''),
  reportsNote: text('reports_note').notNull().default(''),
  slotTime: text('slot_time').notNull(), // e.g. "2026-12-28 15:30"
  consultationType: text('consultation_type').notNull().default('chamber'), // chamber | online
  doctorId: integer('doctor_id').notNull().default(1),
  status: text('status').notNull().default('booked'), // booked | confirmed | completed | cancelled
  supplementPlan: text('supplement_plan').notNull().default(''),
  orderConverted: boolean('order_converted').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 16. Verified Doctor Profiles & Ready Prescriptions
export const doctorProfiles = pgTable('doctor_profiles', {
  id: serial('id').primaryKey(),
  fullName: text('full_name').notNull(),
  specialty: text('specialty').notNull(),
  chamberAddress: text('chamber_address').notNull(),
  contactPhone: text('contact_phone').notNull(),
  readyTemplates: jsonb('ready_templates').$type<Array<{ title: string; templateText: string }>>().default([]).notNull(),
  active: boolean('active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 17. AI Chat Audit Logs
export const aiChatAuditLogs = pgTable('ai_chat_audit_logs', {
  id: serial('id').primaryKey(),
  conversationId: text('conversation_id').notNull(),
  customerId: integer('customer_id'),
  tenantId: integer('tenant_id').notNull().default(1),
  senderType: text('sender_type').notNull(), // customer | ai_assistant | human_agent | system
  assistantName: text('assistant_name').notNull().default('প্রাচীন এআই সহকারী'),
  styleTag: text('style_tag').notNull().default('HUMAN_STYLE_BN'),
  language: text('language').notNull().default('bn-BD'),
  speechRate: real('speech_rate').notNull().default(0.82),
  voiceProvider: text('voice_provider').notNull().default('web_speech_bn_bd'),
  introDelivered: boolean('intro_delivered').notNull().default(false),
  messageStatus: text('message_status').notNull().default('delivered'),
  humanAgentId: integer('human_agent_id'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 18. Super Admin Multi-Provider API Key Vault
export const aiProviderKeys = pgTable('ai_provider_keys', {
  id: serial('id').primaryKey(),
  tenantId: integer('tenant_id').notNull().default(1),
  provider: text('provider').notNull(), // gemini | openai | openrouter | custom
  label: text('label').notNull(),
  modelName: text('model_name').notNull(),
  encryptedApiKey: text('encrypted_api_key').notNull(),
  keyHint: text('key_hint'), // Last 4 chars
  isFreeTier: boolean('is_free_tier').notNull().default(true),
  isActive: boolean('is_active').notNull().default(false),
  priority: integer('priority').notNull().default(1),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 19. AI Knowledge Base / Training Data
export const aiKnowledgeBases = pgTable('ai_knowledge_bases', {
  id: serial('id').primaryKey(),
  tenantId: integer('tenant_id').notNull().default(1),
  title: text('title').notNull(),
  category: text('category').notNull().default('general'), // supplement | chamber | policy | faq
  sourceType: text('source_type').notNull().default('text'), // text | doc_ref | note
  content: text('content').notNull(),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 20. Work Attendance & Verified Point Earning / Daily Distribution Control
export const workAttendanceLogs = pgTable('work_attendance_logs', {
  id: serial('id').primaryKey(),
  tenantId: integer('tenant_id').notNull().default(1),
  userUid: text('user_uid').notNull(),
  workDate: text('work_date').notNull(), // YYYY-MM-DD
  checkInAt: timestamp('check_in_at'),
  checkOutAt: timestamp('check_out_at'),
  breakStartedAt: timestamp('break_started_at'),
  breakMinutes: integer('break_minutes').notNull().default(0),
  actualMinutes: integer('actual_minutes').notNull().default(0),
  dailyActivityNote: text('daily_activity_note').notNull().default(''),
  status: text('status').notNull().default('checked_in'), // checked_in | on_break | submitted | supervisor_verified | approved | rejected
  supervisorUid: text('supervisor_uid').notNull().default(''),
  supervisorNote: text('supervisor_note').notNull().default(''),
  approvedByUid: text('approved_by_uid').notNull().default(''),
  requestedPoints: integer('requested_points').notNull().default(0),
  grantedPoints: integer('granted_points').notNull().default(0),
  txId: text('tx_id').notNull().default(''), // TX-... point ledger reference
  sourceType: text('source_type').notNull().default('attendance'), // attendance | manual_distribution
  reason: text('reason').notNull().default(''),
  metaJson: jsonb('meta_json').$type<Record<string, unknown>>().default({}).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 21. Role Upgrade & Unlimited Ownership Applications (Preserves original User ID, KYC, Points & History)
export const roleUpgradeApplications = pgTable('role_upgrade_applications', {
  id: serial('id').primaryKey(),
  tenantId: integer('tenant_id').notNull().default(1),
  applicationCode: text('application_code').notNull().unique(),
  userUid: text('user_uid').notNull(),
  currentRole: text('current_role').notNull().default('customer'),
  currentTier: text('current_tier').notNull().default('customer'),
  requestedRole: text('requested_role').notNull(),
  requestedTier: text('requested_tier').notNull(),
  targetGeoJson: jsonb('target_geo_json')
    .$type<{
      division?: string;
      depotCode?: string;
      district?: string;
      thana?: string;
      union?: string;
      ward?: string;
      village?: string;
      supervisorUid?: string;
      dealerUid?: string;
    }>()
    .default({})
    .notNull(),
  justification: text('justification').notNull().default(''),
  supportingDocsJson: jsonb('supporting_docs_json').$type<string[]>().default([]).notNull(),
  isOwnershipRequest: boolean('is_ownership_request').notNull().default(false),
  status: text('status').notNull().default('pending'), // pending | under_review | approved | rejected
  reviewedByUid: text('reviewed_by_uid').notNull().default(''),
  reviewNote: text('review_note').notNull().default(''),
  appliedAt: timestamp('applied_at').defaultNow().notNull(),
  decidedAt: timestamp('decided_at'),
});

// 22. Confidential Employee Compensation & Payroll Schedule (Restricted strictly to Super Admin & Finance Authority)
export const employeeCompensations = pgTable('employee_compensations', {
  id: serial('id').primaryKey(),
  tenantId: integer('tenant_id').notNull().default(1),
  userUid: text('user_uid').notNull().unique(),
  designation: text('designation').notNull().default('Staff'),
  department: text('department').notNull().default('Operations'),
  salaryMonthlyBdt: integer('salary_monthly_bdt').notNull().default(0),
  commissionRuleNote: text('commission_rule_note').notNull().default(''),
  payrollCycle: text('payroll_cycle').notNull().default('monthly'), // monthly | biweekly | weekly
  payoutMethod: text('payout_method').notNull().default('bank'), // bank | bkash | nagad
  bankOrMfsAccount: text('bank_or_mfs_account').notNull().default(''),
  financeNotes: text('finance_notes').notNull().default(''),
  status: text('status').notNull().default('active'), // active | paused
  createdByUid: text('created_by_uid').notNull().default('system'),
  updatedByUid: text('updated_by_uid').notNull().default('system'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 23. Universal Dynamic Content Registry (Text, Labels, FAQ, Terms, Privacy, Alerts, Contact, Splash/Login Copy)
export const dynamicContentItems = pgTable('dynamic_content_items', {
  id: serial('id').primaryKey(),
  tenantId: integer('tenant_id').notNull().default(1),
  contentKey: text('content_key').notNull().unique(),
  category: text('category').notNull().default('general'),
  label: text('label').notNull(),
  locale: text('locale').notNull().default('bn'),
  valueText: text('value_text').notNull().default(''),
  valueType: text('value_type').notNull().default('text'),
  editable: boolean('editable').notNull().default(true),
  updatedByUid: text('updated_by_uid').notNull().default('system'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 24. Dynamic Content Version History (Save, Preview, Audit, Restore Previous Version)
export const dynamicContentVersions = pgTable(
  'dynamic_content_versions',
  {
    id: serial('id').primaryKey(),
    itemId: integer('item_id')
      .references(() => dynamicContentItems.id, { onDelete: 'cascade' })
      .notNull(),
    contentKey: text('content_key').notNull(),
    versionNumber: integer('version_number').notNull(),
    valueText: text('value_text').notNull(),
    changeNote: text('change_note').notNull().default(''),
    createdByUid: text('created_by_uid').notNull().default('system'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('dynamic_content_ver_item_num_idx').on(table.itemId, table.versionNumber)],
);

// 25. Individual Organizational Units (Excludes Customer; 9 operational hierarchy tiers)
export const orgUnits = pgTable('org_units', {
  id: serial('id').primaryKey(),
  tenantId: integer('tenant_id').notNull().default(1),
  unitCode: text('unit_code').notNull().unique(),
  unitName: text('unit_name').notNull(),
  unitType: text('unit_type').notNull(),
  parentUnitId: integer('parent_unit_id'),
  division: text('division').notNull().default(''),
  depotCode: text('depot_code').notNull().default(''),
  district: text('district').notNull().default(''),
  thana: text('thana').notNull().default(''),
  village: text('village').notNull().default(''),
  status: text('status').notNull().default('active'),
  createdByUid: text('created_by_uid').notNull().default('system'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 26. Multiple Unit Admins / Assistant Admins per Organizational Unit
export const orgUnitAdmins = pgTable(
  'org_unit_admins',
  {
    id: serial('id').primaryKey(),
    tenantId: integer('tenant_id').notNull().default(1),
    orgUnitId: integer('org_unit_id')
      .references(() => orgUnits.id, { onDelete: 'cascade' })
      .notNull(),
    userUid: text('user_uid').notNull(),
    adminRole: text('admin_role').notNull().default('admin'),
    assignedByUid: text('assigned_by_uid').notNull().default('system'),
    status: text('status').notNull().default('active'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('org_unit_admins_unit_user_idx').on(table.orgUnitId, table.userUid)],
);

// 27. Dedicated 1:1 Individual AI Agent per Unit & Unit Admin (Strictly Isolated, Advisory Only)
export const orgUnitAiAgents = pgTable(
  'org_unit_ai_agents',
  {
    id: serial('id').primaryKey(),
    tenantId: integer('tenant_id').notNull().default(1),
    orgUnitId: integer('org_unit_id')
      .references(() => orgUnits.id, { onDelete: 'cascade' })
      .notNull(),
    adminUid: text('admin_uid').notNull(),
    agentCode: text('agent_code').notNull().unique(),
    agentName: text('agent_name').notNull(),
    modelName: text('model_name').notNull().default('gemini-helium'),
    instructions: text('instructions').notNull().default(''),
    status: text('status').notNull().default('active'),
    lastReportText: text('last_report_text').notNull().default(''),
    lastMetricsJson: jsonb('last_metrics_json').$type<Record<string, unknown>>().default({}).notNull(),
    lastAnalyzedAt: timestamp('last_analyzed_at'),
    createdByUid: text('created_by_uid').notNull().default('system'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('org_unit_ai_agents_unit_admin_idx').on(table.orgUnitId, table.adminUid)],
);

// 28. Account Recovery Requests (Duplicate NID/Email Protection Without Duplicate Accounts)
export const accountRecoveryRequests = pgTable('account_recovery_requests', {
  id: serial('id').primaryKey(),
  tenantId: integer('tenant_id').notNull().default(1),
  recoveryCode: text('recovery_code').notNull().unique(),
  matchedUserUid: text('matched_user_uid').notNull().default(''),
  matchedCompanyUserId: text('matched_company_user_id').notNull().default(''),
  requestedEmail: text('requested_email').notNull().default(''),
  requestedPhone: text('requested_phone').notNull().default(''),
  nidHash: text('nid_hash').notNull().default(''),
  reason: text('reason').notNull().default(''),
  status: text('status').notNull().default('pending'),
  reviewedByUid: text('reviewed_by_uid').notNull().default(''),
  reviewNote: text('review_note').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  decidedAt: timestamp('decided_at'),
});

// 29. Super Admin Virtual Bank & Treasury Vault (200 Million Points Initial Reserve)
export const companyTreasuryAccounts = pgTable('company_treasury_accounts', {
  id: serial('id').primaryKey(),
  tenantId: integer('tenant_id').notNull().default(1),
  accountName: text('account_name').notNull().default('Company Central Treasury Vault'),
  balancePoints: integer('balance_points').notNull().default(200000000), // 20 Crore initial
  pinHash: text('pin_hash').notNull().default(''), // scrypt / bcrypt for treasury pin
  status: text('status').notNull().default('active'), // active | locked
  updatedByUid: text('updated_by_uid').notNull().default('system'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 30. Biometric / WebAuthn & Fixed ID Recovery Credentials
export const biometricCredentials = pgTable('biometric_credentials', {
  id: serial('id').primaryKey(),
  tenantId: integer('tenant_id').notNull().default(1),
  userUid: text('user_uid').notNull(),
  companyUserId: text('company_user_id').notNull(),
  credentialId: text('credential_id').notNull().unique(),
  publicKey: text('public_key').notNull(),
  counter: integer('counter').notNull().default(0),
  deviceType: text('device_type').notNull().default('platform_authenticator'), // fingerprint | face | hardware_key
  status: text('status').notNull().default('active'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  lastUsedAt: timestamp('last_used_at'),
});

// 31. Smart Family Cards & Super Shop Readiness Registry
export const smartFamilyCards = pgTable('smart_family_cards', {
  id: serial('id').primaryKey(),
  tenantId: integer('tenant_id').notNull().default(1),
  userUid: text('user_uid').notNull().unique(),
  companyUserId: text('company_user_id').notNull().unique(),
  smartCardNumber: text('smart_card_number').notNull().unique(), // e.g. SC-2026-PC-1002
  qrToken: text('qr_token').notNull().unique(),
  cardStatus: text('card_status').notNull().default('active'), // active | blocked | expired
  tier: text('tier').notNull().default('standard'), // standard | family | vip
  creditLimitPoints: integer('credit_limit_points').notNull().default(0),
  issuedByUid: text('issued_by_uid').notNull().default('system'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 32. Sensitive Super Admin Configuration Change Requests (Dual-Control + Cooling-Off + Single-Use Execution)
export const securityConfigChangeRequests = pgTable('security_config_change_requests', {
  id: serial('id').primaryKey(),
  tenantId: integer('tenant_id').notNull().default(1),
  requestCode: text('request_code').notNull().unique(),
  changeType: text('change_type').notNull(), // tier_limits | points_rate | security_policy | emergency_unfreeze | kill_switch
  targetEndpoint: text('target_endpoint').notNull(),
  payloadJson: jsonb('payload_json').$type<Record<string, unknown>>().default({}).notNull(),
  payloadHash: text('payload_hash').notNull(),
  reason: text('reason').notNull().default(''),
  requesterUid: text('requester_uid').notNull(),
  requesterEmail: text('requester_email').notNull().default(''),
  requesterFingerprint: text('requester_fingerprint').notNull().default(''),
  approverUid: text('approver_uid').notNull().default(''),
  approverEmail: text('approver_email').notNull().default(''),
  approverFingerprint: text('approver_fingerprint').notNull().default(''),
  status: text('status').notNull().default('pending'), // pending | approved | rejected | cancelled | executed
  coolingOffSeconds: integer('cooling_off_seconds').notNull().default(60),
  coolingOffUntil: timestamp('cooling_off_until'),
  approvedAt: timestamp('approved_at'),
  rejectedReason: text('rejected_reason').notNull().default(''),
  executedByUid: text('executed_by_uid').notNull().default(''),
  executedAt: timestamp('executed_at'),
  expiresAt: timestamp('expires_at').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 33. Wallets Table (user_id PK, balance numeric/int default 0, updated_at)
export const wallets = pgTable('wallets', {
  id: serial('id').primaryKey(),
  tenantId: integer('tenant_id').notNull().default(1),
  userId: text('user_id').notNull().unique(),
  balance: integer('balance').notNull().default(0),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 34. Point Transfers Table (id, from_admin_id, to_user_id, amount, status, created_at)
export const pointTransfers = pgTable('point_transfers', {
  id: serial('id').primaryKey(),
  tenantId: integer('tenant_id').notNull().default(1),
  fromAdminId: text('from_admin_id').notNull(),
  toUserId: text('to_user_id').notNull(),
  amount: integer('amount').notNull(),
  note: text('note').notNull().default(''),
  status: text('status').notNull().default('completed'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

