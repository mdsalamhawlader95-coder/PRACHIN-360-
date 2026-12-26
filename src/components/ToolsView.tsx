import React, { useMemo, useState } from 'react';
import {
  Bot,
  Check,
  Copy,
  Download,
  FileCode,
  Pill,
  Plus,
  Send,
  Shield,
  Sparkles,
  Truck,
} from 'lucide-react';
import type {
  AiAgentConfigDTO,
  AppSettingsDTO,
  CustomServiceDTO,
  OrderDTO,
  ProductDTO,
} from '../data/services.ts';
import { SERVICE_CATEGORIES } from '../data/services.ts';
import { optionalAuthFetch } from '../lib/firebase.ts';
import { AdminSupplementsPanel } from './AdminSupplementsPanel.tsx';

interface ToolsViewProps {
  initialTab?: 'builder' | 'agent' | 'admin' | 'orders' | 'supplements';
  products: ProductDTO[];
  setProducts: React.Dispatch<React.SetStateAction<ProductDTO[]>>;
  orders: OrderDTO[];
  setOrders: React.Dispatch<React.SetStateAction<OrderDTO[]>>;
  customServices: CustomServiceDTO[];
  setCustomServices: React.Dispatch<React.SetStateAction<CustomServiceDTO[]>>;
  aiConfig: AiAgentConfigDTO | null;
  setAiConfig: React.Dispatch<React.SetStateAction<AiAgentConfigDTO | null>>;
  settings: AppSettingsDTO;
  guestId: string;
  isAdmin: boolean;
}

