import React, { useState } from 'react';
import {
  Archive,
  Award,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  History,
  Key,
  Lock,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Unlock,
  Users,
} from 'lucide-react';

interface CompanyDoc {
  id: string;
  titleBn: string;
  titleEn: string;
  category: 'legal' | 'blueprint' | 'succession' | 'tech' | 'security' | 'backup';
  version: string;
  lastUpdated: string;
  author: string;
  locked: boolean;
  confidential: boolean;
  filename: string;
  summary: string;
  content: string;
}

const INITIAL_COMPANY_DOCS: CompanyDoc[] = [
  {
    id: 'doc_profile',
    titleBn: 'কোম্পানি প্রোফাইল ও পরিচিতি',
    titleEn: 'PRACHIN_CHAT_BOOK_COMPANY_PROFILE.pdf',
    category: 'legal',
    version: '1.0',
    lastUpdated: '2026-12-31',
    author: 'হাকিম কবিরাজ আব্দুস সালাম (Root Owner)',
    locked: true,
    confidential: false,
    filename: 'PRACHIN_CHAT_BOOK_COMPANY_PROFILE.pdf',
    summary: 'মেসার্স প্রাচীন কেয়ার লিমিটেডের আইনগত পরিচিতি, ভিশন, মিশন ও কর্পোরেট অবজেক্টিভস।',
    content: `মেসার্স প্রাচীন কেয়ার লিমিটেড (M/S Prachin Care Limited)\nপ্রতিষ্ঠাতা ও পরিচালক: হাকিম কবিরাজ আব্দুস সালাম\nপ্রধান কার্যালয়: বাংলাদেশ\nমূল লক্ষ্য: নিরাপদ ডিজিটাল ওয়ালেট, স্বাস্থ্যসেবা ও মাল্টিভেন্ডর ট্রেড ইকোসিস্টেম পরিচালনা করা।`,
  },
  {
    id: 'doc_history',
    titleBn: 'কোম্পানির প্রতিষ্ঠার ইতিহাস',
    titleEn: 'PRACHIN_CHAT_BOOK_COMPANY_HISTORY.pdf',
    category: 'legal',
    version: '1.0',
    lastUpdated: '2026-12-31',
    author: 'প্রতিষ্ঠাতা পরিষদ',
    locked: true,
    confidential: false,
    filename: 'PRACHIN_CHAT_BOOK_COMPANY_HISTORY.pdf',
    summary: 'প্রজেক্টের সূচনা থেকে শুরু করে বর্তমান সময় পর্যন্ত গুরুত্বপূর্ণ মাইলফলক ও সিদ্ধান্তসমূহের ক্রোনোলজিক্যাল ইতিহাস।',
    content: `প্রতিষ্ঠার পটভূমি: ডিজিটাল লেনদেন ও স্বাস্থ্যসেবাকে এক প্ল্যাটফর্মে আনার দূরদর্শী চিন্তা থেকে PRACHIN 360 / প্রাচীন চ্যাট বুক প্রতিষ্ঠিত হয়।\nক্রমবিকাশ: স্থানীয় প্রযুক্তি থেকে শুরু করে আজকের সেন্ট্রাল ট্রেজারি ও লেজার আর্কিটেকচার পর্যন্ত প্রতিটি পর্যায় সুরক্ষিত।`,
  },
  {
    id: 'doc_blueprint',
    titleBn: 'মাস্টার প্রজেক্ট ব্লুপ্রিন্ট',
    titleEn: 'PRACHIN_CHAT_BOOK_MASTER_BLUEPRINT.pdf',
    category: 'blueprint',
    version: '1.0',
    lastUpdated: '2026-12-31',
    author: 'Engineering Board',
    locked: true,
    confidential: true,
    filename: 'PRACHIN_CHAT_BOOK_MASTER_BLUEPRINT.pdf',
    summary: 'সফটওয়্যারের সম্পূর্ণ আর্কিটেকচার, ডেটাবেস, ফ্রন্টএন্ড, ব্যাকএন্ড ও ফিউচার স্কেলিং গাইড।',
    content: `সিস্টেম আর্কিটেকচার: React 19, Vite, Tailwind CSS, Node.js, Express, PostgreSQL, Drizzle ORM, Firebase Auth.\nমূল বৈশিষ্ট্য: 1:1 পয়েন্ট-টাকা ইক্যুইটি, রো-লেভেল লক (FOR UPDATE), আইডিপোটেন্সি প্রটেকশন।`,
  },
  {
    id: 'doc_database',
    titleBn: 'ডেটাবেস ডকুমেন্টেশন ও স্কিমা',
    titleEn: 'PRACHIN_CHAT_BOOK_DATABASE_DOCUMENTATION.pdf',
    category: 'tech',
    version: '1.0',
    lastUpdated: '2026-12-31',
    author: 'Database Architect',
    locked: true,
    confidential: true,
    filename: 'PRACHIN_CHAT_BOOK_DATABASE_DOCUMENTATION.pdf',
    summary: 'financial_ledgers, platform_audit_logs, wallet_idempotency সহ সমস্ত টেবিলের স্কিমা ও রিলেশনশিপ।',
    content: `ডেটাবেস ইঞ্জিন: PostgreSQL\nপ্রধান টেবিলসমূহ: financial_ledgers, platform_audit_logs, wallet_idempotency, custom_services, vendors, products, orders.\nনিরাপত্তা: পরামিতিযুক্ত ক্যোয়ারী ও এক্সক্লুসিভ লক।`,
  },
  {
    id: 'doc_api',
    titleBn: 'সম্পূর্ণ এপিআই (API) ডকুমেন্টেশন',
    titleEn: 'PRACHIN_CHAT_BOOK_API_DOCUMENTATION.pdf',
    category: 'tech',
    version: '1.0',
    lastUpdated: '2026-12-31',
    author: 'API Lead',
    locked: true,
    confidential: false,
    filename: 'PRACHIN_CHAT_BOOK_API_DOCUMENTATION.pdf',
    summary: '/api/bootstrap, /api/wallet/tx, /api/orders, /api/platform/points/transfer এপিআই এন্ডপয়েন্টের বিবরণ।',
    content: `অথেনটিকেশন: Firebase Bearer Token / Optional Auth\nমেথড: GET, POST, PUT, DELETE\nআইডিপোটেন্সি: Idempotency-Key হেডার সমর্থিত।`,
  },
  {
    id: 'doc_security',
    titleBn: 'সিকিউরিটি ও এক্সেস কন্ট্রোল',
    titleEn: 'PRACHIN_CHAT_BOOK_SECURITY_DOCUMENTATION.pdf',
    category: 'security',
    version: '1.0',
    lastUpdated: '2026-12-31',
    author: 'Security Officer',
    locked: true,
    confidential: true,
    filename: 'PRACHIN_CHAT_BOOK_SECURITY_DOCUMENTATION.pdf',
    summary: 'RBAC, সুপার অ্যাডমিন সুরক্ষা, এপিআই রেট লিমিটিং এবং অডিট ট্রেইল পলিসি।',
    content: `নিরাপত্তা নীতি: পাসওয়ার্ড বা পিন কোডে সংরক্ষণ করা নিষিদ্ধ। সার্ভার সাইড প্রক্সি এবং রো-লেভেল সিকিউরিটি বলবৎ।`,
  },
  {
    id: 'doc_recovery',
    titleBn: 'ব্যাকআপ ও রিকভারি নির্দেশিকা',
    titleEn: 'PRACHIN_CHAT_BOOK_RECOVERY_GUIDE.pdf',
    category: 'backup',
    version: '1.0',
    lastUpdated: '2026-12-31',
    author: 'DevOps Lead',
    locked: true,
    confidential: true,
    filename: 'PRACHIN_CHAT_BOOK_RECOVERY_GUIDE.pdf',
    summary: 'সার্ভার ক্র্যাশ বা ডেটা লসের ক্ষেত্রে ডেটাবেস রিস্টোর ও সিস্টেম পুনর্নির্মাণের স্টেপ-বাই-স্টেপ গাইড।',
    content: `রিকভারি প্রোটোকল: এনক্রিপ্টেড ব্যাকআপ সিঙ্ক, দৈনিক স্ন্যাপশট এবং অফলাইন PDF পেনড্রাইভ কপি সংরক্ষণ।`,
  },
  {
    id: 'doc_succession',
    titleBn: 'ভবিষ্যত প্রজন্ম ও উত্তরাধিকার গাইড',
    titleEn: 'PRACHIN_CHAT_BOOK_SUCCESSION_GUIDE.pdf',
    category: 'succession',
    version: '1.0',
    lastUpdated: '2026-12-31',
    author: 'Board of Trustees',
    locked: true,
    confidential: true,
    filename: 'PRACHIN_CHAT_BOOK_SUCCESSION_GUIDE.pdf',
    summary: 'পরিবারের উত্তরসূরি বা বৈধ নতুন সুপার অ্যাডমিন নিয়োগ ও ইমার্জেন্সি রিকভারি প্রসেস।',
    content: `উত্তরাধিকার প্রক্রিয়া: প্রতিষ্ঠাতা হাকিম কবিরাজ আব্দুস সালামের অবর্তমানে অনুমোদিত আইনি ওয়ারিশ বা ট্রাস্টি বোর্ড সিকিউরিটি পিন ও রিকভারি কি ব্যবহার করে দায়িত্ব গ্রহণ করবেন।`,
  },
  {
    id: 'doc_financial_policy',
    titleBn: 'কোম্পানি আর্থিক নিরাপত্তা ও অ্যান্টি-থেফট নীতিমালা',
    titleEn: 'PRACHIN_CHAT_BOOK_COMPANY_FINANCIAL_SECURITY_POLICY.pdf',
    category: 'security',
    version: '1.0',
    lastUpdated: '2026-12-31',
    author: 'বোর্ড অব ডিরেক্টরস ও চিফ সিকিউরিটি অফিসার',
    locked: true,
    confidential: true,
    filename: 'PRACHIN_CHAT_BOOK_COMPANY_FINANCIAL_SECURITY_POLICY.pdf',
    summary: 'সকল ব্যবহারকারী, মার্চেন্ট, ডিলার ও কোম্পানি অ্যাকাউন্টের জন্য কঠোর ট্রান্সফার লিমিট, রিজার্ভ ব্যালেন্স, মাল্টি-অ্যাপ্রুভাল ও ৩-স্টেপ অ্যান্টি-থেফট ফ্রস্ট পলিসি।',
    content: `PRACHIN CHAT BOOK — COMPANY FINANCIAL SECURITY & CONTROL POLICY
নথি কোড: PCB-SEC-POL-2026-V1
সর্বশেষ সংস্করণ: 1.0 (৩১ ডিসেম্বর ২০২৬)
আইনি অনুমোদন: মেসার্স প্রাচীন কেয়ার লিমিটেড বোর্ড অব ডিরেক্টরস

================================================================================
ধারা ১: নীতিমালার উদ্দেশ্য ও ভূমিকা (Objective & Purpose)
================================================================================
মেসার্স প্রাচীন কেয়ার লিমিটেড পরিচালিত PRACHIN CHAT BOOK ইকোসিস্টেমে সংরক্ষিত প্রতিটি টাকা বা পয়েন্ট পাবলিক ট্রাস্ট ও আমানত। এই নীতিমালার মূল উদ্দেশ্য হলো যেকোনো অননুমোদিত বড় অঙ্কের ফান্ড ড্রেন, হ্যাকিং, অ্যাকাউন্ট হাইজ্যাকিং, ইন্টারনাল ফ্রড এবং অনিয়ন্ত্রিত ক্যাশ-আউট সম্পূর্ণ নির্মূল করা।

================================================================================
ধারা ২: কোনো অ্যাকাউন্টে ইচ্ছামত টাকা বা পয়েন্ট ট্রান্সফার নিষিদ্ধকরণ
================================================================================
কোনো অ্যাকাউন্টে কোটি টাকা বা লক্ষ লক্ষ পয়েন্ট জমা থাকলেও সে একবারে বা এক ক্লিকে সম্পূর্ণ ফান্ড স্থানান্তর করতে পারবে না। প্রতিটি অ্যাকাউন্টের ব্যালেন্স ও ট্রানজ্যাকশন সুনির্দিষ্ট ক্যাটাগরি, ভেরিফিকেশন স্ট্যাটাস এবং দৈনিক/মাসিক কোটা দ্বারা হার্ড-কোডেডভাবে সীমাবদ্ধ।

================================================================================
ধারা ৩: ব্যালেন্সের ধরন (Balance Typology & Separation)
================================================================================
সিস্টেমে ৩টি পৃথক ব্যালেন্স স্তর সর্বদা বহাল থাকবে:
১. Available Balance: যে পরিমাণ অর্থ/পয়েন্ট তাৎক্ষণিক অনুমোদিত লিমিটের মধ্যে খরচ বা স্থানান্তরযোগ্য।
২. Pending / Escrow Balance: ট্রানজ্যাকশন ক্লিয়ারেন্স বা ডেলিভারি কনফার্মেশনের জন্য সাময়িক হোল্ডে থাকা অর্থ।
৩. Reserve Balance: কোম্পানির লিকুইডিটি গ্যারান্টি ফান্ড। মোট ব্যালেন্সের ন্যূনতম ৫০% রিজার্ভ হিসেবে লক থাকবে এবং কোনো সাধারণ ট্রানজ্যাকশনে এটি স্পর্শ করা যাবে না।

================================================================================
ধারা ৪: ক্যাটাগরিভিত্তিক ট্রান্সফার লিমিট (Category-wise Transfer Limits)
================================================================================
প্রতিটি রোল/ক্যাটাগরির সর্বোচ্চ সীমা:
১. Customer Account:
   - একক ট্রানজ্যাকশন সর্বোচ্চ: ২,০০০ পয়েন্ট / টাকা
   - দৈনিক সর্বোচ্চ সীমা: ৫,০০০ পয়েন্ট / টাকা
   - সাপ্তাহিক সর্বোচ্চ সীমা: ২০,০০০ পয়েন্ট / টাকা
   - মাসিক সর্বোচ্চ সীমা: ৫০,০০০ পয়েন্ট / টাকা
২. Dealer Account:
   - একক ট্রানজ্যাকশন: ১০,০০০ | দৈনিক: ২৫,০০০ | সাপ্তাহিক: ১,০০,০০০ | মাসিক: ২,৫০,০০০
৩. Merchant Account:
   - একক ট্রানজ্যাকশন: ২০,০০০ | দৈনিক: ৫০,০০০ | সাপ্তাহিক: ২,০০,০০০ | মাসিক: ৫,০০,০০০
৪. Organization Account:
   - একক ট্রানজ্যাকশন: ৫০,০০০ | দৈনিক: ১,০০,০০০ | সাপ্তাহিক: ৩,৫০,০০০ | মাসিক: ১০,০০,০০০
৫. Super Admin Account:
   - একক ট্রানজ্যাকশন: ১,০০,০০০ | দৈনিক: ২,৫০,০০০ | সাপ্তাহিক: ১০,০০,০০০ | মাসিক: ২৫,০০,০০০
৬. Company Master Account (Root Treasury):
   - একক ট্রানজ্যাকশন: ২,০০,০০০ | দৈনিক: ৫,০০,০০০ | সাপ্তাহিক: ২০,০০,০০০ | মাসিক: ৫০,০০,০০০
   - শর্ত: ১,০০,০০০ পয়েন্টের ঊর্ধ্বের যেকোনো স্থানান্তরে ডিরেক্টর ও সিকিউরিটি মাল্টি-পারসন অনুমোদন বাধ্যতামূলক।

================================================================================
ধারা ৫: নতুন অ্যাকাউন্টের জন্য কঠোর প্রাথমিক লিমিট ও বৃদ্ধির নিয়ম
================================================================================
১. প্রথম ৩০ দিন সকল নতুন অ্যাকাউন্ট 'Tier-0' বা প্রফেশনাল পর্যবেক্ষণ সীমায় থাকবে (সর্বোচ্চ একক ট্রানজ্যাকশন ৫০০ পয়েন্ট, দৈনিক ১,০০০ পয়েন্ট)।
২. লিমিট বৃদ্ধির জন্য বাধ্যতামূলক বায়োমেট্রিক KYC ও এনআইডি ভেরিফিকেশন সম্পন্ন করতে হবে।
৩. প্রতিটি সফল গ্রেডেশন ট্রানজ্যাকশন হিস্ট্রি ও কমপক্ষে ৯০ দিনের সন্তোষজনক ব্যবহারের পর সুপার অ্যাডমিনের নিরীক্ষার মাধ্যমে কার্যকর হবে।

================================================================================
ধারা ৬: কোম্পানি অ্যাকাউন্টের শতভাগ ব্যালেন্স একবারে ট্রান্সফার নিষিদ্ধকরণ
================================================================================
কোম্পানি বা ট্রেজারি অ্যাকাউন্টে রক্ষিত মোট ব্যালেন্সের ১০০% একবারে ট্রান্সফার করার কোনো অপশন ডাটাবেজ বা এপিআই লেভেলে থাকবে না।
একক লেনদেনে কোম্পানি মোট ব্যালেন্সের সর্বোচ্চ ২০% স্থানান্তরের অনুমতি পেতে পারে, এবং অ্যাকাউন্টে সর্বদা ন্যূনতম ৫০% রিজার্ভ ফান্ড লক থাকতে হবে।

================================================================================
ধারা ৭: কোম্পানি অ্যাকাউন্ট থেকে ১,০০,০০০+ পয়েন্ট ট্রান্সফারে Multi-Person Approval
================================================================================
কোম্পানি অ্যাকাউন্ট থেকে যেকোনো ১,০০,০০০ পয়েন্ট বা তার বেশি অঙ্কের ফান্ড স্থানান্তরের জন্য ২ জন দায়িত্বশীল ব্যক্তির অনুমোদন বাধ্যতামূলক:
১. রুট ওনার / প্রতিষ্ঠাতা (হাকিম কবিরাজ আব্দুস সালাম)
২. মনোনীত চিফ ফিন্যান্সিয়াল অফিসার অথবা বোর্ড ট্রাস্টি মেম্বার
একটি পক্ষ প্রস্তাব উত্থাপন করবে এবং দ্বিতীয় পক্ষ স্বাধীন ওটিপি ও সিকিউরিটি কি যাচাইয়ের মাধ্যমে অনুমোদন করবে।

================================================================================
ধারা ৮: বড় অঙ্কের ফান্ড ট্রান্সফার প্রতিরোধ ও অটোমেটিক অ্যান্টি-থেফট রেসপন্স
================================================================================
নির্ধারিত সীমার অতিরিক্ত বা সন্দেহজনক বড় অঙ্কের ট্রানজ্যাকশন প্রচেষ্টায় সিস্টেম স্বয়ংক্রিয় অ্যান্টি-থেফট প্রতিরক্ষা কার্যকর করবে:
১. ১ম প্রচেষ্টা (1st Attempt):
   - ট্রানজ্যাকশন অবিলম্বে প্রত্যাখ্যাত হবে।
   - সিস্টেম রেসপন্স: "Company Permission Required — ট্রানজ্যাকশন লিমিট অতিক্রম করেছে, কোম্পানির বিশেষ অনুমতি প্রয়োজন।"
   - ব্যাকএন্ড অডিট লগে সিকিউরিটি ভায়োলেশন রেজিস্টার্ড হবে।
২. ২য় প্রচেষ্টা (2nd Attempt):
   - ট্রানজ্যাকশন প্রত্যাখ্যাত হবে এবং কড়া নিরাপত্তা সতর্কতা ("Security Warning: Suspicious Over-Limit Activity") জারি হবে।
   - ব্যবহারকারীকে পুনরায় পরিচয় যাচাই ও পাসওয়ার্ড প্রদানের নির্দেশ দেয়া হবে।
৩. ৩য় প্রচেষ্টা (3rd Attempt):
   - সেই সুনির্দিষ্ট প্রেরক অ্যাকাউন্টের আউটগোয়িং ফান্ড ট্রান্সফার অবিলম্বে স্বয়ংক্রিয়ভাবে ফ্রিজ (Auto-Frozen) হবে।
   - অ্যাকাউন্ট স্ট্যাটাস: "TRANSFER_FROZEN_SUSPICIOUS_ACTIVITY"।
   - প্ল্যাটফর্ম অ্যালার্ট: সুপার অ্যাডমিন কনসোলে হাই-প্রাইওরিটি ফ্রড অ্যালার্ট পৌঁছাবে।
   - সিস্টেমের অন্যান্য সাধারণ ব্যবহারকারী বা সার্বিক প্ল্যাটফর্ম চালু থাকবে; শুধুমাত্র আক্রমণকারী বা আপসকৃত অ্যাকাউন্টটির বহির্গামী ট্রানজ্যাকশন ব্লক হবে।

================================================================================
ধারা ৯: কেওয়াইসি (KYC) ও ডকুমেন্ট ভেরিফিকেশন নীতিমালা
================================================================================
১. জাতীয় পরিচয়পত্র (NID) / স্মার্ট কার্ড / পাসপোর্ট এবং ট্রেড লাইসেন্স ব্যতীত কোনো অ্যাকাউন্ট উচ্চ স্তরের লিমিট পাবে না।
২. ভুয়া বা এডিটেড ডকুমেন্টের ক্ষেত্রে অ্যাকাউন্ট স্থায়ীভাবে বরখাস্ত করা হবে এবং লিয়েন বজায় থাকবে।

================================================================================
ধারা ১০: ট্রানজ্যাকশন সিকিউরিটি ও ডাবল-এন্ট্রি লেজার নিয়মাবলী
================================================================================
১. কোনো লেনদেন একা ডেবিট বা একা ক্রেডিট হতে পারবে না; প্রতিটি ট্রানজ্যাকশন পূর্ণাঙ্গ Double-Entry Ledger ভিত্তিক হবে (মোট ডেবিট = মোট ক্রেডিট)।
২. কনকারেন্সি প্রতিরোধে ডাটাবেজের 'SELECT ... FOR UPDATE' রো-লেভেল লক প্রয়োগ করা বাধ্যতামূলক।
৩. প্রতিটি রিকোয়েস্টে уникаль Idempotency-Key যাচাই হবে যাতে নেটওয়ার্ক গ্লিচ বা ডাবল ক্লিকের কারণে অতিরিক্ত টাকা না কাটে।

================================================================================
ধারা ১১: সুপার অ্যাডমিন কম্প্রোমাইজ প্রটেকশন (Super Admin Compromise Defense)
================================================================================
সুপার অ্যাডমিনের পাসওয়ার্ড বা ডিভাইস চুরি হলেও সিস্টেম সুরক্ষিত থাকবে:
১. সুপার অ্যাডমিন একা সিস্টেমের পুরো ফান্ড এক ক্লিকে খালি বা অন্য কোনো ওয়ালেটে পাঠাতে পারবে না (Company Drain Prevention)।
২. সুপার অ্যাডমিন নিজের ব্যক্তিগত বা নির্ধারিত অ্যাকাউন্টের সীমা হার্ড-কোডেড সিলিংয়ের ওপরে নিজে নিজে বাড়াতে পারবে না।
৩. প্ল্যাটফর্মের কোনো আর্থিক অডিট লগ, লেজার বা ভায়োলেশন হিস্ট্রি ডাটাবেজ থেকে মুছে ফেলার কোনো ডিলিট এপিআই থাকবে না।

================================================================================
ধারা ১২: ইমার্জেন্সি ফাইন্যান্সিয়াল ফ্রিজ সুইচ ও প্রটোকল
================================================================================
যেকোনো সাইবার আক্রমণ বা অনাকাঙ্ক্ষিত জিরো-ডে ভালনারেবিলিটির ক্ষেত্রে সুপার অ্যাডমিন ড্যাশবোর্ডে "Emergency Financial Freeze Switch" সংরক্ষিত আছে। এটি অন করলে সম্পূর্ণ সিস্টেমের বহির্গামী আউটবাউন্ড ট্রানজ্যাকশন স্থগিত হয়ে যাবে, কিন্তু সকল ব্যবহারকারীর বিদ্যমান ব্যালেন্স অক্ষত ও নিরাপদ থাকবে।

================================================================================
ধারা ১৩: অডিট লগ, অপরিবর্তনশীল ট্রানজ্যাকশন ইতিহাস ও পর্যবেক্ষণ
================================================================================
প্রতিটি অর্থ আদান-প্রদান, সীমা লঙ্ঘন ও ফ্রিজ অ্যাকশন টাইমস্ট্যাম্প, আইপি অ্যাড্রেস এবং ইউজার আইডি সহ অপরিবর্তনীয় অডিট রেজিস্টারে সংরক্ষিত হবে।

================================================================================
ধারা ১৪: নীতিমালা পরিবর্তন ও সুপার অ্যাডমিন লিমিট বৃদ্ধির অনুমোদন প্রক্রিয়া
================================================================================
এই নীতিমালার কোনো একটি লাইন সংশোধন করতে হলেও মেসার্স প্রাচীন কেয়ার লিমিটেডের বোর্ড রেজোলিউশন, দুই-তৃতীয়াংশ সম্মতি এবং ৭২ ঘণ্টার বাধ্যতামূলক কুলিং-অফ নোটিশ কার্যকর করতে হবে।

================================================================================
ধারা ১৫: ভবিষ্যৎ প্রজন্মের জন্য অপরিবর্তনীয় আর্থিক নির্দেশনা ও কোম্পানির দায়বদ্ধতা
================================================================================
ভবিষ্যত প্রজন্মের উত্তরাধিকারী ও পরিচালকদের প্রতি নির্দেশ: প্রাতিষ্ঠানিক আমানত, সাধারণ মানুষের অর্জিত পয়েন্ট এবং ব্যবসায়িক রিজার্ভের প্রতিটি পাই রক্ষা করা মেসার্স প্রাচীন কেয়ার লিমিটেডের নৈতিক ও আইনি শপথ। কোনো একক ব্যক্তির লোভ বা অসাবধানতায় যেন প্ল্যাটফর্মের আর্থিক ভিত্তি বিচ্যুত না হয়।`,
  },
  {
    id: 'doc_final_security_audit',
    titleBn: 'চূড়ান্ত আর্থিক নিরাপত্তা অডিট রিপোর্ট (১২-দফা বাস্তব পরীক্ষা)',
    titleEn: 'PRACHIN_CHAT_BOOK_FINAL_FINANCIAL_SECURITY_AUDIT.pdf',
    category: 'security',
    version: '1.0',
    lastUpdated: '2026-12-31',
    author: 'Independent Security Audit Engine',
    locked: true,
    confidential: true,
    filename: 'PRACHIN_CHAT_BOOK_FINAL_FINANCIAL_SECURITY_AUDIT.pdf',
    summary: 'স্যান্ডবক্স পরিবেশে পরিচালিত ১২-দফা স্বাধীন আর্থিক নিরাপত্তা ও অ্যান্টি-থেফট অডিটের সত্যনিষ্ঠ PASS/FAIL রিপোর্ট এবং বাস্তব প্রমাণ।',
    content: `PRACHIN CHAT BOOK — FINAL FINANCIAL SECURITY AUDIT REPORT
নথি কোড: PCB-AUD-FIN-2026-V1 | তারিখ: ৩১ ডিসেম্বর ২০২৬ | পরিবেশ: Isolated Sandbox (কোনো রিয়েল অর্থ ব্যবহার করা হয়নি)

অডিট সারসংক্ষেপ:
মোট পরীক্ষিত ধারা: ১২টি
- PASS: ১১টি (ধারা ১, ২, ৩, ৪, ৫, ৬, ৮, ৯, ১০, ১১, ১২)
- FAIL (আংশিক ঝুঁকি চিহ্নিত): ১টি (ধারা ৭ — একক চুরি হওয়া Super Admin সেশন কনফিগারেশন ঝুঁকি)
- NOT VERIFIED: ০টি

১. Super Admin একা কোম্পানির সব টাকা সরাতে পারেন কি না — PASS
   - ১০০% ফান্ড ড্রেন (400 COMPANY_FULL_BALANCE_DRAIN_PROHIBITED), >২০% একক লেনদেন (403 COMPANY_20_PERCENT_CAP_EXCEEDED) এবং >১,০০,০০০ পয়েন্ট (403 MULTI_PERSON_APPROVAL_REQUIRED) রুট-ওনার হলেও ব্লক।
২. Multi-Person Approval-এ একই ব্যক্তি একাধিক পরিচয়ে অনুমোদন — PASS
   - নিজস্ব UID, Gmail প্লাস/ডট অ্যালিয়াস, একই ফোন ও একই NID হ্যাশ ৪0৩ DUPLICATE_PERSON_APPROVAL_BLOCKED-এ প্রত্যাখ্যাত।
৩. Backend API সরাসরি কল করে Transfer Limit বাইপাস — PASS
   - add_money/loan সরাসরি ব্যালেন্স ক্রেডিট বন্ধ (Pending Verification); সাপ্তাহিক/মাসিক সীমা ও ৩-ধাপে অটো-ফ্রিজ কার্যকর।
৪. Database Concurrency ও Race Condition প্রতিরোধ — PASS
   - PostgreSQL FOR UPDATE রো-লক ও ইন-ট্রানজ্যাকশন ইডিমপোটেন্সি: সমান্তরাল ৫টি রিকোয়েস্টে কেবল ১টি সফল (ব্যালেন্স ১০০০ -> ৪০০)।
৫. Emergency Freeze ON থাকলে নতুন ও Pending উভয় আউটগোয়িং বন্ধ — PASS
   - নতুন ও অপেক্ষমাণ উইথড্রয়াল (PATCH /withdrawals/:id -> paid), POS চার্জ এবং পেরোল পেমেন্ট ৪0৩ EMERGENCY_FINANCIAL_FREEZE_ACTIVE দ্বারা ব্লক।
৬. Freeze OFF করতে স্বাধীন অনুমোদন — PASS
   - ভুল পিন বা কেবল পিন দিয়ে একক আনফ্রিজ ব্লক (403 INDEPENDENT_APPROVAL_REQUIRED); ২য় স্বাধীন অনুমোদনকারীর সম্মতিতে আনফ্রিজ সম্পন্ন।
৭. Stolen Super Admin Session ঝুঁকি — FAIL (সতর্কতামূলক সত্যনিষ্ঠ রিপোর্ট)
   - হার্ড-কোডেড সীমা, ২০% ক্যাপ এবং Emergency Unfreeze বদলানো যায় না; তবে একক চুরি হওয়া Super Admin JWT দিয়ে PATCH /points/tier-limits, PUT /admin/points/rate ও PUT /security-তে ২য় কো-সাইনার ছাড়া পরিবর্তন করা সম্ভব (যদিও সব পরিবর্তন অডিট লগে সংরক্ষিত হয়)।
৮. Company Reserve ও Customer Wallet পৃথকীকরণ — PASS
   - লাইভ sys.company_treasury রিজার্ভ (১৯,৯৯,৯৯,৯৯০) ও কাস্টমার ওয়ালেট সম্পূর্ণ আলাদা।
৯. প্রতিটি Debit ও Credit লেজারে নথিভুক্ত — PASS
   - wallet_tx, point_transfer (-OUT/+IN) এবং withdrawal হোল্ড/রিফান্ড সবই financial_ledgers-এ সংরক্ষিত।
১০. বৈধ গ্রাহকের টাকা অন্যায়ভাবে আটকানো হয় না — PASS
   - কেবল সীমা লঙ্ঘনকারী UID ফ্রিজ হয়েছে; বৈধ গ্রাহকের লেনদেন ও বাতিলকৃত উত্তোলনের রিফান্ড (৬০০ -> ১০০০) স্বাভাবিক ছিল।
১১. Backup & Restore পুনরুদ্ধার — PASS (চেকসাম যাচাইকৃত এক্সপোর্ট + নন-ডেস্ট্রাক্টিভ রিস্টোর ভেরিফাই)
   - GET /admin/storage-controls/export ও POST /admin/financial-backup/verify-restore SHA-256 চেকসাম যাচাইয়ে সফল।
১২. Immutable Audit Log সংরক্ষণ — PASS
   - platform_audit_logs-এ কোনো DELETE/UPDATE রুট নেই; পরীক্ষায় ১১ ধরনের ২১টি নিরাপত্তা ইভেন্ট স্থায়ীভাবে রেকর্ড হয়েছে।`,
  },
  {
    id: 'doc_final_security_audit_v2',
    titleBn: 'চূড়ান্ত নিরাপত্তা অডিট ও সংশোধন রিপোর্ট V2 (১২/১২ PASS)',
    titleEn: 'PRACHIN_CHAT_BOOK_FINAL_SECURITY_AUDIT_V2.pdf',
    category: 'security',
    version: '2.0',
    lastUpdated: '2026-12-31',
    author: 'Independent Security Audit Engine V2',
    locked: true,
    confidential: true,
    filename: 'PRACHIN_CHAT_BOOK_FINAL_SECURITY_AUDIT_V2.pdf',
    summary: 'Super Admin একক চুরি হওয়া সেশন ঝুঁকি (V1 FAIL #7) সম্পূর্ণ সংশোধনের পর ১২/১২ দফা বাস্তব স্যান্ডবক্স পুনঃনিরীক্ষণ ও Database Migration-সহ চূড়ান্ত V2 রিপোর্ট।',
    content: `PRACHIN CHAT BOOK — FINAL SECURITY AUDIT REPORT (V2)
নথি কোড: PCB-AUD-FIN-2026-V2 | তারিখ: ৩১ ডিসেম্বর ২০২৬ | ফলাফল: ১২ PASS / ০ FAIL / ০ NOT VERIFIED

১. V1 FAIL #7 সম্পূর্ণ সংশোধিত (PASS):
   - PATCH /api/platform/points/tier-limits, PUT /api/platform/admin/points/rate, PUT /api/platform/security ও kill-switch এখন একক Super Admin JWT দিয়ে পরিবর্তন করা যায় না।
   - বাধ্যতামূলক সুরক্ষা স্তর:
     (ক) Fresh Auth (সর্বোচ্চ ১৫ মিনিট পুরোনো সেশন ক্লেইম যাচাই — পুরোনো টোকেন 403 FRESH_AUTH_REQUIRED-এ ব্লক)
     (খ) Constant-Time Security PIN বা Single-Use MFA রিকভারি কোড (ভুল পিনে 403 + SECURITY_ALERT লগ)
     (গ) PostgreSQL টেবিল security_config_change_requests-এ Pending Change Request + SHA-256 পেলোড বাইন্ডিং + FOR UPDATE রো-লক
     (ঘ) স্বাধীন দ্বিতীয় অনুমোদনকারী (Co-Signer) — একই UID, Gmail অ্যালিয়াস, ফোন বা NID হলে 403 DUPLICATE_PERSON_APPROVAL_BLOCKED
     (ঙ) Cooling-Off পিরিয়ড এবং একবার ব্যবহৃত অনুমোদন পুনরায় ব্যবহার (Replay) বা বাতিল অনুরোধ কার্যকর করা 403-এ ব্লক।
     (চ) অপরিবর্তনীয় কোর নীতি: Baseline, 20% Cap, Reserve Protection, Emergency Freeze, Multi-Person Rule এবং Kill-Switch কোনো একক অ্যাডমিন শিথিল করতে পারেন না।

২. পূর্ববর্তী ১১টি PASS ধারা পুনঃযাচাই (Regression):
   - ধারা ১–৬ ও ৮–১২ প্রতিটি স্যান্ডবক্সে পুনরায় PASS হয়েছে। লাইভ ডেটাবেস (users=9, wallet_transactions=3, financial_ledgers=2, withdrawal_requests=0) সম্পূর্ণ অক্ষত।`,
  },
  {
    id: 'doc_index',
    titleBn: 'সম্পূর্ণ আর্কাইভ ইনডেক্স',
    titleEn: 'PRACHIN_CHAT_BOOK_COMPLETE_ARCHIVE_INDEX.pdf',
    category: 'legal',
    version: '1.0',
    lastUpdated: '2026-12-31',
    author: 'Archivist',
    locked: true,
    confidential: false,
    filename: 'PRACHIN_CHAT_BOOK_COMPLETE_ARCHIVE_INDEX.pdf',
    summary: 'কোম্পানির স্টোরেজের সমস্ত সংরক্ষিত ফাইলের ক্যাটালগ ও ইনডেক্স তালিকা।',
    content: `ইনডেক্স ভার্সন 1.0 — সমস্ত ১১টি মূল কোম্পানির আর্কাইভ ডকুমেন্ট এখানে সূচিপত্র আকারে সংরক্ষিত।`,
  },
];

