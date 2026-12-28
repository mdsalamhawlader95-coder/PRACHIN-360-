import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Camera,
  ExternalLink,
  Image as ImageIcon,
  Languages,
  MessageCircle,
  PhoneCall,
  Play,
  Search,
  Settings2,
  ShoppingBag,
  X,
  ZoomIn,
} from 'lucide-react';
import type { ProductDTO } from '../data/services.ts';
import { ProductDetailModal } from './ProductDetailModal.tsx';
import { SUPPLEMENT_CAUTION } from '../data/supplements.ts';
import {
  BRAND_COMPANY_BN,
  BRAND_HOTLINE,
  BRAND_SPECIALIST_BN,
  BRAND_WHATSAPP,
  formatSectionHeading,
  resolveProductCopy,
  splitBullets,
  type LanguageMode,
} from '../lib/productTypography.ts';

interface SupplementsViewProps {
  products: ProductDTO[];
  onBack: () => void;
  onOrderProduct: (product: ProductDTO) => void;
  onLiveChat: (message: string) => void;
  onOpenAdminSupplements: () => void;
}

const FORM_FILTERS = [
  'সব',
  'ট্যাবলেট',
  'ক্যাপসুল',
  'সফটজেল',
  'পাউডার',
  'সিরাপ',
  'ড্রপ',
  'গামি',
  'লিকুইড',
  'বীজ',
] as const;

const TONE_BG: Record<string, string> = {
  emerald: 'from-emerald-50 to-teal-50 border-emerald-200/80 text-emerald-900',
  amber: 'from-amber-50 to-orange-50 border-amber-200/80 text-amber-950',
  crimson: 'from-rose-50 to-pink-50 border-rose-200/80 text-rose-950',
  slate: 'from-slate-50 to-sky-50 border-slate-200 text-slate-900',
};

function getProductLinks(p: ProductDTO): Array<{ label: string; url: string; kind: 'video' | 'link' }> {
  const links: Array<{ label: string; url: string; kind: 'video' | 'link' }> = [];
  if (p.businessUrl) links.push({ label: 'বিজনেস লিংক', url: p.businessUrl, kind: 'link' });
  if (p.videoUrl) links.push({ label: 'ভিডিও দেখুন', url: p.videoUrl, kind: 'video' });
  if (p.youtubeUrl) links.push({ label: 'YouTube', url: p.youtubeUrl, kind: 'video' });
  if (p.facebookUrl) links.push({ label: 'Facebook', url: p.facebookUrl, kind: 'link' });
  if (p.tiktokUrl) links.push({ label: 'TikTok', url: p.tiktokUrl, kind: 'video' });
  if (Array.isArray(p.extraLinks)) {
    for (const ex of p.extraLinks) {
      if (ex?.url) links.push({ label: ex.label || 'লিংক', url: ex.url, kind: 'link' });
    }
  }
  return links;
}

