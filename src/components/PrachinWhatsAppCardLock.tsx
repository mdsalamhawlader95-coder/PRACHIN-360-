import React, { useEffect, useState } from 'react';
import { CheckCircle2, CreditCard, Lock, ShieldCheck } from 'lucide-react';
import { getClientDeviceId, getSavedGateToken, optionalAuthFetch } from '../lib/firebase.ts';

interface PrachinWhatsAppCardLockProps {
  themeColor?: string;
  accentHex?: string;
  gateToken?: string;
  children: React.ReactNode;
}

function formatCard4x4Input(raw: string): string {
  const digits = String(raw || '').replace(/\D/g, '').slice(0, 16);
  const parts = digits.match(/.{1,4}/g);
  return parts ? parts.join('-') : '';
}

export function PrachinWhatsAppCardLock({
  themeColor = '#0b4da2',
  accentHex = '#0b4da2',
  gateToken = '',
  children,
}: PrachinWhatsAppCardLockProps) {
  const [loading, setLoading] = useState(true);
  const [unlocked, setUnlocked] = useState(false);
  const [eligible, setEligible] = useState(true);
  const [cardHintMasked, setCardHintMasked] = useState<string | null>(null);
  const [cardInput, setCardInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  const buildHeaders = (extra?: Record<string, string>): Record<string, string> => {
    const token = gateToken || getSavedGateToken();
    const h: Record<string, string> = { ...(extra || {}) };
    if (token) {
      h['x-gate-token'] = token;
      h['x-device-id'] = getClientDeviceId();
    }
    return h;
  };

  const fetchStatus = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await optionalAuthFetch('/api/whatsapp/lock-status', {
        headers: buildHeaders(),
      });
      if (!res.ok) {
        setUnlocked(false);
        setLoading(false);
        return;
      }
      const data = await res.json();
      setUnlocked(Boolean(data.unlocked));
      setEligible(Boolean(data.eligible));
      setCardHintMasked(data.cardHintMasked ? String(data.cardHintMasked) : null);
    } catch {
      setUnlocked(false);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchStatus();
  }, [gateToken]);

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    const digits = cardInput.replace(/\D/g, '');
    if (digits.length !== 16) {
      setError('সঠিক ১৬-ডিজিট কার্ড নম্বরটি সম্পূর্ণ লিখুন।');
      return;
    }
    setBusy(true);
    try {
      const res = await optionalAuthFetch('/api/whatsapp/unlock', {
        method: 'POST',
        headers: buildHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ cardNumber: digits }),
      });
      const data = await res.json();
      if (!res.ok || !data.unlocked) {
        setError(data?.error || 'কার্ড নম্বরটি সঠিক নয়।');
        return;
      }
      setUnlocked(true);
      setCardInput('');
      setCardHintMasked(data.cardHintMasked || cardHintMasked);
      setInfo('কার্ড যাচাই সফল হয়েছে।');
    } catch {
      setError('সার্ভারের সাথে সংযোগ ব্যর্থ হয়েছে।');
    } finally {
      setBusy(false);
    }
  };

  const handleLock = async () => {
    setBusy(true);
    setError('');
    setInfo('');
    try {
      await optionalAuthFetch('/api/whatsapp/lock', {
        method: 'POST',
        headers: buildHeaders(),
      });
      setUnlocked(false);
      setCardInput('');
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="max-w-md mx-auto my-8 p-6 bg-white rounded-3xl border border-slate-200 text-center space-y-2 shadow-xs">
        <Lock className="w-7 h-7 mx-auto animate-pulse" style={{ color: accentHex }} />
        <p className="text-xs font-bold text-slate-600">নিরাপত্তা যাচাই হচ্ছে...</p>
      </div>
    );
  }

  if (!unlocked) {
    return (
      <div className="max-w-md mx-auto my-6 px-4">
        <div className="bg-white rounded-3xl border border-slate-200 shadow-lg overflow-hidden">
          <div
            className="px-5 py-6 text-white text-center space-y-2"
            style={{ background: themeColor }}
          >
            <img
              src="/assets/prachin-logo-192.png"
              alt="Prachin 360 Logo"
              className="w-14 h-14 rounded-2xl mx-auto object-cover border-2 border-white/80 bg-[#0b1220]"
            />
            <div className="inline-flex items-center gap-1.5 text-sm font-extrabold">
              <Lock className="w-4 h-4" />
              প্রাচীন হোয়াটসঅ্যাপ লক করা আছে
            </div>
            <p className="text-xs text-white/90">
              চালু করতে আপনার ১৬-ডিজিট কার্ড নম্বরটি দিন।
            </p>
          </div>

          <div className="p-5 space-y-4">
            {cardHintMasked && (
              <div className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2 text-xs text-slate-700 flex items-center justify-between">
                <span className="font-semibold">নির্ধারিত কার্ড:</span>
                <span className="font-mono font-bold tracking-wider">{cardHintMasked}</span>
              </div>
            )}

            {!eligible && (
              <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs font-semibold text-amber-950">
                নতুন অ্যাকাউন্ট সম্পূর্ণ ও কার্ড ইস্যু না হওয়া পর্যন্ত প্রাচীন হোয়াটসঅ্যাপ চালু হবে না।
              </div>
            )}

            {error && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-semibold text-rose-800">
                {error}
              </div>
            )}

            <form onSubmit={(e) => void handleUnlock(e)} className="space-y-3.5">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  ১৬-ডিজিট কার্ড নম্বর
                </label>
                <div className="relative flex items-center">
                  <CreditCard className="w-4 h-4 text-slate-400 absolute left-3.5" />
                  <input
                    type="text"
                    inputMode="numeric"
                    autoComplete="off"
                    value={cardInput}
                    onChange={(e) => setCardInput(formatCard4x4Input(e.target.value))}
                    placeholder="XXXX-XXXX-XXXX-XXXX"
                    className="w-full pl-10 pr-3.5 py-3 rounded-xl border border-slate-300 text-sm font-mono font-bold tracking-wider focus:outline-none focus:ring-2"
                    required
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={busy || !eligible}
                className="w-full py-3 rounded-xl text-white text-sm font-bold inline-flex items-center justify-center gap-2 shadow-xs hover:opacity-95 disabled:opacity-55"
                style={{ background: themeColor }}
              >
                <ShieldCheck className="w-4 h-4" />
                <span>{busy ? 'যাচাই হচ্ছে...' : 'কার্ড যাচাই করে আনলক করুন'}</span>
              </button>
            </form>

            <p className="text-[11px] text-slate-500 text-center">
              কার্ড নম্বর যাচাই ছাড়া প্রাচীন হোয়াটসঅ্যাপ খোলা যাবে না। আপনার আনলক রেকর্ড সংরক্ষিত থাকে।
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      <div className="max-w-6xl mx-auto px-3 sm:px-5 pt-2">
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-1.5 text-emerald-900 font-bold min-w-0">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span className="truncate">
              কার্ড যাচাইকৃত · প্রাচীন হোয়াটসঅ্যাপ সক্রিয়
              {info ? ` (${info})` : ''}
            </span>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleLock()}
            className="px-2.5 py-1 rounded-lg bg-white border border-emerald-300 text-emerald-900 font-bold inline-flex items-center gap-1 shrink-0 hover:bg-emerald-100"
          >
            <Lock className="w-3 h-3" /> লক করুন
          </button>
        </div>
      </div>
      {children}
    </div>
  );
}
