import { sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  adminSecuritySettings,
  brandingVersions,
  contentSliders,
  doctorSpecialties,
  dynamicContentItems,
  dynamicContentVersions,
  featureFlags,
  healthCategories,
  healthConditions,
  lifestyleArticles,
  referralRules,
} from './platformSchema.ts';
import {
  DOCTOR_SPECIALTIES_18,
  HEALTH_CATEGORIES_10,
  LIFESTYLE_ARTICLES_12,
} from '../data/healthLibrary200.ts';

let platformSeeded = false;
let platformSeedPromise: Promise<void> | null = null;

export const DEFAULT_BRANDING_CONFIG = {
  companyName: 'মেসার্স প্রাচীন কেয়ার লিমিটেড',
  companyNameEn: 'M/S Prachin Care Limited',
  appName: 'PRACHIN 360 • প্রাচীন ৩৬০',
  slogan: 'টাকা নয়, সেবাই আমাদের প্রধান লক্ষ্য',
  companyDescription:
    'প্রাচীন ৩৬০° ওমনিকেয়ার — সমন্বিত মাল্টিভেন্ডর মার্কেটপ্লেস, ডিজিটাল পয়েন্ট ব্যাংকিং, স্বাস্থ্য তথ্য ও উদ্যোক্তা সেবা প্ল্যাটফর্ম।',
  contactEmail: 'support@prachin360.com',
  contactAddress: 'মেসার্স প্রাচীন কেয়ার লিমিটেড, ঢাকা, বাংলাদেশ',
  logoUrl: '',
  lightLogoUrl: '',
  darkLogoUrl: '',
  altLogoUrl: '',
  appLogoUrl: '',
  appIconUrl: '',
  faviconUrl: '',
  loginTitle: 'PRACHIN 360° অ্যাকাউন্ট লগইন',
  loginSubtitle: 'এক ব্যক্তি, এক যাচাইকৃত স্থায়ী অ্যাকাউন্ট — আপনার নিজস্ব ডিজিটাল আইডি ও পয়েন্ট ওয়ালেট।',
  loginLogoUrl: '',
  loginBannerUrl: '',
  splashTitle: 'PRACHIN 360° OMNICARE',
  splashSubtitle: 'টাকা নয়, সেবাই আমাদের প্রধান লক্ষ্য · ১১২+ ডিজিটাল ও স্বাস্থ্য সেবা',
  splashLogoUrl: '',
  splashBgColor: '#FFFFFF',
  fontFamily: 'Hind Siliguri',
  languageMode: 'bn_en',
  dateDisplayFormat: 'bn-BD',
  faqText:
    'প্রশ্ন: কীভাবে পয়েন্ট অর্ডার বা উত্তোলন করবেন?\nউত্তর: আপনার ড্যাশবোর্ড ও পয়েন্ট ওয়ালেট থেকে অনুমোদিত সেটেলমেন্ট ও উইথড্রয়াল অনুরোধ জমা দিতে পারবেন।',
  termsText:
    'প্রাচীন ৩৬০° ব্যবহারের শর্তাবলি: প্রতিটি ব্যক্তির জন্য একটি যাচাইকৃত স্থায়ী অ্যাকাউন্ট প্রযোজ্য। সকল পয়েন্ট ও আর্থিক লেনদেন সার্ভার লেজারের মাধ্যমে সংরক্ষিত হয়।',
  privacyText:
    'গোপনীয়তা নীতি: ব্যবহারকারীর ব্যক্তিগত মোবাইল নম্বর ও NID তথ্য এনক্রিপ্টেড এবং অনুমোদন ছাড়া কখনো প্রকাশ করা হয় না।',
  promoBannerText: 'স্বাগতম PRACHIN 360°! নতুন উদ্যোক্তা কিট ও ফুড সাপ্লিমেন্টে বিশেষ সেবা চালু রয়েছে।',
  primaryColor: '#8E1B31',
  secondaryColor: '#0F766E',
  accentColor: '#D99B26',
  backgroundColor: '#F4F5F7',
  heroHeadline: 'PRACHIN 360 • প্রাচীন ৩৬০',
  heroSubheadline: 'সমন্বিত মাল্টিভেন্ডর, ডিজিটাল সেবা, স্বাস্থ্য তথ্য ও উদ্যোক্তা প্ল্যাটফর্ম।',
  announcementEnabled: true,
  announcementText: 'জরুরি সহায়তা ও পেমেন্ট নম্বর: 01758401861 · হটলাইন: 01719397864 · ২৪–৭২ ঘণ্টায় অর্ডার ডেলিভারি।',
  primaryCtaLabel: 'চ্যাট খুলুন',
  primaryCtaTarget: 'chat',
  secondaryCtaLabel: 'ব্যালেন্স দেখুন',
  hotline: '01719397864',
  paymentPhone: '01758401861',
  footerText: '© ২০২৬ PRACHIN 360 • মেসার্স প্রাচীন কেয়ার লিমিটেড। সর্বস্বত্ব সংরক্ষিত।',
  showWalletIcon: true,
  showEntrepreneurKit: true,
  showDoctorDirectory: true,
  showHealthLibrary: true,
  showProductSlider: true,
  showNotificationTicker: true,
  showAiSpeaker: true,
};

