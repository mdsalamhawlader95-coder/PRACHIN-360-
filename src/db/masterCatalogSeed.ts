import { eq } from 'drizzle-orm';
import { db } from './index.ts';
import { masterCategories, masterSubcategories } from './masterCatalogSchema.ts';

// Exact 15 Initial Master Categories requested by the project owner.
// These define the real structural taxonomy (NO fake/demo service records are seeded).
export const INITIAL_MASTER_CATEGORIES: Array<{
  nameBn: string;
  nameEn: string;
  slug: string;
  iconKey: string;
  colorHex: string;
  description: string;
  displayOrder: number;
  isFeatured: boolean;
  subcategories: Array<{ nameBn: string; nameEn: string; slug: string }>;
}> = [
  {
    nameBn: 'ব্যবসা ও কেনাবেচা',
    nameEn: 'Business & Commerce',
    slug: 'business-commerce',
    iconKey: 'Store',
    colorHex: '#0F172A',
    description: 'পাইকারি, খুচরা, মাল্টি-ভেন্ডর ব্যবসা ও বাণিজ্যিক কেনাবেচা সেবা।',
    displayOrder: 1,
    isFeatured: true,
    subcategories: [],
  },
  {
    nameBn: 'জমি, বাড়ি ও প্রপার্টি',
    nameEn: 'Land, Home & Property',
    slug: 'land-home-property',
    iconKey: 'Building2',
    colorHex: '#1E3A5F',
    description: 'জমি, বাড়ি, ফ্ল্যাট কেনাবেচা, ভাড়া, কাগজ যাচাই ও প্রপার্টি পরামর্শ।',
    displayOrder: 2,
    isFeatured: true,
    subcategories: [
      { nameBn: 'জমি কেনাবেচা', nameEn: 'Land Buy & Sell', slug: 'land-buy-sell' },
      { nameBn: 'বাড়ি কেনাবেচা', nameEn: 'House Buy & Sell', slug: 'house-buy-sell' },
      { nameBn: 'ফ্ল্যাট কেনাবেচা', nameEn: 'Flat Buy & Sell', slug: 'flat-buy-sell' },
      { nameBn: 'বাড়ি ভাড়া', nameEn: 'House Rent', slug: 'house-rent' },
      { nameBn: 'দোকান ও অফিস ভাড়া', nameEn: 'Shop & Office Rent', slug: 'shop-office-rent' },
      { nameBn: 'জমি যাচাই', nameEn: 'Land Verification', slug: 'land-verification' },
      { nameBn: 'প্রপার্টি পরামর্শ', nameEn: 'Property Consultation', slug: 'property-consultation' },
    ],
  },
  {
    nameBn: 'স্বাস্থ্য ও চিকিৎসাসেবা',
    nameEn: 'Health & Medical Services',
    slug: 'health-medical',
    iconKey: 'Stethoscope',
    colorHex: '#0F766E',
    description: 'ডাক্তার, হাকিম, হাসপাতাল, ডায়াগনস্টিক টেস্ট ও স্বাস্থ্য পরামর্শ সেবা।',
    displayOrder: 3,
    isFeatured: true,
    subcategories: [],
  },
  {
    nameBn: 'জরুরি ও মানবিক সেবা',
    nameEn: 'Emergency & Humanitarian',
    slug: 'emergency-humanitarian',
    iconKey: 'HeartHandshake',
    colorHex: '#B91C1C',
    description: 'অ্যাম্বুলেন্স, রক্তদান, ৯৯৯ সহায়তা ও জরুরি মানবিক সেবা।',
    displayOrder: 4,
    isFeatured: true,
    subcategories: [],
  },
  {
    nameBn: 'ফিনটেক ও আর্থিক সেবা',
    nameEn: 'Fintech & Financial Services',
    slug: 'fintech-financial',
    iconKey: 'Landmark',
    colorHex: '#1D4ED8',
    description: 'পেমেন্ট, বিল, সঞ্চয়, বীমা ও অনুমোদিত আর্থিক সহায়তা সেবা।',
    displayOrder: 5,
    isFeatured: false,
    subcategories: [],
  },
  {
    nameBn: 'কুরিয়ার ও ডেলিভারি',
    nameEn: 'Courier & Delivery',
    slug: 'courier-delivery',
    iconKey: 'Truck',
    colorHex: '#B45309',
    description: 'পার্সেল ডেলিভারি, লজিস্টিকস, হোম ডেলিভারি ও কুরিয়ার বুকিং সেবা।',
    displayOrder: 6,
    isFeatured: true,
    subcategories: [],
  },
  {
    nameBn: 'যানবাহন ও যাতায়াত',
    nameEn: 'Vehicles & Transport',
    slug: 'vehicles-transport',
    iconKey: 'Car',
    colorHex: '#334155',
    description: 'রাইড, গাড়ি ভাড়া, পরিবহন বুকিং ও যানবাহন সহায়তা সেবা।',
    displayOrder: 7,
    isFeatured: false,
    subcategories: [],
  },
  {
    nameBn: 'ভ্রমণ ও আবাসন',
    nameEn: 'Travel & Accommodation',
    slug: 'travel-accommodation',
    iconKey: 'Plane',
    colorHex: '#0369A1',
    description: 'টিকিট বুকিং, হোটেল, রিসোর্ট ও ভ্রমণ পরিকল্পনা সেবা।',
    displayOrder: 8,
    isFeatured: false,
    subcategories: [],
  },
  {
    nameBn: 'শিক্ষা ও প্রশিক্ষণ',
    nameEn: 'Education & Training',
    slug: 'education-training',
    iconKey: 'GraduationCap',
    colorHex: '#4338CA',
    description: 'অনলাইন/অফলাইন কোর্স, দক্ষতা প্রশিক্ষণ ও সনদভিত্তিক শিক্ষা সেবা।',
    displayOrder: 9,
    isFeatured: false,
    subcategories: [],
  },
  {
    nameBn: 'চাকরি ও ক্যারিয়ার',
    nameEn: 'Jobs & Career',
    slug: 'jobs-career',
    iconKey: 'Briefcase',
    colorHex: '#0F172A',
    description: 'চাকরির বিজ্ঞপ্তি, আবেদন, নিয়োগ সহায়তা ও ক্যারিয়ার পরামর্শ।',
    displayOrder: 10,
    isFeatured: false,
    subcategories: [],
  },
  {
    nameBn: 'বাসা ও দৈনন্দিন সেবা',
    nameEn: 'Home & Daily Services',
    slug: 'home-daily-services',
    iconKey: 'Home',
    colorHex: '#374151',
    description: 'ইলেকট্রিশিয়ান, প্লাম্বার, ক্লিনিং ও দৈনন্দিন বাসাবাড়ির সেবা।',
    displayOrder: 11,
    isFeatured: false,
    subcategories: [],
  },
  {
    nameBn: 'উদ্যোক্তা, ডিলার ও ব্যবসায়িক সহায়তা',
    nameEn: 'Entrepreneur, Dealer & Business Support',
    slug: 'entrepreneur-dealer-support',
    iconKey: 'Handshake',
    colorHex: '#7C2D12',
    description: 'নতুন উদ্যোক্তা গাইড, ডিলারশিপ, সাপ্লাই ও ব্যবসায়িক পরামর্শ সেবা।',
    displayOrder: 12,
    isFeatured: true,
    subcategories: [],
  },
  {
    nameBn: 'ডিজিটাল ও প্রযুক্তি সেবা',
    nameEn: 'Digital & Technology Services',
    slug: 'digital-technology',
    iconKey: 'Cpu',
    colorHex: '#4F46E5',
    description: 'ওয়েবসাইট, সফটওয়্যার, এআই অটোমেশন, ডিজিটাল মার্কেটিং ও আইটি সাপোর্ট।',
    displayOrder: 13,
    isFeatured: false,
    subcategories: [],
  },
  {
    nameBn: 'কৃষি ও কৃষিভিত্তিক সেবা',
    nameEn: 'Agriculture & Agro Services',
    slug: 'agriculture-agro',
    iconKey: 'Tractor',
    colorHex: '#166534',
    description: 'কৃষি পরামর্শ, উপকরণ, বাজার সংযোগ ও কৃষিভিত্তিক বাণিজ্য সেবা।',
    displayOrder: 14,
    isFeatured: false,
    subcategories: [],
  },
  {
    nameBn: 'সামাজিক ও অন্যান্য সেবা',
    nameEn: 'Social & Other Services',
    slug: 'social-other-services',
    iconKey: 'Users',
    colorHex: '#475569',
    description: 'সামাজিক উদ্যোগ, কমিউনিটি সহায়তা, আইনগত তথ্য ও অন্যান্য সেবা।',
    displayOrder: 15,
    isFeatured: false,
    subcategories: [],
  },
];

