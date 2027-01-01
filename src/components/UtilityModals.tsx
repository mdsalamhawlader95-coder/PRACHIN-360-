import React, { useState } from 'react';
import {
  CheckCircle2,
  Copy,
  CreditCard,
  MessageCircle,
  PhoneCall,
  QrCode,
  Send,
  Stethoscope,
  Target,
  Users,
  X,
} from 'lucide-react';
import type { OrderDTO, ProductDTO, WalletTxDTO } from '../data/services.ts';

interface ModalFrameProps {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
}

export function ModalFrame({ title, subtitle, onClose, children }: ModalFrameProps) {
  return (
    <div
      className="fixed inset-0 z-50 bg-[#1B0B3B]/60 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg bg-white rounded-3xl shadow-2xl border border-[#E5DDF5] max-h-[90vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-[#E5DDF5] bg-[#F7F6FC] flex items-start justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <h3 className="text-lg font-bold text-slate-900 truncate">{title}</h3>
            {subtitle && <p className="text-xs text-slate-500 mt-0.5 truncate">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] -mr-2 -mt-1 flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 transition-colors"
            aria-label="বন্ধ করুন"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="p-6 overflow-y-auto thin-scroll">{children}</div>
      </div>
    </div>
  );
}

// ==================== WALLET TRANSACTION MODAL ====================
export function WalletModal({
  txType,
  serviceName,
  balance,
  balanceDisplayAllowed = true,
  initialCounterparty = '',
  transactions,
  onSubmit,
  onClose,
}: {
  txType: string;
  serviceName: string;
  balance: number;
  balanceDisplayAllowed?: boolean;
  initialCounterparty?: string;
  transactions: WalletTxDTO[];
  onSubmit: (payload: {
    txType: string;
    serviceName: string;
    amount: number;
    counterparty: string;
    note: string;
  }) => Promise<WalletTxDTO | null>;
  onClose: () => void;
}) {
  const [counterparty, setCounterparty] = useState(initialCounterparty);
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  const [doneTx, setDoneTx] = useState<WalletTxDTO | null>(null);

  const labelMap: Record<string, string> = {
    send_money: 'প্রাপকের মোবাইল নম্বর',
    cash_out: 'এজেন্ট বা ATM নম্বর',
    recharge: 'মোবাইল নম্বর (GP/Robi/BL/Airtel)',
    add_money: 'ব্যাংক বা কার্ড নাম',
    pay_bill: 'বিল / মিটার / একাউন্ট নম্বর',
    fund_transfer: 'ব্যাংক একাউন্ট নম্বর',
    request_money: 'যার কাছে অনুরোধ করবেন (নম্বর)',
    donation: 'প্রতিষ্ঠান বা তহবিলের নাম',
    merchant_pay: 'মার্চেন্ট বা শপ নম্বর',
    savings: 'সঞ্চয় স্কিমের নাম',
    loan: 'লোন আবেদনকারীর নম্বর',
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    const num = Number(amount);
    if (!counterparty.trim() || !num || num <= 0) {
      setErr('প্রাপক তথ্য এবং সঠিক পরিমাণ লিখুন।');
      return;
    }
    setSaving(true);
    try {
      const result = await onSubmit({
        txType,
        serviceName,
        amount: num,
        counterparty: counterparty.trim(),
        note: note.trim(),
      });
      if (result) setDoneTx(result);
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'লেনদেন ব্যর্থ হয়েছে।');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalFrame
      title={serviceName}
      subtitle="সার্ভার-সাইড ডিজিটাল ওয়ালেট ও পয়েন্ট লেজার (১ পয়েন্ট = ৳১)"
      onClose={onClose}
    >
      {doneTx ? (
        <div className="text-center py-4 space-y-4">
          <div className="w-14 h-14 mx-auto rounded-full bg-emerald-50 text-emerald-700 flex items-center justify-center">
            <CheckCircle2 className="w-8 h-8" />
          </div>
          <div>
            <h4 className="text-lg font-bold text-slate-900">লেনদেন সম্পন্ন হয়েছে</h4>
            <p className="text-sm text-slate-600 mt-1">
              {doneTx.serviceName} · <span className="font-mono tabular-nums font-semibold">৳{doneTx.amount.toLocaleString('en-US')}</span>
            </p>
            <p className="text-xs font-mono text-slate-500 mt-2">রেফারেন্স: {doneTx.txRef}</p>
          </div>
          <div className="bg-slate-50 rounded-xl p-4 text-sm text-left space-y-1.5 border border-slate-100">
            <div className="flex justify-between">
              <span className="text-slate-500">প্রাপক / বিবরণ</span>
              <span className="font-medium text-slate-900">{doneTx.counterparty}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">চার্জ</span>
              <span className="font-mono tabular-nums text-slate-900">৳{doneTx.fee}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">স্ট্যাটাস</span>
              <span className="font-medium text-emerald-700">{doneTx.status}</span>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-full py-3 rounded-xl bg-[#4A1780] text-white font-semibold hover:bg-[#310D58] transition-colors"
          >
            ঠিক আছে
          </button>
        </div>
      ) : (
        <div className="space-y-5">
          <div className="flex items-center justify-between pb-4 border-b border-slate-100">
            <div>
              <p className="text-xs text-slate-500">বর্তমান ওয়ালেট ব্যালেন্স</p>
              {balanceDisplayAllowed ? (
                <p className="text-2xl font-bold font-mono tabular-nums text-slate-900">
                  ৳{balance.toLocaleString('en-US')}
                </p>
              ) : (
                <p className="text-sm font-bold text-amber-700 mt-0.5">
                  ০-০-০ · সুপার অ্যাডমিনের অনুমতি বা টাকা পাঠানোর পর দেখাবে
                </p>
              )}
            </div>
            <CreditCard className="w-6 h-6 text-[#4A1780]" />
          </div>

          <form onSubmit={handleSend} className="space-y-3.5">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                {labelMap[txType] || 'প্রাপক নম্বর বা বিবরণ'}
              </label>
              <input
                type="text"
                value={counterparty}
                onChange={(e) => setCounterparty(e.target.value)}
                placeholder="যেমন: 017XXXXXXXX বা PC-2026-000001"
                className="w-full border border-slate-300 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#4A1780]/30 focus:border-[#4A1780]"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">পরিমাণ (৳)</label>
              <input
                type="number"
                min={1}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="500"
                className="w-full border border-slate-300 rounded-xl px-4 py-2.5 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-[#4A1780]/30 focus:border-[#4A1780]"
              />
              <div className="flex gap-2 mt-2">
                {[100, 500, 1000, 2500].map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setAmount(String(v))}
                    className="px-3 py-1 text-xs font-mono tabular-nums bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg transition-colors"
                  >
                    ৳{v}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">নোট (ঐচ্ছিক)</label>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="রেফারেন্স বা মন্তব্য"
                className="w-full border border-slate-300 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#4A1780]/30 focus:border-[#4A1780]"
              />
            </div>

            {err && <p className="text-sm text-red-700 bg-red-50 px-3 py-2 rounded-lg">{err}</p>}

            <button
              type="submit"
              disabled={saving}
              className="w-full py-3 rounded-xl bg-[#4A1780] hover:bg-[#310D58] disabled:opacity-60 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors"
            >
              <Send className="w-4 h-4" />
              {saving ? 'প্রক্রিয়াধীন...' : 'লেনদেন নিশ্চিত করুন'}
            </button>
          </form>

          {transactions.length > 0 && (
            <div className="pt-4 border-t border-slate-100">
              <p className="text-xs font-semibold text-slate-500 mb-2.5">সাম্প্রতিক লেনদেন</p>
              <div className="divide-y divide-slate-100 max-h-44 overflow-y-auto thin-scroll">
                {transactions.slice(0, 6).map((t) => (
                  <div key={t.id} className="py-2.5 flex items-center justify-between text-sm">
                    <div className="min-w-0 pr-3">
                      <p className="font-medium text-slate-900 truncate">{t.serviceName}</p>
                      <p className="text-xs text-slate-500 truncate">{t.counterparty}</p>
                    </div>
                    <span
                      className={`font-mono tabular-nums font-semibold shrink-0 ${
                        t.direction === 'credit'
                          ? 'text-emerald-700'
                          : t.direction === 'request'
                            ? 'text-amber-700'
                            : 'text-slate-900'
                      }`}
                    >
                      {t.direction === 'credit' ? '+' : t.direction === 'debit' ? '-' : ''}৳
                      {t.amount.toLocaleString('en-US')}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </ModalFrame>
  );
}

// ==================== ORDER CHECKOUT MODAL ====================
export function OrderModal({
  product,
  allProducts,
  onLiveChat,
  onSubmit,
  onClose,
}: {
  product: ProductDTO;
  allProducts?: ProductDTO[];
  onLiveChat?: (message: string) => void;
  onSubmit: (payload: {
    productId: number;
    productName: string;
    quantity: number;
    unitPrice: number;
    customerName: string;
    customerPhone: string;
    customerAge: string;
    customerEmail?: string;
    customerAddress: string;
    issueNote: string;
    paymentMethod: string;
  }) => Promise<OrderDTO | null>;
  onClose: () => void;
}) {
  const [selectedId, setSelectedId] = useState<number>(product.id);
  const activeProduct =
    (allProducts && allProducts.find((p) => p.id === selectedId)) || product;
  const [quantity, setQuantity] = useState(1);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerAge, setCustomerAge] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [issueNote, setIssueNote] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('ক্যাশ অন ডেলিভারি');
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  const [order, setOrder] = useState<OrderDTO | null>(null);

  const total = activeProduct.price * quantity;
  const contactPhone = activeProduct.contactPhone || '01758401861';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    if (!customerName.trim() || customerName.trim().length < 2) {
      setErr('সঠিক নাম লিখুন।');
      return;
    }
    const normalizedPhone = customerPhone
      .replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d)))
      .replace(/[\s\-()]/g, '')
      .replace(/^\+/, '');
    const bdPhone = normalizedPhone.startsWith('8801') && normalizedPhone.length === 13
      ? normalizedPhone.slice(2)
      : normalizedPhone;
    if (!/^01[3-9]\d{8}$/.test(bdPhone)) {
      setErr('সঠিক বাংলাদেশি মোবাইল নম্বর দিন (যেমন: 017XXXXXXXX)।');
      return;
    }
    const ageEn = customerAge
      .replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d)))
      .trim();
    if (ageEn && (!/^\d{1,3}$/.test(ageEn) || Number(ageEn) < 1 || Number(ageEn) > 120)) {
      setErr('বয়স অবশ্যই ১ থেকে ১২০-এর মধ্যে বৈধ সংখ্যা হতে হবে।');
      return;
    }
    const emailTrim = customerEmail.trim();
    if (emailTrim && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(emailTrim)) {
      setErr('সঠিক ইমেইল ঠিকানা দিন অথবা ঘরটি খালি রাখুন।');
      return;
    }
    if (!customerAddress.trim() || customerAddress.trim().length < 5) {
      setErr('সম্পূর্ণ ঠিকানা লিখুন।');
      return;
    }
    if (typeof activeProduct.stock === 'number' && activeProduct.stock < quantity) {
      setErr(`পর্যাপ্ত স্টক নেই। বর্তমানে স্টকে আছে ${activeProduct.stock}টি।`);
      return;
    }
    setSaving(true);
    try {
      const created = await onSubmit({
        productId: activeProduct.id,
        productName: activeProduct.name,
        quantity,
        unitPrice: activeProduct.price,
        customerName: customerName.trim(),
        customerPhone: bdPhone,
        customerAge: ageEn,
        customerEmail: emailTrim || undefined,
        customerAddress: customerAddress.trim(),
        issueNote: issueNote.trim(),
        paymentMethod,
      });
      if (created) setOrder(created);
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'অর্ডার জমা দেওয়া যায়নি।');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalFrame
      title={`অর্ডার করুন: ${activeProduct.name}`}
      subtitle={activeProduct.contactName ? `${activeProduct.contactName} | কল: ${contactPhone}` : activeProduct.vendorName || 'প্রাচীন বাজার (Prachin Bazar)'}
      onClose={onClose}
    >
      {order ? (
        <div className="text-center py-4 space-y-4">
          <div className="w-14 h-14 mx-auto rounded-full bg-emerald-50 text-emerald-700 flex items-center justify-center">
            <CheckCircle2 className="w-8 h-8" />
          </div>
          <div>
            <h4 className="text-lg font-bold text-slate-900">
              {order.status === 'Pending Payment' ? 'অর্ডার গৃহীত হয়েছে (পেমেন্ট যাচাই বাকি)' : 'অর্ডার গৃহীত হয়েছে (কনফার্মেশন বাকি)'}
            </h4>
            <p className="text-sm text-slate-600 mt-1">
              অর্ডার আইডি: <span className="font-mono font-bold text-slate-900">{order.orderCode}</span>
            </p>
            <p className="text-xs font-semibold text-amber-700 mt-1">
              স্ট্যাটাস: {order.status}
            </p>
            <p className="text-xs text-slate-500 mt-1">
              {order.status === 'Pending Payment'
                ? 'অনলাইন পেমেন্ট ভেরিফিকেশন সম্পন্ন হলেই অর্ডার Confirmed হবে (Sandbox / Pending Verification)।'
                : 'আমাদের প্রতিনিধি কল করে অর্ডার কনফার্ম করার পর ডেলিভারি প্রক্রিয়া শুরু হবে।'}
            </p>
          </div>
          <div className="bg-slate-50 border border-slate-100 rounded-xl p-4 text-left text-sm space-y-1.5">
            <div className="flex justify-between">
              <span className="text-slate-500">পণ্য</span>
              <span className="font-medium text-slate-900">{order.productName} × {order.quantity}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">মোট মূল্য</span>
              <span className="font-mono tabular-nums font-bold text-[#4A1780]">৳{order.totalPrice.toLocaleString('en-US')}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">পেমেন্ট</span>
              <span className="text-slate-900">{order.paymentMethod}</span>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-full py-3 rounded-xl bg-[#4A1780] text-white font-semibold hover:bg-[#310D58] transition-colors"
          >
            বন্ধ করুন
          </button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-3.5">
          {allProducts && allProducts.length > 1 && (
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                নির্বাচিত প্রোডাক্টের নাম ও ধরন
              </label>
              <select
                value={selectedId}
                onChange={(e) => setSelectedId(Number(e.target.value))}
                className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#4A1780]/30 focus:border-[#4A1780]"
              >
                {allProducts
                  .filter((p) => p.active !== false)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.serialNumber > 0 ? `#${p.serialNumber} ` : ''}
                      {p.name} {p.formType ? `(${p.formType})` : ''} — ৳{p.price}
                    </option>
                  ))}
              </select>
            </div>
          )}

          <div className="flex items-center justify-between pb-3.5 border-b border-slate-100">
            <div>
              <p className="text-sm font-semibold text-slate-900">{activeProduct.name}</p>
              <p className="text-xs text-slate-500 mt-0.5">
                ৳<span className="font-mono tabular-nums">{activeProduct.price}</span>
                {activeProduct.oldPrice > activeProduct.price && (
                  <span className="ml-2 line-through font-mono tabular-nums">৳{activeProduct.oldPrice}</span>
                )}
                {activeProduct.giftNote && <span className="ml-2 text-emerald-700">· {activeProduct.giftNote}</span>}
              </p>
            </div>
            <div className="flex items-center border border-slate-200 rounded-lg overflow-hidden">
              <button
                type="button"
                onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                className="w-9 h-9 text-slate-700 hover:bg-slate-100 font-semibold"
              >
                -
              </button>
              <span className="w-8 text-center text-sm font-mono tabular-nums font-semibold">{quantity}</span>
              <button
                type="button"
                onClick={() => setQuantity((q) => Math.min(20, q + 1))}
                className="w-9 h-9 text-slate-700 hover:bg-slate-100 font-semibold"
              >
                +
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">আপনার নাম *</label>
              <input
                required
                type="text"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="সম্পূর্ণ নাম লিখুন"
                className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#4A1780]/30 focus:border-[#4A1780]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">মোবাইল নম্বর *</label>
              <input
                required
                type="tel"
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder="01XXXXXXXXX"
                className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#4A1780]/30 focus:border-[#4A1780]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">বয়স (ঐচ্ছিক)</label>
              <input
                type="text"
                value={customerAge}
                onChange={(e) => setCustomerAge(e.target.value)}
                placeholder="যেমন: ৩২"
                className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#4A1780]/30 focus:border-[#4A1780]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">পেমেন্ট পদ্ধতি</label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value)}
                className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#4A1780]/30 focus:border-[#4A1780]"
              >
                <option value="ক্যাশ অন ডেলিভারি">ক্যাশ অন ডেলিভারি (COD)</option>
                <option value="বিকাশ">বিকাশ (bKash · Sandbox/Verify)</option>
                <option value="নগদ">নগদ (Nagad · Sandbox/Verify)</option>
                <option value="রকেট">রকেট (Rocket · Sandbox/Verify)</option>
                <option value="SSLCommerz">কার্ড / SSLCommerz (Sandbox/Verify)</option>
                <option value="PRACHIN ওয়ালেট">PRACHIN ওয়ালেট / ডিজিটাল পয়েন্ট</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">ইমেইল (ঐচ্ছিক — অর্ডার কনফার্মেশন মেইলের জন্য)</label>
            <input
              type="email"
              value={customerEmail}
              onChange={(e) => setCustomerEmail(e.target.value)}
              placeholder="name@example.com"
              className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#4A1780]/30 focus:border-[#4A1780]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">সম্পূর্ণ ঠিকানা *</label>
            <textarea
              required
              rows={2}
              value={customerAddress}
              onChange={(e) => setCustomerAddress(e.target.value)}
              placeholder="বাসা/গ্রাম, থানা, জেলা"
              className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#4A1780]/30 focus:border-[#4A1780]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">সমস্যা / নোট (ঐচ্ছিক)</label>
            <input
              type="text"
              value={issueNote}
              onChange={(e) => setIssueNote(e.target.value)}
              placeholder="ডেলিভারি সময় বা বিশেষ অনুরোধ"
              className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#4A1780]/30 focus:border-[#4A1780]"
            />
          </div>

          {err && <p className="text-sm text-red-700 bg-red-50 px-3 py-2 rounded-lg">{err}</p>}

          <div className="pt-2 flex items-center justify-between gap-4">
            <div>
              <p className="text-xs text-slate-500">সর্বমোট</p>
              <p className="text-xl font-bold font-mono tabular-nums text-slate-900">
                ৳{total.toLocaleString('en-US')}
              </p>
            </div>
            <button
              type="submit"
              disabled={saving}
              className="flex-1 py-3 rounded-xl bg-[#4A1780] hover:bg-[#310D58] disabled:opacity-60 text-white font-semibold text-sm transition-colors"
            >
              {saving ? 'জমা হচ্ছে...' : 'অর্ডার কনফার্ম করুন'}
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100">
            {onLiveChat && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onLiveChat(
                    `হ্যালো, আমি "${activeProduct.name}" (${quantity}টি, মোট ৳${total}) অর্ডার করতে চাই।`,
                  );
                }}
                className="py-2 rounded-xl bg-[#0B7A62] hover:bg-[#085E4B] text-white text-xs font-semibold flex items-center justify-center gap-1"
              >
                <MessageCircle className="w-3.5 h-3.5" /> ডাইরেক্ট লাইভ চ্যাট
              </button>
            )}
            <a
              href={`tel:${contactPhone.replace(/[^0-9+]/g, '')}`}
              className={`py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-900 text-xs font-semibold flex items-center justify-center gap-1 ${
                onLiveChat ? '' : 'col-span-2'
              }`}
            >
              <PhoneCall className="w-3.5 h-3.5 text-[#4A1780]" /> কল: {contactPhone}
            </a>
          </div>
        </form>
      )}
    </ModalFrame>
  );
}

