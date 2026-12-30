export interface ChatThemePreset {
  id: string;
  nameBn: string;
  nameEn: string;
  swatchHex: string;
  accentHex: string;
  isDark: boolean;
  shellBg: string;
  headerBg: string;
  headerSubText: string;
  tabActiveText: string;
  sidebarBg: string;
  sidebarBorder: string;
  sidebarActiveRow: string;
  sidebarHoverRow: string;
  searchInputBg: string;
  primaryBtn: string;
  accentText: string;
  accentSoftBtn: string;
  paneBg: string;
  threadHeaderBg: string;
  textPrimary: string;
  textMuted: string;
  bubbleOut: string;
  bubbleIn: string;
  senderNameText: string;
  composerBg: string;
  composerInputBg: string;
  systemPillBg: string;
}

export interface ChatPublicConfig {
  chatEnabled: boolean;
  canAccess: boolean;
  isTesterOrAdmin: boolean;
  chatDisplayName: string;
  chatLogoUrl: string;
  chatThemeId: string;
}

export const DEFAULT_CHAT_DISPLAY_NAME = 'Prachin Connect';
export const DEFAULT_CHAT_THEME_ID = 'emerald_classic';

export const CHAT_THEME_LIST: ChatThemePreset[] = [
  {
    id: 'emerald_classic',
    nameBn: 'প্রাচীন এমারেল্ড',
    nameEn: 'Emerald Classic',
    swatchHex: '#0F766E',
    accentHex: '#0F766E',
    isDark: false,
    shellBg: 'bg-white border-slate-200',
    headerBg: 'bg-[#0F766E] text-white',
    headerSubText: 'text-emerald-100',
    tabActiveText: 'text-[#0F766E]',
    sidebarBg: 'bg-white',
    sidebarBorder: 'border-slate-200',
    sidebarActiveRow: 'bg-[#F0FDFA]',
    sidebarHoverRow: 'hover:bg-slate-50',
    searchInputBg: 'bg-slate-100 text-slate-900 placeholder:text-slate-400',
    primaryBtn: 'bg-[#0F766E] hover:bg-[#0D5C56] text-white',
    accentText: 'text-[#0F766E]',
    accentSoftBtn: 'bg-slate-100 text-[#0F766E] border-slate-200 hover:bg-emerald-50',
    paneBg: 'bg-[#EFEAE2]',
    threadHeaderBg: 'bg-white border-slate-200',
    textPrimary: 'text-slate-900',
    textMuted: 'text-slate-500',
    bubbleOut: 'bg-[#D9FDD3] text-slate-900',
    bubbleIn: 'bg-white text-slate-900',
    senderNameText: 'text-[#0F766E]',
    composerBg: 'bg-[#F0F2F5]',
    composerInputBg: 'bg-white text-slate-900 placeholder:text-slate-400',
    systemPillBg: 'bg-white/85 text-slate-600',
  },
  {
    id: 'royal_crimson',
    nameBn: 'প্রাচীন রয়্যাল ক্রিমসন',
    nameEn: 'Royal Crimson',
    swatchHex: '#8E1B31',
    accentHex: '#8E1B31',
    isDark: false,
    shellBg: 'bg-white border-rose-200',
    headerBg: 'bg-[#8E1B31] text-white',
    headerSubText: 'text-rose-100',
    tabActiveText: 'text-[#8E1B31]',
    sidebarBg: 'bg-white',
    sidebarBorder: 'border-rose-100',
    sidebarActiveRow: 'bg-rose-50',
    sidebarHoverRow: 'hover:bg-rose-50/50',
    searchInputBg: 'bg-rose-50/80 text-slate-900 placeholder:text-slate-400',
    primaryBtn: 'bg-[#8E1B31] hover:bg-[#6C1223] text-white',
    accentText: 'text-[#8E1B31]',
    accentSoftBtn: 'bg-rose-50 text-[#8E1B31] border-rose-200 hover:bg-rose-100',
    paneBg: 'bg-[#FBF5F6]',
    threadHeaderBg: 'bg-white border-rose-100',
    textPrimary: 'text-slate-900',
    textMuted: 'text-slate-500',
    bubbleOut: 'bg-[#FCE7EB] text-slate-900',
    bubbleIn: 'bg-white text-slate-900',
    senderNameText: 'text-[#8E1B31]',
    composerBg: 'bg-[#F7EEF0]',
    composerInputBg: 'bg-white text-slate-900 placeholder:text-slate-400',
    systemPillBg: 'bg-white/90 text-rose-900/75',
  },
  {
    id: 'ocean_sapphire',
    nameBn: 'ওশান স্যাফায়ার',
    nameEn: 'Ocean Sapphire',
    swatchHex: '#0369A1',
    accentHex: '#0369A1',
    isDark: false,
    shellBg: 'bg-white border-sky-200',
    headerBg: 'bg-[#0369A1] text-white',
    headerSubText: 'text-sky-100',
    tabActiveText: 'text-[#0369A1]',
    sidebarBg: 'bg-white',
    sidebarBorder: 'border-sky-100',
    sidebarActiveRow: 'bg-sky-50',
    sidebarHoverRow: 'hover:bg-sky-50/60',
    searchInputBg: 'bg-sky-50 text-slate-900 placeholder:text-slate-400',
    primaryBtn: 'bg-[#0369A1] hover:bg-[#075985] text-white',
    accentText: 'text-[#0369A1]',
    accentSoftBtn: 'bg-sky-50 text-[#0369A1] border-sky-200 hover:bg-sky-100',
    paneBg: 'bg-[#EDF5FA]',
    threadHeaderBg: 'bg-white border-sky-100',
    textPrimary: 'text-slate-900',
    textMuted: 'text-slate-500',
    bubbleOut: 'bg-[#DCEFFE] text-slate-900',
    bubbleIn: 'bg-white text-slate-900',
    senderNameText: 'text-[#0369A1]',
    composerBg: 'bg-[#E6EFF5]',
    composerInputBg: 'bg-white text-slate-900 placeholder:text-slate-400',
    systemPillBg: 'bg-white/90 text-sky-900/75',
  },
  {
    id: 'herbal_forest',
    nameBn: 'হার্বাল ফরেস্ট',
    nameEn: 'Herbal Forest',
    swatchHex: '#166534',
    accentHex: '#166534',
    isDark: false,
    shellBg: 'bg-white border-green-200',
    headerBg: 'bg-[#166534] text-white',
    headerSubText: 'text-green-100',
    tabActiveText: 'text-[#166534]',
    sidebarBg: 'bg-white',
    sidebarBorder: 'border-green-100',
    sidebarActiveRow: 'bg-green-50',
    sidebarHoverRow: 'hover:bg-green-50/60',
    searchInputBg: 'bg-green-50/80 text-slate-900 placeholder:text-slate-400',
    primaryBtn: 'bg-[#166534] hover:bg-[#14532D] text-white',
    accentText: 'text-[#166534]',
    accentSoftBtn: 'bg-green-50 text-[#166534] border-green-200 hover:bg-green-100',
    paneBg: 'bg-[#EEF5EE]',
    threadHeaderBg: 'bg-white border-green-100',
    textPrimary: 'text-slate-900',
    textMuted: 'text-slate-500',
    bubbleOut: 'bg-[#DCFCE7] text-slate-900',
    bubbleIn: 'bg-white text-slate-900',
    senderNameText: 'text-[#166534]',
    composerBg: 'bg-[#E6EFE6]',
    composerInputBg: 'bg-white text-slate-900 placeholder:text-slate-400',
    systemPillBg: 'bg-white/90 text-green-900/75',
  },
  {
    id: 'amber_heritage',
    nameBn: 'অ্যাম্বার হেরিটেজ',
    nameEn: 'Amber Heritage',
    swatchHex: '#B45309',
    accentHex: '#B45309',
    isDark: false,
    shellBg: 'bg-white border-amber-200',
    headerBg: 'bg-[#B45309] text-white',
    headerSubText: 'text-amber-100',
    tabActiveText: 'text-[#B45309]',
    sidebarBg: 'bg-white',
    sidebarBorder: 'border-amber-100',
    sidebarActiveRow: 'bg-amber-50',
    sidebarHoverRow: 'hover:bg-amber-50/60',
    searchInputBg: 'bg-amber-50/80 text-slate-900 placeholder:text-slate-400',
    primaryBtn: 'bg-[#B45309] hover:bg-[#92400E] text-white',
    accentText: 'text-[#B45309]',
    accentSoftBtn: 'bg-amber-50 text-[#B45309] border-amber-200 hover:bg-amber-100',
    paneBg: 'bg-[#F8F2E7]',
    threadHeaderBg: 'bg-white border-amber-100',
    textPrimary: 'text-slate-900',
    textMuted: 'text-slate-500',
    bubbleOut: 'bg-[#FEF3C7] text-slate-900',
    bubbleIn: 'bg-white text-slate-900',
    senderNameText: 'text-[#B45309]',
    composerBg: 'bg-[#F2EAE0]',
    composerInputBg: 'bg-white text-slate-900 placeholder:text-slate-400',
    systemPillBg: 'bg-white/90 text-amber-900/75',
  },
  {
    id: 'indigo_modern',
    nameBn: 'মডার্ন ইন্ডিগো',
    nameEn: 'Indigo Modern',
    swatchHex: '#4338CA',
    accentHex: '#4338CA',
    isDark: false,
    shellBg: 'bg-white border-indigo-200',
    headerBg: 'bg-[#4338CA] text-white',
    headerSubText: 'text-indigo-100',
    tabActiveText: 'text-[#4338CA]',
    sidebarBg: 'bg-white',
    sidebarBorder: 'border-indigo-100',
    sidebarActiveRow: 'bg-indigo-50',
    sidebarHoverRow: 'hover:bg-indigo-50/60',
    searchInputBg: 'bg-indigo-50/70 text-slate-900 placeholder:text-slate-400',
    primaryBtn: 'bg-[#4338CA] hover:bg-[#3730A3] text-white',
    accentText: 'text-[#4338CA]',
    accentSoftBtn: 'bg-indigo-50 text-[#4338CA] border-indigo-200 hover:bg-indigo-100',
    paneBg: 'bg-[#EEF0FA]',
    threadHeaderBg: 'bg-white border-indigo-100',
    textPrimary: 'text-slate-900',
    textMuted: 'text-slate-500',
    bubbleOut: 'bg-[#E0E7FF] text-slate-900',
    bubbleIn: 'bg-white text-slate-900',
    senderNameText: 'text-[#4338CA]',
    composerBg: 'bg-[#E7E9F4]',
    composerInputBg: 'bg-white text-slate-900 placeholder:text-slate-400',
    systemPillBg: 'bg-white/90 text-indigo-900/75',
  },
  {
    id: 'midnight_dark',
    nameBn: 'মিডনাইট নাইট মোড',
    nameEn: 'Midnight Dark',
    swatchHex: '#0F172A',
    accentHex: '#14B8A6',
    isDark: true,
    shellBg: 'bg-slate-900 border-slate-700',
    headerBg: 'bg-slate-950 text-white border-b border-slate-800',
    headerSubText: 'text-teal-300',
    tabActiveText: 'text-slate-950',
    sidebarBg: 'bg-slate-900',
    sidebarBorder: 'border-slate-800',
    sidebarActiveRow: 'bg-slate-800',
    sidebarHoverRow: 'hover:bg-slate-800/70',
    searchInputBg: 'bg-slate-800 text-slate-100 placeholder:text-slate-400',
    primaryBtn: 'bg-teal-600 hover:bg-teal-500 text-white',
    accentText: 'text-teal-400',
    accentSoftBtn: 'bg-slate-800 text-teal-300 border-slate-700 hover:bg-slate-700',
    paneBg: 'bg-[#0B1220]',
    threadHeaderBg: 'bg-slate-900 border-slate-800',
    textPrimary: 'text-slate-100',
    textMuted: 'text-slate-400',
    bubbleOut: 'bg-teal-900 text-teal-50',
    bubbleIn: 'bg-slate-800 text-slate-100',
    senderNameText: 'text-teal-300',
    composerBg: 'bg-slate-900 border-t border-slate-800',
    composerInputBg: 'bg-slate-800 text-slate-100 placeholder:text-slate-400',
    systemPillBg: 'bg-slate-800/90 text-slate-300',
  },
];

export const VALID_CHAT_THEME_IDS = new Set(CHAT_THEME_LIST.map((t) => t.id));

export function getChatTheme(themeId?: string | null): ChatThemePreset {
  return CHAT_THEME_LIST.find((t) => t.id === themeId) || CHAT_THEME_LIST[0];
}

export function sanitizeChatLogoUrl(raw: unknown): string {
  const s = String(raw || '').trim().slice(0, 400);
  if (!s) return '';
  if (s.startsWith('/uploads/') || s.startsWith('/assets/')) return s;
  try {
    const parsed = new URL(s);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return parsed.toString();
  } catch {
    return '';
  }
  return '';
}
