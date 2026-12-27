import React, { useEffect, useRef } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

interface PartnerItem {
  name: string;
  color: string;
  art: number;
}

const PAYMENT_PARTNERS: PartnerItem[] = [
  { name: 'বিকাশ', color: '#E0116B', art: 4 },
  { name: 'নগদ', color: '#EE6A00', art: 2 },
  { name: 'রকেট', color: '#7A1FA2', art: 0 },
  { name: 'উপায়', color: '#0067B1', art: 10 },
  { name: 'ভিসা ও মাস্টারকার্ড', color: '#1A3C8C', art: 7 },
];

const COURIER_PARTNERS: PartnerItem[] = [
  { name: 'পাঠাও', color: '#D32F2F', art: 43 },
  { name: 'স্টেডফাস্ট', color: '#00875A', art: 35 },
  { name: 'রেডএক্স', color: '#C62828', art: 18 },
  { name: 'সুন্দরবন কুরিয়ার', color: '#2E7D32', art: 9 },
  { name: 'পেপারফ্লাই', color: '#1565C0', art: 39 },
];

function PartnerRail({
  title,
  items,
  prevLabel,
  nextLabel,
}: {
  title: string;
  items: PartnerItem[];
  prevLabel: string;
  nextLabel: string;
}) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const pauseUntilRef = useRef<number>(0);

  const stepScroll = (dir: 1 | -1) => {
    const tr = trackRef.current;
    if (!tr) return;
    pauseUntilRef.current = Date.now() + 4500;
    const card = tr.querySelector<HTMLElement>('.p360-pt');
    const step = (card?.offsetWidth || 160) + 14;
    const max = tr.scrollWidth - tr.clientWidth;
    if (dir === 1 && tr.scrollLeft >= max - 6) {
      tr.scrollTo({ left: 0, behavior: 'smooth' });
    } else if (dir === -1 && tr.scrollLeft <= 6) {
      tr.scrollTo({ left: max, behavior: 'smooth' });
    } else {
      tr.scrollBy({ left: dir * step, behavior: 'smooth' });
    }
  };

  useEffect(() => {
    const prefersReduced = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    if (prefersReduced) return;
    const timer = window.setInterval(() => {
      if (Date.now() < pauseUntilRef.current) return;
      const tr = trackRef.current;
      if (!tr) return;
      const max = tr.scrollWidth - tr.clientWidth;
      if (max <= 4) return;
      if (tr.scrollLeft >= max - 6) {
        tr.scrollTo({ left: 0, behavior: 'smooth' });
      } else {
        const card = tr.querySelector<HTMLElement>('.p360-pt');
        const step = (card?.offsetWidth || 160) + 14;
        tr.scrollBy({ left: step, behavior: 'smooth' });
      }
    }, 2600);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <section className="min-w-0">
      <h2 className="p360-display text-2xl font-bold text-white mb-3">{title}</h2>
      <div className="p360-rail">
        <button
          type="button"
          onClick={() => stepScroll(-1)}
          aria-label={prevLabel}
          className="p360-arr p360-arr-sm p360-prev"
        >
          <ChevronLeft className="w-6 h-6" strokeWidth={2.5} />
        </button>
        <button
          type="button"
          onClick={() => stepScroll(1)}
          aria-label={nextLabel}
          className="p360-arr p360-arr-sm p360-next"
        >
          <ChevronRight className="w-6 h-6" strokeWidth={2.5} />
        </button>
        <div
          ref={trackRef}
          className="p360-rtrack"
          onMouseEnter={() => {
            pauseUntilRef.current = Date.now() + 60000;
          }}
          onMouseLeave={() => {
            pauseUntilRef.current = 0;
          }}
          onTouchStart={() => {
            pauseUntilRef.current = Date.now() + 4500;
          }}
        >
          {items.map((pt) => (
            <div
              key={pt.name}
              className="p360-pt"
              style={{ '--c': pt.color } as React.CSSProperties}
            >
              <img
                src={`/assets/prachin-design/art/${pt.art}.webp`}
                alt={pt.name}
                loading="lazy"
                className="w-[54px] h-[54px] object-contain"
              />
              <b className="text-[15px] leading-snug">{pt.name}</b>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export function PrachinPartnerRails() {
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-7">
        <PartnerRail
          title="পেমেন্ট গেটওয়ে"
          items={PAYMENT_PARTNERS}
          prevLabel="আগের পেমেন্ট মাধ্যম"
          nextLabel="পরের পেমেন্ট মাধ্যম"
        />
        <PartnerRail
          title="কুরিয়ার সার্ভিস"
          items={COURIER_PARTNERS}
          prevLabel="আগের কুরিয়ার"
          nextLabel="পরের কুরিয়ার"
        />
      </div>
      <p className="text-xs text-[#E6DCFA]/80 pt-1">
        প্রস্তাবিত তালিকা। চুক্তি হওয়ার পর অনুমোদিত লোগো ও সংযোগ যুক্ত হবে।
      </p>
    </div>
  );
}
