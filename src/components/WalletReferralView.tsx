import React, { useEffect, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, Copy, Check, ShieldCheck, Users, Wallet } from 'lucide-react';
import { optionalAuthFetch } from '../lib/firebase.ts';
import type { LedgerEntryDTO, WithdrawalDTO } from './admin/adminTypes.ts';

interface ReferralProfileDTO {
  referralCode: string;
  referredByCode: string;
  totalEarned: number;
  pendingCommission: number;
  availableCommission: number;
  lockedCommission: number;
  withdrawnCommission: number;
}

export function WalletReferralView({
  guestId,
  isSignedIn,
  walletBalance,
  onRequireSignIn,
}: {
  guestId: string;
  isSignedIn: boolean;
  walletBalance: number;
  onRequireSignIn: () => void;
}) {
  const [profile, setProfile] = useState<ReferralProfileDTO | null>(null);
  const [withdrawals, setWithdrawals] = useState<WithdrawalDTO[]>([]);
  const [ledgers, setLedgers] = useState<LedgerEntryDTO[]>([]);
  const [copied, setCopied] = useState(false);
  const [applyCode, setApplyCode] = useState('');
  const [wdMethod, setWdMethod] = useState<'bkash' | 'nagad' | 'bank'>('bkash');
  const [wdSource, setWdSource] = useState<'wallet' | 'referral_commission'>('wallet');
  const [wdAccount, setWdAccount] = useState('');
  const [wdName, setWdName] = useState('');
  const [wdAmount, setWdAmount] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const loadData = async () => {
    try {
      const res = await optionalAuthFetch('/api/platform/referrals/me', {
        headers: { 'x-guest-id': guestId },
      });
      const d = await res.json();
      if (res.ok) {
        setProfile(d.profile || null);
        setWithdrawals(d.withdrawals || []);
        setLedgers(d.ledgers || []);
      }
    } catch {
      // handled silently
    }
  };

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isSignedIn, guestId]);

  const handleCopy = () => {
    if (!profile?.referralCode) return;
    navigator.clipboard?.writeText(profile.referralCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleApplyRef = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg('');
    setErr('');
    const res = await optionalAuthFetch('/api/platform/referrals/apply', {
      method: 'POST',
      headers: { 'x-guest-id': guestId },
      body: JSON.stringify({ referralCode: applyCode, guestId }),
    });
    const d = await res.json();
    if (!res.ok) return setErr(d.error || 'কোড যুক্ত করা যায়নি।');
    setProfile(d.profile);
    setApplyCode('');
    setMsg('রেফারেল কোড সফলভাবে যুক্ত হয়েছে।');
  };

  const handleWithdraw = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg('');
    setErr('');
    if (!isSignedIn) {
      onRequireSignIn();
      return;
    }
    const res = await optionalAuthFetch('/api/platform/withdrawals', {
      method: 'POST',
      body: JSON.stringify({
        method: wdMethod,
        sourceType: wdSource,
        accountNumber: wdAccount,
        accountName: wdName,
        amount: Number(wdAmount),
      }),
    });
    const d = await res.json();
    if (!res.ok) return setErr(d.error || 'উত্তোলন অনুরোধ জমা হয়নি।');
    setWdAmount('');
    setWdAccount('');
    setMsg(`উত্তোলন অনুরোধ ${d.withdrawal.requestCode} জমা হয়েছে (প্রসেসিং লক্ষ্য: ${d.withdrawal.processingTarget})।`);
    await loadData();
  };

  return (
    <section className="space-y-5">
      {msg && <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-xs font-semibold text-emerald-900">{msg}</div>}
      {err && <div className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-2.5 text-xs font-semibold text-rose-900">{err}</div>}

      {/* Read-only Security Wallet Card */}
      <div className="rounded-3xl bg-gradient-to-br from-[#8E1B31] to-[#5C0E1E] text-white p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs text-rose-100">
            <ShieldCheck className="w-4 h-4" /> যাচাইকৃত ডিজিটাল ওয়ালেট (রিড-অনলি ব্যালেন্স)
          </div>
          <div className="text-3xl font-bold font-mono tabular-nums">৳ {walletBalance.toLocaleString('en-US')}.00</div>
          <p className="text-[11px] text-rose-100/80">ব্যালেন্স কেবল যাচাইকৃত লেনদেন বা অনুমোদিত সমন্বয়ের মাধ্যমে পরিবর্তিত হয়।</p>
        </div>
        {profile && (
          <div className="bg-white/15 border border-white/20 rounded-2xl p-4 space-y-1.5 shrink-0">
            <div className="text-[11px] text-rose-100 flex items-center gap-1"><Users className="w-3.5 h-3.5" /> আপনার স্থায়ী রেফারেল আইডি</div>
            <div className="flex items-center gap-2">
              <span className="font-mono font-bold text-base tracking-wider">{profile.referralCode}</span>
              <button type="button" onClick={handleCopy} className="p-1.5 rounded-lg bg-white/20 hover:bg-white/30">
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Referral Commission Breakdown */}
      {profile && (
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {[
            ['মোট অর্জিত', profile.totalEarned],
            ['পেন্ডিং', profile.pendingCommission],
            ['উত্তোলনযোগ্য', profile.availableCommission],
            ['লকড', profile.lockedCommission],
            ['উত্তোলিত', profile.withdrawnCommission],
          ].map(([label, val]) => (
            <div key={String(label)} className="bg-white rounded-2xl border border-slate-200 p-3.5">
              <div className="text-[11px] text-slate-500 font-semibold">{label}</div>
              <div className="text-lg font-bold font-mono text-slate-900 mt-0.5">৳{val}</div>
            </div>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Withdrawal Form */}
        <form onSubmit={handleWithdraw} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Wallet className="w-4 h-4 text-[#8E1B31]" /> টাকা উত্তোলনের অনুরোধ (২৪–৭২ ঘণ্টা)
          </h3>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <select value={wdSource} onChange={(e) => setWdSource(e.target.value === 'referral_commission' ? 'referral_commission' : 'wallet')} className="rounded-xl border border-slate-300 px-3 py-2 bg-white">
              <option value="wallet">ডিজিটাল ওয়ালেট</option>
              <option value="referral_commission">রেফারেল কমিশন</option>
            </select>
            <select value={wdMethod} onChange={(e) => setWdMethod(e.target.value as 'bkash' | 'nagad' | 'bank')} className="rounded-xl border border-slate-300 px-3 py-2 bg-white">
              <option value="bkash">bKash</option>
              <option value="nagad">Nagad</option>
              <option value="bank">Bank Transfer</option>
            </select>
            <input value={wdAccount} onChange={(e) => setWdAccount(e.target.value)} placeholder="অ্যাকাউন্ট / মোবাইল নম্বর" className="rounded-xl border border-slate-300 px-3 py-2 font-mono" required />
            <input value={wdName} onChange={(e) => setWdName(e.target.value)} placeholder="অ্যাকাউন্টধারীর নাম" className="rounded-xl border border-slate-300 px-3 py-2" required />
          </div>
          <input type="number" min={50} value={wdAmount} onChange={(e) => setWdAmount(e.target.value)} placeholder="উত্তোলনের পরিমাণ (সর্বনিম্ন ৳৫০)" className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-mono" required />
          <button type="submit" className="w-full py-2.5 rounded-xl bg-[#8E1B31] text-white text-xs font-bold">
            {isSignedIn ? 'উত্তোলন অনুরোধ জমা দিন' : 'সাইন ইন করে অনুরোধ জমা দিন'}
          </button>
        </form>

        {/* Apply Referral Code + History */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
          {!profile?.referredByCode ? (
            <form onSubmit={handleApplyRef} className="space-y-2.5">
              <h3 className="text-sm font-bold text-slate-900">রেফারেল কোড ব্যবহার করুন</h3>
              <div className="flex gap-2">
                <input value={applyCode} onChange={(e) => setApplyCode(e.target.value)} placeholder="PR360-XXXXXXXX" className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs font-mono uppercase" />
                <button type="submit" className="px-4 py-2 rounded-xl bg-[#0F766E] text-white text-xs font-bold">যুক্ত করুন</button>
              </div>
              <p className="text-[11px] text-slate-500">সেল্ফ-রেফারেল ও ডুপ্লিকেট কমিশন স্বয়ংক্রিয়ভাবে ব্লক করা হয়।</p>
            </form>
          ) : (
            <div className="rounded-xl bg-teal-50 border border-teal-200 p-3 text-xs text-teal-900 font-semibold">
              রেফারকৃত কোড: <span className="font-mono">{profile.referredByCode}</span>
            </div>
          )}

          <div className="space-y-2">
            <h4 className="text-xs font-bold text-slate-800">উত্তোলন অনুরোধসমূহ ({withdrawals.length})</h4>
            <div className="space-y-1.5 max-h-40 overflow-y-auto text-xs">
              {withdrawals.length === 0 ? (
                <p className="text-slate-400">কোনো অনুরোধ নেই।</p>
              ) : (
                withdrawals.map((w) => (
                  <div key={w.id} className="flex items-center justify-between border border-slate-100 rounded-xl px-3 py-2">
                    <div>
                      <div className="font-mono font-bold">{w.requestCode} · ৳{w.netAmount}</div>
                      <div className="text-[10px] text-slate-500 uppercase">{w.method} · {w.accountNumber}</div>
                    </div>
                    <span className="px-2 py-0.5 rounded bg-slate-100 text-[10px] font-bold uppercase">{w.status}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Immutable Ledger Entries for this user */}
      {ledgers.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
          <h3 className="text-xs font-bold text-slate-900">যাচাইকৃত লেজার ইতিহাস</h3>
          <div className="divide-y divide-slate-100 text-xs">
            {ledgers.slice(0, 15).map((l) => (
              <div key={l.id} className="py-2 flex items-center justify-between gap-2">
                <div>
                  <div className="font-semibold text-slate-900">{l.reason || l.ledgerType}</div>
                  <div className="text-[10px] font-mono text-slate-400">{l.entryRef}</div>
                </div>
                <span className={`font-mono font-bold inline-flex items-center gap-0.5 ${l.direction === 'credit' ? 'text-emerald-700' : 'text-rose-700'}`}>
                  {l.direction === 'credit' ? <ArrowDownLeft className="w-3.5 h-3.5" /> : <ArrowUpRight className="w-3.5 h-3.5" />}
                  ৳{l.amount}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
