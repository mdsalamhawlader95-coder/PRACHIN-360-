export type RoleType = 'customer' | 'super_admin';
export type OtpChannel = 'gmail' | 'whatsapp';

export async function loginWithGmail(idToken: string, role: RoleType = 'customer') {
  const endpoint = role === 'super_admin' ? '/api/auth/admin/gmail' : '/api/auth/customer/gmail';
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ idToken, role }),
  });
  if (!res.ok) throw new Error('Gmail login failed');
  return res.json();
}

export async function registerPermanentCustomerAccount(input: {
  name: string;
  phone: string;
  password: string;
}) {
  if (!input.password || input.password.trim().length < 6) {
    throw new Error('অন্তত ৬ অক্ষরের একটি পাসওয়ার্ড দিন।');
  }
  const res = await fetch('/api/auth/customer/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: input.name.trim() || 'হাকিম কবিরাজ আব্দুস সালাম',
      phone: input.phone.trim(),
      password: input.password,
      accountId: `PC-CUS-${Math.floor(100000 + Math.random() * 900000)}`,
    }),
  });
  if (!res.ok) throw new Error('Customer account creation failed');
  return res.json() as Promise<{ accountId: string; name: string; phone: string; token: string }>;
}

export async function requestGateOtp(payload: {
  accountIdOrGmail: string;
  channel: OtpChannel;
  purpose: 'launch' | 'update';
  targetVersion: string;
}) {
  const res = await fetch('/api/gate/request-otp', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error('OTP request failed');
  return res.json() as Promise<{ challengeId: string }>;
}

export async function verifyGateOtp(challengeId: string, otpCode: string) {
  const res = await fetch('/api/gate/verify-otp', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ challengeId, otpCode }),
  });
  if (!res.ok) throw new Error('OTP verification failed');
  return res.json();
}

export async function checkForLiveUpdate(currentVersion: string, manual = false) {
  if (manual && 'serviceWorker' in navigator) {
    const reg = await navigator.serviceWorker.getRegistration();
    reg?.active?.postMessage({ type: 'CHECK_UPDATE' });
  }
  const res = await fetch(`/api/app/version?current=${encodeURIComponent(currentVersion)}`);
  if (!res.ok) return { hasUpdate: false };
  return res.json();
}

/**
 * Brief 1-2 second splash & device-recognition gate before proceeding to app or login.
 * Never embeds hardcoded passwords in client APK bundles.
 */
export function runBriefLoginGate(onDone: (route: 'app' | 'login') => void) {
  const MAX_LOGIN_MS = 1800; // 1.8 seconds
  try {
    localStorage.removeItem('prachin_gate_session');
  } catch {
    // ignore storage errors
  }
  const timer = window.setTimeout(() => {
    onDone('login');
  }, MAX_LOGIN_MS);

  return () => window.clearTimeout(timer);
}