// ==================== QR MERCHANT MODAL ====================
export function QrModal({ onClose, onQuickPay }: { onClose: () => void; onQuickPay: (merchant: string) => void }) {
  const [code, setCode] = useState('PRACHIN-360-SHOP');
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    navigator.clipboard?.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <ModalFrame title="QR স্ক্যান ও মার্চেন্ট পে" subtitle="PRACHIN 360 পেমেন্ট কোড" onClose={onClose}>
      <div className="text-center space-y-5">
        <div className="mx-auto w-48 h-48 rounded-2xl bg-slate-50 border-2 border-dashed border-[#E8B23A] flex flex-col items-center justify-center p-4">
          <QrCode className="w-28 h-28 text-slate-900" strokeWidth={1.5} />
          <span className="mt-2 text-xs font-mono font-semibold text-slate-700">{code}</span>
        </div>

        <div className="text-left space-y-2">
          <label className="block text-xs font-medium text-slate-600">মার্চেন্ট কোড লিখুন বা স্ক্যান করুন</label>
          <div className="flex gap-2">
            <input
              type="text"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              className="flex-1 border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-[#E8B23A]/40"
            />
            <button
              type="button"
              onClick={handleCopy}
              className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-sm font-medium flex items-center gap-1.5"
            >
              <Copy className="w-4 h-4" />
              {copied ? 'কপি' : 'কপি'}
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onQuickPay(code || 'PRACHIN-360-SHOP')}
          className="w-full py-3 rounded-xl bg-[#4A1780] hover:bg-[#310D58] text-white font-semibold text-sm transition-colors"
        >
          এই মার্চেন্টে পেমেন্ট করুন
        </button>
      </div>
    </ModalFrame>
  );
}

