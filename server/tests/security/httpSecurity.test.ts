import { describe, expect, it } from 'vitest';
import supertest from 'supertest';
import { createApp } from '../../src/app';

const app = createApp();

describe('HTTP security baseline', () => {
  it('sets restrictive browser security headers', async () => {
    const response = await supertest(app).get('/api/health');
    expect(response.status).toBe(200);
    expect(response.headers['content-security-policy']).toContain("default-src 'self'");
    expect(response.headers['content-security-policy']).toContain("frame-ancestors 'none'");
    expect(response.headers['permissions-policy']).toContain('geolocation=(self)');
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.body).not.toHaveProperty('database');
    expect(response.body).not.toHaveProperty('storage');
    expect(response.body).not.toHaveProperty('ai');
  });

  it('rejects Brotli request bodies before body parsing', async () => {
    const response = await supertest(app)
      .post('/api/auth/logout')
      .set('Content-Encoding', 'br');
    expect(response.status).toBe(415);
    expect(response.body.error.code).toBe('UNSUPPORTED_CONTENT_ENCODING');
  });

  it('blocks cross-origin state-changing requests', async () => {
    const response = await supertest(app)
      .post('/api/auth/logout')
      .set('Origin', 'https://attacker.example')
      .send({});
    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('ORIGIN_NOT_ALLOWED');
  });

  it('allows same-origin state-changing requests', async () => {
    const response = await supertest(app)
      .post('/api/auth/logout')
      .set('Origin', 'http://localhost:5173')
      .send({});
    expect(response.status).toBe(200);
  });
});
