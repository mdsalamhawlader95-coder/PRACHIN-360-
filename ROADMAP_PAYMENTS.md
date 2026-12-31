# PRACHIN 360 / প্রাচীন কেয়ার লিমিটেড — দীর্ঘমেয়াদী পেমেন্ট ও সেটেলমেন্ট রোডম্যাপ
**ডকুমেন্ট ভার্সন**: 2026.2 (Roadmap & Architectural Reference)  
**প্ল্যাটফর্ম স্ট্যাক**: Express.ts + React 19 + TypeScript + Drizzle ORM + PostgreSQL + Firebase Auth  

---

> ⚠️ **সংবিধিবদ্ধ সংকেত ও অপারেশনাল নিশ্চয়তা (Mandatory Governance Notice)**:  
> এই নথিতে প্রস্তাবিত **Modular Payment Provider Adapter**, **Bank/Card Payout Engine** এবং **USD/FX Multi-Currency কনভার্সন কাঠামো** ভবিষ্যতে বাংলাদেশ ব্যাংক এবং সংশ্লিষ্ট ব্যাংক/MFS (বিকাশ, নগদ, বিনিময় ইত্যাদি) কর্তৃপক্ষের লাইসেন্সিং, বাণিজ্যিক চুক্তি ও এপিআই অনুমোদন সাপেক্ষে বাস্তবায়িত হবে।  
> **বর্তমানে কোনো লাইভ ব্যাংক/MFS/FX API সংযুক্ত নেই।** সিস্টেমের সকল বর্তমান লেনদেন অভ্যন্তরীণ সেন্ট্রাল ট্রেজারি ভল্ট (`sys.company_treasury` ২০ কোটি পয়েন্ট রিজার্ভ), অপরিবর্তনীয় PostgreSQL লেজার (`financial_ledgers`), এবং কঠোর RBAC গার্ডের মাধ্যমে ১০০% সুরক্ষিত ও সক্রিয় রয়েছে।

---

## ১. মূল ভিশন ও দীর্ঘমেয়াদী চাওয়া-পাওয়া (Grassroots Digital & Card Network)

1. **তৃণমূল ডিজিটাল রূপান্তর (Hierarchy & Reach)**:
   - Prachin 360 কেবল একটি সাধারণ মোবাইল অ্যাপ নয়; এটি **বিভাগ ➔ জেলা ➔ থানা/ইউনিয়ন ➔ গ্রাম ➔ গ্রাহক** পর্যন্ত বিস্তৃত একটি আস্থাভিত্তিক ডিজিটাল নেটওয়ার্ক।
   - তৃণমূল পর্যায়ের প্রতিটি ডিলার, এজেন্ট ও মার্চেন্টকে সুনির্দিষ্ট জিও-স্কোপ (`geoScopeJson`) এবং হায়ারার্কি স্তরে সংযুক্ত রাখা।

2. **১ পয়েন্ট = ১ টাকা নীতি (Fixed 1:1 Parity)**:
   - ইন-অ্যাপ ব্যালেন্স ট্রান্সফার, মার্চেন্ট সুপার শপ POS এবং ভবিষ্যৎ এজেন্ট পয়েন্ট/বুথ থেকে নিরাপদ ক্যাশ-আউট—সব ক্ষেত্রে ১ পয়েন্ট = ১ টাকার সমতা অপরিবর্তনীয় থাকবে।
   - সেন্ট্রাল ট্রেজারি ভল্ট থেকে রিজার্ভ-ব্যাকড পয়েন্ট ছাড়া কোনো সিন্থেটিক ব্যালেন্স তৈরি হবে না।

3. **স্মার্টফোনবিহীন ও গ্রামীণ জনগোষ্ঠীর অন্তর্ভুক্তি**:
   - স্মার্টফোন বা ইন্টারনেট না থাকা সাধারণ গ্রামীণ ক্রেতাদের জন্য স্থায়ী কোম্পানি ইউজার আইডি (`companyUserId`), ডিজিটাল কমিউনিকেশন নম্বর (`digitalCommNumber`) ও স্মার্ট ফ্যামিলি কার্ড (`SC-2026-PC-...`) সাপোর্ট।
   - ডিলার/এজেন্ট পয়েন্টে কার্ড বা কিউআর কোড স্ক্যান করে কেনাকাটা ও সার্ভিস গ্রহণ।
   - সার্ভার-সাইড স্ট্যাটাস চেক (`active`, `frozen`, `blocked`, `expired`) এবং ৫,০০০ পয়েন্টের বেশি লেনদেনে সুপারভাইজার পিন যাচাইয়ের মাধ্যমে স্ট্যাটিক কিউআর ক্লোনিং প্রতিরোধ।

