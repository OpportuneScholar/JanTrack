import { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { User } from '../models/User';
import { ApiError } from '../utils/errors';
import { assertDemoSessionAllowed } from './demoGuard';
import { isDemoScopeActive } from '../db/demoScope';
import type { Role } from '../utils/constants';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: Role;
  department?: string | null;
  /** Locality the citizen selected at registration or in Settings. */
  area: string;
  localityId?: string | null;
  residenceStatus?: string;
  mustChangePassword?: boolean;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export const AUTH_COOKIE = 'jt_token';
const COOKIE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

/** Routes a user with mustChangePassword=true may still call. */
const PASSWORD_CHANGE_ALLOWED_PATHS = ['/api/auth/change-password', '/api/auth/logout', '/api/auth/me'];

export function signToken(user: { _id: unknown; role: Role; tokenVersion?: number }): string {
  const payload: Record<string, unknown> = {
    sub: String(user._id),
    role: user.role,
    ver: Number(user.tokenVersion || 0),
  };
  // Demo sessions are tagged so every later request is routed to the isolated
  // demo database instead of the production database.
  if (isDemoScopeActive()) payload.scope = 'demo';
  return jwt.sign(payload, env.jwtSecret, {
    expiresIn: env.jwtExpiresIn as jwt.SignOptions['expiresIn'],
  });
}

function cookieOptions() {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: env.cookieSecure,
    path: '/',
  };
}

export function setAuthCookie(res: Response, token: string): void {
  res.cookie(AUTH_COOKIE, token, { ...cookieOptions(), maxAge: COOKIE_MAX_AGE_MS });
}

export function clearAuthCookie(res: Response): void {
  res.clearCookie(AUTH_COOKIE, cookieOptions());
}

export async function requireAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const header = req.headers.authorization;
    const bearer = header && header.startsWith('Bearer ') ? header.slice(7) : null;
    const token = (req.cookies && req.cookies[AUTH_COOKIE]) || bearer;
    if (!token) {
      next(new ApiError(401, 'Authentication required. Please log in.'));
      return;
    }
    let payload: { sub?: string; ver?: number };
    try {
      payload = jwt.verify(token, env.jwtSecret) as { sub?: string };
    } catch {
      next(new ApiError(401, 'Your session is invalid or has expired. Please log in again.'));
      return;
    }
    const user = await User.findById(payload.sub);
    if (!user || !user.isActive) {
      next(new ApiError(401, 'This account is not available. Please contact an administrator.'));
      return;
    }
    if (Number(payload.ver ?? 0) !== Number(user.tokenVersion || 0)) {
      next(new ApiError(401, 'Your session has been revoked. Please log in again.', 'SESSION_REVOKED'));
      return;
    }
    // Demo accounts must not keep access in production.
    assertDemoSessionAllowed(user);
    req.user = {
      id: String(user._id),
      name: user.name,
      email: user.email,
      role: user.role,
      department: user.department ? String(user.department) : null,
      area: user.address?.area || '',
      localityId: user.address?.localityId ? String(user.address.localityId) : null,
      residenceStatus: user.residenceStatus || 'unverified',
      mustChangePassword: Boolean(user.mustChangePassword),
    };
    // Server-side enforcement: the bootstrap admin must change the temporary
    // password before any normal application route is available.
    if (user.mustChangePassword) {
      const path = String(req.originalUrl || '').split('?')[0].replace(/\/+$/, '') || '/';
      if (!PASSWORD_CHANGE_ALLOWED_PATHS.includes(path)) {
        next(
          new ApiError(
            403,
            'You must change your temporary password before using JanTrack.',
            'PASSWORD_CHANGE_REQUIRED'
          )
        );
        return;
      }
    }
    next();
  } catch (err) {
    next(err);
  }
}

export function requireRole(...roles: Role[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new ApiError(401, 'Authentication required. Please log in.'));
      return;
    }
    if (!roles.includes(req.user.role)) {
      next(new ApiError(403, 'You do not have permission to perform this action.'));
      return;
    }
    next();
  };
}
