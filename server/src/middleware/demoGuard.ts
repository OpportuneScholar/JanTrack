import { env } from '../config/env';
import { isDemoScopeActive } from '../db/demoScope';
import { ApiError } from '../utils/errors';

const DEMO_DB_PATTERN = /^mongodb(?:\+srv)?:\/\/[^/]+\/([^?]+)/i;

/**
 * Returns the database name from a MongoDB connection string.
 * Handles mongodb:// and mongodb+srv:// URIs.
 */
export function databaseNameFromUri(uri: string = env.mongodbUri): string {
  const match = String(uri || '').match(DEMO_DB_PATTERN);
  if (!match) return '';
  try {
    return decodeURIComponent(match[1]).replace(/\/+$/, '').trim();
  } catch {
    return match[1].replace(/\/+$/, '').trim();
  }
}

/**
 * True only when the configured MongoDB database is clearly named as a demo
 * database (its name contains "demo", for example "jantrack-demo").
 * This is a technical guard so demo mode cannot be enabled by accident on the
 * real production database.
 */
export function isIsolatedDemoDatabase(uri: string = env.mongodbUri): boolean {
  return /demo/i.test(databaseNameFromUri(uri));
}

/**
 * Demo access in production requires all three explicit flags AND a separate
 * database whose name contains "demo". Outside production demo accounts and
 * seeding are allowed as before.
 */
export function demoIsolationConfigured(): boolean {
  // Requests running inside the dedicated demo database scope are isolated.
  if (isDemoScopeActive()) return true;
  if (!env.isProd) return true;
  return Boolean(env.demoMode && env.allowDemoSeed && env.demoIsolatedDb && isIsolatedDemoDatabase());
}

/**
 * Demo accounts are allowed in local development and tests. In production they
 * are allowed only with the full isolated demo configuration above. Setting
 * DEMO_MODE alone never exposes demo accounts on a production database.
 */
export function demoAccountsAllowed(): boolean {
  return !env.isProd || isDemoScopeActive() || demoIsolationConfigured();
}

export function isDemoAccountBlocked(user: { isDemo?: boolean | null }): boolean {
  return Boolean(user.isDemo) && !demoAccountsAllowed();
}

export function assertDemoSessionAllowed(user: { isDemo?: boolean | null }): void {
  if (isDemoAccountBlocked(user)) {
    throw new ApiError(401, 'This account is not available. Please contact an administrator.', 'DEMO_DISABLED');
  }
}
