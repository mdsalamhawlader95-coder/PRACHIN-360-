import React, { useEffect, useRef, useState } from 'react';
import {
  Box,
  Check,
  CheckCircle2,
  Cross,
  Download,
  History,
  ImagePlus,
  Lock,
  Palette,
  Play,
  RotateCcw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { optionalAuthFetch } from '../../lib/firebase.ts';
import { PRACHIN_THEME_PRESETS, resolveBrandingColors } from '../../lib/themePresets.ts';
import type { BrandingConfigDTO, BrandingVersionDTO, FeatureFlagDTO, Ui3dConfigDTO } from './adminTypes.ts';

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
  onBrandingPublished,
}: {
  mode: 'features' | 'branding' | 'security';
  onBrandingPublished?: (config: BrandingConfigDTO) => void;
}) {
  const [features, setFeatures] = useState<FeatureFlagDTO[]>([]);
  const [branding, setBranding] = useState<BrandingConfigDTO | null>(null);
  const [versions, setVersions] = useState<BrandingVersionDTO[]>([]);
  const [changeNote, setChangeNote] = useState('');
  const [security, setSecurity] = useState<SecurityState | null>(null);
  const [secPin, setSecPin] = useState('');
  const [secChangeReqId, setSecChangeReqId] = useState('');
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const [regenPasscode, setRegenPasscode] = useState('');
  const [regenTotp, setRegenTotp] = useState('');
  const [regenBusy, setRegenBusy] = useState(false);
  const [tests, setTests] = useState<TestResult | null>(null);
  const [uploadingField, setUploadingField] = useState<string>('');
  const [savingBranding, setSavingBranding] = useState(false);
  const [ui3d, setUi3d] = useState<Ui3dConfigDTO>({
    enabled: false,
    intensity: 'medium',
    applyToServiceIcons: true,
    applyToCards: true,
    applyToHero: true,
  });
  const [savingUi3d, setSavingUi3d] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const activeUploadTargetRef = useRef<
    'logo' | 'lightLogoUrl' | 'darkLogoUrl' | 'altLogoUrl' | 'appIconUrl' | 'faviconUrl' | 'loginLogoUrl' | 'loginBannerUrl' | 'splashLogoUrl'
  >('logo');

  const loadData = async () => {
    setErr('');
    try {
      if (mode === 'features') {
        const [res, ui3dRes] = await Promise.all([
          optionalAuthFetch('/api/platform/features'),
          optionalAuthFetch('/api/platform/admin/ui-3d-config').catch(() => null),
        ]);
        const d = await res.json();
        setFeatures(d.features || []);
        if (ui3dRes?.ok) {
          const u = await ui3dRes.json();
          if (u?.config) setUi3d(u.config as Ui3dConfigDTO);
        }
      } else if (mode === 'branding') {
        const [res, ui3dRes] = await Promise.all([
          optionalAuthFetch('/api/platform/branding'),
          optionalAuthFetch('/api/platform/admin/ui-3d-config').catch(() => null),
        ]);
        const d = await res.json();
        setBranding(d.active || null);
        setVersions(d.versions || []);
        if (ui3dRes?.ok) {
          const u = await ui3dRes.json();
          if (u?.config) setUi3d(u.config as Ui3dConfigDTO);
        }
      } else {
        const res = await optionalAuthFetch('/api/platform/security');
        const d = await res.json();
        setSecurity(d.settings || null);
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'লোড ব্যর্থ');
    }
  };

  const handleSaveUi3d = async (nextPatch: Partial<Ui3dConfigDTO>) => {
    const merged: Ui3dConfigDTO = { ...ui3d, ...nextPatch };
    setUi3d(merged);
    setSavingUi3d(true);
    setErr('');
    setMsg('');
    try {
      const res = await optionalAuthFetch('/api/platform/admin/ui-3d-config', {
        method: 'PUT',
        body: JSON.stringify(merged),
      });
      const d = await res.json();
      if (!res.ok) {
        setErr(d.error || '৩ডি সেটিংস সংরক্ষণ ব্যর্থ হয়েছে।');
        return;
      }
      if (d.config) setUi3d(d.config as Ui3dConfigDTO);
      setMsg(
        `৩ডি (3D) ইন্টারফেস মোড এখন ${merged.enabled ? 'চালু (ON)' : 'বন্ধ (OFF — ফ্ল্যাট বিকাশ স্টাইল)'} হিসেবে সংরক্ষিত হয়েছে।`,
      );
    } catch (e) {
      setErr(e instanceof Error ? e.message : '৩ডি সেটিংস আপডেট ব্যর্থ');
    } finally {
      setSavingUi3d(false);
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

  const triggerAssetUpload = (
    target:
      | 'logo'
      | 'lightLogoUrl'
      | 'darkLogoUrl'
      | 'altLogoUrl'
      | 'appIconUrl'
      | 'faviconUrl'
      | 'loginLogoUrl'
      | 'loginBannerUrl'
      | 'splashLogoUrl',
  ) => {
    activeUploadTargetRef.current = target;
    logoInputRef.current?.click();
  };

  const handleLogoFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !branding) return;
    const target = activeUploadTargetRef.current;
    if (!/^image\/(png|jpeg|webp|gif|x-icon|vnd\.microsoft\.icon)$/.test(file.type)) {
      setErr('শুধুমাত্র PNG, JPG, WEBP, ICO অথবা GIF ইমেজ আপলোড করুন।');
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      setErr('ফাইল সাইজ সর্বোচ্চ ৪ MB হতে পারবে।');
      return;
    }
    setUploadingField(target);
    setErr('');
    setMsg('');
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('ফাইল পড়া যায়নি।'));
        reader.readAsDataURL(file);
      });
      const res = await optionalAuthFetch('/api/platform/media/upload', {
        method: 'POST',
        body: JSON.stringify({
          dataUrl,
          originalName: file.name,
          category: 'other_media',
          altText: `Prachin ${target}`,
        }),
      });
      const d = await res.json();
      if (!res.ok || !d.asset?.url) throw new Error(d.error || 'ইমেজ আপলোড ব্যর্থ হয়েছে।');
      if (target === 'logo') {
        setBranding({
          ...branding,
          logoUrl: d.asset.url,
          appLogoUrl: d.asset.url,
          lightLogoUrl: d.asset.url,
        });
      } else {
        setBranding({
          ...branding,
          [target]: d.asset.url,
        });
      }
      setMsg('ব্র্যান্ডিং অ্যাসেট আপলোড হয়েছে! কার্যকর করতে “নতুন ভার্সন পাবলিশ করুন” বাটনে ক্লিক করুন।');
    } catch (uploadErr) {
      setErr(uploadErr instanceof Error ? uploadErr.message : 'আপলোড ব্যর্থ হয়েছে।');
    } finally {
      setUploadingField('');
    }
  };

  const handleSaveBranding = async (publish: boolean) => {
    if (!branding) return;
    setSavingBranding(true);
    setErr('');
    setMsg('');
    try {
      const res = await optionalAuthFetch('/api/platform/branding/versions', {
        method: 'POST',
        body: JSON.stringify({
          configJson: branding,
          publish,
          changeNote: changeNote || 'লোগো ও থিম কালার আপডেট',
        }),
      });
      const d = await res.json();
      if (!res.ok) return setErr(d.error || 'ব্র্যান্ডিং সেভ ব্যর্থ');
      setChangeNote('');
      if (publish && d.version?.configJson) {
        onBrandingPublished?.(d.version.configJson as BrandingConfigDTO);
      }
      setMsg(`ব্র্যান্ডিং ভার্সন v${d.version.versionNumber} ${publish ? 'প্রকাশিত হয়েছে — কাস্টমার ও সুপার অ্যাডমিন সাইটে আপডেট হয়েছে।' : 'ড্রাফট হিসেবে সংরক্ষিত হয়েছে।'}`);
      await loadData();
    } finally {
      setSavingBranding(false);
    }
  };

  const handleRollback = async (id: number) => {
    const res = await optionalAuthFetch(`/api/platform/branding/rollback/${id}`, { method: 'POST' });
    const d = await res.json();
    if (!res.ok) return setErr(d.error || 'রোলব্যাক ব্যর্থ');
    if (d.version?.configJson) {
      onBrandingPublished?.(d.version.configJson as BrandingConfigDTO);
    }
    setMsg(`ভার্সন v${d.version.versionNumber}-এ রোলব্যাক সম্পন্ন হয়েছে।`);
    await loadData();
  };

  const handleRequestSecurityChange = async (setupMfa = false) => {
    if (!security) return;
    setErr('');
    setMsg('');
    const res = await optionalAuthFetch('/api/platform/admin/security-change-requests', {
      method: 'POST',
      body: JSON.stringify({
        changeType: 'security_policy',
        pin: secPin,
        payload: { ...security, setupMfa },
        reason: setupMfa ? 'MFA / TOTP setup request' : 'Super Admin portal security update',
      }),
    });
    const d = await res.json();
    if (!res.ok) return setErr(d.error || 'ডুয়াল-কন্ট্রোল অনুরোধ তৈরি ব্যর্থ');
    setSecChangeReqId(d.request?.requestCode || '');
    setMsg(`অনুরোধ (${d.request?.requestCode}) তৈরি হয়েছে — স্বাধীন ২য় অনুমোদনকারী ও Cooling-Off শেষে সেটিংস কার্যকর করতে পারবেন।`);
  };

  const handleSaveSecurity = async (setupMfa = false) => {
    if (!security) return;
    setErr('');
    setMsg('');
    const res = await optionalAuthFetch('/api/platform/security', {
      method: 'PUT',
      body: JSON.stringify({
        ...security,
        setupMfa,
        pin: secPin,
        changeRequestId: secChangeReqId.trim(),
      }),
    });
    const d = await res.json();
    if (!res.ok) return setErr(d.error || 'সিকিউরিটি সেভ ব্যর্থ');
    setSecurity(d.settings);
    if (Array.isArray(d.recoveryCodes)) setRecoveryCodes(d.recoveryCodes);
    setMsg(setupMfa ? 'MFA / TOTP সিক্রেট ও রিকভারি কোড তৈরি হয়েছে (সুরক্ষিতভাবে সংরক্ষণ করুন)।' : 'ডুয়াল-কন্ট্রোল অনুমোদন সহ সিকিউরিটি সেটিংস সেভ হয়েছে।');
  };

  const handleRegenerateRecoveryCodes = async (e: React.FormEvent) => {
    e.preventDefault();
    if (regenBusy) return;
    setRegenBusy(true);
    setErr('');
    setMsg('');
    try {
      const res = await optionalAuthFetch('/api/platform/super-admin/mfa/recovery-codes/regenerate', {
        method: 'POST',
        body: JSON.stringify({
          passcode: regenPasscode.trim(),
          totpCode: regenTotp.trim(),
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok || !d.ok) {
        setErr(d.error || 'নতুন রিকভারি কোড তৈরি করা যায়নি।');
        return;
      }
      setRecoveryCodes(Array.isArray(d.recoveryCodes) ? d.recoveryCodes : []);
      setRegenPasscode('');
      setRegenTotp('');
      setMsg('নতুন ৮টি সিঙ্গেল-ইউজ রিকভারি কোড তৈরি হয়েছে (আগের কোডগুলো বাতিল হয়েছে)। অফলাইনে সংরক্ষণ করুন।');
      await loadData();
    } finally {
      setRegenBusy(false);
    }
  };

  const handleDownloadRecoveryTxt = () => {
    if (recoveryCodes.length === 0) return;
    const lines = [
      'PRACHIN CARE LTD / PRACHIN 360 - SUPER ADMIN RECOVERY CODES',
      `Generated At: ${new Date().toISOString()}`,
      '',
      'WARNING: Keep strictly OFFLINE. Never share in WhatsApp, email, or chat.',
      '',
      ...recoveryCodes.map((c, idx) => `${idx + 1}. ${c}`),
      '',
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'prachin360-super-admin-recovery-codes.txt';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleRunTests = async () => {
    const res = await optionalAuthFetch('/api/platform/verify-integrity');
    const d = await res.json();
    if (res.ok) setTests(d);
  };

  const previewColors = resolveBrandingColors(branding);

  const renderUi3dControlCard = () => (
    <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-4 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div
            className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 text-white"
            style={{ backgroundColor: previewColors.primary }}
          >
            <Box className="w-5 h-5" />
          </div>
          <div>
            <div className="text-sm font-bold text-slate-900">
              ৩ডি (3D) ইন্টারফেস কন্ট্রোল (Super Admin Exclusive)
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              সুপার অ্যাডমিন এখান থেকে ৩ডি ভিজ্যুয়াল ইফেক্ট চালু বা বন্ধ করতে পারবেন। বন্ধ থাকলে সবকিছু ক্লিন ফ্ল্যাট বিকাশ স্টাইলে দেখাবে।
            </p>
          </div>
        </div>
        <button
          type="button"
          disabled={savingUi3d}
          onClick={() => void handleSaveUi3d({ enabled: !ui3d.enabled })}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors shrink-0 ${
            ui3d.enabled
              ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
              : 'bg-slate-200 hover:bg-slate-300 text-slate-800'
          }`}
        >
          {savingUi3d ? 'সংরক্ষণ হচ্ছে...' : ui3d.enabled ? '3D চালু আছে (ON)' : '3D বন্ধ আছে (OFF)'}
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1 text-xs">
        <label className="space-y-1">
          <span className="font-semibold text-slate-600 block">৩ডি গভীরতার মাত্রা</span>
          <select
            value={ui3d.intensity}
            disabled={savingUi3d}
            onChange={(e) =>
              void handleSaveUi3d({
                intensity: e.target.value as 'subtle' | 'medium' | 'bold',
              })
            }
            className="w-full rounded-xl border border-slate-300 px-3 py-2 bg-white font-semibold"
          >
            <option value="subtle">হালকা (Subtle)</option>
            <option value="medium">মাঝারি (Medium)</option>
            <option value="bold">গভীর (Bold 3D)</option>
          </select>
        </label>

        <label className="flex items-center gap-2.5 rounded-xl border border-slate-200 px-3 py-2 cursor-pointer hover:bg-slate-50">
          <input
            type="checkbox"
            checked={ui3d.applyToServiceIcons}
            disabled={savingUi3d}
            onChange={(e) => void handleSaveUi3d({ applyToServiceIcons: e.target.checked })}
            className="w-4 h-4 accent-[#e0146e]"
          />
          <span className="font-semibold text-slate-700">সার্ভিস আইকন 3D</span>
        </label>

        <label className="flex items-center gap-2.5 rounded-xl border border-slate-200 px-3 py-2 cursor-pointer hover:bg-slate-50">
          <input
            type="checkbox"
            checked={ui3d.applyToCards}
            disabled={savingUi3d}
            onChange={(e) => void handleSaveUi3d({ applyToCards: e.target.checked })}
            className="w-4 h-4 accent-[#e0146e]"
          />
          <span className="font-semibold text-slate-700">কার্ড ও বাটন 3D</span>
        </label>

        <label className="flex items-center gap-2.5 rounded-xl border border-slate-200 px-3 py-2 cursor-pointer hover:bg-slate-50">
          <input
            type="checkbox"
            checked={ui3d.applyToHero}
            disabled={savingUi3d}
            onChange={(e) => void handleSaveUi3d({ applyToHero: e.target.checked })}
            className="w-4 h-4 accent-[#e0146e]"
          />
          <span className="font-semibold text-slate-700">হিরো ও হেডার 3D</span>
        </label>
      </div>
    </div>
  );

  return (
    <div className="space-y-5">
      {msg && <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-xs font-semibold text-emerald-900">{msg}</div>}
      {err && <div className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-2.5 text-xs font-semibold text-rose-900">{err}</div>}

      {mode === 'features' && (
        <div className="space-y-4">
          {renderUi3dControlCard()}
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
        <div className="space-y-5">
          {renderUi3dControlCard()}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-5 space-y-5 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-bold text-slate-900">
                <Palette className="w-5 h-5" style={{ color: previewColors.primary }} />
                <span>লোগো ও থিম কালার কন্ট্রোল (৮টি প্রিসেট + কাস্টম)</span>
              </div>
              <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600">
                পাবলিশ করলেই সাইট ও অ্যাডমিনে আপডেট হবে
              </span>
            </div>

            {/* Logo Upload & Preview Box */}
            <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-16 h-16 rounded-2xl bg-white border border-slate-200 flex items-center justify-center overflow-hidden shrink-0 shadow-xs">
                  {branding.logoUrl || branding.appLogoUrl ? (
                    <img
                      src={branding.logoUrl || branding.appLogoUrl}
                      alt="Prachin Logo"
                      className="w-full h-full object-contain p-1.5"
                    />
                  ) : (
                    <div
                      className="w-9 h-9 rounded-full border-2 flex items-center justify-center"
                      style={{ borderColor: previewColors.primary }}
                    >
                      <Cross className="w-4 h-4" style={{ color: previewColors.accent }} />
                    </div>
                  )}
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-bold text-slate-900">প্রাচীন লোগো (সাদা হেডার ও সুপার অ্যাডমিন)</p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    PNG, JPG, WEBP বা GIF আপলোড করুন (সর্বোচ্চ ৪ MB)।
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2 shrink-0">
                <input
                  ref={logoInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif,image/x-icon"
                  onChange={(e) => void handleLogoFileChange(e)}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={Boolean(uploadingField)}
                  onClick={() => triggerAssetUpload('logo')}
                  className="px-3.5 py-2 rounded-xl text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs disabled:opacity-60"
                  style={{ backgroundColor: previewColors.primary }}
                >
                  <ImagePlus className="w-3.5 h-3.5" />
                  {uploadingField === 'logo' ? 'আপলোড হচ্ছে...' : 'লোগো আপলোড করুন'}
                </button>
                {(branding.logoUrl || branding.appLogoUrl) && (
                  <button
                    type="button"
                    onClick={() => setBranding({ ...branding, logoUrl: '', appLogoUrl: '' })}
                    className="px-3 py-2 rounded-xl bg-white border border-slate-200 hover:bg-rose-50 hover:text-rose-700 text-xs font-semibold inline-flex items-center gap-1 text-slate-600"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> রিসেট
                  </button>
                )}
              </div>
            </div>

            {/* Extended Logos & App Icons Grid */}
            <div className="rounded-2xl border border-slate-200 p-4 space-y-3 bg-slate-50/40">
              <div className="text-xs font-extrabold text-slate-800">
                সম্পূর্ণ ব্র্যান্ড অ্যাসেট সুইট (Light / Dark / Alternative Logo, App Icon, Login & Splash Branding)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                {(
                  [
                    ['lightLogoUrl', 'Light Logo URL (সাদা ব্যাকগ্রাউন্ড)'],
                    ['darkLogoUrl', 'Dark Logo URL (ডার্ক ব্যাকগ্রাউন্ড)'],
                    ['altLogoUrl', 'Alternative Logo URL (বিকল্প লোগো)'],
                    ['appIconUrl', 'App Icon URL (মোবাইল/PWA আইকন)'],
                    ['loginLogoUrl', 'Login Screen Logo URL'],
                    ['loginBannerUrl', 'Login Banner URL'],
                    ['splashLogoUrl', 'Splash Screen Logo URL'],
                  ] as const
                ).map(([field, label]) => (
                  <div key={field} className="space-y-1">
                    <span className="font-semibold text-slate-600 block">{label}</span>
                    <div className="flex gap-1.5">
                      <input
                        value={(branding[field] as string) || ''}
                        onChange={(e) => setBranding({ ...branding, [field]: e.target.value })}
                        placeholder="/uploads/... অথবা https://..."
                        className="flex-1 rounded-xl border border-slate-300 px-3 py-1.5 font-mono text-[11px] bg-white"
                      />
                      <button
                        type="button"
                        disabled={Boolean(uploadingField)}
                        onClick={() => triggerAssetUpload(field)}
                        className="px-2.5 py-1.5 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-800 font-bold text-[10px] shrink-0"
                      >
                        {uploadingField === field ? '...' : 'Upload'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* 8 Theme Color Presets */}
            <div className="space-y-2.5">
              <div className="text-xs font-bold text-slate-800">
                থিম কালার বেছে নিন ({PRACHIN_THEME_PRESETS.length}টি প্রস্তুতকৃত কালার)
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {PRACHIN_THEME_PRESETS.map((preset) => {
                  const isSelected =
                    branding.primaryColor?.toLowerCase() === preset.primaryColor.toLowerCase() &&
                    branding.accentColor?.toLowerCase() === preset.accentColor.toLowerCase();
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() =>
                        setBranding({
                          ...branding,
                          primaryColor: preset.primaryColor,
                          secondaryColor: preset.secondaryColor,
                          accentColor: preset.accentColor,
                          backgroundColor: preset.backgroundColor,
                        })
                      }
                      className={`text-left rounded-2xl p-3 border transition relative bg-white hover:shadow-sm ${
                        isSelected ? 'ring-2 ring-offset-1 border-transparent shadow-sm' : 'border-slate-200'
                      }`}
                      style={
                        isSelected
                          ? ({ '--tw-ring-color': preset.primaryColor } as React.CSSProperties)
                          : undefined
                      }
                    >
                      {isSelected && (
                        <span
                          className="absolute top-2 right-2 w-5 h-5 rounded-full text-white flex items-center justify-center"
                          style={{ backgroundColor: preset.primaryColor }}
                        >
                          <Check className="w-3 h-3 stroke-[3]" />
                        </span>
                      )}
                      <div className="flex items-center gap-1.5 mb-2">
                        <span
                          className="w-5 h-5 rounded-full border border-black/10 shadow-inner"
                          style={{ backgroundColor: preset.primaryColor }}
                        />
                        <span
                          className="w-4 h-4 rounded-full border border-black/10"
                          style={{ backgroundColor: preset.secondaryColor }}
                        />
                        <span
                          className="w-4 h-4 rounded-full border border-black/10"
                          style={{ backgroundColor: preset.accentColor }}
                        />
                      </div>
                      <div className="text-xs font-bold text-slate-800 truncate">{preset.nameBn}</div>
                      <div className="text-[10px] text-slate-500 truncate">{preset.descBn}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs pt-1">
              <label className="space-y-1">
                <span className="font-semibold text-slate-600">অ্যাপের নাম</span>
                <input value={branding.appName} onChange={(e) => setBranding({ ...branding, appName: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2" />
              </label>
              <label className="space-y-1">
                <span className="font-semibold text-slate-600">কোম্পানির নাম</span>
                <input value={branding.companyName} onChange={(e) => setBranding({ ...branding, companyName: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2" />
              </label>
              <label className="space-y-1">
                <span className="font-semibold text-slate-600">লোগো URL (ঐচ্ছিক)</span>
                <input
                  value={branding.logoUrl}
                  onChange={(e) =>
                    setBranding({ ...branding, logoUrl: e.target.value, appLogoUrl: e.target.value })
                  }
                  placeholder="/uploads/... অথবা https://..."
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-[11px]"
                />
              </label>
              <label className="space-y-1">
                <span className="font-semibold text-slate-600">ফ্যাভিকন URL</span>
                <input value={branding.faviconUrl} onChange={(e) => setBranding({ ...branding, faviconUrl: e.target.value })} placeholder="https://..." className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-[11px]" />
              </label>
              <div className="grid grid-cols-3 gap-2 sm:col-span-2">
                <label className="space-y-1">
                  <span className="font-semibold text-slate-600">Primary কালার</span>
                  <input type="color" value={previewColors.primary} onChange={(e) => setBranding({ ...branding, primaryColor: e.target.value })} className="w-full h-9 rounded-xl border border-slate-300 cursor-pointer" />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-slate-600">Secondary কালার</span>
                  <input type="color" value={previewColors.secondary} onChange={(e) => setBranding({ ...branding, secondaryColor: e.target.value })} className="w-full h-9 rounded-xl border border-slate-300 cursor-pointer" />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-slate-600">Accent / বাটন কালার</span>
                  <input type="color" value={previewColors.accent} onChange={(e) => setBranding({ ...branding, accentColor: e.target.value })} className="w-full h-9 rounded-xl border border-slate-300 cursor-pointer" />
                </label>
              </div>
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

              {/* Extended Company, Locale, Login/Splash, Legal & Promo Settings */}
              <label className="space-y-1">
                <span className="font-semibold text-slate-600">যোগাযোগ ইমেইল (Contact Email)</span>
                <input value={branding.contactEmail || ''} onChange={(e) => setBranding({ ...branding, contactEmail: e.target.value })} placeholder="care@prachin360.com" className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono" />
              </label>
              <label className="space-y-1">
                <span className="font-semibold text-slate-600">যোগাযোগ ঠিকানা (Address)</span>
                <input value={branding.contactAddress || ''} onChange={(e) => setBranding({ ...branding, contactAddress: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2" />
              </label>
              <label className="space-y-1 sm:col-span-2">
                <span className="font-semibold text-slate-600">কোম্পানির বিবরণ (Company Description)</span>
                <textarea rows={2} value={branding.companyDescription || ''} onChange={(e) => setBranding({ ...branding, companyDescription: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2" />
              </label>
              <label className="space-y-1">
                <span className="font-semibold text-slate-600">লগইন শিরোনাম (Login Title)</span>
                <input value={branding.loginTitle || ''} onChange={(e) => setBranding({ ...branding, loginTitle: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2" />
              </label>
              <label className="space-y-1">
                <span className="font-semibold text-slate-600">লগইন সাবটাইটেল (Login Subtitle)</span>
                <input value={branding.loginSubtitle || ''} onChange={(e) => setBranding({ ...branding, loginSubtitle: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2" />
              </label>
              <label className="space-y-1">
                <span className="font-semibold text-slate-600">স্প্ল্যাশ শিরোনাম (Splash Title)</span>
                <input value={branding.splashTitle || ''} onChange={(e) => setBranding({ ...branding, splashTitle: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2" />
              </label>
              <label className="space-y-1">
                <span className="font-semibold text-slate-600">স্প্ল্যাশ সাবটাইটেল ও ব্যাকগ্রাউন্ড</span>
                <div className="flex gap-2">
                  <input value={branding.splashSubtitle || ''} onChange={(e) => setBranding({ ...branding, splashSubtitle: e.target.value })} className="flex-1 rounded-xl border border-slate-300 px-3 py-2" />
                  <input type="color" value={branding.splashBgColor || '#ffffff'} onChange={(e) => setBranding({ ...branding, splashBgColor: e.target.value })} className="w-12 h-9 rounded-xl border border-slate-300 cursor-pointer" />
                </div>
              </label>
              <label className="space-y-1">
                <span className="font-semibold text-slate-600">ফন্ট ফ্যামিলি (Font Family)</span>
                <select value={branding.fontFamily || 'Hind Siliguri'} onChange={(e) => setBranding({ ...branding, fontFamily: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2 bg-white">
                  <option value="Hind Siliguri">Hind Siliguri (বাংলা + ইংরেজি)</option>
                  <option value="Noto Sans Bengali">Noto Sans Bengali</option>
                  <option value="Inter">Inter (Modern Sans)</option>
                  <option value="Plus Jakarta Sans">Plus Jakarta Sans</option>
                </select>
              </label>
              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className="font-semibold text-slate-600">ভাষা মোড</span>
                  <select value={branding.languageMode || 'bn'} onChange={(e) => setBranding({ ...branding, languageMode: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2 bg-white">
                    <option value="bn">বাংলা (BN)</option>
                    <option value="en">English (EN)</option>
                    <option value="bilingual">দ্বিভাষিক (BN + EN)</option>
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-slate-600">তারিখ ফরম্যাট</span>
                  <select value={branding.dateDisplayFormat || 'DD MMM YYYY'} onChange={(e) => setBranding({ ...branding, dateDisplayFormat: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2 bg-white">
                    <option value="DD MMM YYYY">DD MMM YYYY</option>
                    <option value="YYYY-MM-DD">YYYY-MM-DD</option>
                    <option value="DD/MM/YYYY">DD/MM/YYYY</option>
                  </select>
                </label>
              </div>
              <label className="space-y-1 sm:col-span-2">
                <span className="font-semibold text-slate-600">প্রোমোশনাল ব্যানার (Promotional Banner)</span>
                <input value={branding.promoBannerText || ''} onChange={(e) => setBranding({ ...branding, promoBannerText: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2" />
              </label>
              <label className="space-y-1 sm:col-span-2">
                <span className="font-semibold text-slate-600">সচরাচর জিজ্ঞাসা (FAQ)</span>
                <textarea rows={2} value={branding.faqText || ''} onChange={(e) => setBranding({ ...branding, faqText: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2" />
              </label>
              <label className="space-y-1">
                <span className="font-semibold text-slate-600">শর্তাবলি (Terms & Conditions)</span>
                <textarea rows={2} value={branding.termsText || ''} onChange={(e) => setBranding({ ...branding, termsText: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2" />
              </label>
              <label className="space-y-1">
                <span className="font-semibold text-slate-600">গোপনীয়তা নীতি (Privacy Policy)</span>
                <textarea rows={2} value={branding.privacyText || ''} onChange={(e) => setBranding({ ...branding, privacyText: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2" />
              </label>

              <label className="space-y-1 sm:col-span-2">
                <span className="font-semibold text-slate-600">পরিবর্তনের নোট (Version Note)</span>
                <input value={changeNote} onChange={(e) => setChangeNote(e.target.value)} placeholder="যেমন: নতুন লোগো ও এমেরাল্ড টিল থিম" className="w-full rounded-xl border border-slate-300 px-3 py-2" />
              </label>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={savingBranding}
                onClick={() => void handleSaveBranding(true)}
                className="px-5 py-2.5 rounded-xl text-white text-xs font-bold shadow-xs disabled:opacity-60"
                style={{ backgroundColor: previewColors.primary }}
              >
                {savingBranding ? 'সংরক্ষণ হচ্ছে...' : 'নতুন ভার্সন পাবলিশ করুন'}
              </button>
              <button
                type="button"
                disabled={savingBranding}
                onClick={() => void handleSaveBranding(false)}
                className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold"
              >
                ড্রাফট সেভ করুন
              </button>
            </div>
          </div>

          <div className="space-y-4">
            {/* White Header Live Preview Card */}
            <div className="rounded-2xl overflow-hidden border border-slate-200 bg-white shadow-xs">
              <div className="px-4 py-2 text-[11px] font-bold text-slate-500 border-b bg-slate-50">
                লাইভ প্রিভিউ (সাদা হেডার)
              </div>
              <div className="p-3 bg-white space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    {branding.logoUrl || branding.appLogoUrl ? (
                      <img
                        src={branding.logoUrl || branding.appLogoUrl}
                        alt="Logo preview"
                        className="h-7 w-auto max-w-[90px] object-contain"
                      />
                    ) : (
                      <div className="flex items-center gap-1.5">
                        <div
                          className="w-7 h-7 rounded-full border-2 flex items-center justify-center shrink-0"
                          style={{ borderColor: previewColors.primary }}
                        >
                          <Cross className="w-3 h-3" style={{ color: previewColors.accent }} />
                        </div>
                        <span className="text-xs font-extrabold truncate" style={{ color: previewColors.primary }}>
                          প্রাচীন ৩৬০
                        </span>
                      </div>
                    )}
                  </div>
                  <span
                    className="px-2.5 py-1 rounded-md text-white text-[10px] font-bold shrink-0"
                    style={{ backgroundColor: previewColors.accent }}
                  >
                    ব্যালেন্স দেখুন
                  </span>
                </div>
                <div className="flex rounded-lg border border-slate-200 overflow-hidden text-[10px]">
                  <span className="flex-1 px-2 py-1.5 text-slate-400 bg-slate-50 truncate">
                    সাপ্লিমেন্ট, ডাক্তার খুঁজুন...
                  </span>
                  <span
                    className="px-2.5 py-1.5 text-white font-bold shrink-0"
                    style={{ backgroundColor: previewColors.primary }}
                  >
                    খুঁজুন
                  </span>
                </div>
                <div className="flex items-center gap-3 text-[10px] border-t border-slate-100 pt-2">
                  <span
                    className="font-bold border-b-2 pb-0.5"
                    style={{ color: previewColors.primary, borderBottomColor: previewColors.primary }}
                  >
                    সব
                  </span>
                  <span className="text-slate-500">স্টোর</span>
                  <span className="text-slate-500">সাপ্লিমেন্ট</span>
                  <span className="text-slate-500">ডাক্তার</span>
                </div>
              </div>
              <div className="p-3 text-[11px] text-slate-600 border-t bg-slate-50/70">{branding.footerText}</div>
            </div>

            {/* Version History & Rollback */}
            <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2.5 shadow-xs">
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
              <label className="space-y-1">
                <span className="font-semibold text-slate-600">মাস্টার সিকিউরিটি পিন (PIN)</span>
                <input type="password" value={secPin} onChange={(e) => setSecPin(e.target.value)} placeholder="নিরাপত্তা পিন দিন" className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono" />
              </label>
              <label className="space-y-1">
                <span className="font-semibold text-slate-600">অনুমোদিত Change Request ID</span>
                <input value={secChangeReqId} onChange={(e) => setSecChangeReqId(e.target.value)} placeholder="SCR-..." className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono" />
              </label>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => handleRequestSecurityChange(false)} className="px-4 py-2 rounded-xl bg-amber-600 text-white text-xs font-bold">ডুয়াল-কন্ট্রোল অনুরোধ জমা দিন</button>
              <button type="button" onClick={() => handleSaveSecurity(false)} className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold">অনুমোদিত পরিবর্তন কার্যকর করুন</button>
              <button type="button" onClick={() => handleRequestSecurityChange(true)} className="px-4 py-2 rounded-xl bg-[#0F766E] text-white text-xs font-bold inline-flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4" /> MFA অনুরোধ তৈরি করুন
              </button>
            </div>
            {recoveryCodes.length > 0 && (
              <div className="rounded-xl bg-amber-50 border border-amber-300 p-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-bold text-amber-950">রিকভারি কোড (এগুলো শুধু একবারই দেখানো হবে — নিরাপদ স্থানে সংরক্ষণ করুন):</div>
                  <button
                    type="button"
                    onClick={handleDownloadRecoveryTxt}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 text-white text-[11px] font-bold"
                  >
                    <Download className="w-3.5 h-3.5" /> ডাউনলোড (.txt)
                  </button>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono text-xs font-bold">
                  {recoveryCodes.map((c) => <div key={c} className="bg-white border border-amber-200 rounded-lg px-2 py-1 text-center select-all">{c}</div>)}
                </div>
              </div>
            )}

            <form onSubmit={handleRegenerateRecoveryCodes} className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-bold text-slate-900">সুপার অ্যাডমিন Recovery Code পুনরায় তৈরি করুন</div>
                  <div className="text-[11px] text-slate-500">
                    বর্তমান অবশিষ্ট রিকভারি কোড: <strong className="text-slate-800">{security.recoveryCodesCount}টি</strong> • নতুন ব্যাচ তৈরি করলে পুরোনো অব্যবহৃত কোড বাতিল হয়ে যাবে।
                  </div>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                <input
                  type="password"
                  value={regenPasscode}
                  onChange={(e) => setRegenPasscode(e.target.value)}
                  placeholder="মাস্টার পাসকোড দিন (অথবা ডানে TOTP)"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono"
                />
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={regenTotp}
                  onChange={(e) => setRegenTotp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="৬-সংখ্যার Authenticator কোড"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono"
                />
              </div>
              <button
                type="submit"
                disabled={regenBusy || (!regenPasscode.trim() && regenTotp.trim().length !== 6)}
                className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold disabled:opacity-50"
              >
                {regenBusy ? 'তৈরি হচ্ছে...' : 'নতুন ৮টি Recovery Code তৈরি করুন'}
              </button>
            </form>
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
