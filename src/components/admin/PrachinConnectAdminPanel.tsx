import React, { useEffect, useState } from 'react';
import { Bell, Check, Eye, EyeOff, Lock, MessageCircle, Palette, Play, Plus, Save, Trash2, Upload } from 'lucide-react';
import { ringtoneEngine, type RingtoneDef } from '../../lib/ringtoneEngine';
import {
  CHAT_THEME_LIST,
  DEFAULT_CHAT_DISPLAY_NAME,
  DEFAULT_CHAT_THEME_ID,
  sanitizeChatLogoUrl,
} from '../../lib/chatThemes.ts';

interface ConnectAdminSettings {
  chatEnabled: boolean;
  testerEmails: string[];
  chatDisplayName: string;
  chatLogoUrl: string;
  chatThemeId: string;
  callingEnabled: boolean;
  videoCallingEnabled: boolean;
  multiDeviceEnabled: boolean;
  maxDevicesPerUser: number;
  allowCustomRingtonePlayback: boolean;
  allowQuranToneOptIn: boolean;
  maxAttachmentMb: number;
}

interface PrachinConnectAdminPanelProps {
  apiFetch: (path: string, init?: RequestInit) => Promise<Response>;
}

const DEFAULT_SETTINGS: ConnectAdminSettings = {
  chatEnabled: false,
  testerEmails: [],
  chatDisplayName: DEFAULT_CHAT_DISPLAY_NAME,
  chatLogoUrl: '',
  chatThemeId: DEFAULT_CHAT_THEME_ID,
  callingEnabled: true,
  videoCallingEnabled: true,
  multiDeviceEnabled: true,
  maxDevicesPerUser: 4,
  allowCustomRingtonePlayback: true,
  allowQuranToneOptIn: true,
  maxAttachmentMb: 15,
};

