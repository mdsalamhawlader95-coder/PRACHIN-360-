import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  Edit3,
  ExternalLink,
  Image as ImageIcon,
  Lock,
  MessageCircle,
  Package,
  PhoneCall,
  Plus,
  Send,
  ShieldAlert,
  Store,
  Trash2,
  Video,
  X,
} from 'lucide-react';
import type { ProductDTO, VendorDTO } from '../data/services.ts';
import { optionalAuthFetch } from '../lib/firebase.ts';
import { VendorBillingLedgerTab, VendorIsolatedAiTab } from './VendorPortalExtras.tsx';

interface VendorPortalModalProps {
  initialTab?: 'onboarding' | 'dashboard';
  guestId: string;
  vendors: VendorDTO[];
  setVendors: React.Dispatch<React.SetStateAction<VendorDTO[]>>;
  onProductsChanged: (product: ProductDTO, mode: 'create' | 'update') => void;
  onOpenShopPage?: (slug: string) => void;
  onLiveChat?: (message: string) => void;
  onClose: () => void;
}

const BASE_CATEGORIES = [
  'ফুড সাপ্লিমেন্ট',
  'ওষুধ',
  'অর্গানিক ফুড',
  'কসমেটিকস ও স্কিনকেয়ার',
  'ইউনানী ও আয়ুর্বেদিক',
  'বিজনেস প্যাক',
  'ডাক্তার ও স্বাস্থ্যসেবা',
  'শিক্ষা ও প্রশিক্ষণ',
  'ইলেকট্রনিক্স হাব',
  'ফ্যাশন বুটিক',
  'ফুড ও রেস্টুরেন্ট',
  'গ্রোসারি ও সুপার শপ',
  'বই ও স্টেশনারি',
  'হার্ডওয়্যার ও সেবা',
];

const SUPPORT_PHONE = '01758401861';
const SUPPORT_WA = '8801758401861';

