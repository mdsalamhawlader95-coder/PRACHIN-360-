import crypto from 'node:crypto';
import { kvGet, kvSet, KV_KEYS } from './kvStore.ts';

export type CardGradeTier =
  | 'company_ownership'
  | 'division'
  | 'district'
  | 'dealer'
  | 'marketing_team'
  | 'village'
  | 'customer';

export interface CardBandDefinition {
  grade: CardGradeTier;
  labelBn: string;
  labelEn: string;
  bandPrefix: string; // 4-digit numeric prefix (strictly NO 'PC' prefix)
  minRequiredPoints: number;
  rank: number;
}

export const GRADE_CARD_BANDS: Record<CardGradeTier, CardBandDefinition> = {
  company_ownership: {
    grade: 'company_ownership',
    labelBn: 'সুপার অ্যাডমিন / কোম্পানি মালিকানা',
    labelEn: 'Super Admin / Ownership',
    bandPrefix: '9000',
    minRequiredPoints: 0,
    rank: 1,
  },
  division: {
    grade: 'division',
    labelBn: 'বিভাগীয় মালিকানা',
    labelEn: 'Divisional Ownership',
    bandPrefix: '9100',
    minRequiredPoints: 1000000, // ১০ লাখ পয়েন্ট ন্যূনতম নীতি
    rank: 2,
  },
  district: {
    grade: 'district',
    labelBn: 'জেলা পর্যায়',
    labelEn: 'District Level',
    bandPrefix: '9200',
    minRequiredPoints: 0,
    rank: 3,
  },
  dealer: {
    grade: 'dealer',
    labelBn: 'ডিলার / এজেন্ট',
    labelEn: 'Dealer / Agent',
    bandPrefix: '9300',
    minRequiredPoints: 0,
    rank: 4,
  },
  marketing_team: {
    grade: 'marketing_team',
    labelBn: 'মার্কেটিং টিম',
    labelEn: 'Marketing Team',
    bandPrefix: '9400',
    minRequiredPoints: 0,
    rank: 5,
  },
  village: {
    grade: 'village',
    labelBn: 'গ্রাম পর্যায়',
    labelEn: 'Village Level',
    bandPrefix: '9500',
    minRequiredPoints: 0,
    rank: 6,
  },
  customer: {
    grade: 'customer',
    labelBn: 'সাধারণ কাস্টমার',
    labelEn: 'Customer',
    bandPrefix: '9600',
    minRequiredPoints: 0,
    rank: 7,
  },
};

/**
 * Grade Card Reserve Policy Notes:
 * 1. DIVISIONAL_MINIMUM_POINTS = 1,000,000 (10 Lakh Points) — strictly locked floor for Divisional Ownership (9100 band).
 * 2. STARTER_ENTREPRENEUR_MINIMUM_POINTS = 200,000 (2 Lakh Points) — recommended onboarding reserve for Starter / Entrepreneur (district/dealer sub-tiers) without lowering the 10 Lakh Divisional lock.
 * 3. Bonus-free standard/assisted customer openings enforce NO arbitrary hardcoded account-opening balance cap.
 */
export const DIVISIONAL_MINIMUM_POINTS = 1000000; // 10 Lakh Points Locked Divisional Floor
export const STARTER_ENTREPRENEUR_MINIMUM_POINTS = 200000; // 2 Lakh Points Starter / Entrepreneur Tier

export type PoolCardStatus = 'available_to_assign' | 'assigned' | 'frozen' | 'revoked';

export interface GradePoolCard {
  cardNumber16: string; // Pure 16 digits (no PC prefix)
  displayCard4x4: string; // XXXX-XXXX-XXXX-XXXX
  grade: CardGradeTier;
  bandPrefix: string;
  slotIndex: number;
  divisionLabel: string;
  status: PoolCardStatus;
  assignedUid: string | null;
  assignedByUid: string | null;
  assignedAt: string | null;
  minRequiredPoints: number;
  createdAt: string;
}

const VALID_BAND_PREFIXES = new Map<string, CardGradeTier>(
  Object.values(GRADE_CARD_BANDS).map((b) => [b.bandPrefix, b.grade]),
);

