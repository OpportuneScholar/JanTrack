import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import bcrypt from 'bcryptjs';
import { User } from '../../src/models/User';
import { agent, setupTestDb, teardownTestDb } from '../helpers';

beforeAll(async () => {
  await setupTestDb();
}, 120000);

afterAll(async () => {
  await teardownTestDb();
});

describe('P0-T1 mustChangePassword enforcement on the server', () => {
  it('restricts all normal routes until the temporary password is changed', async () => {
    const email = `bootstrap.admin.${Date.now()}@test.local`;
    const password = 'TempBootstrap@12345';
    await User.create({
      name: 'Bootstrap Admin',
      email,
      passwordHash: await bcrypt.hash(password, 10),
      role: 'admin',
      isActive: true,
      isDemo: false,
      mustChangePassword: true,
    });

    const a = agent();
    const login = await a.post('/api/auth/login').send({ email, password });
    expect(login.status).toBe(200);
    expect(login.body.user.mustChangePassword).toBe(true);

    expect((await a.get('/api/auth/me')).status).toBe(200);

    const dashboard = await a.get('/api/admin/dashboard');
    expect(dashboard.status).toBe(403);
    expect(dashboard.body.error?.code).toBe('PASSWORD_CHANGE_REQUIRED');

    const wrong = await a.post('/api/auth/change-password').send({ currentPassword: 'wrong-password', newPassword: 'NewBootstrap@12345' });
    expect(wrong.status).toBe(400);
    expect((await a.get('/api/admin/dashboard')).status).toBe(403);

    const changed = await a.post('/api/auth/change-password').send({ currentPassword: password, newPassword: 'NewBootstrap@12345' });
    expect(changed.status).toBe(200);

    const me = await a.get('/api/auth/me');
    expect(me.status).toBe(200);
    expect(me.body.user.mustChangePassword).toBe(false);
    expect((await a.get('/api/admin/dashboard')).status).toBe(200);
  });
});
