import type { CourierProvider, CourierProviderAdapter } from './courierController.ts';

export class CourierNotConfiguredError extends Error {
  public readonly provider: CourierProvider;
  public readonly code = 'COURIER_NOT_CONFIGURED';

  constructor(provider: CourierProvider, missingVars: string[]) {
    super(`API Key Configured নয় — আগে সেটিংসে যুক্ত করুন (${provider.toUpperCase()}: ${missingVars.join(', ')})`);
    this.name = 'CourierNotConfiguredError';
    this.provider = provider;
  }
}

export interface CourierConfigStatus {
  provider: CourierProvider;
  label: string;
  configured: boolean;
  missingVars: string[];
}

function isSet(name: string): boolean {
  return Boolean((process.env[name] || '').trim());
}

function sanitizeBaseUrl(raw: string | undefined, fallback: string): string {
  const candidate = (raw || fallback).trim().replace(/\/+$/, '');
  const u = new URL(candidate);
  if (u.protocol !== 'https:' && u.protocol !== 'http:') {
    throw new Error('Invalid courier base URL protocol');
  }
  return candidate;
}

export function getCourierConfigStatuses(): CourierConfigStatus[] {
  const defs: Array<{ provider: CourierProvider; label: string; required: string[] }> = [
    {
      provider: 'steadfast',
      label: 'Steadfast Courier',
      required: ['STEADFAST_API_KEY', 'STEADFAST_SECRET_KEY'],
    },
    {
      provider: 'pathao',
      label: 'Pathao Courier',
      required: [
        'PATHAO_CLIENT_ID',
        'PATHAO_CLIENT_SECRET',
        'PATHAO_USERNAME',
        'PATHAO_PASSWORD',
        'PATHAO_STORE_ID',
      ],
    },
    {
      provider: 'redx',
      label: 'RedX Delivery',
      required: ['REDX_ACCESS_TOKEN'],
    },
    {
      provider: 'paperfly',
      label: 'Paperfly',
      required: ['PAPERFLY_USERNAME', 'PAPERFLY_PASSWORD', 'PAPERFLY_KEY'],
    },
    {
      provider: 'ecourier',
      label: 'eCourier',
      required: ['ECOURIER_API_KEY', 'ECOURIER_API_SECRET', 'ECOURIER_USER_ID'],
    },
  ];

  return defs.map((d) => {
    const missingVars = d.required.filter((k) => !isSet(k));
    return {
      provider: d.provider,
      label: d.label,
      configured: missingVars.length === 0,
      missingVars,
    };
  });
}

function requireVars(provider: CourierProvider, vars: string[]): void {
  const missing = vars.filter((v) => !isSet(v));
  if (missing.length > 0) {
    throw new CourierNotConfiguredError(provider, missing);
  }
}

async function fetchJsonWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = 15000,
): Promise<{ ok: boolean; status: number; data: Record<string, unknown> }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...init, signal: controller.signal });
    let data: Record<string, unknown> = {};
    try {
      const parsed = await res.json();
      if (parsed && typeof parsed === 'object') data = parsed as Record<string, unknown>;
    } catch {
      // non-JSON response
    }
    return { ok: res.ok, status: res.status, data };
  } finally {
    clearTimeout(timer);
  }
}

// ==================== STEADFAST ADAPTER ====================
const steadfastAdapter: CourierProviderAdapter = {
  async createParcel(input) {
    requireVars('steadfast', ['STEADFAST_API_KEY', 'STEADFAST_SECRET_KEY']);
    const baseUrl = sanitizeBaseUrl(process.env.STEADFAST_BASE_URL, 'https://portal.packzy.com/api/v1');
    const apiKey = process.env.STEADFAST_API_KEY!.trim();
    const secretKey = process.env.STEADFAST_SECRET_KEY!.trim();

    const resp = await fetchJsonWithTimeout(`${baseUrl}/create_order`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Api-Key': apiKey,
        'Secret-Key': secretKey,
      },
      body: JSON.stringify({
        invoice: input.orderCode,
        recipient_name: input.recipientName,
        recipient_phone: input.recipientPhone,
        recipient_address: input.recipientAddress,
        cod_amount: input.codAmount,
        note: input.note || `Order ${input.orderCode}`,
      }),
    });

    const consignment = (resp.data.consignment || resp.data) as Record<string, unknown>;
    const consignmentId = consignment.consignment_id ? String(consignment.consignment_id) : '';
    const trackingCode = consignment.tracking_code ? String(consignment.tracking_code) : consignmentId;

    if (!resp.ok || !trackingCode) {
      throw new Error(
        String(resp.data.message || `Steadfast API error (HTTP ${resp.status})`),
      );
    }

    return {
      consignmentId: consignmentId || trackingCode,
      trackingCode,
      status: String(consignment.status || 'in_review'),
      rawResponse: resp.data,
    };
  },
};

