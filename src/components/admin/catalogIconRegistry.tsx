import React from 'react';
import {
  Activity,
  Ambulance,
  BookOpen,
  Briefcase,
  Building2,
  Car,
  CheckCircle2,
  Cpu,
  CreditCard,
  FileCheck2,
  FolderOpen,
  Globe,
  GraduationCap,
  Handshake,
  Headphones,
  HeartHandshake,
  Home,
  Hotel,
  Landmark,
  Layers,
  MapPin,
  Monitor,
  Navigation,
  PhoneCall,
  Plane,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  Smartphone,
  Stethoscope,
  Store,
  Tractor,
  Truck,
  UserCheck,
  Users,
  Wallet,
  Wrench,
} from 'lucide-react';

export interface CatalogIconOption {
  key: string;
  labelBn: string;
  domain: string;
  Icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
}

// Unified Corporate Outline SVG Icon Registry (no herbal/leaf/3D clutter)
export const CATALOG_ICON_OPTIONS: CatalogIconOption[] = [
  { key: 'Layers', labelBn: 'সাধারণ ক্যাটাগরি', domain: 'General', Icon: Layers },
  { key: 'Store', labelBn: 'ব্যবসা ও দোকান', domain: 'Business', Icon: Store },
  { key: 'Briefcase', labelBn: 'ব্যবসা / চাকরি', domain: 'Business', Icon: Briefcase },
  { key: 'Handshake', labelBn: 'উদ্যোক্তা ও অংশীদারিত্ব', domain: 'Business', Icon: Handshake },
  { key: 'Building2', labelBn: 'ভবন ও প্রপার্টি', domain: 'Property', Icon: Building2 },
  { key: 'Home', labelBn: 'বাড়ি ও ভাড়া', domain: 'Property', Icon: Home },
  { key: 'MapPin', labelBn: 'জমি ও লোকেশন', domain: 'Property', Icon: MapPin },
  { key: 'Stethoscope', labelBn: 'স্বাস্থ্য ও ডাক্তার', domain: 'Health', Icon: Stethoscope },
  { key: 'Activity', labelBn: 'হাসপাতাল ও পরীক্ষা', domain: 'Health', Icon: Activity },
  { key: 'Ambulance', labelBn: 'অ্যাম্বুলেন্স', domain: 'Emergency', Icon: Ambulance },
  { key: 'HeartHandshake', labelBn: 'জরুরি ও মানবিক', domain: 'Emergency', Icon: HeartHandshake },
  { key: 'Landmark', labelBn: 'ব্যাংক ও আর্থিক', domain: 'Finance', Icon: Landmark },
  { key: 'Wallet', labelBn: 'ওয়ালেট ও পেমেন্ট', domain: 'Finance', Icon: Wallet },
  { key: 'CreditCard', labelBn: 'কার্ড ও বিল', domain: 'Finance', Icon: CreditCard },
  { key: 'Truck', labelBn: 'কুরিয়ার ও ডেলিভারি', domain: 'Logistics', Icon: Truck },
  { key: 'Navigation', labelBn: 'ট্র্যাকিং ও রুট', domain: 'Logistics', Icon: Navigation },
  { key: 'Car', labelBn: 'যানবাহন ও রাইড', domain: 'Transport', Icon: Car },
  { key: 'Plane', labelBn: 'ভ্রমণ ও বিমান টিকিট', domain: 'Travel', Icon: Plane },
  { key: 'Hotel', labelBn: 'হোটেল ও আবাসন', domain: 'Travel', Icon: Hotel },
  { key: 'GraduationCap', labelBn: 'শিক্ষা ও কোর্স', domain: 'Education', Icon: GraduationCap },
  { key: 'BookOpen', labelBn: 'প্রশিক্ষণ ও গাইড', domain: 'Education', Icon: BookOpen },
  { key: 'UserCheck', labelBn: 'নিয়োগ ও ক্যারিয়ার', domain: 'Career', Icon: UserCheck },
  { key: 'Wrench', labelBn: 'দৈনন্দিন সেবা ও মেরামত', domain: 'Daily', Icon: Wrench },
  { key: 'FileCheck2', labelBn: 'সরকারি ও নাগরিক নথি', domain: 'Civic', Icon: FileCheck2 },
  { key: 'ShieldCheck', labelBn: 'যাচাই ও নিরাপত্তা', domain: 'Civic', Icon: ShieldCheck },
  { key: 'ShoppingBag', labelBn: 'কেনাকাটা ও শপ', domain: 'Shopping', Icon: ShoppingBag },
  { key: 'ShoppingCart', labelBn: 'মাল্টিভেন্ডর অর্ডার', domain: 'Shopping', Icon: ShoppingCart },
  { key: 'Cpu', labelBn: 'ডিজিটাল ও এআই', domain: 'Tech', Icon: Cpu },
  { key: 'Monitor', labelBn: 'ওয়েব ও সফটওয়্যার', domain: 'Tech', Icon: Monitor },
  { key: 'Smartphone', labelBn: 'মোবাইল অ্যাপ', domain: 'Tech', Icon: Smartphone },
  { key: 'Globe', labelBn: 'অনলাইন সেবা', domain: 'Tech', Icon: Globe },
  { key: 'Tractor', labelBn: 'কৃষি ও খামার', domain: 'Agro', Icon: Tractor },
  { key: 'Users', labelBn: 'সামাজিক ও কমিউনিটি', domain: 'Social', Icon: Users },
  { key: 'PhoneCall', labelBn: 'কল ও সাপোর্ট', domain: 'Support', Icon: PhoneCall },
  { key: 'Headphones', labelBn: 'হেল্প ডেস্ক', domain: 'Support', Icon: Headphones },
  { key: 'FolderOpen', labelBn: 'সাবক্যাটাগরি', domain: 'General', Icon: FolderOpen },
  { key: 'CheckCircle2', labelBn: 'যাচাইকৃত সেবা', domain: 'General', Icon: CheckCircle2 },
];