export const DEFAULT_DYNAMIC_CONTENT_ITEMS: Array<{
  contentKey: string;
  category: string;
  label: string;
  locale: string;
  valueText: string;
  valueType: string;
}> = [
  { contentKey: 'brand.app_name', category: 'hero', label: 'অ্যাপ/ওয়েবসাইট নাম', locale: 'bn_en', valueText: 'PRACHIN 360 • প্রাচীন ৩৬০', valueType: 'text' },
  { contentKey: 'brand.slogan', category: 'hero', label: 'মূল স্লোগান', locale: 'bn', valueText: 'টাকা নয়, সেবাই আমাদের প্রধান লক্ষ্য', valueType: 'text' },
  { contentKey: 'hero.headline', category: 'hero', label: 'হিরো শিরোনাম', locale: 'bn_en', valueText: 'PRACHIN 360 • প্রাচীন ৩৬০', valueType: 'text' },
  { contentKey: 'hero.subheadline', category: 'hero', label: 'হিরো উপ-শিরোনাম', locale: 'bn', valueText: 'সমন্বিত মাল্টিভেন্ডর, ডিজিটাল সেবা, স্বাস্থ্য তথ্য ও উদ্যোক্তা প্ল্যাটফর্ম।', valueType: 'textarea' },
  { contentKey: 'hero.primary_cta', category: 'buttons', label: 'প্রধান বাটন টেক্সট', locale: 'bn', valueText: 'চ্যাট খুলুন', valueType: 'text' },
  { contentKey: 'hero.secondary_cta', category: 'buttons', label: 'ওয়ালেট বাটন টেক্সট', locale: 'bn', valueText: 'ব্যালেন্স দেখুন', valueType: 'text' },
  { contentKey: 'nav.services_tab', category: 'nav', label: 'নেভ ট্যাব: সার্ভিস', locale: 'bn', valueText: 'সব সেবা', valueType: 'text' },
  { contentKey: 'nav.supplements_tab', category: 'nav', label: 'নেভ ট্যাব: সাপ্লিমেন্ট', locale: 'bn', valueText: 'সাপ্লিমেন্ট', valueType: 'text' },
  { contentKey: 'nav.marketplace_tab', category: 'nav', label: 'নেভ ট্যাব: শপ', locale: 'bn', valueText: 'মাল্টিভেন্ডর শপ', valueType: 'text' },
  { contentKey: 'nav.doctors_tab', category: 'nav', label: 'নেভ ট্যাব: ডাক্তার', locale: 'bn', valueText: 'ডাক্তার ডিরেক্টরি', valueType: 'text' },
  { contentKey: 'nav.health_tab', category: 'nav', label: 'নেভ ট্যাব: স্বাস্থ্য লাইব্রেরি', locale: 'bn', valueText: 'স্বাস্থ্য তথ্য', valueType: 'text' },
  { contentKey: 'nav.wallet_tab', category: 'nav', label: 'নেভ ট্যাব: ওয়ালেট', locale: 'bn', valueText: 'ওয়ালেট ও অ্যাকাউন্ট', valueType: 'text' },
  { contentKey: 'placeholder.search_catalog', category: 'placeholders', label: 'সার্চ বক্স প্লেসহোল্ডার', locale: 'bn_en', valueText: 'পণ্য, সেবা বা ক্যাটাগরি খুঁজুন (যেমন: কালোজিরা, ল্যাব, ডিলার)...', valueType: 'text' },
  { contentKey: 'placeholder.order_note', category: 'placeholders', label: 'অর্ডার নোট প্লেসহোল্ডার', locale: 'bn', valueText: 'আপনার ঠিকানা বা ডেলিভারি নির্দেশনা লিখুন', valueType: 'text' },
  { contentKey: 'login.title', category: 'login', label: 'লগইন স্ক্রিন শিরোনাম', locale: 'bn_en', valueText: 'PRACHIN 360° অ্যাকাউন্ট লগইন', valueType: 'text' },
  { contentKey: 'login.subtitle', category: 'login', label: 'লগইন স্ক্রিন বিবরণ', locale: 'bn', valueText: 'এক ব্যক্তি, এক যাচাইকৃত স্থায়ী অ্যাকাউন্ট — আপনার নিজস্ব ডিজিটাল আইডি ও পয়েন্ট ওয়ালেট।', valueType: 'textarea' },
  { contentKey: 'splash.title', category: 'splash', label: 'স্প্ল্যাশ স্ক্রিন শিরোনাম', locale: 'en', valueText: 'PRACHIN 360° OMNICARE', valueType: 'text' },
  { contentKey: 'splash.subtitle', category: 'splash', label: 'স্প্ল্যাশ স্ক্রিন উপ-শিরোনাম', locale: 'bn', valueText: 'টাকা নয়, সেবাই আমাদের প্রধান লক্ষ্য · ১১২+ ডিজিটাল ও স্বাস্থ্য সেবা', valueType: 'text' },
  { contentKey: 'alert.announcement_bar', category: 'notifications', label: 'শীর্ষ ঘোষণা বার্তা', locale: 'bn', valueText: 'জরুরি সহায়তা ও পেমেন্ট নম্বর: 01758401861 · হটলাইন: 01719397864 · ২৪–৭২ ঘণ্টায় অর্ডার ডেলিভারি।', valueType: 'textarea' },
  { contentKey: 'promo.banner_text', category: 'promo', label: 'প্রোমোশনাল ব্যানার টেক্সট', locale: 'bn', valueText: 'নতুন উদ্যোক্তা কিট ও ভেষজ ফুড সাপ্লিমেন্টে বিশেষ সুবিধা চালু রয়েছে।', valueType: 'text' },
  { contentKey: 'contact.company_desc', category: 'contact', label: 'কোম্পানি পরিচিতি', locale: 'bn', valueText: 'প্রাচীন ৩৬০° ওমনিকেয়ার — সমন্বিত মাল্টিভেন্ডর মার্কেটপ্লেস, ডিজিটাল পয়েন্ট ব্যাংকিং, স্বাস্থ্য তথ্য ও উদ্যোক্তা সেবা প্ল্যাটফর্ম।', valueType: 'textarea' },
  { contentKey: 'contact.hotline', category: 'contact', label: 'হটলাইন নম্বর', locale: 'en', valueText: '01719397864', valueType: 'text' },
  { contentKey: 'contact.email', category: 'contact', label: 'সাপোর্ট ইমেইল', locale: 'en', valueText: 'support@prachin360.com', valueType: 'text' },
  { contentKey: 'contact.address', category: 'contact', label: 'অফিস ঠিকানা', locale: 'bn', valueText: 'মেসার্স প্রাচীন কেয়ার লিমিটেড, ঢাকা, বাংলাদেশ', valueType: 'text' },
  { contentKey: 'legal.faq_text', category: 'faq', label: 'সচরাচর জিজ্ঞাসা (FAQ)', locale: 'bn', valueText: 'প্রশ্ন: কীভাবে পয়েন্ট উত্তোলন বা অর্ডার করবেন?\nউত্তর: আপনার ওয়ালেট থেকে অনুমোদিত সেটেলমেন্ট ও উইথড্রয়াল অনুরোধ জমা দিতে পারবেন।', valueType: 'textarea' },
  { contentKey: 'legal.terms_text', category: 'terms', label: 'শর্তাবলি (Terms)', locale: 'bn', valueText: 'প্রাচীন ৩৬০° ব্যবহারের শর্তাবলি: প্রতিটি ব্যক্তির জন্য একটি যাচাইকৃত স্থায়ী অ্যাকাউন্ট প্রযোজ্য।', valueType: 'textarea' },
  { contentKey: 'legal.privacy_text', category: 'privacy', label: 'গোপনীয়তা নীতি (Privacy)', locale: 'bn', valueText: 'ব্যবহারকারীর ব্যক্তিগত মোবাইল নম্বর ও NID তথ্য এনক্রিপ্টেড এবং অনুমোদন ছাড়া প্রকাশ করা হয় না।', valueType: 'textarea' },
  { contentKey: 'footer.copyright', category: 'contact', label: 'ফুটার কপিরাইট', locale: 'bn', valueText: '© ২০২৬ PRACHIN 360 • মেসার্স প্রাচীন কেয়ার লিমিটেড। সর্বস্বত্ব সংরক্ষিত।', valueType: 'text' },
];

