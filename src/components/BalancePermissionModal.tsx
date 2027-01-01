import React, { useEffect, useState } from 'react';
import { CheckCircle2, Eye, EyeOff, RefreshCw, ShieldCheck, X } from 'lucide-react';
import { optionalAuthFetch } from '../lib/firebase.ts';

interface AccountVisibilityRow {
  uid: string;
  displayName: string;
  companyUserId: string;
  cardNumber4x4: string;
  maskedPhone: string;
  role: string;
  hierarchyTier: string;
  balanceDisplayAllowed: boolean;
  balanceDisplayApproved: boolean;
  hasIncomingCredit: boolean;
  reason: 'super_admin' | 'admin_approved' | 'transfer_received' | 'pending_permission';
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
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const loadList = async () => {
    setLoading(true);
    setError('');
    try {
      const headers: Record<string, string> = {};
      if (gateToken) headers['x-gate-token'] = gateToken;
      const res = await optionalAuthFetch('/api/admin/users/balance-visibility', { headers });
      const data = await res.json();
      if (!res.ok || !Array.isArray(data?.accounts)) {
        setError(data?.error || 'তালিকা লোড করা যায়নি।');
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

  const togglePermission = async (row: AccountVisibilityRow) => {
    const nextApproved = !row.balanceDisplayApproved;
    setBusyUid(row.uid);
    setError('');
    setMessage('');
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (gateToken) headers['x-gate-token'] = gateToken;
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
        `${row.displayName}-এর ব্যালেন্স দেখার অনুমতি ${nextApproved ? 'অনুমোদিত' : 'বন্ধ'} করা হয়েছে।`,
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

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-3xl max-w-2xl w-full overflow-hidden shadow-2xl border border-slate-200 max-h-[88vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="px-5 py-4 text-white flex items-center justify-between gap-3 shrink-0"
          style={{ background: themeColor }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <ShieldCheck className="w-5 h-5 shrink-0" />
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-extrabold truncate">
                ব্যালেন্স দেখার অনুমতি (Super Admin)
              </h3>
              <p className="text-[11px] text-white/85 truncate">
                নতুন অ্যাকাউন্ট ০-০-০ থেকে শুরু হয়; অনুমতি বা টাকা পাঠানোর পর ব্যালেন্স দেখাবে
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

        <div className="p-4 overflow-y-auto space-y-3">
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
            <p className="py-8 text-center text-xs text-slate-500">অ্যাকাউন্ট তালিকা লোড হচ্ছে...</p>
          ) : rows.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-500">কোনো অ্যাকাউন্ট পাওয়া যায়নি।</p>
          ) : (
            <div className="space-y-2">
              {rows.map((row) => (
                <div
                  key={row.uid}
                  className="p-3 rounded-2xl border border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="text-xs sm:text-sm font-bold text-slate-900 truncate">
                      {row.displayName}
                    </div>
                    <div className="text-[11px] font-mono text-slate-600 flex flex-wrap gap-x-2">
                      {row.companyUserId && <span>{row.companyUserId}</span>}
                      {row.cardNumber4x4 && <span>{row.cardNumber4x4}</span>}
                      <span>{row.maskedPhone}</span>
                    </div>
                    <div
                      className={`text-[11px] font-bold ${
                        row.balanceDisplayAllowed ? 'text-emerald-700' : 'text-amber-700'
                      }`}
                    >
                      {reasonLabel(row.reason)}
                    </div>
                  </div>
                  {row.reason === 'super_admin' ? (
                    <span className="px-3 py-1.5 rounded-xl bg-slate-200 text-slate-700 text-[11px] font-bold">
                      স্থায়ী চালু
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={busyUid === row.uid}
                      onClick={() => void togglePermission(row)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 shrink-0 disabled:opacity-60 ${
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
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
