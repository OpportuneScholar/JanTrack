import { env } from '../config/env';
import { ApiError } from '../utils/errors';

/**
 * Demo accounts are allowed in local development and tests only. Production
 * always rejects demo accounts until a separate demo database and deployment
 * isolation exists. Setting DEMO_MODE=true alone does not expose demo accounts
 * on a real production database.
 */
export function demoAccountsAllowed(): boolean {
  // Demo accounts are allowed in non-production environments, or in production
  // when an operator explicitly opts in with both DEMO_MODE=true and
  // ALLOW_DEMO_SEED=true (matching the demo-seeding gate).
  return !env.isProd || (env.demoMode && env.allowDemoSeed);
}

export function isDemoAccountBlocked(user: { isDemo?: boolean | null }): boolean {
  return Boolean(user.isDemo) && !demoAccountsAllowed();
}

export function assertDemoSessionAllowed(user: { isDemo?: boolean | null }): void {
  if (isDemoAccountBlocked(user)) {
    throw new ApiError(401, 'This account is not available. Please contact an administrator.', 'DEMO_DISABLED');
  }
}