export const PrachinConnectAdminPanel: React.FC<PrachinConnectAdminPanelProps> = ({ apiFetch }) => {
  const [settings, setSettings] = useState<ConnectAdminSettings>(DEFAULT_SETTINGS);
  const [testerInput, setTesterInput] = useState('');
  const [ringtones, setRingtones] = useState<RingtoneDef[]>([]);
  const [onlineCount, setOnlineCount] = useState(0);
  const [msg, setMsg] = useState('');
  const [saving, setSaving] = useState(false);

  const [newName, setNewName] = useState('');
  const [newNameBn, setNewNameBn] = useState('');
  const [newCategory, setNewCategory] = useState<RingtoneDef['category']>('islamic');
  const [newTarget, setNewTarget] = useState<RingtoneDef['target']>('call');
  const [newAudioDataUrl, setNewAudioDataUrl] = useState('');
  const [newAudioMime, setNewAudioMime] = useState('');
  const [newAudioFileName, setNewAudioFileName] = useState('');

  const loadAll = async () => {
    try {
      const res = await apiFetch('/api/connect/admin/settings');
      if (!res.ok) return;
      const d = await res.json();
      if (d.settings) {
        const merged: ConnectAdminSettings = {
          ...DEFAULT_SETTINGS,
          ...d.settings,
          chatEnabled: Boolean(d.settings.chatEnabled),
          testerEmails: Array.isArray(d.settings.testerEmails) ? d.settings.testerEmails : [],
        };
        setSettings(merged);
        setTesterInput(merged.testerEmails.join('\n'));
      }
      if (Array.isArray(d.ringtones)) setRingtones(d.ringtones);
      setOnlineCount(Number(d.onlineCount || 0));
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const parseTesterEmails = (raw: string): string[] =>
    Array.from(
      new Set(
        raw
          .split(/[\n,;]+/)
          .map((e) => e.trim().toLowerCase())
          .filter((e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)),
      ),
    );

  const saveSettings = async () => {
    setSaving(true);
    setMsg('');
    const parsedTesters = parseTesterEmails(testerInput);
    const payload: ConnectAdminSettings = {
      ...settings,
      testerEmails: parsedTesters,
      chatDisplayName: settings.chatDisplayName.trim() || DEFAULT_CHAT_DISPLAY_NAME,
      chatLogoUrl: sanitizeChatLogoUrl(settings.chatLogoUrl),
    };
    try {
      const res = await apiFetch('/api/connect/admin/settings', {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      const d = await res.json().catch(() => ({}));
      if (res.ok) {
        if (d.settings) {
          const next = { ...DEFAULT_SETTINGS, ...d.settings };
          setSettings(next);
          setTesterInput(Array.isArray(next.testerEmails) ? next.testerEmails.join('\n') : '');
        }
        setMsg('চ্যাট দৃশ্যমানতা, ব্র্যান্ডিং, থিম ও নীতিমালা সংরক্ষিত হয়েছে।');
      } else {
        setMsg(d.error || 'সংরক্ষণ ব্যর্থ হয়েছে।');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleAudioPick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      setMsg('অডিও ফাইল সর্বোচ্চ ১০MB হতে পারবে।');
      return;
    }
    setNewAudioFileName(file.name);
    setNewAudioMime(file.type || 'audio/mpeg');
    const reader = new FileReader();
    reader.onload = () => setNewAudioDataUrl(String(reader.result || ''));
    reader.readAsDataURL(file);
  };

  const addRingtone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) {
      setMsg('রিংটোনের নাম লিখুন।');
      return;
    }
    setSaving(true);
    setMsg('');
    try {
      const res = await apiFetch('/api/connect/admin/ringtones', {
        method: 'POST',
        body: JSON.stringify({
          name: newName.trim(),
          nameBn: newNameBn.trim() || newName.trim(),
          category: newCategory,
          target: newTarget,
          published: true,
          audioDataUrl: newAudioDataUrl || undefined,
          mimeType: newAudioMime || undefined,
        }),
      });
      const d = await res.json();
      if (res.ok && Array.isArray(d.ringtones)) {
        setRingtones(d.ringtones);
        setNewName('');
        setNewNameBn('');
        setNewAudioDataUrl('');
        setNewAudioFileName('');
        setMsg('নতুন রিংটোন লাইব্রেরিতে যুক্ত ও প্রকাশিত হয়েছে।');
      } else {
        setMsg(d.error || 'রিংটোন যোগ করা যায়নি।');
      }
    } finally {
      setSaving(false);
    }
  };

  const togglePublish = async (rt: RingtoneDef) => {
    const res = await apiFetch(`/api/connect/admin/ringtones/${encodeURIComponent(rt.id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ published: !rt.published }),
    });
    const d = await res.json();
    if (res.ok && Array.isArray(d.ringtones)) {
      setRingtones(d.ringtones);
    }
  };

  const deleteRingtone = async (rt: RingtoneDef) => {
    const res = await apiFetch(`/api/connect/admin/ringtones/${encodeURIComponent(rt.id)}`, {
      method: 'DELETE',
    });
    const d = await res.json();
    if (res.ok && Array.isArray(d.ringtones)) {
      setRingtones(d.ringtones);
      setMsg('রিংটোন মুছে ফেলা হয়েছে।');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4">
        <div>
          <h3 className="flex items-center gap-2 text-base font-bold text-emerald-950">
            <Bell className="h-5 w-5 text-emerald-700" /> Prachin Connect – রিংটোন ও কল কন্ট্রোল
          </h3>
          <p className="text-xs text-emerald-800">
            বর্তমানে অনলাইন সেশন: <strong>{onlineCount}</strong> · রিংটোন সংখ্যা: <strong>{ringtones.length}</strong>
          </p>
        </div>
      </div>

      {msg && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800">
          {msg}
        </div>
      )}

      {/* Chat Visibility Gate (Default OFF / Private) */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Lock className="h-4 w-4 text-emerald-700" /> চ্যাট দৃশ্যমানতা (Hide / Private সুইচ)
            </h4>
            <p className="text-[11px] text-slate-500 mt-0.5">
              ডিফল্ট অবস্থায় বন্ধ (প্রাইভেট)। বন্ধ থাকলে সাধারণ ভিজিটর চ্যাট ট্যাব বা API ব্যবহার করতে পারবে না।
            </p>
          </div>
          <span
            className={`rounded-full px-3 py-1 text-[11px] font-bold ${
              settings.chatEnabled
                ? 'bg-emerald-100 text-emerald-800'
                : 'bg-amber-100 text-amber-900'
            }`}
          >
            {settings.chatEnabled ? 'চালু (পাবলিক)' : 'বন্ধ (প্রাইভেট — শুধু অ্যাডমিন ও টেস্টার)'}
          </span>
        </div>

        <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs font-semibold text-slate-800">
          <span>সকল গ্রাহকের জন্য চ্যাট চালু (Public Enable) করুন</span>
          <input
            type="checkbox"
            checked={settings.chatEnabled}
            onChange={(e) => setSettings({ ...settings, chatEnabled: e.target.checked })}
            className="h-5 w-5 accent-emerald-700"
          />
        </label>

        <div className="space-y-1.5">
          <label className="block text-xs font-semibold text-slate-700">
            অনুমোদিত টেস্টার ইমেইল তালিকা (চ্যাট বন্ধ থাকলেও তারা পরীক্ষা করতে পারবেন)
          </label>
          <textarea
            rows={2}
            value={testerInput}
            onChange={(e) => setTesterInput(e.target.value)}
            placeholder="প্রতি লাইনে বা কমা দিয়ে ইমেইল লিখুন (যেমন: tester1@example.com, tester2@example.com)"
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-emerald-600/30"
          />
          <p className="text-[11px] text-slate-500">
            বর্তমানে অনুমোদিত টেস্টার: <strong>{parseTesterEmails(testerInput).length}</strong> জন (সুপার অ্যাডমিন সবসময় অ্যাক্সেস পাবেন)।
          </p>
        </div>
      </div>

      {/* Chat Branding & 7 Selectable Themes */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-4">
        <h4 className="flex items-center gap-2 text-sm font-bold text-slate-900">
          <Palette className="h-4 w-4 text-emerald-700" /> চ্যাট ব্র্যান্ডিং ও ৭টি থিম (Night Mode সহ)
        </h4>
        <div className="grid gap-3 sm:grid-cols-2 text-xs">
          <div className="space-y-1">
            <label className="block font-semibold text-slate-700">চ্যাট হেডার নাম (Branding Name)</label>
            <input
              type="text"
              value={settings.chatDisplayName}
              onChange={(e) => setSettings({ ...settings, chatDisplayName: e.target.value })}
              placeholder={DEFAULT_CHAT_DISPLAY_NAME}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-600/30"
            />
          </div>
          <div className="space-y-1">
            <label className="block font-semibold text-slate-700">কাস্টম লোগো URL (ঐচ্ছিক)</label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={settings.chatLogoUrl}
                onChange={(e) => setSettings({ ...settings, chatLogoUrl: e.target.value })}
                placeholder="https://... অথবা /uploads/..."
                className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-600/30"
              />
              <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full border border-slate-200 bg-slate-100">
                {sanitizeChatLogoUrl(settings.chatLogoUrl) ? (
                  <img
                    src={sanitizeChatLogoUrl(settings.chatLogoUrl)}
                    alt="লোগো প্রিভিউ"
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <MessageCircle className="h-4 w-4 text-slate-500" />
                )}
              </div>
            </div>
          </div>
        </div>

        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          {CHAT_THEME_LIST.map((t) => {
            const active = settings.chatThemeId === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSettings({ ...settings, chatThemeId: t.id })}
                className={`flex items-center justify-between gap-2 rounded-xl border p-2.5 text-left transition-all ${
                  active
                    ? 'border-emerald-600 bg-emerald-50 ring-2 ring-emerald-500/30'
                    : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className="h-7 w-7 shrink-0 rounded-full border border-black/10 shadow-xs"
                    style={{ backgroundColor: t.swatchHex }}
                  />
                  <div className="min-w-0">
                    <p className="truncate text-xs font-bold text-slate-900">{t.nameBn}</p>
                    <p className="truncate text-[10px] text-slate-500">
                      {t.nameEn}
                      {t.isDark ? ' · ডার্ক' : ''}
                    </p>
                  </div>
                </div>
                {active && <Check className="h-4 w-4 shrink-0 text-emerald-700" />}
              </button>
            );
          })}
        </div>
      </div>

      {/* System Policies */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
        <h4 className="text-sm font-bold text-slate-900">কলিং ও মাল্টি-ডিভাইস নীতিমালা</h4>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 text-xs">
          <label className="flex items-center gap-2 rounded-xl border border-slate-200 p-2.5">
            <input type="checkbox" checked={settings.callingEnabled} onChange={(e) => setSettings({ ...settings, callingEnabled: e.target.checked })} className="h-4 w-4 accent-emerald-700" />
            অডিও কলিং সক্রিয়
          </label>
          <label className="flex items-center gap-2 rounded-xl border border-slate-200 p-2.5">
            <input type="checkbox" checked={settings.videoCallingEnabled} onChange={(e) => setSettings({ ...settings, videoCallingEnabled: e.target.checked })} className="h-4 w-4 accent-emerald-700" />
            ভিডিও কলিং সক্রিয়
          </label>
          <label className="flex items-center gap-2 rounded-xl border border-slate-200 p-2.5">
            <input type="checkbox" checked={settings.multiDeviceEnabled} onChange={(e) => setSettings({ ...settings, multiDeviceEnabled: e.target.checked })} className="h-4 w-4 accent-emerald-700" />
            মাল্টি-ডিভাইস অনুমোদিত
          </label>
          <label className="flex items-center gap-2 rounded-xl border border-slate-200 p-2.5">
            <input type="checkbox" checked={settings.allowCustomRingtonePlayback} onChange={(e) => setSettings({ ...settings, allowCustomRingtonePlayback: e.target.checked })} className="h-4 w-4 accent-emerald-700" />
            কাস্টম রিংটোন প্লেব্যাক
          </label>
          <label className="flex items-center gap-2 rounded-xl border border-slate-200 p-2.5">
            <input type="checkbox" checked={settings.allowQuranToneOptIn} onChange={(e) => setSettings({ ...settings, allowQuranToneOptIn: e.target.checked })} className="h-4 w-4 accent-emerald-700" />
            কুরআন টোন অপ্ট-ইন অনুমোদন
          </label>
          <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 p-2.5">
            <span>সর্বোচ্চ ডিভাইস/ইউজার</span>
            <input
              type="number"
              min={1}
              max={10}
              value={settings.maxDevicesPerUser}
              onChange={(e) => setSettings({ ...settings, maxDevicesPerUser: Number(e.target.value) || 4 })}
              className="w-16 rounded-lg border border-slate-300 px-2 py-1 text-center font-bold"
            />
          </div>
        </div>
        <button
          type="button"
          onClick={saveSettings}
          disabled={saving}
          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-60"
        >
          <Save className="h-3.5 w-3.5" /> সব সেটিংস সংরক্ষণ করুন
        </button>
      </div>

      {/* Add / Upload Ringtone */}
      <form onSubmit={addRingtone} className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
        <h4 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
          <Plus className="h-4 w-4 text-emerald-700" /> নতুন রিংটোন আপলোড / যোগ করুন
        </h4>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 text-xs">
          <input
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="ইংরেজি নাম (যেমন: Dawn Nasheed)"
            className="rounded-xl border border-slate-300 px-3 py-2"
          />
          <input
            value={newNameBn}
            onChange={(e) => setNewNameBn(e.target.value)}
            placeholder="বাংলা নাম (যেমন: ভোরের নাশিদ)"
            className="rounded-xl border border-slate-300 px-3 py-2"
          />
          <select
            value={newCategory}
            onChange={(e) => setNewCategory(e.target.value as RingtoneDef['category'])}
            className="rounded-xl border border-slate-300 px-3 py-2"
          >
            <option value="natural">প্রাকৃতিক (Natural)</option>
            <option value="islamic">ইসলামিক অডিও</option>
            <option value="nasheed">নাশিদ</option>
            <option value="gojol">গজল</option>
            <option value="quran">কুরআন (সম্মতি সাপেক্ষে)</option>
            <option value="notification">নোটিফিকেশন</option>
            <option value="custom">কাস্টম</option>
          </select>
          <select
            value={newTarget}
            onChange={(e) => setNewTarget(e.target.value as RingtoneDef['target'])}
            className="rounded-xl border border-slate-300 px-3 py-2"
          >
            <option value="call">কল রিংটোন</option>
            <option value="notification">মেসেজ সাউন্ড</option>
            <option value="both">উভয়</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-dashed border-emerald-400 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100">
            <Upload className="h-3.5 w-3.5" />
            {newAudioFileName || 'অডিও ফাইল আপলোড করুন (MP3/WAV/OGG)'}
            <input type="file" accept="audio/*" onChange={handleAudioPick} className="hidden" />
          </label>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-800"
          >
            <Plus className="h-3.5 w-3.5" /> প্রকাশ করুন
          </button>
        </div>
      </form>

      {/* Ringtone Library List */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2.5">
        <h4 className="text-sm font-bold text-slate-900">রিংটোন লাইব্রেরি</h4>
        <div className="space-y-2">
          {ringtones.map((rt) => (
            <div key={rt.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 px-3 py-2.5 text-xs">
              <div>
                <p className="font-bold text-slate-900">
                  {rt.nameBn} <span className="font-normal text-slate-500">({rt.name})</span>
                </p>
                <p className="text-[11px] text-slate-500">
                  ধরন: {rt.category} · টার্গেট: {rt.target}
                  {rt.requiresConsent ? ' · সম্মতি বাধ্যতামূলক' : ''}
                  {rt.audioUrl ? ' · আপলোডেড অডিও' : ' · বিল্ট-ইন'}
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => ringtoneEngine.previewRingtone(rt, true)}
                  className="rounded-lg bg-emerald-50 p-2 text-emerald-700 hover:bg-emerald-100"
                  title="প্রিভিউ"
                >
                  <Play className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => togglePublish(rt)}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 font-semibold ${
                    rt.published ? 'bg-sky-50 text-sky-700' : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {rt.published ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                  {rt.published ? 'প্রকাশিত' : 'লুকানো'}
                </button>
                <button
                  type="button"
                  onClick={() => deleteRingtone(rt)}
                  className="rounded-lg bg-rose-50 p-2 text-rose-600 hover:bg-rose-100"
                  title="মুছে ফেলুন"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
