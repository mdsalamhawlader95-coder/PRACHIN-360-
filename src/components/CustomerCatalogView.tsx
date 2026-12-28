import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  ChevronRight,
  HelpCircle,
  Layers,
  MessageCircle,
  PhoneCall,
  Search,
  Send,
  Sparkles,
  Volume2,
  X,
} from 'lucide-react';
import { optionalAuthFetch } from '../lib/firebase.ts';
import { ReadAloudButton } from './ReadAloudButton.tsx';
import type {
  MasterCategoryDTO,
  MasterServiceDTO,
  ServiceFaqDTO,
} from './admin/masterCatalogTypes.ts';

const INSTRUCTION_LABELS: Array<[keyof MasterServiceDTO['instructionsJson'], string]> = [
  ['whatIsIt', '১. সেবাটি কী'],
  ['whyNeeded', '২. কেন প্রয়োজন'],
  ['whoCanUse', '৩. কারা নিতে পারবেন'],
  ['howToApply', '৪. আবেদন বা নেওয়ার নিয়ম'],
  ['requiredInfo', '৫. প্রয়োজনীয় তথ্য'],
  ['requiredDocuments', '৬. প্রয়োজনীয় কাগজপত্র'],
  ['estimatedTime', '৭. সম্ভাব্য সময়'],
  ['costInfo', '৮. খরচ ও চার্জ তথ্য'],
  ['afterApplication', '৯. আবেদনের পরের ধাপ'],
  ['completionProcess', '১০. ডেলিভারি / সমাপ্তি প্রক্রিয়া'],
  ['cancellationPolicy', '১১. বাতিলকরণ নীতি'],
  ['refundPolicy', '১২. রিফান্ড ও গ্যারান্টি'],
];

