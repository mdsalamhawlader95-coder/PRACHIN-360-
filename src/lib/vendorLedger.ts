import { desc, eq, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { orders, products } from '../db/schema.ts';
import {
  evaluateVendorAccess,
  type VendorBillingStatus,
  type VendorControlEntry,
  type VendorPlanTier,
} from './kvStore.ts';

export interface VendorLedgerOrderRow {
  id: number;
  productName: string;
  quantity: number;
  totalPrice: number;
  status: string;
  createdAt: string;
}

export interface VendorLedgerSummary {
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
  recentOrders?: VendorLedgerOrderRow[];
}

function isCancelledStatus(status: string): boolean {
  return status.toLowerCase().includes('cancel');
}

function isDeliveredStatus(status: string): boolean {
  return status.toLowerCase().includes('deliver');
}

function isPendingStatus(status: string): boolean {
  const s = status.toLowerCase();
  return s.includes('pending') || s.includes('confirm') || s.includes('booked');
}

/**
 * Computes a strictly single-tenant ledger summary from live PostgreSQL orders & products.
 * Never mixes rows from other vendors.
 */
export async function getVendorLedgerSummary(
  vendorId: number,
  ctrl?: Partial<VendorControlEntry> | null,
  includeRecentOrders = true,
): Promise<VendorLedgerSummary> {
  const access = evaluateVendorAccess(ctrl);
  const [vendorOrders, prodCountRows] = await Promise.all([
    db
      .select({
        id: orders.id,
        productName: orders.productName,
        quantity: orders.quantity,
        totalPrice: orders.totalPrice,
        status: orders.status,
        createdAt: orders.createdAt,
      })
      .from(orders)
      .where(eq(orders.vendorId, vendorId))
      .orderBy(desc(orders.createdAt))
      .limit(200),
    db
      .select({ cnt: sql<number>`count(*)::int` })
      .from(products)
      .where(sql`${products.vendorId} = ${vendorId} AND ${products.publishStatus} <> 'archived'`),
  ]);

  let pendingOrders = 0;
  let deliveredOrders = 0;
  let cancelledOrders = 0;
  let grossRevenue = 0;
  let deliveredRevenue = 0;

  for (const ord of vendorOrders) {
    const st = String(ord.status || '');
    const amt = Number(ord.totalPrice) || 0;
    if (isCancelledStatus(st)) {
      cancelledOrders += 1;
      continue;
    }
    grossRevenue += amt;
    if (isDeliveredStatus(st)) {
      deliveredOrders += 1;
      deliveredRevenue += amt;
    } else if (isPendingStatus(st)) {
      pendingOrders += 1;
    }
  }

  const commissionDue = Math.round((grossRevenue * access.commissionRatePercent) / 100);
  const netPayable = Math.max(0, grossRevenue - commissionDue);

  return {
    vendorId,
    totalOrders: vendorOrders.length,
    pendingOrders,
    deliveredOrders,
    cancelledOrders,
    grossRevenue,
    deliveredRevenue,
    commissionRatePercent: access.commissionRatePercent,
    commissionDue,
    netPayable,
    productCount: Number(prodCountRows[0]?.cnt || 0),
    planTier: access.planTier,
    billingStatus: access.billingStatus,
    monthlyFeeBdt: access.monthlyFeeBdt,
    expiresAt: access.expiresAt,
    daysRemaining: access.daysRemaining,
    ...(includeRecentOrders
      ? {
          recentOrders: vendorOrders.slice(0, 10).map((o) => ({
            id: o.id,
            productName: o.productName,
            quantity: o.quantity,
            totalPrice: o.totalPrice,
            status: o.status,
            createdAt: o.createdAt ? new Date(o.createdAt).toISOString() : new Date().toISOString(),
          })),
        }
      : {}),
  };
}

/**
 * Batched real-time ledger computation across all vendors for Super Admin CRM & Master Router.
 */
export async function getAllVendorsLedgerMap(
  vendorIds: number[],
  controls: Record<string, VendorControlEntry>,
): Promise<Map<number, VendorLedgerSummary>> {
  const [orderRows, prodCounts] = await Promise.all([
    db
      .select({
        vendorId: orders.vendorId,
        status: orders.status,
        totalPrice: orders.totalPrice,
      })
      .from(orders)
      .where(sql`${orders.vendorId} IS NOT NULL`),
    db
      .select({
        vendorId: products.vendorId,
        cnt: sql<number>`count(*)::int`,
      })
      .from(products)
      .where(sql`${products.vendorId} IS NOT NULL AND ${products.publishStatus} <> 'archived'`)
      .groupBy(products.vendorId),
  ]);

  const prodMap = new Map(prodCounts.map((r) => [Number(r.vendorId), Number(r.cnt || 0)]));
  const aggMap = new Map<
    number,
    { total: number; pending: number; delivered: number; cancelled: number; gross: number; deliveredRev: number }
  >();

  for (const row of orderRows) {
    const vid = Number(row.vendorId);
    if (!Number.isInteger(vid) || vid <= 0) continue;
    let bucket = aggMap.get(vid);
    if (!bucket) {
      bucket = { total: 0, pending: 0, delivered: 0, cancelled: 0, gross: 0, deliveredRev: 0 };
      aggMap.set(vid, bucket);
    }
    bucket.total += 1;
    const st = String(row.status || '');
    const amt = Number(row.totalPrice) || 0;
    if (isCancelledStatus(st)) {
      bucket.cancelled += 1;
    } else {
      bucket.gross += amt;
      if (isDeliveredStatus(st)) {
        bucket.delivered += 1;
        bucket.deliveredRev += amt;
      } else if (isPendingStatus(st)) {
        bucket.pending += 1;
      }
    }
  }

  const out = new Map<number, VendorLedgerSummary>();
  for (const vid of vendorIds) {
    const access = evaluateVendorAccess(controls[String(vid)]);
    const bucket = aggMap.get(vid) || {
      total: 0,
      pending: 0,
      delivered: 0,
      cancelled: 0,
      gross: 0,
      deliveredRev: 0,
    };
    const commissionDue = Math.round((bucket.gross * access.commissionRatePercent) / 100);
    out.set(vid, {
      vendorId: vid,
      totalOrders: bucket.total,
      pendingOrders: bucket.pending,
      deliveredOrders: bucket.delivered,
      cancelledOrders: bucket.cancelled,
      grossRevenue: bucket.gross,
      deliveredRevenue: bucket.deliveredRev,
      commissionRatePercent: access.commissionRatePercent,
      commissionDue,
      netPayable: Math.max(0, bucket.gross - commissionDue),
      productCount: prodMap.get(vid) ?? 0,
      planTier: access.planTier,
      billingStatus: access.billingStatus,
      monthlyFeeBdt: access.monthlyFeeBdt,
      expiresAt: access.expiresAt,
      daysRemaining: access.daysRemaining,
    });
  }
  return out;
}
