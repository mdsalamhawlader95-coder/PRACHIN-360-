import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Mail,
  MessageCircle,
  Package,
  RefreshCw,
  ShieldCheck,
  Truck,
} from 'lucide-react';
import { optionalAuthFetch } from '../../lib/firebase.ts';
import type { OrderDTO } from '../../data/services.ts';

interface CourierStatus {
  provider: 'steadfast' | 'pathao' | 'redx' | 'paperfly' | 'ecourier';
  label: string;
  configured: boolean;
  missingVars: string[];
}

interface PaymentStatus {
  gateway: string;
  label: string;
  mode: 'live' | 'sandbox_pending_verification';
  configured: boolean;
  liveApiImplemented?: boolean;
  missingVars: string[];
}

interface NotificationStatus {
  smtpConfigured: boolean;
  adminNotifyEmailSet: boolean;
  whatsappApiConfigured: boolean;
  adminWhatsappNumber: string;
}

const COURIER_LABELS: Record<string, string> = {
  steadfast: 'Steadfast',
  pathao: 'Pathao',
  redx: 'RedX',
  paperfly: 'Paperfly',
  ecourier: 'eCourier',
};

function buildWhatsAppUrl(order: OrderDTO, adminWhatsapp: string): string {
  const digits = (order.customerPhone || adminWhatsapp || '8801758401861').replace(/\D/g, '');
  const phone = digits.startsWith('01') ? `88${digits}` : digits;
  const text = [
    `প্রাচীন বাজার — অর্ডার আপডেট`,
    `অর্ডার কোড: ${order.orderCode}`,
    `পণ্য: ${order.productName} × ${order.quantity}`,
    `মোট: ৳${order.totalPrice}`,
    `পেমেন্ট: ${order.paymentMethod}`,
    `স্ট্যাটাস: ${order.status}`,
    order.trackingId ? `ট্র্যাকিং কোড: ${order.trackingId}` : '',
    `কাস্টমার: ${order.customerName}`,
    `ঠিকানা: ${order.customerAddress}`,
  ]
    .filter(Boolean)
    .join('\n');
  return `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
}

function statusBadgeClass(status: string): string {
  if (status === 'Delivered') return 'bg-emerald-100 text-emerald-800 border-emerald-200';
  if (status === 'Courier Booked') return 'bg-blue-100 text-blue-800 border-blue-200';
  if (status.includes('Confirmed')) return 'bg-teal-100 text-teal-800 border-teal-200';
  if (status === 'Pending Payment') return 'bg-amber-100 text-amber-800 border-amber-200';
  if (status === 'Cancelled') return 'bg-rose-100 text-rose-800 border-rose-200';
  return 'bg-orange-100 text-orange-800 border-orange-200';
}

export function OrdersCourierPanel() {
  const [orders, setOrders] = useState<OrderDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedCourier, setSelectedCourier] = useState<Record<number, string>>({});
  const [bookingId, setBookingId] = useState<number | null>(null);
  const [updatingId, setUpdatingId] = useState<number | null>(null);
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [notice, setNotice] = useState<{ type: 'ok' | 'warn' | 'err'; text: string } | null>(null);

  const [couriers, setCouriers] = useState<CourierStatus[]>([]);
  const [payments, setPayments] = useState<PaymentStatus[]>([]);
  const [notifications, setNotifications] = useState<NotificationStatus | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [ordRes, intRes] = await Promise.all([
        optionalAuthFetch('/api/orders'),
        optionalAuthFetch('/api/payments/admin/integration-status'),
      ]);
      if (ordRes.ok) {
        const od = await ordRes.json();
        setOrders(Array.isArray(od.orders) ? od.orders : []);
      }
      if (intRes.ok) {
        const id = await intRes.json();
        setCouriers(Array.isArray(id.couriers) ? id.couriers : []);
        setPayments(Array.isArray(id.payments) ? id.payments : []);
        setNotifications(id.notifications || null);
      }
    } catch {
      setNotice({ type: 'err', text: 'অর্ডার বা ইন্টিগ্রেশন তথ্য লোড করা যায়নি।' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const pendingCount = useMemo(
    () => orders.filter((o) => o.status === 'Pending Confirmation' || o.status === 'Pending Payment' || o.status === 'Pending').length,
    [orders],
  );

  const handleStatusUpdate = async (orderId: number, status: string) => {
    setUpdatingId(orderId);
    setNotice(null);
    try {
      const res = await optionalAuthFetch(`/api/orders/${orderId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'স্ট্যাটাস আপডেট করা যায়নি।');
      setOrders((prev) => prev.map((o) => (o.id === orderId ? data.order : o)));
      setNotice({ type: 'ok', text: `অর্ডার #${data.order.orderCode} → "${status}" আপডেট হয়েছে।` });
    } catch (e) {
      setNotice({ type: 'err', text: e instanceof Error ? e.message : 'আপডেট ব্যর্থ হয়েছে।' });
    } finally {
      setUpdatingId(null);
    }
  };

  const handleBookParcel = async (order: OrderDTO) => {
    const provider = (selectedCourier[order.id] || order.courier || 'steadfast').toLowerCase();
    const cfg = couriers.find((c) => c.provider === provider);
    if (cfg && !cfg.configured) {
      setNotice({
        type: 'warn',
        text: `API Key Configured নয় — আগে সেটিংসে যুক্ত করুন (${cfg.label}: ${cfg.missingVars.join(', ')})`,
      });
      return;
    }

    setBookingId(order.id);
    setNotice(null);
    try {
      const res = await optionalAuthFetch(`/api/platform/super-admin/courier-queue/${order.id}/book`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ courier_provider: provider }),
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice({
          type: data.code === 'COURIER_NOT_CONFIGURED' ? 'warn' : 'err',
          text: data.message || data.error || 'কুরিয়ার বুকিং ব্যর্থ হয়েছে।',
        });
        return;
      }
      setOrders((prev) =>
        prev.map((o) =>
          o.id === order.id
            ? { ...o, status: 'Courier Booked', courier: provider, trackingId: data.tracking_code || data.consignment_id }
            : o,
        ),
      );
      setNotice({
        type: 'ok',
        text: `পার্সেল বুক হয়েছে (${COURIER_LABELS[provider] || provider}) · Tracking: ${data.tracking_code || data.consignment_id}`,
      });
    } catch {
      setNotice({ type: 'err', text: 'কুরিয়ার সার্ভারের সাথে সংযোগ করা যায়নি।' });
    } finally {
      setBookingId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header Summary */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white rounded-2xl border border-slate-200 p-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#8E1B31]/10 text-[#8E1B31] flex items-center justify-center">
            <Package className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900">অর্ডার ও কুরিয়ার বুকিং (আমার বাজার কন্ট্রোল)</h2>
            <p className="text-xs text-slate-500">
              মোট অর্ডার: <span className="font-mono font-bold text-slate-800">{orders.length}</span> · নতুন/যাচাই বাকি:{' '}
              <span className="font-mono font-bold text-amber-700">{pendingCount}</span>
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={loadAll}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-[#8E1B31] text-white text-xs font-semibold transition-colors"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          রিফ্রেশ
        </button>
      </div>

      {/* Integration Status Cards (read-only booleans, zero secrets exposed) */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
            <Truck className="w-4 h-4 text-[#8E1B31]" /> কুরিয়ার API স্ট্যাটাস
          </div>
          <div className="flex flex-wrap gap-1.5">
            {couriers.map((c) => (
              <span
                key={c.provider}
                title={c.configured ? 'Configured' : `Missing: ${c.missingVars.join(', ')}`}
                className={`px-2 py-0.5 rounded-lg text-[10px] font-bold border ${
                  c.configured
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-amber-50 text-amber-800 border-amber-200'
                }`}
              >
                {c.label.split(' ')[0]}: {c.configured ? 'Live' : 'Key বাকি'}
              </span>
            ))}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
            <ShieldCheck className="w-4 h-4 text-[#8E1B31]" /> পেমেন্ট গেটওয়ে স্ট্যাটাস
          </div>
          <div className="flex flex-wrap gap-1.5">
            {payments.map((p) => {
              const isLive = p.configured && p.liveApiImplemented !== false && p.mode === 'live';
              const badgeLabel = isLive
                ? 'Live'
                : p.configured && p.liveApiImplemented === false
                  ? 'Feature-Flagged'
                  : 'Sandbox';
              return (
                <span
                  key={p.gateway}
                  title={
                    isLive
                      ? 'Live Mode'
                      : p.configured && p.liveApiImplemented === false
                        ? 'Credentials present; awaiting direct gateway SDK handshake'
                        : `Missing: ${p.missingVars.join(', ')}`
                  }
                  className={`px-2 py-0.5 rounded-lg text-[10px] font-bold border ${
                    isLive
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : badgeLabel === 'Feature-Flagged'
                        ? 'bg-amber-50 text-amber-800 border-amber-200'
                        : 'bg-slate-50 text-slate-600 border-slate-200'
                  }`}
                >
                  {p.label.split(' ')[0]}: {badgeLabel}
                </span>
              );
            })}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
            <Mail className="w-4 h-4 text-[#8E1B31]" /> নোটিফিকেশন পাইপলাইন
          </div>
          <div className="flex flex-wrap gap-1.5">
            <span
              className={`px-2 py-0.5 rounded-lg text-[10px] font-bold border ${
                notifications?.smtpConfigured
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-amber-50 text-amber-800 border-amber-200'
              }`}
            >
              Gmail SMTP: {notifications?.smtpConfigured ? 'চালু' : 'Key বাকি'}
            </span>
            <span
              className={`px-2 py-0.5 rounded-lg text-[10px] font-bold border ${
                notifications?.whatsappApiConfigured
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-amber-50 text-amber-800 border-amber-200'
              }`}
            >
              WhatsApp API: {notifications?.whatsappApiConfigured ? 'চালু' : '1-Click wa.me'}
            </span>
          </div>
        </div>
      </div>

      {notice && (
        <div
          className={`rounded-xl px-4 py-3 text-xs font-semibold flex items-center gap-2 border ${
            notice.type === 'ok'
              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
              : notice.type === 'warn'
                ? 'bg-amber-50 text-amber-900 border-amber-200'
                : 'bg-rose-50 text-rose-800 border-rose-200'
          }`}
        >
          {notice.type === 'ok' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
          <span>{notice.text}</span>
        </div>
      )}

      {/* Orders List */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
        {loading ? (
          <div className="p-8 text-center text-xs text-slate-500">অর্ডার তালিকা লোড হচ্ছে...</div>
        ) : orders.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">এখনো কোনো অর্ডার আসেনি।</div>
        ) : (
          <table className="w-full text-xs text-left min-w-[820px]">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="p-3">অর্ডার</th>
                <th className="p-3">কাস্টমার</th>
                <th className="p-3">পণ্য ও মূল্য</th>
                <th className="p-3">পেমেন্ট ও স্ট্যাটাস</th>
                <th className="p-3">কুরিয়ার বুকিং</th>
                <th className="p-3 text-right">অ্যাকশন</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {orders.map((o) => {
                const chosenProvider = selectedCourier[o.id] || o.courier || 'steadfast';
                const isExpanded = expandedId === o.id;
                return (
                  <React.Fragment key={o.id}>
                    <tr className="hover:bg-slate-50/60 align-top">
                      <td className="p-3">
                        <div className="font-mono font-bold text-slate-900">{o.orderCode}</div>
                        <div className="text-[10px] text-slate-400">
                          {new Date(o.createdAt).toLocaleString('bn-BD')}
                        </div>
                        {o.trackingId && (
                          <div className="mt-1 font-mono text-[10px] font-bold text-blue-700 bg-blue-50 px-1.5 py-0.5 rounded inline-block">
                            {o.trackingId}
                          </div>
                        )}
                      </td>
                      <td className="p-3">
                        <div className="font-bold text-slate-900">{o.customerName}</div>
                        <div className="font-mono text-slate-600">{o.customerPhone}</div>
                        <button
                          type="button"
                          onClick={() => setExpandedId(isExpanded ? null : o.id)}
                          className="text-[10px] text-[#8E1B31] font-semibold underline mt-0.5"
                        >
                          {isExpanded ? 'বিস্তারিত লুকান' : 'ঠিকানা ও নোট দেখুন'}
                        </button>
                      </td>
                      <td className="p-3">
                        <div className="font-semibold text-slate-900">{o.productName}</div>
                        <div className="font-mono text-slate-600">
                          {o.quantity} × ৳{o.unitPrice} = <strong className="text-slate-900">৳{o.totalPrice}</strong>
                        </div>
                      </td>
                      <td className="p-3 space-y-1.5">
                        <div className="text-[11px] text-slate-600">{o.paymentMethod}</div>
                        <span className={`inline-block px-2 py-0.5 rounded-lg border text-[10px] font-bold ${statusBadgeClass(o.status)}`}>
                          {o.status}
                        </span>
                        <select
                          value={o.status}
                          disabled={updatingId === o.id}
                          onChange={(e) => handleStatusUpdate(o.id, e.target.value)}
                          className="block w-full mt-1 border border-slate-200 rounded-lg px-2 py-1 text-[11px] bg-white"
                        >
                          <option value="Pending Confirmation">Pending Confirmation</option>
                          <option value="Pending Payment">Pending Payment</option>
                          <option value="Confirmed">Confirmed</option>
                          <option value="Courier Booked">Courier Booked</option>
                          <option value="Delivered">Delivered</option>
                          <option value="Cancelled">Cancelled</option>
                        </select>
                      </td>
                      <td className="p-3 space-y-1.5">
                        <select
                          value={chosenProvider}
                          onChange={(e) =>
                            setSelectedCourier((prev) => ({ ...prev, [o.id]: e.target.value }))
                          }
                          className="block w-full border border-slate-200 rounded-lg px-2 py-1 text-[11px] bg-white"
                        >
                          <option value="steadfast">Steadfast</option>
                          <option value="pathao">Pathao</option>
                          <option value="redx">RedX</option>
                          <option value="paperfly">Paperfly</option>
                          <option value="ecourier">eCourier</option>
                        </select>
                        <button
                          type="button"
                          disabled={bookingId === o.id || o.status === 'Delivered'}
                          onClick={() => handleBookParcel(o)}
                          className="w-full px-2.5 py-1.5 rounded-lg bg-[#8E1B31] hover:bg-[#6E1426] disabled:opacity-50 text-white text-[11px] font-bold inline-flex items-center justify-center gap-1"
                        >
                          <Truck className="w-3 h-3" />
                          {bookingId === o.id ? 'বুক হচ্ছে...' : 'Book Parcel'}
                        </button>
                      </td>
                      <td className="p-3 text-right space-y-1.5">
                        <a
                          href={buildWhatsAppUrl(o, notifications?.adminWhatsappNumber || '8801758401861')}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold whitespace-nowrap"
                        >
                          <MessageCircle className="w-3 h-3" />
                          Send via WhatsApp
                          <ExternalLink className="w-2.5 h-2.5" />
                        </a>
                      </td>
                    </tr>
                    {isExpanded && (
                      <tr className="bg-slate-50/80">
                        <td colSpan={6} className="p-3 text-xs text-slate-700 space-y-1">
                          <div><strong>সম্পূর্ণ ঠিকানা:</strong> {o.customerAddress}</div>
                          {o.customerAge && <div><strong>বয়স:</strong> {o.customerAge}</div>}
                          {o.issueNote && <div><strong>সমস্যা/নোট:</strong> {o.issueNote}</div>}
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
