import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  HeartHandshake,
  HelpCircle,
  Info,
  Lock,
  PiggyBank,
  RefreshCw,
  Shield,
  ShieldCheck,
  Sparkles,
  UserCheck,
  Wallet,
} from 'lucide-react';
import { getClientDeviceId, optionalAuthFetch } from '../lib/firebase.ts';

export interface CustomerDpsDashboardProps {
  themeColor?: string;
  gateToken?: string;
  walletBalance: number;
  onRefreshWallet?: () => void;
  onBack: () => void;
}

interface DpsAccountData {
  id: string;
  userUid: string;
  companyUserId: string;
  dpsNumber: string;
  holderName: string;
  holderRole: string;
  status: 'active' | 'matured' | 'waived_death_claim';
  monthlyInstallment: number;
  totalDeposited: number;
  installmentsPaid: number;
  deathInsuranceCoverage: number;
  deathClaimStatus: 'active_insured' | 'pending_review' | 'waived_and_settled';
  debtWaivedAmount: number;
  deathClaimNote?: string;
  nomineeName: string;
  nomineeRelation: string;
  isOwnerDps: boolean;
  createdAt: string;
}

export function CustomerDpsDashboard({
  themeColor = '#0b7a4b',
  gateToken = '',
  walletBalance,
  onRefreshWallet,
  onBack,
}: CustomerDpsDashboardProps) {
  const [dps, setDps] = useState<DpsAccountData | null>(null);
  const [safeFundBalance, setSafeFundBalance] = useState<number>(0);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [depositAmount, setDepositAmount] = useState<number>(500);
  const [customAmount, setCustomAmount] = useState<string>('');
  const [message, setMessage] = useState<string>('');
  const [error, setError] = useState<string>('');

  const activeAmount = customAmount ? Number(customAmount) || 0 : depositAmount;
  // 4 BDT per 1,000 BDT
  const safeMoneyFee = Math.max(4, Math.ceil((Math.max(10, activeAmount) / 1000) * 4));
  const totalDebit = activeAmount + safeMoneyFee;

  const fetchDpsData = async () => {
    setLoading(true);
    setError('');
    try {
      const headers: Record<string, string> = {};
      if (gateToken) {
        headers['x-gate-token'] = gateToken;
        headers['x-device-id'] = getClientDeviceId();
      }
      const res = await optionalAuthFetch('/api/dps/my-account', { headers });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data?.error || 'ডিপিএস তথ্য লোড করা যায়নি।');
        return;
      }
      setDps(data.dps);
      if (typeof data.safeMoneyFundBalance === 'number') {
        setSafeFundBalance(data.safeMoneyFundBalance);
      }
      if (data.dps?.monthlyInstallment) {
        setDepositAmount(data.dps.monthlyInstallment);
      }
    } catch {
      setError('সার্ভারে সংযোগ ব্যর্থ হয়েছে।');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchDpsData();
  }, []);

  const handleDeposit = async () => {
    if (activeAmount < 100) {
      setError('সর্বনিম্ন কিস্তি জমা ১০০ টাকা।');
      return;
    }
    if (walletBalance < totalDebit) {
      setError(`পর্যাপ্ত ব্যালেন্স নেই। মোট প্রয়োজন ৳${totalDebit} (সেফ মানি ফি ৳${safeMoneyFee} সহ), বর্তমান ব্যালেন্স ৳${walletBalance}।`);
      return;
    }

    setSubmitting(true);
    setError('');
    setMessage('');

    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (gateToken) {
        headers['x-gate-token'] = gateToken;
        headers['x-device-id'] = getClientDeviceId();
      }

      const res = await optionalAuthFetch('/api/dps/deposit', {
        method: 'POST',
        headers,
        body: JSON.stringify({ amount: activeAmount }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data?.error || 'কিস্তি জমা প্রক্রিয়া সম্পন্ন করা যায়নি।');
        return;
      }

      setDps(data.dps);
      setMessage(`অভিনন্দন! ডিপিএস কিস্তি ৳${activeAmount} সফলভাবে জমা হয়েছে (সেফ মানি ফি ৳${data.safeMoneyFee} সহ)।`);
      setCustomAmount('');
      onRefreshWallet?.();
    } catch {
      setError('সার্ভারের সাথে সংযোগ ব্যর্থ হয়েছে।');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 pb-12">
      {/* Top Header Bar */}
      <header
        className="text-white px-4 py-4 sm:px-6 shadow-md sticky top-0 z-30"
        style={{ background: themeColor }}
      >
        <div className="max-w-4xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onBack}
              className="p-2 -ml-2 rounded-full hover:bg-white/15 transition-colors active:scale-95 text-white"
              aria-label="ফিরে যান"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div>
              <h1 className="text-base sm:text-lg font-bold flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-emerald-200" />
                ডিপিএস ও মৃত্যু বীমা পোর্টাল
              </h1>
              <p className="text-[11px] sm:text-xs text-white/80">
                বাধ্যতামূলক ডিপিএস এবং পারিবারিক ঋণ মওকুফ বীমা
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={fetchDpsData}
            disabled={loading}
            className="p-2 rounded-full hover:bg-white/15 transition-transform active:rotate-180 text-white"
            title="রিফ্রেশ করুন"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </header>

      {/* Main Container */}
      <main className="max-w-4xl mx-auto px-4 sm:px-6 mt-6 space-y-6">
        {error && (
          <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-2xl p-4 text-xs sm:text-sm flex items-start gap-3 shadow-xs">
            <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
            <div>
              <span className="font-bold">সতর্কবার্তা:</span> {error}
            </div>
          </div>
        )}

        {message && (
          <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-2xl p-4 text-xs sm:text-sm flex items-start gap-3 shadow-xs">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
            <div>
              <span className="font-bold">সফল:</span> {message}
            </div>
          </div>
        )}

        {loading && !dps ? (
          <div className="bg-white rounded-3xl p-10 border border-slate-200 text-center shadow-xs">
            <RefreshCw className="w-8 h-8 text-slate-400 animate-spin mx-auto mb-3" />
            <p className="text-sm font-medium text-slate-500">আপনার ডিপিএস ও মৃত্যু বীমা তথ্য লোড হচ্ছে...</p>
          </div>
        ) : (
          dps && (
            <>
              {/* Primary DPS & Insurance Badge Card */}
              <div className="bg-white rounded-3xl border border-slate-200/80 shadow-xs overflow-hidden">
                <div
                  className="px-6 py-5 text-white flex flex-wrap items-center justify-between gap-3"
                  style={{
                    background: `linear-gradient(135deg, ${themeColor} 0%, #064e3b 100%)`,
                  }}
                >
                  <div className="space-y-1">
                    <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-white/20 backdrop-blur-xs text-white">
                      <Shield className="w-3.5 h-3.5 text-emerald-300" />
                      {dps.isOwnerDps ? 'মালিকানা সংরক্ষিত ডিপিএস' : 'বাধ্যতামূলক গ্রাহক ডিপিএস'}
                    </div>
                    <h2 className="text-lg sm:text-xl font-bold">{dps.holderName}</h2>
                    <p className="text-xs text-emerald-100 font-mono">
                      অ্যাকাউন্ট নং: {dps.dpsNumber} • আইডি: {dps.companyUserId}
                    </p>
                  </div>
                  <div className="text-right">
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-emerald-400/20 text-emerald-200 border border-emerald-300/30">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {dps.deathClaimStatus === 'active_insured'
                        ? 'মৃত্যু বীমা সক্রিয়'
                        : dps.deathClaimStatus === 'waived_and_settled'
                          ? 'মৃত্যু দাবি নিষ্পত্তি'
                          : 'পর্যালোচনাধীন'}
                    </span>
                    <div className="text-xs text-white/70 mt-1">
                      নমিনী: {dps.nomineeName} ({dps.nomineeRelation})
                    </div>
                  </div>
                </div>

                {/* Key Statistics Grid */}
                <div className="p-6 grid grid-cols-2 sm:grid-cols-4 gap-4 bg-white border-b border-slate-100">
                  <div className="p-4 rounded-2xl bg-slate-50 border border-slate-100">
                    <div className="text-[11px] font-bold text-slate-500 uppercase">মোট সঞ্চিত ব্যালেন্স</div>
                    <div className="text-xl sm:text-2xl font-black text-slate-900 mt-1">
                      ৳{dps.totalDeposited.toLocaleString('en-US')}
                    </div>
                    <div className="text-[11px] text-emerald-600 font-medium mt-0.5">
                      {dps.installmentsPaid} টি কিস্তি জমা
                    </div>
                  </div>

                  <div className="p-4 rounded-2xl bg-emerald-50/60 border border-emerald-100">
                    <div className="text-[11px] font-bold text-emerald-800 uppercase">মৃত্যু বীমা কভারেজ</div>
                    <div className="text-xl sm:text-2xl font-black text-emerald-700 mt-1">
                      ৳{dps.deathInsuranceCoverage.toLocaleString('en-US')}
                    </div>
                    <div className="text-[11px] text-emerald-600 font-medium mt-0.5">১০০% কোম্পানি গ্যারান্টি</div>
                  </div>

                  <div className="p-4 rounded-2xl bg-slate-50 border border-slate-100">
                    <div className="text-[11px] font-bold text-slate-500 uppercase">মাসিক কিস্তির হার</div>
                    <div className="text-xl sm:text-2xl font-black text-slate-900 mt-1">
                      ৳{dps.monthlyInstallment.toLocaleString('en-US')}
                    </div>
                    <div className="text-[11px] text-slate-500 font-medium mt-0.5">স্বয়ংক্রিয়/ম্যানুয়াল</div>
                  </div>

                  <div className="p-4 rounded-2xl bg-amber-50/60 border border-amber-100">
                    <div className="text-[11px] font-bold text-amber-800 uppercase">মৃত্যু দাবি ও দেনা মওকুফ</div>
                    <div className="text-xl sm:text-2xl font-black text-amber-900 mt-1">
                      ৳{dps.debtWaivedAmount.toLocaleString('en-US')}
                    </div>
                    <div className="text-[11px] text-amber-700 font-medium mt-0.5">
                      {dps.debtWaivedAmount > 0 ? 'মওকুফ সম্পন্ন' : 'কোনো ঋণ বকেয়া নেই'}
                    </div>
                  </div>
                </div>

                {/* Death Claim Settlement Details if settled */}
                {dps.debtWaivedAmount > 0 && (
                  <div className="mx-6 my-4 p-4 rounded-2xl bg-amber-50 border border-amber-200 text-amber-950 text-xs sm:text-sm">
                    <div className="font-bold flex items-center gap-2 mb-1">
                      <HeartHandshake className="w-4 h-4 text-amber-700" />
                      কোম্পানি মৃত্যু বীমা নীতিমালা অনুসারে ঋণ মওকুফ রেকর্ড:
                    </div>
                    <p className="text-slate-700">{dps.deathClaimNote || 'সদস্যের অকাল মৃত্যুতে পরিবারের দায় সম্পূর্ণ মওকুফ করা হয়েছে।'}</p>
                  </div>
                )}
              </div>

              {/* Deposit DPS Installment Action Box */}
              <div className="bg-white rounded-3xl border border-slate-200/80 shadow-xs p-6 space-y-5">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div>
                    <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                      <PiggyBank className="w-5 h-5 text-emerald-600" />
                      ডিপিএস কিস্তি জমা দিন
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      আপনার মূল ওয়ালেট ব্যালেন্স থেকে সরাসরি কিস্তি জমা করুন
                    </p>
                  </div>
                  <div className="text-right">
                    <span className="text-xs text-slate-500 block">বর্তমান মূল ওয়ালেট:</span>
                    <span className="text-sm font-bold text-slate-900">
                      ৳{walletBalance.toLocaleString('en-US')}.00
                    </span>
                  </div>
                </div>

                {/* Preset Amount Chips */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {[500, 1000, 1500, 2000].map((amt) => {
                    const isSelected = !customAmount && depositAmount === amt;
                    return (
                      <button
                        key={amt}
                        type="button"
                        onClick={() => {
                          setCustomAmount('');
                          setDepositAmount(amt);
                        }}
                        className={`p-3 rounded-2xl border text-center transition-all ${
                          isSelected
                            ? 'border-emerald-600 bg-emerald-50 text-emerald-900 font-bold shadow-xs'
                            : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold'
                        }`}
                      >
                        <div className="text-base">৳{amt.toLocaleString('en-US')}</div>
                        <div className="text-[10px] text-slate-500 font-normal mt-0.5">
                          ফি: ৳{Math.max(4, Math.ceil((amt / 1000) * 4))}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Custom Amount Field */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    অন্য পরিমাণ কিস্তি (টাকা লিখুন):
                  </label>
                  <input
                    type="number"
                    min="100"
                    step="50"
                    placeholder="যেমন: ১০০০"
                    value={customAmount}
                    onChange={(e) => setCustomAmount(e.target.value)}
                    className="w-full px-4 py-3 rounded-2xl border border-slate-200 text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                {/* Cost & Safe Money Fee Breakdown */}
                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-100 text-xs text-slate-600 space-y-2">
                  <div className="flex items-center justify-between">
                    <span>ডিপিএস মূল সঞ্চয়:</span>
                    <span className="font-bold text-slate-800">৳{activeAmount.toLocaleString('en-US')}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1">
                      সেফ মানি ফান্ড ফি (হাজারকে ৪ টাকা):
                      <span className="text-[10px] text-emerald-700 font-bold bg-emerald-100 px-1.5 py-0.5 rounded-full">
                        ০.৪%
                      </span>
                    </span>
                    <span className="font-bold text-emerald-700">৳{safeMoneyFee.toLocaleString('en-US')}</span>
                  </div>
                  <div className="border-t border-slate-200 pt-2 flex items-center justify-between text-sm font-bold text-slate-900">
                    <span>ওয়ালেট থেকে মোট কর্তন:</span>
                    <span className="text-emerald-700">৳{totalDebit.toLocaleString('en-US')}</span>
                  </div>
                </div>

                {/* Submit Deposit Button */}
                <button
                  type="button"
                  onClick={handleDeposit}
                  disabled={submitting || activeAmount < 100 || walletBalance < totalDebit}
                  className="w-full py-3.5 px-6 rounded-2xl font-bold text-white shadow-sm flex items-center justify-center gap-2 transition-transform active:scale-98 disabled:opacity-50 disabled:cursor-not-allowed"
                  style={{ background: themeColor }}
                >
                  {submitting ? (
                    <>
                      <RefreshCw className="w-5 h-5 animate-spin" />
                      কিস্তি জমা প্রক্রিয়াধীন...
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="w-5 h-5" />
                      ৳{totalDebit.toLocaleString('en-US')} কিস্তি নিশ্চিত করুন
                    </>
                  )}
                </button>
              </div>

              {/* Safe Money Fund Educational / Trust Policy Box */}
              <div className="bg-gradient-to-br from-emerald-900 to-slate-900 text-white rounded-3xl p-6 shadow-md space-y-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-full bg-emerald-400/20 flex items-center justify-center text-emerald-300">
                    <Sparkles className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-white">
                      কোম্পানি সেফ মানি ফান্ড ও মৃত্যু বীমা সুরক্ষা
                    </h4>
                    <span className="text-[11px] text-emerald-300 font-medium">
                      হাজারকে ৪ টাকা আপদকালীন রিজার্ভ পলিসি
                    </span>
                  </div>
                </div>

                <p className="text-xs text-slate-200 leading-relaxed">
                  প্রাচীন ৩৬০ ইকোসিস্টেমে প্রতিটি লেনদেন ও সঞ্চয়ে <strong>হাজারে মাত্র ৪ টাকা (০.৪%)</strong> সরাসরি কোম্পানি সেন্ট্রাল সেফ মানি তহবিলে জমা হয়। কোনো সদস্যের অকাল মৃত্যু ঘটলে এই রিজার্ভ তহবিল থেকে মৃতের পরিবারের সমস্ত বকেয়া ঋণ ও দেনা ১০০% মওকুফ করা হয় এবং মৃত্যু বীমা সুবিধা প্রদান করা হয়।
                </p>

                <div className="pt-2 border-t border-white/10 flex items-center justify-between text-xs text-emerald-200 font-mono">
                  <span>কেন্দ্রীয় সেফ মানি রিজার্ভ ব্যালেন্স:</span>
                  <span className="font-bold text-white">৳{safeFundBalance.toLocaleString('en-US')} BDT</span>
                </div>
              </div>
            </>
          )
        )}
      </main>
    </div>
  );
}
