export type ChatBookLang = 'bn' | 'both' | 'en' | 'hi' | 'ar';

export interface ThemeColorSwatch {
  id: string;
  label: string;
  value: string;
  accentHex: string;
}

export const BKASH_PRIMARY_COLORS: ThemeColorSwatch[] = [
  { id: 'pink', label: 'গোলাপি', value: '#e0146e', accentHex: '#e0146e' },
  { id: 'green', label: 'সবুজ', value: '#0b7a4b', accentHex: '#0b7a4b' },
  { id: 'blue', label: 'নীল', value: '#1557b0', accentHex: '#1557b0' },
  { id: 'purple', label: 'বেগুনি', value: '#6a2c91', accentHex: '#6a2c91' },
  { id: 'orange', label: 'কমলা', value: '#c25100', accentHex: '#c25100' },
  { id: 'red', label: 'লাল', value: '#b3261e', accentHex: '#b3261e' },
  { id: 'black', label: 'কালো', value: '#222222', accentHex: '#222222' },
];

export const BKASH_EXTRA_COLORS: ThemeColorSwatch[] = [
  { id: 'sky', label: 'আকাশি', value: '#0277bd', accentHex: '#0277bd' },
  { id: 'teal', label: 'টিল', value: '#00796b', accentHex: '#00796b' },
  { id: 'olive', label: 'জলপাই', value: '#556b2f', accentHex: '#556b2f' },
  { id: 'brown', label: 'বাদামি', value: '#6d4c41', accentHex: '#6d4c41' },
  { id: 'maroon', label: 'মেরুন', value: '#800000', accentHex: '#800000' },
  { id: 'navy', label: 'নেভি', value: '#0d1b5e', accentHex: '#0d1b5e' },
  { id: 'indigo', label: 'ইন্ডিগো', value: '#3949ab', accentHex: '#3949ab' },
  { id: 'magenta', label: 'ম্যাজেন্টা', value: '#ad1457', accentHex: '#ad1457' },
  { id: 'gold', label: 'সোনালি', value: '#8d6e00', accentHex: '#8d6e00' },
  { id: 'grey', label: 'ধূসর', value: '#546e7a', accentHex: '#546e7a' },
  { id: 'turquoise', label: 'ফিরোজা', value: '#00838f', accentHex: '#00838f' },
  {
    id: 'rainbow',
    label: 'রংধনু',
    value: 'linear-gradient(120deg,#c62828,#c25100,#0b7a4b,#1557b0,#6a2c91)',
    accentHex: '#6a2c91',
  },
];

export const DEFAULT_CHATBOOK_COLOR = '#e0146e';

export function resolveAccentHex(colorValue: string): string {
  if (!colorValue) return DEFAULT_CHATBOOK_COLOR;
  if (colorValue.startsWith('#')) return colorValue;
  const match = [...BKASH_PRIMARY_COLORS, ...BKASH_EXTRA_COLORS].find((c) => c.value === colorValue);
  return match?.accentHex || '#6a2c91';
}

export interface CategorySystemEntry {
  id: string;
  labelBn: string;
  subtitleBn: string;
  kind: 'view' | 'service_cat';
  target: string;
  toneHex: string;
}

/**
 * Exact 20 categories requested by the user to be kept inside the Category System
 * accessible from Settings ("ক্যাটাগরি" button inside Settings).
 */
