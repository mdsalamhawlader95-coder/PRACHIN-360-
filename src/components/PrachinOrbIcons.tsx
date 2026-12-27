import React, { useState } from 'react';
import { IconMapper } from './IconMapper.tsx';

export interface OrbPalette {
  a: string; // light stop
  b: string; // mid stop
  d: string; // deep shadow / 3D base
  x: string; // strong text color
  c: string; // category border / accent
  art: number; // default art webp index (0..77)
}

/** Vibrant 3D glossy orb palettes matching prachin360-master.html */
export const ORB_PALETTES: Array<{ a: string; b: string; d: string; x: string }> = [
  { a: '#FF6680', b: '#FA0F36', d: '#B5084D', x: '#81081C' }, // 0 ruby
  { a: '#52FF67', b: '#05F022', d: '#17A207', x: '#088117' }, // 1 neon green
  { a: '#974DFF', b: '#6505EB', d: '#22079D', x: '#3B0881' }, // 2 royal purple
  { a: '#FFC366', b: '#FA9E0F', d: '#B54908', x: '#815208' }, // 3 gold orange
  { a: '#70FFFF', b: '#2DFBFB', d: '#09D3A4', x: '#088181' }, // 4 aqua cyan
  { a: '#FF4DCB', b: '#EB05A8', d: '#9D0794', x: '#81085E' }, // 5 magenta pink
  { a: '#66CCFF', b: '#0FABFA', d: '#08A4B5', x: '#085981' }, // 6 sky blue
  { a: '#FF70A6', b: '#FB2D7A', d: '#D30983', x: '#810835' }, // 7 rose
  { a: '#2CFF1A', b: '#13B904', d: '#256C04', x: '#128108' }, // 8 emerald
  { a: '#8666FF', b: '#410FFA', d: '#080CB5', x: '#220881' }, // 9 indigo
  { a: '#FFB870', b: '#FB942D', d: '#D33F09', x: '#814508' }, // 10 tangerine
  { a: '#1AFFD0', b: '#04B994', d: '#046C3E', x: '#088168' }, // 11 teal
  { a: '#FF66F2', b: '#FA0FE6', d: '#9C08B5', x: '#810877' }, // 12 orchid
  { a: '#BEFF52', b: '#97F005', d: '#8BA207', x: '#548108' }, // 13 lime
  { a: '#7170FF', b: '#2E2DFB', d: '#0937D3', x: '#090881' }, // 14 cobalt
  { a: '#FFF666', b: '#FAED0F', d: '#B58308', x: '#817B08' }, // 15 yellow gold
];

/** Exact category styling for all 12 real categories */
export const CATEGORY_ORB_META: Record<string, OrbPalette> = {
  money: { a: '#FF7A94', b: '#FF2E55', d: '#B5002C', x: '#81081C', c: '#A31D35', art: 2 },
  business: { a: '#FFCF66', b: '#F5A400', d: '#A96A00', x: '#7A4A00', c: '#C47A00', art: 31 },
  health: { a: '#66E3AC', b: '#00B86B', d: '#007343', x: '#005A34', c: '#008A52', art: 26 },
  contact: { a: '#66E6DB', b: '#00B8A9', d: '#007368', x: '#00544C', c: '#0B7A62', art: 17 },
  more_money: { a: '#FF85C2', b: '#F0149B', d: '#A30066', x: '#7A004C', c: '#B01E62', art: 10 },
  travel: { a: '#73ACFF', b: '#1777FF', d: '#0047B3', x: '#003585', c: '#1260D6', art: 39 },
  account: { a: '#A694FF', b: '#6B4DFF', d: '#3A20C0', x: '#281394', c: '#4A1780', art: 45 },
  social: { a: '#C985FF', b: '#A32CF0', d: '#6A0DAD', x: '#4D0780', c: '#7B2FF7', art: 67 },
  new: { a: '#FF8AD4', b: '#EB05A8', d: '#9D0794', x: '#75046E', c: '#B01E62', art: 55 },
  emergency: { a: '#FFA673', b: '#FF6A13', d: '#B33F00', x: '#852D00', c: '#C2410C', art: 28 },
  support: { a: '#9BE066', b: '#4DAF00', d: '#2D6B00', x: '#214F00', c: '#3B8A00', art: 60 },
  multivendor_packs: { a: '#66D8EE', b: '#009FC2', d: '#00647A', x: '#004859', c: '#007B96', art: 73 },
};

