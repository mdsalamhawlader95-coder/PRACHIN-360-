import React, { useEffect, useState } from 'react';
import { Pause, Play, Square, Volume2 } from 'lucide-react';

export function ReadAloudButton({
  text,
  defaultLang = 'bn-BD',
  compact = false,
}: {
  text: string;
  defaultLang?: 'bn-BD' | 'en-US';
  compact?: boolean;
}) {
  const [supported, setSupported] = useState(true);
  const [speaking, setSpeaking] = useState(false);
  const [paused, setPaused] = useState(false);
  const [lang, setLang] = useState<'bn-BD' | 'en-US'>(defaultLang);

  useEffect(() => {
    setSupported(typeof window !== 'undefined' && 'speechSynthesis' in window);
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  if (!supported) {
    return compact ? null : (
      <span className="text-[11px] text-slate-400">এই ব্রাউজারে অডিও রিড-অ্যালাউড সমর্থিত নয়।</span>
    );
  }

  const start = () => {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text.slice(0, 2500));
    utter.lang = lang;
    utter.rate = 0.96;
    utter.onend = () => {
      setSpeaking(false);
      setPaused(false);
    };
    utter.onerror = () => {
      setSpeaking(false);
      setPaused(false);
    };
    setSpeaking(true);
    setPaused(false);
    window.speechSynthesis.speak(utter);
  };

  const togglePause = () => {
    if (!speaking) return;
    if (paused) {
      window.speechSynthesis.resume();
      setPaused(false);
    } else {
      window.speechSynthesis.pause();
      setPaused(true);
    }
  };

  const stop = () => {
    window.speechSynthesis.cancel();
    setSpeaking(false);
    setPaused(false);
  };

  return (
    <div className="inline-flex items-center gap-1.5 rounded-xl bg-slate-100 border border-slate-200 px-2 py-1 text-xs">
      <Volume2 className="w-3.5 h-3.5 text-[#0F766E] shrink-0" />
      {!compact && (
        <select
          value={lang}
          onChange={(e) => setLang(e.target.value === 'en-US' ? 'en-US' : 'bn-BD')}
          className="bg-transparent text-[11px] font-semibold text-slate-700 focus:outline-none"
          aria-label="ভাষা নির্বাচন"
        >
          <option value="bn-BD">বাংলা</option>
          <option value="en-US">EN</option>
        </select>
      )}
      {!speaking ? (
        <button
          type="button"
          onClick={start}
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#0F766E] text-white font-bold text-[11px]"
          aria-label="শুনুন"
        >
          <Play className="w-3 h-3" /> {compact ? '' : 'শুনুন'}
        </button>
      ) : (
        <>
          <button
            type="button"
            onClick={togglePause}
            className="p-1 rounded-lg bg-amber-200 text-amber-950"
            aria-label={paused ? 'চালিয়ে যান' : 'বিরতি'}
          >
            {paused ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
          </button>
          <button
            type="button"
            onClick={stop}
            className="p-1 rounded-lg bg-rose-200 text-rose-950"
            aria-label="বন্ধ করুন"
          >
            <Square className="w-3 h-3" />
          </button>
        </>
      )}
    </div>
  );
}
