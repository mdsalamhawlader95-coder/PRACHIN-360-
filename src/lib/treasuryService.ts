import crypto from 'node:crypto';
import { pool } from '../db/index.ts';
import { kvGet, kvSet, KV_KEYS } from './kvStore.ts';

export interface CompanyTreasuryState {
  accountName: string;
  balancePoints: number;
  initialReservePoints: number;
  pinHash: string;
  status: 'active' | 'locked';
  updatedAt: string | null;
  updatedByUid: string;
}

export const DEFAULT_TREASURY_STATE: CompanyTreasuryState = {
  accountName: 'Company Central Treasury Vault',
  balancePoints: 200000000, // 20 Crore initial
  initialReservePoints: 200000000,
  pinHash: '',
  status: 'active',
  updatedAt: null,
  updatedByUid: 'system',
};

export async function getCompanyTreasury(): Promise<CompanyTreasuryState> {
  const stored = await kvGet<Partial<CompanyTreasuryState>>(KV_KEYS.COMPANY_TREASURY, {});
  return {
    ...DEFAULT_TREASURY_STATE,
    ...(stored && typeof stored === 'object' ? stored : {}),
  };
}

export async function ensureCompanyTreasury(): Promise<CompanyTreasuryState> {
  return getCompanyTreasury();
}

export async function getTreasuryBalance(): Promise<number> {
  const t = await getCompanyTreasury();
  return t.balancePoints;
}

export async function saveCompanyTreasury(
  patch: Partial<CompanyTreasuryState>,
  actorUid: string,
): Promise<CompanyTreasuryState> {
  const current = await getCompanyTreasury();
  const next: CompanyTreasuryState = {
    ...current,
    ...patch,
    updatedAt: new Date().toISOString(),
    updatedByUid: actorUid,
  };
  await kvSet(KV_KEYS.COMPANY_TREASURY, next, 'Company Central Treasury Vault', actorUid);
  return next;
}

export async function debitTreasuryPoints(points: number, actorUid: string): Promise<{ ok: boolean; remaining: number }> {
  return debitCompanyTreasury(points, actorUid);
}

export async function creditTreasuryPoints(points: number, actorUid: string): Promise<number> {
  return creditCompanyTreasury(points, actorUid);
}

