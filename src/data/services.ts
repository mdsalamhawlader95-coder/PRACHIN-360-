export type ServiceActionType =
  | 'wallet'
  | 'chat'
  | 'call_audio'
  | 'call_video'
  | 'orders'
  | 'market'
  | 'builder'
  | 'agent'
  | 'admin'
  | 'vendors'
  | 'qr'
  | 'calc'
  | 'split_bill'
  | 'saving_goal'
  | 'status'
  | 'health'
  | 'info'
  | 'studio'
  | 'supplements'
  | 'entrepreneur_kit'
  | 'wallet_referral'
  | 'doctor_directory'
  | 'health_library'
  | 'link';

export interface ServiceItem {
  id: string;
  bn: string;
  en: string;
  icon: string;
  action: ServiceActionType;
  badge?: string;
  txType?: string;
  desc?: string;
  url?: string;
  isCustom?: boolean;
  customDbId?: number;
  enabled?: boolean;
}

export interface ServiceCategory {
  id: string;
  titleBn: string;
  titleEn: string;
  accentBg: string;
  accentText: string;
  items: ServiceItem[];
}

export const SERVICE_CATEGORIES: ServiceCategory[] = [
  {
    id: 'money',
    titleBn: 'লেনদেন',
    titleEn: 'Money & Fintech',
    accentBg: 'bg-[#FDF2F4]',
    accentText: 'text-[#8E1B31]',
    items: [
      { id: 'payment_gateway', bn: 'পেমেন্ট গেটওয়ে', en: 'Payment Gateway', icon: 'Landmark', action: 'wallet', txType: 'merchant_pay', badge: 'ATM', desc: 'সকল ব্যাংক ও মোবাইল ব্যাংকিং গেটওয়ে পেমেন্ট ডেমো।' },
      { id: 'send_money', bn: 'সেন্ড মানি', en: 'Send Money', icon: 'Send', action: 'wallet', txType: 'send_money', desc: 'যেকোনো প্রাপক নাম্বারে দ্রুত টাকা পাঠান (ডেমো)।' },
      { id: 'recharge', bn: 'রিচার্জ', en: 'Recharge', icon: 'Smartphone', action: 'wallet', txType: 'recharge', desc: 'জিপি, রবি, বাংলালিংক, এয়ারটেল ও টেলিটক রিচার্জ।' },
      { id: 'cash_out', bn: 'ক্যাশ আউট', en: 'Cash Out', icon: 'Banknote', action: 'wallet', txType: 'cash_out', desc: 'এজেন্ট বা ATM থেকে ক্যাশ আউট করুন (ডেমো)।' },
      { id: 'payment', bn: 'পেমেন্ট', en: 'Payment', icon: 'CreditCard', action: 'wallet', txType: 'merchant_pay', desc: 'মার্চেন্ট ও সুপার শপে দ্রুত QR পেমেন্ট করুন।' },
      { id: 'add_money', bn: 'অ্যাড মানি', en: 'Add Money', icon: 'PlusCircle', action: 'wallet', txType: 'add_money', desc: 'ব্যাংক বা কার্ড থেকে ওয়ালেটে টাকা যোগ করুন।' },
      { id: 'pay_bill', bn: 'পে বিল', en: 'Pay Bill', icon: 'Receipt', action: 'wallet', txType: 'pay_bill', desc: 'বিদ্যুৎ, গ্যাস, পানি, ইন্টারনেট ও টিভি বিল।' },
      { id: 'fund_transfer', bn: 'ফান্ড ট্রান্সফার', en: 'Fund Transfer', icon: 'ArrowLeftRight', action: 'wallet', txType: 'fund_transfer', desc: 'ব্যাংক একাউন্টে সরাসরি ফান্ড ট্রান্সফার।' },
      { id: 'remittance', bn: 'রেমিট্যান্স', en: 'Remittance', icon: 'Globe', action: 'wallet', txType: 'add_money', desc: 'বিদেশ থেকে প্রবাসী আয় সরাসরি ওয়ালেটে গ্রহণ।' },
      { id: 'savings', bn: 'সেভিংস', en: 'Savings', icon: 'PiggyBank', action: 'wallet', txType: 'savings', desc: 'মাসিক ও সাপ্তাহিক ডিজিটাল সঞ্চয় স্কিম।' },
      { id: 'loan', bn: 'লোন', en: 'Loan', icon: 'HandCoins', action: 'wallet', txType: 'loan', desc: 'তাৎক্ষণিক ডিজিটাল ক্ষুদ্র ও ব্যবসা লোন আবেদন।' },
      { id: 'insurance', bn: 'ইন্স্যুরেন্স', en: 'Insurance', icon: 'ShieldCheck', action: 'info', desc: 'স্বাস্থ্য, জীবন ও ব্যবসা সুরক্ষা বীমা পরিকল্পনা।' },
      { id: 'donation', bn: 'ডোনেশন', en: 'Donation', icon: 'HeartHandshake', action: 'wallet', txType: 'donation', desc: 'যাকাত, সাদাকা ও মানবিক তহবিলে অনুদান।' },
      { id: 'wallet_referral', bn: 'ওয়ালেট ও রেফারেল', en: 'Wallet & Referral', icon: 'Wallet', action: 'wallet_referral', badge: 'NEW', desc: 'যাচাইকৃত ওয়ালেট ব্যালেন্স, রেফারেল আইডি, কমিশন ও উত্তোলন অনুরোধ।' },
      { id: 'super_shop', bn: 'প্রাচীন সুপার শপ', en: 'Super Shop', icon: 'ShoppingBag', action: 'market', desc: 'প্রাচীন কেয়ার ও ভেন্ডরদের সকল পণ্য কিনুন।' },
    ],
  },
  {
    id: 'business',
    titleBn: 'ব্যবসা ও মাল্টিভেন্ডর',
    titleEn: 'Business & Multivendor',
    accentBg: 'bg-[#EFF6FF]',
    accentText: 'text-[#1D4ED8]',
    items: [
      { id: 'landing_page', bn: 'ল্যান্ডিং পেজ', en: 'Landing Page', icon: 'FileCode', action: 'builder', desc: 'এক ক্লিকে প্রোডাক্ট ল্যান্ডিং পেজ তৈরি ও ডাউনলোড।' },
      { id: 'courier', bn: 'কুরিয়ার', en: 'Courier', icon: 'Truck', action: 'orders', desc: 'পাঠাও, স্টেডফাস্ট ও রেডএক্স পার্সেল বুকিং।' },
      { id: 'entrepreneur', bn: 'প্রাচীন ৩৬০ উদ্যোক্তা কিট', en: 'Entrepreneur Kit', icon: 'Briefcase', action: 'entrepreneur_kit', badge: '100', desc: '৳১০০ থেকে ৳১,২০,০০০ পর্যন্ত ৬টি মেগা প্যাকেজ ও ১০০টি উদ্যোক্তা সার্ভিস।' },
      { id: 'dealer', bn: 'ডিলার', en: 'Dealer', icon: 'Store', action: 'vendors', badge: '24', desc: '২৪/৭ পাইকারি ডিলার ও ডিস্ট্রিবিউটর নেটওয়ার্ক।' },
      { id: 'grocery', bn: 'বাজার', en: 'Grocery', icon: 'ShoppingCart', action: 'market', desc: 'নিত্যপ্রয়োজনীয় চাল, ডাল, তেল ও তাজা বাজার।' },
      { id: 'land_trade', bn: 'জমি কেনাবেচা', en: 'Land Buy/Sell', icon: 'MapPin', action: 'info', desc: 'যাচাইকৃত জমি, প্লট ও ফ্ল্যাট কেনাবেচা ডিরেক্টরি।' },
      { id: 'share_link', bn: 'লিংক শেয়ার', en: 'Share Link', icon: 'Share2', action: 'builder', desc: 'পণ্য ও শপের রেফারেল লিংক কপি ও শেয়ার করুন।' },
      { id: 'website', bn: 'ওয়েবসাইট', en: 'Website', icon: 'Layout', action: 'builder', desc: 'মাল্টিভেন্ডর ও নিজস্ব বিজনেস ওয়েবসাইট সেটআপ।' },
      { id: 'vendor_setup', bn: 'ভেন্ডর স্টোর', en: 'Vendor Setup', icon: 'Building', action: 'vendors', desc: 'নতুন মাল্টিভেন্ডর দোকান রেজিস্ট্রেশন করুন।' },
      { id: 'wholesale', bn: 'পাইকারি মার্কেট', en: 'Wholesale', icon: 'Boxes', action: 'market', desc: 'কারখানা ও ডিলার থেকে সরাসরি পাইকারি পণ্য।' },
      { id: 'order_tracking', bn: 'অর্ডার ট্র্যাকিং', en: 'Order Track', icon: 'PackageSearch', action: 'orders', desc: 'ট্র্যাকিং আইডি দিয়ে ডেলিভারি অবস্থা দেখুন।' },
      { id: 'delivery_partner', bn: 'ডেলিভারি রাইডার', en: 'Delivery Hub', icon: 'Bike', action: 'info', desc: 'স্থানীয় ডেলিভারি পার্টনার নিবন্ধন ও রুট।' },
    ],
  },
  {
    id: 'health',
    titleBn: 'স্বাস্থ্যসেবা',
    titleEn: 'Health & Care',
    accentBg: 'bg-[#FFF1F2]',
    accentText: 'text-[#BE123C]',
    items: [
      { id: 'doctor_directory', bn: 'ডাক্তার ডিরেক্টরি', en: 'Doctor Directory', icon: 'Stethoscope', action: 'doctor_directory', badge: '18', desc: '১৮টি বিশেষজ্ঞ বিভাগে যাচাইকৃত ডাক্তারদের তালিকা ও অ্যাপয়েন্টমেন্ট।' },
      { id: 'health_library', bn: 'স্বাস্থ্য লাইব্রেরি', en: 'Health Library', icon: 'BookOpen', action: 'health_library', badge: '200', desc: '১০টি বিভাগে ২০০টি সাধারণ রোগের শিক্ষামূলক তথ্য ও ১২টি সুস্থ জীবনধারা গাইড।' },
      { id: 'lab_test', bn: 'টেস্ট ও ল্যাব', en: 'Lab Test', icon: 'FlaskConical', action: 'health', desc: 'হোম স্যাম্পল কালেকশন ও ডায়াগনস্টিক টেস্ট।' },
      { id: 'unani', bn: 'ইউনানী', en: 'Unani', icon: 'Leaf', action: 'health', desc: 'প্রাকৃতিক ইউনানী চিকিৎসা ও হার্বাল পরামর্শ।' },
      { id: 'ayurvedic', bn: 'আয়ুর্বেদিক', en: 'Ayurvedic', icon: 'Sprout', action: 'health', desc: 'প্রাচীন আয়ুর্বেদিক ভেষজ ও থেরাপি।' },
      { id: 'homeo', bn: 'হোমিও', en: 'Homeo', icon: 'Droplets', action: 'health', desc: 'অভিজ্ঞ হোমিওপ্যাথিক চিকিৎসকের পরামর্শ।' },
      { id: 'allopathy', bn: 'এলোপ্যাথি', en: 'Allopathy', icon: 'Pill', action: 'health', desc: 'ওষুধ ও প্রেসক্রিপশন ডেলিভারি সেবা।' },
      { id: 'hakim_kabiraj', bn: 'হাকিম কবিরাজ', en: 'Hakim Kabiraj', icon: 'Flower2', action: 'health', desc: 'ঐতিহ্যবাহী হাকিম ও কবিরাজি পরামর্শ কেন্দ্র।' },
      { id: 'food_supplement', bn: 'ফুড সাপ্লিমেন্ট', en: 'Supplements', icon: 'HeartPulse', action: 'supplements', badge: '100', desc: '১০০টি ফুড সাপ্লিমেন্ট: ডোজ, উপাদান, ৩টি ছবির গ্যালারি, সরাসরি কল ও অর্ডার।' },
    ],
  },
  {
    id: 'contact',
    titleBn: 'যোগাযোগ ও চ্যাট',
    titleEn: 'Contact & Chat',
    accentBg: 'bg-[#F0FDFA]',
    accentText: 'text-[#0F766E]',
    items: [
      { id: 'chat_app', bn: 'চ্যাট', en: 'Chat App', icon: 'MessageCircle', action: 'chat', badge: 'LIVE', desc: 'হোয়াটসঅ্যাপের মতো রিয়েল-টাইম মেসেজ, ভয়েস, ফাইল ও গ্রুপ চ্যাট।' },
      { id: 'audio_call', bn: 'অডিও কল', en: 'Audio Call', icon: 'Phone', action: 'call_audio', desc: 'অ্যাপ-টু-অ্যাপ ভয়েস কল ও কল হিস্ট্রি।' },
      { id: 'video_call', bn: 'ভিডিও কল', en: 'Video Call', icon: 'Video', action: 'call_video', desc: 'ভেন্ডর ও কাস্টমারের সাথে ভিডিও কল সুবিধা।' },
      { id: 'sms', bn: 'SMS', en: 'SMS', icon: 'MessageSquare', action: 'chat', desc: 'অর্ডার কনফার্মেশন ও বাল্ক SMS বার্তা।' },
      { id: 'master_now', bn: 'মাস্টার নাও', en: 'Get a Tutor', icon: 'GraduationCap', action: 'info', desc: 'অনলাইন ও অফলাইন শিক্ষক খুঁজুন।' },
      { id: 'cartoon', bn: 'কার্টুন', en: 'Cartoon', icon: 'Tv', action: 'info', desc: 'শিশুদের শিক্ষামূলক ভিডিও ও অ্যানিমেশন।' },
      { id: 'games', bn: 'গেমস', en: 'Games', icon: 'Gamepad2', action: 'info', desc: 'অবসর বিনোদন ও কুইজ চ্যালেঞ্জ।' },
      { id: 'refer', bn: 'রেফার', en: 'Refer', icon: 'Users', action: 'wallet_referral', desc: 'বন্ধু ও উদ্যোক্তা রেফার করে কমিশন ও বোনাস পান।' },
      { id: 'jobs', bn: 'চাকরি', en: 'Jobs', icon: 'UserCheck', action: 'info', desc: 'স্থানীয় ও রিমোট চাকরির তালিকা।' },
      { id: 'ai_agent', bn: 'AI এজেন্ট', en: 'AI Agent', icon: 'Bot', action: 'agent', desc: 'প্রাচীন কেয়ার বিক্রয় ও তথ্য সহকারী AI।' },
      { id: 'calculator', bn: 'ক্যালকুলেটর', en: 'Calculator', icon: 'Calculator', action: 'calc', desc: 'দ্রুত হিসাব-নিকাশের জন্য বিল্ট-ইন ক্যালকুলেটর।' },
    ],
  },
  {
    id: 'more_money',
    titleBn: 'আরও লেনদেন',
    titleEn: 'More Money',
    accentBg: 'bg-[#ECFEFF]',
    accentText: 'text-[#0E7490]',
    items: [
      { id: 'request_money', bn: 'টাকা অনুরোধ', en: 'Request Money', icon: 'ArrowDownLeft', action: 'wallet', txType: 'request_money', desc: 'পরিচিতজনের কাছে পেমেন্ট রিকোয়েস্ট পাঠান।' },
      { id: 'pay_later', bn: 'পে-লেটার', en: 'Pay Later', icon: 'Clock', action: 'wallet', txType: 'loan', desc: 'এখন কিনুন, সুবিধাজনক সময়ে পরিশোধ করুন।' },
      { id: 'education_fee', bn: 'এডুকেশন ফি', en: 'Education Fee', icon: 'BookOpen', action: 'wallet', txType: 'pay_bill', desc: 'স্কুল, কলেজ ও মাদ্রাসার টিউশন ফি পরিশোধ।' },
      { id: 'microfinance', bn: 'মাইক্রোফাইন্যান্স', en: 'Microfinance', icon: 'Building2', action: 'wallet', txType: 'loan', desc: 'ক্ষুদ্রঋণ কিস্তি ও সঞ্চয় পরিশোধ সেবা।' },
      { id: 'bd_tax', bn: 'বিডি ট্যাক্স', en: 'BD Tax', icon: 'FileText', action: 'wallet', txType: 'pay_bill', desc: 'সরকারি ফি, ভ্যাট ও আয়কর তথ্য ও পরিশোধ।' },
      { id: 'recharge_plan', bn: 'রিচার্জ প্ল্যান', en: 'Recharge Plan', icon: 'SmartphoneCharging', action: 'wallet', txType: 'recharge', desc: 'মিনিট, ইন্টারনেট ও কম্বো রিচার্জ প্যাক।' },
      { id: 'bundle', bn: 'বান্ডেল', en: 'Bundle', icon: 'Package', action: 'market', desc: 'ভেন্ডরদের বিশেষ কম্বো ও বান্ডেল অফার।' },
      { id: 'subscription', bn: 'সাবস্ক্রিপশন', en: 'Subscription', icon: 'RefreshCw', action: 'wallet', txType: 'pay_bill', desc: 'মাসিক সার্ভিস ও OTT সাবস্ক্রিপশন রিনিউ।' },
      { id: 'merchant_qr', bn: 'মার্চেন্ট QR পে', en: 'Merchant QR', icon: 'QrCode', action: 'qr', desc: 'দোকানের QR কোড তৈরি ও স্ক্যান পেমেন্ট।' },
    ],
  },
  {
    id: 'travel',
    titleBn: 'ভ্রমণ',
    titleEn: 'Travel & Mobility',
    accentBg: 'bg-[#F0F9FF]',
    accentText: 'text-[#0369A1]',
    items: [
      { id: 'ticket_travel', bn: 'টিকেট ও ট্রাভেল', en: 'Ticket', icon: 'Ticket', action: 'info', desc: 'বাস, লঞ্চ ও ট্যুর প্যাকেজ টিকেট বুকিং।' },
      { id: 'railway', bn: 'রেলওয়ে', en: 'Railway', icon: 'Train', action: 'info', desc: 'রেলওয়ে ই-টিকেট ও ট্রেনের সময়সূচি।' },
      { id: 'toll_metro', bn: 'টোল ও মেট্রোরেল', en: 'Toll & Metro', icon: 'TramFront', action: 'wallet', txType: 'pay_bill', desc: 'মেট্রোরেল পাস রিচার্জ ও হাইওয়ে টোল।' },
      { id: 'hotel', bn: 'হোটেল বুকিং', en: 'Hotel', icon: 'Hotel', action: 'info', desc: 'কক্সবাজার, সিলেট ও ঢাকার হোটেল রিজার্ভেশন।' },
      { id: 'ride', bn: 'রাইড', en: 'Ride', icon: 'Car', action: 'info', desc: 'বাইক, কার ও সিএনজি রাইড শেয়ারিং।' },
      { id: 'air_ticket', bn: 'এয়ার টিকেট', en: 'Air Ticket', icon: 'Plane', action: 'info', desc: 'অভ্যন্তরীণ ও আন্তর্জাতিক বিমান টিকেট।' },
    ],
  },
  {
    id: 'account',
    titleBn: 'আমার হিসাব',
    titleEn: 'My Account',
    accentBg: 'bg-[#FAF5FF]',
    accentText: 'text-[#7E22CE]',
    items: [
      { id: 'statement', bn: 'স্টেটমেন্ট', en: 'Statement', icon: 'FileSpreadsheet', action: 'orders', desc: 'লেনদেন ও অর্ডারের পূর্ণ স্টেটমেন্ট।' },
      { id: 'limit', bn: 'লিমিট', en: 'Limit', icon: 'Gauge', action: 'info', desc: 'দৈনিক ও মাসিক লেনদেন সীমা বিবরণী।' },
      { id: 'kyc_account', bn: 'KYC একাউন্ট', en: 'Open Account', icon: 'IdCard', action: 'admin', badge: 'KYC', desc: 'NID ও প্রোফাইল যাচাইকরণ স্ট্যাটাস।' },
      { id: 'nominee', bn: 'নমিনি', en: 'Nominee', icon: 'UserPlus', action: 'info', desc: 'একাউন্ট ও সেভিংস নমিনি তথ্য আপডেট।' },
      { id: 'offers', bn: 'অফার', en: 'Offers', icon: 'Tag', action: 'market', desc: 'চলমান ৪০% পর্যন্ত ছাড় ও ক্যাশব্যাক অফার।' },
      { id: 'coupon', bn: 'কুপন', en: 'Coupon', icon: 'TicketPercent', action: 'market', desc: 'প্রোমো কোড ও ডিসকাউন্ট কুপন সংগ্রহ।' },
      { id: 'voucher', bn: 'ভাউচার', en: 'Voucher', icon: 'Gift', action: 'market', desc: 'উপহার কার্ড ও স্পেশাল শপ ভাউচার।' },
      { id: 'rewards', bn: 'রিওয়ার্ড', en: 'Rewards', icon: 'Award', action: 'info', desc: 'পয়েন্ট অর্জন ও রিওয়ার্ড রিডিম।' },
      { id: 'support', bn: 'গ্রাহক সেবা', en: 'Support', icon: 'Headphones', action: 'chat', desc: '২৪/৭ হেল্পডেস্ক ও লাইভ চ্যাট সাপোর্ট।' },
      { id: 'map', bn: 'ম্যাপ', en: 'Map', icon: 'Map', action: 'info', desc: 'নিকটস্থ ডিলার, এজেন্ট ও শপ লোকেশন।' },
    ],
  },
  {
    id: 'social',
    titleBn: 'সোশ্যাল ও শেখা',
    titleEn: 'Social & Learning',
    accentBg: 'bg-[#FFF7ED]',
    accentText: 'text-[#C2410C]',
    items: [
      { id: 'status', bn: 'স্ট্যাটাস', en: 'Status', icon: 'CircleDot', action: 'status', desc: 'চ্যাট স্ট্যাটাস ও বিজনেস স্টোরি আপডেট।' },
      { id: 'feed', bn: 'ফিড', en: 'Feed', icon: 'Rss', action: 'status', desc: 'উদ্যোক্তা কমিউনিটি পোস্ট ও আপডেট।' },
      { id: 'reels', bn: 'রিলস', en: 'Reels', icon: 'Clapperboard', action: 'info', desc: 'পণ্যের শর্ট ভিডিও ও টিউটোরিয়াল।' },
      { id: 'islamic', bn: 'ইসলামিক', en: 'Islamic', icon: 'MoonStar', action: 'info', desc: 'নামাজের সময়, যাকাত ক্যালকুলেটর ও দোয়া।' },
      { id: 'learning', bn: 'লার্নিং সেন্টার', en: 'Learning', icon: 'School', action: 'info', desc: 'ডিজিটাল মার্কেটিং ও ব্যবসা প্রশিক্ষণ কোর্স।' },
      { id: 'tree_plant', bn: 'বৃক্ষরোপণ', en: 'Tree Planting', icon: 'Trees', action: 'info', desc: 'সবুজ বাংলাদেশ বৃক্ষরোপণ উদ্যোগ।' },
      { id: 'invest_edu', bn: 'বিনিয়োগ শিক্ষা', en: 'Invest Lessons', icon: 'TrendingUp', action: 'info', desc: 'নিরাপদ বিনিয়োগ ও আর্থিক পরিকল্পনা।' },
      { id: 'content_studio', bn: 'কনটেন্ট স্টুডিও', en: 'Content Studio', icon: 'PenTool', action: 'studio', desc: 'AI দিয়ে ফেসবুক মার্কেটিং পোস্ট তৈরি।' },
    ],
  },
  {
    id: 'new',
    titleBn: 'নতুন ফিচার',
    titleEn: 'New Features',
    accentBg: 'bg-[#F0FDFA]',
    accentText: 'text-[#0F766E]',
    items: [
      { id: 'voice_cmd', bn: 'ভয়েস কমান্ড', en: 'Voice Command', icon: 'Mic', action: 'chat', desc: 'ভয়েস নোট রেকর্ড করে চ্যাটে পাঠান।' },
      { id: 'scam_alert', bn: 'প্রতারণা সতর্কতা', en: 'Scam Alert', icon: 'ShieldAlert', action: 'info', desc: 'সন্দেহজনক নম্বর ও প্রতারণা রিপোর্ট।' },
      { id: 'saving_goal', bn: 'সঞ্চয় লক্ষ্য', en: 'Saving Goal', icon: 'Target', action: 'saving_goal', desc: 'মাসিক লক্ষ্য নির্ধারণ করে সঞ্চয় হিসাব।' },
      { id: 'split_bill', bn: 'বিল ভাগ', en: 'Split Bill', icon: 'Divide', action: 'split_bill', desc: 'বন্ধু বা টিমের মধ্যে সহজে বিল ভাগ করুন।' },
      { id: 'auto_pay', bn: 'অটো-পে', en: 'Auto Pay', icon: 'Repeat', action: 'wallet', txType: 'pay_bill', desc: 'নিয়মিত বিল স্বয়ংক্রিয় পরিশোধ সেটআপ।' },
      { id: 'cashback_hub', bn: 'ক্যাশব্যাক হাব', en: 'Cashback Hub', icon: 'Percent', action: 'market', desc: 'সকল ভেন্ডরের ক্যাশব্যাক তালিকা।' },
    ],
  },
  {
    id: 'emergency',
    titleBn: 'জরুরি ও কৃষি',
    titleEn: 'Emergency & Agro',
    accentBg: 'bg-[#FEF2F2]',
    accentText: 'text-[#B91C1C]',
    items: [
      { id: 'sos', bn: 'জরুরি সেবা', en: 'Emergency', icon: 'Siren', action: 'info', badge: 'SOS', desc: '৯৯৯ জরুরি হেল্পলাইন ও দ্রুত যোগাযোগ।' },
      { id: 'ambulance', bn: 'অ্যাম্বুলেন্স', en: 'Ambulance', icon: 'Ambulance', action: 'info', desc: '২৪ ঘণ্টা জরুরি অ্যাম্বুলেন্স ডিরেক্টরি।' },
      { id: 'blood_donate', bn: 'রক্তদান', en: 'Blood Donate', icon: 'Droplet', action: 'info', desc: 'রক্তদাতা খোঁজা ও ডোনার রেজিস্ট্রেশন।' },
      { id: 'agro', bn: 'কৃষি সেবা', en: 'Agro Service', icon: 'Wheat', action: 'info', desc: 'কৃষি পরামর্শ ও ফসলের বাজারদর।' },
      { id: 'seeds_market', bn: 'বীজ ও সার', en: 'Seeds & Agro', icon: 'Sprout', action: 'market', desc: 'মানসম্মত বীজ, জৈব সার ও কৃষি উপকরণ।' },
      { id: 'vet_care', bn: 'পশু চিকিৎসা', en: 'Vet Care', icon: 'Heart', action: 'health', desc: 'গবাদিপশু ও পোষা প্রাণীর পরামর্শ সেবা।' },
    ],
  },
  {
    id: 'support',
    titleBn: 'সহায়তা ও প্রশিক্ষণ',
    titleEn: 'Support & Training',
    accentBg: 'bg-[#F8FAFC]',
    accentText: 'text-[#334155]',
    items: [
      { id: 'formula_training', bn: 'ফর্মুলা প্রশিক্ষণ', en: 'Training', icon: 'BookMarked', action: 'info', desc: 'প্রাচীন উদ্যোক্তা ফর্মুলা ও ব্যবসা প্রশিক্ষণ।' },
      { id: 'hospital_lab', bn: 'হাসপাতাল ও ল্যাব', en: 'Hospital & Lab', icon: 'Hospital', action: 'health', desc: 'দেশের শীর্ষ হাসপাতাল ও ল্যাবের তথ্য।' },
      { id: 'legal_help', bn: 'আইন সহায়তা', en: 'Legal Help', icon: 'Scale', action: 'info', desc: 'ব্যবসা লাইসেন্স ও আইনি পরামর্শ।' },
      { id: 'journalist', bn: 'সাংবাদিক', en: 'Journalist', icon: 'Newspaper', action: 'info', desc: 'সংবাদ ও মিডিয়া পার্টনার ডিরেক্টরি।' },
      { id: 'share_app', bn: 'শেয়ার করো', en: 'Share App', icon: 'Share', action: 'info', desc: 'PRACHIN 360 অ্যাপ লিংক শেয়ার করুন।' },
      { id: 'camera', bn: 'ক্যামেরা', en: 'Camera', icon: 'Camera', action: 'qr', desc: 'QR স্ক্যান ও ডকুমেন্ট ক্যাপচার।' },
      { id: 'free_ai_tools', bn: 'ফ্রি AI টুলস', en: 'Free AI Tools', icon: 'Cpu', action: 'agent', desc: 'ChatGPT, Gemini ও Claude সহ স্মার্ট হাব।' },
      { id: 'hotline', bn: 'হটলাইন সাপোর্ট', en: 'Hotline', icon: 'PhoneCall', action: 'chat', desc: 'মেসার্স প্রাচীন কেয়ার হটলাইন: 01719397864' },
    ],
  },
  {
    id: 'multivendor_packs',
    titleBn: 'মাল্টিভেন্ডর বিজনেস সেটআপ',
    titleEn: '100+ Business Templates',
    accentBg: 'bg-[#F5F3FF]',
    accentText: 'text-[#5B21B6]',
    items: [
      { id: 'biz_pharmacy', bn: 'ফার্মেসি শপ', en: 'Pharmacy', icon: 'Cross', action: 'vendors', desc: 'ওষুধ ও স্বাস্থ্য পণ্যের পূর্ণাঙ্গ শপ সেটআপ।' },
      { id: 'biz_cosmetics', bn: 'কসমেটিকস স্টোর', en: 'Cosmetics', icon: 'Palette', action: 'vendors', desc: 'স্কিনকেয়ার ও বিউটি প্রোডাক্ট মাল্টিভেন্ডর শপ।' },
      { id: 'biz_restaurant', bn: 'ফুড ও রেস্টুরেন্ট', en: 'Food & Cafe', icon: 'Utensils', action: 'vendors', desc: 'রেস্টুরেন্ট মেনু ও হোম ডেলিভারি সেটআপ।' },
      { id: 'biz_electronics', bn: 'ইলেকট্রনিক্স হাব', en: 'Electronics', icon: 'Laptop', action: 'vendors', desc: 'মোবাইল, গ্যাজেট ও ইলেকট্রনিক্স স্টোর।' },
      { id: 'biz_fashion', bn: 'ফ্যাশন বুটিক', en: 'Fashion', icon: 'Shirt', action: 'vendors', desc: 'কাপড়, শাড়ি ও লাইফস্টাইল বুটিক শপ।' },
      { id: 'biz_nursery', bn: 'এগ্রো ও নার্সারি', en: 'Nursery', icon: 'Flower', action: 'vendors', desc: 'গাছ, চারা ও বাগান সরঞ্জাম শপ।' },
      { id: 'biz_hardware', bn: 'হার্ডওয়্যার স্টোর', en: 'Hardware', icon: 'Wrench', action: 'vendors', desc: 'ইলেকট্রিক ও নির্মাণসামগ্রী ব্যবসা।' },
      { id: 'biz_books', bn: 'বই ও স্টেশনারি', en: 'Bookstore', icon: 'BookCopy', action: 'vendors', desc: 'লাইব্রেরি, বই ও অফিস স্টেশনারি।' },
      { id: 'biz_repair', bn: 'সার্ভিস ও রিপেয়ার', en: 'Repair Hub', icon: 'Settings', action: 'vendors', desc: 'এসি, ফ্রিজ ও মোবাইল সার্ভিসিং বুকিং।' },
      { id: 'biz_organic', bn: 'অর্গানিক ফুড', en: 'Organic Food', icon: 'Apple', action: 'vendors', desc: 'খাঁটি মধু, ঘি, তেল ও প্রাকৃতিক খাদ্য শপ।' },
    ],
  },
];

