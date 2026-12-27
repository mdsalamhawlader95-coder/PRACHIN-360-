import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Briefcase,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Eye,
  EyeOff,
  Home,
  LogIn,
  LogOut,
  MessageCircle,
  Package,
  PhoneCall,
  QrCode,
  Search,
  Settings,
  Shield,
  Stethoscope,
  BookOpen,
  Building2,
  Wallet,
  X,
} from 'lucide-react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth, logOut, optionalAuthFetch, signInWithGoogle } from './lib/firebase.ts';
import {
  SERVICE_CATEGORIES,
  TOTAL_BUILTIN_SERVICES,
  type AiAgentConfigDTO,
  type AppSettingsDTO,
  type CallLogDTO,
  type ChatStatusDTO,
  type ChatThreadDTO,
  type CustomServiceDTO,
  type OrderDTO,
  type ProductDTO,
  type ServiceItem,
  type VendorDTO,
  type WalletTxDTO,
} from './data/services.ts';
import { ProductVisual } from './components/ProductVisual.tsx';
import { ChatModule } from './components/ChatModule.tsx';
import { MarketplaceView } from './components/MarketplaceView.tsx';
import { ToolsView } from './components/ToolsView.tsx';
import { SupplementsView } from './components/SupplementsView.tsx';
import { EntrepreneurKitView } from './components/EntrepreneurKitView.tsx';
import { FloatingAiAgent } from './components/FloatingAiAgent.tsx';
import { SaasHub } from './components/saas/SaasHub.tsx';
import { ProductServiceSlider } from './components/ProductServiceSlider.tsx';
import { DoctorDirectoryView, HealthLibraryView } from './components/DoctorHealthViews.tsx';
import { WalletReferralView } from './components/WalletReferralView.tsx';
import { PublicLandingPageView } from './components/PublicLandingPageView.tsx';
import type { AdminPublicConfigDTO } from './components/admin/adminTypes.ts';
import {
  CATEGORY_ORB_META,
  PrachinOrb,
  PrachinSvgSprite,
  getServicePalette,
  resolveServiceArt,
} from './components/PrachinOrbIcons.tsx';
import { PrachinHeroDial } from './components/PrachinHeroDial.tsx';
import { PrachinPartnerRails } from './components/PrachinPartnerRails.tsx';
import {
  CalculatorModal,
  HealthModal,
  ModalFrame,
  OrderModal,
  QrModal,
  SavingGoalModal,
  SplitBillModal,
  WalletModal,
} from './components/UtilityModals.tsx';

type AppView =
  | 'home'
  | 'services'
  | 'market'
  | 'supplements'
  | 'entrepreneur_kit'
  | 'chat'
  | 'tools'
  | 'saas'
  | 'doctors'
  | 'health'
  | 'wallet_referral'
  | 'landing_page';

function getOrCreateGuestId(): string {
  try {
    const key = 'prachin360_guest_id';
    let id = localStorage.getItem(key);
    if (!id) {
      id = Math.random().toString(36).slice(2, 12);
      localStorage.setItem(key, id);
    }
    return id;
  } catch {
    return 'session_guest';
  }
}

