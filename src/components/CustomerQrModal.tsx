import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  Banknote,
  Check,
  Copy,
  Download,
  IdCard,
  Info,
  QrCode,
  Search,
  Send,
  ShieldCheck,
  UserCheck,
  X,
} from 'lucide-react';
import { DEFAULT_COMPANY_SIGNUP_BASE_URL } from './CompanySignupQrModal.tsx';
import { getClientDeviceId, optionalAuthFetch } from '../lib/firebase.ts';

export interface SafeQrRecipient {
  displayName: string;
  companyUserId: string;
  cardNumber4x4: string;
  maskedPhone: string;
  roleLabelBn: string;
  qrTargetCode: string;
}

export function buildCustomerQrUrl(
  targetCode: string,
  mode: 'details' | 'send-money' | 'cash-out' = 'details',
): string {
  const origin =
    typeof window !== 'undefined' &&
    window.location.origin &&
    !/localhost|127\.0\.0\.1/.test(window.location.origin)
      ? window.location.origin
      : DEFAULT_COMPANY_SIGNUP_BASE_URL;
  const params = new URLSearchParams({
    action: 'customer-qr',
    to: targetCode.trim(),
    mode,
  });
  return `${origin}/?${params.toString()}`;
}

export function extractQrTargetFromInput(rawInput: string): string {
  const trimmed = String(rawInput || '').trim();
  if (!trimmed) return '';
  try {
    if (/^https?:\/\//i.test(trimmed)) {
      const u = new URL(trimmed);
      const to = u.searchParams.get('to') || u.searchParams.get('ref');
      if (to) return to.trim();
    }
  } catch {
    // plain code fallback
  }
  return trimmed;
}

/**
 * Compact scannable personal QR badge shown right inside newly opened customer Smart Card.
 */
