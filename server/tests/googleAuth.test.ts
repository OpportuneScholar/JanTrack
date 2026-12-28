import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { env } from '../src/config/env';
import { User } from '../src/models/User';
import { agent, setupTestDb, teardownTestDb } from './helpers';

const originalClientId = env.googleClientId;
const originalFetch = globalThis.fetch;

beforeAll(async () => {
  await setupTestDb();
}, 120000);

afterAll(async () => {
  await teardownTestDb();
});

afterEach(() => {
  env.googleClientId = originalClientId;
  globalThis.fetch = originalFetch;
  vi.restoreAllMocks();
});

function tokenPayload(overrides: Record<string, unknown> = {}) {
  return {
    aud: 'test-client-id',
    iss: 'https://accounts.google.com',
    exp: String(Math.floor(Date.now() / 1000) + 3600),
    sub: `google-sub-${Date.now()}`,
    email: `google.user.${Date.now()}@example.com`,
    email_verified: 'true',
    name: 'Google User',
    ...overrides,
  };
}

function mockToken(payload: Record<string, unknown>) {
  globalThis.fetch = vi.fn(async () =>
    new Response(JSON.stringify(payload), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    })
  ) as unknown as typeof fetch;
}

async function firstLocalityId(): Promise<string> {
  const res = await agent().get('/api/meta/localities');
  return res.body.localities[0].id;
}

