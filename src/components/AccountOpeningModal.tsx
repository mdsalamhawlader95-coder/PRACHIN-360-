import React, { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  KeyRound,
  Lock,
  ShieldCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  authFetch,
  createAssistedFirebaseAccount,
  optionalAuthFetch,
  signUpWithEmailPassword,
  updateCurrentUserPassword,
} from '../lib/firebase.ts';
import { CustomerQrMiniBadge } from './CustomerQrModal.tsx';

interface SignupPolicyState {
  assistedSignupEnabled: boolean;
  signupBonusEnabled: boolean;
  signupBonusPoints: number;
  smsOtpEnabled: boolean;
}

interface CreatedAccountSummary {
  uid?: string;
  displayName: string;
  displayAccountId?: string;
  companyUserId?: string;
  digitalCommNumber: string;
  cardNumber4x4: string;
  referredByCode: string;
  mustChangePassword: boolean;
  bonusGrantedPoints: number;
  signupType: 'standard' | 'assisted';
}

export interface AccountOpeningModalProps {
  isOpen: boolean;
  onClose: () => void;
  isSignedIn: boolean;
  currentReferralId?: string;
  initialTab?: 'standard' | 'assisted' | 'password_change';
  onAccountCreated?: (summary: CreatedAccountSummary) => void;
}