function SupplementCard({
  product,
  langOverride,
  onOrderProduct,
  onLiveChat,
  onInspectProduct,
}: {
  product: ProductDTO;
  langOverride: LanguageMode | 'product_default';
  onOrderProduct: (p: ProductDTO) => void;
  onLiveChat: (msg: string) => void;
  onInspectProduct: (p: ProductDTO) => void;
}) {
  const [angleIdx, setAngleIdx] = useState(0);
  const [imgFailed, setImgFailed] = useState<Record<number, boolean>>({});

  const copy = resolveProductCopy(product, langOverride);
  const effHead = formatSectionHeading('efficacy', copy.mode);
  const benHead = formatSectionHeading('benefits', copy.mode);
  const formHead = formatSectionHeading('formula', copy.mode);
  const doseHead = formatSectionHeading('dosage', copy.mode);
  const warnHead = formatSectionHeading('warning', copy.mode);
  const benefitBullets = splitBullets(copy.benefitsPrimary);

  const imageUrls = Array.isArray(product.imageUrls) ? product.imageUrls.filter(Boolean) : [];
  const defaultDescriptions = [
    `ছবি ১ (ফ্রন্ট প্যাকেজিং): পরিষ্কার সাদা ব্যাকগ্রাউন্ডে "${copy.titlePrimary}" (${product.formType || 'সাপ্লিমেন্ট'})-এর সামনের দৃশ্য।`,
    `ছবি ২ (উপাদান ও ব্যবহার): প্রোডাক্টের পাশে মূল উপাদান ও ব্যবহারের ক্লোজআপ দৃশ্য।`,
    `ছবি ৩ (ইনফোগ্রাফিক ও লেবেল): পুষ্টিগুণ ও ডোজ নির্দেশিকা (${copy.dosagePrimary || 'নির্দেশনা দেখুন'})।`,
  ];
  const descriptions =
    Array.isArray(product.imageDescriptions) && product.imageDescriptions.length > 0
      ? product.imageDescriptions
      : defaultDescriptions;

  const slotCount = Math.max(3, imageUrls.length);
  const activeUrl = imageUrls[angleIdx] && !imgFailed[angleIdx] ? imageUrls[angleIdx] : '';
  const activeDesc = descriptions[angleIdx] || descriptions[0] || defaultDescriptions[0];
  const externalLinks = getProductLinks(product);
  const contactName = product.contactName || BRAND_SPECIALIST_BN;
  const contactPhone = product.contactPhone || BRAND_WHATSAPP;
  const telHref = `tel:${contactPhone.replace(/[^0-9+]/g, '')}`;
  const toneClass = TONE_BG[product.accentTone] || TONE_BG.emerald;

  return (
    <article className="product-card bg-white rounded-2xl border border-slate-200 overflow-hidden transition-shadow hover:shadow-md">
      {/* Visual / 3-Angle Gallery OR Direct Link Showcase */}
      <div>
        {product.useDirectLinkOnly && externalLinks.length > 0 ? (
          <div className="bg-gradient-to-br from-[#0F766E] to-[#115E59] text-white p-4 sm:p-5 min-h-[200px] flex flex-col justify-between">
            <div className="flex items-start justify-between gap-2">
              <span className="font-mono text-[11px] font-bold bg-white/15 px-2 py-0.5 rounded">
                #{String(product.serialNumber || product.id).padStart(2, '0')}
              </span>
              <span className="text-[11px] font-semibold bg-[#D99B26] text-slate-950 px-2 py-0.5 rounded">
                ডাইরেক্ট বিজনেস লিংক
              </span>
            </div>
            <div className="space-y-1.5 my-3">
              <h3 className="text-base sm:text-lg font-bold leading-snug">{copy.titlePrimary}</h3>
              {copy.titleSecondary && (
                <p className="text-xs text-teal-100/90 font-medium">{copy.titleSecondary}</p>
              )}
              <p className="text-xs text-teal-100 leading-[1.65] line-clamp-2">
                {copy.benefitsPrimary || product.shortDesc}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {externalLinks.slice(0, 3).map((lnk, i) => (
                <a
                  key={i}
                  href={lnk.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white text-[#0F766E] text-xs font-bold hover:bg-teal-50 transition-colors"
                >
                  {lnk.kind === 'video' ? (
                    <Play className="w-3.5 h-3.5" />
                  ) : (
                    <ExternalLink className="w-3.5 h-3.5" />
                  )}
                  {lnk.label}
                </a>
              ))}
            </div>
          </div>
        ) : (
          <div className="relative">
            {activeUrl ? (
              <div
                onClick={() => onInspectProduct(product)}
                className="product-image bg-slate-50 border-b border-slate-100 relative cursor-zoom-in group"
              >
                <img
                  src={activeUrl}
                  alt={`${copy.titlePrimary} - ছবি ${angleIdx + 1}`}
                  referrerPolicy="no-referrer"
                  onError={() => setImgFailed((prev) => ({ ...prev, [angleIdx]: true }))}
                />
                {product.discountPercent > 0 && (
                  <span className="absolute top-2.5 right-2.5 bg-[#8E1B31] text-white text-[11px] font-bold px-2 py-0.5 rounded-md">
                    {product.discountPercent}% ছাড়
                  </span>
                )}
                <span className="absolute top-2.5 left-2.5 bg-slate-900/80 text-white font-mono text-[11px] font-bold px-2 py-0.5 rounded-md">
                  #{String(product.serialNumber || product.id).padStart(2, '0')}
                </span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onInspectProduct(product);
                  }}
                  className="absolute bottom-2.5 right-2.5 p-1.5 rounded-lg bg-white/90 text-slate-800 border border-slate-200 shadow-xs opacity-90 group-hover:opacity-100"
                  aria-label="জুম ও বিস্তারিত দেখুন"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <div
                onClick={() => onInspectProduct(product)}
                className={`product-image bg-gradient-to-br ${toneClass} border-b p-3 sm:p-4 flex flex-col justify-between cursor-pointer`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] font-bold bg-white/80 text-slate-900 px-2 py-0.5 rounded border border-black/5">
                    #{String(product.serialNumber || product.id).padStart(2, '0')}
                  </span>
                  <div className="flex items-center gap-1.5">
                    {product.formType && (
                      <span className="text-[11px] font-semibold bg-white/80 text-slate-800 px-2 py-0.5 rounded border border-black/5">
                        {product.formType}
                      </span>
                    )}
                    {product.discountPercent > 0 && (
                      <span className="text-[11px] font-bold bg-[#8E1B31] text-white px-2 py-0.5 rounded">
                        {product.discountPercent}% ছাড়
                      </span>
                    )}
                  </div>
                </div>

                <div className="my-2 space-y-1.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold opacity-80">
                    <Camera className="w-3.5 h-3.5" />
                    <span>
                      ছবি {angleIdx + 1}:{' '}
                      {angleIdx === 0
                        ? 'ফ্রন্ট প্যাকেজিং'
                        : angleIdx === 1
                          ? 'উপাদান ও ব্যবহার'
                          : angleIdx === 2
                            ? 'ইনফোগ্রাফিক ও লেবেল'
                            : 'অতিরিক্ত ভিউ'}
                    </span>
                  </div>
                  <p className="text-xs leading-[1.65] bg-white/70 border border-white/80 rounded-xl p-2.5 text-slate-800 line-clamp-3">
                    {activeDesc}
                  </p>
                </div>

                <div className="flex items-center justify-between text-[11px] opacity-75">
                  <span className="inline-flex items-center gap-1">
                    <ImageIcon className="w-3 h-3" /> ৩-অ্যাঙ্গেল প্রিভিউ
                  </span>
                  <span className="font-mono uppercase">{copy.mode === 'bn_en_mix' ? 'BN+EN' : copy.mode}</span>
                </div>
              </div>
            )}

            {/* Angle selector bar */}
            <div className="px-3 py-2 bg-slate-50 border-b border-slate-100 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              {Array.from({ length: Math.min(slotCount, 6) }).map((_, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => setAngleIdx(i)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold whitespace-nowrap transition-colors ${
                    angleIdx === i
                      ? 'bg-slate-900 text-white'
                      : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  ছবি {i + 1}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Executive Bilingual Details Body (line-height: 1.65, restrained 1 emoji per heading) */}
        <div className="p-4 sm:p-5 space-y-3.5 leading-[1.65]">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h3 className="text-base font-bold text-slate-900 leading-snug">
                {copy.titlePrimary}
              </h3>
              {copy.titleSecondary && (
                <p className="text-xs font-medium text-slate-500 mt-0.5">{copy.titleSecondary}</p>
              )}
              {product.formType && (
                <p className="text-[11px] text-slate-500 mt-1">{product.formType}</p>
              )}
            </div>
            <div className="text-right shrink-0">
              <div className="text-lg font-bold font-mono tabular-nums text-[#8E1B31] leading-none">
                ৳{product.price.toLocaleString('en-US')}
              </div>
              {product.oldPrice > product.price && (
                <div className="text-xs font-mono tabular-nums text-slate-400 line-through mt-0.5">
                  ৳{product.oldPrice.toLocaleString('en-US')}
                </div>
              )}
            </div>
          </div>

          {/* ⚡ Efficacy */}
          {copy.efficacyPrimary && (
            <div className="text-xs text-slate-800 bg-slate-50 border border-slate-100 rounded-xl p-3 space-y-1">
              <p className="font-bold text-slate-900">
                <span>{effHead.emoji} </span>
                <span>{effHead.primary}</span>
                {effHead.secondary && (
                  <span className="font-medium text-slate-500"> — {effHead.secondary}</span>
                )}
              </p>
              <p className="leading-[1.65]">{copy.efficacyPrimary}</p>
              {copy.efficacySecondary && (
                <p className="text-[11px] text-slate-500 leading-[1.6]">{copy.efficacySecondary}</p>
              )}
            </div>
          )}

          {/* ✅ Benefits */}
          {benefitBullets.length > 0 && (
            <div className="text-xs text-emerald-950 bg-emerald-50/60 border border-emerald-100 rounded-xl p-3 space-y-1">
              <p className="font-bold text-emerald-900">
                <span>{benHead.emoji} </span>
                <span>{benHead.primary}</span>
                {benHead.secondary && (
                  <span className="font-medium text-emerald-800/75"> — {benHead.secondary}</span>
                )}
              </p>
              <ul className="space-y-0.5 list-disc list-inside text-slate-800">
                {benefitBullets.map((line, i) => (
                  <li key={i} className="leading-[1.6]">
                    {line}
                  </li>
                ))}
              </ul>
              {copy.benefitsSecondary && (
                <p className="text-[11px] text-emerald-900/75 pt-0.5 leading-[1.55]">
                  {copy.benefitsSecondary}
                </p>
              )}
            </div>
          )}

          {/* 🧪 Formula & Actives */}
          {copy.formulaPrimary && (
            <div className="text-xs text-slate-700 border-l-2 border-[#0F766E] pl-3 py-0.5 space-y-0.5">
              <p className="font-bold text-slate-900">
                <span>{formHead.emoji} </span>
                <span>{formHead.primary}</span>
                {formHead.secondary && (
                  <span className="font-medium text-slate-500"> / {formHead.secondary}</span>
                )}
              </p>
              <p className="leading-[1.6]">{copy.formulaPrimary}</p>
              {copy.formulaSecondary && (
                <p className="text-[11px] text-slate-500">{copy.formulaSecondary}</p>
              )}
            </div>
          )}

          {/* 📋 Dosage */}
          {(copy.dosagePrimary || copy.dosageMax) && (
            <div className="bg-amber-50/60 border border-amber-200/70 rounded-xl p-3 space-y-1.5 text-[11px]">
              <p className="font-bold text-amber-950 text-xs">
                <span>{doseHead.emoji} </span>
                <span>{doseHead.primary}</span>
                {doseHead.secondary && (
                  <span className="font-medium text-amber-900/70"> — {doseHead.secondary}</span>
                )}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-amber-950">
                {copy.dosagePrimary && (
                  <div>
                    <span className="font-semibold">প্রাথমিক: </span>
                    {copy.dosagePrimary}
                  </div>
                )}
                {copy.dosageMax && (
                  <div>
                    <span className="font-semibold">সর্বোচ্চ: </span>
                    {copy.dosageMax}
                  </div>
                )}
              </div>
              {copy.dosageNote && (
                <p className="text-[10.5px] text-amber-900/80">{copy.dosageNote}</p>
              )}
            </div>
          )}

          {/* ⚠️ Safety Warning */}
          <p className="text-[11px] text-slate-600 leading-[1.55]">
            <strong className="text-slate-800">
              {warnHead.emoji} {warnHead.primary}
              {warnHead.secondary ? ` / ${warnHead.secondary}` : ''}:
            </strong>{' '}
            {copy.warningText}
          </p>

          {/* External Business / Video / Social Links */}
          {externalLinks.length > 0 && !product.useDirectLinkOnly && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {externalLinks.map((lnk, idx) => (
                <a
                  key={idx}
                  href={lnk.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-[11px] font-semibold transition-colors"
                >
                  {lnk.kind === 'video' ? (
                    <Play className="w-3 h-3 text-[#8E1B31]" />
                  ) : (
                    <ExternalLink className="w-3 h-3 text-[#0F766E]" />
                  )}
                  {lnk.label}
                </a>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Consistent Executive Contact Badge + 3 Action Buttons */}
      <div className="px-4 pb-4 pt-3 border-t border-slate-100 space-y-2.5">
        <div className="bg-slate-900 text-white rounded-xl px-3 py-2 space-y-0.5 text-[11px]">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold truncate">{contactName}</span>
            <a
              href={telHref}
              className="font-mono font-bold text-[#F2D874] hover:underline whitespace-nowrap shrink-0"
            >
              {contactPhone}
            </a>
          </div>
          <div className="flex items-center justify-between gap-2 text-[10.5px] text-slate-300">
            <span className="truncate">{BRAND_COMPANY_BN}</span>
            <span className="font-mono whitespace-nowrap shrink-0">হটলাইন: {BRAND_HOTLINE}</span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onOrderProduct(product)}
          className="w-full py-2.5 rounded-xl bg-[#8E1B31] hover:bg-[#6C1223] text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-colors"
        >
          <ShoppingBag className="w-3.5 h-3.5" /> অর্ডার কনফার্ম করুন
        </button>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() =>
              onLiveChat(
                `হ্যালো, আমি "${copy.titlePrimary}" (#${product.serialNumber || product.id}, মূল্য ৳${product.price}) সম্পর্কে জানতে এবং অর্ডার করতে চাই।`,
              )
            }
            className="py-2 rounded-xl bg-[#0F766E] hover:bg-[#0D5C56] text-white text-xs font-semibold flex items-center justify-center gap-1 transition-colors"
          >
            <MessageCircle className="w-3.5 h-3.5" /> লাইভ চ্যাট করুন
          </button>
          <a
            href={telHref}
            className="py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-900 text-xs font-semibold flex items-center justify-center gap-1 transition-colors"
          >
            <PhoneCall className="w-3.5 h-3.5 text-[#8E1B31]" /> কল করুন
          </a>
        </div>
      </div>
    </article>
  );
}

export function SupplementsView({
  products,
  onBack,
  onOrderProduct,
  onLiveChat,
  onOpenAdminSupplements,
}: SupplementsViewProps) {
  const [search, setSearch] = useState('');
  const [formFilter, setFormFilter] = useState<string>('সব');
  const [langOverride, setLangOverride] = useState<LanguageMode | 'product_default'>('product_default');
  const [visibleCount, setVisibleCount] = useState(24);
  const [detailProduct, setDetailProduct] = useState<ProductDTO | null>(null);

  const activeSupplements = useMemo(() => {
    return products
      .filter((p) => p.active !== false && (p.category === 'ফুড সাপ্লিমেন্ট' || p.serialNumber > 0))
      .sort((a, b) => {
        const sa = a.serialNumber > 0 ? a.serialNumber : 99999;
        const sb = b.serialNumber > 0 ? b.serialNumber : 99999;
        if (sa !== sb) return sa - sb;
        return a.id - b.id;
      });
  }, [products]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeSupplements.filter((p) => {
      const matchForm =
        formFilter === 'সব' || (p.formType || '').toLowerCase().includes(formFilter.toLowerCase());
      const matchQ =
        !q ||
        p.name.toLowerCase().includes(q) ||
        (p.titleEn || '').toLowerCase().includes(q) ||
        (p.formType || '').toLowerCase().includes(q) ||
        (p.details || '').toLowerCase().includes(q) ||
        (p.whyBuy || '').toLowerCase().includes(q) ||
        String(p.serialNumber || '').includes(q);
      return matchForm && matchQ;
    });
  }, [activeSupplements, search, formFilter]);

  const visibleItems = filtered.slice(0, visibleCount);
  const telHref = `tel:${BRAND_WHATSAPP}`;

  return (
    <div className="space-y-5">
      {/* Header Strip */}
      <section className="rounded-3xl bg-gradient-to-br from-[#0F766E] via-[#0D5C56] to-[#114B46] text-white p-5 sm:p-7 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="space-y-2.5 max-w-2xl">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1 text-xs font-semibold bg-white/15 hover:bg-white/25 px-3 py-1.5 rounded-lg transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> ফিরে যান
            </button>
            <span className="text-xs font-mono font-bold bg-[#D99B26] text-slate-950 px-2.5 py-1 rounded-lg">
              {activeSupplements.length} টি সক্রিয় সাপ্লিমেন্ট
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
            ফুড সাপ্লিমেন্ট ক্যাটালগ
          </h1>
          <p className="text-xs sm:text-sm text-teal-100 leading-[1.65]">
            {BRAND_COMPANY_BN} — প্রিমিয়াম দ্বিভাষিক ফর্মুলেশন ক্যাটালগ (কার্যকারিতা, উপকারিতা, ফর্মুলা, ডোজ ও সতর্কতা নির্দেশিকাসহ)।
          </p>
        </div>

        <div className="bg-white/10 border border-white/20 rounded-2xl p-4 space-y-2 shrink-0 lg:min-w-[300px]">
          <p className="text-xs text-teal-100">{BRAND_COMPANY_BN}</p>
          <p className="text-sm font-bold">{BRAND_SPECIALIST_BN}</p>
          <p className="text-[11px] font-mono text-teal-100/90">
            হটলাইন: {BRAND_HOTLINE} · হোয়াটসঅ্যাপ: {BRAND_WHATSAPP}
          </p>
          <div className="flex flex-wrap gap-2 pt-1">
            <a
              href={telHref}
              className="flex-1 py-2 px-3 rounded-xl bg-[#F2D874] hover:bg-[#E7C856] text-[#2A1B02] text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              <PhoneCall className="w-3.5 h-3.5" /> {BRAND_WHATSAPP}
            </a>
            <button
              type="button"
              onClick={() =>
                onLiveChat(
                  `আসসালামু আলাইকুম, আমি ফুড সাপ্লিমেন্ট সম্পর্কে বিশেষজ্ঞ পরামর্শ ও অর্ডার তথ্য জানতে চাই।`,
                )
              }
              className="py-2 px-3 rounded-xl bg-white text-[#0F766E] hover:bg-teal-50 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap"
            >
              <MessageCircle className="w-3.5 h-3.5" /> লাইভ চ্যাট
            </button>
          </div>
        </div>
      </section>

      {/* Mandatory Caution Banner */}
      <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex items-start gap-3 text-amber-950">
        <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
        <p className="text-xs sm:text-sm leading-[1.65] font-medium">{SUPPLEMENT_CAUTION}</p>
      </div>

      {/* Search + Language View Switcher + Filters + Admin Shortcut */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
        <div className="flex flex-col lg:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setVisibleCount(24);
              }}
              placeholder="নাম, English title, ক্রমিক নম্বর বা উপাদান লিখে খুঁজুন..."
              className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-10 pr-9 py-2.5 text-sm focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#0F766E]/25 focus:border-[#0F766E]"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                aria-label="মুছুন"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <div className="inline-flex items-center gap-1 bg-slate-100 rounded-xl p-1">
              <Languages className="w-3.5 h-3.5 text-slate-500 ml-2" />
              {(
                [
                  ['product_default', 'অটো'],
                  ['bn', 'BN'],
                  ['en', 'EN'],
                  ['bn_en_mix', 'BN+EN'],
                ] as const
              ).map(([id, lbl]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setLangOverride(id)}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition-colors ${
                    langOverride === id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={onOpenAdminSupplements}
              className="px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-[#8E1B31] text-white text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
            >
              <Settings2 className="w-4 h-4" /> সুপার অ্যাডমিন কন্ট্রোল
            </button>
          </div>
        </div>

        <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          {FORM_FILTERS.map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => {
                setFormFilter(f);
                setVisibleCount(24);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                formFilter === f
                  ? 'bg-[#8E1B31] text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {f}
            </button>
          ))}
        </div>
      </div>

      {/* Product Grid */}
      {visibleItems.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-sm text-slate-500">
          আপনার অনুসন্ধানের সাথে মিলে এমন কোনো সক্রিয় সাপ্লিমেন্ট পাওয়া যায়নি।
        </div>
      ) : (
        <>
          <div className="flex items-center justify-between text-xs text-slate-500 px-1">
            <span>
              দেখানো হচ্ছে{' '}
              <strong className="font-mono text-slate-800">{visibleItems.length}</strong> /{' '}
              <strong className="font-mono text-slate-800">{filtered.length}</strong> টি পণ্য
            </span>
          </div>

          <div className="product-grid">
            {visibleItems.map((p) => (
              <SupplementCard
                key={p.id}
                product={p}
                langOverride={langOverride}
                onOrderProduct={onOrderProduct}
                onLiveChat={onLiveChat}
                onInspectProduct={(prod) => setDetailProduct(prod)}
              />
            ))}
          </div>

          {filtered.length > visibleCount && (
            <div className="pt-2 text-center">
              <button
                type="button"
                onClick={() => setVisibleCount((c) => c + 24)}
                className="px-6 py-3 rounded-xl bg-white border border-slate-300 hover:border-[#8E1B31] hover:text-[#8E1B31] text-slate-900 text-sm font-bold transition-colors"
              >
                আরও দেখুন ({filtered.length - visibleCount} টি বাকি)
              </button>
            </div>
          )}
        </>
      )}

      {detailProduct && (
        <ProductDetailModal
          product={detailProduct}
          onClose={() => setDetailProduct(null)}
          onOrderProduct={onOrderProduct}
          onLiveChat={onLiveChat}
        />
      )}
    </div>
  );
}
