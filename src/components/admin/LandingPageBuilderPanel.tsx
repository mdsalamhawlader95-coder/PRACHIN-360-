import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BarChart3,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileCode,
  Monitor,
  Plus,
  QrCode,
  RotateCcw,
  Save,
  Smartphone,
  Trash2,
  X,
} from 'lucide-react';
import { optionalAuthFetch } from '../../lib/firebase.ts';
import { downloadQrPng, downloadQrSvg, generateQrSvgString } from '../../lib/qrCodeSvg.ts';
import type { InventoryProductDTO } from './adminTypes.ts';

export interface LandingSectionConfig {
  id: string;
  key: string;
  title: string;
  enabled: boolean;
  order: number;
  content: string;
  bgTone: 'white' | 'soft' | 'accent' | 'gradient';
  spacing: 'compact' | 'normal' | 'spacious';
  items: string[];
  ctaText: string;
}

export interface LandingReviewItem {
  name: string;
  location: string;
  rating: number;
  comment: string;
  verified: boolean;
}

export interface LandingPageAnalytics {
  views: number;
  uniqueVisitors: number;
  ordersCount: number;
  orderRevenue: number;
}

interface LandingPageDTO {
  id: number;
  slug: string;
  title: string;
  subtitle: string;
  vendorId?: number | null;
  vendorSlug?: string;
  routeType?: 'product' | 'offer' | 'vendor';
  templateKey?: string;
  status?: 'draft' | 'pending_approval' | 'published' | 'suspended';
  metaTitle?: string;
  metaDescription?: string;
  seoImageUrl?: string;
  bannerImageUrl: string;
  themeTone: string;
  productIds: number[];
  commissionPercent: number;
  whatsappNumber: string;
  hotline: string;
  youtubeUrl: string;
  extraImages: string[];
  publishedToWeb: boolean;
  publishedToApp: boolean;
  publishedToSlider: boolean;
  speakerEnabled: boolean;
  pixelId?: string;
  analyticsConsentRequired?: boolean;
  deliveryInsideDhaka?: number;
  deliveryOutsideDhaka?: number;
  freeDeliveryMinAmount?: number;
  offerEndsAt?: string;
  guaranteeText?: string;
  variantsJson?: string[];
  sectionsJson?: LandingSectionConfig[];
  reviewsJson?: LandingReviewItem[];
  faqs: Array<{ q: string; a: string }>;
  deletedAt?: string | null;
  analytics?: LandingPageAnalytics;
}

const TEMPLATES = [
  { key: 'single_product_cod', label: 'সিঙ্গেল প্রোডাক্ট COD' },
  { key: 'combo_offer', label: 'কম্বো ও স্পেশাল অফার' },
  { key: 'vendor_campaign', label: 'ভেন্ডর ক্যাম্পেইন' },
  { key: 'health_supplement', label: 'ফুড সাপ্লিমেন্ট প্রোমো' },
  { key: 'service_promotion', label: 'সার্ভিস প্রমোশন' },
  { key: 'seasonal_discount', label: 'সিজনাল ডিসকাউন্ট' },
];

function createDefaultSections(): LandingSectionConfig[] {
  const defs: Array<[string, string, string]> = [
    ['hero', '১. হিরো ব্যানার ও প্রধান অফার', 'ব্যানার, মূল শিরোনাম, CTA এবং দ্রুত অর্ডার বাটন'],
    ['gallery', '২. প্রোডাক্ট গ্যালারি ও জুম', 'পণ্য ও অফারের হাই-রেজল্যুশন ছবির গ্যালারি'],
    ['intro', '৩. সংক্ষিপ্ত পরিচিতি', 'কেন এই পণ্য বা সেবা আপনার পরিবারের জন্য সেরা'],
    ['features', '৪. মূল বৈশিষ্ট্য', '১০০% পরীক্ষিত ও অনুমোদিত গুণগত মান'],
    ['benefits', '৫. গ্রাহক উপকারিতা', 'স্বাস্থ্য, সময় ও অর্থ সাশ্রয়ী নির্ভরযোগ্য সমাধান'],
    ['specs', '৬. টেকনিক্যাল / উপাদান তথ্য', 'প্যাকেজিং, ওজন ও মূল উপাদানসমূহ'],
    ['usage', '৭. ব্যবহারবিধি ও নির্দেশনা', 'সঠিক ফলাফলের জন্য নিয়মিত ব্যবহারের নিয়ম'],
    ['video', '৮. টিউটোরিয়াল ভিডিও', 'পণ্য পরিচিতি ও ব্যবহারের ভিডিও প্রদর্শনী'],
    ['reviews', '৯. গ্রাহক মতামত (Reviews)', 'প্রকৃত ক্রেতাদের যাচাইকৃত রিভিউ ও অভিজ্ঞতা'],
    ['faq', '১০. সাধারণ জিজ্ঞাসা (FAQ)', 'ডেলিভারি, পেমেন্ট ও পণ্য সম্পর্কিত প্রশ্নোত্তর'],
    ['pricing', '১১. প্রাইস ও ভ্যারিয়েন্ট নির্বাচন', 'প্যাকেজ, সাইজ ও মূল্য তালিকা'],
    ['offer', '১২. সীমিত সময়ের অফার ও কাউন্টডাউন', 'বিশেষ ছাড় ও ফ্রি ডেলিভারি শর্তাবলি'],
    ['delivery', '১৩. ডেলিভারি ও কুরিয়ার নীতি', 'ঢাকার ভেতরে ও বাইরে ২৪–৭২ ঘণ্টায় হোম ডেলিভারি'],
    ['return', '১৪. রিটার্ন ও গ্যারান্টি', '৭ দিনের রিটার্ন ও মান যাচাই সুবিধা'],
    ['order_form', '১৫. তাৎক্ষণিক COD অর্ডার ফর্ম', 'জেলা ও উপজেলা ভিত্তিক সরাসরি অর্ডার'],
    ['contact', '১৬. হটলাইন ও হোয়াটসঅ্যাপ সাপোর্ট', 'সরাসরি কল বা লাইভ চ্যাটে পরামর্শ'],
    ['footer', '১৭. ব্র্যান্ড ফুটার ও ট্রাস্ট ব্যাজ', 'মেসার্স প্রাচীন কেয়ার লিমিটেড'],
  ];
  return defs.map(([key, title, content], idx) => ({
    id: `sec_${key}`,
    key,
    title,
    enabled: true,
    order: idx,
    content,
    bgTone: idx % 2 === 0 ? 'white' : 'soft',
    spacing: 'normal',
    items: [],
    ctaText: key === 'hero' || key === 'offer' ? 'এখনই অর্ডার করুন' : '',
  }));
}