export function computeLuhnCheckDigit(digits15: string): string {
  let sum = 0;
  let shouldDouble = true;
  for (let i = digits15.length - 1; i >= 0; i--) {
    let d = Number(digits15[i]);
    if (shouldDouble) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    shouldDouble = !shouldDouble;
  }
  const check = (10 - (sum % 10)) % 10;
  return String(check);
}

export function verifyLuhn16(digits16: string): boolean {
  if (!/^\d{16}$/.test(digits16)) return false;
  const expected = computeLuhnCheckDigit(digits16.slice(0, 15));
  return digits16[15] === expected;
}

export function normalizeCardDigits16(raw: string): string {
  return String(raw || '').replace(/[\s-]/g, '').trim();
}

export function formatCard4x4(digits16: string): string {
  const clean = normalizeCardDigits16(digits16);
  if (clean.length !== 16) return clean;
  return `${clean.slice(0, 4)}-${clean.slice(4, 8)}-${clean.slice(8, 12)}-${clean.slice(12, 16)}`;
}

export function validateGradeCard16(raw: string): {
  valid: boolean;
  digits16?: string;
  displayCard4x4?: string;
  grade?: CardGradeTier;
  error?: string;
} {
  const rawUpper = String(raw || '').trim().toUpperCase();
  if (rawUpper.startsWith('PC')) {
    return {
      valid: false,
      error: '১৬-ডিজিট গ্রেড কার্ড নম্বরে "PC" প্রিফিক্স গ্রহণযোগ্য নয়। শুধু ৪x৪ ডিজিট কার্ড নম্বর দিন।',
    };
  }
  const digits = normalizeCardDigits16(raw);
  if (!/^\d{16}$/.test(digits)) {
    return {
      valid: false,
      error: 'কার্ড নম্বর অবশ্যই ১৬ ডিজিটের (৪x৪ ফরম্যাট) সংখ্যা হতে হবে।',
    };
  }
  const prefix = digits.slice(0, 4);
  const grade = VALID_BAND_PREFIXES.get(prefix);
  if (!grade) {
    return {
      valid: false,
      error: `অননুমোদিত কার্ড ব্যান্ড (${prefix})। অনুমোদিত ব্যান্ড: 9000–9600।`,
    };
  }
  if (!verifyLuhn16(digits)) {
    return {
      valid: false,
      error: 'কার্ড নম্বরের চেক-ডিজিট (Luhn) সঠিক নয়।',
    };
  }
  return {
    valid: true,
    digits16: digits,
    displayCard4x4: formatCard4x4(digits),
    grade,
  };
}

export function generateDeterministic16DigitCard(grade: CardGradeTier, slotIndex: number): string {
  const band = GRADE_CARD_BANDS[grade].bandPrefix;
  const serialBlock = String(slotIndex).padStart(4, '0');
  const hashDigits = crypto
    .createHash('sha256')
    .update(`PRACHIN-CARD-POOL:${grade}:${slotIndex}`)
    .digest('hex')
    .replace(/[^0-9]/g, '7')
    .slice(0, 7)
    .padEnd(7, '5');
  const base15 = `${band}${serialBlock}${hashDigits}`;
  return `${base15}${computeLuhnCheckDigit(base15)}`;
}

const DIVISION_POOL_LABELS = [
  'Dhaka Division Ownership Slot #01',
  'Chattogram Division Ownership Slot #02',
  'Rajshahi Division Ownership Slot #03',
  'Khulna Division Ownership Slot #04',
  'Barishal Division Ownership Slot #05',
  'Sylhet Division Ownership Slot #06',
  'Rangpur Division Ownership Slot #07',
  'Mymensingh Division Ownership Slot #08',
  'Metro & Central Reserve Slot #09',
  'National Expansion Reserve Slot #10',
];

export async function getGradeCardPool(): Promise<GradePoolCard[]> {
  const raw = await kvGet<GradePoolCard[]>(KV_KEYS.GRADE_CARD_POOL, []);
  return Array.isArray(raw) ? raw : [];
}

