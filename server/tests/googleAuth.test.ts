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
    globalThis.fetch = vi.fn(async () =>
      new Response(JSON.stringify({ aud: 'other-client-id', email_verified: 'true', email: 'x@example.com' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    ) as unknown as typeof fetch;
    const res = await agent().post('/api/auth/google').send({ idToken: 'token' });
    expect(res.status).toBe(401);
    expect(res.body.error?.code).toBe('INVALID_GOOGLE_TOKEN');
  });

  it('rejects a token with an unverified email', async () => {
    env.googleClientId = 'test-client-id';
    globalThis.fetch = vi.fn(async () =>
      new Response(JSON.stringify({ aud: 'test-client-id', email_verified: 'false', email: 'x@example.com' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    ) as unknown as typeof fetch;
    const res = await agent().post('/api/auth/google').send({ idToken: 'token' });
    expect(res.status).toBe(401);
  });

  it('rejects when Google token verification fails', async () => {
    env.googleClientId = 'test-client-id';
    globalThis.fetch = vi.fn(async () => new Response('bad token', { status: 400 })) as unknown as typeof fetch;
    const res = await agent().post('/api/auth/google').send({ idToken: 'token' });
    expect(res.status).toBe(401);
    expect(res.body.error?.code).toBe('INVALID_GOOGLE_TOKEN');
  });

  it('creates a citizen account for a new verified Google user and sets a session cookie', async () => {
    env.googleClientId = 'test-client-id';
    const email = `google.user.${Date.now()}@example.com`;
    globalThis.fetch = vi.fn(async () =>
      new Response(
        JSON.stringify({ aud: 'test-client-id', email_verified: 'true', email, name: 'Google User', sub: '12345' }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    ) as unknown as typeof fetch;

    const a = agent();
    const res = await a.post('/api/auth/google').send({ idToken: 'valid-token' });
    expect(res.status).toBe(200);
    expect(res.body.user.email).toBe(email);
    expect(res.body.user.role).toBe('citizen');
    expect(res.body.user.isDemo).toBe(false);

    const me = await a.get('/api/auth/me');
    expect(me.status).toBe(200);
    expect(me.body.user.email).toBe(email);
  });

  it('reuses an existing account matched by email', async () => {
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
    globalThis.fetch = vi.fn(async () =>
      new Response(
        JSON.stringify({ aud: 'test-client-id', email_verified: 'true', email, name: 'Google Name', sub: '999' }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    ) as unknown as typeof fetch;

    const res = await agent().post('/api/auth/google').send({ idToken: 'valid-token' });
    expect(res.status).toBe(200);
    expect(res.body.user.role).toBe('officer');
    expect(await User.countDocuments({ email })).toBe(1);
  });
});
