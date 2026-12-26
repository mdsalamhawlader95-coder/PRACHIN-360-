import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  Building2,
  CheckCircle2,
  Cpu,
  CreditCard,
  KeyRound,
  Layers,
  Play,
  Plus,
  ScrollText,
  ShieldCheck,
  Users,
  XCircle,
} from 'lucide-react';
import {
  saasFetch,
  type AiProviderDTO,
  type PlanDTO,
  type SaasContextDTO,
  type TenantDTO,
  type TestResultDTO,
} from './saasTypes.ts';

interface PlatformOwnerPanelProps {
  ctx: SaasContextDTO;
  guestId: string;
  onSelectTenant: (tenantId: number) => void;
  onRefreshContext: () => void;
}

type PlatformTab = 'analytics' | 'tenants' | 'plans' | 'providers' | 'billing' | 'resellers' | 'rbac' | 'audit' | 'tests';

export function PlatformOwnerPanel({
  ctx,
  guestId,
  onSelectTenant,
  onRefreshContext,
}: PlatformOwnerPanelProps) {
  const [tab, setTab] = useState<PlatformTab>('analytics');
  const [kpis, setKpis] = useState<Record<string, number | string> | null>(null);
  const [providerUsage, setProviderUsage] = useState<Array<{ provider: string; requests: number; credits: number }>>([]);
  const [tenants, setTenants] = useState<TenantDTO[]>([]);
  const [plans, setPlans] = useState<PlanDTO[]>([]);
  const [providers, setProviders] = useState<AiProviderDTO[]>([]);
  const [invoices, setInvoices] = useState<Array<Record<string, unknown>>>([]);
  const [payments, setPayments] = useState<Array<Record<string, unknown>>>([]);
  const [resellers, setResellers] = useState<Array<Record<string, unknown>>>([]);
  const [commissions, setCommissions] = useState<Array<Record<string, unknown>>>([]);
  const [roles, setRoles] = useState<Array<{ id: number; key: string; name: string; nameBn: string; scope: string; permissionIds: number[] }>>([]);
  const [permissions, setPermissions] = useState<Array<{ id: number; key: string; module: string; description: string }>>([]);
  const [auditLogs, setAuditLogs] = useState<Array<Record<string, unknown>>>([]);
  const [testRun, setTestRun] = useState<{ passedCount: number; totalTests: number; allPassed: boolean; results: TestResultDTO[] } | null>(null);
  const [runningTests, setRunningTests] = useState(false);

  const [notice, setNotice] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // New Tenant form
  const [newBizName, setNewBizName] = useState('');
  const [newBizNameBn, setNewBizNameBn] = useState('');
  const [newBizCat, setNewBizCat] = useState('E-Commerce & Retail');
  const [newBizEmail, setNewBizEmail] = useState('');
  const [newBizPhone, setNewBizPhone] = useState('');
  const [newBizPlan, setNewBizPlan] = useState('free-starter');

  // New Reseller form
  const [resAgency, setResAgency] = useState('');
  const [resEmail, setResEmail] = useState('');
  const [resRate, setResRate] = useState('15');

  const flash = (msg: string, isErr = false) => {
    if (isErr) {
      setErrorMsg(msg);
      setNotice('');
    } else {
      setNotice(msg);
      setErrorMsg('');
    }
  };

  const loadData = useCallback(async () => {
    try {
      const [ana, tRes, pRes, prRes, bRes, rRes, rlRes, auRes] = await Promise.all([
        saasFetch('/analytics/platform', { tenantId: ctx.tenantId, guestId }),
        saasFetch('/tenants', { tenantId: ctx.tenantId, guestId }),
        saasFetch('/plans', { tenantId: ctx.tenantId, guestId }),
        saasFetch('/ai/providers', { tenantId: ctx.tenantId, guestId }),
        saasFetch('/billing/invoices?scope=platform', { tenantId: ctx.tenantId, guestId }),
        saasFetch('/resellers', { tenantId: ctx.tenantId, guestId }),
        saasFetch('/roles', { tenantId: ctx.tenantId, guestId }),
        saasFetch('/audit-logs', { tenantId: ctx.tenantId, guestId }),
      ]);
      setKpis(ana.kpis || null);
      setProviderUsage(ana.providerConsumption || []);
      setTenants(tRes.tenants || []);
      setPlans(pRes.plans || []);
      setProviders(prRes.providers || []);
      setInvoices(bRes.invoices || []);
      setPayments(bRes.payments || []);
      setResellers(rRes.resellers || []);
      setCommissions(rRes.commissions || []);
      setRoles(rlRes.roles || []);
      setPermissions(rlRes.permissions || []);
      setAuditLogs(auRes.logs || []);
    } catch (err) {
      flash(err instanceof Error ? err.message : 'ডেটা লোড করা যায়নি।', true);
    }
  }, [ctx.tenantId, guestId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleCreateTenant = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await saasFetch('/tenants', {
        method: 'POST',
        guestId,
        body: {
          businessName: newBizName,
          businessNameBn: newBizNameBn || newBizName,
          category: newBizCat,
          contactEmail: newBizEmail,
          contactPhone: newBizPhone,
          planSlug: newBizPlan,
        },
      });
      setNewBizName('');
      setNewBizNameBn('');
      setNewBizEmail('');
      setNewBizPhone('');
      flash('নতুন বিজনেস ওয়ার্কস্পেস সফলভাবে তৈরি হয়েছে।');
      loadData();
      onRefreshContext();
    } catch (err) {
      flash(err instanceof Error ? err.message : 'টেন্যান্ট তৈরি করা যায়নি।', true);
    }
  };

  const handleTenantStatus = async (tid: number, status: string) => {
    try {
      await saasFetch(`/tenants/${tid}/status`, {
        method: 'POST',
        guestId,
        body: { status, reason: `Platform policy action: ${status}` },
      });
      flash(`টেন্যান্ট #${tid} স্ট্যাটাস আপডেট হয়েছে (${status})।`);
      loadData();
    } catch (err) {
      flash(err instanceof Error ? err.message : 'স্ট্যাটাস পরিবর্তন করা যায়নি।', true);
    }
  };

  const handleSupportAccess = async (tid: number) => {
    try {
      await saasFetch('/support-access', {
        method: 'POST',
        guestId,
        body: { tenantId: tid, reason: 'Platform Owner audited diagnostics session' },
      });
      flash(`টেন্যান্ট #${tid}-এ ২ ঘণ্টার Audited Support Session লগ করা হয়েছে।`);
      onSelectTenant(tid);
    } catch (err) {
      flash(err instanceof Error ? err.message : 'সাপোর্ট সেশন চালু করা যায়নি।', true);
    }
  };

  const handleToggleProvider = async (p: AiProviderDTO) => {
    try {
      await saasFetch(`/ai/providers/${p.id}`, {
        method: 'PATCH',
        guestId,
        body: { enabled: !p.enabled },
      });
      flash(`${p.displayName} ${!p.enabled ? 'সক্রিয়' : 'নিষ্ক্রিয়'} করা হয়েছে।`);
      loadData();
    } catch (err) {
      flash(err instanceof Error ? err.message : 'প্রোভাইডার পরিবর্তন করা যায়নি।', true);
    }
  };

  const handlePlanPriceUpdate = async (plan: PlanDTO, monthly: string, yearly: string) => {
    try {
      await saasFetch(`/plans/${plan.id}`, {
        method: 'PUT',
        guestId,
        body: { monthlyPrice: Number(monthly), yearlyPrice: Number(yearly) },
      });
      flash(`${plan.name} প্ল্যানের কনফিগারেবল মূল্য আপডেট হয়েছে।`);
      loadData();
    } catch (err) {
      flash(err instanceof Error ? err.message : 'প্ল্যান আপডেট করা যায়নি।', true);
    }
  };

  const handleVerifyPayment = async (paymentId: number, approve: boolean) => {
    try {
      await saasFetch(`/billing/payments/${paymentId}/verify`, {
        method: 'POST',
        guestId,
        body: { approve },
      });
      flash(approve ? 'পেমেন্ট অনুমোদিত হয়েছে ও প্ল্যান সক্রিয় হয়েছে।' : 'পেমেন্ট বাতিল করা হয়েছে।');
      loadData();
    } catch (err) {
      flash(err instanceof Error ? err.message : 'পেমেন্ট যাচাই করা যায়নি।', true);
    }
  };

  const handleCreateReseller = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await saasFetch('/resellers', {
        method: 'POST',
        guestId,
        body: { agencyName: resAgency, contactEmail: resEmail, commissionRatePercent: Number(resRate) },
      });
      setResAgency('');
      setResEmail('');
      flash('নতুন রিসেলার এজেন্সি যুক্ত হয়েছে।');
      loadData();
    } catch (err) {
      flash(err instanceof Error ? err.message : 'রিসেলার তৈরি করা যায়নি।', true);
    }
  };

  const handleRunTests = async () => {
    setRunningTests(true);
    try {
      const data = await saasFetch('/tests/run', { method: 'POST', guestId, tenantId: ctx.tenantId });
      setTestRun(data);
      flash(`${data.passedCount}/${data.totalTests}টি স্বয়ংক্রিয় নিরাপত্তা ও আইসোলেশন টেস্ট পাস করেছে।`);
    } catch (err) {
      flash(err instanceof Error ? err.message : 'টেস্ট রান করা যায়নি।', true);
    } finally {
      setRunningTests(false);
    }
  };

  const tabs: Array<[PlatformTab, string, React.ComponentType<{ className?: string }>]> = [
    ['analytics', 'Analytics', BarChart3],
    ['tenants', `Tenants (${tenants.length})`, Building2],
    ['plans', 'Plans & Quotas', Layers],
    ['providers', 'AI Router', Cpu],
    ['billing', `Billing (${payments.length})`, CreditCard],
    ['resellers', 'Resellers', Users],
    ['rbac', `RBAC (${roles.length})`, KeyRound],
    ['audit', 'Audit Logs', ScrollText],
    ['tests', 'Security Tests', ShieldCheck],
  ];

  return (
    <div className="space-y-5">
      {/* Navigation Tabs */}
      <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-1">
        {tabs.map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition-colors ${
              tab === id
                ? 'bg-[#8E1B31] text-white'
                : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Icon className="w-3.5 h-3.5" /> {label}
          </button>
        ))}
      </div>

      {notice && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-xl px-4 py-2.5 text-xs font-medium">
          {notice}
        </div>
      )}
      {errorMsg && (
        <div className="bg-rose-50 border border-rose-200 text-rose-900 rounded-xl px-4 py-2.5 text-xs font-medium">
          {errorMsg}
        </div>
      )}

      {/* 1. ANALYTICS */}
      {tab === 'analytics' && kpis && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              ['Total Businesses', kpis.totalTenants, 'text-slate-900'],
              ['Active Tenants', kpis.activeTenants, 'text-[#0F766E]'],
              ['Free / Paid', `${kpis.freeTenants} / ${kpis.paidTenants}`, 'text-slate-900'],
              ['MRR (BDT)', `৳${Number(kpis.mrrBdt).toLocaleString('en-US')}`, 'text-[#8E1B31]'],
              ['AI Credits Used', kpis.totalAiCredits, 'text-slate-900'],
              ['Active Channels', kpis.activeChannels, 'text-[#0F766E]'],
              ['Conversations', kpis.totalConversations, 'text-slate-900'],
              ['Automation Runs', kpis.automationExecutions, 'text-slate-900'],
            ].map(([label, val, tone]) => (
              <div key={String(label)} className="bg-white rounded-2xl border border-slate-200 p-4">
                <p className="text-xs text-slate-500 font-medium">{label}</p>
                <p className={`text-2xl font-bold font-mono tabular-nums mt-1 ${tone}`}>{val}</p>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Activity className="w-4 h-4 text-[#0F766E]" /> System & API Health
              </h3>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
                  <p className="text-slate-500">Gemini API Core</p>
                  <p className="font-bold font-mono text-emerald-700 mt-1">{String(kpis.apiHealth).toUpperCase()}</p>
                </div>
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
                  <p className="text-slate-500">Expired Subscriptions</p>
                  <p className="font-bold font-mono text-slate-900 mt-1">{kpis.expiredTenants}</p>
                </div>
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
                  <p className="text-slate-500">Recorded Errors</p>
                  <p className="font-bold font-mono text-rose-700 mt-1">{kpis.systemErrors}</p>
                </div>
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
                  <p className="text-slate-500">Estimated Cost (USD)</p>
                  <p className="font-bold font-mono text-slate-900 mt-1">${kpis.totalEstimatedCostUsd}</p>
                </div>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
              <h3 className="text-sm font-bold text-slate-900">Provider Consumption Breakdown</h3>
              {providerUsage.length === 0 ? (
                <p className="text-xs text-slate-500">এখনও কোনো AI ব্যবহারের লগ তৈরি হয়নি। Tenant Workspace থেকে একটি AI রিকোয়েস্ট চালান।</p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {providerUsage.map((p) => (
                    <div key={p.provider} className="py-2.5 flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-800 uppercase">{p.provider}</span>
                      <span className="font-mono tabular-nums text-slate-600">
                        {p.requests} req · {p.credits} credits
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 2. TENANTS */}
      {tab === 'tenants' && (
        <div className="space-y-5">
          <form onSubmit={handleCreateTenant} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <Plus className="w-4 h-4 text-[#8E1B31]" /> Register New Business Tenant
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input required value={newBizName} onChange={(e) => setNewBizName(e.target.value)} placeholder="Business Name (EN) *" className="border border-slate-300 rounded-xl px-3 py-2 text-xs" />
              <input value={newBizNameBn} onChange={(e) => setNewBizNameBn(e.target.value)} placeholder="প্রতিষ্ঠানের নাম (বাংলা)" className="border border-slate-300 rounded-xl px-3 py-2 text-xs" />
              <input value={newBizCat} onChange={(e) => setNewBizCat(e.target.value)} placeholder="Category" className="border border-slate-300 rounded-xl px-3 py-2 text-xs" />
              <input value={newBizEmail} onChange={(e) => setNewBizEmail(e.target.value)} placeholder="Admin Email" className="border border-slate-300 rounded-xl px-3 py-2 text-xs" />
              <input value={newBizPhone} onChange={(e) => setNewBizPhone(e.target.value)} placeholder="Contact Phone" className="border border-slate-300 rounded-xl px-3 py-2 text-xs" />
              <select value={newBizPlan} onChange={(e) => setNewBizPlan(e.target.value)} className="border border-slate-300 rounded-xl px-3 py-2 text-xs bg-white">
                {plans.map((p) => (
                  <option key={p.id} value={p.slug}>{p.name} (৳{p.monthlyPrice}/mo)</option>
                ))}
              </select>
            </div>
            <button type="submit" className="px-4 py-2 rounded-xl bg-[#8E1B31] hover:bg-[#6C1223] text-white text-xs font-bold">
              ওয়ার্কস্পেস তৈরি করুন
            </button>
          </form>

          <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Business / Workspace</th>
                  <th className="px-4 py-3 font-semibold">Plan</th>
                  <th className="px-4 py-3 font-semibold">AI Wallet</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold">Controls</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {tenants.map((t) => (
                  <tr key={t.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3.5">
                      <div className="font-bold text-slate-900">
                        #{t.id} {t.businessName}{' '}
                        {t.isOriginal && <span className="text-[10px] bg-amber-100 text-amber-900 px-1.5 py-0.5 rounded">ORIGINAL</span>}
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono">{t.workspaceCode} · {t.domains?.[0]?.domain || t.slug}</div>
                    </td>
                    <td className="px-4 py-3.5 font-medium text-slate-800">{t.subscription?.planName || '—'}</td>
                    <td className="px-4 py-3.5 font-mono tabular-nums text-slate-700">{t.wallet?.textCreditsBalance?.toLocaleString('en-US') ?? 0} cr</td>
                    <td className="px-4 py-3.5">
                      <span className={`font-semibold uppercase text-[10px] px-2 py-0.5 rounded ${t.status === 'active' ? 'bg-emerald-50 text-emerald-800' : t.status === 'suspended' ? 'bg-rose-50 text-rose-800' : 'bg-amber-50 text-amber-800'}`}>
                        {t.status}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 flex flex-wrap gap-1.5">
                      <button type="button" onClick={() => onSelectTenant(t.id)} className="px-2.5 py-1 rounded-lg bg-[#0F766E] text-white font-semibold">Open</button>
                      {!t.isOriginal && (
                        <>
                          <button type="button" onClick={() => handleSupportAccess(t.id)} className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold">Support Access</button>
                          <button type="button" onClick={() => handleTenantStatus(t.id, t.status === 'suspended' ? 'active' : 'suspended')} className="px-2.5 py-1 rounded-lg border border-slate-200 text-slate-700 font-semibold">
                            {t.status === 'suspended' ? 'Activate' : 'Suspend'}
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 3. PLANS & ENTITLEMENTS */}
      {tab === 'plans' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {plans.map((p) => (
            <PlanCard key={p.id} plan={p} onSave={handlePlanPriceUpdate} />
          ))}
        </div>
      )}

      {/* 4. SMART AI PROVIDER ROUTER */}
      {tab === 'providers' && (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
          <div className="p-4 border-b border-slate-100">
            <h3 className="text-sm font-bold text-slate-900">Smart AI Provider Router Control</h3>
            <p className="text-xs text-slate-500 mt-0.5">Paid APIs remain disabled by default. Requests route strictly by task, quota, privacy tier, and priority.</p>
          </div>
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
              <tr>
                <th className="px-4 py-3 font-semibold">Provider</th>
                <th className="px-4 py-3 font-semibold">Model</th>
                <th className="px-4 py-3 font-semibold">Tier / Privacy</th>
                <th className="px-4 py-3 font-semibold">Free Quota Today</th>
                <th className="px-4 py-3 font-semibold">State</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {providers.map((p) => (
                <tr key={p.id}>
                  <td className="px-4 py-3.5 font-bold text-slate-900">
                    {p.displayName}
                    <div className="text-[10px] text-slate-500 font-mono">Priority #{p.priority} · {p.providerType}</div>
                  </td>
                  <td className="px-4 py-3.5 font-mono text-slate-700">{p.defaultModel}</td>
                  <td className="px-4 py-3.5">
                    {p.isPaid ? <span className="text-rose-700 font-semibold">PAID</span> : <span className="text-emerald-700 font-semibold">FREE</span>} · {p.privacyTier}
                  </td>
                  <td className="px-4 py-3.5 font-mono tabular-nums">{p.freeUsedToday} / {p.freeDailyQuota}</td>
                  <td className="px-4 py-3.5">
                    <button
                      type="button"
                      onClick={() => handleToggleProvider(p)}
                      className={`px-3 py-1.5 rounded-lg font-bold ${p.enabled ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-700'}`}
                    >
                      {p.enabled ? 'ENABLED' : 'DISABLED'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* 5. BILLING & MANUAL VERIFICATION */}
      {tab === 'billing' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
            <div className="p-4 border-b border-slate-100 font-bold text-sm">Subscription Invoices</div>
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b text-slate-500">
                <tr>
                  <th className="px-4 py-2.5">Invoice</th>
                  <th className="px-4 py-2.5">Tenant</th>
                  <th className="px-4 py-2.5">Total</th>
                  <th className="px-4 py-2.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {invoices.map((inv) => (
                  <tr key={String(inv.id)}>
                    <td className="px-4 py-3 font-mono font-semibold">{String(inv.invoiceNumber)}</td>
                    <td className="px-4 py-3">#{String(inv.tenantId)}</td>
                    <td className="px-4 py-3 font-mono">৳{String(inv.totalAmount)}</td>
                    <td className="px-4 py-3 uppercase font-bold text-[10px]">{String(inv.status)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
            <div className="p-4 border-b border-slate-100 font-bold text-sm">Payment Verification Queue</div>
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b text-slate-500">
                <tr>
                  <th className="px-4 py-2.5">Ref / TrxID</th>
                  <th className="px-4 py-2.5">Amount</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {payments.map((pay) => (
                  <tr key={String(pay.id)}>
                    <td className="px-4 py-3 font-mono">
                      <div className="font-semibold">{String(pay.paymentRef)}</div>
                      <div className="text-[10px] text-slate-500">{String(pay.methodLabel)} · {String(pay.transactionId)}</div>
                    </td>
                    <td className="px-4 py-3 font-mono">৳{String(pay.amount)}</td>
                    <td className="px-4 py-3 text-[10px] uppercase font-bold">{String(pay.status)}</td>
                    <td className="px-4 py-3">
                      {pay.status === 'pending_verification' ? (
                        <div className="flex gap-1.5">
                          <button type="button" onClick={() => handleVerifyPayment(Number(pay.id), true)} className="px-2 py-1 rounded bg-emerald-600 text-white font-semibold">Approve</button>
                          <button type="button" onClick={() => handleVerifyPayment(Number(pay.id), false)} className="px-2 py-1 rounded bg-rose-100 text-rose-800 font-semibold">Reject</button>
                        </div>
                      ) : (
                        <span className="text-slate-400">Reviewed</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 6. RESELLERS */}
      {tab === 'resellers' && (
        <div className="space-y-4">
          <form onSubmit={handleCreateReseller} className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-wrap gap-3 items-end">
            <input required value={resAgency} onChange={(e) => setResAgency(e.target.value)} placeholder="Agency / Reseller Name *" className="border border-slate-300 rounded-xl px-3 py-2 text-xs flex-1 min-w-[160px]" />
            <input required value={resEmail} onChange={(e) => setResEmail(e.target.value)} placeholder="Contact Email *" className="border border-slate-300 rounded-xl px-3 py-2 text-xs flex-1 min-w-[160px]" />
            <input type="number" min={0} max={50} value={resRate} onChange={(e) => setResRate(e.target.value)} placeholder="Comm %" className="border border-slate-300 rounded-xl px-3 py-2 text-xs w-24 font-mono" />
            <button type="submit" className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold">Add Reseller</button>
          </form>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {resellers.map((r) => (
              <div key={String(r.id)} className="bg-white rounded-2xl border border-slate-200 p-4 space-y-1.5 text-xs">
                <div className="flex justify-between font-bold text-slate-900">
                  <span>{String(r.agencyName)}</span>
                  <span className="font-mono text-[#0F766E]">{String(r.commissionRatePercent)}% Comm</span>
                </div>
                <p className="text-slate-500 font-mono">{String(r.resellerCode)} · {String(r.contactEmail)}</p>
                <div className="pt-2 border-t border-slate-100 flex justify-between font-mono tabular-nums">
                  <span>Sales: ৳{String(r.totalSalesBdt)}</span>
                  <span>Earned: ৳{String(r.totalCommissionBdt)}</span>
                </div>
              </div>
            ))}
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-4 text-xs">
            <h4 className="font-bold text-slate-900 mb-2">Recent Commissions ({commissions.length})</h4>
            {commissions.map((c) => (
              <div key={String(c.id)} className="py-1.5 border-t border-slate-100 flex justify-between font-mono">
                <span>Tenant #{String(c.tenantId)} · Sale ৳{String(c.saleAmount)}</span>
                <span className="text-emerald-700 font-bold">৳{String(c.commissionAmount)} ({String(c.status)})</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 7. RBAC 13-ROLE MATRIX */}
      {tab === 'rbac' && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
          <div>
            <h3 className="text-sm font-bold text-slate-900">13 Configurable Roles & {permissions.length} Granular Permissions</h3>
            <p className="text-xs text-slate-500">Enforced strictly on the server via `requirePermission()` middleware.</p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {roles.map((r) => (
              <div key={r.id} className="border border-slate-200 rounded-xl p-3.5 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-900">{r.name}</span>
                  <span className="text-[10px] font-mono uppercase bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded">{r.scope}</span>
                </div>
                <p className="text-[11px] text-slate-500">{r.nameBn}</p>
                <p className="text-[11px] font-mono text-[#0F766E] pt-1">{r.permissionIds.length} permissions granted</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 8. AUDIT LOGS */}
      {tab === 'audit' && (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b text-slate-500">
              <tr>
                <th className="px-4 py-3 font-semibold">Event</th>
                <th className="px-4 py-3 font-semibold">Actor</th>
                <th className="px-4 py-3 font-semibold">Tenant</th>
                <th className="px-4 py-3 font-semibold">Summary</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {auditLogs.map((l) => (
                <tr key={String(l.id)}>
                  <td className="px-4 py-3 font-mono font-semibold text-slate-800">{String(l.eventType)}</td>
                  <td className="px-4 py-3 text-slate-600">{String(l.actorRole)}</td>
                  <td className="px-4 py-3 font-mono">{l.tenantId ? `#${String(l.tenantId)}` : 'GLOBAL'}</td>
                  <td className="px-4 py-3 text-slate-700">{String(l.summary)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* 9. AUTOMATED SECURITY & TENANT ISOLATION TESTS */}
      {tab === 'tests' && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-slate-900">Automated SaaS Acceptance & Isolation Tests</h3>
              <p className="text-xs text-slate-500 mt-0.5">Runs live checks against PostgreSQL tables, encryption, HMAC webhooks, AI router policy, and loop guards.</p>
            </div>
            <button
              type="button"
              onClick={handleRunTests}
              disabled={runningTests}
              className="px-4 py-2.5 rounded-xl bg-[#0F766E] hover:bg-[#0D5C56] disabled:opacity-60 text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap"
            >
              <Play className="w-3.5 h-3.5" /> {runningTests ? 'চলছে...' : 'Run All Tests'}
            </button>
          </div>

          {testRun && (
            <div className="space-y-2.5">
              <div className={`px-4 py-2.5 rounded-xl text-xs font-bold ${testRun.allPassed ? 'bg-emerald-50 text-emerald-900 border border-emerald-200' : 'bg-rose-50 text-rose-900 border border-rose-200'}`}>
                Result: {testRun.passedCount} / {testRun.totalTests} Passed
              </div>
              {testRun.results.map((r) => (
                <div key={r.suite} className="border border-slate-200 rounded-xl p-3 flex items-start gap-2.5 text-xs">
                  {r.passed ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  ) : (
                    <XCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  )}
                  <div>
                    <p className="font-bold text-slate-900">{r.suite}</p>
                    <p className="text-slate-600 mt-0.5">{r.detail}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function PlanCard({
  plan,
  onSave,
}: {
  plan: PlanDTO;
  onSave: (plan: PlanDTO, monthly: string, yearly: string) => void;
}) {
  const [m, setM] = useState(plan.monthlyPrice);
  const [y, setY] = useState(plan.yearlyPrice);
  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
      <div className="flex justify-between items-start gap-2">
        <div>
          <h4 className="font-bold text-slate-900 text-sm">{plan.name}</h4>
          <p className="text-[11px] text-slate-500">{plan.nameBn}</p>
        </div>
        <span className="text-[10px] font-mono bg-slate-100 px-2 py-0.5 rounded">{plan.trialDays}d trial</span>
      </div>
      <div className="grid grid-cols-2 gap-2 text-xs">
        <label className="space-y-1">
          <span className="text-[11px] text-slate-500">Monthly (৳)</span>
          <input value={m} onChange={(e) => setM(e.target.value)} className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 font-mono" />
        </label>
        <label className="space-y-1">
          <span className="text-[11px] text-slate-500">Yearly (৳)</span>
          <input value={y} onChange={(e) => setY(e.target.value)} className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 font-mono" />
        </label>
      </div>
      <div className="text-[11px] text-slate-600 grid grid-cols-2 gap-x-2 gap-y-1 font-mono pt-1 border-t border-slate-100">
        <span>Staff: {plan.entitlements.maxEmployees}</span>
        <span>Channels: {plan.entitlements.maxChannels}</span>
        <span>AI Cr: {plan.entitlements.aiUsageCredits}</span>
        <span>Bots: {plan.entitlements.websiteChatbotLimit}</span>
        <span>Auto: {plan.entitlements.automationLimit}</span>
        <span>WL: {plan.entitlements.whiteLabelAccess ? 'YES' : 'NO'}</span>
      </div>
      <button type="button" onClick={() => onSave(plan, m, y)} className="w-full py-2 rounded-lg bg-slate-900 hover:bg-[#8E1B31] text-white text-xs font-bold">
        Save Price
      </button>
    </div>
  );
}
