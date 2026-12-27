import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bot,
  Briefcase,
  Camera,
  Headphones,
  Mic,
  MicOff,
  PhoneCall,
  RefreshCw,
  Send,
  ShoppingBag,
  Square,
  Trash2,
  Upload,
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

interface SelectedImageFile {
  id: string;
  file: File;
  previewUrl: string;
}

interface ChatMessageItem {
  id: string;
  role: 'bot' | 'user' | 'human_agent';
  senderName?: string;
  text: string;
  attachments?: string[];
  audioUrl?: string;
  styleTag?: string;
}

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((ev: { results: ArrayLike<{ 0: { transcript: string } }> }) => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
  onend: (() => void) | null;
}

const TENANT_ID = 1;
const CONV_STORAGE_KEY = 'prachin360_ai_conversation_id';
const MAX_UPLOAD_IMAGES = 20;
const INTRO_MESSAGE_BN =
  'আসসালামু আলাইকুম। আমি প্রাচীন এআই সহকারী, প্রাচীন বাজার-এর পক্ষ থেকে আপনাকে সহায়তা করার জন্য আছি। আমি একটি AI সহকারী (মানুষ নই)। বলুন, কীভাবে আপনাকে সাহায্য করতে পারি?';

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

  // Real device image upload modal state (replaces hardcoded mock gallery)
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [selectedFiles, setSelectedFiles] = useState<SelectedImageFile[]>([]);

  // Real Web Speech API (bn-BD) state
  const [isListening, setIsListening] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

  // Real MediaRecorder state
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaChunksRef = useRef<Blob[]>([]);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const recordTimerRef = useRef<number | null>(null);
  const audioUrlsRef = useRef<string[]>([]);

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
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // ignore
        }
      }
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      }
      if (recordTimerRef.current) {
        window.clearInterval(recordTimerRef.current);
      }
      audioUrlsRef.current.forEach((u) => URL.revokeObjectURL(u));
    };
  }, []);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, open]);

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

  const showTempNotice = (msg: string) => {
    setInlineNotice(msg);
    window.setTimeout(() => setInlineNotice(''), 4000);
  };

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
      // ignore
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

  const sendPrompt = async (text: string, attachmentNames?: string[], localAudioUrl?: string) => {
    const q = text.trim();
    if (!q && (!attachmentNames || attachmentNames.length === 0)) return;
    setInput('');
    const userText =
      attachmentNames && attachmentNames.length > 0
        ? `[সংযুক্ত ফাইল: ${attachmentNames.length}টি] ${q}`
        : q;

    setMessages((prev) => [
      ...prev,
      {
        id: `local_${Date.now()}`,
        role: 'user',
        text: userText,
        attachments: attachmentNames,
        audioUrl: localAudioUrl,
      },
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

  // Real device file picker handler with object URL preview
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    const incoming = Array.from(files);
    const remaining = Math.max(0, MAX_UPLOAD_IMAGES - selectedFiles.length);
    if (remaining === 0) {
      showTempNotice(`একবারে সর্বোচ্চ ${MAX_UPLOAD_IMAGES}টি ছবি যুক্ত করা যাবে।`);
      e.target.value = '';
      return;
    }
    const accepted = incoming.slice(0, remaining).map((file, idx) => ({
      id: `${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
      file,
      previewUrl: URL.createObjectURL(file),
    }));
    setSelectedFiles((prev) => [...prev, ...accepted]);
    if (incoming.length > remaining) {
      showTempNotice(`সর্বোচ্চ ${MAX_UPLOAD_IMAGES}টি ছবি নেওয়া হয়েছে।`);
    }
    e.target.value = '';
  };

  const removeSelectedFile = (id: string) => {
    setSelectedFiles((prev) => {
      const found = prev.find((item) => item.id === id);
      if (found) URL.revokeObjectURL(found.previewUrl);
      return prev.filter((item) => item.id !== id);
    });
  };

  const clearSelectedFiles = () => {
    selectedFiles.forEach((f) => URL.revokeObjectURL(f.previewUrl));
    setSelectedFiles([]);
  };

  const handleSendSelectedFiles = () => {
    if (selectedFiles.length === 0) return;
    const names = selectedFiles.map((s) => `${s.file.name} (${Math.max(1, Math.round(s.file.size / 1024))} KB)`);
    clearSelectedFiles();
    setShowUploadModal(false);
    sendPrompt('ডিভাইস থেকে নির্বাচিত ছবি/রিপোর্টগুলো পাঠানো হয়েছে।', names);
  };

  // Real Web Speech API (bn-BD) live voice-to-text
  const handleLiveSpeechToggle = () => {
    setActiveMode('mic');
    if (isListening && recognitionRef.current) {
      recognitionRef.current.stop();
      setIsListening(false);
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRec) {
      showTempNotice('এই ব্রাউজারে লাইভ ভয়েস টাইপিং (Web Speech API) সাপোর্ট নেই। অনুগ্রহ করে লিখে প্রশ্ন পাঠান অথবা ভয়েস নোট রেকর্ড করুন।');
      return;
    }

    try {
      const rec = new SpeechRec();
      rec.lang = 'bn-BD';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (event) => {
        const transcript = event.results?.[0]?.[0]?.transcript?.trim();
        if (transcript) {
          setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
          showTempNotice('কথা বাংলায় রূপান্তর হয়েছে — এখন পাঠাতে Send চাপুন।');
        }
      };
      rec.onerror = (ev) => {
        setIsListening(false);
        if (ev.error === 'not-allowed') {
          showTempNotice('মাইক্রোফোনের অনুমতি দিন, তারপর আবার চেষ্টা করুন।');
        } else {
          showTempNotice('ভয়েস শনাক্ত করা যায়নি। আবার চেষ্টা করুন।');
        }
      };
      rec.onend = () => {
        setIsListening(false);
      };
      recognitionRef.current = rec;
      setIsListening(true);
      rec.start();
    } catch {
      setIsListening(false);
      showTempNotice('ভয়েস রিকগনিশন চালু করা যায়নি।');
    }
  };

  // Real MediaRecorder API voice note recording
  const handleVoiceRecordToggle = async () => {
    setActiveMode('voice');
    if (isRecording && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      showTempNotice('এই ব্রাউজারে ভয়েস রেকর্ডিং (MediaRecorder) সাপোর্ট নেই।');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      mediaChunksRef.current = [];
      const recorder = new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          mediaChunksRef.current.push(ev.data);
        }
      };
      recorder.onstop = () => {
        if (recordTimerRef.current) {
          window.clearInterval(recordTimerRef.current);
          recordTimerRef.current = null;
        }
        const blob = new Blob(mediaChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        const duration = recordSeconds;
        setIsRecording(false);
        setRecordSeconds(0);
        stream.getTracks().forEach((t) => t.stop());
        mediaStreamRef.current = null;

        if (blob.size > 0) {
          const audioUrl = URL.createObjectURL(blob);
          audioUrlsRef.current.push(audioUrl);
          const fileName = `voice_note_${duration}s_${Date.now()}.webm`;
          sendPrompt('মাইক্রোফোনে রেকর্ড করা একটি ভয়েস নোট পাঠানো হয়েছে।', [fileName], audioUrl);
        }
      };

      setRecordSeconds(0);
      setIsRecording(true);
      recorder.start();
      recordTimerRef.current = window.setInterval(() => {
        setRecordSeconds((s) => s + 1);
      }, 1000);
    } catch {
      setIsRecording(false);
      showTempNotice('মাইক্রোফোন অ্যাক্সেস পাওয়া যায়নি। ব্রাউজার সেটিংস থেকে অনুমতি দিন।');
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    sendPrompt(input);
  };

  return (
    <div className="fixed bottom-[86px] right-2.5 sm:bottom-[94px] sm:right-3.5 md:bottom-6 md:right-6 z-40 flex flex-col items-end gap-2 max-w-[calc(100vw-20px)]">
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleFileChange}
        multiple
        accept="image/*"
        className="hidden"
      />

      {/* REAL DEVICE IMAGE UPLOAD & PREVIEW MODAL */}
      {showUploadModal && (
        <div className="fixed inset-0 z-50 bg-[#1B0B3B]/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full max-h-[85vh] flex flex-col overflow-hidden shadow-2xl border border-[#E5DDF5]">
            <div className="bg-gradient-to-r from-[#1B0B3B] via-[#4A1780] to-[#7A1C6B] text-white px-5 py-4 flex items-center justify-between shrink-0">
              <div>
                <h3 className="text-base font-bold">ডিভাইস থেকে ছবি আপলোড করুন (সর্বোচ্চ {MAX_UPLOAD_IMAGES}টি)</h3>
                <p className="text-xs text-[#EFE6FF]/85">ল্যাব রিপোর্ট, প্রেসক্রিপশন বা পেমেন্ট স্লিপ নির্বাচন করুন</p>
              </div>
              <button
                type="button"
                onClick={() => setShowUploadModal(false)}
                className="p-2 rounded-xl hover:bg-white/20"
                aria-label="বন্ধ করুন"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {inlineNotice && (
              <div className="px-4 py-2 bg-[#FFF1C9] text-[#5A4200] text-xs font-bold border-b border-[#E8B23A]/40">
                {inlineNotice}
              </div>
            )}

            <div className="p-4 bg-[#F7F6FC] border-b border-[#E5DDF5] flex items-center justify-between gap-2 shrink-0 text-xs">
              <span className="font-bold text-slate-800 font-mono">
                নির্বাচিত: <span className="text-[#4A1780] text-sm">{selectedFiles.length}</span> / {MAX_UPLOAD_IMAGES}
              </span>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="px-3 py-1.5 rounded-xl bg-white border border-[#D9CCF5] font-bold text-[#4A1780] hover:bg-[#F1ECFC] inline-flex items-center gap-1.5"
              >
                <Upload className="w-3.5 h-3.5 text-[#7B2FF7]" /> ছবি নির্বাচন করুন
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4">
              {selectedFiles.length === 0 ? (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full py-12 border-2 border-dashed border-[#D9CCF5] rounded-2xl bg-[#F7F6FC] hover:bg-[#F1ECFC] flex flex-col items-center justify-center gap-2 text-center transition-colors"
                >
                  <Camera className="w-8 h-8 text-[#7B2FF7]" />
                  <span className="text-sm font-bold text-[#4A1780]">ফোন বা কম্পিউটার থেকে ছবি বেছে নিন</span>
                  <span className="text-[11px] text-slate-500">JPG, PNG বা WebP ফাইল সাপোর্টেড</span>
                </button>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {selectedFiles.map((item) => (
                    <div
                      key={item.id}
                      className="relative rounded-2xl overflow-hidden border border-[#D9CCF5] bg-white"
                    >
                      <div className="aspect-square bg-slate-100 relative">
                        <img
                          src={item.previewUrl}
                          alt={item.file.name}
                          className="w-full h-full object-cover"
                        />
                        <button
                          type="button"
                          onClick={() => removeSelectedFile(item.id)}
                          aria-label="ছবি সরান"
                          className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-rose-600 text-white flex items-center justify-center shadow"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                      <div className="p-2">
                        <p className="text-[11px] font-bold text-slate-900 truncate">{item.file.name}</p>
                        <p className="text-[9px] text-slate-500 font-mono">
                          {Math.max(1, Math.round(item.file.size / 1024))} KB
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="p-4 bg-white border-t border-[#E5DDF5] flex items-center justify-between gap-3 shrink-0">
              <button
                type="button"
                onClick={() => {
                  clearSelectedFiles();
                  setShowUploadModal(false);
                }}
                className="px-5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold"
              >
                বাতিল
              </button>
              <button
                type="button"
                onClick={handleSendSelectedFiles}
                disabled={selectedFiles.length === 0}
                className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-[#7B2FF7] to-[#F0149B] hover:opacity-95 disabled:opacity-50 text-white text-xs font-bold shadow-md"
              >
                পাঠান ({selectedFiles.length}টি)
              </button>
            </div>
          </div>
        </div>
      )}

      {open && (
        <div className="w-[calc(100vw-20px)] max-w-[380px] h-[520px] max-h-[calc(100dvh-165px)] bg-white rounded-[26px] shadow-[0_20px_50px_-10px_rgba(40,10,80,0.45)] border border-[#E5DDF5] flex flex-col overflow-hidden">
          {/* Header */}
          <div className="bg-gradient-to-r from-[#1B0B3B] via-[#4A1780] to-[#7A1C6B] text-white px-4 py-3 flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-10 h-10 rounded-full bg-white flex items-center justify-center shrink-0 overflow-hidden shadow-inner">
                <img src="/assets/prachin-design/art/73.webp" alt="" className="w-8 h-8 object-contain" />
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

          {(voiceNotice || inlineNotice) && (
            <div className="px-3 py-1.5 bg-[#FFF1C9] border-b border-[#E8B23A]/40 text-[10px] font-semibold text-[#5A4200] shrink-0">
              {inlineNotice || voiceNotice}
            </div>
          )}

          {/* 5 Quick Action Buttons Bar */}
          <div className="grid grid-cols-5 gap-1 p-1.5 sm:p-2 bg-[#F1ECFC] border-b border-[#E5DDF5] shrink-0 text-center">
            <button
              type="button"
              onClick={handleToggleSpeaker}
              className={`min-w-0 px-1 py-1.5 sm:p-2 rounded-xl flex flex-col items-center justify-center text-[9.5px] sm:text-[10px] font-bold transition-all ${ttsEnabled ? 'bg-[#0B7A62] text-white shadow-xs' : 'bg-white text-slate-700 hover:bg-purple-50'}`}
              title="স্পিকার চালু/বন্ধ করুন"
            >
              {ttsEnabled ? <Volume2 className="w-4 h-4 mb-0.5 shrink-0" /> : <VolumeX className="w-4 h-4 mb-0.5 shrink-0" />}
              <span className="truncate w-full">স্পিকার</span>
            </button>
            <button
              type="button"
              onClick={handleLiveSpeechToggle}
              className={`min-w-0 px-1 py-1.5 sm:p-2 rounded-xl flex flex-col items-center justify-center text-[9.5px] sm:text-[10px] font-bold transition-all ${isListening ? 'bg-[#F0149B] text-white shadow-xs animate-pulse' : activeMode === 'mic' ? 'bg-[#F0149B] text-white shadow-xs' : 'bg-white text-slate-700 hover:bg-purple-50'}`}
              title="বাংলায় কথা বলে টাইপ করুন (Web Speech API)"
            >
              {isListening ? (
                <MicOff className="w-4 h-4 mb-0.5 shrink-0" />
              ) : (
                <Mic className={`w-4 h-4 mb-0.5 shrink-0 ${activeMode === 'mic' ? 'text-white' : 'text-[#F0149B]'}`} />
              )}
              <span className="truncate w-full">{isListening ? 'থামান' : 'লাইভ কথা'}</span>
            </button>
            <button
              type="button"
              onClick={handleVoiceRecordToggle}
              className={`min-w-0 px-1 py-1.5 sm:p-2 rounded-xl flex flex-col items-center justify-center text-[9.5px] sm:text-[10px] font-bold transition-all ${isRecording ? 'bg-rose-600 text-white shadow-xs animate-pulse' : activeMode === 'voice' ? 'bg-[#0B7A62] text-white shadow-xs' : 'bg-white text-slate-700 hover:bg-purple-50'}`}
              title="আসল ভয়েস নোট রেকর্ড করুন (MediaRecorder)"
            >
              {isRecording ? (
                <Square className="w-4 h-4 mb-0.5 shrink-0" />
              ) : (
                <Headphones className={`w-4 h-4 mb-0.5 shrink-0 ${activeMode === 'voice' ? 'text-white' : 'text-[#0B7A62]'}`} />
              )}
              <span className="truncate w-full">{isRecording ? `${recordSeconds}s` : 'ভয়েস নোট'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveMode('photo');
                setShowUploadModal(true);
              }}
              className={`min-w-0 px-1 py-1.5 sm:p-2 rounded-xl flex flex-col items-center justify-center text-[9.5px] sm:text-[10px] font-bold transition-all ${activeMode === 'photo' ? 'bg-[#4A1780] text-white shadow-xs' : 'bg-white text-slate-700 hover:bg-purple-50'}`}
              title="ডিভাইস থেকে ছবি আপলোড করুন"
            >
              <Camera className={`w-4 h-4 mb-0.5 shrink-0 ${activeMode === 'photo' ? 'text-white' : 'text-[#F0960F]'}`} />
              <span className="truncate w-full">ছবি</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveMode('chat')}
              className={`min-w-0 px-1 py-1.5 sm:p-2 rounded-xl flex flex-col items-center justify-center text-[9.5px] sm:text-[10px] font-bold transition-all ${activeMode === 'chat' ? 'bg-[#4A1780] text-white shadow-xs' : 'bg-white text-slate-700 hover:bg-purple-50'}`}
              title="কুইক টাইপ চ্যাট"
            >
              <Bot className="w-4 h-4 mb-0.5 shrink-0" />
              <span className="truncate w-full">চ্যাট</span>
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
                  {m.audioUrl && (
                    <audio controls src={m.audioUrl} className="w-full mb-2 h-8 max-w-[240px]" />
                  )}
                  {m.attachments && m.attachments.length > 0 && (
                    <div className="mb-2 p-2 rounded-xl bg-black/10 text-[11px] font-mono space-y-1">
                      <div className="font-bold">সংযুক্ত ({m.attachments.length}টি):</div>
                      {m.attachments.slice(0, 5).map((a, idx) => (
                        <div key={idx} className="truncate">• {a}</div>
                      ))}
                      {m.attachments.length > 5 && <div>... এবং আরও {m.attachments.length - 5}টি ফাইল</div>}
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

          {/* Input Form with Device Upload Modal trigger */}
          <form onSubmit={handleSubmit} className="p-2.5 bg-white border-t border-[#E5DDF5] flex gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowUploadModal(true)}
              className="p-2.5 rounded-xl bg-[#F1ECFC] hover:bg-[#E5DDF5] text-[#4A1780] shrink-0"
              title="ডিভাইস থেকে ছবি আপলোড করুন"
              aria-label="ছবি আপলোড করুন"
            >
              <Camera className="w-4 h-4 text-[#F0149B]" />
            </button>
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="এখানে লিখুন বা কথা বলুন..."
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
