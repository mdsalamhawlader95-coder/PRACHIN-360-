import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { dynamicContentItems } from '../db/platformSchema.ts';

/**
 * Zero-DDL PostgreSQL JSON Key-Value store backed by the existing dynamic_content_items table.
 * Safe for least-privilege SQL_USER environments without CREATE TABLE / ALTER TABLE grants.
 * All rows stored here use category = 'system_kv' and are excluded from /api/platform/public-config.
 */
export async function kvGet<T>(key: string, fallback: T): Promise<T> {
  try {
    const [row] = await db
      .select({ valueText: dynamicContentItems.valueText })
      .from(dynamicContentItems)
      .where(eq(dynamicContentItems.contentKey, key))
      .limit(1);
    if (!row || !row.valueText) return fallback;
    return JSON.parse(row.valueText) as T;
  } catch {
    return fallback;
  }
}

export async function kvSet<T>(key: string, value: T, label = key, actorUid = 'system'): Promise<void> {
  const serialized = JSON.stringify(value);
  const existing = await db
    .select({ id: dynamicContentItems.id })
    .from(dynamicContentItems)
    .where(eq(dynamicContentItems.contentKey, key))
    .limit(1);

  if (existing.length > 0) {
    await db
      .update(dynamicContentItems)
      .set({
        valueText: serialized,
        updatedByUid: actorUid,
        updatedAt: new Date(),
      })
      .where(eq(dynamicContentItems.contentKey, key));
    return;
  }

  await db
    .insert(dynamicContentItems)
    .values({
      tenantId: 1,
      contentKey: key,
      category: 'system_kv',
      label: label.slice(0, 120),
      locale: 'json',
      valueText: serialized,
      valueType: 'json',
      editable: false,
      updatedByUid: actorUid,
    })
    .onConflictDoUpdate({
      target: dynamicContentItems.contentKey,
      set: {
        valueText: serialized,
        updatedByUid: actorUid,
        updatedAt: new Date(),
      },
    });
}

// ==================== SHARED SYSTEM KV TYPES ====================

export interface StorageControlsConfig {
  storageRetentionDays: number;
  autoPurgeExpiredBin: boolean;
  lastBackupExportAt: string | null;
}

export interface KvRecycleBinItem {
  id: number;
  tenantId: number;
  entityType: 'product' | 'account' | 'category' | 'specialist' | 'campaign_job';
  entityId: number;
  entityUid: string;
  titleSnapshot: string;
  subtitleSnapshot: string;
  originalParentPath: string;
  snapshotJson: Record<string, unknown>;
  deletedByUid: string;
  deletedByRole: string;
  deletedAt: string;
  expiresAt: string;
  restoredAt: string | null;
  purgedAt: string | null;
}

export interface AccountStatusEntry {
  status: 'active' | 'inactive' | 'archived';
  archivedAt: string | null;
  updatedAt: string;
}

export interface CourierStateEntry {
  courierStatus: string;
  courierError: string;
  updatedAt: string;
}

export type VendorAccessMode = 'permanent' | 'demo' | 'lease';
export type VendorPlanTier = 'free' | 'starter' | 'growth' | 'enterprise';
export type VendorBillingStatus = 'pending_approval' | 'active' | 'past_due' | 'locked' | 'expired';

export interface VendorControlEntry {
  locked: boolean;
  lockReason: string;
  lockedAt: string | null;
  lockedByUid: string;
  accessMode?: VendorAccessMode;
  planTier?: VendorPlanTier;
  billingStatus?: VendorBillingStatus;
  commissionRatePercent?: number;
  monthlyFeeBdt?: number;
  paidUntilNote?: string;
  approvedAt?: string | null;
  approvedByUid?: string;
  expiresAt?: string | null;
  leaseNote?: string;
  customDomain?: string;
  village?: string;
  bazar?: string;
  thana?: string;
  area?: string;
  district?: string;
  updatedAt: string;
}