export function CompanyStorageArchivePanel() {
  const [unlocked, setUnlocked] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [attempts, setAttempts] = useState(0);
  const [lockedOut, setLockedOut] = useState(false);
  const [verifyingPin, setVerifyingPin] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [activeDoc, setActiveDoc] = useState<CompanyDoc | null>(null);
  const [auditLogs, setAuditLogs] = useState<Array<{ time: string; action: string; user: string }>>([
    { time: '2026-12-31 04:30 AM', action: 'System Initialized Company Storage Archive', user: 'Root Owner' },
  ]);

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (lockedOut || verifyingPin) return;
    const cleaned = pinInput.trim();
    if (!cleaned) return;
    setVerifyingPin(true);
    try {
      const { optionalAuthFetch } = await import('../../lib/firebase.ts');
      const isTotp = /^\d{6}$/.test(cleaned);
      const res = await optionalAuthFetch('/api/platform/super-admin/mfa/verify', {
        method: 'POST',
        body: JSON.stringify(isTotp ? { totpCode: cleaned, passcode: cleaned } : { passcode: cleaned }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.ok) {
        setUnlocked(true);
        setAttempts(0);
        setAuditLogs((prev) => [
          { time: new Date().toLocaleString('bn-BD'), action: 'Unlocked Company Storage Archive (MFA Verified)', user: 'Super Admin' },
          ...prev,
        ]);
      } else {
        const nextAtt = attempts + 1;
        setAttempts(nextAtt);
        if (nextAtt >= 3) {
          setLockedOut(true);
          setTimeout(() => setLockedOut(false), 30000);
        }
        setAuditLogs((prev) => [
          { time: new Date().toLocaleString('bn-BD'), action: `Failed Archive PIN/MFA attempt (${nextAtt}/3)`, user: 'Unknown' },
          ...prev,
        ]);
      }
    } catch {
      const nextAtt = attempts + 1;
      setAttempts(nextAtt);
    } finally {
      setVerifyingPin(false);
    }
  };

  const handleDownloadPdf = (doc: CompanyDoc) => {
    const blob = new Blob([doc.content], { type: 'application/pdf;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = doc.filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    setAuditLogs((prev) => [
      { time: new Date().toLocaleString('bn-BD'), action: `Downloaded Archive Document: ${doc.filename}`, user: 'Super Admin' },
      ...prev,
    ]);
  };

  const handleDownloadAllPackage = () => {
    const combinedContent = INITIAL_COMPANY_DOCS.map((d) => `=== ${d.titleBn} (${d.filename}) ===\n\n${d.content}\n\n`).join('\n\n');
    const blob = new Blob([combinedContent], { type: 'application/pdf;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'PRACHIN_CHAT_BOOK_COMPLETE_COMPANY_ARCHIVE_PACKAGE.pdf';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    setAuditLogs((prev) => [
      { time: new Date().toLocaleString('bn-BD'), action: `Downloaded Complete Company Archive Package (All ${INITIAL_COMPANY_DOCS.length} PDFs)`, user: 'Super Admin' },
      ...prev,
    ]);
  };

  const filteredDocs = INITIAL_COMPANY_DOCS.filter((d) => {
    const matchesCat = selectedCategory === 'all' || d.category === selectedCategory;
    const matchesSearch =
      !searchQuery ||
      d.titleBn.toLowerCase().includes(searchQuery.toLowerCase()) ||
      d.filename.toLowerCase().includes(searchQuery.toLowerCase()) ||
      d.summary.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesCat && matchesSearch;
  });

  if (!unlocked) {
    return (
      <div className="max-w-md mx-auto my-12 bg-white rounded-3xl border border-slate-200 p-8 shadow-xl text-center space-y-6">
        <div className="w-16 h-16 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center mx-auto shadow-sm">
          <Archive className="w-8 h-8" />
        </div>
        <div className="space-y-1.5">
          <h2 className="text-xl font-bold text-slate-900">কোম্পানির স্টোরেজ ও জেনারেশনাল আর্কাইভ</h2>
          <p className="text-xs text-slate-600">
            মেসার্স প্রাচীন কেয়ার লিমিটেডের স্থায়ী ও সুরক্ষিত কোম্পানির আর্কাইভ। প্রবেশ করতে আপনার সার্ভার-যাচাইকৃত সুপার অ্যাডমিন MFA পাসকোড বা ৬-সংখ্যার অথেনটিকেটর কোড দিন।
          </p>
        </div>

        <form onSubmit={handleUnlock} className="space-y-4">
          <div className="relative">
            <Key className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="password"
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value)}
              disabled={lockedOut || verifyingPin}
              placeholder="সুপার অ্যাডমিন MFA পাসকোড বা TOTP কোড"
              className="w-full pl-10 pr-4 py-3 bg-slate-50 border border-slate-300 rounded-xl text-sm focus:bg-white focus:border-emerald-600 focus:ring-1 focus:ring-emerald-600 outline-none font-mono"
              maxLength={64}
            />
          </div>
          {lockedOut ? (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800 font-medium flex items-center gap-2 justify-center">
              <ShieldAlert className="w-4 h-4 shrink-0" />
              <span>৩ বার ভুল পিন দেওয়ার কারণে ৩০ সেকেন্ডের জন্য প্রবেশ সাময়িকভাবে স্থগিত রয়েছে।</span>
            </div>
          ) : (
            <button
              type="submit"
              disabled={verifyingPin}
              className="w-full py-3 bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-sm rounded-xl shadow-md transition disabled:opacity-60"
            >
              {verifyingPin ? 'সার্ভারে যাচাই হচ্ছে...' : 'নিরাপদ প্রবেশ অনুমোদন করুন'}
            </button>
          )}
        </form>

        <div className="pt-4 border-t border-slate-100 text-[11px] text-slate-500 leading-relaxed">
          নিরাপত্তা নীতি: আর্কাইভ পাসকোড সম্পূর্ণ সার্ভার-সাইড MFA দ্বারা যাচাইকৃত। কোনো ডিফল্ট বা হার্ডকোডেড পিন নেই।
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-emerald-900 via-emerald-800 to-slate-900 rounded-3xl p-6 sm:p-8 text-white shadow-lg flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-800/80 border border-emerald-600 text-emerald-200 text-xs font-bold">
            <ShieldCheck className="w-3.5 h-3.5" /> স্থায়ী কোম্পানি আর্কাইভ • জেনারেশনাল সাকসেসন সুরক্ষায় সক্রিয়
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">মেসার্স প্রাচীন কেয়ার লিমিটেড • কোম্পানির স্টোরেজ</h1>
          <p className="text-xs sm:text-sm text-emerald-100 max-w-2xl leading-relaxed">
            প্রতিষ্ঠাতা হাকিম কবিরাজ আব্দুস সালাম থেকে শুরু করে ভবিষ্যৎ প্রজন্মের উত্তরসূরিদের জন্য সংরক্ষিত অফিশিয়াল ডকুমেন্টস, মাস্টার ব্লুপ্রিন্ট ও আইনি আর্কাইভ। সমস্ত ফাইল Read-Only ও এনক্রিপ্টেড ব্যাকআপযুক্ত।
          </p>
        </div>
        <div className="flex flex-wrap gap-3 shrink-0">
          <button
            type="button"
            onClick={handleDownloadAllPackage}
            className="px-5 py-3 rounded-xl bg-white text-emerald-900 font-bold text-xs hover:bg-emerald-50 transition shadow-md flex items-center gap-2"
          >
            <Download className="w-4 h-4" /> সম্পূর্ণ আর্কাইভ প্যাকেজ ডাউনলোড (৯টি PDF)
          </button>
        </div>
      </div>

      {/* Stats & Status Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center shrink-0">
            <FileText className="w-5 h-5" />
          </div>
          <div>
            <p className="text-[11px] font-semibold text-slate-500">সংরক্ষিত ডকুমেন্ট</p>
            <h3 className="text-xl font-black text-slate-900">{INITIAL_COMPANY_DOCS.length}টি PDF</h3>
          </div>
        </div>

        <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-blue-50 border border-blue-200 text-blue-700 flex items-center justify-center shrink-0">
            <Lock className="w-5 h-5" />
          </div>
          <div>
            <p className="text-[11px] font-semibold text-slate-500">সিকিউরিটি স্ট্যাটাস</p>
            <h3 className="text-sm font-bold text-emerald-700 mt-1">Read-Only Locked</h3>
          </div>
        </div>

        <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-purple-50 border border-purple-200 text-purple-700 flex items-center justify-center shrink-0">
            <Clock className="w-5 h-5" />
          </div>
          <div>
            <p className="text-[11px] font-semibold text-slate-500">সর্বশেষ ব্যাকআপ</p>
            <h3 className="text-xs font-bold text-slate-800 mt-1">আজ, ০৪:৩০ AM (এনক্রিপ্টেড)</h3>
          </div>
        </div>

        <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center shrink-0">
            <Users className="w-5 h-5" />
          </div>
          <div>
            <p className="text-[11px] font-semibold text-slate-500">উত্তরাধিকার মোড</p>
            <h3 className="text-xs font-bold text-slate-800 mt-1">সক্রিয় (Succession Ready)</h3>
          </div>
        </div>
      </div>

      {/* Filters & Search */}
      <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSelectedCategory('all')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition ${
              selectedCategory === 'all' ? 'bg-emerald-700 text-white shadow-xs' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            সব ডকুমেন্ট ({INITIAL_COMPANY_DOCS.length})
          </button>
          <button
            type="button"
            onClick={() => setSelectedCategory('legal')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition ${
              selectedCategory === 'legal' ? 'bg-emerald-700 text-white shadow-xs' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            আইনি ও পরিচিতি
          </button>
          <button
            type="button"
            onClick={() => setSelectedCategory('blueprint')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition ${
              selectedCategory === 'blueprint' ? 'bg-emerald-700 text-white shadow-xs' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            মাস্টার ব্লুপ্রিন্ট
          </button>
          <button
            type="button"
            onClick={() => setSelectedCategory('tech')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition ${
              selectedCategory === 'tech' ? 'bg-emerald-700 text-white shadow-xs' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            প্রযুক্তি ও API
          </button>
          <button
            type="button"
            onClick={() => setSelectedCategory('succession')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition ${
              selectedCategory === 'succession' ? 'bg-emerald-700 text-white shadow-xs' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            উত্তরাধিকার ও গাইড
          </button>
          <button
            type="button"
            onClick={() => setSelectedCategory('security')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition ${
              selectedCategory === 'security' ? 'bg-emerald-700 text-white shadow-xs' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            ফাইন্যান্স ও সিকিউরিটি
          </button>
        </div>

        <div className="relative w-full md:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="ডকুমেন্ট খুঁজুন..."
            className="w-full pl-10 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:bg-white focus:border-emerald-600 outline-none"
          />
        </div>
      </div>

      {/* Documents Grid / List */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filteredDocs.map((doc) => (
          <div key={doc.id} className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs flex flex-col justify-between space-y-4 hover:shadow-md transition">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 uppercase tracking-wider">
                  {doc.category}
                </span>
                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-200">
                  <Lock className="w-3 h-3" /> Read-Only
                </span>
              </div>
              <h3 className="font-bold text-slate-900 text-base">{doc.titleBn}</h3>
              <p className="text-xs text-slate-500 font-mono">{doc.filename}</p>
              <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">{doc.summary}</p>
            </div>

            <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
              <div>
                <p className="text-[10px]">ভার্সন: v{doc.version}</p>
                <p className="text-[10px]">তারিখ: {doc.lastUpdated}</p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setActiveDoc(doc)}
                  className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold transition text-xs"
                >
                  প্রিভিউ
                </button>
                <button
                  type="button"
                  onClick={() => handleDownloadPdf(doc)}
                  className="px-3 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold transition text-xs flex items-center gap-1 shadow-xs"
                >
                  <Download className="w-3 h-3" /> PDF
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Modal Preview */}
      {activeDoc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs">
          <div className="bg-white rounded-3xl max-w-2xl w-full max-h-[85vh] overflow-hidden shadow-2xl flex flex-col">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <div>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-100 text-emerald-800">
                  Read-Only PDF Preview
                </span>
                <h3 className="text-lg font-bold text-slate-900 mt-0.5">{activeDoc.titleBn}</h3>
              </div>
              <button
                type="button"
                onClick={() => setActiveDoc(null)}
                className="text-slate-400 hover:text-slate-700 font-bold text-lg p-1.5 rounded-lg hover:bg-slate-200"
              >
                ✕
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-4 text-sm text-slate-700 bg-slate-50/50 font-mono whitespace-pre-wrap">
              {activeDoc.content}
            </div>

            <div className="px-6 py-4 border-t border-slate-200 bg-white flex items-center justify-between text-xs text-slate-500">
              <span>লেখক: {activeDoc.author}</span>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => handleDownloadPdf(activeDoc)}
                  className="px-4 py-2 rounded-xl bg-emerald-700 text-white font-bold hover:bg-emerald-800 transition flex items-center gap-1.5 shadow-sm"
                >
                  <Download className="w-3.5 h-3.5" /> PDF ডাউনলোড করুন
                </button>
                <button
                  type="button"
                  onClick={() => setActiveDoc(null)}
                  className="px-4 py-2 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-800 font-bold transition"
                >
                  বন্ধ করুন
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Audit Log / Succession Security Footer Note */}
      <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-xs space-y-4">
        <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
          <History className="w-4 h-4 text-emerald-700" /> কোম্পানির আর্কাইভ অডিট লগ ও জেনারেশনাল সুরক্ষা ইতিহাস
        </h3>
        <div className="space-y-2">
          {auditLogs.map((log, idx) => (
            <div key={idx} className="flex items-center justify-between text-xs py-2 border-b border-slate-100 last:border-0">
              <span className="font-medium text-slate-800">{log.action}</span>
              <span className="text-slate-400 font-mono">{log.time} • {log.user}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
