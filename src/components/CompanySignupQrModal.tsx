import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, Download, ExternalLink, QrCode, ShieldCheck, X } from 'lucide-react';

export const DEFAULT_COMPANY_REF_ID = 'PC-2026-594253';
export const DEFAULT_COMPANY_SIGNUP_BASE_URL =
  'https://ais-pre-sqxhv5vg6z57tbj5r3cie3-267871022817.asia-east1.run.app';

export function buildCompanySignupUrl(refId = DEFAULT_COMPANY_REF_ID): string {
  const origin =
    typeof window !== 'undefined' &&
    window.location.origin &&
    !/localhost|127\.0\.0\.1/.test(window.location.origin)
      ? window.location.origin
      : DEFAULT_COMPANY_SIGNUP_BASE_URL;
  const params = new URLSearchParams({
    action: 'new-account',
    ref: refId || DEFAULT_COMPANY_REF_ID,
  });
  return `${origin}/?${params.toString()}`;
}

interface CompanySignupQrModalProps {
  companyName?: string;
  companyRefId?: string;
  themeColor?: string;
  accentHex?: string;
  onClose: () => void;
  onOpenNewAccountForm?: (refId: string) => void;
}

export function CompanySignupQrModal({
  companyName = 'মেসার্স প্রাচীন কেয়ার লিমিটেড',
  companyRefId = DEFAULT_COMPANY_REF_ID,
  themeColor = '#0b4da2',
  accentHex = '#0b4da2',
  onClose,
  onOpenNewAccountForm,
}: CompanySignupQrModalProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);
  const signupUrl = buildCompanySignupUrl(companyRefId);

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(signupUrl, {
      width: 520,
      margin: 2,
      errorCorrectionLevel: 'H',
      color: {
        dark: '#0b1220',
        light: '#ffffff',
      },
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
  }, [signupUrl]);

  const handleCopy = () => {
    navigator.clipboard?.writeText(signupUrl).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const handleDownloadPoster = async () => {
    try {
      const qrPng =
        qrDataUrl ||
        (await QRCode.toDataURL(signupUrl, {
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

      // White card background
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      // Header band
      ctx.fillStyle = '#0b4da2';
      ctx.fillRect(0, 0, canvas.width, 210);

      // Static logo (best effort)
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
      ctx.fillText(companyName, 360, 158);
      ctx.font = '600 20px sans-serif';
      ctx.fillStyle = '#dbeafe';
      ctx.fillText('PRACHIN 360° • শুধু নতুন অ্যাকাউন্ট খোলার QR কোড', 360, 190);

      // White QR container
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
      ctx.font = 'bold 28px sans-serif';
      ctx.fillText('স্ক্যান করে সরাসরি নতুন অ্যাকাউন্ট খুলুন', 360, 828);

      ctx.fillStyle = '#334155';
      ctx.font = '600 20px monospace';
      ctx.fillText(`কোম্পানি রেফার ID: ${companyRefId}`, 360, 868);

      ctx.fillStyle = '#0f766e';
      ctx.font = '600 18px sans-serif';
      ctx.fillText('শুরুর ব্যালেন্স: ০-০-০ • ৬-সংখ্যার Gmail OTP সুরক্ষিত', 360, 906);

      canvas.toBlob((blob) => {
        if (!blob) return;
        const dlUrl = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = dlUrl;
        a.download = `prachin-new-account-qr-${companyRefId}.png`;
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
        className="bg-white rounded-3xl max-w-md w-full overflow-hidden shadow-2xl border border-slate-200"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="px-5 py-4 text-white flex items-center justify-between gap-3"
          style={{ background: themeColor }}
        >
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/assets/prachin-logo-192.png"
              alt="Prachin 360 Logo"
              className="w-10 h-10 rounded-full object-cover border border-white/80 bg-[#0b1220] shrink-0"
            />
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-extrabold truncate">{companyName}</h3>
              <p className="text-[11px] text-white/85 truncate">
                শুধু নতুন অ্যাকাউন্ট খোলার জন্য অফিসিয়াল QR কোড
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

        <div className="p-5 space-y-4 text-center">
          <div className="mx-auto w-60 h-60 rounded-2xl border-2 border-slate-200 bg-white p-2.5 flex items-center justify-center shadow-xs">
            {qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt="Prachin New Account Signup QR"
                className="w-full h-full object-contain"
              />
            ) : (
              <QrCode className="w-24 h-24 text-slate-300 animate-pulse" />
            )}
          </div>

          <div className="space-y-1">
            <div className="text-sm font-extrabold text-slate-900">
              মোবাইল ক্যামেরায় স্ক্যান করলে সরাসরি নতুন অ্যাকাউন্ট ফর্ম খুলবে
            </div>
            <div className="text-xs text-slate-600 font-mono">
              কোম্পানি রেফার ID: <strong className="text-slate-900">{companyRefId}</strong>
            </div>
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-[11px] font-bold text-emerald-800 mt-1">
              <ShieldCheck className="w-3.5 h-3.5" />
              শুরুর ব্যালেন্স ০-০-০ • আগের অ্যাকাউন্ট সুরক্ষিত
            </div>
          </div>

          <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl p-2">
            <input
              type="text"
              readOnly
              value={signupUrl}
              className="flex-1 bg-transparent text-[11px] font-mono text-slate-700 px-1.5 outline-none truncate"
            />
            <button
              type="button"
              onClick={handleCopy}
              className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-bold text-slate-800 inline-flex items-center gap-1 shrink-0 hover:bg-slate-100"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600" /> কপি হয়েছে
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
                if (onOpenNewAccountForm) {
                  onClose();
                  onOpenNewAccountForm(companyRefId);
                } else {
                  window.open(signupUrl, '_blank', 'noopener,noreferrer');
                }
              }}
              className="py-2.5 px-3 rounded-xl border border-slate-300 bg-white text-slate-800 text-xs font-bold inline-flex items-center justify-center gap-1.5 hover:bg-slate-50"
            >
              <ExternalLink className="w-4 h-4" /> ফর্ম টেস্ট করুন
            </button>
          </div>

          <p className="text-[11px] text-slate-700 font-semibold">
            সুরক্ষিত প্রবেশ: এই QR কোড যেকোনো মোবাইল থেকে স্ক্যান করলে কোনো পুরোনো অ্যাকাউন্ট বা ব্যালেন্স দেখা যাবে না—শুধু নতুন অ্যাকাউন্ট খোলার ফর্ম (লগইন ও OTP সহ) খুলবে।
          </p>
        </div>
      </div>
    </div>
  );
}
