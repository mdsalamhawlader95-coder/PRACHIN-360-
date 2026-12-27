import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Archive,
  BookOpen,
  Bot,
  Building2,
  Check,
  CheckCircle2,
  Download,
  Edit3,
  FolderOpen,
  KeyRound,
  MessageSquare,
  Plus,
  Power,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Trash2,
  Upload,
  UserCheck,
  X,
} from 'lucide-react';
import { optionalAuthFetch } from '../../lib/firebase.ts';
import { ADMIN_BADGE_CLASSES } from '../../lib/banglaVoiceController.ts';

type LayerId = 'super_admin' | 'ai_control' | 'kill_switch';
type AiSubTab = 'inbox' | 'keys' | 'knowledge';
type StyleTag = keyof typeof ADMIN_BADGE_CLASSES;

interface TenantRow {
  id: number;
  slug: string;
  businessName: string;
  businessNameBn: string;
  category: string;
  workspaceCode: string;
  status: string;
  contactPhone: string;
  isOriginal: boolean;
}

interface CustomerBatchFile {
  id: string;
  customerId: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  note: string;
  storedPath: string;
  createdAt: string;
}

interface CustomerArchiveGroup {
  customerId: string;
  files: CustomerBatchFile[];
}

interface InboxThreadSummary {
  conversation_id: string;
  tenant_id: number;
  customer_label: string;
  message_count: number;
  last_message: string;
  last_sender: string;
  style_tag: StyleTag;
  intro_delivered: boolean;
  updated_at: string;
}

interface InboxMessage {
  id: string;
  conversationId: string;
  tenantId: number;
  senderType: 'customer' | 'ai_assistant' | 'human_agent' | 'system';
  senderName: string;
  text: string;
  styleTag: StyleTag;
  attachments?: string[];
  createdAt: string;
}

interface ProviderKeyRow {
  id: number;
  provider: string;
  label: string;
  modelName: string;
  keyHint: string | null;
  isFreeTier: boolean;
  isActive: boolean;
  priority: number;
}

interface KnowledgeRow {
  id: number;
  title: string;
  category: string;
  sourceType: string;
  content: string;
  isActive: boolean;
  updatedAt: string;
}

interface ServiceItem {
  featureKey: string;
  label: string;
  labelBn: string;
  category: string;
  description: string;
  enabled: boolean;
  rawEnabled: boolean;
  maintenanceMode: boolean;
}

const BADGE_LABEL: Record<StyleTag, string> = {
  HUMAN_STYLE_BN: 'HUMAN_STYLE_BN',
  LIVE_HUMAN_AGENT: 'LIVE_HUMAN_AGENT',
  AI_PROCESSING: 'AI_PROCESSING',
  WAITING_FOR_HUMAN: 'WAITING_FOR_HUMAN',
};

const BADGE_BN: Record<StyleTag, string> = {
  HUMAN_STYLE_BN: 'AI সহকারী',
  LIVE_HUMAN_AGENT: 'মানব অপারেটর',
  AI_PROCESSING: 'AI প্রক্রিয়াধীন',
  WAITING_FOR_HUMAN: 'অপারেটরের অপেক্ষায়',
};