// ==================== CALCULATOR MODAL ====================
export function CalculatorModal({ onClose }: { onClose: () => void }) {
  const [expr, setExpr] = useState('0');

  const safeEval = (s: string) => {
    const clean = s.replace(/[^0-9+\-*/.()]/g, '');
    if (!clean) return '0';
    try {
      const result = Function(`"use strict"; return (${clean})`)();
      return Number.isFinite(result) ? String(Math.round(result * 10000) / 10000) : 'Error';
    } catch {
      return 'Error';
    }
  };

  const press = (k: string) => {
    if (k === 'C') return setExpr('0');
    if (k === '⌫') return setExpr((e) => (e.length > 1 ? e.slice(0, -1) : '0'));
    if (k === '=') return setExpr(safeEval(expr));
    setExpr((e) => (e === '0' || e === 'Error' ? k : e + k));
  };

  const keys = ['C', '⌫', '/', '*', '7', '8', '9', '-', '4', '5', '6', '+', '1', '2', '3', '=', '0', '.'];

  return (
    <ModalFrame title="ব্যবসা ও POS ক্যালকুলেটর" onClose={onClose}>
      <div className="space-y-3">
        <div className="bg-slate-900 text-white rounded-xl p-4 text-right font-mono tabular-nums text-3xl font-semibold truncate">
          {expr}
        </div>
        <div className="grid grid-cols-4 gap-2">
          {keys.map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => press(k)}
              className={`h-12 rounded-xl font-mono text-base font-semibold transition-colors ${
                k === '='
                  ? 'bg-[#4A1780] text-white hover:bg-[#310D58] row-span-2 h-auto'
                  : ['/', '*', '-', '+'].includes(k)
                    ? 'bg-slate-200 text-slate-900 hover:bg-slate-300'
                    : k === 'C'
                      ? 'bg-rose-50 text-rose-700 hover:bg-rose-100'
                      : k === '0'
                        ? 'col-span-2 bg-slate-100 text-slate-900 hover:bg-slate-200'
                        : 'bg-slate-100 text-slate-900 hover:bg-slate-200'
              }`}
            >
              {k}
            </button>
          ))}
        </div>
      </div>
    </ModalFrame>
  );
}

