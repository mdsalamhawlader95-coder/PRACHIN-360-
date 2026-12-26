import { Gift, HeartPulse, Leaf, Package, Pill, Sparkles } from 'lucide-react';

interface ProductVisualProps {
  name: string;
  accentTone?: string;
  giftNote?: string;
  discountPercent?: number;
  className?: string;
}

const TONE_MAP: Record<
  string,
  { bg: string; surface: string; ink: string; sub: string; iconBg: string }
> = {
  emerald: {
    bg: 'from-[#0B3B36] via-[#0F5149] to-[#136B5E]',
    surface: 'bg-white/10 border-white/15',
    ink: 'text-white',
    sub: 'text-emerald-100/90',
    iconBg: 'bg-emerald-400/20 text-emerald-100',
  },
  amber: {
    bg: 'from-[#4A2C0A] via-[#784611] to-[#9A5A14]',
    surface: 'bg-white/10 border-white/15',
    ink: 'text-white',
    sub: 'text-amber-100/90',
    iconBg: 'bg-amber-400/20 text-amber-100',
  },
  crimson: {
    bg: 'from-[#4F0E1B] via-[#78162A] to-[#8E1B31]',
    surface: 'bg-white/10 border-white/15',
    ink: 'text-white',
    sub: 'text-rose-100/90',
    iconBg: 'bg-rose-400/20 text-rose-100',
  },
  slate: {
    bg: 'from-[#1E293B] via-[#334155] to-[#475569]',
    surface: 'bg-white/10 border-white/15',
    ink: 'text-white',
    sub: 'text-slate-200/90',
    iconBg: 'bg-white/15 text-white',
  },
};

export function ProductVisual({
  name,
  accentTone = 'emerald',
  giftNote,
  discountPercent = 0,
  className = '',
}: ProductVisualProps) {
  const tone = TONE_MAP[accentTone] || TONE_MAP.emerald;

  const renderIcon = () => {
    if (name.includes('Paracetamol') || name.includes('ওষুধ')) return <Pill className="w-8 h-8" strokeWidth={1.7} />;
    if (name.includes('কালোজিরা') || name.includes('মধু')) return <Sparkles className="w-8 h-8" strokeWidth={1.7} />;
    if (name.includes('উদ্যোক্তা')) return <Package className="w-8 h-8" strokeWidth={1.7} />;
    if (name.includes('অয়েল')) return <HeartPulse className="w-8 h-8" strokeWidth={1.7} />;
    return <Leaf className="w-8 h-8" strokeWidth={1.7} />;
  };

  return (
    <div
      className={`relative overflow-hidden rounded-xl bg-gradient-to-br ${tone.bg} p-5 flex flex-col justify-between ${className}`}
    >
      {/* Subtle geometric accent rings */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-8 -top-8 w-32 h-32 rounded-full border border-white/10"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-3 -top-3 w-20 h-20 rounded-full border border-white/10"
      />

      <div className="relative flex items-start justify-between gap-2">
        <div className={`w-12 h-12 rounded-xl flex items-center justify-center ${tone.iconBg}`}>
          {renderIcon()}
        </div>
        {discountPercent > 0 && (
          <span className="text-xs font-semibold tabular-nums text-white/95 tracking-tight">
            {discountPercent}% ছাড়
          </span>
        )}
      </div>

      <div className="relative mt-6">
        <p className={`text-sm font-semibold leading-snug line-clamp-2 ${tone.ink}`}>{name}</p>
        {giftNote ? (
          <p className={`mt-1.5 text-xs flex items-center gap-1.5 ${tone.sub}`}>
            <Gift className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{giftNote}</span>
          </p>
        ) : (
          <p className={`mt-1.5 text-xs ${tone.sub}`}>PRACHIN 360 স্টোর</p>
        )}
      </div>
    </div>
  );
}