---

## ২. ভবিষ্যতের ইন্টিগ্রেশন ও এক্সপ্যানশন (Modular Adapters & Placeholders)

### ২.১ জাতীয় পেমেন্ট ও MFS অ্যাডাপ্টার আর্কিটেকচার
ভবিষ্যতে বিভিন্ন গেটওয়ের এপিআই স্পেসিফিকেশন পরিবর্তন হলেও কোর বিজনেস লজিক যেন অক্ষত থাকে, সেজন্য `PaymentProviderAdapter` ইন্টারফেস ও রেজিস্ট্রি প্যাটার্ন (`src/lib/paymentAdapters.ts`) প্রণয়ন করা হয়েছে:

```typescript
export interface PaymentProviderAdapter {
  readonly channelId: SupportedPaymentChannel; // 'bkash_direct' | 'nagad_direct' | 'binimoy_idtp' | 'sslcommerz_hosted'
  readonly providerType: 'mfs' | 'bank_aggregator' | 'national_switch' | 'card_network';
  readonly label: string;
  readonly isLiveConfigured: boolean;

  initiatePayment(req: ProviderPaymentRequest): Promise<ProviderPaymentResponse>;
  verifyWebhook(rawBody: string, headers: Record<string, string>): Promise<ProviderWebhookResult>;
  queryTransactionStatus(providerTrxRef: string, orderCode: string): Promise<TransactionQueryResponse>;
  executePayout?(req: PayoutSettlementRequest): Promise<PayoutSettlementResponse>;
}
```

- **বিকাশ (bKash)**: Tokenized Checkout v1.2 এর জন্য প্রস্তুত ইন্টারফেস।
- **নগদ (Nagad)**: Direct PGW v2 সিগনেচার হ্যান্ডশেক মডেল।
- **জাতীয় পেমেন্ট সুইচ (Binimoy IDTP & NPSB)**: বাংলাদেশ ব্যাংক অনুমোদিত আন্তঃলেনদেন ইন্টারফেস।

### ২.২ ব্যাংক ও কার্ডে টাকা পাঠানো (Payout / Settlement Engine)
1. **স্ট্যান্ডার্ড স্ট্যাটাস ফ্লো (State Machine)**:
   - `INITIATED`: ব্যবহারকারী বা ডিলার কর্তৃক সেটেলমেন্ট অনুরোধ তৈরি।
   - `PENDING_PROVIDER`: কমপ্লায়েন্স যাচাই শেষে গেটওয়ে/BEFTN ব্যাচে প্রেরণ।
   - `SETTLED`: ব্যাংক বা MFS সফল ক্রেডিট কনফার্ম করলে কার্যকর।
   - `FAILED`: ব্যাংক কর্তৃক রিজেক্ট হলে স্বয়ংক্রিয় চিহ্নিতকরণ।
   - `REVERSED`: ব্যর্থ লেনদেনের টাকা তাৎক্ষণিক স্বয়ংক্রিয় লেজার ক্রেডিটের মাধ্যমে গ্রাহকের পয়েন্টে ফিরিয়ে দেওয়া।

2. **ইউনিক রেফারেন্স আইডি ও UTR ট্র্যাকিং**:
   - রেফারেন্স ফরম্যাট: `SETTLE-{YYYYMMDD}-{PROVIDER}-{UUID4_HEX}` (যেমন: `SETTLE-20261230-BINIMOY-9A8B7C`)।
   - ব্যাংকের আসল ট্রানজেকশন আইডি (UTR) `payment_gateway_ref`-এ সংরক্ষিত হবে।

