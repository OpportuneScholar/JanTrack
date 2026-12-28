import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { setupTestDb, teardownTestDb, agent, loginAs, freshCitizen, createComplaint } from '../helpers';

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

  it('matches locality searches that omit spaces', async () => {
    const res = await agent().get('/api/meta/localities?q=Gomtinagar');
    expect(res.status).toBe(200);
    expect(res.body.localities.some((locality: any) => locality.name === 'Gomti Nagar')).toBe(true);
  });

  it('imports official sub-district rows idempotently using LGD codes', async () => {
    const admin = await loginAs('admin@jantrack.demo', 'Admin@1234');
    const rows = [
      { lgdCode: `98${Date.now().toString().slice(-8)}`, name: 'LGD Test Tehsil', district: 'LGD Test District', state: 'LGD Test State' },
    ];
    const first = await admin.post('/api/admin/localities/import-lgd-subdistricts').send({ rows });
    expect(first.status).toBe(200);
    expect(first.body.created).toBe(1);

    const second = await admin.post('/api/admin/localities/import-lgd-subdistricts').send({ rows });
    expect(second.status).toBe(200);
    expect(second.body.created).toBe(0);

    const found = await agent().get('/api/meta/localities?q=LGDTestTehsil');
    expect(found.status).toBe(200);
    const locality = found.body.localities.find((item: any) => item.lgdCode === rows[0].lgdCode);
    expect(locality).toBeTruthy();
    expect(locality.kind).toBe('subdistrict');
  });

  it('stores a missing locality request until an admin approves it', async () => {
    const name = `Test Ward ${Date.now()}`;
    const submitted = await agent().post('/api/meta/locality-requests').send({
      name,
      district: 'Test District',
      state: 'Test State',
      pincode: '123456',
      requesterEmail: 'resident@example.com',
    });
    expect(submitted.status).toBe(201);
    expect(submitted.body.requestId).toBeTruthy();

    const absent = await agent().get(`/api/meta/localities?q=${encodeURIComponent(name)}`);
    expect(absent.status).toBe(200);
    expect(absent.body.localities).toEqual([]);

    const admin = await loginAs('admin@jantrack.demo', 'Admin@1234');
    const pending = await admin.get('/api/admin/locality-requests?status=pending');
    expect(pending.status).toBe(200);
    const row = pending.body.items.find((item: any) => item.id === submitted.body.requestId);
    expect(row).toBeTruthy();
    const approved = await admin.patch(`/api/admin/locality-requests/${row.id}`).send({
      action: 'approve',
      note: 'Confirmed by administrator.',
    });
    expect(approved.status).toBe(200);
    expect(approved.body.request.status).toBe('approved');

    const available = await agent().get(`/api/meta/localities?q=${encodeURIComponent(name)}`);
    expect(available.status).toBe(200);
    expect(available.body.localities.some((locality: any) => locality.name === name)).toBe(true);
  });

  it('records a citizen-owned government portal hand-off and external reference without claiming verification', async () => {
    const citizen = await freshCitizen('Official Portal Owner', 'official-portal-owner', 'Gomti Nagar');
    const complaint = await createComplaint(citizen.agent, {
      title: 'Official portal hand-off test',
      area: 'Gomti Nagar',
    });

    const opened = await citizen.agent.post(`/api/complaints/${complaint.id}/official-submissions`).send({
      portal: 'jansunwai_up',
    });
    expect(opened.status).toBe(200);
    expect(opened.body.complaint.officialSubmissions).toHaveLength(1);
    expect(opened.body.complaint.officialSubmissions[0].status).toBe('started');

    const saved = await citizen.agent.post(`/api/complaints/${complaint.id}/official-submissions`).send({
      portal: 'jansunwai_up',
      referenceNumber: 'IGRS-TEST-12345',
    });
    expect(saved.status).toBe(200);
    expect(saved.body.complaint.officialSubmissions[0].status).toBe('submitted');
    expect(saved.body.complaint.officialSubmissions[0].referenceNumber).toBe('IGRS-TEST-12345');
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