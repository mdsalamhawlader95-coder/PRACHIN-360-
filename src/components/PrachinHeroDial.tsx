import React, { useMemo } from 'react';
import { BookOpen, Building2, Eye, EyeOff, MessageCircle, Stethoscope } from 'lucide-react';
import type { ServiceCategory } from '../data/services.ts';
import { PrachinOrb } from './PrachinOrbIcons.tsx';

interface PrachinHeroDialProps {
  headline: string;
  leadText: string;
  totalServiceCount: number;
  vendorCount: number;
  threadCount: number;
  walletBalance: number;
  balanceShown: boolean;
  showWalletButton: boolean;
  showHealthLibrary: boolean;
  showDoctorDirectory: boolean;
  categories: ServiceCategory[];
  onToggleBalance: () => void;
  onQuickWallet: (txType: string, serviceName: string) => void;
  onSelectCategory: (catId: string) => void;
  onOpenChat: () => void;
  onOpenHealth: () => void;
  onOpenDoctors: () => void;
  onOpenSaas: () => void;
}

const DIAL_ICONS: Record<string, { icon: string; color: string }> = {
  money: { icon: '#p360-i-send', color: '#F2C14E' },
  business: { icon: '#p360-i-shopping-cart', color: '#FFD98A' },
  health: { icon: '#p360-i-test-pipe', color: '#5CC9A0' },
  contact: { icon: '#p360-i-chat', color: '#6FD6DF' },
  more_money: { icon: '#p360-i-tag', color: '#F0A3DD' },
  travel: { icon: '#p360-i-ticket', color: '#8FB8FF' },
  account: { icon: '#p360-i-report', color: '#C6D0DE' },
  social: { icon: '#p360-i-news', color: '#C4A8FF' },
  new: { icon: '#p360-i-robot', color: '#FF9ECF' },
  emergency: { icon: '#p360-i-urgent', color: '#FF8A6B' },
  support: { icon: '#p360-i-chalkboard', color: '#A9DC7A' },
  multivendor_packs: { icon: '#p360-i-briefcase', color: '#7CE8FF' },
};

const QUICK_TILES = [
  {
    txType: 'send_money',
    label: 'সেন্ড মানি',
    art: 0,
    delay: 0,
    palette: { a: '#FF6680', b: '#FA0F36', d: '#B5084D', x: '#81081C' },
  },
  {
    txType: 'recharge',
    label: 'রিচার্জ',
    art: 4,
    delay: -2.8,
    palette: { a: '#70FFFF', b: '#2DFBFB', d: '#09D3A4', x: '#088181' },
  },
  {
    txType: 'cash_out',
    label: 'ক্যাশ আউট',
    art: 1,
    delay: -0.7,
    palette: { a: '#52FF67', b: '#05F022', d: '#17A207', x: '#088117' },
  },
  {
    txType: 'merchant_pay',
    label: 'পেমেন্ট',
    art: 3,
    delay: -2.1,
    palette: { a: '#FFC366', b: '#FA9E0F', d: '#B54908', x: '#815208' },
  },
];

function polar(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return [cx + r * Math.cos(rad), cy + r * Math.sin(rad)];
}

