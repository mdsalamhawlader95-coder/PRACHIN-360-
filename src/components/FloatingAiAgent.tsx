import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bot,
  Briefcase,
  Camera,
  Check,
  Headphones,
  Mic,
  PhoneCall,
  RefreshCw,
  Send,
  ShoppingBag,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { SPECIALIST_CONTACT_PHONE } from '../data/supplements.ts';
import {
  PRACHIN_VOICE_CONFIG,
  createBanglaVoiceController,
} from '../lib/banglaVoiceController.ts';

interface FloatingAiAgentProps {
  onOpenSupplements: () => void;
  onOpenEntrepreneurKit?: () => void;
}

interface MockGalleryItem {
  id: string;
  name: string;
  category: 'report' | 'prescription' | 'payment' | 'other';
  url: string;
}

interface ChatMessageItem {
  id: string;
  role: 'bot' | 'user' | 'human_agent';
  senderName?: string;
  text: string;
  attachments?: string[];
  styleTag?: string;
}

const TENANT_ID = 1;
const CONV_STORAGE_KEY = 'prachin360_ai_conversation_id';
const INTRO_MESSAGE_BN =
  'আসসালামু আলাইকুম। আমি প্রাচীন এআই সহকারী, প্রাচীন কেয়ার-এর পক্ষ থেকে আপনাকে সহায়তা করার জন্য আছি। আমি একটি AI সহকারী (মানুষ নই)। বলুন, কীভাবে আপনাকে সাহায্য করতে পারি?';

