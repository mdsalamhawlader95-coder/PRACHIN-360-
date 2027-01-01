import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  IdCard,
  Mail,
  Phone,
  RefreshCw,
  Search,
  ShieldCheck,
  User,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { getClientDeviceId, optionalAuthFetch } from '../lib/firebase.ts';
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

export function BalancePermissionModal({
  gateToken = '',
  themeColor = '#0b4da2',
  onClose,
}: {
  gateToken?: string;
  themeColor?: string;
  onClose: () => void;
}) {
  const [rows, setRows] = useState<AccountVisibilityRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyUid, setBusyUid] = useState('');
  const [search, setSearch] = useState('');
  const [expandedUid, setExpandedUid] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const loadList = async () => {
    setLoading(true);
    setError('');
    try {
      const headers: Record<string, string> = {};
      if (gateToken) {
        headers['x-gate-token'] = gateToken;
        headers['x-device-id'] = getClientDeviceId();
      }
      const res = await optionalAuthFetch('/api/admin/users/balance-visibility', { headers });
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

  useEffect(() => {
    void loadList();
  }, []);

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
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (gateToken) {
        headers['x-gate-token'] = gateToken;
        headers['x-device-id'] = getClientDeviceId();
      }
      const res = await optionalAuthFetch(
        `/api/admin/users/${encodeURIComponent(row.uid)}/balance-visibility`,
        {
          method: 'POST',
          headers,
          body: JSON.stringify({ approved: nextApproved }),
        },
      );
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || 'অনুমতি আপডেট ব্যর্থ হয়েছে।');
        return;
      }
      setMessage(
        `${formatProfessionalName(row.displayName)}-এর ব্যালেন্স দেখার অনুমতি ${nextApproved ? 'অনুমোদিত' : 'বন্ধ'} করা হয়েছে।`,
      );
      await loadList();
    } catch {
      setError('অনুমতি পরিবর্তনে সমস্যা হয়েছে।');
    } finally {
      setBusyUid('');
    }
  };

  const reasonLabel = (r: AccountVisibilityRow['reason']) => {
    switch (r) {
      case 'super_admin':
        return 'সুপার অ্যাডমিন / মালিক';
      case 'admin_approved':
        return 'সুপার অ্যাডমিন অনুমোদিত';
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
        className="bg-white rounded-3xl max-w-3xl w-full overflow-hidden shadow-2xl border border-slate-200 max-h-[90vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="px-5 py-4 text-white flex items-center justify-between gap-3 shrink-0"
          style={{ background: themeColor }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <Users className="w-5 h-5 shrink-0" />
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-extrabold truncate">
                কাস্টমার অ্যাকাউন্ট কন্ট্রোল (Super Admin)
              </h3>
              <p className="text-[11px] text-white/85 truncate">
                সকল কাস্টমারের নাম, আইডি, ব্যালেন্স, সম্পূর্ণ তথ্য ও ব্যালেন্স দেখার অনুমতি নিয়ন্ত্রণ
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => void loadList()}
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

        {/* Summary & Search */}
        <div className="px-4 pt-3 pb-3 bg-slate-50 border-b border-slate-200 space-y-3 shrink-0">
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl bg-white border border-slate-200 p-2">
              <div className="text-[10px] font-semibold text-slate-500">মোট কাস্টমার</div>
              <div className="text-base font-extrabold font-mono text-slate-900">{stats.total}</div>
            </div>
            <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-2">
              <div className="text-[10px] font-semibold text-emerald-700">ব্যালেন্স চালু</div>
              <div className="text-base font-extrabold font-mono text-emerald-800">{stats.allowed}</div>
            </div>
            <div className="rounded-xl bg-amber-50 border border-amber-200 p-2">
              <div className="text-[10px] font-semibold text-amber-700">০-০-০ অপেক্ষমাণ</div>
              <div className="text-base font-extrabold font-mono text-amber-800">{stats.pending}</div>
            </div>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="নাম, ১৬-ডিজিট কার্ড, PC আইডি বা মোবাইল দিয়ে খুঁজুন..."
              className="w-full rounded-xl border border-slate-300 bg-white pl-9 pr-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-sky-500/30"
            />
          </div>
        </div>

        <div className="p-4 overflow-y-auto space-y-2.5">
          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-800">
              {error}
            </div>
          )}
          {message && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800 flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{message}</span>
            </div>
          )}

          {loading ? (
            <p className="py-10 text-center text-xs text-slate-500">কাস্টমার অ্যাকাউন্ট লোড হচ্ছে...</p>
          ) : filteredRows.length === 0 ? (
            <p className="py-10 text-center text-xs text-slate-500">কোনো কাস্টমার অ্যাকাউন্ট পাওয়া যায়নি।</p>
          ) : (
            filteredRows.map((row) => {
              const formattedName = formatProfessionalName(row.displayName);
              const isExpanded = expandedUid === row.uid;
              return (
                <div
                  key={row.uid}
                  className="rounded-2xl border border-slate-200 bg-slate-50 overflow-hidden"
                >
                  <div className="p-3.5 flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-2 py-0.5 rounded-md bg-slate-900 text-white text-[10px] font-bold">
                          কাস্টমার অ্যাকাউন্ট
                        </span>
                        <span className="text-sm font-extrabold text-slate-900 truncate">
                          {formattedName}
                        </span>
                      </div>
                      <div className="text-[11px] font-mono text-slate-600 flex flex-wrap gap-x-2.5 gap-y-0.5">
                        {row.companyUserId && <span>ID: {row.companyUserId}</span>}
                        {row.cardNumber4x4 && <span>{row.cardNumber4x4}</span>}
                        <span className="font-sans font-bold text-slate-800">
                          ব্যালেন্স: ৳{Number(row.walletBalance || 0).toLocaleString('en-US')}
                        </span>
                      </div>
                      <div
                        className={`text-[11px] font-bold ${
                          row.balanceDisplayAllowed ? 'text-emerald-700' : 'text-amber-700'
                        }`}
                      >
                        {reasonLabel(row.reason)}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => setExpandedUid(isExpanded ? null : row.uid)}
                        className="px-3 py-1.5 rounded-xl bg-white border border-slate-300 text-slate-800 text-xs font-bold inline-flex items-center gap-1 hover:bg-slate-100"
                      >
                        <User className="w-3.5 h-3.5" /> কাস্টমারের নাম ও তথ্য
                        {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                      </button>

                      {row.reason === 'super_admin' ? (
                        <span className="px-3 py-1.5 rounded-xl bg-slate-200 text-slate-700 text-[11px] font-bold inline-flex items-center gap-1">
                          <ShieldCheck className="w-3.5 h-3.5" /> স্থায়ী চালু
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
                    <div className="px-3.5 pb-3.5 pt-2 bg-white border-t border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                      <div className="space-y-1.5">
                        <div className="flex items-center gap-1.5 text-slate-700">
                          <User className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span className="text-slate-500">পূর্ণ নাম:</span>
                          <strong className="text-slate-900">{formattedName}</strong>
                        </div>
                        <div className="flex items-center gap-1.5 text-slate-700">
                          <IdCard className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span className="text-slate-500">১৬-ডিজিট কার্ড:</span>
                          <strong className="font-mono text-slate-900">
                            {row.cardNumber4x4 || 'নেই'}
                          </strong>
                        </div>
                        <div className="flex items-center gap-1.5 text-slate-700">
                          <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span className="text-slate-500">মোবাইল:</span>
                          <strong className="font-mono text-slate-900">
                            {row.phone || row.maskedPhone}
                          </strong>
                        </div>
                        <div className="flex items-center gap-1.5 text-slate-700">
                          <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span className="text-slate-500">ইমেইল:</span>
                          <span className="font-mono text-slate-800 truncate">
                            {row.email || '—'}
                          </span>
                        </div>
                      </div>

                      <div className="space-y-1.5 bg-slate-50 rounded-xl p-2.5 border border-slate-200">
                        <div className="flex items-center justify-between">
                          <span className="text-slate-500 inline-flex items-center gap-1">
                            <Wallet className="w-3.5 h-3.5" /> ওয়ালেট ব্যালেন্স
                          </span>
                          <strong className="font-mono text-slate-900">
                            ৳{Number(row.walletBalance || 0).toLocaleString('en-US')}.00
                          </strong>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-slate-500">উপলব্ধ পয়েন্ট</span>
                          <span className="font-mono font-bold text-slate-800">
                            {Number(row.availablePoints || 0).toLocaleString('en-US')}
                          </span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-slate-500">অর্জিত / ওয়ার্ক</span>
                          <span className="font-mono text-slate-700">
                            {Number(row.earnedPoints || 0)} / {Number(row.workPoints || 0)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-slate-500">রেফারার</span>
                          <span className="font-mono text-slate-700">
                            {row.referredByCode || '—'}
                          </span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-slate-500">তৈরির তারিখ</span>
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
      </div>
    </div>
  );
}
