import React, { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Megaphone, Pause, Play } from 'lucide-react';
import type { ContentSliderDTO } from './admin/adminTypes.ts';

export function ProductServiceSlider({
  sliders,
  showSlider = true,
  showTicker = true,
  onNavigate,
}: {
  sliders: ContentSliderDTO[];
  showSlider?: boolean;
  showTicker?: boolean;
  onNavigate: (linkType: string, linkTarget: string) => void;
}) {
  const heroSlides = sliders.filter((s) => s.active && s.sliderType !== 'notification_ticker');
  const tickers = sliders.filter((s) => s.active && s.sliderType === 'notification_ticker');

  const [idx, setIdx] = useState(0);
  const [paused, setPaused] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const touchStartX = useRef<number | null>(null);

  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (mq) {
      setReducedMotion(mq.matches);
      const handler = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
      mq.addEventListener?.('change', handler);
      return () => mq.removeEventListener?.('change', handler);
    }
  }, []);

  useEffect(() => {
    if (paused || reducedMotion || heroSlides.length <= 1) return;
    const duration = heroSlides[idx % heroSlides.length]?.durationMs || 5000;
    const t = setInterval(() => {
      setIdx((p) => (p + 1) % heroSlides.length);
    }, duration);
    return () => clearInterval(t);
  }, [paused, reducedMotion, heroSlides, idx]);

  const safeIdx = heroSlides.length > 0 ? idx % heroSlides.length : 0;
  const current = heroSlides[safeIdx];

  return (
    <div className="space-y-3">
      {/* Separate Right-to-Left Notification Ticker */}
      {showTicker && tickers.length > 0 && (
        <div className="rounded-2xl bg-[#FFF8E7] border border-[#E5D3A2] px-3 py-2 flex items-center gap-2.5 overflow-hidden">
          <span className="shrink-0 inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-[#8E1B31] text-white text-[10px] font-bold">
            <Megaphone className="w-3 h-3" /> আপডেট
          </span>
          <div className="flex-1 overflow-hidden">
            <div
              className={`whitespace-nowrap text-xs font-semibold text-[#3D2804] flex items-center gap-10 ${
                reducedMotion ? '' : 'animate-[marquee_28s_linear_infinite]'
              }`}
            >
              {tickers.concat(reducedMotion ? [] : tickers).map((t, i) => (
                <button
                  key={`${t.id}-${i}`}
                  type="button"
                  onClick={() => onNavigate(t.linkType, t.linkTarget)}
                  className="hover:underline inline-flex items-center gap-1.5"
                >
                  <span>{t.title}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Product & Service Slider */}
      {showSlider && current && (
        <div
          className="relative rounded-3xl overflow-hidden bg-gradient-to-r from-slate-900 via-[#5C0E1E] to-[#0F766E] text-white border border-slate-200 shadow-sm"
          onTouchStart={(e) => {
            touchStartX.current = e.touches[0]?.clientX ?? null;
          }}
          onTouchEnd={(e) => {
            if (touchStartX.current === null || heroSlides.length <= 1) return;
            const delta = (e.changedTouches[0]?.clientX ?? 0) - touchStartX.current;
            if (delta > 45) setIdx((p) => (p - 1 + heroSlides.length) % heroSlides.length);
            else if (delta < -45) setIdx((p) => (p + 1) % heroSlides.length);
            touchStartX.current = null;
          }}
        >
          <button
            type="button"
            onClick={() => onNavigate(current.linkType, current.linkTarget)}
            className="w-full text-left p-5 sm:p-7 flex flex-col sm:flex-row sm:items-center justify-between gap-4 min-h-[132px]"
          >
            <div className="space-y-1.5 max-w-2xl">
              <div className="flex items-center gap-2">
                {current.badgeText && (
                  <span className="px-2.5 py-0.5 rounded-md bg-[#F2D874] text-[#2A1B02] text-[10px] font-bold">
                    {current.badgeText}
                  </span>
                )}
                {current.isNewPriority && (
                  <span className="px-2 py-0.5 rounded-md bg-white/20 text-white text-[10px] font-semibold">
                    নতুন অগ্রাধিকার
                  </span>
                )}
              </div>
              <h3 className="text-lg sm:text-xl font-bold leading-snug">{current.title}</h3>
              {current.subtitle && <p className="text-xs sm:text-sm text-white/85">{current.subtitle}</p>}
            </div>
            {current.imageUrl && (
              <img
                src={current.imageUrl}
                alt={current.title}
                className="w-full sm:w-44 h-28 object-cover rounded-2xl border border-white/20 shrink-0"
              />
            )}
          </button>

          {heroSlides.length > 1 && (
            <div className="px-5 pb-3 flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                {heroSlides.map((s, i) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setIdx(i)}
                    aria-label={`Slide ${i + 1}`}
                    className={`h-1.5 rounded-full transition-all ${
                      i === safeIdx ? 'w-6 bg-[#F2D874]' : 'w-2 bg-white/40'
                    }`}
                  />
                ))}
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setPaused((p) => !p)}
                  className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25"
                  aria-label={paused ? 'স্লাইডার চালু করুন' : 'স্লাইডার থামান'}
                >
                  {paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={() => setIdx((p) => (p - 1 + heroSlides.length) % heroSlides.length)}
                  className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25"
                  aria-label="আগের স্লাইড"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setIdx((p) => (p + 1) % heroSlides.length)}
                  className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25"
                  aria-label="পরের স্লাইড"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
