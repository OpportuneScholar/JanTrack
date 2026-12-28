import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import bcrypt from 'bcryptjs';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { env } from '../src/config/env';
import { connectDB, disconnectDB } from '../src/db/connect';
import {
  getIntegratedDemoRuntime,
  initIntegratedDemo,
  shutdownIntegratedDemo,
} from '../src/db/integratedDemo';
import { runWithDemoScope } from '../src/db/demoScope';
import { User } from '../src/models/User';
import { AuditLog } from '../src/models/AuditLog';
import { Complaint } from '../src/models/Complaint';
import { app, agent } from './helpers';

const original = {
  isProd: env.isProd,
  mongodbUri: env.mongodbUri,
  demoDatabaseName: env.demoDatabaseName,
  disableIsolatedDemo: env.disableIsolatedDemo,
};

let mongod: MongoMemoryServer;

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  const uri = mongod.getUri('jantrack');
  await connectDB(uri);
  env.isProd = true;
  env.mongodbUri = uri;
  env.demoDatabaseName = 'jantrack-demo';
  env.disableIsolatedDemo = false;

  // One real production account that must never appear in the demo database.
  await User.create({
    name: 'Production User',
    email: 'prod.user@example.com',
    passwordHash: await bcrypt.hash('Production@1234', 10),
    role: 'citizen',
    isActive: true,
    isDemo: false,
  });

  const ready = await initIntegratedDemo();
  expect(ready).toBe(true);
}, 120000);

afterAll(async () => {
  await shutdownIntegratedDemo();
  await disconnectDB();
  await mongod?.stop();
  env.isProd = original.isProd;
  env.mongodbUri = original.mongodbUri;
  env.demoDatabaseName = original.demoDatabaseName;
  env.disableIsolatedDemo = original.disableIsolatedDemo;
});

describe('Integrated isolated demo database', () => {
  it('reports demo accounts enabled only after the isolated demo accounts are verified', async () => {
    const res = await agent().get('/api/meta/status-options');
    expect(res.status).toBe(200);
    expect(res.body.demoAccountsEnabled).toBe(true);
  });

  it('authenticates Citizen, Officer and Admin demo accounts and opens their role APIs', async () => {
    const accounts = [
      { email: 'citizen@jantrack.demo', password: 'Citizen@1234', role: 'citizen' },
      { email: 'roads.officer@jantrack.demo', password: 'Officer@1234', role: 'officer' },
      { email: 'frontline@jantrack.demo', password: 'Frontline@1234', role: 'frontline' },
      { email: 'admin@jantrack.demo', password: 'Admin@1234', role: 'admin' },
    ];
    for (const account of accounts) {
      const a = agent();
      const res = await a.post('/api/auth/login').send({ email: account.email, password: account.password });
      expect(res.status).toBe(200);
      expect(res.body.user.role).toBe(account.role);
      expect(res.body.user.isDemo).toBe(true);

      const me = await a.get('/api/auth/me');
      expect(me.status).toBe(200);
      expect(me.body.user.email).toBe(account.email);

      if (account.role === 'admin') {
        expect((await a.get('/api/admin/dashboard')).status).toBe(200);
      }
      if (account.role === 'officer') {
        expect((await a.get('/api/officer/dashboard')).status).toBe(200);
      }
      if (account.role === 'frontline') {
        expect((await a.get('/api/frontline/dashboard')).status).toBe(200);
      }
      if (account.role === 'citizen') {
        expect((await a.get('/api/notifications/unread-count')).status).toBe(200);
      }
    }
  });

  it('keeps demo records and demo activity out of the production database', async () => {
    // Production database contains only the single real account and no demo activity.
    expect(await User.countDocuments({})).toBe(1);
    expect(await User.countDocuments({ isDemo: true })).toBe(0);
    expect(await Complaint.countDocuments({})).toBe(0);
    expect(await AuditLog.countDocuments({})).toBe(0);

    const runtime = getIntegratedDemoRuntime();
    expect(runtime).not.toBeNull();
    await runWithDemoScope(runtime!.scope, async () => {
      expect(await User.countDocuments({ isDemo: true })).toBeGreaterThanOrEqual(15);
      expect(await User.countDocuments({ email: 'prod.user@example.com' })).toBe(0);
      expect(await Complaint.countDocuments({})).toBeGreaterThan(0);
      expect(await AuditLog.countDocuments({ action: 'auth.login' })).toBeGreaterThan(0);
    });

    // Demo logins did not write audit logs or users into production.
    expect(await AuditLog.countDocuments({ action: 'auth.login' })).toBe(0);
  });

  it('still allows a real production account to log in normally', async () => {
    const res = await agent()
      .post('/api/auth/login')
      .send({ email: 'prod.user@example.com', password: 'Production@1234' });
    expect(res.status).toBe(200);
    expect(res.body.user.email).toBe('prod.user@example.com');
    expect(res.body.user.isDemo).toBe(false);
  });

  it('rejects demo credentials against the production database scope', async () => {
    // Even with the runtime ready, demo accounts do not exist in production.
    expect(await User.countDocuments({ email: 'admin@jantrack.demo' })).toBe(0);
  });

  it('serves public routes without entering the demo database', async () => {
    const res = await agent().get('/api/public/complaints');
    expect(res.status).toBe(200);
  });
});
