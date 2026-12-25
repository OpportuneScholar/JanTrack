import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  agent,
  categoryId,
  createComplaint,
  freshCitizen,
  loginAs,
  MAIN_CITIZEN,
  OFFICER,
  setupTestDb,
  teardownTestDb,
} from './helpers';

beforeAll(async () => {
  await setupTestDb();
}, 120000);

afterAll(async () => {
  await teardownTestDb();
});

async function postComplaint(a: any, area: string, title: string, acknowledge: boolean) {
  const catId = await categoryId('Road Damage & Potholes');
  const fields: Record<string, string> = {
    title,
    description: 'There is a large pothole on the main road near the bus stop. Two-wheelers are swerving around it.',
    categoryId: catId,
    priority: 'medium',
    location: JSON.stringify({ lat: 26.8528, lng: 81.0085, address: 'Vibhuti Khand, Gomti Nagar', area, source: 'map' }),
    ai: JSON.stringify({ source: 'none' }),
  };
  const req = a.post('/api/complaints');
  for (const [k, v] of Object.entries(fields)) req.field(k, v);
  if (acknowledge) req.field('duplicateAcknowledged', 'true');
  return req;
}

describe('Area duplicate check and area complaints', () => {
  it('asks for confirmation when the area already has an active complaint', async () => {
    // The seed has active complaints in Gomti Nagar (Lucknow demo data).
    const { agent: citizen } = await freshCitizen('Gomti Resident', 'gomti', 'Gomti Nagar');

    const blocked = await postComplaint(citizen, 'Gomti Nagar', 'Another pothole in Gomti Nagar', false);
    expect(blocked.status).toBe(409);
    expect(blocked.body.error?.code).toBe('AREA_HAS_ACTIVE_COMPLAINTS');
    expect(blocked.body.error?.details?.existing?.length).toBeGreaterThan(0);

    // After the citizen confirms it is a different issue, the complaint is accepted.
    const accepted = await postComplaint(citizen, 'Gomti Nagar', 'Another pothole in Gomti Nagar', true);
    expect(accepted.status).toBe(201);
    expect(accepted.body.complaint.status).toBe('under_review');
  });

  it('lists all complaints in the area with their status history', async () => {
    const citizen = await loginAs(MAIN_CITIZEN.email, MAIN_CITIZEN.password);
    const res = await citizen.get('/api/complaints/area?area=Indiranagar');
    expect(res.status).toBe(200);
    expect(res.body.area).toBe('Indiranagar');
    expect(res.body.total).toBeGreaterThan(0);
    expect(res.body.activeCount).toBeGreaterThan(0);
    const main = res.body.items.find((c: any) => c.complaintId === 'JT-2026-000010');
    expect(main).toBeTruthy();
    expect(Array.isArray(main.timeline)).toBe(true);
    expect(main.timeline.length).toBeGreaterThan(0);
    // Citizen identities stay masked in the area list.
    expect(main.complainant).toBeUndefined();
  });

  it('includes Lucknow demo complaints in the seeded data', async () => {
    const res = await agent().get('/api/public/complaints?q=Gomti%20Nagar&limit=50');
    expect(res.status).toBe(200);
    const demoItems = res.body.items.filter((c: any) => c.isDemo === true);
    expect(demoItems.length).toBeGreaterThanOrEqual(3);
    expect(demoItems.some((c: any) => /railway station/i.test(c.title))).toBe(true);
    expect(demoItems.some((c: any) => /Vibhuti Khand/i.test(c.title))).toBe(true);
  });

  it('lets the complainant verify their own awaiting repair from the same area', async () => {
    const lucknow = await loginAs('lucknow@jantrack.demo', 'Citizen@1234');
    const queue = await lucknow.get('/api/complaints/verification-queue');
    expect(queue.status).toBe(200);
    expect(queue.body.verificationRequired).toBe(1);
    const target = queue.body.items.find((c: any) => /railway station/i.test(c.title));
    expect(target).toBeTruthy();

    // A citizen from another Lucknow area cannot verify it.
    const other = await loginAs('lucknow2@jantrack.demo', 'Citizen@1234');
    const forbidden = await other.post(`/api/complaints/${target.id}/verify`).send({ decision: 'verified' });
    expect(forbidden.status).toBe(403);

    const vote = await lucknow.post(`/api/complaints/${target.id}/verify`).send({ decision: 'verified' });
    expect(vote.status).toBe(200);
    expect(vote.body.complaint.status).toBe('citizen_verified');
  });

  it('keeps office-side verification rules unchanged for officers', async () => {
    const officer = await loginAs(OFFICER.email, OFFICER.password);
    const res = await officer.post('/api/complaints/000000000000000000000000/verify').send({ decision: 'verified' });
    expect(res.status).toBe(403);
  });

  void createComplaint;
});
