import { count } from 'drizzle-orm';
import { db } from './index.ts';
import {
  aiAgentConfig,
  appSettings,
  callLogs,
  chatMessages,
  chatStatuses,
  chatThreads,
  products,
  vendors,
} from './schema.ts';
import {
  SPECIALIST_CONTACT_NAME,
  SPECIALIST_CONTACT_PHONE,
  SUPPLEMENTS_100,
  buildSupplementImageDescriptions,
} from '../data/supplements.ts';

let seedPromise: Promise<void> | null = null;

export async function seedAllSupplements(preferredVendorId?: number | null): Promise<number> {
  let targetVendorId = preferredVendorId ?? null;
  if (!targetVendorId) {
    const existingVendors = await db.select().from(vendors).limit(1);
    targetVendorId = existingVendors[0]?.id ?? null;
  }

  const rows = SUPPLEMENTS_100.map((item) => {
    const discountPercent =
      item.oldPrice > item.price
        ? Math.round(((item.oldPrice - item.price) / item.oldPrice) * 100)
        : 0;
    return {
      vendorId: targetVendorId,
      ownerUid: 'seed_prachin',
      slug: item.slug,
      serialNumber: item.serialNumber,
      name: item.name,
      formType: item.formType,
      category: 'ফুড সাপ্লিমেন্ট',
      price: item.price,
      oldPrice: item.oldPrice,
      discountPercent,
      shortDesc: item.whyBuy,
      details: item.details,
      dosagePrimary: item.dosagePrimary,
      dosageMax: item.dosageMax,
      whyBuy: item.whyBuy,
      contactName: SPECIALIST_CONTACT_NAME,
      contactPhone: SPECIALIST_CONTACT_PHONE,
      imageUrls: [] as string[],
      imageDescriptions: buildSupplementImageDescriptions(item),
      videoUrl: '',
      youtubeUrl: '',
      facebookUrl: '',
      tiktokUrl: '',
      businessUrl: '',
      useDirectLinkOnly: false,
      extraLinks: [] as Array<{ label: string; url: string }>,
      giftNote: '',
      badgeText: discountPercent > 0 ? `${discountPercent}% ছাড়` : '',
      accentTone: item.accentTone,
      whatsappNumber: '8801758401861',
      stock: 100,
      active: true,
    };
  });

  const chunkSize = 50;
  for (let i = 0; i < rows.length; i += chunkSize) {
    await db
      .insert(products)
      .values(rows.slice(i, i + chunkSize))
      .onConflictDoNothing({ target: products.slug });
  }
  return rows.length;
}