// ==================== SPLIT BILL MODAL ====================
export function SplitBillModal({ onClose }: { onClose: () => void }) {
  const [total, setTotal] = useState('1200');
  const [people, setPeople] = useState('4');
  const perPerson = Math.ceil((Number(total) || 0) / Math.max(1, Number(people) || 1));

  return (
    <ModalFrame title="বিল ভাগ করুন" subtitle="বন্ধু বা টিমের মধ্যে সহজ হিসাব" onClose={onClose}>
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">মোট বিল (৳)</label>
            <input
              type="number"
              value={total}
              onChange={(e) => setTotal(e.target.value)}
              className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 font-mono tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">মোট সদস্য সংখ্যা</label>
            <input
              type="number"
              min={1}
              value={people}
              onChange={(e) => setPeople(e.target.value)}
              className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 font-mono tabular-nums"
            />
          </div>
        </div>
        <div className="bg-slate-50 border border-slate-200 rounded-xl p-5 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Users className="w-5 h-5 text-[#0B7A62]" />
            <span className="text-sm text-slate-700 font-medium">জনপ্রতি প্রদেয়</span>
          </div>
          <span className="text-2xl font-bold font-mono tabular-nums text-slate-900">
            ৳{perPerson.toLocaleString('en-US')}
          </span>
        </div>
      </div>
    </ModalFrame>
  );
}

// ==================== SAVING GOAL MODAL ====================
export function SavingGoalModal({ onClose }: { onClose: () => void }) {
  const [target, setTarget] = useState('50000');
  const [months, setMonths] = useState('12');
  const monthly = Math.ceil((Number(target) || 0) / Math.max(1, Number(months) || 1));

  return (
    <ModalFrame title="সঞ্চয় লক্ষ্য ক্যালকুলেটর" subtitle="ভবিষ্যতের আর্থিক পরিকল্পনা" onClose={onClose}>
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">লক্ষ্যমাত্রা (৳)</label>
            <input
              type="number"
              value={target}
              onChange={(e) => setTarget(e.target.value)}
              className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 font-mono tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">সময়কাল (মাস)</label>
            <input
              type="number"
              min={1}
              value={months}
              onChange={(e) => setMonths(e.target.value)}
              className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 font-mono tabular-nums"
            />
          </div>
        </div>
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-5 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Target className="w-5 h-5 text-[#0B7A62]" />
            <span className="text-sm text-emerald-900 font-medium">মাসিক সঞ্চয় প্রয়োজন</span>
          </div>
          <span className="text-2xl font-bold font-mono tabular-nums text-emerald-800">
            ৳{monthly.toLocaleString('en-US')}
          </span>
        </div>
      </div>
    </ModalFrame>
  );
}

// ==================== HEALTH SERIAL MODAL ====================
export function HealthModal({
  title,
  onBookInChat,
  onClose,
  chatEnabled = true,
}: {
  title: string;
  onBookInChat: (msg: string) => void;
  onClose: () => void;
  chatEnabled?: boolean;
}) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [dept, setDept] = useState(title || 'ডাক্তার সিরিয়াল');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatEnabled) return;
    onBookInChat(
      `স্বাস্থ্য সিরিয়াল অনুরোধ (${dept}): নাম: ${name || 'উল্লেখ নেই'}, ফোন: ${phone || 'উল্লেখ নেই'}।`,
    );
    onClose();
  };

  return (
    <ModalFrame title={title} subtitle="প্রাচীন স্বাস্থ্য ও ডাক্তার সিরিয়াল ডেস্ক" onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-3.5">
        <div className="flex items-center gap-3 p-3.5 bg-rose-50 rounded-xl text-rose-900 text-sm">
          <Stethoscope className="w-5 h-5 shrink-0" />
          <span>
            {chatEnabled
              ? 'ইউনানী, আয়ুর্বেদিক, হোমিও ও এলোপ্যাথি চিকিৎসকের সাথে সরাসরি চ্যাটে সিরিয়াল বুক করুন।'
              : 'লাইভ চ্যাট বর্তমানে রক্ষণাবেক্ষণ/প্রাইভেট অবস্থায় রয়েছে। ডাক্তার সিরিয়ালের জন্য নিচের হটলাইনে কল করুন।'}
          </span>
        </div>
        <select
          value={dept}
          onChange={(e) => setDept(e.target.value)}
          className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm bg-white"
        >
          <option value="ডাক্তার সিরিয়াল">বিশেষজ্ঞ ডাক্তার সিরিয়াল</option>
          <option value="ইউনানী">ইউনানী পরামর্শ</option>
          <option value="আয়ুর্বেদিক">আয়ুর্বেদিক পরামর্শ</option>
          <option value="হোমিও">হোমিওপ্যাথিক পরামর্শ</option>
          <option value="এলোপ্যাথি">এলোপ্যাথি / প্রেসক্রিপশন</option>
          <option value="হাকিম কবিরাজ">হাকিম কবিরাজ</option>
          <option value="ল্যাব টেস্ট">ল্যাব টেস্ট ও হোম স্যাম্পল</option>
        </select>
        {chatEnabled ? (
          <>
            <input
              required
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="রোগীর নাম"
              className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm"
            />
            <input
              required
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="মোবাইল নম্বর"
              className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm"
            />
            <button
              type="submit"
              className="w-full py-3 rounded-xl bg-[#0B7A62] hover:bg-[#085E4B] text-white font-semibold text-sm transition-colors"
            >
              চ্যাটে সিরিয়াল অনুরোধ পাঠান
            </button>
          </>
        ) : (
          <div className="space-y-3">
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900 space-y-1">
              <p className="font-bold">সরাসরি সিরিয়াল হটলাইন</p>
              <p className="font-mono font-semibold text-sm">01719397864 / 01758401861</p>
              <p>প্রয়োজনে আমাদের এআই সহায়ক বা বাজার সেকশন ব্যবহার করতে পারেন।</p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-full py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold text-sm transition-colors"
            >
              বন্ধ করুন
            </button>
          </div>
        )}
      </form>
    </ModalFrame>
  );
}