export function CustomerCatalogView({
  onLiveChat,
}: {
  onLiveChat: (message: string) => void;
}) {
  const [categories, setCategories] = useState<MasterCategoryDTO[]>([]);
  const [services, setServices] = useState<MasterServiceDTO[]>([]);
  const [activeCategoryId, setActiveCategoryId] = useState<number>(0);
  const [activeSubId, setActiveSubId] = useState<number>(0);
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<'order' | 'price_asc' | 'price_desc' | 'newest'>('order');
  const [loading, setLoading] = useState(true);

  const [selectedService, setSelectedService] = useState<MasterServiceDTO | null>(null);
  const [selectedFaqs, setSelectedFaqs] = useState<ServiceFaqDTO[]>([]);
  const [detailLoading, setDetailLoading] = useState(false);

  // Application form
  const [applyOpen, setApplyOpen] = useState(false);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerLocation, setCustomerLocation] = useState('');
  const [requestSummary, setRequestSummary] = useState('');
  const [appType, setAppType] = useState<'apply' | 'booking' | 'quotation' | 'appointment'>('apply');
  const [submitting, setSubmitting] = useState(false);
  const [appResult, setAppResult] = useState<{ code: string; msg: string } | null>(null);
  const [appErr, setAppErr] = useState('');

  useEffect(() => {
    optionalAuthFetch('/api/master-catalog/public/categories')
      .then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d.categories)) setCategories(d.categories);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const params = new URLSearchParams({
      sort,
      limit: '24',
    });
    if (activeCategoryId > 0) params.set('categoryId', String(activeCategoryId));
    if (activeSubId > 0) params.set('subcategoryId', String(activeSubId));
    if (search.trim()) params.set('search', search.trim());

    optionalAuthFetch(`/api/master-catalog/public/services?${params.toString()}`)
      .then((r) => r.json())
      .then((d) => {
        if (!cancelled) setServices(Array.isArray(d.services) ? d.services : []);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeCategoryId, activeSubId, search, sort]);

  const openServiceDetails = async (svc: MasterServiceDTO) => {
    setSelectedService(svc);
    setDetailLoading(true);
    setApplyOpen(false);
    setAppResult(null);
    setAppErr('');
    try {
      const res = await optionalAuthFetch(`/api/master-catalog/public/services/${encodeURIComponent(svc.slug || String(svc.id))}`);
      const data = await res.json();
      if (res.ok && data.service) {
        setSelectedService(data.service);
        setSelectedFaqs(Array.isArray(data.faqs) ? data.faqs : []);
      }
    } catch {
      // keep preview
    } finally {
      setDetailLoading(false);
    }
  };

  const handleApplySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedService) return;
    setSubmitting(true);
    setAppErr('');
    try {
      const res = await optionalAuthFetch('/api/master-catalog/applications', {
        method: 'POST',
        body: JSON.stringify({
          serviceId: selectedService.id,
          customerName,
          customerPhone,
          customerLocation,
          requestSummary,
          applicationType: appType,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'আবেদন জমা দেওয়া যায়নি।');
      setAppResult({
        code: data.application?.applicationCode || 'APP-RECEIVED',
        msg: 'আপনার আবেদন সফলভাবে গৃহীত হয়েছে। দ্রুতই আমাদের প্রতিনিধি যোগাযোগ করবেন।',
      });
      setRequestSummary('');
    } catch (e) {
      setAppErr(e instanceof Error ? e.message : 'আবেদন ব্যর্থ');
    } finally {
      setSubmitting(false);
    }
  };

  const activeCategory = categories.find((c) => c.id === activeCategoryId);
  const subList = activeCategory?.subcategories || [];

  const priceBadge = (s: MasterServiceDTO) => {
    if (s.isFreeService) return 'ফ্রি সেবা';
    if (s.isCustomQuotation) return 'কোটেশন ভিত্তিক';
    if (s.promotionalPrice) return `৳${Number(s.promotionalPrice).toLocaleString('en-US')}`;
    if (s.fixedPrice) return `৳${Number(s.fixedPrice).toLocaleString('en-US')}`;
    if (s.minPrice && s.maxPrice) return `৳${Number(s.minPrice)}–৳${Number(s.maxPrice)}`;
    if (s.minPrice) return `৳${Number(s.minPrice)}+`;
    return 'আলোচনা সাপেক্ষে';
  };

  if (categories.length === 0 && services.length === 0 && !loading) {
    return null;
  }

  return (
    <section className="space-y-5">
      {/* Header & Search/Sort Controls */}
      <div className="bg-white rounded-3xl border border-slate-200 p-5 sm:p-6 shadow-xs space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h2 className="p360-display text-xl sm:text-2xl font-bold text-slate-900 flex items-center gap-2">
              <Layers className="w-6 h-6 text-[#4A1780]" /> মাস্টার সার্ভিস ও ক্যাটাগরি ক্যাটালগ
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
              সুপার অ্যাডমিন মাস্টার ক্যাটালগ থেকে প্রকাশিত বিভাগ, উপ-বিভাগ ও বিস্তারিত সেবা নির্দেশিকা
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs">
              <Search className="w-4 h-4 text-slate-400" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="সার্ভিস খুঁজুন..."
                className="bg-transparent outline-none w-36 sm:w-48 text-slate-800"
              />
            </div>
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value as typeof sort)}
              className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold text-slate-700"
            >
              <option value="order">ফিচার্ড ক্রম</option>
              <option value="newest">সর্বশেষ যুক্ত</option>
              <option value="price_asc">মূল্য (কম → বেশি)</option>
              <option value="price_desc">মূল্য (বেশি → কম)</option>
            </select>
          </div>
        </div>

        {/* Master Category Cards Rail */}
        {categories.length > 0 && (
          <div className="flex gap-2.5 overflow-x-auto no-scrollbar pb-1">
            <button
              type="button"
              onClick={() => {
                setActiveCategoryId(0);
                setActiveSubId(0);
              }}
              className={`px-4 py-2.5 rounded-2xl text-xs font-bold whitespace-nowrap border transition shrink-0 ${
                activeCategoryId === 0
                  ? 'bg-[#4A1780] text-white border-[#4A1780] shadow-xs'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              সব বিভাগ ({categories.length})
            </button>
            {categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => {
                  setActiveCategoryId(cat.id);
                  setActiveSubId(0);
                }}
                className={`px-4 py-2.5 rounded-2xl text-xs font-bold whitespace-nowrap border transition flex items-center gap-2 shrink-0 ${
                  activeCategoryId === cat.id
                    ? 'text-white shadow-xs'
                    : 'bg-white text-slate-800 border-slate-200 hover:bg-slate-50'
                }`}
                style={
                  activeCategoryId === cat.id
                    ? { backgroundColor: cat.colorHex || '#4A1780', borderColor: cat.colorHex || '#4A1780' }
                    : undefined
                }
              >
                {cat.iconUrl && (
                  <img src={cat.iconUrl} alt="" className="w-4 h-4 rounded object-cover" />
                )}
                <span>{cat.nameBn}</span>
                <span className="opacity-75 font-mono">({cat.serviceCount ?? 0})</span>
              </button>
            ))}
          </div>
        )}

        {/* Subcategory Pills */}
        {subList.length > 0 && (
          <div className="flex flex-wrap gap-2 pt-1 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setActiveSubId(0)}
              className={`px-3 py-1 rounded-full text-[11px] font-bold transition ${
                activeSubId === 0 ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              সব উপ-বিভাগ
            </button>
            {subList.map((sub) => (
              <button
                key={sub.id}
                type="button"
                onClick={() => setActiveSubId(sub.id)}
                className={`px-3 py-1 rounded-full text-[11px] font-bold transition ${
                  activeSubId === sub.id ? 'bg-[#0B7A62] text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {sub.nameBn} ({sub.serviceCount ?? 0})
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Responsive 4/3/2 Service Cards Grid */}
      {loading ? (
        <div className="py-10 text-center text-xs text-slate-500">মাস্টার সার্ভিস লোড হচ্ছে...</div>
      ) : services.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-xs text-slate-500">
          এই বিভাগে এখনো কোনো প্রকাশিত সার্ভিস পাওয়া যায়নি।
        </div>
      ) : (
        <div className="product-grid">
          {services.map((svc) => (
            <article
              key={svc.id}
              onClick={() => void openServiceDetails(svc)}
              className="product-card cursor-pointer bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs hover:border-[#4A1780]/50"
            >
              <div>
                <div className="product-image bg-slate-100 relative">
                  {svc.coverImageUrl ? (
                    <img src={svc.coverImageUrl} alt={svc.nameBn} />
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-slate-50 to-indigo-50 text-indigo-900 p-4 text-center">
                      <Sparkles className="w-7 h-7 text-[#4A1780] mb-1.5" />
                      <span className="text-xs font-bold line-clamp-2">{svc.nameBn}</span>
                    </div>
                  )}
                  <span className="absolute top-2 left-2 px-2 py-0.5 rounded-md bg-white/90 text-slate-800 font-mono text-[10px] font-bold shadow-xs">
                    {svc.serviceCode}
                  </span>
                </div>
                <div className="p-3.5 space-y-1.5">
                  <h3 className="text-sm font-bold text-slate-900 line-clamp-1">{svc.nameBn}</h3>
                  <p className="text-xs text-slate-600 line-clamp-2">{svc.shortDescription || svc.nameEn}</p>
                </div>
              </div>
              <div className="px-3.5 pb-3.5 pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                {svc.priceVisible ? (
                  <span className="text-xs sm:text-sm font-extrabold font-mono text-[#8E1B31]">
                    {priceBadge(svc)}
                  </span>
                ) : (
                  <span className="text-[11px] font-semibold text-slate-500">তথ্য ও আবেদন</span>
                )}
                <span className="inline-flex items-center gap-0.5 text-[11px] font-bold text-[#4A1780]">
                  বিস্তারিত <ChevronRight className="w-3.5 h-3.5" />
                </span>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Full Service Details & Application Modal */}
      {selectedService && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
          onClick={() => setSelectedService(null)}
        >
          <div
            className="bg-white rounded-3xl max-w-4xl w-full max-h-[92vh] overflow-y-auto p-5 sm:p-7 space-y-6 shadow-2xl border border-slate-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-4">
              <div>
                <span className="text-[11px] font-mono font-bold text-slate-500">
                  {selectedService.serviceCode} • {selectedService.serviceAvailability || 'সমগ্র বাংলাদেশ'}
                </span>
                <h3 className="text-xl sm:text-2xl font-bold text-slate-900 mt-1">{selectedService.nameBn}</h3>
                <p className="text-xs text-slate-500">{selectedService.nameEn}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <ReadAloudButton
                  compact
                  text={`${selectedService.nameBn}. ${selectedService.shortDescription}. ${selectedService.fullDescription || ''}`}
                />
                <button
                  type="button"
                  onClick={() => setSelectedService(null)}
                  className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {selectedService.coverImageUrl && (
              <div className="aspect-video rounded-2xl overflow-hidden bg-slate-100 border border-slate-200">
                <img src={selectedService.coverImageUrl} alt={selectedService.nameBn} className="w-full h-full object-cover" />
              </div>
            )}

            {(selectedService.audioUploadUrl || selectedService.audioExternalUrl) && (
              <div className="rounded-2xl bg-slate-50 border border-slate-200 p-3 flex items-center gap-3">
                <Volume2 className="w-5 h-5 text-[#4A1780] shrink-0" />
                <audio controls src={selectedService.audioUploadUrl || selectedService.audioExternalUrl} className="w-full h-9" />
              </div>
            )}

            {selectedService.youtubeVideoUrl && (
              <div className="aspect-video rounded-2xl overflow-hidden bg-slate-900">
                <iframe
                  src={selectedService.youtubeVideoUrl.replace('watch?v=', 'embed/')}
                  title={selectedService.nameBn}
                  className="w-full h-full border-0"
                  allowFullScreen
                />
              </div>
            )}

            <div className="space-y-2 text-xs sm:text-sm text-slate-700 leading-relaxed">
              <p>{selectedService.fullDescription || selectedService.shortDescription}</p>
            </div>

            {/* 12-Part Instructions Accordion */}
            <div className="space-y-2">
              <h4 className="text-sm font-bold text-slate-900">সেবার পূর্ণাঙ্গ নির্দেশিকা</h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                {INSTRUCTION_LABELS.map(([key, label]) => {
                  const val = selectedService.instructionsJson?.[key];
                  if (!val) return null;
                  return (
                    <div key={key} className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-1">
                      <p className="font-bold text-slate-900">{label}</p>
                      <p className="text-slate-600 leading-relaxed">{val}</p>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* FAQs */}
            {!detailLoading && selectedFaqs.length > 0 && (
              <div className="space-y-2.5">
                <h4 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                  <HelpCircle className="w-4 h-4 text-[#0B7A62]" /> সাধারণ জিজ্ঞাসা (FAQ)
                </h4>
                {selectedFaqs.map((f) => (
                  <div key={f.id} className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs space-y-1">
                    <p className="font-bold text-slate-900">প্রশ্ন: {f.questionBn}</p>
                    <p className="text-slate-600">উত্তর: {f.answerBn}</p>
                  </div>
                ))}
              </div>
            )}

            {/* Action Buttons & Application Form */}
            <div className="pt-4 border-t border-slate-200 space-y-4">
              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setAppType('apply');
                    setApplyOpen((v) => !v);
                  }}
                  className="px-5 py-2.5 rounded-xl bg-[#8E1B31] hover:bg-[#6E1224] text-white text-xs font-bold flex items-center gap-1.5"
                >
                  <Send className="w-4 h-4" /> আবেদন / বুকিং করুন
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const name = selectedService.nameBn;
                    setSelectedService(null);
                    onLiveChat(`আসসালামু আলাইকুম, আমি "${name}" (${selectedService.serviceCode}) সেবা সম্পর্কে জানতে চাই।`);
                  }}
                  className="px-4 py-2.5 rounded-xl bg-[#0B7A62] text-white text-xs font-bold flex items-center gap-1.5"
                >
                  <MessageCircle className="w-4 h-4" /> লাইভ চ্যাট
                </button>
                <a
                  href={`tel:${selectedService.providerPhone || '01719397864'}`}
                  className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold flex items-center gap-1.5"
                >
                  <PhoneCall className="w-4 h-4" /> কল করুন
                </a>
              </div>

              {applyOpen && (
                <form onSubmit={handleApplySubmit} className="rounded-2xl bg-slate-50 border border-slate-200 p-4 space-y-3 text-xs">
                  {appResult ? (
                    <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 text-emerald-900 space-y-1">
                      <div className="flex items-center gap-1.5 font-bold text-sm">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600" /> আবেদন সম্পন্ন! ট্র্যাকিং কোড: {appResult.code}
                      </div>
                      <p>{appResult.msg}</p>
                    </div>
                  ) : (
                    <>
                      <h5 className="font-bold text-slate-900">সেবা আবেদন / বুকিং ফর্ম</h5>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <input
                          required
                          value={customerName}
                          onChange={(e) => setCustomerName(e.target.value)}
                          placeholder="আপনার পূর্ণ নাম *"
                          className="rounded-xl border border-slate-300 bg-white px-3 py-2"
                        />
                        <input
                          required
                          type="tel"
                          value={customerPhone}
                          onChange={(e) => setCustomerPhone(e.target.value)}
                          placeholder="মোবাইল নম্বর *"
                          className="rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono"
                        />
                        <input
                          value={customerLocation}
                          onChange={(e) => setCustomerLocation(e.target.value)}
                          placeholder="জেলা ও ঠিকানা"
                          className="rounded-xl border border-slate-300 bg-white px-3 py-2"
                        />
                        <select
                          value={appType}
                          onChange={(e) => setAppType(e.target.value as typeof appType)}
                          className="rounded-xl border border-slate-300 bg-white px-3 py-2"
                        >
                          <option value="apply">আবেদন (Apply)</option>
                          <option value="booking">বুকিং (Booking)</option>
                          <option value="quotation">কোটেশন অনুরোধ</option>
                          <option value="appointment">অ্যাপয়েন্টমেন্ট</option>
                        </select>
                      </div>
                      <textarea
                        rows={2}
                        value={requestSummary}
                        onChange={(e) => setRequestSummary(e.target.value)}
                        placeholder="আপনার প্রয়োজনের বিবরণ লিখুন..."
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2"
                      />
                      {appErr && <p className="text-rose-700 font-semibold">{appErr}</p>}
                      <button
                        type="submit"
                        disabled={submitting}
                        className="px-5 py-2.5 rounded-xl bg-[#4A1780] text-white font-bold disabled:opacity-60"
                      >
                        {submitting ? 'জমা হচ্ছে...' : 'আবেদন জমা দিন'}
                      </button>
                    </>
                  )}
                </form>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