3. **আইডেমপোটেন্সি ও কনকারেন্সি নিয়ন্ত্রণ**:
   - প্রতিটি পেআউটে বাধ্যতামূলক `Idempotency-Key` (ন্যূনতম ১৬ অক্ষর)।
   - ব্যালেন্স ডেবিটের সময় PostgreSQL রো-লেভেল এক্সক্লুসিভ লক:
     ```sql
     SELECT id, wallet_balance, available_points FROM users WHERE uid = $1 FOR UPDATE;
     ```
   - প্রতিটি স্ট্যাটাস রূপান্তর `platform_audit_logs`-এ অপরিবর্তনীয়ভাবে সংরক্ষণ।

### ২.৩ মাল্টি-কারেন্সি ও USD কনভার্সন মডেল (FX Architecture)
ভবিষ্যতে অনুমোদিত ক্রস-বর্ডার পেমেন্টের জন্য PostgreSQL `financial_ledgers.meta_json`-এ স্ট্যান্ডার্ড প্লেসহোল্ডার:

```json
{
  "fxConversion": {
    "baseCurrency": "BDT",
    "targetCurrency": "USD",
    "baseAmount": 12250,
    "targetAmount": 100,
    "fxRateSnapshot": 122.50,
    "fxRateTimestamp": "2026-12-30T13:45:00.000Z",
    "rateSource": "bangladesh_bank_interbank",
    "spreadBps": 50,
    "feeBreakdown": {
      "platformFeeBdt": 150,
      "gatewayFeeBdt": 200,
      "regulatoryLevyBdt": 25,
      "taxAitBdt": 50
    },
    "regulatoryKycHold": {
      "required": true,
      "status": "cleared",
      "purposeCode": "EXP_SOFTWARE_SERVICES",
      "formCReferenceNumber": "FC-2026-DH-8841",
      "centralBankApprovalId": "BB-IT-EXP-9921",
      "complianceOfficerUid": "compliance_officer_01"
    }
  }
}
```

---

## ৩. ভবিষ্যতের জন্য এটি কেন কৌশলগতভাবে সেরা (Strategic Benefits)

1. **জিরো রি-রাইট সুবিধা (Zero Architectural Debt)**:
   - কোনো লাইভ ক্রেডেনশিয়াল ছাড়াই অ্যাডাপ্টার কন্ট্রাক্ট প্রস্তুত থাকায় ভবিষ্যতে পার্টনারশিপ বা লাইসেন্স পেলে পুরো সিস্টেম নতুন করে লিখতে হবে না—কেবল নির্দিষ্ট অ্যাডাপ্টারে ক্রেডেনশিয়াল বসিয়ে দিলেই কার্যকর হবে।
2. **ফ্রড ও হিসাবের গরমিল শূন্যে নামানো**:
   - বর্তমান সিস্টেমে ইতোমধ্যে কার্যকর রয়েছে:
     - `Idempotency-Key` এনফোর্সমেন্ট (নেটওয়ার্ক ল্যাগ বা ডাবল ক্লিকে ডাবল ডেবিট অসম্ভব)।
     - PostgreSQL `FOR UPDATE` ট্রানজেকশন লক (কনকারেন্ট রিকোয়েস্টে ওভারড্রাফ্ট প্রতিরোধ)।
     - মাল্টি-টিয়ার RBAC (Root Owner ও টেন্যান্ট আইসোলেশন)।
     - জিরো-এনুমারেশন ও ফোন নম্বর গোপন রাখা (`hidePersonalPhone: true`)।
   - এই ফাউন্ডেশনের ফলে লাখ লাখ ব্যবহারকারী যুক্ত হলেও কোনো আর্থিক অসঙ্গতি তৈরি হবে না।

---

## ৪. সংবিধিবদ্ধ নিশ্চয়তা
- বর্তমান Express.ts রাউট, Firebase Auth, RBAC বা লেজারের কোনো কিছুতে কোনো পরিবর্তন বা বাইপাস করা হয়নি।
- কোনো আনঅথরাইজড এক্সটার্নাল এপিআই কল হচ্ছে না।
- ইন-অ্যাপ পয়েন্ট, সেন্ট্রাল ট্রেজারি এবং ইন্টারনাল লেজার সম্পূর্ণ সুরক্ষিত ও সচল রয়েছে।
