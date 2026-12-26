import type { ProductDTO } from '../data/services.ts';

export type LanguageMode = 'bn' | 'en' | 'bn_en_mix';

export const BRAND_COMPANY_BN = 'মেসার্স প্রাচীন কেয়ার লিমিটেড';
export const BRAND_COMPANY_SHORT_BN = 'প্রাচীন হেলথ কেয়ার';
export const BRAND_SPECIALIST_BN = 'হাকিম আব্দুস সালাম স্যার';
export const BRAND_HOTLINE = '01719397864';
export const BRAND_WHATSAPP = '01758401861';

export const LANGUAGE_MODE_OPTIONS: Array<{
  id: LanguageMode;
  shortLabel: string;
  label: string;
  desc: string;
}> = [
  {
    id: 'bn',
    shortLabel: 'বাংলা (BN)',
    label: 'বাংলা মাত্র (bn)',
    desc: 'শুধু বাংলা শিরোনাম, বিবরণ, ডোজ ও সতর্কতা দেখাবে।',
  },
  {
    id: 'en',
    shortLabel: 'English (EN)',
    label: 'ইংলিশ মাত্র (en)',
    desc: 'শুধু ইংরেজি কপি, ফর্মুলা নাম ও লেবেল দেখাবে।',
  },
  {
    id: 'bn_en_mix',
    shortLabel: 'BN + EN',
    label: 'বাংলা + ইংলিশ একসাথে (bn_en_mix)',
    desc: 'মূল বাংলা লাইনের পাশে/নিচে মার্জিত ইংরেজি কি-টার্ম দেখাবে।',
  },
];

export const SECTION_LABELS = {
  efficacy: { emoji: '⚡', bn: 'কার্যকারিতা', en: 'Key Efficacy' },
  benefits: { emoji: '✅', bn: 'উপকারিতা', en: 'Core Benefits' },
  formula: { emoji: '🧪', bn: 'ফর্মুলা ও উপাদান', en: 'Formula & Actives' },
  dosage: { emoji: '📋', bn: 'ডোজ ও ব্যবহারবিধি', en: 'Dosage & Directions' },
  warning: { emoji: '⚠️', bn: 'সতর্কতা', en: 'Safety Warning' },
} as const;

export function normalizeLangMode(raw?: string | null): LanguageMode {
  if (raw === 'bn' || raw === 'en' || raw === 'bn_en_mix') return raw;
  return 'bn_en_mix';
}

export function formatSectionHeading(
  section: keyof typeof SECTION_LABELS,
  mode: LanguageMode,
): { emoji: string; primary: string; secondary: string } {
  const meta = SECTION_LABELS[section];
  if (mode === 'en') return { emoji: meta.emoji, primary: meta.en, secondary: '' };
  if (mode === 'bn') return { emoji: meta.emoji, primary: meta.bn, secondary: '' };
  return { emoji: meta.emoji, primary: meta.bn, secondary: meta.en };
}

// Strip noisy/repetitive inline emojis so every heading/bullet stays restrained and executive
export function cleanExecutiveText(raw?: string | null): string {
  if (!raw) return '';
  return raw
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function splitBullets(raw?: string | null): string[] {
  const clean = (raw || '')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '')
    .trim();
  if (!clean) return [];
  return clean
    .split(/\r?\n|;|•/)
    .map((s) => s.replace(/^[-*]\s*/, '').trim())
    .filter(Boolean)
    .slice(0, 6);
}

export function extractFormulaAndEfficacy(details?: string | null): {
  formula: string;
  efficacy: string;
} {
  const text = cleanExecutiveText(details);
  if (!text) return { formula: '', efficacy: '' };
  const workIdx = text.indexOf('কাজ:');
  if (workIdx !== -1) {
    const formula = text
      .slice(0, workIdx)
      .replace(/^উপাদান:\s*/, '')
      .trim()
      .replace(/[।.]$/, '');
    const efficacy = text
      .slice(workIdx + 'কাজ:'.length)
      .trim();
    return { formula, efficacy };
  }
  return { formula: '', efficacy: text };
}

export interface ResolvedProductCopy {
  mode: LanguageMode;
  titlePrimary: string;
  titleSecondary: string;
  formulaPrimary: string;
  formulaSecondary: string;
  efficacyPrimary: string;
  efficacySecondary: string;
  benefitsPrimary: string;
  benefitsSecondary: string;
  dosagePrimary: string;
  dosageMax: string;
  dosageNote: string;
  warningText: string;
  warningSecondary: string;
}

