import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '../lib/firebase-admin.ts';

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
}

export const SUPER_ADMIN_EMAIL = 'mdsalamhawlader95@gmail.com';

export function isSuperAdminUser(user?: DecodedIdToken): boolean {
  return Boolean(
    user?.email &&
      user.email_verified &&
      user.email.toLowerCase() === SUPER_ADMIN_EMAIL.toLowerCase(),
  );
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'অনুগ্রহ করে আগে সাইন ইন করুন।' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'অনুগ্রহ করে আগে সাইন ইন করুন।' });
    return;
  }

  try {
    req.user = await adminAuth.verifyIdToken(token);
    next();
  } catch (error) {
    console.error('Error verifying Firebase ID token:', error);
    res.status(401).json({ error: 'সেশন যাচাই করা যায়নি। আবার সাইন ইন করুন।' });
  }
};

export const optionalAuth = async (
  req: AuthRequest,
  _res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice('Bearer '.length).trim();
    if (token) {
      try {
        req.user = await adminAuth.verifyIdToken(token);
      } catch {
        req.user = undefined;
      }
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

