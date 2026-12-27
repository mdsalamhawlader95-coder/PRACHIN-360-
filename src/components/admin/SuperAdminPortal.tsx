import React, { useEffect, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  Building2,
  CreditCard,
  FileCode,
  HeartPulse,
  Image as ImageIcon,
  Layers,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  Package,
  Palette,
  Search,
  Settings,
  Shield,
  ShieldCheck,
  SlidersHorizontal,
  Stethoscope,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth, logOut, optionalAuthFetch, signInWithGoogle } from '../../lib/firebase.ts';
import { InventoryMediaPanel } from './InventoryMediaPanel.tsx';
import { FinanceLedgerPanel } from './FinanceLedgerPanel.tsx';
import { ContentHealthPanel } from './ContentHealthPanel.tsx';
import { ControlBrandingPanel } from './ControlBrandingPanel.tsx';
import { LandingPageBuilderPanel } from './LandingPageBuilderPanel.tsx';
import { UnifiedPrachinAdminPanel } from './UnifiedPrachinAdminPanel.tsx';
import { SaasHub } from '../saas/SaasHub.tsx';

type SectionId =
  | 'unified_prachin'
  | 'overview'
  | 'inventory'
  | 'media'
  | 'landing_pages'
  | 'ledgers'
  | 'wallet'
  | 'referrals'
  | 'withdrawals'
  | 'crm'
  | 'sliders'
  | 'doctors'
  | 'health'
  | 'lifestyle'
  | 'features'
  | 'branding'
  | 'security'
  | 'saas';

const NAV_ITEMS: Array<{ id: SectionId; label: string; group: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'unified_prachin', label: 'ইউনিফায়েড প্রাচীন ৩৬০', group: 'মূল', icon: ShieldCheck },
  { id: 'overview', label: 'ওভারভিউ ও অ্যানালিটিক্স', group: 'মূল', icon: LayoutDashboard },
  { id: 'inventory', label: 'পণ্য ও ইনভেন্টরি', group: 'মার্কেট', icon: Package },
  { id: 'media', label: 'মিডিয়া লাইব্রেরি', group: 'মার্কেট', icon: ImageIcon },
  { id: 'landing_pages', label: 'ল্যান্ডিং পেজ বিল্ডার', group: 'মার্কেট', icon: FileCode },
  { id: 'sliders', label: 'স্লাইডার ও টিকার', group: 'মার্কেট', icon: Layers },
  { id: 'ledgers', label: '৬টি ইমিউটেবল লেজার', group: 'ফাইন্যান্স', icon: CreditCard },
  { id: 'wallet', label: 'ডিজিটাল ওয়ালেট সমন্বয়', group: 'ফাইন্যান্স', icon: Wallet },
  { id: 'referrals', label: 'রেফারেল ও কমিশন', group: 'ফাইন্যান্স', icon: BarChart3 },
  { id: 'withdrawals', label: 'উত্তোলন ও পেআউট', group: 'ফাইন্যান্স', icon: CreditCard },
  { id: 'crm', label: 'কাস্টমার ও ভেন্ডর CRM', group: 'ম্যানেজমেন্ট', icon: Users },
  { id: 'doctors', label: 'ডাক্তার ডিরেক্টরি (১৮)', group: 'স্বাস্থ্য', icon: Stethoscope },
  { id: 'health', label: 'স্বাস্থ্য লাইব্রেরি (২০০)', group: 'স্বাস্থ্য', icon: BookOpen },
  { id: 'lifestyle', label: 'সুস্থ জীবনধারা (১২)', group: 'স্বাস্থ্য', icon: HeartPulse },
  { id: 'features', label: 'ফিচার কন্ট্রোল সেন্টার', group: 'সিস্টেম', icon: SlidersHorizontal },
  { id: 'branding', label: 'ব্র্যান্ডিং ও রোলব্যাক', group: 'সিস্টেম', icon: Palette },
  { id: 'saas', label: 'মাল্টি-টেন্যান্ট SaaS হাব', group: 'সিস্টেম', icon: Building2 },
  { id: 'security', label: 'নিরাপত্তা, MFA ও টেস্ট', group: 'সিস্টেম', icon: Lock },
];