export function ToolsView({
  initialTab = 'builder',
  products,
  setProducts,
  orders,
  setOrders,
  customServices,
  setCustomServices,
  aiConfig,
  setAiConfig,
  settings,
  guestId,
  isAdmin,
}: ToolsViewProps) {
  const [tab, setTab] = useState<'builder' | 'agent' | 'orders' | 'admin' | 'supplements'>(initialTab);

  React.useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  // Landing Page Builder state
  const [bProdId, setBProdId] = useState<number>(products[0]?.id ?? 0);
  const [bTpl, setBTpl] = useState<'clean' | 'bold' | 'soft'>('clean');
  const [bHead, setBHead] = useState('স্বাস্থ্যের জন্য সেরা ও প্রাকৃতিক সমাধান');
  const [bWa, setBWa] = useState('8801758401861');
  const [copied, setCopied] = useState(false);

  // AI Agent state
  const [priceList, setPriceList] = useState(aiConfig?.priceList ?? '');
  const [ingredients, setIngredients] = useState(aiConfig?.ingredients ?? '');
  const [colorsSizes, setColorsSizes] = useState(aiConfig?.colorsSizes ?? '');
  const [doctorsInfo, setDoctorsInfo] = useState(aiConfig?.doctorsInfo ?? '');
  const [mediaLinks, setMediaLinks] = useState(aiConfig?.mediaLinks ?? '');
  const [agentSavedMsg, setAgentSavedMsg] = useState('');
  const [chatLog, setChatLog] = useState<Array<{ role: 'user' | 'bot'; text: string }>>([
    { role: 'bot', text: 'আসসালামু আলাইকুম! আমি PRACHIN 360 AI সহকারী। দাম, উপাদান বা অর্ডার সম্পর্কে জিজ্ঞাসা করুন।' },
  ]);
  const [agentInput, setAgentInput] = useState('');
  const [agentLoading, setAgentLoading] = useState(false);
  const [postProdName, setPostProdName] = useState('ডাই কেয়ার +');
  const [postOffer, setPostOffer] = useState('৪০% ছাড় ও ২টি উপহার সম্পূর্ণ ফ্রি');
  const [postOutput, setPostOutput] = useState('');
  const [postLoading, setPostLoading] = useState(false);

  // Super Admin Quick Add Product & Service state
  const [newProdName, setNewProdName] = useState('');
  const [newProdPrice, setNewProdPrice] = useState('');
  const [newProdOldPrice, setNewProdOldPrice] = useState('');
  const [newProdDesc, setNewProdDesc] = useState('');
  const [newSvcBn, setNewSvcBn] = useState('');
  const [newSvcEn, setNewSvcEn] = useState('');
  const [newSvcCat, setNewSvcCat] = useState('business');
  const [newSvcBadge, setNewSvcBadge] = useState('');
  const [adminMsg, setAdminMsg] = useState('');

  const selectedProduct = useMemo(
    () => products.find((p) => p.id === bProdId) ?? products[0],
    [products, bProdId],
  );

  const tplStyle = {
    clean: { bg: '#f0fdfa', fg: '#0f2e2b', ac: '#0f766e' },
    bold: { bg: '#111827', fg: '#f9fafb', ac: '#8e1b31' },
    soft: { bg: '#fdf2f4', fg: '#4a1120', ac: '#8e1b31' },
  }[bTpl];

  const shareUrl = selectedProduct
    ? `${window.location.origin}/?product=${selectedProduct.slug}`
    : window.location.origin;

  const downloadLandingHtml = () => {
    if (!selectedProduct) return;
    const waClean = bWa.replace(/\D/g, '') || '8801719397864';
    const html = `<!DOCTYPE html><html lang="bn"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${selectedProduct.name}</title><link href="https://fonts.googleapis.com/css2?family=Hind+Siliguri:wght@400;600;700&display=swap" rel="stylesheet"></head><body style="margin:0;background:${tplStyle.bg};color:${tplStyle.fg};font-family:'Hind Siliguri',sans-serif;padding:32px 16px"><div style="max-width:560px;margin:auto;background:rgba(255,255,255,0.06);border:1px solid rgba(0,0,0,0.1);border-radius:20px;padding:28px"><p style="font-size:13px;opacity:.8">${settings.companyName}</p><h1 style="margin:8px 0;font-size:28px">${bHead}</h1><h2 style="color:${tplStyle.ac};margin:12px 0 4px">${selectedProduct.name}</h2><p style="font-size:26px;font-weight:700;margin:0 0 12px">৳${selectedProduct.price}</p><p style="opacity:.9;line-height:1.6">${selectedProduct.details || selectedProduct.shortDesc}</p><form onsubmit="event.preventDefault();var f=this;var m='অর্ডার: ${selectedProduct.name}%0Aনাম: '+encodeURIComponent(f.n.value)+'%0Aফোন: '+encodeURIComponent(f.ph.value)+'%0Aঠিকানা: '+encodeURIComponent(f.a.value);window.open('https://wa.me/${waClean}?text='+m)" style="display:grid;gap:10px;margin-top:20px"><input name="n" required placeholder="আপনার নাম" style="padding:12px;border-radius:10px;border:1px solid #cbd5e1"><input name="ph" required placeholder="মোবাইল নম্বর" style="padding:12px;border-radius:10px;border:1px solid #cbd5e1"><input name="a" required placeholder="সম্পূর্ণ ঠিকানা" style="padding:12px;border-radius:10px;border:1px solid #cbd5e1"><button style="padding:14px;border:0;border-radius:12px;background:${tplStyle.ac};color:#fff;font-weight:700;font-size:16px;cursor:pointer">অর্ডার কনফার্ম করুন</button></form></div></body></html>`;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
    a.download = `${selectedProduct.slug}-landing.html`;
    a.click();
  };

  const handleSaveAiConfig = async () => {
    setAgentSavedMsg('');
    try {
      const resp = await optionalAuthFetch('/api/ai-agent/config', {
        method: 'PUT',
        headers: { 'x-guest-id': guestId },
        body: JSON.stringify({
          guestId,
          priceList,
          ingredients,
          colorsSizes,
          doctorsInfo,
          mediaLinks,
        }),
      });
      const data = await resp.json();
      if (resp.ok && data.config) {
        setAiConfig(data.config);
        setAgentSavedMsg('ট্রেনিং তথ্য সেভ হয়েছে।');
      } else {
        setAgentSavedMsg(data.error || 'সেভ করা যায়নি।');
      }
    } catch {
      setAgentSavedMsg('নেটওয়ার্ক সমস্যা।');
    }
  };

  const handleAgentAsk = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = agentInput.trim();
    if (!q || agentLoading) return;
    setAgentInput('');
    setChatLog((prev) => [...prev, { role: 'user', text: q }]);
    setAgentLoading(true);
    try {
      const resp = await fetch('/api/ai-agent/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: q }),
      });
      const data = await resp.json();
      setChatLog((prev) => [
        ...prev,
        { role: 'bot', text: data.reply || data.error || 'উত্তর পাওয়া যায়নি।' },
      ]);
    } catch {
      setChatLog((prev) => [...prev, { role: 'bot', text: 'সংযোগ ব্যর্থ হয়েছে।' }]);
    } finally {
      setAgentLoading(false);
    }
  };

  const handleMakePost = async () => {
    if (!postProdName.trim() || postLoading) return;
    setPostLoading(true);
    setPostOutput('');
    try {
      const resp = await fetch('/api/ai-agent/post', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ productName: postProdName, offerNote: postOffer }),
      });
      const data = await resp.json();
      setPostOutput(data.post || data.error || 'পোস্ট তৈরি করা যায়নি।');
    } catch {
      setPostOutput('সার্ভারের সাথে সংযোগ ব্যর্থ হয়েছে।');
    } finally {
      setPostLoading(false);
    }
  };

  const handleUpdateOrder = async (orderId: number, status: string, courier: string) => {
    try {
      const resp = await optionalAuthFetch(`/api/orders/${orderId}`, {
        method: 'PATCH',
        headers: { 'x-guest-id': guestId },
        body: JSON.stringify({ guestId, status, courier }),
      });
      const data = await resp.json();
      if (resp.ok && data.order) {
        setOrders((prev) => prev.map((o) => (o.id === orderId ? data.order : o)));
      }
    } catch {
      setAdminMsg('অর্ডার আপডেট করা যায়নি।');
    }
  };

  const handleAddProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdminMsg('');
    try {
      const resp = await optionalAuthFetch('/api/products', {
        method: 'POST',
        headers: { 'x-guest-id': guestId },
        body: JSON.stringify({
          guestId,
          name: newProdName.trim(),
          price: Number(newProdPrice),
          oldPrice: Number(newProdOldPrice) || Number(newProdPrice),
          shortDesc: newProdDesc.trim(),
        }),
      });
      const data = await resp.json();
      if (resp.ok && data.product) {
        setProducts((prev) => [...prev, data.product]);
        setNewProdName('');
        setNewProdPrice('');
        setNewProdOldPrice('');
        setNewProdDesc('');
        setAdminMsg('নতুন পণ্য সফলভাবে যোগ হয়েছে।');
      } else {
        setAdminMsg(data.error || 'পণ্য যোগ করা যায়নি।');
      }
    } catch {
      setAdminMsg('সংযোগ ব্যর্থ হয়েছে।');
    }
  };

  const handleAddService = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdminMsg('');
    try {
      const resp = await optionalAuthFetch('/api/services/custom', {
        method: 'POST',
        headers: { 'x-guest-id': guestId },
        body: JSON.stringify({
          guestId,
          nameBn: newSvcBn.trim(),
          nameEn: newSvcEn.trim() || newSvcBn.trim(),
          categoryId: newSvcCat,
          badge: newSvcBadge.trim(),
        }),
      });
      const data = await resp.json();
      if (resp.ok && data.service) {
        setCustomServices((prev) => [data.service, ...prev]);
        setNewSvcBn('');
        setNewSvcEn('');
        setNewSvcBadge('');
        setAdminMsg('নতুন সার্ভিস সফলভাবে হোম গ্রিডে যুক্ত হয়েছে।');
      } else {
        setAdminMsg(data.error || 'সার্ভিস যোগ করা যায়নি।');
      }
    } catch {
      setAdminMsg('সংযোগ ব্যর্থ হয়েছে।');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">বিজনেস টুলস ও কন্ট্রোল</h2>
          <p className="text-sm text-slate-500 mt-1">
            ল্যান্ডিং পেজ বিল্ডার · AI এজেন্ট · অর্ডার ও কুরিয়ার · সুপার অ্যাডমিন
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl overflow-x-auto no-scrollbar">
          {(
            [
              ['builder', 'বিল্ডার', FileCode],
              ['agent', 'AI এজেন্ট', Bot],
              ['orders', `অর্ডার (${orders.length})`, Truck],
              ['supplements', 'সাপ্লিমেন্ট কন্ট্রোল', Pill],
              ['admin', 'সুপার অ্যাডমিন', Shield],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                tab === id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Icon className="w-3.5 h-3.5" /> {label}
            </button>
          ))}
        </div>
      </div>

      {/* LANDING PAGE BUILDER */}
      {tab === 'builder' && selectedProduct && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
            <h3 className="text-base font-bold text-slate-900">ল্যান্ডিং পেজ সেটিংস</h3>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">পণ্য নির্বাচন</label>
              <select
                value={selectedProduct.id}
                onChange={(e) => setBProdId(Number(e.target.value))}
                className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm bg-white"
              >
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} (৳{p.price})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">টেমপ্লেট</label>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    ['clean', 'ক্লিন সবুজ'],
                    ['bold', 'বোল্ড গাঢ়'],
                    ['soft', 'ক্রিমসন সফট'],
                  ] as const
                ).map(([id, lbl]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setBTpl(id)}
                    className={`py-2 rounded-xl text-xs font-semibold border transition-colors ${
                      bTpl === id
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-200'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">হেডলাইন</label>
              <input
                type="text"
                value={bHead}
                onChange={(e) => setBHead(e.target.value)}
                className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                হোয়াটসঅ্যাপ / চ্যাট নম্বর
              </label>
              <input
                type="text"
                value={bWa}
                onChange={(e) => setBWa(e.target.value)}
                className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">শেয়ার লিংক</label>
              <div className="flex gap-2">
                <input
                  readOnly
                  value={shareUrl}
                  className="flex-1 bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2 text-xs font-mono text-slate-600"
                />
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(shareUrl);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1600);
                  }}
                  className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold flex items-center gap-1"
                >
                  {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? 'কপি' : 'কপি'}
                </button>
              </div>
            </div>
            <button
              type="button"
              onClick={downloadLandingHtml}
              className="w-full py-3 rounded-xl bg-[#8E1B31] hover:bg-[#6C1223] text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors"
            >
              <Download className="w-4 h-4" /> পেজ ডাউনলোড করুন (HTML)
            </button>
          </div>

          <div
            className="rounded-2xl p-7 border border-slate-200 flex flex-col justify-between"
            style={{ backgroundColor: tplStyle.bg, color: tplStyle.fg }}
          >
            <div>
              <p className="text-xs opacity-75">{settings.companyName}</p>
              <h3 className="text-2xl font-bold mt-2 leading-tight">{bHead}</h3>
              <p className="text-lg font-bold mt-4" style={{ color: tplStyle.ac }}>
                {selectedProduct.name}
              </p>
              <p className="text-2xl font-bold font-mono tabular-nums mt-1">
                ৳{selectedProduct.price}
              </p>
              <p className="text-sm opacity-85 mt-3 leading-relaxed">
                {selectedProduct.details || selectedProduct.shortDesc}
              </p>
            </div>
            <div className="mt-6 space-y-2.5 bg-white/80 rounded-xl p-4 text-slate-900">
              <div className="h-9 bg-white border border-slate-200 rounded-lg px-3 flex items-center text-xs text-slate-400">
                আপনার নাম
              </div>
              <div className="h-9 bg-white border border-slate-200 rounded-lg px-3 flex items-center text-xs text-slate-400">
                মোবাইল নম্বর
              </div>
              <div className="h-9 bg-white border border-slate-200 rounded-lg px-3 flex items-center text-xs text-slate-400">
                সম্পূর্ণ ঠিকানা
              </div>
              <div
                className="h-10 rounded-lg text-white text-xs font-bold flex items-center justify-center"
                style={{ backgroundColor: tplStyle.ac }}
              >
                অর্ডার কনফার্ম করুন
              </div>
            </div>
          </div>
        </div>
      )}

      {/* AI AGENT MANAGER */}
      {tab === 'agent' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">AI ট্রেনিং ও কনটেন্ট স্টুডিও</h3>
              {agentSavedMsg && <span className="text-xs font-medium text-emerald-700">{agentSavedMsg}</span>}
            </div>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">পণ্যের দাম</label>
                <textarea
                  rows={3}
                  value={priceList}
                  onChange={(e) => setPriceList(e.target.value)}
                  className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">উপাদান ও বিবরণ</label>
                <textarea
                  rows={2}
                  value={ingredients}
                  onChange={(e) => setIngredients(e.target.value)}
                  className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">রং ও সাইজ</label>
                <input
                  type="text"
                  value={colorsSizes}
                  onChange={(e) => setColorsSizes(e.target.value)}
                  className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">চিকিৎসক তথ্য</label>
                <input
                  type="text"
                  value={doctorsInfo}
                  onChange={(e) => setDoctorsInfo(e.target.value)}
                  className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-sm"
                />
              </div>
              <button
                type="button"
                onClick={handleSaveAiConfig}
                className="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold"
              >
                ট্রেনিং তথ্য সেভ করুন
              </button>
            </div>

            <div className="pt-5 border-t border-slate-100 space-y-3">
              <h4 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-[#8E1B31]" /> ফেসবুক পোস্ট তৈরি করুন
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  value={postProdName}
                  onChange={(e) => setPostProdName(e.target.value)}
                  placeholder="পণ্যের নাম"
                  className="border border-slate-300 rounded-xl px-3 py-2 text-sm"
                />
                <input
                  type="text"
                  value={postOffer}
                  onChange={(e) => setPostOffer(e.target.value)}
                  placeholder="অফার বা ছাড়"
                  className="border border-slate-300 rounded-xl px-3 py-2 text-sm"
                />
              </div>
              <button
                type="button"
                onClick={handleMakePost}
                disabled={postLoading}
                className="px-4 py-2 rounded-xl bg-[#8E1B31] hover:bg-[#6C1223] disabled:opacity-60 text-white text-xs font-semibold"
              >
                {postLoading ? 'তৈরি হচ্ছে...' : 'মার্কেটিং পোস্ট বানান'}
              </button>
              {postOutput && (
                <textarea
                  readOnly
                  rows={5}
                  value={postOutput}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-sm"
                />
              )}
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-6 flex flex-col h-[560px]">
            <h3 className="text-base font-bold text-slate-900 pb-3 border-b border-slate-100">
              AI বিক্রয় সহকারী টেস্ট চ্যাট
            </h3>
            <div className="flex-1 overflow-y-auto thin-scroll py-4 space-y-3">
              {chatLog.map((m, idx) => (
                <div
                  key={idx}
                  className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed whitespace-pre-wrap ${
                      m.role === 'user'
                        ? 'bg-[#0F766E] text-white'
                        : 'bg-slate-100 text-slate-900'
                    }`}
                  >
                    {m.text}
                  </div>
                </div>
              ))}
              {agentLoading && (
                <div className="text-xs text-slate-500">উত্তর তৈরি হচ্ছে...</div>
              )}
            </div>
            <form onSubmit={handleAgentAsk} className="pt-3 border-t border-slate-100 flex gap-2">
              <input
                type="text"
                value={agentInput}
                onChange={(e) => setAgentInput(e.target.value)}
                placeholder="যেমন: ডাই কেয়ার + এর দাম কত?"
                className="flex-1 border border-slate-300 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#0F766E]/30"
              />
              <button
                type="submit"
                disabled={agentLoading}
                className="px-4 py-2.5 rounded-xl bg-[#0F766E] hover:bg-[#0D5C56] disabled:opacity-60 text-white"
                aria-label="পাঠান"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>
        </div>
      )}

      {/* ORDERS & COURIER TRACKING */}
      {tab === 'orders' && (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
          {orders.length === 0 ? (
            <div className="p-10 text-center text-slate-500 text-sm">
              এখনও কোনো অর্ডার নেই। মার্কেটপ্লেস থেকে একটি পণ্য অর্ডার করে এখানে ট্র্যাক করুন।
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
                  <tr>
                    <th className="px-5 py-3.5 font-semibold">অর্ডার আইডি</th>
                    <th className="px-5 py-3.5 font-semibold">পণ্য</th>
                    <th className="px-5 py-3.5 font-semibold">গ্রাহক</th>
                    <th className="px-5 py-3.5 font-semibold">মূল্য</th>
                    <th className="px-5 py-3.5 font-semibold">কুরিয়ার ও স্ট্যাটাস</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {orders.map((o) => (
                    <tr key={o.id} className="hover:bg-slate-50/60">
                      <td className="px-5 py-4 font-mono tabular-nums text-xs font-semibold text-slate-900">
                        {o.orderCode}
                        {o.trackingId && (
                          <div className="text-[11px] text-slate-500 font-normal mt-0.5">
                            {o.trackingId}
                          </div>
                        )}
                      </td>
                      <td className="px-5 py-4">
                        <div className="font-medium text-slate-900">{o.productName}</div>
                        <div className="text-xs text-slate-500">পরিমাণ: {o.quantity}</div>
                      </td>
                      <td className="px-5 py-4">
                        <div className="text-slate-900">{o.customerName}</div>
                        <div className="text-xs text-slate-500 font-mono">{o.customerPhone}</div>
                      </td>
                      <td className="px-5 py-4 font-mono tabular-nums font-semibold text-[#8E1B31]">
                        ৳{o.totalPrice.toLocaleString('en-US')}
                      </td>
                      <td className="px-5 py-4">
                        <div className="flex flex-wrap gap-2">
                          <select
                            value={o.courier}
                            onChange={(e) => handleUpdateOrder(o.id, e.target.value ? 'Courier Booked' : o.status, e.target.value)}
                            className="border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs bg-white"
                          >
                            <option value="">কুরিয়ার বাছুন</option>
                            <option value="Pathao Courier">Pathao Courier</option>
                            <option value="Steadfast">Steadfast</option>
                            <option value="RedX">RedX</option>
                          </select>
                          <select
                            value={o.status}
                            onChange={(e) => handleUpdateOrder(o.id, e.target.value, o.courier)}
                            className="border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs bg-white"
                          >
                            <option value="Pending">Pending</option>
                            <option value="Confirmed (24-72h)">Confirmed (24-72h)</option>
                            <option value="Courier Booked">Courier Booked</option>
                            <option value="Delivered">Delivered</option>
                          </select>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* SUPPLEMENT & BULK PRODUCT CONTROL */}
      {tab === 'supplements' && (
        <AdminSupplementsPanel
          products={products}
          setProducts={setProducts}
          guestId={guestId}
        />
      )}

      {/* SUPER ADMIN */}
      {tab === 'admin' && (
        <div className="space-y-5">
          <div className="bg-gradient-to-r from-[#0F766E] to-[#115E59] text-white rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h3 className="text-base font-bold">ফুড সাপ্লিমেন্ট চালু/বন্ধ, পেন্সিল এডিট ও বাল্ক আপডেট</h3>
              <p className="text-xs text-teal-100 mt-1">
                ১০০টি সাপ্লিমেন্টসহ মোট {products.length} টি পণ্যের দাম, কার্যকারিতা, একাধিক ছবি ও ব্যবসায়িক লিংক এখান থেকে নিয়ন্ত্রণ করুন।
              </p>
            </div>
            <button
              type="button"
              onClick={() => setTab('supplements')}
              className="px-4 py-2.5 rounded-xl bg-[#F2D874] hover:bg-[#E7C856] text-[#2A1B02] text-xs font-bold whitespace-nowrap shrink-0"
            >
              সাপ্লিমেন্ট কন্ট্রোল খুলুন
            </button>
          </div>
          {adminMsg && (
            <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm px-4 py-3 rounded-xl">
              {adminMsg}
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Add Product */}
            <form
              onSubmit={handleAddProduct}
              className="bg-white rounded-2xl border border-slate-200 p-6 space-y-3.5"
            >
              <h3 className="text-base font-bold text-slate-900">নতুন পণ্য যোগ করুন</h3>
              <input
                required
                type="text"
                value={newProdName}
                onChange={(e) => setNewProdName(e.target.value)}
                placeholder="পণ্যের নাম *"
                className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm"
              />
              <div className="grid grid-cols-2 gap-3">
                <input
                  required
                  type="number"
                  min={1}
                  value={newProdPrice}
                  onChange={(e) => setNewProdPrice(e.target.value)}
                  placeholder="বিক্রয় মূল্য (৳) *"
                  className="border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm font-mono tabular-nums"
                />
                <input
                  type="number"
                  min={1}
                  value={newProdOldPrice}
                  onChange={(e) => setNewProdOldPrice(e.target.value)}
                  placeholder="আগের মূল্য (৳)"
                  className="border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm font-mono tabular-nums"
                />
              </div>
              <input
                type="text"
                value={newProdDesc}
                onChange={(e) => setNewProdDesc(e.target.value)}
                placeholder="সংক্ষিপ্ত বিবরণ"
                className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm"
              />
              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold flex items-center justify-center gap-1.5"
              >
                <Plus className="w-4 h-4" /> পণ্য যুক্ত করুন
              </button>
            </form>

            {/* Add Custom Service Icon */}
            <form
              onSubmit={handleAddService}
              className="bg-white rounded-2xl border border-slate-200 p-6 space-y-3.5"
            >
              <h3 className="text-base font-bold text-slate-900">নতুন সার্ভিস আইকন যোগ করুন</h3>
              <div className="grid grid-cols-2 gap-3">
                <input
                  required
                  type="text"
                  value={newSvcBn}
                  onChange={(e) => setNewSvcBn(e.target.value)}
                  placeholder="সার্ভিসের নাম (বাংলা) *"
                  className="border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm"
                />
                <input
                  type="text"
                  value={newSvcEn}
                  onChange={(e) => setNewSvcEn(e.target.value)}
                  placeholder="English Name"
                  className="border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <select
                  value={newSvcCat}
                  onChange={(e) => setNewSvcCat(e.target.value)}
                  className="border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm bg-white"
                >
                  {SERVICE_CATEGORIES.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.titleBn}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={newSvcBadge}
                  onChange={(e) => setNewSvcBadge(e.target.value)}
                  placeholder="ব্যাচ (ঐচ্ছিক, যেমন NEW)"
                  className="border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm"
                />
              </div>
              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-[#0F766E] hover:bg-[#0D5C56] text-white text-sm font-semibold flex items-center justify-center gap-1.5"
              >
                <Plus className="w-4 h-4" /> হোম গ্রিডে যুক্ত করুন
              </button>
              <p className="text-xs text-slate-500">
                মোট কাস্টম সার্ভিস: {customServices.length} টি · অ্যাডমিন স্ট্যাটাস: {isAdmin ? 'সুপার অ্যাডমিন সক্রিয়' : 'স্ট্যান্ডার্ড প্রিভিউ'}
              </p>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
