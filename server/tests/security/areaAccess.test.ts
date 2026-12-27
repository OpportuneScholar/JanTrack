import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { User } from '../../src/models/User';
import {
  ADMIN,
  MAIN_CITIZEN,
  OFFICER,
  agent,
  categoryId,
  createComplaint,
  driveToAwaitingVerification,
  freshCitizen,
  loginAs,
  setupTestDb,
  teardownTestDb,
} from '../helpers';

beforeAll(async () => {
  await setupTestDb();
}, 120000);

afterAll(async () => {
  await teardownTestDb();
});

const norm = (value: any) =>
  String(value ?? '')
    .replace(/\(demo\)/gi, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

describe('Area endpoint authorization', () => {
  it('rejects a citizen query for another area', async () => {
    const citizen = await loginAs(MAIN_CITIZEN.email, MAIN_CITIZEN.password);
    const res = await citizen.get('/api/complaints/area?area=Gomti%20Nagar');
    expect(res.status).toBe(403);
    expect(res.body.error?.code).toBe('FORBIDDEN');
  });

  it('ignores no area query and returns only the caller registered area', async () => {
    const citizen = await loginAs(MAIN_CITIZEN.email, MAIN_CITIZEN.password);
    const res = await citizen.get('/api/complaints/area');
    expect(res.status).toBe(200);
    expect(norm(res.body.area)).toBe('indiranagar');
    expect(res.body.items.length).toBeGreaterThan(0);
    for (const item of res.body.items) {
      expect(norm(item.location?.area)).toBe('indiranagar');
      expect(item.complainant).toBeUndefined();
    }
    expect(JSON.stringify(res.body.items)).not.toContain('Ravi Kumar');
  });

  it('limits a citizen from another area to their own area only', async () => {
    const reader = await freshCitizen('Koramangala Area Reader', 'koramangala-reader', 'Koramangala');
    const own = await reader.agent.get('/api/complaints/area?area=Koramangala');
    expect(own.status).toBe(200);
    expect(own.body.items.length).toBeGreaterThan(0);
    for (const item of own.body.items) {
      expect(norm(item.location?.area)).toBe('koramangala');
    }

    const crossArea = await reader.agent.get('/api/complaints/area?area=Indiranagar');
    expect(crossArea.status).toBe(403);
  });

  it('blocks officers, admins and anonymous callers from the citizen area endpoint', async () => {
    const officer = await loginAs(OFFICER.email, OFFICER.password);
    const admin = await loginAs(ADMIN.email, ADMIN.password);
    expect((await officer.get('/api/complaints/area')).status).toBe(403);
    expect((await admin.get('/api/complaints/area')).status).toBe(403);
    expect((await agent().get('/api/complaints/area')).status).toBe(401);
  });
});

describe('Strict locality checks for repair verification', () => {
  // P1-T2 [BREAKING]: a complaint now requires a valid active locality.
  it('rejects complaint submission without a valid locality', async () => {
    const owner = await freshCitizen('No Locality Complaint Owner', 'no-area-complaint', 'Indiranagar');
    const catId = await categoryId('Road Damage & Potholes');
    const created = await owner.agent
      .post('/api/complaints')
      .field('title', 'Pothole complaint without locality field')
      .field('description', 'There is a large pothole on the main road near the bus stop and it is dangerous at night.')
      .field('categoryId', catId)
      .field('priority', 'medium')
      .field('location', JSON.stringify({ lat: 12.9784, lng: 77.6408, address: '100 Feet Road', source: 'map' }))
      .field('ai', JSON.stringify({ source: 'none' }))
      .field('duplicateAcknowledged', 'true');
    expect(created.status).toBe(400);
    expect(created.body.error?.code).toBe('INVALID_LOCALITY');
  });

  it('denies verification when the citizen account has no registered locality', async () => {
    const owner = await freshCitizen('No Locality Account Owner', 'no-area-user', 'Indiranagar');
    const officer = await loginAs(OFFICER.email, OFFICER.password);
    const complaint = await createComplaint(owner.agent);
    await driveToAwaitingVerification(officer, complaint.id);

    await User.updateOne(
      { _id: owner.user.id },
      { $set: { 'address.area': '', 'address.localityId': null } },
      { timestamps: false }
    );

    const vote = await owner.agent.post(`/api/complaints/${complaint.id}/verify`).send({ decision: 'verified' });
    expect(vote.status).toBe(403);
    expect(vote.body.error?.code).toBe('NOT_IN_LOCALITY');

    const detail = await owner.agent.get(`/api/complaints/${complaint.id}`);
    expect(detail.status).toBe(200);
    expect(detail.body.complaint.permissions.canVerify).toBe(false);
  });
});