export function UnifiedPrachinAdminPanel() {
  const [layer, setLayer] = useState<LayerId>('ai_control');
  const [aiTab, setAiTab] = useState<AiSubTab>('inbox');
  const [tenantId, setTenantId] = useState<number>(1);
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Layer 1 state
  const [tenants, setTenants] = useState<TenantRow[]>([]);
  const [customers, setCustomers] = useState<CustomerArchiveGroup[]>([]);
  const [localFolderName, setLocalFolderName] = useState<string>('');
  const [localFolderFiles, setLocalFolderFiles] = useState<string[]>([]);
  const [batchCustomerId, setBatchCustomerId] = useState('');
  const [batchNote, setBatchNote] = useState('');
  const [selectedBatchFiles, setSelectedBatchFiles] = useState<File[]>([]);
  const [uploadingBatch, setUploadingBatch] = useState(false);
  const folderInputRef = useRef<HTMLInputElement | null>(null);

  // Layer 2: Inbox state
  const [threads, setThreads] = useState<InboxThreadSummary[]>([]);
  const [activeConvId, setActiveConvId] = useState<string>('');
  const [messages, setMessages] = useState<InboxMessage[]>([]);
  const [activeStatus, setActiveStatus] = useState<StyleTag>('HUMAN_STYLE_BN');
  const [replyText, setReplyText] = useState('');
  const [sendingReply, setSendingReply] = useState(false);

  // Layer 2: API Keys Vault state
  const [keys, setKeys] = useState<ProviderKeyRow[]>([]);
  const [keyForm, setKeyForm] = useState({
    provider: 'gemini',
    label: '',
    model_name: 'gemini-2.5-flash',
    api_key: '',
    is_free_tier: true,
    is_active: true,
    priority: 1,
  });

  // Layer 2: Knowledge Base state
  const [knowledge, setKnowledge] = useState<KnowledgeRow[]>([]);
  const [editingKbId, setEditingKbId] = useState<number | null>(null);
  const [kbForm, setKbForm] = useState({
    title: '',
    category: 'supplement',
    source_type: 'text',
    content: '',
    is_active: true,
  });

  // Layer 3: Master Kill Switch & Service Controller
  const [masterKillSwitch, setMasterKillSwitch] = useState(false);
  const [confirmKill, setConfirmKill] = useState(false);
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [editingServiceKey, setEditingServiceKey] = useState<string | null>(null);
  const [serviceDraft, setServiceDraft] = useState({ label: '', labelBn: '', description: '' });

  const showToast = useCallback((type: 'ok' | 'err', text: string) => {
    setToast({ type, text });
    window.setTimeout(() => setToast(null), 4000);
  }, []);

  const authHeader = { 'x-tenant-id': String(tenantId) };

  const loadLayer1 = useCallback(async () => {
    try {
      const [tRes, cRes] = await Promise.all([
        optionalAuthFetch('/api/prachin360/tenants'),
        optionalAuthFetch('/api/prachin360/archive/customers'),
      ]);
      if (tRes.ok) {
        const td = await tRes.json();
        setTenants(td.tenants || []);
      }
      if (cRes.ok) {
        const cd = await cRes.json();
        setCustomers(cd.customers || []);
      }
    } catch {
      showToast('err', 'Layer 1 ডাটা লোড করতে সমস্যা হয়েছে।');
    }
  }, [showToast]);

  const loadInbox = useCallback(async () => {
    try {
      const res = await optionalAuthFetch(`/api/prachin360/inbox/threads?tenant_id=${tenantId}`, {
        headers: { 'x-tenant-id': String(tenantId) },
      });
      if (!res.ok) return;
      const data = await res.json();
      const list: InboxThreadSummary[] = data.threads || [];
      setThreads(list);
      if (!activeConvId && list.length > 0) {
        setActiveConvId(list[0].conversation_id);
      }
    } catch {
      // silent
    }
  }, [tenantId, activeConvId]);

  const loadThreadMessages = useCallback(
    async (convId: string) => {
      if (!convId) return;
      try {
        const res = await optionalAuthFetch(
          `/api/prachin360/inbox/threads/${encodeURIComponent(convId)}?tenant_id=${tenantId}`,
          { headers: { 'x-tenant-id': String(tenantId) } },
        );
        if (!res.ok) return;
        const data = await res.json();
        setMessages(data.messages || []);
        if (data.style_tag && data.style_tag in ADMIN_BADGE_CLASSES) {
          setActiveStatus(data.style_tag as StyleTag);
        }
      } catch {
        // silent
      }
    },
    [tenantId],
  );

  const loadKeys = useCallback(async () => {
    const res = await optionalAuthFetch(`/api/prachin360/keys?tenant_id=${tenantId}`, {
      headers: { 'x-tenant-id': String(tenantId) },
    });
    if (res.ok) {
      const d = await res.json();
      setKeys(d.keys || []);
    }
  }, [tenantId]);

  const loadKnowledge = useCallback(async () => {
    const res = await optionalAuthFetch(`/api/prachin360/knowledge?tenant_id=${tenantId}`, {
      headers: { 'x-tenant-id': String(tenantId) },
    });
    if (res.ok) {
      const d = await res.json();
      setKnowledge(d.items || []);
    }
  }, [tenantId]);

  const loadServices = useCallback(async () => {
    const res = await optionalAuthFetch('/api/prachin360/services/control');
    if (res.ok) {
      const d = await res.json();
      setMasterKillSwitch(Boolean(d.control?.masterKillSwitch));
      setServices(d.features || []);
    }
  }, []);

  useEffect(() => {
    if (layer === 'super_admin') loadLayer1();
    if (layer === 'ai_control') {
      if (aiTab === 'inbox') loadInbox();
      if (aiTab === 'keys') loadKeys();
      if (aiTab === 'knowledge') loadKnowledge();
    }
    if (layer === 'kill_switch') loadServices();
  }, [layer, aiTab, tenantId, loadLayer1, loadInbox, loadKeys, loadKnowledge, loadServices]);

  useEffect(() => {
    if (layer === 'ai_control' && aiTab === 'inbox' && activeConvId) {
      loadThreadMessages(activeConvId);
    }
  }, [layer, aiTab, activeConvId, loadThreadMessages]);

  // Local Folder Picker (File System Access API with webkitdirectory fallback)
  const handlePickLocalFolder = async () => {
    const win = window as Window & {
      showDirectoryPicker?: () => Promise<{
        name: string;
        values: () => AsyncIterable<{ kind: string; name: string }>;
      }>;
    };
    if (typeof win.showDirectoryPicker === 'function') {
      try {
        const dirHandle = await win.showDirectoryPicker();
        const names: string[] = [];
        for await (const entry of dirHandle.values()) {
          if (names.length >= 25) break;
          names.push(`${entry.kind === 'directory' ? '[ফোল্ডার]' : '[ফাইল]'} ${entry.name}`);
        }
        setLocalFolderName(dirHandle.name);
        setLocalFolderFiles(names);
        showToast('ok', `লোকাল ফোল্ডার যুক্ত হয়েছে: ${dirHandle.name}`);
        return;
      } catch {
        // User cancelled or blocked by iframe -> fallback
      }
    }
    folderInputRef.current?.click();
  };

  const handleBatchUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!batchCustomerId.trim() || selectedBatchFiles.length === 0) {
      showToast('err', 'Customer ID এবং কমপক্ষে একটি ফাইল নির্বাচন করুন।');
      return;
    }
    setUploadingBatch(true);
    try {
      const filesPayload = await Promise.all(
        selectedBatchFiles.slice(0, 30).map(async (file) => {
          const isTextLike =
            file.type.startsWith('text/') ||
            /\.(txt|json|ndjson|csv|md)$/i.test(file.name);
          let textContent = '';
          if (isTextLike && file.size <= 150_000) {
            textContent = await file.text().catch(() => '');
          }
          return {
            name: file.name,
            type: file.type,
            size: file.size,
            textContent,
          };
        }),
      );
      const res = await optionalAuthFetch('/api/prachin360/archive/batch-upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeader },
        body: JSON.stringify({
          customerId: batchCustomerId.trim(),
          note: batchNote.trim(),
          files: filesPayload,
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'আপলোড ব্যর্থ হয়েছে।');
      showToast('ok', `${d.customerId}-এর জন্য ${d.savedCount}টি ব্যাচ ফাইল সংরক্ষিত হয়েছে।`);
      setSelectedBatchFiles([]);
      setBatchNote('');
      loadLayer1();
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'আপলোড ব্যর্থ।');
    } finally {
      setUploadingBatch(false);
    }
  };

  const handleDownloadNdjson = async () => {
    try {
      const res = await optionalAuthFetch(`/api/prachin360/archive/export.ndjson?tenant_id=${tenantId}`, {
        headers: authHeader,
      });
      if (!res.ok) throw new Error('ডাউনলোড ব্যর্থ হয়েছে।');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `prachin360-archive-tenant-${tenantId}.ndjson`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast('ok', 'NDJSON আর্কাইভ ডাউনলোড হয়েছে।');
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'আর্কাইভ এক্সপোর্ট ব্যর্থ।');
    }
  };

  const handleSendAdminReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeConvId || !replyText.trim()) return;
    setSendingReply(true);
    try {
      const res = await optionalAuthFetch(
        `/api/prachin360/inbox/threads/${encodeURIComponent(activeConvId)}/reply`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...authHeader },
          body: JSON.stringify({ tenant_id: tenantId, text: replyText.trim() }),
        },
      );
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'রিপ্লাই পাঠানো যায়নি।');
      setReplyText('');
      setActiveStatus('LIVE_HUMAN_AGENT');
      await loadThreadMessages(activeConvId);
      await loadInbox();
      showToast('ok', 'মানব অপারেটর হিসেবে রিপ্লাই পাঠানো হয়েছে।');
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'রিপ্লাই ব্যর্থ।');
    } finally {
      setSendingReply(false);
    }
  };

  const handleChangeStatus = async (status: StyleTag) => {
    if (!activeConvId) return;
    const res = await optionalAuthFetch(
      `/api/prachin360/inbox/threads/${encodeURIComponent(activeConvId)}/status`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeader },
        body: JSON.stringify({ tenant_id: tenantId, style_tag: status }),
      },
    );
    if (res.ok) {
      setActiveStatus(status);
      loadThreadMessages(activeConvId);
      loadInbox();
      showToast('ok', `স্ট্যাটাস আপডেট: ${status}`);
    }
  };

  const handleSaveKey = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await optionalAuthFetch('/api/prachin360/keys', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeader },
        body: JSON.stringify({ ...keyForm, tenant_id: tenantId }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'API Key সেভ হয়নি।');
      setKeyForm({
        provider: 'gemini',
        label: '',
        model_name: 'gemini-2.5-flash',
        api_key: '',
        is_free_tier: true,
        is_active: true,
        priority: 1,
      });
      showToast('ok', `API Key এনক্রিপ্টেড অবস্থায় সংরক্ষিত হয়েছে (${d.key?.keyHint || '••••'})।`);
      loadKeys();
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'ত্রুটি হয়েছে।');
    }
  };

  const handleActivateKey = async (id: number) => {
    const res = await optionalAuthFetch(`/api/prachin360/keys/${id}/activate`, {
      method: 'PATCH',
      headers: authHeader,
    });
    if (res.ok) {
      showToast('ok', 'API Key সক্রিয় করা হয়েছে।');
      loadKeys();
    }
  };

  const handleDeleteKey = async (id: number) => {
    const res = await optionalAuthFetch(`/api/prachin360/keys/${id}`, {
      method: 'DELETE',
      headers: authHeader,
    });
    if (res.ok) {
      showToast('ok', 'API Key মুছে ফেলা হয়েছে।');
      loadKeys();
    }
  };

  const handleSaveKnowledge = async (e: React.FormEvent) => {
    e.preventDefault();
    const url = editingKbId ? `/api/prachin360/knowledge/${editingKbId}` : '/api/prachin360/knowledge';
    const method = editingKbId ? 'PUT' : 'POST';
    const res = await optionalAuthFetch(url, {
      method,
      headers: { 'Content-Type': 'application/json', ...authHeader },
      body: JSON.stringify({ ...kbForm, tenant_id: tenantId }),
    });
    const d = await res.json();
    if (!res.ok) {
      showToast('err', d.error || 'নলেজ বেইজ সেভ হয়নি।');
      return;
    }
    setEditingKbId(null);
    setKbForm({ title: '', category: 'supplement', source_type: 'text', content: '', is_active: true });
    showToast('ok', editingKbId ? 'নলেজ বেইজ আপডেট হয়েছে।' : 'নতুন নলেজ যুক্ত হয়েছে।');
    loadKnowledge();
  };

  const handleToggleKnowledge = async (id: number) => {
    const res = await optionalAuthFetch(`/api/prachin360/knowledge/${id}/toggle`, {
      method: 'PATCH',
      headers: authHeader,
    });
    if (res.ok) loadKnowledge();
  };

  const handleDeleteKnowledge = async (id: number) => {
    const res = await optionalAuthFetch(`/api/prachin360/knowledge/${id}`, {
      method: 'DELETE',
      headers: authHeader,
    });
    if (res.ok) {
      showToast('ok', 'নলেজ আইটেম মুছে ফেলা হয়েছে।');
      loadKnowledge();
    }
  };

  const handleToggleKillSwitch = async (nextActive: boolean) => {
    const res = await optionalAuthFetch('/api/prachin360/services/kill-switch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ active: nextActive }),
    });
    if (res.ok) {
      setMasterKillSwitch(nextActive);
      setConfirmKill(false);
      showToast(
        'ok',
        nextActive
          ? 'Master Kill Switch চালু: সব আইকন ও সার্ভিস সাময়িকভাবে বন্ধ।'
          : 'সব সার্ভিস পুনরায় চালু করা হয়েছে।',
      );
      loadServices();
    }
  };

  const handleToggleService = async (item: ServiceItem, patch: Partial<ServiceItem>) => {
    const res = await optionalAuthFetch(`/api/prachin360/services/${encodeURIComponent(item.featureKey)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    if (res.ok) {
      showToast('ok', `${item.labelBn} আপডেট হয়েছে।`);
      setEditingServiceKey(null);
      loadServices();
    }
  };

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="bg-slate-950 text-white rounded-3xl p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4 border border-slate-800">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-amber-400 text-xs font-bold tracking-wide">
            <ShieldCheck className="w-4 h-4" />
            UNIFIED SUPER ADMIN CONSOLIDATION
          </div>
          <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight">
            আমার বাজার কন্ট্রোল (Amar Bazar Control)
          </h2>
          <p className="text-xs text-slate-400">
            Super Admin, AI Control Admin এবং Master Kill Switch — আগের কোনো প্যানেল না ভেঙে এক ছাদের নিচে ৩টি লেয়ার।
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="text-xs text-slate-400 font-semibold">Tenant ID:</label>
          <select
            value={tenantId}
            onChange={(e) => {
              setTenantId(Number(e.target.value));
              setActiveConvId('');
            }}
            className="bg-slate-900 border border-slate-700 text-white text-xs font-mono rounded-xl px-3 py-2"
          >
            <option value={1}>#1 প্রাচীন কেয়ার</option>
            {tenants
              .filter((t) => t.id !== 1)
              .map((t) => (
                <option key={t.id} value={t.id}>
                  #{t.id} {t.businessNameBn || t.businessName}
                </option>
              ))}
          </select>
          <span
            className={`px-3 py-1.5 rounded-xl text-xs font-bold ${
              masterKillSwitch
                ? 'bg-rose-600/20 text-rose-300 border border-rose-500/40'
                : 'bg-emerald-600/20 text-emerald-300 border border-emerald-500/40'
            }`}
          >
            {masterKillSwitch ? 'LOCKED (Kill Switch ON)' : 'SYSTEM ACTIVE'}
          </span>
        </div>
      </div>

      {/* Inline Feedback Banner */}
      {toast && (
        <div
          className={`rounded-2xl px-4 py-3 text-xs font-bold flex items-center justify-between border ${
            toast.type === 'ok'
              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
              : 'bg-rose-50 text-rose-800 border-rose-200'
          }`}
        >
          <span className="flex items-center gap-2">
            {toast.type === 'ok' ? <CheckCircle2 className="w-4 h-4" /> : <ShieldAlert className="w-4 h-4" />}
            {toast.text}
          </span>
          <button type="button" onClick={() => setToast(null)}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* 3-Layer Tab Switcher */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {[
          {
            id: 'super_admin' as LayerId,
            title: '১. Super Admin',
            sub: 'Tenants · Local Folder · Batch File · NDJSON',
            icon: Building2,
          },
          {
            id: 'ai_control' as LayerId,
            title: '২. AI Control Admin',
            sub: 'Live Inbox · API Key Vault · Knowledge Base',
            icon: Bot,
          },
          {
            id: 'kill_switch' as LayerId,
            title: '৩. Master Kill Switch',
            sub: 'এক সুইচে সব সার্ভিস ও সাব-সার্ভিস কন্ট্রোল',
            icon: Power,
          },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = layer === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setLayer(tab.id)}
              className={`text-left rounded-2xl p-4 border transition-all flex items-start gap-3 ${
                active
                  ? tab.id === 'kill_switch' && masterKillSwitch
                    ? 'bg-rose-700 text-white border-rose-700 shadow-lg'
                    : 'bg-[#8E1B31] text-white border-[#8E1B31] shadow-lg'
                  : 'bg-white text-slate-900 border-slate-200 hover:border-slate-300'
              }`}
            >
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                  active ? 'bg-white/20 text-white' : 'bg-slate-100 text-[#8E1B31]'
                }`}
              >
                <Icon className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-extrabold">{tab.title}</div>
                <div className={`text-[11px] mt-0.5 ${active ? 'text-white/85' : 'text-slate-500'}`}>
                  {tab.sub}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* ==================== LAYER 1: SUPER ADMIN ==================== */}
      {layer === 'super_admin' && (
        <div className="space-y-5">
          {/* Local Folder Picker + NDJSON Export */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                    <FolderOpen className="w-4 h-4 text-[#8E1B31]" /> Local Folder Picker
                  </h3>
                  <p className="text-xs text-slate-500">
                    কম্পিউটার বা ডিভাইসের লোকাল আর্কাইভ ফোল্ডার সিলেক্ট করে ফাইল তালিকা দেখুন।
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handlePickLocalFolder}
                  className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-[#8E1B31] text-white text-xs font-bold shrink-0"
                >
                  ফোল্ডার সিলেক্ট করুন
                </button>
              </div>
              <input
                ref={folderInputRef}
                type="file"
                webkitdirectory="true"
                multiple
                className="hidden"
                onChange={(e) => {
                  const files = Array.from(e.target.files || []);
                  if (files.length === 0) return;
                  const firstPath = (files[0] as File & { webkitRelativePath?: string }).webkitRelativePath || '';
                  setLocalFolderName(firstPath.split('/')[0] || 'নির্বাচিত ফোল্ডার');
                  setLocalFolderFiles(files.slice(0, 25).map((f) => `[ফাইল] ${f.name}`));
                  showToast('ok', `${files.length}টি ফাইলযুক্ত লোকাল ফোল্ডার পড়া হয়েছে।`);
                }}
              />
              {localFolderName ? (
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2">
                  <div className="text-xs font-bold text-slate-800">নির্বাচিত: {localFolderName}</div>
                  <div className="max-h-36 overflow-y-auto space-y-1 text-[11px] font-mono text-slate-600">
                    {localFolderFiles.map((n, i) => (
                      <div key={i} className="truncate">{n}</div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="border border-dashed border-slate-300 rounded-xl p-6 text-center text-xs text-slate-400">
                  এখনও কোনো লোকাল ফোল্ডার নির্বাচিত হয়নি।
                </div>
              )}
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                  <Archive className="w-4 h-4 text-[#0F766E]" /> NDJSON আর্কাইভ এক্সপোর্ট
                </h3>
                <p className="text-xs text-slate-500">
                  Tenants, কাস্টমার ব্যাচ রেকর্ড, চ্যাট ইনবক্স, নলেজ বেইজ ও সার্ভিস কন্ট্রোল এক ফাইলে ডাউনলোড করুন (কোনো API Key/Secret এক্সপোর্ট হবে না)।
                </p>
              </div>
              <button
                type="button"
                onClick={handleDownloadNdjson}
                className="w-full py-3 rounded-xl bg-[#0F766E] hover:bg-[#0D5C56] text-white text-xs font-bold flex items-center justify-center gap-2"
              >
                <Download className="w-4 h-4" />
                prachin360-archive-tenant-{tenantId}.ndjson ডাউনলোড করুন
              </button>
              <div className="text-[11px] text-slate-500 bg-slate-50 rounded-xl p-3 font-mono">
                সংরক্ষিত ফোল্ডার: data/customers/ · data/inbox/ · exports/ (Vite watcher থেকে সুরক্ষিত)
              </div>
            </div>
          </div>

          {/* Per-Customer ID + Batch File Upload */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
            <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
              <Upload className="w-4 h-4 text-[#8E1B31]" /> Per-Customer ID + Batch File সংরক্ষণ
            </h3>
            <form onSubmit={handleBatchUpload} className="grid grid-cols-1 md:grid-cols-4 gap-3">
              <input
                value={batchCustomerId}
                onChange={(e) => setBatchCustomerId(e.target.value)}
                placeholder="Customer ID (যেমন: CUST_1024)"
                className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-mono"
              />
              <input
                value={batchNote}
                onChange={(e) => setBatchNote(e.target.value)}
                placeholder="সংক্ষিপ্ত নোট (ঐচ্ছিক)"
                className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
              />
              <label className="rounded-xl border border-dashed border-slate-300 bg-slate-50 hover:bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-700 cursor-pointer flex items-center justify-center truncate">
                {selectedBatchFiles.length > 0
                  ? `${selectedBatchFiles.length}টি ফাইল নির্বাচিত`
                  : 'ব্যাচ ফাইল নির্বাচন করুন'}
                <input
                  type="file"
                  multiple
                  className="hidden"
                  onChange={(e) => setSelectedBatchFiles(Array.from(e.target.files || []))}
                />
              </label>
              <button
                type="submit"
                disabled={uploadingBatch}
                className="rounded-xl bg-[#8E1B31] hover:bg-[#751527] disabled:opacity-50 text-white text-xs font-bold px-4 py-2"
              >
                {uploadingBatch ? 'আপলোড হচ্ছে...' : 'ব্যাচ সংরক্ষণ করুন'}
              </button>
            </form>

            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 border-b border-slate-200">
                  <tr>
                    <th className="p-3">Customer ID</th>
                    <th className="p-3">ফাইল সংখ্যা</th>
                    <th className="p-3">সর্বশেষ ফাইলসমূহ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {customers.length === 0 ? (
                    <tr>
                      <td colSpan={3} className="p-4 text-center text-slate-400">
                        এখনও কোনো কাস্টমার ব্যাচ ফাইল সংরক্ষিত নেই।
                      </td>
                    </tr>
                  ) : (
                    customers.map((c) => (
                      <tr key={c.customerId}>
                        <td className="p-3 font-mono font-bold text-[#8E1B31]">{c.customerId}</td>
                        <td className="p-3 font-mono">{c.files.length}</td>
                        <td className="p-3 text-slate-600">
                          {c.files.slice(0, 3).map((f) => f.filename).join(', ') || '—'}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Tenants Table */}
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-slate-900">সক্রিয় Tenants ({tenants.length})</h3>
              <button
                type="button"
                onClick={loadLayer1}
                className="text-xs font-bold text-slate-600 hover:text-slate-900 flex items-center gap-1"
              >
                <RefreshCw className="w-3.5 h-3.5" /> রিফ্রেশ
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 border-b border-slate-200">
                  <tr>
                    <th className="p-3">ID</th>
                    <th className="p-3">প্রতিষ্ঠান</th>
                    <th className="p-3">Workspace Code</th>
                    <th className="p-3">ক্যাটাগরি</th>
                    <th className="p-3">স্ট্যাটাস</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {tenants.map((t) => (
                    <tr key={t.id}>
                      <td className="p-3 font-mono font-bold">#{t.id}</td>
                      <td className="p-3">
                        <div className="font-bold text-slate-900">{t.businessNameBn || t.businessName}</div>
                        <div className="text-[10px] text-slate-400">{t.slug}</div>
                      </td>
                      <td className="p-3 font-mono">{t.workspaceCode}</td>
                      <td className="p-3">{t.category}</td>
                      <td className="p-3">
                        <span className="px-2 py-0.5 rounded-lg bg-emerald-100 text-emerald-800 font-bold">
                          {t.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ==================== LAYER 2: AI CONTROL ADMIN ==================== */}
      {layer === 'ai_control' && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2 bg-white p-2 rounded-2xl border border-slate-200">
            {[
              { id: 'inbox' as AiSubTab, label: 'লাইভ ইনবক্স ও রিপ্লাই', icon: MessageSquare },
              { id: 'keys' as AiSubTab, label: 'Free/Custom API Key Vault', icon: KeyRound },
              { id: 'knowledge' as AiSubTab, label: 'AI Knowledge Base', icon: BookOpen },
            ].map((st) => {
              const Icon = st.icon;
              const active = aiTab === st.id;
              return (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setAiTab(st.id)}
                  className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition-colors ${
                    active ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  {st.label}
                </button>
              );
            })}
          </div>

          {/* Status Legend */}
          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            {(Object.keys(ADMIN_BADGE_CLASSES) as StyleTag[]).map((tag) => (
              <span key={tag} className={`px-2.5 py-1 rounded-lg font-bold ${ADMIN_BADGE_CLASSES[tag]}`}>
                {BADGE_LABEL[tag]} · {BADGE_BN[tag]}
              </span>
            ))}
          </div>

          {/* Sub-tab: Live Inbox */}
          {aiTab === 'inbox' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 min-h-[520px]">
              {/* Conversations List */}
              <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 flex flex-col overflow-hidden">
                <div className="p-3.5 border-b border-slate-200 flex items-center justify-between">
                  <span className="text-xs font-extrabold text-slate-900">কথোপকথন ({threads.length})</span>
                  <button
                    type="button"
                    onClick={loadInbox}
                    className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-600"
                    title="রিফ্রেশ"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="flex-1 overflow-y-auto divide-y divide-slate-100 max-h-[520px]">
                  {threads.length === 0 ? (
                    <div className="p-6 text-center text-xs text-slate-400">
                      এখনও কোনো চ্যাট থ্রেড নেই। কাস্টমার অ্যাপের "প্রাচীন এআই সহকারী" থেকে বার্তা পাঠালে এখানে দেখাবে।
                    </div>
                  ) : (
                    threads.map((th) => {
                      const isSel = activeConvId === th.conversation_id;
                      const badgeCls = ADMIN_BADGE_CLASSES[th.style_tag] || ADMIN_BADGE_CLASSES.HUMAN_STYLE_BN;
                      return (
                        <button
                          key={th.conversation_id}
                          type="button"
                          onClick={() => setActiveConvId(th.conversation_id)}
                          className={`w-full text-left p-3.5 space-y-1.5 transition-colors ${
                            isSel ? 'bg-rose-50 border-l-4 border-[#8E1B31]' : 'hover:bg-slate-50'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-slate-900 truncate">{th.customer_label}</span>
                            <span className="text-[10px] font-mono text-slate-400">{th.message_count}টি</span>
                          </div>
                          <p className="text-[11px] text-slate-500 line-clamp-2">{th.last_message}</p>
                          <div className="flex items-center justify-between gap-1">
                            <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${badgeCls}`}>
                              {th.style_tag}
                            </span>
                            <span className="text-[10px] font-mono text-slate-400 truncate max-w-[110px]">
                              {th.conversation_id}
                            </span>
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Active Thread + Human Reply Box */}
              <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200 flex flex-col overflow-hidden">
                <div className="p-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-extrabold text-slate-900 font-mono">
                      {activeConvId ? `থ্রেড: ${activeConvId}` : 'একটি কথোপকথন নির্বাচন করুন'}
                    </div>
                    <div className="text-[10px] text-slate-500">Tenant #{tenantId} · একই conversation_id ও tenant_id-এ সংরক্ষিত</div>
                  </div>
                  {activeConvId && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(Object.keys(ADMIN_BADGE_CLASSES) as StyleTag[]).map((tag) => (
                        <button
                          key={tag}
                          type="button"
                          onClick={() => handleChangeStatus(tag)}
                          className={`px-2 py-1 rounded-lg text-[10px] font-bold border transition-all ${
                            activeStatus === tag
                              ? `${ADMIN_BADGE_CLASSES[tag]} border-current`
                              : 'bg-slate-50 text-slate-500 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          {tag}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-50 max-h-[380px]">
                  {messages.length === 0 ? (
                    <div className="text-center text-xs text-slate-400 py-10">
                      বাম দিক থেকে একটি কথোপকথন নির্বাচন করুন।
                    </div>
                  ) : (
                    messages.map((m) => (
                      <div
                        key={m.id}
                        className={`flex ${
                          m.senderType === 'customer'
                            ? 'justify-start'
                            : m.senderType === 'system'
                              ? 'justify-center'
                              : 'justify-end'
                        }`}
                      >
                        <div
                          className={`max-w-[82%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap ${
                            m.senderType === 'customer'
                              ? 'bg-white border border-slate-200 text-slate-900'
                              : m.senderType === 'human_agent'
                                ? 'bg-blue-700 text-white'
                                : m.senderType === 'system'
                                  ? 'bg-slate-200 text-slate-700 text-[10px] font-semibold'
                                  : 'bg-emerald-700 text-white'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-3 text-[10px] opacity-80 mb-1 font-bold">
                            <span>
                              {m.senderType === 'human_agent' && <UserCheck className="w-3 h-3 inline mr-1" />}
                              {m.senderName}
                            </span>
                            <span>{m.styleTag}</span>
                          </div>
                          {m.text}
                        </div>
                      </div>
                    ))
                  )}
                </div>

                <form onSubmit={handleSendAdminReply} className="p-3 border-t border-slate-200 flex gap-2 bg-white">
                  <input
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    disabled={!activeConvId}
                    placeholder="মানব অপারেটর (Admin) হিসেবে রিপ্লাই লিখুন..."
                    className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                  />
                  <button
                    type="submit"
                    disabled={!activeConvId || sendingReply || !replyText.trim()}
                    className="px-4 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5"
                  >
                    <Send className="w-3.5 h-3.5" />
                    রিপ্লাই
                  </button>
                </form>
              </div>
            </div>
          )}

          {/* Sub-tab: Free/Custom API Key Vault */}
          {aiTab === 'keys' && (
            <div className="space-y-4">
              <form onSubmit={handleSaveKey} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
                <h3 className="text-sm font-extrabold text-slate-900">নতুন ফ্রি / কাস্টম API Key যুক্ত করুন (এনক্রিপ্টেড)</h3>
                <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                  <select
                    value={keyForm.provider}
                    onChange={(e) => setKeyForm({ ...keyForm, provider: e.target.value })}
                    className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
                  >
                    <option value="gemini">Google Gemini / AI Studio</option>
                    <option value="openai">ChatGPT / OpenAI</option>
                    <option value="openrouter">OpenRouter</option>
                    <option value="custom">Custom Provider</option>
                  </select>
                  <input
                    value={keyForm.label}
                    onChange={(e) => setKeyForm({ ...keyForm, label: e.target.value })}
                    placeholder="Label (যেমন: Gemini Free #1)"
                    className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
                    required
                  />
                  <input
                    value={keyForm.model_name}
                    onChange={(e) => setKeyForm({ ...keyForm, model_name: e.target.value })}
                    placeholder="Model Name"
                    className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-mono"
                    required
                  />
                  <input
                    type="password"
                    value={keyForm.api_key}
                    onChange={(e) => setKeyForm({ ...keyForm, api_key: e.target.value })}
                    placeholder="API Key (এনক্রিপ্ট করে সংরক্ষিত হবে)"
                    className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-mono"
                    required
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <div className="flex items-center gap-4 text-xs">
                    <label className="inline-flex items-center gap-1.5 font-semibold">
                      <input
                        type="checkbox"
                        checked={keyForm.is_free_tier}
                        onChange={(e) => setKeyForm({ ...keyForm, is_free_tier: e.target.checked })}
                      />
                      Free Tier
                    </label>
                    <label className="inline-flex items-center gap-1.5 font-semibold">
                      <input
                        type="checkbox"
                        checked={keyForm.is_active}
                        onChange={(e) => setKeyForm({ ...keyForm, is_active: e.target.checked })}
                      />
                      সরাসরি সক্রিয় করুন
                    </label>
                  </div>
                  <button
                    type="submit"
                    className="px-5 py-2 rounded-xl bg-[#8E1B31] hover:bg-[#751527] text-white text-xs font-bold flex items-center gap-1.5"
                  >
                    <Plus className="w-3.5 h-3.5" /> Vault-এ সংরক্ষণ করুন
                  </button>
                </div>
              </form>

              <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 border-b border-slate-200">
                    <tr>
                      <th className="p-3">Provider</th>
                      <th className="p-3">Label / Model</th>
                      <th className="p-3">Key Hint</th>
                      <th className="p-3">Tier</th>
                      <th className="p-3">স্ট্যাটাস</th>
                      <th className="p-3 text-right">অ্যাকশন</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {keys.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="p-5 text-center text-slate-400">
                          কোনো কাস্টম API Key সংরক্ষিত নেই (ডিফল্ট সার্ভার কি ব্যবহার হচ্ছে)।
                        </td>
                      </tr>
                    ) : (
                      keys.map((k) => (
                        <tr key={k.id}>
                          <td className="p-3 font-bold uppercase">{k.provider}</td>
                          <td className="p-3">
                            <div className="font-bold">{k.label}</div>
                            <div className="text-[10px] font-mono text-slate-500">{k.modelName}</div>
                          </td>
                          <td className="p-3 font-mono font-bold text-slate-700">{k.keyHint || '••••'}</td>
                          <td className="p-3">{k.isFreeTier ? 'Free' : 'Paid'}</td>
                          <td className="p-3">
                            <span
                              className={`px-2 py-0.5 rounded-lg font-bold ${
                                k.isActive ? 'bg-green-100 text-green-800' : 'bg-slate-100 text-slate-500'
                              }`}
                            >
                              {k.isActive ? 'সক্রিয়' : 'নিষ্ক্রিয়'}
                            </span>
                          </td>
                          <td className="p-3 text-right space-x-2 whitespace-nowrap">
                            {!k.isActive && (
                              <button
                                type="button"
                                onClick={() => handleActivateKey(k.id)}
                                className="px-2.5 py-1 rounded-lg bg-slate-900 text-white font-bold text-[11px]"
                              >
                                সক্রিয় করুন
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleDeleteKey(k.id)}
                              className="p-1.5 rounded-lg bg-rose-50 text-rose-700 hover:bg-rose-100"
                              title="মুছে ফেলুন"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Sub-tab: Knowledge Base */}
          {aiTab === 'knowledge' && (
            <div className="space-y-4">
              <form onSubmit={handleSaveKnowledge} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
                <h3 className="text-sm font-extrabold text-slate-900">
                  {editingKbId ? 'নলেজ বেইজ সম্পাদনা করুন' : 'নতুন AI Knowledge / Training Data যোগ করুন'}
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <input
                    value={kbForm.title}
                    onChange={(e) => setKbForm({ ...kbForm, title: e.target.value })}
                    placeholder="শিরোনাম (যেমন: ডাই কেয়ার প্লাস গাইড)"
                    className="md:col-span-2 rounded-xl border border-slate-200 px-3 py-2 text-xs"
                    required
                  />
                  <select
                    value={kbForm.category}
                    onChange={(e) => setKbForm({ ...kbForm, category: e.target.value })}
                    className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
                  >
                    <option value="supplement">Supplement Guide</option>
                    <option value="chamber">Chamber Rules</option>
                    <option value="faq">FAQ</option>
                    <option value="policy">Policy</option>
                    <option value="general">General / PDF Summary</option>
                  </select>
                </div>
                <textarea
                  value={kbForm.content}
                  onChange={(e) => setKbForm({ ...kbForm, content: e.target.value })}
                  rows={4}
                  placeholder="PDF সারাংশ, FAQ, পণ্যের তথ্য বা চেম্বারের নিয়মাবলি লিখুন..."
                  className="w-full rounded-xl border border-slate-200 p-3 text-xs"
                  required
                />
                <div className="flex items-center justify-end gap-2">
                  {editingKbId && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingKbId(null);
                        setKbForm({ title: '', category: 'supplement', source_type: 'text', content: '', is_active: true });
                      }}
                      className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold"
                    >
                      বাতিল
                    </button>
                  )}
                  <button
                    type="submit"
                    className="px-5 py-2 rounded-xl bg-[#0F766E] hover:bg-[#0D5C56] text-white text-xs font-bold"
                  >
                    {editingKbId ? 'আপডেট করুন' : 'নলেজ বেইজে যোগ করুন'}
                  </button>
                </div>
              </form>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {knowledge.length === 0 ? (
                  <div className="md:col-span-2 bg-white rounded-2xl border border-slate-200 p-6 text-center text-xs text-slate-400">
                    এখনও কোনো নলেজ এন্ট্রি নেই।
                  </div>
                ) : (
                  knowledge.map((kb) => (
                    <div key={kb.id} className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-xs font-extrabold text-slate-900">{kb.title}</div>
                          <div className="text-[10px] text-slate-500 uppercase font-mono">{kb.category}</div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleToggleKnowledge(kb.id)}
                          className={`px-2 py-0.5 rounded-lg text-[10px] font-bold ${
                            kb.isActive ? 'bg-green-100 text-green-800' : 'bg-slate-100 text-slate-500'
                          }`}
                        >
                          {kb.isActive ? 'সক্রিয়' : 'বন্ধ'}
                        </button>
                      </div>
                      <p className="text-xs text-slate-600 line-clamp-3 whitespace-pre-wrap">{kb.content}</p>
                      <div className="flex items-center justify-end gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingKbId(kb.id);
                            setKbForm({
                              title: kb.title,
                              category: kb.category,
                              source_type: kb.sourceType,
                              content: kb.content,
                              is_active: kb.isActive,
                            });
                          }}
                          className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 text-[11px] font-bold flex items-center gap-1"
                        >
                          <Edit3 className="w-3 h-3" /> এডিট
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteKnowledge(kb.id)}
                          className="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 text-[11px] font-bold flex items-center gap-1"
                        >
                          <Trash2 className="w-3 h-3" /> মুছুন
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ==================== LAYER 3: MASTER KILL SWITCH & SERVICE CONTROLLER ==================== */}
      {layer === 'kill_switch' && (
        <div className="space-y-5">
          {/* Master Switch Card */}
          <div
            className={`rounded-3xl border p-6 flex flex-col md:flex-row md:items-center justify-between gap-4 ${
              masterKillSwitch
                ? 'bg-rose-950 border-rose-700 text-white'
                : 'bg-white border-slate-200 text-slate-900'
            }`}
          >
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider">
                <Power className={`w-4 h-4 ${masterKillSwitch ? 'text-rose-400' : 'text-emerald-600'}`} />
                Master Kill Switch (সব আইকন ও সার্ভিস)
              </div>
              <h3 className="text-lg font-extrabold">
                {masterKillSwitch
                  ? 'সিস্টেম বর্তমানে LOCKED — সব আইকন ও সার্ভিস বন্ধ রয়েছে'
                  : 'সিস্টেম বর্তমানে চালু — সব সক্রিয় সার্ভিস স্বাভাবিকভাবে চলছে'}
              </h3>
              <p className={`text-xs ${masterKillSwitch ? 'text-rose-200' : 'text-slate-500'}`}>
                কোনো ডাটাবেস রেকর্ড বা পুরোনো সেটিংস মুছে যাবে না। এক সুইচেই সব চালু বা বন্ধ করা যাবে।
              </p>
            </div>

            {!confirmKill ? (
              <button
                type="button"
                onClick={() =>
                  masterKillSwitch ? handleToggleKillSwitch(false) : setConfirmKill(true)
                }
                className={`px-6 py-3.5 rounded-2xl text-xs font-extrabold shrink-0 transition-all shadow-lg ${
                  masterKillSwitch
                    ? 'bg-emerald-500 hover:bg-emerald-600 text-white'
                    : 'bg-rose-600 hover:bg-rose-700 text-white'
                }`}
              >
                {masterKillSwitch ? 'সব সার্ভিস পুনরায় চালু করুন' : 'এক সুইচে সব বন্ধ করুন'}
              </button>
            ) : (
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleToggleKillSwitch(true)}
                  className="px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold"
                >
                  নিশ্চিত: সব বন্ধ করুন
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmKill(false)}
                  className="px-4 py-2.5 rounded-xl bg-slate-200 text-slate-800 text-xs font-bold"
                >
                  বাতিল
                </button>
              </div>
            )}
          </div>

          {/* Per-Sub-Service Edit & Toggle */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                <Sliders className="w-4 h-4 text-[#8E1B31]" /> প্রতিটি সাব-সার্ভিসের Edit ও Toggle ({services.length})
              </h3>
              <button
                type="button"
                onClick={loadServices}
                className="text-xs font-bold text-slate-600 hover:text-slate-900 flex items-center gap-1"
              >
                <RefreshCw className="w-3.5 h-3.5" /> রিফ্রেশ
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {services.map((svc) => {
                const isEditing = editingServiceKey === svc.featureKey;
                return (
                  <div
                    key={svc.featureKey}
                    className={`rounded-2xl border p-4 space-y-3 ${
                      svc.enabled ? 'border-slate-200 bg-white' : 'border-rose-200 bg-rose-50/40'
                    }`}
                  >
                    {!isEditing ? (
                      <>
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-xs font-extrabold text-slate-900 truncate">{svc.labelBn}</div>
                            <div className="text-[10px] font-mono text-slate-500">
                              {svc.featureKey} · {svc.category}
                            </div>
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded-lg text-[10px] font-bold shrink-0 ${
                              svc.enabled ? 'bg-green-100 text-green-800' : 'bg-rose-100 text-rose-800'
                            }`}
                          >
                            {svc.enabled ? 'ON' : 'OFF'}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600">{svc.description || '—'}</p>
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleToggleService(svc, { enabled: !svc.rawEnabled })}
                              className={`px-3 py-1.5 rounded-xl text-[11px] font-bold ${
                                svc.rawEnabled
                                  ? 'bg-slate-900 text-white'
                                  : 'bg-emerald-600 text-white'
                              }`}
                            >
                              {svc.rawEnabled ? 'বন্ধ করুন' : 'চালু করুন'}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handleToggleService(svc, { maintenanceMode: !svc.maintenanceMode })
                              }
                              className={`px-3 py-1.5 rounded-xl text-[11px] font-bold border ${
                                svc.maintenanceMode
                                  ? 'bg-amber-100 text-amber-800 border-amber-300'
                                  : 'bg-white text-slate-600 border-slate-200'
                              }`}
                            >
                              {svc.maintenanceMode ? 'Maintenance ON' : 'Maintenance OFF'}
                            </button>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingServiceKey(svc.featureKey);
                              setServiceDraft({
                                label: svc.label,
                                labelBn: svc.labelBn,
                                description: svc.description,
                              });
                            }}
                            className="px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold flex items-center gap-1"
                          >
                            <Edit3 className="w-3 h-3" /> Edit
                          </button>
                        </div>
                      </>
                    ) : (
                      <div className="space-y-2.5">
                        <input
                          value={serviceDraft.labelBn}
                          onChange={(e) => setServiceDraft({ ...serviceDraft, labelBn: e.target.value })}
                          placeholder="বাংলা নাম"
                          className="w-full rounded-xl border border-slate-200 px-3 py-1.5 text-xs"
                        />
                        <input
                          value={serviceDraft.label}
                          onChange={(e) => setServiceDraft({ ...serviceDraft, label: e.target.value })}
                          placeholder="English Label"
                          className="w-full rounded-xl border border-slate-200 px-3 py-1.5 text-xs"
                        />
                        <textarea
                          value={serviceDraft.description}
                          onChange={(e) => setServiceDraft({ ...serviceDraft, description: e.target.value })}
                          rows={2}
                          placeholder="বিবরণ"
                          className="w-full rounded-xl border border-slate-200 px-3 py-1.5 text-xs"
                        />
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingServiceKey(null)}
                            className="px-3 py-1.5 rounded-xl bg-slate-100 text-slate-700 text-[11px] font-bold"
                          >
                            বাতিল
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleService(svc, serviceDraft)}
                            className="px-3 py-1.5 rounded-xl bg-[#0F766E] text-white text-[11px] font-bold flex items-center gap-1"
                          >
                            <Check className="w-3 h-3" /> সেভ
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