export const CATEGORY_SYSTEM_ITEMS: CategorySystemEntry[] = [
  { id: 'cat_offers_supplements', labelBn: 'অফার ও সাপ্লিমেন্ট', subtitleBn: 'বিশেষ ছাড় ও ফুড সাপ্লিমেন্ট', kind: 'view', target: 'supplements', toneHex: '#e0146e' },
  { id: 'cat_all', labelBn: 'সব', subtitleBn: 'সকল ডিজিটাল সেবা ও ক্যাটালগ', kind: 'view', target: 'services', toneHex: '#4a1780' },
  { id: 'cat_bazar', labelBn: 'বাজার', subtitleBn: 'মাল্টিভেন্ডর ও দৈনন্দিন শপিং', kind: 'view', target: 'market', toneHex: '#0b7a4b' },
  { id: 'cat_health_guide', labelBn: 'স্বাস্থ্য গাইড', subtitleBn: '২০০ রোগ ও ১২ জীবনধারা নির্দেশিকা', kind: 'view', target: 'health', toneHex: '#00838f' },
  { id: 'cat_doctor', labelBn: 'ডাক্তার', subtitleBn: '১৮ বিশেষজ্ঞ বিভাগের ডাক্তার তালিকা', kind: 'view', target: 'doctors', toneHex: '#1557b0' },
  { id: 'cat_supplement', labelBn: 'সাপ্লিমেন্ট', subtitleBn: '১০০ অর্গানিক ফুড সাপ্লিমেন্ট', kind: 'view', target: 'supplements', toneHex: '#b3261e' },
  { id: 'cat_blog', labelBn: 'ব্লগ', subtitleBn: 'স্বাস্থ্য সচেতনতা ও আর্টিকেল', kind: 'view', target: 'health', toneHex: '#6a2c91' },
  { id: 'cat_home', labelBn: 'হোম', subtitleBn: 'মূল ড্যাশবোর্ড ও কুইক লেনদেন', kind: 'view', target: 'home', toneHex: '#e0146e' },
  { id: 'cat_money', labelBn: 'লেনদেন', subtitleBn: 'সেন্ড মানি, রিচার্জ, ক্যাশ আউট, পে বিল', kind: 'service_cat', target: 'money', toneHex: '#e0146e' },
  { id: 'cat_business', labelBn: 'ব্যবসা ও মাল্টিভেন্ডর', subtitleBn: 'কুরিয়ার, ডিলার, ল্যান্ডিং পেজ ও শপ', kind: 'service_cat', target: 'business', toneHex: '#1557b0' },
  { id: 'cat_health_service', labelBn: 'স্বাস্থ্যসেবা', subtitleBn: 'ল্যাব টেস্ট, ইউনানী, আয়ুর্বেদিক ও হোমিও', kind: 'service_cat', target: 'health', toneHex: '#be123c' },
  { id: 'cat_contact', labelBn: 'যোগাযোগ ও চ্যাট', subtitleBn: 'চ্যাট, অডিও-ভিডিও কল, AI এজেন্ট ও রেফার', kind: 'service_cat', target: 'contact', toneHex: '#0f766e' },
  { id: 'cat_more_money', labelBn: 'আরও লেনদেন', subtitleBn: 'রিকোয়েস্ট মানি, ট্যাক্স, পে-লেটার ও সাবস্ক্রিপশন', kind: 'service_cat', target: 'more_money', toneHex: '#0e7490' },
  { id: 'cat_travel', labelBn: 'ভ্রমণ', subtitleBn: 'টিকেট, রেলওয়ে, মেট্রোরেল, হোটেল ও রাইড', kind: 'service_cat', target: 'travel', toneHex: '#0369a1' },
  { id: 'cat_account', labelBn: 'আমার হিসাব', subtitleBn: 'স্টেটমেন্ট, লিমিট, KYC, নমিনি ও অফার', kind: 'service_cat', target: 'account', toneHex: '#7e22ce' },
  { id: 'cat_social', labelBn: 'সোশ্যাল ও শেখা', subtitleBn: 'স্ট্যাটাস, রিলস, ইসলামিক, লার্নিং ও স্টুডিও', kind: 'service_cat', target: 'social', toneHex: '#c2410c' },
  { id: 'cat_new', labelBn: 'নতুন ফিচার', subtitleBn: 'ভয়েস কমান্ড, সঞ্চয় লক্ষ্য, বিল ভাগ ও অটো-পে', kind: 'service_cat', target: 'new', toneHex: '#0b7a4b' },
  { id: 'cat_emergency', labelBn: 'জরুরি ও কৃষি', subtitleBn: 'জরুরি হেল্পলাইন, অ্যাম্বুলেন্স, রক্তদান ও কৃষি', kind: 'service_cat', target: 'emergency', toneHex: '#b91c1c' },
  { id: 'cat_support', labelBn: 'সহায়তা ও প্রশিক্ষণ', subtitleBn: 'ফর্মুলা প্রশিক্ষণ, হাসপাতাল, আইন সহায়তা ও হটলাইন', kind: 'service_cat', target: 'support', toneHex: '#334155' },
  { id: 'cat_multivendor_setup', labelBn: 'মাল্টিভেন্ডর বিজনেস সেটআপ', subtitleBn: 'ফার্মেসি, কসমেটিক্স, রেস্টুরেন্ট ও ফ্যাশন শপ', kind: 'service_cat', target: 'multivendor_packs', toneHex: '#5b21b6' },
];