export function SuperAdminPortal({ initialSection = 'overview' }: { initialSection?: SectionId }) {
  const [fbUser, setFbUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [active, setActive] = useState<SectionId>(initialSection);
  const [menuSearch, setMenuSearch] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [overview, setOverview] = useState<Record<string, number> | null>(null);
  const [crmUsers, setCrmUsers] = useState<Array<{ uid: string; displayName: string; email: string; role: string; walletBalance: number }>>([]);
  const [crmVendors, setCrmVendors] = useState<Array<{ id: number; shopNameBn: string; category: string; phone: string; verified: boolean }>>([]);
  const [accessError, setAccessError] = useState('');

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setFbUser(u);
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!fbUser) return;
    setAccessError('');
    optionalAuthFetch('/api/platform/admin/overview')
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'অ্যাক্সেস অনুমোদিত নয়।');
        setOverview(data.kpis || null);
      })
      .catch((e) => setAccessError(e instanceof Error ? e.message : 'অ্যাক্সেস যাচাই ব্যর্থ'));
  }, [fbUser]);

  useEffect(() => {
    if (active === 'crm' && fbUser) {
      optionalAuthFetch('/api/platform/admin/crm')
        .then((r) => r.json())
        .then((d) => {
          setCrmUsers(d.users || []);
          setCrmVendors(d.vendors || []);
        })
        .catch(() => {});
    }
  }, [active, fbUser]);

  const activeItem = NAV_ITEMS.find((n) => n.id === active) || NAV_ITEMS[0];
  const filteredNav = NAV_ITEMS.filter(
    (n) => !menuSearch.trim() || n.label.toLowerCase().includes(menuSearch.toLowerCase()) || n.group.toLowerCase().includes(menuSearch.toLowerCase()),
  );

  if (!authReady) {
    return <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center text-sm">নিরাপদ পোর্টাল লোড হচ্ছে...</div>;
  }

  if (!fbUser || accessError) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center p-6">
        <div className="bg-slate-900 border border-slate-800 rounded-3xl p-8 max-w-md w-full text-center space-y-5 shadow-2xl">
          <div className="w-14 h-14 rounded-2xl bg-[#8E1B31] mx-auto flex items-center justify-center">
            <Shield className="w-7 h-7" />
          </div>
          <div className="space-y-1">
            <h1 className="text-xl font-bold">PRACHIN 360 Super Admin</h1>
            <p className="text-xs text-slate-400">
              পৃথক ও সুরক্ষিত প্রশাসনিক ওয়েব পোর্টাল। কাস্টমার অ্যাপে কোনো অ্যাডমিন অ্যাক্সেস নেই।
            </p>
          </div>
          {accessError && (
            <div className="rounded-xl bg-rose-950/60 border border-rose-700 p-3 text-xs text-rose-200">{accessError}</div>
          )}
          <div className="flex flex-col gap-2">
            {!fbUser ? (
              <button
                type="button"
                onClick={() => signInWithGoogle()}
                className="w-full py-3 rounded-xl bg-[#8E1B31] hover:bg-[#A6223C] text-white text-sm font-bold"
              >
                অনুমোদিত Google অ্যাকাউন্টে সাইন ইন
              </button>
            ) : (
              <button
                type="button"
                onClick={() => logOut()}
                className="w-full py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-sm font-bold"
              >
                সাইন আউট করে অন্য অ্যাকাউন্টে প্রবেশ করুন
              </button>
            )}
            <a href="/" className="text-xs text-slate-400 hover:text-white pt-2">কাস্টমার অ্যাপে ফিরে যান</a>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F4F5F7] text-slate-900 flex">
      {/* Sidebar */}
      <aside className={`fixed lg:static inset-y-0 left-0 z-40 w-68 bg-slate-950 text-slate-200 flex flex-col transition-transform ${sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}`}>
        <div className="p-4 border-b border-slate-800 flex items-center justify-between">
          <div>
            <div className="text-sm font-extrabold text-white tracking-tight">PRACHIN 360</div>
            <div className="text-[10px] text-amber-400 font-semibold">SEPARATE SUPER ADMIN</div>
          </div>
          <button type="button" onClick={() => setSidebarOpen(false)} className="lg:hidden text-slate-400"><X className="w-5 h-5" /></button>
        </div>

        <div className="p-3">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={menuSearch}
              onChange={(e) => setMenuSearch(e.target.value)}
              placeholder="মেনু খুঁজুন..."
              className="w-full rounded-xl bg-slate-900 border border-slate-800 pl-8 pr-3 py-2 text-xs text-white placeholder-slate-500"
            />
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto px-2 pb-4 space-y-0.5">
          {filteredNav.map((item) => {
            const Icon = item.icon;
            const isActive = active === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActive(item.id);
                  setSidebarOpen(false);
                }}
                className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-semibold transition-colors ${
                  isActive ? 'bg-[#8E1B31] text-white' : 'text-slate-300 hover:bg-slate-900 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-800 space-y-2">
          <a href="/" className="block text-center py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-xs font-semibold text-slate-300">
            কাস্টমার অ্যাপ দেখুন
          </a>
          <button type="button" onClick={() => logOut()} className="w-full py-2 rounded-xl bg-slate-800 hover:bg-rose-900 text-xs font-semibold text-white flex items-center justify-center gap-1.5">
            <LogOut className="w-3.5 h-3.5" /> সাইন আউট
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-14 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button type="button" onClick={() => setSidebarOpen(true)} className="lg:hidden p-1.5 rounded-lg hover:bg-slate-100">
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-xs text-slate-500 flex items-center gap-1.5 truncate">
              <span>Super Admin</span>
              <span>/</span>
              <span>{activeItem.group}</span>
              <span>/</span>
              <span className="font-bold text-slate-900 truncate">{activeItem.label}</span>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="hidden sm:inline text-xs font-semibold text-slate-600">{fbUser.email}</span>
            <Settings className="w-4 h-4 text-slate-400" />
          </div>
        </header>

        <main className="p-4 sm:p-6 max-w-7xl w-full mx-auto space-y-5">
          {active === 'overview' && (
            <div className="space-y-5">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                {[
                  ['মোট পণ্য', overview?.productsTotal ?? 0, `${overview?.productsPublished ?? 0} published`],
                  ['মোট অর্ডার ও বিক্রি', `৳${(overview?.ordersRevenue ?? 0).toLocaleString('en-US')}`, `${overview?.ordersTotal ?? 0} orders`],
                  ['মোট ইউজার ও ভেন্ডর', overview?.usersTotal ?? 0, `${overview?.vendorsTotal ?? 0} vendors`],
                  ['পেন্ডিং উত্তোলন', overview?.pendingWithdrawalsCount ?? 0, `৳${(overview?.pendingWithdrawalsAmount ?? 0).toLocaleString('en-US')}`],
                  ['স্বাস্থ্য লাইব্রেরি', overview?.healthConditionsTotal ?? 200, '১০ বিভাগে শিক্ষামূলক'],
                  ['ডাক্তার ডিরেক্টরি', overview?.doctorsTotal ?? 0, '১৮ বিশেষজ্ঞ বিভাগ'],
                  ['মিডিয়া অ্যাসেট', overview?.mediaAssetsTotal ?? 0, 'যাচাইকৃত আপলোড'],
                  ['সক্রিয় ফিচার ফ্ল্যাগ', `${overview?.featuresEnabled ?? 0}/${overview?.featuresTotal ?? 0}`, 'নন-ডেস্ট্রাক্টিভ টগল'],
                ].map(([label, val, sub]) => (
                  <div key={String(label)} className="bg-white rounded-2xl border border-slate-200 p-4 space-y-1">
                    <div className="text-[11px] font-semibold text-slate-500">{label}</div>
                    <div className="text-2xl font-bold font-mono text-slate-900">{val}</div>
                    <div className="text-[11px] text-slate-400">{sub}</div>
                  </div>
                ))}
              </div>
              <div className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-wrap gap-2">
                {(['inventory', 'media', 'wallet', 'withdrawals', 'features', 'branding', 'health', 'security'] as SectionId[]).map((s) => (
                  <button key={s} type="button" onClick={() => setActive(s)} className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-[#8E1B31] text-white text-xs font-bold transition-colors">
                    {NAV_ITEMS.find((n) => n.id === s)?.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {active === 'unified_prachin' && <UnifiedPrachinAdminPanel />}
          {active === 'inventory' && <InventoryMediaPanel mode="inventory" />}
          {active === 'media' && <InventoryMediaPanel mode="media" />}
          {active === 'landing_pages' && <LandingPageBuilderPanel />}
          {active === 'ledgers' && <FinanceLedgerPanel mode="ledgers" />}
          {active === 'wallet' && <FinanceLedgerPanel mode="wallet" />}
          {active === 'referrals' && <FinanceLedgerPanel mode="referrals" />}
          {active === 'withdrawals' && <FinanceLedgerPanel mode="withdrawals" />}
          {active === 'sliders' && <ContentHealthPanel mode="sliders" />}
          {active === 'doctors' && <ContentHealthPanel mode="doctors" />}
          {active === 'health' && <ContentHealthPanel mode="health" />}
          {active === 'lifestyle' && <ContentHealthPanel mode="lifestyle" />}
          {active === 'features' && <ControlBrandingPanel mode="features" />}
          {active === 'branding' && <ControlBrandingPanel mode="branding" />}
          {active === 'security' && <ControlBrandingPanel mode="security" />}
          {active === 'saas' && (
            <SaasHub guestId="admin" isSignedIn={Boolean(fbUser)} onRequireSignIn={() => signInWithGoogle()} />
          )}

          {active === 'crm' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
                <div className="p-4 border-b text-xs font-bold">কাস্টমার ও অ্যাকাউন্ট ({crmUsers.length})</div>
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 border-b"><tr><th className="p-3">নাম</th><th className="p-3">রোল</th><th className="p-3 text-right">ওয়ালেট</th></tr></thead>
                  <tbody className="divide-y divide-slate-100">
                    {crmUsers.map((u) => (
                      <tr key={u.uid}>
                        <td className="p-3"><div className="font-bold">{u.displayName}</div><div className="text-[10px] text-slate-400">{u.email}</div></td>
                        <td className="p-3">{u.role}</td>
                        <td className="p-3 text-right font-mono font-bold">৳{u.walletBalance}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
                <div className="p-4 border-b text-xs font-bold">ভেন্ডর ও ডিলার ({crmVendors.length})</div>
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 border-b"><tr><th className="p-3">দোকান</th><th className="p-3">ক্যাটাগরি</th><th className="p-3">ফোন</th></tr></thead>
                  <tbody className="divide-y divide-slate-100">
                    {crmVendors.map((v) => (
                      <tr key={v.id}>
                        <td className="p-3 font-bold">{v.shopNameBn}</td>
                        <td className="p-3">{v.category}</td>
                        <td className="p-3 font-mono">{v.phone}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
