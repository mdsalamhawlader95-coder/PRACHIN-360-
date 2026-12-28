import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  Bot,
  Boxes,
  Building2,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  Cpu,
  Crown,
  FolderTree,
  History,
  Info,
  Layers,
  Link2,
  LogOut,
  Menu,
  MessageCircle,
  MessageSquare,
  Palette,
  PieChart,
  Power,
  RefreshCw,
  RotateCcw,
  Route,
  Search,
  Shield,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Stethoscope,
  Truck,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth, logOut, optionalAuthFetch, signInWithGoogle } from '../../lib/firebase.ts';
import type { OrderDTO } from '../../data/services.ts';
import type { BrandingConfigDTO } from './adminTypes.ts';
import { resolveBrandingColors } from '../../lib/themePresets.ts';
import { InventoryMediaPanel } from './InventoryMediaPanel.tsx';
import { FinanceLedgerPanel } from './FinanceLedgerPanel.tsx';
import { ContentHealthPanel } from './ContentHealthPanel.tsx';
import { ControlBrandingPanel } from './ControlBrandingPanel.tsx';
import { LandingPageBuilderPanel } from './LandingPageBuilderPanel.tsx';
import { UnifiedPrachinAdminPanel } from './UnifiedPrachinAdminPanel.tsx';
import { OrdersCourierPanel } from './OrdersCourierPanel.tsx';
import { SuperAdminKillSwitchPanel } from './SuperAdminKillSwitchPanel.tsx';
import { SuperAdminAiPostBox } from './SuperAdminAiPostBox.tsx';
import { MasterCategoryPanel } from './MasterCategoryPanel.tsx';
import { MasterServicePanel } from './MasterServicePanel.tsx';
import { ServiceApplicationsPanel } from './ServiceApplicationsPanel.tsx';
import { RecycleBinAuditPanel } from './RecycleBinAuditPanel.tsx';
import { SaasHub } from '../saas/SaasHub.tsx';

type SectionId =
  | 'orders'
  | 'unified_prachin'
  | 'overview'
  | 'killswitch'
  | 'ai'
  | 'inventory'
  | 'media'
  | 'landing_pages'
  | 'finance'
  | 'ledgers'
  | 'wallet'
  | 'referrals'
  | 'withdrawals'
  | 'rentals'
  | 'crm'
  | 'sliders'
  | 'doctors'
  | 'health'
  | 'lifestyle'
  | 'features'
  | 'branding'
  | 'security'
  | 'saas'
  | 'categories'
  | 'services'
  | 'applications'
  | 'recycle_bin'
  | 'audit_logs';

type MainTabId =
  | 'overview'
  | 'categories'
  | 'services'
  | 'applications'
  | 'killswitch'
  | 'ai'
  | 'orders'
  | 'inventory'
  | 'finance'
  | 'rentals'
  | 'health'
  | 'security'
  | 'recycle_bin'
  | 'audit_logs';

type InventorySubTab = 'inventory' | 'media' | 'landing_pages' | 'sliders';
type FinanceSubTab = 'ledgers' | 'wallet' | 'referrals' | 'withdrawals';
type RentalsSubTab = 'saas' | 'crm' | 'unified';
type HealthSubTab = 'doctors' | 'health' | 'lifestyle';
type SecuritySubTab = 'features' | 'branding' | 'security';
type AiSubTab = 'inbox_post' | 'unified_control';

interface ToastItem {
  id: number;
  message: string;
  type: 'success' | 'error' | 'info';
}

interface InboxThreadPreview {
  conversation_id: string;
  customer_label: string;
  message_count: number;
  last_message: string;
  last_sender: string;
  style_tag: string;
  updated_at: string;
}

const NAV_GROUPS: Array<{
  title: string;
  items: Array<{
    id: MainTabId;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    iconClass: string;
  }>;
}> = [
  {
    title: 'মূল',
    items: [
      { id: 'overview', label: 'ওভারভিউ ও কমান্ড সেন্টার', icon: PieChart, iconClass: '' },
      { id: 'killswitch', label: 'মাস্টার কিল সুইচ ও আইকন', icon: Power, iconClass: 'text-rose-400' },
    ],
  },
  {
    title: 'মাস্টার ক্যাটালগ ও সেবা',
    items: [
      { id: 'categories', label: 'ক্যাটাগরি ও সাবক্যাটাগরি', icon: FolderTree, iconClass: 'text-sky-400' },
      { id: 'services', label: 'সার্ভিস ও মিডিয়া ম্যানেজার', icon: Layers, iconClass: 'text-indigo-400' },
      { id: 'applications', label: 'সার্ভিস আবেদন ও ট্র্যাকিং', icon: ClipboardList, iconClass: 'text-amber-400' },
    ],
  },
  {
    title: 'পণ্য ও মার্কেট',
    items: [
      { id: 'inventory', label: 'পণ্য, ইনভেন্টরি ও ল্যান্ডিং', icon: Boxes, iconClass: 'text-indigo-300' },
      { id: 'orders', label: 'অর্ডার ও কুরিয়ার', icon: Truck, iconClass: 'text-amber-300' },
      { id: 'ai', label: 'এআই অ্যাসিস্ট্যান্ট ও চ্যাটবট', icon: Bot, iconClass: 'text-sky-300' },
    ],
  },
  {
    title: 'ফাইন্যান্স ও ভেন্ডর',
    items: [
      { id: 'finance', label: 'ফাইন্যান্স ও লেজার', icon: Wallet, iconClass: 'text-emerald-400' },
      { id: 'rentals', label: 'উদ্যোক্তা / মাল্টি-টেন্যান্ট', icon: Building2, iconClass: 'text-purple-400' },
    ],
  },
  {
    title: 'স্বাস্থ্য',
    items: [
      { id: 'health', label: 'ডাক্তার ও স্বাস্থ্য ডিরেক্টরি', icon: Stethoscope, iconClass: 'text-teal-400' },
    ],
  },
  {
    title: 'সিস্টেম ও নিরাপত্তা',
    items: [
      { id: 'security', label: 'ব্র্যান্ডিং, লোগো ও নিরাপত্তা', icon: ShieldCheck, iconClass: 'text-slate-300' },
      { id: 'recycle_bin', label: 'রিসাইকেল বিন (৩০ দিন)', icon: RotateCcw, iconClass: 'text-rose-300' },
      { id: 'audit_logs', label: 'অডিট লগ', icon: History, iconClass: 'text-slate-400' },
    ],
  },
];

const TAB_TITLES: Record<MainTabId, string> = {
  overview: 'ওভারভিউ ও কমান্ড সেন্টার',
  categories: 'ক্যাটাগরি ও সাবক্যাটাগরি ম্যানেজমেন্ট',
  services: 'সার্ভিস ও মিডিয়া ম্যানেজমেন্ট',
  applications: 'সার্ভিস আবেদন ও ট্র্যাকিং',
  killswitch: 'মাস্টার কিল সুইচ ও আইকন কন্ট্রোল',
  ai: 'এআই অ্যাসিস্ট্যান্ট ও অটো চ্যাটবট',
  orders: 'অর্ডার ও কুরিয়ার',
  inventory: 'পণ্য ও ইনভেন্টরি ম্যানেজমেন্ট',
  finance: 'ফাইন্যান্স ও লেজার',
  rentals: 'উদ্যোক্তা ও মাল্টি-টেন্যান্ট',
  health: 'স্বাস্থ্য ও ডাক্তার ডিরেক্টরি',
  security: 'ব্র্যান্ডিং ও সিকিউরিটি',
  recycle_bin: 'রিসাইকেল বিন (৩০ দিন রিকভারি)',
  audit_logs: 'সিকিউরিটি অডিট লগ',
};

