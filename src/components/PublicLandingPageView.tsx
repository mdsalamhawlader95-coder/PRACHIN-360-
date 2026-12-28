import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Copy,
  Download,
  HelpCircle,
  MessageCircle,
  PhoneCall,
  QrCode,
  Share2,
  ShieldCheck,
  ShoppingBag,
  Star,
  Truck,
  Video,
  X,
} from 'lucide-react';
import { optionalAuthFetch } from '../lib/firebase.ts';
import { downloadQrPng, downloadQrSvg, generateQrSvgString } from '../lib/qrCodeSvg.ts';
import { ReadAloudButton } from './ReadAloudButton.tsx';
import { ProductDetailModal } from './ProductDetailModal.tsx';
import type { OrderDTO, ProductDTO } from '../data/services.ts';

interface LandingSection {
  id: string;
  key: string;
  title: string;
  enabled: boolean;
  order: number;
  content: string;
  bgTone?: string;
}

interface LandingPageRecord {
  id: number;
  slug: string;
  title: string;
  subtitle: string;
  bannerImageUrl: string;
  themeTone: string;
  productIds: number[];
  commissionPercent: number;
  whatsappNumber: string;
  hotline: string;
  youtubeUrl: string;
  extraImages: string[];
  speakerEnabled: boolean;
  publishedToWeb: boolean;
  deliveryInsideDhaka?: number;
  deliveryOutsideDhaka?: number;
  freeDeliveryMinAmount?: number;
  guaranteeText?: string;
  variantsJson?: string[];
  sectionsJson?: LandingSection[];
  reviewsJson?: Array<{ name: string; location: string; rating: number; comment: string; verified?: boolean }>;
  faqs: Array<{ q: string; a: string }>;
}

const BD_DIVISIONS = ['ঢাকা', 'চট্টগ্রাম', 'রাজশাহী', 'খুলনা', 'বরিশাল', 'সিলেট', 'রংপুর', 'ময়মনসিংহ'];

function detectDeviceType(): 'mobile' | 'tablet' | 'desktop' {
  if (typeof window === 'undefined') return 'desktop';
  const w = window.innerWidth;
  if (w < 768) return 'mobile';
  if (w < 1024) return 'tablet';
  return 'desktop';
}

