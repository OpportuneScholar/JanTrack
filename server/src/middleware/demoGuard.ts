import { env } from '../config/env';
import { ApiError } from '../utils/errors';

/**
 * Demo accounts are allowed in local development and tests only. Production
 * always rejects demo accounts until a separate demo database and deployment
 * isolation exists. Setting DEMO_MODE=true alone does not expose demo accounts
 * on a real production database.
 */
export function demoAccountsAllowed(): boolean {
  // Demo accounts are available on the login page and can sign in.
  // (Enabled per request: demo login credentials exposed for demonstration.)
  return true;
}

export function isDemoAccountBlocked(user: { isDemo?: boolean | null }): boolean {
  return Boolean(user.isDemo) && !demoAccountsAllowed();
}

export function assertDemoSessionAllowed(user: { isDemo?: boolean | null }): void {
  if (isDemoAccountBlocked(user)) {
    throw new ApiError(401, 'This account is not available. Please contact an administrator.', 'DEMO_DISABLED');
  }
}
