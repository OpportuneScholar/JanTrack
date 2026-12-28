import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import supertest from 'supertest';
import { createApp } from '../src/app';
import { env } from '../src/config/env';
import { connectDB, disconnectDB } from '../src/db/connect';
import { seedDatabase } from '../src/db/seed';

beforeAll(async () => {
  await connectDB();
  await seedDatabase({ force: true });
}, 120000);

afterAll(async () => {
  await disconnectDB();
});

describe('Legal pages and registration consent', () => {
  it('requires Privacy Policy and Terms acceptance before registration', async () => {
    const res = await supertest(createApp()).post('/api/auth/register').send({
      name: 'Consent Test',
      email: `consent.${Date.now()}@test.local`,
      password: 'Citizen@1234',
      area: 'Indiranagar',
    });
    expect(res.status).toBe(400);
    expect(res.body.error?.details?.acceptTerms).toBeTruthy();
  });

  it('allows registration after accepting the policies', async () => {
    const localities = await supertest(createApp()).get('/api/meta/localities');
    const localityId = localities.body.localities[0].id;
    const res = await supertest(createApp()).post('/api/auth/register').send({
      name: 'Consent Test',
      email: `consent.ok.${Date.now()}@test.local`,
      password: 'Citizen@1234',
      localityId,
      acceptTerms: true,
    });
    expect(res.status).toBe(201);
  });

  it('serves the public legal routes through the SPA fallback', async () => {
    const originalServeClient = env.serveClient;
    const originalClientDist = env.clientDist;
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jantrack-client-'));
    fs.writeFileSync(path.join(tempDir, 'index.html'), '<!doctype html><html><body><div id="root"></div></body></html>');

    env.serveClient = true;
    env.clientDist = tempDir;
    try {
      const app = createApp();
      const privacy = await supertest(app).get('/privacy');
      const terms = await supertest(app).get('/terms');
      expect(privacy.status).toBe(200);
      expect(privacy.text).toContain('id="root"');
      expect(terms.status).toBe(200);
      expect(terms.text).toContain('id="root"');
    } finally {
      env.serveClient = originalServeClient;
      env.clientDist = originalClientDist;
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });
});