const BN_DAYS = ['রবি', 'সোম', 'মঙ্গল', 'বুধ', 'বৃহঃ', 'শুক্র', 'শনি'];

function mapInitialSection(section: SectionId): {
  tab: MainTabId;
  aiSub?: AiSubTab;
  invSub?: InventorySubTab;
  finSub?: FinanceSubTab;
  rentSub?: RentalsSubTab;
  hlthSub?: HealthSubTab;
  secSub?: SecuritySubTab;
} {
  switch (section) {
    case 'unified_prachin':
      return { tab: 'ai', aiSub: 'unified_control' };
    case 'killswitch':
      return { tab: 'killswitch' };
    case 'ai':
      return { tab: 'ai', aiSub: 'inbox_post' };
    case 'orders':
      return { tab: 'orders' };
    case 'media':
      return { tab: 'inventory', invSub: 'media' };
    case 'landing_pages':
      return { tab: 'inventory', invSub: 'landing_pages' };
    case 'sliders':
      return { tab: 'inventory', invSub: 'sliders' };
    case 'inventory':
      return { tab: 'inventory', invSub: 'inventory' };
    case 'wallet':
      return { tab: 'finance', finSub: 'wallet' };
    case 'referrals':
      return { tab: 'finance', finSub: 'referrals' };
    case 'withdrawals':
      return { tab: 'finance', finSub: 'withdrawals' };
    case 'ledgers':
    case 'finance':
      return { tab: 'finance', finSub: 'ledgers' };
    case 'crm':
      return { tab: 'rentals', rentSub: 'crm' };
    case 'saas':
    case 'rentals':
      return { tab: 'rentals', rentSub: 'saas' };
    case 'health':
      return { tab: 'health', hlthSub: 'health' };
    case 'lifestyle':
      return { tab: 'health', hlthSub: 'lifestyle' };
    case 'doctors':
      return { tab: 'health', hlthSub: 'doctors' };
    case 'features':
      return { tab: 'security', secSub: 'features' };
    case 'branding':
      return { tab: 'security', secSub: 'branding' };
    case 'security':
      return { tab: 'security', secSub: 'security' };
    case 'overview':
    default:
      return { tab: 'overview' };
  }
}

