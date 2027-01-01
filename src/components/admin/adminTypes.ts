export interface MediaAssetDTO {
  id: number;
  category: string;
  originalName: string;
  filename: string;
  url: string;
  thumbnailUrl: string;
  mimeType: string;
  sizeBytes: number;
  altText: string;
  sourceType: string;
  productId: number | null;
  createdAt: string;
}

export interface InventoryProductDTO {
  id: number;
  name: string;
  category: string;
  sku: string;
  purchasePrice: number;
  price: number;
  oldPrice: number;
  dealerPrice: number;
  stock: number;
  supplier: string;
  batchNumber: string;
  expiryDate: string;
  publishStatus: string;
  visibilityScope: string;
  primaryImageUrl: string;
  imageUrls: string[];
  videoUrl: string;
  isNewPriority: boolean;
  active: boolean;
  shortDesc: string;
  details: string;
}

export interface LedgerEntryDTO {
  id: number;
  ledgerType: string;
  entryRef: string;
  userUid: string;
  direction: string;
  amount: number;
  previousBalance: number;
  newBalance: number;
  paymentGatewayRef: string;
  reversalOfId: number | null;
  reason: string;
  adminUid: string;
  status: string;
  createdAt: string;
}

export interface LedgerSummaryDTO {
  ledgerType: string;
  credits: number;
  debits: number;
  entries: number;
}

export interface WithdrawalDTO {
  id: number;
  requestCode: string;
  userUid: string;
  userName: string;
  sourceType: string;
  method: string;
  accountNumber: string;
  accountName: string;
  bankDetails: string;
  amount: number;
  netAmount: number;
  status: string;
  payoutReference: string;
  processingTarget: string;
  reviewNote: string;
  createdAt: string;
}

export interface FeatureFlagDTO {
  id: number;
  featureKey: string;
  label: string;
  labelBn: string;
  category: string;
  enabled: boolean;
  maintenanceMode: boolean;
  allowedRoles: string[];
  description: string;
}

export interface ContentSliderDTO {
  id: number;
  sliderType: string;
  title: string;
  subtitle: string;
  badgeText: string;
  imageUrl: string;
  linkType: string;
  linkTarget: string;
  durationMs: number;
  sortOrder: number;
  isNewPriority: boolean;
  active: boolean;
}

export interface DoctorSpecialtyDTO {
  id: number;
  slug: string;
  nameEn: string;
  nameBn: string;
  description: string;
}

export interface DoctorDTO {
  id: number;
  specialtyId: number | null;
  fullName: string;
  photoUrl: string;
  specialtyName: string;
  qualification: string;
  registrationNumber: string;
  verificationStatus: string;
  experienceYears: number;
  chamberAddress: string;
  consultationType: string;
  appointmentLink: string;
  contactPhone: string;
  bio: string;
  status: string;
}

export interface HealthCategoryDTO {
  id: number;
  slug: string;
  nameEn: string;
  nameBn: string;
  description: string;
}

export interface HealthConditionDTO {
  id: number;
  categoryId: number;
  code: string;
  nameEn: string;
  nameBn: string;
  overview: string;
  commonSymptoms: string;
  riskFactors: string;
  prevention: string;
  whenToSeekCare: string;
  referencesText: string;
  medicalReviewer: string;
  reviewDate: string;
  publicationStatus: string;
}

export interface LifestyleArticleDTO {
  id: number;
  slug: string;
  titleEn: string;
  titleBn: string;
  summary: string;
  keyGuidance: string;
  dailyTips: string[];
  warningNotes: string;
  medicalReviewer: string;
  published: boolean;
}

