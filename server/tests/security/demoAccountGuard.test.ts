import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { env } from '../../src/config/env';
import {
  ADMIN,
  MAIN_CITIZEN,
  OFFICER,
  agent,
  loginAs,
  setupTestDb,
  teardownTestDb,
} from '../helpers';

const original = { isProd: env.isProd, demoMode: env.demoMode };

beforeAll(async () => {
  await setupTestDb();
}, 120000);

afterAll(async () => {
  await teardownTestDb();
});

afterEach(() => {
  env.isProd = original.isProd;
  env.demoMode = original.demoMode;
});

describe('Production demo account protection', () => {
  it('allows demo login in production', async () => {
    env.isProd = true;
    env.demoMode = false;
    for (const account of [ADMIN, MAIN_CITIZEN, OFFICER]) {
      const res = await agent().post('/api/auth/login').send({ email: account.email, password: account.password });
      expect(res.status).toBe(200);
    }
  });

  it('keeps existing demo sessions valid in production', async () => {
    env.isProd = false;
    env.demoMode = false;
    const admin = await loginAs(ADMIN.email, ADMIN.password);
    expect((await admin.get('/api/admin/dashboard')).status).toBe(200);

    env.isProd = true;
    env.demoMode = false;

    expect((await admin.get('/api/auth/me')).status).toBe(200);
    expect((await admin.get('/api/admin/dashboard')).status).toBe(200);
    expect((await admin.get('/api/admin/users')).status).toBe(200);
  });

  it('still allows non-demo accounts in production', async () => {
    env.isProd = false;
    env.demoMode = false;
    const email = `real.citizen.${Date.now()}@test.local`;
    const reg = await agent()
      .post('/api/auth/register')
      .send({ name: 'Real Citizen', email, password: 'Citizen@1234', area: 'Indiranagar' });
    expect(reg.status).toBe(201);

    env.isProd = true;
    env.demoMode = false;
    const login = await agent().post('/api/auth/login').send({ email, password: 'Citizen@1234' });
    expect(login.status).toBe(200);
    expect(login.body.user.isDemo).toBe(false);
  });

  // Demo accounts are available in production (enabled per request).
  it('allows demo accounts in production', async () => {
    env.isProd = true;
    env.demoMode = true;
    const res = await agent().post('/api/auth/login').send({ email: OFFICER.email, password: OFFICER.password });
    expect(res.status).toBe(200);
    const demoAdmin = await agent().post('/api/auth/login').send({ email: ADMIN.email, password: ADMIN.password });
    expect(demoAdmin.status).toBe(200);
  });

  it('allows demo accounts outside production even when DEMO_MODE is off', async () => {
    env.isProd = false;
    env.demoMode = false;
    const res = await agent().post('/api/auth/login').send({ email: MAIN_CITIZEN.email, password: MAIN_CITIZEN.password });
    expect(res.status).toBe(200);
  });

  it('reports demo availability through status-options for the login page', async () => {
    env.isProd = true;
    env.demoMode = true;
    const shown = await agent().get('/api/meta/status-options');
    expect(shown.status).toBe(200);
    expect(shown.body.demoAccountsEnabled).toBe(true);

    env.isProd = false;
    const alsoShown = await agent().get('/api/meta/status-options');
    expect(alsoShown.status).toBe(200);
    expect(alsoShown.body.demoAccountsEnabled).toBe(true);
  });
});
