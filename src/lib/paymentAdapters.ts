/**
 * PRACHIN 360 / PRACHIN OMNICARE
 * Modular Payment Provider Interface & Multi-Currency Settlement Architecture (Roadmap Spec)
 *
 * IMPORTANT NOTICE:
 * This module defines the architectural interfaces and data contracts for future
 * integrations with Bangladesh Mobile Financial Services (bKash, Nagad), National Switches
 * (NPSB, Binimoy IDTP, BEFTN, RTGS), and cross-border multi-currency (BDT/USD) settlements.
 *
 * NO LIVE EXTERNAL BANK/MFS API CALLS ARE EXECUTED AT PRESENT.
 * All active platform operations remain strictly secured by the internal PostgreSQL
 * ledger, central treasury point vault, and tenant RBAC guards.
 */

export const ROADMAP_DISCLAIMER =
  'ভবিষ্যৎ রোডম্যাপ দ্রষ্টব্য: এই মডিউলার পেমেন্ট অ্যাডাপ্টার ও এফএক্স কনভার্সন আর্কিটেকচারটি বাংলাদেশ ব্যাংক ও সংশ্লিষ্ট এমএফএস/ব্যাংক কর্তৃপক্ষের লাইসেন্সিং, বাণিজ্যিক চুক্তি ও এপিআই অনুমোদন সাপেক্ষে বাস্তবায়িত হবে। বর্তমানে কোনো লাইভ এক্সটার্নাল এপিআই যুক্ত নেই; সিস্টেমের ইন-অ্যাপ পয়েন্ট ও ইন্টারনাল লেজার সম্পূর্ণ সুরক্ষিত ও সচল রয়েছে।';

export type PaymentProviderType =
  | 'mfs' // Mobile Financial Services (bKash, Nagad, Rocket, Upay)
  | 'bank_aggregator' // SSLCommerz, ShurjoPay, PortPOS
  | 'national_switch' // Binimoy (IDTP), NPSB, BEFTN, RTGS via Bangladesh Bank
  | 'card_network'; // Visa, Mastercard, UnionPay gateway

export type SupportedPaymentChannel =
  | 'bkash_direct'
  | 'nagad_direct'
  | 'rocket_dbbl'
  | 'upay'
  | 'binimoy_idtp'
  | 'npsb_card'
  | 'sslcommerz_hosted'
  | 'bank_transfer_eft';

export type SupportedCurrency = 'BDT' | 'USD';

export type SettlementLifecycleStatus =
  | 'INITIATED'
  | 'PENDING_PROVIDER'
  | 'SETTLED'
  | 'FAILED'
  | 'REVERSED'
  | 'initiated'
  | 'regulatory_compliance_check'
  | 'kyc_cleared'
  | 'queued_for_batch'
  | 'dispatched_to_bank'
  | 'settled_success'
  | 'rejected_insufficient_funds'
  | 'failed_reversed';

// ==================== 1. PAYMENT INITIATION & WEBHOOK CONTRACTS ====================

export interface ProviderPaymentRequest {
  orderCode: string;
  amount: number;
  currency: SupportedCurrency;
  channel: SupportedPaymentChannel;
  customer: {
    uid: string;
    companyUserId?: string;
    name: string;
    phone: string;
    email?: string;
  };
  callbackUrl: string;
  webhookUrl: string;
  idempotencyKey: string;
  metadata?: Record<string, unknown>;
}

export interface ProviderPaymentResponse {
  ok: boolean;
  channel: SupportedPaymentChannel;
  orderCode: string;
  providerTrxRef?: string;
  paymentUrl?: string;
  status: 'initiated' | 'pending_user_action' | 'success' | 'failed';
  expiresAt?: string;
  message: string;
  rawResponse?: Record<string, unknown>;
}

export interface ProviderWebhookResult {
  valid: boolean;
  orderCode: string;
  providerTrxId: string;
  paidAmount: number;
  currency: SupportedCurrency;
  status: 'paid' | 'failed' | 'cancelled';
  paidAt: string;
  customerIdentifier?: string;
  rawPayload: unknown;
}

// ==================== 2. PAYOUT / SETTLEMENT CONTRACTS (BANK & CARD) ====================

