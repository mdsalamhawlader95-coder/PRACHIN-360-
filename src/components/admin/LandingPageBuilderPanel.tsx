import React, { useEffect, useState } from 'react';
import { Copy, ExternalLink, FileCode, Plus, Save, Sparkles, Trash2, X } from 'lucide-react';
import { optionalAuthFetch } from '../../lib/firebase.ts';
import type { InventoryProductDTO } from './adminTypes.ts';

interface LandingPageDTO {
  id: number;
  slug: string;
  title: string;
  subtitle: string;
  bannerImageUrl: string;
  themeTone: string;
  productIds: number[];
  commissionPercent: number; // 10 to 70
  whatsappNumber: string;
  hotline: string;
  youtubeUrl: string;
  extraImages: string[];
  publishedToWeb: boolean;
  publishedToApp: boolean;
  publishedToSlider: boolean;
  speakerEnabled: boolean;
  faqs: Array<{ q: string; a: string }>;
}

export function LandingPageBuilderPanel() {
  const [pages, setPages] = useState<LandingPageDTO[]>([]);
  const [products, setProducts] = useState<InventoryProductDTO[]>([]);
  const [editing, setEditing] = useState<Partial<LandingPageDTO> | null>(null);
  const [copiedSlug, setCopiedSlug] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const loadData = async () => {
    try {
      const [pRes, prodRes] = await Promise.all([
        optionalAuthFetch('/api/platform/landing-pages'),
        optionalAuthFetch('/api/platform/inventory'),
      ]);
      const pData = await pRes.json();
      const prodData = await prodRes.json();
      if (pRes.ok) setPages(pData.landingPages || []);
      if (prodRes.ok) setProducts(prodData.products || []);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleNew = () => {
    setEditing({
      title: 'নতুন প্রফেশনাল ল্যান্ডিং পেজ',
      subtitle: 'সেরা মানসম্মত পণ্য ও ক্যাশ অন ডেলিভারি',
      themeTone: 'clean',
      commissionPercent: 15,
      productIds: products.slice(0, 3).map((p) => p.id),
      whatsappNumber: '8801758401861',
      hotline: '01719397864',
      publishedToWeb: true,
      publishedToApp: true,
      publishedToSlider: false,
      speakerEnabled: true,
      faqs: [
        { q: 'ডেলিভারি পেতে কতদিন সময় লাগে?', a: 'ঢাকার ভেতরে ২৪ ঘণ্টা এবং বাইরে ৪৮–৭২ ঘণ্টার মধ্যে হোম ডেলিভারি দেওয়া হয়।' },
        { q: 'পেমেন্ট পদ্ধতি কী কী?', a: 'ক্যাশ অন ডেলিভারি, বিকাশ, নগদ ও রকেট পেমেন্ট উপলব্ধ।' },
      ],
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setBusy(true);
    setErr('');
    setMsg('');
    try {
      const res = await optionalAuthFetch('/api/platform/landing-pages', {
        method: 'POST',
        body: JSON.stringify(editing),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'সেভ ব্যর্থ');
      setMsg(`ল্যান্ডিং পেজ সফলভাবে সেভ ও পাবলিশ হয়েছে: ${data.landingPage.slug}`);
      setEditing(null);
      await loadData();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'সেভ ব্যর্থ');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (id: number) => {
    if (!window.confirm('এই ল্যান্ডিং পেজটি মুছে ফেলতে চান?')) return;
    const res = await optionalAuthFetch(`/api/platform/landing-pages/${id}`, { method: 'DELETE' });
    if (res.ok) {
      setPages((p) => p.filter((x) => x.id !== id));
      setMsg('ল্যান্ডিং পেজ মুছে ফেলা হয়েছে।');
    }
  };

  const copyShareLink = (slug: string) => {
    const url = `${window.location.origin}/?landing=${slug}`;
    navigator.clipboard?.writeText(url);
    setCopiedSlug(slug);
    setTimeout(() => setCopiedSlug(''), 2000);
  };

  return (
    <div className="space-y-5">
      {msg && <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-xs font-semibold text-emerald-900">{msg}</div>}
      {err && <div className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-2.5 text-xs font-semibold text-rose-900">{err}</div>}

      <div className="bg-white rounded-3xl border border-slate-200 p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <FileCode className="w-6 h-6 text-[#8E1B31]" /> প্রোডাক্ট ল্যান্ডিং পেজ ও কমিশন সিস্টেম
          </h2>
          <p className="text-xs text-slate-600 mt-1">
            মাল্টিভেন্ডর ও উদ্যোক্তাদের জন্য ১–৭টি পণ্যের ল্যান্ডিং পেজ তৈরি, ১০% থেকে ৭০% কমিশন নির্ধারণ এবং এক ক্লিকে পাবলিশ।
          </p>
        </div>
        <button
          type="button"
          onClick={handleNew}
          className="px-5 py-2.5 rounded-xl bg-[#8E1B31] text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap"
        >
          <Plus className="w-4 h-4" /> নতুন ল্যান্ডিং পেজ তৈরি করুন
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {pages.map((p) => (
          <div key={p.id} className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 flex flex-col justify-between">
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-900 text-[10px] font-bold font-mono">
                  কমিশন: {p.commissionPercent}%
                </span>
                <span className="text-[10px] font-mono text-slate-400">/{p.slug}</span>
              </div>
              <h3 className="text-sm font-bold text-slate-900 line-clamp-1">{p.title}</h3>
              <p className="text-xs text-slate-500 line-clamp-2">{p.subtitle}</p>
            </div>
            <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs">
              <button
                type="button"
                onClick={() => copyShareLink(p.slug)}
                className="inline-flex items-center gap-1 text-[#0F766E] font-bold hover:underline"
              >
                <Copy className="w-3.5 h-3.5" /> {copiedSlug === p.slug ? 'কপি হয়েছে!' : 'লিংক কপি'}
              </button>
              <div className="flex items-center gap-2">
                <a
                  href={`/?landing=${p.slug}`}
                  target="_blank"
                  rel="noreferrer"
                  className="p-1.5 rounded-lg bg-slate-100 text-slate-700"
                  title="Preview"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
                <button
                  type="button"
                  onClick={() => setEditing(p)}
                  className="px-3 py-1.5 rounded-lg bg-slate-900 text-white font-bold text-[11px]"
                >
                  এডিট
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(p.id)}
                  className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50"
                  title="Delete"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>

      {editing && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4 overflow-y-auto">
          <form onSubmit={handleSave} className="bg-white rounded-3xl max-w-3xl w-full max-h-[92vh] overflow-y-auto p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b pb-3">
              <h3 className="text-base font-bold text-slate-900">প্রোডাক্ট ল্যান্ডিং পেজ ফর্ম ও কমিশন ম্যানেজার</h3>
              <button type="button" onClick={() => setEditing(null)} className="p-2 rounded-xl hover:bg-slate-100"><X className="w-5 h-5" /></button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <label className="space-y-1 sm:col-span-2">
                <span className="font-semibold text-slate-700">পেজের শিরোনাম (Title) *</span>
                <input
                  value={editing.title || ''}
                  onChange={(e) => setEditing({ ...editing, title: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold"
                  required
                />
              </label>
              <label className="space-y-1 sm:col-span-2">
                <span className="font-semibold text-slate-700">সাবটাইটেল / অফার নোট</span>
                <input
                  value={editing.subtitle || ''}
                  onChange={(e) => setEditing({ ...editing, subtitle: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
              </label>
              <label className="space-y-1">
                <span className="font-semibold text-slate-700">ইউআরএল স্লাগ (Slug)</span>
                <input
                  value={editing.slug || ''}
                  onChange={(e) => setEditing({ ...editing, slug: e.target.value })}
                  placeholder="e.g. prachin-honey-offer"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="font-semibold text-slate-700">কমিশন হার (১০% থেকে ৭০%) *</span>
                <input
                  type="number"
                  min={10}
                  max={70}
                  value={editing.commissionPercent ?? 15}
                  onChange={(e) => setEditing({ ...editing, commissionPercent: Number(e.target.value) })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-mono font-bold text-[#8E1B31]"
                  required
                />
              </label>
              <label className="space-y-1">
                <span className="font-semibold text-slate-700">ব্যানার ইমেজ URL</span>
                <input
                  value={editing.bannerImageUrl || ''}
                  onChange={(e) => setEditing({ ...editing, bannerImageUrl: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
              </label>
              <label className="space-y-1">
                <span className="font-semibold text-slate-700">YouTube ভিডিও টিউটোরিয়াল URL</span>
                <input
                  value={editing.youtubeUrl || ''}
                  onChange={(e) => setEditing({ ...editing, youtubeUrl: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="font-semibold text-slate-700">হোয়াটসঅ্যাপ নম্বর</span>
                <input
                  value={editing.whatsappNumber || ''}
                  onChange={(e) => setEditing({ ...editing, whatsappNumber: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="font-semibold text-slate-700">হটলাইন নম্বর</span>
                <input
                  value={editing.hotline || ''}
                  onChange={(e) => setEditing({ ...editing, hotline: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-mono"
                />
              </label>
            </div>

            {/* Product selection (1 to 7 products) */}
            <div className="space-y-2">
              <span className="text-xs font-bold text-slate-800">পণ্য নির্বাচন করুন (সর্বোচ্চ ৭টি পণ্য বা সার্ভিস কার্ড):</span>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 max-h-40 overflow-y-auto p-2 bg-slate-50 border rounded-xl">
                {products.map((p) => {
                  const sel = (editing.productIds || []).includes(p.id);
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        const current = editing.productIds || [];
                        const next = sel ? current.filter((id) => id !== p.id) : [...current, p.id].slice(0, 7);
                        setEditing({ ...editing, productIds: next });
                      }}
                      className={`p-2 rounded-xl text-left border text-xs truncate ${sel ? 'bg-[#8E1B31] text-white border-[#8E1B31]' : 'bg-white text-slate-800 border-slate-200'}`}
                    >
                      <div className="font-bold truncate">{p.name}</div>
                      <div className="text-[10px] opacity-80">৳{p.price}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4 text-xs font-semibold pt-2 border-t">
              <label className="flex items-center gap-1.5"><input type="checkbox" checked={editing.publishedToWeb ?? true} onChange={(e) => setEditing({ ...editing, publishedToWeb: e.target.checked })} /> Customer Website-এ দেখান</label>
              <label className="flex items-center gap-1.5"><input type="checkbox" checked={editing.publishedToApp ?? true} onChange={(e) => setEditing({ ...editing, publishedToApp: e.target.checked })} /> Android App-এ দেখান</label>
              <label className="flex items-center gap-1.5"><input type="checkbox" checked={editing.publishedToSlider ?? false} onChange={(e) => setEditing({ ...editing, publishedToSlider: e.target.checked })} /> Homepage Slider-এ দেখান</label>
              <label className="flex items-center gap-1.5"><input type="checkbox" checked={editing.speakerEnabled ?? true} onChange={(e) => setEditing({ ...editing, speakerEnabled: e.target.checked })} /> Speaker / Text-to-Speech চালু রাখুন</label>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t">
              <button type="button" onClick={() => setEditing(null)} className="px-4 py-2 rounded-xl bg-slate-100 text-xs font-bold">বাতিল</button>
              <button type="submit" disabled={busy} className="px-6 py-2 rounded-xl bg-[#8E1B31] text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-50">
                <Save className="w-4 h-4" /> {busy ? 'পাবলিশ হচ্ছে...' : 'প্রিভিউ ও পাবলিশ করুন'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