export interface BrandingConfigDTO {
  companyName: string;
  companyNameEn: string;
  appName: string;
  slogan: string;
  companyDescription?: string;
  contactEmail?: string;
  contactAddress?: string;
  logoUrl: string;
  lightLogoUrl?: string;
  darkLogoUrl?: string;
  altLogoUrl?: string;
  appLogoUrl: string;
  appIconUrl?: string;
  faviconUrl: string;
  loginTitle?: string;
  loginSubtitle?: string;
  loginLogoUrl?: string;
  loginBannerUrl?: string;
  splashTitle?: string;
  splashSubtitle?: string;
  splashLogoUrl?: string;
  splashBgColor?: string;
  fontFamily?: string;
  languageMode?: string;
  dateDisplayFormat?: string;
  faqText?: string;
  termsText?: string;
  privacyText?: string;
  promoBannerText?: string;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  backgroundColor: string;
  heroHeadline: string;
  heroSubheadline: string;
  announcementEnabled: boolean;
  announcementText: string;
  primaryCtaLabel: string;
  primaryCtaTarget: string;
  secondaryCtaLabel: string;
  hotline: string;
  paymentPhone: string;
  footerText: string;
  showWalletIcon: boolean;
  showEntrepreneurKit: boolean;
  showDoctorDirectory: boolean;
  showHealthLibrary: boolean;
  showProductSlider: boolean;
  showNotificationTicker: boolean;
  showAiSpeaker: boolean;
}

export interface BrandingVersionDTO {
  id: number;
  versionNumber: number;
  configJson: BrandingConfigDTO;
  published: boolean;
  changeNote: string;
  createdByUid: string;
  createdAt: string;
}

export interface Ui3dConfigDTO {
  enabled: boolean;
  intensity: 'subtle' | 'medium' | 'bold';
  applyToServiceIcons: boolean;
  applyToCards: boolean;
  applyToHero: boolean;
  updatedAt?: string;
  updatedByUid?: string;
}

export interface AdminPublicConfigDTO {
  features: Array<{
    featureKey: string;
    label: string;
    labelBn: string;
    enabled: boolean;
    maintenanceMode: boolean;
    allowedRoles: string[];
  }>;
  sliders: ContentSliderDTO[];
  branding: BrandingConfigDTO;
  brandingVersion: number;
  dynamicContent?: Record<string, string>;
  pointConversionRateBdt?: number;
  ui3dConfig?: Ui3dConfigDTO;
  display: {
    walletIconVisible: boolean;
    processingTargetText: string;
    maintenanceBanner: string;
  };
}

export interface DynamicContentItemDTO {
  id: number;
  contentKey: string;
  category: string;
  label: string;
  locale: string;
  valueText: string;
  valueType: string;
  editable: boolean;
  updatedByUid: string;
  updatedAt: string;
}

export interface DynamicContentVersionDTO {
  id: number;
  itemId: number;
  contentKey: string;
  versionNumber: number;
  valueText: string;
  changeNote: string;
  createdByUid: string;
  createdAt: string;
}

export interface OrgUnitAdminDTO {
  id: number;
  orgUnitId: number;
  userUid: string;
  adminRole: string;
  status: string;
  displayName: string;
  email?: string;
  companyUserId: string;
  digitalCommNumber: string;
}

export interface OrgUnitAiAgentDTO {
  id: number;
  orgUnitId: number;
  adminUid: string;
  agentCode: string;
  agentName: string;
  modelName: string;
  instructions: string;
  status: string;
  lastReportText: string;
  lastMetricsJson: Record<string, unknown>;
  lastAnalyzedAt: string | null;
  canApproveFinances: boolean;
  payrollIsolated: boolean;
  unitName?: string;
  unitType?: string;
  unitCode?: string;
  adminName?: string;
  adminCompanyId?: string;
}

export interface OrgUnitDTO {
  id: number;
  unitCode: string;
  unitName: string;
  unitType: string;
  parentUnitId: number | null;
  division: string;
  depotCode: string;
  district: string;
  thana: string;
  village: string;
  status: string;
  admins?: OrgUnitAdminDTO[];
  aiAgents?: OrgUnitAiAgentDTO[];
}

export interface UnitMetrics18DTO {
  date: string;
  totalMembers: number;
  activeMembers: number;
  inactiveMembers: number;
  dailyAttendanceCount: number;
  dailyWorkActivitiesCount: number;
  newCustomerRegistrationsToday: number;
  customerTransactionsToday: number;
  dailySalesBdt: number;
  dailyOrdersCount: number;
  dailyPointsEarned: number;
  dailyPointsReceived: number;
  dailyPointsSent: number;
  pendingPointApprovalsCount: number;
  withdrawalRequestsCount: number;
  settlementRequestsCount: number;
  dailyTeamPerformanceScore: number;
  monthlyTeamPerformanceScore: number;
  cashbackTodayBdt: number;
}
