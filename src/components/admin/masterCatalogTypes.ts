export interface MasterSubcategoryDTO {
  id: number;
  categoryId: number;
  nameBn: string;
  nameEn: string;
  slug: string;
  description: string;
  iconUrl: string;
  iconKey: string;
  bannerUrl: string;
  seoTitle: string;
  seoDescription: string;
  displayOrder: number;
  isFeatured: boolean;
  isActive: boolean;
  visibility: 'published' | 'draft' | 'hidden';
  serviceCount?: number;
}

export interface MasterCategoryDTO {
  id: number;
  nameBn: string;
  nameEn: string;
  slug: string;
  description: string;
  iconUrl: string;
  iconKey: string;
  bannerUrl: string;
  seoTitle: string;
  seoDescription: string;
  displayOrder: number;
  isFeatured: boolean;
  isActive: boolean;
  visibility: 'published' | 'draft' | 'hidden';
  colorHex: string;
  subcategoryCount?: number;
  serviceCount?: number;
  subcategories?: MasterSubcategoryDTO[];
}

export interface ServiceDownloadDocDTO {
  title: string;
  url: string;
  fileType: string;
  sizeBytes?: number;
}

export interface ServiceInstructionsDTO {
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

export interface ServiceInteractionsDTO {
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

export interface ServiceCategoryMappingDTO {
  categoryId: number;
  subcategoryId: number | null;
  isPrimary: boolean;
}

export interface MasterServiceDTO {
  id: number;
  serviceCode: string;
  slug: string;
  primaryCategoryId: number | null;
  primarySubcategoryId: number | null;
  nameBn: string;
  nameEn: string;
  shortDescription: string;
  fullDescription: string;
  servicePurpose: string;
  customerBenefits: string;
  whoCanUse: string;
  howItWorks: string;
  providerInfo: string;
  providerPhone: string;
  providerWhatsapp: string;
  serviceLocation: string;
  serviceAvailability: string;
  searchKeywords: string;
  tags: string[];
  minPrice: string | null;
  maxPrice: string | null;
  fixedPrice: string | null;
  serviceCharge: string | null;
  platformCommission: string | null;
  discountAmount: string | null;
  promotionalPrice: string | null;
  isFreeService: boolean;
  isCustomQuotation: boolean;
  priceVisible: boolean;
  vatTaxInfo: string;
  additionalCharges: string;
  coverImageUrl: string;
  galleryImages: string[];
  videoUploadUrl: string;
  youtubeVideoUrl: string;
  audioUploadUrl: string;
  audioExternalUrl: string;
  pdfInfoSheetUrl: string;
  downloadableDocs: ServiceDownloadDocDTO[];
  instructionsJson: ServiceInstructionsDTO;
  interactionsJson: ServiceInteractionsDTO;
  status: 'draft' | 'pending_approval' | 'published' | 'inactive';
  isActive: boolean;
  isFeatured: boolean;
  displayOrder: number;
  termsAndConditions: string;
  aiSyncEnabled: boolean;
  aiKnowledgeSummary: string;
  assignedStaffUid: string;
  faqCount?: number;
  categoryMappings?: ServiceCategoryMappingDTO[];
  createdAt?: string;
  updatedAt?: string;
}

export interface ServiceFaqDTO {
  id: number;
  serviceId: number;
  questionBn: string;
  questionEn: string;
  answerBn: string;
  answerEn: string;
  audioUrl: string;
  videoUrl: string;
  displayOrder: number;
  isActive: boolean;
}

export interface ServiceApplicationDTO {
  id: number;
  applicationCode: string;
  serviceId: number;
  serviceNameSnapshot: string;
  customerUid: string;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  customerLocation: string;
  applicationType: string;
  requestSummary: string;
  assignedStaffUid: string;
  assignedStaffName: string;
  status: 'pending' | 'under_review' | 'approved' | 'processing' | 'completed' | 'rejected' | 'cancelled';
  adminNotes: string;
  customerNotification: string;
  historyJson: Array<{ at: string; status: string; actor: string; note: string }>;
  createdAt: string;
  updatedAt: string;
}

export interface RecycleBinItemDTO {
  entity: 'category' | 'subcategory' | 'service' | 'application';
  id: number;
  title: string;
  subtitle: string;
  deletedAt: string;
  deletedBy: string;
}

export interface AuditLogDTO {
  id: number;
  actorUid: string;
  actorEmail: string;
  actorRole: string;
  eventType: string;
  resourceType: string;
  resourceId: string;
  summary: string;
  createdAt: string;
}

export const DEFAULT_INSTRUCTIONS: ServiceInstructionsDTO = {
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
};

export const DEFAULT_INTERACTIONS: ServiceInteractionsDTO = {
  chatNow: true,
  aiAssistant: true,
  callNow: true,
  whatsapp: true,
  applyNow: true,
  bookNow: false,
  requestQuotation: false,
  appointment: false,
  trackApplication: true,
};
