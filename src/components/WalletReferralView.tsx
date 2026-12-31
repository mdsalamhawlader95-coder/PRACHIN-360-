import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Award,
  Check,
  Clock,
  Coffee,
  Copy,
  EyeOff,
  LogIn,
  LogOut,
  QrCode,
  Rocket,
  Send,
  Shield,
  ShieldCheck,
  Users,
  Wallet,
} from 'lucide-react';
import { optionalAuthFetch } from '../lib/firebase.ts';
import type { LedgerEntryDTO, WithdrawalDTO } from './admin/adminTypes.ts';
import { UnitAdminHubPanel } from './admin/UnitAdminHubPanel.tsx';

interface ReferralProfileDTO {
  referralCode: string;
  referredByCode: string;
  totalEarned: number;
  pendingCommission: number;
  availableCommission: number;
  lockedCommission: number;
  withdrawnCommission: number;
}

interface PointAccountDTO {
  availablePoints: number;
  earnedPoints: number;
  workPoints: number;
  frozenPoints: number;
  redeemedPoints: number;
  companyUserId: string;
  digitalCommNumber: string;
  qrToken: string;
  hierarchyTier: string;
  role: string;
  secondaryRoleKeys: string[];
  hidePersonalPhone: boolean;
  kycStatus: string;
}

interface WorkLogDTO {
  id: number;
  workDate: string;
  checkInAt: string | null;
  checkOutAt: string | null;
  breakMinutes: number;
  actualMinutes: number;
  dailyActivityNote: string;
  status: string;
  supervisorNote: string;
  requestedPoints: number;
  grantedPoints: number;
  txId: string;
  sourceType: string;
  reason: string;
}

interface HierarchyTierDTO {
  key: string;
  label: string;
  roleKey: string;
  rank: number;
}

interface RoleUpgradeAppDTO {
  id: number;
  applicationCode: string;
  currentTier: string;
  requestedTier: string;
  justification: string;
  status: string;
  reviewNote: string;
  appliedAt: string;
}

function NonSecretQrBadge({ token }: { token: string }) {
  const cells = useMemo(() => {
    const clean = token || 'PQR-PRACHIN360';
    const out: boolean[] = [];
    for (let i = 0; i < 49; i++) {
      const ch = clean.charCodeAt(i % clean.length);
      const r = Math.floor(i / 7);
      const c = i % 7;
      const isFinder = (r < 2 && c < 2) || (r < 2 && c > 4) || (r > 4 && c < 2);
      out.push(isFinder || ((ch * (i + 3)) % 5) < 3);
    }
    return out;
  }, [token]);

  return (
    <svg
      viewBox="0 0 70 70"
      className="w-14 h-14 bg-white p-1.5 rounded-xl border border-white/30 shrink-0"
      aria-label="অ্যাকাউন্ট QR পরিচিতি"
    >
      {cells.map((on, idx) =>
        on ? (
          <rect
            key={idx}
            x={(idx % 7) * 10}
            y={Math.floor(idx / 7) * 10}
            width="8.5"
            height="8.5"
            rx="1.5"
            fill="#0F172A"
          />
        ) : null,
      )}
    </svg>
  );
}