export interface EvaluatedVendorAccess {
  locked: boolean;
  manualLocked: boolean;
  autoExpired: boolean;
  isPendingApproval: boolean;
  accessMode: VendorAccessMode;
  planTier: VendorPlanTier;
  billingStatus: VendorBillingStatus;
  commissionRatePercent: number;
  monthlyFeeBdt: number;
  paidUntilNote: string;
  approvedAt: string | null;
  expiresAt: string | null;
  daysRemaining: number | null;
  lockReason: string;
  lockedAt: string | null;
  leaseNote: string;
  customDomain: string;
}

export interface VendorEventEntry {
  id: string;
  eventType:
    | 'vendor.registered'
    | 'vendor.product_created'
    | 'vendor.product_updated'
    | 'vendor.lock'
    | 'vendor.unlock'
    | 'vendor.lease_updated'
    | 'vendor.payment_approved'
    | 'vendor.domain_updated'
    | 'vendor.delete_request'
    | 'vendor.delete_approved'
    | 'vendor.delete_rejected';
  vendorId: number | null;
  shopNameBn: string;
  productId?: number | null;
  productName?: string;
  actorUid: string;
  actorRole: string;
  summary: string;
  status?: 'pending' | 'approved' | 'rejected';
  resolutionNote?: string;
  resolvedAt?: string | null;
  resolvedByUid?: string;
  createdAt: string;
}

export const KV_KEYS = {
  STORAGE_CONTROLS: 'sys.storage_controls',
  RECYCLE_BIN: 'sys.recycle_bin_items',
  ACCOUNT_STATUSES: 'sys.account_statuses',
  COURIER_STATES: 'sys.courier_states',
  VENDOR_CONTROLS: 'sys.vendor_controls',
  VENDOR_EVENTS: 'sys.vendor_events',
  CONNECT_RINGTONES: 'connect.ringtones',
  CONNECT_ADMIN_SETTINGS: 'connect.admin_settings',
  CONNECT_LAST_SEEN: 'connect.last_seen',
  WALLET_BONUS_POLICY: 'sys.wallet_bonus_policy',
  WALLET_BONUS_GRANTS: 'sys.wallet_bonus_grants',
  WALLET_IDEMPOTENCY: 'sys.wallet_idempotency_map',
  BRAND_CONFIG: 'sys.brand_config',
  ADMIN_MEMBERSHIPS: 'sys.admin_memberships',
  COMPANY_TREASURY: 'sys.company_treasury',
  SMART_CARDS: 'sys.smart_family_cards',
  GRADE_CARD_POOL: 'sys.grade_card_pool',
  ACCOUNT_SIGNUP_POLICY: 'sys.account_signup_policy',
  USER_SECURITY_FLAGS: 'sys.user_security_flags',
  TREASURY_REPLENISHMENT: 'sys.treasury_replenishment',
  TREASURY_PERIOD_ROLLUPS: 'sys.treasury_period_rollups',
  TIER_TRANSFER_POLICY: 'sys.tier_transfer_policy',
  FINANCIAL_PROTECTION_POLICY: 'sys.financial_protection_policy',
  FROZEN_ACCOUNTS: 'sys.frozen_accounts',
  SECURITY_VIOLATION_ATTEMPTS: 'sys.security_violation_attempts',
  COMPANY_PENDING_APPROVALS: 'sys.company_pending_approvals',
  EMERGENCY_FINANCIAL_FREEZE: 'sys.emergency_financial_freeze',
  UI_3D_CONFIG: 'sys.ui_3d_config',
  ROLE_OTP_POLICIES: 'sys.role_otp_policies',
  SUPER_ADMIN_ROOMS: 'sys.super_admin_rooms',
} as const;

export const DEFAULT_STORAGE_CONTROLS: StorageControlsConfig = {
  storageRetentionDays: 30,
  autoPurgeExpiredBin: false,
  lastBackupExportAt: null,
};

export async function getStorageControls(): Promise<StorageControlsConfig> {
  const data = await kvGet<Partial<StorageControlsConfig>>(KV_KEYS.STORAGE_CONTROLS, {});
  const rawDays = Number(data.storageRetentionDays);
  return {
    storageRetentionDays: Number.isFinite(rawDays) ? Math.min(365, Math.max(7, Math.round(rawDays))) : 30,
    autoPurgeExpiredBin: Boolean(data.autoPurgeExpiredBin),
    lastBackupExportAt: typeof data.lastBackupExportAt === 'string' ? data.lastBackupExportAt : null,
  };
}

