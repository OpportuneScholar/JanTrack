import { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { runWithDemoScope } from '../db/demoScope';
import { getIntegratedDemoRuntime } from '../db/integratedDemo';

const AUTH_COOKIE = 'jt_token';

function tokenFromRequest(req: Request): string {
  const header = req.headers.authorization;
  const bearer = header && header.startsWith('Bearer ') ? header.slice(7) : '';
  const cookies = (req as any).cookies || {};
  return cookies[AUTH_COOKIE] || bearer || '';
}

/**
 * Runs authenticated requests that carry a demo-scoped session token inside
 * the isolated demo database scope. Real sessions never enter this scope, and
 * demo sessions never touch the production database.
 */
export function demoRequestScope(req: Request, res: Response, next: NextFunction): void {
  // Google sign-in always authenticates against the real production database.
  // Login scope is decided by the email address in demoLoginScope.
  if (req.path === '/auth/google' || req.path === '/auth/login') {
    next();
    return;
  }
  const token = tokenFromRequest(req);
  if (!token) {
    next();
    return;
  }
  let payload: { scope?: string; sub?: string };
  try {
    payload = jwt.verify(token, env.jwtSecret) as { scope?: string; sub?: string };
  } catch {
    next();
    return;
  }
  if (payload.scope !== 'demo') {
    next();
    return;
  }
  const runtime = getIntegratedDemoRuntime();
  if (!runtime) {
    res.status(401).json({
      error: { message: 'Demo access is not available in this environment. Please log in with a real account.', code: 'DEMO_UNAVAILABLE' },
    });
    return;
  }
  runWithDemoScope(runtime.scope, () => next());
}

/**
 * For POST /api/auth/login, demo account emails authenticate only against the
 * isolated demo database. Normal emails run in the production scope as usual.
 */
export function demoLoginScope(req: Request, res: Response, next: NextFunction): void {
  const runtime = getIntegratedDemoRuntime();
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  if (runtime && email.endsWith('@jantrack.demo')) {
    runWithDemoScope(runtime.scope, () => next());
    return;
  }
  next();
}
