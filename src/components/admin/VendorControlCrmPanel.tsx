import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  Globe,
  History,
  Lock,
  RefreshCw,
  Search,
  Trash2,
  Unlock,
  Users,
  XCircle,
} from 'lucide-react';
import { optionalAuthFetch } from '../../lib/firebase.ts';

export interface CrmUserRow {
  uid: string;
  displayName: string;
  email: string;
  role: string;
  walletBalance: number;
}

export interface CrmVendorRow {
  id: number;
  slug?: string;
  shopNameBn: string;
  shopNameEn?: string;
  category: string;
  phone: string;
  address?: string;
  verified: boolean;
  locked?: boolean;
  manualLocked?: boolean;
  autoExpired?: boolean;
  accessMode?: 'permanent' | 'demo' | 'lease';
  planTier?: 'free' | 'starter' | 'growth' | 'enterprise';
  billingStatus?: 'pending_approval' | 'active' | 'past_due' | 'locked' | 'expired';
  commissionRatePercent?: number;
  monthlyFeeBdt?: number;
  paidUntilNote?: string;
  approvedAt?: string | null;
  isPendingApproval?: boolean;
  expiresAt?: string | null;
  daysRemaining?: number | null;
  leaseNote?: string;
  customDomain?: string;
  lockReason?: string;
  lockedAt?: string | null;
  productCount?: number;
  pendingDeleteCount?: number;
  ledger?: {
    totalOrders: number;
    pendingOrders: number;
    deliveredOrders: number;
    grossRevenue: number;
    commissionDue: number;
    netPayable: number;
    commissionRatePercent: number;
  };
  createdAt?: string;
}

export interface CrmVendorEventRow {
  id: string;
  eventType: string;
  vendorId: number | null;
  shopNameBn: string;
  productId?: number | null;
  productName?: string;
  actorUid: string;
  actorRole: string;
  summary: string;
  status?: 'pending' | 'approved' | 'rejected';
  resolutionNote?: string;
  resolvedAt?: string | null;
  resolvedByUid?: string;
  createdAt: string;
}

interface VendorControlCrmPanelProps {
  users: CrmUserRow[];
  vendors: CrmVendorRow[];
  history: CrmVendorEventRow[];
  onRefresh: () => void;
  onToast: (message: string, type?: 'success' | 'error' | 'info') => void;
}

type VendorFilter = 'all' | 'active' | 'locked' | 'expired' | 'timed' | 'pending_del';
type HistoryFilter = 'all' | 'delete' | 'lock' | 'access' | 'product' | 'register';

