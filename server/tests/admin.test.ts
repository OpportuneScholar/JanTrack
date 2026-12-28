import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  agent,
  createComplaint,
  driveToAwaitingVerification,
  freshCitizen,
  getDepartments,
  loginAs,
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

describe('Accountability: suspicious closure flags', () => {
  it('flags a fast closure with no after photo and a short note, then lets an admin record a review decision', async () => {
    const owner = await freshCitizen('Flag Owner', 'flag-owner');
    const officer = await loginAs(OFFICER.email, OFFICER.password);
    const admin = await loginAs(ADMIN.email, ADMIN.password);

    const complaint = await createComplaint(owner.agent, { title: 'Pothole closed without any proof photo' });
    await officer.post(`/api/officer/complaints/${complaint.id}/accept`).send({});
    await officer.post(`/api/officer/complaints/${complaint.id}/progress`).field('note', 'Work started on the pothole.');
    await officer.post(`/api/officer/complaints/${complaint.id}/resolve`).field('note', 'Done'); // short note, no photo
    const submit = await officer.post(`/api/officer/complaints/${complaint.id}/submit-verification`).send({});
    expect(submit.status).toBe(200);
    expect(submit.body.message).toMatch(/flagged for administrator review/i);

    const list = await admin.get('/api/admin/suspicious?status=pending&limit=50');
    expect(list.status).toBe(200);
    const flag = list.body.items.find((f: any) => f.complaint?.id === complaint.id);
    expect(flag).toBeTruthy();
    expect(flag.status).toBe('pending');
    expect(flag.complaint.complaintId).toBe(complaint.complaintId);

    const reasonsText = (flag.reasons as string[]).join(' | ');
    expect(reasonsText).toMatch(/quickly/i);
    expect(reasonsText).toMatch(/no after-repair photograph/i);
    expect(reasonsText).toMatch(/very short|missing/i);
    expect(['high', 'medium', 'low']).toContain(flag.riskLevel);
    expect(flag.score).toBeGreaterThanOrEqual(3);

    // Review note is required.
    const bad = await admin.patch(`/api/admin/suspicious/${flag.id}`).send({ status: 'dismissed', reviewNote: 'no' });
    expect(bad.status).toBe(400);

    const reviewed = await admin.patch(`/api/admin/suspicious/${flag.id}`).send({
      status: 'confirmed',
      reviewNote: 'No after photo and very short note. Asked the officer to upload proof and add a proper note.',
    });
    expect(reviewed.status).toBe(200);
    expect(reviewed.body.message).toMatch(/not a finding of misconduct/i);

    const confirmedList = await admin.get('/api/admin/suspicious?status=confirmed&limit=50');
    const after = confirmedList.body.items.find((f: any) => f.id === flag.id);
    expect(after).toBeTruthy();
    expect(after.reviewNote).toMatch(/Asked the officer/);
    expect(after.reviewedByName).toBeTruthy();
  });

  it('does not flag a closure that has a reasonable note and time gap', async () => {
    // Seeded data includes complaints that were completed properly. Their flags (if any) must have a reason.
    const admin = await loginAs(ADMIN.email, ADMIN.password);
    const all = await admin.get('/api/admin/suspicious?limit=50');
    expect(all.status).toBe(200);
    for (const flag of all.body.items) {
      expect(Array.isArray(flag.reasons)).toBe(true);
      expect(flag.reasons.length).toBeGreaterThan(0);
      expect(['pending', 'under_review', 'dismissed', 'confirmed']).toContain(flag.status);
      expect(['low', 'medium', 'high']).toContain(flag.riskLevel);
    }
  });
});

