import React, { useCallback, useEffect, useState } from 'react';
import {
  Bot,
  Building2,
  Lock,
  Plus,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  UserPlus,
  Users,
} from 'lucide-react';
import { optionalAuthFetch } from '../../lib/firebase.ts';
import type { OrgUnitAiAgentDTO, OrgUnitDTO, UnitMetrics18DTO } from './adminTypes.ts';

const UNIT_TYPE_LABELS: Record<string, string> = {
  company_ownership: 'Company Ownership (মালিকানা)',
  head_office: 'Head Office (হেড অফিস)',
  division: 'Division (বিভাগীয়)',
  divisional_depot: 'Divisional Depot (বিভাগীয় ডিপো)',
  district: 'District (জেলা)',
  dealer: 'Dealer (ডিলার)',
  thana: 'Thana (থানা)',
  marketing_team: 'Marketing Team (মার্কেটিং টিম)',
  village: 'Village (গ্রাম প্রতিনিধি)',
};

export function UnitAdminHubPanel({
  mode = 'super_admin',
  onToast,
}: {
  mode?: 'super_admin' | 'unit_admin';
  onToast?: (message: string, type?: 'success' | 'error' | 'info') => void;
}) {
  const [units, setUnits] = useState<OrgUnitDTO[]>([]);
  const [selectedUnitId, setSelectedUnitId] = useState<number>(0);
  const [metrics18, setMetrics18] = useState<UnitMetrics18DTO | null>(null);
  const [unitAgents, setUnitAgents] = useState<OrgUnitAiAgentDTO[]>([]);
  const [globalAgents, setGlobalAgents] = useState<OrgUnitAiAgentDTO[]>([]);
  const [allUsers, setAllUsers] = useState<
    Array<{ uid: string; displayName: string; email: string; companyUserId: string; hierarchyTier: string }>
  >([]);

  // Create Unit Form (Super Admin only)
  const [unitName, setUnitName] = useState('');
  const [unitType, setUnitType] = useState('division');
  const [parentUnitId, setParentUnitId] = useState('');
  const [division, setDivision] = useState('');
  const [depotCode, setDepotCode] = useState('');
  const [district, setDistrict] = useState('');
  const [thana, setThana] = useState('');
  const [village, setVillage] = useState('');

  // Assign Admin + 1:1 AI Agent Form (Super Admin only)
  const [assignUserUid, setAssignUserUid] = useState('');
  const [assignRole, setAssignRole] = useState<'admin' | 'assistant_admin'>('admin');
  const [agentName, setAgentName] = useState('');

  // AI Daily Inquiry
  const [aiQuestion, setAiQuestion] = useState('');
  const [aiReport, setAiReport] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const loadUnits = useCallback(async () => {
    setErr('');
    try {
      const res = await optionalAuthFetch('/api/platform/org-units');
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'ইউনিট তথ্য লোড করা যায়নি।');
      const list: OrgUnitDTO[] = Array.isArray(d.units) ? d.units : [];
      setUnits(list);
      if (list.length > 0 && (!selectedUnitId || !list.some((u) => u.id === selectedUnitId))) {
        setSelectedUnitId(list[0].id);
      }

      if (mode === 'super_admin') {
        const [hierRes, agRes] = await Promise.all([
          optionalAuthFetch('/api/platform/admin/hierarchy/overview'),
          optionalAuthFetch('/api/platform/admin/ai-agents'),
        ]);
        if (hierRes.ok) {
          const hd = await hierRes.json();
          setAllUsers(hd.users || []);
          if (!assignUserUid && hd.users?.length) setAssignUserUid(hd.users[0].uid);
        }
        if (agRes.ok) {
          const ad = await agRes.json();
          setGlobalAgents(ad.agents || []);
        }
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'লোড ব্যর্থ');
    }
  }, [mode, selectedUnitId, assignUserUid]);

  const loadUnitDashboard = useCallback(async (unitId: number) => {
    if (!unitId) return;
    try {
      const res = await optionalAuthFetch(`/api/platform/unit-admin/dashboard?unitId=${unitId}`);
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'ইউনিট হিসাব লোড ব্যর্থ');
      setMetrics18(d.metrics18 || null);
      setUnitAgents(Array.isArray(d.aiAgents) ? d.aiAgents : []);
      if (d.aiAgents?.[0]?.lastReportText) {
        setAiReport(d.aiAgents[0].lastReportText);
      } else {
        setAiReport('');
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'ড্যাশবোর্ড লোড ব্যর্থ');
    }
  }, []);

  useEffect(() => {
    void loadUnits();
  }, [loadUnits]);

  useEffect(() => {
    if (selectedUnitId) void loadUnitDashboard(selectedUnitId);
  }, [selectedUnitId, loadUnitDashboard]);

  const handleCreateUnit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr('');
    try {
      const res = await optionalAuthFetch('/api/platform/org-units', {
        method: 'POST',
        body: JSON.stringify({
          unitName,
          unitType,
          parentUnitId: parentUnitId ? Number(parentUnitId) : null,
          division,
          depotCode,
          district,
          thana,
          village,
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'ইউনিট তৈরি ব্যর্থ');
      setUnitName('');
      onToast?.(`নতুন সাংগঠনিক ইউনিট “${d.unit.unitName}” তৈরি হয়েছে।`, 'success');
      await loadUnits();
      setSelectedUnitId(d.unit.id);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'তৈরি ব্যর্থ');
    } finally {
      setBusy(false);
    }
  };

  const handleAssignAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUnitId || !assignUserUid) return;
    setBusy(true);
    setErr('');
    try {
      const res = await optionalAuthFetch(`/api/platform/org-units/${selectedUnitId}/admins`, {
        method: 'POST',
        body: JSON.stringify({
          userUid: assignUserUid,
          adminRole: assignRole,
          agentName: agentName.trim() || undefined,
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'অ্যাডমিন নিয়োগ ব্যর্থ');
      setAgentName('');
      onToast?.(`ইউনিট অ্যাডমিন ও ১:১ Individual AI Agent (${d.aiAgent.agentCode}) নির্ধারিত হয়েছে।`, 'success');
      await loadUnits();
      await loadUnitDashboard(selectedUnitId);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'নিয়োগ ব্যর্থ');
    } finally {
      setBusy(false);
    }
  };

  const handleRunAiSummary = async () => {
    if (!selectedUnitId) return;
    setBusy(true);
    setErr('');
    try {
      const res = await optionalAuthFetch('/api/platform/unit-admin/ai-agent/analyze', {
        method: 'POST',
        body: JSON.stringify({
          orgUnitId: selectedUnitId,
          question: aiQuestion.trim() || undefined,
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'AI বিশ্লেষণ ব্যর্থ');
      setAiReport(d.summaryText || '');
      if (d.metrics18) setMetrics18(d.metrics18);
      onToast?.('স্বতন্ত্র ইউনিট AI এজেন্ট দৈনিক সারসংক্ষেপ সম্পন্ন করেছে।', 'success');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'AI বিশ্লেষণ ব্যর্থ');
    } finally {
      setBusy(false);
    }
  };

  const selectedUnit = units.find((u) => u.id === selectedUnitId) || null;

  const metricCards: Array<[string, string | number]> = metrics18
    ? [
        ['মোট সদস্য', metrics18.totalMembers],
        ['সক্রিয় সদস্য', metrics18.activeMembers],
        ['নিষ্ক্রিয় সদস্য', metrics18.inactiveMembers],
        ['দৈনিক উপস্থিতি', metrics18.dailyAttendanceCount],
        ['দৈনিক কাজের বিবরণ', metrics18.dailyWorkActivitiesCount],
        ['আজকের নতুন গ্রাহক', metrics18.newCustomerRegistrationsToday],
        ['গ্রাহক লেনদেন (আজ)', metrics18.customerTransactionsToday],
        ['দৈনিক বিক্রয়', `৳${metrics18.dailySalesBdt.toLocaleString('en-US')}`],
        ['দৈনিক অর্ডার', metrics18.dailyOrdersCount],
        ['আজ অর্জিত পয়েন্ট', `${metrics18.dailyPointsEarned} Pts`],
        ['আজ প্রাপ্ত পয়েন্ট', `${metrics18.dailyPointsReceived} Pts`],
        ['আজ প্রেরিত পয়েন্ট', `${metrics18.dailyPointsSent} Pts`],
        ['পেন্ডিং পয়েন্ট অনুমোদন', metrics18.pendingPointApprovalsCount],
        ['উত্তোলন অনুরোধ', metrics18.withdrawalRequestsCount],
        ['সেটেলমেন্ট অনুরোধ', metrics18.settlementRequestsCount],
        ['দৈনিক টিম পারফরম্যান্স', `${metrics18.dailyTeamPerformanceScore}%`],
        ['মাসিক টিম পারফরম্যান্স', `${metrics18.monthlyTeamPerformanceScore}%`],
        ['আজকের ক্যাশব্যাক', `৳${metrics18.cashbackTodayBdt}`],
      ]
    : [];

  return (
    <div className="space-y-5">
      <div className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-wrap items-center justify-between gap-3 shadow-xs">
        <div>
          <h3 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
            <Building2 className="w-5 h-5 text-[#8E1B31]" /> সাংগঠনিক ইউনিট, মাল্টি-অ্যাডমিন ও ১:১ Individual AI Agent
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            প্রতিটি ইউনিট ও প্রতিজন ইউনিট অ্যাডমিনের জন্য স্বতন্ত্র ১:১ AI এজেন্ট (গোপন Payroll ও স্বয়ংক্রিয় আর্থিক অনুমোদন সম্পূর্ণ নিষিদ্ধ)।
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadUnits()}
          className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-bold inline-flex items-center gap-1.5"
        >
          <RefreshCw className="w-3.5 h-3.5" /> রিফ্রেশ
        </button>
      </div>

      {err && (
        <div className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-2.5 text-xs font-semibold text-rose-900">
          {err}
        </div>
      )}

      {/* Super Admin: Create New Org Unit (Excludes Customer) */}
      {mode === 'super_admin' && (
        <form onSubmit={handleCreateUnit} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
          <h4 className="text-xs font-extrabold text-slate-900 flex items-center gap-1.5">
            <Plus className="w-4 h-4 text-[#0F766E]" /> নতুন সাংগঠনিক ইউনিট তৈরি করুন (গ্রাহক ইউনিট নয়)
          </h4>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
            <input
              value={unitName}
              onChange={(e) => setUnitName(e.target.value)}
              placeholder="ইউনিটের নাম (যেমন: ঢাকা বিভাগীয় ডিপো)"
              className="rounded-xl border border-slate-300 px-3 py-2"
              required
            />
            <select
              value={unitType}
              onChange={(e) => setUnitType(e.target.value)}
              className="rounded-xl border border-slate-300 px-3 py-2 bg-white"
            >
              {Object.entries(UNIT_TYPE_LABELS).map(([k, lbl]) => (
                <option key={k} value={k}>
                  {lbl}
                </option>
              ))}
            </select>
            <select
              value={parentUnitId}
              onChange={(e) => setParentUnitId(e.target.value)}
              className="rounded-xl border border-slate-300 px-3 py-2 bg-white"
            >
              <option value="">প্যারেন্ট ইউনিট (ঐচ্ছিক)</option>
              {units.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.unitName} ({u.unitType})
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 text-xs">
            <input value={division} onChange={(e) => setDivision(e.target.value)} placeholder="বিভাগ" className="rounded-xl border border-slate-300 px-3 py-2" />
            <input value={depotCode} onChange={(e) => setDepotCode(e.target.value)} placeholder="ডিপো কোড" className="rounded-xl border border-slate-300 px-3 py-2 font-mono" />
            <input value={district} onChange={(e) => setDistrict(e.target.value)} placeholder="জেলা" className="rounded-xl border border-slate-300 px-3 py-2" />
            <input value={thana} onChange={(e) => setThana(e.target.value)} placeholder="থানা" className="rounded-xl border border-slate-300 px-3 py-2" />
            <input value={village} onChange={(e) => setVillage(e.target.value)} placeholder="গ্রাম" className="rounded-xl border border-slate-300 px-3 py-2" />
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 rounded-xl bg-[#8E1B31] text-white font-bold disabled:opacity-50"
            >
              ইউনিট তৈরি করুন
            </button>
          </div>
        </form>
      )}

      {/* Unit Selector Tabs */}
      {units.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {units.map((u) => (
            <button
              key={u.id}
              type="button"
              onClick={() => setSelectedUnitId(u.id)}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition ${
                selectedUnitId === u.id
                  ? 'bg-[#0F766E] text-white border-[#0F766E] shadow-xs'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {u.unitName} · <span className="opacity-75">{u.unitCode}</span>
            </button>
          ))}
        </div>
      )}

      {selectedUnit && (
        <div className="space-y-5">
          {/* Assign Multiple Admins + Auto 1:1 Individual AI Agent */}
          {mode === 'super_admin' && (
            <form onSubmit={handleAssignAdmin} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-xs font-extrabold text-slate-900 flex items-center gap-1.5">
                  <UserPlus className="w-4 h-4 text-[#8E1B31]" /> “{selectedUnit.unitName}” — অ্যাডমিন / সহকারী অ্যাডমিন ও ১:১ AI এজেন্ট নিয়োগ
                </h4>
                <span className="text-[11px] text-slate-500">
                  বর্তমান অ্যাডমিন: {selectedUnit.admins?.length ?? 0} জন
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 text-xs">
                <select
                  value={assignUserUid}
                  onChange={(e) => setAssignUserUid(e.target.value)}
                  className="rounded-xl border border-slate-300 px-3 py-2 bg-white sm:col-span-2"
                >
                  {allUsers.map((u) => (
                    <option key={u.uid} value={u.uid}>
                      {u.displayName} ({u.companyUserId || u.email})
                    </option>
                  ))}
                </select>
                <select
                  value={assignRole}
                  onChange={(e) => setAssignRole(e.target.value === 'assistant_admin' ? 'assistant_admin' : 'admin')}
                  className="rounded-xl border border-slate-300 px-3 py-2 bg-white"
                >
                  <option value="admin">Unit Admin (মূল)</option>
                  <option value="assistant_admin">Assistant Unit Admin (সহকারী)</option>
                </select>
                <input
                  value={agentName}
                  onChange={(e) => setAgentName(e.target.value)}
                  placeholder="স্বতন্ত্র AI এজেন্টের নাম (ঐচ্ছিক)"
                  className="rounded-xl border border-slate-300 px-3 py-2"
                />
              </div>
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 rounded-xl bg-[#0F766E] text-white text-xs font-bold disabled:opacity-50"
                >
                  অ্যাডমিন ও স্বতন্ত্র ১:১ AI এজেন্ট নির্ধারণ করুন
                </button>
              </div>
              {selectedUnit.admins && selectedUnit.admins.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {selectedUnit.admins.map((a) => (
                    <span
                      key={a.id}
                      className="px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-200 text-[11px] font-semibold text-slate-800 inline-flex items-center gap-1.5"
                    >
                      <Users className="w-3 h-3 text-[#0F766E]" />
                      {a.displayName} ({a.adminRole}) · {a.companyUserId}
                    </span>
                  ))}
                </div>
              )}
            </form>
          )}

          {/* 18-Metric Daily Unit Accounting Grid */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-extrabold text-slate-900">
                  দৈনিক ইউনিট হিসাব ও পারফরম্যান্স (১৮টি মেট্রিক — {selectedUnit.unitName})
                </h4>
                <p className="text-[11px] text-slate-500">
                  {metrics18?.date} · শুধুমাত্র এই ইউনিটের আওতাভুক্ত ডেটা দৃশ্যমান।
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-amber-50 border border-amber-200 text-[10px] font-bold text-amber-900 inline-flex items-center gap-1">
                <Lock className="w-3 h-3" /> Payroll ও গোপনীয় বেতন সম্পূর্ণ আলাদা/লুকানো
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
              {metricCards.map(([label, val]) => (
                <div key={label} className="rounded-xl bg-slate-50 border border-slate-200 p-3">
                  <div className="text-[10px] font-semibold text-slate-500">{label}</div>
                  <div className="text-sm font-extrabold font-mono text-slate-900 mt-1">{val}</div>
                </div>
              ))}
            </div>
          </div>

          {/* 1:1 Individual AI Agent Panel */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                  <Bot className="w-4 h-4 text-[#0F766E]" />
                  {unitAgents[0]?.agentName || `${selectedUnit.unitName} · Individual AI Agent`}
                </h4>
                <p className="text-[11px] text-slate-500">
                  {unitAgents[0]
                    ? `Agent Code: ${unitAgents[0].agentCode} · Model: ${unitAgents[0].modelName} · 1:1 Isolated`
                    : 'এই ইউনিটে এখনো কোনো অ্যাডমিন ও স্বতন্ত্র AI এজেন্ট নির্ধারিত হয়নি।'}
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-rose-50 border border-rose-200 text-[10px] font-bold text-rose-800 inline-flex items-center gap-1">
                <ShieldAlert className="w-3 h-3" /> আর্থিক অনুমোদন ক্ষমতা: নেই (Advisory Only)
              </span>
            </div>

            {unitAgents.length > 0 && (
              <div className="flex flex-wrap gap-2">
                <input
                  value={aiQuestion}
                  onChange={(e) => setAiQuestion(e.target.value)}
                  placeholder="আপনার ইউনিটের দৈনিক হিসাব বা ঝুঁকি নিয়ে প্রশ্ন লিখুন (ঐচ্ছিক)..."
                  className="flex-1 min-w-[220px] rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleRunAiSummary()}
                  className="px-4 py-2 rounded-xl bg-[#0F766E] text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Sparkles className="w-4 h-4" />
                  {busy ? 'বিশ্লেষণ চলছে...' : 'দৈনিক AI সারসংক্ষেপ ও অ্যানোমালি রিপোর্ট'}
                </button>
              </div>
            )}

            {aiReport && (
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 text-xs text-slate-800 whitespace-pre-line leading-relaxed">
                {aiReport}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Super Admin Global Registry of all 1:1 AI Agents */}
      {mode === 'super_admin' && globalAgents.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
          <div className="px-4 py-3 border-b border-slate-100 text-xs font-extrabold text-slate-900">
            সকল ইউনিটের স্বতন্ত্র ১:১ AI এজেন্ট রেজিস্ট্রি ({globalAgents.length})
          </div>
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="p-3">এজেন্ট কোড ও নাম</th>
                <th className="p-3">ইউনিট</th>
                <th className="p-3">নির্ধারিত অ্যাডমিন</th>
                <th className="p-3">মডেল ও সীমা</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {globalAgents.map((ag) => (
                <tr key={ag.id}>
                  <td className="p-3">
                    <div className="font-bold text-slate-900">{ag.agentName}</div>
                    <div className="text-[10px] font-mono text-slate-500">{ag.agentCode}</div>
                  </td>
                  <td className="p-3">
                    {ag.unitName} ({ag.unitType})
                  </td>
                  <td className="p-3">
                    {ag.adminName} <span className="text-[10px] font-mono text-slate-400">{ag.adminCompanyId}</span>
                  </td>
                  <td className="p-3">
                    <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 font-bold text-[10px]">
                      {ag.modelName} · Read-Only Advisory
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
