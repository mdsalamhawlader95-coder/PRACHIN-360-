import React, { useCallback, useEffect, useState } from 'react';
import { Database, Download, History, RefreshCw, RotateCcw, Save, Trash2 } from 'lucide-react';
import { optionalAuthFetch } from '../../lib/firebase.ts';
import type { AuditLogDTO, RecycleBinItemDTO } from './masterCatalogTypes.ts';

interface Props {
  mode: 'recycle_bin' | 'audit_logs';
  onToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
  onChanged?: () => void;
}

interface UnifiedBinItem {
  source: 'master_catalog' | 'platform';
  entity: string;
  id: number;
  recycleBinId?: number;
  title: string;
  subtitle: string;
  deletedAt: string;
  expiresAt?: string;
  deletedBy: string;
}

interface StorageControlsState {
  storageRetentionDays: number;
  autoPurgeExpiredBin: boolean;
  lastBackupExportAt: string | null;
}

interface StorageCountsState {
  users: number;
  products: number;
  orders: number;
  vendors: number;
  financialLedgers: number;
  landingPages: number;
  activeRecycleBin: number;
  expiredRecycleBin: number;
}

const ENTITY_LABEL: Record<string, string> = {
  category: 'ক্যাটাগরি',
  subcategory: 'সাবক্যাটাগরি',
  service: 'সার্ভিস',
  application: 'আবেদন',
  product: 'পণ্য',
  account: 'অ্যাকাউন্ট',
};