export function PublicLandingPageView({
  slug,
  vendorSlug,
  guestId,
  onBack,
  onOrderProduct,
  onLiveChat,
  onOrderSuccess,
}: {
  slug: string;
  vendorSlug?: string;
  guestId?: string;
  onBack: () => void;
  onOrderProduct: (p: ProductDTO) => void;
  onLiveChat: (msg: string) => void;
  onOrderSuccess?: (order: OrderDTO) => void;
}) {
  const [page, setPage] = useState<LandingPageRecord | null>(null);
  const [products, setProducts] = useState<ProductDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [detailProduct, setDetailProduct] = useState<ProductDTO | null>(null);
  const [showQrModal, setShowQrModal] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  // Inline COD Order Form State
  const [selectedProductId, setSelectedProductId] = useState<number>(0);
  const [selectedVariant, setSelectedVariant] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [division, setDivision] = useState('ঢাকা');
  const [district, setDistrict] = useState('ঢাকা');
  const [upazila, setUpazila] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('ক্যাশ অন ডেলিভারি (COD)');
  const [orderBusy, setOrderBusy] = useState(false);
  const [orderErr, setOrderErr] = useState('');
  const [confirmedOrder, setConfirmedOrder] = useState<OrderDTO | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const endpoint = vendorSlug
      ? `/api/platform/landing-pages/resolve?slug=${encodeURIComponent(slug)}&vendorSlug=${encodeURIComponent(vendorSlug)}`
      : `/api/platform/landing-pages/${encodeURIComponent(slug)}`;

    optionalAuthFetch(endpoint)
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'ল্যান্ডিং পেজ পাওয়া যায়নি।');
        return data;
      })
      .then((data) => {
        if (cancelled) return;
        setPage(data.landingPage);
        const list = (data.products || []) as ProductDTO[];
        setProducts(list);
        if (list[0]) setSelectedProductId(list[0].id);
        const variants = data.landingPage?.variantsJson || [];
        if (variants[0]) setSelectedVariant(variants[0]);

        // Fire real page view event
        optionalAuthFetch(`/api/platform/landing-pages/${encodeURIComponent(data.landingPage.slug)}/track`, {
          method: 'POST',
          headers: guestId ? { 'x-guest-id': guestId } : undefined,
          body: JSON.stringify({
            eventType: 'view',
            visitorId: guestId || 'anon',
            deviceType: detectDeviceType(),
            campaignSource: new URLSearchParams(window.location.search).get('utm_source') || 'direct',
          }),
        }).catch(() => {});
      })
      .catch((e) => {
        if (!cancelled) setErr(e instanceof Error ? e.message : 'লোড ব্যর্থ');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [slug, vendorSlug, guestId]);

  const selectedProduct = useMemo(
    () => products.find((p) => p.id === selectedProductId) || products[0] || null,
    [products, selectedProductId],
  );

  const unitPrice = selectedProduct?.price || 0;
  const subtotal = unitPrice * quantity;
  const freeMin = Number(page?.freeDeliveryMinAmount || 0);
  const baseDelivery =
    division === 'ঢাকা' && district.includes('ঢাকা')
      ? Number(page?.deliveryInsideDhaka ?? 60)
      : Number(page?.deliveryOutsideDhaka ?? 120);
  const deliveryCharge = freeMin > 0 && subtotal >= freeMin ? 0 : baseDelivery;
  const grandTotal = subtotal + deliveryCharge;

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!page || !selectedProduct) return;
    setOrderBusy(true);
    setOrderErr('');
    try {
      const idempotencyKey = `lp_${page.id}_${selectedProduct.id}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const res = await optionalAuthFetch('/api/orders', {
        method: 'POST',
        headers: guestId ? { 'x-guest-id': guestId } : undefined,
        body: JSON.stringify({
          guestId,
          idempotencyKey,
          productId: selectedProduct.id,
          productName: selectedProduct.name,
          quantity,
          unitPrice: selectedProduct.price,
          deliveryCharge,
          totalPrice: grandTotal,
          customerName: customerName.trim(),
          customerPhone: customerPhone.trim(),
          customerAddress: customerAddress.trim(),
          division,
          district: district.trim() || division,
          upazila: upazila.trim(),
          variantNote: selectedVariant,
          paymentMethod,
          landingPageId: page.id,
          landingSlug: page.slug,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'অর্ডার সম্পন্ন করা যায়নি।');
      setConfirmedOrder(data.order);
      onOrderSuccess?.(data.order);
    } catch (e) {
      setOrderErr(e instanceof Error ? e.message : 'অর্ডার ব্যর্থ');
    } finally {
      setOrderBusy(false);
    }
  };

  if (loading) {
    return <div className="min-h-[60vh] flex items-center justify-center text-sm text-slate-500">ল্যান্ডিং পেজ লোড হচ্ছে...</div>;
  }

  if (err || !page) {
    return (
      <div className="max-w-xl mx-auto py-20 px-4 text-center space-y-4">
        <div className="text-base font-bold text-rose-800">{err || 'ল্যান্ডিং পেজ পাওয়া যায়নি।'}</div>
        <button type="button" onClick={onBack} className="px-5 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-bold">
          হোমপেজে ফিরে যান
        </button>
      </div>
    );
  }

  if (!page.publishedToWeb) {
    return (
      <div className="min-h-[70vh] flex flex-col items-center justify-center p-6 text-center bg-[#F4F5F7]">
        <div className="bg-amber-50 border border-amber-200 p-8 rounded-2xl max-w-md shadow-sm space-y-4">
          <h2 className="text-xl font-bold text-amber-900">পেজটি বর্তমানে বন্ধ আছে</h2>
          <p className="text-slate-600 text-sm leading-relaxed">
            সুপার অ্যাডমিন প্যানেল থেকে এই ল্যান্ডিং পেজটি সাময়িকভাবে বন্ধ রাখা হয়েছে।
          </p>
          <button type="button" onClick={onBack} className="px-5 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-bold">
            হোমপেজে ফিরে যান
          </button>
        </div>
      </div>
    );
  }

  const shareUrl = typeof window !== 'undefined' ? window.location.href : '';
  const allImages = [page.bannerImageUrl, ...(page.extraImages || [])].filter(Boolean);
  const speakerText = `${page.title}. ${page.subtitle}. মেসার্স প্রাচীন কেয়ার লিমিটেড। হটলাইন: ${page.hotline}.`;
  const activeSections = (page.sectionsJson || []).filter((s) => s.enabled);

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900 pb-20">
      {/* Top Bar Navigation & Share Strip */}
      <div className="bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-5xl mx-auto px-4 h-14 flex items-center justify-between gap-3">
          <button type="button" onClick={onBack} className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 hover:text-slate-900">
            <ArrowLeft className="w-4 h-4" /> হোমে ফিরুন
          </button>
          <div className="flex items-center gap-2">
            {page.speakerEnabled && <ReadAloudButton compact text={speakerText} />}
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(shareUrl);
                setCopiedUrl(true);
                setTimeout(() => setCopiedUrl(false), 2000);
              }}
              className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold inline-flex items-center gap-1"
            >
              <Copy className="w-3.5 h-3.5" /> {copiedUrl ? 'কপিড' : 'লিঙ্ক'}
            </button>
            <button
              type="button"
              onClick={() => setShowQrModal(true)}
              className="p-1.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900"
              title="QR Code"
            >
              <QrCode className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      <main className="max-w-5xl mx-auto px-4 pt-6 space-y-8">
        {/* Hero Banner */}
        <div className="bg-gradient-to-br from-[#8E1B31] via-[#7A1529] to-[#4A1780] text-white rounded-3xl p-6 sm:p-10 shadow-lg space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="px-3 py-1 rounded-full bg-[#F2D874] text-[#2A1B02] text-xs font-bold">
              মেসার্স প্রাচীন কেয়ার লিমিটেড · যাচাইকৃত অফার
            </span>
            <span className="text-xs text-rose-100 font-mono">হটলাইন: {page.hotline}</span>
          </div>
          <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight leading-snug">{page.title}</h1>
          <p className="text-sm sm:text-base text-rose-100/95 leading-relaxed max-w-2xl">{page.subtitle}</p>
          <div className="flex flex-wrap items-center gap-3 pt-2">
            <a
              href="#lp-order-form"
              className="px-6 py-2.5 rounded-full bg-[#E8B23A] hover:bg-[#F5C54E] text-[#2B1B00] text-xs sm:text-sm font-bold flex items-center gap-2 shadow-sm"
            >
              <ShoppingBag className="w-4 h-4" /> এখনই অর্ডার করুন
            </a>
            <a
              href={`https://wa.me/${page.whatsappNumber.replace(/\D/g, '')}?text=${encodeURIComponent(`হ্যালো, ${page.title} সম্পর্কে জানতে চাই।`)}`}
              target="_blank"
              rel="noreferrer"
              className="px-5 py-2.5 rounded-full bg-[#0F766E] hover:bg-[#0D5C56] text-white text-xs sm:text-sm font-bold flex items-center gap-2"
            >
              <MessageCircle className="w-4 h-4" /> হোয়াটসঅ্যাপে চ্যাট
            </a>
            <a
              href={`tel:${page.hotline}`}
              className="px-5 py-2.5 rounded-full bg-white/15 hover:bg-white/25 border border-white/30 text-white text-xs sm:text-sm font-bold flex items-center gap-2"
            >
              <PhoneCall className="w-4 h-4 text-[#F2D874]" /> সরাসরি কল
            </a>
          </div>
        </div>

        {/* Gallery */}
        {allImages.length > 0 && (
          <div className="bg-white rounded-3xl border border-slate-200 p-4 sm:p-6 space-y-4">
            <div className="aspect-video bg-slate-100 rounded-2xl overflow-hidden border">
              <img src={allImages[activeImageIdx] || allImages[0]} alt={page.title} className="w-full h-full object-cover" />
            </div>
            {allImages.length > 1 && (
              <div className="flex gap-2 overflow-x-auto pb-1">
                {allImages.map((img, i) => (
                  <button
                    key={`${img}-${i}`}
                    type="button"
                    onClick={() => setActiveImageIdx(i)}
                    className={`w-16 h-16 rounded-xl overflow-hidden border-2 shrink-0 ${
                      activeImageIdx === i ? 'border-[#8E1B31]' : 'border-slate-200'
                    }`}
                  >
                    <img src={img} alt="" className="w-full h-full object-cover" />
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Dynamic Configured Story / Feature Sections */}
        {activeSections.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {activeSections
              .filter((s) => s.key !== 'hero' && s.key !== 'order_form' && s.key !== 'footer' && s.content)
              .slice(0, 8)
              .map((sec) => (
                <div
                  key={sec.id}
                  className={`rounded-2xl border p-4 sm:p-5 space-y-1.5 ${
                    sec.bgTone === 'accent'
                      ? 'bg-amber-50/70 border-amber-200'
                      : sec.bgTone === 'soft'
                        ? 'bg-slate-50 border-slate-200'
                        : 'bg-white border-slate-200'
                  }`}
                >
                  <h3 className="text-sm font-bold text-slate-900">{sec.title}</h3>
                  <p className="text-xs text-slate-600 leading-relaxed">{sec.content}</p>
                </div>
              ))}
          </div>
        )}

        {/* YouTube Video */}
        {page.youtubeUrl && (
          <div className="bg-white rounded-3xl border border-slate-200 p-5 space-y-3">
            <div className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Video className="w-5 h-5 text-[#8E1B31]" /> পণ্য ও সেবা টিউটোরিয়াল ভিডিও
            </div>
            <div className="aspect-video rounded-2xl overflow-hidden bg-slate-900">
              <iframe
                src={page.youtubeUrl.replace('watch?v=', 'embed/')}
                title="Tutorial Video"
                className="w-full h-full border-0"
                allowFullScreen
              />
            </div>
          </div>
        )}

        {/* Product Cards with Gallery Zoom */}
        <div className="space-y-4">
          <h2 className="text-lg font-bold text-slate-900">নির্বাচিত পণ্য ও প্যাকেজ ({products.length})</h2>
          <div className="product-grid">
            {products.map((p) => (
              <article
                key={p.id}
                className="product-card bg-white rounded-2xl border border-slate-200 p-4 gap-3 shadow-xs"
              >
                <div className="space-y-2.5">
                  {p.imageUrls?.[0] && (
                    <div
                      onClick={() => {
                        setDetailProduct(p);
                        optionalAuthFetch(`/api/platform/landing-pages/${encodeURIComponent(page.slug)}/track`, {
                          method: 'POST',
                          body: JSON.stringify({ eventType: 'product_view', visitorId: guestId || 'anon' }),
                        }).catch(() => {});
                      }}
                      className="product-image rounded-xl bg-slate-100 border cursor-pointer"
                    >
                      <img src={p.imageUrls[0]} alt={p.name} />
                    </div>
                  )}
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 line-clamp-1">{p.name}</h3>
                    <p className="text-[11px] text-slate-500">{p.category}</p>
                  </div>
                  <div className="flex items-baseline gap-2">
                    <span className="text-base font-bold font-mono text-[#8E1B31]">৳{p.price}</span>
                    {p.oldPrice > p.price && (
                      <span className="text-xs text-slate-400 line-through font-mono">৳{p.oldPrice}</span>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setDetailProduct(p)}
                    className="flex-1 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold"
                  >
                    ছবি ও তথ্য
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedProductId(p.id);
                      document.getElementById('lp-order-form')?.scrollIntoView({ behavior: 'smooth' });
                    }}
                    className="flex-1 py-2 rounded-xl bg-[#8E1B31] text-white text-xs font-bold"
                  >
                    নির্বাচন করুন
                  </button>
                </div>
              </article>
            ))}
          </div>
        </div>

        {/* Inline COD / MFS Checkout Order Form */}
        {selectedProduct && (
          <section id="lp-order-form" className="bg-white rounded-3xl border-2 border-[#8E1B31]/30 p-6 sm:p-8 shadow-md space-y-5">
            <div>
              <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-rose-50 text-[#8E1B31]">
                তাৎক্ষণিক ক্যাশ অন ডেলিভারি (COD) অর্ডার ফর্ম
              </span>
              <h2 className="text-xl font-extrabold text-slate-900 mt-2">
                অর্ডার সম্পন্ন করতে নিচের তথ্য পূরণ করুন
              </h2>
            </div>

            {confirmedOrder ? (
              <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-6 text-center space-y-3">
                <CheckCircle2 className="w-12 h-12 text-emerald-600 mx-auto" />
                <h3 className="text-lg font-extrabold text-emerald-900">
                  আপনার অর্ডার সফলভাবে গৃহীত হয়েছে!
                </h3>
                <p className="text-sm font-mono font-bold text-slate-900">
                  অর্ডার কোড: {confirmedOrder.orderCode} • মোট মূল্য: ৳{confirmedOrder.totalPrice}
                </p>
                <p className="text-xs text-slate-600">
                  শীঘ্রই আমাদের প্রতিনিধি {confirmedOrder.customerPhone} নম্বরে কল করে কনফার্ম করবেন।
                </p>
                <button
                  type="button"
                  onClick={() => setConfirmedOrder(null)}
                  className="px-5 py-2 rounded-xl bg-emerald-700 text-white text-xs font-bold"
                >
                  আরেকটি অর্ডার করুন
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmitOrder} className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-7 space-y-3.5 text-xs">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="space-y-1 sm:col-span-2">
                      <span className="font-bold text-slate-700">পণ্য নির্বাচন করুন *</span>
                      <select
                        value={selectedProduct.id}
                        onChange={(e) => setSelectedProductId(Number(e.target.value))}
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 font-semibold"
                      >
                        {products.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} — ৳{p.price}
                          </option>
                        ))}
                      </select>
                    </label>

                    {page.variantsJson && page.variantsJson.length > 0 && (
                      <label className="space-y-1">
                        <span className="font-bold text-slate-700">প্যাকেজ / ভ্যারিয়েন্ট</span>
                        <select
                          value={selectedVariant}
                          onChange={(e) => setSelectedVariant(e.target.value)}
                          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5"
                        >
                          {page.variantsJson.map((v) => (
                            <option key={v} value={v}>{v}</option>
                          ))}
                        </select>
                      </label>
                    )}

                    <label className="space-y-1">
                      <span className="font-bold text-slate-700">পরিমাণ (Quantity)</span>
                      <input
                        type="number"
                        min={1}
                        max={20}
                        value={quantity}
                        onChange={(e) => setQuantity(Math.max(1, Number(e.target.value) || 1))}
                        className="w-full rounded-xl border border-slate-300 px-3 py-2.5 font-mono font-bold"
                      />
                    </label>

                    <label className="space-y-1">
                      <span className="font-bold text-slate-700">আপনার নাম *</span>
                      <input
                        required
                        value={customerName}
                        onChange={(e) => setCustomerName(e.target.value)}
                        placeholder="পূর্ণ নাম লিখুন"
                        className="w-full rounded-xl border border-slate-300 px-3 py-2.5"
                      />
                    </label>

                    <label className="space-y-1">
                      <span className="font-bold text-slate-700">মোবাইল নম্বর *</span>
                      <input
                        required
                        type="tel"
                        value={customerPhone}
                        onChange={(e) => setCustomerPhone(e.target.value)}
                        placeholder="01XXXXXXXXX"
                        className="w-full rounded-xl border border-slate-300 px-3 py-2.5 font-mono"
                      />
                    </label>

                    <label className="space-y-1">
                      <span className="font-bold text-slate-700">বিভাগ *</span>
                      <select
                        value={division}
                        onChange={(e) => {
                          setDivision(e.target.value);
                          setDistrict(e.target.value);
                        }}
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5"
                      >
                        {BD_DIVISIONS.map((d) => (
                          <option key={d} value={d}>{d}</option>
                        ))}
                      </select>
                    </label>

                    <label className="space-y-1">
                      <span className="font-bold text-slate-700">জেলা / উপজেলা *</span>
                      <input
                        required
                        value={upazila || district}
                        onChange={(e) => {
                          setUpazila(e.target.value);
                          setDistrict(e.target.value);
                        }}
                        placeholder="জেলা ও থানার নাম"
                        className="w-full rounded-xl border border-slate-300 px-3 py-2.5"
                      />
                    </label>

                    <label className="space-y-1 sm:col-span-2">
                      <span className="font-bold text-slate-700">সম্পূর্ণ ঠিকানা *</span>
                      <textarea
                        required
                        rows={2}
                        value={customerAddress}
                        onChange={(e) => setCustomerAddress(e.target.value)}
                        placeholder="বাসা/রোড নম্বর, গ্রাম/এলাকা..."
                        className="w-full rounded-xl border border-slate-300 px-3 py-2"
                      />
                    </label>
                  </div>
                </div>

                {/* Order Summary Box */}
                <div className="lg:col-span-5 bg-slate-50 rounded-2xl border border-slate-200 p-5 flex flex-col justify-between space-y-4">
                  <div className="space-y-3 text-xs">
                    <h4 className="font-bold text-slate-900 text-sm">অর্ডার সামারি</h4>
                    <div className="flex justify-between">
                      <span className="text-slate-600">{selectedProduct.name} × {quantity}</span>
                      <span className="font-mono font-bold text-slate-900">৳{subtotal.toLocaleString('en-US')}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-600">ডেলিভারি চার্জ ({division})</span>
                      <span className="font-mono font-bold text-emerald-700">
                        {deliveryCharge === 0 ? 'ফ্রি ডেলিভারি!' : `৳${deliveryCharge}`}
                      </span>
                    </div>
                    <div className="pt-2 border-t border-slate-200 flex justify-between text-base font-extrabold text-slate-900">
                      <span>সর্বমোট</span>
                      <span className="font-mono text-[#8E1B31]">৳{grandTotal.toLocaleString('en-US')}</span>
                    </div>
                    <label className="block space-y-1 pt-2">
                      <span className="font-bold text-slate-700">পেমেন্ট পদ্ধতি</span>
                      <select
                        value={paymentMethod}
                        onChange={(e) => setPaymentMethod(e.target.value)}
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-semibold"
                      >
                        <option>ক্যাশ অন ডেলিভারি (COD)</option>
                        <option>বিকাশ পেমেন্ট</option>
                        <option>নগদ পেমেন্ট</option>
                        <option>রকেট পেমেন্ট</option>
                      </select>
                    </label>
                    {page.guaranteeText && (
                      <p className="text-[11px] text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl p-2.5 font-medium">
                        {page.guaranteeText}
                      </p>
                    )}
                  </div>

                  {orderErr && <p className="text-xs text-rose-700 font-semibold">{orderErr}</p>}

                  <button
                    type="submit"
                    disabled={orderBusy}
                    className="w-full py-3.5 rounded-xl bg-[#8E1B31] hover:bg-[#6E1224] text-white font-bold text-sm shadow-md disabled:opacity-50"
                  >
                    {orderBusy ? 'অর্ডার কনফার্ম হচ্ছে...' : `অর্ডার কনফার্ম করুন (৳${grandTotal.toLocaleString('en-US')})`}
                  </button>
                </div>
              </form>
            )}
          </section>
        )}

        {/* Verified Reviews */}
        {page.reviewsJson && page.reviewsJson.length > 0 && (
          <div className="bg-white rounded-3xl border border-slate-200 p-6 space-y-4">
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Star className="w-5 h-5 text-amber-500" /> ক্রেতাদের মতামত
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {page.reviewsJson.map((rev, i) => (
                <div key={i} className="rounded-2xl bg-slate-50 border border-slate-200 p-4 space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-900">{rev.name} • {rev.location}</span>
                    <span className="text-amber-500 font-bold">{'★'.repeat(rev.rating || 5)}</span>
                  </div>
                  <p className="text-xs text-slate-600">{rev.comment}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* FAQs */}
        {page.faqs && page.faqs.length > 0 && (
          <div className="bg-white rounded-3xl border border-slate-200 p-6 space-y-4">
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <HelpCircle className="w-5 h-5 text-[#0F766E]" /> সাধারণ জিজ্ঞাসা (FAQ)
            </h2>
            <div className="space-y-3">
              {page.faqs.map((f, i) => (
                <div key={i} className="rounded-2xl bg-slate-50 border border-slate-200 p-4 space-y-1">
                  <h4 className="text-xs font-bold text-slate-900">প্রশ্ন: {f.q}</h4>
                  <p className="text-xs text-slate-600 leading-relaxed">উত্তর: {f.a}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Social Share Bar + Trust Badges */}
        <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
            <Share2 className="w-4 h-4 text-[#8E1B31]" /> অফারটি শেয়ার করুন:
          </span>
          <div className="flex flex-wrap gap-2 text-xs font-bold">
            <a
              href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}`}
              target="_blank"
              rel="noreferrer"
              className="px-3 py-1.5 rounded-lg bg-[#1877F2] text-white"
            >
              Facebook
            </a>
            <a
              href={`https://wa.me/?text=${encodeURIComponent(`${page.title} - ${shareUrl}`)}`}
              target="_blank"
              rel="noreferrer"
              className="px-3 py-1.5 rounded-lg bg-[#25D366] text-white"
            >
              WhatsApp
            </a>
            <button
              type="button"
              onClick={() => setShowQrModal(true)}
              className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 inline-flex items-center gap-1"
            >
              <QrCode className="w-3.5 h-3.5" /> QR ডাউনলোড
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-center">
          <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-1">
            <Truck className="w-6 h-6 text-[#0F766E] mx-auto" />
            <div className="text-xs font-bold text-slate-900">২৪–৭২ ঘণ্টায় ডেলিভারি</div>
            <div className="text-[11px] text-slate-500">সারাদেশে নিরাপদ ক্যাশ অন ডেলিভারি</div>
          </div>
          <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-1">
            <ShieldCheck className="w-6 h-6 text-[#8E1B31] mx-auto" />
            <div className="text-xs font-bold text-slate-900">১০০% মানসম্মত পণ্য</div>
            <div className="text-[11px] text-slate-500">যাচাইকৃত ও পরীক্ষিত ভেষজ ও ফুড সাপ্লিমেন্ট</div>
          </div>
          <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-1">
            <Star className="w-6 h-6 text-amber-500 mx-auto" />
            <div className="text-xs font-bold text-slate-900">সরাসরি কাস্টমার সহায়তা</div>
            <div className="text-[11px] text-slate-500">হটলাইন ও লাইভ চ্যাট সাপোর্ট</div>
          </div>
        </div>

        <footer className="text-center pt-8 border-t border-slate-200 text-xs text-slate-500 space-y-1">
          <p>© ২০২৬ {page.title} · মেসার্স প্রাচীন কেয়ার লিমিটেড</p>
          <p className="font-mono">হটলাইন: {page.hotline} · হোয়াটসঅ্যাপ: {page.whatsappNumber}</p>
        </footer>
      </main>

      {detailProduct && (
        <ProductDetailModal
          product={detailProduct}
          onClose={() => setDetailProduct(null)}
          onOrderProduct={(p) => {
            setSelectedProductId(p.id);
            onOrderProduct(p);
          }}
          onLiveChat={onLiveChat}
        />
      )}

      {showQrModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4" onClick={() => setShowQrModal(false)}>
          <div className="bg-white rounded-3xl max-w-sm w-full p-6 space-y-4 text-center shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h4 className="font-bold text-slate-900 text-sm">অফার QR কোড</h4>
              <button type="button" onClick={() => setShowQrModal(false)} className="p-1 text-slate-500 hover:bg-slate-100 rounded-lg">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div
              className="mx-auto w-56 h-56 p-3 rounded-2xl border border-slate-200 bg-white flex items-center justify-center"
              dangerouslySetInnerHTML={{ __html: generateQrSvgString(shareUrl, 200) }}
            />
            <div className="grid grid-cols-2 gap-2 text-xs font-bold">
              <button
                type="button"
                onClick={() => downloadQrSvg(shareUrl, `${page.slug}-qr.svg`)}
                className="py-2.5 rounded-xl bg-slate-100 text-slate-800 flex items-center justify-center gap-1"
              >
                <Download className="w-3.5 h-3.5" /> SVG
              </button>
              <button
                type="button"
                onClick={() => downloadQrPng(shareUrl, `${page.slug}-qr.png`)}
                className="py-2.5 rounded-xl bg-[#8E1B31] text-white flex items-center justify-center gap-1"
              >
                <Download className="w-3.5 h-3.5" /> PNG
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
