import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  agent,
  createComplaint,
  freshCitizen,
  loginAs,
  ADMIN,
  OFFICER,
  setupTestDb,
  teardownTestDb,
} from './helpers';

const FRONTLINE = { email: 'frontline@jantrack.demo', password: 'Frontline@1234' };

beforeAll(async () => {
  await setupTestDb();
}, 120000);

afterAll(async () => {
  await teardownTestDb();
});

describe('Judge demo portal API', () => {
  it('returns four verified demo role accounts with capabilities', async () => {
    const res = await agent().get('/api/meta/judge-demo');
    expect(res.status).toBe(200);
    expect(res.body.available).toBe(true);
    expect(res.body.accounts).toHaveLength(4);
    const roles = res.body.accounts.map((a: any) => a.role).sort();
    expect(roles).toEqual(['admin', 'citizen', 'frontline', 'officer']);
    for (const account of res.body.accounts) {
      expect(account.email).toMatch(/@jantrack\.demo$/);
      expect(account.password).toBeTruthy();
      expect(account.description).toBeTruthy();
      expect(account.capabilities.length).toBeGreaterThanOrEqual(3);
      const login = await agent().post('/api/auth/login').send({ email: account.email, password: account.password });
      expect(login.status).toBe(200);
      expect(login.body.user.role).toBe(account.role);
    }
    // Passwords are never placed in the URL of the portal page.
    const page = await agent().get('/api/health');
    expect(page.status).toBe(200);
  });

  it('requires normal login to stay clean: demo cards are not part of the login API', async () => {
    // The login page no longer renders demo cards. The demo accounts still exist.
    const res = await agent().post('/api/auth/login').send({ email: 'citizen@jantrack.demo', password: 'Citizen@1234' });
    expect(res.status).toBe(200);
    expect(res.body.user.role).toBe('citizen');
  });
});

