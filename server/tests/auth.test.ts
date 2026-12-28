import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { agent, setupTestDb, teardownTestDb, MAIN_CITIZEN, ADMIN } from './helpers';

beforeAll(async () => {
  await setupTestDb();
}, 120000);

afterAll(async () => {
  await teardownTestDb();
});

describe('Authentication', () => {
  it('registers a new citizen, sets a session cookie and returns the profile', async () => {
    const a = agent();
    const res = await a
      .post('/api/auth/register')
      .send({ name: 'Test Citizen', email: 'New.Citizen@Example.com', password: 'Citizen@1234', area: 'Gomti Nagar', role: 'admin', acceptTerms: true });
    expect(res.status).toBe(201);
    expect(res.body.user.email).toBe('new.citizen@example.com');
    expect(res.body.user.role).toBe('citizen'); // self-registration can never create an admin
    expect(res.body.user.passwordHash).toBeUndefined();
    expect(res.body.user.address?.area).toBe('Gomti Nagar');

    const me = await a.get('/api/auth/me');
    expect(me.status).toBe(200);
    expect(me.body.user.email).toBe('new.citizen@example.com');
  });

  it('rejects a duplicate email address', async () => {
    const res = await agent()
      .post('/api/auth/register')
      .send({ name: 'Copy Cat', email: 'new.citizen@example.com', password: 'Citizen@1234', area: 'Gomti Nagar', acceptTerms: true });
    expect(res.status).toBe(409);
    expect(res.body.error?.message).toMatch(/already exists/i);
  });

  it('requires an area at registration so local verification works', async () => {
    const res = await agent()
      .post('/api/auth/register')
      .send({ name: 'No Area', email: 'no.area@example.com', password: 'Citizen@1234' });
    expect(res.status).toBe(400);
  });

  it('rejects a short password on registration', async () => {
    const res = await agent()
      .post('/api/auth/register')
      .send({ name: 'Short Pass', email: 'short@example.com', password: 'short', area: 'Gomti Nagar' });
    expect(res.status).toBe(400);
  });

  it('rejects a wrong password with 401', async () => {
    const res = await agent().post('/api/auth/login').send({ email: MAIN_CITIZEN.email, password: 'WrongPassword1' });
    expect(res.status).toBe(401);
    expect(res.body.error?.message).toMatch(/invalid email or password/i);
  });

  it('logs in a seeded demo citizen with the documented credentials', async () => {
    const a = agent();
    const res = await a.post('/api/auth/login').send(MAIN_CITIZEN);
    expect(res.status).toBe(200);
    expect(res.body.user.role).toBe('citizen');
    const me = await a.get('/api/auth/me');
    expect(me.status).toBe(200);
  });

  it('logs in the seeded demo administrator with an admin role', async () => {
    const a = agent();
    const res = await a.post('/api/auth/login').send(ADMIN);
    expect(res.status).toBe(200);
    expect(res.body.user.role).toBe('admin');
  });

  it('blocks unauthenticated access to /api/auth/me', async () => {
    const res = await agent().get('/api/auth/me');
    expect(res.status).toBe(401);
  });

  it('logs out by clearing the session cookie', async () => {
    const a = agent();
    await a.post('/api/auth/login').send(MAIN_CITIZEN);
    expect((await a.get('/api/auth/me')).status).toBe(200);
    const out = await a.post('/api/auth/logout');
    expect(out.status).toBe(200);
    expect((await a.get('/api/auth/me')).status).toBe(401);
  });

  it('revokes a copied JWT after logout', async () => {
    const a = agent();
    const login = await a.post('/api/auth/login').send(MAIN_CITIZEN);
    expect(login.status).toBe(200);
    const cookie = (login.headers['set-cookie'] as string[])[0].split(';')[0];

    const out = await a.post('/api/auth/logout');
    expect(out.status).toBe(200);

    const replay = await agent().get('/api/auth/me').set('Cookie', cookie);
    expect(replay.status).toBe(401);
    expect(replay.body.error?.code).toBe('SESSION_REVOKED');
  });

  it('revokes other sessions when a citizen changes their password', async () => {
    const email = 'session.revoke@example.com';
    const password = 'Citizen@1234';
    const primary = agent();
    const secondary = agent();
    const registered = await primary.post('/api/auth/register').send({
      name: 'Session Test',
      email,
      password,
      area: 'Gomti Nagar',
      acceptTerms: true,
    });
    expect(registered.status).toBe(201);
    expect((await secondary.post('/api/auth/login').send({ email, password })).status).toBe(200);

    const changed = await primary.post('/api/auth/change-password').send({
      currentPassword: password,
      newPassword: 'NewPass@1234',
    });
    expect(changed.status).toBe(200);
    expect((await primary.get('/api/auth/me')).status).toBe(200);
    const revoked = await secondary.get('/api/auth/me');
    expect(revoked.status).toBe(401);
    expect(revoked.body.error?.code).toBe('SESSION_REVOKED');
  });

  it('changes the password only with the correct current password', async () => {
    const a = agent();
    const reg = await a
      .post('/api/auth/register')
      .send({ name: 'Password Test', email: 'password.test@example.com', password: 'Citizen@1234', area: 'Gomti Nagar', acceptTerms: true });
    expect(reg.status).toBe(201);

    const wrong = await a
      .post('/api/auth/change-password')
      .send({ currentPassword: 'NotMyPassword', newPassword: 'NewPass@1234' });
    expect(wrong.status).toBe(400);

    const ok = await a
      .post('/api/auth/change-password')
      .send({ currentPassword: 'Citizen@1234', newPassword: 'NewPass@1234' });
    expect(ok.status).toBe(200);

    const relogin = await agent().post('/api/auth/login').send({ email: 'password.test@example.com', password: 'NewPass@1234' });
    expect(relogin.status).toBe(200);
  });
});
