import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  Phone,
  ShieldCheck,
  User,
  UserPlus,
} from 'lucide-react';
import { getClientDeviceId, setInMemoryGateToken } from '../lib/firebase.ts';

export interface GateUserSessionInfo {
  uid: string;
  displayName: string;
  phone: string;
  email: string;
  companyUserId: string;
  referralCard4x4?: string;
  walletBalance: number;
  availablePoints: number;
  earnedPoints: number;
  workPoints: number;
  balanceDisplayAllowed?: boolean;
  balanceDisplayReason?: string;
  cardVerified: boolean;
}

interface BkashLoginGateProps {
  themeColor: string;
  accentHex: string;
  appName: string;
  initialTab?: 'login' | 'register';
  companyRefId?: string;
  qrGuardMode?: 'company_signup' | 'customer_qr' | null;
  onUnlocked: (sessionToken: string, user: GateUserSessionInfo) => void;
  onAdminGoogleSignIn: () => void;
}

export function BkashLoginGate({
  themeColor,
  accentHex,
  appName,
  initialTab = 'login',
  companyRefId = '',
  qrGuardMode = null,
  onUnlocked,
  onAdminGoogleSignIn,
}: BkashLoginGateProps) {
  const [authTab, setAuthTab] = useState<'login' | 'register'>(initialTab);
  const [step, setStep] = useState<'credentials' | 'otp'>('credentials');

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [gmail, setGmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);

  const [challengeId, setChallengeId] = useState('');
  const [maskedGmail, setMaskedGmail] = useState('');
  const [stagingHint, setStagingHint] = useState('');
  const [smtpDelivered, setSmtpDelivered] = useState(false);
  const [otpCode, setOtpCode] = useState('');

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  const handleRequestOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    if (!phone.trim() || phone.trim().length < 4) {
      setError('সঠিক মোবাইল নম্বর বা অ্যাকাউন্ট আইডি লিখুন।');
      return;
    }
    if (!password || password.length < 6) {
      setError('অন্তত ৬ অক্ষরের পাসওয়ার্ড লিখুন।');
      return;
    }
    if (authTab === 'register' && (!gmail.trim() || !gmail.includes('@'))) {
      setError('OTP পাওয়ার জন্য আপনার সঠিক Gmail ঠিকানা লিখুন।');
      return;
    }

    setBusy(true);
    try {
      const res = await fetch('/api/auth/login-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: authTab,
          name: authTab === 'register' ? name.trim() : undefined,
          phone: phone.trim(),
          gmail: gmail.trim() || undefined,
          password,
          channel: 'gmail',
          referredByCode: authTab === 'register' && companyRefId ? companyRefId : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'মোবাইল নম্বর বা পাসওয়ার্ড যাচাই করা যায়নি।');
        return;
      }
      setChallengeId(data.challengeId);
      setMaskedGmail(data.maskedGmail || 'আপনার Gmail');
      setStagingHint(data.stagingOtpNotice ? String(data.stagingOtpNotice) : '');
      setSmtpDelivered(Boolean(data.smtpDelivered));
      setInfo(
        data.smtpDelivered
          ? `আপনার ${data.maskedGmail} ঠিকানায় ৬-সংখ্যার OTP কোড পাঠানো হয়েছে।`
          : `৬-সংখ্যার OTP চ্যালেঞ্জ তৈরি হয়েছে (${data.maskedGmail})।`,
      );
      setStep('otp');
    } catch {
      setError('সার্ভারের সাথে সংযোগ করা যায়নি। আবার চেষ্টা করুন।');
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const cleanOtp = otpCode.replace(/\D/g, '').slice(0, 6);
    if (cleanOtp.length !== 6) {
      setError('৬-সংখ্যার OTP কোডটি সম্পূর্ণ লিখুন।');
      return;
    }

    setBusy(true);
    try {
      const deviceId = getClientDeviceId();
      const platform = window.innerWidth < 1024 ? 'mobile' : 'desktop';

      const res = await fetch('/api/auth/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          challengeId,
          otp: cleanOtp,
          deviceId,
          platform,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.sessionToken) {
        setError(data.error || 'OTP কোডটি সঠিক নয়।');
        return;
      }
      // Strictly keep gate token in memory only (never persist to localStorage)
      setInMemoryGateToken(data.sessionToken);
      onUnlocked(data.sessionToken, data.user as GateUserSessionInfo);
    } catch {
      setError('OTP যাচাই করতে সমস্যা হয়েছে।');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="min-h-screen w-full flex flex-col justify-between bg-[#0b1220] text-slate-900"
      style={{ '--pcb-accent': accentHex } as React.CSSProperties}
    >
      {/* Top Band with Static PRACHIN Logo */}
      <div
        className="w-full pt-8 pb-16 px-4 text-white text-center relative overflow-hidden"
        style={{ background: themeColor }}
      >
        <div className="max-w-md mx-auto flex flex-col items-center gap-3 relative z-10">
          <div className="w-20 h-20 rounded-2xl overflow-hidden border-2 border-white/80 shadow-lg bg-[#0b1220]">
            <img
              src="/assets/prachin-logo-192.png"
              alt="Prachin 360 Logo"
              className="w-full h-full object-cover"
            />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight">
              {appName || 'Prachin Chat Book'}
            </h1>
            <p className="text-xs sm:text-sm text-white/90 mt-0.5">
              {qrGuardMode === 'company_signup'
                ? 'নতুন অ্যাকাউন্ট খুলুন'
                : qrGuardMode === 'customer_qr'
                  ? 'লগইন করুন অথবা নতুন অ্যাকাউন্ট খুলুন'
                  : 'নিরাপদ প্রবেশ'}
            </p>
          </div>
        </div>
      </div>

      {/* Main Overlapping bKash-Style Login Card */}
      <main className="flex-1 w-full max-w-md mx-auto -mt-10 px-4 pb-8 relative z-20">
        <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden">
          {step === 'credentials' ? (
            <div className="p-5 sm:p-6 space-y-5">
              {qrGuardMode === 'company_signup' && (
                <div className="rounded-xl bg-sky-50 border border-sky-200 px-3 py-2 text-xs text-sky-950 font-semibold flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-sky-700 shrink-0" />
                  <span>শুধু নতুন অ্যাকাউন্ট খুলুন।</span>
                </div>
              )}
              {qrGuardMode === 'customer_qr' && (
                <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-950 font-semibold flex items-center gap-2">
                  <Lock className="w-4 h-4 text-rose-700 shrink-0" />
                  <span>লগইন করুন অথবা নতুন অ্যাকাউন্ট খুলুন।</span>
                </div>
              )}
              {/* Only Two Clear Options */}
              <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-2xl">
                <button
                  type="button"
                  onClick={() => {
                    setAuthTab('login');
                    setError('');
                  }}
                  className={`py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-all flex items-center justify-center gap-1.5 ${
                    authTab === 'login'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                  style={authTab === 'login' ? { color: accentHex } : undefined}
                >
                  <ShieldCheck className="w-4 h-4" />
                  লগইন করুন
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthTab('register');
                    setError('');
                  }}
                  className={`py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-all flex items-center justify-center gap-1.5 ${
                    authTab === 'register'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                  style={authTab === 'register' ? { color: accentHex } : undefined}
                >
                  <UserPlus className="w-4 h-4" />
                  নতুন অ্যাকাউন্ট খুলুন
                </button>
              </div>

              {!qrGuardMode && (
                <div className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2 text-[11.5px] text-slate-700 font-medium">
                  মোবাইল নম্বর, পাসওয়ার্ড ও ৬-সংখ্যার Gmail OTP দিয়ে প্রবেশ করুন।
                </div>
              )}

              {error && (
                <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-semibold text-rose-800">
                  {error}
                </div>
              )}

              <form onSubmit={handleRequestOtp} className="space-y-3.5">
                {authTab === 'register' && (
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      আপনার নাম
                    </label>
                    <div className="relative flex items-center">
                      <User className="w-4 h-4 text-slate-400 absolute left-3.5" />
                      <input
                        type="text"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="আপনার পূর্ণ নাম"
                        className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2"
                        required
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    যোগাযোগের নম্বর / মোবাইল নম্বর
                  </label>
                  <div className="relative flex items-center">
                    <Phone className="w-4 h-4 text-slate-400 absolute left-3.5" />
                    <input
                      type="text"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="আপনার নম্বর লিখুন"
                      className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-mono focus:outline-none focus:ring-2"
                      required
                    />
                  </div>
                </div>

                {authTab === 'register' && (
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Gmail ঠিকানা (৬-সংখ্যার OTP-র জন্য)
                    </label>
                    <div className="relative flex items-center">
                      <Mail className="w-4 h-4 text-slate-400 absolute left-3.5" />
                      <input
                        type="email"
                        value={gmail}
                        onChange={(e) => setGmail(e.target.value)}
                        placeholder="yourname@gmail.com"
                        className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2"
                        required
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    পাসওয়ার্ড (Password)
                  </label>
                  <div className="relative flex items-center">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3.5" />
                    <input
                      type={showPass ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="কমপক্ষে ৬ অক্ষরের পাসওয়ার্ড"
                      className="w-full pl-10 pr-10 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowPass((s) => !s)}
                      className="absolute right-3 text-slate-400 hover:text-slate-700"
                      aria-label="পাসওয়ার্ড দেখুন"
                    >
                      {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-3 rounded-xl text-white font-bold text-sm flex items-center justify-center gap-2 shadow-sm hover:opacity-95 disabled:opacity-60 transition-opacity"
                  style={{ background: themeColor }}
                >
                  <span>
                    {busy
                      ? 'যাচাই ও OTP পাঠানো হচ্ছে...'
                      : authTab === 'register'
                        ? 'অ্যাকাউন্ট তৈরি ও Gmail OTP পাঠান'
                        : 'পরবর্তী ধাপ (Gmail OTP পাঠান)'}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2 text-xs">
                <span className="text-slate-500">যোগাযোগের নম্বর: খালি</span>
                <button
                  type="button"
                  onClick={onAdminGoogleSignIn}
                  className="font-bold hover:underline"
                  style={{ color: accentHex }}
                >
                  Google সাইন-ইন
                </button>
              </div>
            </div>
          ) : (
            <div className="p-5 sm:p-6 space-y-5">
              <div className="flex items-center gap-3">
                <div
                  className="w-11 h-11 rounded-2xl flex items-center justify-center text-white shrink-0"
                  style={{ background: themeColor }}
                >
                  <KeyRound className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-extrabold text-slate-900">
                    Gmail ৬-সংখ্যার OTP যাচাই
                  </h2>
                  <p className="text-xs text-slate-500">
                    কোড পাঠানো হয়েছে: <strong className="font-mono">{maskedGmail}</strong>
                  </p>
                </div>
              </div>

              {info && (
                <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs font-medium text-emerald-900 flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>{info}</span>
                </div>
              )}

              {!smtpDelivered && (
                <div className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs text-amber-950 space-y-1">
                  <div className="font-bold flex items-center gap-1.5 text-amber-900">
                    <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                    <span>সার্ভারে জিমেইল SMTP সেট করা নেই</span>
                  </div>
                  <p className="text-[11px] text-amber-800 leading-relaxed">
                    সার্ভার পরিবেশে Gmail App Password (SMTP_USER ও SMTP_PASS) সক্রিয় না থাকায় সরাসরি আপনার Gmail ইনবক্সে ইমেইল পৌঁছায়নি।
                  </p>
                </div>
              )}

              <div className="rounded-xl bg-slate-100 p-2.5 text-center text-xs text-slate-700">
                <span>সুপার অ্যাডমিনের জন্য জিমেইল OTP প্রয়োজন নেই — </span>
                <button
                  type="button"
                  onClick={onAdminGoogleSignIn}
                  className="font-bold underline"
                  style={{ color: accentHex }}
                >
                  Google দিয়ে সরাসরি সাইন ইন করুন
                </button>
              </div>

              {stagingHint && (
                <div className="rounded-xl bg-sky-50 border border-sky-200 px-3.5 py-2.5 text-xs text-sky-900">
                  টেস্ট / স্টেজিং ভেরিফিকেশন কোড: <strong className="font-mono text-sm tracking-widest">{stagingHint}</strong>
                  <div className="text-[10.5px] text-sky-700 mt-0.5">
                    (প্রোডাকশনে SMTP চালুর পর কোডটি সরাসরি আপনার Gmail ইনবক্সে যাবে।)
                  </div>
                </div>
              )}

              {error && (
                <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-semibold text-rose-800">
                  {error}
                </div>
              )}

              <form onSubmit={handleVerifyOtp} className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    ৬-সংখ্যার OTP কোড লিখুন
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="● ● ● ● ● ●"
                    className="w-full px-4 py-3 rounded-xl border border-slate-300 text-center text-xl font-mono font-extrabold tracking-[0.45em] focus:outline-none focus:ring-2"
                    required
                  />
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-3 rounded-xl text-white font-bold text-sm flex items-center justify-center gap-2 shadow-sm hover:opacity-95 disabled:opacity-60"
                  style={{ background: themeColor }}
                >
                  <span>{busy ? 'যাচাই হচ্ছে...' : 'OTP যাচাই করে অ্যাপ খুলুন'}</span>
                  <CheckCircle2 className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setStep('credentials');
                    setOtpCode('');
                    setError('');
                  }}
                  className="w-full py-2 text-xs font-bold text-slate-500 hover:text-slate-800"
                >
                  ← নম্বর বা পাসওয়ার্ড পরিবর্তন করুন
                </button>
              </form>
            </div>
          )}
        </div>

        <p className="text-center text-[11px] text-slate-400 mt-4">
          PRACHIN CARE LTD. · Prachin 360° Digital Platform
        </p>
      </main>
    </div>
  );
}
