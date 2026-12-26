import { optionalAuthFetch } from '../../lib/firebase.ts';

export interface SaasContextDTO {
  tenantId: number;
  tenantSlug: string;
  tenantStatus: string;
  actorUid: string;
  actorName: string;
  isAuthenticated: boolean;
  isPlatformOwner: boolean;
  isPlatformAdmin: boolean;
  roleKey: string;
  roleName: string;
  permissions: string[];
  supportAccessActive: boolean;
  subscriptionStatus: string;
  planSlug: string;
  entitlements: {
    maxEmployees: number;
    maxChannels: number;
    aiUsageCredits: number;
    imageGenerationCredits: number;
    voiceUsageCredits: number;
    automationLimit: number;
    customerStorageLimit: number;
    websiteChatbotLimit: number;
    apiAccess: boolean;
    whiteLabelAccess: boolean;
    resellerEnabled: boolean;
  };
}

export interface TenantDTO {
  id: number;
  slug: string;
  businessName: string;
  businessNameBn: string;
  workspaceCode: string;
  status: string;
  isOriginal: boolean;
  brandPrimaryHex: string;
  brandAccentHex?: string;
  category?: string;
  contactEmail?: string;
  contactPhone?: string;
  website?: string;
  address?: string;
  subscription?: {
    status: string;
    planName: string;
    monthlyPrice: string;
    billingCycle: string;
    currentPeriodEnd: string;
  } | null;
  wallet?: {
    textCreditsBalance: number;
    imageCreditsBalance: number;
    voiceCreditsBalance: number;
    totalCreditsConsumed: number;
  } | null;
  domains?: Array<{ id: number; domain: string; verified: boolean; isPrimary: boolean }>;
}

export interface PlanDTO {
  id: number;
  slug: string;
  name: string;
  nameBn: string;
  description: string;
  monthlyPrice: string;
  yearlyPrice: string;
  trialDays: number;
  graceDays: number;
  isPublic: boolean;
  isCustom: boolean;
  active: boolean;
  entitlements: {
    maxEmployees: number;
    maxChannels: number;
    aiUsageCredits: number;
    imageGenerationCredits: number;
    voiceUsageCredits: number;
    automationLimit: number;
    customerStorageLimit: number;
    websiteChatbotLimit: number;
    apiAccess: boolean;
    whiteLabelAccess: boolean;
    resellerEnabled: boolean;
  };
}

export interface AiProviderDTO {
  id: number;
  providerKey: string;
  displayName: string;
  providerType: string;
  defaultModel: string;
  supportedTasks: string[];
  isPaid: boolean;
  enabled: boolean;
  priority: number;
  freeDailyQuota: number;
  freeUsedToday: number;
  costPer1kTokensUsd: string;
  privacyTier: string;
  status: string;
}

export interface UsageWalletDTO {
  textCreditsBalance: number;
  imageCreditsBalance: number;
  voiceCreditsBalance: number;
  totalCreditsConsumed: number;
  totalEstimatedCostUsd: string;
  totalActualCostUsd: string;
}

export interface UsageLedgerDTO {
  id: number;
  tenantId: number;
  userUid: string;
  provider: string;
  model: string;
  taskType: string;
  totalTokens: number;
  creditsConsumed: number;
  estimatedCostUsd: string;
  fallbackFrom: string;
  status: string;
  errorMessage: string;
  latencyMs: number;
  createdAt: string;
}

export interface TestResultDTO {
  suite: string;
  passed: boolean;
  detail: string;
}

export async function saasFetch(
  path: string,
  opts: { tenantId?: number; guestId?: string; method?: string; body?: unknown } = {},
) {
  const headers: Record<string, string> = {};
  if (opts.tenantId) headers['x-tenant-id'] = String(opts.tenantId);
  if (opts.guestId) headers['x-guest-id'] = opts.guestId;
  const resp = await optionalAuthFetch(`/api/saas${path}`, {
    method: opts.method || 'GET',
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(data?.error || `Request failed (${resp.status})`);
  }
  return data;
}