export const TOTAL_BUILTIN_SERVICES = SERVICE_CATEGORIES.reduce(
  (sum, c) => sum + c.items.length,
  0,
);

export interface AppSettingsDTO {
  appName: string;
  companyName: string;
  hotline: string;
  broadcastEnabled: boolean;
  broadcastTitle: string;
  broadcastMessage: string;
  primaryColorHex: string;
  disabledServiceIds: string[];
}

export type VendorPlanTier = 'free' | 'starter' | 'growth' | 'enterprise';
export type VendorBillingStatus = 'pending_approval' | 'active' | 'past_due' | 'locked' | 'expired';

export interface VendorLedgerOrderDTO {
  id: number;
  productName: string;
  quantity: number;
  totalPrice: number;
  status: string;
  createdAt: string;
}

export interface VendorLedgerSummaryDTO {
  vendorId: number;
  totalOrders: number;
  pendingOrders: number;
  deliveredOrders: number;
  cancelledOrders: number;
  grossRevenue: number;
  deliveredRevenue: number;
  commissionRatePercent: number;
  commissionDue: number;
  netPayable: number;
  productCount: number;
  planTier: VendorPlanTier;
  billingStatus: VendorBillingStatus;
  monthlyFeeBdt: number;
  expiresAt: string | null;
  daysRemaining: number | null;
  recentOrders?: VendorLedgerOrderDTO[];
}