export async function seedDivisionalCardPool(actorUid = 'system'): Promise<{
  seededCount: number;
  totalPoolCount: number;
  divisionalCards: GradePoolCard[];
}> {
  const existing = await getGradeCardPool();
  const byNumber = new Map(existing.map((c) => [c.cardNumber16, c]));
  let seededCount = 0;

  for (let i = 1; i <= 10; i++) {
    const cardNumber16 = generateDeterministic16DigitCard('division', i);
    if (!byNumber.has(cardNumber16)) {
      byNumber.set(cardNumber16, {
        cardNumber16,
        displayCard4x4: formatCard4x4(cardNumber16),
        grade: 'division',
        bandPrefix: GRADE_CARD_BANDS.division.bandPrefix,
        slotIndex: i,
        divisionLabel: DIVISION_POOL_LABELS[i - 1],
        status: 'available_to_assign',
        assignedUid: null,
        assignedByUid: null,
        assignedAt: null,
        minRequiredPoints: DIVISIONAL_MINIMUM_POINTS,
        createdAt: new Date().toISOString(),
      });
      seededCount++;
    }
  }

  const nextPool = Array.from(byNumber.values()).sort((a, b) => a.slotIndex - b.slotIndex);
  if (seededCount > 0 || existing.length === 0) {
    await kvSet(KV_KEYS.GRADE_CARD_POOL, nextPool, '16-Digit Grade Card Pool', actorUid);
  }

  return {
    seededCount,
    totalPoolCount: nextPool.length,
    divisionalCards: nextPool.filter((c) => c.grade === 'division'),
  };
}

export async function findGradePoolCard(identifier: string): Promise<GradePoolCard | null> {
  const digits = normalizeCardDigits16(identifier);
  if (!/^\d{16}$/.test(digits)) return null;
  const pool = await getGradeCardPool();
  return pool.find((c) => c.cardNumber16 === digits) || null;
}

export async function findGradePoolCardByUid(uid: string): Promise<GradePoolCard | null> {
  if (!uid) return null;
  const pool = await getGradeCardPool();
  return pool.find((c) => c.assignedUid === uid && c.status === 'assigned') || null;
}

export async function assignDivisionalCardFromPool(params: {
  cardNumber16: string;
  targetUid: string;
  actorUid: string;
}): Promise<{ ok: true; card: GradePoolCard } | { ok: false; status: number; code: string; error: string }> {
  const check = validateGradeCard16(params.cardNumber16);
  if (!check.valid || !check.digits16) {
    return { ok: false, status: 400, code: 'INVALID_CARD_FORMAT', error: check.error || 'অবৈধ কার্ড নম্বর।' };
  }

  const pool = await getGradeCardPool();
  const idx = pool.findIndex((c) => c.cardNumber16 === check.digits16);
  if (idx === -1) {
    return { ok: false, status: 404, code: 'CARD_NOT_IN_POOL', error: 'কার্ড পুল-এ এই ১৬-ডিজিট কার্ডটি পাওয়া যায়নি।' };
  }

  const card = pool[idx];
  if (card.status !== 'available_to_assign' || card.assignedUid !== null) {
    return {
      ok: false,
      status: 409,
      code: 'CARD_ALREADY_ASSIGNED',
      error: 'এই কার্ডটি ইতিমধ্যেই অন্য অ্যাকাউন্টে বাইন্ড করা হয়েছে অথবা উপলব্ধ নয়।',
    };
  }

  const existingUserCard = pool.find((c) => c.assignedUid === params.targetUid && c.status === 'assigned');
  if (existingUserCard) {
    return {
      ok: false,
      status: 409,
      code: 'USER_ALREADY_HAS_GRADE_CARD',
      error: `টার্গেট ইউজারের ইতিমধ্যেই একটি সক্রিয় গ্রেড কার্ড (${existingUserCard.displayCard4x4}) রয়েছে।`,
    };
  }

  const updatedCard: GradePoolCard = {
    ...card,
    status: 'assigned',
    assignedUid: params.targetUid,
    assignedByUid: params.actorUid,
    assignedAt: new Date().toISOString(),
  };

  const nextPool = [...pool];
  nextPool[idx] = updatedCard;
  await kvSet(KV_KEYS.GRADE_CARD_POOL, nextPool, '16-Digit Grade Card Pool', params.actorUid);

  return { ok: true, card: updatedCard };
}

