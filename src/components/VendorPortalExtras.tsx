import React, { useEffect, useState } from 'react';
import { Bot, Lock, RefreshCw, Send, ShieldCheck, Wallet } from 'lucide-react';
import type { VendorDTO, VendorLedgerSummaryDTO } from '../data/services.ts';
import { optionalAuthFetch } from '../lib/firebase.ts';

const PLAN_LABELS: Record<string, string> = {
  free: 'ফ্রি প্ল্যান',
  starter: 'স্টার্টার প্ল্যান',
  growth: 'গ্রোথ প্ল্যান',
  enterprise: 'এন্টারপ্রাইজ প্ল্যান',
};

const BILLING_LABELS: Record<string, { label: string; cls: string }> = {
  active: { label: 'সক্রিয়', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  pending_approval: { label: 'অনুমোদন পেন্ডিং', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  past_due: { label: 'বকেয়া', cls: 'bg-orange-50 text-orange-800 border-orange-200' },
  locked: { label: 'লকড', cls: 'bg-rose-50 text-rose-700 border-rose-200' },
  expired: { label: 'মেয়াদ শেষ', cls: 'bg-rose-100 text-rose-800 border-rose-300' },
};

export function VendorBillingLedgerTab({ vendor, guestId }: { vendor: VendorDTO; guestId: string }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [ledger, setLedger] = useState<VendorLedgerSummaryDTO | null>(null);

  const loadSummary = async () => {
    setLoading(true);
    setError('');
    try {
      const resp = await optionalAuthFetch(`/api/vendors/${vendor.id}/portal-summary`, {
        headers: { 'x-guest-id': guestId },
      });
      const data = await resp.json();
      if (!resp.ok) {
        setError(data.error || 'হিসাব-নিকাশ লোড করা যায়নি।');
        return;
      }
      setLedger(data.ledger || null);
    } catch {
      setError('সার্ভারের সাথে সংযোগ ব্যর্থ হয়েছে।');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadSummary();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vendor.id]);

  const bStatus = BILLING_LABELS[ledger?.billingStatus || vendor.billingStatus || 'active'] || BILLING_LABELS.active;

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-3xl border border-slate-200 p-5 space-y-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
          <div className="space-y-0.5">
            <h3 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
              <Wallet className="w-5 h-5 text-[#8E1B31]" /> হিসাব-নিকাশ ও সাবস্ক্রিপশন
            </h3>
            <p className="text-xs text-slate-500">
              শুধুমাত্র «{vendor.shopNameBn}» শপের লাইভ অর্ডার, বিক্রি, কমিশন ও মেয়াদের সারসংক্ষেপ
            </p>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadSummary()}
            className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold inline-flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> রিফ্রেশ
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="px-2.5 py-1 rounded-lg bg-slate-900 text-white font-bold">
            {PLAN_LABELS[ledger?.planTier || vendor.planTier || 'free']}
          </span>
          <span className={`px-2.5 py-1 rounded-lg font-bold border ${bStatus.cls}`}>
            বিলিং: {bStatus.label}
          </span>
          <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-semibold">
            মাসিক ফি: ৳{ledger?.monthlyFeeBdt ?? vendor.monthlyFeeBdt ?? 0}
          </span>
          {ledger?.expiresAt && (
            <span className="px-2.5 py-1 rounded-lg bg-violet-50 text-violet-800 border border-violet-200 font-semibold">
              মেয়াদ: {new Date(ledger.expiresAt).toLocaleDateString('bn-BD')}
              {ledger.daysRemaining !== null && ledger.daysRemaining !== undefined
                ? ledger.daysRemaining > 0
                  ? ` (বাকি ${ledger.daysRemaining} দিন)`
                  : ' (উত্তীর্ণ)'
                : ''}
            </span>
          )}
        </div>

        {error && (
          <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 px-3.5 py-2.5 rounded-xl">
            {error}
          </p>
        )}

        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          {[
            { label: 'মোট অর্ডার', value: `${ledger?.totalOrders ?? 0}`, sub: `পেন্ডিং ${ledger?.pendingOrders ?? 0}` },
            { label: 'মোট বিক্রি', value: `৳${ledger?.grossRevenue ?? 0}`, sub: `ডেলিভারড ৳${ledger?.deliveredRevenue ?? 0}` },
            { label: 'কমিশন বকেয়া', value: `৳${ledger?.commissionDue ?? 0}`, sub: `রেট ${ledger?.commissionRatePercent ?? vendor.commissionRatePercent ?? 10}%` },
            { label: 'নিট প্রাপ্য', value: `৳${ledger?.netPayable ?? 0}`, sub: 'কমিশন বাদে' },
            { label: 'সক্রিয় পণ্য', value: `${ledger?.productCount ?? vendor.productCount ?? 0}`, sub: 'লাইভ ক্যাটালগ' },
          ].map((card) => (
            <div key={card.label} className="rounded-2xl bg-slate-50 border border-slate-200 p-3.5">
              <p className="text-[11px] font-bold text-slate-500">{card.label}</p>
              <p className="text-lg font-extrabold font-mono text-slate-900 mt-0.5">{card.value}</p>
              <p className="text-[10px] text-slate-500 mt-0.5">{card.sub}</p>
            </div>
          ))}
        </div>
      </div>

      <div className="bg-white rounded-3xl border border-slate-200 overflow-hidden shadow-xs">
        <div className="px-5 py-3.5 border-b border-slate-100 text-xs font-extrabold text-slate-900">
          সাম্প্রতিক অর্ডার ({ledger?.recentOrders?.length ?? 0})
        </div>
        {!ledger?.recentOrders?.length ? (
          <p className="p-6 text-center text-xs text-slate-400">
            এই শপে এখনো কোনো অর্ডার রেকর্ড হয়নি। অর্ডার এলেই এখানে লাইভ হিসাব দেখাবে।
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="p-3">পণ্য</th>
                  <th className="p-3">পরিমাণ</th>
                  <th className="p-3">মোট</th>
                  <th className="p-3">অবস্থা</th>
                  <th className="p-3 text-right">তারিখ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {ledger.recentOrders.map((ord) => (
                  <tr key={ord.id} className="hover:bg-slate-50/70">
                    <td className="p-3 font-semibold text-slate-800">{ord.productName}</td>
                    <td className="p-3 font-mono">{ord.quantity}</td>
                    <td className="p-3 font-mono font-bold text-[#8E1B31]">৳{ord.totalPrice}</td>
                    <td className="p-3">{ord.status}</td>
                    <td className="p-3 text-right font-mono text-[10px] text-slate-500">
                      {new Date(ord.createdAt).toLocaleDateString('bn-BD')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

interface AssistantMsg {
  role: 'user' | 'assistant';
  text: string;
  meta?: string;
}

export function VendorIsolatedAiTab({ vendor, guestId }: { vendor: VendorDTO; guestId: string }) {
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [messages, setMessages] = useState<AssistantMsg[]>([
    {
      role: 'assistant',
      text: `স্বাগতম! আমি শুধুমাত্র «${vendor.shopNameBn}» শপের নিজস্ব আইসোলেটেড AI অ্যাসিস্ট্যান্ট। আপনার হিসাব, পণ্য, অর্ডার, মেয়াদ বা ডোমেইন স্ট্যাটাস সম্পর্কে প্রশ্ন করুন।`,
      meta: `Scope: vendor:${vendor.id}`,
    },
  ]);

  const sendPrompt = async (promptText: string) => {
    const q = promptText.trim();
    if (!q || sending) return;
    setMessages((prev) => [...prev, { role: 'user', text: q }]);
    setInput('');
    setSending(true);
    try {
      const resp = await optionalAuthFetch('/api/multi-agent/vendor-assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-guest-id': guestId },
        body: JSON.stringify({ vendorId: vendor.id, message: q }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setMessages((prev) => [
          ...prev,
          {
            role: 'assistant',
            text: data.message || data.error || 'অনুরোধটি সম্পন্ন করা যায়নি।',
            meta: data.code ? `Guard: ${data.code}` : undefined,
          },
        ]);
        return;
      }
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: data.answerBn || 'তথ্য পাওয়া যায়নি।',
          meta: `${data.traceId || ''} · ${data.tenantIsolated ? 'আইসোলেটেড' : ''}`.trim(),
        },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', text: 'সার্ভারের সাথে সংযোগ ব্যর্থ হয়েছে।' },
      ]);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="bg-white rounded-3xl border border-slate-200 overflow-hidden shadow-xs flex flex-col max-h-[600px]">
      <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2 bg-slate-50">
        <div>
          <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
            <Bot className="w-4 h-4 text-[#0F766E]" /> আমার শপের AI অ্যাসিস্ট্যান্ট
          </h3>
          <p className="text-[11px] text-slate-500">
            শুধুমাত্র «{vendor.shopNameBn}» শপের নিজস্ব ডেটায় সীমাবদ্ধ — অন্য ভেন্ডরের ডেটা বা অ্যাডমিন কন্ট্রোলে অ্যাক্সেস নেই
          </p>
        </div>
        <span className="px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-[10px] font-bold inline-flex items-center gap-1">
          <ShieldCheck className="w-3.5 h-3.5" /> ক্রস-টেন্যান্ট আইসোলেটেড
        </span>
      </div>

      {vendor.locked && (
        <div className="px-4 py-2.5 bg-rose-50 border-b border-rose-200 text-xs text-rose-800 flex items-center gap-2">
          <Lock className="w-3.5 h-3.5 shrink-0" />
          <span>{vendor.lockReason || 'শপটি লক করা আছে। কোম্পানির সাথে যোগাযোগ করুন।'}</span>
        </div>
      )}

      <div className="px-4 pt-3 flex flex-wrap gap-1.5">
        {['আমার হিসাব', 'পণ্য তালিকা', 'সাবস্ক্রিপশন মেয়াদ', 'ডোমেইন স্ট্যাটাস', 'সাপোর্ট নিয়ম'].map((chip) => (
          <button
            key={chip}
            type="button"
            onClick={() => void sendPrompt(chip)}
            className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold transition"
          >
            {chip}
          </button>
        ))}
      </div>

      <div className="flex-1 min-h-[240px] overflow-y-auto p-4 space-y-3">
        {messages.map((m, idx) => (
          <div
            key={idx}
            className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
          >
            <div
              className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs whitespace-pre-line leading-relaxed ${
                m.role === 'user'
                  ? 'bg-[#8E1B31] text-white'
                  : 'bg-slate-100 text-slate-800 border border-slate-200'
              }`}
            >
              {m.text}
              {m.meta && (
                <p className={`text-[9px] font-mono mt-1.5 ${m.role === 'user' ? 'text-rose-100' : 'text-slate-500'}`}>
                  {m.meta}
                </p>
              )}
            </div>
          </div>
        ))}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void sendPrompt(input);
        }}
        className="p-3 border-t border-slate-200 bg-slate-50 flex items-center gap-2"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="আপনার শপ সম্পর্কে প্রশ্ন লিখুন..."
          className="flex-1 border border-slate-300 rounded-xl px-3.5 py-2 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-[#0F766E]/25"
        />
        <button
          type="submit"
          disabled={sending || !input.trim()}
          className="px-4 py-2 rounded-xl bg-[#0F766E] hover:bg-[#0D5C56] disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1.5"
        >
          <Send className="w-3.5 h-3.5" /> {sending ? '...' : 'পাঠান'}
        </button>
      </form>
    </div>
  );
}
