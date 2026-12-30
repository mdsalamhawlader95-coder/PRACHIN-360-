import crypto from 'node:crypto';

export type PaymentGatewayId = 'bkash' | 'nagad' | 'rocket' | 'sslcommerz' | 'shurjopay';

export interface PaymentGatewayStatus {
  gateway: PaymentGatewayId;
  label: string;
  mode: 'live' | 'sandbox_pending_verification';
  configured: boolean;
  liveApiImplemented: boolean;
  missingVars: string[];
}

export interface PaymentInitRequest {
  orderCode: string;
  amount: number;
  gateway: PaymentGatewayId;
  customerName: string;
  customerPhone: string;
  customerEmail?: string;
  callbackUrl: string;
}

export interface PaymentInitResult {
  ok: boolean;
  mode: 'live' | 'sandbox_pending_verification';
  gateway: PaymentGatewayId;
  orderCode: string;
  amount: number;
  status: 'pending_verification' | 'redirect_ready' | 'error';
  paymentUrl?: string;
  transactionRef?: string;
  message: string;
}

function isSet(name: string): boolean {
  return Boolean((process.env[name] || '').trim());
}

const GATEWAY_DEFS: Array<{ gateway: PaymentGatewayId; label: string; required: string[] }> = [
  {
    gateway: 'bkash',
    label: 'bKash Merchant',
    required: ['BKASH_BASE_URL', 'BKASH_APP_KEY', 'BKASH_APP_SECRET', 'BKASH_USERNAME', 'BKASH_PASSWORD'],
  },
  {
    gateway: 'nagad',
    label: 'Nagad Merchant',
    required: ['NAGAD_BASE_URL', 'NAGAD_MERCHANT_ID', 'NAGAD_PUBLIC_KEY', 'NAGAD_PRIVATE_KEY'],
  },
  {
    gateway: 'rocket',
    label: 'Rocket / DBBL',
    required: ['ROCKET_BASE_URL', 'ROCKET_MERCHANT_ID', 'ROCKET_API_KEY'],
  },
  {
    gateway: 'sslcommerz',
    label: 'SSLCommerz',
    required: ['SSLCOMMERZ_BASE_URL', 'SSLCOMMERZ_STORE_ID', 'SSLCOMMERZ_STORE_PASSWD'],
  },
  {
    gateway: 'shurjopay',
    label: 'ShurjoPay',
    required: ['SHURJOPAY_BASE_URL', 'SHURJOPAY_USERNAME', 'SHURJOPAY_PASSWORD', 'SHURJOPAY_PREFIX'],
  },
];

export function getPaymentGatewayStatuses(): PaymentGatewayStatus[] {
  return GATEWAY_DEFS.map((d) => {
    const missingVars = d.required.filter((k) => !isSet(k));
    const configured = missingVars.length === 0;
    const liveApiImplemented = d.gateway === 'sslcommerz';
    return {
      gateway: d.gateway,
      label: d.label,
      mode: configured && liveApiImplemented ? 'live' : 'sandbox_pending_verification',
      configured,
      liveApiImplemented,
      missingVars,
    };
  });
}

export function normalizeGatewayId(raw: unknown): PaymentGatewayId {
  const s = String(raw || '').toLowerCase();
  if (s.includes('nagad') || s.includes('নগদ')) return 'nagad';
  if (s.includes('rocket') || s.includes('রকেট')) return 'rocket';
  if (s.includes('ssl')) return 'sslcommerz';
  if (s.includes('shurjo')) return 'shurjopay';
  return 'bkash';
}

