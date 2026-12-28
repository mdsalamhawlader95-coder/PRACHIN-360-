import React, { useRef, useState } from 'react';
import {
  BookOpen,
  Briefcase,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  Cross,
  Eye,
  EyeOff,
  FileText,
  FlaskConical,
  LayoutGrid,
  LogOut,
  MapPin,
  Menu,
  Search,
  ShoppingCart,
  Stethoscope,
  Store,
  User as UserIcon,
  Wallet,
  X,
  Zap,
} from 'lucide-react';
import type { ServiceCategory } from '../data/services.ts';
import type { BrandingConfigDTO } from './admin/adminTypes.ts';
import { resolveBrandingColors } from '../lib/themePresets.ts';
import { getDynText } from '../lib/dynamicContent.ts';

type HeaderViewId =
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

interface PrachinWhiteHeaderProps {
  branding?: Partial<BrandingConfigDTO> | null;
  dynamicContent?: Record<string, string> | null;
  activeView: HeaderViewId;
  activeCatFilter: string;
  categories: ServiceCategory[];
  searchValue: string;
  onSearchChange: (val: string) => void;
  onSearchSubmit: () => void;
  onNavigate: (view: HeaderViewId) => void;
  onSelectCategory: (catId: string) => void;
  onOpenOrders: () => void;
  onOpenFlashOffer: () => void;
  ordersCount: number;
  cartCount: number;
  walletBalance: number;
  balanceShown: boolean;
  showWalletButton: boolean;
  onToggleBalance: () => void;
  isSignedIn: boolean;
  userName: string;
  userSubtitle: string;
  onSignIn: () => void;
  onSignOut: () => void;
}

const DELIVERY_AREAS = [
  'সমগ্র বাংলাদেশ',
  'ঢাকা মেট্রো',
  'চট্টগ্রাম',
  'রাজশাহী',
  'খুলনা',
  'সিলেট',
  'বরিশাল',
  'রংপুর',
  'ময়মনসিংহ',
];

