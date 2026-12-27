export interface BdPhoneResult {
  valid: boolean;
  normalized: string; // Always 01XXXXXXXXX when valid
}

const BD_PHONE_REGEX = /^01[3-9]\d{8}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/**
 * Normalizes Bengali digits and optional +88 / 88 prefix, then validates ^01[3-9]\d{8}$.
 */
export function normalizeAndValidateBdPhone(raw: unknown): BdPhoneResult {
  const bnToEn = String(raw ?? '')
    .replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d)))
    .replace(/[\s\-()]/g, '');

  let digits = bnToEn.replace(/^\+/, '');
  if (digits.startsWith('8801') && digits.length === 13) {
    digits = digits.slice(2);
  }

  return {
    valid: BD_PHONE_REGEX.test(digits),
    normalized: digits,
  };
}

/**
 * Validates optional customer age. Empty string is allowed (returns valid: true).
 * Non-empty values must be an integer between 1 and 120.
 */
export function validateOptionalAge(raw: unknown): { valid: boolean; normalized: string; error?: string } {
  const trimmed = String(raw ?? '')
    .replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d)))
    .trim();

  if (!trimmed) return { valid: true, normalized: '' };
  if (!/^\d{1,3}$/.test(trimmed)) {
    return { valid: false, normalized: trimmed, error: 'বয়স অবশ্যই ১ থেকে ১২০-এর মধ্যে বৈধ সংখ্যা হতে হবে।' };
  }
  const n = Number(trimmed);
  if (!Number.isInteger(n) || n < 1 || n > 120) {
    return { valid: false, normalized: trimmed, error: 'বয়স অবশ্যই ১ থেকে ১২০-এর মধ্যে হতে হবে।' };
  }
  return { valid: true, normalized: String(n) };
}

export function validateOptionalEmail(raw: unknown): { valid: boolean; normalized: string } {
  const trimmed = String(raw ?? '').trim().toLowerCase().slice(0, 160);
  if (!trimmed) return { valid: true, normalized: '' };
  return { valid: EMAIL_REGEX.test(trimmed), normalized: trimmed };
}

export function isCashOnDelivery(paymentMethod: string): boolean {
  const m = String(paymentMethod || '').toLowerCase();
  return m.includes('ক্যাশ অন ডেলিভারি') || m.includes('cash on delivery') || m === 'cod';
}

export function isOnlinePaymentMethod(paymentMethod: string): boolean {
  return !isCashOnDelivery(paymentMethod);
}

/**
 * Returns the initial order status strictly enforcing payment verification:
 * - Cash on Delivery -> 'Pending Confirmation'
 * - Online payment (bKash/Nagad/Rocket/Card/SSLCommerz/ShurjoPay/Demo Wallet) -> 'Pending Payment'
 */
export function getInitialOrderStatus(paymentMethod: string): 'Pending Confirmation' | 'Pending Payment' {
  return isCashOnDelivery(paymentMethod) ? 'Pending Confirmation' : 'Pending Payment';
}