function getOrCreateConversationId(): string {
  try {
    const existing = localStorage.getItem(CONV_STORAGE_KEY);
    if (existing && /^[a-zA-Z0-9_-]{4,80}$/.test(existing)) return existing;
    const next = `conv_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    localStorage.setItem(CONV_STORAGE_KEY, next);
    return next;
  } catch {
    return `conv_${Date.now()}`;
  }
}

const MOCK_GALLERY_ITEMS: MockGalleryItem[] = [
  { id: '1', name: 'সুগার রিপোর্ট (ফাস্টিং)', category: 'report', url: 'https://images.unsplash.com/photo-1579684385127-1ef15d508118?w=300&auto=format&fit=crop&q=60' },
  { id: '2', name: 'ডাক্তারের প্রেসক্রিপশন', category: 'prescription', url: 'https://images.unsplash.com/photo-1584515979956-d9f6e5d09982?w=300&auto=format&fit=crop&q=60' },
  { id: '3', name: 'বিকাশ পেমেন্ট স্ক্রিনশট', category: 'payment', url: 'https://images.unsplash.com/photo-1556742049-0a67d55362c5?w=300&auto=format&fit=crop&q=60' },
  { id: '4', name: 'রক্তের সিবিসি রিপোর্ট', category: 'report', url: 'https://images.unsplash.com/photo-1532187863486-abf9dbad1b69?w=300&auto=format&fit=crop&q=60' },
  { id: '5', name: 'ত্বকের সমস্যার ছবি', category: 'other', url: 'https://images.unsplash.com/photo-1522337360788-8b13dee7a37e?w=300&auto=format&fit=crop&q=60' },
  { id: '6', name: 'নগদ পেমেন্ট রশিদ', category: 'payment', url: 'https://images.unsplash.com/photo-1616469829941-c7200edec809?w=300&auto=format&fit=crop&q=60' },
  { id: '7', name: 'ইউরিন টেস্ট রিপোর্ট', category: 'report', url: 'https://images.unsplash.com/photo-1576091160399-112ba8d25d1d?w=300&auto=format&fit=crop&q=60' },
  { id: '8', name: 'পুরাতন প্রেসক্রিপশন পাতা ২', category: 'prescription', url: 'https://images.unsplash.com/photo-1588776814546-1ffcf47267a5?w=300&auto=format&fit=crop&q=60' },
  { id: '9', name: 'অন্যান্য মেডিকেল নোট', category: 'other', url: 'https://images.unsplash.com/photo-1454165804606-c3d57bc86b40?w=300&auto=format&fit=crop&q=60' },
  { id: '10', name: 'ব্যাংক ট্রান্সফার স্লিপ', category: 'payment', url: 'https://images.unsplash.com/photo-1554224155-8d04cb21cd6c?w=300&auto=format&fit=crop&q=60' },
  { id: '11', name: 'লিভার ফাংশন টেস্ট', category: 'report', url: 'https://images.unsplash.com/photo-1516549655169-df83a0774514?w=300&auto=format&fit=crop&q=60' },
  { id: '12', name: 'কিডনি প্রোফাইল রিপোর্ট', category: 'report', url: 'https://images.unsplash.com/photo-1505751172876-fa1923c5c528?w=300&auto=format&fit=crop&q=60' },
];

export function FloatingAiAgent({ onOpenSupplements, onOpenEntrepreneurKit }: FloatingAiAgentProps) {
  const [open, setOpen] = useState(false);
  const [showHint, setShowHint] = useState(true);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  // autoPlay: false — user must click speaker button to enable & play audio
  const [ttsEnabled, setTtsEnabled] = useState<boolean>(PRACHIN_VOICE_CONFIG.autoPlay);
  const [voiceNotice, setVoiceNotice] = useState<string>('');
  const [inlineNotice, setInlineNotice] = useState<string>('');
  const [activeMode, setActiveMode] = useState<'chat' | 'mic' | 'voice' | 'photo'>('chat');
  const [conversationId, setConversationId] = useState<string>(() => getOrCreateConversationId());

  // Gallery Modal State
  const [showGalleryModal, setShowGalleryModal] = useState(false);
  const [selectedGalleryIds, setSelectedGalleryIds] = useState<string[]>(['1', '2', '3']);

  const [messages, setMessages] = useState<ChatMessageItem[]>([
    {
      id: 'intro_local',
      role: 'bot',
      senderName: 'প্রাচীন এআই সহকারী',
      text: INTRO_MESSAGE_BN,
      styleTag: 'HUMAN_STYLE_BN',
    },
  ]);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const voiceCtrlRef = useRef<ReturnType<typeof createBanglaVoiceController> | null>(null);

  useEffect(() => {
    voiceCtrlRef.current = createBanglaVoiceController((st) => {
      if (!st.available && st.reason) {
        setVoiceNotice(st.reason);
      } else if (st.available) {
        setVoiceNotice('');
      }
    });
    return () => {
      if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, open]);

  // Sync existing thread (including Admin human replies) under same conversation_id & tenant_id
  const syncThread = useCallback(async (convId: string) => {
    try {
      const res = await fetch(
        `/api/prachin360/inbox/threads/${encodeURIComponent(convId)}?tenant_id=${TENANT_ID}`,
      );
      if (!res.ok) return;
      const data = await res.json();
      const serverMsgs = Array.isArray(data.messages) ? data.messages : [];
      if (serverMsgs.length === 0) return;

      const mapped: ChatMessageItem[] = serverMsgs
        .filter((m: { senderType: string }) => m.senderType !== 'system')
        .map(
          (m: {
            id: string;
            senderType: string;
            senderName?: string;
            text: string;
            attachments?: string[];
            styleTag?: string;
          }) => ({
            id: m.id,
            role:
              m.senderType === 'customer'
                ? 'user'
                : m.senderType === 'human_agent'
                  ? 'human_agent'
                  : 'bot',
            senderName: m.senderName,
            text: m.text,
            attachments: m.attachments,
            styleTag: m.styleTag,
          }),
        );
      if (mapped.length > 0) {
        setMessages(mapped);
      }
    } catch {
      // silent sync error
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    syncThread(conversationId);
    const timer = window.setInterval(() => syncThread(conversationId), 8000);
    return () => window.clearInterval(timer);
  }, [open, conversationId, syncThread]);

  const handleToggleSpeaker = () => {
    const next = !ttsEnabled;
    setTtsEnabled(next);
    if (next) {
      voiceCtrlRef.current?.enableAudioOnFirstClick();
      const lastBot = [...messages].reverse().find((m) => m.role !== 'user');
      if (lastBot?.text) {
        voiceCtrlRef.current?.speakText(lastBot.text);
      }
    } else if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  };

  const handleNewConversation = () => {
    const next = `conv_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    try {
      localStorage.setItem(CONV_STORAGE_KEY, next);
    } catch {
      // ignore storage errors
    }
    setConversationId(next);
    setMessages([
      {
        id: 'intro_local',
        role: 'bot',
        senderName: 'প্রাচীন এআই সহকারী',
        text: INTRO_MESSAGE_BN,
        styleTag: 'HUMAN_STYLE_BN',
      },
    ]);
  };

  const showTempNotice = (msg: string) => {
    setInlineNotice(msg);
    window.setTimeout(() => setInlineNotice(''), 3500);
  };

  const sendPrompt = async (text: string, attachmentNames?: string[]) => {
    const q = text.trim();
    if (!q && (!attachmentNames || attachmentNames.length === 0)) return;
    setInput('');
    const userText =
      attachmentNames && attachmentNames.length > 0
        ? `[গ্যালারি ব্যাচ আপলোড: ${attachmentNames.length}টি ছবি/নথি] ${q}`
        : q;

    setMessages((prev) => [
      ...prev,
      { id: `local_${Date.now()}`, role: 'user', text: userText, attachments: attachmentNames },
    ]);
    setLoading(true);

    try {
      const resp = await fetch('/api/prachin360/inbox/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-tenant-id': String(TENANT_ID) },
        body: JSON.stringify({
          conversation_id: conversationId,
          tenant_id: TENANT_ID,
          message: userText,
          attachments: attachmentNames || [],
          voice_provider: voiceCtrlRef.current?.getProvider() || 'web_speech_bn_bd',
          speech_rate: PRACHIN_VOICE_CONFIG.rate,
        }),
      });
      const data = await resp.json();
      const replyText =
        data.reply_text ||
        data.error ||
        `আপনার বার্তাটি গ্রহণ করা হয়েছে। জরুরি প্রয়োজনে কল করুন: ${SPECIALIST_CONTACT_PHONE}।`;

      setMessages((prev) => [
        ...prev,
        {
          id: data.message?.id || `bot_${Date.now()}`,
          role: data.style_tag === 'LIVE_HUMAN_AGENT' ? 'human_agent' : 'bot',
          senderName: data.assistant_name || 'প্রাচীন এআই সহকারী',
          text: replyText,
          styleTag: data.style_tag || 'HUMAN_STYLE_BN',
        },
      ]);

      // Only speak when user explicitly enabled speaker (autoPlay: false)
      if (ttsEnabled) {
        voiceCtrlRef.current?.speakText(replyText);
      }
    } catch {
      const errReply = `সংযোগ ত্রুটি। সরাসরি কল করুন: ${SPECIALIST_CONTACT_PHONE}।`;
      setMessages((prev) => [
        ...prev,
        { id: `err_${Date.now()}`, role: 'bot', senderName: 'প্রাচীন এআই সহকারী', text: errReply },
      ]);
    } finally {
      setLoading(false);
      setActiveMode('chat');
    }
  };

  const handleSendSelectedGallery = () => {
    if (selectedGalleryIds.length === 0) return;
    if (selectedGalleryIds.length > 20) {
      showTempNotice('একবারে সর্বোচ্চ ২০টি ছবি পাঠানো যাবে; বাকিগুলো পরের ধাপে দিন।');
      return;
    }
    const chosenNames = selectedGalleryIds.map((id) => {
      const item = MOCK_GALLERY_ITEMS.find((x) => x.id === id);
      return item ? item.name : `ছবি_${id}`;
    });
    setShowGalleryModal(false);
    sendPrompt('নির্বাচিত ছবি ও রিপোর্টগুলোর ভিত্তিতে পরবর্তী পরামর্শ দিন।', chosenNames);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    sendPrompt(input);
  };

  const simulateLiveMic = () => {
    setActiveMode('mic');
    sendPrompt('আমার ডায়াবেটিস ও উচ্চ রক্তচাপের জন্য কোন অর্গানিক সাপ্লিমেন্ট সম্পর্কে তথ্য জানা ভালো?');
  };

  const simulateVoiceRecord = () => {
    setActiveMode('voice');
    sendPrompt('একটি পূর্ব-রেকর্ডেড ভয়েস নোট বা কল রেকর্ড পাঠানো হয়েছে।', ['voice_call_record_2026.mp3']);
  };

  return (
    <div className="fixed bottom-[94px] right-3.5 md:bottom-6 md:right-6 z-40 flex flex-col items-end gap-2">
      {/* Hidden file input for single/device picker */}
      <input
        type="file"
        ref={fileInputRef}
        onChange={(e) => {
          const files = e.target.files;
          if (!files || files.length === 0) return;
          const names = Array.from(files).slice(0, 20).map((f) => f.name);
          sendPrompt('ডিভাইস থেকে ছবি আপলোড করা হয়েছে।', names);
        }}
        multiple
        accept="image/*"
        className="hidden"
      />

      {/* GALLERY MULTI-SELECT PICKER MODAL */}
      {showGalleryModal && (
        <div className="fixed inset-0 z-50 bg-[#1B0B3B]/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full max-h-[85vh] flex flex-col overflow-hidden shadow-2xl border border-[#E5DDF5]">
            <div className="bg-gradient-to-r from-[#1B0B3B] via-[#4A1780] to-[#7A1C6B] text-white px-5 py-4 flex items-center justify-between shrink-0">
              <div>
                <h3 className="text-base font-bold">গ্যালারি থেকে ছবি নির্বাচন করুন (সর্বোচ্চ ২০টি)</h3>
                <p className="text-xs text-[#EFE6FF]/85">ল্যাব রিপোর্ট, প্রেসক্রিপশন বা পেমেন্ট স্লিপ সিলেক্ট করুন</p>
              </div>
              <button type="button" onClick={() => setShowGalleryModal(false)} className="p-2 rounded-xl hover:bg-white/20">
                <X className="w-5 h-5" />
              </button>
            </div>

            {inlineNotice && (
              <div className="px-4 py-2 bg-[#FFF1C9] text-[#5A4200] text-xs font-bold border-b border-[#E8B23A]/40">
                {inlineNotice}
              </div>
            )}

            <div className="p-4 bg-[#F7F6FC] border-b border-[#E5DDF5] flex items-center justify-between shrink-0 text-xs">
              <span className="font-bold text-slate-800 font-mono">
                নির্বাচিত: <span className="text-[#4A1780] text-sm">{selectedGalleryIds.length}</span> / ২০টি ছবি
              </span>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="px-3 py-1.5 rounded-xl bg-white border border-[#D9CCF5] font-bold text-[#4A1780] hover:bg-[#F1ECFC] inline-flex items-center gap-1.5"
              >
                <Camera className="w-3.5 h-3.5 text-[#7B2FF7]" /> নতুন ছবি তুলুন
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 grid grid-cols-2 sm:grid-cols-3 gap-3">
              {MOCK_GALLERY_ITEMS.map((item) => {
                const isSelected = selectedGalleryIds.includes(item.id);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      if (isSelected) {
                        setSelectedGalleryIds(selectedGalleryIds.filter((id) => id !== item.id));
                      } else {
                        if (selectedGalleryIds.length >= 20) {
                          showTempNotice('একবারে সর্বোচ্চ ২০টি ছবি পাঠানো যাবে; বাকিগুলো পরের ধাপে দিন।');
                          return;
                        }
                        setSelectedGalleryIds([...selectedGalleryIds, item.id]);
                      }
                    }}
                    className={`relative rounded-2xl overflow-hidden border-2 text-left transition-all ${
                      isSelected ? 'border-[#7B2FF7] ring-2 ring-[#7B2FF7]/25 bg-[#F1ECFC]/60' : 'border-slate-200 bg-white'
                    }`}
                  >
                    <div className="aspect-square bg-slate-100 relative">
                      <img src={item.url} alt={item.name} className="w-full h-full object-cover" />
                      {isSelected && (
                        <div className="absolute top-2 right-2 w-6 h-6 rounded-full bg-[#4A1780] text-white flex items-center justify-center shadow-md">
                          <Check className="w-3.5 h-3.5 stroke-[3]" />
                        </div>
                      )}
                    </div>
                    <div className="p-2">
                      <p className="text-[11px] font-bold text-slate-900 truncate">{item.name}</p>
                      <p className="text-[9px] text-slate-500 uppercase">{item.category}</p>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="p-4 bg-white border-t border-[#E5DDF5] flex items-center justify-between gap-3 shrink-0">
              <button
                type="button"
                onClick={() => setShowGalleryModal(false)}
                className="px-5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold"
              >
                বাতিল
              </button>
              <button
                type="button"
                onClick={handleSendSelectedGallery}
                disabled={selectedGalleryIds.length === 0}
                className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-[#7B2FF7] to-[#F0149B] hover:opacity-95 disabled:opacity-50 text-white text-xs font-bold shadow-md"
              >
                পাঠান ({selectedGalleryIds.length}টি)
              </button>
            </div>
          </div>
        </div>
      )}

      {open && (
        <div className="w-[calc(100vw-1.75rem)] sm:w-[380px] h-[540px] max-h-[72vh] bg-white rounded-[26px] shadow-[0_20px_50px_-10px_rgba(40,10,80,0.45)] border border-[#E5DDF5] flex flex-col overflow-hidden">
          {/* Header */}
          <div className="bg-gradient-to-r from-[#1B0B3B] via-[#4A1780] to-[#7A1C6B] text-white px-4 py-3 flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-10 h-10 rounded-full bg-white flex items-center justify-center shrink-0 overflow-hidden shadow-inner">
                <img
                  src="/assets/prachin-design/art/73.webp"
                  alt=""
                  className="w-8 h-8 object-contain"
                />
              </div>
              <div className="min-w-0">
                <p className="text-xs sm:text-sm font-bold leading-tight truncate">প্রাচীন এআই সহকারী</p>
                <p className="text-[10px] text-[#EFE6FF]/85 truncate">AI সহকারী · bn-BD (rate 0.82)</p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={handleNewConversation}
                className="p-2 rounded-xl hover:bg-white/20 text-white transition-colors"
                title="নতুন কথোপকথন"
                aria-label="নতুন কথোপকথন"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={handleToggleSpeaker}
                className={`p-2 rounded-xl transition-colors ${ttsEnabled ? 'bg-[#E8B23A] text-[#2B1B00]' : 'bg-black/25 text-white/75'}`}
                title={ttsEnabled ? 'স্পিকার অন' : 'স্পিকার চালু করতে ক্লিক করুন'}
                aria-label="স্পিকার টগল"
              >
                {ttsEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="p-2 rounded-xl hover:bg-white/20 text-white transition-colors"
                aria-label="বন্ধ করুন"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {voiceNotice && (
            <div className="px-3 py-1.5 bg-[#FFF1C9] border-b border-[#E8B23A]/40 text-[10px] font-semibold text-[#5A4200] shrink-0">
              {voiceNotice}
            </div>
          )}

          {/* 5 Quick Action Buttons Bar */}
          <div className="grid grid-cols-5 gap-1 p-2 bg-[#F1ECFC] border-b border-[#E5DDF5] shrink-0 text-center">
            <button
              type="button"
              onClick={handleToggleSpeaker}
              className={`p-2 rounded-xl flex flex-col items-center justify-center text-[10px] font-bold transition-all ${ttsEnabled ? 'bg-[#0B7A62] text-white shadow-xs' : 'bg-white text-slate-700 hover:bg-purple-50'}`}
              title="স্পিকার চালু/বন্ধ করুন"
            >
              {ttsEnabled ? <Volume2 className="w-4 h-4 mb-0.5" /> : <VolumeX className="w-4 h-4 mb-0.5" />}
              <span className="truncate">স্পিকার</span>
            </button>
            <button
              type="button"
              onClick={simulateLiveMic}
              className={`p-2 rounded-xl flex flex-col items-center justify-center text-[10px] font-bold transition-all ${activeMode === 'mic' ? 'bg-[#F0149B] text-white shadow-xs' : 'bg-white text-slate-700 hover:bg-purple-50'}`}
              title="সরাসরি প্রশ্ন পাঠান"
            >
              <Mic className={`w-4 h-4 mb-0.5 ${activeMode === 'mic' ? 'text-white' : 'text-[#F0149B]'}`} />
              <span className="truncate">লাইভ কথা</span>
            </button>
            <button
              type="button"
              onClick={simulateVoiceRecord}
              className={`p-2 rounded-xl flex flex-col items-center justify-center text-[10px] font-bold transition-all ${activeMode === 'voice' ? 'bg-[#0B7A62] text-white shadow-xs' : 'bg-white text-slate-700 hover:bg-purple-50'}`}
              title="কল বা ভয়েস নোট পাঠান"
            >
              <Headphones className={`w-4 h-4 mb-0.5 ${activeMode === 'voice' ? 'text-white' : 'text-[#0B7A62]'}`} />
              <span className="truncate">কল/ভয়েস</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveMode('photo');
                setShowGalleryModal(true);
              }}
              className={`p-2 rounded-xl flex flex-col items-center justify-center text-[10px] font-bold transition-all ${activeMode === 'photo' ? 'bg-[#4A1780] text-white shadow-xs' : 'bg-white text-slate-700 hover:bg-purple-50'}`}
              title="গ্যালারি থেকে ছবি সিলেক্ট করুন"
            >
              <Camera className={`w-4 h-4 mb-0.5 ${activeMode === 'photo' ? 'text-white' : 'text-[#F0960F]'}`} />
              <span className="truncate">ছবি/রিপোর্ট</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveMode('chat')}
              className={`p-2 rounded-xl flex flex-col items-center justify-center text-[10px] font-bold transition-all ${activeMode === 'chat' ? 'bg-[#4A1780] text-white shadow-xs' : 'bg-white text-slate-700 hover:bg-purple-50'}`}
              title="কুইক টাইপ চ্যাট"
            >
              <Bot className="w-4 h-4 mb-0.5" />
              <span className="truncate">কুইক চ্যাট</span>
            </button>
          </div>

          {/* Messages Container */}
          <div ref={scrollRef} className="flex-1 overflow-y-auto thin-scroll p-3.5 space-y-3 bg-[#F7F6FC]">
            {messages.map((m) => (
              <div key={m.id} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div
                  className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-xs sm:text-sm leading-relaxed whitespace-pre-wrap ${
                    m.role === 'user'
                      ? 'bg-[#4A1780] text-white rounded-br-sm shadow-xs'
                      : m.role === 'human_agent'
                        ? 'bg-[#0B7A62] text-white rounded-bl-sm shadow-xs'
                        : 'bg-[#F1ECFC] border border-[#D9CCF5] text-[#1D1A22] rounded-bl-sm shadow-xs'
                  }`}
                >
                  {m.role !== 'user' && (
                    <div className="flex items-center justify-between gap-2 text-[10px] font-bold opacity-75 mb-1">
                      <span>{m.role === 'human_agent' ? 'মানব অপারেটর' : 'প্রাচীন এআই সহকারী'}</span>
                      {m.role === 'bot' && ttsEnabled && (
                        <button
                          type="button"
                          onClick={() => voiceCtrlRef.current?.speakText(m.text)}
                          className="underline"
                        >
                          শুনুন
                        </button>
                      )}
                    </div>
                  )}
                  {m.attachments && m.attachments.length > 0 && (
                    <div className="mb-2 p-2 rounded-xl bg-black/10 text-[11px] font-mono space-y-1">
                      <div className="font-bold">ব্যাচ আপলোড ({m.attachments.length}টি ছবি):</div>
                      {m.attachments.slice(0, 5).map((a, idx) => (
                        <div key={idx} className="truncate">• {a}</div>
                      ))}
                      {m.attachments.length > 5 && <div>... এবং আরও {m.attachments.length - 5}টি ছবি</div>}
                    </div>
                  )}
                  {m.text}
                </div>
              </div>
            ))}
            {loading && <p className="text-xs text-[#4A1780] px-1 animate-pulse font-medium">প্রাচীন এআই সহকারী উত্তর তৈরি করছে...</p>}
          </div>

          {/* Quick Suggestions */}
          <div className="px-3 py-1.5 bg-white border-t border-[#E5DDF5] flex gap-1.5 overflow-x-auto no-scrollbar shrink-0">
            {['১০০ সাপ্লিমেন্ট', 'উদ্যোক্তা কিট', 'ডাক্তারের অ্যাপয়েন্টমেন্ট', 'অর্ডার ট্র্যাকিং'].map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => sendPrompt(q)}
                className="px-3 py-1 rounded-full border border-[#7B2FF7]/60 bg-white hover:bg-[#F1ECFC] text-[#4A1780] text-[11px] font-semibold whitespace-nowrap transition-colors"
              >
                {q}
              </button>
            ))}
          </div>

          {/* Footer Navigation shortcuts */}
          <div className="px-3 py-2 bg-[#F7F6FC] border-t border-[#E5DDF5] flex items-center justify-between gap-2 shrink-0 text-xs">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onOpenSupplements();
                }}
                className="inline-flex items-center gap-1 font-bold text-[#0B7A62] hover:underline"
              >
                <ShoppingBag className="w-3.5 h-3.5" /> ১০০ সাপ্লিমেন্ট
              </button>
              {onOpenEntrepreneurKit && (
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    onOpenEntrepreneurKit();
                  }}
                  className="inline-flex items-center gap-1 font-bold text-[#4A1780] hover:underline"
                >
                  <Briefcase className="w-3.5 h-3.5" /> কিট
                </button>
              )}
            </div>
            <a
              href={`tel:${SPECIALIST_CONTACT_PHONE}`}
              className="inline-flex items-center gap-1 font-bold text-[#1B0B3B] font-mono hover:underline"
            >
              <PhoneCall className="w-3.5 h-3.5 text-[#F0149B]" /> {SPECIALIST_CONTACT_PHONE}
            </a>
          </div>

          {/* Input Form with Camera/Gallery Modal trigger */}
          <form onSubmit={handleSubmit} className="p-2.5 bg-white border-t border-[#E5DDF5] flex gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowGalleryModal(true)}
              className="p-2.5 rounded-xl bg-[#F1ECFC] hover:bg-[#E5DDF5] text-[#4A1780] shrink-0"
              title="গ্যালারি থেকে ছবি সিলেক্ট করুন (সর্বোচ্চ ২০টি)"
            >
              <Camera className="w-4 h-4 text-[#F0149B]" />
            </button>
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="এখানে লিখুন বা গ্যালারি থেকে ছবি পাঠান..."
              className="flex-1 bg-[#F7F6FC] border-2 border-[#D9CCF5] rounded-xl px-3 py-2 text-xs sm:text-sm focus:outline-none focus:bg-white focus:border-[#4A1780]"
            />
            <button
              type="submit"
              disabled={loading}
              className="px-4 py-2 rounded-xl bg-[#4A1780] hover:bg-[#3A1066] disabled:opacity-60 text-white shrink-0 shadow-sm transition-colors"
              aria-label="পাঠান"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      )}

      {/* Floating Toggle Button matching prachin360-master.html #aibtn */}
      <div className="flex items-center gap-2">
        {!open && showHint && (
          <div className="hidden sm:flex items-center gap-2 bg-white border border-[#E5DDF5] shadow-xl rounded-full pl-4 pr-2.5 py-2 text-xs font-bold text-[#1D1A22]">
            <span className="text-[#4A1780]">সেবাই আমাদের লক্ষ্য</span>
            <span>· প্রাচীন এআই সহকারী</span>
            <button
              type="button"
              onClick={() => setShowHint(false)}
              className="text-slate-400 hover:text-[#4A1780] p-0.5"
              aria-label="লুকান"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
        <button
          type="button"
          onClick={() => {
            setOpen((v) => !v);
            setShowHint(false);
          }}
          className="p360-aibtn"
          aria-expanded={open}
          aria-label="প্রাচীন ওমনিকেয়ার এআই সহকারী খুলুন"
        >
          <span className="p360-aibtn-face">
            {open ? (
              <X className="w-5 h-5 text-[#4A1780]" />
            ) : (
              <img
                src="/assets/prachin-design/art/73.webp"
                alt=""
                onError={(e) => {
                  e.currentTarget.style.display = 'none';
                }}
              />
            )}
          </span>
          <span className="leading-tight text-left">
            {open ? (
              'বন্ধ করুন'
            ) : (
              <>
                ওমনিকেয়ার
                <br />
                এআই সহকারী
              </>
            )}
          </span>
        </button>
      </div>
    </div>
  );
}
