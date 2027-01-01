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
  const res = await fetch('/api/auth/customer/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: input.name || 'হাকিম কবিরাজ আব্দুস সালাম',
      phone: input.phone || '01800000000',
      password: input.password || '1234',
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
