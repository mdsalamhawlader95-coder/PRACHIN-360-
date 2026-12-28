import React, { useCallback, useEffect, useState } from 'react';
import { History, RefreshCw, RotateCcw, Trash2 } from 'lucide-react';
import { optionalAuthFetch } from '../../lib/firebase.ts';
import type { AuditLogDTO, RecycleBinItemDTO } from './masterCatalogTypes.ts';

interface Props {
  mode: 'recycle_bin' | 'audit_logs';
  onToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
  onChanged?: () => void;
}

const ENTITY_LABEL: Record<string, string> = {
  category: 'ক্যাটাগরি',
  subcategory: 'সাবক্যাটাগরি',
  service: 'সার্ভিস',
  application: 'আবেদন',
};

export function RecycleBinAuditPanel({ mode, onToast, onChanged }: Props) {
  const [items, setItems] = useState<RecycleBinItemDTO[]>([]);
  const [logs, setLogs] = useState<AuditLogDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      if (mode === 'recycle_bin') {
        const res = await optionalAuthFetch('/api/master-catalog/admin/recycle-bin');
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'রিসাইকেল বিন লোড ব্যর্থ।');
        setItems(Array.isArray(data.items) ? data.items : []);
      } else {
        const res = await optionalAuthFetch('/api/master-catalog/admin/audit-logs?limit=120');
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'অডিট লগ লোড ব্যর্থ।');
        setLogs(Array.isArray(data.logs) ? data.logs : []);
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'লোড ব্যর্থ।', 'error');
    } finally {
      setLoading(false);
    }
  }, [mode, onToast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const restoreItem = async (item: RecycleBinItemDTO) => {
    const key = `${item.entity}-${item.id}`;
    setBusyKey(key);
    try {
      const res = await optionalAuthFetch('/api/master-catalog/admin/recycle-bin/restore', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ entity: item.entity, id: item.id }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'পুনরুদ্ধার ব্যর্থ।');
      onToast(`"${item.title}" পুনরুদ্ধার করা হয়েছে।`, 'success');
      await loadData();
      onChanged?.();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'পুনরুদ্ধার ব্যর্থ।', 'error');
    } finally {
      setBusyKey('');
    }
  };

  const purgeItem = async (item: RecycleBinItemDTO) => {
    if (
      !window.confirm(
        `"${item.title}" স্থায়ীভাবে মুছে ফেলবেন? এটি আর কখনো পুনরুদ্ধার করা যাবে না।`,
      )
    ) {
      return;
    }
    const key = `${item.entity}-${item.id}`;
    setBusyKey(key);
    try {
      const res = await optionalAuthFetch('/api/master-catalog/admin/recycle-bin/purge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ entity: item.entity, id: item.id }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'স্থায়ী মোছা ব্যর্থ।');
      onToast(`"${item.title}" স্থায়ীভাবে মুছে ফেলা হয়েছে।`, 'info');
      await loadData();
      onChanged?.();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'মোছা ব্যর্থ।', 'error');
    } finally {
      setBusyKey('');
    }
  };

  const daysLeft = (deletedAt: string) => {
    const diffMs = new Date(deletedAt).getTime() + 30 * 86400000 - Date.now();
    return Math.max(0, Math.ceil(diffMs / 86400000));
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            {mode === 'recycle_bin' ? 'রিসাইকেল বিন (৩০ দিন রিকভারি)' : 'সিকিউরিটি অডিট লগ'}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {mode === 'recycle_bin'
              ? 'মুছে ফেলা ক্যাটাগরি, সাবক্যাটাগরি, সার্ভিস ও আবেদন ৩০ দিনের মধ্যে পুনরুদ্ধার করা যাবে।'
              : 'সুপার অ্যাডমিনের প্রতিটি গুরুত্বপূর্ণ পরিবর্তনের রিয়েল-টাইম রেকর্ড।'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadData()}
          className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 flex items-center gap-1.5"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> রিফ্রেশ
        </button>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-8 space-y-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-12 bg-slate-100 rounded-lg animate-pulse" />
            ))}
          </div>
        ) : mode === 'recycle_bin' ? (
          items.length === 0 ? (
            <div className="p-12 text-center text-xs text-slate-500">রিসাইকেল বিন এখন খালি।</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 font-semibold text-slate-600">
                  <tr>
                    <th className="px-4 py-3">ধরন</th>
                    <th className="px-4 py-3">নাম ও কোড</th>
                    <th className="px-4 py-3">অবশিষ্ট সময়</th>
                    <th className="px-4 py-3 text-right">অ্যাকশন</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {items.map((item) => {
                    const key = `${item.entity}-${item.id}`;
                    const busy = busyKey === key;
                    return (
                      <tr key={key} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 font-semibold text-slate-700">
                          {ENTITY_LABEL[item.entity] || item.entity}
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-bold text-slate-900">{item.title}</p>
                          <p className="text-[11px] text-slate-500 font-mono">{item.subtitle}</p>
                        </td>
                        <td className="px-4 py-3 text-amber-700 font-mono tabular-nums font-semibold">
                          {daysLeft(item.deletedAt)} দিন বাকি
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void restoreItem(item)}
                              className="px-3 py-1.5 text-[11px] font-semibold bg-emerald-700 text-white rounded-md hover:bg-emerald-800 flex items-center gap-1 disabled:opacity-50"
                            >
                              <RotateCcw className="w-3.5 h-3.5" /> পুনরুদ্ধার
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void purgeItem(item)}
                              className="px-3 py-1.5 text-[11px] font-semibold bg-rose-50 text-rose-700 border border-rose-200 rounded-md hover:bg-rose-100 flex items-center gap-1 disabled:opacity-50"
                            >
                              <Trash2 className="w-3.5 h-3.5" /> স্থায়ী মোছা
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        ) : logs.length === 0 ? (
          <div className="p-12 text-center text-xs text-slate-500">এখনো কোনো অডিট লগ নেই।</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">সময়</th>
                  <th className="px-4 py-3">ইভেন্ট</th>
                  <th className="px-4 py-3">বিবরণ</th>
                  <th className="px-4 py-3">কার্যকরী ব্যক্তি</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {logs.map((l) => (
                  <tr key={l.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                      <span className="inline-flex items-center gap-1">
                        <History className="w-3 h-3" />
                        {new Date(l.createdAt).toLocaleString('bn-BD')}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] font-semibold text-slate-800 whitespace-nowrap">
                      {l.eventType}
                    </td>
                    <td className="px-4 py-3 text-slate-700">{l.summary}</td>
                    <td className="px-4 py-3 text-[11px] text-slate-500">{l.actorEmail || l.actorUid}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
