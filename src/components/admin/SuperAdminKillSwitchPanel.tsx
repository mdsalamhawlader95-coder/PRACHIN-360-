import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Ambulance,
  BookOpen,
  Bot,
  Box,
  Briefcase,
  CloudUpload,
  Edit3,
  Eye,
  EyeOff,
  FlaskConical,
  HeartPulse,
  LayoutGrid,
  Pill,
  RefreshCw,
  Search,
  Sparkles,
  Stethoscope,
  Store,
  Video,
  Wallet,
  X,
} from 'lucide-react';
import { optionalAuthFetch } from '../../lib/firebase.ts';

export interface KillSwitchServiceItem {
  featureKey: string;
  label: string;
  labelBn: string;
  category: string;
  description: string;
  enabled: boolean;
  rawEnabled: boolean;
  maintenanceMode: boolean;
}

export interface ServiceControlState {
  masterKillSwitch: boolean;
  serviceMode: string;
  updatedBy?: string;
  updatedAt?: string;
}

interface Props {
  onToast: (message: string, type?: 'success' | 'error' | 'info') => void;
  onStatusChange?: (status: { masterActive: boolean; chatbotActive: boolean; totalCount: number }) => void;
  onOpenMedia?: () => void;
}

const GRADIENT_PALETTES = [
  'from-teal-500 to-emerald-600',
  'from-sky-500 to-blue-600',
  'from-[#8E1B31] to-rose-600',
  'from-indigo-500 to-violet-600',
  'from-red-500 to-rose-700',
  'from-amber-500 to-orange-600',
  'from-cyan-500 to-teal-600',
  'from-rose-500 to-red-600',
  'from-pink-500 to-rose-500',
  'from-emerald-500 to-green-600',
  'from-slate-600 to-[#020617]',
  'from-purple-500 to-indigo-600',
];

function getServiceIcon(key: string, category: string) {
  const k = `${key} ${category}`.toLowerCase();
  if (k.includes('ai') || k.includes('chat') || k.includes('bot')) return Bot;
  if (k.includes('doctor') || k.includes('consult')) return Stethoscope;
  if (k.includes('ambulance') || k.includes('emergency')) return Ambulance;
  if (k.includes('lab') || k.includes('test')) return FlaskConical;
  if (k.includes('video') || k.includes('tele')) return Video;
  if (k.includes('blood') || k.includes('nurse') || k.includes('health') || k.includes('lifestyle')) return HeartPulse;
  if (k.includes('book') || k.includes('library')) return BookOpen;
  if (k.includes('wallet') || k.includes('referral') || k.includes('finance') || k.includes('payout')) return Wallet;
  if (k.includes('supplement') || k.includes('store') || k.includes('pharma') || k.includes('medicine')) return Pill;
  if (k.includes('entrepreneur') || k.includes('dealer') || k.includes('business')) return Briefcase;
  if (k.includes('order') || k.includes('courier') || k.includes('track')) return Box;
  if (k.includes('vendor') || k.includes('shop') || k.includes('market') || k.includes('commerce')) return Store;
  if (k.includes('landing') || k.includes('marketing') || k.includes('banner')) return Sparkles;
  return LayoutGrid;
}

