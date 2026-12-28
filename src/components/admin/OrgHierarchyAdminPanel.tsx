import React, { useEffect, useState } from 'react';
import { Award, CheckCircle2, Crown, Network, ShieldCheck, Users, XCircle } from 'lucide-react';
import { optionalAuthFetch } from '../../lib/firebase.ts';

interface HierarchyTierDTO {
  key: string;
  label: string;
  roleKey: string;
  rank: number;
}

interface RoleDefDTO {
  id: number;
  key: string;
  nameEn: string;
  nameBn: string;
}

interface OrgUserDTO {
  uid: string;
  email: string;
  displayName: string;
  role: string;
  kycStatus: string;
  companyUserId: string;
  digitalCommNumber: string;
  hierarchyTier: string;
  geoScopeJson: Record<string, string | undefined>;
  secondaryRoleKeys: string[];
  allowMultiRole: boolean;
  availablePoints: number;
  walletBalance: number;
}

interface UpgradeAppRowDTO {
  id: number;
  applicationCode: string;
  userUid: string;
  userName: string;
  companyUserId: string;
  digitalCommNumber: string;
  kycStatus: string;
  currentRole: string;
  currentTier: string;
  requestedRole: string;
  requestedTier: string;
  targetGeoJson: Record<string, string | undefined>;
  justification: string;
  isOwnershipRequest: boolean;
  status: string;
  reviewNote: string;
  appliedAt: string;
}

interface RecoveryRequestDTO {
  id: number;
  recoveryCode: string;
  matchedUserUid: string;
  matchedCompanyUserId: string;
  matchedDisplayName: string;
  matchedEmail: string;
  matchedDigitalNumber: string;
  requestedEmail: string;
  requestedPhone: string;
  reason: string;
  status: string;
  reviewNote: string;
  createdAt: string;
}