export function PrachinWhiteHeader({
  branding,
  dynamicContent,
  activeView,
  activeCatFilter,
  categories,
  searchValue,
  onSearchChange,
  onSearchSubmit,
  onNavigate,
  onSelectCategory,
  onOpenOrders,
  onOpenFlashOffer,
  ordersCount,
  cartCount,
  walletBalance,
  balanceShown,
  showWalletButton,
  onToggleBalance,
  isSignedIn,
  userName,
  userSubtitle,
  onSignIn,
  onSignOut,
}: PrachinWhiteHeaderProps) {
  const [deliveryArea, setDeliveryArea] = useState('সমগ্র বাংলাদেশ');
  const [showAreaMenu, setShowAreaMenu] = useState(false);
  const [showOrderMenu, setShowOrderMenu] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [logoFailed, setLogoFailed] = useState(false);
  const catScrollRef = useRef<HTMLDivElement | null>(null);

  const colors = resolveBrandingColors(branding);
  const rawLogoSrc =
    branding?.lightLogoUrl ||
    branding?.logoUrl ||
    branding?.appLogoUrl ||
    '/assets/aistudio/WhatsApp_Image_2026-11-11_at_9.57.31_AM_a605ca95.jpeg';
  React.useEffect(() => {
    setLogoFailed(false);
  }, [rawLogoSrc]);
  const logoSrc = !logoFailed ? rawLogoSrc : '';

  const scrollCategoriesRight = () => {
    catScrollRef.current?.scrollBy({ left: 240, behavior: 'smooth' });
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      onSearchSubmit();
    }
  };

  const quickTabs: Array<{
    id: string;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    isActive: boolean;
    onClick: () => void;
  }> = [
    {
      id: 'all',
      label: getDynText(dynamicContent, 'nav.all_tab', 'সব'),
      icon: LayoutGrid,
      isActive: activeView === 'home' || activeView === 'services',
      onClick: () => onNavigate('home'),
    },
    {
      id: 'store',
      label: getDynText(dynamicContent, 'nav.store_tab', 'স্টোর'),
      icon: Store,
      isActive: activeView === 'market',
      onClick: () => onNavigate('market'),
    },
    {
      id: 'supplements',
      label: getDynText(dynamicContent, 'nav.supplements_tab', 'সাপ্লিমেন্ট'),
      icon: FlaskConical,
      isActive: activeView === 'supplements',
      onClick: () => onNavigate('supplements'),
    },
    {
      id: 'doctors',
      label: getDynText(dynamicContent, 'nav.doctors_tab', 'ডাক্তার'),
      icon: Stethoscope,
      isActive: activeView === 'doctors',
      onClick: () => onNavigate('doctors'),
    },
    {
      id: 'entrepreneur',
      label: getDynText(dynamicContent, 'nav.entrepreneur_tab', 'উদ্যোক্তা কিট'),
      icon: Briefcase,
      isActive: activeView === 'entrepreneur_kit',
      onClick: () => onNavigate('entrepreneur_kit'),
    },
  ];

  return (
    <header className="sticky top-0 z-30 w-full bg-white text-slate-900 border-b border-slate-200 shadow-xs">
      {/* Row 1: Main White Bar (Logo, Delivery Location, Search, Account, Orders, Cart, Balance) */}
      <div className="max-w-7xl mx-auto px-3 sm:px-5 lg:px-8 py-2.5 flex flex-wrap md:flex-nowrap items-center justify-between gap-2.5 md:gap-4 min-w-0">
        {/* Left: Hamburger (Mobile/Tablet) + Animated 3D Prachin Logo + Delivery Location */}
        <div className="flex items-center gap-2 sm:gap-3.5 shrink-0 min-w-0">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className="lg:hidden p-2 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 shrink-0"
            aria-label="নেভিগেশন মেনু খুলুন"
          >
            <Menu className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={() => onNavigate('home')}
            className="flex items-center gap-2.5 shrink-0 focus:outline-none group"
            aria-label="প্রাচীন ৩৬০ হোম"
          >
            {logoSrc ? (
              <div className="flex items-center gap-2.5">
                <div className="p360-logo-3d-wrap">
                  <img
                    src={logoSrc}
                    alt={branding?.appName || 'প্রাচীন ৩৬০ ডিগ্রি'}
                    onError={() => setLogoFailed(true)}
                    className="p360-logo-3d-header h-10 w-10 sm:h-11 sm:w-11 rounded-xl object-cover border border-amber-300/80 shadow-sm bg-[#0B1F3A]"
                  />
                </div>
                <div className="leading-none text-left hidden sm:block">
                  <span
                    className="p360-display block text-base sm:text-lg font-bold tracking-tight"
                    style={{ color: colors.primary }}
                  >
                    {branding?.appName?.split('(')[0]?.trim() || 'প্রাচীন ৩৬০'}
                  </span>
                  <span className="block text-[10px] font-bold tracking-tight mt-0.5 text-slate-500">
                    ১১২+ সেবা • ডিজিটাল সুপার অ্যাপ
                  </span>
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <div
                  className="w-9 h-9 sm:w-10 sm:h-10 rounded-full border-2 flex items-center justify-center bg-white shrink-0 shadow-xs"
                  style={{ borderColor: colors.primary }}
                >
                  <div
                    className="w-6 h-6 rounded-md flex items-center justify-center text-white"
                    style={{ backgroundColor: colors.accent }}
                  >
                    <Cross className="w-3.5 h-3.5 stroke-[3]" />
                  </div>
                </div>
                <div className="leading-none text-left">
                  <span
                    className="p360-display block text-lg sm:text-[21px] font-bold tracking-tight"
                    style={{ color: colors.primary }}
                  >
                    {branding?.appName?.split('(')[0]?.trim() || 'প্রাচীন'}
                  </span>
                  <span
                    className="block text-[10px] font-bold tracking-tight mt-0.5"
                    style={{ color: colors.accent }}
                  >
                    ৩৬০ ডিগ্রি
                  </span>
                </div>
              </div>
            )}
          </button>

          {/* Delivery Location Selector */}
          <div className="relative hidden sm:block">
            <button
              type="button"
              onClick={() => setShowAreaMenu((prev) => !prev)}
              className="flex items-center gap-1.5 text-left px-2 py-1 rounded-xl hover:bg-slate-50 transition"
            >
              <MapPin className="w-4 h-4 text-slate-600 shrink-0" />
              <span className="leading-tight">
                <span className="block text-[10px] text-slate-500">ডেলিভারি এলাকা</span>
                <span className="inline-flex items-center gap-1 text-xs font-bold text-slate-800 whitespace-nowrap">
                  {deliveryArea} <ChevronDown className="w-3 h-3 text-slate-500" />
                </span>
              </span>
            </button>
            {showAreaMenu && (
              <div className="absolute left-0 mt-1.5 w-44 bg-white border border-slate-200 rounded-xl shadow-lg py-1.5 z-50">
                {DELIVERY_AREAS.map((area) => (
                  <button
                    key={area}
                    type="button"
                    onClick={() => {
                      setDeliveryArea(area);
                      setShowAreaMenu(false);
                    }}
                    className={`w-full text-left px-3 py-1.5 text-xs hover:bg-slate-50 ${
                      deliveryArea === area ? 'font-bold' : 'text-slate-700'
                    }`}
                    style={deliveryArea === area ? { color: colors.primary } : undefined}
                  >
                    {area}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Center: Search Bar (wraps to full width on tiny phones for crisp usability) */}
        <div className="order-3 md:order-2 w-full md:flex-1 md:max-w-xl flex items-stretch rounded-xl border border-slate-200 bg-slate-50/70 focus-within:bg-white focus-within:border-slate-300 overflow-hidden transition">
          <div className="flex items-center pl-3 text-slate-400 shrink-0">
            <Search className="w-4 h-4" />
          </div>
          <input
            type="text"
            value={searchValue}
            onChange={(e) => onSearchChange(e.target.value)}
            onKeyDown={handleSearchKeyDown}
            placeholder={getDynText(dynamicContent, 'placeholder.search', 'সাপ্লিমেন্ট, হারবাল, ডাক্তার, স্বাস্থ্যসেবা খুঁজুন...')}
            className="flex-1 min-w-0 bg-transparent px-2.5 py-2 text-xs sm:text-[13px] text-slate-800 placeholder-slate-400 focus:outline-none"
          />
          <button
            type="button"
            onClick={onSearchSubmit}
            className="px-4 sm:px-5 py-2 text-xs sm:text-[13px] font-bold text-white whitespace-nowrap shrink-0 transition hover:opacity-90"
            style={{ backgroundColor: colors.primary }}
          >
            {getDynText(dynamicContent, 'button.search', 'খুঁজুন')}
          </button>
        </div>

        {/* Right: Account, Orders, Cart, Balance Pill */}
        <div className="order-2 md:order-3 flex items-center gap-2 sm:gap-3.5 shrink-0">
          {/* Account */}
          {isSignedIn ? (
            <button
              type="button"
              onClick={onSignOut}
              className="hidden lg:flex items-center gap-2 text-left hover:bg-slate-50 px-2 py-1 rounded-xl transition"
              title="সাইন আউট করতে ক্লিক করুন"
            >
              <UserIcon className="w-5 h-5 text-slate-600 shrink-0" />
              <span className="leading-tight">
                <span className="block text-[10px] text-slate-500">অ্যাকাউন্ট</span>
                <span className="inline-flex items-center gap-1 text-xs font-bold text-slate-800 max-w-[110px] truncate">
                  {userName} <LogOut className="w-3 h-3 text-slate-400 shrink-0" />
                </span>
                <span className="block text-[10px] text-slate-400 truncate max-w-[115px]">{userSubtitle}</span>
              </span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onSignIn}
              className="flex items-center gap-1.5 text-left hover:bg-slate-50 px-2 py-1 rounded-xl transition"
            >
              <UserIcon className="w-5 h-5 text-slate-700 shrink-0" />
              <span className="hidden sm:block leading-tight">
                <span className="block text-[10px] text-slate-500">অ্যাকাউন্ট</span>
                <span className="block text-xs font-bold text-slate-800 whitespace-nowrap">সাইন ইন</span>
              </span>
            </button>
          )}

          {/* Orders */}
          <button
            type="button"
            onClick={onOpenOrders}
            className="flex items-center gap-1.5 hover:bg-slate-50 px-2 py-1 rounded-xl transition"
            aria-label="অর্ডার তালিকা"
          >
            <FileText className="w-5 h-5 text-slate-700 shrink-0" />
            <span className="hidden sm:block leading-tight text-left">
              <span className="block text-[10px] text-slate-500">অর্ডার</span>
              <span className="block text-xs font-bold text-slate-900 font-mono tabular-nums">{ordersCount}</span>
            </span>
          </button>

          {/* Store / Cart */}
          <button
            type="button"
            onClick={() => onNavigate('market')}
            className="relative flex items-center gap-1.5 hover:bg-slate-50 px-2 py-1 rounded-xl transition"
            aria-label="মার্কেট ও কার্ট"
          >
            <span className="relative">
              <ShoppingCart className="w-5 h-5 text-slate-700" />
              <span
                className="absolute -top-1.5 -right-2 min-w-[16px] h-4 px-1 rounded-full text-white text-[9px] font-bold flex items-center justify-center font-mono"
                style={{ backgroundColor: colors.accent }}
              >
                {cartCount}
              </span>
            </span>
            <span className="hidden sm:block leading-tight text-left">
              <span className="block text-[10px] text-slate-500">স্টোর</span>
              <span className="block text-xs font-bold text-slate-900 font-mono tabular-nums">{cartCount}</span>
            </span>
          </button>

          {/* Balance Button */}
          {showWalletButton && (
            <button
              type="button"
              onClick={onToggleBalance}
              className="px-3 sm:px-3.5 py-2 rounded-lg text-white text-[11px] sm:text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shadow-xs transition hover:opacity-90 shrink-0"
              style={{ backgroundColor: colors.accent }}
              aria-label="ব্যালেন্স দেখুন"
            >
              {balanceShown ? (
                <EyeOff className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <Wallet className="w-3.5 h-3.5 shrink-0" />
              )}
              <span className="font-mono tabular-nums">
                {balanceShown ? `৳${walletBalance.toLocaleString('en-US')}` : 'ব্যালেন্স দেখুন'}
              </span>
              {!balanceShown && <Eye className="w-3 h-3 hidden sm:inline opacity-80" />}
            </button>
          )}
        </div>
      </div>

      {/* Row 2: Quick Feature Strip */}
      <div className="border-t border-slate-100 bg-white">
        <div className="max-w-7xl mx-auto px-3 sm:px-5 lg:px-8 flex items-center justify-between gap-3 overflow-x-auto no-scrollbar">
          {/* Left: Flash Offer */}
          <button
            type="button"
            onClick={onOpenFlashOffer}
            className="hidden md:inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 hover:text-slate-900 py-2.5 whitespace-nowrap shrink-0"
          >
            <Zap className="w-3.5 h-3.5 text-amber-500 fill-amber-400" />
            <span>বিশেষ অফার ও ছাড়</span>
          </button>

          {/* Center: Core Prachin Tabs */}
          <nav className="flex items-center gap-1 sm:gap-2 mx-auto md:mx-0">
            {quickTabs.map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={tab.onClick}
                  className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 py-2.5 text-xs font-bold whitespace-nowrap border-b-2 transition-colors shrink-0 ${
                    tab.isActive ? 'text-slate-900' : 'border-transparent text-slate-600 hover:text-slate-900'
                  }`}
                  style={
                    tab.isActive
                      ? { borderBottomColor: colors.primary, color: colors.primary }
                      : undefined
                  }
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Right: Health Blog + Quick Order */}
          <div className="hidden lg:flex items-center gap-4 shrink-0 relative">
            <button
              type="button"
              onClick={() => onNavigate('health')}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 hover:text-slate-900 whitespace-nowrap"
            >
              <BookOpen className="w-4 h-4 text-slate-500" />
              <span>স্বাস্থ্য ব্লগ</span>
            </button>
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowOrderMenu((prev) => !prev)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700 hover:text-slate-900 whitespace-nowrap"
              >
                <ClipboardList className="w-4 h-4 text-slate-500" />
                <span>অর্ডার করুন</span>
                <ChevronDown className="w-3 h-3 text-slate-500" />
              </button>
              {showOrderMenu && (
                <div className="absolute right-0 mt-2 w-48 bg-white border border-slate-200 rounded-xl shadow-lg py-1.5 z-50 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setShowOrderMenu(false);
                      onNavigate('supplements');
                    }}
                    className="w-full text-left px-3 py-2 hover:bg-slate-50 font-medium text-slate-700"
                  >
                    ১০০ ফুড সাপ্লিমেন্ট অর্ডার
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowOrderMenu(false);
                      onNavigate('market');
                    }}
                    className="w-full text-left px-3 py-2 hover:bg-slate-50 font-medium text-slate-700"
                  >
                    প্রাচীন সুপার শপ থেকে কিনুন
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowOrderMenu(false);
                      onOpenOrders();
                    }}
                    className="w-full text-left px-3 py-2 hover:bg-slate-50 font-medium text-slate-700"
                  >
                    অর্ডার ট্র্যাকিং ও কুরিয়ার
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowOrderMenu(false);
                      onNavigate('chat');
                    }}
                    className="w-full text-left px-3 py-2 hover:bg-slate-50 font-medium text-slate-700"
                  >
                    চ্যাটে সরাসরি অর্ডার
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Row 3: Horizontal Category Bar (Real Prachin Categories) */}
      <div className="border-t border-slate-100 bg-white">
        <div className="max-w-7xl mx-auto px-3 sm:px-5 lg:px-8 flex items-center gap-2">
          <div
            ref={catScrollRef}
            className="flex-1 flex items-center gap-4 sm:gap-5 overflow-x-auto no-scrollbar py-2"
          >
            <button
              type="button"
              onClick={() => {
                onSelectCategory('all');
                onNavigate('home');
              }}
              className={`text-xs font-semibold whitespace-nowrap pb-1 border-b-2 transition-colors shrink-0 ${
                activeView === 'home' && activeCatFilter === 'all'
                  ? 'font-bold'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
              style={
                activeView === 'home' && activeCatFilter === 'all'
                  ? { color: colors.primary, borderBottomColor: colors.primary }
                  : undefined
              }
            >
              হোম
            </button>
            {categories.map((cat) => {
              const isSelected = activeCatFilter === cat.id && (activeView === 'home' || activeView === 'services');
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => onSelectCategory(cat.id)}
                  className={`text-xs whitespace-nowrap pb-1 border-b-2 transition-colors shrink-0 ${
                    isSelected
                      ? 'font-bold'
                      : 'border-transparent text-slate-600 hover:text-slate-900 font-medium'
                  }`}
                  style={
                    isSelected
                      ? { color: colors.primary, borderBottomColor: colors.primary }
                      : undefined
                  }
                >
                  {cat.titleBn}
                </button>
              );
            })}
          </div>
          <button
            type="button"
            onClick={scrollCategoriesRight}
            className="w-7 h-7 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 flex items-center justify-center text-slate-600 shrink-0 shadow-xs"
            aria-label="আরও ক্যাটাগরি দেখুন"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Mobile & Tablet Slide-Over Navigation Drawer */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-xs lg:hidden flex"
          onClick={() => setMobileMenuOpen(false)}
        >
          <div
            className="w-72 max-w-[85vw] bg-white h-full shadow-2xl flex flex-col overflow-y-auto p-4 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5 min-w-0">
                <img
                  src="/assets/aistudio/WhatsApp_Image_2026-11-11_at_9.57.31_AM_a605ca95.jpeg"
                  alt="প্রাচীন ৩৬০"
                  className="w-9 h-9 rounded-xl object-cover border border-amber-300"
                />
                <div className="min-w-0">
                  <p className="text-sm font-bold text-slate-900 truncate">প্রাচীন ৩৬০</p>
                  <p className="text-[11px] text-slate-500">মেনু ও ক্যাটাগরি</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-600"
                aria-label="মেনু বন্ধ করুন"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-1">
              {quickTabs.map((tab) => {
                const Icon = tab.icon;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      tab.onClick();
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-bold transition ${
                      tab.isActive ? 'bg-slate-100 text-slate-900' : 'text-slate-600 hover:bg-slate-50'
                    }`}
                    style={tab.isActive ? { color: colors.primary } : undefined}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => {
                  onNavigate('health');
                  setMobileMenuOpen(false);
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-50"
              >
                <BookOpen className="w-4 h-4 shrink-0" />
                <span>স্বাস্থ্য লাইব্রেরি</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onOpenOrders();
                  setMobileMenuOpen(false);
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-50"
              >
                <ClipboardList className="w-4 h-4 shrink-0" />
                <span>আমার অর্ডার ({ordersCount})</span>
              </button>
            </div>

            <div className="border-t border-slate-100 pt-3">
              <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider px-2 mb-2">
                সেবা বিভাগসমূহ
              </p>
              <div className="space-y-1">
                {categories.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => {
                      onSelectCategory(cat.id);
                      setMobileMenuOpen(false);
                    }}
                    className="w-full text-left px-3 py-2 rounded-lg text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center justify-between"
                  >
                    <span>{cat.titleBn}</span>
                    <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                  </button>
                ))}
              </div>
            </div>

            <div className="pt-2 border-t border-slate-100">
              {isSignedIn ? (
                <button
                  type="button"
                  onClick={() => {
                    onSignOut();
                    setMobileMenuOpen(false);
                  }}
                  className="w-full py-2.5 rounded-xl bg-rose-50 text-rose-700 text-xs font-bold flex items-center justify-center gap-1.5"
                >
                  <LogOut className="w-4 h-4" /> সাইন আউট ({userName})
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    onSignIn();
                    setMobileMenuOpen(false);
                  }}
                  className="w-full py-2.5 rounded-xl text-white text-xs font-bold"
                  style={{ backgroundColor: colors.primary }}
                >
                  সাইন ইন করুন
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
