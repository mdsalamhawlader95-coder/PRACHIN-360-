import React, { useState } from 'react';
import { MessageCircle, Plus, Store, X, ZoomIn } from 'lucide-react';
import type { ProductDTO, VendorDTO } from '../data/services.ts';
import { ProductVisual } from './ProductVisual.tsx';
import { ProductDetailModal } from './ProductDetailModal.tsx';
import { optionalAuthFetch } from '../lib/firebase.ts';

interface MarketplaceViewProps {
  products: ProductDTO[];
  vendors: VendorDTO[];
  setVendors: React.Dispatch<React.SetStateAction<VendorDTO[]>>;
  guestId: string;
  onOrderProduct: (product: ProductDTO) => void;
  onMessageVendor: (vendorName: string) => void;
  onLiveChat?: (message: string) => void;
  initialFocus?: 'products' | 'vendors';
}

export function MarketplaceView({
  products,
  vendors,
  setVendors,
  guestId,
  onOrderProduct,
  onMessageVendor,
  onLiveChat,
  initialFocus = 'products',
}: MarketplaceViewProps) {
  const [tab, setTab] = useState<'products' | 'vendors'>(initialFocus);
  const [categoryFilter, setCategoryFilter] = useState('সব');
  const [detailProduct, setDetailProduct] = useState<ProductDTO | null>(null);
  const [showCreateVendor, setShowCreateVendor] = useState(false);
  const [shopNameBn, setShopNameBn] = useState('');
  const [shopNameEn, setShopNameEn] = useState('');
  const [category, setCategory] = useState('ফার্মেসি ও ওষুধ');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');

  const categories = ['সব', ...Array.from(new Set(products.map((p) => p.category)))];
  const filteredProducts =
    categoryFilter === 'সব' ? products : products.filter((p) => p.category === categoryFilter);

  const handleCreateVendor = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    if (!shopNameBn.trim() || !phone.trim() || !address.trim()) {
      setErr('দোকানের নাম, মোবাইল নম্বর এবং ঠিকানা দিন।');
      return;
    }
    setSaving(true);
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
          address: address.trim(),
          description: description.trim(),
          accentHex: '#0f766e',
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setErr(data.error || 'ভেন্ডর তৈরি করা যায়নি।');
      } else if (data.vendor) {
        setVendors((prev) => [data.vendor, ...prev]);
        setShowCreateVendor(false);
        setShopNameBn('');
        setShopNameEn('');
        setPhone('');
        setAddress('');
        setDescription('');
        setTab('vendors');
      }
    } catch {
      setErr('সার্ভারের সাথে সংযোগ ব্যর্থ হয়েছে।');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">প্রাচীন সুপার শপ ও মাল্টিভেন্ডর</h2>
          <p className="text-sm text-slate-500 mt-1">
            {products.length} টি পণ্য · {vendors.length} টি নিবন্ধিত ভেন্ডর শপ
          </p>
        </div>
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl">
            <button
              type="button"
              onClick={() => setTab('products')}
              className={`px-4 py-1.5 rounded-lg text-sm font-semibold transition-colors whitespace-nowrap ${
                tab === 'products' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              পণ্য তালিকা
            </button>
            <button
              type="button"
              onClick={() => setTab('vendors')}
              className={`px-4 py-1.5 rounded-lg text-sm font-semibold transition-colors whitespace-nowrap ${
                tab === 'vendors' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              ভেন্ডর শপ
            </button>
          </div>
          <button
            type="button"
            onClick={() => setShowCreateVendor(true)}
            className="px-4 py-2 rounded-xl bg-[#8E1B31] hover:bg-[#6C1223] text-white text-sm font-semibold flex items-center gap-1.5 whitespace-nowrap transition-colors"
          >
            <Plus className="w-4 h-4" /> নতুন শপ খুলুন
          </button>
        </div>
      </div>

      {tab === 'products' ? (
        <div className="space-y-5">
          <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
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

          <div className="product-grid">
            {filteredProducts.map((p) => {
              const firstImg = p.imageUrls?.find((u) => typeof u === 'string' && u.trim().length > 0);
              return (
                <article
                  key={p.id}
                  className="product-card bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs"
                >
                  <div className="p-2.5 sm:p-3 pb-0">
                    <button
                      type="button"
                      onClick={() => setDetailProduct(p)}
                      className="product-image relative w-full rounded-xl bg-slate-50 border border-slate-100 group text-left"
                      aria-label={`${p.name} বিস্তারিত দেখুন`}
                    >
                      {firstImg ? (
                        <img src={firstImg} alt={p.name} referrerPolicy="no-referrer" />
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
                        <span className="absolute top-2 left-2 bg-[#8E1B31] text-white text-[10px] font-bold px-2 py-0.5 rounded-md">
                          {p.discountPercent}% ছাড়
                        </span>
                      )}
                      <span className="absolute bottom-2 right-2 p-1.5 rounded-lg bg-white/90 text-slate-700 border border-slate-200 shadow-xs opacity-90 group-hover:opacity-100 transition-opacity">
                        <ZoomIn className="w-3.5 h-3.5" />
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
                    <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                      <div className="flex items-baseline gap-1.5 min-w-0">
                        <span className="text-base sm:text-lg font-bold font-mono tabular-nums text-[#8E1B31]">
                          ৳{p.price.toLocaleString('en-US')}
                        </span>
                        {p.oldPrice > p.price && (
                          <span className="text-[11px] font-mono tabular-nums text-slate-400 line-through">
                            ৳{p.oldPrice.toLocaleString('en-US')}
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => onOrderProduct(p)}
                        className="px-3 sm:px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-[#8E1B31] text-white text-xs font-semibold whitespace-nowrap transition-colors shrink-0"
                      >
                        অর্ডার
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {vendors.map((v) => (
            <div
              key={v.id}
              className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col justify-between"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div
                    className="w-11 h-11 rounded-xl text-white flex items-center justify-center shrink-0"
                    style={{ backgroundColor: v.accentHex || '#0f766e' }}
                  >
                    <Store className="w-5 h-5" />
                  </div>
                  <span className="text-xs text-slate-500 font-medium">
                    {v.verified ? 'যাচাইকৃত শপ' : 'নতুন শপ'}
                  </span>
                </div>
                <h3 className="text-base font-bold text-slate-900 mt-4">{v.shopNameBn}</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {v.category} · {v.address}
                </p>
                {v.description && (
                  <p className="text-sm text-slate-600 mt-3 line-clamp-2">{v.description}</p>
                )}
              </div>
              <div className="mt-5 pt-4 border-t border-slate-100 flex items-center justify-between gap-2">
                <span className="text-xs font-mono tabular-nums text-slate-600">{v.phone}</span>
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

      {/* Create Vendor Store Modal */}
      {showCreateVendor && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/55 flex items-center justify-center p-4"
          onClick={() => setShowCreateVendor(false)}
        >
          <form
            onSubmit={handleCreateVendor}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white rounded-2xl p-6 space-y-3.5 shadow-2xl"
          >
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h3 className="text-lg font-bold text-slate-900">নতুন মাল্টিভেন্ডর শপ খুলুন</h3>
              <button type="button" onClick={() => setShowCreateVendor(false)} className="p-1 text-slate-500">
                <X className="w-5 h-5" />
              </button>
            </div>
            <input
              required
              type="text"
              value={shopNameBn}
              onChange={(e) => setShopNameBn(e.target.value)}
              placeholder="দোকানের নাম (বাংলায়) *"
              className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm"
            />
            <input
              type="text"
              value={shopNameEn}
              onChange={(e) => setShopNameEn(e.target.value)}
              placeholder="Shop Name (English)"
              className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm"
            />
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm bg-white"
            >
              <option>ফার্মেসি ও ওষুধ</option>
              <option>ফুড সাপ্লিমেন্ট ও স্বাস্থ্য</option>
              <option>কসমেটিকস ও স্কিনকেয়ার</option>
              <option>অর্গানিক ফুড ও কৃষি</option>
              <option>গ্রোসারি ও সুপার শপ</option>
              <option>ইলেকট্রনিক্স হাব</option>
              <option>ফ্যাশন বুটিক</option>
              <option>ফুড ও রেস্টুরেন্ট</option>
            </select>
            <input
              required
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="মোবাইল নম্বর *"
              className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm"
            />
            <input
              required
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="এলাকা ও জেলা *"
              className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm"
            />
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="দোকান সম্পর্কে সংক্ষিপ্ত বিবরণ"
              className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm"
            />
            {err && <p className="text-sm text-red-700 bg-red-50 px-3 py-2 rounded-lg">{err}</p>}
            <button
              type="submit"
              disabled={saving}
              className="w-full py-3 rounded-xl bg-[#8E1B31] hover:bg-[#6C1223] disabled:opacity-60 text-white font-semibold text-sm"
            >
              {saving ? 'তৈরি হচ্ছে...' : 'শপ চালু করুন (স্বয়ংক্রিয় চ্যাটসহ)'}
            </button>
          </form>
        </div>
      )}

      {detailProduct && (
        <ProductDetailModal
          product={detailProduct}
          onClose={() => setDetailProduct(null)}
          onOrderProduct={onOrderProduct}
          onLiveChat={(msg) => {
            if (onLiveChat) onLiveChat(msg);
            else onMessageVendor(detailProduct.vendorName || detailProduct.name);
          }}
        />
      )}
    </div>
  );
}
