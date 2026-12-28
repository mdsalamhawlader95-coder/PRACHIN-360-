import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  Edit3,
  Eye,
  History,
  Lock,
  Plus,
  RotateCcw,
  Save,
  Search,
  ToggleLeft,
  ToggleRight,
  X,
} from 'lucide-react';
import { optionalAuthFetch } from '../../lib/firebase.ts';
import type { DynamicContentItemDTO, DynamicContentVersionDTO } from './adminTypes.ts';

const CATEGORY_LABELS: Record<string, string> = {
  all: 'সব সেকশন',
  hero: 'হিরো ও শিরোনাম',
  nav: 'নেভিগেশন ও মেনু',
  buttons: 'বাটন ও CTA',
  placeholders: 'ফর্ম প্লেসহোল্ডার',
  login: 'লগইন স্ক্রিন',
  splash: 'স্প্ল্যাশ স্ক্রিন',
  notifications: 'নোটিফিকেশন ও অ্যালার্ট',
  promo: 'প্রোমোশনাল ব্যানার',
  faq: 'সচরাচর জিজ্ঞাসা (FAQ)',
  terms: 'শর্তাবলি (Terms)',
  privacy: 'গোপনীয়তা নীতি (Privacy)',
  contact: 'যোগাযোগ ও ফুটার',
  general: 'অন্যান্য',
};