describe('Google sign-in (POST /api/auth/google)', () => {
  it('rejects a missing token', async () => {
    env.googleClientId = 'test-client-id';
    const res = await agent().post('/api/auth/google').send({});
    expect(res.status).toBe(400);
    expect(res.body.error?.code).toBe('MISSING_TOKEN');
  });

  it('returns not configured when GOOGLE_CLIENT_ID is missing', async () => {
    env.googleClientId = '';
    const res = await agent().post('/api/auth/google').send({ idToken: 'fake-token' });
    expect(res.status).toBe(503);
    expect(res.body.error?.code).toBe('GOOGLE_NOT_CONFIGURED');
  });

  it('rejects a token whose audience does not match GOOGLE_CLIENT_ID', async () => {
    env.googleClientId = 'test-client-id';
    mockToken(tokenPayload({ aud: 'other-client-id' }));
    const res = await agent().post('/api/auth/google').send({ idToken: 'token' });
    expect(res.status).toBe(401);
    expect(res.body.error?.code).toBe('INVALID_GOOGLE_TOKEN');
  });

  it('rejects a token with an unverified email', async () => {
    env.googleClientId = 'test-client-id';
    mockToken(tokenPayload({ email_verified: 'false' }));
    const res = await agent().post('/api/auth/google').send({ idToken: 'token' });
    expect(res.status).toBe(401);
    expect(res.body.error?.code).toBe('INVALID_GOOGLE_TOKEN');
  });

  it('rejects when Google token verification fails', async () => {
    env.googleClientId = 'test-client-id';
    globalThis.fetch = vi.fn(async () => new Response('bad token', { status: 400 })) as unknown as typeof fetch;
    const res = await agent().post('/api/auth/google').send({ idToken: 'token' });
    expect(res.status).toBe(401);
    expect(res.body.error?.code).toBe('INVALID_GOOGLE_TOKEN');
  });

  it('rejects a token with an invalid issuer', async () => {
    env.googleClientId = 'test-client-id';
    mockToken(tokenPayload({ iss: 'evil.example.com' }));
    const res = await agent().post('/api/auth/google').send({ idToken: 'token' });
    expect(res.status).toBe(401);
    expect(res.body.error?.code).toBe('INVALID_GOOGLE_TOKEN');
  });

  it('rejects an expired token', async () => {
    env.googleClientId = 'test-client-id';
    mockToken(tokenPayload({ exp: String(Math.floor(Date.now() / 1000) - 10) }));
    const res = await agent().post('/api/auth/google').send({ idToken: 'token' });
    expect(res.status).toBe(401);
    expect(res.body.error?.code).toBe('INVALID_GOOGLE_TOKEN');
  });

  it('starts registration for a new verified Google user without creating an account', async () => {
    env.googleClientId = 'test-client-id';
    const payload = tokenPayload();
    mockToken(payload);

    const a = agent();
    const res = await a.post('/api/auth/google').send({ idToken: 'valid-token' });
    expect(res.status).toBe(200);
    expect(res.body.requiresRegistration).toBe(true);
    expect(typeof res.body.registrationToken).toBe('string');
    expect(res.body.profile.email).toBe(payload.email);
    expect(res.body.profile.name).toBe(payload.name);

    const me = await a.get('/api/auth/me');
    expect(me.status).toBe(401);
    expect(await User.countDocuments({ email: payload.email })).toBe(0);
  });

  it('creates a citizen account after locality selection and consent', async () => {
    env.googleClientId = 'test-client-id';
    const payload = tokenPayload();
    mockToken(payload);
    const a = agent();
    const start = await a.post('/api/auth/google').send({ idToken: 'valid-token' });
    expect(start.status).toBe(200);

    const localityId = await firstLocalityId();
    const register = await a.post('/api/auth/google/register').send({
      registrationToken: start.body.registrationToken,
      localityId,
      phone: '9876543210',
      acceptTerms: true,
    });
    expect(register.status).toBe(201);
    expect(register.body.user.email).toBe(payload.email);
    expect(register.body.user.role).toBe('citizen');
    expect(register.body.user.isDemo).toBe(false);
    expect(register.body.user.address.localityId).toBe(localityId);
    expect(register.body.user.googleId).toBeUndefined();

    const me = await a.get('/api/auth/me');
    expect(me.status).toBe(200);
    const dbUser = await User.findOne({ email: payload.email }).lean();
    expect(dbUser?.googleId).toBe(payload.sub);
    expect(dbUser?.role).toBe('citizen');
  });

  it('requires consent before completing Google registration', async () => {
    env.googleClientId = 'test-client-id';
    const payload = tokenPayload();
    mockToken(payload);
    const a = agent();
    const start = await a.post('/api/auth/google').send({ idToken: 'valid-token' });
    const localityId = await firstLocalityId();
    const register = await a.post('/api/auth/google/register').send({
      registrationToken: start.body.registrationToken,
      localityId,
    });
    expect(register.status).toBe(400);
    expect(register.body.error?.details?.acceptTerms).toBeTruthy();
  });

  it('rejects an invalid locality during Google registration', async () => {
    env.googleClientId = 'test-client-id';
    const payload = tokenPayload();
    mockToken(payload);
    const a = agent();
    const start = await a.post('/api/auth/google').send({ idToken: 'valid-token' });
    const register = await a.post('/api/auth/google/register').send({
      registrationToken: start.body.registrationToken,
      localityId: '000000000000000000000000',
      acceptTerms: true,
    });
    expect(register.status).toBe(400);
    expect(register.body.error?.code).toBe('INVALID_LOCALITY');
  });

  it('does not link Google to an existing password account automatically', async () => {
    env.googleClientId = 'test-client-id';
    const email = `google.existing.${Date.now()}@example.com`;
    await User.create({
      name: 'Existing Officer',
      email,
      passwordHash: 'not-used',
      role: 'officer',
      isActive: true,
      isDemo: false,
    });
    const payload = tokenPayload({ email, name: 'Google Name', sub: '999' });
    mockToken(payload);

    const res = await agent().post('/api/auth/google').send({ idToken: 'valid-token' });
    expect(res.status).toBe(409);
    expect(res.body.error?.code).toBe('ACCOUNT_EXISTS_PASSWORD');
    expect(await User.countDocuments({ email })).toBe(1);
  });

  it('reuses an existing Google-linked account and preserves its role', async () => {
    env.googleClientId = 'test-client-id';
    const email = `google.linked.${Date.now()}@example.com`;
    const sub = `linked-sub-${Date.now()}`;
    const localityId = await firstLocalityId();
    await User.create({
      name: 'Linked Officer',
      email,
      passwordHash: 'not-used',
      role: 'officer',
      googleId: sub,
      isActive: true,
      isDemo: false,
      address: { localityId, area: 'Indiranagar' },
    });
    mockToken(tokenPayload({ email, name: 'Google Name', sub }));

    const res = await agent().post('/api/auth/google').send({ idToken: 'valid-token' });
    expect(res.status).toBe(200);
    expect(res.body.user.role).toBe('officer');
    expect(await User.countDocuments({ email })).toBe(1);
  });

  it('requires profile completion for an existing linked citizen without a locality', async () => {
    env.googleClientId = 'test-client-id';
    const email = `google.complete.${Date.now()}@example.com`;
    const sub = `complete-sub-${Date.now()}`;
    await User.create({
      name: 'Linked Citizen',
      email,
      passwordHash: 'not-used',
      role: 'citizen',
      googleId: sub,
      isActive: true,
      isDemo: false,
      address: {},
    });
    mockToken(tokenPayload({ email, name: 'Google Name', sub }));

    const a = agent();
    const start = await a.post('/api/auth/google').send({ idToken: 'valid-token' });
    expect(start.status).toBe(200);
    expect(start.body.requiresProfileCompletion).toBe(true);
    expect(typeof start.body.registrationToken).toBe('string');

    const localityId = await firstLocalityId();
    const complete = await a.post('/api/auth/google/register').send({
      registrationToken: start.body.registrationToken,
      localityId,
      acceptTerms: true,
    });
    expect(complete.status).toBe(200);
    expect(complete.body.user.role).toBe('citizen');
    expect(complete.body.user.address.localityId).toBe(localityId);

    const dbUser = await User.findOne({ email }).lean();
    expect(dbUser?.role).toBe('citizen');
    expect(String(dbUser?.address?.localityId)).toBe(localityId);
  });

  it('rejects an expired Google registration session', async () => {
    env.googleClientId = 'test-client-id';
    const localityId = await firstLocalityId();
    const res = await agent().post('/api/auth/google/register').send({
      registrationToken: 'not-a-valid-token',
      localityId,
      acceptTerms: true,
    });
    expect(res.status).toBe(401);
    expect(res.body.error?.code).toBe('GOOGLE_SESSION_EXPIRED');
  });
});