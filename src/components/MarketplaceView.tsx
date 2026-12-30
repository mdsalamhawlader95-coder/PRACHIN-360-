import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  Lock,
  MapPin,
  MessageCircle,
  PlayCircle,
  Plus,
  Search,
  Share2,
  Store,
  ZoomIn,
} from 'lucide-react';
import type { OrderDTO, ProductDTO, VendorDTO } from '../data/services.ts';
import { ProductVisual } from './ProductVisual.tsx';
import { ProductDetailModal, type OrderSubmitPayload } from './ProductDetailModal.tsx';
import { VendorPortalModal } from './VendorPortalModal.tsx';

interface MarketplaceViewProps {
  products: ProductDTO[];
  setProducts?: React.Dispatch<React.SetStateAction<ProductDTO[]>>;
  vendors: VendorDTO[];
  setVendors: React.Dispatch<React.SetStateAction<VendorDTO[]>>;
  guestId: string;
  onOrderProduct: (product: ProductDTO) => void;
  onSubmitOrder?: (payload: OrderSubmitPayload) => Promise<OrderDTO | null>;
  onMessageVendor: (vendorName: string) => void;
  onLiveChat?: (message: string) => void;
  initialFocus?: 'products' | 'vendors';
  initialVendorSlug?: string | null;
  onConsumeVendorSlug?: () => void;
  autoOpenVendorPortal?: 'onboarding' | 'dashboard' | null;
  onConsumeAutoVendorPortal?: () => void;
}

const CANONICAL_CATEGORY_ALIASES: Array<{ match: string[]; tokens: string[] }> = [
  { match: ['ফুড সাপ্লিমেন্ট'], tokens: ['ফুড সাপ্লিমেন্ট', 'সাপ্লিমেন্ট', 'supplement'] },
  { match: ['ওষুধ', 'ফার্মেসি'], tokens: ['ওষুধ', 'ফার্মেসি', 'pharmacy', 'medicine'] },
  { match: ['অর্গানিক ফুড'], tokens: ['অর্গানিক', 'organic', 'কৃষি'] },
  { match: ['কসমেটিকস'], tokens: ['কসমেটিক', 'স্কিনকেয়ার', 'বিউটি', 'cosmetic'] },
  { match: ['স্বাস্থ্য', 'ডাক্তার'], tokens: ['স্বাস্থ্য', 'ডাক্তার', 'health', 'doctor'] },
  { match: ['শিক্ষা'], tokens: ['শিক্ষা', 'প্রশিক্ষণ', 'education'] },
];

export function matchesMarketplaceCategory(productCat: string, filterCat: string): boolean {
  if (!filterCat || filterCat === 'সব') return true;
  const p = (productCat || '').trim().toLowerCase();
  const f = filterCat.trim().toLowerCase();
  if (!p) return false;
  if (p === f || p.includes(f) || f.includes(p)) return true;
  for (const group of CANONICAL_CATEGORY_ALIASES) {
    const fHit = group.tokens.some((t) => f.includes(t));
    const pHit = group.tokens.some((t) => p.includes(t));
    if (fHit && pHit) return true;
  }
  return false;
}