const ICON_MAP = new Map(CATALOG_ICON_OPTIONS.map((o) => [o.key, o.Icon]));

export function getCatalogIconComponent(iconKey?: string) {
  return ICON_MAP.get(iconKey || 'Layers') || Layers;
}

export function CatalogIconBadge({
  iconKey,
  imageUrl,
  colorHex = '#0F172A',
  size = 'md',
  alt = 'Icon',
}: {
  iconKey?: string;
  imageUrl?: string;
  colorHex?: string;
  size?: 'sm' | 'md' | 'lg';
  alt?: string;
}) {
  const [imgFailed, setImgFailed] = React.useState(false);

  React.useEffect(() => {
    setImgFailed(false);
  }, [imageUrl]);

  const dimClass =
    size === 'sm' ? 'w-9 h-9 rounded-lg' : size === 'lg' ? 'w-14 h-14 rounded-xl' : 'w-11 h-11 rounded-xl';
  const iconClass = size === 'sm' ? 'w-4 h-4' : size === 'lg' ? 'w-7 h-7' : 'w-5 h-5';
  const IconComp = getCatalogIconComponent(iconKey);
  const safeHex = /^#[0-9a-fA-F]{6}$/.test(colorHex) ? colorHex : '#0F172A';

  if (imageUrl && !imgFailed) {
    return (
      <div
        className={`${dimClass} shrink-0 overflow-hidden border border-slate-200 bg-white flex items-center justify-center`}
      >
        <img
          src={imageUrl}
          alt={alt}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover"
        />
      </div>
    );
  }

  return (
    <div
      className={`${dimClass} shrink-0 flex items-center justify-center border border-slate-200/70`}
      style={{
        backgroundColor: `${safeHex}14`,
        color: safeHex,
      }}
      aria-label={alt}
    >
      <IconComp className={iconClass} strokeWidth={1.8} />
    </div>
  );
}

export const CATEGORY_ACCENT_SWATCHES = [
  '#0F172A',
  '#1E3A5F',
  '#0F766E',
  '#1D4ED8',
  '#4338CA',
  '#B91C1C',
  '#B45309',
  '#166534',
  '#7C2D12',
  '#475569',
];
