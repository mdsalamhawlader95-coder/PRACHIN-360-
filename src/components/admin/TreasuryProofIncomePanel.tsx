import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Coins,
  FileCheck2,
  RefreshCw,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import { optionalAuthFetch } from '../../lib/firebase.ts';

interface AdminUserOption {
  uid: string;
  email: string;
  displayName: string;
}

interface IncomePeriodSummary {
  labelBn: string;
  days: number;
  inflowPoints: number;
  outflowPoints: number;
  netFlowPoints: number;
  netReservePoints?: number;
  orderSalesBdt: number;
  transactionCount: number;
  bySourceType: Record<string, number>;
}

interface PendingRefillRequest {
  id: string;
  currentBalancePoints?: number;
  vaultBalanceAtTrigger?: number;
  thresholdPoints: number;
  recommendedRefillPoints?: number;
  createdAt?: string;
  triggeredAt?: string;
  status: string;
}

export function TreasuryProofIncomePanel({ users }: { users: AdminUserOption[] }) {
  const [vaultBalance, setVaultBalance] = useState<number>(0);
  const [incomePeriods, setIncomePeriods] = useState<Record<string, IncomePeriodSummary>>({});
  const [lastRollupAt, setLastRollupAt] = useState<string>('');
  const [thresholdInput, setThresholdInput] = useState('10000000');
  const [reservePoolPoints, setReservePoolPoints] = useState<number>(0);
  const [maxRefillCap, setMaxRefillCap] = useState<number>(0);
  const [pendingRefills, setPendingRefills] = useState<PendingRefillRequest[]>([]);

  // Signup & Bonus Policy controls
  const [assistedEnabled, setAssistedEnabled] = useState(true);
  const [bonusEnabled, setBonusEnabled] = useState(true);
  const [bonusPoints, setBonusPoints] = useState('10');

  // Mandatory Source Proof Mint/Adjustment form
  const [mintTargetUid, setMintTargetUid] = useState(users[0]?.uid || '');
  const [mintDirection, setMintDirection] = useState<'credit' | 'debit'>('credit');
  const [mintPoints, setMintPoints] = useState('');
  const [sourceType, setSourceType] = useState('product_sale');
  const [businessUnit, setBusinessUnit] = useState('Prachin Super Shop');
  const [paymentMethod, setPaymentMethod] = useState('Bank Transfer');
  const [referenceNo, setReferenceNo] = useState('');
  const [proofNote, setProofNote] = useState('');

  // Refill approval state
  const [refillPoints, setRefillPoints] = useState('5000000');
  const [refillVoucher, setRefillVoucher] = useState('');
  const [refillNote, setRefillNote] = useState('Verified Board Capital Refill Deposit');

  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  useEffect(() => {
    if (!mintTargetUid && users[0]?.uid) setMintTargetUid(users[0].uid);
  }, [users, mintTargetUid]);

  const loadData = async () => {
    try {
      const [incRes, repRes, polRes] = await Promise.all([
        optionalAuthFetch('/api/platform/treasury/income-summary'),
        optionalAuthFetch('/api/platform/treasury/replenishment'),
        optionalAuthFetch('/api/platform/accounts/signup-policy'),
      ]);
      if (incRes.ok) {
        const d = await incRes.json();
        setVaultBalance(Number(d.treasuryBalancePoints || 0));
        setIncomePeriods(d.periods || {});
        setLastRollupAt(String(d.lastUpdatedAt || d.generatedAt || ''));
      }
      if (repRes.ok) {
        const r = await repRes.json();
        setThresholdInput(String(r.thresholdPoints || 10000000));
        setReservePoolPoints(Number(r.approvedReservePoolPoints || 0));
        setMaxRefillCap(Number(r.maxRefillCapPoints || 0));
        setPendingRefills(r.pendingRefillRequests || []);
      }
      if (polRes.ok) {
        const p = await polRes.json();
        if (p.policy) {
          setAssistedEnabled(Boolean(p.policy.assistedSignupEnabled));
          setBonusEnabled(Boolean(p.policy.signupBonusEnabled));
          setBonusPoints(String(p.policy.signupBonusPoints ?? 10));
        }
      }
    } catch {
      // ignore initial auth load warnings if non-root
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  const handleSaveSignupPolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr('');
    setMsg('');
    try {
      const res = await optionalAuthFetch('/api/platform/accounts/signup-policy', {
        method: 'PATCH',
        body: JSON.stringify({
          assistedSignupEnabled: assistedEnabled,
          signupBonusEnabled: bonusEnabled,
          signupBonusPoints: Number(bonusPoints) || 0,
        }),
      });
      const d = await res.json();
      if (!res.ok) return setErr(d.error || 'সাইনআপ নীতি আপডেট ব্যর্থ হয়েছে।');
      setMsg('অ্যাকাউন্ট সাইনআপ ও ওয়েলকাম বোনাস নীতি আপডেট হয়েছে।');
    } finally {
      setBusy(false);
    }
  };

  const handleSourceProofMint = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr('');
    setMsg('');
    try {
      const idemKey = `MINT-${Date.now()}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
      const res = await optionalAuthFetch('/api/platform/treasury/mint-adjustment', {
        method: 'POST',
        headers: { 'Idempotency-Key': idemKey },
        body: JSON.stringify({
          targetUid: mintTargetUid,
          direction: mintDirection,
          points: Number(mintPoints),
          sourceType,
          businessUnit,
          paymentMethod,
          referenceNo,
          note: proofNote,
        }),
      });
      const d = await res.json();
      if (!res.ok) return setErr(d.error || 'Source Proof যাচাই ব্যর্থ হয়েছে।');
      setMintPoints('');
      setReferenceNo('');
      setProofNote('');
      setMsg(`সোর্স প্রুফসহ ${d.amount} পয়েন্ট ${d.direction === 'credit' ? 'জমা' : 'সমন্বয়'} সম্পন্ন (${d.entryRef})।`);
      await loadData();
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateThreshold = async () => {
    setBusy(true);
    setErr('');
    setMsg('');
    try {
      const res = await optionalAuthFetch('/api/platform/treasury/replenishment/config', {
        method: 'PATCH',
        body: JSON.stringify({ thresholdPoints: Number(thresholdInput) }),
      });
      const d = await res.json();
      if (!res.ok) return setErr(d.error || 'থ্রেশহোল্ড আপডেট করা যায়নি।');
      setMsg(`ট্রেজারি লো-ব্যালেন্স থ্রেশহোল্ড ${d.thresholdPoints} পয়েন্টে আপডেট হয়েছে।`);
      await loadData();
    } finally {
      setBusy(false);
    }
  };

  const handleApproveRefill = async (reqId: string) => {
    if (!refillVoucher.trim()) {
      setErr('রিফিল অনুমোদনের জন্য বাস্তব ব্যাংক/ভাউচার Reference নম্বর দিন।');
      return;
    }
    setBusy(true);
    setErr('');
    setMsg('');
    try {
      const idemKey = `REFILL-${Date.now()}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
      const res = await optionalAuthFetch(`/api/platform/treasury/replenishment/${encodeURIComponent(reqId)}/approve`, {
        method: 'POST',
        headers: { 'Idempotency-Key': idemKey },
        body: JSON.stringify({
          points: Number(refillPoints),
          sourceType: 'investment',
          businessUnit: 'Company Central Treasury Reserve',
          paymentMethod: 'Bank Deposit',
          referenceNo: refillVoucher.trim(),
          note: refillNote.trim(),
        }),
      });
      const d = await res.json();
      if (!res.ok) return setErr(d.error || 'রিফিল অনুমোদন ব্যর্থ হয়েছে।');
      setRefillVoucher('');
      setMsg(`ট্রেজারি রিফিল অনুমোদিত! নতুন ভল্ট ব্যালেন্স: ${Number(d.treasuryBalancePoints).toLocaleString('en-US')} পয়েন্ট।`);
      await loadData();
    } finally {
      setBusy(false);
    }
  };

  const periodOrder = ['daily', 'weekly', 'monthly', 'quarterly', 'halfYearly', 'nineMonths', 'annual'];

  return (
    <div className="space-y-5">
      {msg && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-900 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{msg}</span>
        </div>
      )}
      {err && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-900">
          {err}
        </div>
      )}

      {/* 1. Super Admin Account Signup & Treasury Welcome Bonus Toggle */}
      <form onSubmit={handleSaveSignupPolicy} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <UserPlus className="w-4 h-4 text-[#0F766E]" /> নতুন অ্যাকাউন্ট খোলা ও ওয়েলকাম বোনাস নিয়ন্ত্রণ
            </h3>
            <p className="text-[11px] text-slate-500">
              পেইড SMS OTP ছাড়াই সাধারণ ও অ্যাসিস্টেড সাইনআপ পরিচালনা করুন। প্রতিটি বোনাস সেন্ট্রাল ট্রেজারি থেকে Idempotency-Key সহ কাটা হয়।
            </p>
          </div>
          <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-[10px] font-bold text-slate-700">
            Paid SMS OTP: OFF
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs pt-1">
          <label className="flex items-center gap-2 font-semibold text-slate-800 cursor-pointer">
            <input
              type="checkbox"
              checked={assistedEnabled}
              onChange={(e) => setAssistedEnabled(e.target.checked)}
            />
            অ্যাসিস্টেড সাইনআপ ("অ্যাকাউন্ট খুলুন") চালু রাখুন
          </label>
          <label className="flex items-center gap-2 font-semibold text-slate-800 cursor-pointer">
            <input
              type="checkbox"
              checked={bonusEnabled}
              onChange={(e) => setBonusEnabled(e.target.checked)}
            />
            সাইনআপ বোনাস চালু রাখুন
          </label>
          <div className="flex items-center gap-1.5">
            <span className="text-slate-600 font-semibold">বোনাস (পয়েন্ট):</span>
            <input
              type="number"
              min={0}
              max={500}
              value={bonusPoints}
              onChange={(e) => setBonusPoints(e.target.value)}
              className="w-20 rounded-lg border border-slate-300 px-2 py-1 font-mono font-bold"
            />
          </div>
          <button
            type="submit"
            disabled={busy}
            className="px-4 py-1.5 rounded-xl bg-slate-900 text-white font-bold disabled:opacity-50"
          >
            নীতি সেভ করুন
          </button>
        </div>
      </form>

      {/* 2. Mandatory Source Proof Deposit / Point Mint */}
      <form onSubmit={handleSourceProofMint} className="bg-white rounded-2xl border border-emerald-200 p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <FileCheck2 className="w-4 h-4 text-[#0F766E]" /> ট্রেজারি Mint / ম্যানুয়াল পয়েন্ট জমা (বাধ্যতামূলক Source Proof)
            </h3>
            <p className="text-[11px] text-slate-500">
              উৎস (Source Type), ফান্ড/ব্যবসা, পেমেন্ট মাধ্যম, ভাউচার রেফারেন্স এবং নোট ছাড়া সিস্টেম কোনো পয়েন্ট জমা গ্রহণ করবে না।
            </p>
          </div>
          <span className="px-3 py-1 rounded-xl bg-emerald-50 border border-emerald-200 font-mono text-xs font-bold text-emerald-900">
            সেন্ট্রাল ভল্ট: {vaultBalance.toLocaleString('en-US')} Pts
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <select
            value={mintTargetUid}
            onChange={(e) => setMintTargetUid(e.target.value)}
            className="rounded-xl border border-slate-300 px-3 py-2 bg-white"
            required
          >
            {users.map((u) => (
              <option key={u.uid} value={u.uid}>
                {u.displayName} ({u.email})
              </option>
            ))}
          </select>
          <select
            value={mintDirection}
            onChange={(e) => setMintDirection(e.target.value === 'debit' ? 'debit' : 'credit')}
            className="rounded-xl border border-slate-300 px-3 py-2 bg-white"
          >
            <option value="credit">Credit (+ পয়েন্ট জমা / Mint)</option>
            <option value="debit">Debit (- Clawback / সমন্বয়)</option>
          </select>
          <input
            type="number"
            min={1}
            value={mintPoints}
            onChange={(e) => setMintPoints(e.target.value)}
            placeholder="পয়েন্টের পরিমাণ"
            className="rounded-xl border border-slate-300 px-3 py-2 font-mono"
            required
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
          <select
            value={sourceType}
            onChange={(e) => setSourceType(e.target.value)}
            className="rounded-xl border border-slate-300 px-3 py-2 bg-white"
          >
            <option value="product_sale">বিক্রয় খাত (product_sale)</option>
            <option value="investment">বিনিয়োগ / মূলধন (investment)</option>
            <option value="service_income">সার্ভিস আয় (service_income)</option>
            <option value="vendor_settlement">ভেন্ডর সেটেলমেন্ট (vendor_settlement)</option>
            <option value="bank_deposit">ব্যাংক জমা (bank_deposit)</option>
          </select>
          <input
            value={businessUnit}
            onChange={(e) => setBusinessUnit(e.target.value)}
            placeholder="ফান্ড / ব্যবসার নাম"
            className="rounded-xl border border-slate-300 px-3 py-2"
            required
          />
          <input
            value={paymentMethod}
            onChange={(e) => setPaymentMethod(e.target.value)}
            placeholder="পেমেন্ট মাধ্যম (bKash/Bank)"
            className="rounded-xl border border-slate-300 px-3 py-2"
            required
          />
          <input
            value={referenceNo}
            onChange={(e) => setReferenceNo(e.target.value)}
            placeholder="রেফারেন্স / ভাউচার নম্বর *"
            className="rounded-xl border border-slate-300 px-3 py-2 font-mono"
            required
          />
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs">
          <input
            value={proofNote}
            onChange={(e) => setProofNote(e.target.value)}
            placeholder="অডিট নোট ও প্রমাণ বিবরণ (ন্যূনতম ৪ অক্ষর) *"
            className="flex-1 rounded-xl border border-slate-300 px-3 py-2"
            required
          />
          <button
            type="submit"
            disabled={busy}
            className="px-5 py-2 rounded-xl bg-[#0F766E] text-white font-bold disabled:opacity-50"
          >
            প্রুফসহ Mint/সমন্বয় সম্পন্ন করুন
          </button>
        </div>
      </form>

      {/* 3. Periodic Income Auto-Calculation Summary (Daily -> Annual) */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-[#8E1B31]" /> পিরিয়ডিক আয়, রিজার্ভ ও লেনদেন অটো-ক্যালকুলেশন (দৈনিক → ১২ মাস)
            </h3>
            <p className="text-[11px] text-slate-500">
              সার্ভার-সাইড PostgreSQL লেজার ও শিডিউলার থেকে হিসাবকৃত{lastRollupAt ? ` · সর্বশেষ আপডেট: ${new Date(lastRollupAt).toLocaleString('bn-BD')}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadData()}
            className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-bold inline-flex items-center gap-1"
          >
            <RefreshCw className="w-3.5 h-3.5" /> রিফ্রেশ
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {periodOrder.map((key) => {
            const p = incomePeriods[key];
            if (!p) return null;
            return (
              <div key={key} className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-1">
                <div className="text-[11px] font-bold text-slate-700">{p.labelBn}</div>
                <div className="text-xs font-mono text-emerald-700 font-bold">
                  ইনফ্লো: +{p.inflowPoints.toLocaleString('en-US')} Pts
                </div>
                <div className="text-xs font-mono text-rose-700 font-bold">
                  আউটফ্লো: -{p.outflowPoints.toLocaleString('en-US')} Pts
                </div>
                {p.netReservePoints !== undefined && (
                  <div className="text-[11px] font-mono text-slate-800 font-semibold">
                    নেট রিজার্ভ: {p.netReservePoints.toLocaleString('en-US')} Pts
                  </div>
                )}
                <div className="text-[11px] font-mono text-slate-600 pt-1 border-t border-slate-200">
                  অর্ডার বিক্রয়: ৳{p.orderSalesBdt.toLocaleString('en-US')} ({p.transactionCount} লেনদেন)
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 4. Low-Balance Replenishment Alert & Approval (No Unbacked Auto-Mint) */}
      <div className="bg-white rounded-2xl border border-amber-200 p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600" /> লো-ব্যালেন্স রিফিল অ্যালার্ট (কোনো Auto-Mint নেই)
            </h3>
            <p className="text-[11px] text-slate-500">
              অনুমোদিত রিজার্ভ পুল: {reservePoolPoints.toLocaleString('en-US')} Pts · প্রতি রিফিল ক্যাপ: {maxRefillCap.toLocaleString('en-US')} Pts — বাস্তব প্রুফ ও ROOT_OWNER অনুমোদন ছাড়া আনব্যাকড পয়েন্ট তৈরি নিষিদ্ধ।
            </p>
          </div>
          <span className="px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 text-[10px] font-bold text-amber-900 inline-flex items-center gap-1">
            <ShieldCheck className="w-3.5 h-3.5" /> Auto-Mint: Strictly Blocked
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-semibold text-slate-700">অ্যালার্ট থ্রেশহোল্ড (পয়েন্ট):</span>
          <input
            type="number"
            min={1000}
            value={thresholdInput}
            onChange={(e) => setThresholdInput(e.target.value)}
            className="w-36 rounded-xl border border-slate-300 px-3 py-1.5 font-mono font-bold"
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleUpdateThreshold()}
            className="px-4 py-1.5 rounded-xl bg-slate-900 text-white font-bold disabled:opacity-50"
          >
            থ্রেশহোল্ড সেভ করুন
          </button>
        </div>

        {pendingRefills.length === 0 ? (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center gap-2">
            <Coins className="w-4 h-4 text-emerald-600" />
            <span>বর্তমানে ভল্ট ব্যালেন্স থ্রেশহোল্ডের উপরে রয়েছে — কোনো বকেয়া রিফিল অনুরোধ নেই।</span>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
              <input
                type="number"
                value={refillPoints}
                onChange={(e) => setRefillPoints(e.target.value)}
                placeholder="রিফিল পয়েন্ট"
                className="rounded-xl border border-slate-300 px-3 py-1.5 font-mono"
              />
              <input
                value={refillVoucher}
                onChange={(e) => setRefillVoucher(e.target.value)}
                placeholder="ব্যাংক জমা ভাউচার নম্বর *"
                className="rounded-xl border border-slate-300 px-3 py-1.5 font-mono"
              />
              <input
                value={refillNote}
                onChange={(e) => setRefillNote(e.target.value)}
                placeholder="নোট"
                className="rounded-xl border border-slate-300 px-3 py-1.5"
              />
            </div>
            {pendingRefills.map((req) => (
              <div
                key={req.id}
                className="p-3 rounded-xl bg-amber-50 border border-amber-300 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <div>
                  <div className="font-mono font-bold text-amber-950">{req.id}</div>
                  <div className="text-amber-800">
                    ট্রিগার ব্যালেন্স: {(req.currentBalancePoints ?? req.vaultBalanceAtTrigger ?? 0).toLocaleString('en-US')} (&lt; {req.thresholdPoints.toLocaleString('en-US')})
                  </div>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleApproveRefill(req.id)}
                  className="px-4 py-1.5 rounded-xl bg-[#8E1B31] text-white font-bold disabled:opacity-50"
                >
                  প্রুফসহ রিফিল অনুমোদন করুন
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
