import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Megaphone, Pause, PhoneCall, Play, ShoppingBag } from 'lucide-react';
import type { ContentSliderDTO } from './admin/adminTypes.ts';
import type { ProductDTO } from '../data/services.ts';
import { ProductVisual } from './ProductVisual.tsx';

type CarouselItem =
  | { kind: 'product'; key: string; product: ProductDTO }
  | { kind: 'slider'; key: string; slider: ContentSliderDTO };

export function ProductServiceSlider({
  sliders,
  realProducts = [],
  showSlider = true,
  showTicker = true,
  onNavigate,
  onOrderProduct,
}: {
  sliders: ContentSliderDTO[];
  realProducts?: ProductDTO[];
  showSlider?: boolean;
  showTicker?: boolean;
  onNavigate: (linkType: string, linkTarget: string) => void;
  onOrderProduct?: (product: ProductDTO) => void;
}) {
  const heroSlides = sliders.filter((s) => s.active && s.sliderType !== 'notification_ticker');
  const tickers = sliders.filter((s) => s.active && s.sliderType === 'notification_ticker');

  /** Build carousel strictly from real app/database products + active admin sliders. Never demo HTML items. */
  const items = useMemo<CarouselItem[]>(() => {
    const activeReal = realProducts
      .filter((p) => p.active !== false)
      .slice(0, 12)
      .map<CarouselItem>((product) => ({
        kind: 'product',
        key: `prod-${product.id}`,
        product,
      }));
    const adminSlides = heroSlides.map<CarouselItem>((slider) => ({
      kind: 'slider',
      key: `slide-${slider.id}`,
      slider,
    }));
    return [...activeReal, ...adminSlides];
  }, [realProducts, heroSlides]);

  const [idx, setIdx] = useState(0);
  const [paused, setPaused] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const trackRef = useRef<HTMLDivElement | null>(null);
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

  const goTo = (nextIdx: number) => {
    if (items.length === 0) return;
    const wrapped = (nextIdx + items.length) % items.length;
    setIdx(wrapped);
    if (trackRef.current) {
      trackRef.current.scrollTo({
        left: wrapped * trackRef.current.clientWidth,
        behavior: 'smooth',
      });
    }
  };

  useEffect(() => {
    if (paused || reducedMotion || items.length <= 1) return;
    const activeItem = items[idx % items.length];
    const duration =
      activeItem?.kind === 'slider' && activeItem.slider.durationMs
        ? activeItem.slider.durationMs
        : 3800;
    const t = setInterval(() => {
      goTo(idx + 1);
    }, duration);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paused, reducedMotion, items.length, idx]);

  const safeIdx = items.length > 0 ? idx % items.length : 0;

  return (
    <div className="space-y-4">
      {/* Separate Right-to-Left Notification Ticker */}
      {showTicker && tickers.length > 0 && (
        <div className="rounded-2xl bg-[#FFF1C9] border border-[#E8B23A]/60 px-3 py-2 flex items-center gap-2.5 overflow-hidden shadow-xs">
          <span className="shrink-0 inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#4A1780] text-white text-[10px] font-bold">
            <Megaphone className="w-3 h-3" /> আপডেট
          </span>
          <div className="flex-1 overflow-hidden">
            <div
              className={`whitespace-nowrap text-xs font-semibold text-[#3A2500] flex items-center gap-10 ${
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

      {/* Green-Teal Product & Offer Slider (REAL products + admin sliders only) */}
      {showSlider && items.length > 0 && (
        <div>
          <div
            className="p360-slider"
            aria-roledescription="carousel"
            onMouseEnter={() => setPaused(true)}
            onMouseLeave={() => setPaused(false)}
            onTouchStart={(e) => {
              setPaused(true);
              touchStartX.current = e.touches[0]?.clientX ?? null;
            }}
            onTouchEnd={(e) => {
              setPaused(false);
              if (touchStartX.current === null || items.length <= 1) return;
              const delta = (e.changedTouches[0]?.clientX ?? 0) - touchStartX.current;
              if (delta > 45) goTo(safeIdx - 1);
              else if (delta < -45) goTo(safeIdx + 1);
              touchStartX.current = null;
            }}
          >
            {items.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={() => goTo(safeIdx - 1)}
                  className="p360-arr p360-prev"
                  aria-label="আগের স্লাইড"
                >
                  <ChevronLeft className="w-7 h-7" strokeWidth={2.5} />
                </button>
                <button
                  type="button"
                  onClick={() => goTo(safeIdx + 1)}
                  className="p360-arr p360-next"
                  aria-label="পরের স্লাইড"
                >
                  <ChevronRight className="w-7 h-7" strokeWidth={2.5} />
                </button>
              </>
            )}

            <div
              ref={trackRef}
              className="p360-track"
              onScroll={(e) => {
                const el = e.currentTarget;
                if (!el.clientWidth) return;
                const next = Math.round(el.scrollLeft / el.clientWidth);
                if (next !== idx && next >= 0 && next < items.length) {
                  setIdx(next);
                }
              }}
            >
              {items.map((item) => {
                if (item.kind === 'product') {
                  const p = item.product;
                  const firstImg = p.imageUrls?.find((u) => typeof u === 'string' && u.trim().length > 0);
                  const phone = p.contactPhone || '01758401861';

                  return (
                    <div
                      key={item.key}
                      className="p360-slide safe-item grid grid-cols-1 md:grid-cols-2 items-center gap-4 md:gap-8 px-5 sm:px-14 md:px-20 py-5 md:py-7 text-white"
                    >
                      {/* Real Product Visual / Image inside bounded 4:3 frame */}
                      <div className="w-full max-w-[240px] sm:max-w-[300px] md:max-w-[360px] mx-auto aspect-[4/3] max-h-[200px] sm:max-h-[240px] md:max-h-[280px] flex items-center justify-center overflow-hidden rounded-2xl">
                        {firstImg ? (
                          <img
                            src={firstImg}
                            alt={p.name}
                            className="w-full h-full object-contain rounded-2xl drop-shadow-xl block"
                          />
                        ) : (
                          <ProductVisual
                            name={p.name}
                            accentTone={p.accentTone}
                            giftNote={p.giftNote}
                            discountPercent={p.discountPercent}
                            className="w-full h-full rounded-2xl shadow-xl"
                          />
                        )}
                      </div>

                      {/* Real Product Details */}
                      <div className="min-w-0 text-center md:text-left space-y-2.5">
                        <div className="flex flex-wrap items-center justify-center md:justify-start gap-2">
                          {p.discountPercent > 0 && (
                            <span className="px-2.5 py-0.5 rounded-md bg-[#FF2E63] text-white text-xs font-bold">
                              {p.discountPercent}% ছাড়
                            </span>
                          )}
                          {p.badgeText && (
                            <span className="px-2.5 py-0.5 rounded-md bg-[#FFD84D] text-[#3A2500] text-xs font-bold">
                              {p.badgeText}
                            </span>
                          )}
                          {p.category && (
                            <span className="px-2.5 py-0.5 rounded-md bg-white/15 text-emerald-50 text-xs font-semibold">
                              {p.category}
                            </span>
                          )}
                        </div>

                        <h3 className="p360-display text-xl sm:text-2xl md:text-3xl font-bold leading-snug line-clamp-2 break-words">
                          {p.name}
                        </h3>

                        <div className="flex flex-wrap items-baseline justify-center md:justify-start gap-2.5">
                          <b className="text-2xl sm:text-3xl md:text-4xl font-bold font-mono tabular-nums text-[#FFD84D]">
                            ৳{p.price}
                          </b>
                          {p.oldPrice > p.price && (
                            <s className="text-sm sm:text-base font-mono tabular-nums text-[#D5F0E4]">
                              ৳{p.oldPrice}
                            </s>
                          )}
                        </div>

                        {(p.giftNote || p.shortDesc) && (
                          <p className="text-xs sm:text-sm text-emerald-50/90 line-clamp-2">
                            {p.giftNote ? `${p.giftNote} · ` : ''}
                            {p.shortDesc}
                          </p>
                        )}

                        <div className="flex flex-wrap items-center justify-center md:justify-start gap-2 pt-1.5">
                          {onOrderProduct && (
                            <button
                              type="button"
                              onClick={() => onOrderProduct(p)}
                              className="px-4 sm:px-5 py-2 sm:py-2.5 rounded-full bg-[#FFD84D] hover:bg-[#ffe37a] text-[#3A2500] font-bold text-xs sm:text-sm inline-flex items-center gap-1.5 shadow-md transition-colors whitespace-nowrap"
                            >
                              <ShoppingBag className="w-4 h-4" /> অর্ডার করুন
                            </button>
                          )}
                          <a
                            href={`tel:${phone.replace(/[^0-9+]/g, '')}`}
                            className="px-3.5 sm:px-4 py-2 sm:py-2.5 rounded-full bg-white hover:bg-emerald-50 text-[#04422F] font-semibold text-xs sm:text-sm inline-flex items-center gap-1.5 shadow-sm transition-colors whitespace-nowrap"
                          >
                            <PhoneCall className="w-4 h-4" /> {phone}
                          </a>
                        </div>
                      </div>
                    </div>
                  );
                }

                const s = item.slider;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => onNavigate(s.linkType, s.linkTarget)}
                    className="p360-slide text-left grid grid-cols-1 md:grid-cols-2 items-center gap-5 md:gap-8 px-14 sm:px-20 py-7 md:py-9 text-white min-h-[220px]"
                  >
                    <div className="space-y-2.5 text-center md:text-left">
                      <div className="flex flex-wrap items-center justify-center md:justify-start gap-2">
                        {s.badgeText && (
                          <span className="px-2.5 py-0.5 rounded-md bg-[#FFD84D] text-[#3A2500] text-xs font-bold">
                            {s.badgeText}
                          </span>
                        )}
                        {s.isNewPriority && (
                          <span className="px-2 py-0.5 rounded-md bg-[#FF2E63] text-white text-xs font-semibold">
                            নতুন অগ্রাধিকার
                          </span>
                        )}
                      </div>
                      <h3 className="p360-display text-2xl sm:text-3xl font-bold leading-snug">
                        {s.title}
                      </h3>
                      {s.subtitle && (
                        <p className="text-sm sm:text-base text-emerald-50/90">{s.subtitle}</p>
                      )}
                    </div>
                    {s.imageUrl && (
                      <div className="h-[190px] sm:h-[240px] flex items-center justify-center">
                        <img
                          src={s.imageUrl}
                          alt={s.title}
                          className="w-full h-full object-contain rounded-2xl border border-white/15 bg-black/10"
                        />
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {items.length > 1 && (
            <div className="flex items-center justify-center gap-3 mt-4">
              <div className="p360-dots !mt-0 flex-wrap">
                {items.slice(0, 12).map((item, i) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => goTo(i)}
                    aria-current={i === safeIdx ? 'true' : undefined}
                    aria-label={`Slide ${i + 1}`}
                  />
                ))}
              </div>
              <button
                type="button"
                onClick={() => setPaused((p) => !p)}
                className="p-1.5 rounded-full bg-white border border-slate-200 text-[#4A1780] hover:bg-purple-50 shadow-xs"
                aria-label={paused ? 'স্লাইডার চালু করুন' : 'স্লাইডার থামান'}
              >
                {paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