function getPublicLandingUrl(p: Partial<LandingPageDTO>): string {
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const slug = p.slug || '';
  if (!slug) return origin;
  if (p.routeType === 'offer') return `${origin}/offer/${slug}`;
  if (p.routeType === 'vendor' && p.vendorSlug) return `${origin}/vendor/${p.vendorSlug}/${slug}`;
  return `${origin}/product/${slug}`;
}

export function LandingPageBuilderPanel() {
  const [pages, setPages] = useState<LandingPageDTO[]>([]);
  const [deletedPages, setDeletedPages] = useState<LandingPageDTO[]>([]);
  const [viewMode, setViewMode] = useState<'active' | 'recycle'>('active');
  const [products, setProducts] = useState<InventoryProductDTO[]>([]);
  const [editing, setEditing] = useState<Partial<LandingPageDTO> | null>(null);
  const [editorTab, setEditorTab] = useState<'basic' | 'sections' | 'pricing' | 'seo'>('basic');
  const [previewDevice, setPreviewDevice] = useState<'desktop' | 'mobile'>('desktop');
  const [qrModalPage, setQrModalPage] = useState<LandingPageDTO | null>(null);
  const [copiedSlug, setCopiedSlug] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const loadData = async () => {
    try {
      const [pRes, delRes, prodRes] = await Promise.all([
        optionalAuthFetch('/api/platform/landing-pages'),
        optionalAuthFetch('/api/platform/landing-pages?includeDeleted=1'),
        optionalAuthFetch('/api/platform/inventory'),
      ]);
      const [pData, delData, prodData] = await Promise.all([
        pRes.json().catch(() => ({})),
        delRes.json().catch(() => ({})),
        prodRes.json().catch(() => ({})),
      ]);
      if (pRes.ok) setPages(pData.landingPages || []);
      if (delRes.ok) setDeletedPages(delData.landingPages || []);
      if (prodRes.ok) setProducts(prodData.products || []);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  const totalAnalytics = useMemo(() => {
    return pages.reduce(
      (acc, p) => {
        const a = p.analytics || { views: 0, uniqueVisitors: 0, ordersCount: 0, orderRevenue: 0 };
        acc.views += a.views;
        acc.unique += a.uniqueVisitors;
        acc.orders += a.ordersCount;
        acc.revenue += a.orderRevenue;
        return acc;
      },
      { views: 0, unique: 0, orders: 0, revenue: 0 },
    );
  }, [pages]);

  const handleNew = () => {
    setEditorTab('basic');
    setEditing({
      title: 'নতুন প্রফেশনাল ল্যান্ডিং পেজ',
      subtitle: 'সেরা মানসম্মত পণ্য ও ক্যাশ অন ডেলিভারি',
      routeType: 'product',
      templateKey: 'single_product_cod',
      status: 'published',
      themeTone: 'clean',
      commissionPercent: 15,
      productIds: products.slice(0, 3).map((p) => p.id),
      whatsappNumber: '8801758401861',
      hotline: '01719397864',
      deliveryInsideDhaka: 60,
      deliveryOutsideDhaka: 120,
      freeDeliveryMinAmount: 1500,
      guaranteeText: '৭ দিনের রিটার্ন ও মান যাচাই সুবিধা',
      variantsJson: ['১ পিস (স্ট্যান্ডার্ড)', '২ পিস কম্বো', '৩ পিস ফ্যামিলি প্যাক'],
      sectionsJson: createDefaultSections(),
      reviewsJson: [
        { name: 'আব্দুর রহমান', location: 'ঢাকা', rating: 5, comment: 'পণ্যের মান অসাধারণ ও ২৪ ঘণ্টার মধ্যেই হাতে পেয়েছি।', verified: true },
      ],
      publishedToWeb: true,
      publishedToApp: true,
      publishedToSlider: false,
      speakerEnabled: true,
      analyticsConsentRequired: true,
      faqs: [
        { q: 'ডেলিভারি পেতে কতদিন সময় লাগে?', a: 'ঢাকার ভেতরে ২৪ ঘণ্টা এবং বাইরে ৪৮–৭২ ঘণ্টার মধ্যে হোম ডেলিভারি দেওয়া হয়।' },
        { q: 'পেমেন্ট পদ্ধতি কী কী?', a: 'ক্যাশ অন ডেলিভারি, বিকাশ, নগদ ও রকেট পেমেন্ট উপলব্ধ।' },
      ],
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setBusy(true);
    setErr('');
    setMsg('');
    try {
      const res = await optionalAuthFetch('/api/platform/landing-pages', {
        method: 'POST',
        body: JSON.stringify(editing),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'সেভ ব্যর্থ');
      setMsg(`ল্যান্ডিং পেজ সফলভাবে সংরক্ষিত হয়েছে: ${data.landingPage.slug}`);
      setEditing(null);
      await loadData();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'সেভ ব্যর্থ');
    } finally {
      setBusy(false);
    }
  };

  const handleModerate = async (id: number, status: 'published' | 'draft' | 'suspended') => {
    const res = await optionalAuthFetch(`/api/platform/landing-pages/${id}/moderate`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      setMsg(`স্ট্যাটাস "${status}" এ পরিবর্তিত হয়েছে।`);
      await loadData();
    }
  };

  const handleDelete = async (id: number) => {
    if (!window.confirm('এই ল্যান্ডিং পেজটি রিসাইকেল বিনে (৩০ দিন) পাঠাতে চান?')) return;
    const res = await optionalAuthFetch(`/api/platform/landing-pages/${id}`, { method: 'DELETE' });
    if (res.ok) {
      setMsg('ল্যান্ডিং পেজ ৩০ দিনের রিসাইকেল বিনে স্থানান্তরিত হয়েছে।');
      await loadData();
    }
  };

  const handleRestore = async (id: number) => {
    const res = await optionalAuthFetch(`/api/platform/landing-pages/${id}/restore`, { method: 'POST' });
    if (res.ok) {
      setMsg('ল্যান্ডিং পেজ সফলভাবে পুনরুদ্ধার করা হয়েছে।');
      await loadData();
    }
  };

  const handlePurge = async (id: number) => {
    if (!window.confirm('স্থায়ীভাবে মুছে ফেললে আর পুনরুদ্ধার করা যাবে না। নিশ্চিত?')) return;
    const res = await optionalAuthFetch(`/api/platform/landing-pages/${id}/purge`, { method: 'DELETE' });
    if (res.ok) {
      setMsg('ল্যান্ডিং পেজ স্থায়ীভাবে মুছে ফেলা হয়েছে।');
      await loadData();
    }
  };

  const moveSection = (idx: number, dir: -1 | 1) => {
    if (!editing?.sectionsJson) return;
    const list = [...editing.sectionsJson];
    const target = idx + dir;
    if (target < 0 || target >= list.length) return;
    const [item] = list.splice(idx, 1);
    list.splice(target, 0, item);
    setEditing({
      ...editing,
      sectionsJson: list.map((s, i) => ({ ...s, order: i })),
    });
  };

  const copyShareLink = (p: LandingPageDTO) => {
    const url = getPublicLandingUrl(p);
    navigator.clipboard?.writeText(url);
    setCopiedSlug(p.slug);
    setTimeout(() => setCopiedSlug(''), 2000);
  };

  const statusBadge = (status?: string) => {
    if (status === 'published') return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    if (status === 'pending_approval') return 'bg-amber-50 text-amber-800 border-amber-200';
    if (status === 'suspended') return 'bg-rose-50 text-rose-700 border-rose-200';
    return 'bg-slate-100 text-slate-600 border-slate-200';
  };

  return (
    <div className="space-y-5">
      {msg && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-xs font-semibold text-emerald-900 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" /> {msg}
        </div>
      )}
      {err && (
        <div className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-2.5 text-xs font-semibold text-rose-900">
          {err}
        </div>
      )}

      {/* Header + Mode Switcher */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-xs">
        <div>
          <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <FileCode className="w-6 h-6 text-[#8E1B31]" /> প্রোডাক্ট ল্যান্ডিং পেজ বিল্ডার ও অ্যানালিটিক্স
          </h2>
          <p className="text-xs text-slate-600 mt-1">
            ৬টি টেমপ্লেট, ১৭টি পুনর্বিন্যাসযোগ্য সেকশন, Meta Pixel, ডেলিভারি চার্জ, QR শেয়ার ও রিয়েল কনভার্সন ট্র্যাকিং।
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex bg-slate-100 p-1 rounded-xl text-xs font-bold">
            <button
              type="button"
              onClick={() => setViewMode('active')}
              className={`px-3 py-1.5 rounded-lg transition ${viewMode === 'active' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'}`}
            >
              সক্রিয় পেজ ({pages.length})
            </button>
            <button
              type="button"
              onClick={() => setViewMode('recycle')}
              className={`px-3 py-1.5 rounded-lg transition ${viewMode === 'recycle' ? 'bg-white text-rose-700 shadow-xs' : 'text-slate-600'}`}
            >
              রিসাইকেল বিন ({deletedPages.length})
            </button>
          </div>
          <button
            type="button"
            onClick={handleNew}
            className="px-5 py-2.5 rounded-xl bg-[#8E1B31] hover:bg-[#6E1224] text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shadow-xs"
          >
            <Plus className="w-4 h-4" /> নতুন ল্যান্ডিং পেজ
          </button>
        </div>
      </div>

      {/* Real DB Analytics Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <p className="text-[11px] font-semibold text-slate-500 flex items-center gap-1.5">
            <Eye className="w-3.5 h-3.5 text-sky-600" /> মোট ভিউ (রিয়েল)
          </p>
          <p className="text-2xl font-extrabold font-mono text-slate-900 mt-1">{totalAnalytics.views}</p>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <p className="text-[11px] font-semibold text-slate-500">ইউনিক ভিজিটর</p>
          <p className="text-2xl font-extrabold font-mono text-slate-900 mt-1">{totalAnalytics.unique}</p>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <p className="text-[11px] font-semibold text-slate-500">ল্যান্ডিং পেজ অর্ডার</p>
          <p className="text-2xl font-extrabold font-mono text-emerald-700 mt-1">{totalAnalytics.orders}</p>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <p className="text-[11px] font-semibold text-slate-500 flex items-center gap-1.5">
            <BarChart3 className="w-3.5 h-3.5 text-[#8E1B31]" /> রূপান্তর হার ও আয়
          </p>
          <p className="text-lg font-extrabold font-mono text-slate-900 mt-1">
            {totalAnalytics.views > 0 ? ((totalAnalytics.orders / totalAnalytics.views) * 100).toFixed(1) : '0.0'}% • ৳
            {totalAnalytics.revenue.toLocaleString('en-US')}
          </p>
        </div>
      </div>

      {/* Pages Grid */}
      {viewMode === 'active' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {pages.map((p) => {
            const a = p.analytics || { views: 0, uniqueVisitors: 0, ordersCount: 0, orderRevenue: 0 };
            const conv = a.views > 0 ? ((a.ordersCount / a.views) * 100).toFixed(1) : '0.0';
            const publicUrl = getPublicLandingUrl(p);
            return (
              <div
                key={p.id}
                className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 flex flex-col justify-between shadow-xs"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${statusBadge(p.status)}`}>
                      {p.status || 'published'}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-900 text-[10px] font-bold font-mono">
                      কমিশন: {p.commissionPercent}%
                    </span>
                  </div>
                  <h3 className="text-sm font-bold text-slate-900 line-clamp-1">{p.title}</h3>
                  <p className="text-xs text-slate-500 line-clamp-2">{p.subtitle}</p>
                  <p className="text-[11px] font-mono text-slate-400 truncate">{publicUrl}</p>

                  {/* Real per-page metrics */}
                  <div className="grid grid-cols-4 gap-1.5 pt-1 text-center">
                    <div className="rounded-lg bg-slate-50 py-1.5">
                      <p className="text-[10px] text-slate-500">ভিউ</p>
                      <p className="text-xs font-bold font-mono text-slate-900">{a.views}</p>
                    </div>
                    <div className="rounded-lg bg-slate-50 py-1.5">
                      <p className="text-[10px] text-slate-500">ভিজিটর</p>
                      <p className="text-xs font-bold font-mono text-slate-900">{a.uniqueVisitors}</p>
                    </div>
                    <div className="rounded-lg bg-slate-50 py-1.5">
                      <p className="text-[10px] text-slate-500">অর্ডার</p>
                      <p className="text-xs font-bold font-mono text-emerald-700">{a.ordersCount}</p>
                    </div>
                    <div className="rounded-lg bg-slate-50 py-1.5">
                      <p className="text-[10px] text-slate-500">রূপান্তর</p>
                      <p className="text-xs font-bold font-mono text-slate-900">{conv}%</p>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100 text-xs">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => copyShareLink(p)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 font-bold hover:bg-emerald-100"
                    >
                      <Copy className="w-3.5 h-3.5" /> {copiedSlug === p.slug ? 'কপিড' : 'লিঙ্ক'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setQrModalPage(p)}
                      className="p-1.5 rounded-lg bg-slate-100 text-slate-700 hover:bg-slate-200"
                      title="QR Code"
                    >
                      <QrCode className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {p.status !== 'published' ? (
                      <button
                        type="button"
                        onClick={() => void handleModerate(p.id, 'published')}
                        className="px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white font-bold text-[11px]"
                      >
                        পাবলিশ
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void handleModerate(p.id, 'suspended')}
                        className="px-2.5 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 font-bold text-[11px]"
                      >
                        বিরতি
                      </button>
                    )}
                    <a
                      href={publicUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="p-1.5 rounded-lg bg-slate-100 text-slate-700 hover:bg-slate-200"
                      title="Preview"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                    <button
                      type="button"
                      onClick={() => {
                        setEditorTab('basic');
                        setEditing({
                          ...p,
                          sectionsJson:
                            Array.isArray(p.sectionsJson) && p.sectionsJson.length > 0
                              ? p.sectionsJson
                              : createDefaultSections(),
                        });
                      }}
                      className="px-3 py-1.5 rounded-lg bg-slate-900 text-white font-bold text-[11px]"
                    >
                      এডিট
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDelete(p.id)}
                      className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50"
                      title="Delete"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
          <h3 className="text-sm font-bold text-slate-900">রিসাইকেল বিন (৩০ দিন পুনরুদ্ধারযোগ্য)</h3>
          {deletedPages.length === 0 ? (
            <p className="text-xs text-slate-500 py-8 text-center">রিসাইকেল বিনে কোনো ল্যান্ডিং পেজ নেই।</p>
          ) : (
            <div className="space-y-2">
              {deletedPages.map((dp) => (
                <div key={dp.id} className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs">
                  <div>
                    <p className="font-bold text-slate-900">{dp.title}</p>
                    <p className="text-slate-500 font-mono">/{dp.slug}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleRestore(dp.id)}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-bold flex items-center gap-1"
                    >
                      <RotateCcw className="w-3.5 h-3.5" /> পুনরুদ্ধার
                    </button>
                    <button
                      type="button"
                      onClick={() => void handlePurge(dp.id)}
                      className="px-3 py-1.5 rounded-lg bg-rose-600 text-white font-bold"
                    >
                      স্থায়ীভাবে মুছুন
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* QR Share Modal */}
      {qrModalPage && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4" onClick={() => setQrModalPage(null)}>
          <div className="bg-white rounded-3xl max-w-sm w-full p-6 space-y-4 text-center shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h4 className="font-bold text-slate-900 text-sm">ল্যান্ডিং পেজ QR কোড</h4>
              <button type="button" onClick={() => setQrModalPage(null)} className="p-1 text-slate-500 hover:bg-slate-100 rounded-lg">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div
              className="mx-auto w-56 h-56 p-3 rounded-2xl border border-slate-200 bg-white flex items-center justify-center"
              dangerouslySetInnerHTML={{ __html: generateQrSvgString(getPublicLandingUrl(qrModalPage), 200) }}
            />
            <p className="text-[11px] font-mono text-slate-600 break-all">{getPublicLandingUrl(qrModalPage)}</p>
            <div className="grid grid-cols-2 gap-2 text-xs font-bold">
              <button
                type="button"
                onClick={() => downloadQrSvg(getPublicLandingUrl(qrModalPage), `${qrModalPage.slug}-qr.svg`)}
                className="py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 flex items-center justify-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" /> SVG ডাউনলোড
              </button>
              <button
                type="button"
                onClick={() => downloadQrPng(getPublicLandingUrl(qrModalPage), `${qrModalPage.slug}-qr.png`)}
                className="py-2.5 rounded-xl bg-[#8E1B31] hover:bg-[#6E1224] text-white flex items-center justify-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" /> PNG ডাউনলোড
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Full Multi-Tab Builder Modal with Mobile/Desktop Live Preview */}
      {editing && (
        <div className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
          <form onSubmit={handleSave} className="bg-white rounded-3xl max-w-5xl w-full max-h-[94vh] flex flex-col overflow-hidden shadow-2xl border border-slate-200">
            <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-white">
              <div>
                <h3 className="text-base font-bold text-slate-900">ল্যান্ডিং পেজ বিল্ডার ও ১৭-সেকশন ডিজাইনার</h3>
                <p className="text-[11px] font-mono text-slate-500">{getPublicLandingUrl(editing)}</p>
              </div>
              <div className="flex items-center gap-2">
                <div className="flex bg-slate-100 p-1 rounded-xl text-xs">
                  <button
                    type="button"
                    onClick={() => setPreviewDevice('desktop')}
                    className={`p-1.5 rounded-lg ${previewDevice === 'desktop' ? 'bg-white shadow-xs text-slate-900' : 'text-slate-500'}`}
                    title="Desktop Preview"
                  >
                    <Monitor className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewDevice('mobile')}
                    className={`p-1.5 rounded-lg ${previewDevice === 'mobile' ? 'bg-white shadow-xs text-slate-900' : 'text-slate-500'}`}
                    title="Mobile Preview"
                  >
                    <Smartphone className="w-4 h-4" />
                  </button>
                </div>
                <button type="button" onClick={() => setEditing(null)} className="p-2 rounded-xl hover:bg-slate-100">
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Sub-Tabs */}
            <div className="px-6 py-2.5 border-b border-slate-200 bg-slate-50 flex flex-wrap gap-2 text-xs font-bold">
              {(
                [
                  ['basic', '১. মূল তথ্য, টেমপ্লেট ও পণ্য'],
                  ['sections', '২. ১৭টি সেকশন ও ক্রম'],
                  ['pricing', '৩. ডেলিভারি, ভ্যারিয়েন্ট ও রিভিউ'],
                  ['seo', '৪. SEO, Meta Pixel ও পাবলিশ'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setEditorTab(id)}
                  className={`px-3.5 py-2 rounded-xl transition ${
                    editorTab === id ? 'bg-[#8E1B31] text-white' : 'bg-white border border-slate-200 text-slate-700'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex-1 overflow-y-auto p-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Left 7 Cols: Form Tab Controls */}
              <div className="lg:col-span-7 space-y-4 text-xs">
                {editorTab === 'basic' && (
                  <>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <label className="space-y-1 sm:col-span-2">
                        <span className="font-semibold text-slate-700">পেজের শিরোনাম (Title) *</span>
                        <input
                          value={editing.title || ''}
                          onChange={(e) => setEditing({ ...editing, title: e.target.value })}
                          className="w-full rounded-xl border border-slate-300 px-3 py-2 font-semibold"
                          required
                        />
                      </label>
                      <label className="space-y-1 sm:col-span-2">
                        <span className="font-semibold text-slate-700">সাবটাইটেল / অফার নোট</span>
                        <input
                          value={editing.subtitle || ''}
                          onChange={(e) => setEditing({ ...editing, subtitle: e.target.value })}
                          className="w-full rounded-xl border border-slate-300 px-3 py-2"
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="font-semibold text-slate-700">টেমপ্লেট নির্বাচন</span>
                        <select
                          value={editing.templateKey || 'single_product_cod'}
                          onChange={(e) => setEditing({ ...editing, templateKey: e.target.value })}
                          className="w-full rounded-xl border border-slate-300 px-3 py-2 bg-white"
                        >
                          {TEMPLATES.map((t) => (
                            <option key={t.key} value={t.key}>
                              {t.label}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="space-y-1">
                        <span className="font-semibold text-slate-700">URL রুট ধরন</span>
                        <select
                          value={editing.routeType || 'product'}
                          onChange={(e) => setEditing({ ...editing, routeType: e.target.value as 'product' | 'offer' | 'vendor' })}
                          className="w-full rounded-xl border border-slate-300 px-3 py-2 bg-white"
                        >
                          <option value="product">/product/:slug</option>
                          <option value="offer">/offer/:slug</option>
                          <option value="vendor">/vendor/:vendorSlug/:slug</option>
                        </select>
                      </label>
                      <label className="space-y-1">
                        <span className="font-semibold text-slate-700">ইউআরএল স্লাগ (Slug)</span>
                        <input
                          value={editing.slug || ''}
                          onChange={(e) => setEditing({ ...editing, slug: e.target.value })}
                          placeholder="e.g. prachin-honey-offer"
                          className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono"
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="font-semibold text-slate-700">কমিশন হার (১০%–৭০%) *</span>
                        <input
                          type="number"
                          min={10}
                          max={70}
                          value={editing.commissionPercent ?? 15}
                          onChange={(e) => setEditing({ ...editing, commissionPercent: Number(e.target.value) })}
                          className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono font-bold text-[#8E1B31]"
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="font-semibold text-slate-700">ব্যানার ইমেজ URL</span>
                        <input
                          value={editing.bannerImageUrl || ''}
                          onChange={(e) => setEditing({ ...editing, bannerImageUrl: e.target.value })}
                          className="w-full rounded-xl border border-slate-300 px-3 py-2"
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="font-semibold text-slate-700">YouTube ভিডিও URL</span>
                        <input
                          value={editing.youtubeUrl || ''}
                          onChange={(e) => setEditing({ ...editing, youtubeUrl: e.target.value })}
                          className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono"
                        />
                      </label>
                    </div>

                    <div className="space-y-2">
                      <span className="font-bold text-slate-800 block">পণ্য নির্বাচন করুন (সর্বোচ্চ ৭টি):</span>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-44 overflow-y-auto p-2 bg-slate-50 border rounded-xl">
                        {products.map((p) => {
                          const sel = (editing.productIds || []).includes(p.id);
                          return (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => {
                                const current = editing.productIds || [];
                                const next = sel ? current.filter((id) => id !== p.id) : [...current, p.id].slice(0, 7);
                                setEditing({ ...editing, productIds: next });
                              }}
                              className={`p-2 rounded-xl text-left border text-xs truncate ${
                                sel ? 'bg-[#8E1B31] text-white border-[#8E1B31]' : 'bg-white text-slate-800 border-slate-200'
                              }`}
                            >
                              <div className="font-bold truncate">{p.name}</div>
                              <div className="text-[10px] opacity-80">৳{p.price}</div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </>
                )}

                {editorTab === 'sections' && (
                  <div className="space-y-2.5 max-h-[55vh] overflow-y-auto pr-1">
                    {(editing.sectionsJson || []).map((sec, idx) => (
                      <div key={sec.id} className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <label className="flex items-center gap-2 font-bold text-slate-900">
                            <input
                              type="checkbox"
                              checked={sec.enabled}
                              onChange={(e) => {
                                const next = [...(editing.sectionsJson || [])];
                                next[idx] = { ...sec, enabled: e.target.checked };
                                setEditing({ ...editing, sectionsJson: next });
                              }}
                            />
                            <span>{sec.title}</span>
                          </label>
                          <div className="flex items-center gap-1">
                            <button type="button" onClick={() => moveSection(idx, -1)} className="p-1 rounded bg-white border hover:bg-slate-100">
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button type="button" onClick={() => moveSection(idx, 1)} className="p-1 rounded bg-white border hover:bg-slate-100">
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                        {sec.enabled && (
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            <input
                              value={sec.content}
                              onChange={(e) => {
                                const next = [...(editing.sectionsJson || [])];
                                next[idx] = { ...sec, content: e.target.value };
                                setEditing({ ...editing, sectionsJson: next });
                              }}
                              placeholder="সেকশনের বিস্তারিত..."
                              className="sm:col-span-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5"
                            />
                            <select
                              value={sec.bgTone}
                              onChange={(e) => {
                                const next = [...(editing.sectionsJson || [])];
                                next[idx] = { ...sec, bgTone: e.target.value as LandingSectionConfig['bgTone'] };
                                setEditing({ ...editing, sectionsJson: next });
                              }}
                              className="rounded-lg border border-slate-200 bg-white px-2 py-1.5"
                            >
                              <option value="white">White ব্যাকগ্রাউন্ড</option>
                              <option value="soft">Soft Tint</option>
                              <option value="accent">Accent Card</option>
                            </select>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {editorTab === 'pricing' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="space-y-1">
                      <span className="font-semibold text-slate-700">ঢাকার ভেতরে ডেলিভারি (৳)</span>
                      <input
                        type="number"
                        value={editing.deliveryInsideDhaka ?? 60}
                        onChange={(e) => setEditing({ ...editing, deliveryInsideDhaka: Number(e.target.value) })}
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="font-semibold text-slate-700">ঢাকার বাইরে ডেলিভারি (৳)</span>
                      <input
                        type="number"
                        value={editing.deliveryOutsideDhaka ?? 120}
                        onChange={(e) => setEditing({ ...editing, deliveryOutsideDhaka: Number(e.target.value) })}
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="font-semibold text-slate-700">ফ্রি ডেলিভারি মিনিমাম অর্ডার (৳)</span>
                      <input
                        type="number"
                        value={editing.freeDeliveryMinAmount ?? 0}
                        onChange={(e) => setEditing({ ...editing, freeDeliveryMinAmount: Number(e.target.value) })}
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="font-semibold text-slate-700">অফার শেষের সময় (Countdown ISO)</span>
                      <input
                        type="datetime-local"
                        value={editing.offerEndsAt || ''}
                        onChange={(e) => setEditing({ ...editing, offerEndsAt: e.target.value })}
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono"
                      />
                    </label>
                    <label className="space-y-1 sm:col-span-2">
                      <span className="font-semibold text-slate-700">গ্যারান্টি ও রিটার্ন নোট</span>
                      <input
                        value={editing.guaranteeText || ''}
                        onChange={(e) => setEditing({ ...editing, guaranteeText: e.target.value })}
                        className="w-full rounded-xl border border-slate-300 px-3 py-2"
                      />
                    </label>
                    <label className="space-y-1 sm:col-span-2">
                      <span className="font-semibold text-slate-700">ভ্যারিয়েন্ট অপশন (কমা দিয়ে আলাদা করুন)</span>
                      <input
                        value={(editing.variantsJson || []).join(', ')}
                        onChange={(e) =>
                          setEditing({
                            ...editing,
                            variantsJson: e.target.value
                              .split(',')
                              .map((x) => x.trim())
                              .filter(Boolean),
                          })
                        }
                        className="w-full rounded-xl border border-slate-300 px-3 py-2"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="font-semibold text-slate-700">হোয়াটসঅ্যাপ নম্বর</span>
                      <input
                        value={editing.whatsappNumber || ''}
                        onChange={(e) => setEditing({ ...editing, whatsappNumber: e.target.value })}
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="font-semibold text-slate-700">হটলাইন নম্বর</span>
                      <input
                        value={editing.hotline || ''}
                        onChange={(e) => setEditing({ ...editing, hotline: e.target.value })}
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono"
                      />
                    </label>
                  </div>
                )}

                {editorTab === 'seo' && (
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <label className="space-y-1">
                        <span className="font-semibold text-slate-700">প্রকাশের অবস্থা (Moderation)</span>
                        <select
                          value={editing.status || 'published'}
                          onChange={(e) =>
                            setEditing({ ...editing, status: e.target.value as LandingPageDTO['status'] })
                          }
                          className="w-full rounded-xl border border-slate-300 px-3 py-2 bg-white font-bold"
                        >
                          <option value="published">Published (লাইভ)</option>
                          <option value="draft">Draft (খসড়া)</option>
                          <option value="pending_approval">Pending Approval</option>
                          <option value="suspended">Suspended (স্থগিত)</option>
                        </select>
                      </label>
                      <label className="space-y-1">
                        <span className="font-semibold text-slate-700">Meta Pixel ID (Consent-Aware)</span>
                        <input
                          value={editing.pixelId || ''}
                          onChange={(e) => setEditing({ ...editing, pixelId: e.target.value })}
                          placeholder="e.g. 123456789012345"
                          className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono"
                        />
                      </label>
                      <label className="space-y-1 sm:col-span-2">
                        <span className="font-semibold text-slate-700">SEO Meta Title</span>
                        <input
                          value={editing.metaTitle || ''}
                          onChange={(e) => setEditing({ ...editing, metaTitle: e.target.value })}
                          className="w-full rounded-xl border border-slate-300 px-3 py-2"
                        />
                      </label>
                      <label className="space-y-1 sm:col-span-2">
                        <span className="font-semibold text-slate-700">SEO Meta Description</span>
                        <textarea
                          rows={2}
                          value={editing.metaDescription || ''}
                          onChange={(e) => setEditing({ ...editing, metaDescription: e.target.value })}
                          className="w-full rounded-xl border border-slate-300 px-3 py-2"
                        />
                      </label>
                    </div>
                    <div className="flex flex-wrap items-center gap-4 font-semibold pt-2 border-t">
                      <label className="flex items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={editing.publishedToWeb ?? true}
                          onChange={(e) => setEditing({ ...editing, publishedToWeb: e.target.checked })}
                        />
                        Customer Website-এ দেখান
                      </label>
                      <label className="flex items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={editing.publishedToSlider ?? false}
                          onChange={(e) => setEditing({ ...editing, publishedToSlider: e.target.checked })}
                        />
                        Homepage Slider-এ দেখান
                      </label>
                      <label className="flex items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={editing.speakerEnabled ?? true}
                          onChange={(e) => setEditing({ ...editing, speakerEnabled: e.target.checked })}
                        />
                        Speaker / Voice চালু রাখুন
                      </label>
                      <label className="flex items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={editing.analyticsConsentRequired ?? true}
                          onChange={(e) => setEditing({ ...editing, analyticsConsentRequired: e.target.checked })}
                        />
                        Pixel Consent Guard
                      </label>
                    </div>
                  </div>
                )}
              </div>

              {/* Right 5 Cols: Real Live Preview Frame */}
              <div className="lg:col-span-5 bg-slate-100 rounded-2xl p-4 flex flex-col items-center border border-slate-200">
                <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-3">
                  লাইভ {previewDevice === 'mobile' ? 'মোবাইল' : 'ডেস্কটপ'} প্রিভিউ
                </p>
                <div
                  className={`bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden transition-all ${
                    previewDevice === 'mobile' ? 'w-[280px]' : 'w-full'
                  }`}
                >
                  <div className="bg-gradient-to-br from-[#8E1B31] to-[#4A1780] p-4 text-white space-y-1.5">
                    <span className="inline-block text-[9px] font-bold px-2 py-0.5 rounded-full bg-amber-300 text-slate-900">
                      {TEMPLATES.find((t) => t.key === editing.templateKey)?.label || 'অফার'}
                    </span>
                    <h4 className="text-sm font-bold leading-snug">{editing.title || 'শিরোনাম'}</h4>
                    <p className="text-[11px] text-white/85 line-clamp-2">{editing.subtitle}</p>
                  </div>
                  <div className="p-3 space-y-2 text-[11px]">
                    {(editing.sectionsJson || [])
                      .filter((s) => s.enabled)
                      .slice(0, 5)
                      .map((s) => (
                        <div key={s.id} className="p-2 rounded-lg bg-slate-50 border border-slate-100">
                          <p className="font-bold text-slate-800">{s.title}</p>
                          <p className="text-slate-500 line-clamp-1">{s.content}</p>
                        </div>
                      ))}
                    <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 flex items-center justify-between font-bold">
                      <span>ডেলিভারি: ৳{editing.deliveryInsideDhaka ?? 60} / ৳{editing.deliveryOutsideDhaka ?? 120}</span>
                      <span>{(editing.productIds || []).length} পণ্য</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="px-6 py-3.5 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button type="button" onClick={() => setEditing(null)} className="px-4 py-2 rounded-xl bg-white border border-slate-200 text-xs font-bold">
                বাতিল
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-6 py-2 rounded-xl bg-[#8E1B31] text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
              >
                <Save className="w-4 h-4" /> {busy ? 'সেভ হচ্ছে...' : 'সংরক্ষণ ও পাবলিশ করুন'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
