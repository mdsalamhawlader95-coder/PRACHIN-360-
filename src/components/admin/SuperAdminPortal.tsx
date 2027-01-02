import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  AlertTriangle,
  Archive,
  ArrowRight,
  Bell,
  Bot,
  Boxes,
  Building2,
  Check,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  Copy,
  Cpu,
  Crown,
  Download,
  Edit3,
  FolderTree,
  History,
  Info,
  Layers,
  Link2,
  Lock,
  LogOut,
  Menu,
  MessageCircle,
  MessageSquare,
  Palette,
  PieChart,
  Power,
  QrCode,
  RefreshCw,
  RotateCcw,
  Route,
  Search,
  Shield,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Stethoscope,
  Truck,
  Unlock,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  auth,
  clearSuperAdminMfaToken,
  getSuperAdminMfaToken,
  logOut,
  optionalAuthFetch,
  setInMemorySuperAdminMfaToken,
  signInWithGoogle,
} from '../../lib/firebase.ts';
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
import { OrgHierarchyAdminPanel } from './OrgHierarchyAdminPanel.tsx';
import { GlobalContentEditorPanel } from './GlobalContentEditorPanel.tsx';
import { UnitAdminHubPanel } from './UnitAdminHubPanel.tsx';
import { PrachinConnectAdminPanel } from './PrachinConnectAdminPanel.tsx';
import { CompanyStorageArchivePanel } from './CompanyStorageArchivePanel.tsx';
import { CompanyFinancialSecurityPanel } from './CompanyFinancialSecurityPanel.tsx';
import {
  VendorControlCrmPanel,
  type CrmUserRow,
  type CrmVendorEventRow,
  type CrmVendorRow,
} from './VendorControlCrmPanel.tsx';
import { SaasHub } from '../saas/SaasHub.tsx';
import { BalancePermissionModal } from '../BalancePermissionModal.tsx';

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
  | 'content_editor'
  | 'unit_hub'
  | 'recycle_bin'
  | 'audit_logs'
  | 'prachin_connect'
  | 'company_storage'
  | 'company_financial_security';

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
  | 'content_editor'
  | 'security'
  | 'recycle_bin'
  | 'audit_logs'
  | 'prachin_connect'
  | 'company_storage'
  | 'company_financial_security';