export const DEFAULT_FEATURE_FLAGS = [
  { featureKey: 'ai_chatbot', label: 'AI Chatbot Assistant', labelBn: 'AI চ্যাটবট সহকারী', category: 'ai', description: 'Floating AI helper across product, service, doctor, and health pages.' },
  { featureKey: 'ai_voice_speaker', label: 'AI Voice & Read-Aloud Speaker', labelBn: 'রিড-অ্যালাউড স্পিকার', category: 'ai', description: 'Accessible Bangla/English text-to-speech playback controls.' },
  { featureKey: 'website_chat', label: 'Website & In-App Chat', labelBn: 'ওয়েবসাইট ও অ্যাপ চ্যাট', category: 'communication', description: 'Real-time customer & vendor messaging module.' },
  { featureKey: 'digital_wallet_icon', label: 'Digital Wallet Icon', labelBn: 'ডিজিটাল ওয়ালেট আইকন', category: 'finance', description: 'Controls visibility of wallet icon/balance without deleting ledger records.' },
  { featureKey: 'payment_gateway', label: 'Payment Gateway', labelBn: 'পেমেন্ট গেটওয়ে', category: 'finance', description: 'bKash, Nagad, Rocket, Upay, and bank transfer options.' },
  { featureKey: 'referral_system', label: 'Referral & Commission System', labelBn: 'রেফারেল ও কমিশন সিস্টেম', category: 'finance', description: 'Unique referral IDs, auto commissions, and tracking.' },
  { featureKey: 'withdrawal_payout', label: 'Withdrawal & Payout Requests', labelBn: 'উত্তোলন ও পেআউট', category: 'finance', description: 'bKash, Nagad, and bank payout request workflow.' },
  { featureKey: 'entrepreneur_kit', label: 'Entrepreneur Kit (100 Services)', labelBn: 'উদ্যোক্তা কিট', category: 'commerce', description: 'Prachin 360 Entrepreneur Kit mega packages and sub-services.' },
  { featureKey: 'product_catalog', label: 'Product Catalog & Supplements', labelBn: 'পণ্য ও সাপ্লিমেন্ট ক্যাটালগ', category: 'commerce', description: 'Central inventory marketplace and 100 food supplements.' },
  { featureKey: 'service_directory', label: '111+ Digital Service Directory', labelBn: 'ডিজিটাল সার্ভিস ডিরেক্টরি', category: 'core', description: 'Full categorized fintech and business service grid.' },
  { featureKey: 'dealer_portal', label: 'Dealer & Sub-Dealer Portal', labelBn: 'ডিলার ও সাব-ডিলার পোর্টাল', category: 'commerce', description: 'Dealer wholesale access and pricing view.' },
  { featureKey: 'doctor_directory', label: 'Doctor Directory (18 Specialties)', labelBn: 'ডাক্তার ডিরেক্টরি', category: 'health', description: 'Admin-managed verified doctor profiles across 18 specialties.' },
  { featureKey: 'health_library', label: 'Health Information Library (200)', labelBn: 'স্বাস্থ্য তথ্য লাইব্রেরি (২০০ রোগ)', category: 'health', description: 'Educational reference database covering 200 conditions & 12 lifestyle guides.' },
  { featureKey: 'product_slider', label: 'Product & Service Slider', labelBn: 'পণ্য ও সার্ভিস স্লাইডার', category: 'display', description: 'Auto-rotating featured banner slider on the customer homepage.' },
  { featureKey: 'notification_ticker', label: 'RTL Notification Ticker', labelBn: 'নোটিফিকেশন টিকার', category: 'display', description: 'Right-to-left scrolling announcement ticker bar.' },
];

