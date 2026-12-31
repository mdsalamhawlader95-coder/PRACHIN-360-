import {
  boolean,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name').notNull().default('PRACHIN User'),
  phone: text('phone').notNull().default(''),
  role: text('role').notNull().default('customer'), // customer | vendor | admin
  kycStatus: text('kyc_status').notNull().default('Unverified'), // Unverified | Pending | Verified
  walletBalance: integer('wallet_balance').notNull().default(12500),
  avatarColor: text('avatar_color').notNull().default('#0f766e'),
  bio: text('bio').notNull().default('PRACHIN 360 মেম্বার'),
  companyUserId: text('company_user_id').notNull().default(''),
  digitalCommNumber: text('digital_comm_number').notNull().default(''),
  nidHash: text('nid_hash').notNull().default(''),
  hidePersonalPhone: boolean('hide_personal_phone').notNull().default(true),
  hierarchyTier: text('hierarchy_tier').notNull().default('customer'), // company_ownership | head_office | division | divisional_depot | district | dealer | thana | union | ward | village | marketing_team | customer
  geoScopeJson: jsonb('geo_scope_json')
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
  secondaryRoleKeys: jsonb('secondary_role_keys').$type<string[]>().default([]).notNull(),
  allowMultiRole: boolean('allow_multi_role').notNull().default(false),
  availablePoints: integer('available_points').notNull().default(0),
  earnedPoints: integer('earned_points').notNull().default(0),
  workPoints: integer('work_points').notNull().default(0),
  frozenPoints: integer('frozen_points').notNull().default(0),
  redeemedPoints: integer('redeemed_points').notNull().default(0),
  qrToken: text('qr_token').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const vendors = pgTable('vendors', {
  id: serial('id').primaryKey(),
  tenantId: integer('tenant_id').notNull().default(1),
  ownerUid: text('owner_uid').notNull(),
  slug: text('slug').notNull().unique(),
  shopNameBn: text('shop_name_bn').notNull(),
  shopNameEn: text('shop_name_en').notNull(),
  category: text('category').notNull(),
  phone: text('phone').notNull(),
  address: text('address').notNull(),
  description: text('description').notNull().default(''),
  verified: boolean('verified').notNull().default(true),
  accentHex: text('accent_hex').notNull().default('#0f766e'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const products = pgTable('products', {
  id: serial('id').primaryKey(),
  tenantId: integer('tenant_id').notNull().default(1),
  vendorId: integer('vendor_id').references(() => vendors.id, { onDelete: 'set null' }),
  ownerUid: text('owner_uid').notNull(),
  slug: text('slug').notNull().unique(),
  serialNumber: integer('serial_number').notNull().default(0),
  name: text('name').notNull(),
  formType: text('form_type').notNull().default(''),
  category: text('category').notNull().default('ফুড সাপ্লিমেন্ট'),
  price: integer('price').notNull(),
  oldPrice: integer('old_price').notNull(),
  discountPercent: integer('discount_percent').notNull().default(0),
  shortDesc: text('short_desc').notNull().default(''),
  details: text('details').notNull().default(''),
  dosagePrimary: text('dosage_primary').notNull().default(''),
  dosageMax: text('dosage_max').notNull().default(''),
  whyBuy: text('why_buy').notNull().default(''),
  contactName: text('contact_name').notNull().default('হাকিম কবিরাজ আব্দুস সালাম'),
  contactPhone: text('contact_phone').notNull().default('01758401861'),
  imageUrls: jsonb('image_urls').$type<string[]>().default([]).notNull(),
  imageDescriptions: jsonb('image_descriptions').$type<string[]>().default([]).notNull(),
  videoUrl: text('video_url').notNull().default(''),
  youtubeUrl: text('youtube_url').notNull().default(''),
  facebookUrl: text('facebook_url').notNull().default(''),
  tiktokUrl: text('tiktok_url').notNull().default(''),
  businessUrl: text('business_url').notNull().default(''),
  useDirectLinkOnly: boolean('use_direct_link_only').notNull().default(false),
  extraLinks: jsonb('extra_links')
    .$type<Array<{ label: string; url: string }>>()
    .default([])
    .notNull(),
  giftNote: text('gift_note').notNull().default(''),
  badgeText: text('badge_text').notNull().default(''),
  accentTone: text('accent_tone').notNull().default('emerald'), // emerald | amber | crimson | slate
  whatsappNumber: text('whatsapp_number').notNull().default('8801758401861'),
  titleBn: text('title_bn').notNull().default(''),
  titleEn: text('title_en').notNull().default(''),
  formulaBn: text('formula_bn').notNull().default(''),
  formulaEn: text('formula_en').notNull().default(''),
  efficacyBn: text('efficacy_bn').notNull().default(''),
  efficacyEn: text('efficacy_en').notNull().default(''),
  benefitsBn: text('benefits_bn').notNull().default(''),
  benefitsEn: text('benefits_en').notNull().default(''),
  dosageEn: text('dosage_en').notNull().default(''),
  warningBn: text('warning_bn').notNull().default(''),
  warningEn: text('warning_en').notNull().default(''),
  displayLangMode: text('display_lang_mode').notNull().default('bn_en_mix'), // bn | en | bn_en_mix
  sku: text('sku').notNull().default(''),
  purchasePrice: integer('purchase_price').notNull().default(0), // INTERNAL ONLY - never expose to public API
  dealerPrice: integer('dealer_price').notNull().default(0),
  supplier: text('supplier').notNull().default(''), // INTERNAL ONLY - never expose to public API
  batchNumber: text('batch_number').notNull().default(''), // INTERNAL ONLY - never expose to public API
  expiryDate: text('expiry_date').notNull().default(''),
  publishStatus: text('publish_status').notNull().default('published'), // draft | pending_approval | published | unpublished | out_of_stock | archived
  visibilityScope: text('visibility_scope').notNull().default('public'), // public | dealers | internal
  primaryImageUrl: text('primary_image_url').notNull().default(''),
  isNewPriority: boolean('is_new_priority').notNull().default(false),
  stock: integer('stock').notNull().default(50),
  active: boolean('active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const orders = pgTable('orders', {
  id: serial('id').primaryKey(),
  tenantId: integer('tenant_id').notNull().default(1),
  orderCode: text('order_code').notNull().unique(),
  userUid: text('user_uid').notNull(),
  productId: integer('product_id').references(() => products.id, { onDelete: 'set null' }),
  vendorId: integer('vendor_id').references(() => vendors.id, { onDelete: 'set null' }),
  productName: text('product_name').notNull(),
  quantity: integer('quantity').notNull().default(1),
  unitPrice: integer('unit_price').notNull(),
  totalPrice: integer('total_price').notNull(),
  customerName: text('customer_name').notNull(),
  customerPhone: text('customer_phone').notNull(),
  customerAge: text('customer_age').notNull().default(''),
  customerAddress: text('customer_address').notNull(),
  issueNote: text('issue_note').notNull().default(''),
  paymentMethod: text('payment_method').notNull().default('Cash on Delivery'),
  status: text('status').notNull().default('Pending'), // Pending | Pending Confirmation | Pending Payment | Confirmed | Confirmed (24-72h) | Courier Booked | Delivered | Cancelled
  courier: text('courier').notNull().default(''),
  trackingId: text('tracking_id').notNull().default(''),
  idempotencyKey: text('idempotency_key').notNull().default(''),
  division: text('division').notNull().default(''),
  district: text('district').notNull().default(''),
  upazila: text('upazila').notNull().default(''),
  variantNote: text('variant_note').notNull().default(''),
  deliveryCharge: integer('delivery_charge').notNull().default(0),
  landingPageId: integer('landing_page_id'),
  landingSlug: text('landing_slug').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const walletTransactions = pgTable('wallet_transactions', {
  id: serial('id').primaryKey(),
  tenantId: integer('tenant_id').notNull().default(1),
  txRef: text('tx_ref').notNull().unique(),
  userUid: text('user_uid').notNull(),
  txType: text('tx_type').notNull(), // send_money | cash_out | recharge | add_money | pay_bill | fund_transfer | request_money | donation | merchant_pay | savings | loan
  serviceName: text('service_name').notNull(),
  direction: text('direction').notNull().default('debit'), // debit | credit | request
  amount: integer('amount').notNull(),
  fee: integer('fee').notNull().default(0),
  counterparty: text('counterparty').notNull(),
  note: text('note').notNull().default(''),
  status: text('status').notNull().default('Completed (Demo)'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const customServices = pgTable('custom_services', {
  id: serial('id').primaryKey(),
  tenantId: integer('tenant_id').notNull().default(1),
  ownerUid: text('owner_uid').notNull(),
  categoryId: text('category_id').notNull(),
  nameBn: text('name_bn').notNull(),
  nameEn: text('name_en').notNull(),
  iconKey: text('icon_key').notNull().default('Store'),
  url: text('url').notNull().default(''),
  notes: text('notes').notNull().default(''),
  serviceType: text('service_type').notNull().default('action'), // action | chat | link | calc | qr
  badge: text('badge').notNull().default(''),
  enabled: boolean('enabled').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const chatThreads = pgTable('chat_threads', {
  id: serial('id').primaryKey(),
  tenantId: integer('tenant_id').notNull().default(1),
  slug: text('slug').notNull().unique(),
  title: text('title').notNull(),
  threadType: text('thread_type').notNull().default('direct'), // direct | group | channel | vendor | support
  subtitle: text('subtitle').notNull().default(''),
  avatarText: text('avatar_text').notNull().default('চ্যা'),
  avatarColor: text('avatar_color').notNull().default('#0f766e'),
  createdByUid: text('created_by_uid').notNull(),
  isPinned: boolean('is_pinned').notNull().default(false),
  lastMessageText: text('last_message_text').notNull().default(''),
  lastMessageAt: timestamp('last_message_at').defaultNow().notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const chatMembers = pgTable(
  'chat_members',
  {
    id: serial('id').primaryKey(),
    threadId: integer('thread_id')
      .references(() => chatThreads.id, { onDelete: 'cascade' })
      .notNull(),
    userUid: text('user_uid').notNull(),
    displayName: text('display_name').notNull(),
    role: text('role').notNull().default('member'), // owner | admin | member
    lastReadAt: timestamp('last_read_at').defaultNow().notNull(),
    joinedAt: timestamp('joined_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('chat_members_thread_user_idx').on(table.threadId, table.userUid)],
);

export const chatMessages = pgTable('chat_messages', {
  id: serial('id').primaryKey(),
  threadId: integer('thread_id')
    .references(() => chatThreads.id, { onDelete: 'cascade' })
    .notNull(),
  clientMsgId: text('client_msg_id').notNull().unique(),
  senderUid: text('sender_uid').notNull(),
  senderName: text('sender_name').notNull(),
  msgType: text('msg_type').notNull().default('text'), // text | audio | image | location | product | payment | system
  body: text('body').notNull(),
  metaJson: jsonb('meta_json').$type<Record<string, unknown>>().default({}),
  replyToId: integer('reply_to_id'),
  replySnippet: text('reply_snippet').notNull().default(''),
  status: text('status').notNull().default('sent'), // sent | delivered | read
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const chatStatuses = pgTable('chat_statuses', {
  id: serial('id').primaryKey(),
  authorUid: text('author_uid').notNull(),
  authorName: text('author_name').notNull(),
  content: text('content').notNull(),
  bgTone: text('bg_tone').notNull().default('#0f766e'),
  viewCount: integer('view_count').notNull().default(1),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const callLogs = pgTable('call_logs', {
  id: serial('id').primaryKey(),
  threadId: integer('thread_id').references(() => chatThreads.id, { onDelete: 'set null' }),
  callerUid: text('caller_uid').notNull(),
  callerName: text('caller_name').notNull(),
  calleeName: text('callee_name').notNull(),
  callType: text('call_type').notNull().default('audio'), // audio | video
  direction: text('direction').notNull().default('outgoing'), // outgoing | incoming | missed
  durationSeconds: integer('duration_seconds').notNull().default(0),
  status: text('status').notNull().default('Ended'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const aiAgentConfig = pgTable('ai_agent_config', {
  id: serial('id').primaryKey(),
  tenantId: integer('tenant_id').notNull().default(1),
  configKey: text('config_key').notNull().unique(),
  priceList: text('price_list').notNull(),
  ingredients: text('ingredients').notNull(),
  colorsSizes: text('colors_sizes').notNull(),
  doctorsInfo: text('doctors_info').notNull(),
  mediaLinks: text('media_links').notNull(),
  updatedByUid: text('updated_by_uid').notNull().default('system'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const appSettings = pgTable('app_settings', {
  id: serial('id').primaryKey(),
  configKey: text('config_key').notNull().unique(),
  appName: text('app_name').notNull().default('PRACHIN 360 • প্রাচীন ৩৬০'),
  companyName: text('company_name').notNull().default('মেসার্স প্রাচীন কেয়ার লিমিটেড'),
  hotline: text('hotline').notNull().default('01719397864'),
  broadcastEnabled: boolean('broadcast_enabled').notNull().default(true),
  broadcastTitle: text('broadcast_title').notNull().default('প্রাচীন ৩৬০ উদ্যোক্তা ও মাল্টিভেন্ডর হাব'),
  broadcastMessage: text('broadcast_message')
    .notNull()
    .default('বিভাগ বেছে নিন বা নাম লিখে খুঁজুন। প্রতিটি সেবার পাশে লেখা আছে সেটি দিয়ে কী করা যায়।'),
  primaryColorHex: text('primary_color_hex').notNull().default('#8e1b31'),
  disabledServiceIds: jsonb('disabled_service_ids').$type<string[]>().default([]),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export * from './saasSchema.ts';
export * from './platformSchema.ts';
export * from './masterCatalogSchema.ts';