export interface PayoutDestinationBank {
  type: 'bank_account';
  bankName: string;
  bankCode: string;
  routingNumber: string;
  branchName: string;
  accountNumber: string;
  accountHolderName: string;
}

export interface PayoutDestinationMfs {
  type: 'mfs_wallet';
  provider: 'bkash' | 'nagad' | 'rocket' | 'upay';
  walletNumber: string;
  walletType: 'personal' | 'merchant' | 'agent';
}

export interface PayoutDestinationCard {
  type: 'card_push';
  cardToken: string;
  maskedPan: string;
  network: 'visa' | 'mastercard' | 'npsb';
}

export type PayoutDestination =
  | PayoutDestinationBank
  | PayoutDestinationMfs
  | PayoutDestinationCard;

export interface PayoutSettlementRequest {
  /** Unique settlement tracking reference, e.g. SETTLE-20261230-BINIMOY-9A8B7C */
  settlementRef: string;
  userUid: string;
  companyUserId: string;
  requestedAmount: number;
  currency: SupportedCurrency;
  destination: PayoutDestination;
  /** Mandatory Idempotency-Key for financial safety */
  idempotencyKey: string;
  feeAmount: number;
  netDispatchedAmount: number;
  reason: string;
  fxConversion?: FxConversionMetadata;
}

export interface PayoutSettlementResponse {
  ok: boolean;
  settlementRef: string;
  status: SettlementLifecycleStatus;
  providerTransactionId?: string;
  bankUtrReference?: string;
  batchId?: string;
  dispatchedAt?: string;
  settledAt?: string;
  message: string;
  reversalReason?: string;
}

// ==================== 3. MULTI-CURRENCY / FX METADATA CONTRACT ====================

export interface FxConversionMetadata {
  sourceCurrency: 'BDT' | 'USD';
  targetCurrency: 'USD' | 'BDT';
  sourceAmount: number;
  targetAmount: number;
  /** Exact exchange rate captured at the timestamp of transaction execution */
  fxRateSnapshot: number;
  fxRateTimestamp: string;
  rateSource:
    | 'bangladesh_bank_interbank'
    | 'authorized_dealer_commercial'
    | 'system_fixed_parity';
  spreadBps: number;
  feeBreakdown: {
    platformFeeBdt: number;
    gatewayFeeBdt: number;
    regulatoryLevyBdt: number;
    taxAitBdt: number;
  };
  regulatoryKycHold: {
    required: boolean;
    status: 'cleared' | 'pending_form_c' | 'aml_suspicious_review' | 'exempt';
    purposeCode: string; // e.g. IT_FREELANCING_REMITTANCE, ECOMMERCE_IMPORT
    formCReferenceNumber?: string;
    centralBankApprovalId?: string;
    complianceOfficerUid?: string;
    holdNotes?: string;
  };
}

// ==================== 4. ADAPTER INTERFACE DEFINITION ====================

export interface PaymentProviderAdapter {
  readonly channelId: SupportedPaymentChannel;
  readonly providerType: PaymentProviderType;
  readonly label: string;
  readonly isLiveConfigured: boolean;

  /** Initiates payment session with provider */
  initiatePayment(req: ProviderPaymentRequest): Promise<ProviderPaymentResponse>;

  /** Validates and parses incoming provider webhook payload using HMAC or asymmetric signatures */
  verifyWebhook(
    rawBody: string,
    headers: Record<string, string | string[] | undefined>,
  ): Promise<ProviderWebhookResult>;

  /** Synchronous or polling query of transaction status */
  queryTransactionStatus(
    providerTrxRef: string,
    orderCode: string,
  ): Promise<{
    status: 'paid' | 'pending' | 'failed';
    amount: number;
    providerTrxId: string;
    message: string;
  }>;

  /** Initiates payout / disbursement to bank account or MFS wallet */
  executePayout?(req: PayoutSettlementRequest): Promise<PayoutSettlementResponse>;
}

// ==================== 5. ADAPTER REGISTRY ====================

export class PaymentAdapterRegistry {
  private static instance: PaymentAdapterRegistry;
  private adapters = new Map<SupportedPaymentChannel, PaymentProviderAdapter>();

  private constructor() {
    this.registerRoadmapStubs();
  }