async function runSeed() {
  // App settings
  const [{ value: settingsCount }] = await db.select({ value: count() }).from(appSettings);
  if (settingsCount === 0) {
    await db
      .insert(appSettings)
      .values({
        configKey: 'global',
        appName: 'PRACHIN 360 • প্রাচীন ৩৬০',
        companyName: 'মেসার্স প্রাচীন কেয়ার লিমিটেড',
        hotline: '01719397864',
        broadcastEnabled: true,
        broadcastTitle: 'মাল্টিভেন্ডর ও ১১১+ ডিজিটাল সেবা চালু রয়েছে',
        broadcastMessage:
          'ডেমো মোড: আসল টাকা, কল বা মেসেজ যায় না। আপনার ব্যবসা, পণ্য, অর্ডার ও চ্যাট ওয়ার্কফ্লো এখানে পরীক্ষা করুন।',
        primaryColorHex: '#8e1b31',
        disabledServiceIds: [],
      })
      .onConflictDoNothing();
  }

  // Vendors
  const [{ value: vendorCount }] = await db.select({ value: count() }).from(vendors);
  let mainVendorId: number | null = null;
  let healthVendorId: number | null = null;
  let agroVendorId: number | null = null;

  if (vendorCount === 0) {
    const insertedVendors = await db
      .insert(vendors)
      .values([
        {
          ownerUid: 'seed_prachin',
          slug: 'prachin-care-ltd',
          shopNameBn: 'মেসার্স প্রাচীন কেয়ার লিমিটেড',
          shopNameEn: 'Prachin Care Ltd',
          category: 'ফুড সাপ্লিমেন্ট ও স্বাস্থ্য',
          phone: '01719397864',
          address: 'ঢাকা, বাংলাদেশ',
          description: 'প্রাকৃতিক ইউনানী, আয়ুর্বেদিক ও অর্গানিক ফুড সাপ্লিমেন্টের অফিসিয়াল স্টোর।',
          verified: true,
          accentHex: '#8e1b31',
        },
        {
          ownerUid: 'seed_pharmacy',
          slug: 'sheba-digital-pharmacy',
          shopNameBn: 'সেবা ডিজিটাল ফার্মেসি',
          shopNameEn: 'Sheba Digital Pharmacy',
          category: 'ফার্মেসি ও ওষুধ',
          phone: '01758401861',
          address: 'ধানমন্ডি, ঢাকা',
          description: '২৪/৭ এলোপ্যাথি, হোমিও ও জরুরি ওষুধ হোম ডেলিভারি।',
          verified: true,
          accentHex: '#0f766e',
        },
        {
          ownerUid: 'seed_agro',
          slug: 'bangla-organic-bazar',
          shopNameBn: 'বাংলা অর্গানিক বাজার',
          shopNameEn: 'Bangla Organic Bazar',
          category: 'অর্গানিক ফুড ও কৃষি',
          phone: '01800000000',
          address: 'বগুড়া সদর, বাংলাদেশ',
          description: 'সরাসরি কৃষকের খামার থেকে খাঁটি মধু, ঘি, কালোজিরা ও মসলা।',
          verified: true,
          accentHex: '#b45309',
        },
        {
          ownerUid: 'seed_cosmetics',
          slug: 'prachin-herbal-beauty',
          shopNameBn: 'প্রাচীন হার্বাল বিউটি',
          shopNameEn: 'Prachin Herbal Beauty',
          category: 'কসমেটিকস ও স্কিনকেয়ার',
          phone: '01900000000',
          address: 'চট্টগ্রাম, বাংলাদেশ',
          description: 'প্রাকৃতিক উপাদানে তৈরি ত্বক ও চুলের যত্নের পণ্য।',
          verified: true,
          accentHex: '#7e22ce',
        },
      ])
      .onConflictDoNothing()
      .returning();

    mainVendorId = insertedVendors[0]?.id ?? null;
    healthVendorId = insertedVendors[1]?.id ?? null;
    agroVendorId = insertedVendors[2]?.id ?? null;
  } else {
    const existing = await db.select().from(vendors);
    mainVendorId = existing[0]?.id ?? null;
    healthVendorId = existing[1]?.id ?? mainVendorId;
    agroVendorId = existing[2]?.id ?? mainVendorId;
  }

  // Products
  const [{ value: prodCount }] = await db.select({ value: count() }).from(products);
  if (prodCount === 0) {
    await db
      .insert(products)
      .values([
        {
          vendorId: mainVendorId,
          ownerUid: 'seed_prachin',
          slug: 'di-care-plus',
          name: 'ডাই কেয়ার +',
          category: 'ফুড সাপ্লিমেন্ট',
          price: 576,
          oldPrice: 960,
          discountPercent: 40,
          shortDesc: 'সম্পূর্ণ প্রাকৃতিক ও নিরপদ ফুড সাপ্লিমেন্ট।',
          details:
            'প্রাচীন কেয়ার লিমিটেডের জনপ্রিয় প্রাকৃতিক ফর্মুলা। নিয়মিত ব্যবহারে সুস্থ জীবনযাপনে সহায়ক। অর্ডারের সাথে ২টি উপহার সম্পূর্ণ ফ্রি।',
          giftNote: '২টি উপহার সম্পূর্ণ ফ্রি',
          badgeText: '৪০% ছাড়',
          accentTone: 'emerald',
          whatsappNumber: '8801758401861',
          stock: 120,
          active: true,
        },
        {
          vendorId: mainVendorId,
          ownerUid: 'seed_prachin',
          slug: 'prachin-kalojira-mix',
          name: 'প্রাচীন কালোজিরা মিক্স',
          category: 'অর্গানিক ফুড',
          price: 750,
          oldPrice: 1250,
          discountPercent: 40,
          shortDesc: 'খাঁটি কালোজিরা, মধু ও ভেষজ উপাদানে তৈরি।',
          details:
            'প্রাকৃতিক উপাদানে তৈরি বিশেষ কালোজিরা মিক্স। কোনো কৃত্রিম প্রিজারভেটিভ নেই। ক্যাশ অন ডেলিভারিতে সারাদেশে ডেলিভারি।',
          giftNote: 'ফ্রি ডেলিভারি গাইড',
          badgeText: '৪০% ছাড়',
          accentTone: 'amber',
          whatsappNumber: '8801758401861',
          stock: 85,
          active: true,
        },
        {
          vendorId: mainVendorId,
          ownerUid: 'seed_prachin',
          slug: 'prachin-entrepreneur-kit',
          name: 'প্রাচীন ৩৬০ উদ্যোক্তা কিট',
          category: 'বিজনেস প্যাক',
          price: 1530,
          oldPrice: 1800,
          discountPercent: 15,
          shortDesc: 'নতুন ডিলার ও উদ্যোক্তাদের জন্য সম্পূর্ণ স্টার্টার প্যাকেজ।',
          details:
            'পণ্য স্যাম্পল, ক্যাটালগ, মার্কেটিং গাইডলাইন ও অনলাইন ল্যান্ডিং পেজ সেটআপ সহায়তাসহ পূর্ণাঙ্গ উদ্যোক্তা প্যাকেজ।',
          giftNote: 'ফর্মুলা প্রশিক্ষণ গাইড',
          badgeText: '১৫% ছাড়',
          accentTone: 'crimson',
          whatsappNumber: '8801719397864',
          stock: 40,
          active: true,
        },
        {
          vendorId: healthVendorId,
          ownerUid: 'seed_pharmacy',
          slug: 'paracetamol-500',
          name: 'Paracetamol 500mg',
          category: 'ওষুধ',
          price: 50,
          oldPrice: 60,
          discountPercent: 17,
          shortDesc: 'জ্বর ও সাধারণ ব্যথানাশক প্রয়োজনীয় ওষুধ (প্যাক)।',
          details: 'সেবা ডিজিটাল ফার্মেসি থেকে অনুমোদিত ওষুধ। ব্যবহারের আগে চিকিৎসকের পরামর্শ নিন।',
          giftNote: '',
          badgeText: 'জনপ্রিয়',
          accentTone: 'slate',
          whatsappNumber: '8801719397864',
          stock: 300,
          active: true,
        },
        {
          vendorId: agroVendorId,
          ownerUid: 'seed_agro',
          slug: 'sundarban-raw-honey',
          name: 'সুন্দরবনের খাঁটি মধু (৫০০ গ্রাম)',
          category: 'অর্গানিক ফুড',
          price: 680,
          oldPrice: 800,
          discountPercent: 15,
          shortDesc: 'প্রাকৃতিক ও ল্যাব পরীক্ষিত খাঁটি বনমধু।',
          details: 'সরাসরি সংগ্রহীত ও কাঁচের জারে সিল করা বিশুদ্ধ সুন্দরবনের মধু।',
          giftNote: 'কাঁচের জার প্যাকিং',
          badgeText: '১৫% ছাড়',
          accentTone: 'amber',
          whatsappNumber: '8801719397864',
          stock: 60,
          active: true,
        },
        {
          vendorId: mainVendorId,
          ownerUid: 'seed_prachin',
          slug: 'herbal-joint-oil',
          name: 'প্রাচীন হার্বাল মেসেজ অয়েল',
          category: 'ইউনানী ও আয়ুর্বেদিক',
          price: 420,
          oldPrice: 550,
          discountPercent: 24,
          shortDesc: 'ভেষজ তেলের বিশেষ মিশ্রণ, দৈনন্দিন ব্যবহারের জন্য।',
          details: 'ইউনানী ও আয়ুর্বেদিক পদ্ধতিতে প্রস্তুতকৃত প্রাকৃতিক হার্বাল তেল।',
          giftNote: '',
          badgeText: '২৪% ছাড়',
          accentTone: 'emerald',
          whatsappNumber: '8801758401861',
          stock: 95,
          active: true,
        },
      ])
      .onConflictDoNothing();
  }

  // Always ensure all 100 food supplements are seeded idempotently
  await seedAllSupplements(mainVendorId);

  // AI Agent config
  const [{ value: aiCount }] = await db.select({ value: count() }).from(aiAgentConfig);
  if (aiCount === 0) {
    await db
      .insert(aiAgentConfig)
      .values({
        configKey: 'global',
        priceList:
          'ডাই কেয়ার +: ৫৭৬ টাকা (আগের দাম ৯৬০ টাকা, ৪০% ছাড়, ২টি উপহার ফ্রি)\nপ্রাচীন কালোজিরা মিক্স: ৭৫০ টাকা (আগের দাম ১২৫০ টাকা, ৪০% ছাড়)\nপ্রাচীন ৩৬০ উদ্যোক্তা কিট: ১৫৩০ টাকা (আগের দাম ১৮০০ টাকা)\nParacetamol 500mg: ৫০ টাকা\nসুন্দরবনের খাঁটি মধু (৫০০ গ্রাম): ৬৮০ টাকা\nপ্রাচীন হার্বাল মেসেজ অয়েল: ৪২০ টাকা',
        ingredients:
          'ডাই কেয়ার + ও প্রাচীন কালোজিরা মিক্স সম্পূর্ণ প্রাকৃতিক ও ভেষজ উপাদানে তৈরি অর্গানিক ফুড সাপ্লিমেন্ট। কৃত্রিম কেমিক্যাল মুক্ত।',
        colorsSizes: 'ফুড সাপ্লিমেন্ট: স্ট্যান্ডার্ড ফ্যামিলি প্যাক ও রেগুলার জার। মধু: ৫০০ গ্রাম।',
        doctorsInfo:
          'ইউনানী, আয়ুর্বেদিক, হোমিও ও এলোপ্যাথি চিকিৎসকের সিরিয়াল নিতে স্বাস্থ্যসেবা বিভাগে যোগাযোগ করুন অথবা হটলাইনে কল করুন: 01719397864।',
        mediaLinks: 'হটলাইন: 01719397864\nহোয়াটসঅ্যাপ সাপোর্ট: 01758401861',
        updatedByUid: 'system',
      })
      .onConflictDoNothing();
  }

  // Chat Threads
  const [{ value: threadCount }] = await db.select({ value: count() }).from(chatThreads);
  if (threadCount === 0) {
    const insertedThreads = await db
      .insert(chatThreads)
      .values([
        {
          slug: 'prachin-support',
          title: 'প্রাচীন ৩৬০ সাপোর্ট',
          threadType: 'support',
          subtitle: 'অফিসিয়াল হেল্পডেস্ক · ২৪/৭ চ্যাট',
          avatarText: '৩৬০',
          avatarColor: '#8e1b31',
          createdByUid: 'seed_prachin',
          isPinned: true,
          lastMessageText: 'আসসালামু আলাইকুম! প্রাচীন ৩৬০ চ্যাটে আপনাকে স্বাগতম। কীভাবে সাহায্য করতে পারি?',
        },
        {
          slug: 'entrepreneur-community',
          title: 'উদ্যোক্তা ও ভেন্ডর গ্রুপ',
          threadType: 'group',
          subtitle: '১২৪ জন সদস্য · মাল্টিভেন্ডর নেটওয়ার্ক',
          avatarText: 'উদ্য',
          avatarColor: '#0f766e',
          createdByUid: 'seed_prachin',
          isPinned: true,
          lastMessageText: 'আজকের ডিলার ও কুরিয়ার আপডেট এখানে শেয়ার করুন।',
        },
        {
          slug: 'prachin-care-vendor',
          title: 'মেসার্স প্রাচীন কেয়ার লিমিটেড',
          threadType: 'vendor',
          subtitle: 'অফিসিয়াল ভেন্ডর শপ · অর্গানিক পণ্য',
          avatarText: 'প্রা',
          avatarColor: '#1d4ed8',
          createdByUid: 'seed_prachin',
          isPinned: false,
          lastMessageText: 'ডাই কেয়ার + অর্ডারে ২টি উপহার সম্পূর্ণ ফ্রি চলছে!',
        },
        {
          slug: 'health-desk',
          title: 'স্বাস্থ্য ও ডাক্তার সিরিয়াল',
          threadType: 'channel',
          subtitle: 'ইউনানী · আয়ুর্বেদিক · হোমিও · এলোপ্যাথি',
          avatarText: 'স্বা',
          avatarColor: '#be123c',
          createdByUid: 'seed_pharmacy',
          isPinned: false,
          lastMessageText: 'যেকোনো ডাক্তার সিরিয়াল বা ল্যাব টেস্টের জন্য মেসেজ করুন।',
        },
        {
          slug: 'courier-channel',
          title: 'কুরিয়ার ও ডেলিভারি হাব',
          threadType: 'channel',
          subtitle: 'Pathao · Steadfast · RedX আপডেট',
          avatarText: 'কু',
          avatarColor: '#b45309',
          createdByUid: 'seed_prachin',
          isPinned: false,
          lastMessageText: 'সকল কনফার্মড অর্ডার ২৪-৭২ ঘণ্টার মধ্যে ডেলিভারি করা হয়।',
        },
      ])
      .onConflictDoNothing()
      .returning();

    if (insertedThreads.length > 0) {
      await db
        .insert(chatMessages)
        .values([
          {
            threadId: insertedThreads[0].id,
            clientMsgId: 'seed-msg-1',
            senderUid: 'seed_prachin',
            senderName: 'প্রাচীন ৩৬০ সাপোর্ট',
            msgType: 'text',
            body: 'আসসালামু আলাইকুম! প্রাচীন ৩৬০ চ্যাটে আপনাকে স্বাগতম। কীভাবে সাহায্য করতে পারি?',
            status: 'read',
          },
          {
            threadId: insertedThreads[0].id,
            clientMsgId: 'seed-msg-2',
            senderUid: 'seed_prachin',
            senderName: 'প্রাচীন ৩৬০ সাপোর্ট',
            msgType: 'product',
            body: 'ডাই কেয়ার + এখন ৪০% ছাড়ে মাত্র ৳৫৭৬',
            metaJson: { name: 'ডাই কেয়ার +', price: 576, oldPrice: 960, slug: 'di-care-plus' },
            status: 'read',
          },
          {
            threadId: insertedThreads[1].id,
            clientMsgId: 'seed-msg-3',
            senderUid: 'seed_prachin',
            senderName: 'টিম অ্যাডমিন',
            msgType: 'text',
            body: 'সবাইকে স্বাগতম! আজকের ডিলার, স্টক ও কুরিয়ার আপডেট এখানে শেয়ার করুন।',
            status: 'read',
          },
          {
            threadId: insertedThreads[2].id,
            clientMsgId: 'seed-msg-4',
            senderUid: 'seed_prachin',
            senderName: 'প্রাচীন কেয়ার স্টোর',
            msgType: 'text',
            body: 'ডাই কেয়ার + ও কালোজিরা মিক্সে ৪০% ছাড় চলছে। সরাসরি এখান থেকে অর্ডার বা পেমেন্ট রিকোয়েস্ট পাঠাতে পারবেন।',
            status: 'read',
          },
          {
            threadId: insertedThreads[3].id,
            clientMsgId: 'seed-msg-5',
            senderUid: 'seed_pharmacy',
            senderName: 'স্বাস্থ্য ডেস্ক',
            msgType: 'text',
            body: 'যেকোনো ডাক্তার সিরিয়াল, ইউনানী/আয়ুর্বেদিক পরামর্শ বা ল্যাব টেস্টের তথ্য জানতে লিখুন।',
            status: 'read',
          },
        ])
        .onConflictDoNothing();
    }
  }

  // Chat Statuses
  const [{ value: statusCount }] = await db.select({ value: count() }).from(chatStatuses);
  if (statusCount === 0) {
    await db.insert(chatStatuses).values([
      {
        authorUid: 'seed_prachin',
        authorName: 'প্রাচীন ৩৬০ অফিসিয়াল',
        content: 'ডাই কেয়ার + অর্ডারে ২টি উপহার সম্পূর্ণ ফ্রি! ৪০% ছাড় সীমিত সময়ের জন্য।',
        bgTone: '#8e1b31',
        viewCount: 48,
      },
      {
        authorUid: 'seed_agro',
        authorName: 'বাংলা অর্গানিক বাজার',
        content: 'নতুন সুন্দরবনের খাঁটি মধু স্টকে এসেছে। পাইকারি ও খুচরা অর্ডার চলছে।',
        bgTone: '#0f766e',
        viewCount: 31,
      },
      {
        authorUid: 'seed_pharmacy',
        authorName: 'সেবা ডিজিটাল ফার্মেসি',
        content: 'রাত ১০টা পর্যন্ত জরুরি ওষুধ ও হোম ল্যাব টেস্ট বুকিং চালু আছে।',
        bgTone: '#1d4ed8',
        viewCount: 22,
      },
    ]);
  }

  // Sample call logs
  const [{ value: callCount }] = await db.select({ value: count() }).from(callLogs);
  if (callCount === 0) {
    await db.insert(callLogs).values([
      {
        callerUid: 'seed_prachin',
        callerName: 'আপনি',
        calleeName: 'প্রাচীন ৩৬০ সাপোর্ট',
        callType: 'audio',
        direction: 'outgoing',
        durationSeconds: 185,
        status: 'Completed',
      },
      {
        callerUid: 'seed_pharmacy',
        callerName: 'স্বাস্থ্য ডেস্ক',
        calleeName: 'আপনি',
        callType: 'video',
        direction: 'incoming',
        durationSeconds: 240,
        status: 'Completed',
      },
    ]);
  }
}

export function ensureSeedData(): Promise<void> {
  if (!seedPromise) {
    seedPromise = runSeed().catch((err) => {
      console.error('Seed data initialization failed:', err);
      seedPromise = null;
      throw new Error('ডেটাবেস প্রস্তুত করতে সমস্যা হয়েছে। অনুগ্রহ করে আবার চেষ্টা করুন।', {
        cause: err,
      });
    });
  }
  return seedPromise;
}
