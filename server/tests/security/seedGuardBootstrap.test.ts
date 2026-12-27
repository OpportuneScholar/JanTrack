import bcrypt from 'bcryptjs';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { env } from '../../src/config/env';
import { ensureBootstrapAdmin } from '../../src/db/bootstrap';
import { seedDatabase } from '../../src/db/seed';
import { User, publicUser } from '../../src/models/User';
import { setupTestDb, teardownTestDb } from '../helpers';

const original = {
  isProd: env.isProd,
  demoMode: env.demoMode,
  allowDemoSeed: env.allowDemoSeed,
  demoIsolatedDb: env.demoIsolatedDb,
  mongodbUri: env.mongodbUri,
  bootstrapAdminEmail: env.bootstrapAdminEmail,
  bootstrapAdminPassword: env.bootstrapAdminPassword,
  bootstrapAdminName: env.bootstrapAdminName,
};

beforeAll(async () => {
  await setupTestDb();
}, 120000);

afterAll(async () => {
  await teardownTestDb();
});

afterEach(() => {
  env.isProd = original.isProd;
  env.demoMode = original.demoMode;
  env.allowDemoSeed = original.allowDemoSeed;
  env.demoIsolatedDb = original.demoIsolatedDb;
  env.mongodbUri = original.mongodbUri;
  env.bootstrapAdminEmail = original.bootstrapAdminEmail;
  env.bootstrapAdminPassword = original.bootstrapAdminPassword;
  env.bootstrapAdminName = original.bootstrapAdminName;
});

describe('Production demo seed protection', () => {
  it('refuses demo seeding in production when DEMO_MODE is off', async () => {
    env.isProd = true;
    env.demoMode = false;
    env.allowDemoSeed = true;
    const before = await User.estimatedDocumentCount();
    await expect(seedDatabase({ force: true })).rejects.toThrow(/disabled in production/i);
    expect(await User.estimatedDocumentCount()).toBe(before);
  });

  it('refuses demo seeding in production when ALLOW_DEMO_SEED is off', async () => {
    env.isProd = true;
    env.demoMode = true;
    env.allowDemoSeed = false;
    const before = await User.estimatedDocumentCount();
    await expect(seedDatabase({ force: true })).rejects.toThrow(/disabled in production/i);
    expect(await User.estimatedDocumentCount()).toBe(before);
  });

  it('refuses demo seeding in production when DEMO_ISOLATED_DB is off', async () => {
    env.isProd = true;
    env.demoMode = true;
    env.allowDemoSeed = true;
    env.demoIsolatedDb = false;
    const before = await User.estimatedDocumentCount();
    await expect(seedDatabase({ force: true })).rejects.toThrow(/disabled in production/i);
    expect(await User.estimatedDocumentCount()).toBe(before);
  });

  it('refuses demo seeding in production when the database name is not a demo database', async () => {
    env.isProd = true;
    env.demoMode = true;
    env.allowDemoSeed = true;
    env.demoIsolatedDb = true;
    env.mongodbUri = 'mongodb://127.0.0.1:27017/jantrack?retryWrites=true';
    const before = await User.estimatedDocumentCount();
    await expect(seedDatabase({ force: true })).rejects.toThrow(/disabled in production/i);
    expect(await User.estimatedDocumentCount()).toBe(before);
  });

  it('allows demo seeding only when all production demo flags are enabled on an isolated demo database', async () => {
    env.isProd = true;
    env.demoMode = true;
    env.allowDemoSeed = true;
    env.demoIsolatedDb = true;
    env.mongodbUri = 'mongodb://127.0.0.1:27017/jantrack-demo?retryWrites=true';
    const result = await seedDatabase({ force: true });
    expect(result.seeded).toBe(true);
    expect(await User.exists({ role: 'admin', isDemo: true })).toBeTruthy();
  });
});

describe('Secure production admin bootstrap', () => {
  it('refuses to start without bootstrap variables when no admin exists', async () => {
    await User.deleteMany({ role: 'admin' });
    env.isProd = true;
    env.demoMode = false;
    env.demoIsolatedDb = false;
    env.bootstrapAdminEmail = '';
    env.bootstrapAdminPassword = '';
    await expect(ensureBootstrapAdmin()).rejects.toThrow(/BOOTSTRAP_ADMIN_EMAIL/);
    expect(await User.exists({ role: 'admin' })).toBeFalsy();
  });

  it('rejects a bootstrap password shorter than 12 characters', async () => {
    await User.deleteMany({ role: 'admin' });
    env.isProd = true;
    env.demoMode = false;
    env.bootstrapAdminEmail = 'bootstrap.admin@test.local';
    env.bootstrapAdminPassword = 'short-pass';
    await expect(ensureBootstrapAdmin()).rejects.toThrow(/at least 12 characters/i);
    expect(await User.exists({ role: 'admin' })).toBeFalsy();
  });

  it('creates one non-demo admin with mustChangePassword and hashes the password', async () => {
    await User.deleteMany({ role: 'admin' });
    env.isProd = true;
    env.demoMode = false;
    env.bootstrapAdminEmail = 'Bootstrap.Admin@Test.Local';
    env.bootstrapAdminPassword = 'Very-Strong-Bootstrap-Pass-123';
    env.bootstrapAdminName = 'Bootstrap Admin';

    const first = await ensureBootstrapAdmin();
    expect(first.created).toBe(true);
    expect(first.email).toBe('bootstrap.admin@test.local');

    const admins = await User.find({ role: 'admin' }).select('+passwordHash');
    expect(admins).toHaveLength(1);
    const admin = admins[0];
    expect(admin.email).toBe('bootstrap.admin@test.local');
    expect(admin.isDemo).toBe(false);
    expect(admin.isActive).toBe(true);
    expect(admin.mustChangePassword).toBe(true);
    expect(admin.passwordHash).not.toBe('Very-Strong-Bootstrap-Pass-123');
    expect(await bcrypt.compare('Very-Strong-Bootstrap-Pass-123', admin.passwordHash)).toBe(true);
    expect(publicUser(admin).mustChangePassword).toBe(true);

    // A second call does not create another administrator.
    const second = await ensureBootstrapAdmin();
    expect(second.created).toBe(false);
    expect(await User.countDocuments({ role: 'admin' })).toBe(1);
  });
});
