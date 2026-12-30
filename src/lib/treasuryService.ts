import { kvGet, kvSet, KV_KEYS } from './kvStore.ts';
import { sanitizeChatLogoUrl } from './chatThemes.ts';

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

export async function debitTreasuryPoints(points: number, actorUid: string): Promise<{ ok: boolean; remaining: number }> {
  const clean = Math.max(0, Math.round(Number(points) || 0));
  if (clean <= 0) {
    const cur = await getCompanyTreasury();
    return { ok: true, remaining: cur.balancePoints };
  }
  const cur = await getCompanyTreasury();
  if (cur.balancePoints < clean) {
    return { ok: false, remaining: cur.balancePoints };
  }
  const nextBalance = cur.balancePoints - clean;
  const updated = await saveCompanyTreasury({ balancePoints: nextBalance }, actorUid);
  return { ok: true, remaining: updated.balancePoints };
}

export async function creditTreasuryPoints(points: number, actorUid: string): Promise<number> {
  const clean = Math.max(0, Math.round(Number(points) || 0));
  if (clean <= 0) {
    const cur = await getCompanyTreasury();
    return cur.balancePoints;
  }
  const cur = await getCompanyTreasury();
  const nextBalance = cur.balancePoints + clean;
  const updated = await saveCompanyTreasury({ balancePoints: nextBalance }, actorUid);
  return updated.balancePoints;
}

export async function saveCompanyTreasury(patch: Partial<CompanyTreasuryState>, actorUid: string): Promise<CompanyTreasuryState> {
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

export async function debitCompanyTreasury(points: number, actorUid: string): Promise<{ ok: boolean; remaining: number }> {
  const clean = Math.max(0, Math.round(Number(points) || 0));
  if (clean <= 0) {
    const cur = await getCompanyTreasury();
    return { ok: true, remaining: cur.balancePoints };
  }
  const cur = await getCompanyTreasury();
  if (cur.balancePoints < clean) {
    return { ok: false, remaining: cur.balancePoints };
  }
  const nextBalance = cur.balancePoints - clean;
  const updated = await saveCompanyTreasury({ balancePoints: nextBalance }, actorUid);
  return { ok: true, remaining: updated.balancePoints };
}

export async function creditCompanyTreasury(points: number, actorUid: string): Promise<number> {
  const clean = Math.max(0, Math.round(Number(points) || 0));
  if (clean <= 0) {
    const cur = await getCompanyTreasury();
    return cur.balancePoints;
  }
  const cur = await getCompanyTreasury();
  const nextBalance = cur.balancePoints + clean;
  const updated = await saveCompanyTreasury({ balancePoints: nextBalance }, actorUid);
  return updated.balancePoints;
}

export interface SmartFamilyCardEntry {
  userUid: string;
  companyUserId: string;
  smartCardNumber: string;
  qrToken: string;
  cardStatus: 'active' | 'blocked' | 'expired';
  tier: 'standard' | 'family' | 'vip';
  creditLimitPoints: number;
  issuedAt: string;
}

export async function ensureSmartCardForUser(userUid: string, companyUserId: string, actorUid = 'system'): Promise<SmartFamilyCardEntry> {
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
