import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Types } from 'mongoose';
import { User } from '../../src/models/User';
import { Complaint } from '../../src/models/Complaint';
import { Verification } from '../../src/models/Verification';
import { VerificationCycle } from '../../src/models/VerificationCycle';
import { ResidenceVerification } from '../../src/models/ResidenceVerification';
import { Locality } from '../../src/models/Locality';
import { migrateV2Locality } from '../../src/db/migrateV2Locality';
import {
  ADMIN,
  OFFICER,
  agent,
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

async function patchSettings(admin: any, patch: Record<string, unknown>) {
  const res = await admin.patch('/api/admin/settings').send(patch);
  expect(res.status).toBe(200);
  return res.body.settings;
}

async function localityByName(name: string) {
  const res = await agent().get(`/api/meta/localities?q=${encodeURIComponent(name)}`);
  expect(res.status).toBe(200);
  return res.body.localities.find((l: any) => l.name === name);
}

describe('P1-T2 localities, registration and profile validation', () => {
  it('lists active localities publicly', async () => {
    const res = await agent().get('/api/meta/localities');
    expect(res.status).toBe(200);
    expect(res.body.localities.length).toBeGreaterThanOrEqual(12);
    expect(res.body.localities[0]).toHaveProperty('id');
    expect(res.body.localities[0]).not.toHaveProperty('boundary');
  });

  it('requires a valid active locality at registration and rejects free text that matches nothing', async () => {
    const bad = await agent().post('/api/auth/register').send({
      name: 'Bad Locality User',
      email: `bad.loc.${Date.now()}@test.local`,
      password: 'Citizen@1234',
      area: 'Some Made Up Place 999',
      acceptTerms: true,
    });
    expect(bad.status).toBe(400);
    expect(bad.body.error?.code).toBe('INVALID_LOCALITY');

    const missing = await agent().post('/api/auth/register').send({
      name: 'No Locality User',
      email: `no.loc.${Date.now()}@test.local`,
      password: 'Citizen@1234',
    });
    expect(missing.status).toBe(400);

    const indiranagar = await localityByName('Indiranagar');
    const ok = await agent().post('/api/auth/register').send({
      name: 'Good Locality User',
      email: `good.loc.${Date.now()}@test.local`,
      password: 'Citizen@1234',
      localityId: indiranagar.id,
      acceptTerms: true,
    });
    expect(ok.status).toBe(201);
    expect(ok.body.user.address.localityId).toBe(indiranagar.id);
    expect(ok.body.user.address.area).toBe('Indiranagar');
    expect(ok.body.user.residenceStatus).toBe('unverified');
  });

  it('ignores arbitrary free-text area edits in profile and only changes locality through a valid localityId', async () => {
    const owner = await freshCitizen('Profile Locality User', 'profile-loc', 'Indiranagar');
    const before = await owner.agent.patch('/api/auth/profile').send({
      name: 'Profile Locality User',
      phone: '',
      address: { area: 'Gomti Nagar', line: 'New line' },
    });
    expect(before.status).toBe(200);
    expect(before.body.user.address.area).toBe('Indiranagar');
    expect(before.body.user.address.localityId).toBeTruthy();

    const cross = await owner.agent.get('/api/complaints/area?area=Gomti%20Nagar');
    expect(cross.status).toBe(403);

    const koramangala = await localityByName('Koramangala');
    const changed = await owner.agent.patch('/api/auth/profile').send({
      name: 'Profile Locality User',
      phone: '',
      address: { localityId: koramangala.id },
    });
    expect(changed.status).toBe(200);
    expect(changed.body.user.address.localityId).toBe(koramangala.id);
    expect(changed.body.user.address.area).toBe('Koramangala');

    const invalid = await owner.agent.patch('/api/auth/profile').send({
      name: 'Profile Locality User',
      phone: '',
      address: { localityId: new Types.ObjectId().toString() },
    });
    expect(invalid.status).toBe(400);

    // Existing votes/complaints are not moved by profile changes.
    const oldArea = await owner.agent.get('/api/complaints/area?area=Koramangala');
    expect(oldArea.status).toBe(200);
  });

  it('restricts residence-check endpoints to citizen accounts', async () => {
    const admin = await loginAs(ADMIN.email, ADMIN.password);
    const status = await admin.get('/api/auth/residence');
    expect(status.status).toBe(403);
    const request = await admin.post('/api/auth/residence/request').send({});
    expect(request.status).toBe(403);
  });

  it('resets residence approval and closes pending checks when a citizen changes locality', async () => {
    const koramangala = await localityByName('Koramangala');

    const approved = await freshCitizen('Approved Residence Change', 'approved-residence-change', 'Indiranagar');
    await User.updateOne({ _id: new Types.ObjectId(approved.user.id) }, { $set: { residenceStatus: 'verified' } });
    const changedApproved = await approved.agent.patch('/api/auth/profile').send({
      name: 'Approved Residence Change',
      phone: '',
      address: { localityId: koramangala.id },
    });
    expect(changedApproved.status).toBe(200);
    expect(changedApproved.body.user.address.localityId).toBe(koramangala.id);
    expect(changedApproved.body.user.residenceStatus).toBe('unverified');

    const pending = await freshCitizen('Pending Residence Change', 'pending-residence-change', 'Indiranagar');
    const pendingRow = await ResidenceVerification.create({
      user: new Types.ObjectId(pending.user.id),
      status: 'pending',
      note: 'Pending check for the original locality.',
      requestedAt: new Date(),
    });
    await User.updateOne({ _id: new Types.ObjectId(pending.user.id) }, { $set: { residenceStatus: 'pending' } });

    const changedPending = await pending.agent.patch('/api/auth/profile').send({
      name: 'Pending Residence Change',
      phone: '',
      address: { localityId: koramangala.id },
    });
    expect(changedPending.status).toBe(200);
    expect(changedPending.body.user.residenceStatus).toBe('unverified');
    const closed = await ResidenceVerification.findById(pendingRow._id).lean();
    expect(closed?.status).toBe('rejected');
    expect(closed?.decisionNote).toMatch(/locality changed/i);
  });

  it('supports admin locality CRUD and deactivation without deleting data', async () => {
    const admin = await loginAs(ADMIN.email, ADMIN.password);
    const created = await admin.post('/api/admin/localities').send({
      name: `Pilot Ward ${Date.now()}`,
      district: 'Lucknow',
      state: 'Uttar Pradesh',
      pincodes: '226099',
      center: { lat: 26.85, lng: 81.0 },
    });
    expect(created.status).toBe(201);
    const id = created.body.locality.id;

    const patched = await admin.patch(`/api/admin/localities/${id}`).send({ name: `${created.body.locality.name} Ext` });
    expect(patched.status).toBe(200);
    expect(patched.body.locality.name).toMatch(/Ext$/);

    const deactivated = await admin.delete(`/api/admin/localities/${id}`);
    expect(deactivated.status).toBe(200);
    const doc = await Locality.findById(id).lean();
    expect((doc as any).isActive).toBe(false);
    expect(doc).toBeTruthy();

    // Inactive localities cannot be selected for new complaints or registrations.
    const owner = await freshCitizen('Inactive Locality User', 'inactive-loc', 'Indiranagar');
    const res = await owner.agent.patch('/api/auth/profile').send({
      name: 'Inactive Locality User',
      phone: '',
      address: { localityId: id },
    });
    expect(res.status).toBe(400);
  });
});

describe('P1-T2 residence verification flow', () => {
  it('keeps residence records separate while enforcing complainant-only repair verification', async () => {
    const admin = await loginAs(ADMIN.email, ADMIN.password);
    await patchSettings(admin, { verificationEligibility: 'verified' });

    const owner = await freshCitizen('Residence Owner', 'res-owner', 'Indiranagar');
    const neighbour = await freshCitizen('Residence Neighbour', 'res-neighbour', 'Indiranagar');
    const officer = await loginAs(OFFICER.email, OFFICER.password);
    const complaint = await createComplaint(owner.agent, { title: 'Residence eligibility complaint' });
    await driveToAwaitingVerification(officer, complaint.id);

    // A same-locality neighbour cannot verify another citizen's complaint.
    const denied = await neighbour.agent.post(`/api/complaints/${complaint.id}/verify`).send({ decision: 'verified' });
    expect(denied.status).toBe(403);
    expect(denied.body.error?.code).toBe('NOT_COMPLAINANT');

    const requested = await neighbour.agent.post('/api/auth/residence/request').send({ note: 'Local volunteer can confirm.' });
    expect(requested.status).toBe(201);
    expect(requested.body.request.status).toBe('pending');

    const dup = await neighbour.agent.post('/api/auth/residence/request').send({});
    expect(dup.status).toBe(409);

    const status = await neighbour.agent.get('/api/auth/residence');
    expect(status.status).toBe(200);
    expect(status.body.status).toBe('pending');
    expect(status.body.history.length).toBeGreaterThan(0);

    const pending = await admin.get('/api/admin/residence-verifications?status=pending');
    expect(pending.status).toBe(200);
    const row = pending.body.items.find((r: any) => r.user?.id === neighbour.user.id);
    expect(row).toBeTruthy();

    const approved = await admin.patch(`/api/admin/residence-verifications/${row.id}`).send({
      action: 'approve',
      note: 'Confirmed by local ward volunteer.',
    });
    expect(approved.status).toBe(200);

    const stillDenied = await neighbour.agent.post(`/api/complaints/${complaint.id}/verify`).send({ decision: 'verified' });
    expect(stillDenied.status).toBe(403);
    expect(stillDenied.body.error?.code).toBe('NOT_COMPLAINANT');

    const ownerVote = await owner.agent.post(`/api/complaints/${complaint.id}/verify`).send({ decision: 'verified' });
    expect(ownerVote.status).toBe(200);
    expect(ownerVote.body.complaint.status).toBe('citizen_verified');

    // Revoke keeps history and removes eligibility.
    const approvedRow = await agent(); // placeholder to keep imports tidy
    void approvedRow;
    const history = await neighbour.agent.get('/api/auth/residence');
    const verifiedRow = await Locality.db.model('ResidenceVerification').findOne({
      user: new Types.ObjectId(neighbour.user.id),
      status: 'verified',
    });
    const revoked = await admin.patch(`/api/admin/residence-verifications/${String((verifiedRow as any)._id)}`).send({
      action: 'revoke',
      note: 'Pilot audit found the check was recorded for the wrong person.',
    });
    expect(revoked.status).toBe(200);
    const after = await neighbour.agent.get('/api/auth/residence');
    expect(after.body.status).toBe('unverified');
    expect(after.body.history.length).toBeGreaterThan(history.body.history.length);

    await patchSettings(admin, { verificationEligibility: 'registered' });
  });
});

describe('P1-T2 idempotent locality migration on fixture data', () => {
  it('maps unmapped records, migrates legacy votes, creates cycles, and is idempotent', async () => {
    const admin = await loginAs(ADMIN.email, ADMIN.password);
    await patchSettings(admin, { verificationQuorum: 1 });

    // Create fixture records: one citizen and complaint with area text only.
    const owner = await freshCitizen('Migration Owner', 'mig-owner', 'Indiranagar');
    const complaint = await createComplaint(owner.agent, {
      title: 'Migration fixture complaint',
      area: 'Indiranagar',
    });
    await User.collection.updateOne(
      { _id: new Types.ObjectId(owner.user.id) },
      { $unset: { 'address.localityId': '' } }
    );
    await Complaint.collection.updateOne(
      { _id: new Types.ObjectId(complaint.id) },
      { $unset: { 'location.localityId': '' } }
    );
    // Add a legacy `rejected` vote and remove any cycle for this complaint.
    await Verification.create({
      complaint: new Types.ObjectId(complaint.id),
      citizen: new Types.ObjectId(owner.user.id),
      round: 1,
      decision: 'rejected',
      comment: 'Legacy rejected vote for migration fixture.',
      isComplainant: true,
    });
    await VerificationCycle.deleteMany({ complaint: new Types.ObjectId(complaint.id) });

    const first = await migrateV2Locality();
    expect(first.usersMapped).toBeGreaterThanOrEqual(1);
    expect(first.complaintsMapped).toBeGreaterThanOrEqual(1);
    expect(first.rejectedVotesMigrated).toBeGreaterThanOrEqual(1);
    expect(first.cyclesCreated).toBeGreaterThanOrEqual(1);

    const mappedUser = await User.findById(owner.user.id).lean();
    const mappedComplaint = await Complaint.findById(complaint.id).lean();
    expect((mappedUser as any).address.localityId).toBeTruthy();
    expect((mappedComplaint as any).location.localityId).toBeTruthy();
    expect(await Verification.countDocuments({ decision: 'rejected' })).toBe(0);

    const second = await migrateV2Locality();
    expect(second.usersMapped).toBe(0);
    expect(second.complaintsMapped).toBe(0);
    expect(second.rejectedVotesMigrated).toBe(0);
    expect(second.cyclesCreated).toBe(0);
    expect(second.usersUnmapped.length).toBe(first.usersUnmapped.length);

    // Unmatched user is reported, not guessed.
    const strayEmail = `unmapped.${Date.now()}@test.local`;
    const stray = await User.create({
      name: 'Unmapped Resident',
      email: strayEmail,
      passwordHash: 'x',
      role: 'citizen',
      address: { area: 'Unknown Village' },
    });
    const third = await migrateV2Locality({ dryRun: true });
    expect(third.usersUnmapped.some((u) => u.email === strayEmail)).toBe(true);
    const strayAfter = await User.findById(stray._id).lean();
    expect((strayAfter as any).address.localityId).toBeFalsy();
    await patchSettings(admin, { verificationQuorum: 1 });
  });
});
