import React, { useMemo, useState } from 'react';
import {
  Database,
  Download,
  ExternalLink,
  Languages,
  Link2,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { ProductDTO } from '../data/services.ts';
import { optionalAuthFetch } from '../lib/firebase.ts';
import {
  BRAND_COMPANY_BN,
  BRAND_HOTLINE,
  BRAND_SPECIALIST_BN,
  BRAND_WHATSAPP,
  LANGUAGE_MODE_OPTIONS,
  formatSectionHeading,
  normalizeLangMode,
  resolveProductCopy,
  splitBullets,
  type LanguageMode,
} from '../lib/productTypography.ts';

interface AdminSupplementsPanelProps {
  products: ProductDTO[];
  setProducts: React.Dispatch<React.SetStateAction<ProductDTO[]>>;
  guestId: string;
}

interface ParsedBulkItem {
  slug?: string;
  serialNumber?: number;
  name: string;
  formType?: string;
  category?: string;
  price: number;
  oldPrice?: number;
  details?: string;
  dosagePrimary?: string;
  dosageMax?: string;
  dosageEn?: string;
  whyBuy?: string;
  titleBn?: string;
  titleEn?: string;
  formulaBn?: string;
  formulaEn?: string;
  efficacyBn?: string;
  efficacyEn?: string;
  benefitsBn?: string;
  benefitsEn?: string;
  warningBn?: string;
  warningEn?: string;
  displayLangMode?: LanguageMode;
  contactName?: string;
  contactPhone?: string;
  imageUrls?: string[];
  videoUrl?: string;
  businessUrl?: string;
  youtubeUrl?: string;
  facebookUrl?: string;
  tiktokUrl?: string;
  useDirectLinkOnly?: boolean;
  stock?: number;
  active?: boolean;
}

function parseCsvLine(line: string, delimiter: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function parseBulkText(raw: string, fallbackLangMode: LanguageMode): ParsedBulkItem[] {
  const trimmed = raw.trim();
  if (!trimmed) return [];

  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    const parsed = JSON.parse(trimmed);
    const list = Array.isArray(parsed) ? parsed : [parsed];
    return list
      .filter((x) => x && typeof x === 'object' && String(x.name || x.title_bn || x.titleBn || x.title_en || x.titleEn || '').trim())
      .map((x) => ({
        ...x,
        name: String(x.name || x.title_bn || x.titleBn || x.title_en || x.titleEn).trim(),
        price: Number(x.price) || 500,
        displayLangMode: normalizeLangMode(x.displayLangMode || x.display_lang_mode || fallbackLangMode),
      }));
  }

  const lines = trimmed
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return [];

  const delimiter = lines[0].includes('|') ? '|' : ',';
  const firstCols = parseCsvLine(lines[0], delimiter).map((c) => c.toLowerCase());
  const hasHeader =
    firstCols.includes('name') ||
    firstCols.includes('slug') ||
    firstCols.includes('price') ||
    firstCols.includes('serial') ||
    firstCols.includes('title_bn') ||
    firstCols.includes('display_lang_mode');

  const dataLines = hasHeader ? lines.slice(1) : lines;

  return dataLines
    .map((line) => {
      const cols = parseCsvLine(line, delimiter);
      if (hasHeader) {
        const obj: Record<string, string> = {};
        firstCols.forEach((h, i) => {
          obj[h] = cols[i] ?? '';
        });
        const name = (obj.name || obj.title_bn || obj.titlebn || obj.title_en || obj.titleen || '').trim();
        if (!name) return null;
        return {
          slug: obj.slug || undefined,
          serialNumber: obj.serial || obj.serialnumber ? Number(obj.serial || obj.serialnumber) : undefined,
          name,
          titleBn: obj.title_bn || obj.titlebn || name,
          titleEn: obj.title_en || obj.titleen || undefined,
          formulaBn: obj.formula_bn || obj.formulabn || undefined,
          formulaEn: obj.formula_en || obj.formulaen || undefined,
          efficacyBn: obj.efficacy_bn || obj.efficacybn || undefined,
          efficacyEn: obj.efficacy_en || obj.efficacyen || undefined,
          benefitsBn: obj.benefits_bn || obj.benefitsbn || undefined,
          benefitsEn: obj.benefits_en || obj.benefitsen || undefined,
          dosageEn: obj.dosage_en || obj.dosageen || undefined,
          warningBn: obj.warning_bn || obj.warningbn || undefined,
          warningEn: obj.warning_en || obj.warningen || undefined,
          displayLangMode: normalizeLangMode(
            obj.display_lang_mode || obj.displaylangmode || fallbackLangMode,
          ),
          formType: obj.formtype || obj.form || undefined,
          category: obj.category || 'ফুড সাপ্লিমেন্ট',
          price: Number(obj.price) || 500,
          oldPrice: obj.oldprice ? Number(obj.oldprice) : undefined,
          details: obj.details || undefined,
          dosagePrimary: obj.dosageprimary || obj.dosage_primary || undefined,
          dosageMax: obj.dosagemax || obj.dosage_max || undefined,
          whyBuy: obj.whybuy || obj.why_buy || undefined,
          imageUrls: obj.imageurls || obj.image_urls
            ? (obj.imageurls || obj.image_urls)
                .split(';')
                .flatMap((s) => s.split(','))
                .map((s) => s.trim())
                .filter(Boolean)
            : [],
          videoUrl: obj.videourl || obj.video_url || undefined,
          businessUrl: obj.businessurl || obj.business_url || undefined,
          youtubeUrl: obj.youtubeurl || obj.youtube_url || undefined,
          facebookUrl: obj.facebookurl || obj.facebook_url || undefined,
          tiktokUrl: obj.tiktokurl || obj.tiktok_url || undefined,
          stock: obj.stock ? Number(obj.stock) : undefined,
          active: obj.active ? obj.active.toLowerCase() !== 'false' && obj.active !== '0' : true,
        } as ParsedBulkItem;
      }

      // Positional pipe/CSV format
      const [
        slug,
        name,
        formType,
        price,
        oldPrice,
        details,
        dosagePrimary,
        dosageMax,
        whyBuy,
        imageUrls,
        videoUrl,
        businessUrl,
        langMode,
      ] = cols;
      if (!name) return null;
      return {
        slug: slug || undefined,
        name,
        titleBn: name,
        formType: formType || 'ট্যাবলেট',
        category: 'ফুড সাপ্লিমেন্ট',
        price: Number(price) || 500,
        oldPrice: Number(oldPrice) || undefined,
        details: details || '',
        dosagePrimary: dosagePrimary || '',
        dosageMax: dosageMax || '',
        whyBuy: whyBuy || '',
        displayLangMode: normalizeLangMode(langMode || fallbackLangMode),
        imageUrls: imageUrls
          ? imageUrls
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean)
          : [],
        videoUrl: videoUrl || '',
        businessUrl: businessUrl || '',
        active: true,
      } as ParsedBulkItem;
    })
    .filter((item): item is ParsedBulkItem => item !== null);
}