export function AccountOpeningModal({
  isOpen,
  onClose,
  isSignedIn,
  currentReferralId = '',
  initialTab,
  onAccountCreated,
}: AccountOpeningModalProps) {
  const [tab, setTab] = useState<'standard' | 'assisted' | 'password_change'>(
    initialTab || (isSignedIn ? 'assisted' : 'standard'),
  );
  const [policy, setPolicy] = useState<SignupPolicyState>({
    assistedSignupEnabled: true,
    signupBonusEnabled: false,
    signupBonusPoints: 0,
    smsOtpEnabled: false,
  });
  const [mustChangePwdBanner, setMustChangePwdBanner] = useState(false);

  // Standard / Assisted form fields
  const [displayName, setDisplayName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [referralId, setReferralId] = useState(currentReferralId || '');
  const [useTempPassword, setUseTempPassword] = useState(true);

  // Password Change form
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [createdSummary, setCreatedSummary] = useState<CreatedAccountSummary | null>(null);
  const [copiedId, setCopiedId] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    if (initialTab) {
      setTab(initialTab);
    } else {
      setTab(isSignedIn ? 'assisted' : 'standard');
    }
    setError('');
    setSuccessMsg('');
    setCreatedSummary(null);
    if (currentReferralId) {
      setReferralId(currentReferralId);
    }

    optionalAuthFetch('/api/platform/accounts/signup-policy')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.policy) {
          setPolicy({
            assistedSignupEnabled: Boolean(d.policy.assistedSignupEnabled),
            signupBonusEnabled: Boolean(d.policy.signupBonusEnabled),
            signupBonusPoints: Number(d.policy.signupBonusPoints ?? 0),
            smsOtpEnabled: Boolean(d.policy.smsOtpEnabled),
          });
        }
        if (d?.myContext?.referralCode && !referralId) {
          setReferralId(String(d.myContext.referralCode));
        }
        if (d?.myContext?.mustChangePassword) {
          setMustChangePwdBanner(true);
          if (!initialTab) setTab('password_change');
        } else {
          setMustChangePwdBanner(false);
        }
      })
      .catch(() => {});
  }, [isOpen, isSignedIn, currentReferralId, initialTab]);

  if (!isOpen) return null;

  const copyField = async (label: string, val: string) => {
    try {
      await navigator.clipboard.writeText(val);
      setCopiedId(label);
      setTimeout(() => setCopiedId(''), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleSubmitSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    setCreatedSummary(null);

    const isAssisted = tab === 'assisted';
    const effectiveReferral = isAssisted ? currentReferralId || referralId : referralId;

    if (!effectiveReferral.trim()) {
      setError('রেফার আইডি (১৬-ডিজিট কার্ড নম্বর বা রেফারেল কোড) দেওয়া বাধ্যতামূলক।');
      return;
    }
    if (password.length < 6) {
      setError('ন্যূনতম ৬ অক্ষরের পাসওয়ার্ড দিন।');
      return;
    }

    setBusy(true);
    try {
      let firebaseUid: string | undefined;
      let standardIdToken: string | undefined;
      const normalizedEmail = email.trim().toLowerCase();

      // Try creating Firebase Auth account without breaking creator session if assisted
      if (normalizedEmail && normalizedEmail.includes('@')) {
        try {
          if (isAssisted) {
            const fbRes = await createAssistedFirebaseAccount(normalizedEmail, password, displayName);
            firebaseUid = fbRes.uid;
          } else {
            const fbRes = await signUpWithEmailPassword(normalizedEmail, password, displayName);
            firebaseUid = fbRes.uid;
            standardIdToken = fbRes.idToken;
          }
        } catch (fbErr) {
          const code = (fbErr as { code?: string })?.code || '';
          if (code === 'auth/email-already-in-use') {
            setError('এই ইমেইল দিয়ে ইতিমধ্যেই Firebase অ্যাকাউন্ট খোলা রয়েছে।');
            setBusy(false);
            return;
          }
          // Fall back gracefully to server-side scrypt account if Email/Password provider is restricted
        }
      }

      const idempotencyKey = `ACC-${Date.now()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
      const endpoint = isAssisted ? '/api/platform/accounts/assisted-signup' : '/api/platform/accounts/signup';

      let res: Response;
      if (isAssisted) {
        res = await authFetch(endpoint, {
          method: 'POST',
          headers: { 'Idempotency-Key': idempotencyKey },
          body: JSON.stringify({
            displayName: displayName.trim(),
            phone: phone.trim(),
            email: normalizedEmail || undefined,
            password,
            useTempPassword: useTempPassword,
            referralId: effectiveReferral.trim(),
            newUserFirebaseUid: firebaseUid,
          }),
        });
      } else {
        const stdHeaders: Record<string, string> = {
          'Content-Type': 'application/json',
          'Idempotency-Key': idempotencyKey,
        };
        if (standardIdToken) {
          stdHeaders['Authorization'] = `Bearer ${standardIdToken}`;
        }
        res = await fetch(endpoint, {
          method: 'POST',
          headers: stdHeaders,
          body: JSON.stringify({
            displayName: displayName.trim(),
            phone: phone.trim(),
            email: normalizedEmail || undefined,
            password,
            referralId: effectiveReferral.trim(),
          }),
        });
      }

      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data.error || 'অ্যাকাউন্ট খোলা সম্ভব হয়নি।');
        return;
      }

      const acc = data.account || data;
      const summary: CreatedAccountSummary = {
        uid: acc.uid,
        displayName: acc.displayName,
        displayAccountId: acc.displayAccountId || acc.cardNumber4x4,
        companyUserId: acc.companyUserId,
        digitalCommNumber: acc.digitalCommNumber,
        cardNumber4x4: acc.cardNumber4x4,
        referredByCode: acc.referredByCode,
        mustChangePassword: Boolean(acc.mustChangePassword),
        bonusGrantedPoints: Number(acc.bonusGrantedPoints || 0),
        signupType: acc.signupType || (isAssisted ? 'assisted' : 'standard'),
      };

      setCreatedSummary(summary);
      setSuccessMsg(data.message || 'নতুন অ্যাকাউন্ট ও ১৬-ডিজিট স্মার্ট কার্ড সফলভাবে তৈরি হয়েছে।');
      // Immediately clear sensitive password field from memory; never write to localStorage
      setPassword('');
      setDisplayName('');
      setPhone('');
      setEmail('');
      onAccountCreated?.(summary);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'অ্যাকাউন্ট তৈরি করতে সমস্যা হয়েছে।');
    } finally {
      setBusy(false);
    }
  };

  const handleCompletePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    if (newPassword.length < 6) {
      setError('নতুন পাসওয়ার্ড ন্যূনতম ৬ অক্ষরের হতে হবে।');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('নতুন পাসওয়ার্ড দুইবার একইভাবে লিখুন।');
      return;
    }
    setBusy(true);
    try {
      await updateCurrentUserPassword(newPassword).catch(() => {});
      const res = await authFetch('/api/platform/accounts/complete-password-change', {
        method: 'POST',
        body: JSON.stringify({ newPassword }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data.error || 'পাসওয়ার্ড আপডেট সম্পন্ন হয়নি।');
        return;
      }
      setMustChangePwdBanner(false);
      setNewPassword('');
      setConfirmPassword('');
      setSuccessMsg(data.message || 'নিরাপত্তা পাসওয়ার্ড আপডেট হয়েছে ও ট্রান্সফার/ক্যাশ-আউট সক্রিয় হয়েছে।');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'পাসওয়ার্ড পরিবর্তন ব্যর্থ হয়েছে।');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-3 sm:p-4">
      <div className="w-full max-w-xl bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="px-5 py-4 bg-gradient-to-r from-[#0F766E] to-[#134E4A] text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center">
              <UserPlus className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-bold">নতুন অ্যাকাউন্ট খুলুন · Prachin 360</h2>
              <p className="text-[11px] text-emerald-100">
                পেইড SMS OTP ছাড়াই নিরাপদ রেফারেল সাইনআপ · ১৬-ডিজিট কার্ড ও ট্রেজারি বোনাস
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white"
            aria-label="বন্ধ করুন"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Switch Tabs */}
        <div className="px-5 pt-3 pb-2 bg-slate-50 border-b border-slate-200 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              setTab('standard');
              setError('');
              setCreatedSummary(null);
            }}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition ${
              tab === 'standard' ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-700'
            }`}
          >
            ১. সাধারণ সাইনআপ
          </button>
          {isSignedIn && (
            <button
              type="button"
              onClick={() => {
                setTab('assisted');
                setError('');
                setCreatedSummary(null);
              }}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition inline-flex items-center gap-1 ${
                tab === 'assisted' ? 'bg-[#8E1B31] text-white' : 'bg-white border border-slate-200 text-slate-700'
              }`}
            >
              <Users className="w-3.5 h-3.5" /> ২. অ্যাসিস্টেড (অন্যের জন্য)
            </button>
          )}
          {isSignedIn && (
            <button
              type="button"
              onClick={() => {
                setTab('password_change');
                setError('');
              }}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition inline-flex items-center gap-1 ${
                tab === 'password_change'
                  ? 'bg-amber-600 text-white'
                  : 'bg-white border border-slate-200 text-slate-700'
              }`}
            >
              <KeyRound className="w-3.5 h-3.5" />
              {mustChangePwdBanner ? 'পাসওয়ার্ড পরিবর্তন (জরুরি)' : 'পাসওয়ার্ড পরিবর্তন'}
            </button>
          )}
        </div>

        {/* Scrollable Body */}
        <div className="p-5 overflow-y-auto space-y-4">
          {mustChangePwdBanner && tab !== 'password_change' && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-xs flex items-center justify-between gap-2">
              <span>আপনার অস্থায়ী পাসওয়ার্ড পরিবর্তন করুন (নতুবা ৫০০+ পয়েন্ট ট্রান্সফার ও ক্যাশ-আউট লক থাকবে)।</span>
              <button
                type="button"
                onClick={() => setTab('password_change')}
                className="px-2.5 py-1 rounded-lg bg-amber-700 text-white font-bold shrink-0"
              >
                বদলান
              </button>
            </div>
          )}

          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-xs font-semibold">
              {error}
            </div>
          )}
          {successMsg && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-semibold flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          {/* Created Member Card Result */}
          {createdSummary && (
            <div className="rounded-2xl bg-gradient-to-br from-slate-900 to-slate-800 text-white p-4 space-y-3 border border-slate-700">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-emerald-300 flex items-center gap-1.5">
                  <CreditCard className="w-4 h-4" /> প্রাচীন ৩৬০ মেম্বার স্মার্ট কার্ড (প্রস্তুত)
                </span>
                <span className="px-2 py-0.5 rounded bg-white/15 text-[10px] font-mono">
                  {createdSummary.signupType === 'assisted' ? 'ASSISTED' : 'STANDARD'}
                </span>
              </div>
              <div className="font-mono text-lg sm:text-xl font-bold tracking-widest text-amber-300">
                {createdSummary.cardNumber4x4}
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="bg-white/10 rounded-xl p-2">
                  <div className="text-[10px] text-slate-300">সদস্য ও ডিজিটাল রেফারেন্স</div>
                  <div className="font-bold truncate">{createdSummary.displayName}</div>
                  <div className="font-mono text-emerald-300 flex items-center gap-1">
                    {createdSummary.digitalCommNumber || (createdSummary.uid ? createdSummary.uid.slice(0, 14) : createdSummary.cardNumber4x4)}
                    <button
                      type="button"
                      onClick={() => copyField('cid', createdSummary.cardNumber4x4)}
                      className="p-0.5 rounded hover:bg-white/20"
                    >
                      {copiedId === 'cid' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    </button>
                  </div>
                </div>
                <div className="bg-white/10 rounded-xl p-2">
                  <div className="text-[10px] text-slate-300">রেফারার ও শুরুর ব্যালেন্স</div>
                  <div className="font-mono font-bold text-sky-300">{createdSummary.referredByCode}</div>
                  <div className="text-amber-300 font-bold text-[11px] leading-snug">
                    ০-০-০ (সুপার অ্যাডমিন অনুমতি বা টাকা পাঠানোর পর ব্যালেন্স দেখাবে)
                  </div>
                </div>
              </div>
              <CustomerQrMiniBadge
                targetCode={createdSummary.cardNumber4x4 || createdSummary.companyUserId || createdSummary.digitalCommNumber}
                displayName={createdSummary.displayName}
                cardNumber4x4={createdSummary.cardNumber4x4}
              />
              {createdSummary.mustChangePassword && (
                <div className="text-[11px] bg-amber-500/20 border border-amber-400/40 rounded-lg p-2 text-amber-100">
                  অস্থায়ী পাসওয়ার্ড দিয়ে খোলা হয়েছে: প্রথম লগইনের পর পাসওয়ার্ড পরিবর্তন না করা পর্যন্ত ৫০০+ পয়েন্ট ট্রান্সফার ও ক্যাশ-আউট বন্ধ থাকবে। আপনার সেশনে কোনো পাসওয়ার্ড সংরক্ষিত হয়নি।
                </div>
              )}
            </div>
          )}

          {/* Tab 1 & 2: Signup Form */}
          {(tab === 'standard' || tab === 'assisted') && (
            <>
              {tab === 'assisted' && !policy.assistedSignupEnabled ? (
                <div className="p-4 rounded-2xl bg-slate-100 border border-slate-300 text-xs text-slate-700">
                  সুপার অ্যাডমিন বর্তমানে অ্যাসিস্টেড সাইনআপ ("অ্যাকাউন্ট খুলুন") বন্ধ রেখেছেন।
                </div>
              ) : (
                <form onSubmit={handleSubmitSignup} className="space-y-3 text-xs">
                  {tab === 'assisted' && (
                    <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-rose-900 space-y-1">
                      <div className="font-bold flex items-center gap-1.5">
                        <ShieldCheck className="w-4 h-4 text-[#8E1B31]" /> আপনার সেশন নিরাপদ থাকবে
                      </div>
                      <p className="text-[11px]">
                        নতুন অ্যাকাউন্ট খোলার সময় আপনার নিজস্ব লগইন সেশন ভাঙবে না, এবং নতুন সদস্যের পাসওয়ার্ড বা টোকেন এই ডিভাইসে সংরক্ষিত হবে না। আপনার রেফার আইডি স্বয়ংক্রিয়ভাবে যুক্ত থাকবে।
                      </p>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="space-y-1 block">
                      <span className="font-semibold text-slate-700">গ্রাহকের পূর্ণ নাম *</span>
                      <input
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        placeholder="যেমন: মো. করিম উদ্দিন"
                        className="w-full rounded-xl border border-slate-300 px-3 py-2"
                        required
                      />
                    </label>
                    <label className="space-y-1 block">
                      <span className="font-semibold text-slate-700">যোগাযোগ নম্বর (গোপনীয়তা সংরক্ষিত) *</span>
                      <input
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="017XXXXXXXX"
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono"
                        required
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="space-y-1 block">
                      <span className="font-semibold text-slate-700">ইমেইল (ঐচ্ছিক)</span>
                      <input
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="member@example.com"
                        className="w-full rounded-xl border border-slate-300 px-3 py-2"
                      />
                    </label>
                    <label className="space-y-1 block">
                      <span className="font-semibold text-slate-700">রেফার আইডি (১৬-ডিজিট কার্ড / রেফারেল কোড) *</span>
                      <input
                        value={tab === 'assisted' && currentReferralId ? currentReferralId : referralId}
                        onChange={(e) => setReferralId(e.target.value)}
                        readOnly={tab === 'assisted' && Boolean(currentReferralId)}
                        placeholder="যেমন: 9600-XXXX-XXXX-XXXX বা রেফারেল"
                        className={`w-full rounded-xl border px-3 py-2 font-mono ${
                          tab === 'assisted' && currentReferralId
                            ? 'bg-slate-100 border-slate-200 text-slate-700 font-bold'
                            : 'border-slate-300 bg-white'
                        }`}
                        required
                      />
                    </label>
                  </div>

                  {tab === 'assisted' && (
                    <label className="flex items-start gap-2 rounded-xl bg-amber-50 border border-amber-200 p-3 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={useTempPassword}
                        onChange={(e) => setUseTempPassword(e.target.checked)}
                        className="mt-0.5"
                      />
                      <span className="text-[11px] text-amber-900">
                        <strong>অস্থায়ী প্রাথমিক পাসওয়ার্ড ব্যবহার করুন (Must-Change Flag ON):</strong> গ্রাহক প্রথমবার লগইন করে নিজে পাসওয়ার্ড পরিবর্তন না করা পর্যন্ত ৫০০+ পয়েন্ট ট্রান্সফার ও ক্যাশ-আউট লক থাকবে।
                      </span>
                    </label>
                  )}

                  <label className="space-y-1 block">
                    <span className="font-semibold text-slate-700">
                      {tab === 'assisted' && useTempPassword
                        ? 'অস্থায়ী প্রাথমিক পাসওয়ার্ড (গ্রাহক নিজে টাইপ করবেন বা পরে বদলাবেন) *'
                        : 'নিরাপদ পাসওয়ার্ড (ন্যূনতম ৬ অক্ষর) *'}
                    </span>
                    <input
                      type="password"
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="******"
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono"
                      required
                    />
                  </label>

                  {/* Auto-suggested 16-digit card info & Bonus Notice */}
                  <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
                    <span>১৬-ডিজিট গ্রাহক কার্ড (৯৬০০ ব্যান্ড, ৪x৪ ফরম্যাট) স্বয়ংক্রিয়ভাবে বরাদ্দ হবে</span>
                    <span className="font-bold text-emerald-700">
                      {policy.signupBonusEnabled && policy.signupBonusPoints > 0
                        ? `ওয়েলকাম বোনাস: +${policy.signupBonusPoints} পয়েন্ট`
                        : 'শুরুর ব্যালেন্স: ০-০-০ (বোনাস বন্ধ)'}
                    </span>
                  </div>

                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full py-2.5 rounded-xl bg-[#0F766E] hover:bg-[#0D5F58] text-white font-bold text-xs disabled:opacity-50"
                  >
                    {busy
                      ? 'অ্যাকাউন্ট তৈরি হচ্ছে...'
                      : tab === 'assisted'
                        ? 'অ্যাসিস্টেড অ্যাকাউন্ট তৈরি করুন (সেশন অক্ষত রেখে)'
                        : 'নিজের অ্যাকাউন্ট তৈরি করুন'}
                  </button>
                </form>
              )}
            </>
          )}

          {/* Tab 3: First-login Password Change */}
          {tab === 'password_change' && isSignedIn && (
            <form onSubmit={handleCompletePasswordChange} className="space-y-3 text-xs">
              <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-amber-900 flex items-start gap-2">
                <Lock className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  নিরাপদ নতুন পাসওয়ার্ড সেট করলে আপনার অ্যাকাউন্টের <strong className="font-mono">mustChangePassword</strong> লক উঠে যাবে এবং ৫০০+ পয়েন্ট ট্রান্সফার ও ক্যাশ-আউট চালু হবে।
                </span>
              </div>
              <label className="space-y-1 block">
                <span className="font-semibold text-slate-700">নতুন পাসওয়ার্ড (ন্যূনতম ৬ অক্ষর) *</span>
                <input
                  type="password"
                  minLength={6}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono"
                  required
                />
              </label>
              <label className="space-y-1 block">
                <span className="font-semibold text-slate-700">নতুন পাসওয়ার্ড নিশ্চিত করুন *</span>
                <input
                  type="password"
                  minLength={6}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono"
                  required
                />
              </label>
              <button
                type="submit"
                disabled={busy}
                className="w-full py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs disabled:opacity-50"
              >
                {busy ? 'আপডেট হচ্ছে...' : 'পাসওয়ার্ড আপডেট ও অ্যাকাউন্ট আনলক করুন'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