export async function initiatePayment(input: PaymentInitRequest): Promise<PaymentInitResult> {
  const statusObj = getPaymentGatewayStatuses().find((g) => g.gateway === input.gateway);
  if (!statusObj || !statusObj.configured) {
    // Strictly never fake payment success when credentials are missing!
    return {
      ok: true,
      mode: 'sandbox_pending_verification',
      gateway: input.gateway,
      orderCode: input.orderCode,
      amount: input.amount,
      status: 'pending_verification',
      message: `${statusObj?.label || input.gateway} এর লাইভ API কী এখনো যুক্ত করা হয়নি। অর্ডারটি "Pending Payment" অবস্থায় সংরক্ষিত হয়েছে—ভুয়া সাকসেস দেখানো হয়নি।`,
    };
  }

  try {
    if (input.gateway === 'sslcommerz') {
      const baseUrl = process.env.SSLCOMMERZ_BASE_URL!.trim().replace(/\/+$/, '');
      const form = new URLSearchParams({
        store_id: process.env.SSLCOMMERZ_STORE_ID!.trim(),
        store_passwd: process.env.SSLCOMMERZ_STORE_PASSWD!.trim(),
        total_amount: String(input.amount),
        currency: 'BDT',
        tran_id: input.orderCode,
        success_url: `${input.callbackUrl}?gateway=sslcommerz&order=${encodeURIComponent(input.orderCode)}`,
        fail_url: `${input.callbackUrl}?gateway=sslcommerz&order=${encodeURIComponent(input.orderCode)}&state=fail`,
        cancel_url: `${input.callbackUrl}?gateway=sslcommerz&order=${encodeURIComponent(input.orderCode)}&state=cancel`,
        cus_name: input.customerName,
        cus_phone: input.customerPhone,
        cus_email: input.customerEmail || 'customer@prachinbazar.local',
        cus_add1: 'Bangladesh',
        cus_city: 'Dhaka',
        cus_country: 'Bangladesh',
        shipping_method: 'NO',
        product_name: `Order ${input.orderCode}`,
        product_category: 'Supplement',
        product_profile: 'general',
      });
      const res = await fetch(`${baseUrl}/gwprocess/v4/api.php`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: form.toString(),
      });
      const data = (await res.json()) as Record<string, unknown>;
      if (data.status === 'SUCCESS' && data.GatewayPageURL) {
        return {
          ok: true,
          mode: 'live',
          gateway: 'sslcommerz',
          orderCode: input.orderCode,
          amount: input.amount,
          status: 'redirect_ready',
          paymentUrl: String(data.GatewayPageURL),
          transactionRef: String(data.sessionkey || input.orderCode),
          message: 'SSLCommerz পেমেন্ট পেজে রিডাইরেক্ট প্রস্তুত।',
        };
      }
      return {
        ok: false,
        mode: 'live',
        gateway: 'sslcommerz',
        orderCode: input.orderCode,
        amount: input.amount,
        status: 'error',
        message: String(data.failedreason || 'SSLCommerz পেমেন্ট সেশন তৈরি করা যায়নি।'),
      };
    }

    // For bKash/Nagad/Rocket/ShurjoPay: direct server API handshake is feature-flagged until merchant SDK integration is enabled.
    // Never emit a synthetic live transaction reference.
    return {
      ok: true,
      mode: 'sandbox_pending_verification',
      gateway: input.gateway,
      orderCode: input.orderCode,
      amount: input.amount,
      status: 'pending_verification',
      message: `${statusObj.label} ফিচার-ফ্ল্যাগড ম্যানুয়াল যাচাই মোডে রয়েছে। ওয়েবহুক বা অ্যাডমিন যাচাইয়ের পর অর্ডার Confirmed হবে।`,
    };
  } catch (err) {
    console.error('Payment init error:', err);
    return {
      ok: false,
      mode: 'live',
      gateway: input.gateway,
      orderCode: input.orderCode,
      amount: input.amount,
      status: 'error',
      message: 'পেমেন্ট গেটওয়েতে সংযোগ করা যায়নি। পরে আবার চেষ্টা করুন।',
    };
  }
}

export function verifyWebhookSignature(rawPayload: string, signatureHeader: string | undefined): boolean {
  const secret = (process.env.PAYMENT_WEBHOOK_SECRET || '').trim();
  if (!secret || !signatureHeader) return false;
  const expected = crypto.createHmac('sha256', secret).update(rawPayload).digest('hex');
  try {
    const a = Buffer.from(expected, 'utf8');
    const b = Buffer.from(signatureHeader.trim(), 'utf8');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}
