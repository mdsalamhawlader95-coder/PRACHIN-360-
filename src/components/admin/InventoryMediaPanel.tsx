import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Image as ImageIcon,
  Link2,
  Package,
  Search,
  Star,
  Trash2,
  Upload,
  Video,
  X,
} from 'lucide-react';
import { optionalAuthFetch } from '../../lib/firebase.ts';
import type { InventoryProductDTO, MediaAssetDTO } from './adminTypes.ts';

const MEDIA_CATEGORIES = [
  ['all', 'সব মিডিয়া'],
  ['product_images', 'Product Images'],
  ['service_images', 'Service Images'],
  ['doctor_profiles', 'Doctor Profiles'],
  ['marketing_banners', 'Marketing & Banners'],
  ['other_media', 'Other Media'],
] as const;

const PUBLISH_STATUSES = [
  'draft',
  'pending_approval',
  'published',
  'unpublished',
  'out_of_stock',
  'archived',
] as const;

export function InventoryMediaPanel({ mode }: { mode: 'inventory' | 'media' }) {
  const [products, setProducts] = useState<InventoryProductDTO[]>([]);
  const [assets, setAssets] = useState<MediaAssetDTO[]>([]);
  const [mediaCat, setMediaCat] = useState<string>('all');
  const [uploadCat, setUploadCat] = useState<string>('product_images');
  const [externalUrl, setExternalUrl] = useState('');
  const [altText, setAltText] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [editing, setEditing] = useState<InventoryProductDTO | null>(null);
  const [cropPreview, setCropPreview] = useState<string>('');
  const [showPicker, setShowPicker] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const loadData = async () => {
    setErr('');
    try {
      const [invRes, medRes] = await Promise.all([
        optionalAuthFetch(`/api/platform/inventory?status=${encodeURIComponent(statusFilter)}&q=${encodeURIComponent(search)}`),
        optionalAuthFetch(`/api/platform/media${mediaCat !== 'all' ? `?category=${encodeURIComponent(mediaCat)}` : ''}`),
      ]);
      const invData = await invRes.json();
      const medData = await medRes.json();
      if (!invRes.ok) throw new Error(invData.error || 'ইনভেন্টরি লোড ব্যর্থ');
      if (!medRes.ok) throw new Error(medData.error || 'মিডিয়া লোড ব্যর্থ');
      setProducts(invData.products || []);
      setAssets(medData.assets || []);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'তথ্য লোড করা যায়নি।');
    }
  };

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mediaCat, statusFilter]);

  const handleFileUpload = async (file: File | null, attachToEditing = false) => {
    if (!file) return;
    setErr('');
    setMsg('');
    if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(file.type)) {
      setErr('কেবল JPG, PNG, WebP বা GIF ছবি আপলোড করা যাবে।');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setErr('ছবির আকার সর্বোচ্চ ৫ MB হতে পারে।');
      return;
    }
    setBusy(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('ফাইল পড়া যায়নি।'));
        reader.readAsDataURL(file);
      });

      const res = await optionalAuthFetch('/api/platform/media/upload', {
        method: 'POST',
        body: JSON.stringify({
          dataUrl,
          originalName: file.name,
          category: attachToEditing ? 'product_images' : uploadCat,
          altText: altText || file.name,
          productId: attachToEditing && editing ? editing.id : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'আপলোড ব্যর্থ');

      const uploaded: MediaAssetDTO = data.asset;
      setAssets((prev) => [uploaded, ...prev]);
      setMsg('ছবি সফলভাবে আপলোড ও যাচাই করা হয়েছে।');
      setAltText('');

      if (attachToEditing && editing) {
        setEditing((prev) => {
          if (!prev) return prev;
          const nextImgs = [...(prev.imageUrls || []), uploaded.url].slice(0, 10);
          return {
            ...prev,
            imageUrls: nextImgs,
            primaryImageUrl: prev.primaryImageUrl || uploaded.url,
          };
        });
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'আপলোড ব্যর্থ হয়েছে।');
    } finally {
      setBusy(false);
    }
  };

  const handleAddExternalUrl = async (attachToEditing = false) => {
    const clean = externalUrl.trim();
    if (!clean) return;
    setErr('');
    setMsg('');
    setBusy(true);
    try {
      const res = await optionalAuthFetch('/api/platform/media/url', {
        method: 'POST',
        body: JSON.stringify({
          url: clean,
          category: attachToEditing ? 'product_images' : uploadCat,
          altText: altText || 'External Image',
          productId: attachToEditing && editing ? editing.id : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'লিংক যোগ করা যায়নি।');
      setAssets((prev) => [data.asset, ...prev]);
      setExternalUrl('');
      setMsg('ইমেজ লিংক লাইব্রেরিতে যুক্ত হয়েছে।');
      if (attachToEditing && editing) {
        setEditing((prev) => {
          if (!prev) return prev;
          const nextImgs = [...(prev.imageUrls || []), data.asset.url].slice(0, 10);
          return {
            ...prev,
            imageUrls: nextImgs,
            primaryImageUrl: prev.primaryImageUrl || data.asset.url,
          };
        });
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'লিংক যোগ ব্যর্থ।');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteAsset = async (id: number) => {
    setErr('');
    try {
      const res = await optionalAuthFetch(`/api/platform/media/${id}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'ডিলিট ব্যর্থ');
      setAssets((prev) => prev.filter((a) => a.id !== id));
      setMsg('মিডিয়া ফাইল মুছে ফেলা হয়েছে।');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'ডিলিট ব্যর্থ');
    }
  };

  const handleSaveProduct = async () => {
    if (!editing) return;
    setBusy(true);
    setErr('');
    setMsg('');
    try {
      const res = await optionalAuthFetch(`/api/platform/inventory/${editing.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: editing.name,
          sku: editing.sku,
          category: editing.category,
          purchasePrice: editing.purchasePrice,
          price: editing.price,
          oldPrice: editing.oldPrice,
          dealerPrice: editing.dealerPrice,
          stock: editing.stock,
          supplier: editing.supplier,
          batchNumber: editing.batchNumber,
          expiryDate: editing.expiryDate,
          publishStatus: editing.publishStatus,
          visibilityScope: editing.visibilityScope,
          isNewPriority: editing.isNewPriority,
          videoUrl: editing.videoUrl,
          imageUrls: editing.imageUrls,
          primaryImageUrl: editing.primaryImageUrl || editing.imageUrls[0] || '',
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'সেভ ব্যর্থ');
      setProducts((prev) => prev.map((p) => (p.id === editing.id ? data.product : p)));
      setMsg(`“${data.product.name}” সফলভাবে আপডেট হয়েছে।`);
      setEditing(null);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'সেভ ব্যর্থ');
    } finally {
      setBusy(false);
    }
  };

  const moveImage = (idx: number, dir: -1 | 1) => {
    if (!editing) return;
    const arr = [...(editing.imageUrls || [])];
    const target = idx + dir;
    if (target < 0 || target >= arr.length) return;
    [arr[idx], arr[target]] = [arr[target], arr[idx]];
    setEditing({ ...editing, imageUrls: arr });
  };

  return (
    <div className="space-y-5">
      {msg && <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-xs font-semibold text-emerald-900">{msg}</div>}
      {err && <div className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-2.5 text-xs font-semibold text-rose-900">{err}</div>}

      {mode === 'media' && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900">মিডিয়া লাইব্রেরি ও নিরাপদ ইমেজ আপলোড</h2>
                <p className="text-xs text-slate-500">JPG, PNG, WebP, GIF (সর্বোচ্চ ৫ MB) · ম্যাজিক-বাইট যাচাইসহ সার্ভার স্টোরেজ</p>
              </div>
              <select
                value={uploadCat}
                onChange={(e) => setUploadCat(e.target.value)}
                className="rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold bg-white"
              >
                {MEDIA_CATEGORIES.filter(([k]) => k !== 'all').map(([k, label]) => (
                  <option key={k} value={k}>{label}</option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <label className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 hover:bg-slate-100 px-4 py-6 cursor-pointer transition-colors text-center">
                <Upload className="w-6 h-6 text-[#8E1B31] mb-2" />
                <span className="text-sm font-bold text-slate-800">কম্পিউটার থেকে ছবি আপলোড করুন</span>
                <span className="text-xs text-slate-500 mt-0.5">ক্লিক করে ফাইল নির্বাচন করুন (Max 5MB)</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  className="hidden"
                  onChange={(e) => handleFileUpload(e.target.files?.[0] || null, false)}
                />
              </label>

              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-2.5">
                <div className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                  <Link2 className="w-3.5 h-3.5" /> সরাসরি ইমেজ URL যুক্ত করুন
                </div>
                <input
                  type="url"
                  value={externalUrl}
                  onChange={(e) => setExternalUrl(e.target.value)}
                  placeholder="https://example.com/product.jpg"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                />
                <input
                  type="text"
                  value={altText}
                  onChange={(e) => setAltText(e.target.value)}
                  placeholder="ছবির বিবরণ (Alt Text)"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                />
                <button
                  type="button"
                  disabled={busy || !externalUrl.trim()}
                  onClick={() => handleAddExternalUrl(false)}
                  className="w-full py-2 rounded-xl bg-slate-900 hover:bg-[#8E1B31] text-white text-xs font-bold disabled:opacity-50"
                >
                  লাইব্রেরিতে URL যোগ করুন
                </button>
              </div>
            </div>
          </div>

          <div className="flex gap-1.5 overflow-x-auto pb-1">
            {MEDIA_CATEGORIES.map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setMediaCat(k)}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap ${
                  mediaCat === k ? 'bg-[#8E1B31] text-white' : 'bg-white border border-slate-200 text-slate-700'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 gap-4">
            {assets.length === 0 ? (
              <div className="col-span-full bg-white rounded-2xl border border-slate-200 p-10 text-center text-xs text-slate-500">
                এই ক্যাটাগরিতে এখনো কোনো মিডিয়া ফাইল নেই।
              </div>
            ) : (
              assets.map((a) => (
                <div key={a.id} className="bg-white rounded-2xl border border-slate-200 overflow-hidden flex flex-col">
                  <div className="aspect-square bg-slate-100 overflow-hidden relative">
                    <img src={a.thumbnailUrl || a.url} alt={a.altText || a.originalName} className="w-full h-full object-cover" />
                    <span className="absolute top-2 left-2 bg-slate-900/75 text-white text-[10px] font-semibold px-2 py-0.5 rounded-md">
                      {a.category}
                    </span>
                  </div>
                  <div className="p-2.5 flex-1 flex flex-col justify-between gap-2">
                    <p className="text-[11px] font-semibold text-slate-800 truncate">{a.altText || a.originalName}</p>
                    <div className="flex items-center justify-between text-[10px] text-slate-500">
                      <span>{a.sourceType === 'upload' ? `${Math.round(a.sizeBytes / 1024)} KB` : 'URL'}</span>
                      <button
                        type="button"
                        onClick={() => handleDeleteAsset(a.id)}
                        className="text-rose-600 hover:text-rose-800 p-1"
                        title="Delete"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {mode === 'inventory' && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && loadData()}
                placeholder="SKU, পণ্যের নাম, সাপ্লায়ার বা ব্যাচ নম্বর খুঁজুন..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 py-2 text-xs"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold"
            >
              <option value="all">সব স্ট্যাটাস</option>
              {PUBLISH_STATUSES.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
            <button
              type="button"
              onClick={loadData}
              className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold"
            >
              ফিল্টার
            </button>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="p-3">পণ্য ও ছবি</th>
                  <th className="p-3">SKU / ব্যাচ</th>
                  <th className="p-3">ক্রয়মূল্য (অভ্যন্তরীণ)</th>
                  <th className="p-3">খুচরা / ডিলার</th>
                  <th className="p-3">স্টক</th>
                  <th className="p-3">স্ট্যাটাস</th>
                  <th className="p-3 text-right">সম্পাদনা</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {products.slice(0, 80).map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50">
                    <td className="p-3">
                      <div className="flex items-center gap-2.5">
                        {p.primaryImageUrl || p.imageUrls?.[0] ? (
                          <img src={p.primaryImageUrl || p.imageUrls[0]} alt={p.name} className="w-10 h-10 rounded-lg object-cover border border-slate-200" />
                        ) : (
                          <div className="w-10 h-10 rounded-lg bg-slate-100 flex items-center justify-center text-slate-400">
                            <Package className="w-4 h-4" />
                          </div>
                        )}
                        <div>
                          <div className="font-bold text-slate-900 line-clamp-1">{p.name}</div>
                          <div className="text-[11px] text-slate-500">{p.category} · {(p.imageUrls || []).length} ছবি</div>
                        </div>
                      </div>
                    </td>
                    <td className="p-3 font-mono text-[11px]">
                      <div>{p.sku || `SKU-${p.id}`}</div>
                      <div className="text-slate-400">{p.batchNumber || '—'}</div>
                    </td>
                    <td className="p-3 font-mono text-rose-700 font-semibold">৳{p.purchasePrice}</td>
                    <td className="p-3 font-mono">
                      <span className="font-bold text-slate-900">৳{p.price}</span>
                      <span className="text-slate-400"> / ৳{p.dealerPrice || 0}</span>
                    </td>
                    <td className="p-3 font-mono">{p.stock}</td>
                    <td className="p-3">
                      <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                        p.publishStatus === 'published' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                      }`}>
                        {p.publishStatus}
                      </span>
                    </td>
                    <td className="p-3 text-right">
                      <button
                        type="button"
                        onClick={() => setEditing({ ...p, imageUrls: [...(p.imageUrls || [])] })}
                        className="px-3 py-1.5 rounded-lg bg-[#8E1B31] text-white text-[11px] font-bold"
                      >
                        এডিট ও মিডিয়া
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Full Inventory + 4–10 Image Manager Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl w-full max-w-4xl max-h-[92vh] overflow-y-auto p-6 space-y-5 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-lg font-bold text-slate-900">{editing.name}</h3>
                <p className="text-xs text-slate-500">কেন্দ্রীয় ইনভেন্টরি ও ছবি গ্যালারি (ক্রয়মূল্য ও সাপ্লায়ার কাস্টমার API থেকে লুকানো থাকে)</p>
              </div>
              <button type="button" onClick={() => setEditing(null)} className="p-2 rounded-xl hover:bg-slate-100">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <label className="space-y-1 col-span-2">
                <span className="font-semibold text-slate-600">পণ্যের নাম</span>
                <input value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2" />
              </label>
              <label className="space-y-1">
                <span className="font-semibold text-slate-600">SKU</span>
                <input value={editing.sku} onChange={(e) => setEditing({ ...editing, sku: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono" />
              </label>
              <label className="space-y-1">
                <span className="font-semibold text-slate-600">স্টক</span>
                <input type="number" value={editing.stock} onChange={(e) => setEditing({ ...editing, stock: Number(e.target.value) })} className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono" />
              </label>
              <label className="space-y-1">
                <span className="font-semibold text-rose-700">ক্রয়মূল্য (গোপনীয়)</span>
                <input type="number" value={editing.purchasePrice} onChange={(e) => setEditing({ ...editing, purchasePrice: Number(e.target.value) })} className="w-full rounded-xl border border-rose-300 bg-rose-50/40 px-3 py-2 font-mono" />
              </label>
              <label className="space-y-1">
                <span className="font-semibold text-slate-600">MRP / পূর্বের মূল্য</span>
                <input type="number" value={editing.oldPrice} onChange={(e) => setEditing({ ...editing, oldPrice: Number(e.target.value) })} className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono" />
              </label>
              <label className="space-y-1">
                <span className="font-semibold text-slate-600">ডিসকাউন্ট বিক্রয় মূল্য</span>
                <input type="number" value={editing.price} onChange={(e) => setEditing({ ...editing, price: Number(e.target.value) })} className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono" />
              </label>
              <label className="space-y-1">
                <span className="font-semibold text-slate-600">ডিলার মূল্য</span>
                <input type="number" value={editing.dealerPrice} onChange={(e) => setEditing({ ...editing, dealerPrice: Number(e.target.value) })} className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono" />
              </label>
              <label className="space-y-1">
                <span className="font-semibold text-slate-600">পাবলিশ স্ট্যাটাস</span>
                <select value={editing.publishStatus} onChange={(e) => setEditing({ ...editing, publishStatus: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2 bg-white">
                  {PUBLISH_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </label>
              <label className="space-y-1">
                <span className="font-semibold text-rose-700">সাপ্লায়ার (গোপনীয়)</span>
                <input value={editing.supplier} onChange={(e) => setEditing({ ...editing, supplier: e.target.value })} className="w-full rounded-xl border border-rose-300 bg-rose-50/40 px-3 py-2" />
              </label>
              <label className="space-y-1">
                <span className="font-semibold text-rose-700">ব্যাচ নম্বর (গোপনীয়)</span>
                <input value={editing.batchNumber} onChange={(e) => setEditing({ ...editing, batchNumber: e.target.value })} className="w-full rounded-xl border border-rose-300 bg-rose-50/40 px-3 py-2 font-mono" />
              </label>
              <label className="space-y-1">
                <span className="font-semibold text-slate-600">মেয়াদোত্তীর্ণ</span>
                <input value={editing.expiryDate} onChange={(e) => setEditing({ ...editing, expiryDate: e.target.value })} placeholder="YYYY-MM" className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono" />
              </label>
              <label className="space-y-1">
                <span className="font-semibold text-slate-600">দৃশ্যমানতা</span>
                <select value={editing.visibilityScope} onChange={(e) => setEditing({ ...editing, visibilityScope: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2 bg-white">
                  <option value="public">Public (সবার জন্য)</option>
                  <option value="dealers">Dealers Only</option>
                  <option value="internal">Internal Only</option>
                </select>
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-4 text-xs">
              <label className="flex items-center gap-2 font-semibold text-slate-800">
                <input type="checkbox" checked={editing.isNewPriority} onChange={(e) => setEditing({ ...editing, isNewPriority: e.target.checked })} />
                নতুন পণ্য অগ্রাধিকার (স্লাইডারে আগে দেখাবে)
              </label>
              <div className="flex-1 min-w-[240px] flex items-center gap-2">
                <Video className="w-4 h-4 text-slate-500 shrink-0" />
                <input
                  value={editing.videoUrl}
                  onChange={(e) => setEditing({ ...editing, videoUrl: e.target.value })}
                  placeholder="ডেমো ভিডিও লিংক (https://...)"
                  className="w-full rounded-xl border border-slate-300 px-3 py-1.5"
                />
              </div>
            </div>

            {/* Product Gallery: Up to 10 images */}
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-xs font-bold text-slate-900">
                  পণ্যের ছবি গ্যালারি ({(editing.imageUrls || []).length}/10 — ৪ থেকে ১০টি ছবি সুপারিশকৃত)
                </h4>
                <div className="flex flex-wrap gap-2">
                  <label className="px-3 py-1.5 rounded-lg bg-[#8E1B31] text-white text-[11px] font-bold cursor-pointer flex items-center gap-1">
                    <Upload className="w-3.5 h-3.5" /> পিসি থেকে আপলোড
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/gif"
                      className="hidden"
                      onChange={(e) => handleFileUpload(e.target.files?.[0] || null, true)}
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowPicker((v) => !v)}
                    className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-[11px] font-bold flex items-center gap-1"
                  >
                    <ImageIcon className="w-3.5 h-3.5" /> লাইব্রেরি থেকে বাছুন
                  </button>
                </div>
              </div>

              <div className="flex gap-2">
                <input
                  value={externalUrl}
                  onChange={(e) => setExternalUrl(e.target.value)}
                  placeholder="সরাসরি ছবির URL (https://...) পেস্ট করুন"
                  className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs"
                />
                <button
                  type="button"
                  disabled={busy || !externalUrl.trim()}
                  onClick={() => handleAddExternalUrl(true)}
                  className="px-4 py-1.5 rounded-xl bg-teal-700 text-white text-xs font-bold disabled:opacity-50"
                >
                  যোগ করুন
                </button>
              </div>

              {showPicker && (
                <div className="grid grid-cols-4 sm:grid-cols-6 gap-2 p-2 rounded-xl bg-white border border-slate-200 max-h-40 overflow-y-auto">
                  {assets.map((a) => (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => {
                        if ((editing.imageUrls || []).includes(a.url)) return;
                        setEditing({
                          ...editing,
                          imageUrls: [...(editing.imageUrls || []), a.url].slice(0, 10),
                          primaryImageUrl: editing.primaryImageUrl || a.url,
                        });
                      }}
                      className="aspect-square rounded-lg overflow-hidden border border-slate-200 hover:border-[#8E1B31]"
                    >
                      <img src={a.thumbnailUrl || a.url} alt={a.altText} className="w-full h-full object-cover" />
                    </button>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                {(editing.imageUrls || []).map((url, idx) => {
                  const isCover = (editing.primaryImageUrl || editing.imageUrls[0]) === url;
                  return (
                    <div key={`${url}-${idx}`} className={`rounded-xl border-2 overflow-hidden bg-white ${isCover ? 'border-[#8E1B31]' : 'border-slate-200'}`}>
                      <div className="aspect-square bg-slate-100 relative cursor-pointer" onClick={() => setCropPreview(url)}>
                        <img src={url} alt={`Product ${idx + 1}`} className="w-full h-full object-cover" />
                        {isCover && (
                          <span className="absolute top-1 left-1 bg-[#8E1B31] text-white text-[9px] font-bold px-1.5 py-0.5 rounded flex items-center gap-0.5">
                            <Star className="w-2.5 h-2.5" /> কভার
                          </span>
                        )}
                      </div>
                      <div className="flex items-center justify-between p-1.5 gap-1">
                        <button type="button" onClick={() => moveImage(idx, -1)} className="p-1 rounded hover:bg-slate-100" title="Move left"><ArrowLeft className="w-3 h-3" /></button>
                        <button type="button" onClick={() => setEditing({ ...editing, primaryImageUrl: url })} className="p-1 rounded hover:bg-amber-50 text-amber-700" title="Set cover"><Check className="w-3 h-3" /></button>
                        <button type="button" onClick={() => moveImage(idx, 1)} className="p-1 rounded hover:bg-slate-100" title="Move right"><ArrowRight className="w-3 h-3" /></button>
                        <button
                          type="button"
                          onClick={() => {
                            const next = editing.imageUrls.filter((_, i) => i !== idx);
                            setEditing({
                              ...editing,
                              imageUrls: next,
                              primaryImageUrl: isCover ? next[0] || '' : editing.primaryImageUrl,
                            });
                          }}
                          className="p-1 rounded hover:bg-rose-50 text-rose-600"
                          title="Remove"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button type="button" onClick={() => setEditing(null)} className="px-4 py-2 rounded-xl bg-slate-100 text-slate-800 text-xs font-bold">বাতিল</button>
              <button type="button" disabled={busy} onClick={handleSaveProduct} className="px-5 py-2 rounded-xl bg-[#8E1B31] text-white text-xs font-bold disabled:opacity-50">
                {busy ? 'সেভ হচ্ছে...' : 'পণ্য ও মিডিয়া সেভ করুন'}
              </button>
            </div>
          </div>
        </div>
      )}

      {cropPreview && (
        <div className="fixed inset-0 z-[60] bg-slate-950/80 flex items-center justify-center p-4" onClick={() => setCropPreview('')}>
          <div className="bg-white rounded-2xl p-4 max-w-md w-full space-y-3" onClick={(e) => e.stopPropagation()}>
            <div className="text-xs font-bold text-slate-800">প্রিভিউ ও ক্রপ ফ্রেম (1:1 / 4:3)</div>
            <div className="aspect-square rounded-xl overflow-hidden bg-slate-100 border border-slate-200">
              <img src={cropPreview} alt="Preview" className="w-full h-full object-cover" />
            </div>
            <button type="button" onClick={() => setCropPreview('')} className="w-full py-2 rounded-xl bg-slate-900 text-white text-xs font-bold">বন্ধ করুন</button>
          </div>
        </div>
      )}
    </div>
  );
}