export function normalizeHierarchyTierToGrade(tier: string): CardGradeTier {
  const t = String(tier || '').toLowerCase();
  if (t === 'company_ownership' || t === 'head_office') return 'company_ownership';
  if (t === 'division' || t === 'divisional_depot') return 'division';
  if (t === 'district') return 'district';
  if (t === 'dealer' || t === 'thana') return 'dealer';
  if (t === 'marketing_team' || t === 'union') return 'marketing_team';
  if (t === 'village' || t === 'ward') return 'village';
  return 'customer';
}

export function evaluateGradeTransferPolicy(input: {
  senderTier: string;
  recipientTier: string;
  senderBalanceBefore: number;
  transferAmount: number;
  isCallerRootOwner: boolean;
  rootOverrideRequested: boolean;
  overrideReason: string;
}): {
  allowed: boolean;
  status?: number;
  code?: string;
  error?: string;
  overrideUsed: boolean;
} {
  const senderGrade = normalizeHierarchyTierToGrade(input.senderTier);
  const recipientGrade = normalizeHierarchyTierToGrade(input.recipientTier);
  const senderRemaining = input.senderBalanceBefore - input.transferAmount;

  const isDivisionalSender = senderGrade === 'division';
  const isOwnershipOrDivision = senderGrade === 'company_ownership' || senderGrade === 'division';

  // Rule A: Divisional Ownership Minimum 1,000,000 (10 Lakh) Points Floor
  if (isDivisionalSender && senderRemaining < DIVISIONAL_MINIMUM_POINTS) {
    if (input.isCallerRootOwner && input.rootOverrideRequested) {
      if (input.overrideReason.trim().length < 8) {
        return {
          allowed: false,
          status: 400,
          code: 'OVERRIDE_REASON_REQUIRED',
          error: '১০ লাখ পয়েন্টের নিচে ব্যতিক্রম অনুমোদনের জন্য ROOT_OWNER কারণ (ন্যূনতম ৮ অক্ষর) উল্লেখ বাধ্যতামূলক।',
          overrideUsed: false,
        };
      }
      return { allowed: true, overrideUsed: true };
    }
    return {
      allowed: false,
      status: 403,
      code: 'DIVISIONAL_MIN_BALANCE_LOCKED',
      error: `বিভাগীয় মালিকানা অ্যাকাউন্টে ন্যূনতম ${DIVISIONAL_MINIMUM_POINTS.toLocaleString('en-US')} (১০ লাখ) পয়েন্ট সংরক্ষণ বাধ্যতামূলক। ব্যতিক্রমের জন্য ROOT_OWNER অনুমোদন প্রয়োজন।`,
      overrideUsed: false,
    };
  }

  // Rule B: Grade-Locked Transfer Restriction for Ownership / Divisional Cards
  // Divisional/Ownership accounts can normally transfer within same grade or authorized downward distribution (district/dealer),
  // NOT directly to unverified customer/village tiers unless ROOT_OWNER overrides.
  if (isOwnershipOrDivision) {
    const allowedTargets = new Set<CardGradeTier>([
      'company_ownership',
      'division',
      'district',
      'dealer',
    ]);
    if (!allowedTargets.has(recipientGrade)) {
      if (input.isCallerRootOwner && input.rootOverrideRequested) {
        if (input.overrideReason.trim().length < 8) {
          return {
            allowed: false,
            status: 400,
            code: 'OVERRIDE_REASON_REQUIRED',
            error: 'গ্রেড-লকড ট্রান্সফারে ROOT_OWNER ব্যতিক্রম অনুমোদনের কারণ (ন্যূনতম ৮ অক্ষর) উল্লেখ করুন।',
            overrideUsed: false,
          };
        }
        return { allowed: true, overrideUsed: true };
      }
      return {
        allowed: false,
        status: 403,
        code: 'GRADE_TRANSFER_RESTRICTED',
        error: `গ্রেড-লকড নীতি: ${senderGrade} অ্যাকাউন্ট থেকে সরাসরি ${recipientGrade} গ্রেডে সাধারণ ট্রান্সফার অনুমোদিত নয় (শুধু সম-গ্রেড বা অনুমোদিত জেলা/ডিলার চ্যানেলে অনুমোদিত)।`,
        overrideUsed: false,
      };
    }
  }

  return { allowed: true, overrideUsed: false };
}