function ProductEditModal({
  product,
  onSave,
  onClose,
}: {
  product: ProductDTO;
  onSave: (id: number, payload: Partial<ProductDTO>) => Promise<void>;
  onClose: () => void;
}) {
  const [name, setName] = useState(product.name);
  const [displayLangMode, setDisplayLangMode] = useState<LanguageMode>(
    normalizeLangMode(product.displayLangMode),
  );
  const [titleBn, setTitleBn] = useState(product.titleBn || product.name);
  const [titleEn, setTitleEn] = useState(product.titleEn || '');
  const [formulaBn, setFormulaBn] = useState(product.formulaBn || '');
  const [formulaEn, setFormulaEn] = useState(product.formulaEn || '');
  const [efficacyBn, setEfficacyBn] = useState(product.efficacyBn || '');
  const [efficacyEn, setEfficacyEn] = useState(product.efficacyEn || '');
  const [benefitsBn, setBenefitsBn] = useState(product.benefitsBn || product.whyBuy || '');
  const [benefitsEn, setBenefitsEn] = useState(product.benefitsEn || '');
  const [warningBn, setWarningBn] = useState(product.warningBn || '');
  const [warningEn, setWarningEn] = useState(product.warningEn || '');
  const [dosageEn, setDosageEn] = useState(product.dosageEn || '');

  const [formType, setFormType] = useState(product.formType || '');
  const [category, setCategory] = useState(product.category || 'ফুড সাপ্লিমেন্ট');
  const [price, setPrice] = useState(String(product.price));
  const [oldPrice, setOldPrice] = useState(String(product.oldPrice));
  const [stock, setStock] = useState(String(product.stock));
  const [details, setDetails] = useState(product.details || '');
  const [dosagePrimary, setDosagePrimary] = useState(product.dosagePrimary || '');
  const [dosageMax, setDosageMax] = useState(product.dosageMax || '');
  const [whyBuy, setWhyBuy] = useState(product.whyBuy || '');
  const [contactName, setContactName] = useState(product.contactName || BRAND_SPECIALIST_BN);
  const [contactPhone, setContactPhone] = useState(product.contactPhone || BRAND_WHATSAPP);
  const [imageUrls, setImageUrls] = useState<string[]>(
    Array.isArray(product.imageUrls) && product.imageUrls.length > 0 ? [...product.imageUrls] : [''],
  );
  const [imageDescriptions, setImageDescriptions] = useState<string[]>(() => {
    const base = Array.isArray(product.imageDescriptions) ? [...product.imageDescriptions] : [];
    while (base.length < 3) base.push('');
    return base.slice(0, 3);
  });
  const [useDirectLinkOnly, setUseDirectLinkOnly] = useState(Boolean(product.useDirectLinkOnly));
  const [videoUrl, setVideoUrl] = useState(product.videoUrl || '');
  const [youtubeUrl, setYoutubeUrl] = useState(product.youtubeUrl || '');
  const [facebookUrl, setFacebookUrl] = useState(product.facebookUrl || '');
  const [tiktokUrl, setTiktokUrl] = useState(product.tiktokUrl || '');
  const [businessUrl, setBusinessUrl] = useState(product.businessUrl || '');
  const [extraLinks, setExtraLinks] = useState<Array<{ label: string; url: string }>>(
    Array.isArray(product.extraLinks) ? [...product.extraLinks] : [],
  );
  const [active, setActive] = useState(product.active !== false);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');

  const previewCopy = resolveProductCopy(
    {
      ...product,
      name,
      titleBn,
      titleEn,
      formulaBn,
      formulaEn,
      efficacyBn,
      efficacyEn,
      benefitsBn,
      benefitsEn,
      dosagePrimary,
      dosageMax,
      dosageEn,
      warningBn,
      warningEn,
      details,
      whyBuy,
      displayLangMode,
    },
    displayLangMode,
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    setSaving(true);
    try {
      await onSave(product.id, {
        name: (titleBn || name).trim(),
        titleBn: titleBn.trim(),
        titleEn: titleEn.trim(),
        formulaBn: formulaBn.trim(),
        formulaEn: formulaEn.trim(),
        efficacyBn: efficacyBn.trim(),
        efficacyEn: efficacyEn.trim(),
        benefitsBn: benefitsBn.trim(),
        benefitsEn: benefitsEn.trim(),
        dosageEn: dosageEn.trim(),
        warningBn: warningBn.trim(),
        warningEn: warningEn.trim(),
        displayLangMode,
        formType: formType.trim(),
        category: category.trim(),
        price: Math.max(1, Number(price) || product.price),
        oldPrice: Math.max(Number(price) || product.price, Number(oldPrice) || Number(price) || product.price),
        stock: Math.max(0, Number(stock) || 0),
        details: details.trim(),
        dosagePrimary: dosagePrimary.trim(),
        dosageMax: dosageMax.trim(),
        whyBuy: (benefitsBn || whyBuy).trim(),
        contactName: contactName.trim(),
        contactPhone: contactPhone.trim(),
        imageUrls: imageUrls.map((u) => u.trim()).filter(Boolean),
        imageDescriptions: imageDescriptions.map((d) => d.trim()).filter(Boolean),
        useDirectLinkOnly,
        videoUrl: videoUrl.trim(),
        youtubeUrl: youtubeUrl.trim(),
        facebookUrl: facebookUrl.trim(),
        tiktokUrl: tiktokUrl.trim(),
        businessUrl: businessUrl.trim(),
        extraLinks: extraLinks.filter((l) => l.url.trim()),
        active,
      });
      onClose();
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'আপডেট করতে সমস্যা হয়েছে।');
    } finally {
      setSaving(false);
    }
  };

  const effHead = formatSectionHeading('efficacy', displayLangMode);
  const benHead = formatSectionHeading('benefits', displayLangMode);
  const formHead = formatSectionHeading('formula', displayLangMode);
  const doseHead = formatSectionHeading('dosage', displayLangMode);
  const warnHead = formatSectionHeading('warning', displayLangMode);

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl bg-white rounded-2xl shadow-2xl border border-slate-200 max-h-[92vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4 shrink-0 bg-slate-50">
          <div>
            <h3 className="text-lg font-bold text-slate-900">
              পণ্য এডিট: {product.serialNumber > 0 ? `#${product.serialNumber} ` : ''}
              {product.name}
            </h3>
            <p className="text-xs text-slate-500 font-mono">{product.slug}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-lg hover:bg-slate-200 flex items-center justify-center text-slate-600"
            aria-label="বন্ধ করুন"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 sm:p-6 overflow-y-auto thin-scroll space-y-5">
          {/* Status + 3-Language Mode Selector */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="flex items-center justify-between bg-slate-50 border border-slate-200 rounded-xl px-4 py-3">
              <div>
                <p className="text-sm font-bold text-slate-900">কাস্টমার সাইটে দৃশ্যমান</p>
                <p className="text-xs text-slate-500">বন্ধ করলে ক্যাটালগ থেকে লুকানো থাকবে।</p>
              </div>
              <button
                type="button"
                onClick={() => setActive((v) => !v)}
                className={`px-4 py-2 rounded-lg text-xs font-bold transition-colors ${
                  active ? 'bg-emerald-600 text-white' : 'bg-slate-300 text-slate-800'
                }`}
              >
                {active ? 'চালু (ON)' : 'বন্ধ (OFF)'}
              </button>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                <Languages className="w-4 h-4 text-[#0F766E]" /> ভাষা প্রদর্শন মোড (Language Mode)
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {LANGUAGE_MODE_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setDisplayLangMode(opt.id)}
                    className={`py-1.5 px-2 rounded-lg text-[11px] font-bold transition-colors border ${
                      displayLangMode === opt.id
                        ? 'bg-[#8E1B31] text-white border-[#8E1B31]'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {opt.shortLabel}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Bilingual Titles */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                বাংলা শিরোনাম (title_bn) *
              </label>
              <input
                required
                type="text"
                value={titleBn}
                onChange={(e) => {
                  setTitleBn(e.target.value);
                  setName(e.target.value);
                }}
                className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                ইংরেজি শিরোনাম (title_en)
              </label>
              <input
                type="text"
                value={titleEn}
                onChange={(e) => setTitleEn(e.target.value)}
                placeholder="e.g. Daily Multivitamin"
                className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">ধরন (Form)</label>
              <input
                type="text"
                value={formType}
                onChange={(e) => setFormType(e.target.value)}
                placeholder="ট্যাবলেট / ক্যাপসুল"
                className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">বিক্রয় মূল্য (৳)</label>
              <input
                required
                type="number"
                min={1}
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">আগের মূল্য (৳)</label>
              <input
                type="number"
                min={1}
                value={oldPrice}
                onChange={(e) => setOldPrice(e.target.value)}
                className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">স্টক</label>
              <input
                type="number"
                min={0}
                value={stock}
                onChange={(e) => setStock(e.target.value)}
                className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">ক্যাটাগরি</label>
              <input
                type="text"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm"
              />
            </div>
          </div>

          {/* Bilingual Structured Copy Fields */}
          <div className="border-t border-slate-200 pt-4 space-y-4">
            <h4 className="text-sm font-bold text-slate-900">
              দ্বিভাষিক কপি সেকশন (স্মার্ট ও পরিমিত ইমোজি ফরম্যাটারসহ)
            </h4>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  🧪 ফর্মুলা ও উপাদান বাংলা (formula_bn)
                </label>
                <textarea
                  rows={2}
                  value={formulaBn}
                  onChange={(e) => setFormulaBn(e.target.value)}
                  placeholder="স্ট্যান্ডার্ডাইজড ভেষজ নির্যাস ও প্রাকৃতিক খাদ্য উপাদান..."
                  className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm leading-[1.65]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  🧪 Formula & Actives English (formula_en)
                </label>
                <textarea
                  rows={2}
                  value={formulaEn}
                  onChange={(e) => setFormulaEn(e.target.value)}
                  placeholder="Standardized herbal extracts & essential nutrients..."
                  className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm leading-[1.65]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  ⚡ কার্যকারিতা বাংলা (efficacy_bn)
                </label>
                <textarea
                  rows={2}
                  value={efficacyBn}
                  onChange={(e) => setEfficacyBn(e.target.value)}
                  placeholder="দৈহিক শক্তি ও ভারসাম্য বজায় রাখতে সহায়ক।"
                  className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm leading-[1.65]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  ⚡ Key Efficacy English (efficacy_en)
                </label>
                <textarea
                  rows={2}
                  value={efficacyEn}
                  onChange={(e) => setEfficacyEn(e.target.value)}
                  placeholder="Supports daily energy, stamina and nutritional balance."
                  className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm leading-[1.65]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  ✅ উপকারিতা বাংলা (benefits_bn — নতুন লাইন বা ; দিয়ে বুলেট)
                </label>
                <textarea
                  rows={2}
                  value={benefitsBn}
                  onChange={(e) => {
                    setBenefitsBn(e.target.value);
                    setWhyBuy(e.target.value);
                  }}
                  placeholder="নিয়মিত ব্যবহারে ক্লান্তি কমায়; খাদ্যতালিকার ঘাটতি পূরণ করে"
                  className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm leading-[1.65]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  ✅ Core Benefits English (benefits_en)
                </label>
                <textarea
                  rows={2}
                  value={benefitsEn}
                  onChange={(e) => setBenefitsEn(e.target.value)}
                  placeholder="Reduces fatigue; helps fill daily dietary gaps"
                  className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm leading-[1.65]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">📋 প্রাথমিক ডোজ (BN)</label>
                <input
                  type="text"
                  value={dosagePrimary}
                  onChange={(e) => setDosagePrimary(e.target.value)}
                  className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">📋 সর্বোচ্চ ডোজ (BN)</label>
                <input
                  type="text"
                  value={dosageMax}
                  onChange={(e) => setDosageMax(e.target.value)}
                  className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">📋 Dosage Directions (EN)</label>
                <input
                  type="text"
                  value={dosageEn}
                  onChange={(e) => setDosageEn(e.target.value)}
                  placeholder="1 tablet daily after meal"
                  className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  ⚠️ সতর্কতা বাংলা (warning_bn)
                </label>
                <input
                  type="text"
                  value={warningBn}
                  onChange={(e) => setWarningBn(e.target.value)}
                  placeholder="গর্ভাবস্থা, শিশু বা বিশেষ অবস্থায় ব্যবহারের আগে পরামর্শ নিন।"
                  className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  ⚠️ Safety Warning English (warning_en)
                </label>
                <input
                  type="text"
                  value={warningEn}
                  onChange={(e) => setWarningEn(e.target.value)}
                  placeholder="Consult a physician before use if pregnant or nursing."
                  className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                সাধারণ বিবরণ / ব্যাকআপ টেক্সট (details)
              </label>
              <textarea
                rows={2}
                value={details}
                onChange={(e) => setDetails(e.target.value)}
                className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs leading-[1.65]"
              />
            </div>

            {/* Live Executive Typography Preview */}
            <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 space-y-2.5 leading-[1.65]">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200">
                <span className="text-[11px] font-bold text-[#0F766E]">
                  লাইভ প্রিভিউ ({displayLangMode})
                </span>
                <span className="text-[11px] text-slate-500">
                  {BRAND_COMPANY_BN} · {BRAND_SPECIALIST_BN}
                </span>
              </div>
              <div>
                <p className="text-base font-bold text-slate-900">{previewCopy.titlePrimary}</p>
                {previewCopy.titleSecondary && (
                  <p className="text-xs text-slate-500 font-medium">{previewCopy.titleSecondary}</p>
                )}
              </div>
              {previewCopy.efficacyPrimary && (
                <div className="text-xs text-slate-800">
                  <span className="font-bold text-slate-900">
                    {effHead.emoji} {effHead.primary}
                    {effHead.secondary ? (
                      <span className="text-slate-500 font-medium"> — {effHead.secondary}</span>
                    ) : null}
                    :{' '}
                  </span>
                  {previewCopy.efficacyPrimary}
                </div>
              )}
              {previewCopy.benefitsPrimary && (
                <div className="text-xs text-slate-800">
                  <span className="font-bold text-slate-900">
                    {benHead.emoji} {benHead.primary}
                    {benHead.secondary ? (
                      <span className="text-slate-500 font-medium"> — {benHead.secondary}</span>
                    ) : null}
                    :{' '}
                  </span>
                  {splitBullets(previewCopy.benefitsPrimary).join(' • ')}
                </div>
              )}
              {previewCopy.formulaPrimary && (
                <div className="text-xs text-slate-700">
                  <span className="font-bold text-slate-900">
                    {formHead.emoji} {formHead.primary}
                    {formHead.secondary ? (
                      <span className="text-slate-500 font-medium"> — {formHead.secondary}</span>
                    ) : null}
                    :{' '}
                  </span>
                  {previewCopy.formulaPrimary}
                </div>
              )}
              <div className="text-xs text-slate-700">
                <span className="font-bold text-slate-900">
                  {doseHead.emoji} {doseHead.primary}
                  {doseHead.secondary ? (
                    <span className="text-slate-500 font-medium"> — {doseHead.secondary}</span>
                  ) : null}
                  :{' '}
                </span>
                {previewCopy.dosagePrimary || '—'}
                {previewCopy.dosageMax ? ` | ${previewCopy.dosageMax}` : ''}
              </div>
              <div className="text-[11px] text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                <strong>
                  {warnHead.emoji} {warnHead.primary}
                  {warnHead.secondary ? ` / ${warnHead.secondary}` : ''}:
                </strong>{' '}
                {previewCopy.warningText}
              </div>
              <p className="text-[11px] text-slate-600 font-mono">
                হটলাইন: {BRAND_HOTLINE} | কল/হোয়াটসঅ্যাপ: {BRAND_WHATSAPP}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">বিশেষজ্ঞ / যোগাযোগের নাম</label>
              <input
                type="text"
                value={contactName}
                onChange={(e) => setContactName(e.target.value)}
                className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">সরাসরি কল/হোয়াটসঅ্যাপ নম্বর</label>
              <input
                type="text"
                value={contactPhone}
                onChange={(e) => setContactPhone(e.target.value)}
                className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-sm font-mono"
              />
            </div>
          </div>

          {/* Multiple Images */}
          <div className="border-t border-slate-200 pt-4 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-bold text-slate-900">একাধিক ছবির লিংক (URL)</h4>
              <button
                type="button"
                onClick={() => setImageUrls((prev) => [...prev, ''])}
                className="text-xs font-semibold text-[#0F766E] hover:underline flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" /> ছবি যোগ করুন
              </button>
            </div>
            {imageUrls.map((url, idx) => (
              <div key={idx} className="flex gap-2">
                <input
                  type="url"
                  value={url}
                  onChange={(e) =>
                    setImageUrls((prev) => prev.map((v, i) => (i === idx ? e.target.value : v)))
                  }
                  placeholder={`ছবি ${idx + 1} এর লিংক (https://...)`}
                  className="flex-1 border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono"
                />
                {imageUrls.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setImageUrls((prev) => prev.filter((_, i) => i !== idx))}
                    className="px-2.5 rounded-xl bg-rose-50 text-rose-700 hover:bg-rose-100"
                    aria-label="মুছুন"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            ))}
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 bg-amber-50 border border-amber-200 rounded-xl p-3 cursor-pointer">
              <input
                type="checkbox"
                checked={useDirectLinkOnly}
                onChange={(e) => setUseDirectLinkOnly(e.target.checked)}
                className="w-4 h-4 accent-[#8E1B31]"
              />
              ছবি ছাড়া সরাসরি ব্যবসায়িক লিংক (Direct Business Link) প্রধানভাবে দেখান
            </label>
          </div>

          {/* 3-angle descriptions */}
          <div className="space-y-2">
            <h4 className="text-sm font-bold text-slate-900">৩-অ্যাঙ্গেল ছবির বিবরণ (যখন ছবি না থাকবে)</h4>
            {imageDescriptions.map((desc, idx) => (
              <input
                key={idx}
                type="text"
                value={desc}
                onChange={(e) =>
                  setImageDescriptions((prev) =>
                    prev.map((v, i) => (i === idx ? e.target.value : v)),
                  )
                }
                placeholder={`ছবি ${idx + 1} এর বিবরণ`}
                className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs"
              />
            ))}
          </div>

          {/* Business & Video & Social Links */}
          <div className="border-t border-slate-200 pt-4 space-y-3">
            <h4 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <Link2 className="w-4 h-4 text-[#0F766E]" /> অনলাইন বিজনেস, ভিডিও ও সোশ্যাল প্ল্যাটফর্ম লিংক
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="url"
                value={businessUrl}
                onChange={(e) => setBusinessUrl(e.target.value)}
                placeholder="ব্যবসায়িক ওয়েবসাইট / শপ লিংক (https://...)"
                className="border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono"
              />
              <input
                type="url"
                value={videoUrl}
                onChange={(e) => setVideoUrl(e.target.value)}
                placeholder="ভিডিও লিংক (https://...)"
                className="border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono"
              />
              <input
                type="url"
                value={youtubeUrl}
                onChange={(e) => setYoutubeUrl(e.target.value)}
                placeholder="YouTube লিংক"
                className="border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono"
              />
              <input
                type="url"
                value={facebookUrl}
                onChange={(e) => setFacebookUrl(e.target.value)}
                placeholder="Facebook লিংক"
                className="border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono"
              />
              <input
                type="url"
                value={tiktokUrl}
                onChange={(e) => setTiktokUrl(e.target.value)}
                placeholder="TikTok লিংক"
                className="border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono sm:col-span-2"
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-600">অতিরিক্ত কাস্টম প্ল্যাটফর্ম লিংক</span>
                <button
                  type="button"
                  onClick={() => setExtraLinks((prev) => [...prev, { label: '', url: '' }])}
                  className="text-xs font-semibold text-[#0F766E] hover:underline flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" /> লিংক যোগ করুন
                </button>
              </div>
              {extraLinks.map((lnk, idx) => (
                <div key={idx} className="flex gap-2">
                  <input
                    type="text"
                    value={lnk.label}
                    onChange={(e) =>
                      setExtraLinks((prev) =>
                        prev.map((v, i) => (i === idx ? { ...v, label: e.target.value } : v)),
                      )
                    }
                    placeholder="নাম (যেমন: Daraz / Instagram)"
                    className="w-40 border border-slate-300 rounded-xl px-3 py-2 text-xs"
                  />
                  <input
                    type="url"
                    value={lnk.url}
                    onChange={(e) =>
                      setExtraLinks((prev) =>
                        prev.map((v, i) => (i === idx ? { ...v, url: e.target.value } : v)),
                      )
                    }
                    placeholder="https://..."
                    className="flex-1 border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => setExtraLinks((prev) => prev.filter((_, i) => i !== idx))}
                    className="px-2.5 rounded-xl bg-rose-50 text-rose-700 hover:bg-rose-100"
                    aria-label="মুছুন"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {err && <p className="text-xs text-red-700 bg-red-50 rounded-xl px-3 py-2">{err}</p>}

          <div className="flex gap-3 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-sm font-semibold"
            >
              বাতিল
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex-1 py-2.5 rounded-xl bg-[#8E1B31] hover:bg-[#6C1223] disabled:opacity-60 text-white text-sm font-bold"
            >
              {saving ? 'সেভ হচ্ছে...' : 'সব আপডেট সেভ করুন'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function AdminSupplementsPanel({
  products,
  setProducts,
  guestId,
}: AdminSupplementsPanelProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'on' | 'off'>('all');
  const [pageSize, setPageSize] = useState(30);
  const [editing, setEditing] = useState<ProductDTO | null>(null);
  const [togglingId, setTogglingId] = useState<number | null>(null);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkText, setBulkText] = useState('');
  const [bulkLangMode, setBulkLangMode] = useState<LanguageMode>('bn_en_mix');
  const [bulkLoading, setBulkLoading] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products
      .filter((p) => {
        const matchStatus =
          statusFilter === 'all' || (statusFilter === 'on' ? p.active !== false : p.active === false);
        const matchQ =
          !q ||
          p.name.toLowerCase().includes(q) ||
          (p.titleEn || '').toLowerCase().includes(q) ||
          p.slug.toLowerCase().includes(q) ||
          (p.formType || '').toLowerCase().includes(q) ||
          String(p.serialNumber || '').includes(q);
        return matchStatus && matchQ;
      })
      .sort((a, b) => {
        const sa = a.serialNumber > 0 ? a.serialNumber : 99999;
        const sb = b.serialNumber > 0 ? b.serialNumber : 99999;
        if (sa !== sb) return sa - sb;
        return a.id - b.id;
      });
  }, [products, search, statusFilter]);

  const activeCount = products.filter((p) => p.active !== false).length;
  const visible = filtered.slice(0, pageSize);

  const handleToggleActive = async (p: ProductDTO) => {
    setMsg('');
    setErr('');
    setTogglingId(p.id);
    try {
      const resp = await optionalAuthFetch(`/api/products/${p.id}`, {
        method: 'PATCH',
        headers: { 'x-guest-id': guestId },
        body: JSON.stringify({ active: !(p.active !== false), guestId }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'স্ট্যাটাস পরিবর্তন করা যায়নি।');
      setProducts((prev) => prev.map((row) => (row.id === p.id ? data.product : row)));
      setMsg(`"${p.name}" এখন ${data.product.active ? 'চালু (ON)' : 'বন্ধ (OFF)'} করা হয়েছে।`);
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'নেটওয়ার্ক সমস্যা।');
    } finally {
      setTogglingId(null);
    }
  };

  const handleSaveEdit = async (id: number, payload: Partial<ProductDTO>) => {
    const resp = await optionalAuthFetch(`/api/products/${id}`, {
      method: 'PATCH',
      headers: { 'x-guest-id': guestId },
      body: JSON.stringify({ ...payload, guestId }),
    });
    const data = await resp.json();
    if (!resp.ok) throw new Error(data.error || 'আপডেট সেভ করা যায়নি।');
    setProducts((prev) => prev.map((row) => (row.id === id ? data.product : row)));
    setMsg(`"${data.product.name}" সফলভাবে আপডেট হয়েছে (${data.product.displayLangMode || 'bn_en_mix'})।`);
  };

  const handleSeed100 = async () => {
    setMsg('');
    setErr('');
    setSeeding(true);
    try {
      const resp = await optionalAuthFetch('/api/products/seed-supplements', {
        method: 'POST',
        headers: { 'x-guest-id': guestId },
        body: JSON.stringify({ guestId }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'সিড করা যায়নি।');
      if (Array.isArray(data.products)) setProducts(data.products);
      setMsg(`১০০টি ফুড সাপ্লিমেন্ট সফলভাবে নিশ্চিত করা হয়েছে (মোট পণ্য: ${data.total})।`);
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'সার্ভারের সাথে সংযোগ ব্যর্থ।');
    } finally {
      setSeeding(false);
    }
  };

  const handleDownloadBackupCsv = () => {
    const header =
      'slug,serial,title_bn,title_en,formType,category,price,oldPrice,formula_bn,formula_en,efficacy_bn,efficacy_en,benefits_bn,benefits_en,dosagePrimary,dosageMax,dosage_en,warning_bn,warning_en,display_lang_mode,imageUrls,videoUrl,businessUrl,stock,active';
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = products.map((p) =>
      [
        esc(p.slug),
        p.serialNumber || 0,
        esc(p.titleBn || p.name),
        esc(p.titleEn || ''),
        esc(p.formType),
        esc(p.category),
        p.price,
        p.oldPrice,
        esc(p.formulaBn || ''),
        esc(p.formulaEn || ''),
        esc(p.efficacyBn || ''),
        esc(p.efficacyEn || ''),
        esc(p.benefitsBn || p.whyBuy),
        esc(p.benefitsEn || ''),
        esc(p.dosagePrimary),
        esc(p.dosageMax),
        esc(p.dosageEn || ''),
        esc(p.warningBn || ''),
        esc(p.warningEn || ''),
        esc(p.displayLangMode || 'bn_en_mix'),
        esc((p.imageUrls || []).join(';')),
        esc(p.videoUrl),
        esc(p.businessUrl),
        p.stock,
        p.active !== false,
      ].join(','),
    );
    const csv = '\uFEFF' + [header, ...rows].join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
    a.download = 'prachin360-bilingual-products-backup.csv';
    a.click();
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setBulkText(String(reader.result || ''));
      setBulkOpen(true);
    };
    reader.readAsText(file);
  };

  const handleBulkSubmit = async () => {
    setMsg('');
    setErr('');
    let items: ParsedBulkItem[] = [];
    try {
      items = parseBulkText(bulkText, bulkLangMode);
    } catch {
      setErr('ফাইল বা টেক্সটের ফরম্যাট সঠিক নয়। CSV, JSON অথবা পাইপ (|) আলাদা লাইন ব্যবহার করুন।');
      return;
    }
    if (items.length === 0) {
      setErr('কমপক্ষে একটি সঠিক পণ্যের লাইন দিন।');
      return;
    }
    setBulkLoading(true);
    try {
      const resp = await optionalAuthFetch('/api/products/bulk', {
        method: 'POST',
        headers: { 'x-guest-id': guestId },
        body: JSON.stringify({ items, defaultLangMode: bulkLangMode, guestId }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'বাল্ক আপডেট ব্যর্থ হয়েছে।');
      if (Array.isArray(data.products)) setProducts(data.products);
      setMsg(`এক ক্লিকে ${data.processed} টি প্রোডাক্ট আপডেট/যুক্ত হয়েছে! (মোট: ${data.total} টি)`);
      setBulkText('');
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'সংযোগ ব্যর্থ হয়েছে।');
    } finally {
      setBulkLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      {msg && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs sm:text-sm px-4 py-3 rounded-xl">
          {msg}
        </div>
      )}
      {err && (
        <div className="bg-rose-50 border border-rose-200 text-rose-900 text-xs sm:text-sm px-4 py-3 rounded-xl">
          {err}
        </div>
      )}

      {/* Action Toolbar */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-slate-900">
            ফুড সাপ্লিমেন্ট ও প্রোডাক্ট কন্ট্রোল ({products.length} টি)
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            সক্রিয়: <span className="font-mono font-bold text-emerald-700">{activeCount}</span> · বন্ধ:{' '}
            <span className="font-mono font-bold text-slate-700">{products.length - activeCount}</span> ·
            ৩-ভাষা মোড (`bn`, `en`, `bn_en_mix`) ও পেন্সিল এডিটর যুক্ত।
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleSeed100}
            disabled={seeding}
            className="px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-xs font-semibold flex items-center gap-1.5"
          >
            <Database className="w-3.5 h-3.5" />
            {seeding ? 'সিড হচ্ছে...' : '১০০টি সাপ্লিমেন্ট সিড করুন'}
          </button>
          <button
            type="button"
            onClick={handleDownloadBackupCsv}
            className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-900 text-xs font-semibold flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" /> CSV টেমপ্লেট / ব্যাকআপ
          </button>
          <button
            type="button"
            onClick={() => setBulkOpen((v) => !v)}
            className="px-3.5 py-2 rounded-xl bg-[#8E1B31] hover:bg-[#6C1223] text-white text-xs font-semibold flex items-center gap-1.5"
          >
            <Upload className="w-3.5 h-3.5" /> বাল্ক ইমপোর্ট (২,০০০+)
          </button>
        </div>
      </div>

      {/* Bulk Import Drawer */}
      {bulkOpen && (
        <div className="bg-white rounded-2xl border-2 border-dashed border-[#8E1B31]/40 p-5 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-bold text-slate-900">
                এক ক্লিকে ২,০০০+ প্রোডাক্ট আপডেট / ইমপোর্ট (৩-ভাষা সাপোর্টসহ)
              </h4>
              <p className="text-xs text-slate-500 mt-0.5">
                CSV হেডার: `title_bn`, `title_en`, `formula_bn`, `formula_en`, `benefits_bn`, `benefits_en`, `display_lang_mode`
              </p>
            </div>
            <label className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5 w-fit">
              <Upload className="w-3.5 h-3.5" /> ফাইল বাছুন (.csv / .json)
              <input
                type="file"
                accept=".csv,.json,.txt"
                onChange={handleFileUpload}
                className="hidden"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2">
            <span className="text-xs font-semibold text-slate-700 flex items-center gap-1">
              <Languages className="w-3.5 h-3.5 text-[#0F766E]" /> ডিফল্ট ভাষা মোড:
            </span>
            {LANGUAGE_MODE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setBulkLangMode(opt.id)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                  bulkLangMode === opt.id
                    ? 'bg-[#8E1B31] text-white border-[#8E1B31]'
                    : 'bg-white text-slate-700 border-slate-200'
                }`}
              >
                {opt.shortLabel}
              </button>
            ))}
          </div>

          <p className="text-[11px] font-mono bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-slate-600 overflow-x-auto">
            slug,title_bn,title_en,price,oldPrice,formula_bn,formula_en,benefits_bn,benefits_en,display_lang_mode
          </p>
          <textarea
            rows={5}
            value={bulkText}
            onChange={(e) => setBulkText(e.target.value)}
            placeholder="supplement-001,ডেইলি মাল্টিভিটামিন,Daily Multivitamin,550,688,ভিটামিন A-E ও B-কমপ্লেক্স,Essential Vitamins A-E & B-Complex,ক্লান্তি দূর করে,Boosts daily vitality,bn_en_mix"
            className="w-full border border-slate-300 rounded-xl p-3 text-xs font-mono"
          />
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleBulkSubmit}
              disabled={bulkLoading}
              className="px-5 py-2.5 rounded-xl bg-[#8E1B31] hover:bg-[#6C1223] disabled:opacity-60 text-white text-xs font-bold"
            >
              {bulkLoading ? 'আপডেট হচ্ছে...' : 'এক ক্লিকে আপডেট/ইমপোর্ট করুন'}
            </button>
            <button
              type="button"
              onClick={() => setBulkOpen(false)}
              className="px-4 py-2.5 rounded-xl bg-slate-100 text-slate-700 text-xs font-semibold"
            >
              বন্ধ করুন
            </button>
          </div>
        </div>
      )}

      {/* Search & Filter */}
      <div className="bg-white rounded-2xl border border-slate-200 p-3 flex flex-col sm:flex-row gap-2.5">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="নাম, English title, ক্রমিক নম্বর বা স্লাগ লিখে খুঁজুন..."
            className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-9 pr-3 py-2 text-sm"
          />
        </div>
        <div className="flex gap-1.5">
          {(
            [
              ['all', 'সবগুলো'],
              ['on', 'চালু'],
              ['off', 'বন্ধ'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setStatusFilter(id)}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold ${
                statusFilter === id
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Product Control List */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
              <tr>
                <th className="px-4 py-3 font-semibold">#</th>
                <th className="px-4 py-3 font-semibold">পণ্য ও ভাষা মোড</th>
                <th className="px-4 py-3 font-semibold">মূল্য</th>
                <th className="px-4 py-3 font-semibold">ছবি</th>
                <th className="px-4 py-3 font-semibold text-right">চালু/বন্ধ ও এডিট</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visible.map((p) => {
                const isOn = p.active !== false;
                const langMode = normalizeLangMode(p.displayLangMode);
                const linkCount = [
                  p.businessUrl,
                  p.videoUrl,
                  p.youtubeUrl,
                  p.facebookUrl,
                  p.tiktokUrl,
                  ...(p.extraLinks || []).map((l) => l.url),
                ].filter(Boolean).length;
                return (
                  <tr key={p.id} className={!isOn ? 'bg-slate-50/80 opacity-75' : 'hover:bg-slate-50/60'}>
                    <td className="px-4 py-3 font-mono text-xs text-slate-500">
                      {p.serialNumber > 0 ? String(p.serialNumber).padStart(2, '0') : '—'}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">
                        {p.titleBn || p.name}
                        {p.titleEn && (
                          <span className="text-xs text-slate-500 font-normal ml-1.5">
                            ({p.titleEn})
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-2 mt-0.5">
                        <span>{p.formType || p.category}</span>
                        <span className="font-mono font-bold text-[#0F766E] bg-teal-50 px-1.5 py-0.5 rounded">
                          {langMode === 'bn' ? 'BN' : langMode === 'en' ? 'EN' : 'BN+EN'}
                        </span>
                        {linkCount > 0 && (
                          <span className="inline-flex items-center gap-0.5 text-[#0F766E] font-semibold">
                            <ExternalLink className="w-3 h-3" /> {linkCount} লিংক
                          </span>
                        )}
                        {p.useDirectLinkOnly && (
                          <span className="text-amber-700 font-semibold">ডাইরেক্ট লিংক মোড</span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono tabular-nums whitespace-nowrap">
                      <div className="font-bold text-[#8E1B31]">৳{p.price}</div>
                      {p.oldPrice > p.price && (
                        <div className="text-[11px] text-slate-400 line-through">৳{p.oldPrice}</div>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600">
                      {(p.imageUrls || []).filter(Boolean).length} ছবি
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          disabled={togglingId === p.id}
                          onClick={() => handleToggleActive(p)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
                            isOn
                              ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                              : 'bg-slate-300 hover:bg-slate-400 text-slate-900'
                          }`}
                        >
                          {isOn ? 'চালু' : 'বন্ধ'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditing(p)}
                          className="w-8 h-8 rounded-lg bg-slate-900 hover:bg-[#8E1B31] text-white flex items-center justify-center transition-colors shrink-0"
                          title="পণ্য আপডেট করুন"
                          aria-label={`${p.name} এডিট করুন`}
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {filtered.length > pageSize && (
          <div className="p-4 border-t border-slate-100 text-center">
            <button
              type="button"
              onClick={() => setPageSize((s) => s + 50)}
              className="px-5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-900 text-xs font-bold"
            >
              আরও ৫০টি দেখুন ({filtered.length - pageSize} টি বাকি)
            </button>
          </div>
        )}
      </div>

      {editing && (
        <ProductEditModal
          product={editing}
          onSave={handleSaveEdit}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}