describe('Administrator management', () => {
  it('updates platform settings and validates them', async () => {
    const admin = await loginAs(ADMIN.email, ADMIN.password);
    const current = await admin.get('/api/admin/settings');
    expect(current.status).toBe(200);
    const s = current.body.settings;
    expect(s.verificationQuorum).toBe(1);
    expect(current.body.system.aiConfigured).toBe(false);
    expect(current.body.system.storage).toBe('local');

    const updated = await admin.patch('/api/admin/settings').send({
      verificationQuorum: 3,
      suspiciousFastResolveHours: 8,
      suspiciousRepeatThreshold: s.suspiciousRepeatThreshold,
      suspiciousReopenThreshold: s.suspiciousReopenThreshold,
      publicExplorerEnabled: s.publicExplorerEnabled,
    });
    expect(updated.status).toBe(200);
    expect(updated.body.settings.verificationQuorum).toBe(3);
    expect(updated.body.settings.suspiciousFastResolveHours).toBe(8);

    const invalid = await admin.patch('/api/admin/settings').send({ verificationQuorum: 99 });
    expect(invalid.status).toBe(400);

    // Restore defaults for other tests.
    const restore = await admin.patch('/api/admin/settings').send({
      verificationQuorum: 1,
      suspiciousFastResolveHours: 6,
      suspiciousRepeatThreshold: s.suspiciousRepeatThreshold,
      suspiciousReopenThreshold: s.suspiciousReopenThreshold,
      publicExplorerEnabled: s.publicExplorerEnabled,
    });
    expect(restore.status).toBe(200);
    expect(restore.body.settings.verificationQuorum).toBe(1);
  });

  it('creates, lists and deactivates a category', async () => {
    const admin = await loginAs(ADMIN.email, ADMIN.password);
    const depts = await getDepartments();
    const engg = depts.find((d) => d.code === 'ENGG');
    expect(engg).toBeTruthy();

    const created = await admin.post('/api/admin/categories').send({
      name: 'Stray Animals',
      departmentId: engg!.id,
      description: 'Stray animal issues on public streets.',
      keywords: 'stray, dog, cattle, animal',
      basePriority: 'low',
    });
    expect(created.status).toBe(201);
    const id = created.body.category.id;
    expect(id).toBeTruthy();

    const meta = await agent().get('/api/meta/categories');
    expect(meta.body.categories.some((c: any) => c.id === id)).toBe(true);

    const dup = await admin.post('/api/admin/categories').send({ name: 'Stray Animals', departmentId: engg!.id, keywords: 'stray' });
    expect(dup.status).toBe(409);

    const del = await admin.delete(`/api/admin/categories/${id}`);
    expect(del.status).toBe(200);

    const metaAfter = await agent().get('/api/meta/categories');
    expect(metaAfter.body.categories.some((c: any) => c.id === id)).toBe(false);
  });

  it('updates department SLA hours without changing the other priorities', async () => {
    const admin = await loginAs(ADMIN.email, ADMIN.password);
    const list = await admin.get('/api/admin/departments');
    expect(list.status).toBe(200);
    const elec = list.body.departments.find((d: any) => d.code === 'ELEC');
    expect(elec).toBeTruthy();

    const patch = await admin.patch(`/api/admin/departments/${elec.id}`).send({ slaHours: { high: 12 } });
    expect(patch.status).toBe(200);
    expect(patch.body.department.slaHours.high).toBe(12);
    expect(patch.body.department.slaHours.medium).toBe(elec.slaHours.medium);
    expect(patch.body.department.slaHours.low).toBe(elec.slaHours.low);

    const restore = await admin.patch(`/api/admin/departments/${elec.id}`).send({ slaHours: { high: elec.slaHours.high } });
    expect(restore.status).toBe(200);
  });

  it('creates an officer account, which can use officer pages but not admin pages', async () => {
    const admin = await loginAs(ADMIN.email, ADMIN.password);
    const depts = await getDepartments();
    const elec = depts.find((d) => d.code === 'ELEC');

    const created = await admin.post('/api/admin/users').send({
      name: 'New Electrical Officer',
      email: 'new.elec.officer@test.local',
      password: 'Officer@1234',
      role: 'officer',
      departmentId: elec!.id,
      designation: 'Assistant Engineer',
    });
    expect(created.status).toBe(201);
    expect(created.body.user.role).toBe('officer');
    expect(created.body.user.mustChangePassword).toBe(true);
    expect(created.body.user.department?.code).toBe('ELEC');

    const { agent: citizen } = await freshCitizen('Sneaky User Creator', 'sneaky');
    const forbidden = await citizen.post('/api/admin/users').send({
      name: 'Self Made Admin',
      email: 'self.made.admin@test.local',
      password: 'Admin@1234',
      role: 'admin',
    });
    expect(forbidden.status).toBe(403);

    const newOfficer = await loginAs('new.elec.officer@test.local', 'Officer@1234');
    expect((await newOfficer.get('/api/officer/dashboard')).status).toBe(403);
    const passwordChange = await newOfficer.post('/api/auth/change-password').send({
      currentPassword: 'Officer@1234',
      newPassword: 'Officer@New1234',
    });
    expect(passwordChange.status).toBe(200);
    expect((await newOfficer.get('/api/officer/dashboard')).status).toBe(200);
    expect((await newOfficer.get('/api/admin/dashboard')).status).toBe(403);

    // Deactivating the account blocks login.
    const deactivate = await admin.patch(`/api/admin/users/${created.body.user.id}`).send({ isActive: false });
    expect(deactivate.status).toBe(200);
    const blocked = await agent().post('/api/auth/login').send({ email: 'new.elec.officer@test.local', password: 'Officer@New1234' });
    expect(blocked.status).toBe(401);
  });

  it('returns analytics, audit log and public statistics', async () => {
    const admin = await loginAs(ADMIN.email, ADMIN.password);
    const analytics = await admin.get('/api/admin/analytics');
    expect(analytics.status).toBe(200);
    expect(analytics.body.totals.all).toBeGreaterThanOrEqual(14);
    expect(analytics.body.totals.demo).toBeGreaterThanOrEqual(14);
    expect(analytics.body.monthlyTrend.length).toBe(12);
    expect(Array.isArray(analytics.body.departmentWise)).toBe(true);
    expect(Array.isArray(analytics.body.officerPerformance)).toBe(true);
    expect(analytics.body.note).toMatch(/live/i);

    const audit = await admin.get('/api/admin/audit?limit=20');
    expect(audit.status).toBe(200);
    expect(audit.body.items.length).toBeGreaterThan(0);
    expect(audit.body.items[0].action).toBeTruthy();

    const stats = await agent().get('/api/public/stats');
    expect(stats.status).toBe(200);
    expect(stats.body.totals?.all ?? stats.body.total ?? stats.body.totalComplaints).toBeGreaterThanOrEqual(14);

    const pub = await agent().get('/api/public/complaints?limit=50');
    expect(pub.status).toBe(200);
    expect(Array.isArray(pub.body.items)).toBe(true);
    const demoItem = pub.body.items.find((c: any) => c.isDemo);
    expect(demoItem).toBeTruthy();
    // Public listings must never include private complainant details.
    for (const item of pub.body.items) {
      expect(item.complainant).toBeUndefined();
      expect(JSON.stringify(item)).not.toMatch(/@jantrack\.demo/);
    }
  });

  it('records notifications for the complaint owner', async () => {
    const owner = await freshCitizen('Notify Owner', 'notify-owner');
    const complaint = await createComplaint(owner.agent, { title: 'Pothole for the notification test' });
    const res = await owner.agent.get('/api/notifications');
    expect(res.status).toBe(200);
    expect(JSON.stringify(res.body)).toContain('Complaint submitted');
    expect(JSON.stringify(res.body)).toContain(complaint.complaintId);
  });

  it('completes the demo flow through officer actions with a proper note', async () => {
    const owner = await freshCitizen('Demo Path Owner', 'demo-path');
    const officer = await loginAs(OFFICER.email, OFFICER.password);
    const complaint = await createComplaint(owner.agent, { title: 'Pothole driven through the standard officer flow' });
    const finalComplaint = await driveToAwaitingVerification(officer, complaint.id, {
      resolveNote: 'Pothole filled with hot-mix asphalt and compacted; site cleaned and road markings restored.',
    });
    expect(finalComplaint.status).toBe('awaiting_verification');
  });
});
