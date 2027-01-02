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
  Sparkles,
  Stethoscope,
  BookOpen,
  Building2,
  Wallet,
  X,
  ZoomIn,
} from 'lucide-react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  auth,
  getClientDeviceId,
  logOut,
  optionalAuthFetch,
  setInMemoryGateToken,
  signInWithGoogle,
} from './lib/firebase.ts';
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
import { CustomerCatalogView } from './components/CustomerCatalogView.tsx';
import { ProductDetailModal } from './components/ProductDetailModal.tsx';
import type { AdminPublicConfigDTO } from './components/admin/adminTypes.ts';
import type { ChatPublicConfig } from './lib/chatThemes.ts';
import { getDynText } from './lib/dynamicContent.ts';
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
  BkashChatBookShell,
  type ChatBookSubScreen,
} from './components/BkashChatBookShell.tsx';
import {
  BkashLoginGate,
  type GateUserSessionInfo,
} from './components/BkashLoginGate.tsx';
import {
  CompanySignupQrModal,
  DEFAULT_COMPANY_REF_ID,
} from './components/CompanySignupQrModal.tsx';
import { CustomerQrModal } from './components/CustomerQrModal.tsx';
import { BalancePermissionModal } from './components/BalancePermissionModal.tsx';
import { PrachinWhatsAppCardLock } from './components/PrachinWhatsAppCardLock.tsx';
import { formatProfessionalName } from './lib/nameFormat.ts';
import {
  DEFAULT_CHATBOOK_COLOR,
  resolveAccentHex,
  type ChatBookLang,
} from './lib/chatBookLocale.ts';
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
import { AccountOpeningModal } from './components/AccountOpeningModal.tsx';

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

function parseLandingRoute(): { slug: string | null; vendorSlug?: string } {
  try {
    const p = new URLSearchParams(window.location.search);
    const qSlug = p.get('landing');
    if (qSlug) return { slug: qSlug };

    const path = window.location.pathname || '/';
    if (path.startsWith('/super-admin') || path.startsWith('/admin')) {
      return { slug: null };
    }
    const prodMatch = path.match(/^\/(?:product|offer)\/([^/]+)\/?$/i);
    if (prodMatch?.[1]) {
      return { slug: decodeURIComponent(prodMatch[1]) };
    }
    const vendorMatch = path.match(/^\/vendor\/([^/]+)\/([^/]+)\/?$/i);
    if (vendorMatch?.[1] && vendorMatch?.[2]) {
      return {
        vendorSlug: decodeURIComponent(vendorMatch[1]),
        slug: decodeURIComponent(vendorMatch[2]),
      };
    }
    return { slug: null };
  } catch {
    return { slug: null };
  }
}