// ==================== PATHAO ADAPTER ====================
let cachedPathaoToken: { token: string; expiresAt: number } | null = null;

async function getPathaoAccessToken(baseUrl: string): Promise<string> {
  if (cachedPathaoToken && cachedPathaoToken.expiresAt > Date.now() + 60_000) {
    return cachedPathaoToken.token;
  }
  const resp = await fetchJsonWithTimeout(`${baseUrl}/aladdin/api/v1/issue-token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      client_id: process.env.PATHAO_CLIENT_ID!.trim(),
      client_secret: process.env.PATHAO_CLIENT_SECRET!.trim(),
      username: process.env.PATHAO_USERNAME!.trim(),
      password: process.env.PATHAO_PASSWORD!.trim(),
      grant_type: 'password',
    }),
  });
  const token = String(resp.data.access_token || '');
  const expiresInSec = Number(resp.data.expires_in) || 3600;
  if (!resp.ok || !token) {
    throw new Error(String(resp.data.message || `Pathao OAuth error (HTTP ${resp.status})`));
  }
  cachedPathaoToken = { token, expiresAt: Date.now() + expiresInSec * 1000 };
  return token;
}

const pathaoAdapter: CourierProviderAdapter = {
  async createParcel(input) {
    requireVars('pathao', [
      'PATHAO_CLIENT_ID',
      'PATHAO_CLIENT_SECRET',
      'PATHAO_USERNAME',
      'PATHAO_PASSWORD',
      'PATHAO_STORE_ID',
    ]);
    const baseUrl = sanitizeBaseUrl(process.env.PATHAO_BASE_URL, 'https://api-hermes.pathao.com');
    const token = await getPathaoAccessToken(baseUrl);
    const storeId = Number(process.env.PATHAO_STORE_ID!.trim());

    const resp = await fetchJsonWithTimeout(`${baseUrl}/aladdin/api/v1/orders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        store_id: storeId,
        merchant_order_id: input.orderCode,
        recipient_name: input.recipientName,
        recipient_phone: input.recipientPhone,
        recipient_address: input.recipientAddress,
        delivery_type: 48,
        item_type: 2,
        special_instruction: input.note || '',
        item_quantity: input.quantity || 1,
        item_weight: input.weightKg || 0.5,
        amount_to_collect: Math.round(input.codAmount),
        item_description: input.itemDescription || `Order ${input.orderCode}`,
      }),
    });

    const dataObj = (resp.data.data || resp.data) as Record<string, unknown>;
    const consignmentId = String(dataObj.consignment_id || '');
    if (!resp.ok || !consignmentId) {
      throw new Error(String(resp.data.message || `Pathao API error (HTTP ${resp.status})`));
    }

    return {
      consignmentId,
      trackingCode: consignmentId,
      status: String(dataObj.order_status || 'Pending'),
      rawResponse: resp.data,
    };
  },
};

