import React, { useCallback, useEffect, useState } from 'react';
import { Clock, RefreshCw, Search, Trash2, X } from 'lucide-react';
import { optionalAuthFetch } from '../../lib/firebase.ts';
import type { ServiceApplicationDTO } from './masterCatalogTypes.ts';

interface Props {
  onToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

const APP_STATUS_OPTIONS: Array<{ value: ServiceApplicationDTO['status']; label: string }> = [
  { value: 'pending', label: 'Pending (অপেক্ষমাণ)' },
  { value: 'under_review', label: 'Under Review (যাচাই চলছে)' },
  { value: 'approved', label: 'Approved (অনুমোদিত)' },
  { value: 'processing', label: 'Processing (চলমান)' },
  { value: 'completed', label: 'Completed (সম্পন্ন)' },
  { value: 'rejected', label: 'Rejected (বাতিল/প্রত্যাখ্যাত)' },
  { value: 'cancelled', label: 'Cancelled (গ্রাহক বাতিল)' },
];

const APP_STATUS_LABEL = new Map(APP_STATUS_OPTIONS.map((o) => [o.value, o.label]));

export function ServiceApplicationsPanel({ onToast }: Props) {
  const [apps, setApps] = useState<ServiceApplicationDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  const [selected, setSelected] = useState<ServiceApplicationDTO | null>(null);
  const [editStatus, setEditStatus] = useState<ServiceApplicationDTO['status']>('pending');
  const [editStaff, setEditStaff] = useState('');
  const [editAdminNotes, setEditAdminNotes] = useState('');
  const [editNotification, setEditNotification] = useState('');
  const [saving, setSaving] = useState(false);

  const loadApps = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (statusFilter) qs.set('status', statusFilter);
      if (search.trim()) qs.set('search', search.trim());
      const res = await optionalAuthFetch(`/api/master-catalog/admin/applications?${qs.toString()}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'আবেদন লোড ব্যর্থ।');
      setApps(Array.isArray(data.applications) ? data.applications : []);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'লোড ব্যর্থ।', 'error');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, search, onToast]);

  useEffect(() => {
    void loadApps();
  }, [loadApps]);

  const openManage = (a: ServiceApplicationDTO) => {
    setSelected(a);
    setEditStatus(a.status);
    setEditStaff(a.assignedStaffName || '');
    setEditAdminNotes(a.adminNotes || '');
    setEditNotification(a.customerNotification || '');
  };

  const saveUpdate = async () => {
    if (!selected) return;
    setSaving(true);
    try {
      const res = await optionalAuthFetch(`/api/master-catalog/admin/applications/${selected.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: editStatus,
          assignedStaffName: editStaff,
          adminNotes: editAdminNotes,
          customerNotification: editNotification,
          historyNote: editAdminNotes || `স্ট্যাটাস পরিবর্তন: ${editStatus}`,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'আপডেট ব্যর্থ।');
      onToast(`আবেদন ${selected.applicationCode} আপডেট হয়েছে।`, 'success');
      setSelected(null);
      await loadApps();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'আপডেট ব্যর্থ।', 'error');
    } finally {
      setSaving(false);
    }
  };

  const softDelete = async (a: ServiceApplicationDTO) => {
    if (!window.confirm(`"${a.applicationCode}" রিসাইকেল বিনে পাঠাতে নিশ্চিত?`)) return;
    try {
      const res = await optionalAuthFetch(`/api/master-catalog/admin/applications/${a.id}`, {
        method: 'DELETE',
      });
      if (!res.ok) throw new Error('মোছা যায়নি।');
      onToast(`${a.applicationCode} রিসাইকেল বিনে পাঠানো হয়েছে।`, 'info');
      await loadApps();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'মোছা ব্যর্থ।', 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900">সার্ভিস আবেদন ও ট্র্যাকিং</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            কাস্টমারদের সার্ভিস আবেদন, বুকিং, কোটেশন, স্টাফ অ্যাসাইন ও ৭-ধাপ স্ট্যাটাস পরিচালনা।
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadApps()}
          className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 flex items-center gap-1.5 self-start sm:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> রিফ্রেশ
        </button>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="আবেদন কোড (APP-...), গ্রাহকের নাম, ফোন বা সার্ভিস..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg sm:w-56"
        >
          <option value="">সব স্ট্যাটাস</option>
          {APP_STATUS_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-8 space-y-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-12 bg-slate-100 rounded-lg animate-pulse" />
            ))}
          </div>
        ) : apps.length === 0 ? (
          <div className="p-12 text-center">
            <p className="text-sm font-semibold text-slate-700">কোনো সার্ভিস আবেদন নেই</p>
            <p className="text-xs text-slate-500 mt-1">
              গ্রাহক কোনো সার্ভিসে আবেদন বা বুকিং করলে এখানে স্বয়ংক্রিয়ভাবে তালিকাভুক্ত হবে।
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">কোড ও তারিখ</th>
                  <th className="px-4 py-3">সার্ভিস</th>
                  <th className="px-4 py-3">গ্রাহক</th>
                  <th className="px-4 py-3">দায়িত্বপ্রাপ্ত</th>
                  <th className="px-4 py-3">অবস্থা</th>
                  <th className="px-4 py-3 text-right">অ্যাকশন</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {apps.map((a) => (
                  <tr key={a.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <p className="font-mono font-bold text-slate-900">{a.applicationCode}</p>
                      <p className="text-[11px] text-slate-500">
                        {new Date(a.createdAt).toLocaleDateString('bn-BD')}
                      </p>
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-800">{a.serviceNameSnapshot}</td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-900">{a.customerName}</p>
                      <p className="text-[11px] text-slate-500 font-mono">{a.customerPhone}</p>
                    </td>
                    <td className="px-4 py-3 text-slate-600">{a.assignedStaffName || 'অনির্ধারিত'}</td>
                    <td className="px-4 py-3 font-semibold text-slate-800">
                      {APP_STATUS_LABEL.get(a.status) || a.status}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => openManage(a)}
                          className="px-2.5 py-1.5 text-[11px] font-semibold bg-[#0B1F52] text-white rounded-md hover:bg-[#142f75]"
                        >
                          ব্যবস্থাপনা
                        </button>
                        <button
                          type="button"
                          onClick={() => void softDelete(a)}
                          className="p-1.5 text-slate-500 hover:text-rose-600 rounded-md"
                          title="রিসাইকেল বিনে পাঠান"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Manage Application Modal */}
      {selected && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-xl max-h-[90vh] flex flex-col overflow-hidden shadow-xl">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900 font-mono">{selected.applicationCode}</h3>
                <p className="text-xs text-slate-500">{selected.serviceNameSnapshot}</p>
              </div>
              <button type="button" onClick={() => setSelected(null)} className="p-1 text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="overflow-y-auto p-5 space-y-4 text-xs">
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-1">
                <p>
                  <strong>গ্রাহক:</strong> {selected.customerName} · <span className="font-mono">{selected.customerPhone}</span>
                </p>
                {selected.customerLocation && (
                  <p>
                    <strong>ঠিকানা/এলাকা:</strong> {selected.customerLocation}
                  </p>
                )}
                {selected.requestSummary && (
                  <p>
                    <strong>বিবরণ:</strong> {selected.requestSummary}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="font-semibold text-slate-700">আবেদনের অবস্থা</span>
                  <select
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value as ServiceApplicationDTO['status'])}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    {APP_STATUS_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-slate-700">দায়িত্বপ্রাপ্ত কর্মী / সেবাদাতা</span>
                  <input
                    value={editStaff}
                    onChange={(e) => setEditStaff(e.target.value)}
                    placeholder="নাম লিখুন"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </label>
              </div>

              <label className="block space-y-1">
                <span className="font-semibold text-slate-700">অ্যাডমিন নোট (অভ্যন্তরীণ)</span>
                <textarea
                  rows={2}
                  value={editAdminNotes}
                  onChange={(e) => setEditAdminNotes(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </label>

              <label className="block space-y-1">
                <span className="font-semibold text-slate-700">গ্রাহক নোটিফিকেশন বার্তা</span>
                <textarea
                  rows={2}
                  value={editNotification}
                  onChange={(e) => setEditNotification(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </label>

              {selected.historyJson?.length > 0 && (
                <div className="space-y-2 pt-2 border-t border-slate-200">
                  <p className="font-semibold text-slate-700 flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5" /> আবেদনের ইতিহাস
                  </p>
                  <div className="space-y-1.5">
                    {selected.historyJson.map((h, i) => (
                      <div key={i} className="text-[11px] text-slate-600 flex justify-between gap-2 bg-slate-50 px-3 py-1.5 rounded-md">
                        <span>
                          <strong>{h.status}</strong> — {h.note}
                        </span>
                        <span className="text-slate-400 shrink-0">
                          {new Date(h.at).toLocaleDateString('bn-BD')}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="px-4 py-2 text-xs font-semibold border border-slate-300 bg-white rounded-lg"
              >
                বাতিল
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void saveUpdate()}
                className="px-5 py-2 text-xs font-semibold bg-[#0B1F52] text-white rounded-lg disabled:opacity-60"
              >
                {saving ? 'সংরক্ষণ হচ্ছে...' : 'আপডেট সংরক্ষণ'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
