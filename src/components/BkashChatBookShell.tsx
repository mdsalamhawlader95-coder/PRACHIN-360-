import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Award,
  Banknote,
  Bot,
  Briefcase,
  Building2,
  Camera,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronLeft,
  Compass,
  Copy,
  Eye,
  EyeOff,
  Flame,
  Gamepad2,
  Globe,
  Headphones,
  Heart,
  Home,
  IdCard,
  Info,
  Landmark,
  Layers,
  Lightbulb,
  LogIn,
  LogOut,
  Mail,
  MapPin,
  MessageCircle,
  MoreVertical,
  Nfc,
  Paperclip,
  Phone,
  PiggyBank,
  PlusCircle,
  QrCode,
  Receipt,
  RotateCcw,
  Search,
  Send,
  Settings,
  Shield,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
  Sparkles,
  Store,
  Ticket,
  TrendingUp,
  Trees,
  Truck,
  Tv,
  User,
  Users,
  Video,
  Wallet,
  X,
  Zap,
} from 'lucide-react';
import {
  SERVICE_CATEGORIES,
  type ProductDTO,
  type ServiceItem,
  type VendorDTO,
  type WalletTxDTO,
} from '../data/services.ts';
import {
  BKASH_EXTRA_COLORS,
  BKASH_PRIMARY_COLORS,
  CATEGORY_SYSTEM_ITEMS,
  DEFAULT_CHATBOOK_COLOR,
  resolveAccentHex,
  trLabel,
  type ChatBookLang,
} from '../lib/chatBookLocale.ts';
import type { ContentSliderDTO } from './admin/adminTypes.ts';
import { ProductVisual } from './ProductVisual.tsx';
import { getClientDeviceId } from '../lib/firebase.ts';
import { PrachinWhatsAppCardLock } from './PrachinWhatsAppCardLock.tsx';
import { CustomerDpsDashboard } from './CustomerDpsDashboard.tsx';

export type ChatBookSubScreen =
  | 'home'
  | 'search'
  | 'chatbook'
  | 'boost'
  | 'history'
  | 'settings'
  | 'ai_settings'
  | 'categories'
  | 'theme'
  | 'lang'
  | 'profile'
  | 'item_note'
  | 'dps';

interface LocalNoteItem {
  id: string;
  label: string;
}

const PREFERENCE_ITEMS: LocalNoteItem[] = [
  { id: 'limit', label: 'লিমিট (Transaction Limit)' },
  { id: 'care', label: 'গ্রাহক সেবা (Customer Care)' },
  { id: 'map', label: 'ম্যাপ (Nearby Store & Agent)' },
  { id: 'update_info', label: 'তথ্য হালনাগাদ (Update Info)' },
  { id: 'nominee', label: 'নমিনির তথ্য (Nominee Info)' },
  { id: 'about', label: 'চ্যাট বুক নিয়ে জানুন' },
  { id: 'refer_app', label: 'রেফার অ্যাপ (Refer App)' },
  { id: 'virtual_assistant', label: 'ভার্চুয়াল অ্যাসিস্টেন্ট' },
  { id: 'one_tap', label: 'এক ট্যাপ লেনদেন' },
  { id: 'nfc', label: 'NFC পেমেন্ট' },
  { id: 'saved_card', label: 'সেভ করা কার্ড' },
  { id: 'linked_apps', label: 'লিংকড অ্যাপস' },
  { id: 'biometric', label: 'টাচ/ফেস আইডি' },
  { id: 'notifications', label: 'নোটিফিকেশন' },
  { id: 'update_phone', label: 'নাম্বার আপডেট' },
  { id: 'others', label: 'অন্যান্য সেবা' },
  { id: 'offer_2gb', label: '২ জিবি ইন্টারনেট অফার' },
  { id: 'offer_1000', label: '৳১,০০০ ডিসকাউন্ট অফার' },
  { id: 'offer_200', label: '৳২০০ ডিসকাউন্ট অফার' },
  { id: 'self_recharge', label: 'নিজ নাম্বারে রিচার্জ' },
  { id: 'fav_number', label: 'প্রিয় নাম্বার' },
];

export interface BkashChatBookShellProps {
  subScreen: ChatBookSubScreen;
  setSubScreen: (s: ChatBookSubScreen) => void;
  appName: string;
  companyName: string;
  hotline: string;
  themeColor: string;
  onChangeThemeColor: (val: string) => void;
  onResetThemeColor: () => void;
  lang: ChatBookLang;
  onChangeLang: (l: ChatBookLang) => void;
  isSignedIn: boolean;
  isAdmin: boolean;
  userName: string;
  userPhone: string;
  userSubtitle: string;
  avatarPhoto: string;
  onUpdateProfileName: (name: string) => void;
  onUploadAvatarPhoto: (dataUrl: string) => void;
  walletBalance: number;
  balanceShown: boolean;
  onToggleBalance: () => void;
  transactions: WalletTxDTO[];
  products: ProductDTO[];
  vendors: VendorDTO[];
  sliders: ContentSliderDTO[];
  customServices: Array<{
    id: number;
    categoryId: string;
    nameBn: string;
    nameEn: string;
    iconKey: string;
    url: string;
    notes: string;
    badge: string;
    enabled: boolean;
  }>;
  ui3dEnabled: boolean;
  onOpenWallet: (txType: string, serviceName: string) => void;
  onOpenOrders: () => void;
  onOpenQr: () => void;
  onOpenMarket: (focus?: 'products' | 'vendors') => void;
  onOpenSupplements: () => void;
  onOpenDoctors: () => void;
  onOpenHealth: () => void;
  onOpenEntrepreneurKit: () => void;
  onOpenWalletReferral: () => void;
  onOpenAccountOpening: () => void;
  onOpenBuilderTools: () => void;
  onOpenProductDetail: (product: ProductDTO) => void;
  onOrderProduct: (product: ProductDTO) => void;
  onServiceClick: (item: ServiceItem) => void;
  onSignIn: () => void;
  onSignOut: () => void;
  canAccessChat: boolean;
  renderRealChatModule: () => React.ReactNode;
  gateToken?: string;
  referralCard4x4?: string;
  balanceDisplayAllowed?: boolean;
  onFundsUpdated?: (newWalletBalance: number) => void;
  onOpenCompanySignupQr?: () => void;
  onOpenCustomerQr?: () => void;
  onOpenBalancePermissionPanel?: () => void;
}

