import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  agent,
  createComplaint,
  freshCitizen,
  loginAs,
  MAIN_CITIZEN,
  ADMIN,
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

describe('Role-based authorization', () => {
  it('blocks citizens from officer and admin endpoints', async () => {
    const { agent: citizen } = await freshCitizen('Citizen Blocked');
    expect((await citizen.get('/api/officer/dashboard')).status).toBe(403);
    expect((await citizen.get('/api/officer/complaints')).status).toBe(403);
    expect((await citizen.get('/api/admin/dashboard')).status).toBe(403);
    expect((await citizen.get('/api/admin/analytics')).status).toBe(403);
    expect((await citizen.patch('/api/admin/settings').send({ verificationQuorum: 2 })).status).toBe(403);
    expect((await citizen.get('/api/admin/users')).status).toBe(403);
  });

  it('blocks officers from admin endpoints and citizen-only actions', async () => {
    const officer = await loginAs(OFFICER.email, OFFICER.password);
    expect((await officer.get('/api/admin/dashboard')).status).toBe(403);
    expect((await officer.patch('/api/admin/settings').send({ verificationQuorum: 2 })).status).toBe(403);
    expect((await officer.get('/api/complaints/mine')).status).toBe(403);
    expect((await officer.get('/api/complaints/verification-queue')).status).toBe(403);
  });

  it('blocks admins from citizen-only verification actions', async () => {
    const admin = await loginAs(ADMIN.email, ADMIN.password);
    // Admin has no access to the citizen verification queue and cannot vote.
    expect((await admin.get('/api/complaints/verification-queue')).status).toBe(403);
    const queue = await (await freshCitizen('Queue Reader', 'queue')).agent.get('/api/complaints/verification-queue');
    expect(queue.status).toBe(200);
    if (queue.body.items.length > 0) {
      const id = queue.body.items[0].id;
      const vote = await admin.post(`/api/complaints/${id}/verify`).send({ decision: 'verified' });
      expect(vote.status).toBe(403);
    }
  });

  it('prevents officers and admins from setting a complaint to Citizen Verified', async () => {
    const owner = await freshCitizen('Status Owner', 'status-owner');
    const complaint = await createComplaint(owner.agent);
    const officer = await loginAs(OFFICER.email, OFFICER.password);
    const admin = await loginAs(ADMIN.email, ADMIN.password);

    // Officer route: there is no officer endpoint that sets citizen_verified. Try admin PATCH instead.
    const viaAdmin = await admin.patch(`/api/admin/complaints/${complaint.id}`).send({ status: 'citizen_verified' });
    expect([400, 409]).toContain(viaAdmin.status);
    expect(viaAdmin.body.error?.message).toMatch(/citizen/i);

    // Officer cannot use the admin route.
    const officerViaAdmin = await officer.patch(`/api/admin/complaints/${complaint.id}`).send({ status: 'citizen_verified' });
    expect(officerViaAdmin.status).toBe(403);

    // Status stayed unchanged.
    const check = await admin.get(`/api/complaints/${complaint.id}`);
    expect(check.status).toBe(200);
    expect(check.body.complaint.status).not.toBe('citizen_verified');
  });

  it('keeps a citizen from reading another citizen private complaint', async () => {
    const owner = await loginAs(MAIN_CITIZEN.email, MAIN_CITIZEN.password);
    const mine = await owner.get('/api/complaints/mine?limit=50');
    expect(mine.status).toBe(200);
    const privateOne = mine.body.items.find((c: any) => !['awaiting_verification', 'citizen_verified'].includes(c.status));
    expect(privateOne).toBeTruthy();

    const { agent: stranger } = await freshCitizen('Nosy Stranger', 'stranger');
    const res = await stranger.get(`/api/complaints/${privateOne.id}`);
    expect(res.status).toBe(403);

    // The public explorer lists complaints for transparency, but must never expose who filed them.
    const publicList = await agent().get('/api/public/complaints?limit=50');
    expect(publicList.status).toBe(200);
    const publicItem = publicList.body.items.find((c: any) => c.id === privateOne.id);
    expect(publicItem).toBeTruthy();
    expect(publicItem.complainant).toBeUndefined();
    expect(JSON.stringify(publicItem)).not.toContain(MAIN_CITIZEN.email);
    expect(JSON.stringify(publicItem)).not.toContain('Ravi Kumar');
  });

  it('lets a citizen read complaints from their own registered area only', async () => {
    const owner = await freshCitizen('Area Owner', 'area-owner', 'Koramangala');
    const complaint = await createComplaint(owner.agent, { title: 'Pothole inside a private area test', area: 'Koramangala' });

    const { agent: sameArea } = await freshCitizen('Same Area Reader', 'same-area', 'Koramangala');
    const ok = await sameArea.get(`/api/complaints/${complaint.id}`);
    expect(ok.status).toBe(200);
    expect(ok.body.complaint.id).toBe(complaint.id);

    const { agent: otherArea } = await freshCitizen('Other Area Reader', 'other-area', 'Jayanagar');
    const blocked = await otherArea.get(`/api/complaints/${complaint.id}`);
    expect(blocked.status).toBe(403);
  });

  it('keeps officers inside their own department', async () => {
    const owner = await freshCitizen('Dept Owner', 'dept-owner');
    const roadsComplaint = await createComplaint(owner.agent); // Road Maintenance

    const sanitationOfficer = await loginAs('sanitation.officer@jantrack.demo', 'Officer@1234');
    const list = await sanitationOfficer.get('/api/officer/complaints?limit=50');
    expect(list.status).toBe(200);
    expect(list.body.items.some((c: any) => c.id === roadsComplaint.id)).toBe(false);

    const accept = await sanitationOfficer.post(`/api/officer/complaints/${roadsComplaint.id}/accept`).send({});
    expect(accept.status).toBe(403);
    const progress = await sanitationOfficer.post(`/api/officer/complaints/${roadsComplaint.id}/progress`).field('note', 'Trying to work on another department complaint');
    expect(progress.status).toBe(403);
    const read = await sanitationOfficer.get(`/api/officer/complaints/${roadsComplaint.id}`);
    expect([403, 404]).toContain(read.status);

    // A complaint in the sanitation officer's own department is visible.
    const sanitationComplaint = await createComplaint(owner.agent, {
      categoryName: 'Garbage & Sanitation',
      title: 'Garbage not collected for five days',
      description: 'Waste has been piling up near the corner shop for five days and stray dogs are scattering it.',
    });
    const sanitationList = await sanitationOfficer.get('/api/officer/complaints?limit=50');
    expect(sanitationList.body.items.some((c: any) => c.id === sanitationComplaint.id)).toBe(true);
  });

  it('rejects unauthenticated access to protected endpoints', async () => {
    expect((await agent().get('/api/complaints/mine')).status).toBe(401);
    expect((await agent().get('/api/officer/dashboard')).status).toBe(401);
    expect((await agent().get('/api/admin/dashboard')).status).toBe(401);
    expect((await agent().get('/api/notifications')).status).toBe(401);
  });
});