export function PrachinHeroDial({
  headline,
  leadText,
  totalServiceCount,
  vendorCount,
  threadCount,
  walletBalance,
  balanceShown,
  showWalletButton,
  showHealthLibrary,
  showDoctorDirectory,
  categories,
  onToggleBalance,
  onQuickWallet,
  onSelectCategory,
  onOpenChat,
  onOpenHealth,
  onOpenDoctors,
  onOpenSaas,
}: PrachinHeroDialProps) {
  const sectors = useMemo(() => {
    const count = Math.max(categories.length, 1);
    const step = 360 / count;
    const gap = 1.6;
    const cx = 200;
    const cy = 200;
    const outerR = 192;
    const innerR = 118;
    const iconR = (outerR + innerR) / 2;

    return categories.map((cat, idx) => {
      const a0 = idx * step + gap;
      const a1 = (idx + 1) * step - gap;
      const mid = (a0 + a1) / 2;
      const [ox0, oy0] = polar(cx, cy, outerR, a0);
      const [ox1, oy1] = polar(cx, cy, outerR, a1);
      const [ix1, iy1] = polar(cx, cy, innerR, a1);
      const [ix0, iy0] = polar(cx, cy, innerR, a0);
      const [iconX, iconY] = polar(cx, cy, iconR, mid);
      const largeArc = a1 - a0 > 180 ? 1 : 0;

      const d = `M${ox0.toFixed(1)} ${oy0.toFixed(1)}A${outerR} ${outerR} 0 ${largeArc} 1 ${ox1.toFixed(1)} ${oy1.toFixed(1)}L${ix1.toFixed(1)} ${iy1.toFixed(1)}A${innerR} ${innerR} 0 ${largeArc} 0 ${ix0.toFixed(1)} ${iy0.toFixed(1)}Z`;
      const meta = DIAL_ICONS[cat.id] || { icon: '#p360-i-robot', color: '#F2C14E' };

      return {
        cat,
        d,
        iconX: iconX - 16,
        iconY: iconY - 16,
        icon: meta.icon,
        color: meta.color,
      };
    });
  }, [categories]);

  const toBnDigits = (num: number) =>
    String(num).replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[Number(d)]);

  return (
    <section className="p360-hero">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-[1.15fr_0.85fr] gap-7 lg:gap-10 items-center min-w-0">
        {/* Left: Headline, quick orb actions & real app shortcut controls */}
        <div className="space-y-4 sm:space-y-5 min-w-0">
          <div>
            <h1 className="p360-display text-[28px] sm:text-5xl lg:text-[52px] font-bold leading-[1.2] tracking-tight text-white text-balance break-words">
              {headline}
            </h1>
            <p className="mt-2.5 sm:mt-3 text-xs sm:text-base text-[#EFE6FF] max-w-xl leading-relaxed">
              {leadText}
            </p>
          </div>

          {/* 4 Quick 3D Orb Action Tiles */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3 max-w-xl">
            {QUICK_TILES.map((q) => (
              <button
                key={q.txType}
                type="button"
                onClick={() => onQuickWallet(q.txType, q.label)}
                className="p360-quick-tile safe-item group"
              >
                <PrachinOrb
                  artId={q.art}
                  palette={q.palette}
                  delaySeconds={q.delay}
                  size="md"
                />
                <span className="text-xs sm:text-sm font-semibold text-white group-hover:text-[#FFD84D] transition-colors truncate max-w-full">
                  {q.label}
                </span>
              </button>
            ))}
          </div>

          {/* Preserved Real App Shortcuts (Balance, Chat, Health Library, Doctors, SaaS Hub) */}
          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            {showWalletButton && (
              <button
                type="button"
                onClick={onToggleBalance}
                className="px-4 py-2 rounded-full bg-[#E8B23A] hover:bg-[#F5C54E] text-[#2B1B00] font-bold text-xs sm:text-sm inline-flex items-center gap-2 shadow-md transition-colors whitespace-nowrap"
              >
                {balanceShown ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                <span className="font-mono tabular-nums">
                  {balanceShown ? `৳ ${walletBalance.toLocaleString('en-US')}.00` : 'ব্যালেন্স দেখুন'}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={onOpenChat}
              className="px-4 py-2 rounded-full bg-[#0B7A62] hover:bg-[#0E9477] text-white font-semibold text-xs sm:text-sm inline-flex items-center gap-1.5 shadow-md transition-colors whitespace-nowrap"
            >
              <MessageCircle className="w-4 h-4" /> চ্যাট খুলুন
            </button>
            {showHealthLibrary && (
              <button
                type="button"
                onClick={onOpenHealth}
                className="px-3.5 py-2 rounded-full bg-white/15 hover:bg-white/25 border border-white/25 text-white font-semibold text-xs sm:text-sm inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <BookOpen className="w-4 h-4" /> স্বাস্থ্য লাইব্রেরি
              </button>
            )}
            {showDoctorDirectory && (
              <button
                type="button"
                onClick={onOpenDoctors}
                className="px-3.5 py-2 rounded-full bg-white/15 hover:bg-white/25 border border-white/25 text-white font-semibold text-xs sm:text-sm inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <Stethoscope className="w-4 h-4" /> ডাক্তার ডিরেক্টরি
              </button>
            )}
            <button
              type="button"
              onClick={onOpenSaas}
              className="px-3.5 py-2 rounded-full bg-white/15 hover:bg-white/25 border border-white/25 text-white font-semibold text-xs sm:text-sm inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Building2 className="w-4 h-4" /> SaaS হাব
            </button>
          </div>

          {/* Real KPI Summary Strip */}
          <div className="flex flex-wrap items-center gap-6 pt-2 text-[#EFE6FF]">
            <div>
              <p className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-[#FFD84D]">
                {totalServiceCount}
              </p>
              <p className="text-[11px] sm:text-xs opacity-85">সার্ভিস ও সেটআপ</p>
            </div>
            <div className="h-8 w-px bg-white/20" />
            <div>
              <p className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-[#FFD84D]">
                {vendorCount}
              </p>
              <p className="text-[11px] sm:text-xs opacity-85">ভেন্ডর শপ</p>
            </div>
            <div className="h-8 w-px bg-white/20" />
            <div>
              <p className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-[#FFD84D]">
                {threadCount}
              </p>
              <p className="text-[11px] sm:text-xs opacity-85">চ্যাট চ্যানেল</p>
            </div>
          </div>
        </div>

        {/* Right: Interactive 360° SVG Radial Dial + 4 Floating 3D Orbs */}
        <div className="p360-dial">
          <svg
            viewBox="0 0 400 400"
            className="block w-full fill-none"
            strokeWidth={1.9}
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            {sectors.map((s) => (
              <g
                key={s.cat.id}
                role="button"
                tabIndex={0}
                aria-label={`${s.cat.titleBn}, ${toBnDigits(s.cat.items.length)}টি সেবা`}
                className="p360-dial-sector cursor-pointer focus:outline-none"
                onClick={() => onSelectCategory(s.cat.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectCategory(s.cat.id);
                  }
                }}
              >
                <path d={s.d} />
                <use
                  href={s.icon}
                  x={s.iconX}
                  y={s.iconY}
                  width="32"
                  height="32"
                  style={{ color: s.color, pointerEvents: 'none', stroke: 'currentColor' }}
                />
                <title>
                  {s.cat.titleBn} ({toBnDigits(s.cat.items.length)}টি সেবা)
                </title>
              </g>
            ))}
          </svg>

          <div className="p360-dial-mid">
            <div className="p360-logo-3d-wrap">
              <div className="p360-logo-3d relative w-[124px] h-[124px] sm:w-[144px] sm:h-[144px] bg-[#0B1F3A] border-2 border-[#E8B23A]/80 flex flex-col items-center justify-center p-1.5">
                <img
                  src="/assets/aistudio/WhatsApp_Image_2026-11-11_at_9.57.31_AM_a605ca95.jpeg"
                  alt="Prachin 360 Degree"
                  className="w-full h-full object-cover rounded-[16px]"
                />
                <span className="absolute bottom-1.5 left-1/2 -translate-x-1/2 px-2.5 py-0.5 rounded-full bg-[#1B0B3B]/90 border border-[#E8B23A]/80 text-[10px] sm:text-[11px] font-bold text-[#FFD84D] whitespace-nowrap shadow-md">
                  {toBnDigits(Math.max(112, totalServiceCount))}টি সেবা
                </span>
              </div>
            </div>
          </div>

          {/* 4 Floating 3D Orbs around the dial */}
          <span className="p360-fl p360-f0" aria-hidden="true">
            <PrachinOrb
              artId={0}
              size="sm"
              delaySeconds={-0.7}
              palette={{ a: '#FF6680', b: '#FA0F36', d: '#B5084D', x: '#81081C' }}
            />
          </span>
          <span className="p360-fl p360-f1" aria-hidden="true">
            <PrachinOrb
              artId={28}
              size="sm"
              delaySeconds={-2.8}
              palette={{ a: '#7170FF', b: '#2E2DFB', d: '#0937D3', x: '#090881' }}
            />
          </span>
          <span className="p360-fl p360-f2" aria-hidden="true">
            <PrachinOrb
              artId={53}
              size="sm"
              delaySeconds={-0.9}
              palette={{ a: '#BAFF1A', b: '#83B904', d: '#656C04', x: '#5D8108' }}
            />
          </span>
          <span className="p360-fl p360-f3" aria-hidden="true">
            <PrachinOrb
              artId={40}
              size="sm"
              delaySeconds={-3.0}
              palette={{ a: '#A7FF52', b: '#79F005', d: '#77A207', x: '#448108' }}
            />
          </span>
        </div>
      </div>
    </section>
  );
}