export function GlobalContentEditorPanel({
  globalEditMode,
  onEditModeChanged,
  onToast,
}: {
  globalEditMode: boolean;
  onEditModeChanged: (enabled: boolean) => void;
  onToast?: (message: string, type?: 'success' | 'error' | 'info') => void;
}) {
  const [items, setItems] = useState<DynamicContentItemDTO[]>([]);
  const [recentVersions, setRecentVersions] = useState<DynamicContentVersionDTO[]>([]);
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [draftValue, setDraftValue] = useState('');
  const [changeNote, setChangeNote] = useState('');
  const [historyKey, setHistoryKey] = useState<string | null>(null);
  const [historyVersions, setHistoryVersions] = useState<DynamicContentVersionDTO[]>([]);
  const [showAddCustom, setShowAddCustom] = useState(false);
  const [newKey, setNewKey] = useState('');
  const [newLabel, setNewLabel] = useState('');
  const [newCategory, setNewCategory] = useState('general');
  const [newVal, setNewVal] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const loadContentAdmin = useCallback(async () => {
    setErr('');
    try {
      const res = await optionalAuthFetch('/api/platform/content/admin');
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'কন্টেন্ট লোড করা যায়নি।');
      setItems(Array.isArray(d.items) ? d.items : []);
      setRecentVersions(Array.isArray(d.recentVersions) ? d.recentVersions : []);
      onEditModeChanged(Boolean(d.globalEditMode));
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'কন্টেন্ট লোড ব্যর্থ');
    }
  }, [onEditModeChanged]);

  useEffect(() => {
    void loadContentAdmin();
  }, [loadContentAdmin]);

  const toggleGlobalEditMode = async () => {
    setBusy(true);
    setErr('');
    try {
      const next = !globalEditMode;
      const res = await optionalAuthFetch('/api/platform/admin/edit-mode', {
        method: 'PUT',
        body: JSON.stringify({ enabled: next }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'এডিট মোড পরিবর্তন ব্যর্থ');
      onEditModeChanged(Boolean(d.globalEditMode));
      onToast?.(
        d.globalEditMode
          ? 'Global Edit Mode চালু (ON) হয়েছে — কেবল সুপার অ্যাডমিন প্রিভিউ ও ইনলাইন এডিট সক্রিয়।'
          : 'Global Edit Mode বন্ধ (OFF) হয়েছে — সব এডিট অপশন লুকানো।',
        'success',
      );
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'পরিবর্তন ব্যর্থ');
    } finally {
      setBusy(false);
    }
  };

  const beginEdit = (item: DynamicContentItemDTO) => {
    if (!globalEditMode) {
      onToast?.('সম্পাদনা করতে আগে উপরের Global Edit Mode সুইচটি ON করুন।', 'info');
      return;
    }
    setEditingKey(item.contentKey);
    setDraftValue(item.valueText);
    setChangeNote('');
  };

  const saveEdit = async (item: DynamicContentItemDTO) => {
    setBusy(true);
    setErr('');
    try {
      const res = await optionalAuthFetch('/api/platform/content', {
        method: 'PUT',
        body: JSON.stringify({
          contentKey: item.contentKey,
          valueText: draftValue,
          changeNote: changeNote || `Updated ${item.label}`,
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'সেভ ব্যর্থ');
      setEditingKey(null);
      onToast?.(`“${item.label}” সেভ ও ভার্সন সংরক্ষিত হয়েছে।`, 'success');
      await loadContentAdmin();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'সেভ ব্যর্থ');
    } finally {
      setBusy(false);
    }
  };

  const createCustomItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!globalEditMode) return;
    setBusy(true);
    setErr('');
    try {
      const res = await optionalAuthFetch('/api/platform/content', {
        method: 'PUT',
        body: JSON.stringify({
          contentKey: newKey.trim(),
          label: newLabel.trim(),
          category: newCategory,
          valueText: newVal,
          changeNote: 'Created custom dynamic content key',
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'তৈরি ব্যর্থ');
      setShowAddCustom(false);
      setNewKey('');
      setNewLabel('');
      setNewVal('');
      onToast?.('নতুন ডায়নামিক কন্টেন্ট কী যোগ করা হয়েছে।', 'success');
      await loadContentAdmin();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'তৈরি ব্যর্থ');
    } finally {
      setBusy(false);
    }
  };

  const openVersions = async (contentKey: string) => {
    setHistoryKey(contentKey);
    const res = await optionalAuthFetch(`/api/platform/content/${encodeURIComponent(contentKey)}/versions`);
    const d = await res.json();
    if (res.ok) setHistoryVersions(d.versions || []);
  };

  const restoreVersion = async (versionId: number) => {
    setBusy(true);
    try {
      const res = await optionalAuthFetch(`/api/platform/content/versions/${versionId}/restore`, {
        method: 'POST',
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'রিস্টোর ব্যর্থ');
      setHistoryKey(null);
      onToast?.(`পূর্ববর্তী ভার্সন v${d.restoredFromVersion} সফলভাবে রিস্টোর হয়েছে।`, 'success');
      await loadContentAdmin();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'রিস্টোর ব্যর্থ');
    } finally {
      setBusy(false);
    }
  };

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        item.contentKey.toLowerCase().includes(q) ||
        item.label.toLowerCase().includes(q) ||
        item.valueText.toLowerCase().includes(q)
      );
    });
  }, [items, categoryFilter, search]);

  const byKey = useMemo(() => {
    const map: Record<string, DynamicContentItemDTO> = {};
    for (const i of items) map[i.contentKey] = i;
    return map;
  }, [items]);

  return (
    <div className="space-y-5">
      {/* Top Global Edit Mode Control Bar */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-wrap items-center justify-between gap-4 shadow-xs">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[10px] font-bold uppercase tracking-wide flex items-center gap-1">
              <Lock className="w-3 h-3 text-[#0F766E]" /> Super Admin Only • content.edit
            </span>
            <span
              className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                globalEditMode ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-700'
              }`}
            >
              Edit Mode: {globalEditMode ? 'ON (সক্রিয়)' : 'OFF (নিরাপদ লক)'}
            </span>
          </div>
          <h3 className="text-base font-extrabold text-slate-900">
            ইউনিভার্সাল ডায়নামিক কন্টেন্ট এডিটর ও গ্লোবাল এডিট মোড
          </h3>
          <p className="text-xs text-slate-500">
            গ্লোবাল এডিট মোড ON করলে কেবল সুপার অ্যাডমিনে ইনলাইন এডিট ও লাইভ প্রিভিউ চালু হবে। পাবলিক কাস্টমার সাইটে কখনো কোনো এডিট বাটন দেখানো হবে না।
          </p>
        </div>

        <button
          type="button"
          disabled={busy}
          onClick={() => void toggleGlobalEditMode()}
          className={`px-5 py-3 rounded-2xl text-xs font-extrabold inline-flex items-center gap-2 transition shadow-sm ${
            globalEditMode
              ? 'bg-emerald-600 text-white hover:bg-emerald-700'
              : 'bg-slate-900 text-white hover:bg-slate-800'
          }`}
        >
          {globalEditMode ? <ToggleRight className="w-5 h-5" /> : <ToggleLeft className="w-5 h-5" />}
          <span>{globalEditMode ? 'Global Edit Mode: ON (বন্ধ করুন)' : 'Global Edit Mode: OFF (চালু করুন)'}</span>
        </button>
      </div>

      {err && (
        <div className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-2.5 text-xs font-semibold text-rose-900">
          {err}
        </div>
      )}

      {/* Administrative Interactive Preview (Only visible inside Super Admin when Global Edit Mode is ON!) */}
      {globalEditMode && (
        <div className="bg-white rounded-2xl border-2 border-dashed border-[#0F766E]/40 p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h4 className="text-xs font-extrabold text-[#0F766E] uppercase tracking-wide flex items-center gap-1.5">
                <Eye className="w-4 h-4" /> সুপার অ্যাডমিন লাইভ ইনলাইন প্রিভিউ (পাবলিক ইউজারদের জন্য নয়)
              </h4>
              <p className="text-[11px] text-slate-500">
                নিচের যেকোনো শিরোনাম, বাটন, নোটিশ বা ফুটারে ক্লিক করলে সরাসরি এডিটর ওপেন হবে।
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowAddCustom((v) => !v)}
              className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold inline-flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" /> নতুন টেক্সট কী যোগ করুন
            </button>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
              <button
                type="button"
                onClick={() => byKey['brand.app_name'] && beginEdit(byKey['brand.app_name'])}
                className="text-left group inline-flex items-center gap-1.5 text-sm font-black text-[#8E1B31] hover:underline"
              >
                {byKey['brand.app_name']?.valueText || 'PRACHIN 360'}
                <Edit3 className="w-3 h-3 opacity-60 group-hover:opacity-100" />
              </button>
              <button
                type="button"
                onClick={() => byKey['alert.announcement_bar'] && beginEdit(byKey['alert.announcement_bar'])}
                className="text-left text-[11px] text-slate-700 bg-white border border-slate-200 rounded-lg px-2.5 py-1 hover:border-[#0F766E] inline-flex items-center gap-1"
              >
                <span>{byKey['alert.announcement_bar']?.valueText || 'ঘোষণা বার্তা'}</span>
                <Edit3 className="w-3 h-3 text-[#0F766E]" />
              </button>
            </div>

            <div className="bg-white rounded-xl p-4 border border-slate-200 space-y-2">
              <button
                type="button"
                onClick={() => byKey['hero.headline'] && beginEdit(byKey['hero.headline'])}
                className="block text-left text-base font-extrabold text-slate-900 hover:text-[#8E1B31]"
              >
                {byKey['hero.headline']?.valueText} <Edit3 className="w-3.5 h-3.5 inline text-[#0F766E]" />
              </button>
              <button
                type="button"
                onClick={() => byKey['hero.subheadline'] && beginEdit(byKey['hero.subheadline'])}
                className="block text-left text-xs text-slate-600 hover:text-slate-900"
              >
                {byKey['hero.subheadline']?.valueText} <Edit3 className="w-3 h-3 inline text-[#0F766E]" />
              </button>
              <div className="flex flex-wrap gap-2 pt-2">
                {(['hero.primary_cta', 'hero.secondary_cta', 'nav.services_tab', 'nav.supplements_tab', 'nav.doctors_tab'] as const).map(
                  (k) =>
                    byKey[k] && (
                      <button
                        key={k}
                        type="button"
                        onClick={() => beginEdit(byKey[k])}
                        className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-bold text-slate-800 hover:border-[#8E1B31] inline-flex items-center gap-1"
                      >
                        {byKey[k].valueText} <Edit3 className="w-3 h-3 text-[#0F766E]" />
                      </button>
                    ),
                )}
              </div>
            </div>
          </div>

          {showAddCustom && (
            <form onSubmit={createCustomItem} className="bg-slate-50 rounded-xl border border-slate-200 p-4 grid grid-cols-1 sm:grid-cols-4 gap-2 text-xs">
              <input
                value={newKey}
                onChange={(e) => setNewKey(e.target.value)}
                placeholder="Content Key (e.g. hero.badge)"
                className="rounded-xl border border-slate-300 px-3 py-2 font-mono bg-white"
                required
              />
              <input
                value={newLabel}
                onChange={(e) => setNewLabel(e.target.value)}
                placeholder="বাংলা লেবেল"
                className="rounded-xl border border-slate-300 px-3 py-2 bg-white"
                required
              />
              <select
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value)}
                className="rounded-xl border border-slate-300 px-3 py-2 bg-white"
              >
                {Object.entries(CATEGORY_LABELS)
                  .filter(([k]) => k !== 'all')
                  .map(([k, lbl]) => (
                    <option key={k} value={k}>
                      {lbl}
                    </option>
                  ))}
              </select>
              <div className="flex gap-2">
                <input
                  value={newVal}
                  onChange={(e) => setNewVal(e.target.value)}
                  placeholder="টেক্সট মান"
                  className="flex-1 rounded-xl border border-slate-300 px-3 py-2 bg-white"
                  required
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 rounded-xl bg-[#0F766E] text-white font-bold"
                >
                  যোগ করুন
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* Filter & Search Bar */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {Object.entries(CATEGORY_LABELS).map(([cat, lbl]) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`px-3 py-1.5 rounded-xl text-[11px] font-bold transition ${
                categoryFilter === cat
                  ? 'bg-[#8E1B31] text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>
        <div className="relative min-w-[220px]">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="কী বা লেখা খুঁজুন..."
            className="w-full rounded-xl border border-slate-300 pl-8 pr-3 py-1.5 text-xs"
          />
        </div>
      </div>

      {/* Universal Dynamic Content Table */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
        <div className="divide-y divide-slate-100">
          {filteredItems.map((item) => {
            const isEditing = editingKey === item.contentKey;
            return (
              <div key={item.id} className="p-4 flex flex-col gap-2 hover:bg-slate-50/60">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="text-xs font-extrabold text-slate-900">{item.label}</span>
                    <span className="ml-2 px-2 py-0.5 rounded bg-slate-100 text-[10px] font-mono text-slate-600">
                      {item.contentKey}
                    </span>
                    <span className="ml-1.5 text-[10px] text-slate-400">
                      [{CATEGORY_LABELS[item.category] || item.category}]
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void openVersions(item.contentKey)}
                      className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold inline-flex items-center gap-1"
                    >
                      <History className="w-3 h-3" /> ইতিহাস
                    </button>
                    {globalEditMode && !isEditing && (
                      <button
                        type="button"
                        onClick={() => beginEdit(item)}
                        className="px-3 py-1 rounded-lg bg-[#0F766E] text-white text-[11px] font-bold inline-flex items-center gap-1"
                      >
                        <Edit3 className="w-3 h-3" /> Edit
                      </button>
                    )}
                  </div>
                </div>

                {isEditing ? (
                  <div className="space-y-2 bg-slate-50 border border-slate-200 rounded-xl p-3">
                    {item.valueType === 'textarea' ? (
                      <textarea
                        rows={3}
                        value={draftValue}
                        onChange={(e) => setDraftValue(e.target.value)}
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs bg-white"
                      />
                    ) : (
                      <input
                        value={draftValue}
                        onChange={(e) => setDraftValue(e.target.value)}
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs bg-white"
                      />
                    )}
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        value={changeNote}
                        onChange={(e) => setChangeNote(e.target.value)}
                        placeholder="পরিবর্তনের নোট (ঐচ্ছিক)"
                        className="flex-1 min-w-[180px] rounded-xl border border-slate-300 px-3 py-1.5 text-xs bg-white"
                      />
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void saveEdit(item)}
                        className="px-3.5 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-bold inline-flex items-center gap-1"
                      >
                        <Save className="w-3.5 h-3.5" /> Save
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingKey(null)}
                        className="px-3 py-1.5 rounded-xl bg-slate-200 text-slate-800 text-xs font-bold inline-flex items-center gap-1"
                      >
                        <X className="w-3.5 h-3.5" /> Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="text-xs text-slate-700 whitespace-pre-line">{item.valueText}</div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Recent Audit Versions */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2">
        <h4 className="text-xs font-extrabold text-slate-800 flex items-center gap-1.5">
          <Check className="w-4 h-4 text-emerald-600" /> সাম্প্রতিক কন্টেন্ট ভার্সন পরিবর্তন ({recentVersions.length})
        </h4>
        <div className="max-h-48 overflow-y-auto divide-y divide-slate-100 text-xs">
          {recentVersions.slice(0, 12).map((v) => (
            <div key={v.id} className="py-2 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <span className="font-mono font-bold text-[#8E1B31]">{v.contentKey}</span>
                <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-slate-100 font-bold">v{v.versionNumber}</span>
                <span className="ml-2 text-slate-600 truncate">{v.changeNote || v.valueText.slice(0, 80)}</span>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => void restoreVersion(v.id)}
                className="px-2.5 py-1 rounded-lg border border-slate-300 hover:bg-slate-100 text-[10px] font-bold shrink-0 inline-flex items-center gap-1"
              >
                <RotateCcw className="w-3 h-3" /> Restore
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Version History Drawer Modal */}
      {historyKey && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-lg w-full p-5 space-y-4 shadow-xl">
            <div className="flex items-center justify-between border-b pb-3">
              <div>
                <h4 className="text-sm font-extrabold text-slate-900">ভার্সন ইতিহাস ও রোলব্যাক</h4>
                <p className="text-[11px] font-mono text-slate-500">{historyKey}</p>
              </div>
              <button
                type="button"
                onClick={() => setHistoryKey(null)}
                className="p-1 rounded-lg hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 text-xs">
              {historyVersions.map((v) => (
                <div key={v.id} className="py-2.5 flex items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="font-bold text-slate-900">
                      v{v.versionNumber} · <span className="text-slate-500 font-normal">{v.changeNote}</span>
                    </div>
                    <div className="text-slate-700 whitespace-pre-line">{v.valueText}</div>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void restoreVersion(v.id)}
                    className="px-3 py-1 rounded-lg bg-[#0F766E] text-white text-[11px] font-bold shrink-0 inline-flex items-center gap-1"
                  >
                    <RotateCcw className="w-3 h-3" /> Restore
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
