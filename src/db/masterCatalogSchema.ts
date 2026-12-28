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

// 1. Master Categories (Unlimited, independent from Services & Products)
export const masterCategories = pgTable(
  'master_categories',
  {
    id: serial('id').primaryKey(),
    tenantId: integer('tenant_id').notNull().default(1),
    nameBn: text('name_bn').notNull(),
    nameEn: text('name_en').notNull().default(''),
    slug: text('slug').notNull().unique(),
    description: text('description').notNull().default(''),
    iconUrl: text('icon_url').notNull().default(''),
    iconKey: text('icon_key').notNull().default('Layers'),
    bannerUrl: text('banner_url').notNull().default(''),
    seoTitle: text('seo_title').notNull().default(''),
    seoDescription: text('seo_description').notNull().default(''),
    displayOrder: integer('display_order').notNull().default(1),
    isFeatured: boolean('is_featured').notNull().default(false),
    isActive: boolean('is_active').notNull().default(true),
    visibility: text('visibility').notNull().default('published'), // published | draft | hidden
    colorHex: text('color_hex').notNull().default('#0F172A'),
    createdByUid: text('created_by_uid').notNull().default('system'),
    deletedAt: timestamp('deleted_at'),
    deletedByUid: text('deleted_by_uid').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [
    index('master_categories_order_idx').on(t.displayOrder),
    index('master_categories_visibility_idx').on(t.visibility, t.isActive),
    index('master_categories_deleted_idx').on(t.deletedAt),
  ],
);

// 2. Master Subcategories (Belong to a Master Category)
export const masterSubcategories = pgTable(
  'master_subcategories',
  {
    id: serial('id').primaryKey(),
    tenantId: integer('tenant_id').notNull().default(1),
    categoryId: integer('category_id')
      .references(() => masterCategories.id, { onDelete: 'cascade' })
      .notNull(),
    nameBn: text('name_bn').notNull(),
    nameEn: text('name_en').notNull().default(''),
    slug: text('slug').notNull().unique(),
    description: text('description').notNull().default(''),
    iconUrl: text('icon_url').notNull().default(''),
    iconKey: text('icon_key').notNull().default('FolderOpen'),
    bannerUrl: text('banner_url').notNull().default(''),
    seoTitle: text('seo_title').notNull().default(''),
    seoDescription: text('seo_description').notNull().default(''),
    displayOrder: integer('display_order').notNull().default(1),
    isFeatured: boolean('is_featured').notNull().default(false),
    isActive: boolean('is_active').notNull().default(true),
    visibility: text('visibility').notNull().default('published'), // published | draft | hidden
    createdByUid: text('created_by_uid').notNull().default('system'),
    deletedAt: timestamp('deleted_at'),
    deletedByUid: text('deleted_by_uid').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [
    index('master_subcategories_cat_idx').on(t.categoryId),
    index('master_subcategories_order_idx').on(t.displayOrder),
    index('master_subcategories_deleted_idx').on(t.deletedAt),
  ],
);

export interface ServiceDownloadDoc {
  title: string;
  url: string;
  fileType: string;
  sizeBytes?: number;
}

export interface ServiceInstructions {
  whatIsIt: string;
  whyNeeded: string;
  whoCanUse: string;
  howToApply: string;
  requiredInfo: string;
  requiredDocuments: string;
  estimatedTime: string;
  costInfo: string;
  afterApplication: string;
  completionProcess: string;
  cancellationPolicy: string;
  refundPolicy: string;
}

export interface ServiceInteractions {
  chatNow: boolean;
  aiAssistant: boolean;
  callNow: boolean;
  whatsapp: boolean;
  applyNow: boolean;
  bookNow: boolean;
  requestQuotation: boolean;
  appointment: boolean;
  trackApplication: boolean;
}

// 3. Master Services (Scalable to thousands of services, completely separate from Products)
export const masterServices = pgTable(
  'master_services',
  {
    id: serial('id').primaryKey(),
    tenantId: integer('tenant_id').notNull().default(1),
    serviceCode: text('service_code').notNull().unique(), // Automatic unique ID e.g. SRV-000101
    slug: text('slug').notNull().unique(),

    // Primary Category & Subcategory (additional mappings stored in service_category_mappings)
    primaryCategoryId: integer('primary_category_id').references(() => masterCategories.id, {
      onDelete: 'set null',
    }),
    primarySubcategoryId: integer('primary_subcategory_id').references(() => masterSubcategories.id, {
      onDelete: 'set null',
    }),

    // A. Basic Information
    nameBn: text('name_bn').notNull(),
    nameEn: text('name_en').notNull().default(''),
    shortDescription: text('short_description').notNull().default(''),
    fullDescription: text('full_description').notNull().default(''),
    servicePurpose: text('service_purpose').notNull().default(''),
    customerBenefits: text('customer_benefits').notNull().default(''),
    whoCanUse: text('who_can_use').notNull().default(''),
    howItWorks: text('how_it_works').notNull().default(''),
    providerInfo: text('provider_info').notNull().default(''),
    providerPhone: text('provider_phone').notNull().default(''),
    providerWhatsapp: text('provider_whatsapp').notNull().default(''),
    serviceLocation: text('service_location').notNull().default(''),
    serviceAvailability: text('service_availability').notNull().default(''),
    searchKeywords: text('search_keywords').notNull().default(''),
    tags: jsonb('tags').$type<string[]>().default([]).notNull(),

    // B. Pricing Management
    minPrice: numeric('min_price', { precision: 12, scale: 2 }),
    maxPrice: numeric('max_price', { precision: 12, scale: 2 }),
    fixedPrice: numeric('fixed_price', { precision: 12, scale: 2 }),
    serviceCharge: numeric('service_charge', { precision: 12, scale: 2 }).default('0'),
    platformCommission: numeric('platform_commission', { precision: 8, scale: 2 }).default('0'),
    discountAmount: numeric('discount_amount', { precision: 12, scale: 2 }).default('0'),
    promotionalPrice: numeric('promotional_price', { precision: 12, scale: 2 }),
    isFreeService: boolean('is_free_service').notNull().default(false),
    isCustomQuotation: boolean('is_custom_quotation').notNull().default(false),
    priceVisible: boolean('price_visible').notNull().default(true),
    vatTaxInfo: text('vat_tax_info').notNull().default(''),
    additionalCharges: text('additional_charges').notNull().default(''),

    // C. Media Management
    coverImageUrl: text('cover_image_url').notNull().default(''),
    galleryImages: jsonb('gallery_images').$type<string[]>().default([]).notNull(), // max 8
    videoUploadUrl: text('video_upload_url').notNull().default(''),
    youtubeVideoUrl: text('youtube_video_url').notNull().default(''),
    audioUploadUrl: text('audio_upload_url').notNull().default(''),
    audioExternalUrl: text('audio_external_url').notNull().default(''),
    pdfInfoSheetUrl: text('pdf_info_sheet_url').notNull().default(''),
    downloadableDocs: jsonb('downloadable_docs').$type<ServiceDownloadDoc[]>().default([]).notNull(),

    // D. Structured Service Instructions (12 fields)
    instructionsJson: jsonb('instructions_json')
      .$type<ServiceInstructions>()
      .default({
        whatIsIt: '',
        whyNeeded: '',
        whoCanUse: '',
        howToApply: '',
        requiredInfo: '',
        requiredDocuments: '',
        estimatedTime: '',
        costInfo: '',
        afterApplication: '',
        completionProcess: '',
        cancellationPolicy: '',
        refundPolicy: '',
      })
      .notNull(),

    // F. Customer Interaction Toggles
    interactionsJson: jsonb('interactions_json')
      .$type<ServiceInteractions>()
      .default({
        chatNow: true,
        aiAssistant: true,
        callNow: true,
        whatsapp: true,
        applyNow: true,
        bookNow: false,
        requestQuotation: false,
        appointment: false,
        trackApplication: true,
      })
      .notNull(),

    // Status, ordering, AI sync & soft delete
    status: text('status').notNull().default('draft'), // draft | pending_approval | published | inactive
    isActive: boolean('is_active').notNull().default(true),
    isFeatured: boolean('is_featured').notNull().default(false),
    displayOrder: integer('display_order').notNull().default(1),
    termsAndConditions: text('terms_and_conditions').notNull().default(''),
    aiSyncEnabled: boolean('ai_sync_enabled').notNull().default(true),
    aiKnowledgeSummary: text('ai_knowledge_summary').notNull().default(''),
    assignedStaffUid: text('assigned_staff_uid').notNull().default(''),
    createdByUid: text('created_by_uid').notNull().default('system'),
    deletedAt: timestamp('deleted_at'),
    deletedByUid: text('deleted_by_uid').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [
    index('master_services_primary_cat_idx').on(t.primaryCategoryId),
    index('master_services_primary_sub_idx').on(t.primarySubcategoryId),
    index('master_services_status_idx').on(t.status, t.isActive),
    index('master_services_order_idx').on(t.displayOrder),
    index('master_services_deleted_idx').on(t.deletedAt),
  ],
);

// 4. Many-to-Many Category & Subcategory Mapping (Avoids duplicate services!)
export const serviceCategoryMappings = pgTable(
  'service_category_mappings',
  {
    id: serial('id').primaryKey(),
    serviceId: integer('service_id')
      .references(() => masterServices.id, { onDelete: 'cascade' })
      .notNull(),
    categoryId: integer('category_id')
      .references(() => masterCategories.id, { onDelete: 'cascade' })
      .notNull(),
    subcategoryId: integer('subcategory_id').references(() => masterSubcategories.id, {
      onDelete: 'set null',
    }),
    isPrimary: boolean('is_primary').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('srv_cat_map_unique_idx').on(t.serviceId, t.categoryId, t.subcategoryId),
    index('srv_cat_map_cat_idx').on(t.categoryId),
    index('srv_cat_map_service_idx').on(t.serviceId),
  ],
);

// 5. Unlimited Service FAQs
export const serviceFaqs = pgTable(
  'service_faqs',
  {
    id: serial('id').primaryKey(),
    serviceId: integer('service_id')
      .references(() => masterServices.id, { onDelete: 'cascade' })
      .notNull(),
    questionBn: text('question_bn').notNull(),
    questionEn: text('question_en').notNull().default(''),
    answerBn: text('answer_bn').notNull(),
    answerEn: text('answer_en').notNull().default(''),
    audioUrl: text('audio_url').notNull().default(''),
    videoUrl: text('video_url').notNull().default(''),
    displayOrder: integer('display_order').notNull().default(1),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [index('service_faqs_service_idx').on(t.serviceId, t.displayOrder)],
);

// 6. Service Applications & Tracking (Part 8)
export const serviceApplications = pgTable(
  'service_applications',
  {
    id: serial('id').primaryKey(),
    tenantId: integer('tenant_id').notNull().default(1),
    applicationCode: text('application_code').notNull().unique(), // e.g. APP-2026-000101
    serviceId: integer('service_id')
      .references(() => masterServices.id, { onDelete: 'restrict' })
      .notNull(),
    serviceNameSnapshot: text('service_name_snapshot').notNull(),
    customerUid: text('customer_uid').notNull().default('guest'),
    customerName: text('customer_name').notNull(),
    customerPhone: text('customer_phone').notNull(),
    customerEmail: text('customer_email').notNull().default(''),
    customerLocation: text('customer_location').notNull().default(''),
    applicationType: text('application_type').notNull().default('apply'), // apply | booking | quotation | appointment
    requestSummary: text('request_summary').notNull().default(''),
    formDataJson: jsonb('form_data_json').$type<Record<string, unknown>>().default({}).notNull(),
    attachmentsJson: jsonb('attachments_json')
      .$type<Array<{ name: string; url: string; fileType: string; isPrivate: boolean }>>()
      .default([])
      .notNull(),
    assignedStaffUid: text('assigned_staff_uid').notNull().default(''),
    assignedStaffName: text('assigned_staff_name').notNull().default(''),
    // pending | under_review | approved | processing | completed | rejected | cancelled
    status: text('status').notNull().default('pending'),
    adminNotes: text('admin_notes').notNull().default(''),
    customerNotification: text('customer_notification').notNull().default(''),
    historyJson: jsonb('history_json')
      .$type<Array<{ at: string; status: string; actor: string; note: string }>>()
      .default([])
      .notNull(),
    deletedAt: timestamp('deleted_at'),
    deletedByUid: text('deleted_by_uid').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [
    index('srv_app_service_idx').on(t.serviceId),
    index('srv_app_customer_idx').on(t.customerUid),
    index('srv_app_status_idx').on(t.status),
    index('srv_app_deleted_idx').on(t.deletedAt),
  ],
);