export function RecycleBinAuditPanel({ mode, onToast, onChanged }: Props) {
  const [items, setItems] = useState<UnifiedBinItem[]>([]);
  const [logs, setLogs] = useState<AuditLogDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState('');

  const [storage, setStorage] = useState<StorageControlsState>({
    storageRetentionDays: 30,
    autoPurgeExpiredBin: false,
    lastBackupExportAt: null,
  });
  const [counts, setCounts] = useState<StorageCountsState | null>(null);
  const [savingStorage, setSavingStorage] = useState(false);
  const [purgingExpired, setPurgingExpired] = useState(false);
  const [exporting, setExporting] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      if (mode === 'recycle_bin') {
        const [mcRes, pfRes, stRes] = await Promise.all([
          optionalAuthFetch('/api/master-catalog/admin/recycle-bin'),
          optionalAuthFetch('/api/platform/super-admin/recycle-bin'),
          optionalAuthFetch('/api/platform/admin/storage-controls'),
        ]);
        const mcData = await mcRes.json();
        if (!mcRes.ok) throw new Error(mcData.error || 'রিসাইকেল বিন লোড ব্যর্থ।');

        const mcItems: UnifiedBinItem[] = (Array.isArray(mcData.items) ? mcData.items : []).map(
          (i: RecycleBinItemDTO) => ({
            source: 'master_catalog',
            entity: i.entity,
            id: i.id,
            title: i.title,
            subtitle: i.subtitle,
            deletedAt: i.deletedAt,
            deletedBy: i.deletedBy,
          }),
        );

        let pfItems: UnifiedBinItem[] = [];
        if (pfRes.ok) {
          const pfData = await pfRes.json();
          pfItems = (Array.isArray(pfData.items) ? pfData.items : []).map(
            (i: {
              recycleBinId: number;
              entity: string;
              id: number;
              title: string;
              subtitle: string;
              deletedAt: string;
              expiresAt?: string;
              deletedBy: string;
            }) => ({
              source: 'platform',
              entity: i.entity,
              id: i.id,
              recycleBinId: i.recycleBinId,
              title: i.title,
              subtitle: i.subtitle,
              deletedAt: i.deletedAt,
              expiresAt: i.expiresAt,
              deletedBy: i.deletedBy,
            }),
          );
        }

        const merged = [...pfItems, ...mcItems].sort(
          (a, b) => new Date(b.deletedAt).getTime() - new Date(a.deletedAt).getTime(),
        );
        setItems(merged);

        if (stRes.ok) {
          const stData = await stRes.json();
          if (stData.controls) setStorage(stData.controls);
          if (stData.counts) setCounts(stData.counts);
        }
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

  const restoreItem = async (item: UnifiedBinItem) => {
    const key = `${item.source}-${item.entity}-${item.recycleBinId ?? item.id}`;
    setBusyKey(key);
    try {
      const res =
        item.source === 'platform' && item.recycleBinId
          ? await optionalAuthFetch(`/api/platform/super-admin/recycle-bin/${item.recycleBinId}/restore`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({}),
            })
          : await optionalAuthFetch('/api/master-catalog/admin/recycle-bin/restore', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ entity: item.entity, id: item.id }),
            });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || data.message || 'পুনরুদ্ধার ব্যর্থ।');
      onToast(`"${item.title}" পুনরুদ্ধার করা হয়েছে।`, 'success');
      await loadData();
      onChanged?.();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'পুনরুদ্ধার ব্যর্থ।', 'error');
    } finally {
      setBusyKey('');
    }
  };

  const purgeItem = async (item: UnifiedBinItem) => {
    if (
      !window.confirm(
        `"${item.title}" স্থায়ীভাবে মুছে ফেলবেন? এটি আর কখনো পুনরুদ্ধার করা যাবে না।`,
      )
    ) {
      return;
    }
    const key = `${item.source}-${item.entity}-${item.recycleBinId ?? item.id}`;
    setBusyKey(key);
    try {
      const res =
        item.source === 'platform' && item.recycleBinId
          ? await optionalAuthFetch(`/api/platform/super-admin/recycle-bin/${item.recycleBinId}/permanent`, {
              method: 'DELETE',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ confirm_text: 'DELETE' }),
            })
          : await optionalAuthFetch('/api/master-catalog/admin/recycle-bin/purge', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ entity: item.entity, id: item.id }),
            });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || data.message || 'স্থায়ী মোছা ব্যর্থ।');
      onToast(`"${item.title}" স্থায়ীভাবে মুছে ফেলা হয়েছে।`, 'info');
      await loadData();
      onChanged?.();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'মোছা ব্যর্থ।', 'error');
    } finally {
      setBusyKey('');
    }
  };

  const saveStorageControls = async () => {
    setSavingStorage(true);
    try {
      const res = await optionalAuthFetch('/api/platform/admin/storage-controls', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          storageRetentionDays: storage.storageRetentionDays,
          autoPurgeExpiredBin: storage.autoPurgeExpiredBin,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'স্টোরেজ সেটিংস সংরক্ষণ ব্যর্থ।');
      if (data.controls) setStorage(data.controls);
      onToast('ডেটা-স্টোরেজ সেটিংস সংরক্ষিত হয়েছে।', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'সংরক্ষণ ব্যর্থ।', 'error');
    } finally {
      setSavingStorage(false);
    }
  };

  const runPurgeExpired = async () => {
    if (!window.confirm('মেয়াদোত্তীর্ণ সব রিসাইকেল বিন আইটেম স্থায়ীভাবে পরিষ্কার করবেন?')) return;
    setPurgingExpired(true);
    try {
      const res = await optionalAuthFetch('/api/platform/admin/storage-controls/purge-expired', {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'পরিষ্কার করা যায়নি।');
      onToast(`${data.purgedCount ?? 0}টি মেয়াদোত্তীর্ণ আইটেম পরিষ্কার করা হয়েছে।`, 'info');
      await loadData();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'পরিষ্কার করা যায়নি।', 'error');
    } finally {
      setPurgingExpired(false);
    }
  };

  const downloadBackup = async () => {
    setExporting(true);
    try {
      const res = await optionalAuthFetch('/api/platform/admin/storage-controls/export');
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.error || 'ব্যাকআপ এক্সপোর্ট ব্যর্থ।');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `prachin360-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      onToast('ব্যাকআপ JSON ডাউনলোড হয়েছে (কোনো সিক্রেট কী ছাড়া)।', 'success');
      await loadData();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'ব্যাকআপ ব্যর্থ।', 'error');
    } finally {
      setExporting(false);
    }
  };

  const daysLeft = (item: UnifiedBinItem) => {
    const expiryMs = item.expiresAt
      ? new Date(item.expiresAt).getTime()
      : new Date(item.deletedAt).getTime() + storage.storageRetentionDays * 86400000;
    return Math.max(0, Math.ceil((expiryMs - Date.now()) / 86400000));
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            {mode === 'recycle_bin' ? 'রিসাইকেল বিন ও ডেটা-স্টোরেজ কন্ট্রোল' : 'অডিট লগ'}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {mode === 'recycle_bin'
              ? 'মুছে ফেলা পণ্য, অ্যাকাউন্ট, ক্যাটাগরি, সার্ভিস ও আবেদন সংরক্ষিত মেয়াদের মধ্যে পুনরুদ্ধার করা যাবে।'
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

      {mode === 'recycle_bin' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Database className="w-4 h-4 text-emerald-700" />
              <span>PostgreSQL ডেটা-স্টোরেজ ও ব্যাকআপ কন্ট্রোল</span>
            </div>
            {storage.lastBackupExportAt && (
              <span className="text-[11px] text-slate-500 font-mono">
                সর্বশেষ ব্যাকআপ: {new Date(storage.lastBackupExportAt).toLocaleString('bn-BD')}
              </span>
            )}
          </div>

          {counts && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              {[
                { label: 'ইউজার অ্যাকাউন্ট', val: counts.users },
                { label: 'পণ্য', val: counts.products },
                { label: 'অর্ডার', val: counts.orders },
                { label: 'ভেন্ডর', val: counts.vendors },
                { label: 'লেজার এন্ট্রি', val: counts.financialLedgers },
                { label: 'ল্যান্ডিং পেজ', val: counts.landingPages },
                { label: 'সক্রিয় রিসাইকেল বিন', val: counts.activeRecycleBin },
                { label: 'মেয়াদোত্তীর্ণ বিন', val: counts.expiredRecycleBin },
              ].map((stat) => (
                <div key={stat.label} className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2.5">
                  <div className="text-[11px] text-slate-500">{stat.label}</div>
                  <div className="text-base font-bold font-mono text-slate-900 mt-0.5">{stat.val}</div>
                </div>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-end gap-3 pt-2 border-t border-slate-100 text-xs">
            <label className="space-y-1">
              <span className="block text-[11px] font-semibold text-slate-600">রিসাইকেল বিন মেয়াদ (৭–৩৬৫ দিন)</span>
              <input
                type="number"
                min={7}
                max={365}
                value={storage.storageRetentionDays}
                onChange={(e) =>
                  setStorage((s) => ({ ...s, storageRetentionDays: Number(e.target.value) || 30 }))
                }
                className="w-28 rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-slate-900"
              />
            </label>

            <label className="flex items-center gap-2 pb-1.5 cursor-pointer text-slate-700 font-medium">
              <input
                type="checkbox"
                checked={storage.autoPurgeExpiredBin}
                onChange={(e) =>
                  setStorage((s) => ({ ...s, autoPurgeExpiredBin: e.target.checked }))
                }
                className="rounded border-slate-300"
              />
              <span>মেয়াদোত্তীর্ণ অটো-ক্লিনআপ সক্রিয়</span>
            </label>

            <div className="flex flex-wrap gap-2 ml-auto">
              <button
                type="button"
                disabled={savingStorage}
                onClick={() => void saveStorageControls()}
                className="px-3 py-2 rounded-lg bg-emerald-700 text-white font-semibold hover:bg-emerald-800 flex items-center gap-1.5 disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" /> সেটিংস সংরক্ষণ
              </button>
              <button
                type="button"
                disabled={purgingExpired || (counts?.expiredRecycleBin ?? 0) === 0}
                onClick={() => void runPurgeExpired()}
                className="px-3 py-2 rounded-lg bg-amber-50 text-amber-800 border border-amber-200 font-semibold hover:bg-amber-100 flex items-center gap-1.5 disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" /> মেয়াদোত্তীর্ণ পরিষ্কার
              </button>
              <button
                type="button"
                disabled={exporting}
                onClick={() => void downloadBackup()}
                className="px-3 py-2 rounded-lg bg-slate-900 text-white font-semibold hover:bg-slate-800 flex items-center gap-1.5 disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5" /> ব্যাকআপ JSON
              </button>
            </div>
          </div>
        </div>
      )}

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
                    const key = `${item.source}-${item.entity}-${item.recycleBinId ?? item.id}`;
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
                          {daysLeft(item)} দিন বাকি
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