export default function App() {
  const [guestId] = useState<string>(() => getOrCreateGuestId());
  const [fbUser, setFbUser] = useState<User | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [gateToken, setGateToken] = useState<string>(() => {
    // Never auto-unlock from localStorage; purge any legacy stored gate token immediately
    setInMemoryGateToken('');
    return '';
  });
  const [gateUser, setGateUser] = useState<GateUserSessionInfo | null>(null);
  const [userReferralCard, setUserReferralCard] = useState<string>('');
  const [gateChecking, setGateChecking] = useState<boolean>(false);
  const [qrSignupAction] = useState<{ openNewAccount: boolean; refId: string }>(() => {
    try {
      const p = new URLSearchParams(window.location.search);
      const action = (p.get('action') || '').toLowerCase();
      const refId = (p.get('ref') || DEFAULT_COMPANY_REF_ID).trim();
      return {
        openNewAccount: action === 'new-account' || action === 'register' || window.location.pathname === '/register',
        refId: refId || DEFAULT_COMPANY_REF_ID,
      };
    } catch {
      return { openNewAccount: false, refId: DEFAULT_COMPANY_REF_ID };
    }
  });
  const [showCompanySignupQr, setShowCompanySignupQr] = useState(false);
  const [qrCustomerAction, setQrCustomerAction] = useState<{ open: boolean; targetCode: string }>(() => {
    try {
      const p = new URLSearchParams(window.location.search);
      const action = (p.get('action') || '').toLowerCase();
      const to = (p.get('to') || '').trim();
      return {
        open: action === 'customer-qr' && to.length >= 4,
        targetCode: to,
      };
    } catch {
      return { open: false, targetCode: '' };
    }
  });
  const [showCustomerQr, setShowCustomerQr] = useState(false);
  const [customerQrLookupCode, setCustomerQrLookupCode] = useState('');
  const [showBalancePermissionModal, setShowBalancePermissionModal] = useState(false);
  const [balanceDisplayAllowed, setBalanceDisplayAllowed] = useState(false);
  // Strict hard wall: whenever ANY QR link (?action=new-account or ?action=customer-qr) is opened,
  // force the fresh security gate FIRST so no device can auto-open an account or see a balance.
  const [qrForceGate, setQrForceGate] = useState<boolean>(() => {
    try {
      const p = new URLSearchParams(window.location.search);
      const action = (p.get('action') || '').toLowerCase();
      return (
        action === 'new-account' ||
        action === 'register' ||
        action === 'customer-qr' ||
        window.location.pathname === '/register'
      );
    } catch {
      return false;
    }
  });

  const [view, setView] = useState<AppView>('home');
  const [navHistory, setNavHistory] = useState<Array<{ view: AppView; scrollY: number }>>([]);
  const [publicConfig, setPublicConfig] = useState<AdminPublicConfigDTO | null>(null);
  const [toolsTab, setToolsTab] = useState<'builder' | 'agent' | 'admin' | 'orders' | 'supplements'>('builder');
  const [marketFocus, setMarketFocus] = useState<'products' | 'vendors'>('products');
  const [initialVendorSlug, setInitialVendorSlug] = useState<string | null>(() => {
    const h = window.location.hash || '';
    const m = h.match(/^#shop\/(.+)$/);
    return m ? decodeURIComponent(m[1]) : null;
  });
  const [autoOpenVendorPortal, setAutoOpenVendorPortal] = useState<'onboarding' | 'dashboard' | null>(() => {
    return (window.location.hash || '') === '#vendor-dashboard' ? 'dashboard' : null;
  });
  const [chatSubTab, setChatSubTab] = useState<'chats' | 'status' | 'calls' | 'groups'>('chats');
  const [pendingChatMsg, setPendingChatMsg] = useState<string | null>(null);
  const [preferredChatThread, setPreferredChatThread] = useState<string | null>(null);
  const [pendingCallType, setPendingCallType] = useState<'audio' | 'video' | null>(null);
  const initialRoute = parseLandingRoute();
  const [landingSlug, setLandingSlug] = useState<string | null>(() => initialRoute.slug);
  const [landingVendorSlug, setLandingVendorSlug] = useState<string | undefined>(() => initialRoute.vendorSlug);
  const [legalDoc, setLegalDoc] = useState<{ title: string; body: string } | null>(null);

  useEffect(() => {
    const handleHashOrPop = () => {
      const next = parseLandingRoute();
      setLandingSlug(next.slug);
      setLandingVendorSlug(next.vendorSlug);
      const h = window.location.hash || '';
      const shopMatch = h.match(/^#shop\/(.+)$/);
      if (shopMatch) {
        setInitialVendorSlug(decodeURIComponent(shopMatch[1]));
        setMarketFocus('vendors');
        setView('market');
      } else if (h === '#vendor-dashboard') {
        setAutoOpenVendorPortal('dashboard');
        setView('market');
      }
    };
    if (initialVendorSlug || autoOpenVendorPortal === 'dashboard') {
      setView('market');
    } else {
      const host = (window.location.hostname || '').toLowerCase();
      const isLocalOrPreview =
        !host || host === 'localhost' || host === '127.0.0.1' || host.endsWith('.run.app');
      if (!isLocalOrPreview && !(window.location.hash || '').startsWith('#shop/')) {
        fetch(`/api/vendors/resolve-host?host=${encodeURIComponent(host)}`)
          .then((r) => (r.ok ? r.json() : null))
          .then((d) => {
            if (d?.matched && d?.slug) {
              setInitialVendorSlug(String(d.slug));
              setMarketFocus('vendors');
              setView('market');
            }
          })
          .catch(() => {});
      }
    }
    window.addEventListener('popstate', handleHashOrPop);
    window.addEventListener('hashchange', handleHashOrPop);
    return () => {
      window.removeEventListener('popstate', handleHashOrPop);
      window.removeEventListener('hashchange', handleHashOrPop);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
    hotline: '',
    broadcastEnabled: true,
    broadcastTitle: 'মাল্টিভেন্ডর ও ১১২+ ডিজিটাল সেবা চালু রয়েছে',
    broadcastMessage:
      'একই প্ল্যাটফর্মে স্বাস্থ্য, ফার্মেসি, মাল্টিভেন্ডর শপিং, ডিজিটাল পয়েন্ট ওলাইভ সেবা পরিচালনা করুন।',
    primaryColorHex: '#8e1b31',
    disabledServiceIds: [],
  });
  const [vendors, setVendors] = useState<VendorDTO[]>([]);
  const [products, setProducts] = useState<ProductDTO[]>([]);
  const [customServices, setCustomServices] = useState<CustomServiceDTO[]>([]);
  const [orders, setOrders] = useState<OrderDTO[]>([]);
  const [walletBalance, setWalletBalance] = useState<number>(0);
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
  const [chatBookSubScreen, setChatBookSubScreen] = useState<ChatBookSubScreen>('home');
  const [chatBookColor, setChatBookColor] = useState<string>(() => {
    try {
      return localStorage.getItem('pcb_theme_color') || DEFAULT_CHATBOOK_COLOR;
    } catch {
      return DEFAULT_CHATBOOK_COLOR;
    }
  });
  const [chatBookLang, setChatBookLang] = useState<ChatBookLang>(() => {
    try {
      const saved = localStorage.getItem('pcb_lang') as ChatBookLang | null;
      return saved === 'bn' || saved === 'both' || saved === 'en' || saved === 'hi' || saved === 'ar'
        ? saved
        : 'bn';
    } catch {
      return 'bn';
    }
  });
  const [profileNameOverride, setProfileNameOverride] = useState<string>(() => {
    try {
      return localStorage.getItem('pcb_profile_name') || '';
    } catch {
      return '';
    }
  });
  const [avatarPhoto, setAvatarPhoto] = useState<string>(() => {
    try {
      return localStorage.getItem('pcb_avatar_photo') || '';
    } catch {
      return '';
    }
  });
  const catRailRef = useRef<HTMLDivElement | null>(null);

  // Modals
  const [walletModal, setWalletModal] = useState<{
    txType: string;
    serviceName: string;
    initialCounterparty?: string;
  } | null>(null);
  const [orderProduct, setOrderProduct] = useState<ProductDTO | null>(null);
  const [detailProduct, setDetailProduct] = useState<ProductDTO | null>(null);
  const [showQr, setShowQr] = useState(false);
  const [showCalc, setShowCalc] = useState(false);
  const [showSplit, setShowSplit] = useState(false);
  const [showSavingGoal, setShowSavingGoal] = useState(false);
  const [healthTitle, setHealthTitle] = useState<string | null>(null);
  const [infoModal, setInfoModal] = useState<ServiceItem | null>(null);
  const [showAccountOpening, setShowAccountOpening] = useState(false);
  const [prefilledRefCode, setPrefilledRefCode] = useState('');
  const [chatConfig, setChatConfig] = useState<ChatPublicConfig | null>(null);
  const canAccessChat = Boolean(chatConfig?.canAccess);

  const isUnlocked = Boolean(fbUser) || Boolean(gateToken && gateUser);
  const actorUid = fbUser?.uid || gateUser?.uid || `guest_${guestId}`;
  const actorName = formatProfessionalName(
    profileNameOverride ||
      fbUser?.displayName ||
      gateUser?.displayName ||
      fbUser?.email?.split('@')[0] ||
      'আব্দুস সালাম',
  );

  const handleChangeChatBookColor = (colorVal: string) => {
    setChatBookColor(colorVal);
    try {
      localStorage.setItem('pcb_theme_color', colorVal);
    } catch {
      // ignore
    }
  };

  const handleResetChatBookColor = () => {
    handleChangeChatBookColor(DEFAULT_CHATBOOK_COLOR);
  };

  const handleChangeChatBookLang = (nextLang: ChatBookLang) => {
    setChatBookLang(nextLang);
    try {
      localStorage.setItem('pcb_lang', nextLang);
    } catch {
      // ignore
    }
  };

  const handleUpdateProfileName = (name: string) => {
    setProfileNameOverride(name);
    try {
      localStorage.setItem('pcb_profile_name', name);
    } catch {
      // ignore
    }
  };

  const handleUploadAvatarPhoto = (dataUrl: string) => {
    setAvatarPhoto(dataUrl);
    try {
      localStorage.setItem('pcb_avatar_photo', dataUrl);
    } catch {
      // ignore
    }
  };

  const toggleLiveBalance = () => {
    setBalanceShown((b) => {
      const next = !b;
      if (next) {
        if (gateToken && !fbUser) {
          fetch('/api/auth/gate-session', {
            headers: {
              'x-gate-token': gateToken,
              'x-device-id': getClientDeviceId(),
            },
          })
            .then((r) => (r.ok ? r.json() : null))
            .then((d) => {
              if (typeof d?.user?.balanceDisplayAllowed === 'boolean') {
                setBalanceDisplayAllowed(d.user.balanceDisplayAllowed);
              }
              if (typeof d?.user?.walletBalance === 'number') {
                setWalletBalance(d.user.walletBalance);
              }
            })
            .catch(() => {});
        } else {
          optionalAuthFetch('/api/bootstrap', { headers: { 'x-guest-id': guestId } })
            .then((r) => r.json())
            .then((d) => {
              if (typeof d.balanceDisplayAllowed === 'boolean') {
                setBalanceDisplayAllowed(d.balanceDisplayAllowed);
              }
              if (typeof d.walletBalance === 'number') setWalletBalance(d.walletBalance);
            })
            .catch(() => {});
        }
      }
      return next;
    });
  };

  // Listen to Firebase Auth state
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFbUser(user);
    });
    return () => unsub();
  }, []);

  // Verify persisted Mobile + Password + Gmail 6-digit OTP gate token on load
  useEffect(() => {
    if (!gateToken) {
      setGateChecking(false);
      setGateUser(null);
      return;
    }
    let cancelled = false;
    setGateChecking(true);
    fetch('/api/auth/gate-session', {
      headers: {
        'x-gate-token': gateToken,
        'x-device-id': getClientDeviceId(),
      },
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled) return;
        if (data?.authenticated && data?.user) {
          setGateUser(data.user as GateUserSessionInfo);
          if (typeof data.user.balanceDisplayAllowed === 'boolean') {
            setBalanceDisplayAllowed(data.user.balanceDisplayAllowed);
          }
          if (typeof data.user.walletBalance === 'number') {
            setWalletBalance(data.user.walletBalance);
          }
        } else {
          setInMemoryGateToken('');
          setGateToken('');
          setGateUser(null);
        }
      })
      .catch(() => {
        if (!cancelled) setGateUser(null);
      })
      .finally(() => {
        if (!cancelled) setGateChecking(false);
      });
    return () => {
      cancelled = true;
    };
  }, [gateToken]);

  // Sync the logged-in user's 16-digit referral card (for Google/Firebase & OTP sessions)
  useEffect(() => {
    if (gateUser?.referralCard4x4) {
      setUserReferralCard(gateUser.referralCard4x4);
      return;
    }
    if (!isUnlocked) {
      setUserReferralCard('');
      return;
    }
    let cancelled = false;
    optionalAuthFetch('/api/platform/accounts/signup-policy')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!cancelled && d?.myContext?.displayCard4x4) {
          setUserReferralCard(String(d.myContext.displayCard4x4));
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isUnlocked, gateUser?.referralCard4x4]);

  // If a user completed fresh authentication after scanning a Company New-Account QR, open Account Opening directly
  useEffect(() => {
    if (qrSignupAction.openNewAccount && isUnlocked && !qrForceGate) {
      setPrefilledRefCode(qrSignupAction.refId || DEFAULT_COMPANY_REF_ID);
      setShowAccountOpening(true);
    }
  }, [qrSignupAction.openNewAccount, qrSignupAction.refId, isUnlocked, qrForceGate]);

  // If a user completed fresh authentication after scanning a Customer Personal QR, open safe Details / Send Money / Cash Out ONLY
  useEffect(() => {
    if (qrCustomerAction.open && qrCustomerAction.targetCode && isUnlocked && !qrForceGate) {
      setCustomerQrLookupCode(qrCustomerAction.targetCode);
      setShowCustomerQr(true);
      setQrCustomerAction({ open: false, targetCode: '' });
    }
  }, [qrCustomerAction.open, qrCustomerAction.targetCode, isUnlocked, qrForceGate]);

  // Load Prachin Connect public config (default-OFF gate + theme/branding)
  useEffect(() => {
    let cancelled = false;
    optionalAuthFetch('/api/connect/public-config')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data) setChatConfig(data as ChatPublicConfig);
      })
      .catch(() => {
        if (!cancelled) setChatConfig(null);
      });
    return () => {
      cancelled = true;
    };
  }, [fbUser]);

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
        if (typeof data.balanceDisplayAllowed === 'boolean') {
          setBalanceDisplayAllowed(data.balanceDisplayAllowed);
        }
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
    Promise.all([
      optionalAuthFetch('/api/platform/public-config').then((r) => (r.ok ? r.json() : null)).catch(() => null),
      optionalAuthFetch('/api/platform/brand-config').then((r) => (r.ok ? r.json() : null)).catch(() => null),
    ])
      .then(([cfg, brandRes]) => {
        if (cancelled) return;
        const brand = brandRes?.brand;
        if (cfg?.branding) {
          const mergedBranding =
            brand && brand.isWhiteLabeled
              ? {
                  ...cfg.branding,
                  appName: brand.appName || brand.displayName || 'PRACHIN 360',
                  headerTitle: brand.headerTitle || brand.displayName || 'PRACHIN 360',
                  chatTitle: brand.chatTitle || brand.displayName || 'PRACHIN 360',
                  logoUrl: brand.logoUrl || cfg.branding.logoUrl || '',
                  contactAddress: brand.address || cfg.branding.contactAddress || '',
                  hotline: brand.supportHotline || cfg.branding.hotline || '',
                }
              : cfg.branding;
          setPublicConfig({ ...cfg, branding: mergedBranding });
        }
        if (brand && brand.isWhiteLabeled) {
          setChatConfig((prev) =>
            prev
              ? {
                  ...prev,
                  chatDisplayName: brand.chatTitle || brand.displayName || prev.chatDisplayName,
                  chatLogoUrl: brand.logoUrl || prev.chatLogoUrl,
                }
              : prev,
          );
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [fbUser?.uid, guestId]);

  useEffect(() => {
    const b = publicConfig?.branding;
    if (!b) return;
    if (b.appName) {
      document.title = `${b.appName} — ${b.slogan || 'ডিজিটাল ও স্বাস্থ্য সেবা'}`;
    }
    if (b.faviconUrl) {
      let link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
      if (!link) {
        link = document.createElement('link');
        link.rel = 'icon';
        document.head.appendChild(link);
      }
      link.href = b.faviconUrl;
    }
    if (b.appIconUrl) {
      let appleLink = document.querySelector<HTMLLinkElement>('link[rel="apple-touch-icon"]');
      if (!appleLink) {
        appleLink = document.createElement('link');
        appleLink.rel = 'apple-touch-icon';
        document.head.appendChild(appleLink);
      }
      appleLink.href = b.appIconUrl;
    }
    if (b.fontFamily) {
      document.body.style.fontFamily = `'${b.fontFamily}', system-ui, -apple-system, sans-serif`;
    }
  }, [publicConfig?.branding]);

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

  // Home page shows featured/selected flagship products only (no clutter from every vendor push).
  // All vendor products appear in Marketplace ("বাজার"), Vendor Shop Pages, and exact Category filters.
  const filteredHomeProducts = useMemo(() => {
    if (activeCatFilter === 'all') {
      const featured = products.filter(
        (p) =>
          p.active !== false &&
          (p.vendorId === 1 || p.discountPercent >= 20),
      );
      return featured.length > 0 ? featured : products.slice(0, 12);
    }
    const cat = SERVICE_CATEGORIES.find((c) => c.id === activeCatFilter);
    const catBn = cat?.titleBn?.toLowerCase() || '';
    const catEn = cat?.titleEn?.toLowerCase() || '';
    return products.filter((p) => {
      const pCat = (p.category || '').toLowerCase();
      return (
        pCat === activeCatFilter.toLowerCase() ||
        (catBn && (pCat.includes(catBn) || catBn.includes(pCat))) ||
        (catEn && (pCat.includes(catEn) || catEn.includes(pCat)))
      );
    });
  }, [products, activeCatFilter]);

  const totalServiceCount = TOTAL_BUILTIN_SERVICES + customServices.filter((c) => c.enabled).length;

  const handleServiceClick = (item: ServiceItem) => {
    switch (item.action) {
      case 'wallet':
        setWalletModal({ txType: item.txType || 'send_money', serviceName: item.bn });
        break;
      case 'chat':
        if (!canAccessChat) {
          setInfoModal(item);
          break;
        }
        setChatSubTab('chats');
        setView('chat');
        window.scrollTo({ top: 0, behavior: 'smooth' });
        break;
      case 'status':
        if (!canAccessChat) {
          setInfoModal(item);
          break;
        }
        setChatSubTab('status');
        setView('chat');
        window.scrollTo({ top: 0, behavior: 'smooth' });
        break;
      case 'call_audio':
        if (!canAccessChat) {
          setInfoModal(item);
          break;
        }
        setChatSubTab('chats');
        setView('chat');
        setPendingCallType('audio');
        window.scrollTo({ top: 0, behavior: 'smooth' });
        break;
      case 'call_video':
        if (!canAccessChat) {
          setInfoModal(item);
          break;
        }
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
        if (item.id === 'vendor_setup' || item.id.startsWith('biz_')) {
          setAutoOpenVendorPortal('onboarding');
        }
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
    idempotencyKey?: string;
  }) => {
    const idempotencyKey =
      payload.idempotencyKey ||
      (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `wt-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`);
    const resp = await optionalAuthFetch('/api/wallet/tx', {
      method: 'POST',
      headers: {
        'x-guest-id': guestId,
        'Idempotency-Key': idempotencyKey,
      },
      body: JSON.stringify({ ...payload, idempotencyKey, guestId }),
    });
    const data = await resp.json();
    if (!resp.ok) throw new Error(data.error || 'লেনদেন ব্যর্থ হয়েছে।');
    if (typeof data.balance === 'number') setWalletBalance(data.balance);
    if (data.transaction && !data.deduplicated) {
      setTransactions((prev) => [data.transaction, ...prev]);
    }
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
    setPreferredChatThread(vendorName);
    setView('chat');
    setPendingChatMsg(`হ্যালো ${vendorName}, আপনার পণ্য সম্পর্কে জানতে চাই।`);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const toBnDigits = (num: number) =>
    String(num).replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[Number(d)]);

  const scrollToCategory = (catId: string) => {
    setServiceSearch('');
    setActiveCatFilter(catId);
    if (view !== 'home' && view !== 'services') {
      setView('home');
    }
    window.setTimeout(() => {
      if (catId === 'all') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      const el = document.getElementById(`cat-${catId}`);
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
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

  const ui3d = publicConfig?.ui3dConfig;
  const activeAccentHex = resolveAccentHex(chatBookColor);

  return (
    <div
      data-ui-3d={ui3d?.enabled ? 'true' : 'false'}
      data-ui-3d-level={ui3d?.intensity || 'medium'}
      data-ui-3d-icons={ui3d?.applyToServiceIcons !== false ? 'true' : 'false'}
      data-ui-3d-cards={ui3d?.applyToCards !== false ? 'true' : 'false'}
      data-ui-3d-hero={ui3d?.applyToHero !== false ? 'true' : 'false'}
      className="min-h-screen w-full max-w-full overflow-x-clip bg-[#f1f2f5] text-[#1D1A22]"
    >
      <PrachinSvgSprite />

      {/* HARD LOGIN GATE (Mobile+Password+Gmail OTP) FOR ALL CUSTOMER ROUTES */}
      {!landingSlug && gateChecking && !fbUser ? (
        <div
          className="min-h-screen w-full flex flex-col items-center justify-center px-6 text-white"
          style={{ background: chatBookColor }}
        >
          <div className="w-20 h-20 rounded-2xl overflow-hidden border-2 border-white/80 shadow-xl bg-[#0b1220] mb-4">
            <img
              src="/assets/prachin-logo-192.png"
              alt="Prachin Chat Book"
              className="w-full h-full object-cover"
            />
          </div>
          <p className="text-base font-extrabold tracking-tight">
            {publicConfig?.branding?.appName || 'Prachin Chat Book'}
          </p>
          <p className="text-xs text-white/85 mt-1">নিরাপদ সেশন যাচাই হচ্ছে...</p>
        </div>
      ) : !landingSlug && (!isUnlocked || qrForceGate) ? (
        <BkashLoginGate
          themeColor={chatBookColor}
          accentHex={activeAccentHex}
          appName={publicConfig?.branding?.appName || 'Prachin Chat Book'}
          initialTab={qrSignupAction.openNewAccount ? 'register' : 'login'}
          companyRefId={qrSignupAction.openNewAccount ? qrSignupAction.refId : ''}
          qrGuardMode={
            qrSignupAction.openNewAccount
              ? 'company_signup'
              : qrCustomerAction.open
                ? 'customer_qr'
                : null
          }
          onUnlocked={(token, user) => {
            setInMemoryGateToken(token);
            setGateToken(token);
            setGateUser(user);
            setQrForceGate(false);
            if (typeof user.balanceDisplayAllowed === 'boolean') {
              setBalanceDisplayAllowed(user.balanceDisplayAllowed);
            }
            if (typeof user.walletBalance === 'number') {
              setWalletBalance(user.walletBalance);
            }
            setChatBookSubScreen('home');
          }}
          onAdminGoogleSignIn={() => {
            setQrForceGate(false);
            void handleSignIn();
          }}
        />
      ) : !landingSlug && view === 'home' ? (
        <BkashChatBookShell
          subScreen={chatBookSubScreen}
          setSubScreen={setChatBookSubScreen}
          appName={publicConfig?.branding?.appName || 'প্রাচীন চ্যাট বুক'}
          companyName={publicConfig?.branding?.companyName || settings.companyName}
          hotline={publicConfig?.branding?.hotline || settings.hotline}
          themeColor={chatBookColor}
          onChangeThemeColor={handleChangeChatBookColor}
          onResetThemeColor={handleResetChatBookColor}
          lang={chatBookLang}
          onChangeLang={handleChangeChatBookLang}
          isSignedIn={isUnlocked}
          isAdmin={isAdmin}
          userName={actorName}
          userPhone={gateUser?.phone || fbUser?.phoneNumber || ''}
          userSubtitle={gateUser?.companyUserId || fbUser?.email || `ID: ${guestId.slice(0, 6)}`}
          avatarPhoto={avatarPhoto}
          onUpdateProfileName={handleUpdateProfileName}
          onUploadAvatarPhoto={handleUploadAvatarPhoto}
          walletBalance={walletBalance}
          balanceShown={balanceShown}
          onToggleBalance={toggleLiveBalance}
          transactions={transactions}
          products={products}
          vendors={vendors}
          sliders={publicConfig?.sliders || []}
          customServices={customServices}
          ui3dEnabled={Boolean(ui3d?.enabled)}
          onOpenWallet={(txType, serviceName) => setWalletModal({ txType, serviceName })}
          onOpenOrders={() => {
            setToolsTab('orders');
            navigateTo('tools');
          }}
          onOpenQr={() => {
            setCustomerQrLookupCode('');
            setShowCustomerQr(true);
          }}
          onOpenMarket={(focus = 'products') => {
            setMarketFocus(focus);
            navigateTo('market');
          }}
          onOpenSupplements={() => navigateTo('supplements')}
          onOpenDoctors={() => navigateTo('doctors')}
          onOpenHealth={() => navigateTo('health')}
          onOpenEntrepreneurKit={() => navigateTo('entrepreneur_kit')}
          onOpenWalletReferral={() => navigateTo('wallet_referral')}
          onOpenAccountOpening={() => {
            setPrefilledRefCode(gateUser?.referralCard4x4 || userReferralCard || '');
            setShowAccountOpening(true);
          }}
          onOpenBuilderTools={() => {
            setToolsTab('builder');
            navigateTo('tools');
          }}
          onOpenProductDetail={(p) => setDetailProduct(p)}
          onOrderProduct={(p) => setOrderProduct(p)}
          onServiceClick={handleServiceClick}
          onSignIn={handleSignIn}
          onSignOut={() => {
            setInMemoryGateToken('');
            setGateToken('');
            setGateUser(null);
            setUserReferralCard('');
            setBalanceDisplayAllowed(false);
            setWalletBalance(0);
            setBalanceShown(false);
            if (fbUser) {
              void logOut();
            }
          }}
          gateToken={gateToken}
          referralCard4x4={gateUser?.referralCard4x4 || userReferralCard}
          balanceDisplayAllowed={balanceDisplayAllowed || isAdmin}
          onFundsUpdated={(bal) => {
            setWalletBalance(bal);
            if (bal > 0) setBalanceDisplayAllowed(true);
          }}
          onOpenCompanySignupQr={() => setShowCompanySignupQr(true)}
          onOpenCustomerQr={() => {
            setCustomerQrLookupCode('');
            setShowCustomerQr(true);
          }}
          onOpenBalancePermissionPanel={() => setShowBalancePermissionModal(true)}
          canAccessChat={canAccessChat}
          renderRealChatModule={() => (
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
              preferredThreadTitle={preferredChatThread}
              onConsumeAutoMessage={() => setPendingChatMsg(null)}
              onOpenProductOrder={(p) => setOrderProduct(p)}
              onStartCallType={pendingCallType}
              onConsumeCallType={() => setPendingCallType(null)}
              chatConfig={chatConfig}
            />
          )}
        />
      ) : (
        <>
          {/* Compact Top Bar for Inner Sub-Views & Public Landing Routes */}
          {!landingSlug && (
            <header
              className="sticky top-0 z-30 text-white px-4 py-3 shadow-xs"
              style={{ background: chatBookColor }}
            >
              <div className="max-w-7xl mx-auto flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={handleGlobalBack}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white/15 hover:bg-white/25 text-xs font-bold"
                >
                  <ArrowLeft className="w-4 h-4" /> পেছনে যান
                </button>
                <span className="font-bold text-sm sm:text-base truncate">
                  {publicConfig?.branding?.appName || 'প্রাচীন চ্যাট বুক'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setChatBookSubScreen('home');
                    setView('home');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white text-xs font-bold shadow-2xs"
                  style={{ color: activeAccentHex }}
                >
                  <Home className="w-3.5 h-3.5" /> হোম
                </button>
              </div>
            </header>
          )}

          {/* Main Content Container for Inner Views */}
          <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-20 space-y-8">
            {loadError && (
              <div className="bg-rose-50 border border-rose-200 text-rose-900 rounded-2xl px-4 py-3 text-sm">
                {loadError}
              </div>
            )}

            {landingSlug ? (
              <PublicLandingPageView
                slug={landingSlug}
                vendorSlug={landingVendorSlug}
                guestId={guestId}
                onBack={() => {
                  setLandingSlug(null);
                  setLandingVendorSlug(undefined);
                  window.history.replaceState({}, '', '/');
                  setView('home');
                }}
                onOrderProduct={(p) => setOrderProduct(p)}
                onOrderSuccess={(ord) => setOrders((prev) => [ord, ...prev])}
                onLiveChat={(msg) => {
                  setLandingSlug(null);
                  setLandingVendorSlug(undefined);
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
                {false && view === 'home' && (
                  <div className="space-y-8">
                    <section className="space-y-4">
                      <div className="flex flex-wrap items-baseline justify-between gap-3">
                        <div>
                          <h2 className="p360-display text-2xl sm:text-3xl font-bold text-[#1D1A22]">
                            {getDynText(publicConfig?.dynamicContent, 'section.products_title', 'পণ্য ও অফার')}
                          </h2>
                          <p className="text-xs sm:text-sm text-[#625C66] mt-0.5">
                            {publicConfig?.branding?.companyName || settings.companyName} · আপনার সংরক্ষিত আসল পণ্যসমূহ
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

                  {/* Global 4/3/2 Product Grid with Strict Category Isolation */}
                  {filteredHomeProducts.length > 0 ? (
                    <div className="product-grid pt-2">
                      {filteredHomeProducts.slice(0, 12).map((p) => {
                        const firstImg = p.imageUrls?.find((u) => typeof u === 'string' && u.trim().length > 0);
                        return (
                          <article
                            key={p.id}
                            className="product-card bg-white rounded-[22px] p-2.5 sm:p-3 shadow-[0_6px_0_#E5DDF5,0_20px_34px_-20px_#4A1780]"
                          >
                            <div className="min-w-0">
                              <button
                                type="button"
                                onClick={() => setDetailProduct(p)}
                                className="product-image w-full rounded-xl bg-[#0B3B36]/5 relative group"
                                aria-label={`${p.name} বিস্তারিত দেখুন`}
                              >
                                {firstImg ? (
                                  <img
                                    src={firstImg}
                                    alt={p.name}
                                    referrerPolicy="no-referrer"
                                  />
                                ) : (
                                  <ProductVisual
                                    name={p.name}
                                    accentTone={p.accentTone}
                                    giftNote={p.giftNote}
                                    discountPercent={p.discountPercent}
                                    className="w-full h-full"
                                  />
                                )}
                                {p.discountPercent > 0 && (
                                  <span className="absolute top-2 right-2 bg-[#FF2E63] text-white text-[10px] font-bold px-2 py-0.5 rounded-md">
                                    {p.discountPercent}% ছাড়
                                  </span>
                                )}
                                <span className="absolute bottom-2 right-2 p-1.5 rounded-lg bg-white/90 text-slate-700 border border-slate-200 shadow-xs opacity-90 group-hover:opacity-100 transition-opacity">
                                  <ZoomIn className="w-3.5 h-3.5" />
                                </span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setDetailProduct(p)}
                                className="text-left w-full text-sm font-bold text-[#1D1A22] hover:text-[#4A1780] mt-2.5 px-1 line-clamp-1 transition-colors"
                              >
                                {p.name}
                              </button>
                              <p className="text-xs text-[#625C66] mt-0.5 px-1 line-clamp-1">
                                {p.shortDesc}
                              </p>
                            </div>
                            <div className="mt-3 pt-2.5 px-1 border-t border-[#E5DDF5] flex items-center justify-between gap-2">
                              <div className="flex items-baseline gap-1.5 min-w-0">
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
                                className="px-3.5 py-1.5 rounded-full bg-[#4A1780] hover:bg-[#310D58] text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
                              >
                                অর্ডার
                              </button>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  ) : activeCatFilter !== 'all' ? (
                    <div className="rounded-2xl border border-dashed border-slate-300 bg-white/70 p-6 text-center text-xs text-slate-500">
                      এই ক্যাটাগরিতে সরাসরি কোনো পণ্য নেই — সংশ্লিষ্ট সেবা বিভাগ দেখতে নিচের তালিকা দেখুন।
                    </div>
                  ) : null}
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
                        ৬টি মেগা প্যাকেজ ও ১০০টি সার্ভিস · প্রশিক্ষণ, ডিলারশিপ ও সার্টিফিকেট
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
                  </div>
                </section>

                {/* Live Super Admin Master Catalog Categories, Subcategories & Services */}
                <CustomerCatalogView
                  onLiveChat={(msg) => {
                    setChatSubTab('chats');
                    navigateTo('chat');
                    setPendingChatMsg(msg);
                  }}
                />

                {/* Complete 12 Categories + 112+ Digital Services & Business Setup Grid */}
                {renderServicesSection(false)}
              </div>
            )}

            {/* ==================== SERVICES VIEW ==================== */}
            {view === 'services' && (
              <div className="space-y-8">
                <CustomerCatalogView
                  onLiveChat={(msg) => {
                    setChatSubTab('chats');
                    navigateTo('chat');
                    setPendingChatMsg(msg);
                  }}
                />
                {renderServicesSection(false)}
              </div>
            )}

            {/* ==================== MULTIVENDOR MARKETPLACE ==================== */}
            {view === 'market' && (
              <MarketplaceView
                products={products}
                setProducts={setProducts}
                vendors={vendors}
                setVendors={setVendors}
                guestId={guestId}
                initialFocus={marketFocus}
                initialVendorSlug={initialVendorSlug}
                onConsumeVendorSlug={() => setInitialVendorSlug(null)}
                autoOpenVendorPortal={autoOpenVendorPortal}
                onConsumeAutoVendorPortal={() => setAutoOpenVendorPortal(null)}
                onOrderProduct={(p) => setOrderProduct(p)}
                onSubmitOrder={handleOrderSubmit}
                onMessageVendor={handleMessageVendor}
                onLiveChat={(msg) => {
                  setPreferredChatThread(null);
                  setChatSubTab('chats');
                  navigateTo('chat');
                  setPendingChatMsg(msg);
                }}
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
            {view === 'chat' &&
              (canAccessChat ? (
                <PrachinWhatsAppCardLock
                  themeColor={chatBookColor}
                  accentHex={activeAccentHex}
                  gateToken={gateToken}
                >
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
                    preferredThreadTitle={preferredChatThread}
                    onConsumeAutoMessage={() => setPendingChatMsg(null)}
                    onOpenProductOrder={(p) => setOrderProduct(p)}
                    onStartCallType={pendingCallType}
                    onConsumeCallType={() => setPendingCallType(null)}
                    chatConfig={chatConfig}
                  />
                </PrachinWhatsAppCardLock>
              ) : (
                <div className="rounded-2xl border border-amber-200 bg-amber-50/80 p-6 sm:p-10 text-center space-y-3 my-4">
                  <MessageCircle className="w-10 h-10 text-amber-700 mx-auto" />
                  <h2 className="text-lg font-bold text-slate-900">চ্যাট সেবা বর্তমানে প্রাইভেট অবস্থায় রয়েছে</h2>
                  <p className="text-sm text-slate-600 max-w-md mx-auto">
                    এই কমিউনিকেশন হাবটি বর্তমানে কেবল অনুমোদিত সুপার অ্যাডমিন ও টেস্টারদের জন্য উন্মুক্ত।{settings.hotline ? <> জরুরি সহায়তায় যোগাযোগ করুন: <strong className="font-mono">{settings.hotline}</strong></> : ''}
                  </p>
                  <button
                    type="button"
                    onClick={() => setView('home')}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0B7A62] hover:bg-[#085E4B] text-white text-sm font-semibold"
                  >
                    হোমে ফিরুন
                  </button>
                </div>
              ))}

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
                pointConversionRateBdt={publicConfig?.pointConversionRateBdt ?? 1}
                onRequireSignIn={handleSignIn}
                onOpenAccountOpening={(refCode) => {
                  setPrefilledRefCode(refCode || '');
                  setShowAccountOpening(true);
                }}
              />
            )}
          </>
        )}

          </main>

          {/* Deep Indigo Footer only on inner/landing views so Home stays pure bKash UI */}
          <footer className="bg-[#1B0B3B] text-[#E6DCFA] mt-12 pt-10 pb-28 md:pb-16 w-full overflow-hidden">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
              <PrachinPartnerRails />
              <div className="pt-6 border-t border-white/15 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="space-y-1">
                  <p className="p360-display text-2xl font-bold text-white">
                    {publicConfig?.branding?.appName || 'প্রাচীন বাজার (Prachin Bazar)'}
                  </p>
                  <p className="text-xs sm:text-sm text-[#E6DCFA]/85">
                    {publicConfig?.branding?.companyName || settings.companyName} · অর্ডার/হটলাইন:{' '}
                    <span className="font-mono">{publicConfig?.branding?.hotline || settings.hotline}</span>
                  </p>
                </div>
                <div className="flex flex-col sm:items-end gap-2">
                  <div className="flex flex-wrap gap-3 text-xs font-semibold">
                    <button
                      type="button"
                      onClick={() =>
                        setLegalDoc({
                          title: 'সচরাচর জিজ্ঞাসা (FAQ)',
                          body:
                            publicConfig?.branding?.faqText ||
                            getDynText(publicConfig?.dynamicContent, 'faq.summary', '১. এক ব্যক্তির জন্য একটি অ্যাকাউন্ট। ২. পয়েন্ট হার সুপার অ্যাডমিন নিয়ন্ত্রিত।'),
                        })
                      }
                      className="hover:text-white underline"
                    >
                      FAQ
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setLegalDoc({
                          title: 'শর্তাবলি (Terms & Conditions)',
                          body:
                            publicConfig?.branding?.termsText ||
                            getDynText(publicConfig?.dynamicContent, 'terms.summary', 'এক-ব্যক্তি এক-অ্যাকাউন্ট নীতিমালা ও ইমিউটেবল লেজার মেনে চলা বাধ্যতামূলক।'),
                        })
                      }
                      className="hover:text-white underline"
                    >
                      Terms
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setLegalDoc({
                          title: 'গোপনীয়তা নীতি (Privacy Policy)',
                          body:
                            publicConfig?.branding?.privacyText ||
                            getDynText(publicConfig?.dynamicContent, 'privacy.summary', 'সকল ব্যক্তিগত মোবাইল নম্বর ও NID হ্যাশ সুরক্ষিতভাবে সংরক্ষিত হয়।'),
                        })
                      }
                      className="hover:text-white underline"
                    >
                      Privacy
                    </button>
                  </div>
                  <span className="text-xs text-[#E6DCFA]/70">
                    {getDynText(
                      publicConfig?.dynamicContent,
                      'footer.copyright',
                      publicConfig?.branding?.footerText || `© ২০২৬ ${settings.appName}`,
                    )}
                  </span>
                </div>
              </div>
            </div>
          </footer>

          {/* Floating Back FAB when scrolled inside inner sub-views */}
          {showBackFab && (
            <button
              type="button"
              onClick={handleGlobalBack}
              className="p360-fab"
              aria-label="পেছনে যান"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>ব্যাক</span>
            </button>
          )}
        </>
      )}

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
                  <p className="text-xs text-[#EFE6FF]/85">
                    ব্যালেন্স দেখতে প্রোফাইল ছবির পাশে <strong>অ্যাকাউন্ট দেখুন</strong> চাপুন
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

            {/* AI Settings Section inside Settings Menu */}
            <div className="rounded-2xl bg-sky-50 border border-sky-200 p-4 space-y-1.5 text-xs">
              <div className="font-extrabold text-sky-950 flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-sky-700 shrink-0" /> AI সেটিংস (এআই)
              </div>
              <p className="text-sky-900 leading-relaxed font-medium">
                ভবিষ্যতে এই AI সেটিংটি অন্য কোথাও সরানো হতে পারে—অ্যাপসের ভেতরেও থাকতে পারে, আবার অ্যাপসের বাইরেও নেওয়া হতে পারে; চূড়ান্ত অবস্থান এখনো নির্ধারিত হয়নি।
              </p>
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
          balanceDisplayAllowed={balanceDisplayAllowed || isAdmin}
          initialCounterparty={walletModal.initialCounterparty || ''}
          transactions={transactions}
          onSubmit={handleWalletSubmit}
          onClose={() => setWalletModal(null)}
        />
      )}

      {detailProduct && (
        <ProductDetailModal
          product={detailProduct}
          allProducts={products}
          onClose={() => setDetailProduct(null)}
          onOrderProduct={(p) => setOrderProduct(p)}
          onSubmitOrder={handleOrderSubmit}
          onLiveChat={(msg) => {
            setPreferredChatThread(null);
            setChatSubTab('chats');
            navigateTo('chat');
            setPendingChatMsg(msg);
          }}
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

      {showCompanySignupQr && (
        <CompanySignupQrModal
          companyName={publicConfig?.branding?.companyName || settings.companyName || 'মেসার্স প্রাচীন কেয়ার লিমিটেড'}
          companyRefId={DEFAULT_COMPANY_REF_ID}
          themeColor={chatBookColor}
          accentHex={activeAccentHex}
          onClose={() => setShowCompanySignupQr(false)}
          onOpenNewAccountForm={(refId) => {
            setPrefilledRefCode(refId);
            setShowAccountOpening(true);
          }}
        />
      )}

      {showCustomerQr && (
        <CustomerQrModal
          myName={actorName}
          myCompanyUserId={gateUser?.companyUserId || ''}
          myCardNumber4x4={gateUser?.referralCard4x4 || userReferralCard}
          themeColor={chatBookColor}
          accentHex={activeAccentHex}
          gateToken={gateToken}
          initialTab={customerQrLookupCode ? 'scan' : 'my_qr'}
          initialLookupCode={customerQrLookupCode}
          onClose={() => {
            setShowCustomerQr(false);
            setCustomerQrLookupCode('');
          }}
          onSendMoney={(targetCode, recipientName) => {
            setShowCustomerQr(false);
            setCustomerQrLookupCode('');
            setWalletModal({
              txType: 'send_money',
              serviceName: `সেন্ড মানি: ${recipientName}`,
              initialCounterparty: targetCode,
            });
          }}
          onCashOut={(targetCode, recipientName) => {
            setShowCustomerQr(false);
            setCustomerQrLookupCode('');
            setWalletModal({
              txType: 'cash_out',
              serviceName: `ক্যাশ আউট: ${recipientName}`,
              initialCounterparty: targetCode,
            });
          }}
        />
      )}

      {showBalancePermissionModal && (
        <BalancePermissionModal
          gateToken={gateToken}
          themeColor={chatBookColor}
          onClose={() => setShowBalancePermissionModal(false)}
        />
      )}

      {showCalc && <CalculatorModal onClose={() => setShowCalc(false)} />}
      {showSplit && <SplitBillModal onClose={() => setShowSplit(false)} />}
      {showSavingGoal && <SavingGoalModal onClose={() => setShowSavingGoal(false)} />}

      {healthTitle && (
        <HealthModal
          title={healthTitle}
          chatEnabled={canAccessChat}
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
              {infoModal.desc || 'প্রাচীন ৩৬০° ডিজিটাল ওয়েব ও সুপার অ্যাপ সেবা মডিউল।'}
            </p>
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-xs text-slate-600 space-y-1">
              {settings.hotline && <p>যোগাযোগের নম্বর: {settings.hotline}</p>}
              <p>
                {canAccessChat
                  ? 'সরাসরি সহায়তা ও অর্ডারের জন্য নিচের চ্যাট বাটনে ক্লিক করুন।'
                  : 'লাইভ চ্যাট বর্তমানে প্রাইভেট অবস্থায় রয়েছে।'}
              </p>
            </div>
            <div className="flex gap-2">
              {canAccessChat && (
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
              )}
              <button
                type="button"
                onClick={() => setInfoModal(null)}
                className={`${canAccessChat ? 'px-5' : 'flex-1'} py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-sm font-semibold`}
              >
                বন্ধ
              </button>
            </div>
          </div>
        </ModalFrame>
      )}
      {legalDoc && (
        <ModalFrame title={legalDoc.title} subtitle="প্রাচীন ৩৬০° অফিসিয়াল তথ্য" onClose={() => setLegalDoc(null)}>
          <div className="space-y-4">
            <p className="text-sm text-slate-700 whitespace-pre-line leading-relaxed">{legalDoc.body}</p>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setLegalDoc(null)}
                className="px-5 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold"
              >
                বন্ধ করুন
              </button>
            </div>
          </div>
        </ModalFrame>
      )}

      <AccountOpeningModal
        isOpen={showAccountOpening}
        onClose={() => setShowAccountOpening(false)}
        isSignedIn={Boolean(fbUser)}
        currentReferralId={prefilledRefCode}
      />

      {/* Floating AI Agent kept for inner views so Home matches clean bKash UI */}
      {view !== 'home' && (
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
      )}
    </div>
  );
}
