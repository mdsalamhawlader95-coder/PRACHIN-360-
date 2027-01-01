import { kvGet, kvSet, KV_KEYS } from '../lib/kvStore.ts';
import { logPlatformAudit } from './saas/tenantContext.ts';

export type SessionState = 'ACTIVE' | 'PENDING_HANDOFF_OTP' | 'LOCKED_BOTH';
export type DevicePlatform = 'mobile' | 'desktop' | 'tablet';

export interface DeviceSessionRecord {
  deviceId: string;
  platform: DevicePlatform;
  ipHash: string;
  lastSeenAt: string;
  state: SessionState;
  otpCode?: string;
  otpExpiresAt?: number;
  failedAttempts: number;
}

export interface AccountSessionState {
  uid: string;
  primaryDeviceId?: string;
  sessions: Record<string, DeviceSessionRecord>;
  globalState: SessionState;
  lockedAt?: string;
  lockReason?: string;
}

export async function getAccountSessionState(uid: string): Promise<AccountSessionState> {
  const store = await kvGet<Record<string, AccountSessionState>>('sys.cross_device_sessions', {});
  return store[uid] || {
    uid,
    sessions: {},
    globalState: 'ACTIVE',
  };
}

export async function saveAccountSessionState(state: AccountSessionState, actorUid: string): Promise<void> {
  const store = await kvGet<Record<string, AccountSessionState>>('sys.cross_device_sessions', {});
  store[state.uid] = state;
  await kvSet('sys.cross_device_sessions', store, 'Cross-device session update', actorUid);
}

export async function registerDeviceLogin(
  uid: string,
  deviceId: string,
  platform: DevicePlatform,
  ip: string,
  actorUid: string,
): Promise<{ status: SessionState; messageBn: string }> {
  const accountState = await getAccountSessionState(uid);
  const now = new Date().toISOString();

  // Check if locked
  if (accountState.globalState === 'LOCKED_BOTH') {
    return {
      status: 'LOCKED_BOTH',
      messageBn: 'আপনার অ্যাকাউন্টটি দ্বৈত ডিভাইস নিরাপত্তার কারণে লক করা হয়েছে। সুপার অ্যাডমিনের অনুমতি নিন।',
    };
  }

  const existingDevice = accountState.sessions[deviceId];
  const activeDevices = Object.values(accountState.sessions).filter((s) => s.state === 'ACTIVE');

  if (activeDevices.length > 0 && !existingDevice && !accountState.primaryDeviceId) {
    accountState.primaryDeviceId = activeDevices[0].deviceId;
  }

  // If another device is already active and this is a new/secondary device trying to log in
  if (activeDevices.length > 0 && (!existingDevice || existingDevice.state !== 'ACTIVE')) {
    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    accountState.sessions[deviceId] = {
      deviceId,
      platform,
      ipHash: Buffer.from(ip).toString('base64').slice(0, 16),
      lastSeenAt: now,
      state: 'PENDING_HANDOFF_OTP',
      otpCode: otp,
      otpExpiresAt: Date.now() + 5 * 60 * 1000,
      failedAttempts: 0,
    };
    accountState.globalState = 'PENDING_HANDOFF_OTP';
    await saveAccountSessionState(accountState, actorUid);

    await logPlatformAudit({
      actorUid: uid,
      eventType: 'auth.cross_device.handoff_otp_sent',
      resourceType: 'device_session',
      resourceId: deviceId,
      summary: `Secondary device ${deviceId} requested login while primary session is active. In-app handoff OTP dispatched.`,
      metadata: { platform, deviceId },
    });

    return {
      status: 'PENDING_HANDOFF_OTP',
      messageBn: 'আপনার প্রধান ডিভাইসে একটি ইন-অ্যাপ ওটিপি পাঠানো হয়েছে। সেটি দিয়ে লগইন নিশ্চিত করুন।',
    };
  }

  // Normal login
  accountState.sessions[deviceId] = {
    deviceId,
    platform,
    ipHash: Buffer.from(ip).toString('base64').slice(0, 16),
    lastSeenAt: now,
    state: 'ACTIVE',
    failedAttempts: 0,
  };
  if (!accountState.primaryDeviceId) {
    accountState.primaryDeviceId = deviceId;
  }
  accountState.globalState = 'ACTIVE';
  await saveAccountSessionState(accountState, actorUid);

  return {
    status: 'ACTIVE',
    messageBn: 'লগইন সফল হয়েছে।',
  };
}

export async function verifyHandoffOtp(
  uid: string,
  deviceId: string,
  otpCode: string,
  actorUid: string,
): Promise<{ success: boolean; locked?: boolean; messageBn: string }> {
  const accountState = await getAccountSessionState(uid);
  const dev = accountState.sessions[deviceId];

  if (!dev || dev.state !== 'PENDING_HANDOFF_OTP') {
    return { success: false, messageBn: 'কোনো অপেক্ষমাণ ওটিপি সেশন পাওয়া যায়নি।' };
  }

  if (Date.now() > (dev.otpExpiresAt || 0)) {
    return { success: false, messageBn: 'ওটিপির মেয়াদ শেষ হয়ে গেছে।' };
  }

  if (dev.otpCode !== otpCode) {
    dev.failedAttempts += 1;
    if (dev.failedAttempts >= 3) {
      accountState.globalState = 'LOCKED_BOTH';
      Object.values(accountState.sessions).forEach((s) => (s.state = 'LOCKED_BOTH'));
      accountState.lockedAt = new Date().toISOString();
      accountState.lockReason = 'Excessive failed handoff OTP attempts across devices';
      await saveAccountSessionState(accountState, actorUid);

      await logPlatformAudit({
        actorUid: uid,
        eventType: 'auth.cross_device.dual_lockout',
        resourceType: 'device_session',
        resourceId: deviceId,
        summary: `Dual lockout triggered for user ${uid} due to excessive failed handoff OTP attempts.`,
      });

      return { success: false, locked: true, messageBn: 'অতিরিক্ত ভুল ওটিপি দেওয়ার কারণে উভয় ডিভাইস লক করা হয়েছে।' };
    }
    await saveAccountSessionState(accountState, actorUid);
    return { success: false, messageBn: 'ওটিপি মেলেনি। আবার চেষ্টা করুন।' };
  }

  // Success
  dev.state = 'ACTIVE';
  delete dev.otpCode;
  delete dev.otpExpiresAt;
  accountState.globalState = 'ACTIVE';
  await saveAccountSessionState(accountState, actorUid);

  await logPlatformAudit({
    actorUid: uid,
    eventType: 'auth.cross_device.handoff_success',
    resourceType: 'device_session',
    resourceId: deviceId,
    summary: `Secondary device ${deviceId} successfully verified via in-app handoff OTP.`,
  });

  return { success: true, messageBn: 'ডিভাইস ভেরিফিকেশন সফল হয়েছে।' };
}

export async function adminUnlockDevices(uid: string, adminUid: string): Promise<void> {
  const accountState = await getAccountSessionState(uid);
  accountState.globalState = 'ACTIVE';
  Object.values(accountState.sessions).forEach((s) => (s.state = 'ACTIVE'));
  delete accountState.lockedAt;
  delete accountState.lockReason;
  await saveAccountSessionState(accountState, adminUid);

  await logPlatformAudit({
    actorUid: adminUid,
    eventType: 'admin.cross_device.unlock',
    resourceType: 'user_account',
    resourceId: uid,
    summary: `Super Admin unlocked dual-locked sessions for user ${uid}.`,
  });
}
