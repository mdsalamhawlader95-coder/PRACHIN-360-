import React, { useEffect, useState } from 'react';
import { CheckCircle2, History, Lock, Palette, Play, RotateCcw, ShieldCheck } from 'lucide-react';
import { optionalAuthFetch } from '../../lib/firebase.ts';
import type { BrandingConfigDTO, BrandingVersionDTO, FeatureFlagDTO } from './adminTypes.ts';

interface SecurityState {
  adminSubdomain: string;
  portalPath: string;
  mfaEnabled: boolean;
  hasTotpConfigured: boolean;
  recoveryCodesCount: number;
  processingTargetText: string;
  maintenanceBanner: string;
  walletIconVisible: boolean;
}

interface TestResult {
  passed: number;
  total: number;
  allPassed: boolean;
  checks: Array<{ name: string; passed: boolean; detail: string }>;
}

export function ControlBrandingPanel({
  mode,
}: {
  mode: 'features' | 'branding' | 'security';
}) {
  const [features, setFeatures] = useState<FeatureFlagDTO[]>([]);
  const [branding, setBranding] = useState<BrandingConfigDTO | null>(null);
  const [versions, setVersions] = useState<BrandingVersionDTO[]>([]);
  const [changeNote, setChangeNote] = useState('');
  const [security, setSecurity] = useState<SecurityState | null>(null);
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const [tests, setTests] = useState<TestResult | null>(null);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const loadData = async () => {
    setErr('');
    try {
      if (mode === 'features') {
        const res = await optionalAuthFetch('/api/platform/features');
        const d = await res.json();
        setFeatures(d.features || []);
      } else if (mode === 'branding') {
        const res = await optionalAuthFetch('/api/platform/branding');
        const d = await res.json();
        setBranding(d.active || null);
        setVersions(d.versions || []);
      } else {
        const res = await optionalAuthFetch('/api/platform/security');
        const d = await res.json();
        setSecurity(d.settings || null);
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'লোড ব্যর্থ');
    }
  };

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  const handleToggleFeature = async (f: FeatureFlagDTO, patch: Partial<FeatureFlagDTO>) => {
    setErr('');
    const res = await optionalAuthFetch(`/api/platform/features/${f.featureKey}`, {
      method: 'PUT',
      body: JSON.stringify(patch),
    });
    const d = await res.json();
    if (!res.ok) return setErr(d.error || 'আপডেট ব্যর্থ');
    setFeatures((p) => p.map((x) => (x.featureKey === f.featureKey ? d.feature : x)));
    setMsg(`“${f.labelBn}” আপডেট হয়েছে (কোনো ডেটা মোছা হয়নি)।`);
  };

  const handleSaveBranding = async (publish: boolean) => {
    if (!branding) return;
    setErr('');
    setMsg('');
    const res = await optionalAuthFetch('/api/platform/branding/versions', {
      method: 'POST',
      body: JSON.stringify({ configJson: branding, publish, changeNote: changeNote || 'Branding update' }),
    });
    const d = await res.json();
    if (!res.ok) return setErr(d.error || 'ব্র্যান্ডিং সেভ ব্যর্থ');
    setChangeNote('');
    setMsg(`ব্র্যান্ডিং ভার্সন v${d.version.versionNumber} ${publish ? 'প্রকাশিত হয়েছে' : 'ড্রাফট হিসেবে সংরক্ষিত হয়েছে'}।`);
    await loadData();
  };

  const handleRollback = async (id: number) => {
    const res = await optionalAuthFetch(`/api/platform/branding/rollback/${id}`, { method: 'POST' });
    const d = await res.json();
    if (!res.ok) return setErr(d.error || 'রোলব্যাক ব্যর্থ');
    setMsg(`ভার্সন v${d.version.versionNumber}-এ রোলব্যাক সম্পন্ন হয়েছে।`);
    await loadData();
  };

  const handleSaveSecurity = async (setupMfa = false) => {
    if (!security) return;
    setErr('');
    setMsg('');
    const res = await optionalAuthFetch('/api/platform/security', {
      method: 'PUT',
      body: JSON.stringify({ ...security, setupMfa }),
    });
    const d = await res.json();
    if (!res.ok) return setErr(d.error || 'সিকিউরিটি সেভ ব্যর্থ');
    setSecurity(d.settings);
    if (Array.isArray(d.recoveryCodes)) setRecoveryCodes(d.recoveryCodes);
    setMsg(setupMfa ? 'MFA / TOTP সিক্রেট ও রিকভারি কোড তৈরি হয়েছে (সুরক্ষিতভাবে সংরক্ষণ করুন)।' : 'সিকিউরিটি সেটিংস সেভ হয়েছে।');
  };

  const handleRunTests = async () => {
    const res = await optionalAuthFetch('/api/platform/verify-integrity');
    const d = await res.json();
    if (res.ok) setTests(d);
  };

  return (
    <div className="space-y-5">
      {msg && <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-xs font-semibold text-emerald-900">{msg}</div>}
      {err && <div className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-2.5 text-xs font-semibold text-rose-900">{err}</div>}

      {mode === 'features' && (
        <div className="space-y-3">
          <div className="bg-white rounded-2xl border border-slate-200 p-4 text-xs text-slate-600">
            গ্লোবাল ফিচার কন্ট্রোল সেন্টার: যেকোনো মডিউল বন্ধ বা রক্ষণাবেক্ষণ মোডে নিলেও কোনো গ্রাহক/আর্থিক ডেটা মুছে ফেলা হয় না।
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {features.map((f) => (
              <div key={f.featureKey} className="bg-white rounded-2xl border border-slate-200 p-4 flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="text-sm font-bold text-slate-900">{f.labelBn}</div>
                  <div className="text-[11px] font-mono text-slate-400">{f.featureKey} · {f.category}</div>
                  <p className="text-xs text-slate-600">{f.description}</p>
                </div>
                <div className="flex flex-col gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleToggleFeature(f, { enabled: !f.enabled })}
                    className={`px-3 py-1.5 rounded-lg text-[11px] font-bold ${f.enabled ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-700'}`}
                  >
                    {f.enabled ? 'চালু (ON)' : 'বন্ধ (OFF)'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleToggleFeature(f, { maintenanceMode: !f.maintenanceMode })}
                    className={`px-3 py-1 rounded-lg text-[10px] font-bold ${f.maintenanceMode ? 'bg-amber-500 text-slate-950' : 'bg-slate-100 text-slate-600'}`}
                  >
                    {f.maintenanceMode ? 'Maintenance ON' : 'Maintenance'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {mode === 'branding' && branding && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
            <div className="flex items-center gap-2 font-bold text-slate-900">
              <Palette className="w-5 h-5 text-[#8E1B31]" /> সম্পূর্ণ ব্র্যান্ডিং ও ডিজাইন কন্ট্রোল
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <label className="space-y-1">
                <span className="font-semibold text-slate-600">অ্যাপের নাম</span>
                <input value={branding.appName} onChange={(e) => setBranding({ ...branding, appName: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2" />
              </label>
              <label className="space-y-1">
                <span className="font-semibold text-slate-600">কোম্পানির নাম</span>
                <input value={branding.companyName} onChange={(e) => setBranding({ ...branding, companyName: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2" />
              </label>
              <label className="space-y-1">
                <span className="font-semibold text-slate-600">লোগো URL</span>
                <input value={branding.logoUrl} onChange={(e) => setBranding({ ...branding, logoUrl: e.target.value })} placeholder="https://..." className="w-full rounded-xl border border-slate-300 px-3 py-2" />
              </label>
              <label className="space-y-1">
                <span className="font-semibold text-slate-600">ফ্যাভিকন URL</span>
                <input value={branding.faviconUrl} onChange={(e) => setBranding({ ...branding, faviconUrl: e.target.value })} placeholder="https://..." className="w-full rounded-xl border border-slate-300 px-3 py-2" />
              </label>
              <label className="space-y-1">
                <span className="font-semibold text-slate-600">Primary Color</span>
                <input type="color" value={branding.primaryColor} onChange={(e) => setBranding({ ...branding, primaryColor: e.target.value })} className="w-full h-9 rounded-xl border border-slate-300" />
              </label>
              <label className="space-y-1">
                <span className="font-semibold text-slate-600">Secondary Color</span>
                <input type="color" value={branding.secondaryColor} onChange={(e) => setBranding({ ...branding, secondaryColor: e.target.value })} className="w-full h-9 rounded-xl border border-slate-300" />
              </label>
              <label className="space-y-1 sm:col-span-2">
                <span className="font-semibold text-slate-600">হিরো হেডলাইন</span>
                <input value={branding.heroHeadline} onChange={(e) => setBranding({ ...branding, heroHeadline: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2" />
              </label>
              <label className="space-y-1 sm:col-span-2">
                <span className="font-semibold text-slate-600">অ্যানাউন্সমেন্ট বার</span>
                <input value={branding.announcementText} onChange={(e) => setBranding({ ...branding, announcementText: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2" />
              </label>
              <label className="space-y-1">
                <span className="font-semibold text-slate-600">হটলাইন</span>
                <input value={branding.hotline} onChange={(e) => setBranding({ ...branding, hotline: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono" />
              </label>
              <label className="space-y-1">
                <span className="font-semibold text-slate-600">পেমেন্ট নম্বর</span>
                <input value={branding.paymentPhone} onChange={(e) => setBranding({ ...branding, paymentPhone: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono" />
              </label>
              <label className="space-y-1 sm:col-span-2">
                <span className="font-semibold text-slate-600">ফুটার টেক্সট</span>
                <input value={branding.footerText} onChange={(e) => setBranding({ ...branding, footerText: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2" />
              </label>
              <label className="space-y-1 sm:col-span-2">
                <span className="font-semibold text-slate-600">পরিবর্তনের নোট (Version Note)</span>
                <input value={changeNote} onChange={(e) => setChangeNote(e.target.value)} placeholder="যেমন: ঈদ অফার থিম আপডেট" className="w-full rounded-xl border border-slate-300 px-3 py-2" />
              </label>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => handleSaveBranding(true)} className="px-5 py-2 rounded-xl bg-[#8E1B31] text-white text-xs font-bold">নতুন ভার্সন পাবলিশ করুন</button>
              <button type="button" onClick={() => handleSaveBranding(false)} className="px-4 py-2 rounded-xl bg-slate-100 text-slate-800 text-xs font-bold">ড্রাফট সেভ করুন</button>
            </div>
          </div>

          <div className="space-y-4">
            {/* Live Preview Card */}
            <div className="rounded-2xl overflow-hidden border border-slate-200 bg-white">
              <div className="px-4 py-2 text-[11px] font-bold text-slate-500 border-b">লাইভ প্রিভিউ</div>
              <div className="p-4 text-white space-y-2" style={{ backgroundColor: branding.primaryColor }}>
                <div className="text-sm font-extrabold">{branding.appName}</div>
                <div className="text-xs opacity-90">{branding.heroHeadline}</div>
                <span className="inline-block px-3 py-1 rounded-full text-[11px] font-bold" style={{ backgroundColor: branding.secondaryColor }}>
                  {branding.primaryCtaLabel}
                </span>
              </div>
              <div className="p-3 text-[11px] text-slate-600 border-t">{branding.footerText}</div>
            </div>

            {/* Version History & Rollback */}
            <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2.5">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                <History className="w-4 h-4" /> ভার্সন হিস্ট্রি ও রোলব্যাক
              </div>
              <div className="space-y-2 max-h-60 overflow-y-auto">
                {versions.map((v) => (
                  <div key={v.id} className="rounded-xl border border-slate-200 p-2.5 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="font-bold">v{v.versionNumber} {v.published && <span className="text-emerald-700 text-[10px]">(ACTIVE)</span>}</div>
                      <div className="text-[10px] text-slate-500 truncate">{v.changeNote}</div>
                    </div>
                    {!v.published && (
                      <button type="button" onClick={() => handleRollback(v.id)} className="px-2.5 py-1 rounded-lg bg-slate-900 text-white text-[10px] font-bold inline-flex items-center gap-1 shrink-0">
                        <RotateCcw className="w-3 h-3" /> Rollback
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {mode === 'security' && security && (
        <div className="space-y-5">
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
            <div className="flex items-center gap-2 font-bold text-slate-900">
              <Lock className="w-5 h-5 text-[#8E1B31]" /> পৃথক সুপার অ্যাডমিন পোর্টাল ও MFA প্রস্তুতি
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <label className="space-y-1">
                <span className="font-semibold text-slate-600">অ্যাডমিন সাবডোমেইন (প্রস্তুতকৃত)</span>
                <input value={security.adminSubdomain} onChange={(e) => setSecurity({ ...security, adminSubdomain: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono" />
              </label>
              <label className="space-y-1">
                <span className="font-semibold text-slate-600">পোর্টাল URL পাথ</span>
                <input value={security.portalPath} onChange={(e) => setSecurity({ ...security, portalPath: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono" />
              </label>
              <label className="space-y-1">
                <span className="font-semibold text-slate-600">উত্তোলন প্রসেসিং লক্ষ্যমাত্রা</span>
                <input value={security.processingTargetText} onChange={(e) => setSecurity({ ...security, processingTargetText: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2" />
              </label>
              <label className="space-y-1">
                <span className="font-semibold text-slate-600">রক্ষণাবেক্ষণ ব্যানার (ঐচ্ছিক)</span>
                <input value={security.maintenanceBanner} onChange={(e) => setSecurity({ ...security, maintenanceBanner: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2" />
              </label>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => handleSaveSecurity(false)} className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold">সেটিংস সেভ করুন</button>
              <button type="button" onClick={() => handleSaveSecurity(true)} className="px-4 py-2 rounded-xl bg-[#0F766E] text-white text-xs font-bold inline-flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4" /> MFA / TOTP ও রিকভারি কোড জেনারেট করুন
              </button>
            </div>
            {recoveryCodes.length > 0 && (
              <div className="rounded-xl bg-amber-50 border border-amber-300 p-4 space-y-2">
                <div className="text-xs font-bold text-amber-950">রিকভারি কোড (এগুলো শুধু একবারই দেখানো হবে — নিরাপদ স্থানে সংরক্ষণ করুন):</div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 font-mono text-xs font-bold">
                  {recoveryCodes.map((c) => <div key={c} className="bg-white border border-amber-200 rounded-lg px-2 py-1 text-center">{c}</div>)}
                </div>
              </div>
            )}
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">নিরাপত্তা ও ডেটা ইন্টিগ্রিটি স্বয়ংক্রিয় পরীক্ষা</h3>
                <p className="text-xs text-slate-500">আপলোড কনফাইনমেন্ট, ক্রয়মূল্য লুকানো, ২০০ স্বাস্থ্য রোগ, ১২ লাইফস্টাইল, ১৮ ডাক্তার বিভাগ ও উইথড্রয়াল গার্ড পরীক্ষা করুন।</p>
              </div>
              <button type="button" onClick={handleRunTests} className="px-4 py-2 rounded-xl bg-[#8E1B31] text-white text-xs font-bold inline-flex items-center gap-1.5">
                <Play className="w-3.5 h-3.5" /> রান টেস্ট
              </button>
            </div>
            {tests && (
              <div className="space-y-2 pt-2">
                <div className="text-xs font-bold text-emerald-800">{tests.passed}/{tests.total} Checks Passed</div>
                {tests.checks.map((c) => (
                  <div key={c.name} className={`rounded-xl border px-3 py-2 flex items-center justify-between text-xs ${c.passed ? 'bg-emerald-50 border-emerald-200' : 'bg-rose-50 border-rose-200'}`}>
                    <span className="font-semibold flex items-center gap-1.5">
                      <CheckCircle2 className={`w-4 h-4 ${c.passed ? 'text-emerald-600' : 'text-rose-600'}`} /> {c.name}
                    </span>
                    <span className="font-mono text-[11px] text-slate-600">{c.detail}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
