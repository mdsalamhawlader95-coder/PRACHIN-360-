import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '../lib/firebase-admin.ts';
import {
  evaluateTenantAdminAccess,
  getAdminMemberships,
  isVerifiedRootOwnerToken,
  type AdminScopeContext,
} from '../lib/adminRbac.ts';
import { verifyGateSessionToken } from '../lib/gateToken.ts';
import { verifySuperAdminMfaToken } from '../lib/superAdminMfa.ts';

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
  adminScope?: AdminScopeContext;
}

export const SUPER_ADMIN_EMAIL = 'mdsalamhawlader95@gmail.com';

export function isSuperAdminUser(user?: DecodedIdToken): boolean {
  return Boolean(
    user?.email &&
      user.email_verified &&
      user.email.toLowerCase() === SUPER_ADMIN_EMAIL.toLowerCase(),
  );
}

export function isRootOwnerUser(user?: DecodedIdToken): boolean {
  return isVerifiedRootOwnerToken(user);
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const gateHeader = String(req.headers['x-gate-token'] || '').trim();
  const authHeader = req.headers.authorization || '';
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice('Bearer '.length).trim() : '';

  if (bearer && !bearer.startsWith('pgs1.')) {
    try {
      req.user = await adminAuth.verifyIdToken(bearer);
      next();
      return;
    } catch (error) {
      console.error('Error verifying Firebase ID token:', error);
      res.status(401).json({ error: 'সেশন যাচাই করা যায়নি। আবার সাইন ইন করুন।' });
      return;
    }
  }

  const candidateGate = gateHeader || (bearer.startsWith('pgs1.') ? bearer : '');
  if (candidateGate) {
    const deviceId = String(req.headers['x-device-id'] || '').trim();
    const decodedGate = await verifyGateSessionToken(candidateGate, deviceId);
    if (decodedGate) {
      // Strictly non-admin customer token (email_verified: false prevents Super Admin / Root elevation)
      req.user = {
        uid: decodedGate.uid,
        email: decodedGate.email,
        email_verified: false,
        aud: 'prachin-gate',
        auth_time: Math.floor((decodedGate.iat || Date.now()) / 1000),
        exp: Math.floor(decodedGate.exp / 1000),
        iat: Math.floor((decodedGate.iat || Date.now()) / 1000),
        iss: 'prachin-gate',
        sub: decodedGate.uid,
        firebase: { identities: {}, sign_in_provider: 'custom' },
      } as DecodedIdToken;
      next();
      return;
    }
  }

  res.status(401).json({ error: 'অনুগ্রহ করে আগে সাইন ইন করুন।' });
};

export const optionalAuth = async (
  req: AuthRequest,
  _res: Response,
  next: NextFunction,
): Promise<void> => {
  const gateHeader = String(req.headers['x-gate-token'] || '').trim();
  const authHeader = req.headers.authorization || '';
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice('Bearer '.length).trim() : '';

  if (bearer && !bearer.startsWith('pgs1.')) {
    try {
      req.user = await adminAuth.verifyIdToken(bearer);
      next();
      return;
    } catch {
      req.user = undefined;
    }
  }

  const candidateGate = gateHeader || (bearer.startsWith('pgs1.') ? bearer : '');
  if (candidateGate) {
    const deviceId = String(req.headers['x-device-id'] || '').trim();
    const decodedGate = await verifyGateSessionToken(candidateGate, deviceId);
    if (decodedGate) {
      req.user = {
        uid: decodedGate.uid,
        email: decodedGate.email,
        email_verified: false,
        aud: 'prachin-gate',
        auth_time: Math.floor((decodedGate.iat || Date.now()) / 1000),
        exp: Math.floor(decodedGate.exp / 1000),
        iat: Math.floor((decodedGate.iat || Date.now()) / 1000),
        iss: 'prachin-gate',
        sub: decodedGate.uid,
        firebase: { identities: {}, sign_in_provider: 'custom' },
      } as DecodedIdToken;
    }
  }
  next();
};