  public static getInstance(): PaymentAdapterRegistry {
    if (!PaymentAdapterRegistry.instance) {
      PaymentAdapterRegistry.instance = new PaymentAdapterRegistry();
    }
    return PaymentAdapterRegistry.instance;
  }

  public registerAdapter(adapter: PaymentProviderAdapter): void {
    this.adapters.set(adapter.channelId, adapter);
  }

  public getAdapter(channel: SupportedPaymentChannel): PaymentProviderAdapter | undefined {
    return this.adapters.get(channel);
  }

  public listAdapters(): Array<{
    channelId: SupportedPaymentChannel;
    type: PaymentProviderType;
    label: string;
    configured: boolean;
  }> {
    return Array.from(this.adapters.values()).map((a) => ({
      channelId: a.channelId,
      type: a.providerType,
      label: a.label,
      configured: a.isLiveConfigured,
    }));
  }

  private registerRoadmapStubs(): void {
    // bKash Direct Checkout Adapter (Roadmap Stub)
    this.registerAdapter({
      channelId: 'bkash_direct',
      providerType: 'mfs',
      label: 'bKash Tokenized Checkout (Roadmap)',
      isLiveConfigured: false,
      initiatePayment: async (req) => ({
        ok: false,
        channel: 'bkash_direct',
        orderCode: req.orderCode,
        status: 'failed',
        message: 'bKash সরাসরি মার্চেন্ট এপিআই ভবিষ্যৎ রোডম্যাপে সংরক্ষিত। বর্তমানে কোনো লাইভ ট্রানজেকশন সক্রিয় নয়।',
      }),
      verifyWebhook: async () => ({
        valid: false,
        orderCode: '',
        providerTrxId: '',
        paidAmount: 0,
        currency: 'BDT',
        status: 'failed',
        paidAt: new Date().toISOString(),
        rawPayload: null,
      }),
      queryTransactionStatus: async () => ({
        status: 'pending',
        amount: 0,
        providerTrxId: '',
        message: 'Roadmap placeholder',
      }),
    });

    // Nagad Direct Adapter (Roadmap Stub)
    this.registerAdapter({
      channelId: 'nagad_direct',
      providerType: 'mfs',
      label: 'Nagad PGW Direct (Roadmap)',
      isLiveConfigured: false,
      initiatePayment: async (req) => ({
        ok: false,
        channel: 'nagad_direct',
        orderCode: req.orderCode,
        status: 'failed',
        message: 'Nagad সরাসরি গেটওয়ে এপিআই ভবিষ্যৎ রোডম্যাপে সংরক্ষিত। বর্তমানে কোনো লাইভ ট্রানজেকশন সক্রিয় নয়।',
      }),
      verifyWebhook: async () => ({
        valid: false,
        orderCode: '',
        providerTrxId: '',
        paidAmount: 0,
        currency: 'BDT',
        status: 'failed',
        paidAt: new Date().toISOString(),
        rawPayload: null,
      }),
      queryTransactionStatus: async () => ({
        status: 'pending',
        amount: 0,
        providerTrxId: '',
        message: 'Roadmap placeholder',
      }),
    });

    // Binimoy National Interoperable Switch Adapter (Roadmap Stub)
    this.registerAdapter({
      channelId: 'binimoy_idtp',
      providerType: 'national_switch',
      label: 'Binimoy (IDTP) / NPSB Interoperable (Roadmap)',
      isLiveConfigured: false,
      initiatePayment: async (req) => ({
        ok: false,
        channel: 'binimoy_idtp',
        orderCode: req.orderCode,
        status: 'failed',
        message: 'বিনিময় (Binimoy IDTP) ও NPSB জাতীয় পেমেন্ট সুইচ ভবিষ্যৎ প্রাতিষ্ঠানিক চুক্তির আওতায় সংরক্ষিত।',
      }),
      verifyWebhook: async () => ({
        valid: false,
        orderCode: '',
        providerTrxId: '',
        paidAmount: 0,
        currency: 'BDT',
        status: 'failed',
        paidAt: new Date().toISOString(),
        rawPayload: null,
      }),
      queryTransactionStatus: async () => ({
        status: 'pending',
        amount: 0,
        providerTrxId: '',
        message: 'Roadmap placeholder',
      }),
    });
  }
}