export function BkashChatBookShell(props: BkashChatBookShellProps) {
  const {
    subScreen,
    setSubScreen,
    appName,
    hotline,
    themeColor,
    onChangeThemeColor,
    onResetThemeColor,
    lang,
    onChangeLang,
    isSignedIn,
    isAdmin,
    userName,
    userPhone,
    userSubtitle,
    avatarPhoto,
    onUpdateProfileName,
    onUploadAvatarPhoto,
    walletBalance,
    balanceShown,
    onToggleBalance,
    transactions,
    products,
    vendors,
    sliders,
    customServices,
    ui3dEnabled,
    onOpenWallet,
    onOpenOrders,
    onOpenQr,
    onOpenMarket,
    onOpenSupplements,
    onOpenDoctors,
    onOpenHealth,
    onOpenEntrepreneurKit,
    onOpenWalletReferral,
    onOpenAccountOpening,
    onOpenBuilderTools,
    onOpenProductDetail,
    onOrderProduct,
    onServiceClick,
    onSignIn,
    onSignOut,
    canAccessChat,
    renderRealChatModule,
  } = props;

  const [menuOpen, setMenuOpen] = useState(false);
  const [moreExpanded, setMoreExpanded] = useState(false);
  const [showExtraColors, setShowExtraColors] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [editingName, setEditingName] = useState(false);
  const [draftName, setDraftName] = useState(userName);
  const [copiedRefCard, setCopiedRefCard] = useState(false);
  const [activeNoteKey, setActiveNoteKey] = useState<string>('limit');
  const [noteInput, setNoteInput] = useState('');
  const [notesMap, setNotesMap] = useState<Record<string, string[]>>(() => {
    try {
      return JSON.parse(localStorage.getItem('pcb_notes_v1') || '{}');
    } catch {
      return {};
    }
  });
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);

  // Fallback preview chat state when public preview visitor explores Chatbook without private gateway
  const [chatTab, setChatTab] = useState<0 | 1 | 2 | 3>(0);
  const [activeChatRoom, setActiveChatRoom] = useState<number | null>(null);
  const [localChats, setLocalChats] = useState<Array<{ title: string; messages: string[] }>>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('pcb_local_chats') || 'null');
      if (Array.isArray(saved) && saved.length > 0) return saved;
    } catch {
      // ignore
    }
    return [
      { title: 'প্রাচীন কেয়ার গ্রাহক সেবা', messages: ['আসসালামু আলাইকুম! প্রাচীন চ্যাট বুকে স্বাগতম। কীভাবে সাহায্য করতে পারি?'] },
    ];
  });
  const [localUpdates, setLocalUpdates] = useState<string[]>(['প্রাচীন ৩৬০ উদ্যোক্তা কিট ও মাল্টিভেন্ডর সেবা চালু হয়েছে।']);
  const [localGroups, setLocalGroups] = useState<string[]>(['উদ্যোক্তা কমিউনিটি', 'স্বাস্থ্য পরামর্শ']);
  const [localCalls, setLocalCalls] = useState<string[]>([]);
  const [chatInput, setChatInput] = useState('');

  // Atomic Fund-to-Fund Point Transfer modal state
  const [showTransferModal, setShowTransferModal] = useState(false);
  const [fundsList, setFundsList] = useState<Array<{ id: string; labelBn: string; balance: number }>>([]);
  const [fromFundId, setFromFundId] = useState('wallet_balance');
  const [toFundId, setToFundId] = useState('available_points');
  const [transferPoints, setTransferPoints] = useState('');
  const [transferBusy, setTransferBusy] = useState(false);
  const [transferMsg, setTransferMsg] = useState('');
  const [transferErr, setTransferErr] = useState('');

  const openPointTransferModal = async () => {
    setTransferErr('');
    setTransferMsg('');
    setShowTransferModal(true);
    try {
      const headers: Record<string, string> = {};
      if (props.gateToken) {
        headers['x-gate-token'] = props.gateToken;
        headers['x-device-id'] = getClientDeviceId();
      }
      const res = await fetch('/api/wallet/funds', { headers });
      if (res.ok) {
        const d = await res.json();
        if (Array.isArray(d.funds)) setFundsList(d.funds);
      }
    } catch {
      // Fallback handled cleanly
    }
  };

  const submitPointTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    setTransferErr('');
    setTransferMsg('');
    const pts = Math.round(Number(transferPoints));
    if (!Number.isFinite(pts) || pts <= 0) {
      setTransferErr('সঠিক পয়েন্ট সংখ্যা লিখুন।');
      return;
    }
    setTransferBusy(true);
    try {
      const idempotencyKey = `f2f-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'Idempotency-Key': idempotencyKey,
      };
      if (props.gateToken) {
        headers['x-gate-token'] = props.gateToken;
        headers['x-device-id'] = getClientDeviceId();
      }
      const res = await fetch('/api/wallet/transfer-points', {
        method: 'POST',
        headers,
        body: JSON.stringify({ fromFundId, toFundId, points: pts, idempotencyKey }),
      });
      const d = await res.json();
      if (!res.ok) {
        setTransferErr(d.error || 'পয়েন্ট ট্রান্সফার ব্যর্থ হয়েছে।');
        return;
      }
      setTransferMsg(`সফলভাবে ${pts} পয়েন্ট ট্রান্সফার হয়েছে!`);
      setTransferPoints('');
      if (d.balances && typeof d.balances.wallet_balance === 'number') {
        props.onFundsUpdated?.(d.balances.wallet_balance);
      }
      const fRes = await fetch('/api/wallet/funds', {
        headers: props.gateToken
          ? { 'x-gate-token': props.gateToken, 'x-device-id': getClientDeviceId() }
          : {},
      });
      if (fRes.ok) {
        const fd = await fRes.json();
        if (Array.isArray(fd.funds)) setFundsList(fd.funds);
      }
    } catch {
      setTransferErr('সার্ভারের সাথে সংযোগ ব্যর্থ হয়েছে।');
    } finally {
      setTransferBusy(false);
    }
  };

  const promoTrackRef = useRef<HTMLDivElement | null>(null);
  const accentHex = useMemo(() => resolveAccentHex(themeColor), [themeColor]);
  const rtlDir = lang === 'ar' ? 'rtl' : 'ltr';

  const saveNotesMap = (next: Record<string, string[]>) => {
    setNotesMap(next);
    try {
      localStorage.setItem('pcb_notes_v1', JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const handleSaveNote = (e: React.FormEvent) => {
    e.preventDefault();
    const t = noteInput.trim();
    if (!t) return;
    const prev = notesMap[activeNoteKey] || [];
    saveNotesMap({ ...notesMap, [activeNoteKey]: [t, ...prev] });
    setNoteInput('');
  };

  const openNoteItem = (id: string) => {
    setMenuOpen(false);
    setActiveNoteKey(id);
    setSubScreen('item_note');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handlePhotoFile = (file?: File | null) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = 200;
        canvas.height = 200;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        const m = Math.min(img.width, img.height);
        ctx.drawImage(
          img,
          (img.width - m) / 2,
          (img.height - m) / 2,
          m,
          m,
          0,
          0,
          200,
          200,
        );
        onUploadAvatarPhoto(canvas.toDataURL('image/jpeg', 0.85));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  };

  const primaryActions = [
    { id: 'send', label: trLabel('সেন্ড মানি', lang), icon: Send, color: '#e0146e', onClick: () => onOpenWallet('send_money', 'সেন্ড মানি') },
    { id: 'recharge', label: trLabel('মোবাইল রিচার্জ', lang), icon: Smartphone, color: '#2e7d5b', onClick: () => onOpenWallet('recharge', 'মোবাইল রিচার্জ') },
    { id: 'cashout', label: trLabel('ক্যাশ আউট', lang), icon: Banknote, color: '#00838f', onClick: () => onOpenWallet('cash_out', 'ক্যাশ আউট') },
    { id: 'payment', label: trLabel('পেমেন্ট', lang), icon: ShoppingBag, color: '#e8710a', onClick: () => onOpenWallet('merchant_pay', 'পেমেন্ট') },
    { id: 'add_money', label: trLabel('অ্যাড মানি', lang), icon: PlusCircle, color: '#7b3fa0', onClick: () => onOpenWallet('add_money', 'অ্যাড মানি') },
    { id: 'point_transfer', label: trLabel('পয়েন্ট ট্রান্সফার', lang), icon: ArrowLeftRight, color: '#0b4da2', onClick: () => openPointTransferModal() },
    { id: 'pay_bill', label: trLabel('পে বিল', lang), icon: Lightbulb, color: '#5d6d63', onClick: () => onOpenWallet('pay_bill', 'পে বিল') },
    { id: 'delivery', label: trLabel('ডেলিভারি', lang), icon: Truck, color: '#1565c0', onClick: () => onOpenOrders() },
  ];

  const secondaryServices = [
    { id: 'ticket', label: 'টিকেট ও ট্রাভেল', icon: Ticket, color: '#1557b0', onClick: () => openNoteItem('others') },
    { id: 'plan', label: 'রিচার্জ প্ল্যান', icon: Zap, color: '#e0146e', onClick: () => onOpenWallet('recharge', 'রিচার্জ প্ল্যান') },
    { id: 'operator', label: 'মোবাইল অপারেটর', icon: Phone, color: '#00838f', onClick: () => onOpenWallet('recharge', 'মোবাইল অপারেটর') },
    { id: 'tax', label: 'ট্যাক্স', icon: Receipt, color: '#c25100', onClick: () => onOpenWallet('pay_bill', 'ট্যাক্স ও সরকারি ফি') },
    { id: 'bank', label: 'ব্যাংক ট্রান্সফার', icon: Landmark, color: '#6a2c91', onClick: () => onOpenWallet('fund_transfer', 'ব্যাংক ট্রান্সফার') },
    { id: 'subs', label: 'সাবস্ক্রিপশন', icon: Tv, color: '#2e7d5b', onClick: () => onOpenWallet('pay_bill', 'সাবস্ক্রিপশন') },
    { id: 'deen', label: 'দ্বীন', icon: Compass, color: '#0b7a4b', onClick: () => openNoteItem('others') },
    { id: 'forest', label: 'প্রাচীন বন', icon: Trees, color: '#166534', onClick: () => onOpenSupplements() },
    { id: 'insurance', label: 'ডিপিএস ও মৃত্যু বীমা', icon: ShieldCheck, color: '#0b7a4b', onClick: () => setSubScreen('dps') },
    { id: 'shopping', label: 'শপিং', icon: ShoppingBag, color: '#e8710a', onClick: () => onOpenMarket('products') },
    { id: 'invest', label: 'বিনিয়োগ শিক্ষা', icon: TrendingUp, color: '#7b3fa0', onClick: () => onOpenEntrepreneurKit() },
    { id: 'games', label: 'গেমস', icon: Gamepad2, color: '#1565c0', onClick: () => openNoteItem('others') },
  ];

  // Unified search across 20 Category System items + 112 services + real DB products & vendors
  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const matchedCategories = CATEGORY_SYSTEM_ITEMS.filter(
      (c) => !q || c.labelBn.toLowerCase().includes(q) || c.subtitleBn.toLowerCase().includes(q),
    );
    const allBuiltIn = SERVICE_CATEGORIES.flatMap((c) =>
      c.items.map((it) => ({ ...it, catTitle: c.titleBn })),
    );
    const activeCustom: Array<ServiceItem & { catTitle: string }> = customServices
      .filter((cs) => cs.enabled)
      .map((cs) => ({
        id: `custom_${cs.id}`,
        bn: cs.nameBn,
        en: cs.nameEn,
        icon: cs.iconKey || 'Store',
        action: cs.url ? ('link' as const) : ('info' as const),
        desc: cs.notes || 'কাস্টম সার্ভিস',
        url: cs.url,
        catTitle: 'কাস্টম সার্ভিস',
      }));
    const matchedServices = [...allBuiltIn, ...activeCustom]
      .filter(
        (s) =>
          !q ||
          s.bn.toLowerCase().includes(q) ||
          s.en.toLowerCase().includes(q) ||
          (s.desc || '').toLowerCase().includes(q),
      )
      .slice(0, q ? 24 : 8);

    const matchedProducts = products
      .filter(
        (p) =>
          p.active !== false &&
          (!q || p.name.toLowerCase().includes(q) || p.category.toLowerCase().includes(q)),
      )
      .slice(0, q ? 12 : 4);

    const matchedVendors = vendors
      .filter(
        (v) =>
          !q ||
          v.shopNameBn.toLowerCase().includes(q) ||
          v.category.toLowerCase().includes(q),
      )
      .slice(0, q ? 10 : 4);

    return { matchedCategories, matchedServices, matchedProducts, matchedVendors };
  }, [searchQuery, customServices, products, vendors]);

  const promoBanners = useMemo(() => {
    const adminSlides = sliders
      .filter((s) => s.active && s.sliderType !== 'notification_ticker')
      .map((s) => ({
        id: `sl-${s.id}`,
        title: s.title,
        subtitle: s.subtitle || 'বিশেষ অফার',
        imageUrl: s.imageUrl,
        badge: s.badgeText || 'অফার',
        bg: '#064e3b',
        onClick: () => {
          if (s.linkType === 'health') onOpenHealth();
          else if (s.linkType === 'doctors') onOpenDoctors();
          else onOpenMarket('products');
        },
      }));
    const flagshipProds = products
      .filter((p) => p.active !== false)
      .slice(0, 3)
      .map((p) => ({
        id: `pr-${p.id}`,
        title: p.name,
        subtitle: `৳${p.price}${p.oldPrice > p.price ? ` (আগে ৳${p.oldPrice})` : ''} · ${p.shortDesc}`,
        imageUrl: p.imageUrls?.find((u) => u && u.trim()) || '',
        badge: p.discountPercent > 0 ? `${p.discountPercent}% ছাড়` : 'পণ্য',
        bg: '#063b2e',
        onClick: () => onOpenProductDetail(p),
      }));
    if (adminSlides.length > 0 || flagshipProds.length > 0) {
      return [...adminSlides, ...flagshipProds];
    }
    return [
      {
        id: 'promo-kit',
        title: 'প্রাচীন ৩৬০ উদ্যোক্তা কিট',
        subtitle: '৬টি মেগা প্যাকেজ ও ১০০টি সার্ভিস একসাথে শুরু করুন',
        imageUrl: '',
        badge: 'উদ্যোক্তা',
        bg: '#0b7a4b',
        onClick: () => onOpenEntrepreneurKit(),
      },
      {
        id: 'promo-sup',
        title: '১০০টি অর্গানিক ফুড সাপ্লিমেন্ট',
        subtitle: 'সরাসরি প্রোডাক্ট ডোজ, উপাদান ও হোম ডেলিভারি',
        imageUrl: '',
        badge: 'স্বাস্থ্য',
        bg: '#0f4c5c',
        onClick: () => onOpenSupplements(),
      },
    ];
  }, [sliders, products, onOpenHealth, onOpenDoctors, onOpenMarket, onOpenProductDetail, onOpenEntrepreneurKit, onOpenSupplements]);

  const scrollPromo = (dir: -1 | 1) => {
    const el = promoTrackRef.current;
    if (!el) return;
    el.scrollBy({ left: dir * Math.max(280, el.clientWidth * 0.85), behavior: 'smooth' });
  };

  const handleCategorySystemClick = (catId: string, kind: 'view' | 'service_cat', target: string) => {
    if (kind === 'view') {
      if (target === 'home') {
        setSelectedCategoryId(null);
        setSubScreen('home');
      } else if (target === 'market') onOpenMarket('products');
      else if (target === 'supplements') onOpenSupplements();
      else if (target === 'doctors') onOpenDoctors();
      else if (target === 'health') onOpenHealth();
      else if (target === 'services') {
        setSelectedCategoryId('all');
        setSubScreen('categories');
      }
      return;
    }
    setSelectedCategoryId(selectedCategoryId === target ? null : target);
  };

  const renderTopSubBar = (title: string, extraRight?: React.ReactNode) => (
    <header
      className="sticky top-0 z-30 text-white px-4 py-3 flex items-center gap-3 shadow-xs pcb-hero-3d"
      style={{ background: themeColor }}
    >
      <button
        type="button"
        onClick={() => setSubScreen('home')}
        className="w-10 h-10 min-w-[40px] min-h-[40px] rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center transition-colors"
        aria-label="পেছনে যান"
      >
        <ArrowLeft className="w-5 h-5" />
      </button>
      <h1 className="flex-1 text-base sm:text-lg font-bold truncate">{trLabel(title, lang)}</h1>
      {extraRight}
      <button
        type="button"
        onClick={() => setSubScreen('search')}
        className="w-10 h-10 min-w-[40px] min-h-[40px] rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center transition-colors"
        aria-label="সার্চ"
      >
        <Search className="w-5 h-5" />
      </button>
      <button
        type="button"
        onClick={() => setMenuOpen((m) => !m)}
        className="w-10 h-10 min-w-[40px] min-h-[40px] rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center transition-colors"
        aria-label="মেনু"
      >
        <MoreVertical className="w-5 h-5" />
      </button>
    </header>
  );

  const activeCategoryServices = useMemo(() => {
    if (!selectedCategoryId) return [];
    if (selectedCategoryId === 'all') {
      return SERVICE_CATEGORIES;
    }
    return SERVICE_CATEGORIES.filter((c) => c.id === selectedCategoryId);
  }, [selectedCategoryId]);

  return (
    <div
      dir={rtlDir}
      className="min-h-screen w-full bg-[#f1f2f5] text-slate-900 pb-20 lg:pb-8 relative"
      style={
        {
          '--pcb-accent': accentHex,
          '--pcb-bg': themeColor,
        } as React.CSSProperties
      }
    >
      {/* ==================== POPOVER ⋮ MENU ==================== */}
      {menuOpen && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setMenuOpen(false)} />
          <div className="fixed right-3 sm:right-6 top-16 z-50 w-64 max-h-[78vh] overflow-y-auto thin-scroll bg-white rounded-2xl shadow-2xl border border-slate-200 py-2 text-sm text-slate-800">
            <div className="px-4 py-2 border-b border-slate-100 flex items-center justify-between">
              <span className="font-bold text-xs text-slate-500">{appName}</span>
              <button
                type="button"
                onClick={() => setMenuOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700"
                aria-label="বন্ধ"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {[
              { icon: Settings, label: trLabel('সেটিং', lang), onClick: () => setSubScreen('settings') },
              { icon: Bot, label: 'AI সেটিংস (এআই)', onClick: () => setSubScreen('ai_settings') },
              { icon: Layers, label: trLabel('ক্যাটাগরি', lang), onClick: () => setSubScreen('categories') },
              { icon: User, label: trLabel('প্রোফাইল', lang), onClick: () => setSubScreen('profile') },
              { icon: Store, label: trLabel('আমার ব্যবসা', lang), onClick: () => onOpenMarket('vendors') },
              { icon: Receipt, label: trLabel('স্টেটমেন্ট', lang), onClick: () => setSubScreen('history') },
              { icon: Briefcase, label: 'উদ্যোক্তা কিট', onClick: () => onOpenEntrepreneurKit() },
              { icon: Wallet, label: 'ওয়ালেট ও রেফারেল', onClick: () => onOpenWalletReferral() },
              { icon: ShieldCheck, label: 'ডিপিএস ও মৃত্যু বীমা', onClick: () => setSubScreen('dps') },
              { icon: Headphones, label: 'গ্রাহক সেবা', onClick: () => openNoteItem('care') },
              { icon: MapPin, label: 'ম্যাপ', onClick: () => openNoteItem('map') },
              { icon: Info, label: 'তথ্য হালনাগাদ', onClick: () => openNoteItem('update_info') },
              { icon: IdCard, label: 'নমিনির তথ্য', onClick: () => openNoteItem('nominee') },
              { icon: Compass, label: 'চ্যাট বুক নিয়ে জানুন', onClick: () => openNoteItem('about') },
              { icon: Users, label: 'রেফার অ্যাপ', onClick: () => onOpenAccountOpening() },
              ...(props.onOpenCompanySignupQr
                ? [{ icon: QrCode, label: 'কোম্পানি অ্যাকাউন্ট QR', onClick: () => props.onOpenCompanySignupQr?.() }]
                : []),
              ...(props.onOpenCustomerQr
                ? [{ icon: QrCode, label: 'আমার ব্যক্তিগত QR কোড', onClick: () => props.onOpenCustomerQr?.() }]
                : []),
              ...(isAdmin && props.onOpenBalancePermissionPanel
                ? [{ icon: Users, label: 'কাস্টমার অ্যাকাউন্ট (Admin)', onClick: () => props.onOpenBalancePermissionPanel?.() }]
                : []),
              { icon: Bot, label: 'ভার্চুয়াল অ্যাসিস্টেন্ট', onClick: () => openNoteItem('virtual_assistant') },
            ].map((row) => {
              const Icon = row.icon;
              return (
                <button
                  key={row.label}
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    row.onClick();
                  }}
                  className="w-full px-4 py-2.5 text-left hover:bg-slate-50 flex items-center gap-3 transition-colors"
                >
                  <Icon className="w-4 h-4 shrink-0" style={{ color: accentHex }} />
                  <span className="truncate font-medium">{row.label}</span>
                </button>
              );
            })}

            {isAdmin && (
              <a
                href="/admin/prachin-unified"
                onClick={() => setMenuOpen(false)}
                className="mx-2 my-1.5 px-3 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 font-bold text-xs flex items-center gap-2 hover:bg-amber-100"
              >
                <Shield className="w-4 h-4 shrink-0" /> সুপার অ্যাডমিন পোর্টাল
              </a>
            )}

            <div className="border-t border-slate-100 mt-1 pt-1">
              {isSignedIn ? (
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onSignOut();
                  }}
                  className="w-full px-4 py-2.5 text-left text-rose-600 hover:bg-rose-50 font-semibold flex items-center gap-3"
                >
                  <LogOut className="w-4 h-4" /> লগ আউট
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onSignIn();
                  }}
                  className="w-full px-4 py-2.5 text-left font-semibold flex items-center gap-3 hover:bg-slate-50"
                  style={{ color: accentHex }}
                >
                  <LogIn className="w-4 h-4" /> গুগল লগইন করুন
                </button>
              )}
            </div>
          </div>
        </>
      )}

      {/* ==================== HOME SCREEN (BKASH HERO + SHEET ON MOBILE & DESKTOP) ==================== */}
      {subScreen === 'home' && (
        <>
          {/* bKash Hero Top Band */}
          <header
            className="text-white pt-4 pb-14 px-4 sm:px-6 lg:px-8 pcb-hero-3d transition-colors duration-300"
            style={{ background: themeColor }}
          >
            <div className="max-w-6xl mx-auto">
              <div className="flex items-center justify-between gap-3">
                {/* Left: User Avatar + Name + Tap for Balance */}
                <div className="flex items-center gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={() => setSubScreen('profile')}
                    className="w-[52px] h-[52px] min-w-[52px] rounded-full bg-white text-slate-700 overflow-hidden border-2 border-white/80 shadow-xs flex items-center justify-center shrink-0 hover:scale-105 transition-transform"
                    aria-label="প্রোফাইল খুলুন"
                  >
                    {avatarPhoto ? (
                      <img src={avatarPhoto} alt={userName} className="w-full h-full object-cover" />
                    ) : (
                      <img
                        src="/assets/prachin-logo-192.png"
                        alt={appName}
                        className="w-full h-full object-cover"
                      />
                    )}
                  </button>

                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-base sm:text-lg leading-tight truncate">
                        {userName}
                      </span>
                      {ui3dEnabled && (
                        <span className="text-[10px] font-bold bg-white/20 px-1.5 py-0.5 rounded text-white">
                          3D
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={onToggleBalance}
                      className="mt-1 inline-flex items-center gap-2 bg-white text-slate-900 rounded-full p-1 pr-3 text-xs sm:text-sm font-semibold shadow-xs active:scale-95 transition-transform"
                      aria-label="অ্যাকাউন্ট দেখুন"
                    >
                      <span
                        className="px-2.5 py-0.5 rounded-full text-white font-bold text-xs"
                        style={{ background: themeColor }}
                      >
                        ৳
                      </span>
                      <span className="font-mono tabular-nums">
                        {balanceShown
                          ? props.balanceDisplayAllowed === false
                            ? 'অনুমতি সাপেক্ষে (০-০-০)'
                            : `${walletBalance.toLocaleString('en-US')}.00`
                          : trLabel('অ্যাকাউন্ট দেখুন', lang)}
                      </span>
                      {balanceShown ? (
                        <EyeOff className="w-3.5 h-3.5 text-slate-400" />
                      ) : (
                        <Eye className="w-3.5 h-3.5 text-slate-400" />
                      )}
                    </button>
                  </div>
                </div>

                {/* Desktop inline nav bar (hidden on mobile, clean full-viewport UX on computer) */}
                <nav
                  className="hidden lg:flex items-center gap-1 bg-white/15 backdrop-blur-xs rounded-full p-1"
                  aria-label="ডেস্কটপ নেভিগেশন"
                >
                  {[
                    { id: 'home', label: trLabel('হোম', lang), icon: Home, onClick: () => setSubScreen('home') },
                    { id: 'chatbook', label: trLabel('প্রাচীন হোয়াটসঅ্যাপ', lang), icon: MessageCircle, onClick: () => setSubScreen('chatbook') },
                    { id: 'biz', label: 'মাল্টিভেন্ডর', icon: Store, onClick: () => onOpenMarket('products') },
                    { id: 'qr', label: 'QR', icon: QrCode, onClick: () => onOpenQr() },
                    { id: 'boost', label: trLabel('বুস্ট', lang), icon: Flame, onClick: () => setSubScreen('boost') },
                    { id: 'history', label: trLabel('ইনবক্স', lang), icon: Mail, onClick: () => setSubScreen('history') },
                    { id: 'settings', label: trLabel('সেটিং', lang), icon: Settings, onClick: () => setSubScreen('settings') },
                  ].map((item) => {
                    const Icon = item.icon;
                    const active = item.id === 'home';
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={item.onClick}
                        className={`px-3.5 py-2 rounded-full text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                          active ? 'bg-white text-slate-900 shadow-xs' : 'text-white hover:bg-white/15'
                        }`}
                        style={active ? { color: accentHex } : undefined}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
                </nav>

                {/* Right: Search 🔍 & More ⋮ */}
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setSubScreen('search')}
                    className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-full bg-white text-slate-800 flex items-center justify-center shadow-xs hover:scale-105 transition-transform"
                    style={{ color: accentHex }}
                    aria-label="সার্চ"
                  >
                    <Search className="w-5 h-5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setMenuOpen((m) => !m)}
                    className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-full bg-white text-slate-800 flex items-center justify-center shadow-xs hover:scale-105 transition-transform"
                    style={{ color: accentHex }}
                    aria-label="মেনু"
                  >
                    <MoreVertical className="w-5 h-5" />
                  </button>
                </div>
              </div>
            </div>
          </header>

          {/* Overlapping Curved White Sheet */}
          <main className="max-w-6xl mx-auto -mt-8 relative z-10 px-0 lg:px-4">
            <div className="bg-white rounded-t-[26px] lg:rounded-3xl shadow-sm lg:shadow-lg border-t border-slate-100 lg:border lg:border-slate-200/80 p-4 sm:p-6 lg:p-7">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8">
                {/* LEFT / PRIMARY COLUMN */}
                <div className="lg:col-span-8 space-y-6">
                  {/* Primary 4x2 Quick Action Grid (bKash Style) */}
                  <section aria-label="মূল লেনদেন সেবা">
                    <div className="grid grid-cols-4 gap-2 sm:gap-4">
                      {primaryActions.map((act) => {
                        const Icon = act.icon;
                        return (
                          <button
                            key={act.id}
                            type="button"
                            onClick={act.onClick}
                            className="flex flex-col items-center gap-2 py-2 px-1 rounded-2xl hover:bg-slate-50 active:scale-95 transition-all text-center group"
                          >
                            <span className="pcb-grid-ico">
                              <Icon className="w-6 h-6 sm:w-7 sm:h-7" style={{ color: act.color }} />
                            </span>
                            <span className="text-[12px] sm:text-[13px] font-semibold text-slate-800 leading-tight line-clamp-2">
                              {act.label}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    {/* "আরো দেখুন ▾ / কম দেখুন ▴" Expand Button */}
                    <div className="mt-3 flex justify-center">
                      <button
                        type="button"
                        onClick={() => setMoreExpanded((v) => !v)}
                        className="inline-flex items-center gap-1.5 px-5 py-2 rounded-full border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold shadow-2xs transition-colors"
                        style={{ color: accentHex }}
                      >
                        <span>{moreExpanded ? trLabel('কম দেখুন', lang) : trLabel('আরো দেখুন', lang)}</span>
                        <ChevronDown
                          className={`w-4 h-4 transition-transform ${moreExpanded ? 'rotate-180' : ''}`}
                        />
                      </button>
                    </div>
                  </section>

                  {/* Expanded More Tray (Offers + 12 Secondary Services + Tips) */}
                  {moreExpanded && (
                    <section className="space-y-5 pt-2 border-t border-slate-100">
                      {/* Offer Cards Horizontal Strip */}
                      <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
                        {[
                          { id: 'offer_2gb', icon: Globe, title: '২ জিবি ইন্টারনেট' },
                          { id: 'offer_1000', icon: Sparkles, title: '৳১,০০০ ডিসকাউন্ট' },
                          { id: 'offer_200', icon: Award, title: '৳২০০ ডিসকাউন্ট' },
                        ].map((of) => {
                          const Icon = of.icon;
                          return (
                            <button
                              key={of.id}
                              type="button"
                              onClick={() => openNoteItem(of.id)}
                              className="pcb-card-3d rounded-2xl border border-slate-200 overflow-hidden text-left bg-white hover:shadow-sm transition-shadow"
                            >
                              <div
                                className="h-16 sm:h-20 flex items-center justify-center text-white"
                                style={{ background: themeColor }}
                              >
                                <Icon className="w-8 h-8" />
                              </div>
                              <div className="p-2.5 text-xs font-bold text-slate-800 line-clamp-2">
                                {of.title}
                              </div>
                            </button>
                          );
                        })}
                      </div>

                      {/* Secondary 12-service Grid */}
                      <div>
                        <h3 className="text-sm font-bold text-slate-900 mb-3">
                          {trLabel('অন্যান্য সেবাসমূহ', lang)}
                        </h3>
                        <div className="grid grid-cols-4 gap-2 sm:gap-4">
                          {secondaryServices.map((svc) => {
                            const Icon = svc.icon;
                            return (
                              <button
                                key={svc.id}
                                type="button"
                                onClick={svc.onClick}
                                className="flex flex-col items-center gap-1.5 py-2 px-1 rounded-2xl hover:bg-slate-50 active:scale-95 transition-all text-center"
                              >
                                <span className="pcb-grid-ico">
                                  <Icon className="w-6 h-6" style={{ color: svc.color }} />
                                </span>
                                <span className="text-[11.5px] sm:text-xs font-semibold text-slate-700 leading-tight line-clamp-2">
                                  {svc.label}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Tips Row */}
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        {[
                          { id: 'self_recharge', text: 'নিজ নাম্বারে রিচার্জ হবে শুধু এক ট্যাপে', icon: Zap },
                          { id: 'fav_number', text: 'প্রিয় নাম্বার সেট করুন', icon: Heart },
                          { id: 'nfc', text: 'NFC চালু করে পেমেন্ট হবে ট্যাপ করে', icon: Nfc },
                        ].map((tip) => {
                          const Icon = tip.icon;
                          return (
                            <button
                              key={tip.id}
                              type="button"
                              onClick={() => openNoteItem(tip.id)}
                              className="pcb-card-3d rounded-2xl bg-[#fff7ec] border border-amber-100 p-3.5 text-left flex items-center justify-between gap-3 hover:bg-amber-50 transition-colors"
                            >
                              <span className="text-xs font-semibold text-slate-800 leading-snug">
                                {tip.text}
                              </span>
                              <Icon className="w-7 h-7 shrink-0" style={{ color: accentHex }} />
                            </button>
                          );
                        })}
                      </div>
                    </section>
                  )}

                  {/* Promo Slides Banner (Live DB Products & Sliders with crisp UI cards) */}
                  <section aria-label="প্রাচীন কেয়ার অফার" className="relative">
                    <div
                      ref={promoTrackRef}
                      className="flex gap-3 overflow-x-auto no-scrollbar scroll-smooth snap-x snap-mandatory"
                    >
                      {promoBanners.map((b) => (
                        <button
                          key={b.id}
                          type="button"
                          onClick={b.onClick}
                          className="pcb-card-3d flex-none w-[90%] sm:w-[75%] md:w-[62%] snap-start rounded-2xl overflow-hidden text-left text-white relative min-h-[136px] flex items-center justify-between p-4 sm:p-5 gap-4 shadow-sm"
                          style={{
                            background: `linear-gradient(135deg, ${b.bg}, #042f2e)`,
                          }}
                        >
                          <div className="min-w-0 space-y-1.5 flex-1">
                            <span className="inline-block text-[10px] font-bold px-2 py-0.5 rounded bg-white/20 text-amber-200">
                              {b.badge}
                            </span>
                            <h3 className="text-base sm:text-lg font-bold leading-snug line-clamp-1">
                              {b.title}
                            </h3>
                            <p className="text-xs text-white/85 line-clamp-2">{b.subtitle}</p>
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-300 pt-1">
                              বিস্তারিত দেখুন <ArrowUpRight className="w-3.5 h-3.5" />
                            </span>
                          </div>
                          {b.imageUrl ? (
                            <img
                              src={b.imageUrl}
                              alt={b.title}
                              referrerPolicy="no-referrer"
                              className="w-20 h-20 sm:w-24 sm:h-24 rounded-xl object-cover shrink-0 border border-white/20"
                            />
                          ) : (
                            <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl bg-white/10 border border-white/15 flex items-center justify-center shrink-0">
                              <Sparkles className="w-9 h-9 text-amber-300" />
                            </div>
                          )}
                        </button>
                      ))}
                    </div>
                    {promoBanners.length > 1 && (
                      <div className="hidden sm:flex items-center justify-end gap-1.5 mt-2">
                        <button
                          type="button"
                          onClick={() => scrollPromo(-1)}
                          className="w-8 h-8 rounded-full border border-slate-200 bg-white hover:bg-slate-50 flex items-center justify-center text-slate-600"
                          aria-label="আগের ব্যানার"
                        >
                          <ChevronLeft className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => scrollPromo(1)}
                          className="w-8 h-8 rounded-full border border-slate-200 bg-white hover:bg-slate-50 flex items-center justify-center text-slate-600"
                          aria-label="পরের ব্যানার"
                        >
                          <ChevronRight className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </section>

                  {/* Full-width Multivendor Business CTA Banner */}
                  <button
                    type="button"
                    onClick={() => onOpenMarket('vendors')}
                    className="pcb-card-3d w-full rounded-2xl p-5 text-left text-white flex items-center justify-between gap-4 shadow-sm hover:opacity-95 transition-opacity"
                    style={{ background: themeColor }}
                  >
                    <div className="space-y-1">
                      <div className="text-lg sm:text-xl font-bold">
                        {trLabel('মাল্টিভেন্ডর ব্যবসা', lang)}
                      </div>
                      <div className="text-xs sm:text-sm text-white/90">
                        {trLabel('সব ধরনের ব্যবসা এক জায়গায়', lang)} · {vendors.length}টি দোকান ও {products.length}+ পণ্য
                      </div>
                    </div>
                    <div className="w-12 h-12 rounded-2xl bg-white/20 flex items-center justify-center shrink-0">
                      <Store className="w-6 h-6 text-white" />
                    </div>
                  </button>

                  {/* Quick Features Row */}
                  <section>
                    <h3 className="text-sm font-bold text-slate-900 mb-2.5">
                      {trLabel('কুইক ফিচারসমূহ', lang)}
                    </h3>
                    <div className="grid grid-cols-3 gap-2.5">
                      {[
                        { id: 'self_recharge', label: 'নিজ নাম্বারে রিচার্জ', icon: Zap },
                        { id: 'fav_number', label: 'প্রিয় নাম্বার', icon: Heart },
                        { id: 'nfc', label: 'NFC পেমেন্ট', icon: Nfc },
                      ].map((t) => {
                        const Icon = t.icon;
                        return (
                          <button
                            key={t.id}
                            type="button"
                            onClick={() => openNoteItem(t.id)}
                            className="pcb-card-3d rounded-xl border border-slate-200 bg-white hover:bg-slate-50 p-3.5 text-left flex flex-col gap-2 transition-colors"
                          >
                            <Icon className="w-5 h-5" style={{ color: accentHex }} />
                            <span className="text-xs font-semibold text-slate-800 leading-snug">
                              {t.label}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </section>

                  {/* Offers List + Live Quick Products Preview */}
                  <section className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-bold text-slate-900">{trLabel('অফার', lang)}</h3>
                      <button
                        type="button"
                        onClick={() => onOpenMarket('products')}
                        className="text-xs font-bold hover:underline"
                        style={{ color: accentHex }}
                      >
                        সব পণ্য দেখুন ({products.length})
                      </button>
                    </div>
                    <div className="divide-y divide-slate-100 border border-slate-200 rounded-2xl bg-white overflow-hidden">
                      {[
                        { id: 'offer_2gb', label: '২ জিবি ইন্টারনেট অফার' },
                        { id: 'offer_1000', label: '৳১,০০০ ডিসকাউন্ট অফার' },
                        { id: 'offer_200', label: '৳২০০ ডিসকাউন্ট অফার' },
                      ].map((o) => (
                        <button
                          key={o.id}
                          type="button"
                          onClick={() => openNoteItem(o.id)}
                          className="w-full px-4 py-3 text-left flex items-center justify-between text-xs sm:text-sm font-medium text-slate-800 hover:bg-slate-50 transition-colors"
                        >
                          <span>{o.label}</span>
                          <ChevronRight className="w-4 h-4 text-slate-400" />
                        </button>
                      ))}
                    </div>

                    {/* Featured DB Products compact strip so existing real goods remain visible & orderable */}
                    {products.length > 0 && (
                      <div className="pt-2">
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                          {products.filter((p) => p.active !== false).slice(0, 3).map((p) => {
                            const thumb = p.imageUrls?.find((u) => u && u.trim());
                            return (
                              <div
                                key={p.id}
                                className="pcb-card-3d rounded-2xl border border-slate-200 bg-white p-2.5 flex flex-col justify-between"
                              >
                                <button
                                  type="button"
                                  onClick={() => onOpenProductDetail(p)}
                                  className="text-left space-y-2"
                                >
                                  <div className="aspect-[4/3] w-full rounded-xl overflow-hidden bg-slate-100">
                                    {thumb ? (
                                      <img
                                        src={thumb}
                                        alt={p.name}
                                        referrerPolicy="no-referrer"
                                        className="w-full h-full object-cover"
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
                                  </div>
                                  <div className="text-xs font-bold text-slate-900 line-clamp-1">
                                    {p.name}
                                  </div>
                                </button>
                                <div className="mt-2 pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                                  <span className="text-xs font-bold font-mono tabular-nums" style={{ color: accentHex }}>
                                    ৳{p.price}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => onOrderProduct(p)}
                                    className="px-2.5 py-1 rounded-lg text-white text-[11px] font-bold"
                                    style={{ background: themeColor }}
                                  >
                                    অর্ডার
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </section>
                </div>

                {/* RIGHT / COMPANION COLUMN (Desktop Summary + Recent Inbox + Quick Tools) */}
                <aside className="lg:col-span-4 space-y-4">
                  {/* Live Wallet & Recent Inbox */}
                  <div className="pcb-card-3d rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-500">ডিজিটাল ওয়ালেট</span>
                      <button
                        type="button"
                        onClick={() => setSubScreen('history')}
                        className="text-xs font-bold hover:underline"
                        style={{ color: accentHex }}
                      >
                        সব স্টেটমেন্ট →
                      </button>
                    </div>
                    <p className="text-[11px] font-medium text-slate-600 bg-white border border-slate-200 rounded-xl px-3 py-2">
                      ব্যালেন্স দেখতে উপরে আপনার প্রোফাইল ছবির পাশে <strong>অ্যাকাউন্ট দেখুন</strong> বাটনে ট্যাপ করুন।
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => onOpenWallet('send_money', 'সেন্ড মানি')}
                        className="py-2 rounded-xl text-white text-xs font-bold flex items-center justify-center gap-1.5"
                        style={{ background: themeColor }}
                      >
                        <Send className="w-3.5 h-3.5" /> সেন্ড মানি
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenQr()}
                        className="py-2 rounded-xl bg-white border border-slate-200 text-slate-800 text-xs font-bold flex items-center justify-center gap-1.5 hover:bg-slate-100"
                      >
                        <QrCode className="w-3.5 h-3.5" /> QR পে
                      </button>
                    </div>

                    <div className="border-t border-slate-200 pt-2.5 space-y-2">
                      <div className="text-[11px] font-bold text-slate-500">সাম্প্রতিক লেনদেন</div>
                      {transactions.length === 0 ? (
                        <p className="text-xs text-slate-500">এখনো কোনো লেনদেন নেই।</p>
                      ) : (
                        <div className="space-y-1.5">
                          {transactions.slice(0, 4).map((t) => (
                            <div
                              key={t.id}
                              className="flex items-center justify-between text-xs bg-white rounded-xl px-3 py-2 border border-slate-100"
                            >
                              <div className="min-w-0 pr-2">
                                <div className="font-semibold text-slate-800 truncate">{t.serviceName}</div>
                                <div className="text-[10px] text-slate-500 truncate">{t.counterparty}</div>
                              </div>
                              <span
                                className={`font-mono tabular-nums font-bold shrink-0 ${
                                  t.direction === 'credit' ? 'text-emerald-700' : 'text-slate-800'
                                }`}
                              >
                                {t.direction === 'credit' ? '+' : '-'}৳{t.amount}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Quick Theme + Category Access Card */}
                  <div className="pcb-card-3d rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-800">কুইক থিম ও সেটিং</span>
                      <button
                        type="button"
                        onClick={() => setSubScreen('theme')}
                        className="text-xs font-bold hover:underline"
                        style={{ color: accentHex }}
                      >
                        সব রং →
                      </button>
                    </div>
                    <div className="flex items-center gap-2 flex-wrap">
                      {BKASH_PRIMARY_COLORS.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => onChangeThemeColor(c.value)}
                          className={`w-7 h-7 rounded-full border-2 transition-transform hover:scale-110 ${
                            themeColor === c.value ? 'border-slate-900 scale-110' : 'border-white shadow-xs'
                          }`}
                          style={{ background: c.value }}
                          title={c.label}
                          aria-label={c.label}
                        />
                      ))}
                    </div>
                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setSubScreen('settings')}
                        className="py-2 px-3 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 flex items-center justify-center gap-1.5"
                      >
                        <Settings className="w-3.5 h-3.5" /> সেটিং
                      </button>
                      <button
                        type="button"
                        onClick={() => setSubScreen('categories')}
                        className="py-2 px-3 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 flex items-center justify-center gap-1.5"
                      >
                        <Layers className="w-3.5 h-3.5" /> ক্যাটাগরি
                      </button>
                    </div>
                  </div>

                  {/* Direct Communication & Support Card */}
                  <div className="pcb-card-3d rounded-2xl border border-slate-200 bg-white p-4 space-y-2.5">
                    <div className="text-xs font-bold text-slate-800">প্রাচীন হোয়াটসঅ্যাপ ও সহায়তা</div>
                    <p className="text-xs text-slate-500">
                      গ্রাহক সেবা, ডাক্তার ও মাল্টিভেন্ডর সাপোর্টের জন্য সরাসরি প্রাচীন হোয়াটসঅ্যাপ খুলুন।
                    </p>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setSubScreen('chatbook')}
                        className="flex-1 py-2 rounded-xl text-white text-xs font-bold flex items-center justify-center gap-1.5"
                        style={{ background: themeColor }}
                      >
                        <MessageCircle className="w-3.5 h-3.5" /> প্রাচীন হোয়াটসঅ্যাপ
                      </button>
                      {hotline && (
                        <a
                          href={`tel:${hotline}`}
                          className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold font-mono text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1"
                        >
                          <Phone className="w-3.5 h-3.5" /> {hotline}
                        </a>
                      )}
                    </div>
                  </div>
                </aside>
              </div>
            </div>
          </main>
        </>
      )}

      {/* ==================== SEARCH SCREEN ==================== */}
      {subScreen === 'search' && (
        <>
          {renderTopSubBar('সার্চ')}
          <main className="max-w-4xl mx-auto p-4 sm:p-6 space-y-6">
            <div className="bg-white rounded-2xl border border-slate-200 p-3 flex items-center gap-2 shadow-2xs">
              <Search className="w-5 h-5 shrink-0" style={{ color: accentHex }} />
              <input
                type="search"
                autoFocus
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="সেবা, ব্যবসা, ক্যাটাগরি বা পণ্য খুঁজুন..."
                className="flex-1 bg-transparent outline-none text-sm"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="text-slate-400 hover:text-slate-700 p-1"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {searchResults.matchedCategories.length > 0 && (
              <section className="space-y-2">
                <h2 className="text-xs font-bold text-slate-500 uppercase tracking-wider">ক্যাটাগরি</h2>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {searchResults.matchedCategories.slice(0, 9).map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        setSubScreen('categories');
                        handleCategorySystemClick(c.id, c.kind, c.target);
                      }}
                      className="rounded-xl bg-white border border-slate-200 px-3 py-2.5 text-left text-xs font-bold text-slate-800 hover:bg-slate-50"
                    >
                      {c.labelBn}
                    </button>
                  ))}
                </div>
              </section>
            )}

            {searchResults.matchedServices.length > 0 && (
              <section className="space-y-2">
                <h2 className="text-xs font-bold text-slate-500 uppercase tracking-wider">ডিজিটাল সেবা</h2>
                <div className="divide-y divide-slate-100 rounded-2xl bg-white border border-slate-200 overflow-hidden">
                  {searchResults.matchedServices.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => onServiceClick(s)}
                      className="w-full px-4 py-3 text-left flex items-center justify-between hover:bg-slate-50"
                    >
                      <div>
                        <div className="text-sm font-bold text-slate-900">{s.bn}</div>
                        <div className="text-xs text-slate-500 line-clamp-1">{s.desc || s.en}</div>
                      </div>
                      <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                    </button>
                  ))}
                </div>
              </section>
            )}

            {searchResults.matchedProducts.length > 0 && (
              <section className="space-y-2">
                <h2 className="text-xs font-bold text-slate-500 uppercase tracking-wider">পণ্যসমূহ</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {searchResults.matchedProducts.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => onOpenProductDetail(p)}
                      className="rounded-2xl bg-white border border-slate-200 p-3 text-left flex items-center justify-between gap-3 hover:bg-slate-50"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-slate-900 truncate">{p.name}</div>
                        <div className="text-xs text-slate-500 truncate">{p.category}</div>
                      </div>
                      <span className="text-sm font-bold font-mono tabular-nums shrink-0" style={{ color: accentHex }}>
                        ৳{p.price}
                      </span>
                    </button>
                  ))}
                </div>
              </section>
            )}

            {searchResults.matchedVendors.length > 0 && (
              <section className="space-y-2">
                <h2 className="text-xs font-bold text-slate-500 uppercase tracking-wider">মাল্টিভেন্ডর শপ</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {searchResults.matchedVendors.map((v) => (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => onOpenMarket('vendors')}
                      className="rounded-2xl bg-white border border-slate-200 p-3 text-left hover:bg-slate-50"
                    >
                      <div className="text-sm font-bold text-slate-900">{v.shopNameBn}</div>
                      <div className="text-xs text-slate-500">{v.category}</div>
                    </button>
                  ))}
                </div>
              </section>
            )}
          </main>
        </>
      )}

      {/* ==================== প্রাচীন হোয়াটসঅ্যাপ (CHATPRASIN WHATSAPP) SCREEN ==================== */}
      {subScreen === 'chatbook' && (
        <>
          {renderTopSubBar('প্রাচীন হোয়াটসঅ্যাপ')}
          <PrachinWhatsAppCardLock
            themeColor={themeColor}
            accentHex={accentHex}
            gateToken={props.gateToken}
          >
          {canAccessChat ? (
            <main className="max-w-6xl mx-auto p-3 sm:p-5">
              {renderRealChatModule()}
            </main>
          ) : (
            <div className="max-w-4xl mx-auto">
              <div
                className="flex text-white text-xs sm:text-sm font-semibold"
                style={{ background: themeColor }}
              >
                {(['চ্যাট', 'আপডেট', 'কমিউনিটি', 'কল'] as const).map((tabLabel, i) => (
                  <button
                    key={tabLabel}
                    type="button"
                    onClick={() => {
                      setChatTab(i as 0 | 1 | 2 | 3);
                      setActiveChatRoom(null);
                    }}
                    className={`flex-1 py-3 text-center border-b-3 transition-colors ${
                      chatTab === i ? 'border-white font-bold' : 'border-transparent text-white/80'
                    }`}
                  >
                    {tabLabel}
                  </button>
                ))}
              </div>

              <main className="p-4 sm:p-6 space-y-4">
                {chatTab === 0 && activeChatRoom !== null ? (
                  <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
                    <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-2 bg-slate-50">
                      <button
                        type="button"
                        onClick={() => setActiveChatRoom(null)}
                        className="text-xs font-bold inline-flex items-center gap-1"
                        style={{ color: accentHex }}
                      >
                        <ArrowLeft className="w-4 h-4" /> তালিকা
                      </button>
                      <span className="font-bold text-sm truncate">{localChats[activeChatRoom]?.title}</span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setLocalCalls((p) => [`অডিও কল: ${localChats[activeChatRoom].title} (${new Date().toLocaleTimeString('bn-BD')})`, ...p]);
                            setChatTab(3);
                            setActiveChatRoom(null);
                          }}
                          className="p-2 rounded-lg hover:bg-slate-200"
                          aria-label="অডিও কল"
                        >
                          <Phone className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setLocalCalls((p) => [`ভিডিও কল: ${localChats[activeChatRoom].title} (${new Date().toLocaleTimeString('bn-BD')})`, ...p]);
                            setChatTab(3);
                            setActiveChatRoom(null);
                          }}
                          className="p-2 rounded-lg hover:bg-slate-200"
                          aria-label="ভিডিও কল"
                        >
                          <Video className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    <div className="p-4 space-y-2 min-h-[240px] max-h-[420px] overflow-y-auto bg-[#efeae2]">
                      {(localChats[activeChatRoom]?.messages || []).map((m, idx) => (
                        <div
                          key={idx}
                          className="w-fit max-w-[82%] ml-auto bg-[#e7ffdb] text-slate-900 rounded-xl px-3 py-2 text-sm shadow-2xs"
                        >
                          {m}
                        </div>
                      ))}
                    </div>

                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const t = chatInput.trim();
                        if (!t) return;
                        const next = localChats.map((c, idx) =>
                          idx === activeChatRoom ? { ...c, messages: [...c.messages, t] } : c,
                        );
                        setLocalChats(next);
                        try {
                          localStorage.setItem('pcb_local_chats', JSON.stringify(next));
                        } catch {
                          // ignore
                        }
                        setChatInput('');
                      }}
                      className="p-2.5 flex items-center gap-2 bg-white border-t border-slate-100"
                    >
                      <label className="p-2.5 text-slate-500 hover:text-slate-800 cursor-pointer">
                        <Paperclip className="w-5 h-5" />
                        <input
                          type="file"
                          hidden
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (!f) return;
                            const next = localChats.map((c, idx) =>
                              idx === activeChatRoom
                                ? { ...c, messages: [...c.messages, `ফাইল: ${f.name}`] }
                                : c,
                            );
                            setLocalChats(next);
                          }}
                        />
                      </label>
                      <input
                        value={chatInput}
                        onChange={(e) => setChatInput(e.target.value)}
                        placeholder="বার্তা লিখুন..."
                        className="flex-1 border border-slate-200 rounded-xl px-3 py-2 text-sm outline-none"
                      />
                      <button
                        type="submit"
                        className="px-4 py-2 rounded-xl text-white text-xs font-bold"
                        style={{ background: themeColor }}
                      >
                        পাঠান
                      </button>
                    </form>
                  </div>
                ) : (
                  <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-4">
                    {chatTab === 0 && (
                      <div className="divide-y divide-slate-100">
                        {localChats.map((c, i) => (
                          <button
                            key={c.title + i}
                            type="button"
                            onClick={() => setActiveChatRoom(i)}
                            className="w-full py-3 flex items-center justify-between text-left hover:bg-slate-50 px-2 rounded-xl"
                          >
                            <div className="min-w-0">
                              <div className="font-bold text-sm text-slate-900">{c.title}</div>
                              <div className="text-xs text-slate-500 truncate">
                                {c.messages[c.messages.length - 1] || 'বার্তা পাঠান'}
                              </div>
                            </div>
                            <ChevronRight className="w-4 h-4 text-slate-400" />
                          </button>
                        ))}
                      </div>
                    )}
                    {chatTab === 1 && (
                      <div className="divide-y divide-slate-100 text-sm">
                        {localUpdates.map((u, i) => (
                          <div key={i} className="py-2.5 text-slate-800">{u}</div>
                        ))}
                      </div>
                    )}
                    {chatTab === 2 && (
                      <div className="divide-y divide-slate-100 text-sm">
                        {localGroups.map((g, i) => (
                          <div key={i} className="py-2.5 font-semibold text-slate-800">{g}</div>
                        ))}
                      </div>
                    )}
                    {chatTab === 3 && (
                      <div className="space-y-2 text-sm text-slate-700">
                        {localCalls.length === 0 ? (
                          <p className="text-xs text-slate-500">কল করতে কোনো চ্যাটে ঢুকে কল বাটনে চাপুন।</p>
                        ) : (
                          localCalls.map((cl, i) => <div key={i} className="py-2 border-b border-slate-100">{cl}</div>)
                        )}
                      </div>
                    )}

                    {chatTab < 3 && (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          const t = chatInput.trim();
                          if (!t) return;
                          if (chatTab === 0) {
                            const next = [{ title: t, messages: [] }, ...localChats];
                            setLocalChats(next);
                          } else if (chatTab === 1) {
                            setLocalUpdates((p) => [t, ...p]);
                          } else if (chatTab === 2) {
                            setLocalGroups((p) => [t, ...p]);
                          }
                          setChatInput('');
                        }}
                        className="flex gap-2 pt-2"
                      >
                        <input
                          value={chatInput}
                          onChange={(e) => setChatInput(e.target.value)}
                          placeholder={
                            chatTab === 0
                              ? 'নতুন চ্যাটের নাম বা নম্বর'
                              : chatTab === 1
                                ? 'আপনার স্ট্যাটাস লিখুন'
                                : 'নতুন কমিউনিটির নাম'
                          }
                          className="flex-1 border border-slate-300 rounded-xl px-3 py-2 text-sm"
                        />
                        <button
                          type="submit"
                          className="px-4 py-2 rounded-xl text-white text-xs font-bold shrink-0"
                          style={{ background: themeColor }}
                        >
                          যুক্ত করুন
                        </button>
                      </form>
                    )}
                  </div>
                )}
              </main>
            </div>
          )}
          </PrachinWhatsAppCardLock>
        </>
      )}

      {/* ==================== HISTORY / INBOX STATEMENT ==================== */}
      {subScreen === 'history' && (
        <>
          {renderTopSubBar('লেনদেন ও ইনবক্স')}
          <main className="max-w-4xl mx-auto p-4 sm:p-6 space-y-4">
            <div className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center justify-between gap-3">
              <div>
                <div className="text-xs font-bold text-slate-800">লেনদেন স্টেটমেন্ট ও ইনবক্স</div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  ব্যালেন্স দেখতে প্রোফাইল ছবির পাশে <strong>অ্যাকাউন্ট দেখুন</strong> বাটন ব্যবহার করুন।
                </div>
              </div>
              <button
                type="button"
                onClick={() => onOpenWalletReferral()}
                className="px-4 py-2 rounded-xl text-white text-xs font-bold shrink-0"
                style={{ background: themeColor }}
              >
                ওয়ালেট ও রেফারেল
              </button>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden divide-y divide-slate-100">
              {transactions.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-500">এখনো কোনো লেনদেন নেই।</div>
              ) : (
                transactions.map((t) => (
                  <div key={t.id} className="p-4 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-slate-900">{t.serviceName}</div>
                      <div className="text-xs text-slate-500">
                        {t.counterparty} · <span className="font-mono">{t.txRef}</span>
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        {new Date(t.createdAt).toLocaleString('bn-BD')}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div
                        className={`text-sm font-bold font-mono tabular-nums ${
                          t.direction === 'credit' ? 'text-emerald-700' : 'text-slate-900'
                        }`}
                      >
                        {t.direction === 'credit' ? '+' : '-'}৳{t.amount.toLocaleString('en-US')}
                      </div>
                      {t.fee > 0 && (
                        <div className="text-[11px] text-slate-400 font-mono">চার্জ ৳{t.fee}</div>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </main>
        </>
      )}

      {/* ==================== SETTINGS SCREEN (INCLUDES USER'S REQUESTED "ক্যাটাগরি" BUTTON) ==================== */}
      {subScreen === 'settings' && (
        <>
          {renderTopSubBar('সেটিং')}
          <main className="max-w-4xl mx-auto p-4 sm:p-6 space-y-5">
            {/* Explicit Category System Button inside Settings per user's instruction */}
            <button
              type="button"
              onClick={() => {
                setSelectedCategoryId(null);
                setSubScreen('categories');
              }}
              className="pcb-card-3d w-full rounded-2xl p-4 text-white flex items-center justify-between gap-3 shadow-sm hover:opacity-95 transition-opacity"
              style={{ background: themeColor }}
            >
              <div className="flex items-center gap-3 text-left">
                <div className="w-11 h-11 rounded-xl bg-white/20 flex items-center justify-center shrink-0">
                  <Layers className="w-6 h-6" />
                </div>
                <div>
                  <div className="text-base font-bold">{trLabel('ক্যাটাগরি', lang)} (২০টি বিভাগ)</div>
                  <div className="text-xs text-white/90">
                    অফার ও সাপ্লিমেন্ট, বাজার, স্বাস্থ্য গাইড, ডাক্তার, ব্লগ ও সকল সার্ভিস
                  </div>
                </div>
              </div>
              <ChevronRight className="w-5 h-5 shrink-0" />
            </button>

            <div className="bg-white rounded-2xl border border-slate-200 divide-y divide-slate-100 overflow-hidden">
              {[
                { icon: Settings, label: trLabel('কালার থিম', lang), sub: '৭টি রঙ + ১২টি মাল্টি কালার + ডিফল্ট রিসেট', onClick: () => setSubScreen('theme') },
                { icon: Bot, label: 'AI সেটিংস (এআই)', sub: 'ভবিষ্যৎ অবস্থান নির্ধারিত হয়নি', onClick: () => setSubScreen('ai_settings') },
                { icon: Globe, label: trLabel('ভাষা / Language', lang), sub: 'বাংলা, English, हिन्दी, العربية', onClick: () => setSubScreen('lang') },
                { icon: User, label: trLabel('প্রোফাইল', lang), sub: `${userName} · ছবি ও অ্যাকাউন্ট`, onClick: () => setSubScreen('profile') },
                { icon: Wallet, label: 'ওয়ালেট ও রেফারেল', sub: 'ফান্ড ট্রান্সফার ও রেফারেল ব্যবস্থাপনা', onClick: () => onOpenWalletReferral() },
                { icon: Briefcase, label: 'প্রাচীন ৩৬০ উদ্যোক্তা কিট', sub: '৬টি মেগা প্যাকেজ ও ১০০টি সার্ভিস', onClick: () => onOpenEntrepreneurKit() },
                { icon: Building2, label: 'ল্যান্ডিং পেজ বিল্ডার ও টুলস', sub: 'পেজ তৈরি ও AI টুলস', onClick: () => onOpenBuilderTools() },
              ].map((row) => {
                const Icon = row.icon;
                return (
                  <button
                    key={row.label}
                    type="button"
                    onClick={row.onClick}
                    className="w-full px-4 py-3.5 text-left flex items-center justify-between gap-3 hover:bg-slate-50 transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Icon className="w-5 h-5 shrink-0" style={{ color: accentHex }} />
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-slate-900">{row.label}</div>
                        <div className="text-xs text-slate-500 truncate">{row.sub}</div>
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                  </button>
                );
              })}
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 divide-y divide-slate-100 overflow-hidden">
              <div className="px-4 py-2.5 bg-slate-50 text-xs font-bold text-slate-500">
                লেনদেন ও অ্যাকাউন্ট সেটিংস
              </div>
              {PREFERENCE_ITEMS.slice(8, 16).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => openNoteItem(item.id)}
                  className="w-full px-4 py-3 text-left flex items-center justify-between text-sm text-slate-800 hover:bg-slate-50"
                >
                  <span className="font-medium">{item.label}</span>
                  <ChevronRight className="w-4 h-4 text-slate-400" />
                </button>
              ))}
            </div>
          </main>
        </>
      )}

      {/* ==================== AI SETTINGS SCREEN ==================== */}
      {subScreen === 'ai_settings' && (
        <>
          {renderTopSubBar('AI সেটিংস')}
          <main className="max-w-3xl mx-auto p-4 sm:p-6 space-y-4">
            <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-xs">
              <div className="flex items-center gap-3">
                <div
                  className="w-11 h-11 rounded-2xl flex items-center justify-center text-white shrink-0"
                  style={{ background: themeColor }}
                >
                  <Bot className="w-6 h-6" />
                </div>
                <div>
                  <h2 className="text-base font-extrabold text-slate-900">AI (এআই) সেটিংস</h2>
                  <p className="text-xs text-slate-500">ডান পাশের উপরের সেটিং মেনুতে সংরক্ষিত</p>
                </div>
              </div>

              <div className="rounded-xl bg-amber-50 border border-amber-200 p-4 text-sm text-amber-950 font-semibold leading-relaxed">
                ভবিষ্যতে এই AI সেটিংটি অন্য কোথাও সরানো হতে পারে—অ্যাপসের ভেতরেও থাকতে পারে, আবার অ্যাপসের বাইরেও নেওয়া হতে পারে; চূড়ান্ত অবস্থান এখনো নির্ধারিত হয়নি।
              </div>

              <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-2 text-xs text-slate-700">
                <div className="font-bold text-slate-900">বর্তমান নিরাপত্তা ও চ্যাট ব্যবস্থা</div>
                <p>• <strong>OTP ও ভেরিফিকেশন:</strong> শূন্য খরচে (০ টাকা) Gmail OTP ও ডিভাইস লক সক্রিয় — পেইড SMS বন্ধ।</p>
                <p>• <strong>প্রাচীন WhatsApp:</strong> আপাতত শুধু অ্যাপসের ভেতরেই থাকবে; ভবিষ্যতে আলাদা বা চ্যাটবোট করা হতে পারে।</p>
                <p>• <strong>যোগাযোগের নম্বর:</strong> বর্তমানে খালি রাখা হয়েছে (কোম্পানির কোনো নম্বর সংযুক্ত নেই)।</p>
              </div>

              <button
                type="button"
                onClick={() => setSubScreen('settings')}
                className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-800"
              >
                ← সেটিং-এ ফিরুন
              </button>
            </div>
          </main>
        </>
      )}

      {/* ==================== CATEGORY SYSTEM SCREEN (ALL 20 CATEGORIES REQUESTED BY USER) ==================== */}
      {subScreen === 'categories' && (
        <>
          {renderTopSubBar('ক্যাটাগরি সিস্টেম')}
          <main className="max-w-5xl mx-auto p-4 sm:p-6 space-y-6">
            <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">সকল ক্যাটাগরি ও বিভাগ (২০টি)</h2>
                <p className="text-xs text-slate-500">
                  এখান থেকে যেকোনো বিভাগ বেছে নিয়ে সরাসরি পণ্য, ডাক্তার, স্বাস্থ্য গাইড বা ডিজিটাল সেবা ব্যবহার করুন।
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSubScreen('settings')}
                className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700"
              >
                সেটিং-এ ফিরুন
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
              {CATEGORY_SYSTEM_ITEMS.map((cat) => {
                const isSelected = selectedCategoryId === cat.target && cat.kind === 'service_cat';
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => handleCategorySystemClick(cat.id, cat.kind, cat.target)}
                    className={`pcb-card-3d rounded-2xl p-3.5 text-left border transition-all bg-white hover:shadow-sm ${
                      isSelected ? 'ring-2 ring-offset-1 border-transparent' : 'border-slate-200'
                    }`}
                    style={
                      isSelected
                        ? ({ '--tw-ring-color': cat.toneHex } as React.CSSProperties)
                        : undefined
                    }
                  >
                    <div
                      className="w-8 h-8 rounded-xl text-white flex items-center justify-center mb-2 text-xs font-bold"
                      style={{ backgroundColor: cat.toneHex }}
                    >
                      <Layers className="w-4 h-4" />
                    </div>
                    <div className="text-sm font-bold text-slate-900 leading-snug">{cat.labelBn}</div>
                    <div className="text-[11px] text-slate-500 mt-1 line-clamp-2">{cat.subtitleBn}</div>
                  </button>
                );
              })}
            </div>

            {/* Expanded Services when any service category or "সব" is selected */}
            {activeCategoryServices.length > 0 && (
              <div className="space-y-5 pt-2">
                {activeCategoryServices.map((cat) => (
                  <section key={cat.id} className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
                    <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                      <h3 className="text-sm font-bold text-slate-900">{cat.titleBn}</h3>
                      <span className="text-xs text-slate-500 font-mono">{cat.items.length} টি সেবা</span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
                      {cat.items.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => onServiceClick(item)}
                          className="rounded-xl border border-slate-200 p-3 text-left hover:bg-slate-50 transition-colors"
                        >
                          <div className="text-xs font-bold text-slate-900">{item.bn}</div>
                          <div className="text-[11px] text-slate-500 mt-0.5 line-clamp-1">
                            {item.desc || item.en}
                          </div>
                        </button>
                      ))}
                    </div>
                  </section>
                ))}
              </div>
            )}
          </main>
        </>
      )}

      {/* ==================== COLOR THEME PICKER (7 + 12 MULTI COLORS + RESET TO DEFAULT) ==================== */}
      {subScreen === 'theme' && (
        <>
          {renderTopSubBar('কালার থিম')}
          <main className="max-w-3xl mx-auto p-4 sm:p-6 space-y-5">
            <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-slate-900">প্রধান ৭টি কালার থিম</h2>
                <button
                  type="button"
                  onClick={onResetThemeColor}
                  className="inline-flex items-center gap-1 text-xs font-bold px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> Reset to Default
                </button>
              </div>
              <div className="grid grid-cols-4 gap-4">
                {BKASH_PRIMARY_COLORS.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => onChangeThemeColor(c.value)}
                    className="flex flex-col items-center gap-2 text-xs font-semibold text-slate-800"
                  >
                    <span
                      className={`w-12 h-12 rounded-full flex items-center justify-center text-white shadow-xs transition-transform ${
                        themeColor === c.value ? 'ring-2 ring-offset-2 ring-slate-900 scale-105' : ''
                      }`}
                      style={{ background: c.value }}
                    >
                      {themeColor === c.value && <Check className="w-5 h-5" />}
                    </span>
                    <span>{c.label}</span>
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setShowExtraColors((v) => !v)}
                className="w-full py-3 rounded-xl text-white text-sm font-bold flex items-center justify-center gap-2"
                style={{ background: themeColor }}
              >
                <Sparkles className="w-4 h-4" />
                {showExtraColors ? 'মাল্টি কালার বন্ধ করুন' : 'মাল্টি কালার (১২টি অতিরিক্ত রঙ)'}
              </button>

              {showExtraColors && (
                <div className="grid grid-cols-4 gap-4 pt-2">
                  {BKASH_EXTRA_COLORS.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => onChangeThemeColor(c.value)}
                      className="flex flex-col items-center gap-2 text-xs font-semibold text-slate-800"
                    >
                      <span
                        className={`w-12 h-12 rounded-full flex items-center justify-center text-white shadow-xs transition-transform ${
                          themeColor === c.value ? 'ring-2 ring-offset-2 ring-slate-900 scale-105' : ''
                        }`}
                        style={{ background: c.value }}
                      >
                        {themeColor === c.value && <Check className="w-5 h-5" />}
                      </span>
                      <span>{c.label}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </main>
        </>
      )}

      {/* ==================== MULTI-LANGUAGE SELECTOR ==================== */}
      {subScreen === 'lang' && (
        <>
          {renderTopSubBar('ভাষা / Language')}
          <main className="max-w-3xl mx-auto p-4 sm:p-6 space-y-4">
            <div className="bg-white rounded-2xl border border-slate-200 divide-y divide-slate-100 overflow-hidden">
              {(
                [
                  { code: 'both', title: 'বাংলা + English (দুই ভাষা একসাথে)' },
                  { code: 'bn', title: 'বাংলা' },
                  { code: 'en', title: 'English' },
                  { code: 'hi', title: 'हिन्दी (भारत)' },
                  { code: 'ar', title: 'العربية (RTL)' },
                ] as const
              ).map((item) => (
                <button
                  key={item.code}
                  type="button"
                  onClick={() => onChangeLang(item.code)}
                  className="w-full px-4 py-3.5 text-left flex items-center justify-between text-sm font-semibold hover:bg-slate-50"
                >
                  <span>{item.title}</span>
                  {lang === item.code && <Check className="w-4 h-4" style={{ color: accentHex }} />}
                </button>
              ))}
            </div>
          </main>
        </>
      )}

      {/* ==================== PROFILE SCREEN ==================== */}
      {subScreen === 'profile' && (
        <>
          {renderTopSubBar('আমার প্রোফাইল')}
          <main className="max-w-3xl mx-auto space-y-4 pb-8">
            <div className="bg-white border-b-8 border-slate-100 p-5 flex items-center gap-4">
              <label
                className="w-16 h-16 rounded-full border-2 overflow-hidden flex items-center justify-center bg-slate-50 cursor-pointer shrink-0"
                style={{ borderColor: accentHex }}
                title="ছবি পরিবর্তন করুন"
              >
                {avatarPhoto ? (
                  <img src={avatarPhoto} alt={userName} className="w-full h-full object-cover" />
                ) : (
                  <Camera className="w-6 h-6" style={{ color: accentHex }} />
                )}
                <input
                  type="file"
                  accept="image/*"
                  hidden
                  onChange={(e) => handlePhotoFile(e.target.files?.[0])}
                />
              </label>

              <div className="flex-1 min-w-0">
                <div className="text-base font-bold text-slate-900 truncate">{userName}</div>
                <div className="text-xs text-slate-600 font-mono truncate">
                  {userPhone || userSubtitle}
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">ছবি দিতে আইকনে চাপুন</div>
              </div>

              <button
                type="button"
                onClick={() => {
                  setDraftName(userName);
                  setEditingName((v) => !v);
                }}
                className="px-4 py-2 rounded-xl border text-xs font-bold shrink-0"
                style={{ borderColor: accentHex, color: accentHex }}
              >
                এডিট
              </button>
            </div>

            <div className="px-4 space-y-4">
              {editingName && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (draftName.trim()) {
                      onUpdateProfileName(draftName.trim());
                      setEditingName(false);
                    }
                  }}
                  className="bg-white rounded-2xl border border-slate-200 p-4 flex gap-2"
                >
                  <input
                    value={draftName}
                    onChange={(e) => setDraftName(e.target.value)}
                    placeholder="নতুন নাম লিখুন"
                    className="flex-1 border border-slate-300 rounded-xl px-3 py-2 text-sm"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-xl text-white text-xs font-bold"
                    style={{ background: themeColor }}
                  >
                    সংরক্ষণ করুন
                  </button>
                </form>
              )}

              {/* 16-Digit Refer ID & Card Display (Visible Inside User Account) */}
              {isSignedIn && (
                <div className="rounded-2xl bg-gradient-to-br from-slate-900 to-slate-800 text-white p-4 space-y-2.5 border border-slate-700 shadow-sm">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-[11px] font-bold text-emerald-300 flex items-center gap-1.5">
                      <IdCard className="w-4 h-4" /> আমার ১৬-ডিজিট রেফার ও কার্ড নম্বর
                    </div>
                    {userSubtitle && (
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-white/15 text-slate-200">
                        {userSubtitle}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-2 bg-white/10 rounded-xl px-3 py-2.5">
                    <span className="font-mono text-base sm:text-lg font-extrabold tracking-widest text-amber-300">
                      {props.referralCard4x4 || 'লোড হচ্ছে...'}
                    </span>
                    {props.referralCard4x4 && (
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(props.referralCard4x4 || '').catch(() => {});
                          setCopiedRefCard(true);
                          window.setTimeout(() => setCopiedRefCard(false), 1800);
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-white text-slate-900 text-xs font-bold inline-flex items-center gap-1 shrink-0 hover:bg-amber-50"
                      >
                        {copiedRefCard ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-600" /> কপি হয়েছে
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" /> কপি করুন
                          </>
                        )}
                      </button>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-300 leading-relaxed">
                    নতুন কেউ অ্যাকাউন্ট খুললে রেফার আইডি ঘরে আপনার এই ১৬-ডিজিটের নম্বরটি ব্যবহার করতে পারবেন, অথবা নিচের বাটন থেকে আপনি নিজেও অ্যাকাউন্ট খুলে দিতে পারবেন।
                  </p>
                </div>
              )}

              {/* Account Sign-in / Account Opening */}
              <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-bold text-slate-500">অ্যাকাউন্ট স্ট্যাটাস</div>
                  <div className="text-sm font-bold text-slate-900">
                    {isSignedIn ? 'ভেরিফায়েড অ্যাকাউন্ট (Signed In)' : 'অতিথি ব্যবহারকারী'}
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  {props.onOpenCustomerQr && (
                    <button
                      type="button"
                      onClick={props.onOpenCustomerQr}
                      className="px-3.5 py-2 rounded-xl border border-sky-200 bg-sky-50 text-xs font-bold text-sky-900 hover:bg-sky-100 inline-flex items-center gap-1.5"
                    >
                      <QrCode className="w-3.5 h-3.5" /> আমার ব্যক্তিগত QR কোড
                    </button>
                  )}
                  {isAdmin && props.onOpenBalancePermissionPanel && (
                    <button
                      type="button"
                      onClick={props.onOpenBalancePermissionPanel}
                      className="px-3.5 py-2 rounded-xl border border-amber-200 bg-amber-50 text-xs font-bold text-amber-900 hover:bg-amber-100 inline-flex items-center gap-1.5"
                    >
                      <Users className="w-3.5 h-3.5" /> কাস্টমার অ্যাকাউন্ট (Admin)
                    </button>
                  )}
                  {props.onOpenCompanySignupQr && (
                    <button
                      type="button"
                      onClick={props.onOpenCompanySignupQr}
                      className="px-3.5 py-2 rounded-xl border border-emerald-200 bg-emerald-50 text-xs font-bold text-emerald-800 hover:bg-emerald-100 inline-flex items-center gap-1.5"
                    >
                      <QrCode className="w-3.5 h-3.5" /> কোম্পানি QR কোড
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onOpenAccountOpening}
                    className="px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-800 hover:bg-slate-50"
                  >
                    নতুন অ্যাকাউন্ট খুলুন
                  </button>
                  {isSignedIn ? (
                    <button
                      type="button"
                      onClick={onSignOut}
                      className="px-3.5 py-2 rounded-xl bg-rose-50 text-rose-700 text-xs font-bold"
                    >
                      লগ আউট
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={onSignIn}
                      className="px-4 py-2 rounded-xl text-white text-xs font-bold"
                      style={{ background: themeColor }}
                    >
                      গুগল লগইন
                    </button>
                  )}
                </div>
              </div>

              <div className="bg-white rounded-2xl border border-slate-200 divide-y divide-slate-100 overflow-hidden">
                <div className="px-4 py-2.5 bg-slate-50 text-xs font-bold text-slate-500">
                  লেনদেনের ফিচার সেট করুন
                </div>
                {PREFERENCE_ITEMS.slice(8, 13).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => openNoteItem(item.id)}
                    className="w-full px-4 py-3 text-left flex items-center justify-between text-sm hover:bg-slate-50"
                  >
                    <span>{item.label}</span>
                    <ChevronRight className="w-4 h-4 text-slate-400" />
                  </button>
                ))}
              </div>

              <div className="bg-white rounded-2xl border border-slate-200 divide-y divide-slate-100 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setSubScreen('theme')}
                  className="w-full px-4 py-3 text-left flex items-center justify-between text-sm hover:bg-slate-50"
                >
                  <span>পছন্দের থিম পরিবর্তন করুন</span>
                  <ChevronRight className="w-4 h-4 text-slate-400" />
                </button>
                <button
                  type="button"
                  onClick={() => setSubScreen('categories')}
                  className="w-full px-4 py-3 text-left flex items-center justify-between text-sm hover:bg-slate-50"
                >
                  <span>ক্যাটাগরি ও সব সেবা (২০টি)</span>
                  <ChevronRight className="w-4 h-4 text-slate-400" />
                </button>
              </div>
            </div>
          </main>
        </>
      )}

      {/* ==================== ITEM NOTE / INFO DETAIL ==================== */}
      {subScreen === 'item_note' && (
        <>
          {renderTopSubBar(PREFERENCE_ITEMS.find((p) => p.id === activeNoteKey)?.label || 'তথ্য')}
          <main className="max-w-3xl mx-auto p-4 sm:p-6 space-y-4">
            <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-4">
              {(notesMap[activeNoteKey] || []).length === 0 ? (
                <p className="text-xs text-slate-500">এখনো কোনো সংরক্ষিত নোট নেই। নিচে আপনার তথ্য যোগ করুন।</p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {(notesMap[activeNoteKey] || []).map((n, i) => (
                    <div key={i} className="py-2.5 text-sm text-slate-800">{n}</div>
                  ))}
                </div>
              )}
              <form onSubmit={handleSaveNote} className="flex gap-2">
                <input
                  value={noteInput}
                  onChange={(e) => setNoteInput(e.target.value)}
                  placeholder="তথ্য লিখুন..."
                  className="flex-1 border border-slate-300 rounded-xl px-3 py-2 text-sm"
                />
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl text-white text-xs font-bold shrink-0"
                  style={{ background: themeColor }}
                >
                  সংরক্ষণ করুন
                </button>
              </form>
            </div>
          </main>
        </>
      )}

      {/* ==================== BUSINESS-ONLY BOOST ("বুস্ট") FEED ==================== */}
      {subScreen === 'boost' && (
        <>
          {renderTopSubBar('বুস্ট')}
          <main className="max-w-5xl mx-auto p-4 sm:p-6 space-y-5">
            <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 mb-1">
                  <Flame className="w-3.5 h-3.5" /> BUSINESS_ONLY FEED
                </div>
                <h2 className="text-base font-extrabold text-slate-900">
                  বাণিজ্যিক পণ্য ও ব্যবসা প্রমোশন বুস্ট
                </h2>
                <p className="text-xs text-slate-500">
                  এখানে শুধুমাত্র অনুমোদিত B2B পণ্য, ব্যবসা বিজ্ঞাপন ও বাণিজ্যিক অফার প্রদর্শিত হয় (ব্যক্তিগত পোস্ট অনুমোদিত নয়)।
                </p>
              </div>
              <button
                type="button"
                onClick={() => onOpenMarket('vendors')}
                className="px-4 py-2 rounded-xl text-white text-xs font-bold"
                style={{ background: themeColor }}
              >
                আপনার শপ ও পণ্য যুক্ত করুন
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {products
                .filter((p) => p.active !== false)
                .slice(0, 12)
                .map((p) => {
                  const thumb = p.imageUrls?.find((u) => u && u.trim());
                  return (
                    <div
                      key={p.id}
                      className="pcb-card-3d rounded-2xl bg-white border border-slate-200 overflow-hidden flex flex-col justify-between shadow-2xs"
                    >
                      <button
                        type="button"
                        onClick={() => onOpenProductDetail(p)}
                        className="text-left"
                      >
                        <div className="aspect-[16/10] w-full bg-slate-100 overflow-hidden">
                          {thumb ? (
                            <img
                              src={thumb}
                              alt={p.name}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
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
                        </div>
                        <div className="p-3.5 space-y-1">
                          <span className="inline-block text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                            B2B / বাণিজ্যিক · {p.category}
                          </span>
                          <div className="text-sm font-bold text-slate-900 line-clamp-1">{p.name}</div>
                          <p className="text-xs text-slate-500 line-clamp-2">{p.shortDesc}</p>
                        </div>
                      </button>
                      <div className="px-3.5 pb-3.5 pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                        <span className="font-mono font-bold text-sm" style={{ color: accentHex }}>
                          ৳{p.price}
                        </span>
                        <button
                          type="button"
                          onClick={() => onOrderProduct(p)}
                          className="px-3 py-1.5 rounded-xl text-white text-xs font-bold inline-flex items-center gap-1"
                          style={{ background: themeColor }}
                        >
                          <Flame className="w-3.5 h-3.5" /> বুস্ট / অর্ডার
                        </button>
                      </div>
                    </div>
                  );
                })}
            </div>
          </main>
        </>
      )}

      {/* ==================== MANDATORY DPS & DEATH INSURANCE DASHBOARD ==================== */}
      {subScreen === 'dps' && (
        <CustomerDpsDashboard
          themeColor={themeColor}
          gateToken={props.gateToken}
          walletBalance={walletBalance}
          onRefreshWallet={() => props.onFundsUpdated?.(walletBalance)}
          onBack={() => setSubScreen('home')}
        />
      )}

      {/* ==================== ATOMIC FUND-TO-FUND POINT TRANSFER MODAL ==================== */}
      {showTransferModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-slate-200 max-w-md w-full p-5 sm:p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <span
                  className="w-9 h-9 rounded-xl text-white flex items-center justify-center"
                  style={{ background: themeColor }}
                >
                  <ArrowLeftRight className="w-4 h-4" />
                </span>
                <div>
                  <h3 className="text-base font-extrabold text-slate-900">ফান্ড-টু-ফান্ড পয়েন্ট ট্রান্সফার</h3>
                  <p className="text-[11px] text-slate-500">অ্যাটমিক সার্ভার-ভেরিফাইড লেজার ট্রান্সফার</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowTransferModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                aria-label="বন্ধ করুন"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-[11px] text-slate-600 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2">
              ব্যালেন্স কেবল প্রোফাইল ছবির পাশে <strong>অ্যাকাউন্ট দেখুন</strong> বাটনে প্রদর্শিত হয়। নিচ থেকে উৎস ও গন্তব্য ফান্ড নির্বাচন করে ট্রান্সফার করুন।
            </p>

            {transferErr && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-800">
                {transferErr}
              </div>
            )}
            {transferMsg && (
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs font-semibold text-emerald-800">
                {transferMsg}
              </div>
            )}

            <form onSubmit={submitPointTransfer} className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">উৎস ফান্ড (From)</label>
                <select
                  value={fromFundId}
                  onChange={(e) => setFromFundId(e.target.value)}
                  className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm bg-white"
                >
                  <option value="wallet_balance">মূল ওয়ালেট ফান্ড (BDT)</option>
                  <option value="available_points">উপলব্ধ পয়েন্ট ফান্ড (Available Points)</option>
                  <option value="earned_points">অর্জিত পয়েন্ট ফান্ড (Earned Points)</option>
                  <option value="work_points">ওয়ার্ক পয়েন্ট ফান্ড (Work Points)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">গন্তব্য ফান্ড (To)</label>
                <select
                  value={toFundId}
                  onChange={(e) => setToFundId(e.target.value)}
                  className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm bg-white"
                >
                  <option value="available_points">উপলব্ধ পয়েন্ট ফান্ড (Available Points)</option>
                  <option value="wallet_balance">মূল ওয়ালেট ফান্ড (BDT)</option>
                  <option value="earned_points">অর্জিত পয়েন্ট ফান্ড (Earned Points)</option>
                  <option value="work_points">ওয়ার্ক পয়েন্ট ফান্ড (Work Points)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">পয়েন্টের পরিমাণ</label>
                <input
                  type="number"
                  min={1}
                  max={1000000}
                  value={transferPoints}
                  onChange={(e) => setTransferPoints(e.target.value)}
                  placeholder="যেমন: 500"
                  className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm font-mono"
                  required
                />
              </div>
              <button
                type="submit"
                disabled={transferBusy}
                className="w-full py-2.5 rounded-xl text-white text-sm font-bold shadow-xs disabled:opacity-60"
                style={{ background: themeColor }}
              >
                {transferBusy ? 'ট্রান্সফার হচ্ছে...' : 'পয়েন্ট ট্রান্সফার নিশ্চিত করুন'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* ==================== STICKY MOBILE BOTTOM TAB BAR (5 TABS WITH প্রাচীন হোয়াটসঅ্যাপ & বুস্ট) ==================== */}
      <nav
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 h-16 bg-white/95 backdrop-blur-md border-t border-slate-200 grid grid-cols-5 items-center"
        aria-label="মোবাইল নেভিগেশন"
      >
        {[
          { id: 'home', label: trLabel('হোম', lang), icon: Home, onClick: () => setSubScreen('home') },
          { id: 'chatbook', label: trLabel('প্রাচীন হোয়াটসঅ্যাপ', lang), icon: MessageCircle, onClick: () => setSubScreen('chatbook') },
          { id: 'qr', label: 'QR', icon: QrCode, onClick: () => onOpenQr() },
          { id: 'boost', label: trLabel('বুস্ট', lang), icon: Flame, onClick: () => setSubScreen('boost') },
          { id: 'history', label: trLabel('ইনবক্স', lang), icon: Mail, onClick: () => setSubScreen('history') },
        ].map((tab) => {
          const Icon = tab.icon;
          const isActive = subScreen === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={tab.onClick}
              className="min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold transition-colors px-0.5"
              style={{ color: isActive ? accentHex : '#475569' }}
            >
              <Icon className="w-5 h-5 shrink-0" />
              <span className="truncate max-w-full">{tab.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
