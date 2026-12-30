import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Building2,
  CheckCircle2,
  CreditCard,
  Image as ImageIcon,
  Maximize2,
  MessageCircle,
  PhoneCall,
  PlayCircle,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
  Video,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { OrderDTO, ProductDTO } from '../data/services.ts';
import { ProductVisual } from './ProductVisual.tsx';

export interface OrderSubmitPayload {
  productId: number;
  productName: string;
  quantity: number;
  unitPrice: number;
  customerName: string;
  customerPhone: string;
  customerAge: string;
  customerEmail?: string;
  customerAddress: string;
  issueNote: string;
  paymentMethod: string;
}

const PAYMENT_OPTIONS: Array<{
  id: string;
  label: string;
  sub: string;
  badge: string;
}> = [
  { id: 'বিকাশ', label: 'বিকাশ', sub: 'bKash', badge: 'bg-pink-50 text-pink-700 border-pink-200' },
  { id: 'নগদ', label: 'নগদ', sub: 'Nagad', badge: 'bg-orange-50 text-orange-700 border-orange-200' },
  { id: 'রকেট', label: 'রকেট', sub: 'Rocket', badge: 'bg-purple-50 text-purple-700 border-purple-200' },
  { id: 'ব্যাংক অ্যাকাউন্ট', label: 'ব্যাংক অ্যাকাউন্ট', sub: 'Bank', badge: 'bg-sky-50 text-sky-700 border-sky-200' },
  { id: 'ক্যাশ অন ডেলিভারি', label: 'ক্যাশ অন ডেলিভারি', sub: 'COD', badge: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
];

function getYoutubeEmbedUrl(url: string): string | null {
  if (!url) return null;
  try {
    const trimmed = url.trim();
    const ytMatch = trimmed.match(
      /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/,
    );
    if (ytMatch?.[1]) {
      return `https://www.youtube.com/embed/${ytMatch[1]}?rel=0`;
    }
    return null;
  } catch {
    return null;
  }
}

export function ProductDetailModal({
  product,
  allProducts,
  onClose,
  onOrderProduct,
  onSubmitOrder,
  onLiveChat,
}: {
  product: ProductDTO;
  allProducts?: ProductDTO[];
  onClose: () => void;
  onOrderProduct: (product: ProductDTO) => void;
  onSubmitOrder?: (payload: OrderSubmitPayload) => Promise<OrderDTO | null>;
  onLiveChat: (message: string) => void;
}) {
  const [selectedProductId, setSelectedProductId] = useState<number>(product.id);
  const activeProduct = useMemo(() => {
    if (allProducts && allProducts.length > 0) {
      return allProducts.find((p) => p.id === selectedProductId) || product;
    }
    return product;
  }, [allProducts, selectedProductId, product]);

  const rawImages = Array.isArray(activeProduct.imageUrls)
    ? activeProduct.imageUrls.filter((u) => typeof u === 'string' && u.trim().length > 0)
    : [];
  // Fixed 4 photo slots + 1 video slot = 5 media slots
  const photoSlots: Array<string | null> = [0, 1, 2, 3].map((idx) => rawImages[idx] || null);
  const videoUrl = (activeProduct.videoUrl || activeProduct.youtubeUrl || '').trim();
  const youtubeEmbed = getYoutubeEmbedUrl(videoUrl);

  const [activeSlot, setActiveSlot] = useState<number>(0); // 0..3 = photo slots, 4 = video slot
  const [zoomed, setZoomed] = useState(false);
  const [panOrigin, setPanOrigin] = useState('50% 50%');
  const [fullscreen, setFullscreen] = useState(false);

  // Checkout state
  const [quantity, setQuantity] = useState(1);
  const [paymentMethod, setPaymentMethod] = useState('বিকাশ');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerAge, setCustomerAge] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [issueNote, setIssueNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  const [createdOrder, setCreatedOrder] = useState<OrderDTO | null>(null);

  const activeImg = activeSlot >= 0 && activeSlot < 4 ? photoSlots[activeSlot] : null;
  const contactPhone = activeProduct.contactPhone || '01758401861';
  const whatsappClean = (activeProduct.whatsappNumber || contactPhone).replace(/\D/g, '');
  const waNumber = whatsappClean.startsWith('88') ? whatsappClean : `88${whatsappClean}`;
  const savings = Math.max(0, (activeProduct.oldPrice || 0) - activeProduct.price);
  const computedDiscount =
    activeProduct.discountPercent > 0
      ? activeProduct.discountPercent
      : activeProduct.oldPrice > activeProduct.price
        ? Math.round(((activeProduct.oldPrice - activeProduct.price) / activeProduct.oldPrice) * 100)
        : 0;
  const total = activeProduct.price * quantity;

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!zoomed) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
    const y = Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100));
    setPanOrigin(`${x.toFixed(1)}% ${y.toFixed(1)}%`);
  };

  const scrollToOrderBox = () => {
    const el = document.getElementById('p360-fullbox-order');
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleCheckoutSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');

    if (!onSubmitOrder) {
      onClose();
      onOrderProduct(activeProduct);
      return;
    }

    if (!customerName.trim() || customerName.trim().length < 2) {
      setErr('সঠিক নাম লিখুন।');
      return;
    }
    const normalizedPhone = customerPhone
      .replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d)))
      .replace(/[\s\-()]/g, '')
      .replace(/^\+/, '');
    const bdPhone =
      normalizedPhone.startsWith('8801') && normalizedPhone.length === 13
        ? normalizedPhone.slice(2)
        : normalizedPhone;
    if (!/^01[3-9]\d{8}$/.test(bdPhone)) {
      setErr('সঠিক বাংলাদেশি মোবাইল নম্বর দিন (যেমন: 017XXXXXXXX)।');
      return;
    }
    const ageEn = customerAge
      .replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d)))
      .trim();
    if (ageEn && (!/^\d{1,3}$/.test(ageEn) || Number(ageEn) < 1 || Number(ageEn) > 120)) {
      setErr('বয়স অবশ্যই ১ থেকে ১২০-এর মধ্যে বৈধ সংখ্যা হতে হবে।');
      return;
    }
    const emailTrim = customerEmail.trim();
    if (emailTrim && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(emailTrim)) {
      setErr('সঠিক জিমেইল / ইমেইল ঠিকানা দিন অথবা ঘরটি খালি রাখুন।');
      return;
    }
    if (!customerAddress.trim() || customerAddress.trim().length < 5) {
      setErr('সম্পূর্ণ ডেলিভারি ঠিকানা লিখুন।');
      return;
    }

    setSaving(true);
    try {
      const order = await onSubmitOrder({
        productId: activeProduct.id,
        productName: activeProduct.name,
        quantity,
        unitPrice: activeProduct.price,
        customerName: customerName.trim(),
        customerPhone: bdPhone,
        customerAge: ageEn,
        customerEmail: emailTrim || undefined,
        customerAddress: customerAddress.trim(),
        issueNote: issueNote.trim(),
        paymentMethod,
      });
      if (order) {
        setCreatedOrder(order);
      }
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'অর্ডার জমা দেওয়া যায়নি।');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <div className="fixed inset-0 z-[80] w-screen h-[100dvh] bg-slate-50 flex flex-col overflow-hidden">
        {/* Sticky Full-Display Top Bar with Clear Back Button */}
        <header className="shrink-0 bg-white border-b border-slate-200 px-3 sm:px-6 py-3 flex items-center justify-between gap-3 shadow-xs z-10">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-900 text-xs sm:text-sm font-bold flex items-center gap-1.5 shrink-0 transition-colors"
              aria-label="পেছনে ফিরুন"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back / পেছনে</span>
            </button>
            <div className="min-w-0">
              <p className="text-[11px] text-slate-500 truncate">
                {activeProduct.category} · {activeProduct.vendorName || 'PRACHIN 360'}
              </p>
              <h2 className="text-sm sm:text-base font-bold text-slate-900 truncate">
                {activeProduct.name}
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={scrollToOrderBox}
              className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#8E1B31] hover:bg-[#6C1223] text-white text-xs font-bold transition-colors"
            >
              <ShoppingBag className="w-3.5 h-3.5" /> অর্ডার বক্সে যান
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600"
              aria-label="বন্ধ করুন"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </header>

        {/* Scrollable Full-Display Content Body */}
        <div className="flex-1 min-h-0 overflow-y-auto">
          <div className="max-w-7xl mx-auto px-3 sm:px-6 py-4 sm:py-6 space-y-6 pb-16">
            {/* Top Grid: 5 Media Slots + Product Info & Direct Actions */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6">
              {/* Left (7 cols): Main Media Showcase + 5 Slots (4 Photos + 1 Video Tutorial) */}
              <div className="lg:col-span-7 space-y-3.5">
                <div className="bg-white rounded-2xl border border-slate-200 p-3 sm:p-4 shadow-xs space-y-3">
                  {/* Main Viewer */}
                  {activeSlot === 4 ? (
                    <div className="relative aspect-[16/10] rounded-2xl bg-slate-950 overflow-hidden flex items-center justify-center">
                      {videoUrl ? (
                        youtubeEmbed ? (
                          <iframe
                            src={youtubeEmbed}
                            title={`${activeProduct.name} ভিডিও টিউটোরিয়াল`}
                            className="w-full h-full border-0"
                            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                            allowFullScreen
                          />
                        ) : (
                          <video
                            controls
                            src={videoUrl}
                            className="w-full h-full object-contain bg-black"
                          />
                        )
                      ) : (
                        <div className="text-center text-slate-300 px-6 space-y-2">
                          <PlayCircle className="w-12 h-12 mx-auto text-slate-400" />
                          <p className="text-sm font-bold text-white">ভিডিও টিউটোরিয়াল স্লট</p>
                          <p className="text-xs text-slate-400">
                            এই পণ্যের ভিডিও টিউটোরিয়াল এখনো আপলোড করা হয়নি। আপলোড হলে এখানে সরাসরি চলবে।
                          </p>
                        </div>
                      )}
                      <span className="absolute top-3 left-3 px-2.5 py-1 rounded-lg bg-[#8E1B31] text-white text-[11px] font-bold flex items-center gap-1">
                        <Video className="w-3.5 h-3.5" /> ভিডিও টিউটোরিয়াল
                      </span>
                    </div>
                  ) : (
                    <div
                      onMouseMove={handleMouseMove}
                      onClick={() => activeImg && setZoomed((z) => !z)}
                      className={`relative aspect-[16/10] sm:aspect-[4/3] rounded-2xl bg-slate-50 border border-slate-100 overflow-hidden flex items-center justify-center ${
                        activeImg ? (zoomed ? 'cursor-zoom-out' : 'cursor-zoom-in') : ''
                      }`}
                    >
                      {activeImg ? (
                        <img
                          src={activeImg}
                          alt={`${activeProduct.name} - ছবি ${activeSlot + 1}`}
                          referrerPolicy="no-referrer"
                          style={{ transformOrigin: panOrigin }}
                          className={`w-full h-full object-contain transition-transform duration-200 ${
                            zoomed ? 'scale-175' : 'scale-100'
                          }`}
                        />
                      ) : (
                        <ProductVisual
                          name={activeProduct.name}
                          accentTone={activeProduct.accentTone}
                          giftNote={activeProduct.giftNote}
                          discountPercent={computedDiscount}
                          className="w-full h-full"
                        />
                      )}

                      <span className="absolute top-3 left-3 px-2.5 py-1 rounded-lg bg-slate-900/80 text-white text-[11px] font-bold">
                        ছবি {activeSlot + 1} / ৪
                      </span>

                      {computedDiscount > 0 && (
                        <span className="absolute bottom-3 left-3 px-2.5 py-1 rounded-lg bg-[#8E1B31] text-white text-xs font-bold shadow-xs">
                          {computedDiscount}% ছাড় {savings > 0 ? `• ৳${savings.toLocaleString('en-US')} সাশ্রয়` : ''}
                        </span>
                      )}

                      {activeImg && (
                        <div className="absolute top-3 right-3 flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setZoomed((z) => !z);
                            }}
                            className="p-2 rounded-xl bg-white/95 hover:bg-white text-slate-800 border border-slate-200 shadow-xs"
                            title={zoomed ? 'জুম আউট' : 'জুম ইন'}
                          >
                            {zoomed ? <ZoomOut className="w-4 h-4" /> : <ZoomIn className="w-4 h-4" />}
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setFullscreen(true);
                            }}
                            className="p-2 rounded-xl bg-white/95 hover:bg-white text-slate-800 border border-slate-200 shadow-xs"
                            title="ফুলস্ক্রিন"
                          >
                            <Maximize2 className="w-4 h-4" />
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Exactly 5 Media Slots: 4 Photo Boxes + 1 Video Tutorial Box */}
                  <div>
                    <p className="text-[11px] font-bold text-slate-500 mb-2">
                      পণ্যের ৫টি মিডিয়া স্লট (৪টি ছবির ঘর ও ১টি ভিডিও টিউটোরিয়াল)
                    </p>
                    <div className="grid grid-cols-5 gap-2">
                      {photoSlots.map((url, idx) => (
                        <button
                          key={`photo-slot-${idx}`}
                          type="button"
                          onClick={() => {
                            setActiveSlot(idx);
                            setZoomed(false);
                          }}
                          className={`relative aspect-square rounded-xl border-2 overflow-hidden flex flex-col items-center justify-center transition-all ${
                            activeSlot === idx
                              ? 'border-[#8E1B31] ring-2 ring-[#8E1B31]/20 bg-white'
                              : 'border-slate-200 bg-slate-50 hover:border-slate-300'
                          }`}
                        >
                          {url ? (
                            <img
                              src={url}
                              alt={`ছবি ${idx + 1}`}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <div className="text-center p-1">
                              <ImageIcon className="w-4 h-4 mx-auto text-slate-400" />
                              <span className="block text-[9px] sm:text-[10px] font-semibold text-slate-500 mt-0.5 leading-tight">
                                ছবি {idx + 1}
                              </span>
                            </div>
                          )}
                          {url && (
                            <span className="absolute bottom-0.5 inset-x-0.5 text-center bg-slate-900/70 text-white text-[9px] font-bold rounded py-0.5">
                              ছবি {idx + 1}
                            </span>
                          )}
                        </button>
                      ))}

                      {/* Slot 5: Video Tutorial */}
                      <button
                        type="button"
                        onClick={() => {
                          setActiveSlot(4);
                          setZoomed(false);
                        }}
                        className={`relative aspect-square rounded-xl border-2 overflow-hidden flex flex-col items-center justify-center transition-all ${
                          activeSlot === 4
                            ? 'border-[#8E1B31] ring-2 ring-[#8E1B31]/20 bg-rose-50'
                            : 'border-slate-200 bg-slate-900 text-white hover:border-[#8E1B31]/60'
                        }`}
                      >
                        <PlayCircle
                          className={`w-5 h-5 ${activeSlot === 4 ? 'text-[#8E1B31]' : 'text-white'}`}
                        />
                        <span
                          className={`text-[9px] sm:text-[10px] font-bold mt-0.5 leading-tight text-center px-0.5 ${
                            activeSlot === 4 ? 'text-[#8E1B31]' : 'text-slate-100'
                          }`}
                        >
                          ভিডিও {videoUrl ? '✓' : 'স্লট'}
                        </span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Right (5 cols): Details, Pricing, Contact Buttons & Payment Options */}
              <div className="lg:col-span-5 space-y-4">
                <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5 mb-2">
                      <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-md bg-slate-100 text-slate-700">
                        {activeProduct.category}
                      </span>
                      {activeProduct.formType && (
                        <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-md bg-emerald-50 text-emerald-700">
                          {activeProduct.formType}
                        </span>
                      )}
                      <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-md bg-sky-50 text-sky-700">
                        স্টক: {typeof activeProduct.stock === 'number' ? activeProduct.stock : 50}
                      </span>
                    </div>
                    <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 leading-snug">
                      {activeProduct.name}
                    </h1>
                    <p className="text-xs text-slate-500 mt-1">
                      ভেন্ডর / শপ: <span className="font-semibold text-slate-700">{activeProduct.vendorName || 'PRACHIN 360'}</span>
                    </p>
                  </div>

                  {/* Price Card */}
                  <div className="rounded-2xl bg-gradient-to-br from-[#FDF2F4] to-white border border-rose-200/70 p-4 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-[11px] font-semibold text-slate-500">ডিসকাউন্ট মূল্য</p>
                      <div className="flex items-baseline gap-2.5 mt-0.5">
                        <span className="text-3xl font-extrabold font-mono tabular-nums text-[#8E1B31]">
                          ৳{activeProduct.price.toLocaleString('en-US')}
                        </span>
                        {activeProduct.oldPrice > activeProduct.price && (
                          <span className="text-base font-mono tabular-nums text-slate-400 line-through">
                            MRP ৳{activeProduct.oldPrice.toLocaleString('en-US')}
                          </span>
                        )}
                      </div>
                    </div>
                    {computedDiscount > 0 && (
                      <div className="px-3 py-1.5 rounded-xl bg-[#8E1B31] text-white text-center">
                        <p className="text-sm font-extrabold font-mono">{computedDiscount}% OFF</p>
                        {savings > 0 && (
                          <p className="text-[10px] font-semibold">সাশ্রয় ৳{savings}</p>
                        )}
                      </div>
                    )}
                  </div>

                  {activeProduct.giftNote && (
                    <div className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs font-semibold text-amber-900">
                      বিশেষ অফার / গিফট: {activeProduct.giftNote}
                    </div>
                  )}

                  {/* Front Contact Actions: Live Chat, WhatsApp, Call */}
                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onLiveChat(`"${activeProduct.name}" (৳${activeProduct.price}) সম্পর্কে বিস্তারিত জানতে চাই।`);
                      }}
                      className="py-2.5 px-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex flex-col sm:flex-row items-center justify-center gap-1 transition-colors"
                    >
                      <MessageCircle className="w-4 h-4 shrink-0" />
                      <span>লাইভ চ্যাট</span>
                    </button>
                    <a
                      href={`https://wa.me/${waNumber}?text=${encodeURIComponent(`হ্যালো, আমি "${activeProduct.name}" (৳${activeProduct.price}) অর্ডার করতে চাই।`)}`}
                      target="_blank"
                      rel="noreferrer"
                      className="py-2.5 px-2 rounded-xl bg-[#0F766E] hover:bg-[#0D5C56] text-white text-xs font-bold flex flex-col sm:flex-row items-center justify-center gap-1 transition-colors"
                    >
                      <Smartphone className="w-4 h-4 shrink-0" />
                      <span>WhatsApp</span>
                    </a>
                    <a
                      href={`tel:${contactPhone.replace(/[^0-9+]/g, '')}`}
                      className="py-2.5 px-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex flex-col sm:flex-row items-center justify-center gap-1 transition-colors"
                    >
                      <PhoneCall className="w-4 h-4 shrink-0" />
                      <span>কল করুন</span>
                    </a>
                  </div>

                  {/* Payment Options Strip */}
                  <div className="space-y-2 pt-2 border-t border-slate-100">
                    <p className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                      <CreditCard className="w-4 h-4 text-[#8E1B31]" /> পেমেন্ট অপশন (নির্বাচন করুন)
                    </p>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {PAYMENT_OPTIONS.map((opt) => {
                        const selected = paymentMethod === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => {
                              setPaymentMethod(opt.id);
                              scrollToOrderBox();
                            }}
                            className={`px-2.5 py-2 rounded-xl border text-left transition-all ${
                              selected
                                ? 'border-[#8E1B31] bg-[#FDF2F4] ring-2 ring-[#8E1B31]/15'
                                : 'border-slate-200 bg-white hover:border-slate-300'
                            }`}
                          >
                            <p className="text-xs font-bold text-slate-900 truncate">{opt.label}</p>
                            <p className="text-[10px] text-slate-500">{opt.sub}</p>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Description, Formula, Dosage */}
                  <div className="space-y-2.5 text-xs sm:text-sm text-slate-700 leading-relaxed pt-2 border-t border-slate-100">
                    <p>{activeProduct.details || activeProduct.shortDesc || activeProduct.whyBuy}</p>
                    {(activeProduct.efficacyBn || activeProduct.benefitsBn) && (
                      <div className="rounded-xl bg-teal-50/70 border border-teal-200 p-3">
                        <p className="font-bold text-teal-900 text-xs mb-1">কার্যকারিতা ও উপকারিতা</p>
                        <p className="text-xs text-teal-800">
                          {activeProduct.efficacyBn || activeProduct.benefitsBn}
                        </p>
                      </div>
                    )}
                    {(activeProduct.formulaBn || activeProduct.formulaEn) && (
                      <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
                        <p className="font-bold text-slate-900 text-xs mb-1">মূল উপাদান ও ফর্মুলা</p>
                        <p className="text-xs text-slate-600">
                          {activeProduct.formulaBn || activeProduct.formulaEn}
                        </p>
                      </div>
                    )}
                    {(activeProduct.dosagePrimary || activeProduct.dosageEn) && (
                      <div className="rounded-xl bg-emerald-50/70 border border-emerald-200 p-3">
                        <p className="font-bold text-emerald-900 text-xs mb-1">ব্যবহারবিধি / ডোজ</p>
                        <p className="text-xs text-emerald-800">
                          {activeProduct.dosagePrimary || activeProduct.dosageEn}
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Bottom Full-Width Order Checkout Box (Product List on Top, Customer Form Below) */}
            <section
              id="p360-fullbox-order"
              className="bg-white rounded-3xl border-2 border-[#8E1B31]/20 shadow-sm overflow-hidden"
            >
              <div className="bg-gradient-to-r from-[#8E1B31] to-[#6C1223] text-white px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-base sm:text-lg font-extrabold flex items-center gap-2">
                    <ShoppingBag className="w-5 h-5" /> অর্ডার বক্স ও চেকআউট
                  </h3>
                  <p className="text-xs text-rose-100 mt-0.5">
                    সারা দেশে দ্রুত ডেলিভারি • অর্ডার কনফার্ম হলে সরাসরি কুরিয়ার বুকিং লাইনে যুক্ত হবে
                  </p>
                </div>
                <div className="flex items-center gap-1.5 text-xs font-semibold bg-white/15 px-3 py-1.5 rounded-xl">
                  <ShieldCheck className="w-4 h-4" /> যাচাইকৃত নিরাপদ অর্ডার
                </div>
              </div>

              {createdOrder ? (
                <div className="p-6 sm:p-10 text-center space-y-4 max-w-lg mx-auto">
                  <div className="w-16 h-16 mx-auto rounded-full bg-emerald-50 text-emerald-700 flex items-center justify-center">
                    <CheckCircle2 className="w-9 h-9" />
                  </div>
                  <h4 className="text-xl font-extrabold text-slate-900">
                    অর্ডার সফলভাবে গৃহীত হয়েছে!
                  </h4>
                  <p className="text-sm text-slate-600">
                    অর্ডার আইডি:{' '}
                    <span className="font-mono font-bold text-[#8E1B31]">{createdOrder.orderCode}</span>
                  </p>
                  <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 text-left text-sm space-y-2">
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500">পণ্য</span>
                      <span className="font-semibold text-slate-900 text-right">
                        {createdOrder.productName} × {createdOrder.quantity}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">মোট মূল্য</span>
                      <span className="font-mono font-bold text-[#8E1B31]">
                        ৳{createdOrder.totalPrice.toLocaleString('en-US')}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">পেমেন্ট পদ্ধতি</span>
                      <span className="font-medium text-slate-900">{createdOrder.paymentMethod}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">স্ট্যাটাস</span>
                      <span className="font-bold text-amber-700">{createdOrder.status}</span>
                    </div>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
                    <button
                      type="button"
                      onClick={() => setCreatedOrder(null)}
                      className="flex-1 py-3 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-bold text-sm"
                    >
                      আরেকটি অর্ডার করুন
                    </button>
                    <button
                      type="button"
                      onClick={onClose}
                      className="flex-1 py-3 rounded-xl bg-[#8E1B31] hover:bg-[#6C1223] text-white font-bold text-sm"
                    >
                      বাজারে ফিরে যান
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleCheckoutSubmit} className="p-4 sm:p-6 space-y-5">
                  {/* Top: Product List & Selected Summary */}
                  <div className="bg-slate-50 rounded-2xl border border-slate-200 p-4 space-y-3">
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wide">
                          নির্বাচিত প্রোডাক্ট
                        </p>
                        <h4 className="text-base font-extrabold text-slate-900 mt-0.5">
                          {activeProduct.name}
                        </h4>
                        <p className="text-xs text-slate-600 mt-0.5">
                          একক মূল্য:{' '}
                          <span className="font-mono font-bold text-[#8E1B31]">
                            ৳{activeProduct.price.toLocaleString('en-US')}
                          </span>
                          {activeProduct.oldPrice > activeProduct.price && (
                            <span className="ml-2 line-through text-slate-400 font-mono">
                              MRP ৳{activeProduct.oldPrice.toLocaleString('en-US')}
                            </span>
                          )}
                        </p>
                      </div>

                      <div className="flex items-center gap-4 shrink-0">
                        <div className="flex items-center border border-slate-300 rounded-xl bg-white overflow-hidden">
                          <button
                            type="button"
                            onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                            className="w-10 h-10 text-slate-700 hover:bg-slate-100 font-bold text-lg"
                          >
                            -
                          </button>
                          <span className="w-10 text-center text-sm font-mono font-bold">
                            {quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => setQuantity((q) => Math.min(20, q + 1))}
                            className="w-10 h-10 text-slate-700 hover:bg-slate-100 font-bold text-lg"
                          >
                            +
                          </button>
                        </div>
                        <div className="text-right">
                          <p className="text-[11px] text-slate-500">সর্বমোট</p>
                          <p className="text-xl font-extrabold font-mono text-[#8E1B31]">
                            ৳{total.toLocaleString('en-US')}
                          </p>
                        </div>
                      </div>
                    </div>

                    {allProducts && allProducts.length > 1 && (
                      <div className="pt-2 border-t border-slate-200/80">
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          প্রোডাক্ট লিস্ট থেকে পরিবর্তন করুন (ঐচ্ছিক)
                        </label>
                        <select
                          value={selectedProductId}
                          onChange={(e) => {
                            setSelectedProductId(Number(e.target.value));
                            setActiveSlot(0);
                          }}
                          className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#8E1B31]/25"
                        >
                          {allProducts
                            .filter((p) => p.active !== false)
                            .map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.serialNumber > 0 ? `#${p.serialNumber} ` : ''}
                                {p.name} — ৳{p.price}
                                {p.oldPrice > p.price ? ` (MRP ৳${p.oldPrice})` : ''}
                              </option>
                            ))}
                        </select>
                      </div>
                    )}
                  </div>

                  {/* Bottom: Customer Details & Delivery Info */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        আপনার নাম *
                      </label>
                      <input
                        required
                        type="text"
                        value={customerName}
                        onChange={(e) => setCustomerName(e.target.value)}
                        placeholder="সম্পূর্ণ নাম লিখুন"
                        className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#8E1B31]/25 focus:border-[#8E1B31]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        ফোন নম্বর *
                      </label>
                      <input
                        required
                        type="tel"
                        value={customerPhone}
                        onChange={(e) => setCustomerPhone(e.target.value)}
                        placeholder="01XXXXXXXXX"
                        className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#8E1B31]/25 focus:border-[#8E1B31]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        বয়স (ঐচ্ছিক)
                      </label>
                      <input
                        type="text"
                        value={customerAge}
                        onChange={(e) => setCustomerAge(e.target.value)}
                        placeholder="যেমন: ৩২"
                        className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#8E1B31]/25 focus:border-[#8E1B31]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        জিমেইল / ইমেইল (ঐচ্ছিক)
                      </label>
                      <input
                        type="email"
                        value={customerEmail}
                        onChange={(e) => setCustomerEmail(e.target.value)}
                        placeholder="name@gmail.com"
                        className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#8E1B31]/25 focus:border-[#8E1B31]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        পেমেন্ট পদ্ধতি *
                      </label>
                      <select
                        value={paymentMethod}
                        onChange={(e) => setPaymentMethod(e.target.value)}
                        className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#8E1B31]/25 focus:border-[#8E1B31]"
                      >
                        {PAYMENT_OPTIONS.map((opt) => (
                          <option key={opt.id} value={opt.id}>
                            {opt.label} ({opt.sub})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        ডেলিভারি তথ্য / নোট (ঐচ্ছিক)
                      </label>
                      <input
                        type="text"
                        value={issueNote}
                        onChange={(e) => setIssueNote(e.target.value)}
                        placeholder="সময় বা বিশেষ নির্দেশনা"
                        className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#8E1B31]/25 focus:border-[#8E1B31]"
                      />
                    </div>
                    <div className="sm:col-span-2 lg:col-span-3">
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        সম্পূর্ণ ঠিকানা (বাসা/গ্রাম, থানা, জেলা) *
                      </label>
                      <textarea
                        required
                        rows={2}
                        value={customerAddress}
                        onChange={(e) => setCustomerAddress(e.target.value)}
                        placeholder="ডেলিভারি নেওয়ার সম্পূর্ণ ঠিকানা লিখুন"
                        className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#8E1B31]/25 focus:border-[#8E1B31]"
                      />
                    </div>
                  </div>

                  {err && (
                    <div className="text-sm text-red-700 bg-red-50 border border-red-200 px-3.5 py-2.5 rounded-xl font-medium">
                      {err}
                    </div>
                  )}

                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-slate-100">
                    <div className="flex items-center gap-2 text-xs text-slate-600">
                      <Building2 className="w-4 h-4 text-slate-400 shrink-0" />
                      <span>
                        পেমেন্ট: <strong className="text-slate-900">{paymentMethod}</strong> · মোট:{' '}
                        <strong className="font-mono text-[#8E1B31]">৳{total.toLocaleString('en-US')}</strong>
                      </span>
                    </div>
                    <button
                      type="submit"
                      disabled={saving}
                      className="sm:min-w-[260px] py-3.5 px-6 rounded-xl bg-[#8E1B31] hover:bg-[#6C1223] disabled:opacity-60 text-white font-extrabold text-sm sm:text-base shadow-sm transition-colors flex items-center justify-center gap-2"
                    >
                      <ShoppingBag className="w-4 h-4" />
                      {saving ? 'অর্ডার জমা হচ্ছে...' : 'অর্ডার কনফার্ম করুন'}
                    </button>
                  </div>
                </form>
              )}
            </section>
          </div>
        </div>
      </div>

      {/* Fullscreen Image Lightbox */}
      {fullscreen && activeImg && (
        <div
          className="fixed inset-0 z-[95] bg-slate-950/95 flex items-center justify-center p-4"
          onClick={() => setFullscreen(false)}
        >
          <button
            type="button"
            onClick={() => setFullscreen(false)}
            className="absolute top-4 right-4 p-2.5 rounded-full bg-white/15 hover:bg-white/25 text-white"
            aria-label="বন্ধ করুন"
          >
            <X className="w-6 h-6" />
          </button>
          <img
            src={activeImg}
            alt={activeProduct.name}
            className="max-w-full max-h-[90vh] object-contain rounded-xl"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </>
  );
}
