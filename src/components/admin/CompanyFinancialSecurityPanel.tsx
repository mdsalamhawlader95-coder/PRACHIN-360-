import React, { useEffect, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  Ban,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  FileText,
  Key,
  Lock,
  RefreshCw,
  Search,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Unlock,
  UserX,
  Users,
  Wallet,
} from 'lucide-react';
import { optionalAuthFetch } from '../../lib/firebase.ts';

interface CompanyMetrics {
  availableBalance: number;
  reserveBalance: number;
  totalBalance: number;
  reservePercent: number;
  dailyOutgoingToday: number;
  dailyRemainingLimit: number;
  dailyLimitMax: number;
  singleTransferMax: number;
}

interface ViolationAttempt {
  accountId: string;
  count: number;
  lastAttemptAt: string;
  lastAmount: number;
  history: Array<{
    timestamp: string;
    amount: number;
    recipientId?: string;
    actionTaken: string;
    warningMessage?: string;
  }>;
}

interface FrozenAccount {
  accountId: string;
  frozenAt: string;
  reason: string;
  frozenBy: string;
}

interface PendingApproval {
  id: string;
  senderId: string;
  recipientId: string;
  amount: number;
  currency: string;
  reason: string;
  requestedAt: string;
  status: 'pending' | 'approved' | 'rejected';
  approvals: string[];
}

interface AuditItem {
  id: string;
  timestamp: string;
  action: string;
  accountId: string;
  details: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
}

