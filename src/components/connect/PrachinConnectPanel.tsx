import React, { useEffect, useState } from 'react';
import {
  BadgeCheck,
  Bell,
  Flashlight,
  MessageCircle,
  Moon,
  Phone,
  Play,
  QrCode,
  Search,
  Shield,
  Smartphone,
  Trash2,
  UserPlus,
  Users,
  Video,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { ringtoneEngine, type RingtoneDef } from '../../lib/ringtoneEngine';

export interface ConnectPublicProfile {
  uid: string;
  displayName: string;
  companyUserId: string;
  digitalCommNumber: string;
  qrToken: string;
  username: string;
  bio?: string;
  avatarUrl: string;
  avatarColor: string;
  verified: boolean;
  hierarchyTier?: string;
  mobilePublic?: boolean;
  publicMobile?: string | null;
  online: boolean;
  lastSeen: string | null;
}

export interface ConnectPrefs {
  username: string;
  bio: string;
  mobilePublic: boolean;
  mobileNumber: string;
  showOnline: boolean;
  showLastSeen: boolean;
  callRingtoneId: string;
  messageSoundId: string;
  vibrateOnCall: boolean;
  vibrateOnMessage: boolean;
  flashAlertEnabled: boolean;
  nightModeEnabled: boolean;
  nightCallRingtoneId: string;
  nightMessageSoundId: string;
  nightVibrateOnly: boolean;
  wakeScreenOnCall: boolean;
  proximityDimEnabled: boolean;
  quranRecitationConsent: boolean;
  silentMode: boolean;
  avatarUrl: string;
}

export interface ConnectDevice {
  deviceId: string;
  label: string;
  platform: string;
  lastActiveAt: string;
}

interface PrachinConnectPanelProps {
  open: boolean;
  initialTab?: 'search' | 'contacts' | 'settings';
  onClose: () => void;
  apiFetch: (path: string, init?: RequestInit) => Promise<Response>;
  ringtones: RingtoneDef[];
  prefs: ConnectPrefs;
  onPrefsChange: (next: ConnectPrefs) => void;
  onlineUids: Set<string>;
  myIdentity: {
    displayName: string;
    companyUserId?: string;
    digitalCommNumber?: string;
    qrToken?: string;
  };
  onStartDirectChat: (profile: ConnectPublicProfile) => void;
  onStartCall: (profile: ConnectPublicProfile, callType: 'audio' | 'video') => void;
}

function formatLastSeen(iso: string | null): string {
  if (!iso) return 'অজানা';
  const diffMin = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (diffMin < 1) return 'এইমাত্র সক্রিয়';
  if (diffMin < 60) return `${diffMin} মিনিট আগে`;
  const h = Math.floor(diffMin / 60);
  if (h < 24) return `${h} ঘণ্টা আগে`;
  return new Date(iso).toLocaleDateString('bn-BD');
}

export const PrachinConnectPanel: React.FC<PrachinConnectPanelProps> = ({
  open,
  initialTab = 'search',
  onClose,
  apiFetch,
  ringtones,
  prefs,
  onPrefsChange,
  onlineUids,
  myIdentity,
  onStartDirectChat,
  onStartCall,
}) => {
  const [tab, setTab] = useState<'search' | 'contacts' | 'settings'>(initialTab);
  const [searchQ, setSearchQ] = useState('');
  const [results, setResults] = useState<ConnectPublicProfile[]>([]);
  const [searching, setSearching] = useState(false);
  const [contacts, setContacts] = useState<ConnectPublicProfile[]>([]);
  const [devices, setDevices] = useState<ConnectDevice[]>([]);
  const [selectedProfile, setSelectedProfile] = useState<ConnectPublicProfile | null>(null);
  const [draftPrefs, setDraftPrefs] = useState<ConnectPrefs>(prefs);
  const [statusMsg, setStatusMsg] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab, open]);

  useEffect(() => {
    setDraftPrefs(prefs);
  }, [prefs]);

  useEffect(() => {
    if (!open) return;
    if (tab === 'contacts') {
      apiFetch('/api/connect/contacts')
        .then((r) => r.json())
        .then((d) => setContacts(Array.isArray(d.contacts) ? d.contacts : []))
        .catch(() => {});
    } else if (tab === 'settings') {
      apiFetch('/api/connect/me')
        .then((r) => r.json())
        .then((d) => {
          if (Array.isArray(d.devices)) setDevices(d.devices);
        })
        .catch(() => {});
    }
  }, [open, tab]);

  if (!open) return null;

  const runSearch = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const q = searchQ.trim();
    if (q.length < 2) {
      setStatusMsg('কমপক্ষে ২টি অক্ষর বা Prachin ID লিখুন।');
      return;
    }
    setSearching(true);
    setStatusMsg('');
    try {
      const res = await apiFetch(`/api/connect/search?q=${encodeURIComponent(q)}`);
      const data = await res.json();
      setResults(Array.isArray(data.results) ? data.results : []);
      if (!data.results || data.results.length === 0) {
        setStatusMsg('কোনো সদস্য পাওয়া যায়নি।');
      }
    } catch {
      setStatusMsg('সার্চ করা যায়নি।');
    } finally {
      setSearching(false);
    }
  };

  const addContact = async (targetUid: string) => {
    try {
      const res = await apiFetch('/api/connect/contacts', {
        method: 'POST',
        body: JSON.stringify({ targetUid }),
      });
      if (res.ok) {
        setStatusMsg('কন্টাক্টে সফলভাবে যোগ করা হয়েছে।');
        const listRes = await apiFetch('/api/connect/contacts');
        const d = await listRes.json();
        setContacts(Array.isArray(d.contacts) ? d.contacts : []);
      }
    } catch {
      setStatusMsg('কন্টাক্ট যোগ করা যায়নি।');
    }
  };

  const removeContact = async (targetUid: string) => {
    try {
      await apiFetch(`/api/connect/contacts/${encodeURIComponent(targetUid)}`, { method: 'DELETE' });
      setContacts((prev) => prev.filter((c) => c.uid !== targetUid));
    } catch {
      // ignore
    }
  };

  const savePrefs = async () => {
    setSaving(true);
    setStatusMsg('');
    try {
      const res = await apiFetch('/api/connect/prefs', {
        method: 'PUT',
        body: JSON.stringify(draftPrefs),
      });
      const data = await res.json();
      if (res.ok && data.prefs) {
        onPrefsChange(data.prefs);
        setStatusMsg('সেটিংস সংরক্ষিত হয়েছে।');
      } else {
        setStatusMsg(data.error || 'সেটিংস সংরক্ষণ করা যায়নি।');
      }
    } catch {
      setStatusMsg('সার্ভারের সাথে সংযোগ ব্যর্থ।');
    } finally {
      setSaving(false);
    }
  };

  const revokeDevice = async (deviceId: string) => {
    try {
      const res = await apiFetch(`/api/connect/devices/${encodeURIComponent(deviceId)}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (Array.isArray(data.devices)) setDevices(data.devices);
      setStatusMsg('ডিভাইসটি লগআউট করা হয়েছে।');
    } catch {
      setStatusMsg('ডিভাইস সরানো যায়নি।');
    }
  };

  const handlePreview = (id: string) => {
    const tone = ringtones.find((r) => r.id === id);
    if (!tone) return;
    const ok = ringtoneEngine.previewRingtone(tone, draftPrefs.quranRecitationConsent);
    if (!ok) {
      setStatusMsg('কুরআন তিলাওয়াত অ্যালার্ট শুনতে প্রথমে সম্মতি চেকবক্সে টিক দিন।');
    }
  };

  const callRingtones = ringtones.filter((r) => r.target === 'call' || r.target === 'both');
  const msgRingtones = ringtones.filter((r) => r.target === 'notification' || r.target === 'both');

  return (
    <div className="fixed inset-0 z-[95] flex items-center justify-center bg-slate-950/60 p-3 backdrop-blur-sm">
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between bg-gradient-to-r from-emerald-800 to-teal-700 px-5 py-4 text-white">
          <div>
            <h3 className="text-base font-bold">Prachin Connect</h3>
            <p className="text-xs text-emerald-100">
              {myIdentity.companyUserId ? `আপনার ID: ${myIdentity.companyUserId}` : 'স্মার্ট কমিউনিকেশন ও প্রাইভেসি কন্ট্রোল'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full bg-white/15 p-2 hover:bg-white/25"
            aria-label="বন্ধ করুন"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Sub Tabs */}
        <div className="flex border-b border-slate-200 bg-slate-50 px-3 pt-2">
          {[
            { id: 'search' as const, label: 'সদস্য খুঁজুন', Icon: Search },
            { id: 'contacts' as const, label: `কন্টাক্ট (${contacts.length})`, Icon: Users },
            { id: 'settings' as const, label: 'রিংটোন ও সেটিংস', Icon: Bell },
          ].map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setTab(id);
                setStatusMsg('');
              }}
              className={`flex flex-1 items-center justify-center gap-1.5 rounded-t-xl px-3 py-2.5 text-xs font-semibold transition ${
                tab === id
                  ? 'border border-b-0 border-slate-200 bg-white text-emerald-800'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4">
          {statusMsg && (
            <div className="mb-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
              {statusMsg}
            </div>
          )}

          {/* SEARCH TAB */}
          {tab === 'search' && (
            <div className="space-y-4">
              {myIdentity.companyUserId && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-100 bg-emerald-50/70 p-3 text-xs text-slate-700">
                  <div className="flex items-center gap-2">
                    <QrCode className="h-5 w-5 text-emerald-700" />
                    <div>
                      <p className="font-bold text-slate-900">আপনার Prachin ID: {myIdentity.companyUserId}</p>
                      <p className="text-[11px] text-slate-600">QR টোকেন: {myIdentity.qrToken || `PQR-${myIdentity.companyUserId}`}</p>
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-[11px] font-semibold text-emerald-700 shadow-sm">
                    <Shield className="h-3 w-3" /> IP গোপন থাকে
                  </span>
                </div>
              )}

              <form onSubmit={runSearch} className="flex gap-2">
                <input
                  value={searchQ}
                  onChange={(e) => setSearchQ(e.target.value)}
                  placeholder="Prachin ID (PC-100001), ইউজারনেম বা QR কোড লিখুন..."
                  className="flex-1 rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-emerald-600"
                />
                <button
                  type="submit"
                  disabled={searching}
                  className="flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
                >
                  <Search className="h-4 w-4" />
                  {searching ? '...' : 'খুঁজুন'}
                </button>
              </form>

              <div className="space-y-2.5">
                {results.map((p) => {
                  const isLiveOnline = onlineUids.has(p.uid) || p.online;
                  return (
                    <div
                      key={p.uid}
                      className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3 hover:border-emerald-300"
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedProfile(p)}
                        className="flex flex-1 items-center gap-3 text-left"
                      >
                        <div className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-sm font-bold text-white" style={{ backgroundColor: p.avatarColor || '#0f766e' }}>
                          {p.displayName.slice(0, 2)}
                          <span
                            className={`absolute right-0 bottom-0 h-3 w-3 rounded-full border-2 border-white ${
                              isLiveOnline ? 'bg-emerald-500' : 'bg-slate-400'
                            }`}
                          />
                        </div>
                        <div className="min-w-0">
                          <p className="flex items-center gap-1 truncate text-sm font-bold text-slate-900">
                            {p.displayName}
                            {p.verified && <BadgeCheck className="h-4 w-4 text-sky-600" />}
                          </p>
                          <p className="truncate text-xs text-slate-600">
                            {p.companyUserId || p.digitalCommNumber}
                            {p.username ? ` · @${p.username}` : ''}
                          </p>
                        </div>
                      </button>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => addContact(p.uid)}
                          className="rounded-lg bg-slate-100 p-2 text-slate-700 hover:bg-emerald-100 hover:text-emerald-800"
                          title="কন্টাক্টে যোগ করুন"
                        >
                          <UserPlus className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onStartDirectChat(p)}
                          className="rounded-lg bg-emerald-50 p-2 text-emerald-700 hover:bg-emerald-100"
                          title="মেসেজ"
                        >
                          <MessageCircle className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onStartCall(p, 'audio')}
                          className="rounded-lg bg-sky-50 p-2 text-sky-700 hover:bg-sky-100"
                          title="অডিও কল"
                        >
                          <Phone className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onStartCall(p, 'video')}
                          className="rounded-lg bg-indigo-50 p-2 text-indigo-700 hover:bg-indigo-100"
                          title="ভিডিও কল"
                        >
                          <Video className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* CONTACTS TAB */}
          {tab === 'contacts' && (
            <div className="space-y-2.5">
              {contacts.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">
                  এখনো কোনো কন্টাক্ট যোগ করা হয়নি। "সদস্য খুঁজুন" ট্যাব থেকে যোগ করুন।
                </div>
              ) : (
                contacts.map((c) => {
                  const isLiveOnline = onlineUids.has(c.uid) || c.online;
                  return (
                    <div
                      key={c.uid}
                      className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 p-3"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <div className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-bold text-white" style={{ backgroundColor: c.avatarColor || '#0f766e' }}>
                          {c.displayName.slice(0, 2)}
                          <span
                            className={`absolute right-0 bottom-0 h-2.5 w-2.5 rounded-full border-2 border-white ${
                              isLiveOnline ? 'bg-emerald-500' : 'bg-slate-400'
                            }`}
                          />
                        </div>
                        <div className="min-w-0">
                          <p className="flex items-center gap-1 truncate text-sm font-bold text-slate-900">
                            {c.displayName}
                            {c.verified && <BadgeCheck className="h-3.5 w-3.5 text-sky-600" />}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {c.companyUserId} · {isLiveOnline ? 'অনলাইন' : `শেষ সক্রিয়: ${formatLastSeen(c.lastSeen)}`}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1">
                        <button type="button" onClick={() => onStartDirectChat(c)} className="rounded-lg bg-emerald-50 p-2 text-emerald-700 hover:bg-emerald-100" title="মেসেজ">
                          <MessageCircle className="h-4 w-4" />
                        </button>
                        <button type="button" onClick={() => onStartCall(c, 'audio')} className="rounded-lg bg-sky-50 p-2 text-sky-700 hover:bg-sky-100" title="অডিও কল">
                          <Phone className="h-4 w-4" />
                        </button>
                        <button type="button" onClick={() => onStartCall(c, 'video')} className="rounded-lg bg-indigo-50 p-2 text-indigo-700 hover:bg-indigo-100" title="ভিডিও কল">
                          <Video className="h-4 w-4" />
                        </button>
                        <button type="button" onClick={() => removeContact(c.uid)} className="rounded-lg bg-rose-50 p-2 text-rose-600 hover:bg-rose-100" title="মুছুন">
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* SETTINGS TAB */}
          {tab === 'settings' && (
            <div className="space-y-4">
              {/* Ringtone & Notification Sound */}
              <div className="rounded-2xl border border-slate-200 p-4 space-y-3">
                <h4 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <Volume2 className="h-4 w-4 text-emerald-700" /> কল রিংটোন ও মেসেজ নোটিফিকেশন সাউন্ড
                </h4>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-600">কল রিংটোন</label>
                    <div className="flex gap-1.5">
                      <select
                        value={draftPrefs.callRingtoneId}
                        onChange={(e) => setDraftPrefs({ ...draftPrefs, callRingtoneId: e.target.value })}
                        className="flex-1 rounded-xl border border-slate-300 px-2.5 py-2 text-xs"
                      >
                        {callRingtones.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.nameBn}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => handlePreview(draftPrefs.callRingtoneId)}
                        className="rounded-xl bg-emerald-100 p-2 text-emerald-800 hover:bg-emerald-200"
                        title="শুনুন"
                      >
                        <Play className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-600">মেসেজ সাউন্ড</label>
                    <div className="flex gap-1.5">
                      <select
                        value={draftPrefs.messageSoundId}
                        onChange={(e) => setDraftPrefs({ ...draftPrefs, messageSoundId: e.target.value })}
                        className="flex-1 rounded-xl border border-slate-300 px-2.5 py-2 text-xs"
                      >
                        {msgRingtones.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.nameBn}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => handlePreview(draftPrefs.messageSoundId)}
                        className="rounded-xl bg-emerald-100 p-2 text-emerald-800 hover:bg-emerald-200"
                        title="শুনুন"
                      >
                        <Play className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>

                {/* Quran Opt-in Consent Rule */}
                <label className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={draftPrefs.quranRecitationConsent}
                    onChange={(e) =>
                      setDraftPrefs({ ...draftPrefs, quranRecitationConsent: e.target.checked })
                    }
                    className="mt-0.5 h-4 w-4 accent-emerald-700"
                  />
                  <span>
                    <strong className="text-slate-900">কুরআন তিলাওয়াত অ্যালার্ট সম্মতি (ঐচ্ছিক):</strong> আমি নিজ ইচ্ছায় কুরআন তিলাওয়াতকে কল অ্যালার্ট হিসেবে ব্যবহারে সম্মতি দিচ্ছি। সম্মতি না দিলে এটি স্বয়ংক্রিয়ভাবে কখনো বাজবে না।
                  </span>
                </label>

                <div className="grid gap-2 sm:grid-cols-2 text-xs">
                  <label className="flex items-center gap-2 rounded-xl border border-slate-200 p-2.5">
                    <input type="checkbox" checked={draftPrefs.silentMode} onChange={(e) => setDraftPrefs({ ...draftPrefs, silentMode: e.target.checked })} className="h-4 w-4 accent-emerald-700" />
                    <VolumeX className="h-3.5 w-3.5 text-slate-500" /> সাইলেন্ট মোড
                  </label>
                  <label className="flex items-center gap-2 rounded-xl border border-slate-200 p-2.5">
                    <input type="checkbox" checked={draftPrefs.vibrateOnCall} onChange={(e) => setDraftPrefs({ ...draftPrefs, vibrateOnCall: e.target.checked })} className="h-4 w-4 accent-emerald-700" />
                    কলে ভাইব্রেশন
                  </label>
                  <label className="flex items-center gap-2 rounded-xl border border-slate-200 p-2.5">
                    <input type="checkbox" checked={draftPrefs.vibrateOnMessage} onChange={(e) => setDraftPrefs({ ...draftPrefs, vibrateOnMessage: e.target.checked })} className="h-4 w-4 accent-emerald-700" />
                    মেসেজে ভাইব্রেশন
                  </label>
                  <label className="flex items-center gap-2 rounded-xl border border-slate-200 p-2.5">
                    <input type="checkbox" checked={draftPrefs.flashAlertEnabled} onChange={(e) => setDraftPrefs({ ...draftPrefs, flashAlertEnabled: e.target.checked })} className="h-4 w-4 accent-emerald-700" />
                    <Flashlight className="h-3.5 w-3.5 text-amber-500" /> ফ্ল্যাশ অ্যালার্ট (ডিফল্ট বন্ধ)
                  </label>
                  <label className="flex items-center gap-2 rounded-xl border border-slate-200 p-2.5">
                    <input type="checkbox" checked={draftPrefs.wakeScreenOnCall} onChange={(e) => setDraftPrefs({ ...draftPrefs, wakeScreenOnCall: e.target.checked })} className="h-4 w-4 accent-emerald-700" />
                    কলে স্ক্রিন চালু রাখুন
                  </label>
                  <label className="flex items-center gap-2 rounded-xl border border-slate-200 p-2.5">
                    <input type="checkbox" checked={draftPrefs.proximityDimEnabled} onChange={(e) => setDraftPrefs({ ...draftPrefs, proximityDimEnabled: e.target.checked })} className="h-4 w-4 accent-emerald-700" />
                    ইয়ার-মোড স্ক্রিন ডিম
                  </label>
                </div>
              </div>

              {/* Night Mode */}
              <div className="rounded-2xl border border-slate-200 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                    <Moon className="h-4 w-4 text-indigo-700" /> নাইট মোড অ্যালার্ট সেটিংস
                  </h4>
                  <input
                    type="checkbox"
                    checked={draftPrefs.nightModeEnabled}
                    onChange={(e) => setDraftPrefs({ ...draftPrefs, nightModeEnabled: e.target.checked })}
                    className="h-4 w-4 accent-indigo-700"
                  />
                </div>
                {draftPrefs.nightModeEnabled && (
                  <div className="grid gap-3 sm:grid-cols-2 text-xs">
                    <div>
                      <label className="mb-1 block font-semibold text-slate-600">নাইট কল রিংটোন</label>
                      <select
                        value={draftPrefs.nightCallRingtoneId}
                        onChange={(e) => setDraftPrefs({ ...draftPrefs, nightCallRingtoneId: e.target.value })}
                        className="w-full rounded-xl border border-slate-300 px-2.5 py-2"
                      >
                        {callRingtones.map((r) => (
                          <option key={r.id} value={r.id}>{r.nameBn}</option>
                        ))}
                      </select>
                    </div>
                    <label className="flex items-center gap-2 rounded-xl border border-slate-200 p-2.5">
                      <input type="checkbox" checked={draftPrefs.nightVibrateOnly} onChange={(e) => setDraftPrefs({ ...draftPrefs, nightVibrateOnly: e.target.checked })} className="h-4 w-4 accent-indigo-700" />
                      রাতে শুধু ভাইব্রেশন
                    </label>
                  </div>
                )}
              </div>

              {/* Profile & Privacy */}
              <div className="rounded-2xl border border-slate-200 p-4 space-y-3">
                <h4 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <Shield className="h-4 w-4 text-emerald-700" /> প্রোফাইল ও প্রাইভেসি
                </h4>
                <div className="grid gap-3 sm:grid-cols-2 text-xs">
                  <div>
                    <label className="mb-1 block font-semibold text-slate-600">ইউজারনেম (ঐচ্ছিক)</label>
                    <input
                      value={draftPrefs.username}
                      onChange={(e) => setDraftPrefs({ ...draftPrefs, username: e.target.value })}
                      placeholder="যেমন: dr_rahim"
                      className="w-full rounded-xl border border-slate-300 px-3 py-2"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-semibold text-slate-600">পাবলিক মোবাইল (ঐচ্ছিক)</label>
                    <input
                      value={draftPrefs.mobileNumber}
                      onChange={(e) => setDraftPrefs({ ...draftPrefs, mobileNumber: e.target.value })}
                      placeholder="01XXXXXXXXX"
                      className="w-full rounded-xl border border-slate-300 px-3 py-2"
                    />
                  </div>
                </div>
                <div className="grid gap-2 sm:grid-cols-3 text-xs">
                  <label className="flex items-center gap-2 rounded-xl border border-slate-200 p-2">
                    <input type="checkbox" checked={draftPrefs.mobilePublic} onChange={(e) => setDraftPrefs({ ...draftPrefs, mobilePublic: e.target.checked })} className="h-4 w-4 accent-emerald-700" />
                    মোবাইল নম্বর দৃশ্যমান
                  </label>
                  <label className="flex items-center gap-2 rounded-xl border border-slate-200 p-2">
                    <input type="checkbox" checked={draftPrefs.showOnline} onChange={(e) => setDraftPrefs({ ...draftPrefs, showOnline: e.target.checked })} className="h-4 w-4 accent-emerald-700" />
                    অনলাইন স্ট্যাটাস দেখান
                  </label>
                  <label className="flex items-center gap-2 rounded-xl border border-slate-200 p-2">
                    <input type="checkbox" checked={draftPrefs.showLastSeen} onChange={(e) => setDraftPrefs({ ...draftPrefs, showLastSeen: e.target.checked })} className="h-4 w-4 accent-emerald-700" />
                    লাস্ট সিন দেখান
                  </label>
                </div>
              </div>

              {/* Active Devices */}
              <div className="rounded-2xl border border-slate-200 p-4 space-y-2">
                <h4 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <Smartphone className="h-4 w-4 text-slate-700" /> সংযুক্ত ডিভাইসসমূহ ({devices.length})
                </h4>
                {devices.length === 0 ? (
                  <p className="text-xs text-slate-500">বর্তমান ডিভাইসটি সক্রিয়।</p>
                ) : (
                  devices.map((d) => (
                    <div key={d.deviceId} className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-xs">
                      <div>
                        <p className="font-semibold text-slate-800">{d.label} ({d.platform})</p>
                        <p className="text-[11px] text-slate-500">শেষ সক্রিয়: {formatLastSeen(d.lastActiveAt)}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => revokeDevice(d.deviceId)}
                        className="rounded-lg bg-rose-100 px-2.5 py-1 font-semibold text-rose-700 hover:bg-rose-200"
                      >
                        লগআউট
                      </button>
                    </div>
                  ))
                )}
              </div>

              <button
                type="button"
                disabled={saving}
                onClick={savePrefs}
                className="w-full rounded-xl bg-emerald-700 py-3 text-sm font-bold text-white hover:bg-emerald-800 disabled:opacity-60"
              >
                {saving ? 'সংরক্ষণ হচ্ছে...' : 'সব সেটিংস সংরক্ষণ করুন'}
              </button>
            </div>
          )}
        </div>

        {/* Public Profile Sub-Modal */}
        {selectedProfile && (
          <div className="fixed inset-0 z-[105] flex items-center justify-center bg-black/50 p-4">
            <div className="w-full max-w-sm rounded-3xl bg-white p-5 text-center shadow-2xl">
              <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-full text-2xl font-bold text-white shadow-lg" style={{ backgroundColor: selectedProfile.avatarColor || '#0f766e' }}>
                {selectedProfile.displayName.slice(0, 2)}
              </div>
              <h4 className="mt-3 flex items-center justify-center gap-1 text-lg font-bold text-slate-900">
                {selectedProfile.displayName}
                {selectedProfile.verified && <BadgeCheck className="h-5 w-5 text-sky-600" />}
              </h4>
              <p className="text-xs font-semibold text-emerald-700">
                Prachin ID: {selectedProfile.companyUserId || selectedProfile.digitalCommNumber}
              </p>
              {selectedProfile.username && (
                <p className="text-xs text-slate-500">@{selectedProfile.username}</p>
              )}
              {selectedProfile.publicMobile && (
                <p className="mt-1 text-xs text-slate-600">মোবাইল: {selectedProfile.publicMobile}</p>
              )}
              <div className="mt-4 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    void addContact(selectedProfile.uid);
                    setSelectedProfile(null);
                  }}
                  className="flex items-center justify-center gap-1.5 rounded-xl bg-slate-100 py-2.5 text-xs font-semibold text-slate-800 hover:bg-slate-200"
                >
                  <UserPlus className="h-4 w-4" /> কন্টাক্ট যোগ
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onStartDirectChat(selectedProfile);
                    setSelectedProfile(null);
                  }}
                  className="flex items-center justify-center gap-1.5 rounded-xl bg-emerald-700 py-2.5 text-xs font-semibold text-white hover:bg-emerald-800"
                >
                  <MessageCircle className="h-4 w-4" /> মেসেজ
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onStartCall(selectedProfile, 'audio');
                    setSelectedProfile(null);
                  }}
                  className="flex items-center justify-center gap-1.5 rounded-xl bg-sky-600 py-2.5 text-xs font-semibold text-white hover:bg-sky-700"
                >
                  <Phone className="h-4 w-4" /> অডিও কল
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onStartCall(selectedProfile, 'video');
                    setSelectedProfile(null);
                  }}
                  className="flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 py-2.5 text-xs font-semibold text-white hover:bg-indigo-700"
                >
                  <Video className="h-4 w-4" /> ভিডিও কল
                </button>
              </div>
              <button
                type="button"
                onClick={() => setSelectedProfile(null)}
                className="mt-3 w-full rounded-xl py-2 text-xs font-semibold text-slate-500 hover:bg-slate-100"
              >
                বন্ধ করুন
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