export interface VendorDTO {
  id: number;
  ownerUid: string;
  slug: string;
  shopNameBn: string;
  shopNameEn: string;
  category: string;
  phone: string;
  address: string;
  description: string;
  verified: boolean;
  accentHex: string;
  createdAt: string;
  locked?: boolean;
  manualLocked?: boolean;
  autoExpired?: boolean;
  isPendingApproval?: boolean;
  accessMode?: 'permanent' | 'demo' | 'lease';
  planTier?: VendorPlanTier;
  billingStatus?: VendorBillingStatus;
  commissionRatePercent?: number;
  monthlyFeeBdt?: number;
  paidUntilNote?: string;
  approvedAt?: string | null;
  expiresAt?: string | null;
  daysRemaining?: number | null;
  leaseNote?: string;
  customDomain?: string;
  lockReason?: string;
  lockedAt?: string | null;
  productCount?: number;
  pendingDeleteCount?: number;
  ledger?: VendorLedgerSummaryDTO;
  village?: string;
  bazar?: string;
  thana?: string;
  area?: string;
  district?: string;
}

export interface ProductDTO {
  id: number;
  vendorId: number | null;
  vendorName?: string;
  ownerUid: string;
  slug: string;
  serialNumber: number;
  name: string;
  formType: string;
  category: string;
  price: number;
  oldPrice: number;
  discountPercent: number;
  shortDesc: string;
  details: string;
  dosagePrimary: string;
  dosageMax: string;
  whyBuy: string;
  contactName: string;
  contactPhone: string;
  imageUrls: string[];
  imageDescriptions: string[];
  videoUrl: string;
  youtubeUrl: string;
  facebookUrl: string;
  tiktokUrl: string;
  businessUrl: string;
  useDirectLinkOnly: boolean;
  extraLinks: Array<{ label: string; url: string }>;
  giftNote: string;
  badgeText: string;
  accentTone: string;
  whatsappNumber: string;
  titleBn?: string;
  titleEn?: string;
  formulaBn?: string;
  formulaEn?: string;
  efficacyBn?: string;
  efficacyEn?: string;
  benefitsBn?: string;
  benefitsEn?: string;
  dosageEn?: string;
  warningBn?: string;
  warningEn?: string;
  displayLangMode?: 'bn' | 'en' | 'bn_en_mix' | string;
  stock: number;
  active: boolean;
}