/** Maps specific real service IDs to the matching 3D WebP ART illustration (0..77) */
export const SERVICE_ART_MAP: Record<string, number> = {
  send_money: 0,
  cash_out: 1,
  add_money: 2,
  payment: 3,
  recharge: 4,
  pay_bill: 5,
  fund_transfer: 6,
  payment_gateway: 7,
  remittance: 8,
  savings: 9,
  wallet_referral: 10,
  loan: 11,
  microfinance: 12,
  insurance: 13,
  pay_later: 14,
  education_fee: 15,
  bd_tax: 16,
  donation: 11,
  super_shop: 3,
  landing_page: 31,
  courier: 35,
  entrepreneur: 32,
  dealer: 33,
  grocery: 34,
  land_trade: 36,
  share_link: 37,
  website: 38,
  vendor_setup: 31,
  wholesale: 33,
  order_tracking: 35,
  delivery_partner: 43,
  doctor_directory: 20,
  health_library: 26,
  lab_test: 21,
  unani: 22,
  ayurvedic: 23,
  homeo: 24,
  allopathy: 25,
  hakim_kabiraj: 26,
  food_supplement: 27,
};

export function resolveServiceArt(serviceId: string, categoryId: string, index: number): number {
  if (serviceId in SERVICE_ART_MAP) return SERVICE_ART_MAP[serviceId];
  const catBase = CATEGORY_ORB_META[categoryId]?.art ?? 0;
  return (catBase + index * 3) % 78;
}

export function getServicePalette(index: number) {
  return ORB_PALETTES[Math.abs(index) % ORB_PALETTES.length];
}

export function PrachinOrb({
  artId,
  fallbackIcon,
  palette,
  delaySeconds = 0,
  size = 'md',
  className = '',
}: {
  artId: number;
  fallbackIcon?: string;
  palette: { a: string; b: string; d: string; x?: string };
  delaySeconds?: number;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}) {
  const [imgFailed, setImgFailed] = useState(false);

  const sizeClass =
    size === 'sm'
      ? 'p360-orb-sm'
      : size === 'lg'
        ? 'p360-orb-lg'
        : size === 'xl'
          ? 'p360-orb-xl'
          : '';

  const style = {
    '--a': palette.a,
    '--b': palette.b,
    '--d': palette.d,
    '--x': palette.x || palette.d,
    '--t': `${delaySeconds.toFixed(1)}s`,
  } as React.CSSProperties;

  return (
    <span className={`p360-orb ${sizeClass} ${className}`} style={style}>
      {!imgFailed ? (
        <img
          src={`/assets/prachin-design/art/${artId}.webp`}
          alt=""
          loading="lazy"
          decoding="async"
          onError={() => setImgFailed(true)}
        />
      ) : (
        <IconMapper
          name={fallbackIcon || 'Sparkles'}
          className="relative z-10 w-1/2 h-1/2 text-white drop-shadow"
          strokeWidth={2}
        />
      )}
    </span>
  );
}

