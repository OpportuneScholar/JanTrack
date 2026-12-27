import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { setupTestDb, teardownTestDb, agent } from '../helpers';

beforeAll(async () => {
  await setupTestDb();
}, 120000);

afterAll(async () => {
  await teardownTestDb();
});

describe('Public registration locality search and reverse geocoding', () => {
  it('lists active localities without authentication', async () => {
    const res = await agent().get('/api/meta/localities');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.localities)).toBe(true);
    expect(res.body.localities.length).toBeGreaterThan(0);
    // No private residence-verification or user data is exposed.
    for (const l of res.body.localities) {
      expect(l).not.toHaveProperty('boundary');
      expect(l).not.toHaveProperty('residenceStatus');
      expect(l).not.toHaveProperty('email');
    }
  });

  it('filters localities by query without authentication', async () => {
    const res = await agent().get('/api/meta/localities?q=Indiranagar');
    expect(res.status).toBe(200);
    expect(res.body.localities.length).toBeGreaterThan(0);
    expect(res.body.localities.every((l: any) => /indiranagar/i.test(`${l.name} ${l.district} ${l.state}`))).toBe(true);
  });

  it('returns an empty list (not an error) for a query with no matches', async () => {
    const res = await agent().get('/api/meta/localities?q=ZZZNONEXISTENTLOCALITY999');
    expect(res.status).toBe(200);
    expect(res.body.localities).toEqual([]);
  });

  it('reverse-geocodes without authentication for valid coordinates', async () => {
    const res = await agent().get('/api/location/reverse?lat=12.9784&lng=77.6408');
    // Nominatim may be unavailable in CI; accept either a place or a 502 service error.
    expect([200, 502]).toContain(res.status);
    if (res.status === 200) {
      expect(res.body.place).toBeTruthy();
      expect(typeof res.body.place.lat).toBe('number');
      expect(typeof res.body.place.lng).toBe('number');
    }
  });

  it('rejects invalid latitude', async () => {
    const res = await agent().get('/api/location/reverse?lat=999&lng=77.6408');
    expect(res.status).toBe(400);
  });

  it('rejects invalid longitude', async () => {
    const res = await agent().get('/api/location/reverse?lat=12.9784&lng=999');
    expect(res.status).toBe(400);
  });

  it('rejects non-numeric coordinates', async () => {
    const res = await agent().get('/api/location/reverse?lat=abc&lng=def');
    expect(res.status).toBe(400);
  });

  it('rejects missing coordinates', async () => {
    const res = await agent().get('/api/location/reverse');
    expect(res.status).toBe(400);
  });

  it('does not expose private user data in reverse-geocode response', async () => {
    const res = await agent().get('/api/location/reverse?lat=12.9784&lng=77.6408');
    if (res.status === 200) {
      expect(res.body).not.toHaveProperty('user');
      expect(res.body).not.toHaveProperty('users');
      expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|email/i);
    }
  });
});