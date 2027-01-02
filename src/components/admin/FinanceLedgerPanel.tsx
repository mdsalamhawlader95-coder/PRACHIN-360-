import React, { useEffect, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Banknote,
  CheckCircle2,
  Clock,
  Coins,
  Lock,
  RotateCcw,
  ShieldAlert,
  Wallet,
  XCircle,
} from 'lucide-react';
import { optionalAuthFetch } from '../../lib/firebase.ts';
import type { LedgerEntryDTO, LedgerSummaryDTO, WithdrawalDTO } from './adminTypes.ts';
import { TreasuryProofIncomePanel } from './TreasuryProofIncomePanel.tsx';

const LEDGER_LABELS: Record<string, string> = {
  company_payment: 'Company Payment Ledger',
  platform_master: 'Platform Master Ledger',
  customer_wallet: 'Customer Digital Wallet Ledger',
  referral_commission: 'Referral Commission Ledger',
  withdrawal_payout: 'Withdrawal / Payout Ledger',
  refund_adjustment: 'Refund & Adjustment Ledger',
  point_issuance: 'Point Issuance Ledger',
  point_transfer: 'Point Transfer Ledger',
  point_treasury: 'Company Point Treasury Ledger',
  point_settlement: 'Point Settlement Cash Ledger',
  employee_payroll: 'Confidential Employee Payroll Ledger',
};

interface AdminUserRow {
  uid: string;
  email: string;
  displayName: string;
  walletBalance: number;
  role: string;
}

interface PointTreasuryDTO {
  exchangeRateBdtPerPoint: number;
  circulatingPoints: number;
  totalIssuedPoints: number;
  totalWorkPoints: number;
  treasuryFrozenPoints: number;
  totalRedeemedPoints: number;
  pendingSettlementBdt: number;
  paidCashSettlementBdt: number;
  totalCashLiabilityBdt: number;
}

interface AdminWorkLogDTO {
  id: number;
  userUid: string;
  userName: string;
  companyUserId: string;
  digitalCommNumber: string;
  hierarchyTier: string;
  workDate: string;
  actualMinutes: number;
  dailyActivityNote: string;
  status: string;
  requestedPoints: number;
  grantedPoints: number;
  txId: string;
  sourceType: string;
  reason: string;
}

interface PayrollScheduleDTO {
  id: number;
  userUid: string;
  displayName: string;
  email: string;
  companyUserId: string;
  hierarchyTier: string;
  designation: string;
  department: string;
  salaryMonthlyBdt: number;
  commissionRuleNote: string;
  payrollCycle: string;
  payoutMethod: string;
  bankOrMfsAccount: string;
  status: string;
}

interface StaffDirRow {
  uid: string;
  displayName: string;
  email: string;
  companyUserId: string;
  hierarchyTier: string;
}