export interface OrderDTO {
  id: number;
  orderCode: string;
  userUid: string;
  productId: number | null;
  productName: string;
  quantity: number;
  unitPrice: number;
  deliveryCharge?: number;
  totalPrice: number;
  customerName: string;
  customerPhone: string;
  customerAge: string;
  customerAddress: string;
  division?: string;
  district?: string;
  upazila?: string;
  variantNote?: string;
  issueNote: string;
  paymentMethod: string;
  status: string;
  courier: string;
  trackingId: string;
  createdAt: string;
}

export interface WalletTxDTO {
  id: number;
  txRef: string;
  txType: string;
  serviceName: string;
  direction: string;
  amount: number;
  fee: number;
  counterparty: string;
  note: string;
  status: string;
  createdAt: string;
}

export interface ChatThreadDTO {
  id: number;
  slug: string;
  title: string;
  threadType: string;
  subtitle: string;
  avatarText: string;
  avatarColor: string;
  isPinned: boolean;
  lastMessageText: string;
  lastMessageAt: string;
  memberCount?: number;
}

export interface ChatMessageDTO {
  id: number;
  threadId: number;
  clientMsgId: string;
  senderUid: string;
  senderName: string;
  msgType: string;
  body: string;
  metaJson: Record<string, unknown>;
  replyToId: number | null;
  replySnippet: string;
  status: string;
  createdAt: string;
}

export interface ChatStatusDTO {
  id: number;
  authorUid: string;
  authorName: string;
  content: string;
  bgTone: string;
  viewCount: number;
  createdAt: string;
}

export interface CallLogDTO {
  id: number;
  threadId: number | null;
  callerUid: string;
  callerName: string;
  calleeName: string;
  callType: string;
  direction: string;
  durationSeconds: number;
  status: string;
  createdAt: string;
}

export interface AiAgentConfigDTO {
  priceList: string;
  ingredients: string;
  colorsSizes: string;
  doctorsInfo: string;
  mediaLinks: string;
}

export interface CustomServiceDTO {
  id: number;
  ownerUid: string;
  categoryId: string;
  nameBn: string;
  nameEn: string;
  iconKey: string;
  url: string;
  notes: string;
  serviceType: string;
  badge: string;
  enabled: boolean;
}