type InventorySubTab = 'inventory' | 'media' | 'landing_pages' | 'sliders';
type FinanceSubTab = 'ledgers' | 'points_treasury' | 'wallet' | 'referrals' | 'withdrawals' | 'payroll' | 'point_transfer';
type RentalsSubTab = 'saas' | 'hierarchy' | 'unit_hub' | 'crm' | 'unified';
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
      { id: 'company_financial_security', label: 'আর্থিক নিরাপত্তা ও অ্যান্টি-থেফট', icon: ShieldAlert, iconClass: 'text-rose-400' },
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
      { id: 'content_editor', label: 'ইউনিভার্সাল এডিট মোড ও কন্টেন্ট', icon: Edit3, iconClass: 'text-emerald-400' },
      { id: 'security', label: 'ব্র্যান্ডিং, লোগো ও নিরাপত্তা', icon: ShieldCheck, iconClass: 'text-slate-300' },
      { id: 'recycle_bin', label: 'রিসাইকেল বিন (৩০ দিন)', icon: RotateCcw, iconClass: 'text-rose-300' },
      { id: 'audit_logs', label: 'অডিট লগ', icon: History, iconClass: 'text-slate-400' },
      { id: 'prachin_connect', label: 'Prachin Connect ও রিংটোন', icon: MessageSquare, iconClass: 'text-emerald-400' },
      { id: 'company_storage', label: 'কোম্পানির স্টোরেজ ও আর্কাইভ', icon: Archive, iconClass: 'text-amber-500' },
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
  company_financial_security: 'কোম্পানি আর্থিক নিরাপত্তা ও অ্যান্টি-থেফট কন্ট্রোল',
  rentals: 'উদ্যোক্তা ও সাংগঠনিক ইউনিট',
  health: 'স্বাস্থ্য ও ডাক্তার ডিরেক্টরি',
  content_editor: 'গ্লোবাল এডিট মোড ও ইউনিভার্সাল কন্টেন্ট এডিটর',
  security: 'ব্র্যান্ডিং ও সিকিউরিটি',
  recycle_bin: 'রিসাইকেল বিন (৩০ দিন রিকভারি)',
  audit_logs: 'সিকিউরিটি অডিট লগ',
  prachin_connect: 'Prachin Connect – রিংটোন ও কল কন্ট্রোল',
  company_storage: 'কোম্পানির স্টোরেজ ও প্রজন্মভিত্তিক আর্কাইভ',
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
    case 'unit_hub':
      return { tab: 'rentals', rentSub: 'unit_hub' };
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
    case 'content_editor':
      return { tab: 'content_editor' };
    case 'features':
      return { tab: 'security', secSub: 'features' };
    case 'branding':
      return { tab: 'security', secSub: 'branding' };
    case 'security':
      return { tab: 'security', secSub: 'security' };
    case 'company_storage':
      return { tab: 'company_storage' };
    case 'company_financial_security':
      return { tab: 'company_financial_security' };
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
  const [showCustomerAccountsModal, setShowCustomerAccountsModal] = useState(false);
  const [accessError, setAccessError] = useState('');
  const [mfaStatusLoading, setMfaStatusLoading] = useState(false);
  const [mfaClaimed, setMfaClaimed] = useState(false);
  const [mfaVerified, setMfaVerified] = useState(() => Boolean(getSuperAdminMfaToken()));
  const [mfaError, setMfaError] = useState('');
  const [mfaSubmitting, setMfaSubmitting] = useState(false);
  const [mfaPasscode, setMfaPasscode] = useState('');
  const [mfaConfirmPasscode, setMfaConfirmPasscode] = useState('');
  const [mfaTotpCode, setMfaTotpCode] = useState('');
  const [mfaRecoveryCode, setMfaRecoveryCode] = useState('');
  const [mfaMethodTab, setMfaMethodTab] = useState<'passcode' | 'totp' | 'recovery'>('passcode');
  const [setupTotpSecret, setSetupTotpSecret] = useState('');
  const [setupOtpauthUrl, setSetupOtpauthUrl] = useState('');
  const [setupQrDataUrl, setSetupQrDataUrl] = useState('');
  const [setupRecoveryCodes, setSetupRecoveryCodes] = useState<string[]>([]);
  const [setupBackupConfirmed, setSetupBackupConfirmed] = useState(false);
  const [secretCopied, setSecretCopied] = useState(false);
  const [recoveryCopied, setRecoveryCopied] = useState(false);
  const [recoveryCodesRemaining, setRecoveryCodesRemaining] = useState<number | null>(null);

  const [overview, setOverview] = useState<Record<string, number> | null>(null);
  const [lowStockProducts, setLowStockProducts] = useState<
    Array<{ id: number; name: string; stock: number; category: string }>
  >([]);
  const [categoryBreakdown, setCategoryBreakdown] = useState<
    Array<{ category: string; productCount: number; revenue: number }>
  >([]);
  const [aiCommandInput, setAiCommandInput] = useState('');
  const [branding, setBranding] = useState<BrandingConfigDTO | null>(null);
  const [globalEditMode, setGlobalEditMode] = useState(false);
  const [togglingEditMode, setTogglingEditMode] = useState(false);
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

  const [crmUsers, setCrmUsers] = useState<CrmUserRow[]>([]);
  const [crmVendors, setCrmVendors] = useState<CrmVendorRow[]>([]);
  const [vendorHistory, setVendorHistory] = useState<CrmVendorEventRow[]>([]);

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
      setLowStockProducts(Array.isArray(ovData.lowStockProducts) ? ovData.lowStockProducts : []);
      setCategoryBreakdown(Array.isArray(ovData.categoryBreakdown) ? ovData.categoryBreakdown : []);

      const [ordRes, ctrlRes, thRes, catStatRes, editModeRes] = await Promise.allSettled([
        optionalAuthFetch('/api/orders'),
        optionalAuthFetch('/api/prachin360/services/control'),
        optionalAuthFetch('/api/prachin360/inbox/threads?tenant_id=1'),
        optionalAuthFetch('/api/master-catalog/admin/stats'),
        optionalAuthFetch('/api/platform/admin/edit-mode'),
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

      if (editModeRes.status === 'fulfilled' && editModeRes.value.ok) {
        const em = await editModeRes.value.json();
        setGlobalEditMode(Boolean(em.globalEditMode));
      }
    } catch (e) {
      setAccessError(e instanceof Error ? e.message : 'অ্যাক্সেস যাচাই ব্যর্থ');
    } finally {
      setSyncing(false);
    }
  }, []);

  const checkMfaAndLoad = useCallback(async () => {
    setMfaStatusLoading(true);
    setAccessError('');
    setMfaError('');
    try {
      const res = await optionalAuthFetch('/api/platform/super-admin/mfa/status');
      const data = await res.json().catch(() => ({}));
      if (res.status === 401 || res.status === 403) {
        setAccessError(data?.error || 'শুধুমাত্র অনুমোদিত সুপার অ্যাডমিন প্রবেশ করতে পারবেন।');
        setMfaVerified(false);
        return;
      }
      if (!res.ok) {
        throw new Error(data?.error || 'MFA স্ট্যাটাস যাচাই ব্যর্থ হয়েছে।');
      }
      setMfaClaimed(Boolean(data.claimed));
      setRecoveryCodesRemaining(
        typeof data.recoveryCodesRemaining === 'number' ? data.recoveryCodesRemaining : null,
      );
      if (data.mfaVerified) {
        setMfaVerified(true);
        void loadDashboardData();
      } else {
        setMfaVerified(false);
      }
    } catch (e) {
      setAccessError(e instanceof Error ? e.message : 'অ্যাক্সেস যাচাই ব্যর্থ');
    } finally {
      setMfaStatusLoading(false);
    }
  }, [loadDashboardData]);

  const handleClaimMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    if (mfaSubmitting) return;
    if (mfaPasscode !== mfaConfirmPasscode) {
      setMfaError('দুই ঘরে দেওয়া মাস্টার পাসকোড একই হতে হবে।');
      return;
    }
    setMfaSubmitting(true);
    setMfaError('');
    try {
      const res = await optionalAuthFetch('/api/platform/super-admin/mfa/claim', {
        method: 'POST',
        body: JSON.stringify({ passcode: mfaPasscode }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setMfaError(data?.error || 'মাস্টার পাসকোড সেটআপ করা যায়নি।');
        return;
      }
      setInMemorySuperAdminMfaToken(data.mfaToken || '');
      setSetupTotpSecret(data.totpSecret || '');
      setSetupOtpauthUrl(data.otpauthUrl || '');
      const codes = Array.isArray(data.recoveryCodes) ? (data.recoveryCodes as string[]) : [];
      setSetupRecoveryCodes(codes);
      setSetupBackupConfirmed(false);
      setSecretCopied(false);
      setRecoveryCopied(false);
      setRecoveryCodesRemaining(codes.length);
      setMfaPasscode('');
      setMfaConfirmPasscode('');
      setMfaClaimed(true);
      if (!data.totpSecret && codes.length === 0) {
        setMfaVerified(true);
        void loadDashboardData();
      }
    } catch {
      setMfaError('সার্ভারের সাথে সংযোগ ব্যর্থ হয়েছে।');
    } finally {
      setMfaSubmitting(false);
    }
  };

  const handleVerifyMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    if (mfaSubmitting) return;
    setMfaSubmitting(true);
    setMfaError('');
    try {
      const payload =
        mfaMethodTab === 'totp'
          ? { totpCode: mfaTotpCode }
          : mfaMethodTab === 'recovery'
            ? { recoveryCode: mfaRecoveryCode }
            : { passcode: mfaPasscode };
      const res = await optionalAuthFetch('/api/platform/super-admin/mfa/verify', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setMfaError(data?.error || 'MFA যাচাই ব্যর্থ হয়েছে।');
        return;
      }
      setInMemorySuperAdminMfaToken(data.mfaToken || '');
      setMfaPasscode('');
      setMfaTotpCode('');
      setMfaRecoveryCode('');
      if (typeof data.recoveryCodesRemaining === 'number') {
        setRecoveryCodesRemaining(data.recoveryCodesRemaining);
      }
      setMfaVerified(true);
      void loadDashboardData();
    } catch {
      setMfaError('সার্ভারের সাথে সংযোগ ব্যর্থ হয়েছে।');
    } finally {
      setMfaSubmitting(false);
    }
  };

  const handleCopySecret = async () => {
    if (!setupTotpSecret) return;
    try {
      await navigator.clipboard.writeText(setupTotpSecret);
      setSecretCopied(true);
      window.setTimeout(() => setSecretCopied(false), 2200);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleCopyRecoveryCodes = async () => {
    if (setupRecoveryCodes.length === 0) return;
    try {
      await navigator.clipboard.writeText(setupRecoveryCodes.join('\n'));
      setRecoveryCopied(true);
      window.setTimeout(() => setRecoveryCopied(false), 2200);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleDownloadRecoveryCodes = () => {
    if (setupRecoveryCodes.length === 0) return;
    const lines = [
      'PRACHIN CARE LTD / PRACHIN 360 - SUPER ADMIN RECOVERY CODES',
      `Account: ${fbUser?.email || 'Super Admin'}`,
      `Generated At: ${new Date().toISOString()}`,
      '',
      'WARNING: Keep this file strictly OFFLINE and PRIVATE.',
      'Never share these codes in WhatsApp, email, or AI chat.',
      'Each recovery code is SINGLE-USE only.',
      '',
      ...setupRecoveryCodes.map((code, idx) => `${idx + 1}. ${code}`),
      '',
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'prachin360-super-admin-recovery-codes.txt';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  useEffect(() => {
    if (!setupOtpauthUrl) {
      setSetupQrDataUrl('');
      return;
    }
    let cancelled = false;
    QRCode.toDataURL(setupOtpauthUrl, { width: 200, margin: 1 })
      .then((url) => {
        if (!cancelled) setSetupQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setSetupQrDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [setupOtpauthUrl]);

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
      if (!u) {
        clearSuperAdminMfaToken();
        setMfaVerified(false);
        setSetupTotpSecret('');
        setSetupOtpauthUrl('');
        setSetupQrDataUrl('');
        setSetupRecoveryCodes([]);
        setSetupBackupConfirmed(false);
        setMfaPasscode('');
        setMfaConfirmPasscode('');
        setMfaTotpCode('');
        setMfaRecoveryCode('');
      }
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!fbUser) return;
    void checkMfaAndLoad();
  }, [fbUser, checkMfaAndLoad]);

  const loadVendorCrmData = useCallback(() => {
    if (!fbUser || !mfaVerified) return;
    optionalAuthFetch('/api/platform/admin/crm')
      .then((r) => r.json())
      .then((d) => {
        setCrmUsers(d.users || []);
        setCrmVendors(d.vendors || []);
      })
      .catch(() => {});
    optionalAuthFetch('/api/platform/admin/vendors/history')
      .then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d.events)) setVendorHistory(d.events);
      })
      .catch(() => {});
  }, [fbUser]);

  useEffect(() => {
    if (activeTab === 'rentals' && rentSub === 'crm' && fbUser) {
      loadVendorCrmData();
    }
  }, [activeTab, rentSub, fbUser, loadVendorCrmData]);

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
  const activeLogoUrl =
    branding?.logoUrl ||
    branding?.appLogoUrl ||
    '/assets/aistudio/WhatsApp_Image_2026-11-11_at_9.57.31_AM_a605ca95.jpeg';

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] text-slate-800 flex items-center justify-center text-sm font-medium">
        নিরাপদ সুপার অ্যাডমিন পোর্টাল লোড হচ্ছে...
      </div>
    );
  }

  if (!fbUser || accessError) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] text-slate-900 flex items-center justify-center p-6">
        <div className="bg-white border border-slate-200 rounded-3xl p-8 max-w-md w-full text-center space-y-5 shadow-xl">
          <div className="w-20 h-20 rounded-2xl mx-auto flex items-center justify-center shadow-sm overflow-hidden bg-slate-50 border border-slate-200 p-1">
            {activeLogoUrl ? (
              <img src={activeLogoUrl} alt="Prachin Logo" className="w-full h-full object-contain rounded-xl" />
            ) : (
              <Crown className="w-8 h-8" style={{ color: themeColors.primary }} />
            )}
          </div>
          <div className="space-y-1">
            <h1 className="text-xl font-bold text-slate-900">প্রাচীন ৩৬০ • আমার বাজার কন্ট্রোল</h1>
            <p className="text-[11px] font-bold" style={{ color: themeColors.primary }}>
              অমিনিকেয়ার এআই • Super Admin
            </p>
            <p className="text-xs text-slate-600">
              পৃথক ও সুরক্ষিত প্রশাসনিক ওয়েব পোর্টাল। হোয়াটসঅ্যাপ ও কাস্টমার অ্যাপে কোনো অ্যাডমিন অ্যাক্সেস নেই।
            </p>
          </div>
          {accessError && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-800 font-medium">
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
                className="w-full py-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-sm font-bold transition"
              >
                সাইন আউট করে অন্য অ্যাকাউন্টে প্রবেশ করুন
              </button>
            )}
            <a href="/" className="text-xs text-slate-500 hover:text-slate-900 pt-2 font-medium">
              কাস্টমার অ্যাপে ফিরে যান
            </a>
          </div>
        </div>
      </div>
    );
  }

  if (mfaStatusLoading || !mfaVerified || setupTotpSecret || setupRecoveryCodes.length > 0) {
    const isSetupCompletion = Boolean(setupTotpSecret || setupRecoveryCodes.length > 0);
    return (
      <div className="min-h-screen bg-[#F8FAFC] text-slate-900 flex items-center justify-center p-4 sm:p-6">
        <div
          className={`bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 w-full space-y-5 shadow-xl ${
            isSetupCompletion ? 'max-w-lg' : 'max-w-md'
          }`}
        >
          <div className="text-center space-y-2">
            <div className="w-16 h-16 rounded-2xl mx-auto flex items-center justify-center bg-amber-50 border border-amber-200 text-amber-800">
              {isSetupCompletion ? <QrCode className="w-8 h-8" /> : <ShieldCheck className="w-8 h-8" />}
            </div>
            <h1 className="text-lg font-extrabold text-slate-900">
              {isSetupCompletion
                ? 'অথেনটিকেটর (TOTP) ও Recovery Code সংরক্ষণ করুন'
                : !mfaClaimed
                  ? 'প্রথমবার সুপার অ্যাডমিন MFA সেটআপ'
                  : 'সুপার অ্যাডমিন ২য় ধাপ (MFA) যাচাই'}
            </h1>
            <p className="text-xs text-slate-600 leading-relaxed">
              {isSetupCompletion
                ? 'QR কোড স্ক্যান করে Authenticator অ্যাপ যুক্ত করুন এবং ৮টি সিঙ্গেল-ইউজ Recovery Code অফলাইনে নিরাপদ স্থানে সংরক্ষণ করুন। এগুলো পোর্টালে প্রবেশের পর আর দেখানো হবে না।'
                : !mfaClaimed
                  ? 'ট্রেজারি, মালিকানা ও অ্যাডমিন প্যানেল সুরক্ষিত রাখতে একটি শক্তিশালী মাস্টার পাসকোড সেট করুন (ন্যূনতম ৬ অক্ষর)। হোয়াটসঅ্যাপ ওটিপি থেকে সম্পূর্ণ আলাদা।'
                  : 'Google সাইন-ইন সম্পন্ন হয়েছে। এখন আপনার সুপার অ্যাডমিন মাস্টার পাসকোড, ৬-সংখ্যার TOTP কোড অথবা Recovery Code দিন।'}
            </p>
          </div>

          <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 flex items-start gap-2.5 text-[11px] text-rose-900 font-medium leading-relaxed">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <span>
              <strong>বিশেষ সতর্কতা:</strong> আপনার Master Passcode, Authenticator Secret বা Recovery Code কখনোই এই চ্যাটে, WhatsApp-এ বা অন্য কারও সাথে শেয়ার করবেন না।
            </span>
          </div>

          {mfaError && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-800 font-semibold text-center">
              {mfaError}
            </div>
          )}

          {mfaStatusLoading ? (
            <div className="py-6 text-center text-xs font-semibold text-slate-500">
              নিরাপত্তা নীতি ও MFA স্ট্যাটাস যাচাই হচ্ছে...
            </div>
          ) : isSetupCompletion ? (
            <div className="space-y-4">
              {setupTotpSecret && (
                <div className="rounded-2xl bg-amber-50 border border-amber-200 p-4 space-y-3 text-left">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-amber-950">
                      ১. Authenticator অ্যাপ যুক্ত করুন (Google Authenticator / Authy)
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleCopySecret()}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-amber-300 text-[11px] font-bold text-amber-900 hover:bg-amber-100"
                    >
                      {secretCopied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                      {secretCopied ? 'কপি হয়েছে' : 'সিক্রেট কপি'}
                    </button>
                  </div>

                  {setupQrDataUrl && (
                    <div className="flex justify-center py-1">
                      <div className="p-2.5 bg-white rounded-2xl border border-amber-200 shadow-xs">
                        <img
                          src={setupQrDataUrl}
                          alt="Super Admin Authenticator QR Code"
                          className="w-40 h-40 object-contain"
                        />
                      </div>
                    </div>
                  )}

                  <div className="space-y-1">
                    <div className="text-[11px] font-bold text-amber-900">Manual Entry Secret Key</div>
                    <div className="font-mono text-xs break-all bg-white border border-amber-200 rounded-xl p-2.5 text-slate-900 select-all text-center font-bold tracking-wider">
                      {setupTotpSecret}
                    </div>
                  </div>
                </div>
              )}

              {setupRecoveryCodes.length > 0 && (
                <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 space-y-3 text-left">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-extrabold text-slate-900">
                        ২. অফলাইন Recovery Codes (৮টি • প্রতিটি ১ বার ব্যবহারযোগ্য)
                      </div>
                      <div className="text-[11px] text-slate-500">
                        পাসকোড বা ফোন হারালে পোর্টাল আনলক করতে এগুলো কাজে লাগবে।
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleCopyRecoveryCodes()}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-slate-300 text-[11px] font-bold text-slate-800 hover:bg-slate-100"
                      >
                        {recoveryCopied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                        {recoveryCopied ? 'কপি হয়েছে' : 'সব কপি'}
                      </button>
                      <button
                        type="button"
                        onClick={handleDownloadRecoveryCodes}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 text-[11px] font-bold text-white hover:bg-slate-800"
                      >
                        <Download className="w-3.5 h-3.5" />
                        ডাউনলোড (.txt)
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    {setupRecoveryCodes.map((code) => (
                      <div
                        key={code}
                        className="bg-white border border-slate-200 rounded-xl py-2 px-3 text-center font-mono text-xs font-bold text-slate-900 tracking-wider select-all"
                      >
                        {code}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <label className="flex items-start gap-2.5 rounded-xl bg-emerald-50 border border-emerald-200 p-3 cursor-pointer text-xs text-emerald-950 font-medium">
                <input
                  type="checkbox"
                  checked={setupBackupConfirmed}
                  onChange={(e) => setSetupBackupConfirmed(e.target.checked)}
                  className="mt-0.5 w-4 h-4 accent-emerald-700 shrink-0"
                />
                <span>
                  আমি Authenticator অ্যাপে QR/সিক্রেট যুক্ত করেছি এবং Recovery Code অফলাইনে নিরাপদ স্থানে সংরক্ষণ করেছি।
                </span>
              </label>

              <button
                type="button"
                disabled={!setupBackupConfirmed}
                onClick={() => {
                  setSetupTotpSecret('');
                  setSetupOtpauthUrl('');
                  setSetupQrDataUrl('');
                  setSetupRecoveryCodes([]);
                  setSetupBackupConfirmed(false);
                  setMfaVerified(true);
                  void loadDashboardData();
                }}
                className="w-full py-3 rounded-xl text-white text-sm font-bold shadow-md transition hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed"
                style={{ backgroundColor: themeColors.primary }}
              >
                সংরক্ষণ করেছি — সুপার অ্যাডমিন পোর্টালে প্রবেশ করুন
              </button>
            </div>
          ) : !mfaClaimed ? (
            <form onSubmit={handleClaimMfa} className="space-y-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700">নতুন মাস্টার পাসকোড (কমপক্ষে ৬ অক্ষর)</label>
                <input
                  type="password"
                  value={mfaPasscode}
                  onChange={(e) => setMfaPasscode(e.target.value)}
                  placeholder="শক্তিশালী মাস্টার পাসকোড লিখুন"
                  minLength={6}
                  maxLength={64}
                  required
                  className="w-full px-4 py-3 rounded-xl border border-slate-300 bg-slate-50 focus:bg-white text-sm font-mono outline-none"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700">পাসকোড নিশ্চিত করুন (আবার লিখুন)</label>
                <input
                  type="password"
                  value={mfaConfirmPasscode}
                  onChange={(e) => setMfaConfirmPasscode(e.target.value)}
                  placeholder="একই পাসকোড পুনরায় লিখুন"
                  minLength={6}
                  maxLength={64}
                  required
                  className="w-full px-4 py-3 rounded-xl border border-slate-300 bg-slate-50 focus:bg-white text-sm font-mono outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={mfaSubmitting}
                className="w-full py-3 rounded-xl text-white text-sm font-bold shadow-md transition hover:opacity-90 disabled:opacity-60"
                style={{ backgroundColor: themeColors.primary }}
              >
                {mfaSubmitting ? 'সেটআপ হচ্ছে...' : 'মাস্টার পাসকোড, Authenticator ও Recovery Code তৈরি করুন'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleVerifyMfa} className="space-y-4">
              <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-slate-100 text-[11px] font-bold">
                <button
                  type="button"
                  onClick={() => setMfaMethodTab('passcode')}
                  className={`py-2 px-1 rounded-lg transition ${
                    mfaMethodTab === 'passcode' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  মাস্টার পাসকোড
                </button>
                <button
                  type="button"
                  onClick={() => setMfaMethodTab('totp')}
                  className={`py-2 px-1 rounded-lg transition ${
                    mfaMethodTab === 'totp' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  TOTP (৬-সংখ্যা)
                </button>
                <button
                  type="button"
                  onClick={() => setMfaMethodTab('recovery')}
                  className={`py-2 px-1 rounded-lg transition ${
                    mfaMethodTab === 'recovery' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  Recovery Code
                </button>
              </div>

              {mfaMethodTab === 'passcode' ? (
                <input
                  type="password"
                  value={mfaPasscode}
                  onChange={(e) => setMfaPasscode(e.target.value)}
                  placeholder="সুপার অ্যাডমিন মাস্টার পাসকোড লিখুন"
                  required
                  maxLength={64}
                  className="w-full px-4 py-3 rounded-xl border border-slate-300 bg-slate-50 focus:bg-white text-sm font-mono outline-none"
                />
              ) : mfaMethodTab === 'totp' ? (
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="\d{6}"
                  value={mfaTotpCode}
                  onChange={(e) => setMfaTotpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="৬-সংখ্যার অথেনটিকেটর কোড (যেমন 123456)"
                  required
                  maxLength={6}
                  className="w-full px-4 py-3 rounded-xl border border-slate-300 bg-slate-50 focus:bg-white text-sm font-mono tracking-widest text-center outline-none"
                />
              ) : (
                <div className="space-y-1.5">
                  <input
                    type="text"
                    value={mfaRecoveryCode}
                    onChange={(e) => setMfaRecoveryCode(e.target.value.toUpperCase().slice(0, 16))}
                    placeholder="রিকভারি কোড লিখুন (যেমন ABCD-EF12)"
                    required
                    maxLength={16}
                    className="w-full px-4 py-3 rounded-xl border border-slate-300 bg-slate-50 focus:bg-white text-sm font-mono tracking-wider text-center uppercase outline-none"
                  />
                  <div className="text-[11px] text-slate-500 text-center">
                    প্রতিটি রিকভারি কোড কেবল একবার ব্যবহারযোগ্য
                    {recoveryCodesRemaining !== null ? ` • অবশিষ্ট কোড: ${recoveryCodesRemaining}টি` : ''}
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={mfaSubmitting}
                className="w-full py-3 rounded-xl text-white text-sm font-bold shadow-md transition hover:opacity-90 disabled:opacity-60"
                style={{ backgroundColor: themeColors.primary }}
              >
                {mfaSubmitting ? 'যাচাই হচ্ছে...' : 'MFA যাচাই করে আনলক করুন'}
              </button>
            </form>
          )}

          <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs">
            <button
              type="button"
              onClick={() => void logOut()}
              className="text-rose-600 hover:text-rose-800 font-bold"
            >
              সাইন আউট
            </button>
            <a href="/" className="text-slate-500 hover:text-slate-900 font-medium">
              কাস্টমার সাইটে যান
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

  const donutColors = [
    themeColors.primary || '#8E1B31',
    '#0B7A62',
    '#1668E3',
    '#D97706',
    '#7C3AED',
    '#0EA5E9',
  ];
  const totalCatValue = categoryBreakdown.reduce(
    (sum, c) => sum + (c.revenue > 0 ? c.revenue : c.productCount),
    0,
  );
  const donutSegments = (() => {
    let offset = 0;
    return categoryBreakdown.map((item, idx) => {
      const val = item.revenue > 0 ? item.revenue : item.productCount;
      const pct = totalCatValue > 0 ? Math.round((val / totalCatValue) * 100) : 0;
      const strokeDasharray = `${totalCatValue > 0 ? (val / totalCatValue) * 100 : 0} 100`;
      const seg = {
        ...item,
        pct,
        color: donutColors[idx % donutColors.length],
        strokeDasharray,
        strokeDashoffset: -offset,
      };
      offset += totalCatValue > 0 ? (val / totalCatValue) * 100 : 0;
      return seg;
    });
  })();

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900 antialiased overflow-x-clip">
      {/* Mobile Sidebar Overlay */}
      {sidebarOpen && (
        <div
          onClick={() => setSidebarOpen(false)}
          className="fixed inset-0 bg-slate-900/35 z-40 lg:hidden backdrop-blur-xs"
        />
      )}

      {/* Fixed Clean ALL-WHITE Sidebar */}
      <aside
        className={`fixed top-0 left-0 z-50 h-screen w-72 bg-white border-r border-slate-200 text-slate-800 flex flex-col transform transition-transform duration-300 ease-in-out shadow-sm ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        {/* Brand Header (Editable Logo from Super Admin Branding) */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-white">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-xl flex items-center justify-center shadow-xs shrink-0 overflow-hidden bg-slate-50 border border-slate-200">
              {activeLogoUrl ? (
                <img src={activeLogoUrl} alt="Prachin Logo" className="w-full h-full object-cover" />
              ) : (
                <Crown className="w-5 h-5" style={{ color: themeColors.primary }} />
              )}
            </div>
            <div className="leading-tight min-w-0">
              <h1 className="font-bold text-slate-900 text-[15px] tracking-tight truncate">প্রাচীন ৩৬০</h1>
              <p className="text-[11px] font-semibold truncate" style={{ color: themeColors.primary }}>
                অমিনিকেয়ার এআই • Super Admin
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden text-slate-500 hover:text-slate-900 p-1.5 rounded-lg hover:bg-slate-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation Menu */}
        <nav className="flex-1 overflow-y-auto p360-sidebar-scroll px-3 py-4 space-y-5 text-sm bg-white">
          {NAV_GROUPS.map((group) => (
            <div key={group.title}>
              <p className="px-3 mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">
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
                      className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl font-semibold text-[13px] transition-all text-left ${
                        isActive
                          ? 'text-white shadow-sm'
                          : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                      }`}
                      style={isActive ? { backgroundColor: themeColors.primary } : undefined}
                    >
                      <span className="flex items-center gap-3 min-w-0">
                        <Icon
                          className={`w-4 h-4 shrink-0 ${
                            isActive ? 'text-white' : 'text-slate-500'
                          }`}
                        />
                        <span className="truncate">{item.label}</span>
                      </span>
                      {item.id === 'killswitch' && (
                        <span
                          className={`text-[10px] px-1.5 py-0.5 rounded-md font-bold shrink-0 ${
                            serviceStatus.masterActive
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : 'bg-rose-50 text-rose-700 border border-rose-200'
                          }`}
                        >
                          {serviceStatus.masterActive ? 'ON' : 'OFF'}
                        </span>
                      )}
                      {item.id === 'ai' && threads.length > 0 && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-rose-100 text-rose-700 font-bold shrink-0">
                          {threads.length}
                        </span>
                      )}
                      {item.id === 'orders' && pendingOrdersCount > 0 && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-800 font-bold shrink-0">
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
        <div className="p-4 border-t border-slate-200 space-y-3 bg-slate-50/70">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                clearSuperAdminMfaToken();
                setMfaVerified(false);
              }}
              className="py-2 px-2 rounded-xl bg-amber-50 hover:bg-amber-100 text-[11px] font-bold text-amber-800 border border-amber-200 flex items-center justify-center gap-1 transition"
            >
              <Lock className="w-3 h-3" /> MFA লক
            </button>
            <button
              type="button"
              onClick={() => void logOut()}
              className="py-2 px-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-[11px] font-bold text-rose-700 border border-rose-200 flex items-center justify-center gap-1 transition"
            >
              <LogOut className="w-3 h-3" /> সাইন আউট
            </button>
          </div>
          <a
            href="/"
            className="block text-center py-2 px-2 rounded-xl bg-white hover:bg-slate-100 text-[11px] font-bold text-slate-700 transition border border-slate-200"
          >
            কাস্টমার সাইট
          </a>
          <div className="bg-white border border-slate-200 rounded-xl p-3 flex items-center gap-3">
            <div className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse shrink-0" />
            <div className="text-[11px] leading-snug min-w-0">
              <p className="text-slate-800 font-bold">এআই রাউটার: সক্রিয়</p>
              <p className="text-slate-500 font-mono truncate">gemini-helium → 3.5-flash-lite</p>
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

            {/* Right: Edit Mode Pill, Search, Bell, Profile */}
            <div className="flex items-center gap-2 sm:gap-3 shrink-0">
              <button
                type="button"
                disabled={togglingEditMode}
                onClick={() => {
                  setTogglingEditMode(true);
                  void optionalAuthFetch('/api/platform/admin/edit-mode', {
                    method: 'PUT',
                    body: JSON.stringify({ enabled: !globalEditMode }),
                  })
                    .then((r) => r.json())
                    .then((d) => {
                      setGlobalEditMode(Boolean(d.globalEditMode));
                      showToast(
                        d.globalEditMode
                          ? 'Global Edit Mode: ON — কেবল সুপার অ্যাডমিনে ইনলাইন এডিট সক্রিয়।'
                          : 'Global Edit Mode: OFF — এডিট লক করা হয়েছে।',
                        'success',
                      );
                    })
                    .catch(() => showToast('এডিট মোড পরিবর্তন ব্যর্থ', 'error'))
                    .finally(() => setTogglingEditMode(false));
                }}
                className={`px-3 py-1.5 rounded-xl text-[11px] font-bold border inline-flex items-center gap-1.5 transition ${
                  globalEditMode
                    ? 'bg-emerald-600 text-white border-emerald-700 shadow-xs'
                    : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200'
                }`}
                title="সুপার অ্যাডমিন গ্লোবাল এডিট মোড"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>Edit Mode: {globalEditMode ? 'ON' : 'OFF'}</span>
              </button>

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
                <div
                  className="w-9 h-9 rounded-xl text-white flex items-center justify-center font-bold text-xs shadow-sm shrink-0"
                  style={{ backgroundColor: themeColors.primary }}
                >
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
          {/* ==================== TAB 1: OVERVIEW (CRISP ALL-WHITE COMMAND CENTER) ==================== */}
          {activeTab === 'overview' && (
            <section className="space-y-6 p360-admin-fade">
              {/* Top Bright White Control Header Strip */}
              <div className="bg-white rounded-2xl p-5 sm:p-6 border border-slate-200 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2 mb-1.5">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 px-2.5 py-0.5 rounded-full">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" /> লাইভ কমান্ড সেন্টার • {todayDateBn}
                    </span>
                    <span className="text-[11px] font-semibold text-slate-500">
                      মোট {catalogStats.servicesPublished}টি প্রকাশিত সার্ভিস
                    </span>
                  </div>
                  <h2 className="text-xl sm:text-2xl font-bold text-slate-900">স্বাগতম, প্রাচীন ৩৬০ অমিনিকেয়ার এআই</h2>
                  <p className="text-xs sm:text-sm text-slate-600 mt-1">
                    সকল কাস্টমার অ্যাপ সার্ভিস, ক্যাটাগরি, ল্যান্ডিং পেজ, অর্ডার ও ব্র্যান্ডিং এখান থেকে রিয়েল ডাটাবেসে পরিচালনা করুন।
                  </p>
                </div>
                <div className="flex flex-wrap gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setShowCustomerAccountsModal(true)}
                    className="px-4 py-2 rounded-xl bg-emerald-700 text-white text-xs font-bold hover:bg-emerald-800 transition flex items-center gap-2 shadow-xs"
                  >
                    <Users className="w-3.5 h-3.5" /> কাস্টমার অ্যাকাউন্ট
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSecSub('branding');
                      switchTab('security');
                    }}
                    className="px-4 py-2 rounded-xl bg-slate-50 border border-slate-200 text-slate-800 text-xs font-bold hover:bg-slate-100 transition flex items-center gap-2"
                  >
                    <Palette className="w-3.5 h-3.5" style={{ color: themeColors.primary }} /> লোগো ও ৭+ কালার
                  </button>
                  <button
                    type="button"
                    onClick={() => switchTab('killswitch')}
                    className="px-4 py-2 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold hover:bg-rose-100 transition flex items-center gap-2"
                  >
                    <Power className="w-3.5 h-3.5" /> কিল সুইচ
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void loadDashboardData().then(() =>
                        showToast('সকল ড্যাশবোর্ড পরিসংখ্যান ডাটাবেস থেকে সিঙ্ক হয়েছে।', 'success'),
                      )
                    }
                    disabled={syncing}
                    className="px-4 py-2 rounded-xl text-white text-xs font-bold hover:opacity-90 transition shadow-xs flex items-center gap-2 disabled:opacity-60"
                    style={{ backgroundColor: themeColors.primary }}
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} /> লাইভ সিঙ্ক
                  </button>
                </div>
              </div>

              {/* 5 Real DB KPI Cards */}
              <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 gap-3.5">
                <div className="bg-white rounded-2xl p-4 shadow-xs border border-slate-200 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold text-slate-500">মোট ব্যবহারকারী</p>
                    <h3 className="text-2xl font-extrabold text-slate-900 mt-1 tabular-nums">
                      {(overview?.usersTotal ?? 0).toLocaleString('en-US')}
                    </h3>
                    <p className="text-[11px] text-purple-600 font-semibold mt-1 truncate">
                      {overview?.vendorsTotal ?? 0} ভেন্ডর শপ
                    </p>
                  </div>
                  <div className="w-10 h-10 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center shrink-0">
                    <Users className="w-5 h-5" />
                  </div>
                </div>

                <div className="bg-white rounded-2xl p-4 shadow-xs border border-slate-200 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold text-slate-500">মোট অর্ডার</p>
                    <h3 className="text-2xl font-extrabold text-slate-900 mt-1 tabular-nums">
                      {(overview?.ordersTotal ?? ordersList.length).toLocaleString('en-US')}
                    </h3>
                    <p className="text-[11px] text-emerald-600 font-semibold mt-1 truncate">
                      আজ {todayOrdersCount}টি • পেন্ডিং {pendingOrdersCount}টি
                    </p>
                  </div>
                  <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                    <ShoppingBag className="w-5 h-5" />
                  </div>
                </div>

                <div className="bg-white rounded-2xl p-4 shadow-xs border border-slate-200 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold text-slate-500">প্রকাশিত পণ্য ও সেবা</p>
                    <h3 className="text-2xl font-extrabold text-slate-900 mt-1 tabular-nums">
                      {overview?.productsPublished ?? 0} / {catalogStats.servicesPublished}
                    </h3>
                    <p className="text-[11px] text-amber-600 font-semibold mt-1 truncate">
                      মোট {overview?.productsTotal ?? 0} পণ্য • {catalogStats.categoriesTotal} বিভাগ
                    </p>
                  </div>
                  <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                    <Boxes className="w-5 h-5" />
                  </div>
                </div>

                <div className="bg-white rounded-2xl p-4 shadow-xs border border-slate-200 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold text-slate-500">ডাক্তার ও স্বাস্থ্য</p>
                    <h3 className="text-2xl font-extrabold text-slate-900 mt-1 tabular-nums">
                      {overview?.doctorsTotal ?? 0} জন
                    </h3>
                    <p className="text-[11px] text-sky-600 font-semibold mt-1 truncate">
                      {overview?.healthConditionsTotal ?? 200}টি রোগের গাইড
                    </p>
                  </div>
                  <div className="w-10 h-10 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center shrink-0">
                    <Stethoscope className="w-5 h-5" />
                  </div>
                </div>

                <div className="col-span-2 sm:col-span-1 bg-white rounded-2xl p-4 shadow-xs border border-slate-200 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold text-slate-500">মোট বিক্রয়</p>
                    <h3 className="text-xl sm:text-2xl font-extrabold text-slate-900 mt-1 tabular-nums font-mono">
                      ৳{(overview?.ordersRevenue ?? 0).toLocaleString('en-US')}
                    </h3>
                    <p className="text-[11px] text-rose-600 font-semibold mt-1 truncate">
                      উত্তোলন বাকি {overview?.pendingWithdrawalsCount ?? 0}টি
                    </p>
                  </div>
                  <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
                    <Wallet className="w-5 h-5" />
                  </div>
                </div>
              </div>

              {/* Center Command Grid: Left (AI Assistant + Bar Chart + Donut Breakdown) | Right (AI Agents + System Alerts + Recent Orders) */}
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
                {/* Left 8 Cols */}
                <div className="xl:col-span-8 space-y-5 min-w-0">
                  {/* Prachin AI Assistant White Card */}
                  <div className="bg-white rounded-2xl p-5 sm:p-6 border border-slate-200 shadow-xs space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-center gap-3.5">
                        <div className="w-12 h-12 rounded-2xl bg-sky-50 border border-sky-200 text-sky-600 flex items-center justify-center shrink-0">
                          <Bot className="w-6 h-6" />
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <h3 className="text-base sm:text-lg font-bold text-slate-900">Prachin AI Assistant</h3>
                            <span className="px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-bold">
                              {serviceStatus.chatbotActive ? 'AI সক্রিয়' : 'বিরত'}
                            </span>
                          </div>
                          <p className="text-xs text-slate-600 mt-0.5">
                            আপনার সম্পূর্ণ ব্যবসা, প্রোডাক্ট, সার্ভিস ক্যাটালগ, মার্কেটিং ও ইনবক্স পরিচালনার স্মার্ট সহকারী
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setAiSub('inbox_post');
                          switchTab('ai');
                        }}
                        className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold shrink-0 transition"
                      >
                        এআই চ্যাট ও পোস্ট বক্স →
                      </button>
                    </div>

                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const q = aiCommandInput.trim().toLowerCase();
                        if (!q) {
                          setAiSub('inbox_post');
                          switchTab('ai');
                          return;
                        }
                        if (q.includes('অর্ডার') || q.includes('রিপোর্ট')) switchTab('orders');
                        else if (q.includes('পণ্য') || q.includes('প্রোডাক্ট')) {
                          setInvSub('inventory');
                          switchTab('inventory');
                        } else if (q.includes('ল্যান্ডিং')) {
                          setInvSub('landing_pages');
                          switchTab('inventory');
                        } else {
                          setAiSub('inbox_post');
                          switchTab('ai');
                        }
                        setAiCommandInput('');
                      }}
                      className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl p-1.5"
                    >
                      <Sparkles className="w-4 h-4 text-sky-600 ml-2 shrink-0" />
                      <input
                        type="text"
                        value={aiCommandInput}
                        onChange={(e) => setAiCommandInput(e.target.value)}
                        placeholder="লিখুন: নতুন প্রোডাক্ট যোগ, অর্ডার রিপোর্ট, বা ল্যান্ডিং পেজ তৈরি..."
                        className="flex-1 min-w-0 bg-transparent px-2 py-1.5 text-xs text-slate-800 placeholder-slate-400 focus:outline-none"
                      />
                      <button
                        type="submit"
                        className="px-4 py-1.5 rounded-lg text-white text-xs font-bold shrink-0"
                        style={{ backgroundColor: themeColors.primary }}
                      >
                        চালান
                      </button>
                    </form>

                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => switchTab('orders')}
                        className="px-3 py-1.5 rounded-lg bg-slate-50 hover:bg-slate-100 border border-slate-200 text-xs font-semibold text-slate-700"
                      >
                        রিপোর্ট দেখাও
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setInvSub('inventory');
                          switchTab('inventory');
                        }}
                        className="px-3 py-1.5 rounded-lg bg-slate-50 hover:bg-slate-100 border border-slate-200 text-xs font-semibold text-slate-700"
                      >
                        নতুন প্রোডাক্ট যোগ
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setInvSub('landing_pages');
                          switchTab('inventory');
                        }}
                        className="px-3 py-1.5 rounded-lg bg-slate-50 hover:bg-slate-100 border border-slate-200 text-xs font-semibold text-slate-700"
                      >
                        ল্যান্ডিং পেজ তৈরি
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setAiSub('inbox_post');
                          switchTab('ai');
                        }}
                        className="px-3 py-1.5 rounded-lg bg-slate-50 hover:bg-slate-100 border border-slate-200 text-xs font-semibold text-slate-700"
                      >
                        মার্কেটিং পরিকল্পনা
                      </button>
                    </div>
                  </div>

                  {/* Two Analytics Cards Side-by-Side (7-Day Bar Trend + Category Breakdown SVG Donut) */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                    {/* 7-Day Real Bar Chart */}
                    <div className="bg-white rounded-2xl p-5 shadow-xs border border-slate-200">
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                        <div>
                          <h3 className="font-bold text-slate-900 text-sm">বিক্রয় ও অর্ডার ট্রেন্ড (৭ দিন)</h3>
                          <p className="text-[11px] text-slate-500">রিয়েল ডাটাবেস পরিসংখ্যান</p>
                        </div>
                        <div className="flex items-center gap-3 text-[11px]">
                          <span className="flex items-center gap-1">
                            <span className="w-2.5 h-2.5 rounded-sm bg-[#0B7A62]" /> অর্ডার ({ordersList.length})
                          </span>
                          <span className="flex items-center gap-1">
                            <span className="w-2.5 h-2.5 rounded-sm bg-sky-500" /> মেসেজ ({totalMessagesCount})
                          </span>
                        </div>
                      </div>
                      <div className="h-44 flex items-end justify-between gap-2 pt-4 px-1 border-b border-slate-200">
                        {chartData.map((d, idx) => (
                          <div key={`${d.label}-${idx}`} className="flex-1 flex items-end justify-center gap-1 h-full">
                            <div
                              className="w-2.5 sm:w-3.5 bg-[#0B7A62] rounded-t-md transition-all hover:opacity-80"
                              style={{ height: `${Math.max(5, (d.orders / chartMax) * 100)}%` }}
                              title={`${d.label} — অর্ডার: ${d.orders}`}
                            />
                            <div
                              className="w-2.5 sm:w-3.5 bg-sky-500 rounded-t-md transition-all hover:opacity-80"
                              style={{ height: `${Math.max(5, (d.msgs / chartMax) * 100)}%` }}
                              title={`${d.label} — মেসেজ: ${d.msgs}`}
                            />
                          </div>
                        ))}
                      </div>
                      <div className="flex justify-between px-1 pt-2 text-[11px] text-slate-500 font-medium">
                        {chartData.map((d, idx) => (
                          <span key={`${d.label}-lbl-${idx}`} className="flex-1 text-center">
                            {d.label}
                          </span>
                        ))}
                      </div>
                    </div>

                    {/* Real Category Breakdown SVG Donut Chart */}
                    <div className="bg-white rounded-2xl p-5 shadow-xs border border-slate-200 flex flex-col justify-between">
                      <div>
                        <h3 className="font-bold text-slate-900 text-sm">বিক্রয় ও পণ্য বিভাগ</h3>
                        <p className="text-[11px] text-slate-500">ডাটাবেস ক্যাটাগরি অনুযায়ী বিভাজন</p>
                      </div>

                      {donutSegments.length === 0 ? (
                        <div className="py-10 text-center text-xs text-slate-400">
                          এখনও কোনো ক্যাটাগরি ডাটা যুক্ত হয়নি
                        </div>
                      ) : (
                        <div className="flex items-center gap-4 my-3">
                          <div className="relative w-32 h-32 shrink-0">
                            <svg viewBox="0 0 42 42" className="w-full h-full -rotate-90">
                              <circle cx="21" cy="21" r="15.9155" fill="transparent" stroke="#F1F5F9" strokeWidth="6" />
                              {donutSegments.map((seg) => (
                                <circle
                                  key={seg.category}
                                  cx="21"
                                  cy="21"
                                  r="15.9155"
                                  fill="transparent"
                                  stroke={seg.color}
                                  strokeWidth="6"
                                  strokeDasharray={seg.strokeDasharray}
                                  strokeDashoffset={seg.strokeDashoffset}
                                />
                              ))}
                            </svg>
                            <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
                              <span className="text-xs font-extrabold font-mono text-slate-900">
                                ৳{(overview?.ordersRevenue ?? 0).toLocaleString('en-US')}
                              </span>
                              <span className="text-[10px] text-slate-500">মোট বিক্রয়</span>
                            </div>
                          </div>

                          <div className="flex-1 min-w-0 space-y-1.5 text-xs">
                            {donutSegments.map((seg) => (
                              <div key={seg.category} className="flex items-center justify-between gap-2">
                                <span className="flex items-center gap-1.5 min-w-0">
                                  <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: seg.color }} />
                                  <span className="truncate text-slate-700 font-medium">{seg.category}</span>
                                </span>
                                <span className="font-mono font-bold text-slate-900 shrink-0">{seg.pct}%</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Right 4 Cols: AI Agents, Real System Alerts, Recent Orders */}
                <div className="xl:col-span-4 space-y-5 min-w-0">
                  {/* AI Agents Status */}
                  <div className="bg-white rounded-2xl p-5 shadow-xs border border-slate-200 space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="font-bold text-slate-900 text-sm">AI এজেন্টসমূহ</h3>
                      <button
                        type="button"
                        onClick={() => {
                          setAiSub('inbox_post');
                          switchTab('ai');
                        }}
                        className="text-xs font-bold hover:underline"
                        style={{ color: themeColors.primary }}
                      >
                        সব দেখুন →
                      </button>
                    </div>
                    <div className="space-y-2">
                      {[
                        { title: 'Doctor AI', sub: 'স্বাস্থ্য তথ্য ও নির্দেশিকা', tone: 'bg-sky-50 text-sky-600' },
                        { title: 'Formula AI', sub: 'ভেষজ ও সাপ্লিমেন্ট তথ্য', tone: 'bg-emerald-50 text-emerald-600' },
                        { title: 'Marketing AI', sub: 'ল্যান্ডিং পেজ ও পোস্ট তৈরি', tone: 'bg-rose-50 text-rose-600' },
                        { title: 'Support AI', sub: 'লাইভ কাস্টমার ইনবক্স', tone: 'bg-indigo-50 text-indigo-600' },
                      ].map((ag) => (
                        <button
                          key={ag.title}
                          type="button"
                          onClick={() => {
                            setAiSub('inbox_post');
                            switchTab('ai');
                          }}
                          className="w-full flex items-center justify-between gap-2.5 p-2.5 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200/70 text-left transition"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${ag.tone}`}>
                              <Cpu className="w-4 h-4" />
                            </div>
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-slate-900 truncate">{ag.title}</p>
                              <p className="text-[11px] text-slate-500 truncate">{ag.sub}</p>
                            </div>
                          </div>
                          <span className={`w-2 h-2 rounded-full shrink-0 ${serviceStatus.chatbotActive ? 'bg-emerald-500' : 'bg-slate-300'}`} />
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* 100% Real DB System Alerts */}
                  <div className="bg-white rounded-2xl p-5 shadow-xs border border-slate-200 space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="font-bold text-slate-900 text-sm flex items-center gap-1.5">
                        <AlertTriangle className="w-4 h-4 text-amber-500" /> সিস্টেম অ্যালার্ট
                      </h3>
                      <span className="px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200 text-[10px] font-bold font-mono">
                        {lowStockProducts.length + (pendingOrdersCount > 0 ? 1 : 0) + ((overview?.pendingAppointmentsCount ?? 0) > 0 ? 1 : 0)}টি
                      </span>
                    </div>
                    <div className="space-y-2 text-xs">
                      {lowStockProducts.slice(0, 3).map((lp) => (
                        <button
                          key={lp.id}
                          type="button"
                          onClick={() => {
                            setInvSub('inventory');
                            switchTab('inventory');
                          }}
                          className="w-full text-left p-2.5 rounded-xl bg-amber-50/70 border border-amber-200 text-amber-900 hover:bg-amber-50 flex items-center justify-between gap-2"
                        >
                          <span className="truncate font-semibold">স্টক কম: {lp.name}</span>
                          <span className="font-mono font-bold shrink-0">{lp.stock} পিস</span>
                        </button>
                      ))}
                      {pendingOrdersCount > 0 && (
                        <button
                          type="button"
                          onClick={() => switchTab('orders')}
                          className="w-full text-left p-2.5 rounded-xl bg-sky-50 border border-sky-200 text-sky-900 hover:bg-sky-100/60 flex items-center justify-between gap-2"
                        >
                          <span className="font-semibold">নতুন অর্ডার প্রক্রিয়াধীন</span>
                          <span className="font-mono font-bold">{pendingOrdersCount}টি</span>
                        </button>
                      )}
                      {(overview?.pendingAppointmentsCount ?? 0) > 0 && (
                        <button
                          type="button"
                          onClick={() => switchTab('health')}
                          className="w-full text-left p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 flex items-center justify-between gap-2"
                        >
                          <span className="font-semibold">টেলিমেডিসিন অ্যাপয়েন্টমেন্ট অপেক্ষমাণ</span>
                          <span className="font-mono font-bold">{overview?.pendingAppointmentsCount}টি</span>
                        </button>
                      )}
                      {lowStockProducts.length === 0 && pendingOrdersCount === 0 && (overview?.pendingAppointmentsCount ?? 0) === 0 && (
                        <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200 text-emerald-800 text-center font-medium">
                          সব স্টক ও অর্ডার স্বাভাবিক অবস্থায় আছে।
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Real Recent Orders */}
                  <div className="bg-white rounded-2xl p-5 shadow-xs border border-slate-200 space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="font-bold text-slate-900 text-sm">সাম্প্রতিক অর্ডার</h3>
                      <button
                        type="button"
                        onClick={() => switchTab('orders')}
                        className="text-xs font-bold hover:underline"
                        style={{ color: themeColors.primary }}
                      >
                        সব দেখুন →
                      </button>
                    </div>
                    {ordersList.length === 0 ? (
                      <p className="text-xs text-slate-400 text-center py-4">এখনো কোনো অর্ডার আসেনি</p>
                    ) : (
                      <div className="space-y-2 text-xs">
                        {ordersList.slice(0, 4).map((o) => (
                          <button
                            key={o.id}
                            type="button"
                            onClick={() => switchTab('orders')}
                            className="w-full flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200/80 text-left"
                          >
                            <div className="min-w-0">
                              <p className="font-mono font-bold text-slate-900 truncate">#{o.orderCode}</p>
                              <p className="text-[11px] text-slate-500 truncate">{o.customerName || o.productName}</p>
                            </div>
                            <div className="text-right shrink-0">
                              <p className="font-mono font-bold text-slate-900">৳{o.totalPrice}</p>
                              <span className="inline-block text-[10px] px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 font-bold">
                                {o.status}
                              </span>
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Bottom Quick Actions Bar */}
              <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200 shadow-xs space-y-3">
                <h3 className="text-sm font-bold text-slate-900">দ্রুত কার্যক্রম (Quick Actions)</h3>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs font-bold">
                  <button
                    type="button"
                    onClick={() => {
                      setInvSub('inventory');
                      switchTab('inventory');
                    }}
                    className="p-3.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-900 flex flex-col items-center gap-1.5 transition"
                  >
                    <ShoppingBag className="w-5 h-5 text-emerald-600" />
                    <span>নতুন প্রোডাক্ট যোগ</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => switchTab('services')}
                    className="p-3.5 rounded-xl bg-sky-50 hover:bg-sky-100 border border-sky-200 text-sky-900 flex flex-col items-center gap-1.5 transition"
                  >
                    <Layers className="w-5 h-5 text-sky-600" />
                    <span>নতুন সার্ভিস যোগ</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setInvSub('landing_pages');
                      switchTab('inventory');
                    }}
                    className="p-3.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-900 flex flex-col items-center gap-1.5 transition"
                  >
                    <Link2 className="w-5 h-5 text-indigo-600" />
                    <span>ল্যান্ডিং পেজ বিল্ডার</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => switchTab('orders')}
                    className="p-3.5 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 flex flex-col items-center gap-1.5 transition"
                  >
                    <Truck className="w-5 h-5 text-amber-600" />
                    <span>অর্ডার ও কুরিয়ার</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => switchTab('killswitch')}
                    className="p-3.5 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-900 flex flex-col items-center gap-1.5 transition"
                  >
                    <Power className="w-5 h-5 text-rose-600" />
                    <span>কিল সুইচ ও আইকন</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSecSub('branding');
                      switchTab('security');
                    }}
                    className="p-3.5 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-900 flex flex-col items-center gap-1.5 transition"
                  >
                    <Palette className="w-5 h-5 text-slate-700" />
                    <span>সিস্টেম ও ব্র্যান্ডিং</span>
                  </button>
                </div>
              </div>

              {/* Live Master Catalog Summary Strip (Categories, Services, Applications, Recycle Bin) */}
              <div className="bg-white border border-slate-200 rounded-2xl grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 shadow-xs overflow-hidden">
                <button
                  type="button"
                  onClick={() => switchTab('categories')}
                  className="p-4 text-left hover:bg-slate-50 transition-colors"
                >
                  <p className="text-xs text-slate-500 font-medium">মাস্টার ক্যাটাগরি</p>
                  <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
                    {catalogStats.categoriesTotal}
                  </p>
                  <p className="text-[11px] text-[#1668E3] font-semibold mt-0.5 tabular-nums">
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
                  <p className="text-xs text-slate-500 font-medium">সার্ভিস (প্রকাশিত / মোট)</p>
                  <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
                    {catalogStats.servicesPublished} / {catalogStats.servicesTotal}
                  </p>
                  <p className="text-[11px] text-[#1668E3] font-semibold mt-0.5">
                    মিডিয়া ও AI সিঙ্ক পরিচালনা →
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => switchTab('applications')}
                  className="p-4 text-left hover:bg-slate-50 transition-colors"
                >
                  <p className="text-xs text-slate-500 font-medium">সার্ভিস আবেদন</p>
                  <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
                    {catalogStats.applicationsTotal}
                  </p>
                  <p className="text-[11px] text-[#1668E3] font-semibold mt-0.5">
                    ট্র্যাকিং ও অনুমোদন →
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => switchTab('recycle_bin')}
                  className="p-4 text-left hover:bg-slate-50 transition-colors"
                >
                  <p className="text-xs text-slate-500 font-medium">রিসাইকেল বিন (৩০ দিন)</p>
                  <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
                    {catalogStats.recycleBinTotal}
                  </p>
                  <p className="text-[11px] text-rose-600 font-semibold mt-0.5">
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
                              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-900">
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
                    ['ledgers', '১১টি ইমিউটেবল লেজার'],
                    ['points_treasury', 'পয়েন্ট, উপস্থিতি ও ট্রেজারি'],
                    ['wallet', 'ডিজিটাল ওয়ালেট সমন্বয়'],
                    ['referrals', 'রেফারেল ও কমিশন'],
                    ['withdrawals', 'উত্তোলন ও সেটেলমেন্ট'],
                    ['payroll', 'গোপনীয় বেতন (Payroll)'],
                    ['point_transfer', 'পয়েন্ট ট্রান্সফার'],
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
                    ['hierarchy', 'মালিকানা, পদবি ও হায়ারার্কি'],
                    ['unit_hub', 'ইউনিট অ্যাডমিন ও ১:১ AI'],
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
              {rentSub === 'hierarchy' && <OrgHierarchyAdminPanel onToast={showToast} />}
              {rentSub === 'unit_hub' && <UnitAdminHubPanel mode="super_admin" onToast={showToast} />}
              {rentSub === 'crm' && (
                <VendorControlCrmPanel
                  users={crmUsers}
                  vendors={crmVendors}
                  history={vendorHistory}
                  onRefresh={loadVendorCrmData}
                  onToast={showToast}
                />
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

          {/* ==================== UNIVERSAL GLOBAL CONTENT EDITOR ==================== */}
          {activeTab === 'content_editor' && (
            <section className="p360-admin-fade">
              <GlobalContentEditorPanel
                globalEditMode={globalEditMode}
                onEditModeChanged={setGlobalEditMode}
                onToast={showToast}
              />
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

          {/* ==================== PRACHIN CONNECT ADMIN ==================== */}
          {activeTab === 'prachin_connect' && (
            <section className="p360-admin-fade">
              <PrachinConnectAdminPanel
                apiFetch={(path, init) =>
                  optionalAuthFetch(path, {
                    ...init,
                    headers: { 'Content-Type': 'application/json', ...(init?.headers || {}) },
                  })
                }
              />
            </section>
          )}

          {/* ==================== COMPANY STORAGE & ARCHIVE ==================== */}
          {activeTab === 'company_storage' && (
            <section className="p360-admin-fade">
              <CompanyStorageArchivePanel />
            </section>
          )}

          {/* ==================== COMPANY FINANCIAL SECURITY & ANTI-THEFT ==================== */}
          {activeTab === 'company_financial_security' && (
            <section className="p360-admin-fade">
              <CompanyFinancialSecurityPanel />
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
                  : 'bg-slate-800'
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
      {showCustomerAccountsModal && (
        <BalancePermissionModal
          themeColor={themeColors.primary}
          onClose={() => setShowCustomerAccountsModal(false)}
        />
      )}
    </div>
  );
}