export async function saveStorageControls(
  patch: Partial<StorageControlsConfig>,
  actorUid = 'system',
): Promise<StorageControlsConfig> {
  const current = await getStorageControls();
  const next: StorageControlsConfig = {
    storageRetentionDays:
      patch.storageRetentionDays !== undefined
        ? Math.min(365, Math.max(7, Math.round(Number(patch.storageRetentionDays) || 30)))
        : current.storageRetentionDays,
    autoPurgeExpiredBin:
      patch.autoPurgeExpiredBin !== undefined ? Boolean(patch.autoPurgeExpiredBin) : current.autoPurgeExpiredBin,
    lastBackupExportAt:
      patch.lastBackupExportAt !== undefined ? patch.lastBackupExportAt : current.lastBackupExportAt,
  };
  await kvSet(KV_KEYS.STORAGE_CONTROLS, next, 'System Storage Controls', actorUid);
  return next;
}

export async function getRecycleBinItems(): Promise<KvRecycleBinItem[]> {
  const items = await kvGet<KvRecycleBinItem[]>(KV_KEYS.RECYCLE_BIN, []);
  return Array.isArray(items) ? items : [];
}

export async function pushRecycleBinItem(
  input: Omit<KvRecycleBinItem, 'id' | 'deletedAt' | 'restoredAt' | 'purgedAt' | 'expiresAt'>,
): Promise<KvRecycleBinItem> {
  const [controls, existing] = await Promise.all([getStorageControls(), getRecycleBinItems()]);
  const nextId = existing.reduce((max, it) => (it.id > max ? it.id : max), 0) + 1;
  const now = new Date();
  const expiresAt = new Date(now.getTime() + controls.storageRetentionDays * 86400000);
  const item: KvRecycleBinItem = {
    ...input,
    id: nextId,
    deletedAt: now.toISOString(),
    expiresAt: expiresAt.toISOString(),
    restoredAt: null,
    purgedAt: null,
  };
  const updated = [item, ...existing].slice(0, 500);
  await kvSet(KV_KEYS.RECYCLE_BIN, updated, 'Platform Recycle Bin', input.deletedByUid);
  return item;
}

export async function saveRecycleBinItems(items: KvRecycleBinItem[], actorUid = 'system'): Promise<void> {
  await kvSet(KV_KEYS.RECYCLE_BIN, items.slice(0, 500), 'Platform Recycle Bin', actorUid);
}

export async function getAccountStatusMap(): Promise<Record<string, AccountStatusEntry>> {
  const map = await kvGet<Record<string, AccountStatusEntry>>(KV_KEYS.ACCOUNT_STATUSES, {});
  return map && typeof map === 'object' ? map : {};
}

export async function setAccountStatus(
  uid: string,
  status: 'active' | 'inactive' | 'archived',
  actorUid = 'system',
): Promise<AccountStatusEntry> {
  const map = await getAccountStatusMap();
  const now = new Date().toISOString();
  const entry: AccountStatusEntry = {
    status,
    archivedAt: status === 'archived' ? now : null,
    updatedAt: now,
  };
  map[uid] = entry;
  await kvSet(KV_KEYS.ACCOUNT_STATUSES, map, 'Account Lifecycle Statuses', actorUid);
  return entry;
}

export async function getCourierStateMap(): Promise<Record<string, CourierStateEntry>> {
  const map = await kvGet<Record<string, CourierStateEntry>>(KV_KEYS.COURIER_STATES, {});
  return map && typeof map === 'object' ? map : {};
}

export async function setCourierState(
  orderId: number,
  courierStatus: string,
  courierError = '',
  actorUid = 'system',
): Promise<CourierStateEntry> {
  const map = await getCourierStateMap();
  const entry: CourierStateEntry = {
    courierStatus,
    courierError,
    updatedAt: new Date().toISOString(),
  };
  map[String(orderId)] = entry;
  await kvSet(KV_KEYS.COURIER_STATES, map, 'Order Courier States', actorUid);
  return entry;
}

