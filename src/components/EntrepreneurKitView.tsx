import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Award,
  Briefcase,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  Eye,
  GraduationCap,
  Laptop,
  MessageCircle,
  PhoneCall,
  Scale,
  Search,
  Sparkles,
  Store,
  X,
} from 'lucide-react';
import type { OrderDTO } from '../data/services.ts';
import {
  KIT_CATEGORIES,
  KIT_COMPANY_NAME,
  KIT_MEGA_PACKAGES,
  KIT_OPERATOR,
  KIT_PAYMENT_METHODS,
  KIT_PAYMENT_NUMBER,
  KIT_SERVICES_100,
  KIT_TAGLINE,
  KIT_TITLE,
  KIT_TITLE_EN,
  type KitCategoryId,
  type KitServiceItem,
} from '../data/entrepreneurKit.ts';
import { ModalFrame } from './UtilityModals.tsx';

export interface SelectableKitItem {
  id: string;
  label: string;
  price: number;
  subtitle: string;
  certificate?: string;
}

interface EntrepreneurKitViewProps {
  onBack: () => void;
  onLiveChat: (message: string) => void;
  onSubmitOrder: (payload: {
    productId: number;
    productName: string;
    quantity: number;
    unitPrice: number;
    customerName: string;
    customerPhone: string;
    customerAge: string;
    customerAddress: string;
    issueNote: string;
    paymentMethod: string;
  }) => Promise<OrderDTO | null>;
}

const MEGA_ACCENT_STYLES: Record<string, { border: string; headerBg: string; badge: string }> = {
  slate: {
    border: 'border-slate-200',
    headerBg: 'bg-slate-900 text-white',
    badge: 'bg-white/15 text-white',
  },
  emerald: {
    border: 'border-emerald-200',
    headerBg: 'bg-[#0F766E] text-white',
    badge: 'bg-white/20 text-white',
  },
  blue: {
    border: 'border-blue-200',
    headerBg: 'bg-blue-700 text-white',
    badge: 'bg-white/20 text-white',
  },
  amber: {
    border: 'border-amber-300',
    headerBg: 'bg-amber-600 text-white',
    badge: 'bg-white/20 text-white',
  },
  crimson: {
    border: 'border-rose-200',
    headerBg: 'bg-[#8E1B31] text-white',
    badge: 'bg-white/20 text-white',
  },
  gold: {
    border: 'border-[#D99B26]',
    headerBg: 'bg-gradient-to-r from-[#8E1B31] via-[#701627] to-[#2A1B02] text-white',
    badge: 'bg-[#F2D874] text-[#2A1B02]',
  },
};

function CategoryIcon({ categoryId }: { categoryId: KitCategoryId }) {
  switch (categoryId) {
    case 'basic':
      return <Briefcase className="w-4 h-4" />;
    case 'training':
      return <GraduationCap className="w-4 h-4" />;
    case 'dealer':
      return <Store className="w-4 h-4" />;
    case 'tech':
      return <Laptop className="w-4 h-4" />;
    case 'legal':
      return <Scale className="w-4 h-4" />;
  }
}