export function SuperAdminPortal({ initialSection = 'overview' }: { initialSection?: SectionId }) {
  const mapped = useMemo(() => mapInitialSection(initialSection), [initialSection]);

  const [fbUser, setFbUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [activeTab, setActiveTab] = useState<MainTabId>(mapped.tab);
  const [aiSub, setAiSub] = useState<AiSubTab>(mapped.aiSub ?? 'inbox_post');
  const [invSub, setInvSub] = useState<InventorySubTab>(mapped.invSub ?? 'inventory');
  const [finSub, setFinSub] = useState<FinanceSubTab>(mapped.finSub ?? 'ledgers');
  const [rentSub, setRentSub] = useState<RentalsSubTab>(mapped.rentSub ?? 'saas');
  const [hlthSub, setHlthSub] = useState<HealthSubTab>(mapped.hlthSub ?? 'doctors');
  const [secSub, setSecSub] = useState<SecuritySubTab>(mapped.secSub ?? 'features');

  const [headerSearch, setHeaderSearch] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [accessError, setAccessError] = useState('');

  const [overview, setOverview] = useState<Record<string, number> | null>(null);
  const [branding, setBranding] = useState<BrandingConfigDTO | null>(null);
  const [ordersList, setOrdersList] = useState<OrderDTO[]>([]);
  const [threads, setThreads] = useState<InboxThreadPreview[]>([]);
  const [syncing, setSyncing] = useState(false);
  const [serviceStatus, setServiceStatus] = useState<{
    masterActive: boolean;
    chatbotActive: boolean;
    totalCount: number;
  }>({ masterActive: true, chatbotActive: true, totalCount: 0 });
  const [catalogStats, setCatalogStats] = useState({
    categoriesTotal: 0,
    subcategoriesTotal: 0,
    servicesTotal: 0,
    servicesPublished: 0,
    applicationsTotal: 0,
    recycleBinTotal: 0,
  });
  const [serviceFilterCatId, setServiceFilterCatId] = useState(0);
  const [serviceFilterSubId, setServiceFilterSubId] = useState(0);

  const [crmUsers, setCrmUsers] = useState<
    Array<{ uid: string; displayName: string; email: string; role: string; walletBalance: number }>
  >([]);
  const [crmVendors, setCrmVendors] = useState<
    Array<{ id: number; shopNameBn: string; category: string; phone: string; verified: boolean }>
  >([]);

  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const toastSeq = useRef(1);

  const showToast = useCallback((message: string, type: 'success' | 'error' | 'info' = 'info') => {
    const id = toastSeq.current++;
    setToasts((prev) => [...prev.slice(-3), { id, message, type }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3400);
  }, []);

  const handleStatusChange = useCallback(
    (next: { masterActive: boolean; chatbotActive: boolean; totalCount: number }) => {
      setServiceStatus(next);
    },
    [],
  );

  const loadDashboardData = useCallback(async () => {
    setSyncing(true);
    setAccessError('');
    try {
      const ovRes = await optionalAuthFetch('/api/platform/admin/overview');
      const ovData = await ovRes.json();
      if (!ovRes.ok) throw new Error(ovData.error || 'অ্যাক্সেস অনুমোদিত নয়।');
      setOverview(ovData.kpis || null);

      const [ordRes, ctrlRes, thRes, catStatRes] = await Promise.allSettled([
        optionalAuthFetch('/api/orders'),
        optionalAuthFetch('/api/prachin360/services/control'),
        optionalAuthFetch('/api/prachin360/inbox/threads?tenant_id=1'),
        optionalAuthFetch('/api/master-catalog/admin/stats'),
      ]);

      if (ordRes.status === 'fulfilled' && ordRes.value.ok) {
        const ordData = await ordRes.value.json();
        const arr = Array.isArray(ordData) ? ordData : Array.isArray(ordData?.orders) ? ordData.orders : [];
        setOrdersList(arr);
      }

      if (ctrlRes.status === 'fulfilled' && ctrlRes.value.ok) {
        const ctrlData = await ctrlRes.value.json();
        const killActive = Boolean(ctrlData.control?.masterKillSwitch);
        const list = Array.isArray(ctrlData.features) ? ctrlData.features : [];
        const aiItem = list.find((f: { featureKey?: string }) => f.featureKey === 'ai_assistant');
        setServiceStatus({
          masterActive: !killActive,
          chatbotActive: aiItem ? Boolean(aiItem.rawEnabled) : true,
          totalCount: list.length + Number(ctrlData.customServicesCount || 0),
        });
      }

      if (thRes.status === 'fulfilled' && thRes.value.ok) {
        const thData = await thRes.value.json();
        setThreads(Array.isArray(thData.threads) ? thData.threads : []);
      }

      if (catStatRes.status === 'fulfilled' && catStatRes.value.ok) {
        const cs = await catStatRes.value.json();
        setCatalogStats({
          categoriesTotal: Number(cs.categoriesTotal || 0),
          subcategoriesTotal: Number(cs.subcategoriesTotal || 0),
          servicesTotal: Number(cs.servicesTotal || 0),
          servicesPublished: Number(cs.servicesPublished || 0),
          applicationsTotal: Number(cs.applicationsTotal || 0),
          recycleBinTotal: Number(cs.recycleBinTotal || 0),
        });
      }
    } catch (e) {
      setAccessError(e instanceof Error ? e.message : 'অ্যাক্সেস যাচাই ব্যর্থ');
    } finally {
      setSyncing(false);
    }
  }, []);

  useEffect(() => {
    document.title = 'প্রাচীন ৩৬০ অমিনিকেয়ার এআই (Super Admin) • আমার বাজার কন্ট্রোল';
    optionalAuthFetch('/api/platform/public-config')
      .then((r) => r.json())
      .then((cfg) => {
        if (cfg?.branding) setBranding(cfg.branding as BrandingConfigDTO);
      })
      .catch(() => {});
    const unsub = onAuthStateChanged(auth, (u) => {
      setFbUser(u);
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!fbUser) return;
    void loadDashboardData();
  }, [fbUser, loadDashboardData]);

  useEffect(() => {
    if (activeTab === 'rentals' && rentSub === 'crm' && fbUser) {
      optionalAuthFetch('/api/platform/admin/crm')
        .then((r) => r.json())
        .then((d) => {
          setCrmUsers(d.users || []);
          setCrmVendors(d.vendors || []);
        })
        .catch(() => {});
    }
  }, [activeTab, rentSub, fbUser]);

  const switchTab = useCallback((tab: MainTabId) => {
    setActiveTab(tab);
    setSidebarOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  // Build real 7-day order trend from live ordersList
  const chartData = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const buckets: Array<{ label: string; orders: number; msgs: number }> = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(today.getDate() - i);
      const dayStart = d.getTime();
      const dayEnd = dayStart + 86400000;
      const orderCount = ordersList.filter((o) => {
        const ts = Date.parse(o.createdAt || '');
        return Number.isFinite(ts) && ts >= dayStart && ts < dayEnd;
      }).length;
      const msgCount = threads.reduce((acc, t) => {
        const ts = Date.parse(t.updated_at || '');
        return Number.isFinite(ts) && ts >= dayStart && ts < dayEnd ? acc + (t.message_count || 1) : acc;
      }, 0);
      buckets.push({
        label: BN_DAYS[d.getDay()],
        orders: orderCount,
        msgs: msgCount,
      });
    }
    return buckets;
  }, [ordersList, threads]);

  const chartMax = useMemo(
    () => Math.max(5, ...chartData.map((d) => Math.max(d.orders, d.msgs))),
    [chartData],
  );

  const pendingOrdersCount = useMemo(
    () => ordersList.filter((o) => o.status.includes('Pending')).length,
    [ordersList],
  );

  const todayOrdersCount = chartData[6]?.orders ?? 0;

  const totalMessagesCount = useMemo(
    () => threads.reduce((sum, t) => sum + (t.message_count || 0), 0),
    [threads],
  );

  const todayDateBn = useMemo(
    () =>
      new Intl.DateTimeFormat('bn-BD', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      }).format(new Date()),
    [],
  );

  const searchMatches = useMemo(() => {
    const q = headerSearch.trim().toLowerCase();
    if (!q) return [];
    const all = NAV_GROUPS.flatMap((g) => g.items);
    return all.filter((item) => item.label.toLowerCase().includes(q) || item.id.includes(q));
  }, [headerSearch]);

  const themeColors = useMemo(() => resolveBrandingColors(branding), [branding]);
  const activeLogoUrl = branding?.logoUrl || branding?.appLogoUrl || '';

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#020617] text-white flex items-center justify-center text-sm">
        নিরাপদ সুপার অ্যাডমিন পোর্টাল লোড হচ্ছে...
      </div>
    );
  }

  if (!fbUser || accessError) {
    return (
      <div className="min-h-screen bg-[#020617] text-white flex items-center justify-center p-6">
        <div className="bg-slate-900 border border-slate-800 rounded-3xl p-8 max-w-md w-full text-center space-y-5 shadow-2xl">
          <div
            className="w-16 h-16 rounded-2xl mx-auto flex items-center justify-center shadow-lg overflow-hidden bg-white/10"
            style={!activeLogoUrl ? { background: `linear-gradient(135deg, ${themeColors.primary}, ${themeColors.secondary})` } : undefined}
          >
            {activeLogoUrl ? (
              <img src={activeLogoUrl} alt="Prachin Logo" className="w-full h-full object-contain bg-white p-1.5" />
            ) : (
              <Crown className="w-7 h-7 text-white" />
            )}
          </div>
          <div className="space-y-1">
            <h1 className="text-xl font-bold">প্রাচীন ৩৬০ • আমার বাজার কন্ট্রোল</h1>
            <p className="text-[11px] font-semibold text-rose-300">অমিনিকেয়ার এআই • Super Admin</p>
            <p className="text-xs text-slate-400">
              পৃথক ও সুরক্ষিত প্রশাসনিক ওয়েব পোর্টাল। প্রাচীন বাজার (কাস্টমার সাইটে) কোনো অ্যাডমিন অ্যাক্সেস নেই।
            </p>
          </div>
          {accessError && (
            <div className="rounded-xl bg-rose-950/60 border border-rose-700 p-3 text-xs text-rose-200">
              {accessError}
            </div>
          )}
          <div className="flex flex-col gap-2">
            {!fbUser ? (
              <button
                type="button"
                onClick={() => void signInWithGoogle()}
                className="w-full py-3 rounded-xl text-white text-sm font-bold transition shadow-md hover:opacity-90"
                style={{ backgroundColor: themeColors.primary }}
              >
                অনুমোদিত Google অ্যাকাউন্টে সাইন ইন
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void logOut()}
                className="w-full py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-sm font-bold transition"
              >
                সাইন আউট করে অন্য অ্যাকাউন্টে প্রবেশ করুন
              </button>
            )}
            <a href="/" className="text-xs text-slate-400 hover:text-white pt-2">
              কাস্টমার অ্যাপে ফিরে যান
            </a>
          </div>
        </div>
      </div>
    );
  }

  const adminInitials = (fbUser.displayName || fbUser.email || 'MS')
    .split(/[\s@.]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('') || 'MS';

  return (
    <div className="min-h-screen bg-[#F4F5F7] text-slate-900 antialiased overflow-x-clip">
      {/* Mobile Sidebar Overlay */}
      {sidebarOpen && (
        <div
          onClick={() => setSidebarOpen(false)}
          className="fixed inset-0 bg-black/60 z-40 lg:hidden backdrop-blur-xs"
        />
      )}

      {/* Fixed Dark Navy Sidebar */}
      <aside
        className={`fixed top-0 left-0 z-50 h-screen w-72 bg-[#08163A] text-slate-200 flex flex-col transform transition-transform duration-300 ease-in-out shadow-2xl ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        {/* Brand Header (Editable Logo from Super Admin Branding) */}
        <div className="px-5 py-5 border-b border-slate-800/80 flex items-center justify-between">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="w-10 h-10 rounded-xl flex items-center justify-center shadow-lg shrink-0 overflow-hidden"
              style={
                activeLogoUrl
                  ? { backgroundColor: '#ffffff' }
                  : { background: `linear-gradient(135deg, ${themeColors.primary}, ${themeColors.secondary})` }
              }
            >
              {activeLogoUrl ? (
                <img src={activeLogoUrl} alt="Prachin Logo" className="w-full h-full object-contain p-1" />
              ) : (
                <Crown className="w-5 h-5 text-white" />
              )}
            </div>
            <div className="leading-tight min-w-0">
              <h1 className="font-bold text-white text-[15px] tracking-tight truncate">প্রাচীন ৩৬০</h1>
              <p className="text-[11px] font-medium truncate" style={{ color: '#FDA4AF' }}>
                অমিনিকেয়ার এআই • Super Admin
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden text-slate-400 hover:text-white p-1.5 rounded-lg hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation Menu (6 Categories, 9 Items) */}
        <nav className="flex-1 overflow-y-auto p360-sidebar-scroll px-3 py-4 space-y-5 text-sm">
          {NAV_GROUPS.map((group) => (
            <div key={group.title}>
              <p className="px-3 mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                {group.title}
              </p>
              <div className="space-y-1">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => switchTab(item.id)}
                      className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl font-medium text-[13px] transition-all text-left ${
                        isActive
                          ? 'text-white shadow-md'
                          : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                      }`}
                      style={isActive ? { backgroundColor: themeColors.primary } : undefined}
                    >
                      <span className="flex items-center gap-3 min-w-0">
                        <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-white' : item.iconClass}`} />
                        <span className="truncate">{item.label}</span>
                      </span>
                      {item.id === 'killswitch' && (
                        <span
                          className={`text-[10px] px-1.5 py-0.5 rounded-md font-bold shrink-0 ${
                            serviceStatus.masterActive
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : 'bg-rose-500/30 text-rose-200'
                          }`}
                        >
                          {serviceStatus.masterActive ? 'ON' : 'OFF'}
                        </span>
                      )}
                      {item.id === 'ai' && threads.length > 0 && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-rose-500 text-white font-bold shrink-0">
                          {threads.length}
                        </span>
                      )}
                      {item.id === 'orders' && pendingOrdersCount > 0 && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-amber-500 text-[#020617] font-bold shrink-0">
                          {pendingOrdersCount}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        {/* Bottom Store Link + Sign Out + AI Router Status Pill */}
        <div className="p-4 border-t border-slate-800/80 space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <a
              href="/"
              className="text-center py-2 px-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-[11px] font-semibold text-slate-300 transition border border-slate-800"
            >
              কাস্টমার সাইট
            </a>
            <button
              type="button"
              onClick={() => void logOut()}
              className="py-2 px-2 rounded-xl bg-slate-800 hover:bg-rose-900 text-[11px] font-semibold text-white flex items-center justify-center gap-1 transition"
            >
              <LogOut className="w-3 h-3" /> সাইন আউট
            </button>
          </div>
          <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-3 flex items-center gap-3">
            <div className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse shrink-0" />
            <div className="text-[11px] leading-snug min-w-0">
              <p className="text-slate-200 font-semibold">এআই রাউটার: সক্রিয়</p>
              <p className="text-slate-400 font-mono truncate">gemini-helium → 3.5-flash-lite</p>
            </div>
          </div>
        </div>
      </aside>

      {/* Main Content Wrapper */}
      <div className="lg:ml-72 min-h-screen flex flex-col min-w-0">
        {/* Top Sticky White Header */}
        <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200/80 shadow-xs">
          <div className="px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
            {/* Left: Hamburger + Breadcrumb */}
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                className="lg:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100 shrink-0"
                aria-label="মেনু খুলুন"
              >
                <Menu className="w-5 h-5" />
              </button>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-xs text-slate-500">
                  <span className="truncate">প্রাচীন ৩৬০</span>
                  <ChevronRight className="w-3 h-3 shrink-0" />
                  <span className="text-[#8E1B31] font-semibold truncate">{TAB_TITLES[activeTab]}</span>
                </div>
                <div className="mt-1 inline-flex flex-wrap items-center gap-1.5 text-[11px] font-medium bg-slate-100 border border-slate-200 px-2.5 py-0.5 rounded-full max-w-full">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
                  <span className="text-slate-800 font-semibold">Super Admin: আমার বাজার কন্ট্রোল</span>
                  <Link2 className="w-3 h-3 text-[#8E1B31] shrink-0" />
                  <span className="text-slate-600">Customer: প্রাচীন বাজার</span>
                </div>
              </div>
            </div>

            {/* Right: Search, Bell, Profile */}
            <div className="flex items-center gap-2 sm:gap-4 shrink-0">
              <div className="hidden md:block relative">
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={headerSearch}
                  onChange={(e) => setHeaderSearch(e.target.value)}
                  placeholder="সার্চ করুন (অর্ডার, ক্লায়েন্ট, আইকন)..."
                  className="pl-8 pr-4 py-1.5 text-xs bg-slate-100 border border-slate-200 rounded-xl w-56 focus:outline-none focus:ring-2 focus:ring-[#8E1B31]/30 focus:bg-white transition-all"
                />
                {searchMatches.length > 0 && (
                  <div className="absolute right-0 mt-1 w-64 bg-white border border-slate-200 rounded-xl shadow-lg py-1.5 z-40">
                    {searchMatches.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => {
                          switchTab(m.id);
                          setHeaderSearch('');
                        }}
                        className="w-full px-3 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-100 hover:text-[#8E1B31]"
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() =>
                  showToast(
                    `পেন্ডিং অর্ডার: ${pendingOrdersCount}টি • পেন্ডিং উত্তোলন: ${overview?.pendingWithdrawalsCount ?? 0}টি • এআই থ্রেড: ${threads.length}টি`,
                    'info',
                  )
                }
                className="relative p-2 rounded-xl text-slate-600 hover:bg-slate-100 transition-colors"
                title="লাইভ নোটিফিকেশন"
              >
                <Bell className="w-5 h-5" />
                {(pendingOrdersCount > 0 || (overview?.pendingWithdrawalsCount ?? 0) > 0) && (
                  <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#8E1B31] ring-2 ring-white" />
                )}
              </button>

              <div className="flex items-center gap-2.5 pl-2 border-l border-slate-200">
                <div className="w-9 h-9 rounded-xl bg-[#020617] text-white flex items-center justify-center font-bold text-xs shadow-sm shrink-0">
                  {adminInitials}
                </div>
                <div className="hidden sm:block leading-tight">
                  <p className="text-xs font-bold text-slate-800">সুপার অ্যাডমিন</p>
                  <p className="text-[11px] text-slate-500">{fbUser.email}</p>
                </div>
              </div>
            </div>
          </div>
        </header>

        {/* Main Content Area */}
        <main className="flex-1 p-4 sm:p-6 space-y-6 max-w-[1440px] w-full mx-auto min-w-0">
          {/* ==================== TAB 1: OVERVIEW ==================== */}
          {activeTab === 'overview' && (
            <section className="space-y-6 p360-admin-fade">
              {/* Welcome Banner */}
              <div
                className="rounded-2xl p-5 sm:p-6 text-white shadow-lg flex flex-col md:flex-row md:items-center justify-between gap-4"
                style={{
                  background: `linear-gradient(110deg, #020617 0%, ${themeColors.secondary} 62%, ${themeColors.primary} 100%)`,
                }}
              >
                <div>
                  <span className="inline-block text-[11px] font-semibold bg-white/15 px-2.5 py-0.5 rounded-full mb-2">
                    লাইভ কমান্ড সেন্টার • {todayDateBn}
                  </span>
                  <h2 className="text-xl sm:text-2xl font-bold">স্বাগতম, প্রাচীন ৩৬০ অমিনিকেয়ার এআই</h2>
                  <p className="text-xs sm:text-sm text-slate-200 mt-1">
                    সকল কাস্টমার অ্যাপ সার্ভিস, লোগো, থিম কালার, অটো চ্যাটবট, কুরিয়ার এবং রেন্টাল সিস্টেম এখান থেকে নিয়ন্ত্রণ করুন।
                  </p>
                </div>
                <div className="flex flex-wrap gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setSecSub('branding');
                      switchTab('security');
                    }}
                    className="px-4 py-2 rounded-xl bg-white text-[#020617] text-xs font-bold hover:bg-slate-100 transition shadow-sm flex items-center gap-2"
                  >
                    <Palette className="w-3.5 h-3.5" style={{ color: themeColors.primary }} /> লোগো ও কালার
                  </button>
                  <button
                    type="button"
                    onClick={() => switchTab('killswitch')}
                    className="px-4 py-2 rounded-xl bg-white/15 border border-white/25 text-white text-xs font-bold hover:bg-white/25 transition shadow-sm flex items-center gap-2"
                  >
                    <Power className="w-3.5 h-3.5" /> কিল সুইচ
                  </button>
                  <button
                    type="button"
                    onClick={() => switchTab('ai')}
                    className="px-4 py-2 rounded-xl text-white text-xs font-bold hover:opacity-90 transition shadow-sm flex items-center gap-2"
                    style={{ backgroundColor: themeColors.accent }}
                  >
                    <Sparkles className="w-3.5 h-3.5" /> এআই ইনবক্স ও পোস্ট
                  </button>
                </div>
              </div>

              {/* 4 Real KPI Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-100 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-slate-500">মোট অর্ডার ও বিক্রি</p>
                    <h3 className="text-2xl font-extrabold text-slate-900 mt-1 tabular-nums">
                      {overview?.ordersTotal ?? ordersList.length}টি
                    </h3>
                    <p className="text-[11px] text-emerald-600 font-semibold mt-1 truncate">
                      ৳{(overview?.ordersRevenue ?? 0).toLocaleString('en-US')} • আজ {todayOrdersCount}টি
                    </p>
                  </div>
                  <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                    <ShoppingBag className="w-6 h-6" />
                  </div>
                </div>

                <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-100 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-slate-500">লাইভ চ্যাটবট থ্রেড</p>
                    <h3 className="text-2xl font-extrabold text-slate-900 mt-1 tabular-nums">
                      {threads.length}টি
                    </h3>
                    <p className="text-[11px] text-sky-600 font-semibold mt-1 truncate">
                      মোট {totalMessagesCount}টি মেসেজ সংরক্ষিত
                    </p>
                  </div>
                  <div className="w-12 h-12 rounded-2xl bg-sky-50 text-sky-600 flex items-center justify-center shrink-0">
                    <MessageSquare className="w-6 h-6" />
                  </div>
                </div>

                <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-100 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-slate-500">ইউজার ও ভেন্ডর</p>
                    <h3 className="text-2xl font-extrabold text-slate-900 mt-1 tabular-nums">
                      {overview?.usersTotal ?? 0} জন
                    </h3>
                    <p className="text-[11px] text-purple-600 font-semibold mt-1 truncate">
                      {overview?.vendorsTotal ?? 0} ভেন্ডর • {overview?.pendingWithdrawalsCount ?? 0} পেআউট পেন্ডিং
                    </p>
                  </div>
                  <div className="w-12 h-12 rounded-2xl bg-purple-50 text-purple-600 flex items-center justify-center shrink-0">
                    <Users className="w-6 h-6" />
                  </div>
                </div>

                <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-100 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-slate-500">এআই রাউটার স্ট্যাটাস</p>
                    <h3 className="text-lg font-extrabold text-emerald-600 mt-1">
                      {serviceStatus.chatbotActive ? 'Router Active' : 'Chatbot Paused'}
                    </h3>
                    <p className="text-[11px] text-slate-500 font-mono mt-1 truncate">
                      gemini-helium (Primary)
                    </p>
                  </div>
                  <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                    <Cpu className="w-6 h-6" />
                  </div>
                </div>
              </div>

              {/* Mini Chart & Quick Action Panel */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                <div className="lg:col-span-2 bg-white rounded-2xl p-5 shadow-sm border border-slate-100">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-5">
                    <div>
                      <h3 className="font-bold text-slate-800">দৈনিক অর্ডার ও চ্যাটবট মেসেজ ট্রেন্ড</h3>
                      <p className="text-xs text-slate-500">গত ৭ দিনের রিয়েল ডাটাবেস পরিসংখ্যান</p>
                    </div>
                    <div className="flex items-center gap-4 text-xs">
                      <span className="flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-sm bg-[#8E1B31]" /> অর্ডার ({ordersList.length})
                      </span>
                      <span className="flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-sm bg-sky-500" /> চ্যাটবট ({totalMessagesCount})
                      </span>
                    </div>
                  </div>
                  <div className="h-52 flex items-end justify-between gap-2 sm:gap-4 pt-4 px-2 border-b border-slate-200">
                    {chartData.map((d, idx) => (
                      <div key={`${d.label}-${idx}`} className="flex-1 flex items-end justify-center gap-1 h-full">
                        <div
                          className="w-3 sm:w-5 bg-[#8E1B31] rounded-t-md transition-all hover:opacity-80"
                          style={{ height: `${Math.max(4, (d.orders / chartMax) * 100)}%` }}
                          title={`${d.label} — অর্ডার: ${d.orders}`}
                        />
                        <div
                          className="w-3 sm:w-5 bg-sky-500 rounded-t-md transition-all hover:opacity-80"
                          style={{ height: `${Math.max(4, (d.msgs / chartMax) * 100)}%` }}
                          title={`${d.label} — মেসেজ: ${d.msgs}`}
                        />
                      </div>
                    ))}
                  </div>
                  <div className="flex justify-between px-2 pt-2 text-[11px] text-slate-500 font-medium">
                    {chartData.map((d, idx) => (
                      <span key={`${d.label}-lbl-${idx}`} className="flex-1 text-center">
                        {d.label}
                      </span>
                    ))}
                  </div>

                  {/* Secondary real platform snapshot strip */}
                  <div className="mt-5 pt-4 border-t border-slate-100 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                    <div className="rounded-xl bg-slate-50 p-2.5">
                      <p className="text-[11px] text-slate-500">পণ্য (Published)</p>
                      <p className="font-bold text-slate-900 mt-0.5 tabular-nums">
                        {overview?.productsPublished ?? 0} / {overview?.productsTotal ?? 0}
                      </p>
                    </div>
                    <div className="rounded-xl bg-slate-50 p-2.5">
                      <p className="text-[11px] text-slate-500">স্বাস্থ্য লাইব্রেরি</p>
                      <p className="font-bold text-slate-900 mt-0.5 tabular-nums">
                        {overview?.healthConditionsTotal ?? 200} টি
                      </p>
                    </div>
                    <div className="rounded-xl bg-slate-50 p-2.5">
                      <p className="text-[11px] text-slate-500">ডাক্তার ডিরেক্টরি</p>
                      <p className="font-bold text-slate-900 mt-0.5 tabular-nums">
                        {overview?.doctorsTotal ?? 0} জন
                      </p>
                    </div>
                    <div className="rounded-xl bg-slate-50 p-2.5">
                      <p className="text-[11px] text-slate-500">ফিচার ফ্ল্যাগ চালু</p>
                      <p className="font-bold text-slate-900 mt-0.5 tabular-nums">
                        {overview?.featuresEnabled ?? 0} / {overview?.featuresTotal ?? 0}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Quick Action Panel */}
                <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-100 flex flex-col">
                  <h3 className="font-bold text-slate-800 mb-1">কুইক অ্যাকশন প্যানেল</h3>
                  <p className="text-xs text-slate-500 mb-4">এক ক্লিকে জরুরি কমান্ড পরিচালনা করুন</p>
                  <div className="space-y-2.5 flex-1">
                    <button
                      type="button"
                      onClick={() => switchTab('killswitch')}
                      className="w-full flex items-center justify-between p-3 rounded-xl border border-slate-200 hover:border-[#8E1B31]/40 hover:bg-rose-50/40 transition text-left"
                    >
                      <span className="flex items-center gap-3 text-sm font-semibold text-slate-800">
                        <span className="w-8 h-8 rounded-lg bg-rose-100 text-[#8E1B31] flex items-center justify-center shrink-0">
                          <Power className="w-4 h-4" />
                        </span>
                        মাস্টার কিল সুইচ
                      </span>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
                          serviceStatus.masterActive
                            ? 'bg-emerald-100 text-emerald-700'
                            : 'bg-rose-100 text-rose-700'
                        }`}
                      >
                        {serviceStatus.masterActive ? 'সক্রিয়' : 'কিল সুইচ'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setAiSub('inbox_post');
                        switchTab('ai');
                      }}
                      className="w-full flex items-center justify-between p-3 rounded-xl border border-slate-200 hover:border-sky-300 hover:bg-sky-50/40 transition text-left"
                    >
                      <span className="flex items-center gap-3 text-sm font-semibold text-slate-800">
                        <span className="w-8 h-8 rounded-lg bg-sky-100 text-sky-600 flex items-center justify-center shrink-0">
                          <MessageCircle className="w-4 h-4" />
                        </span>
                        হোয়াটসঅ্যাপ এআই কমান্ড
                      </span>
                      <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    </button>

                    <button
                      type="button"
                      onClick={() => switchTab('orders')}
                      className="w-full flex items-center justify-between p-3 rounded-xl border border-slate-200 hover:border-amber-300 hover:bg-amber-50/40 transition text-left"
                    >
                      <span className="flex items-center gap-3 text-sm font-semibold text-slate-800">
                        <span className="w-8 h-8 rounded-lg bg-amber-100 text-amber-600 flex items-center justify-center shrink-0">
                          <Truck className="w-4 h-4" />
                        </span>
                        কুরিয়ার পার্সেল বুকিং
                      </span>
                      <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    </button>

                    <button
                      type="button"
                      disabled={syncing}
                      onClick={() =>
                        void loadDashboardData().then(() =>
                          showToast('ড্যাশবোর্ড, অর্ডার ও সার্ভিস স্ট্যাটাস সফলভাবে সিঙ্ক হয়েছে।', 'success'),
                        )
                      }
                      className="w-full flex items-center justify-between p-3 rounded-xl border border-slate-200 hover:border-emerald-300 hover:bg-emerald-50/40 transition text-left disabled:opacity-60"
                    >
                      <span className="flex items-center gap-3 text-sm font-semibold text-slate-800">
                        <span className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-600 flex items-center justify-center shrink-0">
                          <RefreshCw className={`w-4 h-4 ${syncing ? 'animate-spin' : ''}`} />
                        </span>
                        ডোমেইন ও লেজার সিঙ্ক
                      </span>
                      <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    </button>
                  </div>
                </div>
              </div>

              {/* Live Master Catalog Summary Strip (Categories, Services, Applications, Recycle Bin) */}
              <div className="bg-white border border-slate-200 rounded-xl grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
                <button
                  type="button"
                  onClick={() => switchTab('categories')}
                  className="p-4 text-left hover:bg-slate-50 transition-colors"
                >
                  <p className="text-xs text-slate-500">মাস্টার ক্যাটাগরি</p>
                  <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
                    {catalogStats.categoriesTotal}
                  </p>
                  <p className="text-[11px] text-[#1668E3] font-medium mt-0.5 tabular-nums">
                    {catalogStats.subcategoriesTotal} সাবক্যাটাগরি →
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setServiceFilterCatId(0);
                    setServiceFilterSubId(0);
                    switchTab('services');
                  }}
                  className="p-4 text-left hover:bg-slate-50 transition-colors"
                >
                  <p className="text-xs text-slate-500">সার্ভিস (প্রকাশিত / মোট)</p>
                  <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
                    {catalogStats.servicesPublished} / {catalogStats.servicesTotal}
                  </p>
                  <p className="text-[11px] text-[#1668E3] font-medium mt-0.5">
                    মিডিয়া ও AI সিঙ্ক পরিচালনা →
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => switchTab('applications')}
                  className="p-4 text-left hover:bg-slate-50 transition-colors"
                >
                  <p className="text-xs text-slate-500">সার্ভিস আবেদন</p>
                  <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
                    {catalogStats.applicationsTotal}
                  </p>
                  <p className="text-[11px] text-[#1668E3] font-medium mt-0.5">
                    ট্র্যাকিং ও অনুমোদন →
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => switchTab('recycle_bin')}
                  className="p-4 text-left hover:bg-slate-50 transition-colors"
                >
                  <p className="text-xs text-slate-500">রিসাইকেল বিন (৩০ দিন)</p>
                  <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
                    {catalogStats.recycleBinTotal}
                  </p>
                  <p className="text-[11px] text-rose-600 font-medium mt-0.5">
                    পুনরুদ্ধার বা স্থায়ী মোছা →
                  </p>
                </button>
              </div>
            </section>
          )}

          {/* ==================== MASTER CATALOG: CATEGORIES ==================== */}
          {activeTab === 'categories' && (
            <section className="p360-admin-fade">
              <MasterCategoryPanel
                onToast={showToast}
                onCategoriesChanged={() => void loadDashboardData()}
                onOpenServicesForCategory={(catId, subId) => {
                  setServiceFilterCatId(catId);
                  setServiceFilterSubId(subId || 0);
                  switchTab('services');
                }}
              />
            </section>
          )}

          {/* ==================== MASTER CATALOG: SERVICES & MEDIA ==================== */}
          {activeTab === 'services' && (
            <section className="p360-admin-fade">
              <MasterServicePanel
                onToast={showToast}
                initialCategoryId={serviceFilterCatId}
                initialSubcategoryId={serviceFilterSubId}
                onServicesChanged={() => void loadDashboardData()}
              />
            </section>
          )}

          {/* ==================== MASTER CATALOG: SERVICE APPLICATIONS ==================== */}
          {activeTab === 'applications' && (
            <section className="p360-admin-fade">
              <ServiceApplicationsPanel onToast={showToast} />
            </section>
          )}

          {/* ==================== TAB 2: MASTER KILL SWITCH & 3D ICON MANAGER ==================== */}
          {activeTab === 'killswitch' && (
            <SuperAdminKillSwitchPanel
              onToast={showToast}
              onStatusChange={handleStatusChange}
              onOpenMedia={() => {
                setInvSub('media');
                switchTab('inventory');
              }}
            />
          )}

          {/* ==================== TAB 3: AI ASSISTANT & AUTO CHATBOT ==================== */}
          {activeTab === 'ai' && (
            <section className="space-y-6 p360-admin-fade">
              {/* AI Router Priority Card */}
              <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200/80 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                    <Route className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-bold text-slate-900 text-sm">
                      এআই রাউটার (AI Router) — ফ্রি ও ফলব্যাক প্রায়োরিটি
                    </h3>
                    <p className="text-xs text-slate-500">
                      প্রাইমারি মডেলের কোটা শেষ হলে স্বয়ংক্রিয়ভাবে ফলব্যাক মডেলে সুইচ হবে।
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                  <span className="px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 font-bold flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-emerald-500" /> 1. gemini-helium (Active)
                  </span>
                  <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
                  <span className="px-3 py-1.5 rounded-xl bg-slate-100 border border-slate-200 text-slate-700 font-semibold">
                    2. gemini-3.5-flash-lite (Fallback)
                  </span>
                </div>
              </div>

              {/* Sub-view switcher */}
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setAiSub('inbox_post')}
                  className={`px-4 py-2 rounded-xl text-xs font-bold transition ${
                    aiSub === 'inbox_post'
                      ? 'bg-[#8E1B31] text-white shadow-sm'
                      : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  ইউনিফাইড ইনবক্স ও পোস্ট জেনারেটর
                </button>
                <button
                  type="button"
                  onClick={() => setAiSub('unified_control')}
                  className={`px-4 py-2 rounded-xl text-xs font-bold transition ${
                    aiSub === 'unified_control'
                      ? 'bg-[#8E1B31] text-white shadow-sm'
                      : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  সম্পূর্ণ এআই কন্ট্রোল, Key Vault ও KB
                </button>
              </div>

              {aiSub === 'inbox_post' ? (
                <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
                  {/* Live Unified AI Inbox (7 cols) */}
                  <div className="xl:col-span-7 bg-white rounded-2xl shadow-sm border border-slate-200/80 flex flex-col overflow-hidden">
                    <div className="p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2 bg-slate-50/50">
                      <div>
                        <h3 className="font-bold text-slate-900">ইউনিফাইড এআই ইনবক্স (লাইভ ডাটা)</h3>
                        <p className="text-[11px] text-slate-500">Website Live Chat • WhatsApp • Messenger Threads</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setAiSub('unified_control')}
                        className="text-[11px] font-bold bg-emerald-100 text-emerald-700 px-2.5 py-1 rounded-full hover:bg-emerald-200 transition"
                      >
                        পূর্ণ ইনবক্সে রিপ্লাই দিন →
                      </button>
                    </div>
                    <div className="p-4 space-y-3 max-h-[460px] overflow-y-auto">
                      {threads.length === 0 ? (
                        <div className="py-12 text-center border border-dashed border-slate-200 rounded-2xl bg-slate-50/60">
                          <MessageSquare className="w-7 h-7 text-slate-300 mx-auto mb-2" />
                          <p className="text-xs font-semibold text-slate-600">এখনো কোনো লাইভ কনভারসেশন নেই</p>
                          <p className="text-[11px] text-slate-400 mt-1">
                            কাস্টমার চ্যাটবটে মেসেজ পাঠালে সেগুলো এখানে রিয়েল-টাইমে দেখা যাবে।
                          </p>
                        </div>
                      ) : (
                        threads.map((t) => (
                          <button
                            key={t.conversation_id}
                            type="button"
                            onClick={() => setAiSub('unified_control')}
                            className="w-full text-left border border-slate-100 hover:border-[#8E1B31]/30 rounded-2xl p-3.5 bg-slate-50/50 hover:bg-rose-50/20 transition"
                          >
                            <div className="flex items-center justify-between gap-2 mb-1.5">
                              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#020617]">
                                <Bot className="w-3.5 h-3.5 text-[#8E1B31]" />
                                {t.customer_label || 'কাস্টমার'}
                              </span>
                              <span className="text-[10px] text-slate-400 font-mono">
                                {t.message_count} মেসেজ
                              </span>
                            </div>
                            <p className="text-xs text-slate-700 bg-white p-2.5 rounded-xl border border-slate-100 line-clamp-2">
                              {t.last_message}
                            </p>
                            <div className="mt-2 flex items-center justify-between text-[10px]">
                              <span className="font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full">
                                {t.style_tag}
                              </span>
                              <span className="text-slate-400">
                                {new Date(t.updated_at).toLocaleString('bn-BD')}
                              </span>
                            </div>
                          </button>
                        ))
                      )}
                    </div>
                  </div>

                  {/* WhatsApp AI Command Box (5 cols) */}
                  <div className="xl:col-span-5">
                    <SuperAdminAiPostBox onToast={showToast} />
                  </div>
                </div>
              ) : (
                <UnifiedPrachinAdminPanel />
              )}
            </section>
          )}

          {/* ==================== TAB 4: ORDERS & COURIER ==================== */}
          {activeTab === 'orders' && (
            <section className="p360-admin-fade">
              <OrdersCourierPanel />
            </section>
          )}

          {/* ==================== TAB 5: INVENTORY & LANDING PAGE ==================== */}
          {activeTab === 'inventory' && (
            <section className="space-y-4 p360-admin-fade">
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    ['inventory', 'পণ্য ও ইনভেন্টরি'],
                    ['media', 'মিডিয়া লাইব্রেরি'],
                    ['landing_pages', 'ল্যান্ডিং পেজ বিল্ডার'],
                    ['sliders', 'স্লাইডার ও টিকার'],
                  ] as Array<[InventorySubTab, string]>
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setInvSub(id)}
                    className={`px-4 py-2 rounded-xl text-xs font-bold transition ${
                      invSub === id
                        ? 'bg-[#8E1B31] text-white shadow-sm'
                        : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {invSub === 'inventory' && <InventoryMediaPanel mode="inventory" />}
              {invSub === 'media' && <InventoryMediaPanel mode="media" />}
              {invSub === 'landing_pages' && <LandingPageBuilderPanel />}
              {invSub === 'sliders' && <ContentHealthPanel mode="sliders" />}
            </section>
          )}

          {/* ==================== TAB 6: FINANCE & LEDGER ==================== */}
          {activeTab === 'finance' && (
            <section className="space-y-4 p360-admin-fade">
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    ['ledgers', '৬টি ইমিউটেবল লেজার'],
                    ['wallet', 'ডিজিটাল ওয়ালেট সমন্বয়'],
                    ['referrals', 'রেফারেল ও কমিশন'],
                    ['withdrawals', 'উত্তোলন ও পেআউট'],
                  ] as Array<[FinanceSubTab, string]>
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setFinSub(id)}
                    className={`px-4 py-2 rounded-xl text-xs font-bold transition ${
                      finSub === id
                        ? 'bg-[#8E1B31] text-white shadow-sm'
                        : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <FinanceLedgerPanel mode={finSub} />
            </section>
          )}

          {/* ==================== TAB 7: RENTALS / MULTI-TENANT ==================== */}
          {activeTab === 'rentals' && (
            <section className="space-y-4 p360-admin-fade">
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    ['saas', 'মাল্টি-টেন্যান্ট SaaS হাব'],
                    ['crm', 'কাস্টমার ও ভেন্ডর CRM'],
                    ['unified', 'টেন্যান্ট ও আর্কাইভ কন্ট্রোল'],
                  ] as Array<[RentalsSubTab, string]>
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setRentSub(id)}
                    className={`px-4 py-2 rounded-xl text-xs font-bold transition ${
                      rentSub === id
                        ? 'bg-[#8E1B31] text-white shadow-sm'
                        : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {rentSub === 'saas' && (
                <SaasHub guestId="admin" isSignedIn={Boolean(fbUser)} onRequireSignIn={() => signInWithGoogle()} />
              )}
              {rentSub === 'crm' && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                  <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto shadow-sm">
                    <div className="p-4 border-b border-slate-100 text-xs font-bold text-slate-800">
                      কাস্টমার ও অ্যাকাউন্ট ({crmUsers.length})
                    </div>
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                        <tr>
                          <th className="p-3">নাম</th>
                          <th className="p-3">রোল</th>
                          <th className="p-3 text-right">ওয়ালেট</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {crmUsers.length === 0 ? (
                          <tr>
                            <td colSpan={3} className="p-6 text-center text-slate-400">
                              কোনো ইউজার ডাটা পাওয়া যায়নি
                            </td>
                          </tr>
                        ) : (
                          crmUsers.map((u) => (
                            <tr key={u.uid} className="hover:bg-slate-50/70">
                              <td className="p-3">
                                <div className="font-bold text-slate-800">{u.displayName}</div>
                                <div className="text-[10px] text-slate-400">{u.email}</div>
                              </td>
                              <td className="p-3">{u.role}</td>
                              <td className="p-3 text-right font-mono font-bold">৳{u.walletBalance}</td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                  <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto shadow-sm">
                    <div className="p-4 border-b border-slate-100 text-xs font-bold text-slate-800">
                      ভেন্ডর ও ডিলার ({crmVendors.length})
                    </div>
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                        <tr>
                          <th className="p-3">দোকান</th>
                          <th className="p-3">ক্যাটাগরি</th>
                          <th className="p-3">ফোন</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {crmVendors.length === 0 ? (
                          <tr>
                            <td colSpan={3} className="p-6 text-center text-slate-400">
                              কোনো ভেন্ডর ডাটা পাওয়া যায়নি
                            </td>
                          </tr>
                        ) : (
                          crmVendors.map((v) => (
                            <tr key={v.id} className="hover:bg-slate-50/70">
                              <td className="p-3 font-bold text-slate-800">{v.shopNameBn}</td>
                              <td className="p-3">{v.category}</td>
                              <td className="p-3 font-mono">{v.phone}</td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
              {rentSub === 'unified' && <UnifiedPrachinAdminPanel />}
            </section>
          )}

          {/* ==================== TAB 8: HEALTH & DOCTOR DIRECTORY ==================== */}
          {activeTab === 'health' && (
            <section className="space-y-4 p360-admin-fade">
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    ['doctors', 'ডাক্তার ডিরেক্টরি (১৮)'],
                    ['health', 'স্বাস্থ্য লাইব্রেরি (২০০)'],
                    ['lifestyle', 'সুস্থ জীবনধারা (১২)'],
                  ] as Array<[HealthSubTab, string]>
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setHlthSub(id)}
                    className={`px-4 py-2 rounded-xl text-xs font-bold transition ${
                      hlthSub === id
                        ? 'bg-[#8E1B31] text-white shadow-sm'
                        : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <ContentHealthPanel mode={hlthSub} />
            </section>
          )}

          {/* ==================== TAB 9: BRANDING & SECURITY ==================== */}
          {activeTab === 'security' && (
            <section className="space-y-5 p360-admin-fade">
              <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200/80 grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="flex items-center justify-between p-4 rounded-xl bg-slate-50 border border-slate-200 gap-3">
                  <div className="min-w-0">
                    <h4 className="font-bold text-sm text-slate-900 flex items-center gap-2">
                      <Shield className="w-4 h-4 text-emerald-600 shrink-0" /> সুপার অ্যাডমিন অ্যাক্সেস
                    </h4>
                    <p className="text-xs text-slate-500 truncate mt-0.5">{fbUser.email}</p>
                  </div>
                  <span className="px-3 py-1 rounded-full bg-emerald-100 text-emerald-700 text-xs font-bold shrink-0">
                    সুরক্ষিত (ON)
                  </span>
                </div>
                <div className="flex items-center justify-between p-4 rounded-xl bg-slate-50 border border-slate-200 gap-3">
                  <div>
                    <h4 className="font-bold text-sm text-slate-900">সক্রিয় থিম কালার</h4>
                    <p className="text-xs text-slate-500 font-mono mt-0.5">
                      {themeColors.primary} • {themeColors.secondary} • {themeColors.accent}
                    </p>
                  </div>
                  <div className="flex gap-2 shrink-0">
                    <span className="w-6 h-6 rounded-full border border-slate-300" style={{ backgroundColor: themeColors.primary }} />
                    <span className="w-6 h-6 rounded-full border border-slate-300" style={{ backgroundColor: themeColors.secondary }} />
                    <span className="w-6 h-6 rounded-full border border-slate-300" style={{ backgroundColor: themeColors.accent }} />
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                {(
                  [
                    ['features', 'ফিচার কন্ট্রোল সেন্টার'],
                    ['branding', 'লোগো, ৮টি কালার ও ব্র্যান্ডিং'],
                    ['security', 'নিরাপত্তা, MFA ও টেস্ট'],
                  ] as Array<[SecuritySubTab, string]>
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setSecSub(id)}
                    className={`px-4 py-2 rounded-xl text-xs font-bold transition ${
                      secSub === id
                        ? 'text-white shadow-sm'
                        : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                    style={secSub === id ? { backgroundColor: themeColors.primary } : undefined}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <ControlBrandingPanel
                mode={secSub}
                onBrandingPublished={(cfg) => {
                  setBranding(cfg);
                  showToast('নতুন লোগো ও থিম কালার সুপার অ্যাডমিন ও কাস্টমার সাইটে আপডেট হয়েছে!', 'success');
                }}
              />
            </section>
          )}

          {/* ==================== 30-DAY RECYCLE BIN ==================== */}
          {activeTab === 'recycle_bin' && (
            <section className="p360-admin-fade">
              <RecycleBinAuditPanel
                mode="recycle_bin"
                onToast={showToast}
                onChanged={() => void loadDashboardData()}
              />
            </section>
          )}

          {/* ==================== SECURITY AUDIT LOGS ==================== */}
          {activeTab === 'audit_logs' && (
            <section className="p360-admin-fade">
              <RecycleBinAuditPanel mode="audit_logs" onToast={showToast} />
            </section>
          )}
        </main>
      </div>

      {/* Toast Notification Container */}
      <div className="fixed bottom-5 right-5 z-50 flex flex-col gap-2 max-w-sm pointer-events-none">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`p360-toast-enter px-4 py-3 rounded-xl shadow-lg text-xs font-semibold flex items-center gap-2.5 text-white ${
              t.type === 'success'
                ? 'bg-emerald-600'
                : t.type === 'error'
                  ? 'bg-rose-600'
                  : 'bg-[#020617]'
            }`}
          >
            {t.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : t.type === 'error' ? (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            ) : (
              <Info className="w-4 h-4 shrink-0" />
            )}
            <span>{t.message}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
