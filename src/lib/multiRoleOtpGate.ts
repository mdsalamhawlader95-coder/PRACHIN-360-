import { kvGet, kvSet, KV_KEYS } from '../lib/kvStore.ts';
import { logPlatformAudit } from './saas/tenantContext.ts';

export type UserRole = 'customer' | 'user' | 'marketing' | 'owner' | 'divisional' | 'super_admin';
export type OtpChannel = 'whatsapp' | 'gmail' | 'sms' | 'totp';

export interface RoleOtpPolicyConfig {
  role: UserRole;
  allowedChannels: OtpChannel[];
  defaultChannel: OtpChannel;
  requiresBiometric: boolean;
  requiresPasskey: boolean;
  maxDailyTransferLimit: number;
  maxPerTxLimit: number;
}

export const DEFAULT_ROLE_OTP_POLICIES: Record<UserRole, RoleOtpPolicyConfig> = {
  customer: {
    role: 'customer',
    allowedChannels: ['sms', 'gmail'],
    defaultChannel: 'sms',
    requiresBiometric: false,
    requiresPasskey: false,
    maxDailyTransferLimit: 25000,
    maxPerTxLimit: 10000,
  },
  user: {
    role: 'user',
    allowedChannels: ['sms', 'gmail'],
    defaultChannel: 'sms',
    requiresBiometric: false,
    requiresPasskey: false,
    maxDailyTransferLimit: 50000,
    maxPerTxLimit: 20000,
  },
  marketing: {
    role: 'marketing',
    allowedChannels: ['whatsapp', 'gmail'],
    defaultChannel: 'whatsapp',
    requiresBiometric: false,
    requiresPasskey: false,
    maxDailyTransferLimit: 100000,
    maxPerTxLimit: 50000,
  },
  divisional: {
    role: 'divisional',
    allowedChannels: ['whatsapp', 'gmail', 'totp'],
    defaultChannel: 'whatsapp',
    requiresBiometric: true,
    requiresPasskey: true,
    maxDailyTransferLimit: 10000000,
    maxPerTxLimit: 2000000,
  },
  owner: {
    role: 'owner',
    allowedChannels: ['whatsapp', 'gmail', 'totp'],
    defaultChannel: 'whatsapp',
    requiresBiometric: true,
    requiresPasskey: true,
    maxDailyTransferLimit: 50000000,
    maxPerTxLimit: 10000000,
  },
  super_admin: {
    role: 'super_admin',
    allowedChannels: ['whatsapp', 'gmail', 'totp'],
    defaultChannel: 'whatsapp',
    requiresBiometric: true,
    requiresPasskey: true,
    maxDailyTransferLimit: 200000000,
    maxPerTxLimit: 50000000,
  },
};

export interface SuperAdminRoomConfig {
  roomId: string;
  iconName: string;
  labelBn: string;
  labelEn: string;
  routePath: string;
  enabled: boolean;
  requiredRole: UserRole;
}

export const DEFAULT_SUPER_ADMIN_ROOMS: SuperAdminRoomConfig[] = [
  { roomId: 'house_vault', iconName: 'Landmark', labelBn: 'কেন্দ্রীয় ট্রেজারি ও ভল্ট', labelEn: 'Central Treasury Vault', routePath: 'treasury', enabled: true, requiredRole: 'super_admin' },
  { roomId: 'owners_10', iconName: 'Users', labelBn: '১০ স্থায়ী পার্টনার অ্যাকাউন্ট', labelEn: '10 Permanent Partners', routePath: 'partners', enabled: true, requiredRole: 'super_admin' },
  { roomId: 'divisions_8', iconName: 'Building2', labelBn: '৮ বিভাগীয় অ্যাকাউন্ট', labelEn: '8 Divisional Accounts', routePath: 'divisions', enabled: true, requiredRole: 'super_admin' },
  { roomId: 'rooms_registry', iconName: 'Layers', labelBn: 'হাউস অ্যান্ড রুমস ক্যাটালগ', labelEn: 'House & Rooms Registry', routePath: 'rooms', enabled: true, requiredRole: 'super_admin' },
  { roomId: 'otp_policies', iconName: 'ShieldCheck', labelBn: 'মাল্টি-রোল ওটিপি পলিসি গেট', labelEn: 'Multi-Role OTP Gate', routePath: 'otp_policy', enabled: true, requiredRole: 'super_admin' },
  { roomId: 'biometrics', iconName: 'Camera', labelBn: 'মাদার অ্যাকাউন্ট বায়োমেট্রিক', labelEn: 'Mother-Account Biometrics', routePath: 'biometrics', enabled: true, requiredRole: 'super_admin' },
  { roomId: 'audit_logs', iconName: 'History', labelBn: 'সিকিউরিটি ও অডিট লগ', labelEn: 'Security & Audit Logs', routePath: 'audit', enabled: true, requiredRole: 'super_admin' },
];

export async function getRoleOtpPolicies(): Promise<Record<UserRole, RoleOtpPolicyConfig>> {
  const stored = await kvGet<Record<UserRole, RoleOtpPolicyConfig>>(KV_KEYS.ROLE_OTP_POLICIES || 'sys.role_otp_policies', DEFAULT_ROLE_OTP_POLICIES);
  return { ...DEFAULT_ROLE_OTP_POLICIES, ...(stored || {}) };
}

export async function saveRoleOtpPolicy(role: UserRole, patch: Partial<RoleOtpPolicyConfig>, actorUid: string): Promise<Record<UserRole, RoleOtpPolicyConfig>> {
  const policies = await getRoleOtpPolicies();
  if (!policies[role]) {
    throw new Error(`Invalid role: ${role}`);
  }
  policies[role] = { ...policies[role], ...patch };
  await kvSet(KV_KEYS.ROLE_OTP_POLICIES || 'sys.role_otp_policies', policies, 'Role OTP Policy Update', actorUid);
  await logPlatformAudit({
    actorUid,
    eventType: 'admin.role_otp_policy.update',
    resourceType: 'role_otp_policy',
    resourceId: role,
    summary: `Updated OTP policy for role ${role}`,
    metadata: policies[role] as unknown as Record<string, unknown>,
  });
  return policies;
}

export async function getSuperAdminRooms(): Promise<SuperAdminRoomConfig[]> {
  const stored = await kvGet<SuperAdminRoomConfig[]>(KV_KEYS.SUPER_ADMIN_ROOMS || 'sys.super_admin_rooms', DEFAULT_SUPER_ADMIN_ROOMS);
  return stored && Array.isArray(stored) && stored.length > 0 ? stored : DEFAULT_SUPER_ADMIN_ROOMS;
}

export async function saveSuperAdminRooms(rooms: SuperAdminRoomConfig[], actorUid: string): Promise<SuperAdminRoomConfig[]> {
  await kvSet(KV_KEYS.SUPER_ADMIN_ROOMS || 'sys.super_admin_rooms', rooms, 'Super Admin House & Rooms Update', actorUid);
  await logPlatformAudit({
    actorUid,
    eventType: 'admin.super_admin_rooms.update',
    resourceType: 'super_admin_rooms',
    resourceId: 'registry',
    summary: `Updated Super Admin House & Rooms registry (${rooms.length} rooms)`,
    metadata: { count: rooms.length },
  });
  return rooms;
}
