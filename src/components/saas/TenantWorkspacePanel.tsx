import React, { useCallback, useEffect, useState } from 'react';
import {
  Bell,
  Bot,
  Check,
  Copy,
  Download,
  Globe,
  Inbox,
  Play,
  Plus,
  Send,
  Trash2,
  Users,
  Wallet,
  Workflow,
  CreditCard,
} from 'lucide-react';
import {
  saasFetch,
  type PlanDTO,
  type SaasContextDTO,
  type TenantDTO,
  type UsageLedgerDTO,
  type UsageWalletDTO,
} from './saasTypes.ts';

interface TenantWorkspacePanelProps {
  ctx: SaasContextDTO;
  tenant: TenantDTO | null;
  settings: Record<string, unknown> | null;
  subscription: Record<string, unknown> | null;
  guestId: string;
  onRefreshContext: () => void;
}

type TenantTab = 'wallet' | 'agent' | 'inbox' | 'chatbots' | 'automations' | 'team' | 'subscription';

export function TenantWorkspacePanel({
  ctx,
  tenant,
  settings,
  subscription,
  guestId,
  onRefreshContext,
}: TenantWorkspacePanelProps) {
  const [tab, setTab] = useState<TenantTab>('wallet');
  const [notice, setNotice] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Wallet
  const [wallet, setWallet] = useState<UsageWalletDTO | null>(null);
  const [ledger, setLedger] = useState<UsageLedgerDTO[]>([]);
  const [dailyCredits, setDailyCredits] = useState(0);
  const [monthlyCredits, setMonthlyCredits] = useState(0);

  // AI Agent & KB
  const [agentName, setAgentName] = useState('');
  const [agentIdentity, setAgentIdentity] = useState('');
  const [agentLang, setAgentLang] = useState<'bn' | 'en' | 'bn_en_mix'>('bn_en_mix');
  const [agentInstr, setAgentInstr] = useState('');
  const [handoffRules, setHandoffRules] = useState('');
  const [kbList, setKbList] = useState<Array<{ id: number; title: string; category: string; content: string }>>([]);
  const [kbTitle, setKbTitle] = useState('');
  const [kbCat, setKbCat] = useState('faq');
  const [kbContent, setKbContent] = useState('');
  const [testPrompt, setTestPrompt] = useState('');
  const [testReply, setTestReply] = useState('');
  const [testLoading, setTestLoading] = useState(false);

  // Channels & Inbox
  const [channels, setChannels] = useState<Array<Record<string, unknown>>>([]);
  const [chType, setChType] = useState('whatsapp');
  const [chName, setChName] = useState('');
  const [chExtId, setChExtId] = useState('');
  const [chToken, setChToken] = useState('');
  const [conversations, setConversations] = useState<Array<Record<string, unknown>>>([]);
  const [leads, setLeads] = useState<Array<Record<string, unknown>>>([]);

  // Chatbots
  const [chatbots, setChatbots] = useState<Array<Record<string, unknown>>>([]);
  const [botName, setBotName] = useState('');
  const [botDomains, setBotDomains] = useState('localhost, prachin360.com');
  const [botWelcome, setBotWelcome] = useState('আসসালামু আলাইকুম! কীভাবে সাহায্য করতে পারি?');
  const [copiedId, setCopiedId] = useState<number | null>(null);

  // Automations & Reminders
  const [automations, setAutomations] = useState<Array<Record<string, unknown>>>([]);
  const [autoRuns, setAutoRuns] = useState<Array<Record<string, unknown>>>([]);
  const [reminders, setReminders] = useState<Array<Record<string, unknown>>>([]);
  const [autoName, setAutoName] = useState('');
  const [autoTrigger, setAutoTrigger] = useState('new_message');
  const [autoAction, setAutoAction] = useState('create_lead');
  const [remTitle, setRemTitle] = useState('');

  // Team
  const [members, setMembers] = useState<Array<Record<string, unknown>>>([]);
  const [empName, setEmpName] = useState('');
  const [empEmail, setEmpEmail] = useState('');
  const [empRole, setEmpRole] = useState('customer_support_agent');

  // Plans & Invoices
  const [plans, setPlans] = useState<PlanDTO[]>([]);
  const [invoices, setInvoices] = useState<Array<Record<string, unknown>>>([]);
  const [trxId, setTrxId] = useState('');

  const flash = (msg: string, isErr = false) => {
    if (isErr) {
      setErrorMsg(msg);
      setNotice('');
    } else {
      setNotice(msg);
      setErrorMsg('');
    }
  };

  const loadWorkspace = useCallback(async () => {
    try {
      const [wRes, aRes, cRes, iRes, bRes, auRes, rRes, mRes, pRes, invRes] = await Promise.all([
        saasFetch('/usage/wallet', { tenantId: ctx.tenantId, guestId }),
        saasFetch('/agent/settings', { tenantId: ctx.tenantId, guestId }),
        saasFetch('/channels', { tenantId: ctx.tenantId, guestId }),
        saasFetch('/inbox/conversations', { tenantId: ctx.tenantId, guestId }),
        saasFetch('/chatbots', { tenantId: ctx.tenantId, guestId }),
        saasFetch('/automations', { tenantId: ctx.tenantId, guestId }),
        saasFetch('/reminders', { tenantId: ctx.tenantId, guestId }),
        saasFetch('/members', { tenantId: ctx.tenantId, guestId }),
        saasFetch('/plans', { tenantId: ctx.tenantId, guestId }),
        saasFetch('/billing/invoices', { tenantId: ctx.tenantId, guestId }),
      ]);
      setWallet(wRes.wallet || null);
      setLedger(wRes.ledger || []);
      setDailyCredits(wRes.dailyCredits || 0);
      setMonthlyCredits(wRes.monthlyCredits || 0);
      if (aRes.settings) {
        setAgentName(aRes.settings.agentName || '');
        setAgentIdentity(aRes.settings.businessIdentity || '');
        setAgentLang(aRes.settings.language || 'bn_en_mix');
        setAgentInstr(aRes.settings.businessInstructions || '');
        setHandoffRules(aRes.settings.humanHandoffRules || '');
      }
      setKbList(aRes.knowledgeBase || []);
      setChannels(cRes.channels || []);
      setConversations(iRes.conversations || []);
      setLeads(iRes.leads || []);
      setChatbots(bRes.chatbots || []);
      setAutomations(auRes.automations || []);
      setAutoRuns(auRes.runs || []);
      setReminders(rRes.reminders || []);
      setMembers(mRes.members || []);
      setPlans(pRes.plans || []);
      setInvoices(invRes.invoices || []);
    } catch (err) {
      flash(err instanceof Error ? err.message : 'ওয়ার্কস্পেস তথ্য লোড করা যায়নি।', true);
    }
  }, [ctx.tenantId, guestId]);

  useEffect(() => {
    loadWorkspace();
  }, [loadWorkspace]);

  const handleSaveAgent = async () => {
    try {
      await saasFetch('/agent/settings', {
        method: 'PUT',
        tenantId: ctx.tenantId,
        guestId,
        body: { agentName, businessIdentity: agentIdentity, language: agentLang, businessInstructions: agentInstr, humanHandoffRules: handoffRules },
      });
      flash('Tenant AI Agent সেটিংস সেভ হয়েছে।');
    } catch (err) {
      flash(err instanceof Error ? err.message : 'সেটিংস সেভ করা যায়নি।', true);
    }
  };

  const handleAddKb = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await saasFetch('/agent/kb', {
        method: 'POST',
        tenantId: ctx.tenantId,
        guestId,
        body: { title: kbTitle, category: kbCat, content: kbContent },
      });
      setKbTitle('');
      setKbContent('');
      flash('নলেজ বেস এন্ট্রি যুক্ত হয়েছে।');
      loadWorkspace();
    } catch (err) {
      flash(err instanceof Error ? err.message : 'নলেজ বেস যোগ করা যায়নি।', true);
    }
  };

  const handleDeleteKb = async (id: number) => {
    try {
      await saasFetch(`/agent/kb/${id}`, { method: 'DELETE', tenantId: ctx.tenantId, guestId });
      loadWorkspace();
    } catch (err) {
      flash(err instanceof Error ? err.message : 'মুছে ফেলা যায়নি।', true);
    }
  };

  const handleTestAi = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!testPrompt.trim()) return;
    setTestLoading(true);
    setTestReply('');
    try {
      const res = await saasFetch('/ai/route', {
        method: 'POST',
        tenantId: ctx.tenantId,
        guestId,
        body: { prompt: testPrompt, taskType: 'chat_message' },
      });
      setTestReply(`[${res.provider}/${res.model} · ${res.totalTokens} tok · ${res.latencyMs}ms]\n\n${res.reply}`);
      loadWorkspace();
    } catch (err) {
      setTestReply(err instanceof Error ? err.message : 'AI অনুরোধ ব্যর্থ হয়েছে।');
    } finally {
      setTestLoading(false);
    }
  };

  const handleAddChannel = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await saasFetch('/channels', {
        method: 'POST',
        tenantId: ctx.tenantId,
        guestId,
        body: { channelType: chType, accountName: chName, externalAccountId: chExtId, accessToken: chToken },
      });
      setChName('');
      setChExtId('');
      setChToken('');
      flash(`চ্যানেল সংযুক্ত হয়েছে। টোকেন AES-256-GCM এনক্রিপ্টেড রাখা হয়েছে। Webhook Secret: ${res.oneTimeWebhookSecret}`);
      loadWorkspace();
    } catch (err) {
      flash(err instanceof Error ? err.message : 'চ্যানেল যোগ করা যায়নি।', true);
    }
  };

  const handleAddChatbot = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await saasFetch('/chatbots', {
        method: 'POST',
        tenantId: ctx.tenantId,
        guestId,
        body: { name: botName, allowedDomains: botDomains, welcomeMessage: botWelcome },
      });
      setBotName('');
      flash('নতুন ওয়েবসাইট চ্যাটবট তৈরি হয়েছে। নিচের Embed Script কপি করে আপনার সাইটে বসান।');
      loadWorkspace();
    } catch (err) {
      flash(err instanceof Error ? err.message : 'চ্যাটবট তৈরি করা যায়নি।', true);
    }
  };

  const handleAddAutomation = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await saasFetch('/automations', {
        method: 'POST',
        tenantId: ctx.tenantId,
        guestId,
        body: { name: autoName, triggerType: autoTrigger, actionType: autoAction },
      });
      setAutoName('');
      flash('অটোমেশন ওয়ার্কফ্লো যুক্ত হয়েছে।');
      loadWorkspace();
    } catch (err) {
      flash(err instanceof Error ? err.message : 'অটোমেশন যোগ করা যায়নি।', true);
    }
  };

  const handleTestTrigger = async (triggerType: string) => {
    try {
      const res = await saasFetch('/automations/trigger', {
        method: 'POST',
        tenantId: ctx.tenantId,
        guestId,
        body: { triggerType, eventId: `ui_${Date.now()}`, payload: { customerName: 'Demo Lead', message: 'Price inquiry' } },
      });
      flash(`Triggered ${res.summary.triggered}, Completed ${res.summary.completed}, Skipped Dup ${res.summary.skippedDuplicate}.`);
      loadWorkspace();
    } catch (err) {
      flash(err instanceof Error ? err.message : 'ট্রিগার চালানো যায়নি।', true);
    }
  };

  const handleAddReminder = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await saasFetch('/reminders', {
        method: 'POST',
        tenantId: ctx.tenantId,
        guestId,
        body: { title: remTitle, reminderType: 'follow_up' },
      });
      setRemTitle('');
      loadWorkspace();
    } catch (err) {
      flash(err instanceof Error ? err.message : 'রিমাইন্ডার তৈরি করা যায়নি।', true);
    }
  };

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await saasFetch('/members', {
        method: 'POST',
        tenantId: ctx.tenantId,
        guestId,
        body: { displayName: empName, email: empEmail, roleKey: empRole },
      });
      setEmpName('');
      setEmpEmail('');
      flash('নতুন কর্মী সফলভাবে ওয়ার্কস্পেসে যুক্ত হয়েছে।');
      loadWorkspace();
    } catch (err) {
      flash(err instanceof Error ? err.message : 'কর্মী যোগ করা যায়নি।', true);
    }
  };

  const handleSubscribe = async (planSlug: string) => {
    try {
      const res = await saasFetch('/subscription/subscribe', {
        method: 'POST',
        tenantId: ctx.tenantId,
        guestId,
        body: { planSlug, billingCycle: 'monthly' },
      });
      flash(res.message || 'সাবস্ক্রিপশন অনুরোধ জমা হয়েছে।');
      loadWorkspace();
      onRefreshContext();
    } catch (err) {
      flash(err instanceof Error ? err.message : 'প্ল্যান পরিবর্তন করা যায়নি।', true);
    }
  };

  const handleExport = async () => {
    try {
      const data = await saasFetch('/tenants/export', { method: 'POST', tenantId: ctx.tenantId, guestId });
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `${ctx.tenantSlug}-workspace-export.json`;
      a.click();
      flash('ওয়ার্কস্পেস ডেটা আর্কাইভ ডাউনলোড হয়েছে।');
    } catch (err) {
      flash(err instanceof Error ? err.message : 'ডেটা এক্সপোর্ট করা যায়নি।', true);
    }
  };

  const handleSubmitPayment = async (invoiceId: number) => {
    if (!trxId.trim()) {
      flash('পেমেন্ট TrxID লিখুন।', true);
      return;
    }
    try {
      await saasFetch('/billing/payments/submit', {
        method: 'POST',
        tenantId: ctx.tenantId,
        guestId,
        body: { invoiceId, gateway: 'bkash', transactionId: trxId },
      });
      setTrxId('');
      flash('পেমেন্ট জমা হয়েছে। Platform Owner যাচাই সম্পন্ন হলেই প্ল্যান সক্রিয় হবে।');
      loadWorkspace();
    } catch (err) {
      flash(err instanceof Error ? err.message : 'পেমেন্ট জমা দেওয়া যায়নি।', true);
    }
  };

  const tabs: Array<[TenantTab, string, React.ComponentType<{ className?: string }>]> = [
    ['wallet', 'AI Wallet & Reports', Wallet],
    ['agent', 'AI Agent & KB', Bot],
    ['inbox', `Omnichannel (${conversations.length})`, Inbox],
    ['chatbots', `Chatbots (${chatbots.length})`, Globe],
    ['automations', 'Automations & Reminders', Workflow],
    ['team', `Team (${members.length})`, Users],
    ['subscription', 'Plan & Export', CreditCard],
  ];

  return (
    <div className="space-y-5">
      {/* Tenant Workspace Identity Bar */}
      <div className="bg-gradient-to-r from-[#0F766E] to-[#115E59] text-white rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">{tenant?.businessName || `Tenant #${ctx.tenantId}`}</h2>
          <p className="text-xs text-teal-100 font-mono">
            Tenant #{ctx.tenantId} · Code: {tenant?.workspaceCode} · Role: {ctx.roleName} · Brand: {String(settings?.customBrandName || 'Default')}
          </p>
        </div>
        <button type="button" onClick={handleExport} className="px-3.5 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap">
          <Download className="w-3.5 h-3.5" /> Export Data
        </button>
      </div>

      {/* Tabs */}
      <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-1">
        {tabs.map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition-colors ${
              tab === id ? 'bg-[#0F766E] text-white' : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Icon className="w-3.5 h-3.5" /> {label}
          </button>
        ))}
      </div>

      {notice && <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-xl px-4 py-2.5 text-xs font-medium">{notice}</div>}
      {errorMsg && <div className="bg-rose-50 border border-rose-200 text-rose-900 rounded-xl px-4 py-2.5 text-xs font-medium">{errorMsg}</div>}

      {/* 1. AI USAGE WALLET & LEDGER */}
      {tab === 'wallet' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white rounded-2xl border border-slate-200 p-4">
              <p className="text-xs text-slate-500">Text Credits Balance</p>
              <p className="text-2xl font-bold font-mono tabular-nums text-[#0F766E] mt-1">{wallet?.textCreditsBalance?.toLocaleString('en-US') ?? 0}</p>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-4">
              <p className="text-xs text-slate-500">Image / Voice Credits</p>
              <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">{wallet?.imageCreditsBalance ?? 0} / {wallet?.voiceCreditsBalance ?? 0}</p>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-4">
              <p className="text-xs text-slate-500">Today / Month Used</p>
              <p className="text-2xl font-bold font-mono tabular-nums text-[#8E1B31] mt-1">{dailyCredits} / {monthlyCredits}</p>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-4">
              <p className="text-xs text-slate-500">Est. Cost (USD)</p>
              <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">${wallet?.totalEstimatedCostUsd ?? '0.000000'}</p>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
            <div className="p-4 border-b border-slate-100 font-bold text-sm">Isolated AI Usage Ledger (Tenant #{ctx.tenantId})</div>
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b text-slate-500">
                <tr>
                  <th className="px-4 py-2.5">Provider / Model</th>
                  <th className="px-4 py-2.5">Task</th>
                  <th className="px-4 py-2.5">Tokens / Credits</th>
                  <th className="px-4 py-2.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {ledger.length === 0 ? (
                  <tr><td colSpan={4} className="px-4 py-6 text-center text-slate-500">এই টেন্যান্টের কোনো AI কল লগ নেই।</td></tr>
                ) : (
                  ledger.map((l) => (
                    <tr key={l.id}>
                      <td className="px-4 py-2.5 font-mono">{l.provider} / {l.model}</td>
                      <td className="px-4 py-2.5">{l.taskType}</td>
                      <td className="px-4 py-2.5 font-mono">{l.totalTokens} tok · {l.creditsConsumed} cr</td>
                      <td className="px-4 py-2.5 font-semibold text-[10px] uppercase">{l.status}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 2. TENANT AI AGENT & KNOWLEDGE BASE */}
      {tab === 'agent' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">Tenant-Specific AI Agent Settings</h3>
            <input value={agentName} onChange={(e) => setAgentName(e.target.value)} placeholder="AI Agent Name" className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs" />
            <input value={agentIdentity} onChange={(e) => setAgentIdentity(e.target.value)} placeholder="Business Identity" className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs" />
            <select value={agentLang} onChange={(e) => setAgentLang(e.target.value as 'bn' | 'en' | 'bn_en_mix')} className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs bg-white">
              <option value="bn">বাংলা মাত্র (BN)</option>
              <option value="en">English Only (EN)</option>
              <option value="bn_en_mix">বাংলা + ইংলিশ মিক্স (BN+EN)</option>
            </select>
            <textarea rows={3} value={agentInstr} onChange={(e) => setAgentInstr(e.target.value)} placeholder="Business Instructions" className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs" />
            <textarea rows={2} value={handoffRules} onChange={(e) => setHandoffRules(e.target.value)} placeholder="Human Handoff Rules" className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs" />
            <button type="button" onClick={handleSaveAgent} className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold">Save AI Configuration</button>

            <div className="pt-4 border-t border-slate-100 space-y-2">
              <h4 className="text-xs font-bold text-slate-900">Test Smart AI Router (Isolated Context)</h4>
              <form onSubmit={handleTestAi} className="flex gap-2">
                <input value={testPrompt} onChange={(e) => setTestPrompt(e.target.value)} placeholder="Ask something using this tenant KB..." className="flex-1 border border-slate-300 rounded-xl px-3 py-2 text-xs" />
                <button type="submit" disabled={testLoading} className="px-3.5 py-2 rounded-xl bg-[#0F766E] text-white text-xs font-bold flex items-center gap-1">
                  <Send className="w-3.5 h-3.5" /> {testLoading ? '...' : 'Ask'}
                </button>
              </form>
              {testReply && <pre className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs whitespace-pre-wrap leading-relaxed font-sans">{testReply}</pre>}
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">Isolated Knowledge Base ({kbList.length})</h3>
            <form onSubmit={handleAddKb} className="space-y-2">
              <div className="grid grid-cols-3 gap-2">
                <input required value={kbTitle} onChange={(e) => setKbTitle(e.target.value)} placeholder="Title *" className="col-span-2 border border-slate-300 rounded-xl px-3 py-2 text-xs" />
                <select value={kbCat} onChange={(e) => setKbCat(e.target.value)} className="border border-slate-300 rounded-xl px-2 py-2 text-xs bg-white">
                  <option value="faq">FAQ</option>
                  <option value="policy">Policy</option>
                  <option value="product">Product</option>
                  <option value="training">Training</option>
                </select>
              </div>
              <textarea required rows={2} value={kbContent} onChange={(e) => setKbContent(e.target.value)} placeholder="Knowledge content (never shared with other tenants)..." className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs" />
              <button type="submit" className="px-3.5 py-2 rounded-xl bg-[#8E1B31] text-white text-xs font-bold flex items-center gap-1">
                <Plus className="w-3.5 h-3.5" /> Add Knowledge Entry
              </button>
            </form>
            <div className="space-y-2 pt-2">
              {kbList.map((k) => (
                <div key={k.id} className="border border-slate-200 rounded-xl p-3 text-xs space-y-1">
                  <div className="flex justify-between items-start gap-2">
                    <span className="font-bold text-slate-900">{k.title} <span className="text-[10px] font-mono text-slate-500 uppercase">[{k.category}]</span></span>
                    <button type="button" onClick={() => handleDeleteKb(k.id)} className="text-slate-400 hover:text-rose-600"><Trash2 className="w-3.5 h-3.5" /></button>
                  </div>
                  <p className="text-slate-600 leading-relaxed">{k.content}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 3. OMNICHANNEL CHANNELS & UNIFIED INBOX */}
      {tab === 'inbox' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">Connected Channels ({channels.length} / {ctx.entitlements.maxChannels})</h3>
            <form onSubmit={handleAddChannel} className="grid grid-cols-2 gap-2">
              <select value={chType} onChange={(e) => setChType(e.target.value)} className="border border-slate-300 rounded-xl px-2.5 py-2 text-xs bg-white">
                <option value="whatsapp">WhatsApp Business</option>
                <option value="messenger">Facebook Messenger</option>
                <option value="instagram">Instagram</option>
                <option value="tiktok">TikTok Business</option>
                <option value="youtube">YouTube Comments</option>
                <option value="web_chat">Website Live Chat</option>
                <option value="gmail">Gmail</option>
                <option value="custom_webhook">Custom Webhook</option>
              </select>
              <input required value={chName} onChange={(e) => setChName(e.target.value)} placeholder="Account Name *" className="border border-slate-300 rounded-xl px-3 py-2 text-xs" />
              <input value={chExtId} onChange={(e) => setChExtId(e.target.value)} placeholder="External ID / Number" className="border border-slate-300 rounded-xl px-3 py-2 text-xs" />
              <input type="password" value={chToken} onChange={(e) => setChToken(e.target.value)} placeholder="Access Token (encrypted)" className="border border-slate-300 rounded-xl px-3 py-2 text-xs" />
              <button type="submit" className="col-span-2 py-2 rounded-xl bg-[#0F766E] text-white text-xs font-bold">Connect Authorized Channel</button>
            </form>
            <div className="space-y-2 pt-2">
              {channels.map((c) => (
                <div key={String(c.id)} className="border border-slate-200 rounded-xl p-3 text-xs flex justify-between items-center gap-2">
                  <div>
                    <div className="font-bold text-slate-900">{String(c.accountName)}</div>
                    <div className="text-[10px] font-mono text-slate-500">{String(c.channelType)} · {String(c.webhookEndpoint)}</div>
                  </div>
                  <span className="text-[10px] font-bold uppercase text-emerald-700">{String(c.status)}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Unified Inbox Conversations ({conversations.length})</h3>
              <div className="space-y-2 mt-2">
                {conversations.map((c) => (
                  <div key={String(c.id)} className="border border-slate-200 rounded-xl p-3 text-xs">
                    <div className="flex justify-between font-bold text-slate-900">
                      <span>{String(c.customerName)}</span>
                      <span className="text-[10px] font-mono uppercase text-[#0F766E]">{String(c.channelType)}</span>
                    </div>
                    <p className="text-slate-600 mt-1">{String(c.lastMessageText)}</p>
                  </div>
                ))}
              </div>
            </div>
            <div className="pt-3 border-t border-slate-100">
              <h4 className="text-xs font-bold text-slate-900">CRM Leads ({leads.length})</h4>
              <div className="space-y-1.5 mt-2">
                {leads.map((l) => (
                  <div key={String(l.id)} className="bg-slate-50 rounded-lg px-3 py-2 text-xs flex justify-between">
                    <span className="font-medium">{String(l.name)} ({String(l.sourceChannel)})</span>
                    <span className="font-mono text-[10px] uppercase text-slate-600">{String(l.status)}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 4. WEBSITE CHATBOT SAAS */}
      {tab === 'chatbots' && (
        <div className="space-y-4">
          <form onSubmit={handleAddChatbot} className="bg-white rounded-2xl border border-slate-200 p-5 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
            <input required value={botName} onChange={(e) => setBotName(e.target.value)} placeholder="Chatbot Name *" className="border border-slate-300 rounded-xl px-3 py-2 text-xs" />
            <input value={botDomains} onChange={(e) => setBotDomains(e.target.value)} placeholder="Allowed domains (comma sep)" className="border border-slate-300 rounded-xl px-3 py-2 text-xs" />
            <input value={botWelcome} onChange={(e) => setBotWelcome(e.target.value)} placeholder="Welcome Message" className="border border-slate-300 rounded-xl px-3 py-2 text-xs" />
            <button type="submit" className="py-2 rounded-xl bg-[#8E1B31] text-white text-xs font-bold">Create Website Bot</button>
          </form>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {chatbots.map((b) => (
              <div key={String(b.id)} className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2.5 text-xs">
                <div className="flex justify-between">
                  <h4 className="font-bold text-slate-900">{String(b.name)}</h4>
                  <span className="font-mono text-[10px] text-slate-500">{String(b.totalMessages)} msgs</span>
                </div>
                <p className="text-slate-600">{String(b.welcomeMessage)}</p>
                <div className="bg-slate-900 text-teal-200 rounded-xl p-3 font-mono text-[11px] break-all flex items-start justify-between gap-2">
                  <span>{String(b.embedScript)}</span>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(String(b.embedScript));
                      setCopiedId(Number(b.id));
                      setTimeout(() => setCopiedId(null), 1500);
                    }}
                    className="shrink-0 text-white"
                    title="Copy Script"
                  >
                    {copiedId === Number(b.id) ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                  </button>
                </div>
                <p className="text-[11px] text-slate-500">Paste before `&lt;/body&gt;` on an allowed domain. Each request is metered under Tenant #{ctx.tenantId}&apos;s wallet.</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 5. AUTOMATIONS & REMINDERS */}
      {tab === 'automations' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">Automation Builder ({automations.length} / {ctx.entitlements.automationLimit})</h3>
            <form onSubmit={handleAddAutomation} className="grid grid-cols-2 gap-2">
              <input required value={autoName} onChange={(e) => setAutoName(e.target.value)} placeholder="Workflow Name *" className="col-span-2 border border-slate-300 rounded-xl px-3 py-2 text-xs" />
              <select value={autoTrigger} onChange={(e) => setAutoTrigger(e.target.value)} className="border border-slate-300 rounded-xl px-2 py-2 text-xs bg-white">
                <option value="new_message">New Message</option>
                <option value="new_customer">New Customer</option>
                <option value="order_created">Order Created</option>
                <option value="payment_reminder">Payment Reminder</option>
                <option value="unanswered_message">Unanswered Message</option>
                <option value="customer_followup">Customer Follow-Up</option>
                <option value="scheduled_report">Scheduled Report</option>
                <option value="custom_webhook">Custom Webhook</option>
              </select>
              <select value={autoAction} onChange={(e) => setAutoAction(e.target.value)} className="border border-slate-300 rounded-xl px-2 py-2 text-xs bg-white">
                <option value="create_lead">Create Lead</option>
                <option value="create_reminder">Create Reminder</option>
                <option value="send_ai_reply">Send AI Reply</option>
                <option value="assign_employee">Assign Employee</option>
                <option value="send_notification">Send Notification</option>
                <option value="update_order_status">Update Order Status</option>
                <option value="generate_report">Generate Report</option>
                <option value="send_whatsapp_template">WhatsApp Template</option>
              </select>
              <button type="submit" className="col-span-2 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold">Add Automation</button>
            </form>
            <div className="space-y-2 pt-2">
              {automations.map((a) => (
                <div key={String(a.id)} className="border border-slate-200 rounded-xl p-3 text-xs flex justify-between items-center gap-2">
                  <div>
                    <div className="font-bold text-slate-900">{String(a.name)}</div>
                    <div className="text-[10px] font-mono text-slate-500">{String(a.triggerType)} → {String(a.actionType)} · {String(a.runCount)} runs</div>
                  </div>
                  <button type="button" onClick={() => handleTestTrigger(String(a.triggerType))} className="px-2.5 py-1 rounded-lg bg-[#0F766E] text-white font-semibold flex items-center gap-1">
                    <Play className="w-3 h-3" /> Test
                  </button>
                </div>
              ))}
            </div>
            {autoRuns.length > 0 && (
              <div className="pt-3 border-t border-slate-100 text-[11px] space-y-1">
                <p className="font-bold text-slate-800">Recent Executions (Loop/Dedupe Protected)</p>
                {autoRuns.slice(0, 5).map((r) => (
                  <div key={String(r.id)} className="flex justify-between font-mono text-slate-600">
                    <span>{String(r.triggerType)} ({String(r.status)})</span>
                    <span className="truncate max-w-[200px]">{String(r.resultSummary)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5"><Bell className="w-4 h-4 text-[#8E1B31]" /> Reminders ({reminders.length})</h3>
            <form onSubmit={handleAddReminder} className="flex gap-2">
              <input required value={remTitle} onChange={(e) => setRemTitle(e.target.value)} placeholder="Follow-up or payment reminder..." className="flex-1 border border-slate-300 rounded-xl px-3 py-2 text-xs" />
              <button type="submit" className="px-3.5 py-2 rounded-xl bg-[#8E1B31] text-white text-xs font-bold">Add</button>
            </form>
            <div className="space-y-2">
              {reminders.map((r) => (
                <div key={String(r.id)} className="border border-slate-200 rounded-xl p-3 text-xs flex justify-between items-center">
                  <div>
                    <div className="font-bold text-slate-900">{String(r.title)}</div>
                    <div className="text-[10px] font-mono text-slate-500">{String(r.reminderType)} · {new Date(String(r.dueAt)).toLocaleDateString()}</div>
                  </div>
                  <span className="text-[10px] uppercase font-bold text-amber-700">{String(r.status)}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 6. TEAM / EMPLOYEES */}
      {tab === 'team' && (
        <div className="space-y-4">
          <form onSubmit={handleAddMember} className="bg-white rounded-2xl border border-slate-200 p-5 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
            <input required value={empName} onChange={(e) => setEmpName(e.target.value)} placeholder="Employee Name *" className="border border-slate-300 rounded-xl px-3 py-2 text-xs" />
            <input required value={empEmail} onChange={(e) => setEmpEmail(e.target.value)} placeholder="Email *" className="border border-slate-300 rounded-xl px-3 py-2 text-xs" />
            <select value={empRole} onChange={(e) => setEmpRole(e.target.value)} className="border border-slate-300 rounded-xl px-2.5 py-2 text-xs bg-white">
              <option value="tenant_admin">Tenant Administrator</option>
              <option value="business_manager">Business Manager</option>
              <option value="supervisor">Supervisor</option>
              <option value="customer_support_agent">Customer Support Agent</option>
              <option value="sales_agent">Sales Agent</option>
              <option value="order_manager">Order Manager</option>
              <option value="marketing_agent">Marketing Agent</option>
              <option value="dealer">Dealer</option>
              <option value="sub_dealer">Sub-Dealer</option>
            </select>
            <button type="submit" className="py-2 rounded-xl bg-[#0F766E] text-white text-xs font-bold">Add Employee ({members.length}/{ctx.entitlements.maxEmployees})</button>
          </form>

          <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b text-slate-500">
                <tr>
                  <th className="px-4 py-3">Name</th>
                  <th className="px-4 py-3">Email</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Department</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {members.map((m) => (
                  <tr key={String(m.id)}>
                    <td className="px-4 py-3 font-bold text-slate-900">{String(m.displayName)}</td>
                    <td className="px-4 py-3 font-mono text-slate-600">{String(m.email)}</td>
                    <td className="px-4 py-3 font-semibold text-[#0F766E]">{String(m.roleName)}</td>
                    <td className="px-4 py-3 text-slate-600">{String(m.department)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 7. SUBSCRIPTION & INVOICES */}
      {tab === 'subscription' && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-4 text-xs flex flex-wrap justify-between gap-2">
            <div>
              <span className="text-slate-500">Current Plan:</span>{' '}
              <span className="font-bold text-slate-900">{String(subscription?.planName || ctx.planSlug)}</span>
            </div>
            <div>
              <span className="text-slate-500">Lifecycle Status:</span>{' '}
              <span className="font-mono font-bold uppercase text-[#0F766E]">{ctx.subscriptionStatus}</span>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {plans.filter((p) => p.isPublic).map((p) => (
              <div key={p.id} className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2 text-xs">
                <div className="font-bold text-sm text-slate-900">{p.name}</div>
                <div className="text-2xl font-bold font-mono text-[#8E1B31]">৳{Number(p.monthlyPrice).toLocaleString('en-US')}<span className="text-xs font-normal text-slate-500">/mo</span></div>
                <p className="text-slate-500 leading-relaxed">{p.description}</p>
                <div className="font-mono text-[11px] text-slate-600 pt-1">
                  {p.entitlements.maxEmployees} staff · {p.entitlements.maxChannels} channels · {p.entitlements.aiUsageCredits} AI cr
                </div>
                <button type="button" onClick={() => handleSubscribe(p.slug)} className="w-full py-2 rounded-xl bg-slate-900 hover:bg-[#8E1B31] text-white font-bold">
                  {ctx.planSlug === p.slug ? 'Current Plan' : 'Request Upgrade'}
                </button>
              </div>
            ))}
          </div>

          {invoices.length > 0 && (
            <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2 text-xs">
              <div className="font-bold text-slate-900">Your Invoices</div>
              {invoices.map((inv) => (
                <div key={String(inv.id)} className="border-t border-slate-100 pt-2 flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono">{String(inv.invoiceNumber)} · ৳{String(inv.totalAmount)} ({String(inv.status)})</span>
                  {inv.status === 'pending' && (
                    <div className="flex gap-2">
                      <input value={trxId} onChange={(e) => setTrxId(e.target.value)} placeholder="bKash/Nagad TrxID" className="border border-slate-300 rounded-lg px-2.5 py-1 text-xs font-mono" />
                      <button type="button" onClick={() => handleSubmitPayment(Number(inv.id))} className="px-3 py-1 rounded-lg bg-[#0F766E] text-white font-bold">Submit Payment</button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