export function VendorPortalModal({
  initialTab = 'onboarding',
  guestId,
  setVendors,
  onProductsChanged,
  onOpenShopPage,
  onLiveChat,
  onClose,
}: VendorPortalModalProps) {
  const [tab, setTab] = useState<'onboarding' | 'dashboard'>(initialTab);
  const [dashTab, setDashTab] = useState<'shop_domain' | 'products' | 'billing' | 'assistant'>('products');
  const [myVendors, setMyVendors] = useState<VendorDTO[]>([]);
  const [myProducts, setMyProducts] = useState<ProductDTO[]>([]);
  const [selectedVendorId, setSelectedVendorId] = useState<number | null>(null);
  const [loadingMine, setLoadingMine] = useState(false);
  const [categories, setCategories] = useState<string[]>(BASE_CATEGORIES);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Onboarding state (full BD address breakdown)
  const [shopNameBn, setShopNameBn] = useState('');
  const [shopNameEn, setShopNameEn] = useState('');
  const [category, setCategory] = useState(BASE_CATEGORIES[0]);
  const [phone, setPhone] = useState('');
  const [district, setDistrict] = useState('');
  const [thana, setThana] = useState('');
  const [area, setArea] = useState('');
  const [bazar, setBazar] = useState('');
  const [village, setVillage] = useState('');
  const [description, setDescription] = useState('');
  const [savingShop, setSavingShop] = useState(false);
  const [shopErr, setShopErr] = useState('');
  const [shopSuccess, setShopSuccess] = useState('');

  // Product editor state (4 photo slots + 1 video slot = 5 media slots)
  const [editingProductId, setEditingProductId] = useState<number | null>(null);
  const [prodName, setProdName] = useState('');
  const [prodCategory, setProdCategory] = useState(BASE_CATEGORIES[0]);
  const [prodMrp, setProdMrp] = useState('');
  const [prodPrice, setProdPrice] = useState('');
  const [prodStock, setProdStock] = useState('50');
  const [prodEfficacy, setProdEfficacy] = useState('');
  const [prodImages, setProdImages] = useState<[string, string, string, string]>(['', '', '', '']);
  const [prodVideo, setProdVideo] = useState('');
  const [savingProd, setSavingProd] = useState(false);
  const [prodErr, setProdErr] = useState('');
  const [prodSuccess, setProdSuccess] = useState('');

  // Lock & delete-lock dialogs
  const [lockPopupMsg, setLockPopupMsg] = useState<string | null>(null);
  const [deleteLockProduct, setDeleteLockProduct] = useState<ProductDTO | null>(null);
  const [deleteReqReason, setDeleteReqReason] = useState('');
  const [sendingDelReq, setSendingDelReq] = useState(false);
  const [delReqMsg, setDelReqMsg] = useState('');

  // Load dynamic Master Catalog categories so newly created Super Admin categories appear immediately
  useEffect(() => {
    fetch('/api/master-catalog/public/categories')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d || !Array.isArray(d.categories)) return;
        const dynamicNames = d.categories
          .map((c: { nameBn?: string; titleBn?: string; name?: string }) =>
            (c.nameBn || c.titleBn || c.name || '').trim(),
          )
          .filter(Boolean);
        setCategories(Array.from(new Set([...BASE_CATEGORIES, ...dynamicNames])));
      })
      .catch(() => {});
  }, []);

  const loadMine = useCallback(async () => {
    setLoadingMine(true);
    try {
      const resp = await optionalAuthFetch('/api/vendors/mine', {
        headers: { 'x-guest-id': guestId },
      });
      if (!resp.ok) return;
      const data = await resp.json();
      const vList: VendorDTO[] = Array.isArray(data.vendors) ? data.vendors : [];
      const pList: ProductDTO[] = Array.isArray(data.products) ? data.products : [];
      setMyVendors(vList);
      setMyProducts(pList);
      setSelectedVendorId((prev) => prev ?? vList[0]?.id ?? null);
    } catch {
      // Guest or unauthenticated; onboarding form still visible
    } finally {
      setLoadingMine(false);
    }
  }, [guestId]);

  useEffect(() => {
    void loadMine();
  }, [loadMine]);

  const activeVendor = myVendors.find((v) => v.id === selectedVendorId) || myVendors[0] || null;
  const anyVendorLocked = myVendors.some((v) => Boolean(v.locked));
  const activeVendorLocked = Boolean(activeVendor?.locked);
  const visibleProducts = activeVendor
    ? myProducts.filter((p) => p.vendorId === activeVendor.id)
    : myProducts;

  const copyLink = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // ignore
    }
  };

  const resetProductForm = () => {
    setEditingProductId(null);
    setProdName('');
    setProdCategory(activeVendor?.category || categories[0]);
    setProdMrp('');
    setProdPrice('');
    setProdStock('50');
    setProdEfficacy('');
    setProdImages(['', '', '', '']);
    setProdVideo('');
    setProdErr('');
  };

  const handleStartEdit = (p: ProductDTO) => {
    if (activeVendorLocked) {
      setLockPopupMsg('আপনার শপটি লক করা আছে। পণ্য আপডেট করতে কোম্পানির সাথে যোগাযোগ করুন।');
      return;
    }
    const imgs = Array.isArray(p.imageUrls) ? p.imageUrls : [];
    setEditingProductId(p.id);
    setProdName(p.name || '');
    setProdCategory(p.category || categories[0]);
    setProdMrp(String(p.oldPrice || p.price || ''));
    setProdPrice(String(p.price || ''));
    setProdStock(String(p.stock ?? 50));
    setProdEfficacy(p.efficacyBn || p.whyBuy || p.details || p.shortDesc || '');
    setProdImages([imgs[0] || '', imgs[1] || '', imgs[2] || '', imgs[3] || '']);
    setProdVideo(p.videoUrl || p.youtubeUrl || '');
    setProdErr('');
    setProdSuccess('');
    document.getElementById('p360-vendor-prod-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleCreateShop = async (e: React.FormEvent) => {
    e.preventDefault();
    setShopErr('');
    setShopSuccess('');

    if (anyVendorLocked) {
      setLockPopupMsg('আপনার শপ অ্যাকাউন্টটি লক করা আছে। নতুন শপ খুলতে কোম্পানির সাথে যোগাযোগ করুন।');
      return;
    }

    const combinedAddress = [village, bazar, area, thana, district]
      .map((s) => s.trim())
      .filter(Boolean)
      .join(', ');
    if (!shopNameBn.trim() || !phone.trim() || !district.trim() || !combinedAddress) {
      setShopErr('দোকানের নাম (বাংলা), মোবাইল নম্বর, জেলা এবং এলাকা/থানা/বাজার/গ্রাম দিন।');
      return;
    }

    setSavingShop(true);
    try {
      const resp = await optionalAuthFetch('/api/vendors', {
        method: 'POST',
        headers: { 'x-guest-id': guestId },
        body: JSON.stringify({
          guestId,
          shopNameBn: shopNameBn.trim(),
          shopNameEn: shopNameEn.trim() || shopNameBn.trim(),
          category,
          phone: phone.trim(),
          village: village.trim(),
          bazar: bazar.trim(),
          area: area.trim(),
          thana: thana.trim(),
          district: district.trim(),
          address: combinedAddress,
          description: description.trim(),
          accentHex: '#0f766e',
        }),
      });
      const data = await resp.json();
      if (
        resp.status === 403 &&
        (data?.code === 'VENDOR_LOCKED' || data?.code === 'VENDOR_EXPIRED' || data?.code === 'VENDOR_PENDING_APPROVAL')
      ) {
        setLockPopupMsg(data.message || 'কোম্পানির সাথে যোগাযোগ করুন');
        return;
      }
      if (!resp.ok) {
        setShopErr(data.error || 'ভেন্ডর শপ তৈরি করা যায়নি। অনুগ্রহ করে সাইন-ইন করে আবার চেষ্টা করুন।');
        return;
      }
      if (data.vendor) {
        const created: VendorDTO = data.vendor;
        setVendors((prev) => [created, ...prev]);
        setMyVendors((prev) => [created, ...prev]);
        setSelectedVendorId(created.id);
        setProdCategory(created.category || categories[0]);
        setShopNameBn('');
        setShopNameEn('');
        setPhone('');
        setDistrict('');
        setThana('');
        setArea('');
        setBazar('');
        setVillage('');
        setDescription('');
        setShopSuccess(`"${created.shopNameBn}" চালু হয়েছে! আপনার শপ লিংক: /#shop/${created.slug}`);
        setTab('dashboard');
      }
    } catch {
      setShopErr('সার্ভারের সাথে সংযোগ ব্যর্থ হয়েছে।');
    } finally {
      setSavingShop(false);
    }
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setProdErr('');
    setProdSuccess('');

    if (!activeVendor) {
      setProdErr('প্রথমে একটি শপ তৈরি করুন বা নির্বাচন করুন।');
      return;
    }
    if (activeVendorLocked) {
      setLockPopupMsg('আপনার শপটি লক করা আছে। নতুন পণ্য পুশ বা আপডেট করতে কোম্পানির সাথে যোগাযোগ করুন।');
      return;
    }

    const priceNum = Math.round(Number(prodPrice) || 0);
    const mrpNum = Math.max(priceNum, Math.round(Number(prodMrp) || priceNum));
    if (!prodName.trim() || priceNum <= 0) {
      setProdErr('পণ্যের নাম এবং সঠিক ডিসকাউন্ট মূল্য লিখুন।');
      return;
    }

    const cleanImages = prodImages.map((u) => u.trim()).filter(Boolean);
    const payload = {
      guestId,
      vendorId: activeVendor.id,
      name: prodName.trim(),
      category: prodCategory,
      oldPrice: mrpNum,
      price: priceNum,
      stock: Math.max(0, Math.round(Number(prodStock) || 50)),
      shortDesc: prodEfficacy.trim().slice(0, 260),
      details: prodEfficacy.trim().slice(0, 1500),
      whyBuy: prodEfficacy.trim().slice(0, 300),
      efficacyBn: prodEfficacy.trim().slice(0, 1000),
      imageUrls: cleanImages,
      videoUrl: prodVideo.trim(),
      contactName: activeVendor.shopNameBn,
      contactPhone: activeVendor.phone,
    };

    setSavingProd(true);
    try {
      const url = editingProductId ? `/api/products/${editingProductId}` : '/api/products';
      const method = editingProductId ? 'PATCH' : 'POST';
      const resp = await optionalAuthFetch(url, {
        method,
        headers: { 'x-guest-id': guestId },
        body: JSON.stringify(payload),
      });
      const data = await resp.json();
      if (
        resp.status === 403 &&
        (data?.code === 'VENDOR_LOCKED' || data?.code === 'VENDOR_EXPIRED' || data?.code === 'VENDOR_PENDING_APPROVAL')
      ) {
        setLockPopupMsg(data.message || 'কোম্পানির সাথে যোগাযোগ করুন');
        return;
      }
      if (!resp.ok) {
        setProdErr(data.error || 'পণ্য সংরক্ষণ করা যায়নি।');
        return;
      }
      const saved: ProductDTO = {
        ...data.product,
        vendorName: activeVendor.shopNameBn,
      };
      if (editingProductId) {
        setMyProducts((prev) => prev.map((it) => (it.id === saved.id ? saved : it)));
        onProductsChanged(saved, 'update');
        setProdSuccess(`"${saved.name}" আপডেট হয়েছে এবং বাজার, শপ পেজ ও "${saved.category}" ক্যাটাগরিতে লাইভ আছে।`);
      } else {
        setMyProducts((prev) => [saved, ...prev]);
        onProductsChanged(saved, 'create');
        setProdSuccess(`"${saved.name}" একসাথে আপনার ড্যাশবোর্ড, বাজার, শপ পেজ ও "${saved.category}" ক্যাটাগরিতে যুক্ত হয়েছে!`);
      }
      resetProductForm();
    } catch {
      setProdErr('সার্ভারের সাথে সংযোগ ব্যর্থ হয়েছে।');
    } finally {
      setSavingProd(false);
    }
  };

  const handleSendDeleteRequest = async () => {
    if (!deleteLockProduct) return;
    setSendingDelReq(true);
    setDelReqMsg('');
    try {
      const resp = await optionalAuthFetch('/api/vendors/delete-request', {
        method: 'POST',
        headers: { 'x-guest-id': guestId },
        body: JSON.stringify({
          productId: deleteLockProduct.id,
          reason: deleteReqReason.trim(),
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setDelReqMsg(data.error || 'ডিলিট অনুরোধ পাঠানো যায়নি।');
        return;
      }
      setDelReqMsg(data.message || 'ডিলিট অনুরোধ সুপার অ্যাডমিনের হিস্ট্রিতে পাঠানো হয়েছে।');
      setDeleteReqReason('');
    } catch {
      setDelReqMsg('সার্ভারের সাথে সংযোগ ব্যর্থ হয়েছে।');
    } finally {
      setSendingDelReq(false);
    }
  };

  return (
    <>
      <div className="fixed inset-0 z-[80] w-screen h-[100dvh] bg-slate-50 flex flex-col overflow-hidden">
        {/* Header */}
        <header className="shrink-0 bg-white border-b border-slate-200 px-3 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3 z-10 shadow-xs">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-900 text-xs sm:text-sm font-bold flex items-center gap-1.5 shrink-0"
            >
              <ArrowLeft className="w-4 h-4" /> পেছনে
            </button>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-extrabold text-slate-900 truncate">
                ভেন্ডর অনবোর্ডিং ও শপ ড্যাশবোর্ড
              </h2>
              <p className="text-[11px] text-slate-500 truncate">
                পণ্য সাবমিট করলে একসাথে ড্যাশবোর্ড, বাজার, শপ পেজ ও নির্বাচিত ক্যাটাগরিতে যাবে
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
              <button
                type="button"
                onClick={() => setTab('onboarding')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
                  tab === 'onboarding' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                নতুন শপ খুলুন
              </button>
              <button
                type="button"
                onClick={() => setTab('dashboard')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
                  tab === 'dashboard' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                ভেন্ডর ড্যাশবোর্ড ({myVendors.length})
              </button>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600"
              aria-label="বন্ধ করুন"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </header>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto">
          <div className="max-w-6xl mx-auto px-3 sm:px-6 py-5 sm:py-6 space-y-6 pb-16">
            {shopSuccess && (
              <div className="rounded-2xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-sm font-semibold text-emerald-800 flex items-center gap-2">
                <CheckCircle2 className="w-5 h-5 shrink-0" />
                <span>{shopSuccess}</span>
              </div>
            )}

            {tab === 'onboarding' ? (
              <form
                onSubmit={handleCreateShop}
                className="bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden max-w-2xl mx-auto"
              >
                <div className="bg-gradient-to-r from-[#8E1B31] to-[#6C1223] text-white px-5 py-4">
                  <h3 className="text-lg font-extrabold flex items-center gap-2">
                    <Store className="w-5 h-5" /> নতুন মাল্টিভেন্ডর শপ খুলুন
                  </h3>
                  <p className="text-xs text-rose-100 mt-0.5">
                    রেজিস্ট্রেশন সম্পন্ন হলেই নিজস্ব শপ URL (`/#shop/slug`), ভেন্ডর ড্যাশবোর্ড ও লাইভ চ্যাট চালু হবে
                  </p>
                </div>

                <div className="p-5 sm:p-6 space-y-4">
                  {anyVendorLocked && (
                    <div className="rounded-xl bg-rose-50 border border-rose-200 p-3.5 text-xs text-rose-800 flex items-start gap-2.5">
                      <Lock className="w-4 h-4 shrink-0 mt-0.5" />
                      <div>
                        <p className="font-bold">আপনার অ্যাকাউন্টে একটি লক করা শপ রয়েছে</p>
                        <p className="mt-0.5">নতুন শপ বা পণ্য পুশ করতে কোম্পানির সাথে যোগাযোগ করুন।</p>
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        দোকানের নাম (বাংলায়) *
                      </label>
                      <input
                        required
                        type="text"
                        value={shopNameBn}
                        onChange={(e) => setShopNameBn(e.target.value)}
                        placeholder="যেমন: প্রাচীন হার্বাল কর্নার"
                        className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Shop Name (English)
                      </label>
                      <input
                        type="text"
                        value={shopNameEn}
                        onChange={(e) => setShopNameEn(e.target.value)}
                        placeholder="e.g. Prachin Herbal Corner"
                        className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        ক্যাটাগরি / সেকশন *
                      </label>
                      <select
                        value={category}
                        onChange={(e) => setCategory(e.target.value)}
                        className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm bg-white"
                      >
                        {categories.map((cat) => (
                          <option key={cat} value={cat}>
                            {cat}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        মোবাইল নম্বর *
                      </label>
                      <input
                        required
                        type="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="01XXXXXXXXX"
                        className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        জেলা *
                      </label>
                      <input
                        required
                        type="text"
                        value={district}
                        onChange={(e) => setDistrict(e.target.value)}
                        placeholder="যেমন: ঢাকা"
                        className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        থানা / উপজেলা *
                      </label>
                      <input
                        required
                        type="text"
                        value={thana}
                        onChange={(e) => setThana(e.target.value)}
                        placeholder="যেমন: মিরপুর"
                        className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        এলাকা
                      </label>
                      <input
                        type="text"
                        value={area}
                        onChange={(e) => setArea(e.target.value)}
                        placeholder="যেমন: সেকশন-১০"
                        className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        বাজার
                      </label>
                      <input
                        type="text"
                        value={bazar}
                        onChange={(e) => setBazar(e.target.value)}
                        placeholder="বাজারের নাম (ঐচ্ছিক)"
                        className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        গ্রাম / রোড / বাড়ি নম্বর
                      </label>
                      <input
                        type="text"
                        value={village}
                        onChange={(e) => setVillage(e.target.value)}
                        placeholder="গ্রাম বা বিস্তারিত ঠিকানা (ঐচ্ছিক)"
                        className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      দোকানের বিবরণ
                    </label>
                    <textarea
                      rows={3}
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="আপনার দোকানে কী ধরনের পণ্য বা সেবা পাওয়া যাবে লিখুন..."
                      className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm"
                    />
                  </div>

                  {shopErr && (
                    <p className="text-sm text-red-700 bg-red-50 border border-red-200 px-3.5 py-2.5 rounded-xl">
                      {shopErr}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={savingShop}
                    className="w-full py-3.5 rounded-xl bg-[#8E1B31] hover:bg-[#6C1223] disabled:opacity-60 text-white font-extrabold text-sm flex items-center justify-center gap-2 transition-colors"
                  >
                    <Plus className="w-4 h-4" />
                    {savingShop ? 'শপ তৈরি হচ্ছে...' : 'শপ চালু করুন ও ভেন্ডর ড্যাশবোর্ডে যান'}
                  </button>
                </div>
              </form>
            ) : (
              <div className="space-y-6">
                {loadingMine ? (
                  <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-500">
                    আপনার ভেন্ডর ড্যাশবোর্ড লোড হচ্ছে...
                  </div>
                ) : myVendors.length === 0 ? (
                  <div className="bg-white rounded-3xl border border-slate-200 p-8 text-center space-y-3 max-w-lg mx-auto">
                    <Store className="w-10 h-10 mx-auto text-[#8E1B31]" />
                    <h3 className="text-lg font-extrabold text-slate-900">
                      এখনো কোনো নিবন্ধিত শপ পাওয়া যায়নি
                    </h3>
                    <p className="text-xs text-slate-600">
                      সাইন-ইন করে «নতুন শপ খুলুন» ফর্ম পূরণ করলেই আপনার নিজস্ব ভেন্ডর ড্যাশবোর্ড ও শপ লিংক চালু হবে।
                    </p>
                    <button
                      type="button"
                      onClick={() => setTab('onboarding')}
                      className="px-5 py-2.5 rounded-xl bg-[#8E1B31] text-white text-sm font-bold inline-flex items-center gap-1.5"
                    >
                      <Plus className="w-4 h-4" /> নতুন শপ খুলুন
                    </button>
                  </div>
                ) : (
                  <>
                    {/* Vendor Shop Selector */}
                    <div className="flex flex-wrap gap-2.5">
                      {myVendors.map((v) => {
                        const selected = activeVendor?.id === v.id;
                        return (
                          <button
                            key={v.id}
                            type="button"
                            onClick={() => {
                              setSelectedVendorId(v.id);
                              resetProductForm();
                            }}
                            className={`px-4 py-2.5 rounded-2xl border text-left transition-all flex items-center gap-2.5 ${
                              selected
                                ? 'bg-slate-900 text-white border-slate-900 shadow-sm'
                                : 'bg-white text-slate-800 border-slate-200 hover:border-slate-300'
                            }`}
                          >
                            <Store className="w-4 h-4 shrink-0" />
                            <div>
                              <p className="text-xs font-bold leading-tight">{v.shopNameBn}</p>
                              <p className={`text-[10px] ${selected ? 'text-slate-300' : 'text-slate-500'}`}>
                                {v.category} · {v.address}
                              </p>
                            </div>
                            {v.locked && (
                              <span className="ml-1 px-2 py-0.5 rounded-md bg-rose-600 text-white text-[10px] font-bold flex items-center gap-1">
                                <Lock className="w-3 h-3" /> লকড
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>

                    {/* Direct Shop Link, Access Mode & Subdomain Readiness Panel */}
                    {activeVendor && (
                      <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
                        <div className="space-y-1.5 text-xs min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="font-bold text-slate-800">আপনার লাইভ শপ ও অ্যাক্সেস স্ট্যাটাস:</p>
                            <span
                              className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                                activeVendor.accessMode === 'demo'
                                  ? 'bg-sky-50 text-sky-700 border-sky-200'
                                  : activeVendor.accessMode === 'lease'
                                    ? 'bg-violet-50 text-violet-700 border-violet-200'
                                    : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              }`}
                            >
                              {activeVendor.accessMode === 'demo'
                                ? 'ডেমো অ্যাক্সেস'
                                : activeVendor.accessMode === 'lease'
                                  ? 'লিজ অ্যাক্সেস'
                                  : 'স্থায়ী অ্যাক্সেস'}
                            </span>
                            {activeVendor.daysRemaining !== null && activeVendor.daysRemaining !== undefined && (
                              <span
                                className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                                  activeVendor.autoExpired
                                    ? 'bg-rose-50 text-rose-700 border-rose-200'
                                    : activeVendor.daysRemaining <= 7
                                      ? 'bg-amber-50 text-amber-800 border-amber-200'
                                      : 'bg-slate-100 text-slate-700 border-slate-200'
                                }`}
                              >
                                {activeVendor.autoExpired
                                  ? 'মেয়াদ শেষ · স্বয়ংক্রিয় লক'
                                  : `মেয়াদ বাকি ${activeVendor.daysRemaining} দিন`}
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <code className="font-mono bg-slate-100 px-2.5 py-1 rounded-lg text-slate-800">
                              /#shop/{activeVendor.slug}
                            </code>
                            <code className="font-mono bg-slate-100 px-2.5 py-1 rounded-lg text-slate-800">
                              /#vendor-dashboard
                            </code>
                            <code className="font-mono bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-lg text-amber-900 text-[11px]">
                              {activeVendor.customDomain || `${activeVendor.slug}.prachin360.com`} (DNS পেন্ডিং)
                            </code>
                          </div>
                          {activeVendor.leaseNote && (
                            <p className="text-[11px] text-slate-500">নোট: {activeVendor.leaseNote}</p>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              void copyLink('shop', `${window.location.origin}/#shop/${activeVendor.slug}`)
                            }
                            className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold inline-flex items-center gap-1.5"
                          >
                            {copiedKey === 'shop' ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
                            {copiedKey === 'shop' ? 'কপি হয়েছে' : 'শপ লিংক কপি'}
                          </button>
                          {onOpenShopPage && (
                            <button
                              type="button"
                              onClick={() => onOpenShopPage(activeVendor.slug)}
                              className="px-3.5 py-2 rounded-xl bg-[#0F766E] hover:bg-[#0D5C56] text-white text-xs font-bold inline-flex items-center gap-1.5"
                            >
                              <ExternalLink className="w-3.5 h-3.5" /> লাইভ শপ দেখুন
                            </button>
                          )}
                        </div>
                      </div>
                    )}

                    {activeVendorLocked && (
                      <div className="rounded-2xl bg-rose-50 border-2 border-rose-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="flex items-start gap-2.5 text-rose-900">
                          <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5 text-rose-600" />
                          <div>
                            <p className="text-sm font-extrabold">
                              {activeVendor?.isPendingApproval
                                ? 'পেমেন্ট ও সুপার অ্যাডমিন অনুমোদন পেন্ডিং — কোম্পানির সাথে যোগাযোগ করুন'
                                : activeVendor?.autoExpired
                                  ? 'মেয়াদ শেষ হওয়ায় শপটি স্বয়ংক্রিয়ভাবে লকড — কোম্পানির সাথে যোগাযোগ করুন'
                                  : 'কোম্পানির সাথে যোগাযোগ করুন'}
                            </p>
                            <p className="text-xs text-rose-700 mt-0.5">
                              {activeVendor?.lockReason || 'সুপার অ্যাডমিন এই শপের পুশ ও আপডেট সাময়িকভাবে লক করে রেখেছেন।'}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setLockPopupMsg(
                              activeVendor?.lockReason || 'আপনার শপটি লক করা আছে। আনলক করতে কোম্পানির সাথে যোগাযোগ করুন।',
                            )
                          }
                          className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shrink-0"
                        >
                          যোগাযোগের তথ্য
                        </button>
                      </div>
                    )}

                    {/* 4-Section Post-Approval Vendor Portal Navigation */}
                    {activeVendor && (
                      <div className="flex flex-wrap gap-2 bg-white p-2 rounded-2xl border border-slate-200 shadow-xs">
                        {(
                          [
                            ['shop_domain', 'শপ ও ডোমেইন'],
                            ['products', `পণ্য আপডেট/পুশ (${visibleProducts.length})`],
                            ['billing', 'হিসাব ও সাবস্ক্রিপশন'],
                            ['assistant', 'আমার এআই অ্যাসিস্ট্যান্ট'],
                          ] as const
                        ).map(([id, label]) => (
                          <button
                            key={id}
                            type="button"
                            onClick={() => setDashTab(id)}
                            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition ${
                              dashTab === id
                                ? 'bg-[#8E1B31] text-white shadow-xs'
                                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    )}

                    {activeVendor && dashTab === 'shop_domain' && (
                      <div className="bg-white rounded-3xl border border-slate-200 p-5 sm:p-6 space-y-4 shadow-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
                          <div>
                            <h3 className="text-base font-extrabold text-slate-900">{activeVendor.shopNameBn}</h3>
                            <p className="text-xs text-slate-500">
                              {activeVendor.category} · {activeVendor.address} · {activeVendor.phone}
                            </p>
                          </div>
                          <span
                            className={`px-3 py-1 rounded-lg text-xs font-bold border ${
                              activeVendor.locked
                                ? 'bg-rose-50 text-rose-700 border-rose-200'
                                : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            }`}
                          >
                            {activeVendor.isPendingApproval
                              ? 'অনুমোদন পেন্ডিং'
                              : activeVendor.autoExpired
                                ? 'মেয়াদ শেষ'
                                : activeVendor.locked
                                  ? 'লকড'
                                  : 'সক্রিয় ও লাইভ'}
                          </span>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                          <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 space-y-1.5">
                            <p className="font-bold text-slate-800">বর্তমান সক্রিয় শপ URL (Hash Route)</p>
                            <code className="block font-mono bg-white border border-slate-200 px-3 py-2 rounded-xl text-slate-900">
                              /#shop/{activeVendor.slug}
                            </code>
                            <code className="block font-mono bg-white border border-slate-200 px-3 py-2 rounded-xl text-slate-700">
                              /#vendor-dashboard
                            </code>
                          </div>
                          <div className="rounded-2xl bg-amber-50 border border-amber-200 p-4 space-y-1.5">
                            <p className="font-bold text-amber-900">ভবিষ্যৎ সাবডোমেইন / কাস্টম ডোমেইন ম্যাপিং</p>
                            <code className="block font-mono bg-white border border-amber-200 px-3 py-2 rounded-xl text-amber-950">
                              {activeVendor.slug}.prachin360.com
                            </code>
                            <p className="text-[11px] text-amber-800">
                              {activeVendor.customDomain
                                ? `কাস্টম ডোমেইন বাইন্ড করা আছে: ${activeVendor.customDomain} (DNS/SSL ম্যানুয়াল সেটআপ পেন্ডিং)`
                                : 'কোড-লেভেল রাউটিং প্রস্তুত; ওয়াইল্ডকার্ড DNS ও SSL সেটআপ করলে সরাসরি চালু হবে।'}
                            </p>
                          </div>
                        </div>
                        {activeVendor.description && (
                          <p className="text-xs text-slate-600 leading-relaxed">{activeVendor.description}</p>
                        )}
                      </div>
                    )}

                    {activeVendor && dashTab === 'billing' && (
                      <VendorBillingLedgerTab vendor={activeVendor} guestId={guestId} />
                    )}

                    {activeVendor && dashTab === 'assistant' && (
                      <VendorIsolatedAiTab vendor={activeVendor} guestId={guestId} />
                    )}

                    {dashTab === 'products' && (
                    <>
                    {/* Product Submit / Update Form */}
                    <form
                      id="p360-vendor-prod-form"
                      onSubmit={handleSaveProduct}
                      className="bg-white rounded-3xl border border-slate-200 shadow-xs p-4 sm:p-6 space-y-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
                        <div>
                          <h3 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                            <Package className="w-5 h-5 text-[#8E1B31]" />
                            {editingProductId ? 'পণ্য আপডেট করুন' : 'নতুন পণ্য বাজারে যুক্ত করুন (লাইভ)'}
                          </h3>
                          <p className="text-xs text-slate-500 mt-0.5">
                            সাবমিট করলেই পণ্য একসাথে ড্যাশবোর্ড, «বাজার», আপনার শপ পেজ এবং নির্বাচিত ক্যাটাগরিতে প্রকাশিত হবে
                          </p>
                        </div>
                        {editingProductId && (
                          <button
                            type="button"
                            onClick={resetProductForm}
                            className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700"
                          >
                            বাতিল / নতুন পণ্য
                          </button>
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                        <div className="sm:col-span-2">
                          <label className="block text-xs font-bold text-slate-700 mb-1">
                            পণ্যের নাম *
                          </label>
                          <input
                            required
                            type="text"
                            value={prodName}
                            onChange={(e) => setProdName(e.target.value)}
                            placeholder="যেমন: ডাইকেয়ার প্লাস / কালোজিরা তেল"
                            className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-bold text-slate-700 mb-1">
                            ক্যাটাগরি (লাইভ সিঙ্কড)
                          </label>
                          <select
                            value={prodCategory}
                            onChange={(e) => setProdCategory(e.target.value)}
                            className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm bg-white"
                          >
                            {categories.map((c) => (
                              <option key={c} value={c}>
                                {c}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-xs font-bold text-slate-700 mb-1">
                            স্টক সংখ্যা
                          </label>
                          <input
                            type="number"
                            min={0}
                            value={prodStock}
                            onChange={(e) => setProdStock(e.target.value)}
                            className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm font-mono"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-bold text-slate-700 mb-1">
                            MRP / পূর্বের মূল্য (৳)
                          </label>
                          <input
                            type="number"
                            min={0}
                            value={prodMrp}
                            onChange={(e) => setProdMrp(e.target.value)}
                            placeholder="যেমন: 960"
                            className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm font-mono"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-bold text-slate-700 mb-1">
                            ডিসকাউন্ট বিক্রয় মূল্য (৳) *
                          </label>
                          <input
                            required
                            type="number"
                            min={1}
                            value={prodPrice}
                            onChange={(e) => setProdPrice(e.target.value)}
                            placeholder="যেমন: 570"
                            className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm font-mono"
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <label className="block text-xs font-bold text-slate-700 mb-1">
                            কার্যকারিতা ও বিবরণ
                          </label>
                          <input
                            type="text"
                            value={prodEfficacy}
                            onChange={(e) => setProdEfficacy(e.target.value)}
                            placeholder="পণ্যের উপকারিতা ও ব্যবহারবিধি লিখুন..."
                            className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm"
                          />
                        </div>
                      </div>

                      {/* 5 Media Slots: 4 Photo URLs + 1 Video Tutorial URL */}
                      <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 space-y-3">
                        <p className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                          <ImageIcon className="w-4 h-4 text-[#8E1B31]" /> ৫টি মিডিয়া স্লট (৪টি ছবির লিংক ও ১টি ভিডিও টিউটোরিয়াল)
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          {[0, 1, 2, 3].map((idx) => (
                            <input
                              key={`vendor-img-${idx}`}
                              type="url"
                              value={prodImages[idx]}
                              onChange={(e) => {
                                const copy: [string, string, string, string] = [...prodImages];
                                copy[idx] = e.target.value;
                                setProdImages(copy);
                              }}
                              placeholder={`ছবি ${idx + 1} এর লিংক (https://...)`}
                              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs bg-white"
                            />
                          ))}
                          <div className="sm:col-span-2 flex items-center gap-2">
                            <Video className="w-4 h-4 text-[#8E1B31] shrink-0" />
                            <input
                              type="url"
                              value={prodVideo}
                              onChange={(e) => setProdVideo(e.target.value)}
                              placeholder="ভিডিও টিউটোরিয়াল লিংক — YouTube বা MP4 (https://...)"
                              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs bg-white"
                            />
                          </div>
                        </div>
                      </div>

                      {prodErr && (
                        <p className="text-sm text-red-700 bg-red-50 border border-red-200 px-3.5 py-2.5 rounded-xl">
                          {prodErr}
                        </p>
                      )}
                      {prodSuccess && (
                        <p className="text-sm text-emerald-800 bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 rounded-xl">
                          {prodSuccess}
                        </p>
                      )}

                      <button
                        type="submit"
                        disabled={savingProd}
                        className="px-6 py-3 rounded-xl bg-[#8E1B31] hover:bg-[#6C1223] disabled:opacity-60 text-white font-bold text-sm inline-flex items-center gap-2"
                      >
                        <Plus className="w-4 h-4" />
                        {savingProd
                          ? 'সংরক্ষণ হচ্ছে...'
                          : editingProductId
                            ? 'পণ্য আপডেট সংরক্ষণ করুন'
                            : 'বাজারে পণ্য সাবমিট করুন'}
                      </button>
                    </form>

                    {/* Vendor Products List (Update Allowed; Direct Delete Locked!) */}
                    <div className="bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden">
                      <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-2">
                        <h4 className="text-sm font-extrabold text-slate-900">
                          {activeVendor?.shopNameBn}-এর পণ্য তালিকা ({visibleProducts.length})
                        </h4>
                        <span className="text-[11px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-lg flex items-center gap-1">
                          <Lock className="w-3 h-3" /> ডিলিট লক সক্রিয়
                        </span>
                      </div>

                      {visibleProducts.length === 0 ? (
                        <p className="p-8 text-center text-sm text-slate-500">
                          এই শপে এখনো কোনো পণ্য যোগ করা হয়নি। উপরের ফর্ম থেকে প্রথম পণ্য যুক্ত করুন।
                        </p>
                      ) : (
                        <div className="divide-y divide-slate-100">
                          {visibleProducts.map((p) => (
                            <div
                              key={p.id}
                              className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70"
                            >
                              <div className="min-w-0">
                                <p className="text-sm font-bold text-slate-900 truncate">{p.name}</p>
                                <p className="text-xs text-slate-500 mt-0.5">
                                  {p.category} ·{' '}
                                  <span className="font-mono font-bold text-[#8E1B31]">৳{p.price}</span>
                                  {p.oldPrice > p.price && (
                                    <span className="ml-1.5 line-through font-mono text-slate-400">
                                      MRP ৳{p.oldPrice}
                                    </span>
                                  )}{' '}
                                  · স্টক: {p.stock}
                                </p>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => handleStartEdit(p)}
                                  className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center gap-1.5"
                                >
                                  <Edit3 className="w-3.5 h-3.5" /> আপডেট
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setDelReqMsg('');
                                    setDeleteReqReason('');
                                    setDeleteLockProduct(p);
                                  }}
                                  className="px-3.5 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold inline-flex items-center gap-1.5"
                                  title="সরাসরি ডিলিট লক করা আছে"
                                >
                                  <Trash2 className="w-3.5 h-3.5" /> ডিলিট
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                    </>
                    )}
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Delete Lock Popup + Formal Delete Request to Super Admin */}
      {deleteLockProduct && (
        <div
          className="fixed inset-0 z-[95] bg-slate-950/60 flex items-center justify-center p-4"
          onClick={() => setDeleteLockProduct(null)}
        >
          <div
            className="w-full max-w-md bg-white rounded-3xl p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className="w-11 h-11 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                <Lock className="w-5 h-5" />
              </div>
              <div>
                <h4 className="text-base font-extrabold text-slate-900">
                  ডিলিট অনুমোদিত নয়
                </h4>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  <strong>“{deleteLockProduct.name}”</strong> সেভ/প্রকাশিত হওয়ার পর ভেন্ডর সরাসরি ডিলিট করতে পারবেন না। ডিলিট করতে <strong>সুপার অ্যাডমিনের সাথে যোগাযোগ করুন</strong> বা নিচে আনুষ্ঠানিক ডিলিট অনুরোধ পাঠান।
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <input
                type="text"
                value={deleteReqReason}
                onChange={(e) => setDeleteReqReason(e.target.value)}
                placeholder="ডিলিট অনুরোধের কারণ (ঐচ্ছিক)"
                className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-xs"
              />
              <button
                type="button"
                disabled={sendingDelReq}
                onClick={() => void handleSendDeleteRequest()}
                className="w-full py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-60 text-white text-xs font-bold flex items-center justify-center gap-1.5"
              >
                <Send className="w-3.5 h-3.5" />
                {sendingDelReq ? 'পাঠানো হচ্ছে...' : 'সুপার অ্যাডমিনের কাছে ডিলিট অনুরোধ পাঠান'}
              </button>
              {delReqMsg && (
                <p className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 px-3 py-2 rounded-lg">
                  {delReqMsg}
                </p>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs font-bold">
              {onLiveChat && (
                <button
                  type="button"
                  onClick={() => {
                    const name = deleteLockProduct.name;
                    setDeleteLockProduct(null);
                    onClose();
                    onLiveChat(`সুপার অ্যাডমিন, আমি "${name}" পণ্যটি ডিলিট করার অনুরোধ করছি।`);
                  }}
                  className="py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white flex items-center justify-center gap-1.5"
                >
                  <MessageCircle className="w-3.5 h-3.5" /> লাইভ চ্যাট
                </button>
              )}
              <a
                href={`tel:${SUPPORT_PHONE}`}
                className="py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white flex items-center justify-center gap-1.5"
              >
                <PhoneCall className="w-3.5 h-3.5" /> কল করুন
              </a>
            </div>
            <button
              type="button"
              onClick={() => setDeleteLockProduct(null)}
              className="w-full py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold"
            >
              বন্ধ করুন
            </button>
          </div>
        </div>
      )}

      {/* Vendor Locked Popup ("কোম্পানির সাথে যোগাযোগ করুন") */}
      {lockPopupMsg && (
        <div
          className="fixed inset-0 z-[95] bg-slate-950/60 flex items-center justify-center p-4"
          onClick={() => setLockPopupMsg(null)}
        >
          <div
            className="w-full max-w-md bg-white rounded-3xl p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className="w-11 h-11 rounded-2xl bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h4 className="text-base font-extrabold text-slate-900">
                  কোম্পানির সাথে যোগাযোগ করুন
                </h4>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">{lockPopupMsg}</p>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2 text-xs font-bold">
              {onLiveChat && (
                <button
                  type="button"
                  onClick={() => {
                    setLockPopupMsg(null);
                    onClose();
                    onLiveChat('আমার ভেন্ডর শপ/পোর্টালটি লক করা আছে। অনুগ্রহ করে সহায়তা করুন।');
                  }}
                  className="py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white flex items-center justify-center gap-1"
                >
                  <MessageCircle className="w-3.5 h-3.5" /> চ্যাট
                </button>
              )}
              <a
                href={`https://wa.me/${SUPPORT_WA}`}
                target="_blank"
                rel="noreferrer"
                className="py-2.5 rounded-xl bg-[#0F766E] hover:bg-[#0D5C56] text-white flex items-center justify-center gap-1"
              >
                WhatsApp
              </a>
              <a
                href={`tel:${SUPPORT_PHONE}`}
                className="py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white flex items-center justify-center gap-1"
              >
                <PhoneCall className="w-3.5 h-3.5" /> কল
              </a>
            </div>
            <button
              type="button"
              onClick={() => setLockPopupMsg(null)}
              className="w-full py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold"
            >
              বন্ধ করুন
            </button>
          </div>
        </div>
      )}
    </>
  );
}