/** Shared SVG symbol definitions for the 360° dial icons (extracted from prachin360-master.html) */
export function PrachinSvgSprite() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      style={{ position: 'absolute', width: 0, height: 0, overflow: 'hidden' }}
      aria-hidden="true"
    >
      <defs>
        <symbol id="p360-i-send" viewBox="0 0 24 24">
          <path d="M10 14l11 -11" />
          <path d="M21 3l-6.5 18a.55 .55 0 0 1 -1 0l-3.5 -7l-7 -3.5a.55 .55 0 0 1 0 -1l18 -6.5" />
        </symbol>
        <symbol id="p360-i-test-pipe" viewBox="0 0 24 24">
          <path d="M20 8.04l-12.122 12.124a2.857 2.857 0 1 1 -4.041 -4.04l12.122 -12.124" />
          <path d="M7 13h8" />
          <path d="M19 15l1.5 1.6a2 2 0 1 1 -3 0l1.5 -1.6" />
          <path d="M15 3l6 6" />
        </symbol>
        <symbol id="p360-i-urgent" viewBox="0 0 24 24">
          <path d="M8 16v-4a4 4 0 0 1 8 0v4" />
          <path d="M3 12h1m8 -9v1m8 8h1m-15.4 -6.4l.7 .7m12.1 -.7l-.7 .7" />
          <path d="M6 17a1 1 0 0 1 1 -1h10a1 1 0 0 1 1 1v2a1 1 0 0 1 -1 1h-10a1 1 0 0 1 -1 -1l0 -2" />
        </symbol>
        <symbol id="p360-i-shopping-cart" viewBox="0 0 24 24">
          <path d="M4 19a2 2 0 1 0 4 0a2 2 0 1 0 -4 0" />
          <path d="M15 19a2 2 0 1 0 4 0a2 2 0 1 0 -4 0" />
          <path d="M17 17h-11v-14h-2" />
          <path d="M6 5l14 1l-1 7h-13" />
        </symbol>
        <symbol id="p360-i-ticket" viewBox="0 0 24 24">
          <path d="M15 5l0 2" />
          <path d="M15 11l0 2" />
          <path d="M15 17l0 2" />
          <path d="M5 5h14a2 2 0 0 1 2 2v3a2 2 0 0 0 0 4v3a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-3a2 2 0 0 0 0 -4v-3a2 2 0 0 1 2 -2" />
        </symbol>
        <symbol id="p360-i-report" viewBox="0 0 24 24">
          <path d="M8 5h-2a2 2 0 0 0 -2 2v12a2 2 0 0 0 2 2h5.697" />
          <path d="M18 14v4h4" />
          <path d="M18 11v-4a2 2 0 0 0 -2 -2h-2" />
          <path d="M8 5a2 2 0 0 1 2 -2h2a2 2 0 0 1 2 2a2 2 0 0 1 -2 2h-2a2 2 0 0 1 -2 -2" />
          <path d="M14 18a4 4 0 1 0 8 0a4 4 0 1 0 -8 0" />
          <path d="M8 11h4" />
          <path d="M8 15h3" />
        </symbol>
        <symbol id="p360-i-tag" viewBox="0 0 24 24">
          <path d="M6.5 7.5a1 1 0 1 0 2 0a1 1 0 1 0 -2 0" />
          <path d="M3 6v5.172a2 2 0 0 0 .586 1.414l7.71 7.71a2.41 2.41 0 0 0 3.408 0l5.592 -5.592a2.41 2.41 0 0 0 0 -3.408l-7.71 -7.71a2 2 0 0 0 -1.414 -.586h-5.172a3 3 0 0 0 -3 3" />
        </symbol>
        <symbol id="p360-i-chalkboard" viewBox="0 0 24 24">
          <path d="M8 19h-3a2 2 0 0 1 -2 -2v-10a2 2 0 0 1 2 -2h14a2 2 0 0 1 2 2v11a1 1 0 0 1 -1 1" />
          <path d="M11 17a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v1a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1l0 -1" />
        </symbol>
        <symbol id="p360-i-news" viewBox="0 0 24 24">
          <path d="M16 6h3a1 1 0 0 1 1 1v11a2 2 0 0 1 -4 0v-13a1 1 0 0 0 -1 -1h-10a1 1 0 0 0 -1 1v12a3 3 0 0 0 3 3h11" />
          <path d="M8 8l4 0" />
          <path d="M8 12l4 0" />
          <path d="M8 16l4 0" />
        </symbol>
        <symbol id="p360-i-robot" viewBox="0 0 24 24">
          <path d="M6 6a2 2 0 0 1 2 -2h8a2 2 0 0 1 2 2v4a2 2 0 0 1 -2 2h-8a2 2 0 0 1 -2 -2l0 -4" />
          <path d="M12 2v2" />
          <path d="M9 12v9" />
          <path d="M15 12v9" />
          <path d="M5 16l4 -2" />
          <path d="M15 14l4 2" />
          <path d="M9 18h6" />
          <path d="M10 8v.01" />
          <path d="M14 8v.01" />
        </symbol>
        <symbol id="p360-i-chat" viewBox="0 0 24 24">
          <path d="M3 20l1.3 -3.9a9 8 0 1 1 3.4 2.9l-4.7 1" />
        </symbol>
        <symbol id="p360-i-briefcase" viewBox="0 0 24 24">
          <path d="M3 9a2 2 0 0 1 2 -2h14a2 2 0 0 1 2 2v9a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2l0 -9" />
          <path d="M8 7v-2a2 2 0 0 1 2 -2h4a2 2 0 0 1 2 2v2" />
        </symbol>
      </defs>
    </svg>
  );
}
