import React, { useCallback, useEffect, useState } from 'react';
import {
  Building2,
  Crown,
  Lock,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { PlatformOwnerPanel } from './PlatformOwnerPanel.tsx';
import { TenantWorkspacePanel } from './TenantWorkspacePanel.tsx';
import { saasFetch, type SaasContextDTO, type TenantDTO } from './saasTypes.ts';

interface SaasHubProps {
  guestId: string;
  isSignedIn: boolean;
  onRequireSignIn: () => void;
}

export function SaasHub({ guestId, isSignedIn, onRequireSignIn }: SaasHubProps) {
  const [selectedTenantId, setSelectedTenantId] = useState<number>(1);
  const [level, setLevel] = useState<'tenant' | 'platform'>('platform');
  const [ctx, setCtx] = useState<SaasContextDTO | null>(null);
  const [tenant, setTenant] = useState<TenantDTO | null>(null);
  const [availableTenants, setAvailableTenants] = useState<TenantDTO[]>([]);
  const [subscription, setSubscription] = useState<Record<string, unknown> | null>(null);
  const [settings, setSettings] = useState<Record<string, unknown> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadContext = useCallback(
    async (tid: number) => {
      setLoading(true);
      setError('');
      try {
        const data = await saasFetch('/context', { tenantId: tid, guestId });
        setCtx(data.context);
        setTenant(data.tenant);
        setAvailableTenants(Array.isArray(data.availableTenants) ? data.availableTenants : []);
        setSubscription(data.subscription || null);
        setSettings(data.settings || null);
        if (data.context?.tenantId && data.context.tenantId !== tid) {
          setSelectedTenantId(data.context.tenantId);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'SaaS কনটেক্সট লোড করা যায়নি।');
      } finally {
        setLoading(false);
      }
    },
    [guestId],
  );

  useEffect(() => {
    loadContext(selectedTenantId);
  }, [selectedTenantId, isSignedIn, loadContext]);

  return (
    <div className="space-y-6">
      {/* Executive SaaS Header */}
      <section className="rounded-3xl bg-white border border-slate-200 p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
              Prachin 360 — Multi-Tenant AI SaaS
            </h1>
            {ctx && (
              <span className="text-[11px] font-mono font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200 px-2 py-0.5 rounded-md">
                {ctx.subscriptionStatus.toUpperCase()} · {ctx.planSlug}
              </span>
            )}
          </div>
          <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
            M/S Prachin Care Limited (মূল প্রতিষ্ঠান) ও স্বাধীন বিজনেস ওয়ার্কস্পেসসমূহ — সম্পূর্ণ `tenant_id` আইসোলেশন, AI Usage Wallet, Smart Router ও সাবস্ক্রিপশন ইঞ্জিন।
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {/* Two-Level Admin Switcher */}
          <div className="inline-flex p-1 bg-slate-100 border border-slate-200 rounded-xl">
            <button
              type="button"
              onClick={() => setLevel('platform')}
              className={`px-3.5 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                level === 'platform'
                  ? 'bg-[#8E1B31] text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Crown className="w-3.5 h-3.5" /> Platform Owner
            </button>
            <button
              type="button"
              onClick={() => setLevel('tenant')}
              className={`px-3.5 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                level === 'tenant'
                  ? 'bg-[#0F766E] text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Building2 className="w-3.5 h-3.5" /> Tenant Workspace
            </button>
          </div>

          {availableTenants.length > 1 && (
            <select
              value={selectedTenantId}
              onChange={(e) => setSelectedTenantId(Number(e.target.value))}
              className="border border-slate-300 bg-white rounded-xl px-3 py-2 text-xs font-semibold text-slate-800"
              aria-label="ওয়ার্কস্পেস নির্বাচন"
            >
              {availableTenants.map((t) => (
                <option key={t.id} value={t.id}>
                  #{t.id} {t.businessName}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={() => loadContext(selectedTenantId)}
            className="p-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-600"
            title="রিফ্রেশ"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </section>

      {/* Sign-in reminder banner for write operations */}
      {!isSignedIn && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs sm:text-sm text-amber-950">
            <Lock className="w-4 h-4 shrink-0 text-amber-700" />
            <span>
              আপনি এখন নিরাপদ প্রিভিউ মোডে আছেন। টেন্যান্ট তৈরি, প্ল্যান পরিবর্তন, পেমেন্ট যাচাই ও সেটিংস সেভ করতে Platform Owner বা অনুমোদিত অ্যাকাউন্ট দিয়ে সাইন ইন করুন।
            </span>
          </div>
          <button
            type="button"
            onClick={onRequireSignIn}
            className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-[#8E1B31] text-white text-xs font-bold whitespace-nowrap shrink-0"
          >
            সাইন ইন করুন
          </button>
        </div>
      )}

      {ctx?.supportAccessActive && (
        <div className="bg-blue-50 border border-blue-200 rounded-2xl px-4 py-2.5 flex items-center gap-2 text-xs text-blue-950">
          <ShieldCheck className="w-4 h-4 text-blue-700 shrink-0" />
          <span>Audited Support Session active for tenant #{ctx.tenantId}. All actions are logged in `platform_audit_logs`.</span>
        </div>
      )}

      {error && (
        <div className="bg-rose-50 border border-rose-200 text-rose-900 rounded-2xl px-4 py-3 text-sm">
          {error}
        </div>
      )}

      {loading && !ctx ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-sm text-slate-500">
          মাল্টি-টেন্যান্ট SaaS ডেটা লোড হচ্ছে...
        </div>
      ) : ctx ? (
        level === 'platform' ? (
          <PlatformOwnerPanel
            ctx={ctx}
            guestId={guestId}
            onSelectTenant={(tid) => {
              setSelectedTenantId(tid);
              setLevel('tenant');
            }}
            onRefreshContext={() => loadContext(selectedTenantId)}
          />
        ) : (
          <TenantWorkspacePanel
            ctx={ctx}
            tenant={tenant}
            settings={settings}
            subscription={subscription}
            guestId={guestId}
            onRefreshContext={() => loadContext(selectedTenantId)}
          />
        )
      ) : null}
    </div>
  );
}