const DEFAULT_WARNING_BN =
  'গর্ভাবস্থা, শিশু বা বিশেষ শারীরিক অবস্থায় ব্যবহারের আগে রেজিস্টার্ড চিকিৎসক/হাকিমের পরামর্শ নিন।';
const DEFAULT_WARNING_EN =
  'Consult a registered physician/hakim before use during pregnancy, for children, or with existing conditions.';

export function resolveProductCopy(
  product: Partial<ProductDTO>,
  overrideMode?: LanguageMode | 'product_default',
): ResolvedProductCopy {
  const mode: LanguageMode =
    overrideMode && overrideMode !== 'product_default'
      ? overrideMode
      : normalizeLangMode(product.displayLangMode);

  const parsed = extractFormulaAndEfficacy(product.details);

  const titleBn = cleanExecutiveText(product.titleBn || product.name || '');
  const titleEn = cleanExecutiveText(product.titleEn || '');

  const formulaBn = cleanExecutiveText(product.formulaBn || parsed.formula);
  const formulaEn = cleanExecutiveText(product.formulaEn || '');

  const efficacyBn = cleanExecutiveText(product.efficacyBn || parsed.efficacy || product.shortDesc);
  const efficacyEn = cleanExecutiveText(product.efficacyEn || '');

  const benefitsBn = cleanExecutiveText(product.benefitsBn || product.whyBuy || product.shortDesc);
  const benefitsEn = cleanExecutiveText(product.benefitsEn || '');

  const warningBn = cleanExecutiveText(product.warningBn || DEFAULT_WARNING_BN);
  const warningEn = cleanExecutiveText(product.warningEn || DEFAULT_WARNING_EN);

  const dosageBnPrimary = cleanExecutiveText(product.dosagePrimary || '');
  const dosageBnMax = cleanExecutiveText(product.dosageMax || '');
  const dosageEn = cleanExecutiveText(product.dosageEn || '');

  if (mode === 'en') {
    return {
      mode,
      titlePrimary: titleEn || titleBn,
      titleSecondary: '',
      formulaPrimary: formulaEn || formulaBn,
      formulaSecondary: '',
      efficacyPrimary: efficacyEn || efficacyBn,
      efficacySecondary: '',
      benefitsPrimary: benefitsEn || benefitsBn,
      benefitsSecondary: '',
      dosagePrimary: dosageEn || dosageBnPrimary,
      dosageMax: dosageEn ? '' : dosageBnMax,
      dosageNote: dosageEn ? '' : 'Adjust per physician/hakim guidance.',
      warningText: warningEn || DEFAULT_WARNING_EN,
      warningSecondary: '',
    };
  }

  if (mode === 'bn') {
    return {
      mode,
      titlePrimary: titleBn || titleEn,
      titleSecondary: '',
      formulaPrimary: formulaBn || formulaEn,
      formulaSecondary: '',
      efficacyPrimary: efficacyBn || efficacyEn,
      efficacySecondary: '',
      benefitsPrimary: benefitsBn || benefitsEn,
      benefitsSecondary: '',
      dosagePrimary: dosageBnPrimary,
      dosageMax: dosageBnMax,
      dosageNote: 'রেজিস্টার্ড চিকিৎসক/হাকিমের পরামর্শ অনুযায়ী।',
      warningText: warningBn || DEFAULT_WARNING_BN,
      warningSecondary: '',
    };
  }

  // bn_en_mix
  return {
    mode,
    titlePrimary: titleBn || titleEn,
    titleSecondary: titleEn && titleEn !== titleBn ? titleEn : '',
    formulaPrimary: formulaBn || formulaEn,
    formulaSecondary: formulaEn && formulaEn !== formulaBn ? formulaEn : '',
    efficacyPrimary: efficacyBn || efficacyEn,
    efficacySecondary: efficacyEn && efficacyEn !== efficacyBn ? efficacyEn : '',
    benefitsPrimary: benefitsBn || benefitsEn,
    benefitsSecondary: benefitsEn && benefitsEn !== benefitsBn ? benefitsEn : '',
    dosagePrimary: dosageBnPrimary,
    dosageMax: dosageBnMax,
    dosageNote: dosageEn || 'রেজিস্টার্ড চিকিৎসক/হাকিমের পরামর্শ অনুযায়ী (As advised by physician).',
    warningText: warningBn || DEFAULT_WARNING_BN,
    warningSecondary: warningEn || '',
  };
}