export function CompanyFinancialSecurityPanel() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [metrics, setMetrics] = useState<CompanyMetrics>({
    availableBalance: 4000000,
    reserveBalance: 4000000,
    totalBalance: 8000000,
    reservePercent: 50,
    dailyOutgoingToday: 0,
    dailyRemainingLimit: 500000,
    dailyLimitMax: 500000,
    singleTransferMax: 200000,
  });
  const [emergencyFreeze, setEmergencyFreeze] = useState(false);
  const [frozenAccounts, setFrozenAccounts] = useState<FrozenAccount[]>([]);
  const [pendingApprovals, setPendingApprovals] = useState<PendingApproval[]>([]);
  const [violationAttempts, setViolationAttempts] = useState<ViolationAttempt[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditItem[]>([]);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Modals & form state
  const [freezeModalOpen, setFreezeModalOpen] = useState(false);
  const [freezeTargetId, setFreezeTargetId] = useState('');
  const [freezeReason, setFreezeReason] = useState('Suspicious over-limit transfer activity');
  const [emergencyModalOpen, setEmergencyModalOpen] = useState(false);
  const [securityPin, setSecurityPin] = useState('');
  const [unfreezeApprovalId, setUnfreezeApprovalId] = useState('');
  const [independentSecret, setIndependentSecret] = useState('');
  const [searchAccountQuery, setSearchAccountQuery] = useState('');
  const [configRequests, setConfigRequests] = useState<
    Array<{
      requestCode: string;
      changeType: string;
      targetEndpoint: string;
      requesterEmail: string;
      approverEmail: string;
      status: string;
      coolingOffUntil: string | null;
      reason: string;
      createdAt: string;
    }>
  >([]);
  const [configDecisionPin, setConfigDecisionPin] = useState('');

  const fetchSecurityStatus = async () => {
    try {
      setRefreshing(true);
      const [res, reqRes] = await Promise.all([
        optionalAuthFetch('/api/platform/admin/company-financial-security/status'),
        optionalAuthFetch('/api/platform/admin/security-change-requests'),
      ]);
      if (res.ok) {
        const data = await res.json();
        if (data.ok) {
          if (data.companyMetrics) setMetrics(data.companyMetrics);
          setEmergencyFreeze(Boolean(data.emergencyFreeze));
          setFrozenAccounts(Array.isArray(data.frozenAccounts) ? data.frozenAccounts : []);
          setPendingApprovals(Array.isArray(data.pendingApprovals) ? data.pendingApprovals : []);
          setViolationAttempts(Array.isArray(data.violationAttempts) ? data.violationAttempts : []);
          setAuditLogs(Array.isArray(data.auditLogs) ? data.auditLogs : []);
        }
      }
      if (reqRes.ok) {
        const rd = await reqRes.json();
        if (Array.isArray(rd.requests)) setConfigRequests(rd.requests);
      }
    } catch (err) {
      console.error('Failed to fetch company financial security status:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchSecurityStatus();
  }, []);

  const handleToggleEmergencyFreeze = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!securityPin) {
      setFeedback({ type: 'error', message: 'সিকিউরিটি পিন প্রদান আবশ্যক।' });
      return;
    }

    try {
      const nextState = !emergencyFreeze;
      const res = await optionalAuthFetch('/api/platform/admin/company-financial-security/emergency-freeze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          enabled: nextState,
          pin: securityPin,
          approvalId: unfreezeApprovalId.trim() || undefined,
          independentSecret: independentSecret.trim() || undefined,
          reason: nextState ? 'Super Admin manual emergency halt' : 'Independent verified emergency unfreeze',
        }),
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        setEmergencyFreeze(data.emergencyFreeze);
        setFeedback({
          type: 'success',
          message: nextState
            ? '⚠️ ইমার্জেন্সি ফাইন্যান্সিয়াল ফ্রিজ সক্রিয় করা হয়েছে! সব বহির্গামী ফান্ড বন্ধ।'
            : '✅ ইমার্জেন্সি ফাইন্যান্সিয়াল ফ্রিজ নিষ্ক্রিয় করা হয়েছে। স্বাভাবিক লেনদেন চালু।',
        });
        setEmergencyModalOpen(false);
        setSecurityPin('');
        setUnfreezeApprovalId('');
        setIndependentSecret('');
        fetchSecurityStatus();
      } else {
        setFeedback({
          type: 'error',
          message: data.error || data.message || 'ইমার্জেন্সি ফ্রিজ পরিবর্তন ব্যর্থ হয়েছে।',
        });
        if (data.approvalRequestId) {
          setUnfreezeApprovalId(data.approvalRequestId);
          fetchSecurityStatus();
        }
      }
    } catch {
      setFeedback({ type: 'error', message: 'সার্ভার যোগাযোগে ত্রুটি ঘটেছে।' });
    }
  };

  const handleDecideConfigChange = async (
    requestCode: string,
    decision: 'approved' | 'rejected' | 'cancelled',
  ) => {
    if (!configDecisionPin.trim()) {
      setFeedback({ type: 'error', message: 'কনফিগারেশন অনুমোদন/বাতিলের জন্য মাস্টার সিকিউরিটি পিন দিন।' });
      return;
    }
    try {
      const endpoint =
        decision === 'cancelled'
          ? `/api/platform/admin/security-change-requests/${encodeURIComponent(requestCode)}/cancel`
          : `/api/platform/admin/security-change-requests/${encodeURIComponent(requestCode)}/decide`;
      const res = await optionalAuthFetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ decision, pin: configDecisionPin.trim() }),
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        setFeedback({ type: 'success', message: data.message || `অনুরোধ (${requestCode}) আপডেট হয়েছে।` });
        fetchSecurityStatus();
      } else {
        setFeedback({ type: 'error', message: data.error || 'সিদ্ধান্ত সংরক্ষণ ব্যর্থ হয়েছে।' });
      }
    } catch {
      setFeedback({ type: 'error', message: 'সার্ভার যোগাযোগে ত্রুটি ঘটেছে।' });
    }
  };

  const handleDecideApproval = async (approvalId: string, decision: 'approved' | 'rejected') => {
    try {
      const res = await optionalAuthFetch(`/api/platform/admin/company-financial-security/approvals/${encodeURIComponent(approvalId)}/decide`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ decision }),
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        setFeedback({
          type: 'success',
          message: data.message || `অনুমোদন সিদ্ধান্ত (${decision}) সম্পন্ন হয়েছে।`,
        });
        fetchSecurityStatus();
      } else {
        setFeedback({
          type: 'error',
          message: data.error || 'মাল্টি-পারসন অনুমোদন সিদ্ধান্ত ব্যর্থ হয়েছে (একই ব্যক্তি বা ডুপ্লিকেট পরিচয় অনুমোদিত নয়)।',
        });
      }
    } catch {
      setFeedback({ type: 'error', message: 'সার্ভার যোগাযোগে ত্রুটি ঘটেছে।' });
    }
  };

  const handleFreezeAccount = async (accountId: string, freeze: boolean, reason?: string) => {
    try {
      const res = await optionalAuthFetch('/api/platform/admin/company-financial-security/freeze-account', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accountId,
          frozen: freeze,
          reason: reason || (freeze ? 'Manual admin security freeze' : 'Manual admin unfreeze'),
        }),
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        setFeedback({
          type: 'success',
          message: freeze
            ? `অ্যাকাউন্ট (${accountId}) বহির্গামী ফান্ড ফ্রিজ করা হয়েছে।`
            : `অ্যাকাউন্ট (${accountId}) আনফ্রিজ করা হয়েছে।`,
        });
        setFreezeModalOpen(false);
        setFreezeTargetId('');
        fetchSecurityStatus();
      } else {
        setFeedback({ type: 'error', message: data.message || 'অ্যাকাউন্ট স্ট্যাটাস পরিবর্তন ব্যর্থ।' });
      }
    } catch {
      setFeedback({ type: 'error', message: 'সার্ভার যোগাযোগে ত্রুটি ঘটেছে।' });
    }
  };

  const handleDownloadPolicyPdf = () => {
    const policyContent = `PRACHIN CHAT BOOK — COMPANY FINANCIAL SECURITY & CONTROL POLICY\nনথি কোড: PCB-SEC-POL-2026-V1\nসর্বশেষ সংস্করণ: 1.0 (৩১ ডিসেম্বর ২০২৬)\nআইনি অনুমোদন: মেসার্স প্রাচীন কেয়ার লিমিটেড বোর্ড অব ডিরেক্টরস\n\n[পূর্ণাঙ্গ ১৫টি ধারা কোম্পানির স্টোরেজ ও আর্কাইভে সুরক্ষিত আছে]`;
    const blob = new Blob([policyContent], { type: 'application/pdf;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'PRACHIN_CHAT_BOOK_COMPANY_FINANCIAL_SECURITY_POLICY.pdf';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const filteredFrozen = frozenAccounts.filter(
    (a) => !searchAccountQuery || a.accountId.toLowerCase().includes(searchAccountQuery.toLowerCase()) || a.reason.toLowerCase().includes(searchAccountQuery.toLowerCase())
  );

  return (
    <div className="space-y-6">
      {/* Top Banner / Header */}
      <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white rounded-3xl p-6 sm:p-8 shadow-xl border border-slate-800 relative overflow-hidden">
        <div className="absolute top-0 right-0 w-96 h-96 bg-emerald-500/10 rounded-full blur-3xl pointer-events-none -mr-20 -mt-20" />
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/20 border border-emerald-500/30 text-emerald-300 text-xs font-bold tracking-wide">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>COMPANY FINANCIAL DEFENSE & ANTI-THEFT</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-white">
              কোম্পানি আর্থিক নিরাপত্তা ও অ্যান্টি-থেফট কন্ট্রোল
            </h1>
            <p className="text-xs sm:text-sm text-slate-300 max-w-2xl leading-relaxed">
              মেসার্স প্রাচীন কেয়ার লিমিটেডের আর্থিক আমানত রক্ষা, অনিয়ন্ত্রিত ক্যাশ-আউট প্রতিরোধ, ৩-স্টেপ অটোমেটিক অ্যান্টি-থেফট ফ্রিজ এবং কোম্পানি অ্যাকাউন্ট ড্রেন প্রটেকশন।
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleDownloadPolicyPdf}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-white text-xs font-bold transition shadow-xs"
            >
              <Download className="w-4 h-4 text-emerald-400" />
              <span>পলিসি ডকুমেন্ট (PDF)</span>
            </button>
            <button
              type="button"
              onClick={fetchSecurityStatus}
              disabled={refreshing}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition shadow-xs"
            >
              <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
              <span>রিফ্রেশ স্ট্যাটাস</span>
            </button>
          </div>
        </div>
      </div>

      {/* Feedback Alert */}
      {feedback && (
        <div
          className={`p-4 rounded-2xl border text-xs sm:text-sm font-semibold flex items-center justify-between shadow-xs ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <div className="flex items-center gap-2.5">
            {feedback.type === 'success' ? <CheckCircle2 className="w-5 h-5 shrink-0" /> : <AlertOctagon className="w-5 h-5 shrink-0" />}
            <span>{feedback.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-xs underline hover:no-underline font-bold px-2 py-1"
          >
            বন্ধ করুন
          </button>
        </div>
      )}

      {/* Emergency Freeze Master Switch Banner */}
      <div
        className={`rounded-2xl p-5 border shadow-sm transition-all flex flex-col md:flex-row items-center justify-between gap-4 ${
          emergencyFreeze
            ? 'bg-rose-600 text-white border-rose-700 animate-pulse'
            : 'bg-white text-slate-800 border-slate-200'
        }`}
      >
        <div className="flex items-center gap-4">
          <div
            className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 ${
              emergencyFreeze ? 'bg-white text-rose-700 shadow-md' : 'bg-rose-50 text-rose-600 border border-rose-200'
            }`}
          >
            <AlertOctagon className="w-6 h-6" />
          </div>
          <div className="space-y-1 text-left">
            <div className="flex items-center gap-2">
              <h3 className={`font-bold text-base ${emergencyFreeze ? 'text-white' : 'text-slate-900'}`}>
                Emergency Financial Freeze Switch (জরুরি আর্থিক ফ্রিজ সুইচ)
              </h3>
              <span
                className={`px-2 py-0.5 rounded text-[11px] font-black uppercase ${
                  emergencyFreeze ? 'bg-white text-rose-700' : 'bg-emerald-100 text-emerald-800'
                }`}
              >
                {emergencyFreeze ? 'ACTIVATED — ALL OUTBOUND TRANSFERS HALTED' : 'STANDBY — NORMAL OPERATIONS'}
              </span>
            </div>
            <p className={`text-xs ${emergencyFreeze ? 'text-rose-100' : 'text-slate-500'}`}>
              সিস্টেমে কোনো সাইবার আক্রমণ বা সন্দেহজনক লিকুইডিটি ড্রেন ঘটলে এক ক্লিকে সম্পূর্ণ প্ল্যাটফর্মের বহির্গামী ফান্ড ট্রান্সফার সাময়িক স্থগিত করুন।
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setEmergencyModalOpen(true)}
          className={`px-5 py-2.5 rounded-xl text-xs font-bold shrink-0 transition shadow-sm ${
            emergencyFreeze
              ? 'bg-white text-rose-700 hover:bg-slate-100'
              : 'bg-rose-600 hover:bg-rose-700 text-white'
          }`}
        >
          {emergencyFreeze ? 'ইমার্জেন্সি ফ্রিজ ডিঅ্যাক্টিভেট করুন' : 'ইমার্জেন্সি ফ্রিজ সক্রিয় করুন'}
        </button>
      </div>

      {/* Core Treasury & Limits KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Company Available Balance */}
        <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs space-y-2">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-bold uppercase tracking-wider">Company Available</span>
            <Wallet className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-black text-slate-900">
            {metrics.availableBalance.toLocaleString('bn-BD')} <span className="text-xs font-bold text-slate-400">পয়েন্ট</span>
          </div>
          <p className="text-[11px] text-emerald-700 font-semibold flex items-center gap-1">
            <CheckCircle2 className="w-3.5 h-3.5" />
            দৈনিক ব্যবহারের জন্য প্রস্তুত
          </p>
        </div>

        {/* Company Reserve Balance */}
        <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs space-y-2">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-bold uppercase tracking-wider">Company Reserve</span>
            <Lock className="w-4 h-4 text-blue-600" />
          </div>
          <div className="text-2xl font-black text-blue-700">
            {metrics.reserveBalance.toLocaleString('bn-BD')} <span className="text-xs font-bold text-slate-400">পয়েন্ট</span>
          </div>
          <p className="text-[11px] text-blue-700 font-semibold flex items-center gap-1">
            <Shield className="w-3.5 h-3.5" />
            ৫০% বাধ্যতামূলক রিজার্ভ লক
          </p>
        </div>

        {/* Daily Outgoing Today & Remaining Limit */}
        <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs space-y-2">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-bold uppercase tracking-wider">Daily Remaining</span>
            <Clock className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-2xl font-black text-slate-900">
            {metrics.dailyRemainingLimit.toLocaleString('bn-BD')} <span className="text-xs font-bold text-slate-400">পয়েন্ট</span>
          </div>
          <p className="text-[11px] text-slate-500">
            ব্যবহৃত: {metrics.dailyOutgoingToday.toLocaleString('bn-BD')} / {metrics.dailyLimitMax.toLocaleString('bn-BD')}
          </p>
        </div>

        {/* 100% Drain Prohibition & Max Single Limit */}
        <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs space-y-2">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-bold uppercase tracking-wider">Single Tx Max</span>
            <ShieldAlert className="w-4 h-4 text-purple-600" />
          </div>
          <div className="text-2xl font-black text-purple-700">
            {metrics.singleTransferMax.toLocaleString('bn-BD')} <span className="text-xs font-bold text-slate-400">পয়েন্ট</span>
          </div>
          <p className="text-[11px] text-rose-600 font-bold flex items-center gap-1">
            <Ban className="w-3.5 h-3.5" />
            ১০০% ব্যালেন্স একবারে ট্রান্সফার নিষিদ্ধ
          </p>
        </div>
      </div>

      {/* 3-Step Anti-Theft Policy Explainer & Today's Violations Banner */}
      <div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-xs space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <ShieldAlert className="w-5 h-5 text-rose-600" />
              <h2 className="text-lg font-bold text-slate-900">অটোমেটিক ৩-স্টেপ অ্যান্টি-থেফট ফ্রস্ট প্রটেকশন</h2>
            </div>
            <p className="text-xs text-slate-500">
              নির্ধারিত সীমার অতিরিক্ত বা অবৈধ লেনদেন চেষ্টার বিরুদ্ধে স্বয়ংক্রিয় ব্যবস্থা।
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-bold">
              আজকের ভায়োলেশন প্রচেষ্টা: {violationAttempts.length}টি
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* Step 1 */}
          <div className="p-4 rounded-2xl bg-amber-50/70 border border-amber-200 space-y-2">
            <div className="flex items-center justify-between">
              <span className="px-2 py-0.5 rounded-full bg-amber-200 text-amber-900 text-[10px] font-black uppercase">
                ১ম চেষ্টা (1st Attempt)
              </span>
              <AlertTriangle className="w-4 h-4 text-amber-700" />
            </div>
            <h4 className="text-xs font-bold text-amber-950">Company Permission Required</h4>
            <p className="text-[11px] text-amber-800 leading-relaxed">
              ট্রানজ্যাকশন অবিলম্বে বাতিল হবে। ব্যবহারকারীকে জানানো হবে কোম্পানির অনুমোদন প্রয়োজন এবং অডিটে রেজিস্টার্ড হবে।
            </p>
          </div>

          {/* Step 2 */}
          <div className="p-4 rounded-2xl bg-orange-50/70 border border-orange-200 space-y-2">
            <div className="flex items-center justify-between">
              <span className="px-2 py-0.5 rounded-full bg-orange-200 text-orange-900 text-[10px] font-black uppercase">
                ২য় চেষ্টা (2nd Attempt)
              </span>
              <ShieldAlert className="w-4 h-4 text-orange-700" />
            </div>
            <h4 className="text-xs font-bold text-orange-950">Security Warning Issued</h4>
            <p className="text-[11px] text-orange-800 leading-relaxed">
              কড়া নিরাপত্তা সতর্কতা জারি হবে। অ্যাকাউন্ট ধারককে পুনরায় পরিচয় ও পাসওয়ার্ড দিয়ে রি-ভেরিফাই করতে বলা হবে।
            </p>
          </div>

          {/* Step 3 */}
          <div className="p-4 rounded-2xl bg-rose-50/70 border border-rose-200 space-y-2">
            <div className="flex items-center justify-between">
              <span className="px-2 py-0.5 rounded-full bg-rose-200 text-rose-900 text-[10px] font-black uppercase">
                ৩য় চেষ্টা (3rd Attempt)
              </span>
              <Ban className="w-4 h-4 text-rose-700" />
            </div>
            <h4 className="text-xs font-bold text-rose-950">Auto-Freeze Account Outbound</h4>
            <p className="text-[11px] text-rose-800 leading-relaxed">
              সেই সুনির্দিষ্ট অ্যাকাউন্টের আউটগোয়িং ফান্ড তাৎক্ষণিক স্বয়ংক্রিয় ফ্রিজ হবে। প্ল্যাটফর্মের বাকি ব্যবহারকারীরা অক্ষত থাকবে।
            </p>
          </div>
        </div>

        {/* Violations Table */}
        {violationAttempts.length > 0 && (
          <div className="space-y-3 pt-2">
            <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider">সাম্প্রতিক সীমা লঙ্ঘন ও সতর্কতা রেকর্ড</h3>
            <div className="overflow-x-auto rounded-2xl border border-slate-200">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 font-bold text-slate-700">
                  <tr>
                    <th className="p-3">অ্যাকাউন্ট আইডি</th>
                    <th className="p-3">চেষ্টার সংখ্যা</th>
                    <th className="p-3">প্রস্তাবিত পয়েন্ট</th>
                    <th className="p-3">সর্বশেষ চেষ্টা</th>
                    <th className="p-3">অ্যাকশন</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {violationAttempts.map((v) => (
                    <tr key={v.accountId} className="hover:bg-slate-50/80">
                      <td className="p-3 font-mono font-bold text-slate-900">{v.accountId}</td>
                      <td className="p-3">
                        <span
                          className={`px-2 py-0.5 rounded-full font-bold text-[10px] ${
                            v.count >= 3
                              ? 'bg-rose-100 text-rose-800 border border-rose-300'
                              : v.count === 2
                              ? 'bg-orange-100 text-orange-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {v.count}ম চেষ্টা {v.count >= 3 && '— অটো-ফ্রিজ'}
                        </span>
                      </td>
                      <td className="p-3 font-bold text-slate-800">{v.lastAmount.toLocaleString('bn-BD')}</td>
                      <td className="p-3 text-slate-500">{new Date(v.lastAttemptAt).toLocaleString('bn-BD')}</td>
                      <td className="p-3">
                        <button
                          type="button"
                          onClick={() => handleFreezeAccount(v.accountId, true, 'Admin proactive freeze based on violations')}
                          className="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 hover:bg-rose-100 font-bold text-[11px] transition"
                        >
                          আউটগোয়িং ফ্রিজ করুন
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Frozen Accounts Section */}
      <div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <UserX className="w-5 h-5 text-rose-600" />
              <h2 className="text-lg font-bold text-slate-900">ফ্রিজকৃত অ্যাকাউন্ট তালিকা (Frozen Accounts)</h2>
            </div>
            <p className="text-xs text-slate-500">
              যেসব অ্যাকাউন্টের আউটগোয়িং ফান্ড ৩-স্টেপ ভায়োলেশন বা সিকিউরিটি কারণে সাময়িক স্থগিত আছে।
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setFreezeModalOpen(true)}
              className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition shadow-xs"
            >
              ম্যানুয়ালি অ্যাকাউন্ট ফ্রিজ করুন
            </button>
          </div>
        </div>

        {/* Filter input */}
        <div className="relative max-w-sm">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchAccountQuery}
            onChange={(e) => setSearchAccountQuery(e.target.value)}
            placeholder="অ্যাকাউন্ট আইডি খুঁজুন..."
            className="w-full pl-10 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:bg-white focus:border-emerald-600 outline-none"
          />
        </div>

        {filteredFrozen.length === 0 ? (
          <div className="p-8 text-center bg-slate-50 rounded-2xl border border-slate-100">
            <ShieldCheck className="w-10 h-10 text-emerald-600 mx-auto mb-2 opacity-80" />
            <p className="text-xs font-bold text-slate-700">বর্তমানে কোনো ফ্রিজকৃত অ্যাকাউন্ট নেই।</p>
            <p className="text-[11px] text-slate-500">সব গ্রাহক ও পার্টনার অ্যাকাউন্টের আউটগোয়িং স্বাভাবিক রয়েছে।</p>
          </div>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 font-bold text-slate-700">
                <tr>
                  <th className="p-3">অ্যাকাউন্ট আইডি</th>
                  <th className="p-3">ফ্রিজ করার কারণ</th>
                  <th className="p-3">তারিখ ও সময়</th>
                  <th className="p-3">কর্তৃপক্ষ</th>
                  <th className="p-3 text-right">পদক্ষেপ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredFrozen.map((acc) => (
                  <tr key={acc.accountId} className="hover:bg-slate-50/80">
                    <td className="p-3 font-mono font-bold text-slate-900">{acc.accountId}</td>
                    <td className="p-3 text-rose-700 font-semibold">{acc.reason}</td>
                    <td className="p-3 text-slate-500">{new Date(acc.frozenAt).toLocaleString('bn-BD')}</td>
                    <td className="p-3 text-slate-600">{acc.frozenBy}</td>
                    <td className="p-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleFreezeAccount(acc.accountId, false)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 text-xs font-bold transition shadow-xs"
                      >
                        <Unlock className="w-3.5 h-3.5" />
                        <span>আনফ্রিজ করুন</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Multi-Person Approvals (Company Transfers > 100k) */}
      <div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Users className="w-5 h-5 text-indigo-600" />
              <h2 className="text-lg font-bold text-slate-900">কোম্পানি মাল্টি-পারসন অনুমোদন (১,০০,০০০+ পয়েন্ট)</h2>
            </div>
            <p className="text-xs text-slate-500">
              কোম্পানি অ্যাকাউন্ট থেকে ১,০০,০০০ পয়েন্ট বা তার বেশি স্থানান্তরের জন্য ২ জন দায়িত্বশীল ব্যক্তির অনুমোদন বাধ্যতামূলক।
            </p>
          </div>
          <span className="px-3 py-1.5 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-800 text-xs font-bold">
            অপেক্ষমাণ অনুমোদন: {pendingApprovals.length}টি
          </span>
        </div>

        {pendingApprovals.length === 0 ? (
          <div className="p-6 text-center bg-slate-50 rounded-2xl border border-slate-100">
            <p className="text-xs text-slate-500">বর্তমানে কোনো অপেক্ষমাণ মাল্টি-পারসন অনুমোদন নেই।</p>
          </div>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 font-bold text-slate-700">
                <tr>
                  <th className="p-3">আইডি</th>
                  <th className="p-3">প্রেরক / প্রাপক</th>
                  <th className="p-3">পরিমাণ</th>
                  <th className="p-3">উদ্দেশ্য / কারণ</th>
                  <th className="p-3">তারিখ</th>
                  <th className="p-3 text-right">পদক্ষেপ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pendingApprovals.map((req) => (
                  <tr key={req.id} className="hover:bg-slate-50/80">
                    <td className="p-3 font-mono font-bold">{req.id}</td>
                    <td className="p-3">
                      <div className="font-semibold text-slate-800">{req.senderId}</div>
                      <div className="text-[11px] text-slate-500">To: {req.recipientId}</div>
                    </td>
                    <td className="p-3 font-bold text-indigo-700">{req.amount.toLocaleString('bn-BD')} {req.currency}</td>
                    <td className="p-3 text-slate-600">{req.reason}</td>
                    <td className="p-3 text-slate-500">{new Date(req.requestedAt).toLocaleString('bn-BD')}</td>
                    <td className="p-3 text-right space-x-2">
                      <button
                        type="button"
                        onClick={() => handleDecideApproval(req.id, 'approved')}
                        className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition"
                      >
                        অনুমোদন করুন
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDecideApproval(req.id, 'rejected')}
                        className="px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold transition"
                      >
                        বাতিল
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Dual-Control Super Admin Config Change Requests */}
      <div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Key className="w-5 h-5 text-amber-600" />
              <h2 className="text-lg font-bold text-slate-900">সুপার অ্যাডমিন সংবেদনশীল কনফিগারেশন পরিবর্তন অনুমোদন</h2>
            </div>
            <p className="text-xs text-slate-500">
              Tier Limit, Point Rate ও Security Policy পরিবর্তনের জন্য স্বাধীন ২য় অনুমোদনকারী, সিকিউরিটি পিন এবং Cooling-Off সময় বাধ্যতামূলক।
            </p>
          </div>
          <input
            type="password"
            value={configDecisionPin}
            onChange={(e) => setConfigDecisionPin(e.target.value)}
            placeholder="Co-Signer Security PIN"
            className="rounded-xl border border-slate-300 px-3 py-2 text-xs font-mono"
          />
        </div>
        {configRequests.length === 0 ? (
          <div className="p-4 text-center bg-slate-50 rounded-2xl border border-slate-100 text-xs text-slate-500">
            কোনো সংবেদনশীল কনফিগারেশন পরিবর্তন অনুরোধ পাওয়া যায়নি।
          </div>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 font-bold text-slate-700">
                <tr>
                  <th className="p-3">কোড</th>
                  <th className="p-3">ধরন / এন্ডপয়েন্ট</th>
                  <th className="p-3">প্রস্তাবক / অনুমোদনকারী</th>
                  <th className="p-3">অবস্থা / Cooling-Off</th>
                  <th className="p-3 text-right">পদক্ষেপ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {configRequests.slice(0, 12).map((cr) => (
                  <tr key={cr.requestCode}>
                    <td className="p-3 font-mono font-bold">{cr.requestCode}</td>
                    <td className="p-3">
                      <div className="font-bold text-slate-800">{cr.changeType}</div>
                      <div className="text-[11px] font-mono text-slate-500">{cr.targetEndpoint}</div>
                    </td>
                    <td className="p-3 text-[11px]">
                      <div>প্রস্তাবক: {cr.requesterEmail}</div>
                      {cr.approverEmail && <div>অনুমোদনকারী: {cr.approverEmail}</div>}
                    </td>
                    <td className="p-3">
                      <span className="px-2 py-0.5 rounded-full bg-slate-100 font-bold">{cr.status}</span>
                      {cr.coolingOffUntil && (
                        <div className="text-[10px] text-slate-500 mt-1">
                          Cooling-Off: {new Date(cr.coolingOffUntil).toLocaleTimeString('bn-BD')}
                        </div>
                      )}
                    </td>
                    <td className="p-3 text-right space-x-1.5">
                      {cr.status === 'pending' && (
                        <>
                          <button type="button" onClick={() => handleDecideConfigChange(cr.requestCode, 'approved')} className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-bold">অনুমোদন</button>
                          <button type="button" onClick={() => handleDecideConfigChange(cr.requestCode, 'rejected')} className="px-2.5 py-1 rounded-lg bg-rose-100 text-rose-700 font-bold">প্রত্যাখ্যান</button>
                        </>
                      )}
                      {(cr.status === 'pending' || cr.status === 'approved') && (
                        <button type="button" onClick={() => handleDecideConfigChange(cr.requestCode, 'cancelled')} className="px-2.5 py-1 rounded-lg bg-slate-200 text-slate-700 font-bold">বাতিল</button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Immutable Security Audit Logs */}
      <div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-xs space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <FileText className="w-5 h-5 text-slate-700" />
              <h2 className="text-lg font-bold text-slate-900">অপরিবর্তনীয় নিরাপত্তা অডিট লগ (Immutable Audit Trail)</h2>
            </div>
            <p className="text-xs text-slate-500">
              সকল আর্থিক সীমা লঙ্ঘন, অ্যাকাউন্ট ফ্রিজ/আনফ্রিজ এবং মাল্টি-পারসন অনুমোদন ইভেন্ট স্থায়ীভাবে সংরক্ষিত।
            </p>
          </div>
          <span className="px-3 py-1.5 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold">
            মোট রেকর্ড: {auditLogs.length}টি
          </span>
        </div>

        {auditLogs.length === 0 ? (
          <div className="p-6 text-center bg-slate-50 rounded-2xl border border-slate-100">
            <p className="text-xs text-slate-500">এখনো কোনো নিরাপত্তা অডিট ইভেন্ট রেকর্ড হয়নি।</p>
          </div>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 font-bold text-slate-700">
                <tr>
                  <th className="p-3">সময়</th>
                  <th className="p-3">ইভেন্ট</th>
                  <th className="p-3">অ্যাকাউন্ট / রিসোর্স</th>
                  <th className="p-3">বিস্তারিত</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {auditLogs.slice(0, 12).map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/80">
                    <td className="p-3 text-slate-500 whitespace-nowrap">{new Date(log.timestamp).toLocaleString('bn-BD')}</td>
                    <td className="p-3">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          log.severity === 'critical'
                            ? 'bg-rose-100 text-rose-800'
                            : log.severity === 'high'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {log.action}
                      </span>
                    </td>
                    <td className="p-3 font-mono text-slate-700">{log.accountId}</td>
                    <td className="p-3 text-slate-700">{log.details}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Category-Wise Hardcoded Limits Table */}
      <div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-xs space-y-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-emerald-600" />
            <h2 className="text-lg font-bold text-slate-900">ক্যাটাগরিভিত্তিক হার্ড-কোডেড ট্রান্সফার লিমিট চার্ট</h2>
          </div>
          <p className="text-xs text-slate-500">
            পলিসি অনুযায়ী কোনো অ্যাকাউন্টের ব্যালেন্স আনলিমিটেড হলেও এর বেশি এক দিনে বা এক ট্রানজ্যাকশনে খরচ করা যাবে না।
          </p>
        </div>

        <div className="overflow-x-auto rounded-2xl border border-slate-200">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 font-bold text-slate-700">
              <tr>
                <th className="p-3">অ্যাকাউন্ট ক্যাটাগরি</th>
                <th className="p-3">একক লেনদেন সীমা</th>
                <th className="p-3">দৈনিক সীমা</th>
                <th className="p-3">সাপ্তাহিক সীমা</th>
                <th className="p-3">মাসিক সীমা</th>
                <th className="p-3">কেওয়াইসি শর্ত</th>
                <th className="p-3">স্পেশাল প্রোটেকশন</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              <tr className="hover:bg-slate-50">
                <td className="p-3 font-bold text-slate-900">Customer Account</td>
                <td className="p-3 font-semibold text-slate-700">২,০০০ পয়েন্ট</td>
                <td className="p-3 font-semibold text-slate-700">৫,০০০ পয়েন্ট</td>
                <td className="p-3 text-slate-500">২০,০০০ পয়েন্ট</td>
                <td className="p-3 text-slate-500">৫০,০০০ পয়েন্ট</td>
                <td className="p-3">মোবাইল ভেরিফাইড</td>
                <td className="p-3 text-emerald-700 font-semibold">অটো-অ্যান্টিথেফট</td>
              </tr>
              <tr className="hover:bg-slate-50">
                <td className="p-3 font-bold text-slate-900">Dealer Account</td>
                <td className="p-3 font-semibold text-slate-700">১০,০০০ পয়েন্ট</td>
                <td className="p-3 font-semibold text-slate-700">২৫,০০০ পয়েন্ট</td>
                <td className="p-3 text-slate-500">১,০০,০০০ পয়েন্ট</td>
                <td className="p-3 text-slate-500">২,৫০,০০০ পয়েন্ট</td>
                <td className="p-3">NID / বায়োমেট্রিক</td>
                <td className="p-3 text-emerald-700 font-semibold">ট্রেজারি চেক</td>
              </tr>
              <tr className="hover:bg-slate-50">
                <td className="p-3 font-bold text-slate-900">Merchant Account</td>
                <td className="p-3 font-semibold text-slate-700">২০,০০০ পয়েন্ট</td>
                <td className="p-3 font-semibold text-slate-700">৫০,০০০ পয়েন্ট</td>
                <td className="p-3 text-slate-500">২,০০,০০০ পয়েন্ট</td>
                <td className="p-3 text-slate-500">৫,০০,০০০ পয়েন্ট</td>
                <td className="p-3">ট্রেড লাইসেন্স + KYC</td>
                <td className="p-3 text-emerald-700 font-semibold">এসক্রো লিয়েন</td>
              </tr>
              <tr className="hover:bg-slate-50">
                <td className="p-3 font-bold text-slate-900">Organization Account</td>
                <td className="p-3 font-semibold text-slate-700">৫০,০০০ পয়েন্ট</td>
                <td className="p-3 font-semibold text-slate-700">১,০০,০০০ পয়েন্ট</td>
                <td className="p-3 text-slate-500">৩,৫০,০০০ পয়েন্ট</td>
                <td className="p-3 text-slate-500">১০,০০,০০০ পয়েন্ট</td>
                <td className="p-3">কর্পোরেট অডিট</td>
                <td className="p-3 text-emerald-700 font-semibold">হায়ারার্কি ভ্যালিডেশন</td>
              </tr>
              <tr className="hover:bg-slate-50">
                <td className="p-3 font-bold text-slate-900">Super Admin Account</td>
                <td className="p-3 font-semibold text-slate-700">১,০০,০০০ পয়েন্ট</td>
                <td className="p-3 font-semibold text-slate-700">২,৫০,০০০ পয়েন্ট</td>
                <td className="p-3 text-slate-500">১০,০০,০০০ পয়েন্ট</td>
                <td className="p-3 text-slate-500">২৫,০০,০০০ পয়েন্ট</td>
                <td className="p-3">মালিকানা পিন + MFA</td>
                <td className="p-3 text-purple-700 font-semibold">কম্প্রোমাইজ ডিফেন্স</td>
              </tr>
              <tr className="bg-slate-50/80 font-bold">
                <td className="p-3 text-indigo-900">Company Master Account</td>
                <td className="p-3 text-indigo-800">২,০০,০০০ পয়েন্ট</td>
                <td className="p-3 text-indigo-800">৫,০০,০০০ পয়েন্ট</td>
                <td className="p-3 text-indigo-700">২০,০০,০০০ পয়েন্ট</td>
                <td className="p-3 text-indigo-700">৫০,০০,০০০ পয়েন্ট</td>
                <td className="p-3 text-slate-700">বোর্ড রেজোলিউশন</td>
                <td className="p-3 text-rose-700">১০০% ড্রেন নিষিদ্ধ + ডাবল সাইন</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* Manual Freeze Modal */}
      {freezeModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-slate-200 p-6 max-w-md w-full shadow-2xl space-y-4">
            <div className="flex items-center gap-3 text-rose-600">
              <UserX className="w-6 h-6" />
              <h3 className="font-bold text-base text-slate-900">ম্যানুয়াল অ্যাকাউন্ট ফ্রিজ</h3>
            </div>
            <p className="text-xs text-slate-500">
              যেকোনো অ্যাকাউন্ট আইডি প্রবেশ করিয়ে এর আউটগোয়িং ফান্ড ট্রান্সফার সাময়িক ফ্রিজ করুন।
            </p>
            <div className="space-y-3">
              <div>
                <label className="text-[11px] font-bold text-slate-700 uppercase">অ্যাকাউন্ট আইডি (UID / Phone / Org)</label>
                <input
                  type="text"
                  value={freezeTargetId}
                  onChange={(e) => setFreezeTargetId(e.target.value)}
                  placeholder="e.g. 01700000000 or user_uid"
                  className="w-full mt-1 px-3 py-2 border border-slate-300 rounded-xl text-xs outline-none focus:border-rose-600"
                />
              </div>
              <div>
                <label className="text-[11px] font-bold text-slate-700 uppercase">ফ্রিজ করার কারণ</label>
                <input
                  type="text"
                  value={freezeReason}
                  onChange={(e) => setFreezeReason(e.target.value)}
                  className="w-full mt-1 px-3 py-2 border border-slate-300 rounded-xl text-xs outline-none focus:border-rose-600"
                />
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setFreezeModalOpen(false)}
                className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100"
              >
                বাতিল
              </button>
              <button
                type="button"
                disabled={!freezeTargetId.trim()}
                onClick={() => handleFreezeAccount(freezeTargetId.trim(), true, freezeReason)}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white shadow-xs"
              >
                নিশ্চিত ফ্রিজ করুন
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Emergency Freeze Confirmation Modal */}
      {emergencyModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-slate-200 p-6 max-w-md w-full shadow-2xl space-y-4">
            <div className="flex items-center gap-3 text-rose-600">
              <AlertOctagon className="w-6 h-6" />
              <h3 className="font-bold text-base text-slate-900">
                {emergencyFreeze ? 'ইমার্জেন্সি ফ্রিজ নিষ্ক্রিয় করবেন?' : 'ইমার্জেন্সি ফ্রিজ সক্রিয় করবেন?'}
              </h3>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              {emergencyFreeze
                ? 'সিস্টেমের সমস্ত গ্রাহক ও মার্চেন্টের স্বাভাবিক বহির্গামী ট্রান্সফার পুনরায় চালু হবে।'
                : 'মনোযোগ: এই সুইচ চালু করলে প্ল্যাটফর্মের সব অ্যাকাউন্টের আউটগোয়িং ফান্ড সাময়িক স্থগিত থাকবে। বিদ্যমান ব্যালেন্স অক্ষত থাকবে।'}
            </p>
            <form onSubmit={handleToggleEmergencyFreeze} className="space-y-4">
              <div>
                <label className="text-[11px] font-bold text-slate-700 uppercase">সুপার অ্যাডমিন সিকিউরিটি পিন (Master PIN)</label>
                <div className="relative mt-1">
                  <Key className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    value={securityPin}
                    onChange={(e) => setSecurityPin(e.target.value)}
                    placeholder="মাস্টার সিকিউরিটি পিন লিখুন"
                    className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-xl text-xs outline-none focus:border-rose-600"
                  />
                </div>
              </div>
              {emergencyFreeze && (
                <>
                  <div>
                    <label className="text-[11px] font-bold text-slate-700 uppercase">২য় অনুমোদনকারীর অনুমোদন আইডি (Approval ID)</label>
                    <input
                      type="text"
                      value={unfreezeApprovalId}
                      onChange={(e) => setUnfreezeApprovalId(e.target.value)}
                      placeholder="APR-... (২য় ব্যক্তির অনুমোদিত আইডি)"
                      className="w-full mt-1 px-3 py-2 border border-slate-300 rounded-xl text-xs outline-none focus:border-emerald-600"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-slate-700 uppercase">অথবা স্বাধীন আনফ্রিজ সিক্রেট (Optional Secret)</label>
                    <input
                      type="password"
                      value={independentSecret}
                      onChange={(e) => setIndependentSecret(e.target.value)}
                      placeholder="স্বাধীন সিকিউরিটি কোড (যদি কনফিগার করা থাকে)"
                      className="w-full mt-1 px-3 py-2 border border-slate-300 rounded-xl text-xs outline-none focus:border-emerald-600"
                    />
                  </div>
                </>
              )}
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setEmergencyModalOpen(false);
                    setSecurityPin('');
                    setUnfreezeApprovalId('');
                    setIndependentSecret('');
                  }}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  className={`px-4 py-2 rounded-xl text-xs font-bold text-white shadow-xs ${
                    emergencyFreeze ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-rose-600 hover:bg-rose-700'
                  }`}
                >
                  {emergencyFreeze ? 'হ্যাঁ, আনফ্রিজ করুন' : 'হ্যাঁ, ইমার্জেন্সি ফ্রিজ করুন'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