export async function debitCompanyTreasury(points: number, actorUid: string): Promise<{ ok: boolean; remaining: number }> {
  const clean = Math.max(0, Math.round(Number(points) || 0));
  if (clean <= 0) {
    const cur = await getCompanyTreasury();
    return { ok: true, remaining: cur.balancePoints };
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `INSERT INTO dynamic_content_items (tenant_id, content_key, category, label, value_text, value_type, editable, updated_by_uid)
       VALUES (1, $1, 'system_kv', 'Company Central Treasury Vault', $2, 'json', false, $3)
       ON CONFLICT (content_key) DO NOTHING`,
      [KV_KEYS.COMPANY_TREASURY, JSON.stringify(DEFAULT_TREASURY_STATE), actorUid],
    );
    const rowRes = await client.query(
      `SELECT value_text FROM dynamic_content_items WHERE content_key = $1 FOR UPDATE`,
      [KV_KEYS.COMPANY_TREASURY],
    );
    let current = { ...DEFAULT_TREASURY_STATE };
    if (rowRes.rows.length > 0 && rowRes.rows[0].value_text) {
      try {
        const parsed = JSON.parse(String(rowRes.rows[0].value_text));
        if (parsed && typeof parsed === 'object') {
          current = { ...DEFAULT_TREASURY_STATE, ...parsed };
        }
      } catch {
        // fallback to default state
      }
    }

    if (current.balancePoints < clean) {
      await client.query('ROLLBACK');
      return { ok: false, remaining: current.balancePoints };
    }

    const nextBalance = current.balancePoints - clean;
    const nextState: CompanyTreasuryState = {
      ...current,
      balancePoints: nextBalance,
      updatedAt: new Date().toISOString(),
      updatedByUid: actorUid,
    };

    const jsonText = JSON.stringify(nextState);
    await client.query(
      `UPDATE dynamic_content_items SET value_text = $1, updated_by_uid = $2, updated_at = NOW() WHERE content_key = $3`,
      [jsonText, actorUid, KV_KEYS.COMPANY_TREASURY],
    );

    await client.query('COMMIT');
    return { ok: true, remaining: nextBalance };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function creditCompanyTreasury(points: number, actorUid: string): Promise<number> {
  const clean = Math.max(0, Math.round(Number(points) || 0));
  if (clean <= 0) {
    const cur = await getCompanyTreasury();
    return cur.balancePoints;
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `INSERT INTO dynamic_content_items (tenant_id, content_key, category, label, value_text, value_type, editable, updated_by_uid)
       VALUES (1, $1, 'system_kv', 'Company Central Treasury Vault', $2, 'json', false, $3)
       ON CONFLICT (content_key) DO NOTHING`,
      [KV_KEYS.COMPANY_TREASURY, JSON.stringify(DEFAULT_TREASURY_STATE), actorUid],
    );
    const rowRes = await client.query(
      `SELECT value_text FROM dynamic_content_items WHERE content_key = $1 FOR UPDATE`,
      [KV_KEYS.COMPANY_TREASURY],
    );
    let current = { ...DEFAULT_TREASURY_STATE };
    if (rowRes.rows.length > 0 && rowRes.rows[0].value_text) {
      try {
        const parsed = JSON.parse(String(rowRes.rows[0].value_text));
        if (parsed && typeof parsed === 'object') {
          current = { ...DEFAULT_TREASURY_STATE, ...parsed };
        }
      } catch {
        // fallback to default state
      }
    }

    const nextBalance = current.balancePoints + clean;
    const nextState: CompanyTreasuryState = {
      ...current,
      balancePoints: nextBalance,
      updatedAt: new Date().toISOString(),
      updatedByUid: actorUid,
    };

    const jsonText = JSON.stringify(nextState);
    await client.query(
      `UPDATE dynamic_content_items SET value_text = $1, updated_by_uid = $2, updated_at = NOW() WHERE content_key = $3`,
      [jsonText, actorUid, KV_KEYS.COMPANY_TREASURY],
    );

    await client.query('COMMIT');
    return nextBalance;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export interface SmartFamilyCardEntry {
  userUid: string;
  companyUserId: string;
  smartCardNumber: string;
  qrToken: string;
  cardStatus: 'active' | 'blocked' | 'frozen' | 'expired';
  tier: 'standard' | 'family' | 'vip';
  creditLimitPoints: number;
  issuedAt: string;
  statusReason?: string;
  statusUpdatedAt?: string;
}

export async function ensureSmartCardForUser(
  userUid: string,
  companyUserId: string,
  actorUid = 'system',
): Promise<SmartFamilyCardEntry> {
  const cleanUid = String(userUid || '').trim();
  const cleanCode = String(companyUserId || '').trim();
  const map = await kvGet<Record<string, SmartFamilyCardEntry>>(KV_KEYS.SMART_CARDS, {});
  const safeMap = map && typeof map === 'object' ? map : {};

  if (safeMap[cleanUid]) {
    return safeMap[cleanUid];
  }

  const smartCardNumber = `SC-2026-${cleanCode}`;
  const qrToken = `QR-${cleanUid}-${Math.random().toString(36).slice(2, 10).toUpperCase()}`;
  const entry: SmartFamilyCardEntry = {
    userUid: cleanUid,
    companyUserId: cleanCode,
    smartCardNumber,
    qrToken,
    cardStatus: 'active',
    tier: 'standard',
    creditLimitPoints: 5000,
    issuedAt: new Date().toISOString(),
  };

  safeMap[cleanUid] = entry;
  await kvSet(KV_KEYS.SMART_CARDS, safeMap, 'Smart Family Cards Registry', actorUid);
  return entry;
}

export async function findSmartCard(identifier: string): Promise<SmartFamilyCardEntry | null> {
  const clean = String(identifier || '').trim().toLowerCase();
  if (!clean) return null;
  const map = await kvGet<Record<string, SmartFamilyCardEntry>>(KV_KEYS.SMART_CARDS, {});
  if (!map || typeof map !== 'object') return null;

  for (const card of Object.values(map)) {
    if (
      card.smartCardNumber.toLowerCase() === clean ||
      card.qrToken.toLowerCase() === clean ||
      card.companyUserId.toLowerCase() === clean ||
      card.userUid.toLowerCase() === clean
    ) {
      return card;
    }
  }
  return null;
}

export async function setSmartCardStatus(
  identifier: string,
  cardStatus: 'active' | 'blocked' | 'frozen' | 'expired',
  statusReason: string,
  actorUid: string,
): Promise<SmartFamilyCardEntry | null> {
  const target = await findSmartCard(identifier);
  if (!target) return null;

  const map = await kvGet<Record<string, SmartFamilyCardEntry>>(KV_KEYS.SMART_CARDS, {});
  const safeMap = map && typeof map === 'object' ? { ...map } : {};

  const updated: SmartFamilyCardEntry = {
    ...target,
    cardStatus,
    statusReason: statusReason.trim().slice(0, 200),
    statusUpdatedAt: new Date().toISOString(),
  };

  safeMap[target.userUid] = updated;
  await kvSet(KV_KEYS.SMART_CARDS, safeMap, 'Smart Family Cards Registry', actorUid);
  return updated;
}

// ==================== SOURCE PROOF & CONTROLLED REPLENISHMENT ====================

export interface SourceProofInput {
  sourceType: string;
  businessUnit: string;
  paymentMethod: string;
  referenceNo: string;
  note: string;
}

export function validateSourceProof(rawBody: Record<string, unknown> | undefined): {
  valid: boolean;
  proof?: SourceProofInput;
  missingFields?: string[];
  error?: string;
} {
  const b = rawBody || {};
  const sp = (b.sourceProof && typeof b.sourceProof === 'object' ? b.sourceProof : b) as Record<string, unknown>;

  const sourceType = String(sp.sourceType || b.sourceType || '').trim().slice(0, 60);
  const businessUnit = String(sp.businessUnit || sp.fundName || b.businessUnit || b.fundName || '').trim().slice(0, 120);
  const paymentMethod = String(sp.paymentMethod || b.paymentMethod || '').trim().slice(0, 60);
  const referenceNo = String(sp.referenceNo || sp.voucherRef || b.referenceNo || b.voucherRef || '').trim().slice(0, 80);
  const note = String(sp.note || b.note || b.reason || '').trim().slice(0, 300);

  const missing: string[] = [];
  if (!sourceType) missing.push('sourceType');
  if (!businessUnit) missing.push('businessUnit/fundName');
  if (!paymentMethod) missing.push('paymentMethod');
  if (!referenceNo) missing.push('referenceNo/voucherRef');
  if (note.length < 4) missing.push('note');

  if (missing.length > 0) {
    return {
      valid: false,
      missingFields: missing,
      error: `পয়েন্ট বা অর্থ জমার জন্য বাধ্যতামূলক প্রমাণ (Source Proof) অসম্পূর্ণ। অনুপস্থিত তথ্য: ${missing.join(', ')}`,
    };
  }

  return {
    valid: true,
    proof: {
      sourceType,
      businessUnit,
      paymentMethod,
      referenceNo,
      note,
    },
  };
}

export interface PendingRefillRequest {
  id: string;
  idempotencyKey: string;
  vaultKey: string;
  vaultName: string;
  currentBalancePoints: number;
  thresholdPoints: number;
  recommendedRefillPoints: number;
  maxCappedPoints: number;
  status: 'pending_refill_request' | 'approved' | 'dismissed';
  createdAt: string;
  resolvedAt?: string | null;
  resolvedByUid?: string | null;
  resolutionRef?: string | null;
  approvedAmountPoints?: number;
  sourceProof?: SourceProofInput | null;
}

export interface TreasuryReplenishmentState {
  thresholdPoints: number;
  maxRefillCapPoints: number;
  approvedReservePoolPoints: number;
  autoMintAllowed: false; // Strictly NEVER auto-mint unbacked points without real source proof & ROOT_OWNER approval
  alerts: PendingRefillRequest[];
  lastAlertTriggeredAt: string | null;
}

export const DEFAULT_REPLENISHMENT_THRESHOLD = 10000000; // 1 Crore points default alert threshold
export const DEFAULT_REFILL_CAP_POINTS = 25000000; // 2.5 Crore max cap per approved refill
export const DEFAULT_APPROVED_RESERVE_POOL_POINTS = 50000000; // 5 Crore backed reserve pool

export async function getReplenishmentState(): Promise<TreasuryReplenishmentState> {
  const stored = await kvGet<Partial<TreasuryReplenishmentState>>(KV_KEYS.TREASURY_REPLENISHMENT, {});
  const threshold = Number(stored?.thresholdPoints);
  const cap = Number(stored?.maxRefillCapPoints);
  const reservePool = Number(stored?.approvedReservePoolPoints);
  return {
    thresholdPoints:
      Number.isFinite(threshold) && threshold >= 1000 ? Math.round(threshold) : DEFAULT_REPLENISHMENT_THRESHOLD,
    maxRefillCapPoints:
      Number.isFinite(cap) && cap >= 1000 ? Math.round(cap) : DEFAULT_REFILL_CAP_POINTS,
    approvedReservePoolPoints:
      Number.isFinite(reservePool) && reservePool >= 0 ? Math.round(reservePool) : DEFAULT_APPROVED_RESERVE_POOL_POINTS,
    autoMintAllowed: false,
    alerts: Array.isArray(stored?.alerts) ? stored.alerts : [],
    lastAlertTriggeredAt: typeof stored?.lastAlertTriggeredAt === 'string' ? stored.lastAlertTriggeredAt : null,
  };
}

export async function updateReplenishmentConfig(
  patch: {
    thresholdPoints?: number;
    maxRefillCapPoints?: number;
    approvedReservePoolPoints?: number;
  },
  actorUid: string,
): Promise<TreasuryReplenishmentState> {
  const curr = await getReplenishmentState();
  const next: TreasuryReplenishmentState = {
    ...curr,
    thresholdPoints:
      patch.thresholdPoints !== undefined && Number.isFinite(patch.thresholdPoints)
        ? Math.max(1000, Math.round(patch.thresholdPoints))
        : curr.thresholdPoints,
    maxRefillCapPoints:
      patch.maxRefillCapPoints !== undefined && Number.isFinite(patch.maxRefillCapPoints)
        ? Math.max(1000, Math.round(patch.maxRefillCapPoints))
        : curr.maxRefillCapPoints,
    approvedReservePoolPoints:
      patch.approvedReservePoolPoints !== undefined && Number.isFinite(patch.approvedReservePoolPoints)
        ? Math.max(0, Math.round(patch.approvedReservePoolPoints))
        : curr.approvedReservePoolPoints,
    autoMintAllowed: false,
  };
  await kvSet(KV_KEYS.TREASURY_REPLENISHMENT, next, 'Treasury Replenishment Alerts', actorUid);
  return next;
}

export async function updateReplenishmentThreshold(
  thresholdPoints: number,
  actorUid: string,
): Promise<TreasuryReplenishmentState> {
  return updateReplenishmentConfig({ thresholdPoints }, actorUid);
}

/**
 * Concurrency-safe low-balance replenishment evaluator using PostgreSQL FOR UPDATE row lock
 * + Idempotency-Key deduplication. NEVER auto-mints points without real proof & ROOT_OWNER approval.
 */
export async function evaluateAndTriggerReplenishmentAlert(
  currentBalance: number,
  vaultKey = 'sys.company_treasury',
  vaultName = 'Company Central Treasury Vault',
  actorUid = 'system',
  explicitIdempotencyKey?: string,
): Promise<{ triggered: boolean; alert: PendingRefillRequest | null; thresholdPoints: number }> {
  const statePre = await getReplenishmentState();
  if (currentBalance >= statePre.thresholdPoints) {
    return { triggered: false, alert: null, thresholdPoints: statePre.thresholdPoints };
  }

  const idemKey =
    String(explicitIdempotencyKey || '').trim() ||
    `REPL-ALERT-${vaultKey}-${statePre.thresholdPoints}-${Math.floor(currentBalance)}`;

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // Ensure key row exists and acquire FOR UPDATE row-level lock on dynamic_content_items
    await client.query(
      `INSERT INTO dynamic_content_items (tenant_id, content_key, category, label, locale, value_text, value_type, editable, updated_by_uid)
       VALUES (1, $1, 'system_kv', 'Treasury Replenishment Alerts', 'json', $2, 'json', false, $3)
       ON CONFLICT (content_key) DO NOTHING`,
      [KV_KEYS.TREASURY_REPLENISHMENT, JSON.stringify(statePre), actorUid],
    );

    const rowRes = await client.query(
      `SELECT value_text FROM dynamic_content_items WHERE content_key = $1 FOR UPDATE`,
      [KV_KEYS.TREASURY_REPLENISHMENT],
    );

    const rawParsed = rowRes.rows[0]?.value_text
      ? (JSON.parse(rowRes.rows[0].value_text) as Partial<TreasuryReplenishmentState>)
      : statePre;

    const lockedState: TreasuryReplenishmentState = {
      thresholdPoints:
        Number.isFinite(Number(rawParsed.thresholdPoints)) && Number(rawParsed.thresholdPoints) >= 1000
          ? Math.round(Number(rawParsed.thresholdPoints))
          : DEFAULT_REPLENISHMENT_THRESHOLD,
      maxRefillCapPoints:
        Number.isFinite(Number(rawParsed.maxRefillCapPoints)) && Number(rawParsed.maxRefillCapPoints) >= 1000
          ? Math.round(Number(rawParsed.maxRefillCapPoints))
          : DEFAULT_REFILL_CAP_POINTS,
      approvedReservePoolPoints:
        Number.isFinite(Number(rawParsed.approvedReservePoolPoints)) && Number(rawParsed.approvedReservePoolPoints) >= 0
          ? Math.round(Number(rawParsed.approvedReservePoolPoints))
          : DEFAULT_APPROVED_RESERVE_POOL_POINTS,
      autoMintAllowed: false,
      alerts: Array.isArray(rawParsed.alerts) ? rawParsed.alerts : [],
      lastAlertTriggeredAt: typeof rawParsed.lastAlertTriggeredAt === 'string' ? rawParsed.lastAlertTriggeredAt : null,
    };

    if (currentBalance >= lockedState.thresholdPoints) {
      await client.query('COMMIT');
      return { triggered: false, alert: null, thresholdPoints: lockedState.thresholdPoints };
    }

    // Deduplicate by active pending request OR matching idempotencyKey
    const existingPending = lockedState.alerts.find(
      (a) =>
        (a.vaultKey === vaultKey && a.status === 'pending_refill_request') ||
        (a.idempotencyKey && a.idempotencyKey === idemKey),
    );
    if (existingPending) {
      await client.query('COMMIT');
      return { triggered: false, alert: existingPending, thresholdPoints: lockedState.thresholdPoints };
    }

    const recommended = Math.min(
      lockedState.maxRefillCapPoints,
      Math.max(lockedState.thresholdPoints - currentBalance, 5000000),
    );

    const alert: PendingRefillRequest = {
      id: `REFILL-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
      idempotencyKey: idemKey,
      vaultKey,
      vaultName,
      currentBalancePoints: currentBalance,
      thresholdPoints: lockedState.thresholdPoints,
      recommendedRefillPoints: recommended,
      maxCappedPoints: Math.min(lockedState.maxRefillCapPoints, lockedState.approvedReservePoolPoints),
      status: 'pending_refill_request',
      createdAt: new Date().toISOString(),
    };

    const nextState: TreasuryReplenishmentState = {
      ...lockedState,
      autoMintAllowed: false,
      alerts: [alert, ...lockedState.alerts].slice(0, 50),
      lastAlertTriggeredAt: alert.createdAt,
    };

    await client.query(
      `UPDATE dynamic_content_items SET value_text = $1, updated_by_uid = $2, updated_at = NOW() WHERE content_key = $3`,
      [JSON.stringify(nextState), actorUid, KV_KEYS.TREASURY_REPLENISHMENT],
    );

    await client.query('COMMIT');
    return { triggered: true, alert, thresholdPoints: lockedState.thresholdPoints };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export async function markRefillRequestResolved(
  requestId: string,
  status: 'approved' | 'dismissed',
  actorUid: string,
  resolutionRef?: string,
  sourceProof?: SourceProofInput,
  approvedAmountPoints?: number,
): Promise<{ updated: PendingRefillRequest | null; state: TreasuryReplenishmentState }> {
  const state = await getReplenishmentState();
  const idx = state.alerts.findIndex((a) => a.id === requestId);
  if (idx === -1) return { updated: null, state };

  const deductPool =
    status === 'approved' && approvedAmountPoints && approvedAmountPoints > 0
      ? Math.max(0, state.approvedReservePoolPoints - approvedAmountPoints)
      : state.approvedReservePoolPoints;

  const updated: PendingRefillRequest = {
    ...state.alerts[idx],
    status,
    resolvedAt: new Date().toISOString(),
    resolvedByUid: actorUid,
    resolutionRef: resolutionRef || null,
    approvedAmountPoints: approvedAmountPoints ?? state.alerts[idx].approvedAmountPoints,
    sourceProof: sourceProof || state.alerts[idx].sourceProof || null,
  };

  const nextAlerts = [...state.alerts];
  nextAlerts[idx] = updated;
  const nextState: TreasuryReplenishmentState = {
    ...state,
    approvedReservePoolPoints: deductPool,
    alerts: nextAlerts,
    autoMintAllowed: false,
  };

  await kvSet(KV_KEYS.TREASURY_REPLENISHMENT, nextState, 'Treasury Replenishment Alerts', actorUid);
  return { updated, state: nextState };
}

// ==================== UNIFIED PERIODIC ACCOUNTING & ROLLUPS ====================

export interface PeriodRollupBucket {
  periodKey: string;
  labelBn: string;
  days: number;
  inflowPoints: number;
  outflowPoints: number;
  netFlowPoints: number;
  netReservePoints: number;
  orderSalesBdt: number;
  transactionCount: number;
  bySourceType: Record<string, number>;
  lastUpdatedAt: string;
}

export interface PeriodicAccountingSnapshot {
  ok: true;
  generatedAt: string;
  lastUpdatedAt: string;
  schedulerIntervalMinutes: number;
  treasuryBalancePoints: number;
  approvedReservePoolPoints: number;
  maxRefillCapPoints: number;
  autoMintAllowed: false;
  currencyRatio: '1 Point = 1 BDT';
  periods: Record<string, PeriodRollupBucket>;
}

const ACCOUNTING_PERIODS: ReadonlyArray<{ key: string; labelBn: string; days: number }> = [
  { key: 'daily', labelBn: 'দৈনিক (২৪ ঘণ্টা / ১ দিন)', days: 1 },
  { key: 'weekly', labelBn: 'সাপ্তাহিক (৭ দিন)', days: 7 },
  { key: 'monthly', labelBn: 'মাসিক (৩০ দিন / ১ মাস)', days: 30 },
  { key: 'quarterly', labelBn: '৩ মাস / ত্রৈমাসিক (৯০ দিন)', days: 90 },
  { key: 'halfYearly', labelBn: '৬ মাস / ষান্মাসিক (১৮০ দিন)', days: 180 },
  { key: 'nineMonths', labelBn: '৯ মাস (২৭০ দিন)', days: 270 },
  { key: 'annual', labelBn: '১২ মাস / বার্ষিক (১ বছর)', days: 365 },
];

export const ROLLUP_SCHEDULER_INTERVAL_MINUTES = 15;

export async function computeAndPersistPeriodicRollups(actorUid = 'scheduler'): Promise<PeriodicAccountingSnapshot> {
  const [ledgerRes, orderRes, treasury, replenish] = await Promise.all([
    pool.query(`
      SELECT ledger_type, direction, amount, meta_json, created_at
      FROM financial_ledgers
      WHERE created_at >= NOW() - INTERVAL '366 days'
        AND status = 'verified'
      ORDER BY created_at DESC
    `),
    pool.query(`
      SELECT COALESCE(SUM(total_price), 0)::bigint AS gross_sales, COUNT(*)::int AS total_orders, created_at
      FROM orders
      WHERE created_at >= NOW() - INTERVAL '366 days'
        AND status NOT IN ('Cancelled', 'Rejected')
      GROUP BY created_at
    `),
    ensureCompanyTreasury(),
    getReplenishmentState(),
  ]);

  const nowIso = new Date().toISOString();
  const nowMs = Date.now();
  const summaryByPeriod: Record<string, PeriodRollupBucket> = {};

  for (const p of ACCOUNTING_PERIODS) {
    const cutoff = nowMs - p.days * 86400000;
    let inflow = 0;
    let outflow = 0;
    let txCount = 0;
    let orderSales = 0;
    const bySource: Record<string, number> = {};

    for (const row of ledgerRes.rows) {
      const ts = new Date(row.created_at).getTime();
      if (ts < cutoff) continue;
      txCount++;
      const amt = Number(row.amount) || 0;
      if (row.direction === 'credit') {
        inflow += amt;
      } else {
        outflow += amt;
      }
      const meta = (row.meta_json || {}) as Record<string, unknown>;
      const sp = (meta.sourceProof || {}) as Record<string, unknown>;
      const srcKey = String(sp.sourceType || row.ledger_type || 'general');
      bySource[srcKey] = (bySource[srcKey] || 0) + amt;
    }

    for (const oRow of orderRes.rows) {
      const ts = new Date(oRow.created_at).getTime();
      if (ts < cutoff) continue;
      orderSales += Number(oRow.gross_sales) || 0;
    }

    const netFlow = inflow - outflow;
    summaryByPeriod[p.key] = {
      periodKey: p.key,
      labelBn: p.labelBn,
      days: p.days,
      inflowPoints: inflow,
      outflowPoints: outflow,
      netFlowPoints: netFlow,
      netReservePoints: treasury.balancePoints + netFlow,
      orderSalesBdt: orderSales,
      transactionCount: txCount,
      bySourceType: bySource,
      lastUpdatedAt: nowIso,
    };
  }

  const snapshot: PeriodicAccountingSnapshot = {
    ok: true,
    generatedAt: nowIso,
    lastUpdatedAt: nowIso,
    schedulerIntervalMinutes: ROLLUP_SCHEDULER_INTERVAL_MINUTES,
    treasuryBalancePoints: treasury.balancePoints,
    approvedReservePoolPoints: replenish.approvedReservePoolPoints,
    maxRefillCapPoints: replenish.maxRefillCapPoints,
    autoMintAllowed: false,
    currencyRatio: '1 Point = 1 BDT',
    periods: summaryByPeriod,
  };

  await kvSet(KV_KEYS.TREASURY_PERIOD_ROLLUPS, snapshot, 'Treasury Periodic Income Rollups', actorUid);
  return snapshot;
}

export async function getUnifiedPeriodicRollups(useCachedOnly = false): Promise<PeriodicAccountingSnapshot> {
  const cached = await kvGet<PeriodicAccountingSnapshot | null>(KV_KEYS.TREASURY_PERIOD_ROLLUPS, null);
  if (useCachedOnly && cached && cached.periods && cached.lastUpdatedAt) {
    return cached;
  }

  if (cached && cached.periods && cached.lastUpdatedAt) {
    const cachedMs = new Date(cached.lastUpdatedAt).getTime();
    const ageMs = Date.now() - cachedMs;
    if (Number.isFinite(cachedMs) && ageMs < ROLLUP_SCHEDULER_INTERVAL_MINUTES * 60 * 1000) {
      const [latestLedger, latestOrder, treasury, replenish] = await Promise.all([
        pool.query(`SELECT MAX(created_at) AS latest_at, COUNT(*)::int AS cnt FROM financial_ledgers WHERE status = 'verified'`),
        pool.query(`SELECT MAX(created_at) AS latest_at, COUNT(*)::int AS cnt FROM orders WHERE status NOT IN ('Cancelled', 'Rejected')`),
        ensureCompanyTreasury(),
        getReplenishmentState(),
      ]);
      const lAt = latestLedger.rows[0]?.latest_at ? new Date(latestLedger.rows[0].latest_at).getTime() : 0;
      const oAt = latestOrder.rows[0]?.latest_at ? new Date(latestOrder.rows[0].latest_at).getTime() : 0;
      const tAt = treasury.updatedAt ? new Date(treasury.updatedAt).getTime() : 0;
      if (
        lAt <= cachedMs &&
        oAt <= cachedMs &&
        tAt <= cachedMs &&
        treasury.balancePoints === cached.treasuryBalancePoints &&
        replenish.approvedReservePoolPoints === cached.approvedReservePoolPoints &&
        replenish.maxRefillCapPoints === cached.maxRefillCapPoints
      ) {
        return cached;
      }
    }
  }

  return computeAndPersistPeriodicRollups('on_demand');
}

let schedulerStarted = false;

export function startPeriodicAccountingScheduler(): void {
  if (schedulerStarted) return;
  schedulerStarted = true;

  const initialTimer = setTimeout(() => {
    void computeAndPersistPeriodicRollups('scheduler').catch((err) => {
      console.error('[TreasuryRollupScheduler] initial run warning:', err instanceof Error ? err.message : err);
    });
  }, 5000);
  if (typeof initialTimer.unref === 'function') initialTimer.unref();

  const intervalTimer = setInterval(() => {
    void computeAndPersistPeriodicRollups('scheduler').catch((err) => {
      console.error('[TreasuryRollupScheduler] periodic run warning:', err instanceof Error ? err.message : err);
    });
  }, ROLLUP_SCHEDULER_INTERVAL_MINUTES * 60 * 1000);
  if (typeof intervalTimer.unref === 'function') intervalTimer.unref();
}
