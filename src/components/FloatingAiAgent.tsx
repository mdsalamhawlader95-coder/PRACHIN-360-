import React, { useEffect, useRef, useState } from 'react';
import { Bot, Briefcase, PhoneCall, Send, ShoppingBag, Sparkles, X } from 'lucide-react';
import {
  SPECIALIST_CONTACT_NAME,
  SPECIALIST_CONTACT_PHONE,
} from '../data/supplements.ts';

interface FloatingAiAgentProps {
  onOpenSupplements: () => void;
  onOpenEntrepreneurKit?: () => void;
}

export function FloatingAiAgent({ onOpenSupplements, onOpenEntrepreneurKit }: FloatingAiAgentProps) {
  const [open, setOpen] = useState(false);
  const [showHint, setShowHint] = useState(true);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<Array<{ role: 'bot' | 'user'; text: string }>>([
    {
      role: 'bot',
      text: `আসসালামু আলাইকুম! আমি PRACHIN 360 ওয়েলকাম AI সহকারী। ১০০টি ফুড সাপ্লিমেন্ট এবং “প্রাচীন ৩৬০ উদ্যোক্তা কিট” (৳১০০–৳১,২০,০০০) সম্পর্কে যেকোনো প্রশ্ন করুন। সরাসরি কল/পেমেন্ট: ${SPECIALIST_CONTACT_NAME} (${SPECIALIST_CONTACT_PHONE})।`,
    },
  ]);

  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, open]);

  const sendPrompt = async (text: string) => {
    const q = text.trim();
    if (!q || loading) return;
    setInput('');
    setMessages((prev) => [...prev, { role: 'user', text: q }]);
    setLoading(true);
    try {
      const resp = await fetch('/api/ai-agent/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: q }),
      });
      const data = await resp.json();
      setMessages((prev) => [
        ...prev,
        { role: 'bot', text: data.reply || data.error || 'দুঃখিত, এই মুহূর্তে উত্তর দেওয়া যাচ্ছে না।' },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          role: 'bot',
          text: `সার্ভারের সাথে সংযোগ ব্যর্থ হয়েছে। সরাসরি কল করুন: ${SPECIALIST_CONTACT_PHONE}।`,
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    sendPrompt(input);
  };

  return (
    <div className="fixed bottom-20 right-4 md:bottom-6 md:right-6 z-40 flex flex-col items-end gap-2">
      {open && (
        <div className="w-[calc(100vw-2rem)] sm:w-[360px] h-[460px] max-h-[70vh] bg-white rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden">
          <div className="bg-gradient-to-r from-[#8E1B31] to-[#0F766E] text-white px-4 py-3 flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-white/20 flex items-center justify-center shrink-0">
                <Bot className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-bold leading-tight truncate">PRACHIN 360 AI সহকারী</p>
                <p className="text-[11px] text-white/85 truncate">১০০টি ফুড সাপ্লিমেন্ট গাইড</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="w-8 h-8 rounded-lg hover:bg-white/20 flex items-center justify-center shrink-0"
              aria-label="বন্ধ করুন"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div ref={scrollRef} className="flex-1 overflow-y-auto thin-scroll p-3.5 space-y-2.5 bg-slate-50">
            {messages.map((m, i) => (
              <div key={i} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div
                  className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-xs sm:text-sm leading-relaxed whitespace-pre-wrap ${
                    m.role === 'user'
                      ? 'bg-[#8E1B31] text-white rounded-br-sm'
                      : 'bg-white border border-slate-200 text-slate-900 rounded-bl-sm'
                  }`}
                >
                  {m.text}
                </div>
              </div>
            ))}
            {loading && <p className="text-xs text-slate-500 px-1">উত্তর তৈরি হচ্ছে...</p>}
          </div>

          <div className="px-3 py-2 bg-white border-t border-slate-100 flex gap-1.5 overflow-x-auto no-scrollbar shrink-0">
            {['উদ্যোক্তা কিট প্যাকেজ?', 'ঘুমের জন্য সেরা কী?', 'ওমেগা-৩ দাম কত?'].map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => sendPrompt(q)}
                className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-medium whitespace-nowrap"
              >
                {q}
              </button>
            ))}
          </div>

          <div className="px-3 py-2 bg-slate-50 border-t border-slate-100 flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onOpenSupplements();
                }}
                className="inline-flex items-center gap-1 text-[11px] font-bold text-[#0F766E] hover:underline"
              >
                <ShoppingBag className="w-3.5 h-3.5" /> সাপ্লিমেন্ট
              </button>
              {onOpenEntrepreneurKit && (
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    onOpenEntrepreneurKit();
                  }}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-[#8E1B31] hover:underline"
                >
                  <Briefcase className="w-3.5 h-3.5" /> উদ্যোক্তা কিট
                </button>
              )}
            </div>
            <a
              href={`tel:${SPECIALIST_CONTACT_PHONE}`}
              className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-900 hover:underline font-mono"
            >
              <PhoneCall className="w-3.5 h-3.5 text-[#8E1B31]" /> {SPECIALIST_CONTACT_PHONE}
            </a>
          </div>

          <form onSubmit={handleSubmit} className="p-2.5 bg-white border-t border-slate-200 flex gap-2 shrink-0">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="যেকোনো সাপ্লিমেন্ট সম্পর্কে লিখুন..."
              className="flex-1 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs sm:text-sm focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#0F766E]/25"
            />
            <button
              type="submit"
              disabled={loading}
              className="px-3.5 py-2 rounded-xl bg-[#0F766E] hover:bg-[#0D5C56] disabled:opacity-60 text-white shrink-0"
              aria-label="পাঠান"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      )}

      <div className="flex items-center gap-2">
        {!open && showHint && (
          <div className="hidden sm:flex items-center gap-2 bg-white border border-slate-200 shadow-lg rounded-full pl-3.5 pr-2 py-1.5 text-xs font-semibold text-slate-800">
            <span>সাহায্য লাগবে? AI এজেন্টে কথা বলুন</span>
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
          className="h-13 px-4 rounded-full bg-gradient-to-r from-[#8E1B31] to-[#0F766E] text-white shadow-xl hover:opacity-95 active:scale-95 transition-all flex items-center gap-2 font-bold text-sm"
          aria-label="AI সহকারী খুলুন"
        >
          {open ? <X className="w-5 h-5" /> : <Sparkles className="w-5 h-5" />}
          <span className="hidden sm:inline">{open ? 'বন্ধ করুন' : 'AI সহকারী'}</span>
        </button>
      </div>
    </div>
  );
}