export function CustomerQrMiniBadge({
  targetCode,
  displayName,
  cardNumber4x4,
}: {
  targetCode: string;
  displayName: string;
  cardNumber4x4: string;
}) {
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [copied, setCopied] = useState(false);
  const qrUrl = buildCustomerQrUrl(targetCode || cardNumber4x4);

  useEffect(() => {
    let active = true;
    if (!targetCode && !cardNumber4x4) return;
    QRCode.toDataURL(qrUrl, {
      width: 320,
      margin: 2,
      errorCorrectionLevel: 'H',
      color: { dark: '#0b1220', light: '#ffffff' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [qrUrl, targetCode, cardNumber4x4]);

  const handleDownload = async () => {
    if (!qrDataUrl) return;
    try {
      const a = document.createElement('a');
      a.href = qrDataUrl;
      a.download = `prachin-qr-${(targetCode || cardNumber4x4).replace(/[^A-Za-z0-9-]/g, '')}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch {
      // ignore
    }
  };

  return (
    <div className="bg-white/10 rounded-xl p-2.5 flex items-center gap-3 border border-white/15">
      <div className="w-20 h-20 rounded-xl bg-white p-1.5 shrink-0 flex items-center justify-center">
        {qrDataUrl ? (
          <img src={qrDataUrl} alt={`${displayName} QR`} className="w-full h-full object-contain" />
        ) : (
          <QrCode className="w-10 h-10 text-slate-300 animate-pulse" />
        )}
      </div>
      <div className="min-w-0 flex-1 space-y-1.5 text-left">
        <div className="text-[11px] font-bold text-emerald-300">গ্রাহকের ব্যক্তিগত QR কোড প্রস্তুত</div>
        <div className="text-[10px] text-slate-300 leading-snug">
          স্ক্যান করলে বিস্তারিত তথ্য, সেন্ড মানি ও ক্যাশ আউট বাটন সরাসরি খুলবে।
        </div>
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => void handleDownload()}
            disabled={!qrDataUrl}
            className="px-2 py-1 rounded-lg bg-white text-slate-900 text-[10px] font-bold inline-flex items-center gap-1 disabled:opacity-50"
          >
            <Download className="w-3 h-3" /> QR সেভ
          </button>
          <button
            type="button"
            onClick={() => {
              navigator.clipboard?.writeText(qrUrl).catch(() => {});
              setCopied(true);
              window.setTimeout(() => setCopied(false), 1600);
            }}
            className="px-2 py-1 rounded-lg bg-white/15 text-white text-[10px] font-bold inline-flex items-center gap-1 hover:bg-white/25"
          >
            {copied ? <Check className="w-3 h-3 text-emerald-300" /> : <Copy className="w-3 h-3" />}
            {copied ? 'কপি' : 'লিংক'}
          </button>
        </div>
      </div>
    </div>
  );
}

interface CustomerQrModalProps {
  myName: string;
  myCompanyUserId?: string;
  myCardNumber4x4?: string;
  themeColor?: string;
  accentHex?: string;
  gateToken?: string;
  initialTab?: 'my_qr' | 'scan';
  initialLookupCode?: string;
  onClose: () => void;
  onSendMoney: (targetCode: string, recipientName: string) => void;
  onCashOut: (targetCode: string, recipientName: string) => void;
}

export function CustomerQrModal({
  myName,
  myCompanyUserId = '',
  myCardNumber4x4 = '',
  themeColor = '#0b4da2',
  accentHex = '#0b4da2',
  gateToken = '',
  initialTab = 'my_qr',
  initialLookupCode = '',
  onClose,
  onSendMoney,
  onCashOut,
}: CustomerQrModalProps) {
  const [tab, setTab] = useState<'my_qr' | 'scan'>(initialLookupCode ? 'scan' : initialTab);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [copied, setCopied] = useState(false);

  const [lookupInput, setLookupInput] = useState(initialLookupCode);
  const [lookupBusy, setLookupBusy] = useState(false);
  const [lookupError, setLookupError] = useState('');
  const [recipient, setRecipient] = useState<SafeQrRecipient | null>(null);
  const [showDetails, setShowDetails] = useState(true);

  const myTargetCode = myCardNumber4x4 || myCompanyUserId || '';
  const myQrUrl = myTargetCode ? buildCustomerQrUrl(myTargetCode) : '';

  useEffect(() => {
    let active = true;
    if (!myQrUrl) {
      setQrDataUrl('');
      return;
    }
    QRCode.toDataURL(myQrUrl, {
      width: 520,
      margin: 2,
      errorCorrectionLevel: 'H',
      color: { dark: '#0b1220', light: '#ffffff' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [myQrUrl]);

  const performLookup = async (rawCode: string) => {
    const clean = extractQrTargetFromInput(rawCode);
    if (!clean || clean.length < 4) {
      setLookupError('সঠিক QR লিংক, ১৬-ডিজিট কার্ড নম্বর, PC আইডি বা মোবাইল নম্বর লিখুন।');
      setRecipient(null);
      return;
    }
    setLookupBusy(true);
    setLookupError('');
    setRecipient(null);
    try {
      const headers: Record<string, string> = {};
      if (gateToken) {
        headers['x-gate-token'] = gateToken;
        headers['x-device-id'] = getClientDeviceId();
      }
      const res = await optionalAuthFetch(`/api/wallet/qr-recipient/${encodeURIComponent(clean)}`, {
        headers,
      });
      const data = await res.json();
      if (!res.ok || !data?.recipient) {
        setLookupError(data?.error || 'এই QR কোডের কোনো অ্যাকাউন্ট পাওয়া যায়নি।');
        return;
      }
      setRecipient(data.recipient as SafeQrRecipient);
      setShowDetails(true);
    } catch {
      setLookupError('সার্ভারের সাথে সংযোগ ব্যর্থ হয়েছে। আবার চেষ্টা করুন।');
    } finally {
      setLookupBusy(false);
    }
  };

  useEffect(() => {
    if (initialLookupCode) {
      setTab('scan');
      setLookupInput(initialLookupCode);
      void performLookup(initialLookupCode);
    }
  }, [initialLookupCode]);

  const handleCopy = () => {
    if (!myQrUrl) return;
    navigator.clipboard?.writeText(myQrUrl).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const handleDownloadPoster = async () => {
    if (!myQrUrl) return;
    try {
      const qrPng =
        qrDataUrl ||
        (await QRCode.toDataURL(myQrUrl, {
          width: 600,
          margin: 2,
          errorCorrectionLevel: 'H',
          color: { dark: '#0b1220', light: '#ffffff' },
        }));

      const canvas = document.createElement('canvas');
      canvas.width = 720;
      canvas.height = 960;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      ctx.fillStyle = themeColor || '#0b4da2';
      ctx.fillRect(0, 0, canvas.width, 210);

      try {
        const logoImg = new Image();
        logoImg.crossOrigin = 'anonymous';
        await new Promise<void>((resolve) => {
          logoImg.onload = () => resolve();
          logoImg.onerror = () => resolve();
          logoImg.src = '/assets/prachin-logo-192.png';
        });
        if (logoImg.naturalWidth > 0) {
          ctx.save();
          ctx.beginPath();
          ctx.arc(360, 74, 44, 0, Math.PI * 2);
          ctx.closePath();
          ctx.clip();
          ctx.drawImage(logoImg, 316, 30, 88, 88);
          ctx.restore();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.arc(360, 74, 44, 0, Math.PI * 2);
          ctx.stroke();
        }
      } catch {
        // ignore logo failure
      }

      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.font = 'bold 30px sans-serif';
      ctx.fillText(myName || 'PRACHIN 360° গ্রাহক', 360, 158);
      ctx.font = '600 20px sans-serif';
      ctx.fillStyle = '#dbeafe';
      ctx.fillText('ব্যক্তিগত QR • বিস্তারিত, সেন্ড মানি ও ক্যাশ আউট', 360, 190);

      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 3;
      ctx.fillRect(100, 250, 520, 520);
      ctx.strokeRect(100, 250, 520, 520);

      const qrImg = new Image();
      await new Promise<void>((resolve) => {
        qrImg.onload = () => resolve();
        qrImg.onerror = () => resolve();
        qrImg.src = qrPng;
      });
      if (qrImg.naturalWidth > 0) {
        ctx.drawImage(qrImg, 120, 270, 480, 480);
      }

      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 26px sans-serif';
      ctx.fillText('স্ক্যান করে সেন্ড মানি / ক্যাশ আউট করুন', 360, 826);

      if (myCardNumber4x4) {
        ctx.fillStyle = '#334155';
        ctx.font = '600 22px monospace';
        ctx.fillText(myCardNumber4x4, 360, 868);
      }
      if (myCompanyUserId) {
        ctx.fillStyle = '#0f766e';
        ctx.font = '600 18px monospace';
        ctx.fillText(`ID: ${myCompanyUserId}`, 360, 906);
      }

      canvas.toBlob((blob) => {
        if (!blob) return;
        const dlUrl = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = dlUrl;
        a.download = `prachin-customer-qr-${(myCompanyUserId || myCardNumber4x4 || 'account').replace(/[^A-Za-z0-9-]/g, '')}.png`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(dlUrl);
      }, 'image/png');
    } catch {
      // ignore export error
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-3xl max-w-md w-full overflow-hidden shadow-2xl border border-slate-200 max-h-[92vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="px-5 py-4 text-white flex items-center justify-between gap-3 shrink-0"
          style={{ background: themeColor }}
        >
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/assets/prachin-logo-192.png"
              alt="Prachin 360 Logo"
              className="w-10 h-10 rounded-full object-cover border border-white/80 bg-[#0b1220] shrink-0"
            />
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-extrabold truncate">গ্রাহক QR কোড ও লেনদেন</h3>
              <p className="text-[11px] text-white/85 truncate">
                বিস্তারিত তথ্য, সেন্ড মানি ও ক্যাশ আউট
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full bg-white/15 hover:bg-white/25 shrink-0"
            aria-label="বন্ধ করুন"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="px-5 pt-3 pb-2 bg-slate-50 border-b border-slate-200 grid grid-cols-2 gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setTab('my_qr')}
            className={`py-2 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 transition ${
              tab === 'my_qr' ? 'text-white shadow-xs' : 'bg-white border border-slate-200 text-slate-700'
            }`}
            style={tab === 'my_qr' ? { background: accentHex } : undefined}
          >
            <QrCode className="w-3.5 h-3.5" /> আমার QR কোড
          </button>
          <button
            type="button"
            onClick={() => setTab('scan')}
            className={`py-2 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 transition ${
              tab === 'scan' ? 'text-white shadow-xs' : 'bg-white border border-slate-200 text-slate-700'
            }`}
            style={tab === 'scan' ? { background: accentHex } : undefined}
          >
            <Search className="w-3.5 h-3.5" /> স্ক্যান / লেনদেন
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4">
          {tab === 'my_qr' ? (
            <div className="text-center space-y-4">
              {myTargetCode ? (
                <>
                  <div className="mx-auto w-56 h-56 rounded-2xl border-2 border-slate-200 bg-white p-2.5 flex items-center justify-center shadow-xs">
                    {qrDataUrl ? (
                      <img
                        src={qrDataUrl}
                        alt="My Customer QR"
                        className="w-full h-full object-contain"
                      />
                    ) : (
                      <QrCode className="w-24 h-24 text-slate-300 animate-pulse" />
                    )}
                  </div>

                  <div className="space-y-1">
                    <div className="text-sm font-extrabold text-slate-900">{myName}</div>
                    {myCardNumber4x4 && (
                      <div className="text-xs font-mono font-bold text-slate-800 tracking-wider">
                        {myCardNumber4x4}
                      </div>
                    )}
                    {myCompanyUserId && (
                      <div className="text-[11px] font-mono text-slate-500">ID: {myCompanyUserId}</div>
                    )}
                    <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-[11px] font-bold text-emerald-800 mt-1">
                      <ShieldCheck className="w-3.5 h-3.5" /> স্ক্যান করলে ব্যালেন্স নয়, শুধু নিরাপদ তথ্য দেখাবে
                    </div>
                  </div>

                  <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl p-2">
                    <input
                      type="text"
                      readOnly
                      value={myQrUrl}
                      className="flex-1 bg-transparent text-[11px] font-mono text-slate-700 px-1.5 outline-none truncate"
                    />
                    <button
                      type="button"
                      onClick={handleCopy}
                      className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-bold text-slate-800 inline-flex items-center gap-1 shrink-0"
                    >
                      {copied ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-600" /> কপি
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" /> কপি
                        </>
                      )}
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => void handleDownloadPoster()}
                      className="py-2.5 px-3 rounded-xl text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-xs hover:opacity-95"
                      style={{ background: accentHex }}
                    >
                      <Download className="w-4 h-4" /> PNG ডাউনলোড
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setTab('scan');
                        setLookupInput(myTargetCode);
                        void performLookup(myTargetCode);
                      }}
                      className="py-2.5 px-3 rounded-xl border border-slate-300 bg-white text-slate-800 text-xs font-bold inline-flex items-center justify-center gap-1.5 hover:bg-slate-50"
                    >
                      <Info className="w-4 h-4" /> প্রিভিউ দেখুন
                    </button>
                  </div>
                </>
              ) : (
                <div className="py-8 text-xs text-slate-600 space-y-2">
                  <QrCode className="w-12 h-12 text-slate-300 mx-auto" />
                  <p className="font-bold text-slate-800">আপনার অ্যাকাউন্ট আইডি লোড হচ্ছে...</p>
                  <p>নতুন অ্যাকাউন্ট খোলার সাথে সাথেই আপনার ব্যক্তিগত QR কোড স্বয়ংক্রিয়ভাবে তৈরি হয়।</p>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void performLookup(lookupInput);
                }}
                className="space-y-2"
              >
                <label className="block text-xs font-bold text-slate-700">
                  গ্রাহকের ১৬-ডিজিট কার্ড, PC আইডি, মোবাইল নম্বর বা QR লিংক দিন
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={lookupInput}
                    onChange={(e) => setLookupInput(e.target.value)}
                    placeholder="যেমন: 9600-XXXX-XXXX-XXXX বা PC-..."
                    className="flex-1 border border-slate-300 rounded-xl px-3 py-2.5 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-sky-500/30"
                  />
                  <button
                    type="submit"
                    disabled={lookupBusy}
                    className="px-4 py-2.5 rounded-xl text-white text-xs font-bold shrink-0 disabled:opacity-60"
                    style={{ background: accentHex }}
                  >
                    {lookupBusy ? 'খুঁজছি...' : 'খুঁজুন'}
                  </button>
                </div>
              </form>

              {lookupError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 font-semibold">
                  {lookupError}
                </div>
              )}

              {recipient && (
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className="w-10 h-10 rounded-full text-white flex items-center justify-center shrink-0"
                        style={{ background: themeColor }}
                      >
                        <UserCheck className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-extrabold text-slate-900 truncate">
                          {recipient.displayName}
                        </div>
                        <div className="text-[11px] text-emerald-700 font-bold">
                          {recipient.roleLabelBn}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowDetails((v) => !v)}
                      className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-[11px] font-bold text-slate-700 inline-flex items-center gap-1 shrink-0"
                    >
                      <Info className="w-3 h-3" /> {showDetails ? 'বিস্তারিত' : 'দেখুন'}
                    </button>
                  </div>

                  {showDetails && (
                    <div className="bg-white rounded-xl border border-slate-200 p-3 space-y-1.5 text-xs">
                      {recipient.cardNumber4x4 && (
                        <div className="flex justify-between gap-2">
                          <span className="text-slate-500 inline-flex items-center gap-1">
                            <IdCard className="w-3.5 h-3.5" /> ১৬-ডিজিট কার্ড
                          </span>
                          <span className="font-mono font-bold text-slate-900">
                            {recipient.cardNumber4x4}
                          </span>
                        </div>
                      )}
                      {recipient.companyUserId && (
                        <div className="flex justify-between gap-2">
                          <span className="text-slate-500">অ্যাকাউন্ট আইডি</span>
                          <span className="font-mono font-semibold text-slate-800">
                            {recipient.companyUserId}
                          </span>
                        </div>
                      )}
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-500">নিরাপদ নম্বর</span>
                        <span className="font-mono text-slate-700">{recipient.maskedPhone}</span>
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={() => onSendMoney(recipient.qrTargetCode, recipient.displayName)}
                      className="py-2.5 px-3 rounded-xl text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-xs hover:opacity-95"
                      style={{ background: '#e0146e' }}
                    >
                      <Send className="w-3.5 h-3.5" /> সেন্ড মানি
                    </button>
                    <button
                      type="button"
                      onClick={() => onCashOut(recipient.qrTargetCode, recipient.displayName)}
                      className="py-2.5 px-3 rounded-xl text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-xs hover:opacity-95"
                      style={{ background: '#00838f' }}
                    >
                      <Banknote className="w-3.5 h-3.5" /> ক্যাশ আউট
                    </button>
                  </div>

                  <p className="text-[11px] text-slate-500 text-center">
                    নিরাপত্তার স্বার্থে প্রাপকের ব্যালেন্স ও গোপন তথ্য প্রদর্শিত হয় না। টাকা পাঠালে প্রাপকের অ্যাকাউন্টে স্বয়ংক্রিয়ভাবে যুক্ত হবে।
                  </p>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
