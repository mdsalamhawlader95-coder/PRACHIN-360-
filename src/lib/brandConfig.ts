import { KV_KEYS, kvGet, kvSet } from './kvStore.ts';
import { sanitizeChatLogoUrl } from './chatThemes.ts';

export interface DynamicBrandConfig {
  displayName: string;
  appName: string;
  headerTitle: string;
  chatTitle: string;
  logoUrl: string;
  address: string;
  supportHotline: string;
  promptBrandName: string;
  isWhiteLabeled: boolean;
  source: 'default_fallback' | 'dynamic_config';
  updatedAt: string | null;
  updatedByUid: string;
}

export const DEFAULT_FALLBACK_BRAND_NAME = 'PRACHIN 360';

export const DEFAULT_BRAND_CONFIG: DynamicBrandConfig = {
  displayName: DEFAULT_FALLBACK_BRAND_NAME,
  appName: 'PRACHIN 360 • প্রাচীন ৩৬০',
  headerTitle: DEFAULT_FALLBACK_BRAND_NAME,
  chatTitle: 'Prachin Connect',
  logoUrl: '',
  address: 'মেসার্স প্রাচীন কেয়ার লিমিটেড, ঢাকা, বাংলাদেশ',
  supportHotline: '01719397864',
  promptBrandName: 'প্রাচীন কেয়ার (PRACHIN 360)',
  isWhiteLabeled: false,
  source: 'default_fallback',
  updatedAt: null,
  updatedByUid: 'system',
};

function sanitizeBrandText(raw: unknown, maxLen: number): string {
  return String(raw ?? '')
    .replace(/[\x00-\x1f\x7f]/g, '')
    .trim()
    .slice(0, maxLen);
}

/**
 * Normalizes partial stored/submitted config with safe fallback to "PRACHIN 360".
 * Never touches repo names, package.json, env keys, DB schema, or API prefixes.
 */
export function resolveBrandConfig(stored?: Partial<DynamicBrandConfig> | null): DynamicBrandConfig {
  const displayName = sanitizeBrandText(stored?.displayName, 80) || DEFAULT_FALLBACK_BRAND_NAME;
  const appName =
    sanitizeBrandText(stored?.appName, 100) ||
    (displayName !== DEFAULT_FALLBACK_BRAND_NAME ? displayName : DEFAULT_BRAND_CONFIG.appName);
  const headerTitle = sanitizeBrandText(stored?.headerTitle, 80) || displayName;
  const chatTitle =
    sanitizeBrandText(stored?.chatTitle, 80) ||
    (displayName !== DEFAULT_FALLBACK_BRAND_NAME ? displayName : DEFAULT_BRAND_CONFIG.chatTitle);
  const logoUrl = sanitizeChatLogoUrl(stored?.logoUrl);
  const address = sanitizeBrandText(stored?.address, 240) || DEFAULT_BRAND_CONFIG.address;
  const supportHotline = sanitizeBrandText(stored?.supportHotline, 32) || DEFAULT_BRAND_CONFIG.supportHotline;
  const promptBrandName =
    sanitizeBrandText(stored?.promptBrandName, 100) ||
    (displayName !== DEFAULT_FALLBACK_BRAND_NAME ? displayName : DEFAULT_BRAND_CONFIG.promptBrandName);

  const isWhiteLabeled =
    displayName !== DEFAULT_FALLBACK_BRAND_NAME ||
    Boolean(logoUrl) ||
    chatTitle !== DEFAULT_BRAND_CONFIG.chatTitle ||
    headerTitle !== DEFAULT_BRAND_CONFIG.headerTitle ||
    promptBrandName !== DEFAULT_BRAND_CONFIG.promptBrandName;

  return {
    displayName,
    appName,
    headerTitle,
    chatTitle,
    logoUrl,
    address,
    supportHotline,
    promptBrandName,
    isWhiteLabeled,
    source: stored && typeof stored === 'object' && Object.keys(stored).length > 0 && isWhiteLabeled
      ? 'dynamic_config'
      : 'default_fallback',
    updatedAt: typeof stored?.updatedAt === 'string' ? stored.updatedAt : null,
    updatedByUid: typeof stored?.updatedByUid === 'string' ? stored.updatedByUid : 'system',
  };
}

export async function getBrandConfig(): Promise<DynamicBrandConfig> {
  const stored = await kvGet<Partial<DynamicBrandConfig>>(KV_KEYS.BRAND_CONFIG, {});
  return resolveBrandConfig(stored);
}

export function sanitizeBrandConfigPatch(patch: Record<string, unknown>): Partial<DynamicBrandConfig> {
  const out: Partial<DynamicBrandConfig> = {};
  if ('displayName' in patch) out.displayName = sanitizeBrandText(patch.displayName, 80);
  if ('appName' in patch) out.appName = sanitizeBrandText(patch.appName, 100);
  if ('headerTitle' in patch) out.headerTitle = sanitizeBrandText(patch.headerTitle, 80);
  if ('chatTitle' in patch) out.chatTitle = sanitizeBrandText(patch.chatTitle, 80);
  if ('logoUrl' in patch) out.logoUrl = sanitizeChatLogoUrl(patch.logoUrl);
  if ('address' in patch) out.address = sanitizeBrandText(patch.address, 240);
  if ('supportHotline' in patch) out.supportHotline = sanitizeBrandText(patch.supportHotline, 32);
  if ('promptBrandName' in patch) out.promptBrandName = sanitizeBrandText(patch.promptBrandName, 100);
  return out;
}

export async function saveBrandConfig(
  patch: Record<string, unknown>,
  actorUid: string,
): Promise<DynamicBrandConfig> {
  const current = await kvGet<Partial<DynamicBrandConfig>>(KV_KEYS.BRAND_CONFIG, {});
  const sanitized = sanitizeBrandConfigPatch(patch);
  const nextRaw: Partial<DynamicBrandConfig> = {
    ...(current && typeof current === 'object' ? current : {}),
    ...sanitized,
    updatedAt: new Date().toISOString(),
    updatedByUid: actorUid,
  };
  await kvSet(KV_KEYS.BRAND_CONFIG, nextRaw, 'Dynamic White-Label Brand Config', actorUid);
  return resolveBrandConfig(nextRaw);
}

export async function resetBrandConfig(actorUid: string): Promise<DynamicBrandConfig> {
  await kvSet(KV_KEYS.BRAND_CONFIG, {}, 'Dynamic White-Label Brand Config', actorUid);
  return resolveBrandConfig({});
}