export const requireSuperAdmin = (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): void => {
  if (!req.user) {
    res.status(401).json({ error: 'অনুগ্রহ করে আগে Super Admin অ্যাকাউন্টে সাইন ইন করুন।' });
    return;
  }
  if (!isSuperAdminUser(req.user)) {
    res.status(403).json({ error: 'এই অংশে কেবল অনুমোদিত Super Admin (আমার বাজার কন্ট্রোল) প্রবেশ করতে পারবেন।' });
    return;
  }
  next();
};

export const requireSuperAdminMfa = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ error: 'অনুগ্রহ করে আগে Super Admin অ্যাকাউন্টে সাইন ইন করুন।', code: 'AUTH_REQUIRED' });
    return;
  }
  if (!isSuperAdminUser(req.user)) {
    res.status(403).json({ error: 'এই অংশে কেবল অনুমোদিত Super Admin প্রবেশ করতে পারবেন।', code: 'SUPER_ADMIN_DENIED' });
    return;
  }
  const mfaHeader = String(req.headers['x-super-admin-mfa'] || '').trim();
  const verified = await verifySuperAdminMfaToken(mfaHeader, {
    uid: req.user.uid,
    email: req.user.email,
  });
  if (!verified) {
    res.status(403).json({
      code: 'MFA_REQUIRED',
      error: 'সুপার অ্যাডমিন ২য় ধাপ (MFA পাসকোড / TOTP) যাচাই সম্পন্ন করা বাধ্যতামূলক।',
    });
    return;
  }
  next();
};

export const requireRootOwner = (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): void => {
  if (!req.user) {
    res.status(401).json({ error: 'অনুগ্রহ করে আগে Root Owner অ্যাকাউন্টে সাইন ইন করুন।', code: 'AUTH_REQUIRED' });
    return;
  }
  if (!isRootOwnerUser(req.user)) {
    res.status(403).json({
      error: 'এই কাজটি কেবল সুরক্ষিত Root Owner অ্যাকাউন্টই করতে পারবেন।',
      code: 'ROOT_PROTECTED',
    });
    return;
  }
  req.adminScope = {
    tier: 'ROOT_OWNER',
    tenantId: 1,
    permissions: ['*'],
    isRootOwner: true,
    membershipId: 'adm_root_owner',
  };
  next();
};

export function requireTenantAdmin(requiredPermission?: string) {
  return async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.user) {
        res.status(401).json({ error: 'অনুগ্রহ করে আগে সাইন ইন করুন।', code: 'AUTH_REQUIRED' });
        return;
      }

      // Inspect client-supplied tenant hint solely to REJECT cross-tenant spoofing (never to grant access)
      const rawHint = req.headers['x-tenant-id'] ?? req.query?.tenantId ?? req.body?.tenantId;
      let requestedTenantId: number | null = null;
      if (rawHint !== undefined && rawHint !== null && String(rawHint).trim() !== '') {
        const parsed = Number(rawHint);
        if (!Number.isInteger(parsed) || parsed <= 0) {
          res.status(400).json({ error: 'সঠিক tenantId নয়।', code: 'INVALID_TENANT_ID' });
          return;
        }
        requestedTenantId = parsed;
      }

      const memberships = await getAdminMemberships();
      const decision = evaluateTenantAdminAccess({
        isAuthenticated: true,
        userUid: req.user.uid,
        userEmail: req.user.email,
        emailVerified: Boolean(req.user.email_verified),
        tokenIssuedAtSec: typeof req.user.iat === 'number' ? req.user.iat : 0,
        requestedTenantId,
        requiredPermission,
        memberships,
      });

      if (decision.ok === false) {
        res.status(decision.status).json({ error: decision.error, code: decision.code });
        return;
      }

      req.adminScope = decision.scope;
      next();
    } catch (err) {
      console.error('requireTenantAdmin error:', err);
      res.status(500).json({ error: 'অ্যাডমিন অনুমতি যাচাই করা যায়নি।' });
    }
  };
}