export async function getVendorControlMap(): Promise<Record<string, VendorControlEntry>> {
  const map = await kvGet<Record<string, VendorControlEntry>>(KV_KEYS.VENDOR_CONTROLS, {});
  return map && typeof map === 'object' ? map : {};
}

export async function getVendorControl(vendorId: number): Promise<VendorControlEntry> {
  const map = await getVendorControlMap();
  return (
    map[String(vendorId)] || {
      locked: false,
      lockReason: '',
      lockedAt: null,
      lockedByUid: '',
      updatedAt: '',
    }
  );
}

export function normalizeVendorHostname(raw: unknown): string {
  const cleaned = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .split('/')[0]
    .split('?')[0]
    .split('#')[0]
    .replace(/:\d+$/, '')
    .replace(/\.$/, '');
  if (!cleaned || cleaned.length > 253) return '';
  if (cleaned === 'localhost' || cleaned === '127.0.0.1' || cleaned.endsWith('.run.app')) return '';
  if (/^\d+\.\d+\.\d+\.\d+$/.test(cleaned)) return '';
  if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/.test(cleaned)) {
    return '';
  }
  return cleaned;
}

export function evaluateVendorAccess(ctrl?: Partial<VendorControlEntry> | null): EvaluatedVendorAccess {
  const rawMode = ctrl?.accessMode;
  const accessMode: VendorAccessMode =
    rawMode === 'demo' || rawMode === 'lease' || rawMode === 'permanent' ? rawMode : 'permanent';
  const rawTier = ctrl?.planTier;
  const planTier: VendorPlanTier =
    rawTier === 'starter' || rawTier === 'growth' || rawTier === 'enterprise' || rawTier === 'free'
      ? rawTier
      : accessMode === 'lease'
        ? 'starter'
        : 'free';
  const rawComm = Number(ctrl?.commissionRatePercent);
  const commissionRatePercent = Number.isFinite(rawComm) ? Math.min(50, Math.max(0, Math.round(rawComm))) : 10;
  const rawFee = Number(ctrl?.monthlyFeeBdt);
  const monthlyFeeBdt = Number.isFinite(rawFee) ? Math.max(0, Math.round(rawFee)) : 0;

  const rawExpiry = typeof ctrl?.expiresAt === 'string' && ctrl.expiresAt.trim() ? ctrl.expiresAt.trim() : null;
  const expiresMs = rawExpiry ? Date.parse(rawExpiry) : NaN;
  const hasValidExpiry = Number.isFinite(expiresMs);
  const nowMs = Date.now();
  const autoExpired = Boolean(hasValidExpiry && expiresMs <= nowMs);
  const manualLocked = Boolean(ctrl?.locked);
  const rawBilling = ctrl?.billingStatus;
  const isPendingApproval = !manualLocked && !autoExpired && rawBilling === 'pending_approval';
  const billingStatus: VendorBillingStatus = manualLocked || rawBilling === 'locked'
    ? 'locked'
    : autoExpired || rawBilling === 'expired'
      ? 'expired'
      : rawBilling === 'pending_approval'
        ? 'pending_approval'
        : rawBilling === 'past_due'
          ? 'past_due'
          : 'active';
  const locked = manualLocked || autoExpired || isPendingApproval || billingStatus === 'locked' || billingStatus === 'expired';
  const daysRemaining = hasValidExpiry ? Math.ceil((expiresMs - nowMs) / 86400000) : null;
  const lockReason = manualLocked || rawBilling === 'locked'
    ? (ctrl?.lockReason || '').trim() || 'কোম্পানির সাথে যোগাযোগ করুন'
    : autoExpired || rawBilling === 'expired'
      ? 'অ্যাক্সেসের মেয়াদ শেষ হওয়ায় শপটি স্বয়ংক্রিয়ভাবে লক করা হয়েছে। পুনরায় চালু করতে কোম্পানির সাথে যোগাযোগ করুন।'
      : isPendingApproval
        ? 'পেমেন্ট ও সুপার অ্যাডমিন অনুমোদন এখনো পেন্ডিং রয়েছে। শপ চালু করতে কোম্পানির সাথে যোগাযোগ করুন।'
        : '';
  return {
    locked,
    manualLocked,
    autoExpired,
    isPendingApproval,
    accessMode,
    planTier,
    billingStatus,
    commissionRatePercent,
    monthlyFeeBdt,
    paidUntilNote: typeof ctrl?.paidUntilNote === 'string' ? ctrl.paidUntilNote : '',
    approvedAt: typeof ctrl?.approvedAt === 'string' ? ctrl.approvedAt : null,
    expiresAt: hasValidExpiry ? new Date(expiresMs).toISOString() : null,
    daysRemaining,
    lockReason,
    lockedAt: ctrl?.lockedAt || (autoExpired && hasValidExpiry ? new Date(expiresMs).toISOString() : null),
    leaseNote: typeof ctrl?.leaseNote === 'string' ? ctrl.leaseNote : '',
    customDomain: typeof ctrl?.customDomain === 'string' ? ctrl.customDomain : '',
  };
}