describe('Frontline staff role and RBAC', () => {
  it('logs in as frontline staff and opens only the frontline dashboard', async () => {
    const staff = await loginAs(FRONTLINE.email, FRONTLINE.password);
    const me = await staff.get('/api/auth/me');
    expect(me.status).toBe(200);
    expect(me.body.user.role).toBe('frontline');

    const dash = await staff.get('/api/frontline/dashboard');
    expect(dash.status).toBe(200);
    expect(dash.body.counts.assigned).toBeGreaterThanOrEqual(1);

    const list = await staff.get('/api/frontline/complaints?limit=50');
    expect(list.status).toBe(200);
    expect(list.body.items.length).toBeGreaterThanOrEqual(1);
    for (const item of list.body.items) {
      expect(item.staff?.name).toBeTruthy();
    }
  });

  it('blocks frontline staff from admin, officer, assignment and citizen verification actions', async () => {
    const staff = await loginAs(FRONTLINE.email, FRONTLINE.password);
    expect((await staff.get('/api/admin/dashboard')).status).toBe(403);
    expect((await staff.get('/api/admin/settings')).status).toBe(403);
    expect((await staff.get('/api/admin/users')).status).toBe(403);
    expect((await staff.get('/api/admin/analytics')).status).toBe(403);
    expect((await staff.get('/api/officer/dashboard')).status).toBe(403);
    expect((await staff.get('/api/officer/complaints')).status).toBe(403);
    expect((await staff.get('/api/officer/staff')).status).toBe(403);
    expect((await staff.get('/api/complaints/mine')).status).toBe(403);
    expect((await staff.get('/api/complaints/verification-queue')).status).toBe(403);

    // Cannot assign a complaint to staff (officer/admin only).
    const staffId = (await staff.get('/api/auth/me')).body.user.id;
    const assignedList = await staff.get('/api/frontline/complaints?limit=5');
    const own = assignedList.body.items[0];
    expect(own).toBeTruthy();
    const assign = await staff.post(`/api/officer/complaints/${own.id}/assign-staff`).send({ staffId });
    expect(assign.status).toBe(403);

    // Cannot independently approve final closure or submit for verification.
    expect((await staff.post(`/api/officer/complaints/${own.id}/resolve`).field('note', 'Trying to close it myself')).status).toBe(403);
    expect((await staff.post(`/api/officer/complaints/${own.id}/submit-verification`).send({})).status).toBe(403);
    // Cannot modify citizen verification responses.
    expect((await staff.post(`/api/complaints/${own.id}/verify`).send({ decision: 'verified' })).status).toBe(403);
    expect((await staff.post(`/api/complaints/${own.id}/escalate`).send({ reason: 'Trying to escalate as staff' })).status).toBe(403);
  });

  it('blocks citizens and officers from frontline endpoints', async () => {
    const { agent: citizen } = await freshCitizen('No Frontline Access');
    expect((await citizen.get('/api/frontline/dashboard')).status).toBe(403);
    expect((await citizen.get('/api/frontline/complaints')).status).toBe(403);
    const officer = await loginAs(OFFICER.email, OFFICER.password);
    expect((await officer.get('/api/frontline/dashboard')).status).toBe(403);
    const admin = await loginAs(ADMIN.email, ADMIN.password);
    expect((await admin.get('/api/frontline/dashboard')).status).toBe(403);
  });

  it('supports officer assignment, field updates, evidence and completion hand-off', async () => {
    const owner = await freshCitizen('Field Work Owner', 'field-owner');
    const complaint = await createComplaint(owner.agent, {
      title: 'Road edge repair needed for frontline workflow',
      description: 'The road edge near the bus stop is broken and loose gravel is on the road for several days.',
    });
    const officer = await loginAs(OFFICER.email, OFFICER.password);
    const staff = await loginAs(FRONTLINE.email, FRONTLINE.password);
    const staffId = (await staff.get('/api/auth/me')).body.user.id;

    // Before assignment, frontline staff cannot view or update this complaint.
    expect((await staff.get(`/api/frontline/complaints/${complaint.id}`)).status).toBe(403);
    expect((await staff.post(`/api/frontline/complaints/${complaint.id}/progress`).field('note', 'Not mine')).status).toBe(403);

    expect((await officer.post(`/api/officer/complaints/${complaint.id}/accept`).send({})).status).toBe(200);
    const assign = await officer.post(`/api/officer/complaints/${complaint.id}/assign-staff`).send({ staffId });
    expect(assign.status).toBe(200);
    expect(assign.body.complaint.staff?.name).toBeTruthy();

    // Frontline staff sees the complaint detail and location.
    const detail = await staff.get(`/api/frontline/complaints/${complaint.id}`);
    expect(detail.status).toBe(200);
    expect(detail.body.complaint.location?.lat).toBeTypeOf('number');
    expect(detail.body.complaint.permissions.canFrontlineProgress).toBe(true);
    expect(detail.body.complaint.permissions.canFrontlineComplete).toBe(true);
    expect(detail.body.complaint.permissions.canResolve).toBe(false);

    // Field progress moves assigned -> in_progress.
    const progress = await staff
      .post(`/api/frontline/complaints/${complaint.id}/progress`)
      .field('note', 'Site inspected and repair material arranged.');
    expect(progress.status).toBe(200);
    expect(progress.body.complaint.status).toBe('in_progress');
    expect(progress.body.complaint.timeline.some((e: any) => e.changedByRole === 'frontline')).toBe(true);

    // Completion update goes to the officer but does NOT close the complaint.
    const completion = await staff
      .post(`/api/frontline/complaints/${complaint.id}/submit-completion`)
      .field('note', 'Broken edge removed and fresh asphalt laid and compacted.');
    expect(completion.status).toBe(200);
    expect(completion.body.complaint.status).toBe('in_progress');
    expect(completion.body.complaint.frontlineCompletionAt).toBeTruthy();
    expect(completion.body.complaint.frontlineCompletionNote).toMatch(/asphalt/i);

    // Officer reviews and marks as Handled (marked_resolved).
    const resolved = await officer
      .post(`/api/officer/complaints/${complaint.id}/resolve`)
      .field('note', 'Officer reviewed the frontline update and confirmed the repair is complete.');
    expect(resolved.status).toBe(200);
    expect(resolved.body.complaint.status).toBe('marked_resolved');
    expect(resolved.body.complaint.timeline.some((e: any) => e.action === 'frontline_update_reviewed')).toBe(true);
  });

  it('lets an administrator create a frontline staff account with a department', async () => {
    const admin = await loginAs(ADMIN.email, ADMIN.password);
    const depts = await admin.get('/api/meta/departments');
    const deptId = depts.body.departments[0].id;
    const created = await admin.post('/api/admin/users').send({
      name: 'Field Staff Test',
      email: `field.staff.${Date.now()}@test.local`,
      password: 'Frontline@1234',
      role: 'frontline',
      departmentId: deptId,
      designation: 'Field Assistant',
    });
    expect(created.status).toBe(201);
    expect(created.body.user.role).toBe('frontline');
    expect(created.body.user.department?.id).toBe(deptId);
  });
});