const TR: Record<string, [string, string, string]> = {
  'প্রাচীন চ্যাট বুক': ['Prachin Chat Book', 'प्राचीन चैट बुक', 'براتشين شات بوك'],
  'সেটিং': ['Settings', 'सेटिंग', 'الإعدادات'],
  'প্রোফাইল': ['Profile', 'प्रोफ़ाइल', 'الملف الشخصي'],
  'আমার ব্যবসা': ['My business', 'मेरा व्यवसाय', 'تجارتي'],
  'স্টেটমেন্ট': ['Statement', 'विवरण', 'كشف الحساب'],
  'ব্যালেন্স দেখুন': ['See balance', 'बैलेंस देखें', 'عرض الرصيد'],
  'অ্যাকাউন্ট দেখুন': ['View account', 'खाता देखें', 'عرض الحساب'],
  'সেন্ড মানি': ['Send money', 'पैसे भेजें', 'إرسال المال'],
  'মোবাইল রিচার্জ': ['Mobile recharge', 'मोबाइल रिचार्ज', 'شحن الجوال'],
  'ক্যাশ আউট': ['Cash out', 'कैश आउट', 'سحب نقدي'],
  'পেমেন্ট': ['Payment', 'भुगतान', 'الدفع'],
  'অ্যাড মানি': ['Add money', 'पैसे जोड़ें', 'إضافة مال'],
  'পে বিল': ['Pay bill', 'बिल भुगतान', 'دفع الفواتير'],
  'সঞ্চয়': ['Savings', 'बचत', 'الادخار'],
  'ডেলিভারি': ['Delivery', 'डिलीवरी', 'التوصيل'],
  'আরো দেখুন': ['See more', 'और देखें', 'عرض المزيد'],
  'কম দেখুন': ['See less', 'कम देखें', 'عرض أقل'],
  'অন্যান্য সেবাসমূহ': ['Other services', 'अन्य सेवाएँ', 'خدمات أخرى'],
  'মাল্টিভেন্ডর ব্যবসা': ['Multivendor business', 'बहु-विक्रेता व्यवसाय', 'تجارة متعددة البائعين'],
  'সব ধরনের ব্যবসা এক জায়গায়': ['All kinds of business in one place', 'सभी व्यवसाय एक जगह', 'كل أنواع التجارة في مكان واحد'],
  'কুইক ফিচারসমূহ': ['Quick features', 'त्वरित सुविधाएँ', 'ميزات سريعة'],
  'অফার': ['Offers', 'ऑफ़र', 'العروض'],
  'হোম': ['Home', 'होम', 'الرئيسية'],
  'চ্যাটবুক': ['Chatprasin WhatsApp', 'प्राचीन व्हाट्सएप', 'واتساب براشين'],
  'প্রাচীন হোয়াটসঅ্যাপ': ['Chatprasin WhatsApp', 'प्राचीन व्हाट्सएप', 'واتساب براشين'],
  'বুস্ট': ['Boost', 'बूस्ट', 'ترويج'],
  'পয়েন্ট ট্রান্সফার': ['Point Transfer', 'पॉइंट ट्रांसफर', 'تحويل النقاط'],
  'ইনবক্স': ['Inbox', 'इनबॉक्स', 'الوارد'],
  'কালার থিম': ['Colour theme', 'रंग थीम', 'ألوان التطبيق'],
  'ভাষা / Language': ['Language', 'भाषा / Language', 'اللغة'],
  'ক্যাটাগরি': ['Categories', 'श्रेणियाँ', 'الفئات'],
};

export function trLabel(bn: string, lang: ChatBookLang): string {
  if (lang === 'bn') return bn;
  const hit = TR[bn];
  if (!hit) return bn;
  if (lang === 'both') return `${bn} (${hit[0]})`;
  if (lang === 'en') return hit[0];
  if (lang === 'hi') return hit[1];
  return hit[2];
}