export default function App() {
  const [guestId] = useState<string>(() => getOrCreateGuestId());
  const [fbUser, setFbUser] = useState<User | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);

  const [view, setView] = useState<AppView>('home');
  const [navHistory, setNavHistory] = useState<Array<{ view: AppView; scrollY: number }>>([]);
  const [publicConfig, setPublicConfig] = useState<AdminPublicConfigDTO | null>(null);
  const [toolsTab, setToolsTab] = useState<'builder' | 'agent' | 'admin' | 'orders' | 'supplements'>('builder');
  const [marketFocus, setMarketFocus] = useState<'products' | 'vendors'>('products');
  const [chatSubTab, setChatSubTab] = useState<'chats' | 'status' | 'calls' | 'groups'>('chats');
  const [pendingChatMsg, setPendingChatMsg] = useState<string | null>(null);
  const [pendingCallType, setPendingCallType] = useState<'audio' | 'video' | null>(null);
  const [landingSlug, setLandingSlug] = useState<string | null>(() => {
    try {
      const p = new URLSearchParams(window.location.search);
      return p.get('landing');
    } catch {
      return null;
    }
  });

  useEffect(() => {
    const handlePopState = () => {
      try {
        const p = new URLSearchParams(window.location.search);
        setLandingSlug(p.get('landing'));
      } catch {}
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const navigateTo = (nextView: AppView) => {
    if (nextView === view) return;
    const prevScroll = window.scrollY || 0;
    setNavHistory((prev) => [...prev.slice(-19), { view, scrollY: prevScroll }]);
    window.history.pushState({ prachinView: nextView }, '', `#${nextView}`);
    setView(nextView);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleGlobalBack = () => {
    if (navHistory.length === 0) {
      setView('home');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    const last = navHistory[navHistory.length - 1];
    setNavHistory((prev) => prev.slice(0, -1));
    setView(last.view);
    setTimeout(() => {
      window.scrollTo({ top: last.scrollY, behavior: 'auto' });
    }, 30);
  };

  const isFeatureOn = (key: string): boolean => {
    if (!publicConfig?.features?.length) return true;
    const f = publicConfig.features.find((x) => x.featureKey === key);
    return f ? f.enabled : true;
  };

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  // Server-backed data
  const [settings, setSettings] = useState<AppSettingsDTO>({
    appName: 'প্রাচীন বাজার (Prachin Bazar)',
    companyName: 'মেসার্স প্রাচীন কেয়ার লিমিটেড',
    hotline: '01719397864',
    broadcastEnabled: true,
    broadcastTitle: 'মাল্টিভেন্ডর ও ১১১+ ডিজিটাল সেবা চালু রয়েছে',
    broadcastMessage:
      'ডেমো মোড: আসল টাকা, কল বা মেসেজ যায় না। আপনার ব্যবসা, পণ্য, অর্ডার ও চ্যাট ওয়ার্কফ্লো এখানে পরীক্ষা করুন।',
    primaryColorHex: '#8e1b31',
    disabledServiceIds: [],
  });
  const [vendors, setVendors] = useState<VendorDTO[]>([]);
  const [products, setProducts] = useState<ProductDTO[]>([]);
  const [customServices, setCustomServices] = useState<CustomServiceDTO[]>([]);
  const [orders, setOrders] = useState<OrderDTO[]>([]);
  const [walletBalance, setWalletBalance] = useState<number>(12500);
  const [transactions, setTransactions] = useState<WalletTxDTO[]>([]);
  const [threads, setThreads] = useState<ChatThreadDTO[]>([]);
  const [statuses, setStatuses] = useState<ChatStatusDTO[]>([]);
  const [calls, setCalls] = useState<CallLogDTO[]>([]);
  const [aiConfig, setAiConfig] = useState<AiAgentConfigDTO | null>(null);

  // UI state
  const [balanceShown, setBalanceShown] = useState(false);
  const [serviceSearch, setServiceSearch] = useState('');
  const [activeCatFilter, setActiveCatFilter] = useState<string>('all');
  const [showAllCats, setShowAllCats] = useState(false);
  const [showBackFab, setShowBackFab] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const catRailRef = useRef<HTMLDivElement | null>(null);

  // Modals
  const [walletModal, setWalletModal] = useState<{ txType: string; serviceName: string } | null>(
    null,
  );
  const [orderProduct, setOrderProduct] = useState<ProductDTO | null>(null);
  const [showQr, setShowQr] = useState(false);
  const [showCalc, setShowCalc] = useState(false);
  const [showSplit, setShowSplit] = useState(false);
  const [showSavingGoal, setShowSavingGoal] = useState(false);
  const [healthTitle, setHealthTitle] = useState<string | null>(null);
  const [infoModal, setInfoModal] = useState<ServiceItem | null>(null);

  const actorUid = fbUser?.uid || `guest_${guestId}`;
  const actorName = fbUser?.displayName || fbUser?.email?.split('@')[0] || 'আপনি';

  // Listen to Firebase Auth state
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFbUser(user);
    });
    return () => unsub();
  }, []);

  // Load initial data from PostgreSQL backend
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError('');
    optionalAuthFetch('/api/bootstrap', {
      headers: { 'x-guest-id': guestId },
    })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'তথ্য লোড করা যায়নি।');
        return data;
      })
      .then((data) => {
        if (cancelled) return;
        if (data.settings) setSettings(data.settings);
        if (Array.isArray(data.vendors)) setVendors(data.vendors);
        if (Array.isArray(data.products)) setProducts(data.products);
        if (Array.isArray(data.customServices)) setCustomServices(data.customServices);
        if (Array.isArray(data.orders)) setOrders(data.orders);
        if (typeof data.walletBalance === 'number') setWalletBalance(data.walletBalance);
        if (Array.isArray(data.transactions)) setTransactions(data.transactions);
        if (Array.isArray(data.threads)) setThreads(data.threads);
        if (Array.isArray(data.statuses)) setStatuses(data.statuses);
        if (Array.isArray(data.calls)) setCalls(data.calls);
        if (data.aiConfig) setAiConfig(data.aiConfig);
        setIsAdmin(Boolean(data.isAdmin));
      })
      .catch((err) => {
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : 'সার্ভারের সাথে সংযোগ ব্যর্থ হয়েছে।');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    optionalAuthFetch('/api/platform/public-config')
      .then((r) => r.json())
      .then((cfg) => {
        if (!cancelled && cfg?.branding) setPublicConfig(cfg);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [fbUser?.uid, guestId]);

  // Android / browser hardware back button support
  useEffect(() => {
    const onPop = (ev: PopStateEvent) => {
      const next = (ev.state?.prachinView as AppView | undefined) || 'home';
      setView(next);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // Auto-hide balance after 5 seconds like Nagad / bKash
  useEffect(() => {
    if (!balanceShown) return;
    const t = setTimeout(() => setBalanceShown(false), 5000);
    return () => clearTimeout(t);
  }, [balanceShown]);

  // Show floating back FAB when scrolled down or inside sub-view
  useEffect(() => {
    const onScroll = () => setShowBackFab(window.scrollY > 420);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Merge custom services into categories
  const mergedCategories = useMemo(() => {
    const customByCat = new Map<string, ServiceItem[]>();
    for (const cs of customServices) {
      if (!cs.enabled) continue;
      const list = customByCat.get(cs.categoryId) || [];
      list.push({
        id: `custom_${cs.id}`,
        bn: cs.nameBn,
        en: cs.nameEn,
        icon: cs.iconKey || 'Store',
        action: cs.url ? 'link' : 'info',
        badge: cs.badge || undefined,
        desc: cs.notes || 'সুপার অ্যাডমিন থেকে যোগকৃত কাস্টম সার্ভিস।',
        url: cs.url,
        isCustom: true,
        customDbId: cs.id,
      });
      customByCat.set(cs.categoryId, list);
    }

    const q = serviceSearch.trim().toLowerCase();
    return SERVICE_CATEGORIES.map((cat) => {
      const combined = [...cat.items, ...(customByCat.get(cat.id) || [])];
      const filtered = combined.filter(
        (item) =>
          !q ||
          item.bn.toLowerCase().includes(q) ||
          item.en.toLowerCase().includes(q) ||
          cat.titleBn.toLowerCase().includes(q) ||
          cat.titleEn.toLowerCase().includes(q),
      );
      return { ...cat, items: filtered };
    }).filter(
      (cat) =>
        cat.items.length > 0 && (activeCatFilter === 'all' || cat.id === activeCatFilter),
    );
  }, [customServices, serviceSearch, activeCatFilter]);

  const totalServiceCount = TOTAL_BUILTIN_SERVICES + customServices.filter((c) => c.enabled).length;

  const handleServiceClick = (item: ServiceItem) => {
    switch (item.action) {
      case 'wallet':
        setWalletModal({ txType: item.txType || 'send_money', serviceName: item.bn });
        break;
      case 'chat':
        setChatSubTab('chats');
        setView('chat');
        window.scrollTo({ top: 0, behavior: 'smooth' });
        break;
      case 'status':
        setChatSubTab('status');
        setView('chat');
        window.scrollTo({ top: 0, behavior: 'smooth' });
        break;
      case 'call_audio':
        setChatSubTab('chats');
        setView('chat');
        setPendingCallType('audio');
        window.scrollTo({ top: 0, behavior: 'smooth' });
        break;
      case 'call_video':
        setChatSubTab('chats');
        setView('chat');
        setPendingCallType('video');
        window.scrollTo({ top: 0, behavior: 'smooth' });
        break;
      case 'orders':
        setToolsTab('orders');
        setView('tools');
        window.scrollTo({ top: 0, behavior: 'smooth' });
        break;
      case 'market':
        setMarketFocus('products');
        setView('market');
        window.scrollTo({ top: 0, behavior: 'smooth' });
        break;
      case 'supplements':
        navigateTo('supplements');
        break;
      case 'entrepreneur_kit':
        navigateTo('entrepreneur_kit');
        break;
      case 'wallet_referral':
        navigateTo('wallet_referral');
        break;
      case 'doctor_directory':
        navigateTo('doctors');
        break;
      case 'health_library':
        navigateTo('health');
        break;
      case 'vendors':
        setMarketFocus('vendors');
        navigateTo('market');
        break;
      case 'builder':
        setToolsTab('builder');
        navigateTo('tools');
        break;
      case 'agent':
      case 'studio':
        setToolsTab('agent');
        navigateTo('tools');
        break;
      case 'admin':
        navigateTo('wallet_referral');
        break;
      case 'qr':
        setShowQr(true);
        break;
      case 'calc':
        setShowCalc(true);
        break;
      case 'split_bill':
        setShowSplit(true);
        break;
      case 'saving_goal':
        setShowSavingGoal(true);
        break;
      case 'health':
        setHealthTitle(item.bn);
        break;
      case 'link':
      case 'info':
      default:
        setInfoModal(item);
        break;
    }
  };

  const handleWalletSubmit = async (payload: {
    txType: string;
    serviceName: string;
    amount: number;
    counterparty: string;
    note: string;
  }) => {
    const resp = await optionalAuthFetch('/api/wallet/tx', {
      method: 'POST',
      headers: { 'x-guest-id': guestId },
      body: JSON.stringify({ ...payload, guestId }),
    });
    const data = await resp.json();
    if (!resp.ok) throw new Error(data.error || 'লেনদেন ব্যর্থ হয়েছে।');
    if (typeof data.balance === 'number') setWalletBalance(data.balance);
    if (data.transaction) setTransactions((prev) => [data.transaction, ...prev]);
    return data.transaction as WalletTxDTO;
  };

  const handleOrderSubmit = async (payload: {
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
  }) => {
    const resp = await optionalAuthFetch('/api/orders', {
      method: 'POST',
      headers: { 'x-guest-id': guestId },
      body: JSON.stringify({ ...payload, guestId }),
    });
    const data = await resp.json();
    if (!resp.ok) throw new Error(data.error || 'অর্ডার জমা দেওয়া যায়নি।');
    if (data.order) setOrders((prev) => [data.order, ...prev]);
    if (typeof data.remainingStock === 'number') {
      setProducts((prev) =>
        prev.map((p) => (p.id === payload.productId ? { ...p, stock: data.remainingStock } : p)),
      );
    }
    return data.order as OrderDTO;
  };

  const handleSignIn = async () => {
    try {
      await signInWithGoogle();
    } catch {
      // Popup closed or blocked
    }
  };

  const handleMessageVendor = (vendorName: string) => {
    setChatSubTab('chats');
    setView('chat');
    setPendingChatMsg(`হ্যালো ${vendorName}, আপনার পণ্য সম্পর্কে জানতে চাই।`);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const toBnDigits = (num: number) =>
    String(num).replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[Number(d)]);

  const scrollToCategory = (catId: string) => {
    setServiceSearch('');
    setActiveCatFilter('all');
    window.setTimeout(() => {
      const el = document.getElementById(`cat-${catId}`);
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 40);
  };

  const scrollCatRail = (dir: 1 | -1) => {
    const tr = catRailRef.current;
    if (!tr) return;
    const card = tr.querySelector<HTMLElement>('.p360-ctile');
    const step = (card?.offsetWidth || 180) + 14;
    const max = tr.scrollWidth - tr.clientWidth;
    if (dir === 1 && tr.scrollLeft >= max - 6) tr.scrollTo({ left: 0, behavior: 'smooth' });
    else if (dir === -1 && tr.scrollLeft <= 6) tr.scrollTo({ left: max, behavior: 'smooth' });
    else tr.scrollBy({ left: dir * step, behavior: 'smooth' });
  };

  const renderServicesSection = (compactHeader = false) => (
    <section id="all-services" className="space-y-6">
      {/* Horizontal Category 3D Tile Rail + Expand All Toggle */}
      <div className="space-y-3">
        <div className="flex items-baseline justify-between gap-4">
          <h2 className="p360-display text-2xl sm:text-3xl font-bold text-[#1D1A22]">বিভাগসমূহ</h2>
          {!compactHeader && (
            <p className="text-xs text-[#625C66] whitespace-nowrap">
              {toBnDigits(SERVICE_CATEGORIES.length)}টি বিভাগ ·{' '}
              <span className="font-mono tabular-nums font-bold text-[#4A1780]">
                {totalServiceCount}
              </span>{' '}
              টি সেবা
            </p>
          )}
        </div>

        <div className="p360-rail">
          <button
            type="button"
            onClick={() => scrollCatRail(-1)}
            aria-label="আগের বিভাগ"
            className="p360-arr p360-arr-sm p360-prev"
          >
            <ChevronLeft className="w-6 h-6" strokeWidth={2.5} />
          </button>
          <button
            type="button"
            onClick={() => scrollCatRail(1)}
            aria-label="পরের বিভাগ"
            className="p360-arr p360-arr-sm p360-next"
          >
            <ChevronRight className="w-6 h-6" strokeWidth={2.5} />
          </button>

          <div ref={catRailRef} className="p360-rtrack">
            {SERVICE_CATEGORIES.map((cat, idx) => {
              const meta = CATEGORY_ORB_META[cat.id] || CATEGORY_ORB_META.money;
              const isSelected = activeCatFilter === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  data-active={isSelected ? 'true' : undefined}
                  onClick={() => {
                    if (isSelected) {
                      setActiveCatFilter('all');
                    } else {
                      setActiveCatFilter(cat.id);
                      window.setTimeout(() => {
                        document.getElementById(`cat-${cat.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                      }, 40);
                    }
                  }}
                  style={
                    {
                      '--a': meta.a,
                      '--b': meta.b,
                      '--d': meta.d,
                    } as React.CSSProperties
                  }
                  className="p360-ctile"
                >
                  <PrachinOrb
                    artId={meta.art}
                    palette={{ a: meta.a, b: meta.b, d: meta.d, x: meta.x }}
                    delaySeconds={-(idx % 6) * 0.6}
                    size="sm"
                    className="mb-1"
                  />
                  <strong className="p360-display text-[15px] sm:text-[17px] leading-snug line-clamp-2 px-1">
                    {cat.titleBn}
                  </strong>
                  <small className="text-xs opacity-90">{toBnDigits(cat.items.length)}টি সেবা</small>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
          <button
            type="button"
            onClick={() => setShowAllCats((v) => !v)}
            aria-expanded={showAllCats}
            className="p360-btn-deep text-xs sm:text-sm"
          >
            {showAllCats ? 'বিভাগ তালিকা লুকান' : 'সব বিভাগ একসাথে দেখুন'}
          </button>
          {activeCatFilter !== 'all' && (
            <button
              type="button"
              onClick={() => setActiveCatFilter('all')}
              className="px-4 py-2 rounded-full bg-white border border-[#4A1780]/30 text-[#4A1780] text-xs font-bold hover:bg-[#F1ECFC]"
            >
              সবগুলো দেখুন ({totalServiceCount})
            </button>
          )}
        </div>

        {showAllCats && (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3.5 pt-2">
            {SERVICE_CATEGORIES.map((cat, idx) => {
              const meta = CATEGORY_ORB_META[cat.id] || CATEGORY_ORB_META.money;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    setShowAllCats(false);
                    scrollToCategory(cat.id);
                  }}
                  style={
                    {
                      '--a': meta.a,
                      '--b': meta.b,
                      '--d': meta.d,
                    } as React.CSSProperties
                  }
                  className="p360-ctile !flex-auto"
                >
                  <PrachinOrb
                    artId={meta.art}
                    palette={{ a: meta.a, b: meta.b, d: meta.d, x: meta.x }}
                    delaySeconds={-(idx % 6) * 0.5}
                    size="sm"
                  />
                  <strong className="p360-display text-[15px] leading-snug">{cat.titleBn}</strong>
                  <small className="text-xs opacity-90">{toBnDigits(cat.items.length)}টি সেবা</small>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* All Services Header & Pill Search */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pt-2">
        <h2 className="p360-display text-2xl sm:text-3xl font-bold text-[#1D1A22]">সব সেবা</h2>
        <label className="p360-search w-full md:max-w-xl">
          <Search className="w-5 h-5 text-[#4A1780] shrink-0" />
          <input
            type="search"
            value={serviceSearch}
            onChange={(e) => setServiceSearch(e.target.value)}
            placeholder={`সেবা খুঁজুন, যেমন: বিল, ডাক্তার, উদ্যোক্তা (${totalServiceCount}টি)`}
            className="flex-1 min-w-0 bg-transparent text-sm outline-none placeholder:text-[#625C66]/70"
            aria-label="সেবা খুঁজুন"
          />
          {serviceSearch && (
            <button
              type="button"
              onClick={() => setServiceSearch('')}
              className="text-slate-400 hover:text-[#4A1780]"
              aria-label="মুছুন"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </label>
      </div>

      {mergedCategories.length === 0 ? (
        <div className="bg-white rounded-3xl border border-[#E5DDF5] p-10 text-center text-sm text-[#625C66]">
          আপনার অনুসন্ধানের সাথে মিলে এমন কোনো সেবা পাওয়া যায়নি।
        </div>
      ) : (
        <div className="space-y-8">
          {mergedCategories.map((cat, catIdx) => {
            const meta = CATEGORY_ORB_META[cat.id] || CATEGORY_ORB_META.money;
            return (
              <section
                key={cat.id}
                id={`cat-${cat.id}`}
                className="scroll-mt-20 space-y-3.5"
              >
                <div
                  className="flex items-baseline justify-between gap-3 pb-1.5 border-b-2"
                  style={{ borderColor: meta.c }}
                >
                  <h3
                    className="p360-display text-xl sm:text-2xl font-bold"
                    style={{ color: meta.c }}
                  >
                    {cat.titleBn}
                  </h3>
                  <span className="text-xs sm:text-sm text-[#625C66] whitespace-nowrap">
                    {toBnDigits(cat.items.length)}টি সেবা
                  </span>
                </div>

                {cat.id === 'emergency' && (
                  <div className="rounded-xl bg-[#FDE7E1] text-[#852D00] px-4 py-2.5 text-xs sm:text-sm font-semibold">
                    জরুরি প্রয়োজনে সরাসরি <strong>৯৯৯</strong> নম্বরে কল করুন।
                  </div>
                )}

                <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4 items-stretch">
                  {cat.items.map((item, itemIdx) => {
                    const globalIdx = catIdx * 11 + itemIdx;
                    const palette = getServicePalette(globalIdx);
                    const artId = resolveServiceArt(item.id, cat.id, itemIdx);
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleServiceClick(item)}
                        style={
                          {
                            '--a': palette.a,
                            '--b': palette.b,
                            '--d': palette.d,
                            '--x': palette.x,
                          } as React.CSSProperties
                        }
                        className="p360-svc safe-item relative group"
                      >
                        {item.badge && (
                          <span className="absolute top-2 right-2 bg-[#4A1780] text-white text-[10px] font-bold px-2 py-0.5 rounded-full leading-none shadow-xs">
                            {item.badge}
                          </span>
                        )}
                        <PrachinOrb
                          artId={artId}
                          fallbackIcon={item.icon}
                          palette={palette}
                          delaySeconds={-(itemIdx % 6) * 0.6}
                          size="md"
                        />
                        <span className="min-w-0 flex-1">
                          <strong
                            className="block font-bold text-[15px] sm:text-[17px] leading-snug"
                            style={{ color: palette.x }}
                          >
                            {item.bn}
                          </strong>
                          <small className="block text-[12px] sm:text-[13px] text-[#625C66] mt-0.5 line-clamp-2 leading-snug">
                            {item.desc || item.en}
                          </small>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </section>
  );

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip p360-body text-[#1D1A22] pb-28 md:pb-8">
      <PrachinSvgSprite />

      {/* Top Deep Indigo Header (#1B0B3B) preserving desktop/tablet nav links, balance pill, and Sign In */}
      <header className="sticky top-0 z-30 w-full bg-[#1B0B3B]/98 backdrop-blur-md text-white shadow-md">
        <div className="max-w-7xl mx-auto px-3 sm:px-5 lg:px-8 h-14 sm:h-16 flex items-center justify-between gap-2 sm:gap-4 lg:gap-6 min-w-0">
          {/* Zone 1: Brand wordmark */}
          <button
            type="button"
            onClick={() => {
              setView('home');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="p360-display text-lg sm:text-xl lg:text-2xl font-bold tracking-tight text-white whitespace-nowrap shrink-0 flex items-center gap-1"
          >
            <span className="text-[#FFD84D]">প্রাচীন</span> ৩৬০
          </button>

          {/* Zone 2: Preserved tablet/desktop nav links */}
          <nav className="hidden md:flex items-center gap-3 lg:gap-6 text-[13px] lg:text-sm font-semibold text-[#EFE6FF]/85 min-w-0">
            {(
              [
                ['home', 'হোম'],
                ['services', 'সার্ভিস'],
                ['market', 'মার্কেট'],
                ['chat', 'চ্যাট'],
                ['saas', 'SaaS হাব'],
                ['tools', 'বিল্ডার'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setView(id);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className={`whitespace-nowrap shrink-0 transition-colors pb-1 border-b-2 ${
                  view === id
                    ? 'text-[#FFD84D] border-[#FFD84D]'
                    : 'border-transparent hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </nav>

          {/* Zone 3: Gold Balance pill + Sign In/Out */}
          <div className="flex items-center gap-2 shrink-0">
            {isFeatureOn('digital_wallet_icon') && (
              <button
                type="button"
                onClick={() => setBalanceShown((b) => !b)}
                className="px-3.5 sm:px-4 py-1.5 sm:py-2 rounded-full bg-[#E8B23A] hover:bg-[#F5C54E] text-[#2B1B00] text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shadow-xs transition-colors"
                aria-label="ব্যালেন্স দেখুন"
              >
                {balanceShown ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                <span className="font-mono tabular-nums">
                  {balanceShown ? `৳${walletBalance.toLocaleString('en-US')}` : 'ব্যালেন্স'}
                </span>
              </button>
            )}

            {fbUser ? (
              <button
                type="button"
                onClick={() => logOut()}
                className="px-3 py-1.5 sm:py-2 rounded-full bg-white/15 hover:bg-white/25 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
                title={fbUser.email || 'সাইন আউট'}
              >
                <span className="max-w-[78px] truncate">{actorName}</span>
                <LogOut className="w-3.5 h-3.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={handleSignIn}
                className="px-3.5 py-1.5 sm:py-2 rounded-full bg-white/15 hover:bg-white/25 border border-white/25 text-white text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
              >
                সাইন ইন
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Full-bleed Hero with 360° Dial on Home view */}
      {!landingSlug && !(loading && !products.length) && view === 'home' && (
        <PrachinHeroDial
          headline={
            publicConfig?.branding?.heroHeadline ||
            'টাকা, স্বাস্থ্য, ব্যবসা আর যাতায়াত, সব এক জায়গায়'
          }
          leadText={
            settings.broadcastMessage ||
            'বিভাগ বেছে নিন বা নাম লিখে খুঁজুন। প্রতিটি সেবার পাশে লেখা আছে সেটি দিয়ে কী করা যায়।'
          }
          totalServiceCount={totalServiceCount}
          vendorCount={vendors.length}
          threadCount={threads.length}
          walletBalance={walletBalance}
          balanceShown={balanceShown}
          showWalletButton={isFeatureOn('digital_wallet_icon')}
          showHealthLibrary={isFeatureOn('health_library')}
          showDoctorDirectory={isFeatureOn('doctor_directory')}
          categories={SERVICE_CATEGORIES}
          onToggleBalance={() => setBalanceShown((b) => !b)}
          onQuickWallet={(txType, serviceName) => setWalletModal({ txType, serviceName })}
          onSelectCategory={scrollToCategory}
          onOpenChat={() => {
            setChatSubTab('chats');
            navigateTo('chat');
          }}
          onOpenHealth={() => navigateTo('health')}
          onOpenDoctors={() => navigateTo('doctors')}
          onOpenSaas={() => navigateTo('saas')}
        />
      )}

      {/* Main Content Container */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 space-y-8">
        {loadError && (
          <div className="bg-rose-50 border border-rose-200 text-rose-900 rounded-2xl px-4 py-3 text-sm">
            {loadError}
          </div>
        )}

        {/* Global Back Button bar for every inner screen */}
        {view !== 'home' && (
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={handleGlobalBack}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white border border-[#E5DDF5] hover:bg-[#F1ECFC] text-xs font-bold text-[#4A1780] shadow-xs"
            >
              <ArrowLeft className="w-4 h-4" /> পেছনে যান
            </button>
            <button
              type="button"
              onClick={() => {
                setView('home');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className="text-xs font-bold text-[#4A1780] hover:underline"
            >
              হোমপেজ
            </button>
          </div>
        )}

        {landingSlug ? (
          <PublicLandingPageView
            slug={landingSlug}
            onBack={() => {
              setLandingSlug(null);
              window.history.replaceState({}, '', window.location.pathname);
              setView('home');
            }}
            onOrderProduct={(p) => setOrderProduct(p)}
            onLiveChat={(msg) => {
              setLandingSlug(null);
              setChatSubTab('chats');
              setView('chat');
              setPendingChatMsg(msg);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          />
        ) : loading && !products.length ? (
          <div className="py-16 text-center text-sm text-[#625C66]">তথ্য লোড হচ্ছে...</div>
        ) : (
          <>
            {/* ==================== HOME VIEW ==================== */}
            {view === 'home' && (
              <div className="space-y-8">
                {/* Green-Teal Product & Offer Slider displaying ONLY REAL DB products + active admin sliders */}
                <section className="space-y-4">
                  <div className="flex flex-wrap items-baseline justify-between gap-3">
                    <div>
                      <h2 className="p360-display text-2xl sm:text-3xl font-bold text-[#1D1A22]">
                        পণ্য ও অফার
                      </h2>
                      <p className="text-xs sm:text-sm text-[#625C66] mt-0.5">
                        {settings.companyName} · আপনার সংরক্ষিত আসল পণ্যসমূহ
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => {
                          setView('supplements');
                          window.scrollTo({ top: 0, behavior: 'smooth' });
                        }}
                        className="text-xs sm:text-sm font-bold text-[#0B7A62] hover:underline whitespace-nowrap"
                      >
                        ১০০টি ফুড সাপ্লিমেন্ট
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setMarketFocus('products');
                          setView('market');
                        }}
                        className="text-xs sm:text-sm font-bold text-[#4A1780] hover:underline whitespace-nowrap"
                      >
                        সব পণ্য দেখুন ({products.length})
                      </button>
                    </div>
                  </div>

                  <ProductServiceSlider
                    sliders={publicConfig?.sliders || []}
                    realProducts={products}
                    showSlider={isFeatureOn('product_slider')}
                    showTicker={isFeatureOn('notification_ticker')}
                    onOrderProduct={(p) => setOrderProduct(p)}
                    onNavigate={(linkType, linkTarget) => {
                      if (linkType === 'health' || linkTarget === 'health_library') navigateTo('health');
                      else if (linkType === 'doctors') navigateTo('doctors');
                      else if (linkTarget === 'entrepreneur_kit') navigateTo('entrepreneur_kit');
                      else if (linkTarget === 'supplements') navigateTo('supplements');
                      else navigateTo('market');
                    }}
                  />

                  {/* Preserved Real Products Quick Grid (safe-grid: 1 col mobile / 2 col tablet / 3 col desktop) */}
                  {products.length > 0 && (
                    <div className="safe-grid gap-4 sm:gap-5 pt-2">
                      {products.slice(0, 6).map((p) => {
                        const firstImg = p.imageUrls?.find((u) => typeof u === 'string' && u.trim().length > 0);
                        return (
                          <article
                            key={p.id}
                            className="safe-item bg-white rounded-[22px] p-3 flex flex-col justify-between transition-transform duration-200 hover:-translate-y-1 shadow-[0_6px_0_#E5DDF5,0_20px_34px_-20px_#4A1780]"
                          >
                            <div className="min-w-0">
                              {firstImg ? (
                                <div className="w-full aspect-[4/3] rounded-xl bg-[#0B3B36]/5 overflow-hidden flex items-center justify-center relative">
                                  <img
                                    src={firstImg}
                                    alt={p.name}
                                    className="safe-thumb !object-contain"
                                  />
                                  {p.discountPercent > 0 && (
                                    <span className="absolute top-2 right-2 bg-[#FF2E63] text-white text-[10px] font-bold px-2 py-0.5 rounded-md">
                                      {p.discountPercent}% ছাড়
                                    </span>
                                  )}
                                </div>
                              ) : (
                                <ProductVisual
                                  name={p.name}
                                  accentTone={p.accentTone}
                                  giftNote={p.giftNote}
                                  discountPercent={p.discountPercent}
                                  className="h-40"
                                />
                              )}
                              <h3 className="text-sm font-bold text-[#1D1A22] mt-3 px-1 line-clamp-1">
                                {p.name}
                              </h3>
                              <p className="text-xs text-[#625C66] mt-0.5 px-1 line-clamp-1">
                                {p.shortDesc}
                              </p>
                            </div>
                            <div className="mt-3 pt-3 px-1 border-t border-[#E5DDF5] flex items-center justify-between gap-2">
                              <div className="flex items-baseline gap-1.5">
                                <span className="text-base font-bold font-mono tabular-nums text-[#4A1780]">
                                  ৳{p.price}
                                </span>
                                {p.oldPrice > p.price && (
                                  <span className="text-xs font-mono tabular-nums text-slate-400 line-through">
                                    ৳{p.oldPrice}
                                  </span>
                                )}
                              </div>
                              <button
                                type="button"
                                onClick={() => setOrderProduct(p)}
                                className="px-3.5 py-1.5 rounded-full bg-[#4A1780] hover:bg-[#310D58] text-white text-xs font-semibold transition-colors whitespace-nowrap"
                              >
                                অর্ডার
                              </button>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  )}
                </section>

                {/* Master Icon: Prachin 360 Entrepreneur Kit (preserved in new visual style) */}
                <section className="rounded-[28px] bg-white border-2 border-[#E8B23A]/80 p-4 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-[0_6px_0_#E5DDF5,0_20px_34px_-20px_#4A1780]">
                  <button
                    type="button"
                    onClick={() => {
                      setView('entrepreneur_kit');
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    className="flex items-center gap-4 text-left group flex-1 min-w-0"
                  >
                    <PrachinOrb
                      artId={32}
                      fallbackIcon="Briefcase"
                      palette={{ a: '#FFD56B', b: '#F5A400', d: '#A96A00', x: '#7A4A00' }}
                      size="lg"
                    />
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="p360-display text-lg sm:text-xl font-bold text-[#1D1A22] group-hover:text-[#4A1780] transition-colors">
                          প্রাচীন ৩৬০ উদ্যোক্তা কিট
                        </h2>
                        <span className="text-[11px] font-bold bg-[#FFF1C9] text-[#5A4200] px-2.5 py-0.5 rounded-full">
                          ৳১০০ – ৳১,২০,০০০
                        </span>
                      </div>
                      <p className="text-xs sm:text-sm font-semibold text-[#0B7A62]">
                        “টাকা নয়, সেবাই আমাদের প্রধান লক্ষ্য” · প্রাচীন কেয়ার ৩৬০
                      </p>
                      <p className="text-xs text-[#625C66] line-clamp-1">
                        ৬টি মেগা প্যাকেজ ও ১০০টি সার্ভিস · প্রশিক্ষণ, ডিলারশিপ, সার্টিফিকেট ও বিকাশ/নগদ/রকেট/উপায়/ব্যাংক: 01758401861
                      </p>
                    </div>
                  </button>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setView('entrepreneur_kit');
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                      className="p360-btn-deep text-xs inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <CreditCard className="w-3.5 h-3.5" /> কিট খুলুন ও পেমেন্ট করুন
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                    <a
                      href="tel:01758401861"
                      className="px-3.5 py-2.5 rounded-full bg-[#F1ECFC] hover:bg-[#E5DDF5] text-[#4A1780] text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                    >
                      <PhoneCall className="w-3.5 h-3.5" /> 01758401861
                    </a>
                  </div>
                </section>

                {/* Complete 12 Categories + 111+ Digital Services & Business Setup Grid */}
                {renderServicesSection(false)}
              </div>
            )}

            {/* ==================== SERVICES VIEW ==================== */}
            {view === 'services' && renderServicesSection(false)}

            {/* ==================== MULTIVENDOR MARKETPLACE ==================== */}
            {view === 'market' && (
              <MarketplaceView
                products={products}
                vendors={vendors}
                setVendors={setVendors}
                guestId={guestId}
                initialFocus={marketFocus}
                onOrderProduct={(p) => setOrderProduct(p)}
                onMessageVendor={handleMessageVendor}
              />
            )}

            {/* ==================== 100 FOOD SUPPLEMENTS CATALOG ==================== */}
            {view === 'supplements' && (
              <SupplementsView
                products={products}
                onBack={() => {
                  setView('home');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                onOrderProduct={(p) => setOrderProduct(p)}
                onLiveChat={(msg) => {
                  setChatSubTab('chats');
                  setView('chat');
                  setPendingChatMsg(msg);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                onOpenAdminSupplements={() => {
                  setToolsTab('supplements');
                  setView('tools');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
              />
            )}

            {/* ==================== PRACHIN 360 ENTREPRENEUR KIT ==================== */}
            {view === 'entrepreneur_kit' && (
              <EntrepreneurKitView
                onBack={() => {
                  setView('home');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                onLiveChat={(msg) => {
                  setChatSubTab('chats');
                  setView('chat');
                  setPendingChatMsg(msg);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                onSubmitOrder={handleOrderSubmit}
              />
            )}

            {/* ==================== WHATSAPP-STYLE CHAT ("চ্যাট") ==================== */}
            {view === 'chat' && (
              <ChatModule
                threads={threads}
                setThreads={setThreads}
                statuses={statuses}
                setStatuses={setStatuses}
                calls={calls}
                setCalls={setCalls}
                products={products}
                actorUid={actorUid}
                actorName={actorName}
                guestId={guestId}
                initialSubTab={chatSubTab}
                pendingAutoMessage={pendingChatMsg}
                onConsumeAutoMessage={() => setPendingChatMsg(null)}
                onOpenProductOrder={(p) => setOrderProduct(p)}
                onStartCallType={pendingCallType}
                onConsumeCallType={() => setPendingCallType(null)}
              />
            )}

            {/* ==================== BUILDER, AI AGENT, ORDERS & ADMIN ==================== */}
            {view === 'tools' && (
              <ToolsView
                initialTab={toolsTab}
                products={products}
                setProducts={setProducts}
                orders={orders}
                setOrders={setOrders}
                customServices={customServices}
                setCustomServices={setCustomServices}
                aiConfig={aiConfig}
                setAiConfig={setAiConfig}
                settings={settings}
                guestId={guestId}
                isAdmin={isAdmin}
              />
            )}

            {/* ==================== MULTI-TENANT AI SAAS HUB ==================== */}
            {view === 'saas' && (
              <SaasHub
                guestId={guestId}
                isSignedIn={Boolean(fbUser)}
                onRequireSignIn={handleSignIn}
              />
            )}

            {/* ==================== DOCTOR DIRECTORY (18 SPECIALTIES) ==================== */}
            {view === 'doctors' && (
              <DoctorDirectoryView
                onAskAi={(msg) => {
                  setChatSubTab('chats');
                  navigateTo('chat');
                  setPendingChatMsg(msg);
                }}
              />
            )}

            {/* ==================== HEALTH INFORMATION LIBRARY (200 CONDITIONS + 12 LIFESTYLE) ==================== */}
            {view === 'health' && (
              <HealthLibraryView
                onAskAi={(msg) => {
                  setChatSubTab('chats');
                  navigateTo('chat');
                  setPendingChatMsg(msg);
                }}
              />
            )}

            {/* ==================== WALLET, REFERRAL & WITHDRAWAL ==================== */}
            {view === 'wallet_referral' && (
              <WalletReferralView
                guestId={guestId}
                isSignedIn={Boolean(fbUser)}
                walletBalance={walletBalance}
                onRequireSignIn={handleSignIn}
              />
            )}
          </>
        )}

      </main>

      {/* Deep Indigo Footer with Payment & Courier Partner Rails */}
      <footer className="bg-[#1B0B3B] text-[#E6DCFA] mt-12 pt-10 pb-44 md:pb-32 w-full overflow-hidden">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
          <PrachinPartnerRails />
          <div className="pt-6 border-t border-white/15 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="p360-display text-2xl font-bold text-white">প্রাচীন বাজার (Prachin Bazar)</p>
              <p className="text-xs sm:text-sm text-[#E6DCFA]/85 mt-0.5">
                {settings.companyName} · অর্ডার/হটলাইন: <span className="font-mono">{settings.hotline}</span>
              </p>
            </div>
            <span className="text-xs text-[#E6DCFA]/70">© ২০২৬ {settings.appName}</span>
          </div>
        </div>
      </footer>

      {/* Floating Purple Back FAB */}
      {(view !== 'home' || showBackFab) && (
        <button
          type="button"
          onClick={view !== 'home' ? handleGlobalBack : () => window.scrollTo({ top: 0, behavior: 'smooth' })}
          className="p360-fab"
          aria-label="পেছনে যান"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{view !== 'home' ? 'ব্যাক' : 'উপরে'}</span>
        </button>
      )}

      {/* Floating Bottom 5-Tab Pill Bar (matching prachin360-master.html; 5th tab "সেটিং" with Wallet + Sign In) */}
      <nav className="p360-tabs" aria-label="মূল নেভিগেশন">
        <button
          type="button"
          onClick={() => {
            setView('home');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          className={`p360-tab text-[#4A1780] ${view === 'home' ? 'font-bold' : 'opacity-80'}`}
        >
          <Home className="w-6 h-6" />
          <span>হোম</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setToolsTab('orders');
            setView('tools');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          className={`p360-tab text-[#B4470B] ${view === 'tools' && toolsTab === 'orders' ? 'font-bold' : 'opacity-80'}`}
        >
          <Package className="w-6 h-6" />
          <span>অর্ডার</span>
        </button>

        <button
          type="button"
          onClick={() => setShowQr(true)}
          className="p360-tab p360-tab-qr"
          aria-label="QR স্ক্যান"
        >
          <QrCode className="w-6 h-6" />
          <span className="text-[11px] font-bold leading-none mt-0.5">QR</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setChatSubTab('chats');
            setView('chat');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          className={`p360-tab text-[#0B7A62] ${view === 'chat' ? 'font-bold' : 'opacity-80'}`}
        >
          <MessageCircle className="w-6 h-6" />
          <span>চ্যাট</span>
        </button>

        <button
          type="button"
          onClick={() => setShowSettingsModal(true)}
          className={`p360-tab text-[#B01E62] ${view === 'wallet_referral' || showSettingsModal ? 'font-bold' : 'opacity-80'}`}
        >
          <Settings className="w-6 h-6" />
          <span>সেটিং</span>
        </button>
      </nav>

      {/* Settings Modal (contains Wallet, Sign In/Out, and quick access links) */}
      {showSettingsModal && (
        <ModalFrame
          title="সেটিং ও অ্যাকাউন্ট"
          subtitle="ওয়ালেট, সাইন-ইন ও দ্রুত নেভিগেশন"
          onClose={() => setShowSettingsModal(false)}
        >
          <div className="space-y-4">
            {/* Account Sign In / Out Card */}
            <div className="rounded-2xl bg-[#F7F6FC] border border-[#E5DDF5] p-4 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs text-[#625C66] font-semibold">অ্যাকাউন্ট স্ট্যাটাস</p>
                <p className="text-sm font-bold text-[#1D1A22] truncate">
                  {fbUser ? fbUser.displayName || fbUser.email : 'অতিথি ব্যবহারকারী'}
                </p>
                {fbUser?.email && (
                  <p className="text-[11px] text-[#625C66] truncate">{fbUser.email}</p>
                )}
              </div>
              {fbUser ? (
                <button
                  type="button"
                  onClick={() => {
                    setShowSettingsModal(false);
                    logOut();
                  }}
                  className="px-4 py-2 rounded-full bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold inline-flex items-center gap-1.5 shrink-0"
                >
                  <LogOut className="w-3.5 h-3.5" /> সাইন আউট
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setShowSettingsModal(false);
                    handleSignIn();
                  }}
                  className="px-4 py-2 rounded-full bg-[#4A1780] hover:bg-[#310D58] text-white text-xs font-bold inline-flex items-center gap-1.5 shrink-0"
                >
                  <LogIn className="w-3.5 h-3.5" /> সাইন ইন
                </button>
              )}
            </div>

            {/* Wallet & Referral Primary Action */}
            <button
              type="button"
              onClick={() => {
                setShowSettingsModal(false);
                navigateTo('wallet_referral');
              }}
              className="w-full rounded-2xl bg-gradient-to-r from-[#1B0B3B] to-[#4A1780] text-white p-4 flex items-center justify-between gap-3 text-left shadow-md hover:opacity-95 transition-opacity"
            >
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-[#E8B23A] text-[#2B1B00] flex items-center justify-center shrink-0">
                  <Wallet className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-sm font-bold">ওয়ালেট ও রেফারেল</p>
                  <p className="text-xs text-[#EFE6FF]/85 font-mono tabular-nums">
                    ব্যালেন্স: ৳{walletBalance.toLocaleString('en-US')}.00
                  </p>
                </div>
              </div>
              <ChevronRight className="w-5 h-5 text-[#FFD84D]" />
            </button>

            {/* Quick Navigation Shortcuts to preserve every existing page */}
            <div className="grid grid-cols-2 gap-2.5 text-xs font-bold">
              <button
                type="button"
                onClick={() => {
                  setShowSettingsModal(false);
                  navigateTo('supplements');
                }}
                className="p-3 rounded-2xl bg-white border border-[#E5DDF5] hover:bg-[#F1ECFC] text-[#0B7A62] text-left flex items-center gap-2"
              >
                <Package className="w-4 h-4 shrink-0" /> ১০০ সাপ্লিমেন্ট
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowSettingsModal(false);
                  navigateTo('entrepreneur_kit');
                }}
                className="p-3 rounded-2xl bg-white border border-[#E5DDF5] hover:bg-[#F1ECFC] text-[#4A1780] text-left flex items-center gap-2"
              >
                <Briefcase className="w-4 h-4 shrink-0" /> উদ্যোক্তা কিট
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowSettingsModal(false);
                  navigateTo('doctors');
                }}
                className="p-3 rounded-2xl bg-white border border-[#E5DDF5] hover:bg-[#F1ECFC] text-[#B01E62] text-left flex items-center gap-2"
              >
                <Stethoscope className="w-4 h-4 shrink-0" /> ডাক্তার ডিরেক্টরি
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowSettingsModal(false);
                  navigateTo('health');
                }}
                className="p-3 rounded-2xl bg-white border border-[#E5DDF5] hover:bg-[#F1ECFC] text-[#0B7A62] text-left flex items-center gap-2"
              >
                <BookOpen className="w-4 h-4 shrink-0" /> স্বাস্থ্য লাইব্রেরি
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowSettingsModal(false);
                  navigateTo('saas');
                }}
                className="p-3 rounded-2xl bg-white border border-[#E5DDF5] hover:bg-[#F1ECFC] text-[#4A1780] text-left flex items-center gap-2"
              >
                <Building2 className="w-4 h-4 shrink-0" /> SaaS হাব
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowSettingsModal(false);
                  setToolsTab('builder');
                  navigateTo('tools');
                }}
                className="p-3 rounded-2xl bg-white border border-[#E5DDF5] hover:bg-[#F1ECFC] text-[#B4470B] text-left flex items-center gap-2"
              >
                <Settings className="w-4 h-4 shrink-0" /> বিল্ডার ও টুলস
              </button>
            </div>

            {isAdmin && (
              <a
                href="/admin/prachin-unified"
                className="w-full p-3 rounded-2xl bg-[#FFF1C9] border border-[#E8B23A]/70 text-[#5A4200] text-xs font-bold flex items-center justify-center gap-2 hover:bg-[#ffe8a3]"
              >
                <Shield className="w-4 h-4" /> আমার বাজার কন্ট্রোল (Super Admin)
              </a>
            )}
          </div>
        </ModalFrame>
      )}

      {/* Modals */}
      {walletModal && (
        <WalletModal
          txType={walletModal.txType}
          serviceName={walletModal.serviceName}
          balance={walletBalance}
          transactions={transactions}
          onSubmit={handleWalletSubmit}
          onClose={() => setWalletModal(null)}
        />
      )}

      {orderProduct && (
        <OrderModal
          product={orderProduct}
          allProducts={products}
          onLiveChat={(msg) => {
            setChatSubTab('chats');
            setView('chat');
            setPendingChatMsg(msg);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          onSubmit={handleOrderSubmit}
          onClose={() => setOrderProduct(null)}
        />
      )}

      {showQr && (
        <QrModal
          onClose={() => setShowQr(false)}
          onQuickPay={(merchant) => {
            setShowQr(false);
            setWalletModal({ txType: 'merchant_pay', serviceName: `QR পেমেন্ট: ${merchant}` });
          }}
        />
      )}

      {showCalc && <CalculatorModal onClose={() => setShowCalc(false)} />}
      {showSplit && <SplitBillModal onClose={() => setShowSplit(false)} />}
      {showSavingGoal && <SavingGoalModal onClose={() => setShowSavingGoal(false)} />}

      {healthTitle && (
        <HealthModal
          title={healthTitle}
          onBookInChat={(msg) => {
            setChatSubTab('chats');
            setView('chat');
            setPendingChatMsg(msg);
          }}
          onClose={() => setHealthTitle(null)}
        />
      )}

      {infoModal && (
        <ModalFrame
          title={infoModal.bn}
          subtitle={infoModal.en}
          onClose={() => setInfoModal(null)}
        >
          <div className="space-y-4">
            <p className="text-sm text-slate-700 leading-relaxed">
              {infoModal.desc || 'Demo / Coming Soon — এটি প্রাচীন বাজারের একটি প্রস্তাবিত সার্ভিস মডিউল।'}
            </p>
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-xs text-slate-600 space-y-1">
              <p>হটলাইন: {settings.hotline}</p>
              <p>ডেমো মোড: আসল টাকা, কল বা মেসেজ যায় না।</p>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  const title = infoModal.bn;
                  setInfoModal(null);
                  setChatSubTab('chats');
                  setView('chat');
                  setPendingChatMsg(`${title} সেবা সম্পর্কে জানতে চাই।`);
                }}
                className="flex-1 py-2.5 rounded-xl bg-[#0B7A62] hover:bg-[#085E4B] text-white text-sm font-semibold transition-colors"
              >
                চ্যাটে জিজ্ঞাসা করুন
              </button>
              <button
                type="button"
                onClick={() => setInfoModal(null)}
                className="px-5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-sm font-semibold"
              >
                বন্ধ
              </button>
            </div>
          </div>
        </ModalFrame>
      )}
      {/* Persistent Welcome AI Agent Popup */}
      <FloatingAiAgent
        onOpenSupplements={() => {
          setView('supplements');
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onOpenEntrepreneurKit={() => {
          setView('entrepreneur_kit');
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
      />
    </div>
  );
}