export function MarketplaceView({
  products,
  setProducts,
  vendors,
  setVendors,
  guestId,
  onOrderProduct,
  onSubmitOrder,
  onMessageVendor,
  onLiveChat,
  initialFocus = 'products',
  initialVendorSlug = null,
  onConsumeVendorSlug,
  autoOpenVendorPortal = null,
  onConsumeAutoVendorPortal,
}: MarketplaceViewProps) {
  const [tab, setTab] = useState<'products' | 'vendors'>(initialFocus);
  const [categoryFilter, setCategoryFilter] = useState('সব');
  const [searchQ, setSearchQ] = useState('');
  const [detailProduct, setDetailProduct] = useState<ProductDTO | null>(null);
  const [activeShopSlug, setActiveShopSlug] = useState<string | null>(initialVendorSlug);
  const [remoteShopVendor, setRemoteShopVendor] = useState<VendorDTO | null>(null);
  const [remoteShopProducts, setRemoteShopProducts] = useState<ProductDTO[] | null>(null);
  const [copiedShopLink, setCopiedShopLink] = useState(false);
  const [masterCats, setMasterCats] = useState<string[]>([]);
  const [vendorPortalTab, setVendorPortalTab] = useState<'onboarding' | 'dashboard' | null>(
    autoOpenVendorPortal,
  );

  useEffect(() => {
    setTab(initialFocus);
  }, [initialFocus]);

  useEffect(() => {
    if (autoOpenVendorPortal) {
      setVendorPortalTab(autoOpenVendorPortal);
      onConsumeAutoVendorPortal?.();
    }
  }, [autoOpenVendorPortal, onConsumeAutoVendorPortal]);

  useEffect(() => {
    if (initialVendorSlug) {
      setActiveShopSlug(initialVendorSlug);
      setTab('vendors');
      onConsumeVendorSlug?.();
    }
  }, [initialVendorSlug, onConsumeVendorSlug]);

  // Load dynamic Master Catalog categories so newly created categories appear in Marketplace filters
  useEffect(() => {
    fetch('/api/master-catalog/public/categories')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d || !Array.isArray(d.categories)) return;
        const names = d.categories
          .map((c: { nameBn?: string; titleBn?: string; name?: string }) =>
            (c.nameBn || c.titleBn || c.name || '').trim(),
          )
          .filter(Boolean);
        setMasterCats(names);
      })
      .catch(() => {});
  }, []);

  // Load live vendor shop details when viewing a dedicated shop page
  useEffect(() => {
    if (!activeShopSlug) {
      setRemoteShopVendor(null);
      setRemoteShopProducts(null);
      return;
    }
    let cancelled = false;
    fetch(`/api/vendors/slug/${encodeURIComponent(activeShopSlug)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (cancelled || !d?.vendor) return;
        setRemoteShopVendor(d.vendor);
        setRemoteShopProducts(Array.isArray(d.products) ? d.products : []);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [activeShopSlug]);

  const categories = useMemo(() => {
    const productCats = products.map((p) => (p.category || '').trim()).filter(Boolean);
    const merged = Array.from(new Set([...productCats, ...masterCats]));
    return ['সব', ...merged];
  }, [products, masterCats]);

  const activeShop = useMemo(() => {
    if (!activeShopSlug) return null;
    return vendors.find((v) => v.slug === activeShopSlug) || remoteShopVendor || null;
  }, [activeShopSlug, vendors, remoteShopVendor]);

  const shopProducts = useMemo(() => {
    if (!activeShop) return [];
    const localMatched = products.filter((p) => p.vendorId === activeShop.id);
    if (localMatched.length > 0) return localMatched;
    return remoteShopProducts || [];
  }, [activeShop, products, remoteShopProducts]);

  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      if (!matchesMarketplaceCategory(p.category, categoryFilter)) return false;
      const q = searchQ.trim().toLowerCase();
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.category || '').toLowerCase().includes(q) ||
        (p.vendorName || '').toLowerCase().includes(q) ||
        (p.shortDesc || '').toLowerCase().includes(q)
      );
    });
  }, [products, categoryFilter, searchQ]);

  const handleVendorProductChanged = (saved: ProductDTO, mode: 'create' | 'update') => {
    if (setProducts) {
      setProducts((prev) => {
        if (mode === 'update') {
          return prev.map((it) => (it.id === saved.id ? saved : it));
        }
        if (prev.some((it) => it.id === saved.id)) return prev;
        return [saved, ...prev];
      });
    }
    if (saved.vendorId && activeShop && saved.vendorId === activeShop.id) {
      setRemoteShopProducts((prev) => {
        const list = prev || [];
        if (mode === 'update') return list.map((it) => (it.id === saved.id ? saved : it));
        if (list.some((it) => it.id === saved.id)) return list;
        return [saved, ...list];
      });
    }
    if (saved.vendorId) {
      setVendors((prev) =>
        prev.map((v) =>
          v.id === saved.vendorId && mode === 'create'
            ? { ...v, productCount: (v.productCount ?? 0) + 1 }
            : v,
        ),
      );
    }
  };

  const openShopPage = (slug: string) => {
    setActiveShopSlug(slug);
    window.history.replaceState({ prachinShop: slug }, '', `#shop/${encodeURIComponent(slug)}`);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const closeShopPage = () => {
    setActiveShopSlug(null);
    window.history.replaceState({}, '', '#market');
  };

  const copyShopUrl = async (slug: string) => {
    const shareUrl = `${window.location.origin}/#shop/${encodeURIComponent(slug)}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedShopLink(true);
      window.setTimeout(() => setCopiedShopLink(false), 2000);
    } catch {
      // Fallback if clipboard blocked
    }
  };

  const renderProductCard = (p: ProductDTO) => {
    const firstImg = p.imageUrls?.find((u) => typeof u === 'string' && u.trim().length > 0);
    const hasVideo = Boolean((p.videoUrl || p.youtubeUrl || '').trim());
    const savings = Math.max(0, (p.oldPrice || 0) - p.price);
    const disc =
      p.discountPercent > 0
        ? p.discountPercent
        : p.oldPrice > p.price
          ? Math.round(((p.oldPrice - p.price) / p.oldPrice) * 100)
          : 0;
    return (
      <article
        key={p.id}
        className="product-card bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs hover:shadow-md hover:border-[#8E1B31]/30 transition-all flex flex-col"
      >
        <div className="p-2.5 sm:p-3 pb-0">
          <button
            type="button"
            onClick={() => setDetailProduct(p)}
            className="product-image relative w-full rounded-xl bg-slate-50 border border-slate-100 group text-left overflow-hidden"
            aria-label={`${p.name} ফুল-ডিসপ্লে দেখুন`}
          >
            {firstImg ? (
              <img src={firstImg} alt={p.name} referrerPolicy="no-referrer" />
            ) : (
              <ProductVisual
                name={p.name}
                accentTone={p.accentTone}
                giftNote={p.giftNote}
                discountPercent={disc}
                className="w-full h-full"
              />
            )}
            {disc > 0 && (
              <span className="absolute top-2 left-2 bg-[#8E1B31] text-white text-[10px] font-bold px-2 py-0.5 rounded-md shadow-xs">
                {disc}% ছাড়
              </span>
            )}
            {hasVideo && (
              <span className="absolute top-2 right-2 bg-slate-900/80 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-md flex items-center gap-0.5">
                <PlayCircle className="w-3 h-3" /> ভিডিও
              </span>
            )}
            <span className="absolute bottom-2 right-2 px-2 py-1 rounded-lg bg-white/95 text-slate-800 border border-slate-200 shadow-xs text-[10px] font-bold flex items-center gap-1 opacity-95 group-hover:opacity-100">
              <ZoomIn className="w-3 h-3" /> বিস্তারিত
            </span>
          </button>
        </div>
        <div className="p-3 sm:p-4 flex-1 flex flex-col justify-between">
          <div>
            <p className="text-[11px] text-slate-500 truncate">
              {p.category} · {p.vendorName || 'PRACHIN 360'}
            </p>
            <button
              type="button"
              onClick={() => setDetailProduct(p)}
              className="text-left text-sm sm:text-base font-bold text-slate-900 hover:text-[#8E1B31] mt-1 line-clamp-2 transition-colors"
            >
              {p.name}
            </button>
            <p className="text-xs text-slate-600 mt-1 line-clamp-2">{p.shortDesc}</p>
          </div>
          <div className="mt-4 pt-3 border-t border-slate-100 space-y-2.5">
            <div className="flex items-end justify-between gap-2">
              <div className="min-w-0">
                {p.oldPrice > p.price && (
                  <p className="text-[11px] font-mono tabular-nums text-slate-400 line-through">
                    MRP ৳{p.oldPrice.toLocaleString('en-US')}
                  </p>
                )}
                <div className="flex items-baseline gap-1.5">
                  <span className="text-lg font-extrabold font-mono tabular-nums text-[#8E1B31]">
                    ৳{p.price.toLocaleString('en-US')}
                  </span>
                  {savings > 0 && (
                    <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded">
                      ৳{savings} ছাড়
                    </span>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDetailProduct(p)}
                className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-[#8E1B31] text-white text-xs font-bold whitespace-nowrap transition-colors shrink-0"
              >
                অর্ডার
              </button>
            </div>
          </div>
        </div>
      </article>
    );
  };

  return (
    <div className="space-y-6">
      {/* Baseline Header (strictly preserved) */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">প্রাচীন সুপার শপ ও মাল্টিভেন্ডর</h2>
          <p className="text-sm text-slate-500 mt-1">
            {products.length} টি পণ্য · {vendors.length} টি নিবন্ধিত ভেন্ডর শপ
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl">
            <button
              type="button"
              onClick={() => {
                closeShopPage();
                setTab('products');
              }}
              className={`px-4 py-1.5 rounded-lg text-sm font-semibold transition-colors whitespace-nowrap ${
                tab === 'products' && !activeShop
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              পণ্য তালিকা
            </button>
            <button
              type="button"
              onClick={() => {
                closeShopPage();
                setTab('vendors');
              }}
              className={`px-4 py-1.5 rounded-lg text-sm font-semibold transition-colors whitespace-nowrap ${
                tab === 'vendors' || Boolean(activeShop)
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              ভেন্ডর শপ
            </button>
          </div>
          <button
            type="button"
            onClick={() => setVendorPortalTab('dashboard')}
            className="px-3.5 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 text-sm font-semibold flex items-center gap-1.5 whitespace-nowrap transition-colors"
          >
            <Store className="w-4 h-4 text-[#0F766E]" /> ভেন্ডর ড্যাশবোর্ড
          </button>
          <button
            type="button"
            onClick={() => setVendorPortalTab('onboarding')}
            className="px-4 py-2 rounded-xl bg-[#8E1B31] hover:bg-[#6C1223] text-white text-sm font-semibold flex items-center gap-1.5 whitespace-nowrap transition-colors"
          >
            <Plus className="w-4 h-4" /> নতুন শপ খুলুন
          </button>
        </div>
      </div>

      {/* Dedicated Vendor Shop Storefront View */}
      {activeShop ? (
        <div className="space-y-5">
          <div className="bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden">
            <div
              className="px-5 py-6 text-white flex flex-col md:flex-row md:items-center justify-between gap-4"
              style={{
                background: `linear-gradient(135deg, ${activeShop.accentHex || '#0f766e'}, #1e293b)`,
              }}
            >
              <div className="space-y-1.5 min-w-0">
                <button
                  type="button"
                  onClick={closeShopPage}
                  className="inline-flex items-center gap-1.5 text-xs font-bold bg-white/15 hover:bg-white/25 px-3 py-1.5 rounded-lg mb-1 transition-colors"
                >
                  <ArrowLeft className="w-3.5 h-3.5" /> সব ভেন্ডর শপে ফিরুন
                </button>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-xl sm:text-2xl font-extrabold">{activeShop.shopNameBn}</h3>
                  {activeShop.locked && (
                    <span className="px-2 py-0.5 rounded-md bg-rose-600 text-white text-[10px] font-bold inline-flex items-center gap-1">
                      <Lock className="w-3 h-3" /> লকড
                    </span>
                  )}
                </div>
                <p className="text-xs text-white/85 flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span>{activeShop.category}</span>
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5" /> {activeShop.address}
                  </span>
                  <span className="font-mono">{activeShop.phone}</span>
                </p>
                {activeShop.description && (
                  <p className="text-xs text-white/90 max-w-2xl pt-1">{activeShop.description}</p>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void copyShopUrl(activeShop.slug)}
                  className="px-3.5 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-bold inline-flex items-center gap-1.5"
                >
                  {copiedShopLink ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedShopLink ? 'লিংক কপি হয়েছে' : 'শপ লিংক কপি'}
                </button>
                <button
                  type="button"
                  onClick={() => onMessageVendor(activeShop.shopNameBn)}
                  className="px-4 py-2 rounded-xl bg-white text-slate-900 hover:bg-slate-100 text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <MessageCircle className="w-3.5 h-3.5 text-[#0F766E]" /> চ্যাটে কথা বলুন
                </button>
              </div>
            </div>
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
              <span className="font-semibold inline-flex items-center gap-1.5">
                <Share2 className="w-3.5 h-3.5 text-[#8E1B31]" /> শপ URL:{' '}
                <code className="font-mono bg-white border border-slate-200 px-2 py-0.5 rounded text-slate-800">
                  {activeShop.customDomain || `/#shop/${activeShop.slug}`}
                </code>
              </span>
              <span className="font-bold text-slate-800">মোট {shopProducts.length} টি পণ্য</span>
            </div>
            {activeShop.locked && (
              <div className="px-5 py-3 bg-rose-50 border-t border-rose-200 text-xs text-rose-800 flex items-center gap-2">
                <Lock className="w-4 h-4 shrink-0" />
                <span>
                  {activeShop.autoExpired
                    ? 'এই শপের মেয়াদ শেষ হওয়ায় এটি সাময়িকভাবে বন্ধ আছে। পুনরায় চালু করতে কোম্পানির সাথে যোগাযোগ করুন।'
                    : activeShop.lockReason || 'এই শপটি বর্তমানে সাময়িকভাবে লক করা আছে। কোম্পানির সাথে যোগাযোগ করুন।'}
                </span>
              </div>
            )}
          </div>

          {shopProducts.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-2">
              <Store className="w-9 h-9 mx-auto text-slate-400" />
              <p className="text-sm font-bold text-slate-800">এই শপে এখনো কোনো পণ্য প্রকাশিত হয়নি।</p>
              <p className="text-xs text-slate-500">ভেন্ডর ড্যাশবোর্ড থেকে পণ্য সাবমিট করলেই এখানে দেখা যাবে।</p>
            </div>
          ) : (
            <div className="product-grid">{shopProducts.map(renderProductCard)}</div>
          )}
        </div>
      ) : tab === 'products' ? (
        <div className="space-y-5">
          {/* Search + Dynamic Category Rail */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-3">
            <div className="relative sm:w-72 shrink-0">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQ}
                onChange={(e) => setSearchQ(e.target.value)}
                placeholder="পণ্য খুঁজুন (যেমন: ডাইকেয়ার, কালোজিরা)..."
                className="w-full bg-white border border-slate-200 rounded-xl pl-9 pr-3 py-2 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#8E1B31]/20 focus:border-[#8E1B31]"
              />
            </div>
            <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1 flex-1">
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                    categoryFilter === cat
                      ? 'bg-slate-900 text-white'
                      : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          {filteredProducts.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-2">
              <p className="text-sm font-bold text-slate-800">
                “{categoryFilter}” ক্যাটাগরিতে এখনো কোনো পণ্য নেই।
              </p>
              <button
                type="button"
                onClick={() => {
                  setCategoryFilter('সব');
                  setSearchQ('');
                }}
                className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold"
              >
                সব পণ্য দেখুন
              </button>
            </div>
          ) : (
            <div className="product-grid">{filteredProducts.map(renderProductCard)}</div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {vendors.map((v) => (
            <div
              key={v.id}
              className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col justify-between shadow-xs hover:border-[#8E1B31]/30 transition-colors"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div
                    className="w-11 h-11 rounded-xl text-white flex items-center justify-center shrink-0"
                    style={{ backgroundColor: v.accentHex || '#0f766e' }}
                  >
                    <Store className="w-5 h-5" />
                  </div>
                  <div className="flex items-center gap-1.5">
                    {v.locked && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-rose-50 text-rose-700 border border-rose-200 inline-flex items-center gap-1">
                        <Lock className="w-3 h-3" /> লকড
                      </span>
                    )}
                    <span className="text-xs text-slate-500 font-medium">
                      {v.verified ? 'যাচাইকৃত শপ' : 'নতুন শপ'}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => openShopPage(v.slug)}
                  className="text-left text-base font-bold text-slate-900 hover:text-[#8E1B31] mt-4 transition-colors"
                >
                  {v.shopNameBn}
                </button>
                <p className="text-xs text-slate-500 mt-0.5">
                  {v.category} · {v.address}
                </p>
                {typeof v.productCount === 'number' && (
                  <p className="text-[11px] font-semibold text-[#0F766E] mt-1">
                    {v.productCount} টি পণ্য তালিকাভুক্ত
                  </p>
                )}
                {v.description && (
                  <p className="text-sm text-slate-600 mt-3 line-clamp-2">{v.description}</p>
                )}
              </div>
              <div className="mt-5 pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => openShopPage(v.slug)}
                  className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-900 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                >
                  <Store className="w-3.5 h-3.5" /> শপ পেজ
                </button>
                <button
                  type="button"
                  onClick={() => onMessageVendor(v.shopNameBn)}
                  className="px-3.5 py-2 rounded-xl bg-[#0F766E] hover:bg-[#0D5C56] text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition-colors"
                >
                  <MessageCircle className="w-3.5 h-3.5" /> চ্যাটে কথা বলুন
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Vendor Onboarding & Dashboard Portal */}
      {vendorPortalTab && (
        <VendorPortalModal
          initialTab={vendorPortalTab}
          guestId={guestId}
          vendors={vendors}
          setVendors={setVendors}
          onProductsChanged={handleVendorProductChanged}
          onOpenShopPage={(slug) => {
            setVendorPortalTab(null);
            openShopPage(slug);
          }}
          onLiveChat={(msg) => {
            if (onLiveChat) onLiveChat(msg);
            else onMessageVendor('PRACHIN 360');
          }}
          onClose={() => setVendorPortalTab(null)}
        />
      )}

      {/* Full-Display Product Box with 5 Media Slots & Checkout */}
      {detailProduct && (
        <ProductDetailModal
          product={detailProduct}
          allProducts={products}
          onClose={() => setDetailProduct(null)}
          onOrderProduct={onOrderProduct}
          onSubmitOrder={onSubmitOrder}
          onLiveChat={(msg) => {
            if (onLiveChat) onLiveChat(msg);
            else onMessageVendor(detailProduct.vendorName || detailProduct.name);
          }}
        />
      )}
    </div>
  );
}
