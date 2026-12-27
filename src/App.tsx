import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Briefcase,
  Building2,
  ChevronRight,
  CreditCard,
  Eye,
  EyeOff,
  Home,
  LogOut,
  MessageCircle,
  Package,
  PhoneCall,
  QrCode,
  Search,
  Stethoscope,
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
import { IconMapper } from './components/IconMapper.tsx';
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
    appName: 'PRACHIN 360 • প্রাচীন ৩৬০',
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

  const renderServicesSection = (compactHeader = false) => (
    <section className="space-y-5">
      <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 flex flex-col lg:flex-row gap-4 lg:items-center justify-between">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={serviceSearch}
            onChange={(e) => setServiceSearch(e.target.value)}
            placeholder={`যেকোনো সেবা খুঁজুন... (${totalServiceCount} টি সার্ভিস ও বিজনেস সেটআপ)`}
            className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-10 pr-9 py-2.5 text-sm focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#8E1B31]/25 focus:border-[#8E1B31]"
          />
          {serviceSearch && (
            <button
              type="button"
              onClick={() => setServiceSearch('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
              aria-label="মুছুন"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
        {!compactHeader && (
          <p className="text-xs text-slate-500 whitespace-nowrap">
            ১২টি ক্যাটাগরি · <span className="font-mono tabular-nums font-semibold text-slate-800">{totalServiceCount}</span> টি সেবা
          </p>
        )}
      </div>

      {/* Category Filter Tabs */}
      <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-1">
        <button
          type="button"
          onClick={() => setActiveCatFilter('all')}
          className={`px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors ${
            activeCatFilter === 'all'
              ? 'bg-[#8E1B31] text-white'
              : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
          }`}
        >
          সবগুলো ({totalServiceCount})
        </button>
        {SERVICE_CATEGORIES.map((cat) => (
          <button
            key={cat.id}
            type="button"
            onClick={() => setActiveCatFilter(cat.id)}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors ${
              activeCatFilter === cat.id
                ? 'bg-slate-900 text-white'
                : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            {cat.titleBn}
          </button>
        ))}
      </div>

      {mergedCategories.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-sm text-slate-500">
          আপনার অনুসন্ধানের সাথে মিলে এমন কোনো সেবা পাওয়া যায়নি।
        </div>
      ) : (
        <div className="space-y-5">
          {mergedCategories.map((cat) => (
            <div
              key={cat.id}
              className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-6"
            >
              <div className="flex items-baseline justify-between gap-4 pb-3 mb-4 border-b border-slate-100">
                <h2 className="text-base sm:text-lg font-bold text-slate-900">{cat.titleBn}</h2>
                <span className="text-xs text-slate-500 font-mono tabular-nums whitespace-nowrap">
                  {cat.titleEn} · {cat.items.length}
                </span>
              </div>
              <div className="grid grid-cols-4 sm:grid-cols-6 lg:grid-cols-8 gap-x-2 gap-y-5">
                {cat.items.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleServiceClick(item)}
                    className="group flex flex-col items-center text-center p-1.5 rounded-xl hover:bg-slate-50 active:scale-95 transition-all"
                  >
                    <div
                      className={`relative w-12 h-12 sm:w-14 sm:h-14 rounded-2xl ${cat.accentBg} ${cat.accentText} flex items-center justify-center mb-2 transition-transform duration-200 group-hover:-translate-y-0.5`}
                    >
                      {item.badge && (
                        <span className="absolute -top-1.5 -right-1.5 bg-[#8E1B31] text-white text-[9px] font-bold px-1.5 py-0.5 rounded-md leading-none">
                          {item.badge}
                        </span>
                      )}
                      <IconMapper name={item.icon} className="w-6 h-6" strokeWidth={1.9} />
                    </div>
                    <span className="text-xs font-semibold text-slate-800 leading-tight line-clamp-2">
                      {item.bn}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );

  return (
    <div className="min-h-screen bg-[#F4F5F7] text-[#111827] pb-24 md:pb-12">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-14 sm:h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Brand wordmark only */}
          <button
            type="button"
            onClick={() => {
              setView('home');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="text-lg font-extrabold tracking-tight text-[#8E1B31] whitespace-nowrap shrink-0"
          >
            PRACHIN 360
          </button>

          {/* Zone 2: 5 concise single-line nav links */}
          <nav className="hidden md:flex items-center gap-7 text-sm font-semibold text-slate-600">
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
                    ? id === 'chat'
                      ? 'text-[#0F766E] border-[#0F766E]'
                      : 'text-[#8E1B31] border-[#8E1B31]'
                    : 'border-transparent hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </nav>

          {/* Zone 3: 1 primary action */}
          <div className="flex items-center gap-2 shrink-0">
            {fbUser ? (
              <button
                type="button"
                onClick={() => logOut()}
                className="px-3.5 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-900 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
                title={fbUser.email || 'সাইন আউট'}
              >
                <span className="max-w-[96px] truncate">{actorName}</span>
                <LogOut className="w-3.5 h-3.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={handleSignIn}
                className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-[#8E1B31] text-white text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
              >
                সাইন ইন
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-5 space-y-6">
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
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-xs font-bold text-slate-800 shadow-xs"
            >
              <ArrowLeft className="w-4 h-4" /> পেছনে যান
            </button>
            <button
              type="button"
              onClick={() => {
                setView('home');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className="text-xs font-semibold text-[#8E1B31] hover:underline"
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
          <div className="py-16 text-center text-sm text-slate-500">তথ্য লোড হচ্ছে...</div>
        ) : (
          <>
            {/* ==================== HOME VIEW ==================== */}
            {view === 'home' && (
              <div className="space-y-6">
                {/* Product & Service Slider + Separate RTL Notification Ticker */}
                {publicConfig && (
                  <ProductServiceSlider
                    sliders={publicConfig.sliders || []}
                    showSlider={isFeatureOn('product_slider')}
                    showTicker={isFeatureOn('notification_ticker')}
                    onNavigate={(linkType, linkTarget) => {
                      if (linkType === 'health' || linkTarget === 'health_library') navigateTo('health');
                      else if (linkType === 'doctors') navigateTo('doctors');
                      else if (linkTarget === 'entrepreneur_kit') navigateTo('entrepreneur_kit');
                      else if (linkTarget === 'supplements') navigateTo('supplements');
                      else navigateTo('market');
                    }}
                  />
                )}

                {/* Crimson Nagad/bKash-style Super-App Hero Banner matching PDF */}
                <section
                  className="rounded-3xl text-white p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6"
                  style={{
                    background: `linear-gradient(135deg, ${publicConfig?.branding?.primaryColor || '#8E1B31'}, #5C0E1E)`,
                  }}
                >
                  <div className="space-y-4 max-w-2xl">
                    <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-balance">
                      {publicConfig?.branding?.heroHeadline || settings.appName}
                    </h1>
                    <div className="flex flex-wrap items-center gap-3">
                      {isFeatureOn('digital_wallet_icon') && (
                        <button
                          type="button"
                          onClick={() => setBalanceShown((b) => !b)}
                          className="px-5 py-2.5 rounded-full bg-[#F2D874] hover:bg-[#E7C856] text-[#2A1B02] font-bold text-sm flex items-center gap-2 transition-colors whitespace-nowrap"
                        >
                          {balanceShown ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                          <span className="font-mono tabular-nums">
                            {balanceShown ? `৳ ${walletBalance.toLocaleString('en-US')}.00` : 'ব্যালেন্স দেখুন'}
                          </span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setChatSubTab('chats');
                          navigateTo('chat');
                        }}
                        className="px-5 py-2.5 rounded-full bg-[#0F766E] hover:bg-[#0D5C56] text-white font-semibold text-sm flex items-center gap-2 transition-colors whitespace-nowrap"
                      >
                        <MessageCircle className="w-4 h-4" /> চ্যাট খুলুন
                      </button>
                      {isFeatureOn('health_library') && (
                        <button
                          type="button"
                          onClick={() => navigateTo('health')}
                          className="px-4 py-2.5 rounded-full bg-white/15 hover:bg-white/25 border border-white/25 text-white font-semibold text-xs sm:text-sm flex items-center gap-1.5 transition-colors whitespace-nowrap"
                        >
                          <BookOpen className="w-4 h-4" /> স্বাস্থ্য লাইব্রেরি
                        </button>
                      )}
                      {isFeatureOn('doctor_directory') && (
                        <button
                          type="button"
                          onClick={() => navigateTo('doctors')}
                          className="px-4 py-2.5 rounded-full bg-white/15 hover:bg-white/25 border border-white/25 text-white font-semibold text-xs sm:text-sm flex items-center gap-1.5 transition-colors whitespace-nowrap"
                        >
                          <Stethoscope className="w-4 h-4" /> ডাক্তার ডিরেক্টরি
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => navigateTo('saas')}
                        className="px-4 py-2.5 rounded-full bg-white/15 hover:bg-white/25 border border-white/25 text-white font-semibold text-xs sm:text-sm flex items-center gap-1.5 transition-colors whitespace-nowrap"
                      >
                        <Building2 className="w-4 h-4" /> SaaS হাব
                      </button>
                    </div>
                    <p className="text-xs sm:text-sm text-rose-100/90 leading-relaxed">
                      {settings.broadcastMessage ||
                        'ডেমো: আসল টাকা, কল বা মেসেজ যায় না। আসল তথ্য লিখবেন না।'}
                    </p>
                  </div>

                  <div className="grid grid-cols-3 gap-4 sm:gap-6 lg:border-l lg:border-white/15 lg:pl-8 pt-4 lg:pt-0 border-t border-white/15 lg:border-t-0 shrink-0">
                    <div>
                      <p className="text-2xl sm:text-3xl font-bold font-mono tabular-nums">
                        {totalServiceCount}
                      </p>
                      <p className="text-xs text-rose-100/80 mt-0.5">সার্ভিস ও সেটআপ</p>
                    </div>
                    <div>
                      <p className="text-2xl sm:text-3xl font-bold font-mono tabular-nums">
                        {vendors.length}
                      </p>
                      <p className="text-xs text-rose-100/80 mt-0.5">ভেন্ডর শপ</p>
                    </div>
                    <div>
                      <p className="text-2xl sm:text-3xl font-bold font-mono tabular-nums">
                        {threads.length}
                      </p>
                      <p className="text-xs text-rose-100/80 mt-0.5">চ্যাট চ্যানেল</p>
                    </div>
                  </div>
                </section>

                {/* Master Icon: Prachin 360 Entrepreneur Kit */}
                <section className="rounded-3xl bg-white border-2 border-[#D99B26]/70 p-4 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setView('entrepreneur_kit');
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    className="flex items-center gap-4 text-left group flex-1 min-w-0"
                  >
                    <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-gradient-to-br from-[#8E1B31] to-[#D99B26] text-white flex flex-col items-center justify-center shrink-0 shadow-md group-hover:scale-105 transition-transform">
                      <Briefcase className="w-7 h-7 sm:w-8 sm:h-8" />
                      <span className="text-[10px] font-bold leading-none mt-1">১০০টি</span>
                    </div>
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-lg sm:text-xl font-bold text-slate-900 group-hover:text-[#8E1B31] transition-colors">
                          প্রাচীন ৩৬০ উদ্যোক্তা কিট
                        </h2>
                        <span className="text-[11px] font-bold bg-amber-100 text-amber-950 px-2 py-0.5 rounded-md">
                          ৳১০০ – ৳১,২০,০০০
                        </span>
                      </div>
                      <p className="text-xs sm:text-sm font-semibold text-[#0F766E]">
                        “টাকা নয়, সেবাই আমাদের প্রধান লক্ষ্য” · প্রাচীন কেয়ার ৩৬০
                      </p>
                      <p className="text-xs text-slate-600 line-clamp-1">
                        ৬টি মেগা প্যাকেজ ও ১০০টি সার্ভিস · প্রশিক্ষণ, ডিলারশিপ, সার্টিফিকেট ও বিকাশ/নগদ/রকেট/উপায়/ব্যাংক: 01758401861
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
                      className="px-4 py-2.5 rounded-xl bg-[#8E1B31] hover:bg-[#6C1223] text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap transition-colors"
                    >
                      <CreditCard className="w-3.5 h-3.5" /> কিট খুলুন ও পেমেন্ট করুন
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                    <a
                      href="tel:01758401861"
                      className="px-3.5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-900 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap transition-colors"
                    >
                      <PhoneCall className="w-3.5 h-3.5 text-[#8E1B31]" /> 01758401861
                    </a>
                  </div>
                </section>

                {/* Featured Products & Offers (matching PDF layout) */}
                <section className="space-y-4">
                  <div className="flex items-baseline justify-between gap-4">
                    <div>
                      <h2 className="text-lg sm:text-xl font-bold text-slate-900">পণ্য ও অফার</h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {settings.companyName} · ৪০% পর্যন্ত ছাড়
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => {
                          setView('supplements');
                          window.scrollTo({ top: 0, behavior: 'smooth' });
                        }}
                        className="text-xs font-bold text-[#0F766E] hover:underline whitespace-nowrap"
                      >
                        ১০০টি ফুড সাপ্লিমেন্ট
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setMarketFocus('products');
                          setView('market');
                        }}
                        className="text-xs font-semibold text-[#8E1B31] hover:underline whitespace-nowrap"
                      >
                        সব পণ্য দেখুন
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                    {products.slice(0, 4).map((p) => (
                      <article
                        key={p.id}
                        className="bg-white rounded-2xl border border-[#E5D3A2] p-3 flex flex-col justify-between transition-transform duration-200 hover:-translate-y-0.5"
                      >
                        <div>
                          <ProductVisual
                            name={p.name}
                            accentTone={p.accentTone}
                            giftNote={p.giftNote}
                            discountPercent={p.discountPercent}
                            className="h-40"
                          />
                          <h3 className="text-sm font-bold text-slate-900 mt-3 px-1">{p.name}</h3>
                          <p className="text-xs text-slate-500 mt-0.5 px-1 line-clamp-1">
                            {p.shortDesc}
                          </p>
                        </div>
                        <div className="mt-3 pt-3 px-1 border-t border-slate-100 flex items-center justify-between gap-2">
                          <div className="flex items-baseline gap-1.5">
                            <span className="text-base font-bold font-mono tabular-nums text-[#8E1B31]">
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
                            className="px-3.5 py-1.5 rounded-lg bg-slate-900 hover:bg-[#8E1B31] text-white text-xs font-semibold transition-colors whitespace-nowrap"
                          >
                            অর্ডার
                          </button>
                        </div>
                      </article>
                    ))}
                  </div>
                </section>

                {/* Complete 111+ Digital Services & Business Setup Grid */}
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

        {/* Quiet Footer */}
        <footer className="hidden md:flex items-center justify-between pt-8 mt-8 border-t border-slate-200 text-xs text-slate-500">
          <span>© ২০২৬ {settings.appName} · {settings.companyName}</span>
          <span className="font-mono">হটলাইন: {settings.hotline}</span>
        </footer>
      </main>

      {/* Mobile Bottom Navigation Bar matching PDF (with elevated center QR button) */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 h-16 px-2 grid grid-cols-5 items-center">
        <button
          type="button"
          onClick={() => {
            setView('home');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          className={`flex flex-col items-center justify-center min-h-[44px] text-[11px] font-semibold ${
            view === 'home' ? 'text-[#8E1B31]' : 'text-slate-500'
          }`}
        >
          <Home className="w-5 h-5 mb-0.5" />
          <span>হোম</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setToolsTab('orders');
            setView('tools');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          className={`flex flex-col items-center justify-center min-h-[44px] text-[11px] font-semibold ${
            view === 'tools' && toolsTab === 'orders' ? 'text-[#8E1B31]' : 'text-slate-500'
          }`}
        >
          <Package className="w-5 h-5 mb-0.5" />
          <span>অর্ডার</span>
        </button>

        <div className="flex justify-center">
          <button
            type="button"
            onClick={() => setShowQr(true)}
            className="-mt-7 w-14 h-14 rounded-full bg-[#D99B26] text-slate-950 border-4 border-white shadow-lg flex flex-col items-center justify-center active:scale-95 transition-transform"
            aria-label="QR স্ক্যান"
          >
            <QrCode className="w-5 h-5" />
            <span className="text-[10px] font-bold leading-none mt-0.5">QR</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => {
            setChatSubTab('chats');
            setView('chat');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          className={`flex flex-col items-center justify-center min-h-[44px] text-[11px] font-semibold ${
            view === 'chat' ? 'text-[#0F766E]' : 'text-slate-500'
          }`}
        >
          <MessageCircle className="w-5 h-5 mb-0.5" />
          <span>চ্যাট</span>
        </button>

        <button
          type="button"
          onClick={() => navigateTo('wallet_referral')}
          className={`flex flex-col items-center justify-center min-h-[44px] text-[11px] font-semibold ${
            view === 'wallet_referral' ? 'text-[#8E1B31]' : 'text-slate-500'
          }`}
        >
          <Wallet className="w-5 h-5 mb-0.5" />
          <span>ওয়ালেট</span>
        </button>
      </nav>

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
              {infoModal.desc || 'এটি PRACHIN 360 এর একটি ডেমো সার্ভিস মডিউল।'}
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
                className="flex-1 py-2.5 rounded-xl bg-[#0F766E] hover:bg-[#0D5C56] text-white text-sm font-semibold transition-colors"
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