export async function setVendorControlPatch(
  vendorId: number,
  patch: Partial<VendorControlEntry>,
  actorUid = 'system',
): Promise<VendorControlEntry> {
  const map = await getVendorControlMap();
  const prev = map[String(vendorId)] || {
    locked: false,
    lockReason: '',
    lockedAt: null,
    lockedByUid: '',
    accessMode: 'permanent' as VendorAccessMode,
    expiresAt: null,
    leaseNote: '',
    customDomain: '',
    updatedAt: '',
  };
  const now = new Date().toISOString();
  const nextLocked = patch.locked !== undefined ? Boolean(patch.locked) : Boolean(prev.locked);
  const entry: VendorControlEntry = {
    ...prev,
    ...patch,
    locked: nextLocked,
    lockReason:
      patch.locked !== undefined
        ? nextLocked
          ? String(patch.lockReason ?? prev.lockReason ?? '').trim() || 'কোম্পানির সাথে যোগাযোগ করুন'
          : ''
        : patch.lockReason !== undefined
          ? String(patch.lockReason).trim()
          : prev.lockReason || '',
    lockedAt:
      patch.locked !== undefined ? (nextLocked ? now : null) : prev.lockedAt || null,
    lockedByUid:
      patch.locked !== undefined ? (nextLocked ? actorUid : '') : prev.lockedByUid || '',
    updatedAt: now,
  };
  map[String(vendorId)] = entry;
  await kvSet(KV_KEYS.VENDOR_CONTROLS, map, 'Vendor Access & Lock Controls', actorUid);
  return entry;
}

export async function setVendorLock(
  vendorId: number,
  locked: boolean,
  actorUid = 'system',
  lockReason = '',
  extra?: { village?: string; bazar?: string; thana?: string; area?: string; district?: string },
): Promise<VendorControlEntry> {
  return setVendorControlPatch(
    vendorId,
    {
      locked,
      lockReason: locked ? lockReason.trim() || 'কোম্পানির সাথে যোগাযোগ করুন' : '',
      ...(extra?.village !== undefined ? { village: extra.village } : {}),
      ...(extra?.bazar !== undefined ? { bazar: extra.bazar } : {}),
      ...(extra?.thana !== undefined ? { thana: extra.thana } : {}),
      ...(extra?.area !== undefined ? { area: extra.area } : {}),
      ...(extra?.district !== undefined ? { district: extra.district } : {}),
    },
    actorUid,
  );
}

export async function getVendorEvents(): Promise<VendorEventEntry[]> {
  const items = await kvGet<VendorEventEntry[]>(KV_KEYS.VENDOR_EVENTS, []);
  return Array.isArray(items) ? items : [];
}

