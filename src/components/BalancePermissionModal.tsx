import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Coins,
  CreditCard,
  Eye,
  EyeOff,
  FileCheck2,
  HeartHandshake,
  Landmark,
  RefreshCw,
  RotateCcw,
  Search,
  Shield,
  ShieldAlert,
  ShieldCheck,
  TrendingUp,
  User,
  Users,
  X,
} from 'lucide-react';
import { optionalAuthFetch } from '../lib/firebase.ts';
import { formatProfessionalName } from '../lib/nameFormat.ts';

interface AccountVisibilityRow {
  uid: string;
  displayName: string;
  companyUserId: string;
  digitalCommNumber?: string;
  cardNumber4x4: string;
  phone?: string;
  maskedPhone: string;
  email?: string;
  referredByCode?: string;
  role: string;
  hierarchyTier: string;
  walletBalance?: number;
  availablePoints?: number;
  earnedPoints?: number;
  workPoints?: number;
  balanceDisplayAllowed: boolean;
  balanceDisplayApproved: boolean;
  hasIncomingCredit: boolean;
  reason: 'super_admin' | 'admin_approved' | 'transfer_received' | 'pending_permission';
  createdAt?: string;
}

interface DpsAdminRow {
  id: string;
  userUid: string;
  companyUserId: string;
  dpsNumber: string;
  holderName: string;
  holderRole: string;
  status: 'active' | 'matured' | 'waived_death_claim';
  monthlyInstallment: number;
  totalDeposited: number;
  installmentsPaid: number;
  deathInsuranceCoverage: number;
  deathClaimStatus: 'active_insured' | 'pending_review' | 'waived_and_settled';
  debtWaivedAmount: number;
  deathClaimNote?: string;
  nomineeName: string;
  nomineeRelation: string;
  isOwnerDps: boolean;
  createdAt: string;
}

interface LegalEntityInfo {
  legalName: string;
  legalNameEn: string;
  incorporationNumber: string;
  regulator: string;
  authorizedCapitalBdt: number;
  paidUpCapitalBdt: number;
  totalShares: number;
  nominalValuePerShareBdt: number;
  registeredOffice: string;
}

interface OwnerPartnerData {
  uid: string;
  companyUserId: string;
  displayName: string;
  roleTitle: string;
  equitySharePercent: number;
  paidUpCapitalBdt: number;
  walletBalanceBdt?: number;
  availablePoints?: number;
  kycStatus: string;
  nidNumberMasked: string;
  settlementBankAccount: {
    bankName: string;
    accountName: string;
    accountNumberMasked: string;
    routingNumber: string;
    branchName: string;
  };
  cardToken: string;
  cardMasked: string;
  status: string;
}

interface SafeMoneyPolicyInfo {
  ratePerThousand: number;
  enabled: boolean;
  minAmountBdt: number;
  eligibleChannels: string[];
}

interface TrialBalanceData {
  generatedAt: string;
  totalDebitsBdt: number;
  totalCreditsBdt: number;
  varianceBdt: number;
  isBalanced: boolean;
  bankSettledBalanceBdt: number;
  customerWalletsTotalBdt: number;
  safeMoneyFundBalanceBdt: number;
  dealerCreditLimitsTotalBdt: number;
  pendingSettlementsTotalBdt: number;
}

interface ReconciliationLedger {
  id: number;
  ledgerType: string;
  entryRef: string;
  userUid: string;
  direction: string;
  amount: number;
  previousBalance: number;
  newBalance: number;
  reason: string;
  status: string;
  createdAt: string;
}

interface ForensicReconciliationProof {
  generatedAt: string;
  unpairedLedgerEntries: Array<{
    id: number;
    entryRef: string;
    ledgerType: string;
    userUid: string;
    companyUserId: string;
    direction: string;
    amountBdt: number;
    sourceHint: string;
    destinationHint: string;
    rootCauseBn: string;
    createdAt: string;
  }>;
  walletBackingProof: {
    totalCustomerWalletsBdt: number;
    ledgerBackedTotalBdt: number;
    unbackedLegacyTotalBdt: number;
    accounts: Array<{
      uid: string;
      companyUserId: string;
      displayName: string;
      walletBalanceBdt: number;
      ledgerNetBdt: number;
      demoTxCount: number;
      demoTxDebitBdt: number;
      unbackedResidualBdt: number;
      classification: 'LEDGER_BACKED' | 'PARTIALLY_BACKED' | 'LEGACY_UNBACKED_RESIDUAL';
      provenanceBn: string;
    }>;
  };
  pointsBackingProof: {
    totalAvailablePoints: number;
    accounts: Array<{
      uid: string;
      companyUserId: string;
      displayName: string;
      availablePoints: number;
      ledgerPointsNet: number;
      ledgerMatched: boolean;
      provenanceBn: string;
    }>;
  };
  pendingOrdersProof: {
    pendingTotalBdt: number;
    orders: Array<{
      orderId: number;
      orderCode: string;
      userUid: string;
      productName: string;
      totalPriceBdt: number;
      paymentMethod: string;
      status: string;
      trackingId: string;
      ledgerMatchedBdt: number;
      verificationStatus: 'COD_AWAITING_DELIVERY_COLLECTION' | 'GATEWAY_PENDING' | 'SETTLED_IN_LEDGER';
      explanationBn: string;
      createdAt: string;
    }>;
  };
  unlinkedWalletTransactions: {
    count: number;
    totalAmountBdt: number;
    transactions: Array<{
      id: number;
      txRef: string;
      userUid: string;
      txType: string;
      direction: string;
      amountBdt: number;
      counterparty: string;
      status: string;
      createdAt: string;
    }>;
  };
  bankGradeChecklist: {
    trialBalanceZeroVariance: boolean;
    allWalletsLedgerBacked: boolean;
    allPendingOrdersAccountedFor: boolean;
    zeroSyntheticReserves: boolean;
    overallBankGradeReady: boolean;
  };
}

interface LiveDbVerificationProof {
  verifiedAt: string;
  dbEngine: string;
  ledgerRowCount: number;
  verifiedDebitSumBdt: number;
  verifiedCreditSumBdt: number;
  varianceBdt: number;
  dbTrialBalanceEqual: boolean;
  safeMoneyLedgerBalanceBdt: number;
  safeMoneyUserRowBalanceBdt: number;
  safeMoneyParityOk: boolean;
  customerWalletsSumBdt: number;
  availablePointsSum: number;
  pendingOrdersCount: number;
  pendingOrdersSumBdt: number;
  auditLogCount: number;
  unpairedLedgerCount: number;
}

