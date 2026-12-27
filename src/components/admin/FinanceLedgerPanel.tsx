import React, { useEffect, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, RotateCcw, ShieldAlert, Wallet } from 'lucide-react';
import { optionalAuthFetch } from '../../lib/firebase.ts';
import type { LedgerEntryDTO, LedgerSummaryDTO, WithdrawalDTO } from './adminTypes.ts';

const LEDGER_LABELS: Record<string, string> = {
  company_payment: 'Company Payment Ledger',
  platform_master: 'Platform Master Ledger',
  customer_wallet: 'Customer Digital Wallet Ledger',
  referral_commission: 'Referral Commission Ledger',
  withdrawal_payout: 'Withdrawal / Payout Ledger',
  refund_adjustment: 'Refund & Adjustment Ledger',
};

interface AdminUserRow {
  uid: string;
  email: string;
  displayName: string;
  walletBalance: number;
  role: string;
}

export function FinanceLedgerPanel({
  mode,
}: {
  mode: 'ledgers' | 'wallet' | 'referrals' | 'withdrawals';
}) {
  const [ledgerType, setLedgerType] = useState<string>('all');
  const [entries, setEntries] = useState<LedgerEntryDTO[]>([]);
  const [summary, setSummary] = useState<LedgerSummaryDTO[]>([]);
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [withdrawals, setWithdrawals] = useState<WithdrawalDTO[]>([]);
  const [refRules, setRefRules] = useState({
    commissionPercent: 5,
    minOrderAmount: 100,
    lockDays: 7,
    maxCommissionPerOrder: 5000,
    active: true,
  });

  // Admin Wallet Adjustment form
  const [adjUid, setAdjUid] = useState('');
  const [adjDir, setAdjDir] = useState<'credit' | 'debit'>('credit');
  const [adjAmt, setAdjAmt] = useState('');
  const [adjReason, setAdjReason] = useState('');
  const [adjConfirm, setAdjConfirm] = useState(false);

  // Withdrawal action state
  const [trxInputs, setTrxInputs] = useState<Record<number, string>>({});
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const loadAll = async () => {
    setErr('');
    try {
      const [ledRes, wdRes, refRes] = await Promise.all([
        optionalAuthFetch(`/api/platform/ledgers${ledgerType !== 'all' ? `?type=${encodeURIComponent(ledgerType)}` : ''}`),
        optionalAuthFetch('/api/platform/withdrawals'),
        optionalAuthFetch('/api/platform/referrals/rules'),
      ]);
      const [ledData, wdData, refData] = await Promise.all([ledRes.json(), wdRes.json(), refRes.json()]);
      if (ledRes.ok) {
        setEntries(ledData.entries || []);
        setSummary(ledData.summary || []);
        setUsers(ledData.users || []);
        if (!adjUid && ledData.users?.[0]?.uid) setAdjUid(ledData.users[0].uid);
      }
      if (wdRes.ok) setWithdrawals(wdData.withdrawals || []);
      if (refRes.ok && refData.rules) setRefRules(refData.rules);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'আর্থিক তথ্য লোড করা যায়নি।');
    }
  };

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ledgerType, mode]);

  const handleAdjustWallet = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg('');
    setErr('');
    try {
      const res = await optionalAuthFetch('/api/platform/wallet/adjust', {
        method: 'POST',
        body: JSON.stringify({
          userUid: adjUid,
          direction: adjDir,
          amount: Number(adjAmt),
          reason: adjReason,
          confirmed: adjConfirm,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'সমন্বয় ব্যর্থ হয়েছে');
      setMsg(`সমন্বয় সম্পন্ন! রেফারেন্স: ${data.entry.entryRef} (পূর্ববর্তী ৳${data.entry.previousBalance} → নতুন ৳${data.entry.newBalance})`);
      setAdjAmt('');
      setAdjReason('');
      setAdjConfirm(false);
      await loadAll();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'সমন্বয় ব্যর্থ');
    } finally {
      setBusy(false);
    }
  };

  const handleReverseEntry = async (id: number) => {
    const reason = window.prompt('রিভার্সালের সুস্পষ্ট কারণ লিখুন (ন্যূনতম ৫ অক্ষর):');
    if (!reason || reason.trim().length < 5) return;
    setErr('');
    try {
      const res = await optionalAuthFetch(`/api/platform/ledgers/${id}/reverse`, {
        method: 'POST',
        body: JSON.stringify({ reason: reason.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'রিভার্সাল ব্যর্থ');
      setMsg(`রিভার্সাল এন্ট্রি তৈরি হয়েছে: ${data.reversal.entryRef}`);
      await loadAll();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'রিভার্সাল ব্যর্থ');
    }
  };

  const handleSaveRefRules = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr('');
    try {
      const res = await optionalAuthFetch('/api/platform/referrals/rules', {
        method: 'PUT',
        body: JSON.stringify(refRules),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'সেভ ব্যর্থ');
      setMsg('রেফারেল কমিশন নিয়মাবলি আপডেট হয়েছে (সেল্ফ-রেফারেল স্থায়ীভাবে নিষিদ্ধ)।');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'সেভ ব্যর্থ');
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateWithdrawal = async (id: number, status: string) => {
    setErr('');
    setMsg('');
    const payoutReference = (trxInputs[id] || '').trim();
    if (status === 'paid' && !payoutReference) {
      setErr('Paid করার আগে পেমেন্ট রেফারেন্স / TrxID লিখুন।');
      return;
    }
    try {
      const res = await optionalAuthFetch(`/api/platform/withdrawals/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status, payoutReference }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'স্ট্যাটাস আপডেট ব্যর্থ');
      setMsg(`অনুরোধ ${data.withdrawal.requestCode} → ${status}`);
      await loadAll();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'আপডেট ব্যর্থ');
    }
  };

  return (
    <div className="space-y-5">
      {msg && <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-xs font-semibold text-emerald-900">{msg}</div>}
      {err && <div className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-2.5 text-xs font-semibold text-rose-900">{err}</div>}

      {/* 6 Separate Ledger Summary Cards */}
      {(mode === 'ledgers' || mode === 'wallet') && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {Object.entries(LEDGER_LABELS).map(([key, label]) => {
            const s = summary.find((x) => x.ledgerType === key) || { credits: 0, debits: 0, entries: 0 };
            return (
              <button
                key={key}
                type="button"
                onClick={() => setLedgerType(ledgerType === key ? 'all' : key)}
                className={`text-left rounded-2xl border p-4 transition-colors ${
                  ledgerType === key ? 'border-[#8E1B31] bg-rose-50/40' : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wide">{label}</div>
                <div className="mt-2 flex items-baseline justify-between font-mono text-sm">
                  <span className="text-emerald-700 font-bold">+৳{s.credits.toLocaleString('en-US')}</span>
                  <span className="text-rose-700 font-bold">-৳{s.debits.toLocaleString('en-US')}</span>
                </div>
                <div className="text-[10px] text-slate-400 mt-1">{s.entries} immutable entries</div>
              </button>
            );
          })}
        </div>
      )}

      {/* Super Admin Wallet Adjustment Form */}
      {mode === 'wallet' && (
        <form onSubmit={handleAdjustWallet} className="bg-white rounded-2xl border border-rose-200 p-5 space-y-4">
          <div className="flex items-start gap-2.5">
            <ShieldAlert className="w-5 h-5 text-rose-700 shrink-0 mt-0.5" />
            <div>
              <h3 className="text-sm font-bold text-slate-900">সুপার অ্যাডমিন ওয়ালেট সমন্বয় (অডিটেড ও ইমিউটেবল)</h3>
              <p className="text-xs text-slate-500">কাস্টমার বা ডিলার কখনোই নিজের ব্যালেন্স বদলাতে পারবে না। প্রতিটি সমন্বয়ের পূর্ববর্তী ও নতুন ব্যালেন্স এবং কারণ স্থায়ী লেজারে সংরক্ষিত হয়।</p>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
            <select value={adjUid} onChange={(e) => setAdjUid(e.target.value)} className="rounded-xl border border-slate-300 px-3 py-2 bg-white sm:col-span-2" required>
              {users.map((u) => (
                <option key={u.uid} value={u.uid}>{u.displayName} ({u.email}) — ৳{u.walletBalance}</option>
              ))}
            </select>
            <select value={adjDir} onChange={(e) => setAdjDir(e.target.value === 'debit' ? 'debit' : 'credit')} className="rounded-xl border border-slate-300 px-3 py-2 bg-white">
              <option value="credit">Credit (+ যোগ করুন)</option>
              <option value="debit">Debit (- কর্তন করুন)</option>
            </select>
            <input type="number" min={1} value={adjAmt} onChange={(e) => setAdjAmt(e.target.value)} placeholder="পরিমাণ (BDT)" className="rounded-xl border border-slate-300 px-3 py-2 font-mono" required />
          </div>
          <input value={adjReason} onChange={(e) => setAdjReason(e.target.value)} placeholder="বাধ্যতামূলক কারণ (যেমন: Verified bKash TrxID manual reconciliation...)" className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs" required />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-800">
              <input type="checkbox" checked={adjConfirm} onChange={(e) => setAdjConfirm(e.target.checked)} />
              আমি নিশ্চিত যে এই আর্থিক সমন্বয়টি যাচাইকৃত ও সঠিক
            </label>
            <button type="submit" disabled={busy || !adjConfirm} className="px-5 py-2 rounded-xl bg-[#8E1B31] text-white text-xs font-bold disabled:opacity-50 flex items-center gap-1.5">
              <Wallet className="w-3.5 h-3.5" /> সমন্বয় সম্পন্ন করুন
            </button>
          </div>
        </form>
      )}

      {/* Referral Rules */}
      {mode === 'referrals' && (
        <form onSubmit={handleSaveRefRules} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 max-w-2xl">
          <h3 className="text-base font-bold text-slate-900">রেফারেল ও কমিশন নিয়মাবলি</h3>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <label className="space-y-1">
              <span className="font-semibold text-slate-600">কমিশন হার (%)</span>
              <input type="number" min={0} max={50} value={refRules.commissionPercent} onChange={(e) => setRefRules({ ...refRules, commissionPercent: Number(e.target.value) })} className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono" />
            </label>
            <label className="space-y-1">
              <span className="font-semibold text-slate-600">ন্যূনতম অর্ডার (৳)</span>
              <input type="number" min={0} value={refRules.minOrderAmount} onChange={(e) => setRefRules({ ...refRules, minOrderAmount: Number(e.target.value) })} className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono" />
            </label>
            <label className="space-y-1">
              <span className="font-semibold text-slate-600">লক পিরিয়ড (দিন)</span>
              <input type="number" min={0} max={90} value={refRules.lockDays} onChange={(e) => setRefRules({ ...refRules, lockDays: Number(e.target.value) })} className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono" />
            </label>
            <label className="space-y-1">
              <span className="font-semibold text-slate-600">সর্বোচ্চ কমিশন / অর্ডার (৳)</span>
              <input type="number" min={0} value={refRules.maxCommissionPerOrder} onChange={(e) => setRefRules({ ...refRules, maxCommissionPerOrder: Number(e.target.value) })} className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono" />
            </label>
          </div>
          <label className="flex items-center gap-2 text-xs font-semibold text-slate-800">
            <input type="checkbox" checked={refRules.active} onChange={(e) => setRefRules({ ...refRules, active: e.target.checked })} />
            রেফারেল কমিশন চালু রাখুন (সেল্ফ-রেফারেল ও ডুপ্লিকেট কমিশন সর্বদা ব্লক)
          </label>
          <button type="submit" disabled={busy} className="px-5 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold">নিয়ম সেভ করুন</button>
        </form>
      )}

      {/* Withdrawal & Payout Queue */}
      {mode === 'withdrawals' && (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="p-3">কোড / তারিখ</th>
                <th className="p-3">ব্যবহারকারী ও মাধ্যম</th>
                <th className="p-3">পরিমাণ</th>
                <th className="p-3">স্ট্যাটাস</th>
                <th className="p-3">TrxID / রেফারেন্স</th>
                <th className="p-3 text-right">পদক্ষেপ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {withdrawals.length === 0 ? (
                <tr><td colSpan={6} className="p-8 text-center text-slate-400">কোনো উত্তোলন অনুরোধ নেই।</td></tr>
              ) : (
                withdrawals.map((w) => (
                  <tr key={w.id}>
                    <td className="p-3 font-mono">{w.requestCode}</td>
                    <td className="p-3">
                      <div className="font-bold text-slate-900">{w.userName}</div>
                      <div className="text-[11px] text-slate-500 uppercase">{w.method} · {w.accountNumber}</div>
                    </td>
                    <td className="p-3 font-mono font-bold text-slate-900">৳{w.netAmount}</td>
                    <td className="p-3">
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-100 text-slate-800 uppercase">{w.status}</span>
                    </td>
                    <td className="p-3">
                      {w.payoutReference ? (
                        <span className="font-mono text-emerald-700">{w.payoutReference}</span>
                      ) : (
                        <input
                          value={trxInputs[w.id] || ''}
                          onChange={(e) => setTrxInputs((p) => ({ ...p, [w.id]: e.target.value }))}
                          placeholder="Paid TrxID লিখুন"
                          className="rounded-lg border border-slate-300 px-2 py-1 text-[11px] font-mono w-36"
                        />
                      )}
                    </td>
                    <td className="p-3 text-right space-x-1 whitespace-nowrap">
                      {w.status === 'requested' && (
                        <button type="button" onClick={() => handleUpdateWithdrawal(w.id, 'under_review')} className="px-2.5 py-1 rounded-lg bg-amber-100 text-amber-900 font-bold text-[10px]">Review</button>
                      )}
                      {(w.status === 'requested' || w.status === 'under_review') && (
                        <button type="button" onClick={() => handleUpdateWithdrawal(w.id, 'approved')} className="px-2.5 py-1 rounded-lg bg-blue-100 text-blue-900 font-bold text-[10px]">Approve</button>
                      )}
                      {(w.status === 'approved' || w.status === 'processing') && (
                        <button type="button" onClick={() => handleUpdateWithdrawal(w.id, 'paid')} className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-bold text-[10px]">Mark Paid</button>
                      )}
                      {w.status !== 'paid' && w.status !== 'rejected' && (
                        <button type="button" onClick={() => handleUpdateWithdrawal(w.id, 'rejected')} className="px-2.5 py-1 rounded-lg bg-rose-100 text-rose-800 font-bold text-[10px]">Reject</button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Immutable Ledger Table */}
      {(mode === 'ledgers' || mode === 'wallet') && (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
          <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
            <h3 className="text-xs font-bold text-slate-900">
              {ledgerType === 'all' ? 'সকল ইমিউটেবল লেজার এন্ট্রি' : LEDGER_LABELS[ledgerType]}
            </h3>
            {ledgerType !== 'all' && (
              <button type="button" onClick={() => setLedgerType('all')} className="text-[11px] font-semibold text-[#8E1B31]">সব দেখান</button>
            )}
          </div>
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="p-3">Ref / Ledger</th>
                <th className="p-3">User / Admin</th>
                <th className="p-3">Amount</th>
                <th className="p-3">Prev → New</th>
                <th className="p-3">Reason</th>
                <th className="p-3 text-right">Reversal</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {entries.length === 0 ? (
                <tr><td colSpan={6} className="p-8 text-center text-slate-400">এখনো কোনো লেজার এন্ট্রি রেকর্ড হয়নি।</td></tr>
              ) : (
                entries.map((e) => (
                  <tr key={e.id}>
                    <td className="p-3">
                      <div className="font-mono font-bold text-slate-900">{e.entryRef}</div>
                      <div className="text-[10px] text-slate-500">{e.ledgerType}</div>
                    </td>
                    <td className="p-3 text-[11px]">
                      <div className="font-mono truncate max-w-[140px]">{e.userUid}</div>
                      <div className="text-slate-400">by {e.adminUid.slice(0, 12)}</div>
                    </td>
                    <td className={`p-3 font-mono font-bold ${e.direction === 'credit' ? 'text-emerald-700' : 'text-rose-700'}`}>
                      <span className="inline-flex items-center gap-0.5">
                        {e.direction === 'credit' ? <ArrowDownLeft className="w-3.5 h-3.5" /> : <ArrowUpRight className="w-3.5 h-3.5" />}
                        ৳{e.amount}
                      </span>
                    </td>
                    <td className="p-3 font-mono text-[11px] text-slate-600">৳{e.previousBalance} → ৳{e.newBalance}</td>
                    <td className="p-3 max-w-[240px] text-slate-700">{e.reason}</td>
                    <td className="p-3 text-right">
                      {!e.reversalOfId && (
                        <button
                          type="button"
                          onClick={() => handleReverseEntry(e.id)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-bold"
                        >
                          <RotateCcw className="w-3 h-3" /> রিভার্স
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
