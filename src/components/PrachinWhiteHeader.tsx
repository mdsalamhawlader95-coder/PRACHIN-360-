import React, { useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  ChevronLeft,
  Eye,
  EyeOff,
  FileText,
  FlaskConical,
  LayoutGrid,
  LogIn,
  LogOut,
  Menu,
  Newspaper,
  Search,
  ShoppingBag,
  ShoppingCart,
  Sparkles,
  Stethoscope,
  Store,
  User,
  UserPlus,
  Wallet,
  X,
  Zap,
} from 'lucide-react';
import { getDynText } from '../lib/dynamicContent.ts';
import type { ServiceCategory } from '../data/services.ts';
import type { BrandingConfigDTO } from './admin/adminTypes.ts';

export interface PrachinWhiteHeaderProps {
  branding?: BrandingConfigDTO | null;
  dynamicContent?: Record<string, string> | null;
  activeView: string;
  activeCatFilter: string;
  categories: ServiceCategory[];
  searchValue: string;
  onSearchChange: (val: string) => void;
  onSearchSubmit: () => void;
  onNavigate: (view: 'home' | 'services' | 'market' | 'supplements' | 'doctors' | 'health' | 'tools' | 'saas') => void;
  onSelectCategory: (catId: string) => void;
  onOpenOrders: () => void;
  onOpenFlashOffer: () => void;
  ordersCount: number;
  cartCount: number;
  walletBalance: number;
  balanceShown: boolean;
  showWalletButton?: boolean;
  onToggleBalance: () => void;
  isSignedIn: boolean;
  userName?: string;
  userSubtitle?: string;
  onSignIn?: () => void;
  onSignOut?: () => void;
  onOpenAccountModal?: () => void;
}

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
  showWalletButton = true,
  onToggleBalance,
  isSignedIn,
  userName = 'অতিথি ব্যবহারকারী',
  userSubtitle = 'লগইন করুন',
  onSignIn,
  onSignOut,
  onOpenAccountModal,
}: PrachinWhiteHeaderProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [userDropdownOpen, setUserDropdownOpen] = useState(false);
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  // Dynamic texts with clean Bengali fallbacks
  const searchPlaceholder = getDynText(
    dynamicContent,
    'header.search_placeholder',
    'পণ্য, স্বাস্থ্যসেবা, সাপ্লিমেন্ট খুঁজুন...',
  );
  const flashSaleText = getDynText(
    dynamicContent,
    'header.flash_sale',
    'অফার ও সাপ্লিমেন্ট',
  );
  const balanceButtonText = getDynText(
    dynamicContent,
    'hero.secondary_cta',
    'ব্যালেন্স দেখুন',
  );

  const scrollCategories = (direction: 'left' | 'right') => {
    if (scrollContainerRef.current) {
      const offset = direction === 'left' ? -240 : 240;
      scrollContainerRef.current.scrollBy({ left: offset, behavior: 'smooth' });
    }
  };

  const navTabs = [
    { id: 'home', label: 'সব', icon: LayoutGrid, view: 'home' as const },
    { id: 'marketplace', label: 'বাজার', icon: Store, view: 'market' as const },
    { id: 'health', label: 'স্বাস্থ্য গাইড', icon: FlaskConical, view: 'health' as const },
    { id: 'doctors', label: 'ডাক্তার', icon: Stethoscope, view: 'doctors' as const },
    { id: 'supplements', label: 'সাপ্লিমেন্ট', icon: Sparkles, view: 'supplements' as const },
  ];

  return (
    <header className="sticky top-0 z-40 bg-white border-b border-gray-200 shadow-xs font-sans">
      {/* ================= Row 1: Brand Logo, Location, Global Search Bar, Account & Cart & Balance ================= */}
      <div className="max-w-7xl mx-auto px-2 sm:px-4 lg:px-8 py-1.5 sm:py-2 flex items-center justify-between gap-2 sm:gap-4">
        {/* Left: Brand Logo + Wallet Balance Pill with Eye Icon */}
        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          <button
            onClick={() => onNavigate('home')}
            className="flex items-center gap-1.5 group text-left focus:outline-hidden"
            title="PRACHIN 360 Home"
          >
            {branding?.logoUrl || branding?.lightLogoUrl ? (
              <img
                src={branding.logoUrl || branding.lightLogoUrl}
                alt="PRACHIN 360"
                className="h-8 sm:h-10 w-auto object-contain transition-transform group-hover:scale-105"
              />
            ) : (
              <div className="flex items-center gap-1.5">
                <div className="relative w-8 h-8 sm:w-10 sm:h-10 rounded-full bg-emerald-50 border-2 border-emerald-600 flex items-center justify-center text-emerald-700 shadow-xs group-hover:rotate-12 transition-transform duration-300">
                  <div className="text-center font-black text-xs leading-tight text-emerald-800">
                    ৩৬০°
                  </div>
                </div>
                <div>
                  <div className="text-emerald-800 font-black text-sm sm:text-base leading-tight tracking-tight flex items-center gap-1">
                    <span>প্রাচীন</span>
                    <span className="text-red-700 font-extrabold text-xs sm:text-sm">৩৬০ ডিগ্রি</span>
                  </div>
                  <div className="text-[9px] sm:text-[10px] text-gray-500 font-medium tracking-tight">
                    {branding?.slogan || 'টাকা নয়, সেবাই আমাদের লক্ষ্য'}
                  </div>
                </div>
              </div>
            )}
          </button>

          {showWalletButton && (
            <button
              type="button"
              onClick={onToggleBalance}
              className="flex items-center gap-1 px-2 py-1 sm:px-3 sm:py-1.5 rounded-lg bg-[#8E1B31] hover:bg-[#721527] active:scale-95 text-white font-semibold text-[11px] sm:text-xs shadow-xs transition-all shrink-0"
              title="ডিজিটাল পয়েন্ট ও ওয়ালেট ব্যালেন্স"
            >
              <Wallet className="w-3.5 h-3.5 shrink-0" />
              <span>
                {balanceShown ? `৳ ${walletBalance.toFixed(2)}` : balanceButtonText}
              </span>
              {balanceShown ? <EyeOff className="w-3.5 h-3.5 shrink-0 ml-0.5" /> : <Eye className="w-3.5 h-3.5 shrink-0 ml-0.5" />}
            </button>
          )}
        </div>

        {/* Center: Search Bar */}
        <div className="flex-1 max-w-xl mx-auto">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              onSearchSubmit();
            }}
            className="relative flex items-center"
          >
            <div className="relative w-full">
              <Search className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchValue}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder={searchPlaceholder}
                className="w-full pl-9 pr-24 py-2 sm:py-2.5 text-xs sm:text-sm bg-gray-50 hover:bg-gray-100/70 focus:bg-white border border-gray-300 focus:border-emerald-700 focus:ring-1 focus:ring-emerald-700 rounded-lg transition-colors placeholder:text-gray-400 text-gray-800 outline-hidden"
              />
              <button
                type="submit"
                className="absolute right-1 top-1 bottom-1 px-4 sm:px-5 bg-emerald-800 hover:bg-emerald-900 active:scale-95 text-white text-xs sm:text-sm font-semibold rounded-md transition-all flex items-center justify-center shadow-xs"
              >
                খুঁজুন
              </button>
            </div>
          </form>
        </div>

        {/* Right: Account, Orders, Cart, Balance */}
        <div className="flex items-center gap-2 sm:gap-4 shrink-0">
          {/* Account Profile / Login Dropdown */}
          <div className="relative">
            <button
              onClick={() => {
                if (!isSignedIn && onSignIn) {
                  onSignIn();
                } else {
                  setUserDropdownOpen((prev) => !prev);
                }
              }}
              className="flex items-center gap-2 text-left hover:bg-gray-50 p-1.5 rounded-lg transition-colors"
            >
              <div className="w-8 h-8 rounded-full bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-800">
                <User className="w-4 h-4" />
              </div>
              <div className="hidden md:block">
                <div className="text-[10px] text-gray-400 font-medium">অ্যাকাউন্ট</div>
                <div className="text-xs font-semibold text-gray-800 max-w-[110px] truncate flex items-center gap-0.5">
                  <span>{userName}</span>
                  <ChevronDown className="w-3 h-3 text-gray-400 shrink-0" />
                </div>
              </div>
            </button>

            {userDropdownOpen && (
              <div className="absolute right-0 mt-2 w-56 bg-white rounded-xl shadow-xl border border-gray-100 py-2 z-50 text-xs">
                <div className="px-3 py-2 border-b border-gray-100">
                  <div className="font-semibold text-gray-800 truncate">{userName}</div>
                  <div className="text-[11px] text-gray-500 truncate">{userSubtitle}</div>
                </div>
                <button
                  onClick={() => {
                    setUserDropdownOpen(false);
                    onNavigate('tools');
                  }}
                  className="w-full px-3 py-2 text-left hover:bg-gray-50 flex items-center gap-2 text-gray-700"
                >
                  <FileText className="w-4 h-4 text-gray-500" />
                  <span>আমার ড্যাশবোর্ড ও প্রোফাইল</span>
                </button>
                <button
                  onClick={() => {
                    setUserDropdownOpen(false);
                    onOpenOrders();
                  }}
                  className="w-full px-3 py-2 text-left hover:bg-gray-50 flex items-center gap-2 text-gray-700"
                >
                  <ShoppingBag className="w-4 h-4 text-gray-500" />
                  <span>অর্ডার তালিকা ({ordersCount})</span>
                </button>
                {onOpenAccountModal && (
                  <button
                    onClick={() => {
                      setUserDropdownOpen(false);
                      onOpenAccountModal();
                    }}
                    className="w-full px-3 py-2 text-left hover:bg-emerald-50 flex items-center gap-2 text-emerald-700 font-semibold"
                  >
                    <UserPlus className="w-4 h-4" />
                    <span>অ্যাকাউন্ট খুলুন</span>
                  </button>
                )}
                <div className="border-t border-gray-100 my-1"></div>
                {isSignedIn ? (
                  <button
                    onClick={() => {
                      setUserDropdownOpen(false);
                      onSignOut?.();
                    }}
                    className="w-full px-3 py-2 text-left hover:bg-red-50 text-red-600 flex items-center gap-2 font-medium"
                  >
                    <LogOut className="w-4 h-4" />
                    <span>লগআউট করুন</span>
                  </button>
                ) : (
                  <button
                    onClick={() => {
                      setUserDropdownOpen(false);
                      onSignIn?.();
                    }}
                    className="w-full px-3 py-2 text-left hover:bg-emerald-50 text-emerald-700 flex items-center gap-2 font-medium"
                  >
                    <LogIn className="w-4 h-4" />
                    <span>লগইন করুন</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Orders */}
          <button
            onClick={onOpenOrders}
            className="hidden sm:flex items-center gap-1.5 p-1.5 text-gray-700 hover:text-emerald-800 transition-colors"
            title="অর্ডার তালিকা"
          >
            <FileText className="w-5 h-5 text-gray-600" />
            <div className="text-left text-xs">
              <div className="text-[10px] text-gray-400 font-medium">অর্ডার</div>
              <div className="font-bold text-gray-800">{ordersCount}</div>
            </div>
          </button>

          {/* Market / Cart */}
          <button
            onClick={() => onNavigate('market')}
            className="relative flex items-center gap-1.5 p-1.5 text-gray-700 hover:text-emerald-800 transition-colors"
            title="বাজার"
          >
            <div className="relative">
              <ShoppingCart className="w-5 h-5 text-gray-700" />
              {cartCount > 0 && (
                <span className="absolute -top-1.5 -right-2 bg-red-600 text-white text-[10px] font-black w-4 h-4 rounded-full flex items-center justify-center shadow-xs">
                  {cartCount}
                </span>
              )}
            </div>
            <div className="hidden sm:block text-left text-xs">
              <div className="text-[10px] text-gray-400 font-medium">বাজার</div>
              <div className="font-bold text-gray-800">{cartCount}</div>
            </div>
          </button>

          {/* Magenta Wallet Balance Button */}


          {/* Mobile Hamburger Button */}
          <button
            onClick={() => setMobileMenuOpen(true)}
            className="md:hidden p-1.5 rounded-lg text-gray-600 hover:bg-gray-100 focus:outline-hidden"
          >
            <Menu className="w-6 h-6" />
          </button>
        </div>
      </div>

      {/* ================= Row 2: Flash Sale, Main Nav Tabs (All, Store, Lab, Doctor, Protein Care), Blog, Place Order By ================= */}
      <div className="border-t border-gray-100 bg-white">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 flex items-center justify-between text-xs sm:text-sm font-medium">
          {/* Left: Flash Sale badge */}
          <button
            onClick={onOpenFlashOffer}
            className="flex items-center gap-1.5 py-2.5 text-amber-600 font-bold hover:text-amber-700 shrink-0 group transition-colors"
          >
            <Zap className="w-4 h-4 fill-amber-500 text-amber-500 group-hover:scale-110 transition-transform" />
            <span>{flashSaleText}</span>
          </button>

          {/* Center Tabs */}
          <div className="hidden md:flex items-center gap-1 sm:gap-4 lg:gap-8">
            {navTabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeView === tab.view;
              return (
                <button
                  key={tab.id}
                  onClick={() => onNavigate(tab.view)}
                  className={`flex items-center gap-1.5 py-2.5 px-2 font-medium border-b-2 transition-all ${
                    isActive
                      ? 'border-emerald-700 text-emerald-800 font-bold'
                      : 'border-transparent text-gray-600 hover:text-emerald-700 hover:border-gray-200'
                  }`}
                >
                  <Icon className={`w-4 h-4 ${isActive ? 'text-emerald-700' : 'text-gray-400'}`} />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* Right: Health Blog */}
          <div className="hidden sm:flex items-center gap-4 text-gray-600 shrink-0">
            <button
              onClick={() => onNavigate('health')}
              className="flex items-center gap-1 py-2 hover:text-emerald-800 transition-colors"
            >
              <Newspaper className="w-4 h-4 text-gray-400" />
              <span>ব্লগ</span>
            </button>
          </div>
        </div>
      </div>

      {/* ================= Row 3: Horizontal Scrollable Categories Strip ================= */}
      <div className="border-t border-gray-100 bg-gray-50/60 relative">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 relative flex items-center">
          {/* Scroll left button */}
          <button
            onClick={() => scrollCategories('left')}
            className="hidden sm:flex items-center justify-center w-6 h-6 rounded-full bg-white shadow-xs border border-gray-200 text-gray-500 hover:text-gray-800 hover:bg-gray-100 shrink-0 mr-1.5 z-10"
            aria-label="বামে স্ক্রল করুন"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>

          {/* Scrollable Container */}
          <div
            ref={scrollContainerRef}
            className="flex items-center gap-4 sm:gap-6 overflow-x-auto no-scrollbar py-2 text-xs font-medium text-gray-600 whitespace-nowrap scroll-smooth flex-1"
          >
            <button
              onClick={() => {
                onNavigate('home');
                onSelectCategory('all');
              }}
              className={`pb-0.5 transition-colors shrink-0 ${
                activeCatFilter === 'all'
                  ? 'text-emerald-800 font-bold border-b-2 border-emerald-700'
                  : 'hover:text-emerald-700'
              }`}
            >
              হোম
            </button>
            {categories.map((cat) => {
              const isSelected = activeCatFilter === cat.id;
              return (
                <button
                  key={cat.id}
                  onClick={() => onSelectCategory(cat.id)}
                  className={`pb-0.5 transition-colors shrink-0 ${
                    isSelected
                      ? 'text-emerald-800 font-bold border-b-2 border-emerald-700'
                      : 'hover:text-emerald-700'
                  }`}
                >
                  {cat.titleBn || cat.titleEn}
                </button>
              );
            })}
          </div>

          {/* Scroll right button */}
          <button
            onClick={() => scrollCategories('right')}
            className="hidden sm:flex items-center justify-center w-6 h-6 rounded-full bg-white shadow-xs border border-gray-200 text-gray-500 hover:text-gray-800 hover:bg-gray-100 shrink-0 ml-1.5 z-10"
            aria-label="ডানে স্ক্রল করুন"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* ================= Mobile Drawer Menu ================= */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-black/50 transition-opacity"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative w-full max-w-xs bg-white h-full shadow-2xl flex flex-col z-10">
            {/* Drawer Header */}
            <div className="p-4 border-b border-gray-100 flex items-center justify-between">
              <div className="font-bold text-gray-800 text-sm">PRACHIN 360° মেনু</div>
              <button
                onClick={() => setMobileMenuOpen(false)}
                className="p-1 rounded-md text-gray-400 hover:text-gray-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Drawer Body */}
            <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
              {/* Account summary */}
              <div className="bg-gray-50 p-3 rounded-lg flex items-center justify-between">
                <div>
                  <div className="font-semibold text-gray-800">{userName}</div>
                  <div className="text-gray-500 text-[11px]">{userSubtitle}</div>
                </div>
                {isSignedIn ? (
                  <button
                    onClick={() => {
                      setMobileMenuOpen(false);
                      onSignOut?.();
                    }}
                    className="text-red-600 font-medium"
                  >
                    লগআউট
                  </button>
                ) : (
                  <button
                    onClick={() => {
                      setMobileMenuOpen(false);
                      onSignIn?.();
                    }}
                    className="text-emerald-700 font-semibold"
                  >
                    লগইন
                  </button>
                )}
              </div>

              {onOpenAccountModal && (
                <button
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onOpenAccountModal();
                  }}
                  className="w-full flex items-center justify-center gap-2 py-2.5 rounded-lg bg-emerald-700 text-white font-bold"
                >
                  <UserPlus className="w-4 h-4" />
                  <span>নতুন অ্যাকাউন্ট খুলুন</span>
                </button>
              )}

              {/* Navigation Links */}
              <div className="space-y-1">
                <div className="text-[11px] font-bold text-gray-400 uppercase tracking-wider px-2 py-1">
                  প্রধান সেকশন
                </div>
                {navTabs.map((tab) => {
                  const Icon = tab.icon;
                  return (
                    <button
                      key={tab.id}
                      onClick={() => {
                        setMobileMenuOpen(false);
                        onNavigate(tab.view);
                      }}
                      className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-gray-700 hover:bg-gray-50 hover:text-emerald-800 font-medium text-left"
                    >
                      <Icon className="w-4 h-4 text-gray-500" />
                      <span>{tab.label}</span>
                    </button>
                  );
                })}
                <button
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onNavigate('health');
                  }}
                  className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-gray-700 hover:bg-gray-50 hover:text-emerald-800 font-medium text-left"
                >
                  <Newspaper className="w-4 h-4 text-gray-500" />
                  <span>স্বাস্থ্য ব্লগ ও আর্টিকেল</span>
                </button>
                <button
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onOpenOrders();
                  }}
                  className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-gray-700 hover:bg-gray-50 hover:text-emerald-800 font-medium text-left"
                >
                  <FileText className="w-4 h-4 text-gray-500" />
                  <span>অর্ডার ({ordersCount})</span>
                </button>
              </div>

              {/* Categories */}
              <div className="space-y-1 pt-2 border-t border-gray-100">
                <div className="text-[11px] font-bold text-gray-400 uppercase tracking-wider px-2 py-1">
                  সকল সেবা বিভাগ
                </div>
                {categories.map((cat) => (
                  <button
                    key={cat.id}
                    onClick={() => {
                      setMobileMenuOpen(false);
                      onSelectCategory(cat.id);
                    }}
                    className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-gray-600 hover:bg-gray-50 hover:text-emerald-800 text-left"
                  >
                    <span>{cat.titleBn || cat.titleEn}</span>
                    <span className="text-[10px] text-gray-400 font-mono">
                      {cat.items?.length || 0}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}