// ==================== REDX ADAPTER ====================
const redxAdapter: CourierProviderAdapter = {
  async createParcel(input) {
    requireVars('redx', ['REDX_ACCESS_TOKEN']);
    const baseUrl = sanitizeBaseUrl(process.env.REDX_BASE_URL, 'https://openapi.redx.com.bd/v1.0.0-beta');
    const accessToken = process.env.REDX_ACCESS_TOKEN!.trim();

    const resp = await fetchJsonWithTimeout(`${baseUrl}/parcel`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'API-ACCESS-TOKEN': `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        customer_name: input.recipientName,
        customer_phone: input.recipientPhone,
        delivery_area: input.deliveryArea || 'Dhaka',
        delivery_area_id: Number(process.env.REDX_DEFAULT_AREA_ID || 1),
        customer_address: input.recipientAddress,
        merchant_invoice_id: input.orderCode,
        cash_collection_amount: Math.round(input.codAmount),
        parcel_weight: Math.round((input.weightKg || 0.5) * 1000),
        instruction: input.note || '',
        value: Math.round(input.codAmount || 100),
      }),
    });

    const trackingId = String(resp.data.tracking_id || '');
    if (!resp.ok || !trackingId) {
      throw new Error(String(resp.data.message || `RedX API error (HTTP ${resp.status})`));
    }

    return {
      consignmentId: trackingId,
      trackingCode: trackingId,
      status: 'pickup-pending',
      rawResponse: resp.data,
    };
  },
};

// ==================== PAPERFLY ADAPTER ====================
const paperflyAdapter: CourierProviderAdapter = {
  async createParcel(input) {
    requireVars('paperfly', ['PAPERFLY_USERNAME', 'PAPERFLY_PASSWORD', 'PAPERFLY_KEY']);
    const baseUrl = sanitizeBaseUrl(process.env.PAPERFLY_BASE_URL, 'https://api.paperfly.com.bd/merchant/api');
    const authHeader = Buffer.from(
      `${process.env.PAPERFLY_USERNAME!.trim()}:${process.env.PAPERFLY_PASSWORD!.trim()}`,
    ).toString('base64');

    const resp = await fetchJsonWithTimeout(`${baseUrl}/service/new_order.php`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Basic ${authHeader}`,
        paperflykey: process.env.PAPERFLY_KEY!.trim(),
      },
      body: JSON.stringify({
        merOrderRef: input.orderCode,
        pickMerchantName: process.env.PAPERFLY_PICKUP_NAME || 'Prachin Bazar',
        pickMerchantAddress: process.env.PAPERFLY_PICKUP_ADDRESS || 'Dhaka',
        pickMerchantThana: process.env.PAPERFLY_PICKUP_THANA || 'Mirpur',
        pickMerchantDistrict: process.env.PAPERFLY_PICKUP_DISTRICT || 'Dhaka',
        pickupMerchantPhone: process.env.PAPERFLY_PICKUP_PHONE || '01758401861',
        productSizeWeight: 'standard',
        productBrief: input.itemDescription || `Order ${input.orderCode}`,
        packagePrice: String(Math.round(input.codAmount)),
        deliveryOption: 'regular',
        custname: input.recipientName,
        custaddress: input.recipientAddress,
        customerThana: input.deliveryArea || 'Dhaka',
        customerDistrict: input.deliveryArea || 'Dhaka',
        custPhone: input.recipientPhone,
      }),
    });

    const successObj = (resp.data.success || {}) as Record<string, unknown>;
    const trackingNumber = String(successObj.tracking_number || resp.data.tracking_number || '');
    if (!resp.ok || !trackingNumber) {
      throw new Error(String(resp.data.message || `Paperfly API error (HTTP ${resp.status})`));
    }

    return {
      consignmentId: trackingNumber,
      trackingCode: trackingNumber,
      status: 'pending',
      rawResponse: resp.data,
    };
  },
};

// ==================== ECOURIER ADAPTER ====================
const ecourierAdapter: CourierProviderAdapter = {
  async createParcel(input) {
    requireVars('ecourier', ['ECOURIER_API_KEY', 'ECOURIER_API_SECRET', 'ECOURIER_USER_ID']);
    const baseUrl = sanitizeBaseUrl(process.env.ECOURIER_BASE_URL, 'https://backoffice.ecourier.com.bd/api');

    const resp = await fetchJsonWithTimeout(`${baseUrl}/order-place`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'API-KEY': process.env.ECOURIER_API_KEY!.trim(),
        'API-SECRET': process.env.ECOURIER_API_SECRET!.trim(),
        'USER-ID': process.env.ECOURIER_USER_ID!.trim(),
      },
      body: JSON.stringify({
        ep_name: process.env.ECOURIER_PICKUP_NAME || 'Prachin Bazar',
        pick_contact_person: process.env.ECOURIER_PICKUP_NAME || 'Prachin Bazar',
        pick_mobile: process.env.ECOURIER_PICKUP_PHONE || '01758401861',
        pick_address: process.env.ECOURIER_PICKUP_ADDRESS || 'Dhaka',
        recipient_name: input.recipientName,
        recipient_mobile: input.recipientPhone,
        recipient_address: input.recipientAddress,
        recipient_city: input.deliveryArea || 'Dhaka',
        package_code: process.env.ECOURIER_PACKAGE_CODE || '#2416',
        product_price: Math.round(input.codAmount),
        payment_method: input.codAmount > 0 ? 'COD' : 'MPAY',
        ep_id: input.orderCode,
        comments: input.note || '',
      }),
    });

    const idVal = String(resp.data.ID || resp.data.tracking_code || '');
    if (!resp.ok || !idVal) {
      throw new Error(String(resp.data.message || `eCourier API error (HTTP ${resp.status})`));
    }

    return {
      consignmentId: idVal,
      trackingCode: idVal,
      status: 'order_placed',
      rawResponse: resp.data,
    };
  },
};

export const REAL_COURIER_ADAPTERS: Record<CourierProvider, CourierProviderAdapter> = {
  steadfast: steadfastAdapter,
  pathao: pathaoAdapter,
  redx: redxAdapter,
  paperfly: paperflyAdapter,
  ecourier: ecourierAdapter,
};