export async function pushVendorEvent(
  event: Omit<VendorEventEntry, 'id' | 'createdAt'>,
): Promise<VendorEventEntry> {
  const existing = await getVendorEvents();
  const entry: VendorEventEntry = {
    ...event,
    id: `ve-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    createdAt: new Date().toISOString(),
  };
  const updated = [entry, ...existing].slice(0, 250);
  await kvSet(KV_KEYS.VENDOR_EVENTS, updated, 'Vendor Activity History', event.actorUid);
  return entry;
}

export async function resolveVendorDeleteRequestEvent(
  eventId: string,
  decision: 'approved' | 'rejected',
  actorUid: string,
  resolutionNote = '',
): Promise<{ ok: true; event: VendorEventEntry } | { ok: false; code: 'NOT_FOUND' | 'ALREADY_RESOLVED'; event?: VendorEventEntry }> {
  const existing = await getVendorEvents();
  const idx = existing.findIndex((e) => e.id === eventId && e.eventType === 'vendor.delete_request');
  if (idx === -1) return { ok: false, code: 'NOT_FOUND' };
  const target = existing[idx];
  if (target.status === 'approved' || target.status === 'rejected') {
    return { ok: false, code: 'ALREADY_RESOLVED', event: target };
  }
  const now = new Date().toISOString();
  const updatedTarget: VendorEventEntry = {
    ...target,
    status: decision,
    resolutionNote: resolutionNote.trim().slice(0, 240),
    resolvedAt: now,
    resolvedByUid: actorUid,
  };
  const nextList = [...existing];
  nextList[idx] = updatedTarget;
  await kvSet(KV_KEYS.VENDOR_EVENTS, nextList, 'Vendor Activity History', actorUid);
  return { ok: true, event: updatedTarget };
}

export interface Ui3dConfig {
  enabled: boolean;
  intensity: 'subtle' | 'medium' | 'bold';
  applyToServiceIcons: boolean;
  applyToCards: boolean;
  applyToHero: boolean;
  updatedAt: string;
  updatedByUid: string;
}

export const DEFAULT_UI_3D_CONFIG: Ui3dConfig = {
  enabled: false,
  intensity: 'medium',
  applyToServiceIcons: true,
  applyToCards: true,
  applyToHero: true,
  updatedAt: '',
  updatedByUid: 'system',
};

export async function getUi3dConfig(): Promise<Ui3dConfig> {
  const stored = await kvGet<Partial<Ui3dConfig>>(KV_KEYS.UI_3D_CONFIG, {});
  const intensity =
    stored.intensity === 'subtle' || stored.intensity === 'medium' || stored.intensity === 'bold'
      ? stored.intensity
      : 'medium';
  return {
    enabled: Boolean(stored.enabled),
    intensity,
    applyToServiceIcons: stored.applyToServiceIcons !== false,
    applyToCards: stored.applyToCards !== false,
    applyToHero: stored.applyToHero !== false,
    updatedAt: typeof stored.updatedAt === 'string' ? stored.updatedAt : '',
    updatedByUid: typeof stored.updatedByUid === 'string' ? stored.updatedByUid : 'system',
  };
}

export async function saveUi3dConfig(
  patch: Partial<Ui3dConfig>,
  actorUid = 'system',
): Promise<Ui3dConfig> {
  const current = await getUi3dConfig();
  const intensity =
    patch.intensity === 'subtle' || patch.intensity === 'medium' || patch.intensity === 'bold'
      ? patch.intensity
      : current.intensity;
  const next: Ui3dConfig = {
    enabled: typeof patch.enabled === 'boolean' ? patch.enabled : current.enabled,
    intensity,
    applyToServiceIcons:
      typeof patch.applyToServiceIcons === 'boolean' ? patch.applyToServiceIcons : current.applyToServiceIcons,
    applyToCards: typeof patch.applyToCards === 'boolean' ? patch.applyToCards : current.applyToCards,
    applyToHero: typeof patch.applyToHero === 'boolean' ? patch.applyToHero : current.applyToHero,
    updatedAt: new Date().toISOString(),
    updatedByUid: actorUid,
  };
  await kvSet(KV_KEYS.UI_3D_CONFIG, next, 'Super Admin 3D Interface Controls', actorUid);
  return next;
}