export function FinanceLedgerPanel({
  mode,
}: {
  mode: 'ledgers' | 'wallet' | 'referrals' | 'withdrawals' | 'points_treasury' | 'payroll' | 'point_transfer';
}) {
  const [adminTransferUid, setAdminTransferUid] = useState('');
  const [adminTransferAmount, setAdminTransferAmount] = useState('');
  const [adminTransferNote, setAdminTransferNote] = useState('');
  const [transferHistory, setTransferHistory] = useState<LedgerEntryDTO[]>([]);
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
  const [adjSourceType, setAdjSourceType] = useState('bank_deposit');
  const [adjBusinessUnit, setAdjBusinessUnit] = useState('Prachin Central Wallet Reserve');
  const [adjPaymentMethod, setAdjPaymentMethod] = useState('Bank Transfer');
  const [adjReferenceNo, setAdjReferenceNo] = useState('');
  const [adjConfirm, setAdjConfirm] = useState(false);

  // Point Treasury, Conversion Rate & Reconciliation state
  const [treasury, setTreasury] = useState<PointTreasuryDTO | null>(null);
  const [pointRateBdt, setPointRateBdt] = useState<number>(1);
  const [rateInput, setRateInput] = useState<string>('1');
  const [reconciliation, setReconciliation] = useState<{
    date: string;
    currentRateBdtPerPoint: number;
    estimatedCashLiabilityBdt: number;
    transferConservationBalanced: boolean;
    transferDiscrepancyPoints: number;
    todayLedgers: Array<{ ledgerType: string; credits: number; debits: number; count: number }>;
  } | null>(null);
  const [workLogs, setWorkLogs] = useState<AdminWorkLogDTO[]>([]);
  const [distUid, setDistUid] = useState('');
  const [distDate, setDistDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [distPoints, setDistPoints] = useState('');
  const [distWorkDesc, setDistWorkDesc] = useState('');
  const [distReason, setDistReason] = useState('');
  const [distStatus, setDistStatus] = useState<'approved' | 'pending'>('approved');

  // Confidential Payroll state
  const [payrollSchedules, setPayrollSchedules] = useState<PayrollScheduleDTO[]>([]);
  const [payrollEntries, setPayrollEntries] = useState<LedgerEntryDTO[]>([]);
  const [staffDir, setStaffDir] = useState<StaffDirRow[]>([]);
  const [payUid, setPayUid] = useState('');
  const [payDesig, setPayDesig] = useState('');
  const [payDept, setPayDept] = useState('Operations');
  const [paySalary, setPaySalary] = useState('');
  const [payCycle, setPayCycle] = useState<'monthly' | 'biweekly' | 'weekly'>('monthly');
  const [payMethod, setPayMethod] = useState<'bank' | 'bkash' | 'nagad'>('bank');
  const [payAcc, setPayAcc] = useState('');
  const [payNote, setPayNote] = useState('');
  const [payTrxMap, setPayTrxMap] = useState<Record<number, string>>({});

  // Withdrawal action state
  const [trxInputs, setTrxInputs] = useState<Record<number, string>>({});
  const [ratePin, setRatePin] = useState('');
  const [rateChangeReqId, setRateChangeReqId] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const handleAdminTransferPoints = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setErr('');
    setMsg('');
    try {
      const res = await optionalAuthFetch('/api/platform/admin/transfer-points', {
        method: 'POST',
        body: JSON.stringify({
          toUserId: adminTransferUid,
          amount: Number(adminTransferAmount),
          note: adminTransferNote || 'Admin Point Transfer',
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'পয়েন্ট ট্রান্সফার করা যায়নি।');
      setMsg(d.message || 'পয়েন্ট সফলভাবে ট্রান্সফার করা হয়েছে।');
      setAdminTransferAmount('');
      setAdminTransferNote('');
      await loadAll();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'ট্রান্সফার ব্যর্থ');
    } finally {
      setBusy(false);
    }
  };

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
        if (!distUid && ledData.users?.[0]?.uid) setDistUid(ledData.users[0].uid);
      }
      if (wdRes.ok) setWithdrawals(wdData.withdrawals || []);
      if (refRes.ok && refData.rules) setRefRules(refData.rules);

      if (mode === 'points_treasury') {
        const [trRes, wkRes, rateRes, recRes] = await Promise.all([
          optionalAuthFetch('/api/platform/admin/points/treasury'),
          optionalAuthFetch('/api/platform/admin/work/logs'),
          optionalAuthFetch('/api/platform/admin/points/rate'),
          optionalAuthFetch('/api/platform/admin/points/reconciliation'),
        ]);
        if (trRes.ok) {
          const td = await trRes.json();
          setTreasury(td.treasury || null);
          if (td.treasury?.exchangeRateBdtPerPoint) {
            setPointRateBdt(Number(td.treasury.exchangeRateBdtPerPoint));
            setRateInput(String(td.treasury.exchangeRateBdtPerPoint));
          }
        }
        if (wkRes.ok) {
          const wd = await wkRes.json();
          setWorkLogs(wd.logs || []);
        }
        if (rateRes.ok) {
          const rd = await rateRes.json();
          const rVal = Number(rd.pointConversionRateBdt || 1);
          setPointRateBdt(rVal);
          setRateInput(String(rVal));
        }
        if (recRes.ok) {
          const rcd = await recRes.json();
          setReconciliation(rcd);
        }
      }

      if (mode === 'payroll') {
        const prRes = await optionalAuthFetch('/api/platform/admin/payroll');
        if (prRes.ok) {
          const pd = await prRes.json();
          setPayrollSchedules(pd.schedules || []);
          setPayrollEntries(pd.payrollEntries || []);
          setStaffDir(pd.staffDirectory || []);
          if (!payUid && pd.staffDirectory?.[0]?.uid) setPayUid(pd.staffDirectory[0].uid);
        } else {
          const pd = await prRes.json().catch(() => ({}));
          setErr(pd.error || 'গোপনীয় পেরোল তথ্য দেখার অনুমতি নেই।');
        }
      }

      if (mode === 'point_transfer') {
        const [uRes, trRes] = await Promise.all([
          optionalAuthFetch('/api/platform/admin/users-list'),
          optionalAuthFetch('/api/platform/ledgers?type=point_transfer'),
        ]);
        if (uRes.ok) {
          const ud = await uRes.json();
          setUsers(ud.users || []);
          if (!adminTransferUid && ud.users?.[0]?.uid) setAdminTransferUid(ud.users[0].uid);
        }
        if (trRes.ok) {
          const trd = await trRes.json();
          setTransferHistory(trd.entries || []);
        }
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'আর্থিক তথ্য লোড করা যায়নি।');
    }
  };

  useEffect(() => {
    void loadAll();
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
          ...(adjDir === 'credit'
            ? {
                sourceType: adjSourceType,
                businessUnit: adjBusinessUnit,
                paymentMethod: adjPaymentMethod,
                referenceNo: adjReferenceNo,
                note: adjReason,
              }
            : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'সমন্বয় ব্যর্থ হয়েছে');
      setMsg(`সমন্বয় সম্পন্ন! রেফারেন্স: ${data.entry.entryRef} (পূর্ববর্তী ৳${data.entry.previousBalance} → নতুন ৳${data.entry.newBalance})`);
      setAdjAmt('');
      setAdjReason('');
      setAdjReferenceNo('');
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

  const handleDistributePoints = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg('');
    setErr('');
    try {
      const res = await optionalAuthFetch('/api/platform/admin/points/distribute', {
        method: 'POST',
        body: JSON.stringify({
          userUid: distUid,
          workDate: distDate,
          points: Number(distPoints),
          workDescription: distWorkDesc,
          reason: distReason,
          status: distStatus,
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'দৈনিক পয়েন্ট বরাদ্দ ব্যর্থ হয়েছে');
      setDistPoints('');
      setDistWorkDesc('');
      setDistReason('');
      setMsg(
        distStatus === 'approved'
          ? `অনুমোদিত ${d.log.grantedPoints} পয়েন্ট বরাদ্দ সম্পন্ন (TX: ${d.log.txId})।`
          : `পয়েন্ট অনুরোধ পেন্ডিং তালিকায় যুক্ত হয়েছে।`,
      );
      await loadAll();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'বরাদ্দ ব্যর্থ');
    } finally {
      setBusy(false);
    }
  };

  const handleWorkVerify = async (id: number) => {
    setErr('');
    setMsg('');
    const res = await optionalAuthFetch(`/api/platform/admin/work/${id}/verify`, {
      method: 'POST',
      body: JSON.stringify({ supervisorNote: 'Supervisor verified' }),
    });
    const d = await res.json();
    if (!res.ok) return setErr(d.error || 'যাচাই ব্যর্থ');
    setMsg('সুপারভাইজার যাচাই সম্পন্ন (এখন সুপার অ্যাডমিন চূড়ান্ত অনুমোদন দিতে পারবেন)।');
    await loadAll();
  };

  const handleRequestPointRateChange = async () => {
    setBusy(true);
    setMsg('');
    setErr('');
    try {
      const res = await optionalAuthFetch('/api/platform/admin/security-change-requests', {
        method: 'POST',
        body: JSON.stringify({
          changeType: 'points_rate',
          pin: ratePin,
          payload: { pointConversionRateBdt: Number(rateInput) },
          reason: `Point rate update request to ৳${rateInput}/Pt`,
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'অনুরোধ তৈরি ব্যর্থ');
      setRateChangeReqId(d.request?.requestCode || '');
      setMsg(`অনুরোধ (${d.request?.requestCode}) তৈরি হয়েছে। ২য় অনুমোদনকারী ও Cooling-Off শেষে রেট কার্যকর করুন।`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'অনুরোধ তৈরি ব্যর্থ');
    } finally {
      setBusy(false);
    }
  };

  const handleUpdatePointRate = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg('');
    setErr('');
    try {
      const res = await optionalAuthFetch('/api/platform/admin/points/rate', {
        method: 'PUT',
        body: JSON.stringify({
          pointConversionRateBdt: Number(rateInput),
          pin: ratePin,
          changeRequestId: rateChangeReqId.trim(),
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'পয়েন্ট রেট আপডেট ব্যর্থ');
      setPointRateBdt(Number(d.pointConversionRateBdt));
      setMsg(`ডুয়াল-কন্ট্রোল অনুমোদনসহ পয়েন্ট বিনিময় হার ১ Point = ৳${d.pointConversionRateBdt} নির্ধারিত হয়েছে।`);
      await loadAll();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'আপডেট ব্যর্থ');
    } finally {
      setBusy(false);
    }
  };

  const handleWorkDecide = async (id: number, decision: 'approve' | 'reject', defaultPts: number) => {
    setErr('');
    setMsg('');
    let grantedPoints = defaultPts;
    if (decision === 'approve') {
      const input = window.prompt(`অনুমোদিত পয়েন্ট নিশ্চিত করুন (১ Point = ৳${pointRateBdt}):`, String(defaultPts));
      if (input === null) return;
      grantedPoints = Math.max(1, Math.round(Number(input) || defaultPts));
    }
    const res = await optionalAuthFetch(`/api/platform/admin/work/${id}/decide`, {
      method: 'POST',
      body: JSON.stringify({ decision, grantedPoints }),
    });
    const d = await res.json();
    if (!res.ok) return setErr(d.error || 'সিদ্ধান্ত সংরক্ষণ ব্যর্থ');
    setMsg(
      decision === 'approve'
        ? `অনুমোদিত ${d.log.grantedPoints} পয়েন্ট অ্যাকাউন্টে যুক্ত হয়েছে (TX: ${d.log.txId})`
        : 'কাজের পয়েন্ট আবেদন বাতিল করা হয়েছে।',
    );
    await loadAll();
  };

  const handleSavePayroll = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr('');
    setMsg('');
    try {
      const res = await optionalAuthFetch('/api/platform/admin/payroll', {
        method: 'POST',
        body: JSON.stringify({
          userUid: payUid,
          designation: payDesig,
          department: payDept,
          salaryMonthlyBdt: Number(paySalary),
          payrollCycle: payCycle,
          payoutMethod: payMethod,
          bankOrMfsAccount: payAcc,
          commissionRuleNote: payNote,
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'বেতন তথ্য সেভ ব্যর্থ');
      setMsg(`গোপনীয় বেতন কাঠামো (${d.schedule.designation}) সংরক্ষিত হয়েছে।`);
      setPayDesig('');
      setPaySalary('');
      setPayAcc('');
      setPayNote('');
      await loadAll();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'সেভ ব্যর্থ');
    } finally {
      setBusy(false);
    }
  };

  const handlePaySalary = async (sched: PayrollScheduleDTO) => {
    setErr('');
    setMsg('');
    const trx = (payTrxMap[sched.id] || '').trim();
    if (!trx) {
      setErr('নগদ বেতন রেকর্ডের আগে ব্যাংক বা MFS TrxID লিখুন।');
      return;
    }
    const res = await optionalAuthFetch(`/api/platform/admin/payroll/${sched.id}/pay`, {
      method: 'POST',
      body: JSON.stringify({
        amount: sched.salaryMonthlyBdt,
        payoutReference: trx,
        monthLabel: new Date().toISOString().slice(0, 7),
      }),
    });
    const d = await res.json();
    if (!res.ok) return setErr(d.error || 'বেতন পরিশোধ রেকর্ড ব্যর্থ');
    setPayTrxMap((p) => ({ ...p, [sched.id]: '' }));
    setMsg(`গোপনীয় বেতন পরিশোধ ৳${sched.salaryMonthlyBdt} রেকর্ড হয়েছে (${d.entry.entryRef})।`);
    await loadAll();
  };

  return (
    <div className="space-y-5">
      {msg && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-xs font-semibold text-emerald-900">
          {msg}
        </div>
      )}
      {err && (
        <div className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-2.5 text-xs font-semibold text-rose-900">
          {err}
        </div>
      )}

      {/* 11 Separate Ledger Summary Cards */}
      {(mode === 'ledgers' || mode === 'wallet') && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
          {Object.entries(LEDGER_LABELS).map(([key, label]) => {
            const s = summary.find((x) => x.ledgerType === key) || { credits: 0, debits: 0, entries: 0 };
            const isPt = key.startsWith('point_');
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
                  <span className="text-emerald-700 font-bold">
                    +{isPt ? `${s.credits.toLocaleString('en-US')} Pts` : `৳${s.credits.toLocaleString('en-US')}`}
                  </span>
                  <span className="text-rose-700 font-bold">
                    -{isPt ? `${s.debits.toLocaleString('en-US')} Pts` : `৳${s.debits.toLocaleString('en-US')}`}
                  </span>
                </div>
                <div className="text-[10px] text-slate-400 mt-1">{s.entries} immutable entries</div>
              </button>
            );
          })}
        </div>
      )}

      {/* Company Point Treasury, Daily Distribution Control & Work Verification */}
      {mode === 'points_treasury' && (
        <div className="space-y-5">
          {treasury && (
            <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    <Coins className="w-4 h-4 text-[#8E1B31]" /> কোম্পানি পয়েন্ট ট্রেজারি ও রিকনসিলিয়েশন (১ Point = ৳{treasury.exchangeRateBdtPerPoint || pointRateBdt})
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    ট্রেজারিতে পয়েন্ট জমা হলেই নগদ পেমেন্ট Paid হয় না — কেবল যাচাইকৃত TrxID সহ সেটেলমেন্টে Cash Paid হয়।
                  </p>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-amber-50 border border-amber-200 text-[11px] font-bold text-amber-900">
                  মোট নগদ দায়: ৳{treasury.totalCashLiabilityBdt.toLocaleString('en-US')}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                {[
                  ['সার্কুলেটিং পয়েন্ট', `${treasury.circulatingPoints} Pts`],
                  ['মোট ইস্যুকৃত পয়েন্ট', `${treasury.totalIssuedPoints} Pts`],
                  ['কাজের পয়েন্ট', `${treasury.totalWorkPoints} Pts`],
                  ['ট্রেজারিতে ফ্রোজেন', `${treasury.treasuryFrozenPoints} Pts`],
                  ['পেন্ডিং সেটেলমেন্ট', `৳${treasury.pendingSettlementBdt}`],
                  ['পরিশোধিত সেটেলমেন্ট', `৳${treasury.paidCashSettlementBdt}`],
                ].map(([label, val]) => (
                  <div key={String(label)} className="rounded-xl bg-slate-50 border border-slate-200 p-3">
                    <div className="text-[10px] font-semibold text-slate-500">{label}</div>
                    <div className="text-sm font-bold font-mono text-slate-900 mt-1">{val}</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Super Admin Point Conversion Rate Control + Daily Reconciliation */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <form onSubmit={handleUpdatePointRate} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">পয়েন্ট বিনিময় হার নিয়ন্ত্রণ (Super Admin Only)</h3>
                <p className="text-[11px] text-slate-500">
                  বর্তমান হার: ১ Point = ৳{pointRateBdt}। নতুন হার শুধুমাত্র ভবিষ্যতের নতুন লেনদেনে প্রযোজ্য হবে (পুরোনো রেকর্ড অপরিবর্তিত থাকে)।
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <div className="flex items-center gap-2 rounded-xl border border-slate-300 px-3 py-1.5 bg-slate-50">
                  <span className="font-bold text-slate-700">1 Point = ৳</span>
                  <input
                    type="number"
                    step="0.01"
                    min={0.01}
                    max={1000}
                    value={rateInput}
                    onChange={(e) => setRateInput(e.target.value)}
                    className="w-24 bg-white rounded-lg border border-slate-300 px-2 py-1 font-mono font-bold text-slate-900"
                    required
                  />
                </div>
                <input
                  type="password"
                  value={ratePin}
                  onChange={(e) => setRatePin(e.target.value)}
                  placeholder="Security PIN"
                  className="w-32 rounded-xl border border-slate-300 px-3 py-2 font-mono"
                />
                <input
                  type="text"
                  value={rateChangeReqId}
                  onChange={(e) => setRateChangeReqId(e.target.value)}
                  placeholder="SCR-... Request ID"
                  className="w-36 rounded-xl border border-slate-300 px-3 py-2 font-mono"
                />
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleRequestPointRateChange}
                  className="px-3 py-2 rounded-xl bg-amber-600 text-white font-bold disabled:opacity-50"
                >
                  অনুরোধ জমা দিন
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 rounded-xl bg-[#0F766E] text-white font-bold disabled:opacity-50"
                >
                  বিনিময় হার আপডেট করুন
                </button>
              </div>
            </form>

            {reconciliation && (
              <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-slate-900">দৈনিক পয়েন্ট রিকনসিলিয়েশন ({reconciliation.date})</h3>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                      reconciliation.transferConservationBalanced
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-rose-100 text-rose-800'
                    }`}
                  >
                    {reconciliation.transferConservationBalanced
                      ? 'Debit = Credit সুষম (Balanced)'
                      : `অসামঞ্জস্য: ${reconciliation.transferDiscrepancyPoints} Pts`}
                  </span>
                </div>
                <div className="text-xs text-slate-600">
                  বর্তমান হারে আনুমানিক নগদ দায়: <strong className="font-mono text-slate-900">৳{reconciliation.estimatedCashLiabilityBdt.toLocaleString('en-US')}</strong>
                </div>
                <div className="flex flex-wrap gap-2 text-[11px]">
                  {reconciliation.todayLedgers.length === 0 ? (
                    <span className="text-slate-400">আজ কোনো পয়েন্ট লেজার মুভমেন্ট নেই।</span>
                  ) : (
                    reconciliation.todayLedgers.map((l) => (
                      <span key={l.ledgerType} className="px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200 font-mono">
                        {l.ledgerType}: +{l.credits} / -{l.debits} ({l.count})
                      </span>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Daily Point Distribution Control */}
          <form onSubmit={handleDistributePoints} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900">দৈনিক পয়েন্ট বরাদ্দ নিয়ন্ত্রণ (Super Admin Control)</h3>
              <p className="text-xs text-slate-500">
                তারিখ, কাজের বিবরণ ও সুস্পষ্ট কারণসহ কর্মী/ডিলার/সদস্যদের ১ থেকে ১০,০০,০০০ পয়েন্ট বরাদ্দ করুন।
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
              <select
                value={distUid}
                onChange={(e) => setDistUid(e.target.value)}
                className="rounded-xl border border-slate-300 px-3 py-2 bg-white sm:col-span-2"
                required
              >
                {users.map((u) => (
                  <option key={u.uid} value={u.uid}>
                    {u.displayName} ({u.email})
                  </option>
                ))}
              </select>
              <input
                type="date"
                value={distDate}
                onChange={(e) => setDistDate(e.target.value)}
                className="rounded-xl border border-slate-300 px-3 py-2 font-mono"
                required
              />
              <input
                type="number"
                min={1}
                max={1000000}
                value={distPoints}
                onChange={(e) => setDistPoints(e.target.value)}
                placeholder="পয়েন্ট (১ - ১০,০০,০০০)"
                className="rounded-xl border border-slate-300 px-3 py-2 font-mono"
                required
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <input
                value={distWorkDesc}
                onChange={(e) => setDistWorkDesc(e.target.value)}
                placeholder="কাজের বিবরণ (যেমন: ১০ ঘণ্টা ফিল্ড মার্কেটিং ও অর্ডার কনফার্মেশন)"
                className="rounded-xl border border-slate-300 px-3 py-2 sm:col-span-2"
                required
              />
              <select
                value={distStatus}
                onChange={(e) => setDistStatus(e.target.value === 'pending' ? 'pending' : 'approved')}
                className="rounded-xl border border-slate-300 px-3 py-2 bg-white"
              >
                <option value="approved">সরাসরি Approved করুন</option>
                <option value="pending">Pending হিসেবে রাখুন</option>
              </select>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <input
                value={distReason}
                onChange={(e) => setDistReason(e.target.value)}
                placeholder="অডিট কারণ ও অনুমোদন সূত্র"
                className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs"
                required
              />
              <button
                type="submit"
                disabled={busy}
                className="px-5 py-2 rounded-xl bg-[#8E1B31] text-white text-xs font-bold disabled:opacity-50"
              >
                পয়েন্ট বরাদ্দ করুন
              </button>
            </div>
          </form>

          {/* Work Attendance Verification & Approval Queue */}
          <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
            <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                <Clock className="w-4 h-4 text-[#0F766E]" /> কর্মী উপস্থিতি যাচাই ও পয়েন্ট অনুমোদন কিউ ({workLogs.length})
              </h3>
            </div>
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="p-3">কর্মী / আইডি</th>
                  <th className="p-3">তারিখ ও সময়</th>
                  <th className="p-3">কাজের বিবরণ</th>
                  <th className="p-3">অনুরোধ / অনুমোদিত</th>
                  <th className="p-3">স্ট্যাটাস</th>
                  <th className="p-3 text-right">পদক্ষেপ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {workLogs.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-6 text-center text-slate-400">
                      এখনো কোনো উপস্থিতি বা পয়েন্ট আবেদন নেই।
                    </td>
                  </tr>
                ) : (
                  workLogs.map((l) => (
                    <tr key={l.id}>
                      <td className="p-3">
                        <div className="font-bold text-slate-900">{l.userName}</div>
                        <div className="text-[10px] font-mono text-slate-500">
                          {l.companyUserId} · {l.digitalCommNumber}
                        </div>
                      </td>
                      <td className="p-3 font-mono">
                        <div>{l.workDate}</div>
                        <div className="text-[10px] text-slate-500">{l.actualMinutes} মিনিট</div>
                      </td>
                      <td className="p-3 max-w-[240px] text-slate-700">{l.dailyActivityNote || l.reason || '—'}</td>
                      <td className="p-3 font-mono font-bold">
                        {l.requestedPoints} → <span className="text-emerald-700">{l.grantedPoints} Pts</span>
                      </td>
                      <td className="p-3">
                        <span className="px-2 py-0.5 rounded bg-slate-100 text-[10px] font-bold uppercase">{l.status}</span>
                        {l.txId && <div className="text-[10px] font-mono text-slate-400 mt-0.5">{l.txId}</div>}
                      </td>
                      <td className="p-3 text-right space-x-1 whitespace-nowrap">
                        {l.status === 'submitted' && (
                          <button
                            type="button"
                            onClick={() => void handleWorkVerify(l.id)}
                            className="px-2.5 py-1 rounded-lg bg-amber-100 text-amber-900 font-bold text-[10px]"
                          >
                            Verify
                          </button>
                        )}
                        {(l.status === 'submitted' || l.status === 'supervisor_verified') && (
                          <>
                            <button
                              type="button"
                              onClick={() => void handleWorkDecide(l.id, 'approve', l.requestedPoints)}
                              className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-bold text-[10px] inline-flex items-center gap-1"
                            >
                              <CheckCircle2 className="w-3 h-3" /> Approve
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleWorkDecide(l.id, 'reject', 0)}
                              className="px-2.5 py-1 rounded-lg bg-rose-100 text-rose-800 font-bold text-[10px] inline-flex items-center gap-1"
                            >
                              <XCircle className="w-3 h-3" /> Reject
                            </button>
                          </>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <TreasuryProofIncomePanel users={users} />
        </div>
      )}

      {/* Confidential Employee Compensation & Payroll Panel */}
      {mode === 'payroll' && (
        <div className="space-y-5">
          <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 flex items-start gap-3">
            <Lock className="w-5 h-5 text-[#8E1B31] shrink-0 mt-0.5" />
            <div className="text-xs space-y-0.5">
              <div className="font-bold text-slate-900">গোপনীয় কর্মী বেতন ও পেরোল ব্যবস্থাপনা (Strictly Confidential)</div>
              <p className="text-slate-600">
                বেতন, কমিশন এবং পেরোল তথ্য কেবল সুপার অ্যাডমিন ও অনুমোদিত অর্থ কর্তৃপক্ষের জন্য সংরক্ষিত। সাধারণ গ্রাহক প্রোফাইল বা পয়েন্ট লেজার থেকে সম্পূর্ণ বিচ্ছিন্ন।
              </p>
            </div>
          </div>

          <form onSubmit={handleSavePayroll} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Banknote className="w-4 h-4 text-[#0F766E]" /> কর্মী বেতন কাঠামো সংরক্ষণ / আপডেট
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <select
                value={payUid}
                onChange={(e) => setPayUid(e.target.value)}
                className="rounded-xl border border-slate-300 px-3 py-2 bg-white"
                required
              >
                {staffDir.map((s) => (
                  <option key={s.uid} value={s.uid}>
                    {s.displayName} ({s.companyUserId || s.email})
                  </option>
                ))}
              </select>
              <input
                value={payDesig}
                onChange={(e) => setPayDesig(e.target.value)}
                placeholder="পদবি (যেমন: Divisional Manager)"
                className="rounded-xl border border-slate-300 px-3 py-2"
                required
              />
              <input
                value={payDept}
                onChange={(e) => setPayDept(e.target.value)}
                placeholder="বিভাগ (যেমন: Operations)"
                className="rounded-xl border border-slate-300 px-3 py-2"
              />
              <input
                type="number"
                min={0}
                value={paySalary}
                onChange={(e) => setPaySalary(e.target.value)}
                placeholder="মাসিক বেতন (BDT)"
                className="rounded-xl border border-slate-300 px-3 py-2 font-mono"
                required
              />
              <select
                value={payCycle}
                onChange={(e) =>
                  setPayCycle(
                    e.target.value === 'biweekly' ? 'biweekly' : e.target.value === 'weekly' ? 'weekly' : 'monthly',
                  )
                }
                className="rounded-xl border border-slate-300 px-3 py-2 bg-white"
              >
                <option value="monthly">মাসিক (Monthly)</option>
                <option value="biweekly">পাক্ষিক (Biweekly)</option>
                <option value="weekly">সাপ্তাহিক (Weekly)</option>
              </select>
              <select
                value={payMethod}
                onChange={(e) =>
                  setPayMethod(e.target.value === 'bkash' ? 'bkash' : e.target.value === 'nagad' ? 'nagad' : 'bank')
                }
                className="rounded-xl border border-slate-300 px-3 py-2 bg-white"
              >
                <option value="bank">Bank Transfer</option>
                <option value="bkash">bKash</option>
                <option value="nagad">Nagad</option>
              </select>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <input
                value={payAcc}
                onChange={(e) => setPayAcc(e.target.value)}
                placeholder="ব্যাংক / MFS অ্যাকাউন্ট নম্বর"
                className="rounded-xl border border-slate-300 px-3 py-2 font-mono"
              />
              <input
                value={payNote}
                onChange={(e) => setPayNote(e.target.value)}
                placeholder="কমিশন বা বেতন নীতিমালা নোট"
                className="rounded-xl border border-slate-300 px-3 py-2"
              />
            </div>
            <button type="submit" disabled={busy} className="px-5 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold">
              বেতন তথ্য সেভ করুন
            </button>
          </form>

          {/* Confidential Payroll Schedules */}
          <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
            <div className="px-4 py-3 border-b border-slate-100 text-xs font-bold text-slate-900">
              সক্রিয় কর্মী বেতন তালিকা ({payrollSchedules.length})
            </div>
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="p-3">কর্মী ও পদবি</th>
                  <th className="p-3">বেতন (BDT)</th>
                  <th className="p-3">মাধ্যম / অ্যাকাউন্ট</th>
                  <th className="p-3">পরিশোধ TrxID</th>
                  <th className="p-3 text-right">বেতন পরিশোধ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {payrollSchedules.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="p-6 text-center text-slate-400">
                      এখনো কোনো কর্মী বেতন তালিকা যুক্ত করা হয়নি।
                    </td>
                  </tr>
                ) : (
                  payrollSchedules.map((s) => (
                    <tr key={s.id}>
                      <td className="p-3">
                        <div className="font-bold text-slate-900">{s.displayName}</div>
                        <div className="text-[10px] text-slate-500">
                          {s.designation} · {s.department} ({s.companyUserId})
                        </div>
                      </td>
                      <td className="p-3 font-mono font-bold text-slate-900">
                        ৳{s.salaryMonthlyBdt.toLocaleString('en-US')}
                        <span className="text-[10px] font-normal text-slate-400 ml-1">/{s.payrollCycle}</span>
                      </td>
                      <td className="p-3 font-mono text-[11px] uppercase">
                        {s.payoutMethod} {s.bankOrMfsAccount ? `· ${s.bankOrMfsAccount}` : ''}
                      </td>
                      <td className="p-3">
                        <input
                          value={payTrxMap[s.id] || ''}
                          onChange={(e) => setPayTrxMap((p) => ({ ...p, [s.id]: e.target.value }))}
                          placeholder="Bank/MFS TrxID"
                          className="rounded-lg border border-slate-300 px-2 py-1 text-[11px] font-mono w-36"
                        />
                      </td>
                      <td className="p-3 text-right">
                        <button
                          type="button"
                          onClick={() => void handlePaySalary(s)}
                          className="px-3 py-1.5 rounded-lg bg-[#0F766E] text-white text-[11px] font-bold"
                        >
                          Pay রেকর্ড করুন
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {payrollEntries.length > 0 && (
            <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2">
              <h4 className="text-xs font-bold text-slate-900">গোপনীয় পেরোল লেজার ইতিহাস ({payrollEntries.length})</h4>
              <div className="divide-y divide-slate-100 text-xs">
                {payrollEntries.map((e) => (
                  <div key={e.id} className="py-2 flex items-center justify-between gap-2">
                    <div>
                      <div className="font-semibold text-slate-900">{e.reason}</div>
                      <div className="text-[10px] font-mono text-slate-400">
                        {e.entryRef} · Trx: {e.paymentGatewayRef}
                      </div>
                    </div>
                    <span className="font-mono font-bold text-rose-700">-৳{e.amount.toLocaleString('en-US')}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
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
              <option value="credit">Credit (+ যোগ করুন · Source Proof সহ)</option>
              <option value="debit">Debit (- কর্তন করুন)</option>
            </select>
            <input type="number" min={1} value={adjAmt} onChange={(e) => setAdjAmt(e.target.value)} placeholder="পরিমাণ (BDT)" className="rounded-xl border border-slate-300 px-3 py-2 font-mono" required />
          </div>
          {adjDir === 'credit' && (
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
              <select value={adjSourceType} onChange={(e) => setAdjSourceType(e.target.value)} className="rounded-xl border border-slate-300 px-3 py-2 bg-white">
                <option value="bank_deposit">ব্যাংক জমা (bank_deposit)</option>
                <option value="product_sale">বিক্রয় আয় (product_sale)</option>
                <option value="investment">মূলধন / বিনিয়োগ (investment)</option>
                <option value="service_income">সার্ভিস আয় (service_income)</option>
              </select>
              <input value={adjBusinessUnit} onChange={(e) => setAdjBusinessUnit(e.target.value)} placeholder="ফান্ড / ব্যবসা *" className="rounded-xl border border-slate-300 px-3 py-2" required />
              <input value={adjPaymentMethod} onChange={(e) => setAdjPaymentMethod(e.target.value)} placeholder="পেমেন্ট মাধ্যম *" className="rounded-xl border border-slate-300 px-3 py-2" required />
              <input value={adjReferenceNo} onChange={(e) => setAdjReferenceNo(e.target.value)} placeholder="ভাউচার / TrxID রেফারেন্স *" className="rounded-xl border border-slate-300 px-3 py-2 font-mono" required />
            </div>
          )}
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

      {/* Withdrawal & Point Settlement Queue */}
      {mode === 'withdrawals' && (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="p-3">কোড / উৎস</th>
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
                    <td className="p-3">
                      <div className="font-mono font-bold">{w.requestCode}</div>
                      {w.sourceType === 'point_settlement' && (
                        <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 text-[9px] font-bold">
                          পয়েন্ট সেটেলমেন্ট · Treasury Hold
                        </span>
                      )}
                    </td>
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
                        <button type="button" onClick={() => void handleUpdateWithdrawal(w.id, 'under_review')} className="px-2.5 py-1 rounded-lg bg-amber-100 text-amber-900 font-bold text-[10px]">Review</button>
                      )}
                      {(w.status === 'requested' || w.status === 'under_review') && (
                        <button type="button" onClick={() => void handleUpdateWithdrawal(w.id, 'approved')} className="px-2.5 py-1 rounded-lg bg-blue-100 text-blue-900 font-bold text-[10px]">Approve</button>
                      )}
                      {(w.status === 'approved' || w.status === 'processing') && (
                        <button type="button" onClick={() => void handleUpdateWithdrawal(w.id, 'paid')} className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-bold text-[10px]">Mark Paid</button>
                      )}
                      {w.status !== 'paid' && w.status !== 'rejected' && (
                        <button type="button" onClick={() => void handleUpdateWithdrawal(w.id, 'rejected')} className="px-2.5 py-1 rounded-lg bg-rose-100 text-rose-800 font-bold text-[10px]">Reject</button>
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
              {ledgerType === 'all' ? 'সকল ১১টি ইমিউটেবল লেজার এন্ট্রি' : LEDGER_LABELS[ledgerType]}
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
                        {e.ledgerType.startsWith('point_') ? `${e.amount} Pts` : `৳${e.amount}`}
                      </span>
                    </td>
                    <td className="p-3 font-mono text-[11px] text-slate-600">৳{e.previousBalance} → ৳{e.newBalance}</td>
                    <td className="p-3 max-w-[240px] text-slate-700">{e.reason}</td>
                    <td className="p-3 text-right">
                      {!e.reversalOfId && (
                        <button
                          type="button"
                          onClick={() => void handleReverseEntry(e.id)}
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

      {mode === 'point_transfer' && (
        <div className="space-y-6">
          <div className="bg-white rounded-3xl border border-slate-200 p-6 space-y-4 shadow-sm">
            <div>
              <h2 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                <Coins className="w-5 h-5 text-[#8E1B31]" /> অ্যাডমিন থেকে ইউজার পয়েন্ট ট্রান্সফার সিস্টেম
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                অনুমোদিত সুপার অ্যাডমিন হিসেবে যেকোনো ইউজারের অ্যাকাউন্টে সরাসরি পয়েন্ট ট্রান্সফার করুন। সকল ডিভাইসে ব্যালেন্স, লেজার ও হিস্ট্রি স্বয়ংক্রিয়ভাবে সিঙ্ক থাকে।
              </p>
            </div>

            <form onSubmit={handleAdminTransferPoints} className="space-y-4 max-w-xl">
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700">প্রাপক ইউজার / অ্যাকাউন্ট সিলেক্ট করুন</label>
                <select
                  value={adminTransferUid}
                  onChange={(e) => setAdminTransferUid(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 bg-white text-xs font-medium"
                  required
                >
                  <option value="">-- ইউজার বা অ্যাকাউন্ট সিলেক্ট করুন --</option>
                  {users.map((u) => (
                    <option key={u.uid} value={u.uid}>
                      {u.displayName} ({u.email || u.uid}) — ব্যালেন্স: {u.walletBalance} Pts
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700">পয়েন্ট পরিমাণ (ন্যূনতম ১)</label>
                <input
                  type="number"
                  min={1}
                  max={1000000}
                  value={adminTransferAmount}
                  onChange={(e) => setAdminTransferAmount(e.target.value)}
                  placeholder="যেমন: ৫০০"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-xs font-mono"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700">নোট বা কারণ (ঐচ্ছিক)</label>
                <input
                  type="text"
                  value={adminTransferNote}
                  onChange={(e) => setAdminTransferNote(e.target.value)}
                  placeholder="যেমন: স্পেশাল রিওয়ার্ড বা প্রমোশনাল বোনাস পয়েন্ট"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-xs"
                />
              </div>

              <button
                type="submit"
                disabled={busy || !adminTransferUid || !adminTransferAmount}
                className="w-full py-3 rounded-xl text-white text-xs font-bold shadow-md transition hover:opacity-90 disabled:opacity-50"
                style={{ backgroundColor: '#8E1B31' }}
              >
                {busy ? 'ট্রান্সফার হচ্ছে...' : 'পয়েন্ট ট্রান্সফার নিশ্চিত করুন'}
              </button>
            </form>
          </div>

          <div className="bg-white rounded-3xl border border-slate-200 overflow-hidden shadow-sm">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-xs font-bold text-slate-900">সাম্প্রতিক পয়েন্ট ট্রান্সফার ইতিহাস ({transferHistory.length})</h3>
            </div>
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="p-3">রেফারেন্স</th>
                  <th className="p-3">প্রাপক UID</th>
                  <th className="p-3">পরিমাণ</th>
                  <th className="p-3">কারণ / নোট</th>
                  <th className="p-3">তারিখ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono">
                {transferHistory.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="p-6 text-center text-slate-400 font-sans">
                      কোনো পয়েন্ট ট্রান্সফার ইতিহাস নেই।
                    </td>
                  </tr>
                ) : (
                  transferHistory.map((th) => (
                    <tr key={th.id}>
                      <td className="p-3 font-bold text-slate-900">{th.entryRef}</td>
                      <td className="p-3 text-[11px] truncate max-w-[160px]">{th.userUid}</td>
                      <td className="p-3 font-bold text-emerald-700">+{th.amount} Pts</td>
                      <td className="p-3 text-slate-700 font-sans">{th.reason}</td>
                      <td className="p-3 text-[11px] text-slate-400">
                        {new Date(th.createdAt).toLocaleString('bn-BD')}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