let seedPromise: Promise<void> | null = null;

export async function ensureMasterCatalogSeed(): Promise<void> {
  if (seedPromise) return seedPromise;
  seedPromise = (async () => {
    try {
      for (const cat of INITIAL_MASTER_CATEGORIES) {
        await db
          .insert(masterCategories)
          .values({
            tenantId: 1,
            nameBn: cat.nameBn,
            nameEn: cat.nameEn,
            slug: cat.slug,
            description: cat.description,
            iconKey: cat.iconKey,
            colorHex: cat.colorHex,
            displayOrder: cat.displayOrder,
            isFeatured: cat.isFeatured,
            isActive: true,
            visibility: 'published',
            createdByUid: 'system_seed',
          })
          .onConflictDoNothing({ target: masterCategories.slug });

        if (cat.subcategories.length > 0) {
          const [catRow] = await db
            .select({ id: masterCategories.id })
            .from(masterCategories)
            .where(eq(masterCategories.slug, cat.slug))
            .limit(1);

          if (catRow) {
            for (let i = 0; i < cat.subcategories.length; i++) {
              const sub = cat.subcategories[i];
              await db
                .insert(masterSubcategories)
                .values({
                  tenantId: 1,
                  categoryId: catRow.id,
                  nameBn: sub.nameBn,
                  nameEn: sub.nameEn,
                  slug: sub.slug,
                  displayOrder: i + 1,
                  isActive: true,
                  visibility: 'published',
                  createdByUid: 'system_seed',
                })
                .onConflictDoNothing({ target: masterSubcategories.slug });
            }
          }
        }
      }
    } catch (err) {
      console.error('Master catalog seed skipped/failed:', err);
      seedPromise = null;
    }
  })();
  return seedPromise;
}