export function BalancePermissionModal({
  themeColor = '#0b4da2',
  onClose,
}: {
  gateToken?: string;
  themeColor?: string;
  onClose: () => void;
}) {
  const [activeTab, setActiveTab] = useState<'customers' | 'dps' | 'owners'>('customers');
  const [rows, setRows] = useState<AccountVisibilityRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyUid, setBusyUid] = useState('');
  const [search, setSearch] = useState('');
  const [expandedUid, setExpandedUid] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  // DPS state
  const [dpsAccounts, setDpsAccounts] = useState<DpsAdminRow[]>([]);
  const [totalDeposits, setTotalDeposits] = useState(0);
  const [totalInsured, setTotalInsured] = useState(0);
  const [totalWaived, setTotalWaived] = useState(0);
  const [safeFundBalance, setSafeFundBalance] = useState(0);
  const [waiverTarget, setWaiverTarget] = useState<DpsAdminRow | null>(null);
  const [waiverAmount, setWaiverAmount] = useState<string>('50000');
  const [waiverNote, setWaiverNote] = useState<string>('');
  const [waiverSubmitting, setWaiverSubmitting] = useState(false);

  // Bank-Grade Treasury & Reconciliation state (C-200165/2025)
  const [legalEntity, setLegalEntity] = useState<LegalEntityInfo | null>(null);
  const [ownersList, setOwnersList] = useState<OwnerPartnerData[]>([]);
  const [trialBalance, setTrialBalance] = useState<TrialBalanceData | null>(null);
  const [reconciliationLedgers, setReconciliationLedgers] = useState<ReconciliationLedger[]>([]);
  const [safeMoneyPolicy, setSafeMoneyPolicy] = useState<SafeMoneyPolicyInfo | null>(null);
  const [policyRateInput, setPolicyRateInput] = useState<string>('4');
  const [policySaving, setPolicySaving] = useState(false);
  const [reversingLedgerId, setReversingLedgerId] = useState<number | null>(null);
  const [revealedCards, setRevealedCards] = useState<Record<string, boolean>>({});
  const [reconciling, setReconciling] = useState(false);
  const [forensic, setForensic] = useState<ForensicReconciliationProof | null>(null);
  const [dbProof, setDbProof] = useState<LiveDbVerificationProof | null>(null);
  const [pairingLedgerId, setPairingLedgerId] = useState<number | null>(null);
  const [resolvingWalletUid, setResolvingWalletUid] = useState<string>('');
  const [legacyBankRefInput, setLegacyBankRefInput] = useState<string>('');

  const loadList = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await optionalAuthFetch('/api/admin/users/balance-visibility');
      const data = await res.json();
      if (!res.ok || !Array.isArray(data?.accounts)) {
        setError(data?.error || 'কাস্টমার অ্যাকাউন্ট তালিকা লোড করা যায়নি।');
        return;
      }
      setRows(data.accounts as AccountVisibilityRow[]);
    } catch {
      setError('সার্ভারের সাথে সংযোগ ব্যর্থ হয়েছে।');
    } finally {
      setLoading(false);
    }
  };

  const loadDpsList = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await optionalAuthFetch('/api/admin/dps/all');
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data?.error || 'ডিপিএস তালিকা লোড করা যায়নি।');
        return;
      }
      setDpsAccounts(data.accounts || []);
      setTotalDeposits(data.totalDeposits || 0);
      setTotalInsured(data.totalActiveInsured || 0);
      setTotalWaived(data.totalDeathClaimsWaived || 0);
      setSafeFundBalance(data.safeMoneyFundBalance || 0);
    } catch {
      setError('ডিপিএস তথ্য লোড করতে ব্যর্থ হয়েছে।');
    } finally {
      setLoading(false);
    }
  };

  const loadReconciliation = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await optionalAuthFetch('/api/admin/owners/reconciliation');
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data?.error || 'রিকনসিলিয়েশন রিপোর্ট লোড করা যায়নি।');
        return;
      }
      if (data.legalEntity) setLegalEntity(data.legalEntity);
      if (Array.isArray(data.owners)) setOwnersList(data.owners);
      if (data.trialBalance) {
        setTrialBalance(data.trialBalance);
        setSafeFundBalance(data.trialBalance.safeMoneyFundBalanceBdt || 0);
      }
      if (data.safeMoneyPolicy) {
        setSafeMoneyPolicy(data.safeMoneyPolicy);
        setPolicyRateInput(String(data.safeMoneyPolicy.ratePerThousand ?? 4));
      }
      if (Array.isArray(data.recentLedgers)) setReconciliationLedgers(data.recentLedgers);
      if (data.forensicReconciliation) setForensic(data.forensicReconciliation as ForensicReconciliationProof);
      if (data.dbVerificationProof) setDbProof(data.dbVerificationProof as LiveDbVerificationProof);
    } catch {
      setError('ট্রেজারি ও অডিট রিপোর্ট লোড করতে ব্যর্থ হয়েছে।');
    } finally {
      setLoading(false);
    }
  };

  const handlePairUnpairedLedger = async (ledgerId: number) => {
    setPairingLedgerId(ledgerId);
    setError('');
    setMessage('');
    try {
      const headers = { 'Content-Type': 'application/json' };
      const res = await optionalAuthFetch('/api/admin/audit/pair-unpaired-ledger', {
        method: 'POST',
        headers,
        body: JSON.stringify({ ledgerId }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data?.error || 'কাউন্টার-এন্ট্রি যুক্ত করা যায়নি।');
        return;
      }
      setMessage(`লেজার #${ledgerId}-এর বিপরীতে কাউন্টার-ডেবিট (${data.pairedEntryRef}) যুক্ত করে ডেবিট-ক্রেডিট সমতা ফেরানো হয়েছে।`);
      await loadReconciliation();
    } catch {
      setError('সার্ভারে সংযোগ ব্যর্থ হয়েছে।');
    } finally {
      setPairingLedgerId(null);
    }
  };

  const handleResolveLegacyWallet = async (
    targetUid: string,
    action: 'WRITE_OFF_DEMO' | 'CAPITALIZE_BANK_DEPOSIT',
  ) => {
    setResolvingWalletUid(targetUid);
    setError('');
    setMessage('');
    try {
      const headers = { 'Content-Type': 'application/json' };
      const res = await optionalAuthFetch('/api/admin/audit/resolve-legacy-wallet', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          targetUid,
          action,
          referenceNo: legacyBankRefInput.trim(),
          note:
            action === 'CAPITALIZE_BANK_DEPOSIT'
              ? 'Verified Bank Capitalization'
              : 'Legacy Demo Residual Cleanup',
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data?.error || 'লিগ্যাসি ওয়ালেট সমন্বয় ব্যর্থ হয়েছে।');
        return;
      }
      setLegacyBankRefInput('');
      setMessage(
        action === 'CAPITALIZE_BANK_DEPOSIT'
          ? `৳${Number(data.amountBdt || 0).toLocaleString('en-US')} ব্যাংক রেফারেন্সের মাধ্যমে লেজার-সমর্থিত করা হয়েছে (${data.entryRef})।`
          : `৳${Number(data.amountBdt || 0).toLocaleString('en-US')} পুরোনো ডেমো ব্যালেন্স অডিট রাইট-অফ করা হয়েছে (${data.entryRef})।`,
      );
      await loadReconciliation();
    } catch {
      setError('সার্ভারে সংযোগ ব্যর্থ হয়েছে।');
    } finally {
      setResolvingWalletUid('');
    }
  };

  useEffect(() => {
    if (activeTab === 'customers') {
      void loadList();
    } else if (activeTab === 'dps') {
      void loadDpsList();
    } else if (activeTab === 'owners') {
      void loadReconciliation();
    }
  }, [activeTab]);

  const handleRunReconciliation = async () => {
    setReconciling(true);
    setError('');
    setMessage('');
    try {
      const res = await optionalAuthFetch('/api/admin/owners/reconcile-circulation', {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data?.error || 'অডিট ভেরিফিকেশন ব্যর্থ হয়েছে।');
        return;
      }
      setMessage('বাস্তব হিসাব ও কর্পোরেট অডিট সফলভাবে যাচাই ও সিঙ্ক করা হয়েছে।');
      await loadReconciliation();
    } catch {
      setError('সার্ভারে সংযোগ ব্যর্থ হয়েছে।');
    } finally {
      setReconciling(false);
    }
  };

  const toggleRevealCard = (uid: string) => {
    setRevealedCards((prev) => ({ ...prev, [uid]: !prev[uid] }));
  };

  const handleSaveSafeMoneyPolicy = async () => {
    setPolicySaving(true);
    setError('');
    setMessage('');
    try {
      const headers = { 'Content-Type': 'application/json' };
      const res = await optionalAuthFetch('/api/admin/safe-money/policy', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          ratePerThousand: Number(policyRateInput) || 0,
          enabled: safeMoneyPolicy ? safeMoneyPolicy.enabled : true,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data?.error || 'সেফ মানি পলিসি আপডেট করা যায়নি।');
        return;
      }
      setSafeMoneyPolicy(data.policy);
      setPolicyRateInput(String(data.policy.ratePerThousand));
      setMessage(`সেফ মানি ফি হার প্রতি হাজারে ৳${data.policy.ratePerThousand} হিসেবে সংরক্ষিত হয়েছে।`);
    } catch {
      setError('সার্ভারে সংযোগ ব্যর্থ হয়েছে।');
    } finally {
      setPolicySaving(false);
    }
  };

  const handleToggleSafeMoneyEnabled = async () => {
    if (!safeMoneyPolicy) return;
    setPolicySaving(true);
    setError('');
    setMessage('');
    try {
      const headers = { 'Content-Type': 'application/json' };
      const res = await optionalAuthFetch('/api/admin/safe-money/policy', {
        method: 'POST',
        headers,
        body: JSON.stringify({ enabled: !safeMoneyPolicy.enabled }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data?.error || 'সেফ মানি স্ট্যাটাস পরিবর্তন করা যায়নি।');
        return;
      }
      setSafeMoneyPolicy(data.policy);
      setMessage(data.policy.enabled ? 'সেফ মানি রিজার্ভ জমা চালু করা হয়েছে।' : 'সেফ মানি রিজার্ভ জমা সাময়িকভাবে বন্ধ করা হয়েছে।');
    } catch {
      setError('সার্ভারে সংযোগ ব্যর্থ হয়েছে।');
    } finally {
      setPolicySaving(false);
    }
  };

  const handleReverseLedger = async (ledger: ReconciliationLedger) => {
    setReversingLedgerId(ledger.id);
    setError('');
    setMessage('');
    try {
      const headers = { 'Content-Type': 'application/json' };
      const res = await optionalAuthFetch('/api/admin/ledger/reverse', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          ledgerId: ledger.id,
          reason: `Super Admin reconciliation adjustment for ${ledger.entryRef}`,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data?.error || 'লেজার রিভার্সাল সম্পন্ন করা যায়নি।');
        return;
      }
      setMessage(`লেজার #${ledger.id} (${ledger.entryRef})-এর বিপরীতে রিভার্সাল এন্ট্রি তৈরি হয়েছে।`);
      await loadReconciliation();
    } catch {
      setError('সার্ভারে সংযোগ ব্যর্থ হয়েছে।');
    } finally {
      setReversingLedgerId(null);
    }
  };

  const handleProcessWaiver = async () => {
    if (!waiverTarget) return;
    setWaiverSubmitting(true);
    setError('');
    setMessage('');
    try {
      const headers = { 'Content-Type': 'application/json' };
      const res = await optionalAuthFetch('/api/admin/dps/waive-death-claim', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          targetUid: waiverTarget.userUid,
          waivedAmount: Number(waiverAmount) || 0,
          note: waiverNote || 'সদস্যের অকাল মৃত্যুতে পরিবারের সমস্ত বকেয়া ঋণ ও দেনা ১০০% মওকুফ করা হয়েছে।',
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data?.error || 'ঋণ মওকুফ প্রক্রিয়া সম্পন্ন হয়নি।');
        return;
      }
      setMessage(`মৃত্যু দাবি সফলভাবে নিষ্পত্তি করা হয়েছে। ৳${Number(waiverAmount).toLocaleString('en-US')} ঋণ মওকুফ সম্পন্ন।`);
      setWaiverTarget(null);
      await loadDpsList();
    } catch {
      setError('সার্ভারে সংযোগ ব্যর্থ হয়েছে।');
    } finally {
      setWaiverSubmitting(false);
    }
  };

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (r) =>
        formatProfessionalName(r.displayName).toLowerCase().includes(q) ||
        (r.companyUserId || '').toLowerCase().includes(q) ||
        (r.cardNumber4x4 || '').toLowerCase().includes(q) ||
        (r.phone || '').toLowerCase().includes(q) ||
        (r.email || '').toLowerCase().includes(q),
    );
  }, [rows, search]);

  const filteredDps = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return dpsAccounts;
    return dpsAccounts.filter(
      (d) =>
        (d.holderName || '').toLowerCase().includes(q) ||
        (d.companyUserId || '').toLowerCase().includes(q) ||
        (d.dpsNumber || '').toLowerCase().includes(q),
    );
  }, [dpsAccounts, search]);

  const stats = useMemo(() => {
    const total = rows.length;
    const allowed = rows.filter((r) => r.balanceDisplayAllowed).length;
    const pending = total - allowed;
    return { total, allowed, pending };
  }, [rows]);

  const togglePermission = async (row: AccountVisibilityRow) => {
    const nextApproved = !row.balanceDisplayApproved;
    setBusyUid(row.uid);
    setError('');
    setMessage('');
    try {
      const headers = { 'Content-Type': 'application/json' };
      const res = await optionalAuthFetch('/api/admin/users/balance-permission', {
        method: 'POST',
        headers,
        body: JSON.stringify({ targetUid: row.uid, approved: nextApproved }),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) {
        setError(data?.error || 'অনুমতি পরিবর্তন ব্যর্থ হয়েছে।');
        return;
      }
      setRows((prev) =>
        prev.map((r) =>
          r.uid === row.uid
            ? {
                ...r,
                balanceDisplayApproved: nextApproved,
                balanceDisplayAllowed:
                  nextApproved || r.reason === 'super_admin' || r.hasIncomingCredit,
              }
            : r,
        ),
      );
      setMessage(
        nextApproved
          ? `${formatProfessionalName(row.displayName)}-কে ব্যালেন্স দেখার অনুমতি দেওয়া হয়েছে।`
          : `${formatProfessionalName(row.displayName)}-এর ব্যালেন্স দেখার অনুমতি বন্ধ করা হয়েছে (০-০-০)।`,
      );
    } catch {
      setError('সার্ভারে সংযোগ ব্যর্থ হয়েছে।');
    } finally {
      setBusyUid('');
    }
  };

  const getReasonBadge = (reason: AccountVisibilityRow['reason']) => {
    switch (reason) {
      case 'super_admin':
        return 'সুপার অ্যাডমিন (স্থায়ী)';
      case 'admin_approved':
        return 'অ্যাডমিন অনুমোদিত';
      case 'transfer_received':
        return 'টাকা প্রাপ্তির পর চালু';
      default:
        return '০-০-০ (অনুমতি অপেক্ষমাণ)';
    }
  };

  const formatDate = (iso?: string) => {
    if (!iso) return '—';
    try {
      return new Date(iso).toLocaleDateString('bn-BD', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      });
    } catch {
      return iso.slice(0, 10);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-3xl max-w-4xl w-full overflow-hidden shadow-2xl border border-slate-200 max-h-[92vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Header */}
        <div
          className="px-5 py-4 text-white flex items-center justify-between gap-3 shrink-0"
          style={{ background: themeColor }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <ShieldCheck className="w-5 h-5 shrink-0 text-emerald-300" />
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-extrabold truncate">
                ট্রেজারি ও অডিট পোর্টাল (সুপার অ্যাডমিন)
              </h3>
              <p className="text-[11px] text-white/85 truncate">
                প্রাচীন কেয়ার লিমিটেড (ইনকর্পোরেশন নং C-200165/2025) • বাস্তব ডাবল-এন্ট্রি লেজার ও ব্যাংক রিকনসিলিয়েশন
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                if (activeTab === 'customers') void loadList();
                else if (activeTab === 'dps') void loadDpsList();
                else void loadReconciliation();
              }}
              className="p-1.5 rounded-full bg-white/15 hover:bg-white/25"
              aria-label="রিফ্রেশ"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-full bg-white/15 hover:bg-white/25"
              aria-label="বন্ধ করুন"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* 3-Tab Navigation Bar */}
        <div className="flex border-b border-slate-200 bg-slate-100/70 p-1.5 gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('customers')}
            className={`flex-1 py-2 px-3 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-colors ${
              activeTab === 'customers'
                ? 'bg-white text-slate-900 shadow-xs border border-slate-200/80'
                : 'text-slate-600 hover:bg-white/50'
            }`}
          >
            <Users className="w-4 h-4 text-blue-600" />
            <span>কাস্টমার অ্যাকাউন্ট</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('dps')}
            className={`flex-1 py-2 px-3 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-colors ${
              activeTab === 'dps'
                ? 'bg-white text-slate-900 shadow-xs border border-slate-200/80'
                : 'text-slate-600 hover:bg-white/50'
            }`}
          >
            <Shield className="w-4 h-4 text-emerald-600" />
            <span>ডিপিএস ও মৃত্যু বীমা</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('owners')}
            className={`flex-1 py-2 px-3 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-colors ${
              activeTab === 'owners'
                ? 'bg-white text-slate-900 shadow-xs border border-slate-200/80'
                : 'text-slate-600 hover:bg-white/50'
            }`}
          >
            <Building2 className="w-4 h-4 text-purple-600" />
            <span>ট্রেজারি ও ব্যাংক রিকনসিলিয়েশন</span>
          </button>
        </div>

        {/* Feedback Messages */}
        {error && (
          <div className="mx-4 mt-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl p-3 text-xs flex items-center gap-2 shrink-0">
            <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
            <span>{error}</span>
          </div>
        )}
        {message && (
          <div className="mx-4 mt-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl p-3 text-xs flex items-center gap-2 shrink-0">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
            <span>{message}</span>
          </div>
        )}

        {/* Search Bar (Tabs 1 & 2) */}
        {activeTab !== 'owners' && (
          <div className="px-4 pt-3 pb-2 bg-white border-b border-slate-100 shrink-0">
            <div className="relative">
              <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
              <input
                type="text"
                placeholder={activeTab === 'customers' ? 'নাম, আইডি, কার্ড, মোবাইল বা ইমেইল দিয়ে সার্চ করুন...' : 'ডিপিএস গ্রাহকের নাম বা অ্যাকাউন্ট নং দিয়ে সার্চ...'}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full pl-9 pr-3 py-1.5 text-xs rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500 bg-slate-50"
              />
            </div>
          </div>
        )}

        {/* TAB 1: CUSTOMERS */}
        {activeTab === 'customers' && (
          <div className="flex-1 overflow-y-auto thin-scroll p-4 space-y-3">
            <div className="grid grid-cols-3 gap-2 text-center mb-2">
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-2">
                <div className="text-[10px] font-semibold text-slate-500">মোট কাস্টমার</div>
                <div className="text-base font-extrabold font-mono text-slate-900">{stats.total}</div>
              </div>
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-2">
                <div className="text-[10px] font-semibold text-emerald-800">ব্যালেন্স অনুমতি চালু</div>
                <div className="text-base font-extrabold font-mono text-emerald-700">{stats.allowed}</div>
              </div>
              <div className="rounded-xl bg-amber-50 border border-amber-200 p-2">
                <div className="text-[10px] font-semibold text-amber-800">লক (০-০-০)</div>
                <div className="text-base font-extrabold font-mono text-amber-900">{stats.pending}</div>
              </div>
            </div>

            {loading ? (
              <div className="p-8 text-center text-xs text-slate-500">
                <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-slate-400" />
                কাস্টমার তথ্য লোড হচ্ছে...
              </div>
            ) : filteredRows.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">কোনো কাস্টমার অ্যাকাউন্ট পাওয়া যায়নি।</div>
            ) : (
              filteredRows.map((row) => {
                const formattedName = formatProfessionalName(row.displayName);
                const isExpanded = expandedUid === row.uid;
                return (
                  <div key={row.uid} className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-2xs">
                    <div className="p-3.5 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-full bg-slate-100 flex items-center justify-center font-bold text-slate-700 shrink-0">
                          {formattedName.charAt(0) || 'U'}
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-slate-900 truncate">{formattedName}</div>
                          <div className="text-[11px] text-slate-500 font-mono flex items-center gap-2">
                            <span>ID: {row.companyUserId}</span>
                            <span>•</span>
                            <span>কার্ড: {row.cardNumber4x4 || 'নেই'}</span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setExpandedUid(isExpanded ? null : row.uid)}
                          className="px-2.5 py-1 rounded-xl text-xs text-slate-600 hover:bg-slate-100 inline-flex items-center gap-1 border border-slate-200"
                        >
                          <User className="w-3.5 h-3.5" /> বিবরণ
                          {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                        </button>

                        {row.reason === 'super_admin' ? (
                          <span className="px-3 py-1.5 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold inline-flex items-center gap-1">
                            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" /> স্থায়ী চালু
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={busyUid === row.uid}
                            onClick={() => void togglePermission(row)}
                            className={`px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-60 ${
                              row.balanceDisplayApproved
                                ? 'bg-rose-50 border border-rose-200 text-rose-700 hover:bg-rose-100'
                                : 'bg-emerald-700 text-white hover:bg-emerald-800'
                            }`}
                          >
                            {row.balanceDisplayApproved ? (
                              <>
                                <EyeOff className="w-3.5 h-3.5" /> অনুমতি বন্ধ
                              </>
                            ) : (
                              <>
                                <Eye className="w-3.5 h-3.5" /> অনুমতি দিন
                              </>
                            )}
                          </button>
                        )}
                      </div>
                    </div>

                    {isExpanded && (
                      <div className="px-4 pb-4 pt-2 bg-slate-50 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                        <div className="space-y-1.5">
                          <div>
                            <span className="text-slate-500">মোবাইল:</span>{' '}
                            <strong className="font-mono text-slate-900">{row.phone || row.maskedPhone}</strong>
                          </div>
                          <div>
                            <span className="text-slate-500">ইমেইল:</span>{' '}
                            <span className="font-mono text-slate-800 truncate">{row.email || '—'}</span>
                          </div>
                          <div>
                            <span className="text-slate-500">অনুমতি স্ট্যাটাস:</span>{' '}
                            <strong className="text-emerald-700">{getReasonBadge(row.reason)}</strong>
                          </div>
                        </div>
                        <div className="space-y-1.5">
                          <div>
                            <span className="text-slate-500">ওয়ালেট ব্যালেন্স:</span>{' '}
                            <strong className="font-mono text-slate-900">৳{Number(row.walletBalance || 0).toLocaleString('en-US')}.00</strong>
                          </div>
                          <div>
                            <span className="text-slate-500">উপলব্ধ পয়েন্ট:</span>{' '}
                            <strong className="font-mono text-slate-800">{Number(row.availablePoints || 0).toLocaleString('en-US')}</strong>
                          </div>
                          <div>
                            <span className="text-slate-500">তৈরি:</span>{' '}
                            <span className="text-slate-700">{formatDate(row.createdAt)}</span>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        )}

        {/* TAB 2: DPS & DEATH INSURANCE */}
        {activeTab === 'dps' && (
          <div className="flex-1 overflow-y-auto thin-scroll p-4 space-y-4">
            {/* Top Stat Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200">
                <div className="text-[10px] font-bold text-slate-500 uppercase">মোট ডিপিএস সঞ্চয়</div>
                <div className="text-lg font-black text-slate-900 mt-0.5">৳{totalDeposits.toLocaleString('en-US')}</div>
              </div>
              <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200">
                <div className="text-[10px] font-bold text-emerald-800 uppercase">মৃত্যু বীমা কভারেজ</div>
                <div className="text-lg font-black text-emerald-700 mt-0.5">{totalInsured} জন সক্রিয়</div>
              </div>
              <div className="p-3 rounded-2xl bg-purple-50 border border-purple-200">
                <div className="text-[10px] font-bold text-purple-800 uppercase">সেফ মানি ফান্ড (প্রকৃত সঞ্চিত)</div>
                <div className="text-lg font-black text-purple-900 mt-0.5">৳{safeFundBalance.toLocaleString('en-US')}</div>
              </div>
              <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200">
                <div className="text-[10px] font-bold text-amber-800 uppercase">মোট ঋণ মওকুফ</div>
                <div className="text-lg font-black text-amber-900 mt-0.5">৳{totalWaived.toLocaleString('en-US')}</div>
              </div>
            </div>

            {/* Safe Money Fund Info Banner */}
            <div className="bg-emerald-950 text-white rounded-2xl p-4 text-xs space-y-1">
              <div className="font-bold flex items-center gap-1.5 text-emerald-300">
                <ShieldCheck className="w-4 h-4" />
                কোম্পানি সেফ মানি ফান্ড নীতি (৪ টাকা/হাজার):
              </div>
              <p className="text-emerald-100/90 leading-relaxed">
                শুধুমাত্র গ্রাহক ও ডিলারের প্রকৃত সেটেল্ড পেমেন্ট ও লেনদেন থেকে প্রতি হাজারে ৪ টাকা সরাসরি সেফ মানি ফান্ডে জমা হয়। কোনো সদস্যের অকাল মৃত্যু ঘটলে সুপার অ্যাডমিন এই প্যানেল থেকে ১-ক্লিকে বকেয়া ঋণ ও দায় সম্পূর্ণ মওকুফ অনুমোদন করতে পারবেন।
              </p>
            </div>

            {/* DPS Accounts List */}
            {loading ? (
              <div className="p-8 text-center text-xs text-slate-500">
                <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-slate-400" />
                ডিপিএস তালিকা লোড হচ্ছে...
              </div>
            ) : filteredDps.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">কোনো ডিপিএস রেকর্ড পাওয়া যায়নি।</div>
            ) : (
              <div className="space-y-3">
                {filteredDps.map((dps) => (
                  <div key={dps.id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <h4 className="text-sm font-bold text-slate-900">{dps.holderName}</h4>
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                            {dps.dpsNumber}
                          </span>
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          আইডি: {dps.companyUserId} • নমিনী: {dps.nomineeName} ({dps.nomineeRelation})
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                          কভারেজ: ৳{dps.deathInsuranceCoverage.toLocaleString('en-US')}
                        </span>
                        {dps.deathClaimStatus === 'waived_and_settled' ? (
                          <span className="px-3 py-1 rounded-xl text-xs font-bold bg-amber-100 text-amber-900">
                            দেনা মওকুফ সম্পন্ন (৳{dps.debtWaivedAmount.toLocaleString('en-US')})
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setWaiverTarget(dps);
                              setWaiverAmount(String(dps.deathInsuranceCoverage || 50000));
                              setWaiverNote(`সদস্যের অকাল মৃত্যুতে পরিবারের সমস্ত বকেয়া ঋণ ও দেনা ১০০% মওকুফ করা হয়েছে।`);
                            }}
                            className="px-3 py-1.5 rounded-xl text-xs font-bold bg-amber-500 hover:bg-amber-600 text-white flex items-center gap-1.5 transition-colors"
                          >
                            <HeartHandshake className="w-3.5 h-3.5" /> মৃত্যু দাবি অনুমোদন
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2 bg-slate-50 rounded-xl p-2.5 text-xs text-slate-700">
                      <div>
                        <span className="text-slate-500">মোট সঞ্চয়:</span>{' '}
                        <strong className="text-slate-900">৳{dps.totalDeposited.toLocaleString('en-US')}</strong>
                      </div>
                      <div>
                        <span className="text-slate-500">কিস্তি জমা:</span>{' '}
                        <strong className="text-slate-900">{dps.installmentsPaid} টি</strong>
                      </div>
                      <div>
                        <span className="text-slate-500">মাসিক কিস্তি:</span>{' '}
                        <strong className="text-slate-900">৳{dps.monthlyInstallment.toLocaleString('en-US')}</strong>
                      </div>
                    </div>

                    {dps.debtWaivedAmount > 0 && dps.deathClaimNote && (
                      <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs">
                        <strong>মওকুফ নোট:</strong> {dps.deathClaimNote}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 3: BANK-GRADE TREASURY & RECONCILIATION (C-200165/2025) */}
        {activeTab === 'owners' && (
          <div className="flex-1 overflow-y-auto thin-scroll p-4 space-y-4">
            {/* Corporate Entity Header Banner */}
            <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-purple-950 text-white rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3 shadow-md">
              <div className="space-y-1">
                <div className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-300">
                  <FileCheck2 className="w-4 h-4" />
                  RJSC সার্টিফিকেট নং: {legalEntity?.incorporationNumber || 'C-200165/2025'}
                </div>
                <h3 className="text-base sm:text-lg font-black text-white">
                  {legalEntity?.legalName || 'প্রাচীন কেয়ার লিমিটেড'} ({legalEntity?.legalNameEn || 'Prachin Care Ltd.'})
                </h3>
                <p className="text-xs text-slate-300">
                  অনুমোদিত মূলধন: ৳১০,০০,০০,০০০ (১০ কোটি টাকা) • পরিশোধিত মূলধন: ৳১,০০,০০,০০০ (১ কোটি টাকা)
                </p>
              </div>

              <button
                type="button"
                onClick={handleRunReconciliation}
                disabled={reconciling}
                className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center gap-2 transition-all disabled:opacity-50"
              >
                <RefreshCw className={`w-4 h-4 ${reconciling ? 'animate-spin' : ''}`} />
                {reconciling ? 'ভেরিফাই হচ্ছে...' : 'হিসাব ভেরিফিকেশন ও অডিট রান'}
              </button>
            </div>

            {/* Trial Balance & Variance Check (রেওয়ামিল সমতা) */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs font-bold text-slate-700 uppercase">
                <span className="flex items-center gap-1.5">
                  <Landmark className="w-4 h-4 text-blue-600" />
                  বাস্তব রেওয়ামিল সমতা ও ভেরিয়েন্স অডিট (Double-Entry Trial Balance):
                </span>
                <span className="font-mono text-slate-500">মুদ্রা: BDT</span>
              </div>

              {/* Variance Alert Banner if Debits != Credits */}
              {trialBalance && !trialBalance.isBalanced && (
                <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-300 text-rose-900 text-xs flex items-start gap-2.5">
                  <ShieldAlert className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                  <div className="space-y-0.5">
                    <div className="font-bold">
                      হিসাব গরমিল সনাক্ত হয়েছে (Variance = ৳{Number(trialBalance.varianceBdt).toFixed(2)} BDT)
                    </div>
                    <p className="text-rose-800/90 leading-relaxed">
                      ডেটাবেজের প্রকৃত ডেবিট (৳{trialBalance.totalDebitsBdt.toLocaleString('en-US')}) এবং ক্রেডিট (৳{trialBalance.totalCreditsBdt.toLocaleString('en-US')}) সমান নয়। কোনো কৃত্রিম ব্যালেন্স দিয়ে এটি ঢেকে দেওয়া হয়নি—নিচের অডিট লেজার থেকে একতরফা এন্ট্রি যাচাই বা রিভার্স (Reverse) করুন।
                    </p>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200">
                  <div className="text-[10px] font-bold text-slate-500 uppercase">মোট ডেবিট (Debits)</div>
                  <div className="text-base sm:text-lg font-black text-slate-900 mt-0.5">
                    ৳{Number(trialBalance?.totalDebitsBdt || 0).toLocaleString('en-US')}
                  </div>
                  <div className="text-[10px] text-slate-500">প্রকৃত লেজার ডেবিট</div>
                </div>

                <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200">
                  <div className="text-[10px] font-bold text-slate-500 uppercase">মোট ক্রেডিট (Credits)</div>
                  <div className="text-base sm:text-lg font-black text-slate-900 mt-0.5">
                    ৳{Number(trialBalance?.totalCreditsBdt || 0).toLocaleString('en-US')}
                  </div>
                  <div className="text-[10px] text-slate-500">প্রকৃত লেজার ক্রেডিট</div>
                </div>

                <div
                  className={`p-3.5 rounded-2xl border ${
                    trialBalance?.isBalanced
                      ? 'bg-emerald-50 border-emerald-200'
                      : 'bg-rose-50 border-rose-300'
                  }`}
                >
                  <div
                    className={`text-[10px] font-bold uppercase ${
                      trialBalance?.isBalanced ? 'text-emerald-800' : 'text-rose-800'
                    }`}
                  >
                    হিসাব ভেরিয়েন্স (Variance)
                  </div>
                  <div
                    className={`text-base sm:text-lg font-black mt-0.5 ${
                      trialBalance?.isBalanced ? 'text-emerald-700' : 'text-rose-700'
                    }`}
                  >
                    ৳{Number(trialBalance?.varianceBdt || 0).toFixed(2)}
                  </div>
                  <div
                    className={`text-[10px] font-bold ${
                      trialBalance?.isBalanced ? 'text-emerald-700' : 'text-rose-700'
                    }`}
                  >
                    {trialBalance?.isBalanced ? 'নিখুঁত সমতা (Balanced)' : 'গরমিল সনাক্ত (Variance Alert)'}
                  </div>
                </div>

                <div className="p-3.5 rounded-2xl bg-purple-50 border border-purple-200">
                  <div className="text-[10px] font-bold text-purple-800 uppercase">সেফ মানি ফান্ড (প্রকৃত)</div>
                  <div className="text-base sm:text-lg font-black text-purple-900 mt-0.5">
                    ৳{Number(trialBalance?.safeMoneyFundBalanceBdt || 0).toLocaleString('en-US')}
                  </div>
                  <div className="text-[10px] text-purple-700">
                    হাজারে {safeMoneyPolicy?.ratePerThousand ?? 4} টাকা (অভ্যন্তরীণ ট্রান্সফার বাদে)
                  </div>
                </div>
              </div>
            </div>

            {/* Configurable Safe Money Policy Control */}
            <div className="p-3.5 rounded-2xl bg-purple-50/70 border border-purple-200 text-xs flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="font-bold text-purple-950">
                  সেফ মানি ফান্ড নীতিমালা (PC-SAFE-FUND-001)
                </div>
                <div className="text-[11px] text-purple-800">
                  সার্কুলার/নিজস্ব (INTERNAL) ট্রান্সফারে ফি কাটা হয় না • শুধুমাত্র CASH/BANK/MFS সেটেল্ড লেনদেনে প্রযোজ্য
                </div>
              </div>
              <div className="flex items-center gap-2">
                <label className="text-[11px] font-bold text-purple-900">হার (৳/১০০০):</label>
                <input
                  type="number"
                  min={0}
                  max={50}
                  value={policyRateInput}
                  onChange={(e) => setPolicyRateInput(e.target.value)}
                  className="w-16 px-2 py-1 rounded-lg border border-purple-300 bg-white text-center font-mono font-bold text-slate-900"
                />
                <button
                  type="button"
                  disabled={policySaving}
                  onClick={handleSaveSafeMoneyPolicy}
                  className="px-2.5 py-1 rounded-lg bg-purple-700 hover:bg-purple-800 text-white font-bold text-[11px] disabled:opacity-50"
                >
                  সংরক্ষণ
                </button>
                <button
                  type="button"
                  disabled={policySaving || !safeMoneyPolicy}
                  onClick={handleToggleSafeMoneyEnabled}
                  className={`px-2.5 py-1 rounded-lg font-bold text-[11px] border ${
                    safeMoneyPolicy?.enabled
                      ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                      : 'bg-slate-200 text-slate-700 border-slate-300'
                  }`}
                >
                  {safeMoneyPolicy?.enabled ? 'চালু' : 'বন্ধ'}
                </button>
              </div>
            </div>

            {/* Settlement & Liquidity Segregation */}
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 text-xs space-y-2">
              <h4 className="font-bold text-slate-800 flex items-center gap-1.5">
                <Coins className="w-4 h-4 text-amber-600" />
                সেটেলমেন্ট ও লিকুইডিটি পৃথকীকরণ (Settlement Separation):
              </h4>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-2.5 rounded-xl bg-white border border-slate-200">
                  <span className="text-slate-500 block text-[11px]">প্রকৃত ব্যাংক/MFS জমা (Settled):</span>
                  <span className="text-sm font-bold text-slate-900">
                    ৳{Number(trialBalance?.bankSettledBalanceBdt || 0).toLocaleString('en-US')}.00 BDT
                  </span>
                </div>
                <div className="p-2.5 rounded-xl bg-white border border-slate-200">
                  <span className="text-slate-500 block text-[11px]">গ্রাহক ওয়ালেট স্থিতি (User Ledgers):</span>
                  <span className="text-sm font-bold text-emerald-700">
                    ৳{Number(trialBalance?.customerWalletsTotalBdt || 0).toLocaleString('en-US')}.00 BDT
                  </span>
                </div>
                <div className="p-2.5 rounded-xl bg-white border border-slate-200">
                  <span className="text-slate-500 block text-[11px]">অনিষ্পন্ন লেনদেন (Pending):</span>
                  <span className="text-sm font-bold text-amber-700">
                    ৳{Number(trialBalance?.pendingSettlementsTotalBdt || 0).toLocaleString('en-US')}.00 BDT
                  </span>
                </div>
                <div className="p-2.5 rounded-xl bg-white border border-slate-200">
                  <span className="text-slate-500 block text-[11px]">ডিলার/পার্টনার ক্রেডিট লিমিট:</span>
                  <span className="text-sm font-bold text-blue-700">
                    ৳{Number(trialBalance?.dealerCreditLimitsTotalBdt || 0).toLocaleString('en-US')}.00 BDT
                  </span>
                </div>
              </div>
            </div>

            {/* Source-to-Ledger Forensic Provenance Panel (প্রতিটি টাকার উৎস, গন্তব্য ও ক্রস-লেজার ফরেনসিক প্রমাণ) */}
            {forensic && (
              <div className="p-4 rounded-2xl bg-slate-900 text-slate-100 border border-slate-700 space-y-4 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-700/80 pb-3">
                  <div>
                    <h4 className="font-extrabold text-sm text-white flex items-center gap-2">
                      <ShieldCheck className="w-4 h-4 text-emerald-400" />
                      প্রতিটি টাকার উৎস, গন্তব্য ও ক্রস-লেজার ফরেনসিক প্রমাণ (Source-to-Ledger Provenance)
                    </h4>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      কোনো ব্যালেন্স কৃত্রিমভাবে পরিবর্তন না করে সরাসরি PostgreSQL লেজার, ওয়ালেট ও অর্ডার টেবিল ক্রস-চেক করে প্রাপ্ত বাস্তব অডিট
                    </p>
                  </div>
                  <span
                    className={`px-2.5 py-1 rounded-full text-[11px] font-bold ${
                      forensic.bankGradeChecklist.overallBankGradeReady
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                        : 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                    }`}
                  >
                    {forensic.bankGradeChecklist.overallBankGradeReady
                      ? 'ব্যাংক-গ্রেড প্রস্তুত (Ready)'
                      : 'ব্যাংক-গ্রেড অডিট: ঐতিহাসিক গরমিল অনিষ্পন্ন'}
                  </span>
                </div>

                {/* Bank-Grade Readiness Checklist */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <div className="p-2.5 rounded-xl bg-slate-800/80 border border-slate-700">
                    <div className="text-[10px] text-slate-400">রেওয়ামিল ভেরিয়েন্স (০)</div>
                    <div className={`font-bold mt-0.5 flex items-center gap-1 ${forensic.bankGradeChecklist.trialBalanceZeroVariance ? 'text-emerald-400' : 'text-rose-400'}`}>
                      {forensic.bankGradeChecklist.trialBalanceZeroVariance ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertCircle className="w-3.5 h-3.5" />}
                      {forensic.bankGradeChecklist.trialBalanceZeroVariance ? 'সমতা মিলেছে' : 'অসমতা আছে'}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-800/80 border border-slate-700">
                    <div className="text-[10px] text-slate-400">গ্রাহক ওয়ালেট লেজার ব্যাকিং</div>
                    <div className={`font-bold mt-0.5 flex items-center gap-1 ${forensic.bankGradeChecklist.allWalletsLedgerBacked ? 'text-emerald-400' : 'text-amber-400'}`}>
                      {forensic.bankGradeChecklist.allWalletsLedgerBacked ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertCircle className="w-3.5 h-3.5" />}
                      {forensic.bankGradeChecklist.allWalletsLedgerBacked ? '১০০% লেজার-সমর্থিত' : 'লিগ্যাসি ব্যালেন্স আছে'}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-800/80 border border-slate-700">
                    <div className="text-[10px] text-slate-400">অনিষ্পন্ন অর্ডার যাচাই</div>
                    <div className={`font-bold mt-0.5 flex items-center gap-1 ${forensic.bankGradeChecklist.allPendingOrdersAccountedFor ? 'text-emerald-400' : 'text-rose-400'}`}>
                      {forensic.bankGradeChecklist.allPendingOrdersAccountedFor ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertCircle className="w-3.5 h-3.5" />}
                      {forensic.bankGradeChecklist.allPendingOrdersAccountedFor ? 'সব অর্ডার হিসাবভুক্ত' : 'অমীমাংসিত অর্ডার'}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-800/80 border border-slate-700">
                    <div className="text-[10px] text-slate-400">কৃত্রিম/ডেমো রিজার্ভ</div>
                    <div className="font-bold mt-0.5 flex items-center gap-1 text-emerald-400">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {forensic.bankGradeChecklist.zeroSyntheticReserves ? '০ (সম্পূর্ণ পরিচ্ছন্ন)' : 'সনাক্ত'}
                    </div>
                  </div>
                </div>

                {/* Live PostgreSQL Verification Proof Strip */}
                {dbProof && (
                  <div className="p-2.5 rounded-xl bg-emerald-950/40 border border-emerald-500/30 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <span className="font-bold text-emerald-300">
                      লাইভ PostgreSQL যাচাই: মোট লেজার {dbProof.ledgerRowCount}টি • ডেবিট ৳{dbProof.verifiedDebitSumBdt.toLocaleString('en-US')} / ক্রেডিট ৳{dbProof.verifiedCreditSumBdt.toLocaleString('en-US')} • ভেরিয়েন্স ৳{dbProof.varianceBdt}
                    </span>
                    <span className="font-mono text-slate-300">
                      SafeMoney Parity: {dbProof.safeMoneyParityOk ? 'MATCH' : 'MISMATCH'} • Audit Logs: {dbProof.auditLogCount}
                    </span>
                  </div>
                )}

                {/* 1. Unpaired Ledger Entries (Variance Proof) */}
                <div className="p-3 rounded-xl bg-slate-800/60 border border-slate-700 space-y-2">
                  <div className="font-bold text-rose-300 flex items-center justify-between">
                    <span>১) একতরফা লেজার এন্ট্রি (Variance উৎস প্রমাণ):</span>
                    <span className="font-mono text-[11px]">{forensic.unpairedLedgerEntries.length} টি এন্ট্রি</span>
                  </div>
                  {forensic.unpairedLedgerEntries.length === 0 ? (
                    <div className="text-[11px] text-emerald-300">কোনো একতরফা লেজার এন্ট্রি নেই — ডেবিট ও ক্রেডিট সম্পূর্ণ সমান (Variance = ৳০)।</div>
                  ) : (
                    <div className="space-y-1.5">
                      {forensic.unpairedLedgerEntries.map((u) => (
                        <div key={u.id} className="p-2.5 rounded-lg bg-slate-950/60 border border-rose-500/30 text-[11px] space-y-1.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-mono font-bold text-white">
                              #{u.id} • {u.entryRef} ({u.ledgerType})
                            </span>
                            <span className="font-mono font-bold text-rose-300">
                              {u.direction.toUpperCase()} ৳{u.amountBdt.toLocaleString('en-US')}
                            </span>
                          </div>
                          <div className="text-slate-300">
                            <strong>উৎস:</strong> {u.sourceHint} → <strong>গন্তব্য:</strong> {u.destinationHint}
                          </div>
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-amber-300">{u.rootCauseBn}</span>
                            <button
                              type="button"
                              disabled={pairingLedgerId === u.id}
                              onClick={() => void handlePairUnpairedLedger(u.id)}
                              className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[10px] disabled:opacity-50"
                            >
                              {pairingLedgerId === u.id ? 'যুক্ত হচ্ছে...' : 'কাউন্টার-এন্ট্রি যুক্ত করে সমতা মেলাও'}
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* 2. Customer Wallets Provenance (৳11,500) */}
                <div className="p-3 rounded-xl bg-slate-800/60 border border-slate-700 space-y-2">
                  <div className="font-bold text-sky-300 flex flex-wrap items-center justify-between gap-2">
                    <span>২) গ্রাহক ওয়ালেট স্থিতি উৎস (৳{forensic.walletBackingProof.totalCustomerWalletsBdt.toLocaleString('en-US')}):</span>
                    <span className="font-mono text-[11px]">
                      লেজার-সমর্থিত: ৳{forensic.walletBackingProof.ledgerBackedTotalBdt.toLocaleString('en-US')} • লিগ্যাসি অসমর্থিত: ৳{forensic.walletBackingProof.unbackedLegacyTotalBdt.toLocaleString('en-US')}
                    </span>
                  </div>
                  {forensic.walletBackingProof.accounts.length === 0 ? (
                    <div className="text-[11px] text-slate-400">কোনো অ-শূন্য গ্রাহক ওয়ালেট ব্যালেন্স নেই।</div>
                  ) : (
                    <div className="space-y-1.5">
                      {forensic.walletBackingProof.accounts.map((a) => (
                        <div key={a.uid} className="p-2.5 rounded-lg bg-slate-950/60 border border-slate-700 text-[11px] space-y-1.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-bold text-white">
                              {a.companyUserId} — {a.displayName}
                            </span>
                            <span className="font-mono text-amber-300 font-bold">
                              স্থিতি: ৳{a.walletBalanceBdt.toLocaleString('en-US')} (লেজার নেট: ৳{a.ledgerNetBdt.toLocaleString('en-US')})
                            </span>
                          </div>
                          <div className="text-slate-300">{a.provenanceBn}</div>
                          {a.unbackedResidualBdt > 0 && (
                            <div className="pt-1 flex flex-wrap items-center gap-2 border-t border-slate-800">
                              <input
                                type="text"
                                placeholder="ব্যাংক রেফারেন্স নং (ব্যাংক জমা হলে)"
                                value={legacyBankRefInput}
                                onChange={(e) => setLegacyBankRefInput(e.target.value)}
                                className="px-2 py-1 rounded bg-slate-900 border border-slate-700 text-white text-[10px] w-48"
                              />
                              <button
                                type="button"
                                disabled={resolvingWalletUid === a.uid}
                                onClick={() => void handleResolveLegacyWallet(a.uid, 'CAPITALIZE_BANK_DEPOSIT')}
                                className="px-2 py-1 rounded bg-sky-700 hover:bg-sky-600 text-white font-bold text-[10px] disabled:opacity-50"
                              >
                                ব্যাংক রেফারেন্স দিয়ে সমর্থন করুন
                              </button>
                              <button
                                type="button"
                                disabled={resolvingWalletUid === a.uid}
                                onClick={() => void handleResolveLegacyWallet(a.uid, 'WRITE_OFF_DEMO')}
                                className="px-2 py-1 rounded bg-rose-700 hover:bg-rose-600 text-white font-bold text-[10px] disabled:opacity-50"
                              >
                                ডেমো ব্যালেন্স রাইট-অফ করুন
                              </button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* 3. Pending Orders Provenance (৳550) */}
                <div className="p-3 rounded-xl bg-slate-800/60 border border-slate-700 space-y-2">
                  <div className="font-bold text-amber-300 flex items-center justify-between">
                    <span>৩) অনিষ্পন্ন অর্ডার হিসাব (৳{forensic.pendingOrdersProof.pendingTotalBdt.toLocaleString('en-US')}):</span>
                    <span className="font-mono text-[11px]">{forensic.pendingOrdersProof.orders.length} টি অর্ডার</span>
                  </div>
                  {forensic.pendingOrdersProof.orders.length === 0 ? (
                    <div className="text-[11px] text-emerald-300">কোনো অনিষ্পন্ন অর্ডার নেই।</div>
                  ) : (
                    <div className="space-y-1.5">
                      {forensic.pendingOrdersProof.orders.map((o) => (
                        <div key={o.orderId} className="p-2.5 rounded-lg bg-slate-950/60 border border-slate-700 text-[11px] space-y-1">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-mono font-bold text-white">
                              #{o.orderId} ({o.orderCode}) • {o.productName}
                            </span>
                            <span className="font-mono text-amber-300 font-bold">
                              ৳{o.totalPriceBdt.toLocaleString('en-US')} • {o.paymentMethod} ({o.status})
                            </span>
                          </div>
                          <div className="text-slate-300">
                            ট্র্যাকিং: <span className="font-mono">{o.trackingId || '—'}</span> • লেজারে জমা: ৳{o.ledgerMatchedBdt.toLocaleString('en-US')} • {o.explanationBn}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* 4. Points & Unlinked Historical Demo Transactions */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="p-3 rounded-xl bg-slate-800/60 border border-slate-700 space-y-1.5">
                    <div className="font-bold text-emerald-300">
                      ৪) পয়েন্ট ব্যালেন্স প্রমাণ ({forensic.pointsBackingProof.totalAvailablePoints.toLocaleString('en-US')} পয়েন্ট):
                    </div>
                    {forensic.pointsBackingProof.accounts.map((p) => (
                      <div key={p.uid} className="p-2 rounded-lg bg-slate-950/60 border border-slate-700 text-[11px]">
                        <div className="flex justify-between font-bold text-white">
                          <span>{p.companyUserId} ({p.displayName})</span>
                          <span className="font-mono">{p.availablePoints} pts</span>
                        </div>
                        <div className="text-slate-400 mt-0.5">{p.provenanceBn}</div>
                      </div>
                    ))}
                  </div>

                  <div className="p-3 rounded-xl bg-slate-800/60 border border-slate-700 space-y-1.5">
                    <div className="font-bold text-purple-300">
                      ৫) লেজার-বহির্ভূত পুরোনো লেনদেন ({forensic.unlinkedWalletTransactions.count} টি • ৳{forensic.unlinkedWalletTransactions.totalAmountBdt.toLocaleString('en-US')}):
                    </div>
                    {forensic.unlinkedWalletTransactions.transactions.length === 0 ? (
                      <div className="text-[11px] text-emerald-300">সব ওয়ালেট লেনদেন ডাবল-এন্ট্রি লেজারের সাথে যুক্ত।</div>
                    ) : (
                      forensic.unlinkedWalletTransactions.transactions.map((t) => (
                        <div key={t.id} className="p-2 rounded-lg bg-slate-950/60 border border-slate-700 text-[11px]">
                          <div className="flex justify-between font-mono text-white">
                            <span>#{t.id} {t.txRef}</span>
                            <span>৳{t.amountBdt.toLocaleString('en-US')}</span>
                          </div>
                          <div className="text-slate-400">
                            {t.txType} • {t.counterparty} • {t.status}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* 10 Owners/Partners Corporate Registry */}
            <div className="space-y-2">
              <h4 className="text-xs font-bold text-slate-700 uppercase flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <CreditCard className="w-4 h-4 text-purple-600" />
                  ১০ জন অংশীদার, ইকুইটি শেয়ার (%) ও স্মার্ট কার্ড রেজিস্ট্রি:
                </span>
                <span className="font-mono text-purple-700 text-[11px]">মোট ইকুইটি: ১০০.০%</span>
              </h4>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {ownersList.map((o, idx) => {
                  const isCardRevealed = Boolean(revealedCards[o.uid]);
                  const displayedCard = isCardRevealed ? o.cardToken : o.cardMasked;
                  return (
                    <div
                      key={o.uid}
                      className="p-3.5 rounded-2xl border border-slate-200 bg-white hover:border-purple-300 transition-colors shadow-2xs space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="font-bold text-slate-900 text-xs">
                            {idx + 1}. {o.displayName}
                          </div>
                          <div className="text-[11px] text-purple-800 font-medium">
                            {o.roleTitle}
                          </div>
                          <div className="text-[10px] text-slate-500 font-mono mt-0.5">
                            আইডি: {o.companyUserId}
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-purple-100 text-purple-900 font-mono">
                            {o.equitySharePercent.toFixed(1)}% শেয়ার
                          </span>
                          <div className="text-[10px] text-emerald-700 font-bold mt-1">
                            মূলধন: ৳{o.paidUpCapitalBdt.toLocaleString('en-US')}
                          </div>
                        </div>
                      </div>

                      {/* Bank & KYC Information */}
                      <div className="p-2 rounded-xl bg-slate-50 border border-slate-100 text-[11px] text-slate-600 space-y-1">
                        <div className="flex items-center justify-between">
                          <span>সেটেলমেন্ট ব্যাংক:</span>
                          <strong className="text-slate-800">{o.settlementBankAccount.bankName}</strong>
                        </div>
                        <div className="flex items-center justify-between">
                          <span>হিসাব নং:</span>
                          <span className="font-mono font-medium text-slate-800">{o.settlementBankAccount.accountNumberMasked}</span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span>KYC / NID:</span>
                          <span className="inline-flex items-center gap-1 font-bold text-emerald-700">
                            <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                            {o.nidNumberMasked}
                          </span>
                        </div>
                      </div>

                      {/* Masked/Tokenized 16-Digit Card with Reveal Toggle */}
                      <div className="pt-1.5 border-t border-slate-100 flex items-center justify-between text-xs">
                        <div className="flex items-center gap-1.5 font-mono font-bold text-slate-900">
                          <CreditCard className="w-3.5 h-3.5 text-purple-600" />
                          <span>{displayedCard}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => toggleRevealCard(o.uid)}
                          className="px-2 py-1 rounded-lg text-[10px] font-bold text-slate-600 hover:text-slate-900 hover:bg-slate-100 flex items-center gap-1 transition-colors"
                          title={isCardRevealed ? 'কার্ড গোপন করুন' : 'কার্ড নম্বর প্রদর্শন করুন'}
                        >
                          {isCardRevealed ? (
                            <>
                              <EyeOff className="w-3 h-3" /> গোপন
                            </>
                          ) : (
                            <>
                              <Eye className="w-3 h-3" /> দেখুন
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Real Double-Entry Ledger Audit Trail */}
            <div className="space-y-2">
              <h4 className="text-xs font-bold text-slate-700 uppercase flex items-center gap-1.5">
                <TrendingUp className="w-4 h-4 text-blue-600" />
                বাস্তব অডিট লেজার ট্রেইল (Database Settled Ledgers):
              </h4>

              {loading ? (
                <div className="p-6 text-center text-xs text-slate-500">
                  <RefreshCw className="w-4 h-4 animate-spin mx-auto mb-2 text-slate-400" />
                  লেজার লোড হচ্ছে...
                </div>
              ) : reconciliationLedgers.length === 0 ? (
                <div className="p-6 bg-slate-50 rounded-2xl text-center text-xs text-slate-500">
                  বর্তমানে কোনো লেজার এন্ট্রি খালি আছে।
                </div>
              ) : (
                <div className="max-h-72 overflow-y-auto thin-scroll space-y-2">
                  {reconciliationLedgers.map((l) => (
                    <div
                      key={l.id}
                      className="p-3 rounded-xl border border-slate-200 bg-white text-xs flex flex-wrap items-center justify-between gap-2 shadow-2xs"
                    >
                      <div>
                        <div className="font-bold text-slate-900">{l.reason}</div>
                        <div className="text-[11px] text-slate-500 font-mono">
                          রেফারেন্স: {l.entryRef} • {formatDate(l.createdAt)}
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        <div className="text-right">
                          <span
                            className={`font-mono font-bold text-sm ${
                              l.direction === 'credit' ? 'text-emerald-700' : 'text-slate-900'
                            }`}
                          >
                            {l.direction === 'credit' ? '+' : '-'}৳{Number(l.amount).toLocaleString('en-US')}
                          </span>
                          <div className="text-[10px] text-slate-500 font-mono">
                            পূর্ব: ৳{Number(l.previousBalance).toLocaleString('en-US')} → বর্তমান: ৳{Number(l.newBalance).toLocaleString('en-US')}
                          </div>
                        </div>
                        {l.status === 'reversed' ? (
                          <span className="px-2 py-1 rounded-lg bg-slate-100 text-slate-500 text-[10px] font-bold">
                            Reversed
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={reversingLedgerId === l.id}
                            onClick={() => void handleReverseLedger(l)}
                            className="px-2 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[10px] font-bold inline-flex items-center gap-1 disabled:opacity-50"
                            title="এই এন্ট্রির বিপরীতে রিভার্সাল এন্ট্রি তৈরি করুন"
                          >
                            <RotateCcw className="w-3 h-3" />
                            {reversingLedgerId === l.id ? '...' : 'Reverse'}
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Modal footer / death claim dialog */}
        {waiverTarget && (
          <div className="fixed inset-0 z-60 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-white rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl border border-slate-200">
              <div className="flex items-center justify-between">
                <h4 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <HeartHandshake className="w-5 h-5 text-amber-600" />
                  মৃত্যু বীমা ও দেনা মওকুফ অনুমোদন
                </h4>
                <button
                  type="button"
                  onClick={() => setWaiverTarget(null)}
                  className="p-1 rounded-full text-slate-400 hover:text-slate-700"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-950 space-y-1">
                <div><strong>গ্রাহকের নাম:</strong> {waiverTarget.holderName}</div>
                <div><strong>অ্যাকাউন্ট নং:</strong> {waiverTarget.dpsNumber}</div>
                <div><strong>নমিনী:</strong> {waiverTarget.nomineeName} ({waiverTarget.nomineeRelation})</div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  মওকুফকৃত দেনা ও বীমা সুবিধা (টাকা):
                </label>
                <input
                  type="number"
                  value={waiverAmount}
                  onChange={(e) => setWaiverAmount(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-bold text-slate-900"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">অফিশিয়াল মওকুফ নোট:</label>
                <textarea
                  rows={2}
                  value={waiverNote}
                  onChange={(e) => setWaiverNote(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs text-slate-900"
                />
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setWaiverTarget(null)}
                  className="flex-1 py-2.5 rounded-xl border border-slate-200 font-bold text-xs text-slate-700"
                >
                  বাতিল
                </button>
                <button
                  type="button"
                  disabled={waiverSubmitting}
                  onClick={handleProcessWaiver}
                  className="flex-1 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs flex items-center justify-center gap-1.5"
                >
                  {waiverSubmitting ? 'প্রক্রিয়াধীন...' : 'মওকুফ অনুমোদন করুন'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
