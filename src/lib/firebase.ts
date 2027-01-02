import { initializeApp, getApps, getApp, deleteApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  updatePassword,
  updateProfile,
  setPersistence,
  inMemoryPersistence,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const googleAuthProvider = new GoogleAuthProvider();

export const signInWithGoogle = () => signInWithPopup(auth, googleAuthProvider);
export const logOut = () => {
  clearSuperAdminMfaToken();
  return signOut(auth);
};

/**
 * Standard email/password registration on primary Firebase Auth instance.
 */
export async function signUpWithEmailPassword(
  email: string,
  password: string,
  displayName?: string,
): Promise<{ uid: string; idToken: string }> {
  const cred = await createUserWithEmailAndPassword(auth, email, password);
  if (displayName && displayName.trim()) {
    await updateProfile(cred.user, { displayName: displayName.trim() }).catch(() => {});
  }
  const idToken = await cred.user.getIdToken(true);
  return { uid: cred.user.uid, idToken };
}

/**
 * Sign in existing email/password member.
 */
export async function signInWithEmailPassword(email: string, password: string) {
  return signInWithEmailAndPassword(auth, email, password);
}

/**
 * Isolated Assisted Signup ("অ্যাকাউন্ট খুলুন"):
 * Uses an ephemeral secondary Firebase app with in-memory persistence and immediately signs out
 * & deletes the temporary app so the logged-in creator's active session & localStorage NEVER break or leak.
 */
export async function createAssistedFirebaseAccount(
  email: string,
  password: string,
  displayName?: string,
): Promise<{ uid: string }> {
  const isolatedName = `prachin_assisted_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const tempApp = initializeApp(firebaseConfig, isolatedName);
  const tempAuth = getAuth(tempApp);
  try {
    await setPersistence(tempAuth, inMemoryPersistence);
    const cred = await createUserWithEmailAndPassword(tempAuth, email, password);
    if (displayName && displayName.trim()) {
      await updateProfile(cred.user, { displayName: displayName.trim() }).catch(() => {});
    }
    return { uid: cred.user.uid };
  } finally {
    await signOut(tempAuth).catch(() => {});
    await deleteApp(tempApp).catch(() => {});
  }
}

/**
 * Update currently logged-in Firebase user's password cleanly.
 */
export async function updateCurrentUserPassword(newPassword: string): Promise<boolean> {
  await auth.authStateReady();
  if (!auth.currentUser) return false;
  await updatePassword(auth.currentUser, newPassword);
  return true;
}

let inMemoryGateToken = '';
let inMemorySuperAdminMfaToken = '';

export function setInMemorySuperAdminMfaToken(token: string): void {
  inMemorySuperAdminMfaToken = String(token || '').trim();
}

export function getSuperAdminMfaToken(): string {
  return inMemorySuperAdminMfaToken;
}

export function clearSuperAdminMfaToken(): void {
  inMemorySuperAdminMfaToken = '';
}

export function getClientDeviceId(): string {
  try {
    if (typeof window === 'undefined') return 'server';
    let deviceId = localStorage.getItem('prachin_device_id') || '';
    if (!deviceId) {
      deviceId = `dev_${Math.random().toString(36).slice(2, 12)}`;
      localStorage.setItem('prachin_device_id', deviceId);
    }
    return deviceId;
  } catch {
    return 'mobile_web';
  }
}

export function setInMemoryGateToken(token: string): void {
  inMemoryGateToken = String(token || '').trim();
  try {
    if (typeof window !== 'undefined') {
      localStorage.removeItem('prachin_gate_session');
    }
  } catch {
    // ignore storage errors
  }
}

export function getSavedGateToken(): string {
  // Always purge any legacy 7-day persisted localStorage token so QR scans cannot auto-open an account
  try {
    if (typeof window !== 'undefined') {
      localStorage.removeItem('prachin_gate_session');
    }
  } catch {
    // ignore storage errors
  }
  return inMemoryGateToken;
}

export async function authFetch(input: string, init: RequestInit = {}): Promise<Response> {
  await auth.authStateReady();
  const user = auth.currentUser;
  const headers = new Headers(init.headers);
  if (user) {
    const token = await user.getIdToken();
    headers.set('Authorization', `Bearer ${token}`);
    if (inMemorySuperAdminMfaToken && !headers.has('X-Super-Admin-Mfa')) {
      headers.set('X-Super-Admin-Mfa', inMemorySuperAdminMfaToken);
    }
  } else {
    const gateToken = getSavedGateToken();
    if (!gateToken) {
      throw new Error('অনুগ্রহ করে আগে সাইন ইন করুন।');
    }
    headers.set('x-gate-token', gateToken);
    headers.set('x-device-id', getClientDeviceId());
  }
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return fetch(input, { ...init, headers });
}

export async function optionalAuthFetch(input: string, init: RequestInit = {}): Promise<Response> {
  await auth.authStateReady();
  const user = auth.currentUser;
  const headers = new Headers(init.headers);
  if (user) {
    const token = await user.getIdToken();
    headers.set('Authorization', `Bearer ${token}`);
    if (inMemorySuperAdminMfaToken && !headers.has('X-Super-Admin-Mfa')) {
      headers.set('X-Super-Admin-Mfa', inMemorySuperAdminMfaToken);
    }
  } else {
    const gateToken = getSavedGateToken();
    if (gateToken) {
      headers.set('x-gate-token', gateToken);
      headers.set('x-device-id', getClientDeviceId());
    }
  }
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return fetch(input, { ...init, headers });
}