export function SuperAdminKillSwitchPanel({ onToast, onStatusChange, onOpenMedia }: Props) {
  const [loading, setLoading] = useState(true);
  const [savingKill, setSavingKill] = useState(false);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [masterKillSwitch, setMasterKillSwitch] = useState(false);
  const [customServicesCount, setCustomServicesCount] = useState(0);
  const [services, setServices] = useState<KillSwitchServiceItem[]>([]);
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<KillSwitchServiceItem | null>(null);
  const [editLabelBn, setEditLabelBn] = useState('');
  const [editLabel, setEditLabel] = useState('');
  const [editDesc, setEditDesc] = useState('');

  const loadControl = useCallback(async () => {
    setLoading(true);
    try {
      const res = await optionalAuthFetch('/api/prachin360/services/control');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'সার্ভিস কন্ট্রোল ডাটা লোড করা যায়নি।');
      const killActive = Boolean(data.control?.masterKillSwitch);
      const list: KillSwitchServiceItem[] = Array.isArray(data.features) ? data.features : [];
      setMasterKillSwitch(killActive);
      setServices(list);
      setCustomServicesCount(Number(data.customServicesCount || 0));
      const aiItem = list.find((item) => item.featureKey === 'ai_assistant');
      onStatusChange?.({
        masterActive: !killActive,
        chatbotActive: aiItem ? aiItem.rawEnabled : true,
        totalCount: list.length + Number(data.customServicesCount || 0),
      });
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'সার্ভিস কন্ট্রোল লোডে সমস্যা হয়েছে।', 'error');
    } finally {
      setLoading(false);
    }
  }, [onStatusChange, onToast]);

  useEffect(() => {
    void loadControl();
  }, [loadControl]);

  const masterActive = !masterKillSwitch;
  const chatbotItem = services.find((item) => item.featureKey === 'ai_assistant');
  const chatbotActive = chatbotItem ? chatbotItem.rawEnabled : true;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return services;
    return services.filter(
      (s) =>
        s.labelBn.toLowerCase().includes(q) ||
        s.label.toLowerCase().includes(q) ||
        s.featureKey.toLowerCase().includes(q) ||
        s.category.toLowerCase().includes(q),
    );
  }, [query, services]);

  const handleMasterToggle = async (turnSystemOn: boolean) => {
    setSavingKill(true);
    const killActive = !turnSystemOn;
    try {
      const res = await optionalAuthFetch('/api/prachin360/services/kill-switch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ active: killActive }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Master Kill Switch আপডেট করা যায়নি।');
      setMasterKillSwitch(killActive);
      setServices((prev) =>
        prev.map((s) => ({
          ...s,
          enabled: killActive ? false : s.rawEnabled,
        })),
      );
      onStatusChange?.({
        masterActive: !killActive,
        chatbotActive,
        totalCount: services.length + customServicesCount,
      });
      onToast(
        turnSystemOn
          ? 'সিস্টেম পুনরায় স্বাভাবিক অবস্থায় চালু হয়েছে।'
          : 'মাস্টার কিল সুইচ চালু হয়েছে! কাস্টমার সার্ভিসগুলো সাময়িকভাবে হাইড করা হয়েছে।',
        turnSystemOn ? 'success' : 'error',
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'কিল সুইচ পরিবর্তনে ত্রুটি।', 'error');
    } finally {
      setSavingKill(false);
    }
  };

  const handleToggleService = async (item: KillSwitchServiceItem, nextEnabled: boolean) => {
    setSavingKey(item.featureKey);
    try {
      const res = await optionalAuthFetch(`/api/prachin360/services/${encodeURIComponent(item.featureKey)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: nextEnabled }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'সার্ভিস আপডেট করা যায়নি।');
      setServices((prev) =>
        prev.map((s) =>
          s.featureKey === item.featureKey
            ? {
                ...s,
                rawEnabled: nextEnabled,
                enabled: masterKillSwitch ? false : nextEnabled,
              }
            : s,
        ),
      );
      if (item.featureKey === 'ai_assistant') {
        onStatusChange?.({
          masterActive,
          chatbotActive: nextEnabled,
          totalCount: services.length + customServicesCount,
        });
      }
      onToast(
        `${item.labelBn || item.label} ${nextEnabled ? 'চালু ও দৃশ্যমান' : 'বন্ধ/লুকানো'} করা হয়েছে।`,
        nextEnabled ? 'success' : 'info',
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'আইকন আপডেট ব্যর্থ হয়েছে।', 'error');
    } finally {
      setSavingKey(null);
    }
  };

  const openEditModal = (item: KillSwitchServiceItem) => {
    setEditing(item);
    setEditLabelBn(item.labelBn || '');
    setEditLabel(item.label || '');
    setEditDesc(item.description || '');
  };

  const saveEdit = async () => {
    if (!editing) return;
    setSavingKey(editing.featureKey);
    try {
      const res = await optionalAuthFetch(`/api/prachin360/services/${encodeURIComponent(editing.featureKey)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          labelBn: editLabelBn.trim(),
          label: editLabel.trim(),
          description: editDesc.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'নাম আপডেট করা যায়নি।');
      setServices((prev) =>
        prev.map((s) =>
          s.featureKey === editing.featureKey
            ? {
                ...s,
                labelBn: editLabelBn.trim() || s.labelBn,
                label: editLabel.trim() || s.label,
                description: editDesc.trim(),
              }
            : s,
        ),
      );
      onToast('সার্ভিস আইকনের নাম ও তথ্য সফলভাবে সংরক্ষণ হয়েছে।', 'success');
      setEditing(null);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'সংরক্ষণ ব্যর্থ হয়েছে।', 'error');
    } finally {
      setSavingKey(null);
    }
  };

  const totalCountLabel = customServicesCount > 0 ? `${services.length + customServicesCount}+` : `${services.length}`;

  return (
    <div className="space-y-6 p360-admin-fade">
      {/* Master Control Header Card */}
      <div className="bg-white rounded-2xl p-5 sm:p-6 shadow-sm border border-slate-200/80">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 mb-1.5">
              <span className="px-2.5 py-0.5 text-[11px] font-bold rounded-full bg-rose-100 text-[#8E1B31]">
                ক্রিটিক্যাল কন্ট্রোল
              </span>
              <span
                className={`px-2.5 py-0.5 text-[11px] font-bold rounded-full ${
                  masterActive ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-600 text-white'
                }`}
              >
                {masterActive ? 'Active Mode (স্বাভাবিক)' : 'Kill Switch Engaged'}
              </span>
            </div>
            <h2 className="text-xl font-bold text-slate-900">
              মাস্টার কিল সুইচ ও ডাইনামিক ৩ডি আইকন কন্ট্রোল
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 mt-1">
              এটি বন্ধ করলে কাস্টমার ডোমেইনের সকল সার্ভিস মডিউল তাৎক্ষণিকভাবে পজ/হাইড হবে এবং{' '}
              <strong className="text-slate-700">শুধুমাত্র অটো চ্যাটবট</strong> আলাদাভাবে পরিচালনা করা যাবে।
            </p>
          </div>

          {/* Big Interactive Master Kill Switch Toggle */}
          <div className="flex items-center justify-between sm:justify-end gap-4 bg-slate-50 border border-slate-200 rounded-2xl p-4 shrink-0">
            <div className="text-left sm:text-right">
              <p className="text-xs font-bold text-slate-800">
                {masterActive ? 'সিস্টেম চালু আছে' : 'সিস্টেম পজ করা হয়েছে'}
              </p>
              <p className="text-[11px] text-slate-500">
                {masterActive ? `${totalCountLabel} সার্ভিস/আইকন দৃশ্যমান` : 'শুধুমাত্র অটো চ্যাটবট পৃথকভাবে নিয়ন্ত্রিত'}
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={masterActive}
              disabled={savingKill || loading}
              onClick={() => void handleMasterToggle(!masterActive)}
              className={`relative w-16 h-9 rounded-full transition-colors shadow-inner shrink-0 disabled:opacity-60 ${
                masterActive ? 'bg-emerald-500' : 'bg-rose-600'
              }`}
              title={masterActive ? 'কিল সুইচ চালু করে সিস্টেম বন্ধ করুন' : 'সিস্টেম পুনরায় চালু করুন'}
            >
              <span
                className={`absolute top-1 left-1 w-7 h-7 rounded-full bg-white shadow-md transition-transform ${
                  masterActive ? 'translate-x-7' : 'translate-x-0'
                }`}
              />
            </button>
          </div>
        </div>

        {/* Separate Auto Chatbot Rental Toggle */}
        <div className="mt-5 pt-5 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-sky-50/70 p-4 rounded-xl border border-sky-100">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-sky-500 text-white flex items-center justify-center shadow-sm shrink-0">
              <Bot className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h4 className="font-bold text-slate-900 text-sm">
                অটো চ্যাটবট (Auto Chatbot) — রেন্টাল কন্ট্রোল
              </h4>
              <p className="text-xs text-slate-600">
                মাস্টার কিল সুইচ বন্ধ থাকলেও রেন্টাল ক্লায়েন্টদের জন্য এই চ্যাটবট আলাদাভাবে চালু/বন্ধ রাখা যাবে।
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <span
              className={`text-xs font-bold px-2.5 py-1 rounded-full ${
                chatbotActive ? 'text-emerald-700 bg-emerald-100' : 'text-rose-700 bg-rose-100'
              }`}
            >
              {chatbotActive ? 'চালু আছে (ON)' : 'বন্ধ আছে (OFF)'}
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={chatbotActive}
              disabled={savingKey === 'ai_assistant' || loading}
              onClick={() =>
                void handleToggleService(
                  chatbotItem || {
                    featureKey: 'ai_assistant',
                    label: 'AI Assistant',
                    labelBn: 'অটো চ্যাটবট',
                    category: 'ai',
                    description: '',
                    enabled: chatbotActive,
                    rawEnabled: chatbotActive,
                    maintenanceMode: false,
                  },
                  !chatbotActive,
                )
              }
              className={`relative w-12 h-7 rounded-full transition-colors shrink-0 disabled:opacity-60 ${
                chatbotActive ? 'bg-sky-600' : 'bg-slate-300'
              }`}
            >
              <span
                className={`absolute top-0.5 left-0.5 w-6 h-6 rounded-full bg-white shadow transition-transform ${
                  chatbotActive ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>
        </div>
      </div>

      {/* Kill Switch Engaged Alert Banner */}
      {!masterActive && (
        <div className="bg-rose-600 text-white rounded-2xl p-4 shadow-md flex items-start sm:items-center gap-3 p360-admin-fade">
          <AlertTriangle className="w-6 h-6 shrink-0 mt-0.5 sm:mt-0" />
          <div>
            <p className="font-bold text-sm">কিল সুইচ এনগেজড (Kill Switch Engaged)!</p>
            <p className="text-xs text-rose-100">
              কাস্টমার অ্যাপের মূল মডিউল ও সার্ভিসগুলো বর্তমানে হাইড/পজ করা হয়েছে। অটো চ্যাটবট উপরের সুইচ থেকে স্বাধীনভাবে নিয়ন্ত্রণ করা যাবে।
            </p>
          </div>
        </div>
      )}

      {/* 3D Service Icon Preview Grid */}
      <div className="bg-white rounded-2xl p-5 sm:p-6 shadow-sm border border-slate-200/80">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 mb-5">
          <div>
            <h3 className="font-bold text-slate-900">
              লাইভ ৩ডি সার্ভিস আইকন ম্যানেজার ({services.length} টি ফিচার ফ্ল্যাগ, {customServicesCount} টি কাস্টম সার্ভিস)
            </h3>
            <p className="text-xs text-slate-500">
              যেকোনো আইকনের নাম পরিবর্তন, ভিজিবিলিটি টগল বা মিডিয়া লাইব্রেরি থেকে আইকন পরিচালনা করুন।
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="আইকন খুঁজুন..."
                className="pl-8 pr-3 py-2 text-xs bg-slate-100 border border-slate-200 rounded-xl w-44 focus:outline-none focus:ring-2 focus:ring-[#8E1B31]/30 focus:bg-white"
              />
            </div>
            <button
              type="button"
              onClick={() => void loadControl()}
              className="p-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 transition"
              title="রিফ্রেশ করুন"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            {onOpenMedia && (
              <button
                type="button"
                onClick={onOpenMedia}
                className="px-3.5 py-2 rounded-xl bg-[#020617] text-white text-xs font-bold hover:bg-slate-800 transition flex items-center gap-2"
              >
                <CloudUpload className="w-3.5 h-3.5" /> মিডিয়া ও আইকন আপলোড
              </button>
            )}
          </div>
        </div>

        {loading ? (
          <div className="py-12 text-center text-xs text-slate-500">লাইভ সার্ভিস আইকন লোড হচ্ছে...</div>
        ) : filtered.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-2xl">
            কোনো সার্ভিস পাওয়া যায়নি।
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6 gap-4">
            {filtered.map((item, idx) => {
              const isChatbot = item.featureKey === 'ai_assistant';
              const isRunning = isChatbot ? item.rawEnabled : masterActive && item.rawEnabled;
              const Icon = getServiceIcon(item.featureKey, item.category);
              const gradient = GRADIENT_PALETTES[idx % GRADIENT_PALETTES.length];
              const busy = savingKey === item.featureKey;

              return (
                <div
                  key={item.featureKey}
                  className={`p360-icon-3d relative rounded-2xl p-4 bg-white border flex flex-col items-center text-center min-w-0 ${
                    isRunning ? 'border-slate-200' : 'border-rose-200 opacity-55 grayscale'
                  }`}
                >
                  {isChatbot && (
                    <span className="absolute top-2 right-2 text-[9px] font-bold bg-sky-100 text-sky-700 px-1.5 py-0.5 rounded-full">
                      রেন্টাল
                    </span>
                  )}
                  <div
                    className={`w-12 h-12 rounded-2xl bg-gradient-to-br ${gradient} text-white flex items-center justify-center shadow-md mb-2.5 shrink-0`}
                  >
                    <Icon className="w-5 h-5" />
                  </div>
                  <p className="text-xs font-bold text-slate-800 line-clamp-2 min-h-[2rem] flex items-center">
                    {item.labelBn || item.label}
                  </p>
                  <p className="text-[10px] text-slate-400 font-mono truncate max-w-full mt-0.5">
                    {item.featureKey}
                  </p>
                  <div className="mt-2.5 flex items-center gap-1.5">
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                        isRunning ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'
                      }`}
                    >
                      {isRunning ? 'চলমান' : 'বন্ধ/হাইড'}
                    </span>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleToggleService(item, !item.rawEnabled)}
                      className="p-1 rounded-md text-slate-400 hover:text-[#8E1B31] hover:bg-rose-50 transition disabled:opacity-50"
                      title={item.rawEnabled ? 'লুকান' : 'দেখান'}
                    >
                      {item.rawEnabled ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditModal(item)}
                      className="p-1 rounded-md text-slate-400 hover:text-slate-900 hover:bg-slate-100 transition"
                      title="নাম সম্পাদনা করুন"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Rename Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-5 space-y-4 p360-admin-fade">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h4 className="font-bold text-slate-900 text-sm">সার্ভিস আইকন সম্পাদনা</h4>
                <p className="text-[11px] text-slate-400 font-mono">{editing.featureKey}</p>
              </div>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="font-semibold text-slate-700 block mb-1">বাংলা নাম</label>
                <input
                  value={editLabelBn}
                  onChange={(e) => setEditLabelBn(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#8E1B31]/30"
                />
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">English Label</label>
                <input
                  value={editLabel}
                  onChange={(e) => setEditLabel(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#8E1B31]/30"
                />
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">বিবরণ</label>
                <textarea
                  rows={2}
                  value={editDesc}
                  onChange={(e) => setEditDesc(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#8E1B31]/30"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                বাতিল
              </button>
              <button
                type="button"
                disabled={savingKey === editing.featureKey}
                onClick={() => void saveEdit()}
                className="px-4 py-2 rounded-xl bg-[#8E1B31] hover:bg-[#721527] text-white text-xs font-bold disabled:opacity-60"
              >
                {savingKey === editing.featureKey ? 'সংরক্ষণ হচ্ছে...' : 'সংরক্ষণ করুন'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