export function EntrepreneurKitView({
  onBack,
  onLiveChat,
  onSubmitOrder,
}: EntrepreneurKitViewProps) {
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState<'all' | KitCategoryId>('all');
  const [priceFilter, setPriceFilter] = useState<'all' | 'low' | 'mid' | 'high' | 'mega'>('all');
  const [visibleCount, setVisibleCount] = useState(20);
  const [copiedNum, setCopiedNum] = useState(false);

  const [detailItem, setDetailItem] = useState<KitServiceItem | null>(null);
  const [paymentTarget, setPaymentTarget] = useState<SelectableKitItem | null>(null);

  const allSelectableItems: SelectableKitItem[] = useMemo(() => {
    const megas: SelectableKitItem[] = KIT_MEGA_PACKAGES.map((m) => ({
      id: m.id,
      label: `মেগা প্যাকেজ #${m.serial}: ${m.name}`,
      price: m.price,
      subtitle: m.benefits,
      certificate: m.certificate,
    }));
    const svcs: SelectableKitItem[] = KIT_SERVICES_100.map((s) => ({
      id: s.id,
      label: `#${String(s.serial).padStart(2, '0')} ${s.name}`,
      price: s.price,
      subtitle: s.description,
    }));
    return [...megas, ...svcs];
  }, []);

  const filteredServices = useMemo(() => {
    const q = search.trim().toLowerCase();
    return KIT_SERVICES_100.filter((s) => {
      const matchCat = catFilter === 'all' || s.categoryId === catFilter;
      const matchPrice =
        priceFilter === 'all' ||
        (priceFilter === 'low' && s.price <= 500) ||
        (priceFilter === 'mid' && s.price > 500 && s.price <= 5000) ||
        (priceFilter === 'high' && s.price > 5000 && s.price <= 20000) ||
        (priceFilter === 'mega' && s.price > 20000);
      const matchQ =
        !q ||
        s.name.toLowerCase().includes(q) ||
        s.description.toLowerCase().includes(q) ||
        String(s.serial).includes(q) ||
        String(s.price).includes(q);
      return matchCat && matchPrice && matchQ;
    });
  }, [search, catFilter, priceFilter]);

  const catMap = useMemo(() => new Map(KIT_CATEGORIES.map((c) => [c.id, c])), []);
  const visibleServices = filteredServices.slice(0, visibleCount);

  const copyPaymentNumber = () => {
    navigator.clipboard?.writeText(KIT_PAYMENT_NUMBER);
    setCopiedNum(true);
    setTimeout(() => setCopiedNum(false), 1800);
  };

  const openPaymentForMega = (m: (typeof KIT_MEGA_PACKAGES)[number]) => {
    setPaymentTarget({
      id: m.id,
      label: `মেগা প্যাকেজ #${m.serial}: ${m.name}`,
      price: m.price,
      subtitle: m.benefits,
      certificate: m.certificate,
    });
  };

  const openPaymentForService = (s: KitServiceItem) => {
    setPaymentTarget({
      id: s.id,
      label: `#${String(s.serial).padStart(2, '0')} ${s.name}`,
      price: s.price,
      subtitle: s.description,
    });
  };

  return (
    <div className="space-y-6">
      {/* Hero Banner */}
      <section className="rounded-3xl bg-gradient-to-br from-[#8E1B31] via-[#6B1325] to-[#1A1220] text-white p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6 border border-[#D99B26]/40">
        <div className="space-y-3 max-w-2xl">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1 text-xs font-semibold bg-white/15 hover:bg-white/25 px-3 py-1.5 rounded-lg transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> হোমে ফিরুন
            </button>
            <span className="text-xs font-bold bg-[#F2D874] text-[#2A1B02] px-2.5 py-1 rounded-lg">
              ৳১০০ – ৳১,২০,০০০ · ১০০টি সার্ভিস
            </span>
          </div>

          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
              {KIT_TITLE}
            </h1>
            <p className="text-xs text-rose-100/80 mt-0.5">{KIT_TITLE_EN}</p>
          </div>

          <p className="text-base sm:text-lg font-bold text-[#F2D874]">
            “{KIT_TAGLINE}”
          </p>

          <p className="text-xs sm:text-sm text-rose-100/90 leading-relaxed">
            কোম্পানি: <strong>{KIT_COMPANY_NAME}</strong> · পরিচালনায়: <strong>{KIT_OPERATOR}</strong>
            <br />
            কোনো কাস্টমার খালি হাতে ফিরবে না — ১০০ টাকার গাইডলাইন থেকে শুরু করে ১,২০,০০০ টাকার মেগা ফ্র্যাঞ্চাইজি ও সার্টিফিকেট সিস্টেম।
          </p>
        </div>

        {/* Universal Payment & Contact Card */}
        <div className="bg-white/10 backdrop-blur-xs border border-white/20 rounded-2xl p-4 sm:p-5 space-y-3 shrink-0 lg:min-w-[320px]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-rose-100 font-semibold">একক যোগাযোগ ও পেমেন্ট নম্বর</span>
            <button
              type="button"
              onClick={copyPaymentNumber}
              className="inline-flex items-center gap-1 text-[11px] font-bold bg-white/15 hover:bg-white/25 px-2.5 py-1 rounded-lg transition-colors"
            >
              {copiedNum ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
              {copiedNum ? 'কপি হয়েছে' : 'কপি'}
            </button>
          </div>

          <div className="text-2xl sm:text-3xl font-bold font-mono tracking-wider text-[#F2D874]">
            {KIT_PAYMENT_NUMBER}
          </div>

          <p className="text-[11px] text-rose-100/90 leading-relaxed">
            বিকাশ · নগদ · রকেট · উপায় · ব্যাংক ট্রান্সফার ({KIT_COMPANY_NAME.split(' (')[0]})
          </p>

          <div className="grid grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              onClick={() =>
                onLiveChat(
                  `আসসালামু আলাইকুম, আমি "প্রাচীন ৩৬০ উদ্যোক্তা কিট" সম্পর্কে বিস্তারিত জানতে এবং পেমেন্ট করতে চাই।`,
                )
              }
              className="py-2.5 px-3 rounded-xl bg-[#0F766E] hover:bg-[#0D5C56] text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-colors"
            >
              <MessageCircle className="w-3.5 h-3.5" /> লাইভ চ্যাট
            </button>
            <a
              href={`tel:${KIT_PAYMENT_NUMBER}`}
              className="py-2.5 px-3 rounded-xl bg-[#F2D874] hover:bg-[#E7C856] text-[#2A1B02] text-xs font-bold flex items-center justify-center gap-1.5 transition-colors"
            >
              <PhoneCall className="w-3.5 h-3.5" /> সরাসরি কল
            </a>
          </div>
        </div>
      </section>

      {/* Mega Packages (৳100 to ৳1,20,000) */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div>
            <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
              <Award className="w-5 h-5 text-[#8E1B31]" /> মূল মেগা প্যাকেজসমূহ (৳১০০ – ৳১,২০,০০০)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              ক্ষুদ্র, মাঝারি ও বড় — প্রতিটি বাজেটের উদ্যোক্তার জন্য সার্টিফিকেট ও লাইভ সাপোর্টসহ প্যাকেজ
            </p>
          </div>
          <button
            type="button"
            onClick={() => setPaymentTarget(allSelectableItems[0])}
            className="text-xs font-bold text-[#8E1B31] hover:underline whitespace-nowrap"
          >
            সরাসরি পেমেন্ট ফর্ম খুলুন
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {KIT_MEGA_PACKAGES.map((pkg) => {
            const st = MEGA_ACCENT_STYLES[pkg.accent] || MEGA_ACCENT_STYLES.emerald;
            return (
              <article
                key={pkg.id}
                className={`bg-white rounded-2xl border-2 ${st.border} overflow-hidden flex flex-col justify-between transition-transform hover:-translate-y-0.5`}
              >
                <div>
                  <div className={`${st.headerBg} px-5 py-4 flex items-start justify-between gap-3`}>
                    <div>
                      <span className={`inline-block text-[11px] font-bold px-2 py-0.5 rounded-md mb-1.5 ${st.badge}`}>
                        প্যাকেজ #{pkg.serial}
                      </span>
                      <h3 className="text-base font-bold leading-snug">{pkg.name}</h3>
                    </div>
                    <div className="text-right shrink-0">
                      <span className="text-2xl font-bold font-mono tabular-nums">
                        ৳{pkg.price.toLocaleString('en-US')}
                      </span>
                    </div>
                  </div>
                  <div className="p-4 space-y-2.5">
                    <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                      <span className="font-bold text-slate-900">সুবিধাসমূহ: </span>
                      {pkg.benefits}
                    </p>
                    <div className="flex items-start gap-2 text-xs text-emerald-900 bg-emerald-50 border border-emerald-100 rounded-xl p-2.5">
                      <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                      <span>
                        <strong>সার্টিফিকেট ও সাপোর্ট:</strong> {pkg.certificate}
                      </span>
                    </div>
                  </div>
                </div>
                <div className="px-4 pb-4 space-y-2">
                  <button
                    type="button"
                    onClick={() => openPaymentForMega(pkg)}
                    className="w-full py-2.5 rounded-xl bg-[#8E1B31] hover:bg-[#6C1223] text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <CreditCard className="w-3.5 h-3.5" /> এখনই পেমেন্ট করুন: {KIT_PAYMENT_NUMBER}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* 100 Sub-Icons / Services Dashboard */}
      <section className="space-y-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-3.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-lg sm:text-xl font-bold text-slate-900 flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-[#0F766E]" /> ১০০টি সাব-আইকন ও উদ্যোক্তা সার্ভিস
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                ক্যাটাগরি ক – ঙ (ক্রমিক ০১ – ১০০) · প্রতিটি সার্ভিসেই সরাসরি পেমেন্ট ও অর্ডার সুবিধা
              </p>
            </div>
            <span className="text-xs font-mono font-bold text-slate-700 bg-slate-100 px-3 py-1.5 rounded-lg w-fit">
              পাওয়া গেছে: {filteredServices.length} টি
            </span>
          </div>

          <div className="flex flex-col md:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setVisibleCount(20);
                }}
                placeholder="সার্ভিসের নাম, ক্রমিক নম্বর বা বাজেট লিখে খুঁজুন... (যেমন: ডিলার, লোগো, 500)"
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
            <select
              value={priceFilter}
              onChange={(e) => {
                setPriceFilter(e.target.value as typeof priceFilter);
                setVisibleCount(20);
              }}
              className="border border-slate-200 bg-slate-50 rounded-xl px-3.5 py-2.5 text-xs font-semibold text-slate-800"
            >
              <option value="all">সব বাজেট (৳১০০ – ৳১,২০,০০০)</option>
              <option value="low">৳১০০ – ৳৫০০ (বেসিক গাইড)</option>
              <option value="mid">৳৫০১ – ৳৫,০০০ (স্টার্টআপ ও ট্রেনিং)</option>
              <option value="high">৳৫,০০১ – ৳২০,০০০ (ব্যবসা গ্রোথ)</option>
              <option value="mega">৳২৫,০০০+ (এজেন্ট ও ফ্র্যাঞ্চাইজি)</option>
            </select>
          </div>

          <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            <button
              type="button"
              onClick={() => {
                setCatFilter('all');
                setVisibleCount(20);
              }}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                catFilter === 'all'
                  ? 'bg-[#8E1B31] text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              সবগুলো (১০০)
            </button>
            {KIT_CATEGORIES.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => {
                  setCatFilter(c.id);
                  setVisibleCount(20);
                }}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                  catFilter === c.id
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {c.shortLabel}
              </button>
            ))}
          </div>
        </div>

        {filteredServices.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-sm text-slate-500">
            আপনার অনুসন্ধানের সাথে মিলে এমন কোনো উদ্যোক্তা সার্ভিস পাওয়া যায়নি।
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {visibleServices.map((svc) => {
                const cat = catMap.get(svc.categoryId);
                return (
                  <article
                    key={svc.id}
                    className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col justify-between gap-3 hover:border-[#8E1B31]/40 transition-colors"
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-md ${
                            cat?.badgeBg || 'bg-slate-100'
                          } ${cat?.badgeText || 'text-slate-700'}`}
                        >
                          <CategoryIcon categoryId={svc.categoryId} />
                          #{String(svc.serial).padStart(2, '0')}
                        </span>
                        <span className="text-base font-bold font-mono tabular-nums text-[#8E1B31]">
                          ৳{svc.price.toLocaleString('en-US')}
                        </span>
                      </div>

                      <div>
                        <h3 className="text-sm font-bold text-slate-900 leading-snug">
                          {svc.name}
                        </h3>
                        <p className="text-xs text-slate-600 mt-1 leading-relaxed line-clamp-2">
                          {svc.description}
                        </p>
                      </div>
                    </div>

                    <div className="space-y-2 pt-2 border-t border-slate-100">
                      <button
                        type="button"
                        onClick={() => openPaymentForService(svc)}
                        className="w-full py-2 rounded-xl bg-[#8E1B31] hover:bg-[#6C1223] text-white text-[11px] font-bold flex items-center justify-center gap-1 transition-colors"
                      >
                        <CreditCard className="w-3.5 h-3.5" /> পেমেন্ট করুন: {KIT_PAYMENT_NUMBER}
                      </button>
                      <button
                        type="button"
                        onClick={() => setDetailItem(svc)}
                        className="w-full py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-[11px] font-semibold flex items-center justify-center gap-1 transition-colors"
                      >
                        <Eye className="w-3.5 h-3.5" /> বিস্তারিত দেখুন
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>

            {filteredServices.length > visibleCount && (
              <div className="text-center pt-2">
                <button
                  type="button"
                  onClick={() => setVisibleCount((c) => c + 20)}
                  className="px-6 py-3 rounded-xl bg-white border border-slate-300 hover:border-[#8E1B31] hover:text-[#8E1B31] text-slate-900 text-sm font-bold transition-colors"
                >
                  আরও সার্ভিস দেখুন ({filteredServices.length - visibleCount} টি বাকি)
                </button>
              </div>
            )}
          </>
        )}
      </section>

      {/* Promise Footer Strip */}
      <section className="rounded-2xl bg-slate-900 text-white p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-sm sm:text-base font-bold text-[#F2D874]">
            “{KIT_TAGLINE}”
          </p>
          <p className="text-xs text-slate-300 mt-0.5">
            {KIT_COMPANY_NAME} · পরিচালনায়: {KIT_OPERATOR} · পেমেন্ট ও কল: {KIT_PAYMENT_NUMBER}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() =>
              onLiveChat(
                `আসসালামু আলাইকুম, আমি প্রাচীন ৩৬০ উদ্যোক্তা কিট নিয়ে সরাসরি পরামর্শ চাই।`,
              )
            }
            className="px-4 py-2 rounded-xl bg-[#0F766E] hover:bg-[#0D5C56] text-white text-xs font-bold flex items-center gap-1.5"
          >
            <MessageCircle className="w-3.5 h-3.5" /> লাইভ চ্যাট
          </button>
          <a
            href={`tel:${KIT_PAYMENT_NUMBER}`}
            className="px-4 py-2 rounded-xl bg-[#F2D874] hover:bg-[#E7C856] text-[#2A1B02] text-xs font-bold flex items-center gap-1.5"
          >
            <PhoneCall className="w-3.5 h-3.5" /> কল: {KIT_PAYMENT_NUMBER}
          </a>
        </div>
      </section>

      {/* Service Detail Modal */}
      {detailItem && (
        <ModalFrame
          title={`#${String(detailItem.serial).padStart(2, '0')} ${detailItem.name}`}
          subtitle={catMap.get(detailItem.categoryId)?.titleBn || KIT_COMPANY_NAME}
          onClose={() => setDetailItem(null)}
        >
          <div className="space-y-4">
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-500">নির্ধারিত মূল্য</span>
                <span className="text-2xl font-bold font-mono tabular-nums text-[#8E1B31]">
                  ৳{detailItem.price.toLocaleString('en-US')}
                </span>
              </div>
              <p className="text-sm text-slate-800 leading-relaxed pt-2 border-t border-slate-200">
                {detailItem.description}
              </p>
            </div>

            <div className="bg-amber-50 border border-amber-200 rounded-xl p-3.5 text-xs text-amber-950 space-y-1">
              <p className="font-bold">একক পেমেন্ট ও যোগাযোগ নম্বর: {KIT_PAYMENT_NUMBER}</p>
              <p>বিকাশ / নগদ / রকেট / উপায় / ব্যাংক ট্রান্সফার ({KIT_COMPANY_NAME.split(' (')[0]})</p>
            </div>

            <button
              type="button"
              onClick={() => {
                const target = detailItem;
                setDetailItem(null);
                openPaymentForService(target);
              }}
              className="w-full py-3 rounded-xl bg-[#8E1B31] hover:bg-[#6C1223] text-white text-sm font-bold flex items-center justify-center gap-1.5"
            >
              <CreditCard className="w-4 h-4" /> এখনই পেমেন্ট করুন ও অর্ডার কনফার্ম করুন
            </button>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  const target = detailItem;
                  setDetailItem(null);
                  onLiveChat(
                    `হ্যালো, আমি উদ্যোক্তা কিট সার্ভিস #${String(target.serial).padStart(2, '0')} "${target.name}" (৳${target.price}) সম্পর্কে জানতে চাই।`,
                  );
                }}
                className="py-2.5 rounded-xl bg-[#0F766E] hover:bg-[#0D5C56] text-white text-xs font-bold flex items-center justify-center gap-1"
              >
                <MessageCircle className="w-3.5 h-3.5" /> লাইভ চ্যাট করুন
              </button>
              <a
                href={`tel:${KIT_PAYMENT_NUMBER}`}
                className="py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-900 text-xs font-bold flex items-center justify-center gap-1"
              >
                <PhoneCall className="w-3.5 h-3.5 text-[#8E1B31]" /> কল: {KIT_PAYMENT_NUMBER}
              </a>
            </div>
          </div>
        </ModalFrame>
      )}

      {/* Universal Payment & Order Confirmation Modal */}
      {paymentTarget && (
        <KitPaymentModal
          initialItem={paymentTarget}
          allItems={allSelectableItems}
          onSubmitOrder={onSubmitOrder}
          onLiveChat={onLiveChat}
          onClose={() => setPaymentTarget(null)}
        />
      )}
    </div>
  );
}

function KitPaymentModal({
  initialItem,
  allItems,
  onSubmitOrder,
  onLiveChat,
  onClose,
}: {
  initialItem: SelectableKitItem;
  allItems: SelectableKitItem[];
  onSubmitOrder: EntrepreneurKitViewProps['onSubmitOrder'];
  onLiveChat: (msg: string) => void;
  onClose: () => void;
}) {
  const [selectedId, setSelectedId] = useState(initialItem.id);
  const selectedItem = allItems.find((i) => i.id === selectedId) || initialItem;

  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [paymentMethod, setPaymentMethod] = useState(KIT_PAYMENT_METHODS[0].id);
  const [trxId, setTrxId] = useState('');
  const [copied, setCopied] = useState(false);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  const [order, setOrder] = useState<OrderDTO | null>(null);

  const handleCopy = () => {
    navigator.clipboard?.writeText(KIT_PAYMENT_NUMBER);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    if (!customerName.trim() || !customerPhone.trim() || !customerAddress.trim()) {
      setErr('আপনার নাম, মোবাইল নম্বর এবং ঠিকানা / জেলা আবশ্যক।');
      return;
    }
    setSaving(true);
    try {
      const note = trxId.trim()
        ? `উদ্যোক্তা কিট | TrxID: ${trxId.trim()} | পেমেন্ট নম্বর: ${KIT_PAYMENT_NUMBER}`
        : `উদ্যোক্তা কিট | পেমেন্ট নম্বর: ${KIT_PAYMENT_NUMBER} (TrxID পরে নিশ্চিত করবে)`;
      const created = await onSubmitOrder({
        productId: 0,
        productName: `উদ্যোক্তা কিট - ${selectedItem.label}`,
        quantity: 1,
        unitPrice: selectedItem.price,
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        customerAge: '',
        customerAddress: customerAddress.trim(),
        issueNote: note,
        paymentMethod: `${paymentMethod} (${KIT_PAYMENT_NUMBER})`,
      });
      if (created) setOrder(created);
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'অর্ডার জমা দেওয়া যায়নি।');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalFrame
      title="সার্বজনীন পেমেন্ট ও অর্ডার ফর্ম"
      subtitle={`${KIT_COMPANY_NAME} · নম্বর: ${KIT_PAYMENT_NUMBER}`}
      onClose={onClose}
    >
      {order ? (
        <div className="text-center py-4 space-y-4">
          <div className="w-14 h-14 mx-auto rounded-full bg-emerald-50 text-emerald-700 flex items-center justify-center">
            <CheckCircle2 className="w-8 h-8" />
          </div>
          <div>
            <h4 className="text-lg font-bold text-slate-900">পেমেন্ট ও অর্ডার কনফার্ম হয়েছে</h4>
            <p className="text-sm text-slate-600 mt-1">
              অর্ডার আইডি: <span className="font-mono font-bold text-slate-900">{order.orderCode}</span>
            </p>
          </div>
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-left text-xs sm:text-sm space-y-1.5">
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">সার্ভিস / প্যাকেজ</span>
              <span className="font-semibold text-slate-900 text-right">{order.productName}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">মোট টাকা</span>
              <span className="font-mono font-bold text-[#8E1B31]">
                ৳{order.totalPrice.toLocaleString('en-US')}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">পেমেন্ট মাধ্যম</span>
              <span className="text-slate-900 text-right">{order.paymentMethod}</span>
            </div>
            {trxId && (
              <div className="flex justify-between">
                <span className="text-slate-500">TrxID</span>
                <span className="font-mono font-semibold text-slate-900">{trxId}</span>
              </div>
            )}
          </div>
          <p className="text-xs font-semibold text-[#8E1B31]">
            “{KIT_TAGLINE}” — প্রাচীন কেয়ার ৩৬০
          </p>
          <button
            type="button"
            onClick={onClose}
            className="w-full py-3 rounded-xl bg-[#8E1B31] text-white font-bold text-sm"
          >
            বন্ধ করুন
          </button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-3.5">
          {/* Payment Number Banner */}
          <div className="bg-slate-900 text-white rounded-xl px-4 py-3 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] text-slate-300">বিকাশ / নগদ / রকেট / উপায় / ব্যাংক নম্বর</p>
              <p className="text-lg font-bold font-mono text-[#F2D874]">{KIT_PAYMENT_NUMBER}</p>
            </div>
            <button
              type="button"
              onClick={handleCopy}
              className="px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-xs font-bold flex items-center gap-1 shrink-0"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'কপি হয়েছে' : 'কপি'}
            </button>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              নির্বাচিত সার্ভিস / প্যাকেজ
            </label>
            <select
              value={selectedId}
              onChange={(e) => setSelectedId(e.target.value)}
              className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm bg-white"
            >
              {allItems.map((it) => (
                <option key={it.id} value={it.id}>
                  {it.label} — ৳{it.price.toLocaleString('en-US')}
                </option>
              ))}
            </select>
          </div>

          <div className="bg-rose-50 border border-rose-200 rounded-xl px-4 py-2.5 flex items-center justify-between">
            <span className="text-xs font-bold text-rose-900">মোট টাকা</span>
            <span className="text-xl font-bold font-mono tabular-nums text-[#8E1B31]">
              ৳{selectedItem.price.toLocaleString('en-US')}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">আপনার নাম *</label>
              <input
                required
                type="text"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="সম্পূর্ণ নাম লিখুন"
                className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">মোবাইল নম্বর *</label>
              <input
                required
                type="tel"
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder="01XXXXXXXXX"
                className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-sm font-mono"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">ঠিকানা / জেলা *</label>
            <input
              required
              type="text"
              value={customerAddress}
              onChange={(e) => setCustomerAddress(e.target.value)}
              placeholder="আপনার এলাকা, থানা ও জেলা"
              className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-sm"
            />
          </div>

          {/* Payment Method Radio Cards */}
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-700">
              পেমেন্ট মাধ্যম নির্বাচন করুন (সবগুলো নম্বর একটাই: {KIT_PAYMENT_NUMBER})
            </label>
            <div className="space-y-1.5">
              {KIT_PAYMENT_METHODS.map((pm) => {
                const active = paymentMethod === pm.id;
                return (
                  <label
                    key={pm.id}
                    className={`flex items-start gap-2.5 p-2.5 rounded-xl border cursor-pointer transition-colors ${
                      active ? 'border-[#8E1B31] bg-rose-50/70' : pm.tone
                    }`}
                  >
                    <input
                      type="radio"
                      name="kitPaymentMethod"
                      checked={active}
                      onChange={() => setPaymentMethod(pm.id)}
                      className="mt-0.5 accent-[#8E1B31]"
                    />
                    <div className="text-xs leading-snug">
                      <span className="font-bold text-slate-900">{pm.label}: </span>
                      <span className="text-slate-700">{pm.detail}</span>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              ট্রানজেকশন আইডি (TrxID)
            </label>
            <input
              type="text"
              value={trxId}
              onChange={(e) => setTrxId(e.target.value)}
              placeholder="যেমন: 9X7A2B1C (পেমেন্ট শেষে লিখুন)"
              className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-sm font-mono"
            />
          </div>

          {err && <p className="text-xs text-red-700 bg-red-50 px-3 py-2 rounded-lg">{err}</p>}

          <button
            type="submit"
            disabled={saving}
            className="w-full py-3 rounded-xl bg-[#8E1B31] hover:bg-[#6C1223] disabled:opacity-60 text-white text-sm font-bold transition-colors"
          >
            {saving ? 'জমা হচ্ছে...' : 'পেমেন্ট ও অর্ডার কনফার্ম করুন'}
          </button>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                onClose();
                onLiveChat(
                  `হ্যালো, আমি "${selectedItem.label}" (৳${selectedItem.price}, মাধ্যম: ${paymentMethod}) এর পেমেন্ট ও অর্ডার নিয়ে কথা বলতে চাই।`,
                );
              }}
              className="py-2 rounded-xl bg-[#0F766E] hover:bg-[#0D5C56] text-white text-xs font-bold flex items-center justify-center gap-1"
            >
              <MessageCircle className="w-3.5 h-3.5" /> ডাইরেক্ট লাইভ চ্যাট
            </button>
            <a
              href={`tel:${KIT_PAYMENT_NUMBER}`}
              className="py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-900 text-xs font-bold flex items-center justify-center gap-1"
            >
              <PhoneCall className="w-3.5 h-3.5 text-[#8E1B31]" /> কল: {KIT_PAYMENT_NUMBER}
            </a>
          </div>

          <p className="text-[11px] text-center text-slate-500 pt-1">
            প্রতিশ্রুতি: “{KIT_TAGLINE}” — প্রাচীন কেয়ার ৩৬০
          </p>
        </form>
      )}
    </ModalFrame>
  );
}