const EVENT_BADGE: Record<string, { label: string; cls: string }> = {
  'vendor.registered': { label: 'রেজিস্ট্রেশন', cls: 'bg-sky-50 text-sky-700 border-sky-200' },
  'vendor.product_created': { label: 'পণ্য পুশ', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  'vendor.product_updated': { label: 'পণ্য আপডেট', cls: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  'vendor.lock': { label: 'শপ লক', cls: 'bg-rose-50 text-rose-700 border-rose-200' },
  'vendor.unlock': { label: 'শপ আনলক', cls: 'bg-teal-50 text-teal-700 border-teal-200' },
  'vendor.lease_updated': { label: 'মেয়াদ/লিজ', cls: 'bg-violet-50 text-violet-700 border-violet-200' },
  'vendor.payment_approved': { label: 'পেমেন্ট অনুমোদন', cls: 'bg-emerald-100 text-emerald-800 border-emerald-300' },
  'vendor.domain_updated': { label: 'ডোমেইন', cls: 'bg-cyan-50 text-cyan-700 border-cyan-200' },
  'vendor.delete_request': { label: 'ডিলিট রিকোয়েস্ট', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  'vendor.delete_approved': { label: 'ডিলিট অনুমোদিত', cls: 'bg-rose-100 text-rose-800 border-rose-200' },
  'vendor.delete_rejected': { label: 'ডিলিট প্রত্যাখ্যাত', cls: 'bg-slate-100 text-slate-700 border-slate-300' },
};

function toDateInputValue(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function addDaysIso(days: number): string {
  const d = new Date();
  d.setHours(23, 59, 59, 999);
  d.setDate(d.getDate() + days);
  return toDateInputValue(d.toISOString());
}

function modeLabel(mode?: 'permanent' | 'demo' | 'lease'): string {
  if (mode === 'demo') return 'ডেমো';
  if (mode === 'lease') return 'লিজ';
  return 'স্থায়ী';
}

export function VendorControlCrmPanel({
  users,
  vendors,
  history,
  onRefresh,
  onToast,
}: VendorControlCrmPanelProps) {
  const [searchQ, setSearchQ] = useState('');
  const [vendorFilter, setVendorFilter] = useState<VendorFilter>('all');
  const [historyFilter, setHistoryFilter] = useState<HistoryFilter>('all');
  const [expandedVendorId, setExpandedVendorId] = useState<number | null>(null);
  const [busyVendorId, setBusyVendorId] = useState<number | null>(null);
  const [busyEventId, setBusyEventId] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Draft controls per expanded vendor
  const [lockReasonDraft, setLockReasonDraft] = useState('');
  const [modeDraft, setModeDraft] = useState<'permanent' | 'demo' | 'lease'>('permanent');
  const [planTierDraft, setPlanTierDraft] = useState<'free' | 'starter' | 'growth' | 'enterprise'>('free');
  const [billingStatusDraft, setBillingStatusDraft] = useState<'pending_approval' | 'active' | 'past_due' | 'locked' | 'expired'>('active');
  const [commissionDraft, setCommissionDraft] = useState('10');
  const [monthlyFeeDraft, setMonthlyFeeDraft] = useState('0');
  const [expiryDateDraft, setExpiryDateDraft] = useState('');
  const [leaseNoteDraft, setLeaseNoteDraft] = useState('');
  const [customDomainDraft, setCustomDomainDraft] = useState('');
  const [unlockOnSave, setUnlockOnSave] = useState(true);
  const [decisionNoteDraft, setDecisionNoteDraft] = useState<Record<string, string>>({});

  // Master Router (প্রাচীন অমনিকেয়ার এআই) command box state
  const [routerInput, setRouterInput] = useState('');
  const [routerBusy, setRouterBusy] = useState(false);
  const [routerResult, setRouterResult] = useState<{
    traceId: string;
    intent: string;
    routedAgent: string;
    targetScope: string;
    tenantIsolated: boolean;
    answerBn: string;
  } | null>(null);

  const openVendorDrawer = (v: CrmVendorRow) => {
    if (expandedVendorId === v.id) {
      setExpandedVendorId(null);
      return;
    }
    setExpandedVendorId(v.id);
    setLockReasonDraft(v.lockReason || 'কোম্পানির সাথে যোগাযোগ করুন');
    setModeDraft(v.accessMode || 'permanent');
    setPlanTierDraft(v.planTier || 'free');
    setBillingStatusDraft(v.billingStatus || (v.locked ? 'locked' : 'active'));
    setCommissionDraft(String(v.commissionRatePercent ?? 10));
    setMonthlyFeeDraft(String(v.monthlyFeeBdt ?? 0));
    setExpiryDateDraft(toDateInputValue(v.expiresAt));
    setLeaseNoteDraft(v.leaseNote || '');
    setCustomDomainDraft(v.customDomain || '');
    setUnlockOnSave(true);
  };

  const pendingDeleteRequests = useMemo(
    () =>
      history.filter(
        (ev) =>
          ev.eventType === 'vendor.delete_request' &&
          ev.status !== 'approved' &&
          ev.status !== 'rejected',
      ),
    [history],
  );

  const stats = useMemo(() => {
    const active = vendors.filter((v) => !v.locked).length;
    const locked = vendors.filter((v) => Boolean(v.locked)).length;
    const expired = vendors.filter((v) => Boolean(v.autoExpired)).length;
    const timed = vendors.filter((v) => v.accessMode === 'demo' || v.accessMode === 'lease').length;
    return { total: vendors.length, active, locked, expired, timed, pendingDel: pendingDeleteRequests.length };
  }, [vendors, pendingDeleteRequests.length]);

  const filteredVendors = useMemo(() => {
    const q = searchQ.trim().toLowerCase();
    return vendors.filter((v) => {
      if (vendorFilter === 'active' && v.locked) return false;
      if (vendorFilter === 'locked' && !v.locked) return false;
      if (vendorFilter === 'expired' && !v.autoExpired) return false;
      if (vendorFilter === 'timed' && v.accessMode !== 'demo' && v.accessMode !== 'lease') return false;
      if (vendorFilter === 'pending_del' && !(v.pendingDeleteCount && v.pendingDeleteCount > 0)) return false;
      if (!q) return true;
      return (
        (v.shopNameBn || '').toLowerCase().includes(q) ||
        (v.shopNameEn || '').toLowerCase().includes(q) ||
        (v.slug || '').toLowerCase().includes(q) ||
        (v.phone || '').toLowerCase().includes(q) ||
        (v.category || '').toLowerCase().includes(q) ||
        (v.customDomain || '').toLowerCase().includes(q)
      );
    });
  }, [vendors, vendorFilter, searchQ]);

  const filteredHistory = useMemo(() => {
    return history.filter((ev) => {
      if (historyFilter === 'all') return true;
      if (historyFilter === 'delete') return ev.eventType.includes('delete');
      if (historyFilter === 'lock') return ev.eventType === 'vendor.lock' || ev.eventType === 'vendor.unlock';
      if (historyFilter === 'access') return ev.eventType === 'vendor.lease_updated' || ev.eventType === 'vendor.domain_updated';
      if (historyFilter === 'product') return ev.eventType === 'vendor.product_created' || ev.eventType === 'vendor.product_updated';
      if (historyFilter === 'register') return ev.eventType === 'vendor.registered';
      return true;
    });
  }, [history, historyFilter]);

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1600);
    } catch {
      onToast('কপি করা যায়নি।', 'error');
    }
  };

  const handleToggleLock = async (vendor: CrmVendorRow, nextLocked: boolean, reasonText?: string) => {
    setBusyVendorId(vendor.id);
    try {
      const resp = await optionalAuthFetch(`/api/platform/admin/vendors/${vendor.id}/lock`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          locked: nextLocked,
          reason: nextLocked ? (reasonText ?? 'কোম্পানির সাথে যোগাযোগ করুন').trim() : '',
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        onToast(data.error || 'লক স্ট্যাটাস পরিবর্তন করা যায়নি।', 'error');
        return;
      }
      onToast(
        nextLocked
          ? `"${vendor.shopNameBn}" শপ লক করা হয়েছে।`
          : `"${vendor.shopNameBn}" শপ আনলক করা হয়েছে।`,
        'success',
      );
      onRefresh();
    } catch {
      onToast('সার্ভারের সাথে সংযোগ ব্যর্থ হয়েছে।', 'error');
    } finally {
      setBusyVendorId(null);
    }
  };

  const handleSaveAccess = async (vendor: CrmVendorRow) => {
    setBusyVendorId(vendor.id);
    try {
      const expiresAtIso = expiryDateDraft ? new Date(`${expiryDateDraft}T23:59:59.999`).toISOString() : null;
      const resp = await optionalAuthFetch(`/api/platform/admin/vendors/${vendor.id}/access`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accessMode: modeDraft,
          planTier: planTierDraft,
          billingStatus: billingStatusDraft,
          commissionRatePercent: Math.min(50, Math.max(0, Math.round(Number(commissionDraft) || 0))),
          monthlyFeeBdt: Math.max(0, Math.round(Number(monthlyFeeDraft) || 0)),
          expiresAt: modeDraft === 'permanent' && !expiryDateDraft ? null : expiresAtIso,
          leaseNote: leaseNoteDraft.trim(),
          customDomain: customDomainDraft.trim(),
          unlockIfExtended: unlockOnSave && Boolean(vendor.manualLocked) && (!expiresAtIso || Date.parse(expiresAtIso) > Date.now()),
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        onToast(data.error || 'অ্যাক্সেস ও মেয়াদ সংরক্ষণ করা যায়নি।', 'error');
        return;
      }
      onToast(`"${vendor.shopNameBn}" এর প্ল্যান, বিলিং, মেয়াদ ও ডোমেইন আপডেট হয়েছে।`, 'success');
      onRefresh();
    } catch {
      onToast('সার্ভারের সাথে সংযোগ ব্যর্থ হয়েছে।', 'error');
    } finally {
      setBusyVendorId(null);
    }
  };

  const handleApprovePayment = async (vendor: CrmVendorRow, extendDays = 30) => {
    setBusyVendorId(vendor.id);
    try {
      const resp = await optionalAuthFetch(`/api/platform/admin/vendors/${vendor.id}/approve-payment`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          extendDays,
          planTier: planTierDraft,
          note: `সুপার অ্যাডমিন অনুমোদন (+${extendDays} দিন)`,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        onToast(data.error || 'পেমেন্ট অনুমোদন করা যায়নি।', 'error');
        return;
      }
      onToast(data.message || `"${vendor.shopNameBn}" শপের পেমেন্ট অনুমোদিত হয়েছে।`, 'success');
      onRefresh();
    } catch {
      onToast('সার্ভারের সাথে সংযোগ ব্যর্থ হয়েছে।', 'error');
    } finally {
      setBusyVendorId(null);
    }
  };

  const handleRunMasterRouter = async (promptText: string) => {
    const q = promptText.trim();
    if (!q || routerBusy) return;
    setRouterBusy(true);
    try {
      const resp = await optionalAuthFetch('/api/multi-agent/master-route', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ instruction: q }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        onToast(data.error || 'Master Router নির্দেশনা প্রসেস করা যায়নি।', 'error');
        return;
      }
      setRouterResult(data);
    } catch {
      onToast('সার্ভারের সাথে সংযোগ ব্যর্থ হয়েছে।', 'error');
    } finally {
      setRouterBusy(false);
    }
  };

  const handleResolveDelete = async (ev: CrmVendorEventRow, decision: 'approve' | 'reject') => {
    setBusyEventId(ev.id);
    try {
      const resp = await optionalAuthFetch(`/api/platform/admin/vendors/delete-requests/${encodeURIComponent(ev.id)}/resolve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          decision,
          note: (decisionNoteDraft[ev.id] || '').trim(),
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        onToast(data.error || 'ডিলিট অনুরোধ নিষ্পত্তি করা যায়নি।', 'error');
        return;
      }
      onToast(
        data.message || (decision === 'approve' ? 'অনুরোধ অনুমোদিত হয়েছে।' : 'অনুরোধ প্রত্যাখ্যান করা হয়েছে।'),
        'success',
      );
      setDecisionNoteDraft((prev) => {
        const next = { ...prev };
        delete next[ev.id];
        return next;
      });
      onRefresh();
    } catch {
      onToast('সার্ভারের সাথে সংযোগ ব্যর্থ হয়েছে।', 'error');
    } finally {
      setBusyEventId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Master Router — প্রাচীন অমনিকেয়ার এআই (Super Admin Master Key) */}
      <div className="bg-slate-900 text-white rounded-2xl p-4 sm:p-5 space-y-3 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-extrabold">প্রাচীন অমনিকেয়ার এআই — Master Router (Super Admin)</h3>
            <p className="text-[11px] text-slate-300">
              ইনটেন্ট, টেন্যান্ট ও ক্যাটাগরি অনুযায়ী উপযুক্ত এজেন্টে নির্দেশ রাউট করে (ক্রস-টেন্যান্ট আইসোলেশন বাধ্যতামূলক)
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {['সিস্টেম সারসংক্ষেপ', 'পেন্ডিং অনুমোদন', 'হিসাব ও কমিশন', 'ডোমেইন স্ট্যাটাস'].map((chip) => (
              <button
                key={chip}
                type="button"
                onClick={() => {
                  setRouterInput(chip);
                  void handleRunMasterRouter(chip);
                }}
                className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[10px] font-bold"
              >
                {chip}
              </button>
            ))}
          </div>
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleRunMasterRouter(routerInput);
          }}
          className="flex flex-col sm:flex-row gap-2"
        >
          <input
            type="text"
            value={routerInput}
            onChange={(e) => setRouterInput(e.target.value)}
            placeholder="যেমন: bangla-organic-bazar এর হিসাব দেখাও অথবা পেন্ডিং পেমেন্ট তালিকা"
            className="flex-1 rounded-xl bg-white/10 border border-white/20 px-3.5 py-2 text-xs text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-white/30"
          />
          <button
            type="submit"
            disabled={routerBusy || !routerInput.trim()}
            className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 disabled:opacity-60 text-slate-950 text-xs font-extrabold shrink-0"
          >
            {routerBusy ? 'রাউট হচ্ছে...' : 'Master Route'}
          </button>
        </form>
        {routerResult && (
          <div className="rounded-xl bg-white/10 border border-white/15 p-3.5 space-y-1.5 text-xs">
            <div className="flex flex-wrap items-center gap-2 text-[10px] font-mono text-emerald-300">
              <span>Trace: {routerResult.traceId}</span>
              <span>Agent: {routerResult.routedAgent}</span>
              <span>Scope: {routerResult.targetScope}</span>
              <span>{routerResult.tenantIsolated ? 'Tenant Isolated' : 'Master Scope'}</span>
            </div>
            <p className="whitespace-pre-line text-slate-100 leading-relaxed">{routerResult.answerBn}</p>
          </div>
        )}
      </div>

      {/* KPI Summary Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          { label: 'মোট ভেন্ডর', value: stats.total, cls: 'text-slate-900 bg-white border-slate-200' },
          { label: 'সক্রিয় শপ', value: stats.active, cls: 'text-emerald-700 bg-emerald-50/70 border-emerald-200' },
          { label: 'লকড শপ', value: stats.locked, cls: 'text-rose-700 bg-rose-50/70 border-rose-200' },
          { label: 'মেয়াদ শেষ', value: stats.expired, cls: 'text-orange-700 bg-orange-50/70 border-orange-200' },
          { label: 'ডেমো / লিজ', value: stats.timed, cls: 'text-violet-700 bg-violet-50/70 border-violet-200' },
          { label: 'পেন্ডিং ডিলিট', value: stats.pendingDel, cls: 'text-amber-800 bg-amber-50/80 border-amber-200' },
        ].map((kpi) => (
          <div key={kpi.label} className={`rounded-2xl border px-3.5 py-3 shadow-xs ${kpi.cls}`}>
            <p className="text-[11px] font-bold opacity-80">{kpi.label}</p>
            <p className="text-xl font-extrabold font-mono mt-0.5">{kpi.value}</p>
          </div>
        ))}
      </div>

      {/* Pending Delete Request Quick Queue */}
      {pendingDeleteRequests.length > 0 && (
        <div className="bg-amber-50/90 border border-amber-200 rounded-2xl overflow-hidden shadow-xs">
          <div className="px-4 py-3 border-b border-amber-200 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-amber-900">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <p className="text-xs font-extrabold">
                পেন্ডিং ডিলিট-রিকোয়েস্ট ({pendingDeleteRequests.length}) — অনুমোদন করলে পণ্য নিরাপদে রিসাইকেল বিনে আর্কাইভ হবে
              </p>
            </div>
          </div>
          <div className="divide-y divide-amber-200/70">
            {pendingDeleteRequests.map((ev) => {
              const busy = busyEventId === ev.id;
              return (
                <div key={ev.id} className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-white/70">
                  <div className="space-y-1 min-w-0">
                    <p className="text-xs font-bold text-slate-900">{ev.summary}</p>
                    <p className="text-[10px] text-slate-500">
                      শপ: {ev.shopNameBn} · সময়: {new Date(ev.createdAt).toLocaleString('bn-BD')}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <input
                      type="text"
                      value={decisionNoteDraft[ev.id] || ''}
                      onChange={(e) => setDecisionNoteDraft((p) => ({ ...p, [ev.id]: e.target.value }))}
                      placeholder="মন্তব্য / কারণ (ঐচ্ছিক)"
                      className="border border-slate-300 rounded-lg px-2.5 py-1.5 text-[11px] bg-white w-44"
                    />
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleResolveDelete(ev, 'approve')}
                      className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white text-[11px] font-bold inline-flex items-center gap-1"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" /> অনুমোদন (আর্কাইভ)
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleResolveDelete(ev, 'reject')}
                      className="px-3 py-1.5 rounded-lg bg-slate-700 hover:bg-slate-800 disabled:opacity-60 text-white text-[11px] font-bold inline-flex items-center gap-1"
                    >
                      <XCircle className="w-3.5 h-3.5" /> প্রত্যাখ্যান
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Unified Vendor Control Center */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm">
        <div className="p-4 border-b border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-extrabold text-slate-900">
              সমন্বিত ভেন্ডর ও ব্যবসায়ী নিয়ন্ত্রণ কেন্দ্র ({filteredVendors.length}/{vendors.length})
            </h3>
            <p className="text-[11px] text-slate-500">
              এক জায়গায় প্রতিটি শপের লক/আনলক, ডেমো/লিজ মেয়াদ, সাবডোমেইন/কাস্টম ডোমেইন, ডিলিট-রিকোয়েস্ট ও হিস্ট্রি
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQ}
                onChange={(e) => setSearchQ(e.target.value)}
                placeholder="শপ, ফোন, স্লাগ, ডোমেইন..."
                className="pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 text-xs w-52 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#8E1B31]/20"
              />
            </div>
            <button
              type="button"
              onClick={onRefresh}
              className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold inline-flex items-center gap-1"
            >
              <RefreshCw className="w-3.5 h-3.5" /> রিফ্রেশ
            </button>
          </div>
        </div>

        {/* Filter Chips */}
        <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-100 flex flex-wrap gap-1.5">
          {(
            [
              ['all', `সব (${stats.total})`],
              ['active', `সক্রিয় (${stats.active})`],
              ['locked', `লকড (${stats.locked})`],
              ['expired', `মেয়াদ শেষ (${stats.expired})`],
              ['timed', `ডেমো/লিজ (${stats.timed})`],
              ['pending_del', `ডিলিট পেন্ডিং (${stats.pendingDel})`],
            ] as Array<[VendorFilter, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setVendorFilter(id)}
              className={`px-3 py-1 rounded-lg text-[11px] font-bold transition ${
                vendorFilter === id
                  ? 'bg-slate-900 text-white'
                  : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Vendor Rows */}
        <div className="divide-y divide-slate-100">
          {filteredVendors.length === 0 ? (
            <p className="p-8 text-center text-xs text-slate-400">এই ফিল্টারে কোনো ভেন্ডর পাওয়া যায়নি।</p>
          ) : (
            filteredVendors.map((v) => {
              const isOpen = expandedVendorId === v.id;
              const isBusy = busyVendorId === v.id;
              const locked = Boolean(v.locked);
              const vendorEvents = history.filter((e) => e.vendorId === v.id);
              const vendorDelReqs = vendorEvents.filter((e) => e.eventType === 'vendor.delete_request');
              const slugText = v.slug || `shop-${v.id}`;

              return (
                <div key={v.id} className="transition-colors">
                  <div className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 hover:bg-slate-50/70">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-extrabold text-slate-900">{v.shopNameBn}</span>
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                            v.autoExpired
                              ? 'bg-orange-100 text-orange-800 border-orange-200'
                              : locked
                                ? 'bg-rose-100 text-rose-700 border-rose-200'
                                : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          }`}
                        >
                          {locked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                          {v.autoExpired ? 'মেয়াদ শেষ · লকড' : locked ? 'লকড' : 'সক্রিয়'}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                            v.accessMode === 'demo'
                              ? 'bg-sky-50 text-sky-700 border-sky-200'
                              : v.accessMode === 'lease'
                                ? 'bg-violet-50 text-violet-700 border-violet-200'
                                : 'bg-slate-100 text-slate-600 border-slate-200'
                          }`}
                        >
                          {modeLabel(v.accessMode)}
                          {v.daysRemaining !== null && v.daysRemaining !== undefined
                            ? v.daysRemaining > 0
                              ? ` · বাকি ${v.daysRemaining} দিন`
                              : ' · মেয়াদ উত্তীর্ণ'
                            : ''}
                        </span>
                        {(v.pendingDeleteCount || 0) > 0 && (
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-200 inline-flex items-center gap-1">
                            <Trash2 className="w-3 h-3" /> ডিলিট রিকোয়েস্ট ({v.pendingDeleteCount})
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500">
                        {v.category} · {v.productCount ?? 0} পণ্য · প্ল্যান:{' '}
                        <span className="font-bold text-slate-700">{v.planTier || 'free'}</span> ({v.billingStatus || 'active'}) · বিক্রি:{' '}
                        <span className="font-mono font-bold text-slate-800">৳{v.ledger?.grossRevenue ?? 0}</span> · কমিশন:{' '}
                        <span className="font-mono text-[#8E1B31]">৳{v.ledger?.commissionDue ?? 0}</span> · স্লাগ:{' '}
                        <span className="font-mono">/{slugText}</span>
                        {v.customDomain ? ` · ডোমেইন: ${v.customDomain}` : ''}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleToggleLock(v, !v.manualLocked)}
                        className={`px-3 py-1.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 transition disabled:opacity-60 ${
                          v.manualLocked
                            ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                            : 'bg-rose-600 hover:bg-rose-700 text-white'
                        }`}
                      >
                        {v.manualLocked ? <Unlock className="w-3 h-3" /> : <Lock className="w-3 h-3" />}
                        {isBusy ? '...' : v.manualLocked ? 'আনলক' : 'লক'}
                      </button>
                      <button
                        type="button"
                        onClick={() => openVendorDrawer(v)}
                        className={`px-3 py-1.5 rounded-lg text-[11px] font-bold border inline-flex items-center gap-1 transition ${
                          isOpen
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-800 border-slate-300 hover:bg-slate-100'
                        }`}
                      >
                        {isOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                        পূর্ণ নিয়ন্ত্রণ
                      </button>
                    </div>
                  </div>

                  {/* Expanded Unified Control Drawer */}
                  {isOpen && (
                    <div className="bg-slate-50 border-t border-slate-200 p-4 sm:p-5 space-y-5">
                      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                        {/* 1. Lock / Reason */}
                        <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
                          <p className="text-xs font-extrabold text-slate-900 flex items-center gap-1.5">
                            <Lock className="w-3.5 h-3.5 text-rose-600" /> লক / আনলক নিয়ন্ত্রণ
                          </p>
                          <p className="text-[11px] text-slate-500">
                            লক বা মেয়াদ শেষ হলে ভেন্ডর পণ্য আপলোড/আপডেট করতে পারবে না এবং «কোম্পানির সাথে যোগাযোগ করুন» বার্তা দেখবে।
                          </p>
                          <textarea
                            rows={2}
                            value={lockReasonDraft}
                            onChange={(e) => setLockReasonDraft(e.target.value)}
                            placeholder="লকের কারণ (যেমন: পেমেন্ট বাকি, কোম্পানির সাথে যোগাযোগ করুন)"
                            className="w-full border border-slate-300 rounded-lg px-2.5 py-2 text-xs"
                          />
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleToggleLock(v, true, lockReasonDraft)}
                              className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white text-[11px] font-bold inline-flex items-center gap-1"
                            >
                              <Lock className="w-3 h-3" /> কারণসহ লক করুন
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleToggleLock(v, false)}
                              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-[11px] font-bold inline-flex items-center gap-1"
                            >
                              <Unlock className="w-3 h-3" /> আনলক করুন
                            </button>
                          </div>
                        </div>

                        {/* 2. Access Mode & Expiry Control */}
                        <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
                          <p className="text-xs font-extrabold text-slate-900 flex items-center gap-1.5">
                            <CalendarClock className="w-3.5 h-3.5 text-violet-600" /> ডেমো / লিজ ও মেয়াদ (Expiry)
                          </p>
                          <div className="grid grid-cols-3 gap-1.5">
                            {(
                              [
                                ['permanent', 'স্থায়ী'],
                                ['demo', 'ডেমো'],
                                ['lease', 'লিজ'],
                              ] as const
                            ).map(([m, label]) => (
                              <button
                                key={m}
                                type="button"
                                onClick={() => setModeDraft(m)}
                                className={`py-1.5 rounded-lg text-[11px] font-bold border transition ${
                                  modeDraft === m
                                    ? 'bg-violet-700 text-white border-violet-700'
                                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                                }`}
                              >
                                {label}
                              </button>
                            ))}
                          </div>
                          <div>
                            <label className="block text-[10px] font-bold text-slate-600 mb-1">
                              মেয়াদ শেষের তারিখ (খালি থাকলে মেয়াদহীন)
                            </label>
                            <input
                              type="date"
                              value={expiryDateDraft}
                              onChange={(e) => setExpiryDateDraft(e.target.value)}
                              className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs bg-white"
                            />
                            <div className="flex flex-wrap gap-1 mt-1.5">
                              {[7, 15, 30, 90, 365].map((days) => (
                                <button
                                  key={days}
                                  type="button"
                                  onClick={() => {
                                    if (modeDraft === 'permanent') setModeDraft('lease');
                                    setExpiryDateDraft(addDaysIso(days));
                                  }}
                                  className="px-2 py-0.5 rounded bg-slate-100 hover:bg-slate-200 text-[10px] font-bold text-slate-700"
                                >
                                  +{days} দিন
                                </button>
                              ))}
                              <button
                                type="button"
                                onClick={() => setExpiryDateDraft('')}
                                className="px-2 py-0.5 rounded bg-rose-50 hover:bg-rose-100 text-[10px] font-bold text-rose-700"
                              >
                                মেয়াদ মুছুন
                              </button>
                            </div>
                          </div>
                          <div className="grid grid-cols-2 gap-1.5">
                            <select
                              value={planTierDraft}
                              onChange={(e) => setPlanTierDraft(e.target.value as 'free' | 'starter' | 'growth' | 'enterprise')}
                              className="border border-slate-300 rounded-lg px-2 py-1.5 text-[11px] bg-white"
                            >
                              <option value="free">ফ্রি</option>
                              <option value="starter">স্টার্টার</option>
                              <option value="growth">গ্রোথ</option>
                              <option value="enterprise">এন্টারপ্রাইজ</option>
                            </select>
                            <select
                              value={billingStatusDraft}
                              onChange={(e) =>
                                setBillingStatusDraft(
                                  e.target.value as 'pending_approval' | 'active' | 'past_due' | 'locked' | 'expired',
                                )
                              }
                              className="border border-slate-300 rounded-lg px-2 py-1.5 text-[11px] bg-white"
                            >
                              <option value="active">সক্রিয়</option>
                              <option value="pending_approval">অনুমোদন পেন্ডিং</option>
                              <option value="past_due">বকেয়া</option>
                              <option value="locked">লকড</option>
                              <option value="expired">মেয়াদ শেষ</option>
                            </select>
                            <input
                              type="number"
                              min={0}
                              max={50}
                              value={commissionDraft}
                              onChange={(e) => setCommissionDraft(e.target.value)}
                              placeholder="কমিশন %"
                              className="border border-slate-300 rounded-lg px-2 py-1.5 text-[11px] font-mono bg-white"
                            />
                            <input
                              type="number"
                              min={0}
                              value={monthlyFeeDraft}
                              onChange={(e) => setMonthlyFeeDraft(e.target.value)}
                              placeholder="মাসিক ফি ৳"
                              className="border border-slate-300 rounded-lg px-2 py-1.5 text-[11px] font-mono bg-white"
                            />
                          </div>
                          <input
                            type="text"
                            value={leaseNoteDraft}
                            onChange={(e) => setLeaseNoteDraft(e.target.value)}
                            placeholder="চুক্তি / রিনিউয়াল নোট (ঐচ্ছিক)"
                            className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs"
                          />
                          <label className="flex items-center gap-2 text-[11px] text-slate-700">
                            <input
                              type="checkbox"
                              checked={unlockOnSave}
                              onChange={(e) => setUnlockOnSave(e.target.checked)}
                              className="rounded"
                            />
                            মেয়াদ বাড়ালে ম্যানুয়াল লক থাকলে আনলক করুন
                          </label>
                          <div className="grid grid-cols-1 gap-1.5">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleSaveAccess(v)}
                              className="w-full py-2 rounded-lg bg-violet-700 hover:bg-violet-800 disabled:opacity-60 text-white text-xs font-bold"
                            >
                              {isBusy ? 'সংরক্ষণ হচ্ছে...' : 'মেয়াদ ও সাবস্ক্রিপশন সংরক্ষণ করুন'}
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleApprovePayment(v, 30)}
                              className="w-full py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-bold"
                            >
                              পেমেন্ট অনুমোদন ও সক্রিয় (+৩০ দিন)
                            </button>
                          </div>
                        </div>

                        {/* 3. Subdomain & Custom Domain */}
                        <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
                          <p className="text-xs font-extrabold text-slate-900 flex items-center gap-1.5">
                            <Globe className="w-3.5 h-3.5 text-cyan-700" /> শপ লিংক ও ডোমেইন প্রস্তুতি
                          </p>
                          <div className="space-y-1.5 text-[11px]">
                            <p className="text-slate-600 font-semibold">সক্রিয় হ্যাশ URL:</p>
                            <div className="flex items-center gap-1.5">
                              <code className="flex-1 truncate font-mono bg-slate-100 px-2 py-1 rounded text-slate-800">
                                /#shop/{slugText}
                              </code>
                              <button
                                type="button"
                                onClick={() => void copyText(`h-${v.id}`, `${window.location.origin}/#shop/${slugText}`)}
                                className="p-1.5 rounded bg-slate-100 hover:bg-slate-200"
                                title="কপি করুন"
                              >
                                {copiedKey === `h-${v.id}` ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
                              </button>
                              <a
                                href={`/#shop/${encodeURIComponent(slugText)}`}
                                target="_blank"
                                rel="noreferrer"
                                className="p-1.5 rounded bg-teal-50 hover:bg-teal-100 text-teal-800"
                                title="লাইভ শপ খুলুন"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                              </a>
                            </div>
                          </div>
                          <div className="space-y-1 text-[11px]">
                            <p className="text-slate-600 font-semibold">
                              ভবিষ্যৎ সাবডোমেইন <span className="text-amber-700">(DNS/SSL পেন্ডিং)</span>:
                            </p>
                            <code className="block truncate font-mono bg-amber-50 border border-amber-200 px-2 py-1 rounded text-amber-900">
                              {slugText}.prachin360.com
                            </code>
                          </div>
                          <div>
                            <label className="block text-[10px] font-bold text-slate-600 mb-1">
                              কাস্টম ডোমেইন বাইন্ডিং (ঐচ্ছিক, DNS পরে যুক্ত করুন)
                            </label>
                            <input
                              type="text"
                              value={customDomainDraft}
                              onChange={(e) => setCustomDomainDraft(e.target.value)}
                              placeholder="যেমন: shop.mybrand.com"
                              className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-mono"
                            />
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleSaveAccess(v)}
                              className="mt-2 w-full py-1.5 rounded-lg bg-slate-800 hover:bg-slate-900 disabled:opacity-60 text-white text-[11px] font-bold"
                            >
                              ডোমেইন ও সেটিংস আপডেট করুন
                            </button>
                          </div>
                        </div>
                      </div>

                      {/* Vendor-Specific Delete Requests */}
                      {vendorDelReqs.length > 0 && (
                        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                          <div className="px-4 py-2.5 border-b border-slate-100 text-xs font-extrabold text-slate-800 flex items-center gap-1.5">
                            <Trash2 className="w-3.5 h-3.5 text-amber-600" /> এই শপের ডিলিট-রিকোয়েস্ট ({vendorDelReqs.length})
                          </div>
                          <div className="divide-y divide-slate-100">
                            {vendorDelReqs.map((ev) => {
                              const resolved = ev.status === 'approved' || ev.status === 'rejected';
                              const busy = busyEventId === ev.id;
                              return (
                                <div key={ev.id} className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                                  <div>
                                    <p className="font-semibold text-slate-800">{ev.summary}</p>
                                    {ev.resolutionNote && (
                                      <p className="text-[10px] text-slate-500 mt-0.5">সিদ্ধান্ত নোট: {ev.resolutionNote}</p>
                                    )}
                                  </div>
                                  {resolved ? (
                                    <span
                                      className={`px-2 py-0.5 rounded-md text-[10px] font-bold border shrink-0 ${
                                        ev.status === 'approved'
                                          ? 'bg-rose-50 text-rose-700 border-rose-200'
                                          : 'bg-slate-100 text-slate-700 border-slate-300'
                                      }`}
                                    >
                                      {ev.status === 'approved' ? 'অনুমোদিত (আর্কাইভ)' : 'প্রত্যাখ্যাত'}
                                    </span>
                                  ) : (
                                    <div className="flex items-center gap-1.5 shrink-0">
                                      <button
                                        type="button"
                                        disabled={busy}
                                        onClick={() => void handleResolveDelete(ev, 'approve')}
                                        className="px-2.5 py-1 rounded-md bg-rose-600 hover:bg-rose-700 text-white text-[10px] font-bold"
                                      >
                                        অনুমোদন
                                      </button>
                                      <button
                                        type="button"
                                        disabled={busy}
                                        onClick={() => void handleResolveDelete(ev, 'reject')}
                                        className="px-2.5 py-1 rounded-md bg-slate-700 hover:bg-slate-800 text-white text-[10px] font-bold"
                                      >
                                        প্রত্যাখ্যান
                                      </button>
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {/* Vendor-Specific History */}
                      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                        <div className="px-4 py-2.5 border-b border-slate-100 text-xs font-extrabold text-slate-800 flex items-center gap-1.5">
                          <History className="w-3.5 h-3.5 text-slate-600" /> এই শপের হিস্ট্রি ({vendorEvents.length})
                        </div>
                        {vendorEvents.length === 0 ? (
                          <p className="p-4 text-[11px] text-slate-400">এই শপের কোনো ইভেন্ট এখনো রেকর্ড হয়নি।</p>
                        ) : (
                          <div className="divide-y divide-slate-100 max-h-52 overflow-y-auto">
                            {vendorEvents.slice(0, 25).map((ev) => {
                              const b = EVENT_BADGE[ev.eventType] || { label: ev.eventType, cls: 'bg-slate-100 text-slate-700 border-slate-200' };
                              return (
                                <div key={ev.id} className="px-4 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-[11px]">
                                  <div className="flex items-start gap-2 min-w-0">
                                    <span className={`px-1.5 py-0.5 rounded border text-[9px] font-bold shrink-0 ${b.cls}`}>
                                      {b.label}
                                    </span>
                                    <span className="text-slate-700">{ev.summary}</span>
                                  </div>
                                  <span className="text-[10px] font-mono text-slate-400 shrink-0">
                                    {new Date(ev.createdAt).toLocaleString('bn-BD')}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Global History + Customer Directory */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm">
          <div className="p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-extrabold text-slate-800">
                পূর্ণাঙ্গ ভেন্ডর হিস্ট্রি ও অডিট লগ ({filteredHistory.length}/{history.length})
              </p>
              <p className="text-[10px] text-slate-500">
                রেজিস্ট্রেশন, পণ্য পুশ/আপডেট, লক/আনলক, মেয়াদ/লিজ, ডোমেইন ও ডিলিট অনুরোধ
              </p>
            </div>
            <div className="flex flex-wrap gap-1">
              {(
                [
                  ['all', 'সব'],
                  ['delete', 'ডিলিট'],
                  ['lock', 'লক'],
                  ['access', 'মেয়াদ/ডোমেইন'],
                  ['product', 'পণ্য'],
                  ['register', 'রেজিঃ'],
                ] as Array<[HistoryFilter, string]>
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setHistoryFilter(id)}
                  className={`px-2 py-1 rounded-md text-[10px] font-bold ${
                    historyFilter === id ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          {filteredHistory.length === 0 ? (
            <p className="p-6 text-center text-xs text-slate-400">কোনো হিস্ট্রি ইভেন্ট পাওয়া যায়নি।</p>
          ) : (
            <div className="divide-y divide-slate-100 max-h-96 overflow-y-auto">
              {filteredHistory.map((ev) => {
                const b = EVENT_BADGE[ev.eventType] || { label: ev.eventType, cls: 'bg-slate-100 text-slate-700 border-slate-200' };
                return (
                  <div key={ev.id} className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs hover:bg-slate-50/60">
                    <div className="flex items-start gap-2 min-w-0">
                      <span className={`px-2 py-0.5 rounded-md border text-[10px] font-bold shrink-0 ${b.cls}`}>
                        {b.label}
                      </span>
                      <div className="min-w-0">
                        <p className="text-slate-800 leading-snug">{ev.summary}</p>
                        {ev.eventType === 'vendor.delete_request' && ev.status && (
                          <p className="text-[10px] font-bold mt-0.5 text-slate-500">
                            অবস্থা:{' '}
                            {ev.status === 'approved'
                              ? 'অনুমোদিত (আর্কাইভ)'
                              : ev.status === 'rejected'
                                ? 'প্রত্যাখ্যাত'
                                : 'পেন্ডিং'}
                          </p>
                        )}
                      </div>
                    </div>
                    <span className="text-[10px] font-mono text-slate-400 shrink-0">
                      {new Date(ev.createdAt).toLocaleString('bn-BD')}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto shadow-sm">
          <div className="p-4 border-b border-slate-100 text-xs font-extrabold text-slate-800 flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5 text-slate-600" /> কাস্টমার ও অ্যাকাউন্ট ({users.length})
          </div>
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="p-3">নাম</th>
                <th className="p-3">রোল</th>
                <th className="p-3 text-right">ওয়ালেট</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users.length === 0 ? (
                <tr>
                  <td colSpan={3} className="p-6 text-center text-slate-400">
                    কোনো ইউজার ডাটা পাওয়া যায়নি
                  </td>
                </tr>
              ) : (
                users.map((u) => (
                  <tr key={u.uid} className="hover:bg-slate-50/70">
                    <td className="p-3">
                      <div className="font-bold text-slate-800">{u.displayName}</div>
                      <div className="text-[10px] text-slate-400">{u.email}</div>
                    </td>
                    <td className="p-3">{u.role}</td>
                    <td className="p-3 text-right font-mono font-bold">৳{u.walletBalance}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
