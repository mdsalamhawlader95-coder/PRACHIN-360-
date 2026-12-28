export interface ThemePreset {
  id: string;
  nameBn: string;
  descBn: string;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  backgroundColor: string;
}

export const PRACHIN_THEME_PRESETS: ThemePreset[] = [
  {
    id: 'emerald_teal',
    nameBn: 'এমেরাল্ড টিল',
    descBn: 'সাদা ডিজাইনের সাথে মানানসই',
    primaryColor: '#0B7A62',
    secondaryColor: '#0F766E',
    accentColor: '#D61F69',
    backgroundColor: '#F4F5F7',
  },
  {
    id: 'royal_burgundy',
    nameBn: 'রয়্যাল বার্গান্ডি',
    descBn: 'প্রাচীন ক্লাসিক ব্র্যান্ড',
    primaryColor: '#8E1B31',
    secondaryColor: '#721527',
    accentColor: '#D97706',
    backgroundColor: '#F7F5F6',
  },
  {
    id: 'deep_purple',
    nameBn: 'ডিপ পার্পল',
    descBn: 'আধুনিক সুপার-অ্যাপ থিম',
    primaryColor: '#4A1780',
    secondaryColor: '#1B0B3B',
    accentColor: '#E8B23A',
    backgroundColor: '#F7F6FC',
  },
  {
    id: 'ocean_blue',
    nameBn: 'ওশান ব্লু',
    descBn: 'মেডিকেল ও ট্রাস্ট লুক',
    primaryColor: '#0F52BA',
    secondaryColor: '#1E3A8A',
    accentColor: '#0EA5E9',
    backgroundColor: '#F3F6FB',
  },
  {
    id: 'forest_green',
    nameBn: 'ফরেস্ট গ্রিন',
    descBn: 'প্রাকৃতিক ও হারবাল স্টাইল',
    primaryColor: '#166534',
    secondaryColor: '#14532D',
    accentColor: '#CA8A04',
    backgroundColor: '#F4F8F5',
  },
  {
    id: 'amber_bronze',
    nameBn: 'অ্যাম্বার ব্রোঞ্জ',
    descBn: 'প্রিমিয়াম ও উষ্ণ টোন',
    primaryColor: '#B45309',
    secondaryColor: '#78350F',
    accentColor: '#0F766E',
    backgroundColor: '#FBF7F2',
  },
  {
    id: 'rose_magenta',
    nameBn: 'রোজ ম্যাজেন্টা',
    descBn: 'মডার্ন কেয়ার ও বিউটি',
    primaryColor: '#BE123C',
    secondaryColor: '#881337',
    accentColor: '#0284C7',
    backgroundColor: '#FDF4F6',
  },
  {
    id: 'midnight_slate',
    nameBn: 'মিডনাইট স্লেট',
    descBn: 'মিনিমাল প্রো লুক',
    primaryColor: '#0F172A',
    secondaryColor: '#334155',
    accentColor: '#0D9488',
    backgroundColor: '#F4F5F7',
  },
];

export const DEFAULT_THEME_PRESET = PRACHIN_THEME_PRESETS[0];

export function resolveBrandingColors(branding?: {
  primaryColor?: string;
  secondaryColor?: string;
  accentColor?: string;
  backgroundColor?: string;
} | null) {
  const safeHex = (v: string | undefined, fallback: string) =>
    v && /^#[0-9a-fA-F]{3,8}$/.test(v.trim()) ? v.trim() : fallback;
  return {
    primary: safeHex(branding?.primaryColor, DEFAULT_THEME_PRESET.primaryColor),
    secondary: safeHex(branding?.secondaryColor, DEFAULT_THEME_PRESET.secondaryColor),
    accent: safeHex(branding?.accentColor, DEFAULT_THEME_PRESET.accentColor),
    background: safeHex(branding?.backgroundColor, DEFAULT_THEME_PRESET.backgroundColor),
  };
}