export function WalletReferralView({
  guestId,
  isSignedIn,
  walletBalance,
  pointConversionRateBdt = 1,
  onRequireSignIn,
  onOpenAccountOpening,
}: {
  guestId: string;
  isSignedIn: boolean;
  walletBalance: number;
  pointConversionRateBdt?: number;
  onRequireSignIn: () => void;
  onOpenAccountOpening?: (referralCode?: string) => void;
}) {
  const rateBdt = Number(pointConversionRateBdt) > 0 ? Number(pointConversionRateBdt) : 1;
  const [subTab, setSubTab] = useState<'overview' | 'work_points' | 'transfer_upgrade' | 'unit_admin'>('overview');
  const [hasUnitAdminAccess, setHasUnitAdminAccess] = useState(false);
  const [profile, setProfile] = useState<ReferralProfileDTO | null>(null);
  const [pointAccount, setPointAccount] = useState<PointAccountDTO | null>(null);
  const [withdrawals, setWithdrawals] = useState<WithdrawalDTO[]>([]);
  const [ledgers, setLedgers] = useState<LedgerEntryDTO[]>([]);
  const [copiedKey, setCopiedKey] = useState<string>('');
  const [applyCode, setApplyCode] = useState('');
  const [wdMethod, setWdMethod] = useState<'bkash' | 'nagad' | 'bank'>('bkash');
  const [wdSource, setWdSource] = useState<'wallet' | 'referral_commission' | 'point_settlement'>('wallet');
  const [wdAccount, setWdAccount] = useState('');
  const [wdName, setWdName] = useState('');
  const [wdAmount, setWdAmount] = useState('');

  // Work & attendance state
  const [todayLog, setTodayLog] = useState<WorkLogDTO | null>(null);
  const [workLogs, setWorkLogs] = useState<WorkLogDTO[]>([]);
  const [settlements, setSettlements] = useState<WithdrawalDTO[]>([]);
  const [monthlySummary, setMonthlySummary] = useState<{
    month: string;
    approvedPoints: number;
    actualMinutes: number;
    entriesCount: number;
  } | null>(null);
  const [activityNote, setActivityNote] = useState('');
  const [workBusy, setWorkBusy] = useState(false);

  // Point Transfer & Role Upgrade state
  const [transferTo, setTransferTo] = useState('');
  const [transferAmt, setTransferAmt] = useState('');
  const [transferNote, setTransferNote] = useState('');
  const [tiers, setTiers] = useState<HierarchyTierDTO[]>([]);
  const [myApps, setMyApps] = useState<RoleUpgradeAppDTO[]>([]);
  const [reqTier, setReqTier] = useState('marketing_team');
  const [reqDivision, setReqDivision] = useState('');
  const [reqDistrict, setReqDistrict] = useState('');
  const [reqThana, setReqThana] = useState('');
  const [reqJustify, setReqJustify] = useState('');

  // Account Recovery Request state
  const [recNid, setRecNid] = useState('');
  const [recEmail, setRecEmail] = useState('');
  const [recCompanyId, setRecCompanyId] = useState('');
  const [recPhone, setRecPhone] = useState('');
  const [recReason, setRecReason] = useState('');

  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const loadData = async () => {
    try {
      const [refRes, hierRes, workRes, unitsRes] = await Promise.all([
        optionalAuthFetch('/api/platform/referrals/me', {
          headers: { 'x-guest-id': guestId },
        }),
        optionalAuthFetch('/api/platform/hierarchy/meta'),
        isSignedIn ? optionalAuthFetch('/api/platform/work/my') : Promise.resolve(null),
        isSignedIn ? optionalAuthFetch('/api/platform/org-units') : Promise.resolve(null),
      ]);

      let acctTier = 'customer';
      if (refRes.ok) {
        const d = await refRes.json();
        setProfile(d.profile || null);
        setPointAccount(d.pointAccount || null);
        acctTier = d.pointAccount?.hierarchyTier || 'customer';
        setWithdrawals(d.withdrawals || []);
        setLedgers(d.ledgers || []);
      }

      if (hierRes.ok) {
        const hd = await hierRes.json();
        setTiers(hd.tiers || []);
        setMyApps(hd.myApplications || []);
      }

      if (workRes && workRes.ok) {
        const wd = await workRes.json();
        setTodayLog(wd.todayLog || null);
        setWorkLogs(wd.logs || []);
        setSettlements(wd.settlements || []);
        setMonthlySummary(wd.monthlySummary || null);
      }

      if (unitsRes && unitsRes.ok && acctTier !== 'customer') {
        const ud = await unitsRes.json();
        setHasUnitAdminAccess(Array.isArray(ud.units) && ud.units.length > 0);
      } else {
        setHasUnitAdminAccess(false);
      }
    } catch {
      // handled gracefully
    }
  };

  useEffect(() => {
    void loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isSignedIn, guestId]);

  const copyText = (key: string, val: string) => {
    if (!val) return;
    navigator.clipboard?.writeText(val);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(''), 1800);
  };

  const handleTogglePhonePrivacy = async () => {
    if (!isSignedIn || !pointAccount) {
      onRequireSignIn();
      return;
    }
    setErr('');
    setMsg('');
    const nextVal = !pointAccount.hidePersonalPhone;
    const res = await optionalAuthFetch('/api/me', {
      method: 'PUT',
      body: JSON.stringify({ hidePersonalPhone: nextVal }),
    });
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      setErr(d.error || 'গোপনীয়তা সেটিংস আপডেট করা যায়নি।');
      return;
    }
    setPointAccount({ ...pointAccount, hidePersonalPhone: nextVal });
    setMsg(
      nextVal
        ? 'ব্যক্তিগত মোবাইল নম্বর এখন ডিরেক্টরিতে গোপন থাকবে (শুধু ডিজিটাল নম্বর প্রদর্শিত হবে)।'
        : 'ব্যক্তিগত নম্বর গোপনীয়তা আপডেট হয়েছে।',
    );
  };

  const handleApplyRef = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg('');
    setErr('');
    const res = await optionalAuthFetch('/api/platform/referrals/apply', {
      method: 'POST',
      headers: { 'x-guest-id': guestId },
      body: JSON.stringify({ referralCode: applyCode, guestId }),
    });
    const d = await res.json();
    if (!res.ok) return setErr(d.error || 'কোড যুক্ত করা যায়নি।');
    setProfile(d.profile);
    setApplyCode('');
    setMsg('রেফারেল কোড সফলভাবে যুক্ত হয়েছে।');
  };

  const handleWithdraw = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg('');
    setErr('');
    if (!isSignedIn) {
      onRequireSignIn();
      return;
    }
    const res = await optionalAuthFetch('/api/platform/withdrawals', {
      method: 'POST',
      body: JSON.stringify({
        method: wdMethod,
        sourceType: wdSource,
        accountNumber: wdAccount,
        accountName: wdName,
        amount: Number(wdAmount),
      }),
    });
    const d = await res.json();
    if (!res.ok) return setErr(d.error || 'উত্তোলন অনুরোধ জমা হয়নি।');
    setWdAmount('');
    setWdAccount('');
    setMsg(
      wdSource === 'point_settlement'
        ? `পয়েন্ট সেটেলমেন্ট অনুরোধ ${d.withdrawal.requestCode} কোম্পানি ট্রেজারিতে জমা হয়েছে। সুপার অ্যাডমিন উৎস যাচাই ও নগদ TrxID নিশ্চিত করলে পরিশোধিত হবে।`
        : `উত্তোলন অনুরোধ ${d.withdrawal.requestCode} জমা হয়েছে (প্রসেসিং লক্ষ্য: ${d.withdrawal.processingTarget})।`,
    );
    await loadData();
  };

  const handleWorkAction = async (action: 'check-in' | 'break' | 'check-out') => {
    if (!isSignedIn) {
      onRequireSignIn();
      return;
    }
    setWorkBusy(true);
    setErr('');
    setMsg('');
    try {
      const res = await optionalAuthFetch(`/api/platform/work/${action}`, {
        method: 'POST',
        body: action === 'check-out' ? JSON.stringify({ dailyActivityNote: activityNote }) : undefined,
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'কাজের লগ আপডেট করা যায়নি।');
      if (action === 'check-in') setMsg('আজকের কাজের চেক-ইন সম্পন্ন হয়েছে।');
      else if (action === 'break') setMsg(d.action === 'resumed' ? 'বিরতি শেষ, কাজ পুনরায় শুরু।' : 'বিরতি শুরু হয়েছে।');
      else {
        setActivityNote('');
        setMsg('দৈনিক কাজের বিবরণসহ চেক-আউট জমা হয়েছে — সুপারভাইজার ও সুপার অ্যাডমিন যাচাইয়ের পর পয়েন্ট যুক্ত হবে।');
      }
      await loadData();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'অপারেশন ব্যর্থ');
    } finally {
      setWorkBusy(false);
    }
  };

  const [holdProgress, setHoldProgress] = useState(0);
  const [isHolding, setIsHolding] = useState(false);
  const [rocketLaunching, setRocketLaunching] = useState(false);
  const holdIntervalRef = useRef<NodeJS.Timeout | null>(null);

  const executePointTransfer = async () => {
    if (!isSignedIn) {
      onRequireSignIn();
      return;
    }
    setErr('');
    setMsg('');
    try {
      const idempotencyKey =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `ptr-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      const res = await optionalAuthFetch('/api/platform/points/transfer', {
        method: 'POST',
        headers: { 'Idempotency-Key': idempotencyKey },
        body: JSON.stringify({
          recipientIdentifier: transferTo,
          amount: Number(transferAmt),
          note: transferNote || 'Member Point Transfer',
          idempotencyKey,
        }),
      });
      const d = await res.json();
      if (!res.ok) {
        setErr(d.error || 'পয়েন্ট ট্রান্সফার করা যায়নি।');
        return;
      }
      setTransferTo('');
      setTransferAmt('');
      setTransferNote('');
      setMsg(`${d.recipientName} (${d.recipientDigitalNumber})-কে ${d.amount} পয়েন্ট সফলভাবে পাঠানো হয়েছে 🚀। Ref: ${d.txRef}`);
      await loadData();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'পয়েন্ট ট্রান্সফার ব্যর্থ');
    } finally {
      setHoldProgress(0);
      setIsHolding(false);
      setTimeout(() => setRocketLaunching(false), 900);
    }
  };

  const startHoldTransfer = () => {
    if (!transferTo.trim() || Number(transferAmt) <= 0) {
      setErr('অনুগ্রহ করে প্রাপক আইডি এবং সঠিক পয়েন্টের পরিমাণ (ন্যূনতম ১) দিন।');
      return;
    }
    setErr('');
    setIsHolding(true);
    let p = 0;
    if (holdIntervalRef.current) clearInterval(holdIntervalRef.current);
    holdIntervalRef.current = setInterval(() => {
      p += 4;
      if (p >= 100) {
        clearInterval(holdIntervalRef.current!);
        holdIntervalRef.current = null;
        setHoldProgress(100);
        setRocketLaunching(true);
        void executePointTransfer();
      } else {
        setHoldProgress(p);
      }
    }, 45);
  };

  const cancelHoldTransfer = () => {
    if (holdIntervalRef.current) {
      clearInterval(holdIntervalRef.current);
      holdIntervalRef.current = null;
    }
    if (!rocketLaunching) {
      setIsHolding(false);
      setHoldProgress(0);
    }
  };

  const handlePointTransfer = (e: React.FormEvent) => {
    e.preventDefault();
    // Handled by Hold-to-Transfer button
  };

  const handleRoleUpgradeApply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSignedIn) {
      onRequireSignIn();
      return;
    }
    setErr('');
    setMsg('');
    const res = await optionalAuthFetch('/api/platform/hierarchy/apply', {
      method: 'POST',
      body: JSON.stringify({
        requestedTier: reqTier,
        targetGeoJson: {
          division: reqDivision,
          district: reqDistrict,
          thana: reqThana,
        },
        justification: reqJustify,
      }),
    });
    const d = await res.json();
    if (!res.ok) return setErr(d.error || 'আবেদন জমা দেওয়া যায়নি।');
    setReqJustify('');
    setMsg(`পদবি উন্নয়ন আবেদন ${d.application.applicationCode} জমা হয়েছে। অনুমোদনে আপনার স্থায়ী Account ID, KYC ও পয়েন্ট অক্ষত থাকবে।`);
    await loadData();
  };

  const handleAccountRecover = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    setMsg('');
    const res = await optionalAuthFetch('/api/platform/accounts/recover', {
      method: 'POST',
      body: JSON.stringify({
        nidNumber: recNid,
        email: recEmail,
        companyUserId: recCompanyId,
        phone: recPhone,
        reason: recReason || 'Account recovery verification',
      }),
    });
    const d = await res.json();
    if (!res.ok) return setErr(d.error || 'অ্যাকাউন্ট পুনরুদ্ধারের অনুরোধ জমা দেওয়া যায়নি।');
    setRecNid('');
    setRecEmail('');
    setRecCompanyId('');
    setRecPhone('');
    setRecReason('');
    setMsg(
      `${d.message} ট্র্যাকিং রিকভারি কোড: ${d.recoveryCode || d.recoveryRequest?.recoveryCode || ''}`,
    );
  };

  const tierLabel = useMemo(() => {
    const k = pointAccount?.hierarchyTier || 'customer';
    return tiers.find((t) => t.key === k)?.label || k;
  }, [pointAccount?.hierarchyTier, tiers]);

  return (
    <section className="space-y-5">
      {msg && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-xs font-semibold text-emerald-900">
          {msg}
        </div>
      )}
      {err && (
        <div className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-2.5 text-xs font-semibold text-rose-900">
          {err}
        </div>
      )}

      {/* Main Digital Wallet + Digital ID / QR Card */}
      <div className="rounded-3xl bg-gradient-to-br from-[#8E1B31] to-[#5C0E1E] text-white p-5 sm:p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-xs text-rose-100">
              <ShieldCheck className="w-4 h-4" />
              <span>যাচাইকৃত ডিজিটাল ওয়ালেট ও পয়েন্ট ব্যাংকিং (১ Point = ৳{rateBdt})</span>
              {pointAccount && (
                <span className="px-2 py-0.5 rounded-full bg-white/20 text-[10px] font-bold">
                  {tierLabel}
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-baseline gap-5 pt-1">
              <div>
                <div className="text-[11px] text-rose-200">নগদ ওয়ালেট</div>
                <div className="text-3xl font-bold font-mono tabular-nums">
                  ৳ {walletBalance.toLocaleString('en-US')}.00
                </div>
              </div>
              {pointAccount && (
                <div className="border-l border-white/20 pl-5">
                  <div className="text-[11px] text-rose-200">উপলব্ধ পয়েন্ট (১ Pt = ৳{rateBdt})</div>
                  <div className="text-2xl font-bold font-mono tabular-nums text-amber-200">
                    {pointAccount.availablePoints.toLocaleString('en-US')} Pts
                    <span className="text-xs font-normal text-rose-100 ml-1.5">
                      (= ৳{Math.round(pointAccount.availablePoints * rateBdt).toLocaleString('en-US')})
                    </span>
                  </div>
                </div>
              )}
            </div>
            <p className="text-[11px] text-rose-100/80">
              ব্যালেন্স ও পয়েন্ট কেবল সার্ভার-সাইড যাচাইকৃত লেজার এবং অনুমোদনের মাধ্যমে পরিবর্তিত হয়।
            </p>
          </div>

          {/* Permanent Digital ID + QR Token + Referral Box */}
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-3 shrink-0">
            {pointAccount && (
              <div className="bg-white/15 border border-white/20 rounded-2xl p-3.5 flex items-center gap-3">
                <NonSecretQrBadge token={pointAccount.qrToken || `PQR-${pointAccount.companyUserId}`} />
                <div className="space-y-1 text-[11px]">
                  <div className="text-rose-100 font-semibold flex items-center gap-1">
                    <QrCode className="w-3.5 h-3.5" /> স্থায়ী ডিজিটাল পরিচিতি
                  </div>
                  <div className="flex items-center gap-1.5 font-mono font-bold text-xs">
                    <span>ID: {pointAccount.companyUserId || 'স্বয়ংক্রিয়'}</span>
                    {pointAccount.companyUserId && (
                      <button
                        type="button"
                        onClick={() => copyText('cid', pointAccount.companyUserId)}
                        className="p-1 rounded bg-white/20 hover:bg-white/30"
                      >
                        {copiedKey === 'cid' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 font-mono text-amber-200 font-bold">
                    <span>নম্বর: {pointAccount.digitalCommNumber || '—'}</span>
                    {pointAccount.digitalCommNumber && (
                      <button
                        type="button"
                        onClick={() => copyText('pcn', pointAccount.digitalCommNumber)}
                        className="p-1 rounded bg-white/20 hover:bg-white/30"
                      >
                        {copiedKey === 'pcn' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleTogglePhonePrivacy()}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-black/25 hover:bg-black/35 text-[10px] font-semibold"
                  >
                    <EyeOff className="w-3 h-3" />
                    {pointAccount.hidePersonalPhone ? 'ব্যক্তিগত ফোন গোপন (ON)' : 'ব্যক্তিগত ফোন গোপন করুন'}
                  </button>
                </div>
              </div>
            )}

            {profile && (
              <div className="bg-white/15 border border-white/20 rounded-2xl p-3.5 space-y-1.5">
                <div className="text-[11px] text-rose-100 flex items-center gap-1">
                  <Users className="w-3.5 h-3.5" /> রেফারেল আইডি
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-mono font-bold text-sm tracking-wider">{profile.referralCode}</span>
                  <button
                    type="button"
                    onClick={() => copyText('ref', profile.referralCode)}
                    className="p-1.5 rounded-lg bg-white/20 hover:bg-white/30"
                  >
                    {copiedKey === 'ref' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                </div>
                <div className="text-[10px] text-rose-100/80">
                  KYC: {pointAccount?.kycStatus || 'Unverified'}
                </div>
                {onOpenAccountOpening && (
                  <button
                    type="button"
                    onClick={() => onOpenAccountOpening(profile.referralCode || pointAccount?.companyUserId || '')}
                    className="w-full mt-1 px-2.5 py-1.5 rounded-lg bg-white text-[#8E1B31] font-bold text-[11px] hover:bg-rose-50 transition"
                  >
                    + অ্যাকাউন্ট খুলুন (অ্যাসিস্টেড)
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Sub-tabs */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            ['overview', 'ওয়ালেট, রেফারেল ও উত্তোলন'],
            ['work_points', 'দৈনিক কাজ, উপস্থিতি ও পয়েন্ট'],
            ['transfer_upgrade', 'পয়েন্ট ট্রান্সফার, পুনরুদ্ধার ও পদবি উন্নয়ন'],
            ...(hasUnitAdminAccess ? ([['unit_admin', 'আমার ইউনিট অ্যাডমিন ও ১:১ AI']] as const) : []),
          ] as ReadonlyArray<readonly ['overview' | 'work_points' | 'transfer_upgrade' | 'unit_admin', string]>
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setSubTab(id)}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition ${
              subTab === id
                ? 'bg-[#8E1B31] text-white shadow-xs'
                : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {subTab === 'overview' && (
        <>
          {/* Point Banking + Referral Breakdown */}
          {pointAccount && (
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              {[
                ['মোট অর্জিত পয়েন্ট', `${pointAccount.earnedPoints} Pts`],
                ['উপলব্ধ পয়েন্ট', `${pointAccount.availablePoints} Pts`],
                ['কাজের পয়েন্ট', `${pointAccount.workPoints} Pts`],
                ['ট্রেজারি ফ্রোজেন', `${pointAccount.frozenPoints} Pts`],
                ['নগদায়ন/রিডিম', `${pointAccount.redeemedPoints} Pts`],
              ].map(([label, val]) => (
                <div key={String(label)} className="bg-white rounded-2xl border border-slate-200 p-3.5">
                  <div className="text-[11px] text-slate-500 font-semibold">{label}</div>
                  <div className="text-base font-bold font-mono text-slate-900 mt-0.5">{val}</div>
                </div>
              ))}
            </div>
          )}

          {profile && (
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              {[
                ['মোট রেফারেল আয়', profile.totalEarned],
                ['পেন্ডিং কমিশন', profile.pendingCommission],
                ['উত্তোলনযোগ্য কমিশন', profile.availableCommission],
                ['লকড', profile.lockedCommission],
                ['উত্তোলিত', profile.withdrawnCommission],
              ].map(([label, val]) => (
                <div key={String(label)} className="bg-white rounded-2xl border border-slate-200 p-3.5">
                  <div className="text-[11px] text-slate-500 font-semibold">{label}</div>
                  <div className="text-lg font-bold font-mono text-slate-900 mt-0.5">৳{val}</div>
                </div>
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Withdrawal & Point Settlement Form */}
            <form onSubmit={handleWithdraw} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Wallet className="w-4 h-4 text-[#8E1B31]" /> টাকা উত্তোলন / পয়েন্ট সেটেলমেন্ট (২৪–৭২ ঘণ্টা)
              </h3>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <select
                  value={wdSource}
                  onChange={(e) =>
                    setWdSource(
                      e.target.value === 'referral_commission'
                        ? 'referral_commission'
                        : e.target.value === 'point_settlement'
                          ? 'point_settlement'
                          : 'wallet',
                    )
                  }
                  className="rounded-xl border border-slate-300 px-3 py-2 bg-white"
                >
                  <option value="wallet">ডিজিটাল ওয়ালেট (৳)</option>
                  <option value="referral_commission">রেফারেল কমিশন (৳)</option>
                  <option value="point_settlement">পয়েন্ট সেটেলমেন্ট (১ Pt = ৳১)</option>
                </select>
                <select
                  value={wdMethod}
                  onChange={(e) => setWdMethod(e.target.value as 'bkash' | 'nagad' | 'bank')}
                  className="rounded-xl border border-slate-300 px-3 py-2 bg-white"
                >
                  <option value="bkash">bKash</option>
                  <option value="nagad">Nagad</option>
                  <option value="bank">Bank Transfer</option>
                </select>
                <input
                  value={wdAccount}
                  onChange={(e) => setWdAccount(e.target.value)}
                  placeholder="অ্যাকাউন্ট / মোবাইল নম্বর"
                  className="rounded-xl border border-slate-300 px-3 py-2 font-mono"
                  required
                />
                <input
                  value={wdName}
                  onChange={(e) => setWdName(e.target.value)}
                  placeholder="অ্যাকাউন্টধারীর নাম"
                  className="rounded-xl border border-slate-300 px-3 py-2"
                  required
                />
              </div>
              {wdSource === 'point_settlement' && (
                <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-[11px] text-amber-900">
                  জমাকৃত পয়েন্ট প্রথমে কোম্পানি ট্রেজারিতে হোল্ড থাকবে। সুপার অ্যাডমিন উৎস যাচাই ও ব্যাংক/MFS TrxID নিশ্চিত করলেই Paid হিসেবে সম্পন্ন হবে।
                </div>
              )}
              <input
                type="number"
                min={50}
                value={wdAmount}
                onChange={(e) => setWdAmount(e.target.value)}
                placeholder={
                  wdSource === 'point_settlement'
                    ? 'সেটেলমেন্ট পয়েন্ট (সর্বনিম্ন ৫০ Pts = ৳৫০)'
                    : 'উত্তোলনের পরিমাণ (সর্বনিম্ন ৳৫০)'
                }
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-mono"
                required
              />
              <button type="submit" className="w-full py-2.5 rounded-xl bg-[#8E1B31] text-white text-xs font-bold">
                {isSignedIn ? 'অনুরোধ জমা দিন' : 'সাইন ইন করে অনুরোধ জমা দিন'}
              </button>
            </form>

            {/* Apply Referral Code + History */}
            <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
              {!profile?.referredByCode ? (
                <form onSubmit={handleApplyRef} className="space-y-2.5">
                  <h3 className="text-sm font-bold text-slate-900">রেফারেল কোড ব্যবহার করুন</h3>
                  <div className="flex gap-2">
                    <input
                      value={applyCode}
                      onChange={(e) => setApplyCode(e.target.value)}
                      placeholder="PR360-XXXXXXXX"
                      className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs font-mono uppercase"
                    />
                    <button type="submit" className="px-4 py-2 rounded-xl bg-[#0F766E] text-white text-xs font-bold">
                      যুক্ত করুন
                    </button>
                  </div>
                  <p className="text-[11px] text-slate-500">সেল্ফ-রেফারেল ও ডুপ্লিকেট কমিশন স্বয়ংক্রিয়ভাবে ব্লক করা হয়।</p>
                </form>
              ) : (
                <div className="rounded-xl bg-teal-50 border border-teal-200 p-3 text-xs text-teal-900 font-semibold">
                  রেফারকৃত কোড: <span className="font-mono">{profile.referredByCode}</span>
                </div>
              )}

              <div className="space-y-2">
                <h4 className="text-xs font-bold text-slate-800">উত্তোলন ও সেটেলমেন্ট অনুরোধ ({withdrawals.length})</h4>
                <div className="space-y-1.5 max-h-44 overflow-y-auto text-xs">
                  {withdrawals.length === 0 ? (
                    <p className="text-slate-400">কোনো অনুরোধ নেই।</p>
                  ) : (
                    withdrawals.map((w) => (
                      <div key={w.id} className="flex items-center justify-between border border-slate-100 rounded-xl px-3 py-2 gap-2">
                        <div>
                          <div className="font-mono font-bold flex items-center gap-1.5">
                            <span>{w.requestCode} · ৳{w.netAmount}</span>
                            {w.sourceType === 'point_settlement' && (
                              <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[9px] font-bold">
                                পয়েন্ট সেটেলমেন্ট
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-slate-500 uppercase">
                            {w.method} · {w.accountNumber} {w.payoutReference ? `· Trx: ${w.payoutReference}` : ''}
                          </div>
                        </div>
                        <span className="px-2 py-0.5 rounded bg-slate-100 text-[10px] font-bold uppercase shrink-0">
                          {w.status}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Immutable Ledger Entries for this user */}
          {ledgers.length > 0 && (
            <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
              <h3 className="text-xs font-bold text-slate-900">যাচাইকৃত লেজার ও পয়েন্ট ইতিহাস</h3>
              <div className="divide-y divide-slate-100 text-xs">
                {ledgers.slice(0, 20).map((l) => (
                  <div key={l.id} className="py-2 flex items-center justify-between gap-2">
                    <div>
                      <div className="font-semibold text-slate-900">{l.reason || l.ledgerType}</div>
                      <div className="text-[10px] font-mono text-slate-400">
                        {l.entryRef} · {l.ledgerType}
                      </div>
                    </div>
                    <span
                      className={`font-mono font-bold inline-flex items-center gap-0.5 shrink-0 ${
                        l.direction === 'credit' ? 'text-emerald-700' : 'text-rose-700'
                      }`}
                    >
                      {l.direction === 'credit' ? <ArrowDownLeft className="w-3.5 h-3.5" /> : <ArrowUpRight className="w-3.5 h-3.5" />}
                      {l.ledgerType.startsWith('point_') ? `${l.amount} Pts` : `৳${l.amount}`}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      {/* TAB 2: DAILY WORK ATTENDANCE & MONTHLY POINT STATEMENT */}
      {subTab === 'work_points' && (
        <div className="space-y-5">
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Clock className="w-4 h-4 text-[#0F766E]" /> দৈনিক কাজ, উপস্থিতি ও পয়েন্ট উপার্জন
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  কেবল অ্যাপ চালু রাখলে পয়েন্ট দেওয়া হয় না — প্রকৃত কাজ, চেক-ইন/আউট, দৈনিক বিবরণ ও অনুমোদনের ভিত্তিতে পয়েন্ট যুক্ত হয়।
                </p>
              </div>
              {monthlySummary && (
                <div className="rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2 text-xs">
                  <span className="font-semibold text-slate-500">{monthlySummary.month} সারসংক্ষেপ: </span>
                  <span className="font-mono font-bold text-emerald-700">{monthlySummary.approvedPoints} Pts</span>
                  <span className="text-slate-400 mx-1.5">·</span>
                  <span className="font-mono text-slate-700">{monthlySummary.actualMinutes} মিনিট</span>
                </div>
              )}
            </div>

            {!isSignedIn ? (
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 text-center space-y-2">
                <p className="text-xs text-slate-600">দৈনিক উপস্থিতি ও কাজের পয়েন্ট জমা দিতে সাইন ইন করুন।</p>
                <button
                  type="button"
                  onClick={onRequireSignIn}
                  className="px-4 py-2 rounded-xl bg-[#8E1B31] text-white text-xs font-bold"
                >
                  সাইন ইন করুন
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    disabled={workBusy || Boolean(todayLog)}
                    onClick={() => void handleWorkAction('check-in')}
                    className="px-4 py-2.5 rounded-xl bg-[#0F766E] text-white text-xs font-bold disabled:opacity-45 flex items-center gap-1.5"
                  >
                    <LogIn className="w-4 h-4" /> আজকের চেক-ইন
                  </button>
                  <button
                    type="button"
                    disabled={workBusy || !todayLog || Boolean(todayLog.checkOutAt)}
                    onClick={() => void handleWorkAction('break')}
                    className="px-4 py-2.5 rounded-xl bg-amber-100 text-amber-900 text-xs font-bold disabled:opacity-45 flex items-center gap-1.5"
                  >
                    <Coffee className="w-4 h-4" />
                    {todayLog?.status === 'on_break' ? 'বিরতি শেষ (কাজ শুরু)' : 'বিরতি নিন'}
                  </button>
                  {todayLog && (
                    <span className="px-3 py-1.5 rounded-xl bg-slate-100 text-slate-800 text-xs font-semibold">
                      আজকের স্ট্যাটাস: <span className="font-mono uppercase">{todayLog.status}</span>
                      {todayLog.breakMinutes > 0 && ` · বিরতি ${todayLog.breakMinutes}মি.`}
                    </span>
                  )}
                </div>

                {todayLog && !todayLog.checkOutAt && (
                  <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-2.5">
                    <label className="block text-xs font-bold text-slate-700">
                      দৈনিক কাজের বিবরণ (Check-Out এর জন্য বাধ্যতামূলক)
                    </label>
                    <textarea
                      rows={2}
                      value={activityNote}
                      onChange={(e) => setActivityNote(e.target.value)}
                      placeholder="আজ আপনি কী কী গ্রাহক/অর্ডার/মার্কেটিং কাজ সম্পন্ন করেছেন তা সংক্ষেপে লিখুন..."
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                    />
                    <button
                      type="button"
                      disabled={workBusy || activityNote.trim().length < 5}
                      onClick={() => void handleWorkAction('check-out')}
                      className="px-4 py-2 rounded-xl bg-[#8E1B31] text-white text-xs font-bold disabled:opacity-45 inline-flex items-center gap-1.5"
                    >
                      <LogOut className="w-4 h-4" /> চেক-আউট ও অনুমোদনের জন্য জমা দিন
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
            <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
              <h4 className="text-xs font-bold text-slate-900">কাজের লগ ও মাসিক পয়েন্ট স্টেটমেন্ট ({workLogs.length})</h4>
            </div>
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="p-3">তারিখ / উৎস</th>
                  <th className="p-3">কাজের বিবরণ</th>
                  <th className="p-3">সময়</th>
                  <th className="p-3">অনুরোধ / অনুমোদিত পয়েন্ট</th>
                  <th className="p-3">স্ট্যাটাস / TX</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {workLogs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="p-6 text-center text-slate-400">
                      এখনো কোনো কাজের লগ বা পয়েন্ট বরাদ্দ নেই।
                    </td>
                  </tr>
                ) : (
                  workLogs.map((l) => (
                    <tr key={l.id}>
                      <td className="p-3">
                        <div className="font-mono font-bold text-slate-900">{l.workDate}</div>
                        <div className="text-[10px] text-slate-500">{l.sourceType}</div>
                      </td>
                      <td className="p-3 max-w-[240px] text-slate-700">{l.dailyActivityNote || l.reason || '—'}</td>
                      <td className="p-3 font-mono text-slate-600">{l.actualMinutes} মিনিট</td>
                      <td className="p-3 font-mono font-bold">
                        {l.requestedPoints} → <span className="text-emerald-700">{l.grantedPoints} Pts</span>
                      </td>
                      <td className="p-3">
                        <span className="px-2 py-0.5 rounded bg-slate-100 text-[10px] font-bold uppercase">{l.status}</span>
                        {l.txId && <div className="text-[10px] font-mono text-slate-400 mt-0.5">{l.txId}</div>}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {settlements.length > 0 && (
            <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2">
              <h4 className="text-xs font-bold text-slate-900">পয়েন্ট সেটেলমেন্ট ইতিহাস ({settlements.length})</h4>
              <div className="space-y-1.5 text-xs">
                {settlements.map((s) => (
                  <div key={s.id} className="flex items-center justify-between border border-slate-100 rounded-xl px-3 py-2">
                    <div>
                      <span className="font-mono font-bold">{s.requestCode}</span> · {s.amount} Pts (= ৳{s.netAmount})
                      {s.payoutReference && <span className="ml-2 font-mono text-emerald-700">TrxID: {s.payoutReference}</span>}
                    </div>
                    <span className="px-2 py-0.5 rounded bg-slate-100 text-[10px] font-bold uppercase">{s.status}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: MEMBER POINT TRANSFER & ROLE UPGRADE APPLICATION */}
      {subTab === 'transfer_upgrade' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Atomic Member-to-Member Point Transfer */}
          <form onSubmit={handlePointTransfer} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Send className="w-4 h-4 text-[#0F766E]" /> সদস্য-থেকে-সদস্য পয়েন্ট ট্রান্সফার
            </h3>
            <p className="text-[11px] text-slate-500">
              প্রাপকের ডিজিটাল নম্বর (PCN-...), কোম্পানি আইডি (PC-...) অথবা QR টোকেন (PQR-...) দিয়ে তাৎক্ষণিক অ্যাটমিক পয়েন্ট পাঠান (১ Point = ৳{rateBdt})।
            </p>
            <input
              value={transferTo}
              onChange={(e) => setTransferTo(e.target.value)}
              placeholder="প্রাপকের PCN-... / PC-... / PQR-..."
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-mono"
              required
            />
            <input
              type="number"
              min={1}
              max={200000}
              value={transferAmt}
              onChange={(e) => setTransferAmt(e.target.value)}
              placeholder="পয়েন্টের পরিমাণ"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-mono"
              required
            />
            <input
              value={transferNote}
              onChange={(e) => setTransferNote(e.target.value)}
              placeholder="ট্রান্সফার নোট (ঐচ্ছিক)"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
            />
            <div className="relative pt-2">
              <button
                type="button"
                onMouseDown={startHoldTransfer}
                onMouseUp={cancelHoldTransfer}
                onMouseLeave={cancelHoldTransfer}
                onTouchStart={startHoldTransfer}
                onTouchEnd={cancelHoldTransfer}
                className="relative w-full py-3.5 rounded-xl bg-gradient-to-r from-[#0F766E] to-emerald-700 text-white text-xs sm:text-sm font-bold shadow-md overflow-hidden select-none active:scale-[0.99] transition-all cursor-pointer flex items-center justify-center"
              >
                {/* Hold Progress Fill */}
                <div
                  className="absolute inset-y-0 left-0 bg-teal-400/40 transition-all ease-linear"
                  style={{ width: `${holdProgress}%` }}
                />

                {/* Animated Rocket and Text */}
                <div className="relative z-10 flex items-center justify-center gap-2">
                  <div
                    className={`transition-all duration-700 ease-out ${
                      rocketLaunching
                        ? '-translate-y-24 scale-150 opacity-0'
                        : isHolding
                          ? 'scale-110 -translate-y-0.5 animate-bounce'
                          : ''
                    }`}
                  >
                    <Rocket className={`w-5 h-5 text-amber-300 transition-transform ${isHolding ? '-rotate-45' : ''}`} />
                  </div>
                  <span>
                    {rocketLaunching
                      ? 'রকেট উড়ছে... পয়েন্ট পাঠানো হচ্ছে!'
                      : isHolding
                        ? `চেপে ধরে রাখুন (${Math.round(holdProgress)}%)`
                        : 'পয়েন্ট পাঠাতে চেপে ধরে রাখুন 🚀'}
                  </span>
                </div>
              </button>
              <p className="text-[10px] text-center text-slate-400 mt-1">
                ভুল ট্রান্সফার রোধে বাটনটি দেড় (১.৫) সেকেন্ড চেপে ধরে রাখুন
              </p>
            </div>
          </form>

          {/* Role Upgrade / Ownership Application (Preserves ID, KYC & History) */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
            <form onSubmit={handleRoleUpgradeApply} className="space-y-3">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Award className="w-4 h-4 text-[#8E1B31]" /> পদবি উন্নয়ন ও মালিকানা আবেদন
              </h3>
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-2.5 text-[11px] text-slate-600 flex items-start gap-2">
                <Shield className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                <span>
                  বর্তমান অ্যাকাউন্ট থেকেই যেকোনো স্তরে (মার্কেটিং টিম, ডিলার, ডিপো, জেলা/বিভাগ বা কোম্পানি মালিকানা) উন্নীত হওয়া যায় — স্থায়ী ID, KYC ও পয়েন্ট অপরিবর্তিত থাকে।
                </span>
              </div>
              <select
                value={reqTier}
                onChange={(e) => setReqTier(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs bg-white"
              >
                {tiers
                  .filter((t) => t.key !== 'customer')
                  .map((t) => (
                    <option key={t.key} value={t.key}>
                      {t.label}
                    </option>
                  ))}
              </select>
              <div className="grid grid-cols-3 gap-2 text-xs">
                <input
                  value={reqDivision}
                  onChange={(e) => setReqDivision(e.target.value)}
                  placeholder="বিভাগ (ঐচ্ছিক)"
                  className="rounded-xl border border-slate-300 px-2.5 py-2"
                />
                <input
                  value={reqDistrict}
                  onChange={(e) => setReqDistrict(e.target.value)}
                  placeholder="জেলা (ঐচ্ছিক)"
                  className="rounded-xl border border-slate-300 px-2.5 py-2"
                />
                <input
                  value={reqThana}
                  onChange={(e) => setReqThana(e.target.value)}
                  placeholder="থানা (ঐচ্ছিক)"
                  className="rounded-xl border border-slate-300 px-2.5 py-2"
                />
              </div>
              <textarea
                rows={2}
                value={reqJustify}
                onChange={(e) => setReqJustify(e.target.value)}
                placeholder="আবেদনের কারণ, অভিজ্ঞতা ও এলাকা লিখুন (কমপক্ষে ১০ অক্ষর)..."
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                required
              />
              <button type="submit" className="w-full py-2.5 rounded-xl bg-[#8E1B31] text-white text-xs font-bold">
                উন্নয়ন আবেদন জমা দিন
              </button>
            </form>

            {myApps.length > 0 && (
              <div className="space-y-1.5 border-t border-slate-100 pt-3">
                <h4 className="text-xs font-bold text-slate-800">আমার পদবি উন্নয়ন আবেদনসমূহ ({myApps.length})</h4>
                <div className="space-y-1.5 max-h-36 overflow-y-auto text-xs">
                  {myApps.map((a) => (
                    <div key={a.id} className="flex items-center justify-between border border-slate-100 rounded-xl px-3 py-2">
                      <div>
                        <div className="font-mono font-bold">
                          {a.applicationCode} · {a.requestedTier}
                        </div>
                        <div className="text-[10px] text-slate-500">{a.reviewNote || a.justification.slice(0, 60)}</div>
                      </div>
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-[10px] font-bold uppercase">{a.status}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Account Recovery Workflow (Zero Duplicate Account Creation) */}
          <form onSubmit={handleAccountRecover} className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">পূর্বের অ্যাকাউন্ট পুনরুদ্ধার (Single-Account Recovery)</h3>
              <p className="text-[11px] text-slate-500">
                একটি জাতীয় পরিচয়পত্রে শুধু একটি স্থায়ী অ্যাকাউন্ট অনুমোদিত। পুরোনো অ্যাকাউন্ট ফিরে পেতে নতুন অ্যাকাউন্ট না খুলে এখানে পুনরুদ্ধারের অনুরোধ দিন।
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 text-xs">
              <input value={recNid} onChange={(e) => setRecNid(e.target.value)} placeholder="NID নম্বর (ঐচ্ছিক)" className="rounded-xl border border-slate-300 px-3 py-2 font-mono" />
              <input type="email" value={recEmail} onChange={(e) => setRecEmail(e.target.value)} placeholder="নিবন্ধিত ইমেইল (ঐচ্ছিক)" className="rounded-xl border border-slate-300 px-3 py-2" />
              <input value={recCompanyId} onChange={(e) => setRecCompanyId(e.target.value)} placeholder="কোম্পানি আইডি (PC-...)" className="rounded-xl border border-slate-300 px-3 py-2 font-mono" />
              <input value={recPhone} onChange={(e) => setRecPhone(e.target.value)} placeholder="যোগাযোগ মোবাইল" className="rounded-xl border border-slate-300 px-3 py-2 font-mono" />
            </div>
            <div className="flex flex-wrap gap-2">
              <input
                value={recReason}
                onChange={(e) => setRecReason(e.target.value)}
                placeholder="পুনরুদ্ধারের কারণ লিখুন..."
                className="flex-1 min-w-[220px] rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
              <button type="submit" className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold">
                পুরোনো অ্যাকাউন্ট রিকভারি অনুরোধ পাঠান
              </button>
            </div>
          </form>
        </div>
      )}

      {/* TAB 4: STRICTLY SCOPED UNIT ADMIN HUB (NEVER RENDERED FOR CUSTOMERS) */}
      {subTab === 'unit_admin' && hasUnitAdminAccess && (
        <UnitAdminHubPanel mode="unit_admin" />
      )}
    </section>
  );
}