export function OrgHierarchyAdminPanel({
  onToast,
}: {
  onToast?: (message: string, type?: 'success' | 'error' | 'info') => void;
}) {
  const [tiers, setTiers] = useState<HierarchyTierDTO[]>([]);
  const [rolesList, setRolesList] = useState<RoleDefDTO[]>([]);
  const [owners, setOwners] = useState<OrgUserDTO[]>([]);
  const [usersList, setUsersList] = useState<OrgUserDTO[]>([]);
  const [applications, setApplications] = useState<UpgradeAppRowDTO[]>([]);
  const [recoveryRequests, setRecoveryRequests] = useState<RecoveryRequestDTO[]>([]);
  const [allowMultiRoleGlobal, setAllowMultiRoleGlobal] = useState(false);
  const [restrictPublicContactSearch, setRestrictPublicContactSearch] = useState(false);

  // Assignment form state
  const [assignUid, setAssignUid] = useState('');
  const [assignTier, setAssignTier] = useState('company_ownership');
  const [division, setDivision] = useState('');
  const [depotCode, setDepotCode] = useState('');
  const [district, setDistrict] = useState('');
  const [thana, setThana] = useState('');
  const [village, setVillage] = useState('');
  const [allowMultiRole, setAllowMultiRole] = useState(true);
  const [secondaryRoles, setSecondaryRoles] = useState<string[]>([]);

  // Verified Single Account Creation (Blocks Duplicate NID/Email)
  const [newAccName, setNewAccName] = useState('');
  const [newAccEmail, setNewAccEmail] = useState('');
  const [newAccPhone, setNewAccPhone] = useState('');
  const [newAccNid, setNewAccNid] = useState('');
  const [newAccTier, setNewAccTier] = useState('customer');

  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const loadOverview = async () => {
    setErr('');
    try {
      const [res, recRes] = await Promise.all([
        optionalAuthFetch('/api/platform/admin/hierarchy/overview'),
        optionalAuthFetch('/api/platform/admin/accounts/recovery'),
      ]);
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'সাংগঠনিক তথ্য লোড করা যায়নি');
      setTiers(d.tiers || []);
      setRolesList(d.roles || []);
      setOwners(d.owners || []);
      setUsersList(d.users || []);
      setApplications(d.applications || []);
      setAllowMultiRoleGlobal(Boolean(d.allowMultiRoleGlobal));
      setRestrictPublicContactSearch(Boolean(d.restrictPublicContactSearch));
      if (!assignUid && d.users?.[0]?.uid) {
        setAssignUid(d.users[0].uid);
      }
      if (recRes.ok) {
        const rd = await recRes.json();
        setRecoveryRequests(rd.requests || []);
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'লোড ব্যর্থ');
    }
  };

  useEffect(() => {
    void loadOverview();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleTogglePolicy = async (
    field: 'allowMultiRoleGlobal' | 'restrictPublicContactSearch',
    nextVal: boolean,
  ) => {
    setErr('');
    const res = await optionalAuthFetch('/api/platform/admin/hierarchy/policy', {
      method: 'PUT',
      body: JSON.stringify({ [field]: nextVal }),
    });
    const d = await res.json();
    if (!res.ok) {
      setErr(d.error || 'নীতিমালা আপডেট হয়নি।');
      return;
    }
    setAllowMultiRoleGlobal(Boolean(d.allowMultiRoleGlobal));
    setRestrictPublicContactSearch(Boolean(d.restrictPublicContactSearch));
    onToast?.('সাংগঠনিক নীতিমালা আপডেট হয়েছে।', 'success');
  };

  const handleAppDecision = async (app: UpgradeAppRowDTO, status: 'approved' | 'rejected') => {
    const reviewNote = window.prompt(
      status === 'approved'
        ? `অনুমোদন নোট (ID ${app.companyUserId} ও ব্যালেন্স অপরিবর্তিত থাকবে):`
        : 'বাতিলের কারণ লিখুন:',
      status === 'approved' ? 'Verified & upgraded preserving Account ID & Points' : '',
    );
    if (reviewNote === null) return;
    const res = await optionalAuthFetch(`/api/platform/admin/hierarchy/applications/${app.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status, reviewNote }),
    });
    const d = await res.json();
    if (!res.ok) {
      setErr(d.error || 'সিদ্ধান্ত সংরক্ষণ ব্যর্থ');
      return;
    }
    setMsg(`আবেদন ${app.applicationCode} → ${status} সম্পন্ন (Account ID ও পয়েন্ট অক্ষত)।`);
    onToast?.(`আবেদন ${app.applicationCode} ${status} হয়েছে।`, 'success');
    await loadOverview();
  };

  const handleAssignSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg('');
    setErr('');
    try {
      const res = await optionalAuthFetch('/api/platform/admin/hierarchy/assign', {
        method: 'POST',
        body: JSON.stringify({
          userUid: assignUid,
          hierarchyTier: assignTier,
          allowMultiRole,
          secondaryRoleKeys: secondaryRoles,
          geoScopeJson: { division, depotCode, district, thana, village },
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'পদবি নির্ধারণ ব্যর্থ');
      setMsg(
        `${d.user.displayName}-কে ${assignTier} স্তরে নির্ধারণ করা হয়েছে (ID ${d.user.companyUserId}, KYC ও পয়েন্ট অক্ষত)।`,
      );
      onToast?.('পদবি ও এলাকা দায়িত্ব নির্ধারিত হয়েছে!', 'success');
      await loadOverview();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'দায়িত্ব নির্ধারণ ব্যর্থ');
    } finally {
      setBusy(false);
    }
  };

  const toggleSecondaryRole = (key: string) => {
    setSecondaryRoles((prev) =>
      prev.includes(key) ? prev.filter((x) => x !== key) : [...prev, key].slice(0, 6),
    );
  };

  const handleCreateVerifiedAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg('');
    setErr('');
    try {
      const res = await optionalAuthFetch('/api/platform/admin/accounts/create', {
        method: 'POST',
        body: JSON.stringify({
          displayName: newAccName,
          email: newAccEmail,
          phone: newAccPhone,
          nidNumber: newAccNid,
          hierarchyTier: newAccTier,
        }),
      });
      const d = await res.json();
      if (!res.ok) {
        throw new Error(
          d.existingAccountId
            ? `${d.error} (বিদ্যমান আইডি: ${d.existingAccountId})`
            : d.error || 'অ্যাকাউন্ট তৈরি ব্যর্থ',
        );
      }
      setNewAccName('');
      setNewAccEmail('');
      setNewAccPhone('');
      setNewAccNid('');
      setMsg(
        `এক-ব্যক্তি এক-অ্যাকাউন্ট তৈরি হয়েছে: ${d.user.displayName} (${d.user.companyUserId} · ${d.user.digitalCommNumber})।`,
      );
      onToast?.('নতুন ভেরিফায়েড অ্যাকাউন্ট তৈরি সম্পন্ন!', 'success');
      await loadOverview();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'অ্যাকাউন্ট তৈরি ব্যর্থ');
    } finally {
      setBusy(false);
    }
  };

  const handleRecoveryDecision = async (rec: RecoveryRequestDTO, status: 'approved' | 'rejected') => {
    const reviewNote = window.prompt(
      status === 'approved' ? 'অ্যাকাউন্ট পুনরুদ্ধার অনুমোদন নোট:' : 'পুনরুদ্ধার বাতিলের কারণ:',
      status === 'approved' ? 'Identity verified; original Account ID & balance preserved' : '',
    );
    if (reviewNote === null) return;
    const res = await optionalAuthFetch(`/api/platform/admin/accounts/recovery/${rec.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status, reviewNote }),
    });
    const d = await res.json();
    if (!res.ok) return setErr(d.error || 'সিদ্ধান্ত সংরক্ষণ ব্যর্থ');
    setMsg(`পুনরুদ্ধার অনুরোধ ${rec.recoveryCode} → ${status} সম্পন্ন।`);
    await loadOverview();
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

      {/* Policy Switches */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="flex items-center justify-between p-4 rounded-xl bg-slate-50 border border-slate-200 gap-3">
          <div>
            <div className="text-xs font-bold text-slate-900">গ্লোবাল মাল্টি-রোল অনুমতি (Multi-Role Toggle)</div>
            <p className="text-[11px] text-slate-500 mt-0.5">
              চালু থাকলে একটি মূল পদবির পাশাপাশি একাধিক অতিরিক্ত দায়িত্ব যুক্ত করা যাবে।
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleTogglePolicy('allowMultiRoleGlobal', !allowMultiRoleGlobal)}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold shrink-0 ${
              allowMultiRoleGlobal ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-700'
            }`}
          >
            {allowMultiRoleGlobal ? 'ON (সক্রিয়)' : 'OFF (বন্ধ)'}
          </button>
        </div>

        <div className="flex items-center justify-between p-4 rounded-xl bg-slate-50 border border-slate-200 gap-3">
          <div>
            <div className="text-xs font-bold text-slate-900">পাবলিক যোগাযোগ ডিরেক্টরি নিয়ন্ত্রণ</div>
            <p className="text-[11px] text-slate-500 mt-0.5">
              চালু থাকলে সাধারণ গ্রাহকরা ডিরেক্টরি অনুসন্ধান সীমাবদ্ধ পাবে; ব্যক্তিগত মোবাইল নম্বর সর্বদা গোপন থাকে।
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleTogglePolicy('restrictPublicContactSearch', !restrictPublicContactSearch)}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold shrink-0 ${
              restrictPublicContactSearch ? 'bg-rose-600 text-white' : 'bg-emerald-600 text-white'
            }`}
          >
            {restrictPublicContactSearch ? 'সীমাবদ্ধ (Restricted)' : 'উন্মুক্ত (Verified Only)'}
          </button>
        </div>
      </div>

      {/* Unlimited Company Ownership Directory */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Crown className="w-4 h-4 text-[#8E1B31]" /> কোম্পানির সীমাহীন মালিকানা প্যানেল ({owners.length} জন)
            </h3>
            <p className="text-xs text-slate-500">
              একই প্রতিষ্ঠানে প্রয়োজন অনুযায়ী যত খুশি কোম্পানি মালিক / অংশীদার যুক্ত করা যাবে। সব মালিক নিজ নিজ ডিজিটাল নম্বরে পারস্পরিক যোগাযোগ করতে পারবেন।
            </p>
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {owners.map((o) => (
            <div key={o.uid} className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-900 truncate">{o.displayName}</span>
                <span className="px-2 py-0.5 rounded bg-rose-100 text-[#8E1B31] text-[10px] font-bold">Owner</span>
              </div>
              <div className="text-[11px] font-mono text-slate-600 truncate">
                {o.companyUserId} · {o.digitalCommNumber}
              </div>
              <div className="text-[10px] text-slate-400 truncate">{o.email}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Assign Hierarchy Tier & Geo Scope Form */}
      <form onSubmit={handleAssignSubmit} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
        <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
          <Network className="w-4 h-4 text-[#0F766E]" /> ১০-স্তরীয় সাংগঠনিক পদবি, এলাকা ও মাল্টি-রোল নির্ধারণ
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <select
            value={assignUid}
            onChange={(e) => setAssignUid(e.target.value)}
            className="rounded-xl border border-slate-300 px-3 py-2 bg-white"
            required
          >
            {usersList.map((u) => (
              <option key={u.uid} value={u.uid}>
                {u.displayName} ({u.companyUserId || u.email}) — [{u.hierarchyTier}]
              </option>
            ))}
          </select>
          <select
            value={assignTier}
            onChange={(e) => setAssignTier(e.target.value)}
            className="rounded-xl border border-slate-300 px-3 py-2 bg-white"
          >
            {tiers.map((t) => (
              <option key={t.key} value={t.key}>
                {t.rank}. {t.label}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs">
          <input value={division} onChange={(e) => setDivision(e.target.value)} placeholder="বিভাগ (Division)" className="rounded-xl border border-slate-300 px-3 py-2" />
          <input value={depotCode} onChange={(e) => setDepotCode(e.target.value)} placeholder="ডিপো কোড (Depot)" className="rounded-xl border border-slate-300 px-3 py-2 font-mono" />
          <input value={district} onChange={(e) => setDistrict(e.target.value)} placeholder="জেলা (District)" className="rounded-xl border border-slate-300 px-3 py-2" />
          <input value={thana} onChange={(e) => setThana(e.target.value)} placeholder="থানা (Thana)" className="rounded-xl border border-slate-300 px-3 py-2" />
          <input value={village} onChange={(e) => setVillage(e.target.value)} placeholder="গ্রাম (Village)" className="rounded-xl border border-slate-300 px-3 py-2" />
        </div>

        <div className="space-y-2 border-t border-slate-100 pt-3">
          <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-800">
            <input type="checkbox" checked={allowMultiRole} onChange={(e) => setAllowMultiRole(e.target.checked)} />
            এই সদস্যের জন্য অতিরিক্ত মাল্টি-রোল অনুমতি দিন (Multi-Role Override)
          </label>
          {(allowMultiRole || allowMultiRoleGlobal) && (
            <div className="flex flex-wrap gap-2">
              {rolesList.map((r) => {
                const checked = secondaryRoles.includes(r.key);
                return (
                  <button
                    key={r.key}
                    type="button"
                    onClick={() => toggleSecondaryRole(r.key)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition ${
                      checked
                        ? 'bg-[#0F766E] text-white border-[#0F766E]'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {r.nameBn || r.nameEn}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex items-center justify-between gap-3">
          <span className="text-[11px] text-slate-500 flex items-center gap-1">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" /> স্থায়ী Account ID, Digital Number, KYC ও পয়েন্ট অপরিবর্তিত থাকে।
          </span>
          <button
            type="submit"
            disabled={busy}
            className="px-5 py-2 rounded-xl bg-[#8E1B31] text-white text-xs font-bold disabled:opacity-50"
          >
            পদবি ও এলাকা সেভ করুন
          </button>
        </div>
      </form>

      {/* Role Upgrade & Ownership Applications Queue */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
        <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
          <h3 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
            <Award className="w-4 h-4 text-[#8E1B31]" /> পদবি উন্নয়ন ও মালিকানা আবেদনসমূহ ({applications.length})
          </h3>
          <span className="text-[11px] text-slate-500 inline-flex items-center gap-1">
            <Users className="w-3.5 h-3.5" /> অ্যাকাউন্ট ইতিহাস সংরক্ষিত
          </span>
        </div>
        <table className="w-full text-xs text-left">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
            <tr>
              <th className="p-3">আবেদন কোড / আবেদনকারী</th>
              <th className="p-3">বর্তমান → কাঙ্ক্ষিত স্তর</th>
              <th className="p-3">এলাকা ও কারণ</th>
              <th className="p-3">স্ট্যাটাস</th>
              <th className="p-3 text-right">সিদ্ধান্ত</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {applications.length === 0 ? (
              <tr>
                <td colSpan={5} className="p-6 text-center text-slate-400">
                  কোনো পদবি উন্নয়ন আবেদন নেই।
                </td>
              </tr>
            ) : (
              applications.map((a) => (
                <tr key={a.id}>
                  <td className="p-3">
                    <div className="font-mono font-bold text-slate-900">{a.applicationCode}</div>
                    <div className="font-semibold text-slate-800">{a.userName}</div>
                    <div className="text-[10px] font-mono text-slate-500">
                      {a.companyUserId} · KYC: {a.kycStatus}
                    </div>
                  </td>
                  <td className="p-3 font-mono text-[11px]">
                    <span className="text-slate-500">{a.currentTier}</span> →{' '}
                    <span className="font-bold text-[#8E1B31]">{a.requestedTier}</span>
                  </td>
                  <td className="p-3 max-w-[260px] text-slate-700">
                    <div>{a.justification}</div>
                    {a.targetGeoJson && (a.targetGeoJson.division || a.targetGeoJson.district) && (
                      <div className="text-[10px] text-slate-500 mt-0.5">
                        এলাকা: {[a.targetGeoJson.division, a.targetGeoJson.district, a.targetGeoJson.thana].filter(Boolean).join(', ')}
                      </div>
                    )}
                  </td>
                  <td className="p-3">
                    <span className="px-2 py-0.5 rounded bg-slate-100 text-[10px] font-bold uppercase">{a.status}</span>
                  </td>
                  <td className="p-3 text-right space-x-1 whitespace-nowrap">
                    {(a.status === 'pending' || a.status === 'under_review') && (
                      <>
                        <button
                          type="button"
                          onClick={() => void handleAppDecision(a, 'approved')}
                          className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-bold text-[10px] inline-flex items-center gap-1"
                        >
                          <CheckCircle2 className="w-3 h-3" /> অনুমোদন
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleAppDecision(a, 'rejected')}
                          className="px-2.5 py-1 rounded-lg bg-rose-100 text-rose-800 font-bold text-[10px] inline-flex items-center gap-1"
                        >
                          <XCircle className="w-3 h-3" /> বাতিল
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

      {/* Super Admin Single-Account Verified Creation (Duplicate NID/Email Strictly Blocked) */}
      <form onSubmit={handleCreateVerifiedAccount} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900">এক-ব্যক্তি এক-অ্যাকাউন্ট নিবন্ধন (Duplicate NID Blocked)</h3>
          <p className="text-[11px] text-slate-500">
            একই জাতীয় পরিচয়পত্র (NID) বা ইমেইল দিয়ে একাধিক অ্যাকাউন্ট তৈরি সম্পূর্ণ নিষিদ্ধ (ডুপ্লিকেট সনাক্ত হলে রিকভারির নির্দেশ দেবে)।
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-5 gap-2.5 text-xs">
          <input value={newAccName} onChange={(e) => setNewAccName(e.target.value)} placeholder="পূর্ণ নাম" className="rounded-xl border border-slate-300 px-3 py-2" required />
          <input type="email" value={newAccEmail} onChange={(e) => setNewAccEmail(e.target.value)} placeholder="ইমেইল ঠিকানা" className="rounded-xl border border-slate-300 px-3 py-2" required />
          <input value={newAccPhone} onChange={(e) => setNewAccPhone(e.target.value)} placeholder="মোবাইল নম্বর" className="rounded-xl border border-slate-300 px-3 py-2 font-mono" />
          <input value={newAccNid} onChange={(e) => setNewAccNid(e.target.value)} placeholder="জাতীয় পরিচয়পত্র (NID)" className="rounded-xl border border-slate-300 px-3 py-2 font-mono" />
          <select value={newAccTier} onChange={(e) => setNewAccTier(e.target.value)} className="rounded-xl border border-slate-300 px-3 py-2 bg-white">
            {tiers.map((t) => (
              <option key={t.key} value={t.key}>
                {t.label}
              </option>
            ))}
          </select>
        </div>
        <div className="flex justify-end">
          <button type="submit" disabled={busy} className="px-4 py-2 rounded-xl bg-[#0F766E] text-white text-xs font-bold disabled:opacity-50">
            যাচাইকৃত একক অ্যাকাউন্ট তৈরি করুন
          </button>
        </div>
      </form>

      {/* Account Recovery Approval Queue */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
        <div className="px-4 py-3 border-b border-slate-100 text-xs font-bold text-slate-900">
          অ্যাকাউন্ট পুনরুদ্ধার অনুরোধ (Account Recovery Queue — {recoveryRequests.length})
        </div>
        <table className="w-full text-xs text-left">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
            <tr>
              <th className="p-3">রিকভারি কোড</th>
              <th className="p-3">মূল অ্যাকাউন্ট / আইডি</th>
              <th className="p-3">অনুরোধের তথ্য ও কারণ</th>
              <th className="p-3">স্ট্যাটাস</th>
              <th className="p-3 text-right">সিদ্ধান্ত</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {recoveryRequests.length === 0 ? (
              <tr>
                <td colSpan={5} className="p-6 text-center text-slate-400">
                  কোনো অ্যাকাউন্ট পুনরুদ্ধার অনুরোধ নেই।
                </td>
              </tr>
            ) : (
              recoveryRequests.map((r) => (
                <tr key={r.id}>
                  <td className="p-3 font-mono font-bold text-slate-900">{r.recoveryCode}</td>
                  <td className="p-3">
                    <div className="font-bold text-slate-900">{r.matchedDisplayName || r.matchedCompanyUserId}</div>
                    <div className="text-[10px] font-mono text-slate-500">
                      {r.matchedCompanyUserId} · {r.matchedDigitalNumber}
                    </div>
                  </td>
                  <td className="p-3 text-slate-700">
                    <div>{r.reason}</div>
                    <div className="text-[10px] font-mono text-slate-400">
                      {r.requestedEmail} {r.requestedPhone ? `· ${r.requestedPhone}` : ''}
                    </div>
                  </td>
                  <td className="p-3">
                    <span className="px-2 py-0.5 rounded bg-slate-100 text-[10px] font-bold uppercase">{r.status}</span>
                  </td>
                  <td className="p-3 text-right space-x-1 whitespace-nowrap">
                    {r.status === 'pending' && (
                      <>
                        <button
                          type="button"
                          onClick={() => void handleRecoveryDecision(r, 'approved')}
                          className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-bold text-[10px]"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleRecoveryDecision(r, 'rejected')}
                          className="px-2.5 py-1 rounded-lg bg-rose-100 text-rose-800 font-bold text-[10px]"
                        >
                          Reject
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
    </div>
  );
}
