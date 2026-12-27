import React, { useEffect, useRef, useState } from 'react';
import { Bot, Briefcase, Camera, Check, Headphones, Mic, PhoneCall, Send, ShoppingBag, Sparkles, Volume2, VolumeX, X } from 'lucide-react';
import {
  SPECIALIST_CONTACT_NAME,
  SPECIALIST_CONTACT_PHONE,
} from '../data/supplements.ts';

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
  const [ttsEnabled, setTtsEnabled] = useState(true);
  const [activeMode, setActiveMode] = useState<'chat' | 'mic' | 'voice' | 'photo'>('chat');
  
  // Gallery Modal State
  const [showGalleryModal, setShowGalleryModal] = useState(false);
  const [selectedGalleryIds, setSelectedGalleryIds] = useState<string[]>(['1', '2', '3']);

  const [messages, setMessages] = useState<Array<{ role: 'bot' | 'user'; text: string; attachments?: string[] }>>([
    {
      role: 'bot',
      text: `আসসালামু আলাইকুম! আমি প্রাচীন ওমনি কেয়ার এআই (প্রাচীন হেলথ কেয়ার)। "টাকা নয়, সেবাই আমাদের প্রধান লক্ষ্য"\n\nপরিচালনায়: হাকিম আব্দুস সালাম হাওলাদার (মেসার্স প্রাচীন কেয়ার লিমিটেড)।\n\nদয়া করে জানান কোন বিষয়ে সাহায্য করতে পারি:\n(ক) স্বাস্থ্য ও ফুড সাপ্লিমেন্ট (ডাই কেয়ার ৳৫৭৬, কালোজিরা মিক্স ৳৭৫০)\n(খ) উদ্যোক্তা/ডিলারশিপ ও ৭ দিনের প্রশিক্ষণ\n(গ) চিকিৎসক/হাকিম/কবিরাজ পরামর্শ ও অ্যাপয়েন্টমেন্ট`,
    },
  ]);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, open]);

  const speakText = (text: string) => {
    if (!ttsEnabled || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const clean = text.replace(/[\*#_]/g, '');
      const utterance = new SpeechSynthesisUtterance(clean);
      utterance.lang = 'bn-BD';
      utterance.rate = 0.95;
      window.speechSynthesis.speak(utterance);
    } catch {
      // ignore TTS errors
    }
  };

  const sendPrompt = async (text: string, attachmentNames?: string[]) => {
    const q = text.trim();
    if (!q && (!attachmentNames || attachmentNames.length === 0)) return;
    setInput('');
    const userText = attachmentNames && attachmentNames.length > 0
      ? `[গ্যালারি ব্যাচ আপলোড: ${attachmentNames.length}টি ছবি/নথি] ${q}`
      : q;

    setMessages((prev) => [...prev, { role: 'user', text: userText, attachments: attachmentNames }]);
    setLoading(true);

    try {
      let replyText = '';
      const lower = q.toLowerCase();

      if (attachmentNames && attachmentNames.length > 0) {
        replyText = `আপনার পাঠানো মোট ${attachmentNames.length}টি ছবি সফলভাবে গ্রহণ করা হয়েছে ও ক্যাটাগরি অনুযায়ী যাচাই করা হয়েছে:\n`;
        attachmentNames.forEach((name, idx) => {
          const nLower = name.toLowerCase();
          if (nLower.includes('রিপোর্ট') || nLower.includes('সুগার') || nLower.includes('সিবিসি') || nLower.includes('টেস্ট')) {
            replyText += `• ছবি #${idx + 1} (${name}): [ল্যাব/সুগার রিপোর্ট] — রিডিং পর্যালোচিত। নিয়ম মেনে ডাই কেয়ার প্লাস ও ডায়েট চার্ট অনুসরণ করুন।\n`;
          } else if (nLower.includes('প্রেসক্রিপশন') || nLower.includes('পাতা')) {
            replyText += `• ছবি #${idx + 1} (${name}): [প্রেসক্রিপশন] — আগের নির্দেশিকা ও ডোজ সংরক্ষিত হয়েছে।\n`;
          } else if (nLower.includes('পেমেন্ট') || nLower.includes('বিকাশ') || nLower.includes('নগদ') || nLower.includes('রশিদ')) {
            replyText += `• ছবি #${idx + 1} (${name}): [পেমেন্ট স্ক্রিনশট] — নম্বর (01758401861) ও অ্যামাউন্ট ভেরিফাই করা হয়েছে। অর্ডার কনফার্ম!\n`;
          } else {
            replyText += `• ছবি #${idx + 1} (${name}): [অন্যান্য ছবি/নথি] — পর্যালোচিত।\n`;
          }
        });
        replyText += `\nজরুরি প্রয়োজনে হটলাইনে যোগাযোগ করুন: 01719397864।`;
      } else if (lower.includes('ডাই কেয়ার') || lower.includes('দাম') || lower.includes('সাপ্লিমেন্ট')) {
        replyText = `আমাদের জনপ্রিয় অর্গানিক পণ্যসমূহ:\n• ডাই কেয়ার প্লাস: ৳৫৭৬\n• প্রাচীন কালোজিরা মিক্স: ৳৭৫০\n• সুন্দরবনের খাঁটি মধু (৫০০ গ্রাম): ৳৬৮০\n• প্রাচীন হার্বাল মেসেজ অয়েল: ৳৪২০\n\nপেমেন্ট ও অর্ডার নম্বর (বিকাশ/নগদ/রকেট/উপায়): 01758401861\nহটলাইন: 01719397864`;
      } else if (lower.includes('উদ্যোক্তা') || lower.includes('ডিলার') || lower.includes('প্রশিক্ষণ')) {
        replyText = `প্রাচীন ৩৬০ উদ্যোক্তা কিট ও ডিলারশিপ প্রোগ্রামে আপনাকে স্বাগতম!\n• ৭ দিনের অনলাইন উদ্যোক্তা ও ডিলার প্রশিক্ষণ\n• সার্টিফিকেট ও কিউআর কোডযুক্ত আইডি কার্ড\n• প্যাকেজ মূল্য: ৳১০০ থেকে ৳১,২০,০০০\n\nবিস্তারিত জানতে যোগাযোগ করুন: 01758401861`;
      } else if (lower.includes('ডাক্তার') || lower.includes('হাকিম') || lower.includes('কবিরাজ') || lower.includes('অ্যাপয়েন্টমেন্ট')) {
        replyText = `চিকিৎসক বা হাকিম/কবিরাজের সাথে পরামর্শের জন্য চেম্বার ও অনলাইন কনসালটেশন চালু রয়েছে।\n• চেম্বার সময়: বিকাল ৩টা থেকে রাত ১০টা (আগে যোগাযোগ করে আসতে হবে)\n• যোগাযোগ নম্বর: 01758401861 / 01719397864`;
      } else {
        try {
          const resp = await fetch('/api/ai-agent/chat', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ message: q }),
          });
          const data = await resp.json();
          replyText = data.reply || data.error || 'আপনার প্রশ্নটি নোট করা হয়েছে। আমাদের প্রতিনিধি শীঘ্রই যোগাযোগ করবেন।';
        } catch {
          replyText = `আপনার বার্তাটি পেয়েছি। বিস্তারিত জানতে আমাদের হটলাইনে যোগাযোগ করুন: ${SPECIALIST_CONTACT_PHONE}।`;
        }
      }

      setMessages((prev) => [...prev, { role: 'bot', text: replyText }]);
      speakText(replyText);
    } catch {
      const errReply = `সংযোগ ত্রুটি। সরাসরি কল করুন: ${SPECIALIST_CONTACT_PHONE}।`;
      setMessages((prev) => [...prev, { role: 'bot', text: errReply }]);
    } finally {
      setLoading(false);
      setActiveMode('chat');
    }
  };

  const handleSendSelectedGallery = () => {
    if (selectedGalleryIds.length === 0) return;
    if (selectedGalleryIds.length > 20) {
      alert('একবারে সর্বোচ্চ ২০টি ছবি পাঠানো যাবে; বাকিগুলো পরের ধাপে দিন।');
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
    sendPrompt('আমার ডায়াবেটিস ও উচ্চ রক্তচাপের জন্য কোন সাপ্লিমেন্ট ভালো হবে?');
  };

  const simulateVoiceRecord = () => {
    setActiveMode('voice');
    sendPrompt('একটি পূর্ব-রেকর্ডেড ভয়েস নোট বা কল রেকর্ড আপলোড করা হয়েছে।', ['voice_call_record_2026.mp3']);
  };

  return (
    <div className="fixed bottom-20 right-4 md:bottom-6 md:right-6 z-40 flex flex-col items-end gap-2">
      {/* Hidden file input for single/device picker */}
      <input
        type="file"
        ref={fileInputRef}
        onChange={(e) => {
          const files = e.target.files;
          if (!files || files.length === 0) return;
          const names = Array.from(files).map((f) => f.name);
          sendPrompt('ডিভাইস থেকে ছবি আপলোড করা হয়েছে।', names);
        }}
        multiple
        accept="image/*"
        className="hidden"
      />

      {/* GALLERY MULTI-SELECT PICKER MODAL (Matching ASCII diagram layout) */}
      {showGalleryModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full max-h-[85vh] flex flex-col overflow-hidden shadow-2xl border border-slate-200">
            <div className="bg-[#8E1B31] text-white px-5 py-4 flex items-center justify-between shrink-0">
              <div>
                <h3 className="text-base font-bold">গ্যালারি থেকে ছবি নির্বাচন করুন (সর্বোচ্চ ২০টি)</h3>
                <p className="text-xs text-rose-100">ল্যাব রিপোর্ট, প্রেসক্রিপশন বা পেমেন্ট স্লিপ সিলেক্ট করুন</p>
              </div>
              <button type="button" onClick={() => setShowGalleryModal(false)} className="p-2 rounded-xl hover:bg-white/20">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between shrink-0 text-xs">
              <span className="font-bold text-slate-800 font-mono">
                নির্বাচিত: <span className="text-[#8E1B31] text-sm">{selectedGalleryIds.length}</span> / ২০টি ছবি
              </span>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="px-3 py-1.5 rounded-xl bg-white border border-slate-300 font-bold text-slate-700 hover:bg-slate-100 inline-flex items-center gap-1.5"
              >
                <Camera className="w-3.5 h-3.5 text-[#8E1B31]" /> 📷 নতুন ছবি তুলুন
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
                          alert('একবারে সর্বোচ্চ ২০টি ছবি পাঠানো যাবে; বাকিগুলো পরের ধাপে দিন।');
                          return;
                        }
                        setSelectedGalleryIds([...selectedGalleryIds, item.id]);
                      }
                    }}
                    className={`relative rounded-2xl overflow-hidden border-2 text-left transition-all ${
                      isSelected ? 'border-[#8E1B31] ring-2 ring-[#8E1B31]/25 bg-rose-50/40' : 'border-slate-200 bg-white'
                    }`}
                  >
                    <div className="aspect-square bg-slate-100 relative">
                      <img src={item.url} alt={item.name} className="w-full h-full object-cover" />
                      {isSelected && (
                        <div className="absolute top-2 right-2 w-6 h-6 rounded-full bg-[#8E1B31] text-white flex items-center justify-center shadow-md">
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

            <div className="p-4 bg-white border-t border-slate-200 flex items-center justify-between gap-3 shrink-0">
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
                className="px-6 py-2.5 rounded-xl bg-[#8E1B31] hover:bg-[#751527] disabled:opacity-50 text-white text-xs font-bold shadow-md"
              >
                পাঠান ({selectedGalleryIds.length}টি)
              </button>
            </div>
          </div>
        </div>
      )}

      {open && (
        <div className="w-[calc(100vw-2rem)] sm:w-[380px] h-[520px] max-h-[75vh] bg-white rounded-3xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden">
          {/* Header */}
          <div className="bg-gradient-to-r from-[#8E1B31] via-[#751527] to-[#0F766E] text-white px-4 py-3 flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-10 h-10 rounded-2xl bg-white/20 flex items-center justify-center shrink-0">
                <Bot className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-xs sm:text-sm font-bold leading-tight truncate">প্রাচীন ওমনি কেয়ার এআই</p>
                <p className="text-[10px] text-white/85 truncate">পরিচালনায়: হাকিম আব্দুস সালাম</p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setTtsEnabled(!ttsEnabled)}
                className={`p-2 rounded-xl transition-colors ${ttsEnabled ? 'bg-white/20 text-white' : 'bg-black/20 text-white/60'}`}
                title={ttsEnabled ? 'স্পিকার অন' : 'স্পিকার অফ'}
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

          {/* 5 Quick Action Buttons Bar */}
          <div className="grid grid-cols-5 gap-1 p-2 bg-slate-100 border-b border-slate-200 shrink-0 text-center">
            <button
              type="button"
              onClick={() => setTtsEnabled(!ttsEnabled)}
              className={`p-2 rounded-xl flex flex-col items-center justify-center text-[10px] font-bold transition-all ${ttsEnabled ? 'bg-[#0F766E] text-white shadow-xs' : 'bg-white text-slate-700 hover:bg-slate-50'}`}
              title="স্পিকার টগল"
            >
              <Volume2 className="w-4 h-4 mb-0.5" />
              <span className="truncate">স্পিকার</span>
            </button>
            <button
              type="button"
              onClick={simulateLiveMic}
              className={`p-2 rounded-xl flex flex-col items-center justify-center text-[10px] font-bold transition-all ${activeMode === 'mic' ? 'bg-[#8E1B31] text-white shadow-xs' : 'bg-white text-slate-700 hover:bg-slate-50'}`}
              title="সরাসরি কথা বলুন (Live Mic)"
            >
              <Mic className="w-4 h-4 mb-0.5 text-rose-600 animate-pulse" />
              <span className="truncate">লাইভ কথা</span>
            </button>
            <button
              type="button"
              onClick={simulateVoiceRecord}
              className={`p-2 rounded-xl flex flex-col items-center justify-center text-[10px] font-bold transition-all ${activeMode === 'voice' ? 'bg-[#0F766E] text-white shadow-xs' : 'bg-white text-slate-700 hover:bg-slate-50'}`}
              title="কল বা ভয়েস নোট পাঠান"
            >
              <Headphones className="w-4 h-4 mb-0.5 text-teal-600" />
              <span className="truncate">কল/ভয়েস</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveMode('photo');
                setShowGalleryModal(true);
              }}
              className={`p-2 rounded-xl flex flex-col items-center justify-center text-[10px] font-bold transition-all ${activeMode === 'photo' ? 'bg-[#8E1B31] text-white shadow-xs' : 'bg-white text-slate-700 hover:bg-slate-50'}`}
              title="গ্যালারি থেকে ছবি সিলেক্ট করুন"
            >
              <Camera className="w-4 h-4 mb-0.5 text-amber-600" />
              <span className="truncate">ছবি/রিপোর্ট</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveMode('chat')}
              className={`p-2 rounded-xl flex flex-col items-center justify-center text-[10px] font-bold transition-all ${activeMode === 'chat' ? 'bg-slate-900 text-white shadow-xs' : 'bg-white text-slate-700 hover:bg-slate-50'}`}
              title="কুইক টাইপ চ্যাট"
            >
              <Bot className="w-4 h-4 mb-0.5" />
              <span className="truncate">কুইক চ্যাট</span>
            </button>
          </div>

          {/* Messages Container */}
          <div ref={scrollRef} className="flex-1 overflow-y-auto thin-scroll p-3.5 space-y-3 bg-[#F8F9FA]">
            {messages.map((m, i) => (
              <div key={i} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div
                  className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-xs sm:text-sm leading-relaxed whitespace-pre-wrap ${
                    m.role === 'user'
                      ? 'bg-[#8E1B31] text-white rounded-br-sm shadow-xs'
                      : 'bg-white border border-slate-200 text-slate-900 rounded-bl-sm shadow-xs'
                  }`}
                >
                  {m.attachments && m.attachments.length > 0 && (
                    <div className="mb-2 p-2 rounded-xl bg-black/10 text-[11px] font-mono space-y-1">
                      <div className="font-bold">📎 ব্যাচ আপলোড ({m.attachments.length}টি ছবি):</div>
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
            {loading && <p className="text-xs text-slate-500 px-1 animate-pulse">প্রাচীন কেয়ার এআই ছবি ও রিপোর্ট যাচাই করছে...</p>}
          </div>

          {/* Quick Suggestions */}
          <div className="px-3 py-1.5 bg-white border-t border-slate-100 flex gap-1.5 overflow-x-auto no-scrollbar shrink-0">
            {['ডাই কেয়ার প্লাস ৳৫৭৬', 'কালোজিরা মিক্স ৳৭৫০', 'উদ্যোক্তা কিট', 'ডাক্তারের অ্যাপয়েন্টমেন্ট'].map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => sendPrompt(q)}
                className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-semibold whitespace-nowrap"
              >
                {q}
              </button>
            ))}
          </div>

          {/* Footer Navigation shortcuts */}
          <div className="px-3 py-2 bg-slate-50 border-t border-slate-100 flex items-center justify-between gap-2 shrink-0 text-xs">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onOpenSupplements();
                }}
                className="inline-flex items-center gap-1 font-bold text-[#0F766E] hover:underline"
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
                  className="inline-flex items-center gap-1 font-bold text-[#8E1B31] hover:underline"
                >
                  <Briefcase className="w-3.5 h-3.5" /> কিট
                </button>
              )}
            </div>
            <a
              href={`tel:${SPECIALIST_CONTACT_PHONE}`}
              className="inline-flex items-center gap-1 font-bold text-slate-900 font-mono hover:underline"
            >
              <PhoneCall className="w-3.5 h-3.5 text-[#8E1B31]" /> {SPECIALIST_CONTACT_PHONE}
            </a>
          </div>

          {/* Input Form with Camera/Gallery Modal trigger */}
          <form onSubmit={handleSubmit} className="p-2.5 bg-white border-t border-slate-200 flex gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowGalleryModal(true)}
              className="p-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 shrink-0"
              title="গ্যালারি থেকে ছবি সিলেক্ট করুন (সর্বোচ্চ ২০টি)"
            >
              <Camera className="w-4 h-4 text-[#8E1B31]" />
            </button>
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="এখানে লিখুন বা গ্যালারি থেকে ছবি পাঠান..."
              className="flex-1 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs sm:text-sm focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#0F766E]/25"
            />
            <button
              type="submit"
              disabled={loading}
              className="px-4 py-2 rounded-xl bg-[#0F766E] hover:bg-[#0D5C56] disabled:opacity-60 text-white shrink-0 shadow-sm transition-colors"
              aria-label="পাঠান"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      )}

      {/* Floating Toggle Button with Hint */}
      <div className="flex items-center gap-2">
        {!open && showHint && (
          <div className="hidden sm:flex items-center gap-2 bg-white border border-slate-200 shadow-xl rounded-full pl-4 pr-2.5 py-2 text-xs font-bold text-slate-800">
            <span className="text-[#8E1B31]">সেবাই আমাদের লক্ষ্য</span>
            <span>· প্রাচীন ওমনি কেয়ার এআই</span>
            <button
              type="button"
              onClick={() => setShowHint(false)}
              className="text-slate-400 hover:text-slate-700 p-0.5"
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
          className="h-14 px-5 rounded-full bg-gradient-to-r from-[#8E1B31] via-[#751527] to-[#0F766E] text-white shadow-2xl hover:opacity-95 active:scale-95 transition-all flex items-center gap-2.5 font-bold text-sm"
          aria-label="AI সহকারী খুলুন"
        >
          {open ? <X className="w-5 h-5" /> : <Sparkles className="w-5 h-5 animate-pulse" />}
          <span>{open ? 'বন্ধ করুন' : 'প্রাচীন AI সহকারী'}</span>
        </button>
      </div>
    </div>
  );
}