export async function ensurePlatformSeed(): Promise<void> {
  if (platformSeeded) return;
  if (platformSeedPromise) return platformSeedPromise;

  platformSeedPromise = (async () => {
    try {
      // 1. Feature Flags
      for (const f of DEFAULT_FEATURE_FLAGS) {
        await db
          .insert(featureFlags)
          .values({
            featureKey: f.featureKey,
            label: f.label,
            labelBn: f.labelBn,
            category: f.category,
            enabled: true,
            maintenanceMode: false,
            allowedRoles: ['customer', 'vendor', 'dealer', 'admin'],
            description: f.description,
          })
          .onConflictDoNothing({ target: featureFlags.featureKey });
      }

      // 2. Referral Rules
      await db
        .insert(referralRules)
        .values({
          ruleKey: 'default',
          commissionPercent: 5,
          minOrderAmount: 100,
          lockDays: 7,
          maxCommissionPerOrder: 5000,
          active: true,
          allowSelfReferral: false,
        })
        .onConflictDoNothing({ target: referralRules.ruleKey });

      // 3. Admin Security Settings (separate portal config)
      await db
        .insert(adminSecuritySettings)
        .values({
          configKey: 'global',
          adminSubdomain: 'admin.prachin360.local',
          portalPath: '/super-admin',
          mfaEnabled: false,
          totpSecretEncrypted: '',
          recoveryCodesHash: [],
          processingTargetText: '24–72 hours',
          maintenanceBanner: '',
          walletIconVisible: true,
        })
        .onConflictDoNothing({ target: adminSecuritySettings.configKey });

      // 4. Initial Branding Version v1
      const existingBranding = await db
        .select({ id: brandingVersions.id })
        .from(brandingVersions)
        .limit(1);
      if (existingBranding.length === 0) {
        await db
          .insert(brandingVersions)
          .values({
            tenantId: 1,
            versionNumber: 1,
            configJson: DEFAULT_BRANDING_CONFIG,
            published: true,
            changeNote: 'Initial Prachin 360 executive branding baseline',
            createdByUid: 'system',
          })
          .onConflictDoNothing();
      }

      // 5. Initial Sliders & Notification Ticker
      const existingSliders = await db
        .select({ id: contentSliders.id })
        .from(contentSliders)
        .limit(1);
      if (existingSliders.length === 0) {
        await db.insert(contentSliders).values([
          {
            sliderType: 'hero_product',
            title: 'প্রাচীন ৩৬০ উদ্যোক্তা কিট ও ১০০টি সার্ভিস',
            subtitle: '৳১০০ থেকে ৳১,২০,০০০ পর্যন্ত ৬টি মেগা প্যাকেজ · প্রশিক্ষণ ও ডিলারশিপ',
            badgeText: 'নতুন',
            linkType: 'service',
            linkTarget: 'entrepreneur_kit',
            durationMs: 5000,
            sortOrder: 1,
            isNewPriority: true,
            active: true,
          },
          {
            sliderType: 'hero_product',
            title: '১০০টি ফুড সাপ্লিমেন্ট ও ভেষজ পণ্য',
            subtitle: 'বিস্তারিত ডোজ, উপাদান, সরাসরি কল ও ২৪–৭২ ঘণ্টায় ডেলিভারি',
            badgeText: 'জনপ্রিয়',
            linkType: 'service',
            linkTarget: 'supplements',
            durationMs: 5000,
            sortOrder: 2,
            isNewPriority: false,
            active: true,
          },
          {
            sliderType: 'service',
            title: 'স্বাস্থ্য তথ্য লাইব্রেরি (২০০ রোগের নির্দেশিকা)',
            subtitle: 'বাংলা ও ইংরেজিতে অনুসন্ধানযোগ্য শিক্ষামূলক তথ্য ও ১২টি সুস্থ জীবনধারা গাইড',
            badgeText: 'শিক্ষামূলক',
            linkType: 'health',
            linkTarget: 'health_library',
            durationMs: 5000,
            sortOrder: 3,
            isNewPriority: true,
            active: true,
          },
          {
            sliderType: 'notification_ticker',
            title: 'স্বাগতম PRACHIN 360-এ · জরুরি সহায়তা ও পেমেন্ট নম্বর: 01758401861 · হটলাইন: 01719397864',
            subtitle: 'bKash, Nagad, Rocket, Upay ও ব্যাংক ট্রান্সফার সাপোর্টেড',
            badgeText: 'ঘোষণা',
            linkType: 'service',
            linkTarget: 'entrepreneur_kit',
            durationMs: 6000,
            sortOrder: 1,
            active: true,
          },
          {
            sliderType: 'notification_ticker',
            title: 'নতুন স্বাস্থ্য তথ্য লাইব্রেরি চালু হয়েছে: ১০টি বিভাগে ২০০টি সাধারণ রোগের শিক্ষামূলক নির্দেশিকা',
            subtitle: 'এটি শুধুমাত্র শিক্ষামূলক তথ্য; চিকিৎসার জন্য রেজিস্টার্ড চিকিৎসকের পরামর্শ নিন।',
            badgeText: 'স্বাস্থ্য',
            linkType: 'health',
            linkTarget: 'health_library',
            durationMs: 6000,
            sortOrder: 2,
            active: true,
          },
        ]);
      }

      // 6. Seed 18 Editable Doctor Specialties (NO fabricated doctors!)
      for (let i = 0; i < DOCTOR_SPECIALTIES_18.length; i++) {
        const s = DOCTOR_SPECIALTIES_18[i];
        await db
          .insert(doctorSpecialties)
          .values({
            slug: s.slug,
            nameEn: s.nameEn,
            nameBn: s.nameBn,
            description: s.description,
            sortOrder: i + 1,
            active: true,
          })
          .onConflictDoNothing({ target: doctorSpecialties.slug });
      }

      // 7. Seed 10 Health Categories & 200 Conditions
      const existingCondCount = await db
        .select({ cnt: sql<number>`count(*)::int` })
        .from(healthConditions);
      if ((existingCondCount[0]?.cnt ?? 0) < 200) {
        const condBatch: Array<typeof healthConditions.$inferInsert> = [];
        for (let ci = 0; ci < HEALTH_CATEGORIES_10.length; ci++) {
          const cat = HEALTH_CATEGORIES_10[ci];
          await db
            .insert(healthCategories)
            .values({
              slug: cat.slug,
              nameEn: cat.nameEn,
              nameBn: cat.nameBn,
              description: cat.description,
              sortOrder: ci + 1,
              active: true,
            })
            .onConflictDoNothing({ target: healthCategories.slug });

          const [catRow] = await db
            .select()
            .from(healthCategories)
            .where(sql`${healthCategories.slug} = ${cat.slug}`)
            .limit(1);

          if (!catRow) continue;

          for (let di = 0; di < cat.conditions.length; di++) {
            const [nameEn, nameBn] = cat.conditions[di];
            const code = `${cat.slug.slice(0, 8).toUpperCase()}-${String(di + 1).padStart(2, '0')}`;
            condBatch.push({
              categoryId: catRow.id,
              code,
              nameEn,
              nameBn,
              overview: `${nameBn} (${nameEn}) — ${cat.nameBn} বিভাগের একটি সাধারণ স্বাস্থ্য বিষয়। এটি শুধুমাত্র শিক্ষামূলক ও সচেতনতামূলক রেফারেন্স এন্ট্রি; কোনো রোগ নির্ণয় বা চিকিৎসা নির্দেশনা নয়।`,
              commonSymptoms: 'লক্ষণ ব্যক্তিভেদে ভিন্ন হতে পারে। বিস্তারিত ও নিশ্চিত তথ্য যোগ করতে সুপার অ্যাডমিন প্যানেল থেকে মেডিকেল রিভিউ সম্পন্ন করুন।',
              riskFactors: 'বয়স, পারিবারিক ইতিহাস, জীবনযাত্রা, খাদ্যাভ্যাস ও পরিবেশগত কারণ ভূমিকা রাখতে পারে।',
              prevention: 'সুষম খাদ্য, নিরাপদ পানি, নিয়মিত ব্যায়াম, পর্যাপ্ত ঘুম, তামাক পরিহার ও সময়মতো স্বাস্থ্য পরীক্ষা সহায়ক।',
              whenToSeekCare: 'তীব্র, ক্রমবর্ধমান বা দীর্ঘস্থায়ী লক্ষণ দেখা দিলে দ্রুত রেজিস্টার্ড চিকিৎসকের পরামর্শ নিন। জরুরি অবস্থায় ৯৯৯ বা নিকটস্থ হাসপাতালের জরুরি বিভাগে যান।',
              referencesText: 'Bangladesh DGHS / WHO General Health Awareness Baseline (Pending editorial review)',
              medicalReviewer: 'Pending qualified reviewer',
              reviewDate: '',
              publicationStatus: 'educational_reference',
            });
          }
        }

        for (let i = 0; i < condBatch.length; i += 50) {
          await db
            .insert(healthConditions)
            .values(condBatch.slice(i, i + 50))
            .onConflictDoNothing({ target: healthConditions.code });
        }
      }

      // 8. Seed 12 Healthy Lifestyle Articles
      for (let i = 0; i < LIFESTYLE_ARTICLES_12.length; i++) {
        const art = LIFESTYLE_ARTICLES_12[i];
        await db
          .insert(lifestyleArticles)
          .values({
            slug: art.slug,
            titleEn: art.titleEn,
            titleBn: art.titleBn,
            summary: art.summary,
            keyGuidance: art.keyGuidance,
            dailyTips: art.dailyTips,
            warningNotes: art.warningNotes,
            medicalReviewer: 'Pending qualified reviewer',
            sortOrder: i + 1,
            published: true,
          })
          .onConflictDoNothing({ target: lifestyleArticles.slug });
      }

      // 9. Seed Universal Dynamic Content Registry (Idempotent)
      for (const item of DEFAULT_DYNAMIC_CONTENT_ITEMS) {
        const [inserted] = await db
          .insert(dynamicContentItems)
          .values({
            tenantId: 1,
            contentKey: item.contentKey,
            category: item.category,
            label: item.label,
            locale: item.locale,
            valueText: item.valueText,
            valueType: item.valueType,
            editable: true,
            updatedByUid: 'system',
          })
          .onConflictDoNothing({ target: dynamicContentItems.contentKey })
          .returning();

        if (inserted) {
          await db
            .insert(dynamicContentVersions)
            .values({
              itemId: inserted.id,
              contentKey: inserted.contentKey,
              versionNumber: 1,
              valueText: inserted.valueText,
              changeNote: 'Initial seed version',
              createdByUid: 'system',
            })
            .onConflictDoNothing();
        }
      }

      platformSeeded = true;
    } catch (err) {
      platformSeedPromise = null;
      throw err;
    }
  })();

  return platformSeedPromise;
}
