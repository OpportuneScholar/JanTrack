import bcrypt from 'bcryptjs';
import { env } from '../config/env';
import { AuditLog } from '../models/AuditLog';
import { User } from '../models/User';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_BOOTSTRAP_PASSWORD_LENGTH = 12;

/**
 * Creates the first administrator in production from environment variables.
 * Demo seeding never runs in production, so this is the only way to obtain
 * the first admin account without inserting one by hand.
 */
export async function ensureBootstrapAdmin(): Promise<{ created: boolean; email?: string }> {
  const existingAdmin = await User.exists({ role: 'admin', isDemo: { $ne: true } });
  if (existingAdmin) return { created: false };
  if (!env.isProd) return { created: false };

  const email = (env.bootstrapAdminEmail || '').trim().toLowerCase();
  const password = env.bootstrapAdminPassword || '';
  if (!email || !password) {
    throw new Error(
      'No administrator account exists. Set BOOTSTRAP_ADMIN_EMAIL and BOOTSTRAP_ADMIN_PASSWORD in production, then restart the server.'
    );
  }
  if (!EMAIL_PATTERN.test(email)) {
    throw new Error('BOOTSTRAP_ADMIN_EMAIL must be a valid email address.');
  }
  if (password.length < MIN_BOOTSTRAP_PASSWORD_LENGTH) {
    throw new Error(`BOOTSTRAP_ADMIN_PASSWORD must be at least ${MIN_BOOTSTRAP_PASSWORD_LENGTH} characters long.`);
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const admin = await User.create({
    name: (env.bootstrapAdminName || 'JanTrack Administrator').trim() || 'JanTrack Administrator',
    email,
    passwordHash,
    role: 'admin',
    designation: 'Platform Administrator',
    isActive: true,
    isDemo: false,
    mustChangePassword: true,
  });

  await AuditLog.create({
    actor: admin._id,
    actorRole: 'admin',
    action: 'auth.bootstrap_admin_created',
    entityType: 'User',
    entityId: String(admin._id),
  }).catch(() => undefined);

  return { created: true, email };
}
