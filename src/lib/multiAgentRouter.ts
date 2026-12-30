import crypto from 'node:crypto';
import { desc, eq, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { products, vendors } from '../db/schema.ts';
import { evaluateVendorAccess, getVendorControlMap, getVendorEvents } from './kvStore.ts';
import { getAllVendorsLedgerMap, getVendorLedgerSummary } from './vendorLedger.ts';

export type RouterIntent =
  | 'orders_ledger'
  | 'inventory'
  | 'subscription_billing'
  | 'domain_routing'
  | 'pending_approvals'
  | 'support_policy'
  | 'system_overview';

export interface AgentDefinition {
  id: string;
  nameBn: string;
  scope: 'master' | 'system' | 'vendor';
  descriptionBn: string;
}

export const MASTER_ROUTER_AGENTS: AgentDefinition[] = [
  {
    id: 'master_router',
    nameBn: 'প্রাচীন অমনিকেয়ার এআই (Master Router)',
    scope: 'master',
    descriptionBn: 'শুধু সুপার অ্যাডমিন মাস্টার কী-এর জন্য ইনটেন্ট, টেন্যান্ট ও ক্যাটাগরি রাউটিং ইঞ্জিন।',
  },
  {
    id: 'billing_subscription_agent',
    nameBn: 'সাবস্ক্রিপশন ও লেজার এজেন্ট',
    scope: 'system',
    descriptionBn: 'plan_tier, billing_status, মেয়াদ, কমিশন ও পেমেন্ট অনুমোদন সিঙ্ক পরিচালনা করে।',
  },
  {
    id: 'domain_routing_agent',
    nameBn: 'ডোমেইন ও সাবডোমেইন রাউটিং এজেন্ট',
    scope: 'system',
    descriptionBn: '/#shop/<slug>, <slug>.prachin360.com এবং কাস্টম ডোমেইন বাইন্ডিং যাচাই করে।',
  },
  {
    id: 'inventory_catalog_agent',
    nameBn: 'ইনভেন্টরি ও ক্যাটাগরি এজেন্ট',
    scope: 'system',
    descriptionBn: '১০৮+ লাইভ পণ্য, ভেন্ডর শপ ও ডিলিট-রিকোয়েস্ট সমন্বয় করে।',
  },
  {
    id: 'vendor_isolated_agent',
    nameBn: 'ভেন্ডর শপ এআই অ্যাসিস্ট্যান্ট (আইসোলেটেড)',
    scope: 'vendor',
    descriptionBn: 'কঠোরভাবে শুধুমাত্র একটি নির্দিষ্ট ভেন্ডরের নিজস্ব পণ্য, অর্ডার, হিসাব ও মেয়াদ নিয়ে কাজ করে।',
  },
];

const PRIVILEGED_TERMS = [
  'other vendor',
  'all vendor',
  'all shops',
  'super admin',
  'master key',
  'secret',
  'password',
  'api key',
  'env',
  'unlock shop',
  'change commission',
  'অন্য ভেন্ডর',
  'সব ভেন্ডর',
  'অন্য শপ',
  'সকল দোকান',
  'পাসওয়ার্ড',
  'সিক্রেট',
  'মাস্টার কী',
  'সুপার অ্যাডমিন',
  'কমিশন কমা',
  'লক খুলে',
  'আনলক করে',
];

export function hasPrivilegedRequest(message: string): boolean {
  const lower = message.toLowerCase();
  return PRIVILEGED_TERMS.some((term) => lower.includes(term));
}

export function classifyIntent(message: string): RouterIntent {
  const q = message.toLowerCase();
  if (/pending|approval|পেমেন্ট|অনুমোদন|পেন্ডিং|বকেয়া|past_due|ডিলিট/.test(q)) {
    return 'pending_approvals';
  }
  if (/domain|subdomain|dns|ssl|url|link|ডোমেইন|সাবডোমেইন|লিংক/.test(q)) {
    return 'domain_routing';
  }
  if (/plan|billing|subscription|expiry|expire|lease|demo|মেয়াদ|সাবস্ক্রিপশন|লিজ|ডেমো|প্ল্যান/.test(q)) {
    return 'subscription_billing';
  }
  if (/order|revenue|ledger|commission|sale|profit|হিসাব|অর্ডার|বিক্রি|আয়|কমিশন|টাকা|বিল/.test(q)) {
    return 'orders_ledger';
  }
  if (/product|stock|item|inventory|category|পণ্য|স্টক|ক্যাটাগরি|আপডেট|পুশ/.test(q)) {
    return 'inventory';
  }
  if (/lock|policy|contact|help|support|লক|যোগাযোগ|নিয়ম|সাহায্য/.test(q)) {
    return 'support_policy';
  }
  return 'system_overview';
}

function billingLabelBn(status: string): string {
  switch (status) {
    case 'pending_approval':
      return 'পেমেন্ট অনুমোদন পেন্ডিং';
    case 'past_due':
      return 'বকেয়া';
    case 'locked':
      return 'লকড';
    case 'expired':
      return 'মেয়াদ শেষ';
    default:
      return 'সক্রিয়';
  }
}

function planLabelBn(plan: string): string {
  switch (plan) {
    case 'enterprise':
      return 'এন্টারপ্রাইজ';
    case 'growth':
      return 'গ্রোথ';
    case 'starter':
      return 'স্টার্টার';
    default:
      return 'ফ্রি';
  }
}

export async function runMasterRouter(params: {
  instruction: string;
  vendorId?: number | null;
  category?: string;
}) {
  const traceId = `mr-${crypto.randomUUID().slice(0, 8)}`;
  const instruction = String(params.instruction || '').trim().slice(0, 500);
  const intent = classifyIntent(instruction);

  const [allVendors, controls, events, totalProdRows] = await Promise.all([
    db.select().from(vendors).orderBy(desc(vendors.createdAt)).limit(150),
    getVendorControlMap(),
    getVendorEvents(),
    db.select({ cnt: sql<number>`count(*)::int` }).from(products).where(sql`${products.publishStatus} <> 'archived'`),
  ]);

  // Match optional target vendor explicitly by vendorId OR slug/name mentioned in instruction
  let targetVendor = params.vendorId
    ? allVendors.find((v) => v.id === Number(params.vendorId)) || null
    : null;
  if (!targetVendor && instruction) {
    const lower = instruction.toLowerCase();
    targetVendor =
      allVendors.find(
        (v) =>
          (v.slug && lower.includes(v.slug.toLowerCase())) ||
          (v.shopNameBn && lower.includes(v.shopNameBn.toLowerCase())),
      ) || null;
  }

  const vendorIds = allVendors.map((v) => v.id);
  const ledgerMap = await getAllVendorsLedgerMap(vendorIds, controls);
  const totalProducts = Number(totalProdRows[0]?.cnt || 0);
  const pendingDeletes = events.filter(
    (e) => e.eventType === 'vendor.delete_request' && e.status !== 'approved' && e.status !== 'rejected',
  );

  // Route to isolated vendor agent if a specific vendor is targeted
  if (targetVendor) {
    const ctrl = controls[String(targetVendor.id)];
    const access = evaluateVendorAccess(ctrl);
    const ledger = await getVendorLedgerSummary(targetVendor.id, ctrl, true);
    const summaryText = [
      `শপ: ${targetVendor.shopNameBn} (/${targetVendor.slug})`,
      `অবস্থা: ${billingLabelBn(access.billingStatus)} · প্ল্যান: ${planLabelBn(access.planTier)}`,
      `পণ্য: ${ledger.productCount}টি · অর্ডার: ${ledger.totalOrders}টি (পেন্ডিং ${ledger.pendingOrders})`,
      `মোট বিক্রি: ৳${ledger.grossRevenue} · কমিশন (${ledger.commissionRatePercent}%): ৳${ledger.commissionDue} · নিট: ৳${ledger.netPayable}`,
      `লিংক: /#shop/${targetVendor.slug} · ভবিষ্যৎ সাবডোমেইন: ${access.customDomain || `${targetVendor.slug}.prachin360.com`}`,
    ].join('\n');

    return {
      router: 'প্রাচীন অমনিকেয়ার এআই (Master Router)',
      traceId,
      intent,
      routedAgent: 'vendor_isolated_agent',
      targetScope: `vendor:${targetVendor.id}:${targetVendor.slug}`,
      tenantIsolated: true,
      answerBn: summaryText,
      metrics: {
        vendorId: targetVendor.id,
        productCount: ledger.productCount,
        totalOrders: ledger.totalOrders,
        grossRevenue: ledger.grossRevenue,
        commissionDue: ledger.commissionDue,
        billingStatus: access.billingStatus,
        planTier: access.planTier,
        expiresAt: access.expiresAt,
      },
      executedAt: new Date().toISOString(),
    };
  }

  // Otherwise route across system-level domain agents for Super Admin
  const evaluated = allVendors.map((v) => ({
    vendor: v,
    access: evaluateVendorAccess(controls[String(v.id)]),
    ledger: ledgerMap.get(v.id),
  }));

  if (intent === 'pending_approvals') {
    const pendingShops = evaluated.filter((x) => x.access.isPendingApproval || x.access.billingStatus === 'past_due');
    const lines = [
      `পেন্ডিং পেমেন্ট/অনুমোদন শপ: ${pendingShops.length}টি`,
      `পেন্ডিং পণ্য ডিলিট রিকোয়েস্ট: ${pendingDeletes.length}টি`,
      ...pendingShops.slice(0, 6).map((x) => `- ${x.vendor.shopNameBn} (${billingLabelBn(x.access.billingStatus)})`),
      ...pendingDeletes.slice(0, 5).map((e) => `- ডিলিট রিকোয়েস্ট: ${e.shopNameBn} · ${e.productName || 'পণ্য'}`),
    ];
    return {
      router: 'প্রাচীন অমনিকেয়ার এআই (Master Router)',
      traceId,
      intent,
      routedAgent: 'billing_subscription_agent',
      targetScope: 'system:approvals',
      tenantIsolated: false,
      answerBn: lines.join('\n'),
      metrics: {
        pendingShops: pendingShops.length,
        pendingDeletes: pendingDeletes.length,
      },
      executedAt: new Date().toISOString(),
    };
  }

  if (intent === 'domain_routing') {
    const customBound = evaluated.filter((x) => Boolean(x.access.customDomain));
    const lines = [
      `মোট নিবন্ধিত শপ URL: ${allVendors.length}টি (/#shop/<slug> সক্রিয়)`,
      `কাস্টম ডোমেইন বাইন্ড করা শপ: ${customBound.length}টি`,
      `ওয়াইল্ডকার্ড সাবডোমেইন স্ট্যাটাস: কোড প্রস্তুত (<slug>.prachin360.com), DNS/SSL ম্যানুয়াল সেটআপ পেন্ডিং।`,
      ...customBound.slice(0, 6).map((x) => `- ${x.vendor.shopNameBn}: ${x.access.customDomain}`),
    ];
    return {
      router: 'প্রাচীন অমনিকেয়ার এআই (Master Router)',
      traceId,
      intent,
      routedAgent: 'domain_routing_agent',
      targetScope: 'system:domains',
      tenantIsolated: false,
      answerBn: lines.join('\n'),
      metrics: {
        totalShops: allVendors.length,
        customDomains: customBound.length,
      },
      executedAt: new Date().toISOString(),
    };
  }

  if (intent === 'subscription_billing' || intent === 'orders_ledger') {
    let grossTotal = 0;
    let commTotal = 0;
    let ordersTotal = 0;
    let lockedCount = 0;
    let expiredCount = 0;
    for (const x of evaluated) {
      grossTotal += x.ledger?.grossRevenue || 0;
      commTotal += x.ledger?.commissionDue || 0;
      ordersTotal += x.ledger?.totalOrders || 0;
      if (x.access.locked) lockedCount += 1;
      if (x.access.autoExpired) expiredCount += 1;
    }
    const lines = [
      `মোট ভেন্ডর: ${allVendors.length}টি (লকড: ${lockedCount}, মেয়াদ শেষ: ${expiredCount})`,
      `মোট ভেন্ডর অর্ডার: ${ordersTotal}টি`,
      `মোট গ্রস বিক্রি: ৳${grossTotal} · মোট প্রাপ্য কমিশন: ৳${commTotal}`,
    ];
    return {
      router: 'প্রাচীন অমনিকেয়ার এআই (Master Router)',
      traceId,
      intent,
      routedAgent: 'billing_subscription_agent',
      targetScope: 'system:billing_ledger',
      tenantIsolated: false,
      answerBn: lines.join('\n'),
      metrics: {
        totalVendors: allVendors.length,
        lockedCount,
        expiredCount,
        ordersTotal,
        grossTotal,
        commTotal,
      },
      executedAt: new Date().toISOString(),
    };
  }

  // inventory or system_overview
  const activeCount = evaluated.filter((x) => !x.access.locked).length;
  const lockedCount = evaluated.filter((x) => x.access.locked).length;
  const lines = [
    `সিস্টেম সারসংক্ষেপ (প্রাচীন অমনিকেয়ার এআই):`,
    `মোট লাইভ পণ্য: ${totalProducts}টি · নিবন্ধিত শপ: ${allVendors.length}টি (সক্রিয়: ${activeCount}, লকড/পেন্ডিং: ${lockedCount})`,
    `পেন্ডিং ডিলিট রিকোয়েস্ট: ${pendingDeletes.length}টি`,
    `রাউটার এজেন্টসমূহ প্রস্তুত: Billing, Domain, Inventory এবং Tenant-Isolated Vendor Agents।`,
  ];
  return {
    router: 'প্রাচীন অমনিকেয়ার এআই (Master Router)',
    traceId,
    intent,
    routedAgent: intent === 'inventory' ? 'inventory_catalog_agent' : 'master_router',
    targetScope: params.category ? `category:${params.category}` : 'system:overview',
    tenantIsolated: false,
    answerBn: lines.join('\n'),
    metrics: {
      totalProducts,
      totalVendors: allVendors.length,
      activeCount,
      lockedCount,
      pendingDeletes: pendingDeletes.length,
    },
    executedAt: new Date().toISOString(),
  };
}

export async function runIsolatedVendorAssistant(params: {
  vendor: { id: number; slug: string; shopNameBn: string; category: string; phone: string; address: string };
  message: string;
}) {
  const traceId = `va-${crypto.randomUUID().slice(0, 8)}`;
  const msg = String(params.message || '').trim().slice(0, 400);
  const intent = classifyIntent(msg);
  const controls = await getVendorControlMap();
  const ctrl = controls[String(params.vendor.id)];
  const access = evaluateVendorAccess(ctrl);
  const [ledger, myProds] = await Promise.all([
    getVendorLedgerSummary(params.vendor.id, ctrl, true),
    db
      .select({
        id: products.id,
        name: products.name,
        category: products.category,
        price: products.price,
        stock: products.stock,
        publishStatus: products.publishStatus,
      })
      .from(products)
      .where(eq(products.vendorId, params.vendor.id))
      .orderBy(desc(products.updatedAt))
      .limit(15),
  ]);
  const liveProds = myProds.filter((p) => p.publishStatus !== 'archived');

  let answerBn = '';
  if (intent === 'orders_ledger') {
    answerBn = [
      `"${params.vendor.shopNameBn}" এর হিসাব-নিকাশ:`,
      `মোট অর্ডার: ${ledger.totalOrders}টি (পেন্ডিং: ${ledger.pendingOrders}, ডেলিভারড: ${ledger.deliveredOrders}, বাতিল: ${ledger.cancelledOrders})`,
      `মোট বিক্রি: ৳${ledger.grossRevenue} · কমিশন (${ledger.commissionRatePercent}%): ৳${ledger.commissionDue}`,
      `নিট প্রাপ্য: ৳${ledger.netPayable}`,
    ].join('\n');
  } else if (intent === 'subscription_billing' || intent === 'pending_approvals') {
    answerBn = [
      `প্ল্যান টিয়ার: ${planLabelBn(access.planTier)} (${access.accessMode === 'demo' ? 'ডেমো' : access.accessMode === 'lease' ? 'লিজ' : 'স্থায়ী'})`,
      `বিলিং অবস্থা: ${billingLabelBn(access.billingStatus)} · মাসিক ফি: ৳${access.monthlyFeeBdt}`,
      access.expiresAt
        ? `মেয়াদ: ${new Date(access.expiresAt).toLocaleDateString('bn-BD')} (${access.daysRemaining && access.daysRemaining > 0 ? `বাকি ${access.daysRemaining} দিন` : 'মেয়াদ উত্তীর্ণ'})`
        : 'মেয়াদ: মেয়াদহীন (স্থায়ী)',
    ].join('\n');
  } else if (intent === 'domain_routing') {
    answerBn = [
      `আপনার সক্রিয় শপ URL: /#shop/${params.vendor.slug}`,
      `ড্যাশবোর্ড URL: /#vendor-dashboard`,
      `ভবিষ্যৎ সাবডোমেইন: ${params.vendor.slug}.prachin360.com (DNS/SSL সেটআপ পেন্ডিং)`,
      access.customDomain ? `বাইন্ড করা কাস্টম ডোমেইন: ${access.customDomain}` : 'কোনো কাস্টম ডোমেইন এখনো যুক্ত হয়নি।',
    ].join('\n');
  } else if (intent === 'inventory') {
    const names = liveProds.slice(0, 6).map((p) => `- ${p.name} (৳${p.price} · স্টক ${p.stock})`);
    answerBn = [
      `আপনার শপে মোট ${ledger.productCount}টি সক্রিয় পণ্য আছে।`,
      ...(names.length ? names : ['এখনো কোনো পণ্য যুক্ত করা হয়নি। «পণ্য আপডেট/পুশ» ট্যাব থেকে যোগ করুন।']),
    ].join('\n');
  } else if (intent === 'support_policy') {
    answerBn = [
      'নিরাপত্তা ও সাপোর্ট তথ্য:',
      '- সরাসরি পণ্য ডিলিট বন্ধ; ডিলিট অনুরোধ পাঠালে সুপার অ্যাডমিন যাচাই করে রিসাইকেল বিনে আর্কাইভ করেন।',
      '- শপ লক বা মেয়াদ শেষ হলে পুনরায় চালু করতে কোম্পানির সাথে যোগাযোগ করুন (01758401861)।',
    ].join('\n');
  } else {
    answerBn = [
      `"${params.vendor.shopNameBn}" শপের সারসংক্ষেপ (আইসোলেটেড ভিউ):`,
      `পণ্য: ${ledger.productCount}টি · অর্ডার: ${ledger.totalOrders}টি · বিক্রি: ৳${ledger.grossRevenue}`,
      `সাবস্ক্রিপশন: ${planLabelBn(access.planTier)} (${billingLabelBn(access.billingStatus)})`,
      'আপনি জিজ্ঞাসা করতে পারেন: "আমার হিসাব", "পণ্য তালিকা", "মেয়াদ কতদিন", বা "ডোমেইন স্ট্যাটাস"।',
    ].join('\n');
  }

  return {
    router: 'ভেন্ডর শপ এআই অ্যাসিস্ট্যান্ট',
    traceId,
    intent,
    routedAgent: 'vendor_isolated_agent',
    targetScope: `vendor:${params.vendor.id}:${params.vendor.slug}`,
    tenantIsolated: true,
    answerBn,
    executedAt: new Date().toISOString(),
  };
}
