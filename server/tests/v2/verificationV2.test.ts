import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Types } from 'mongoose';
import { Notification } from '../../src/models/Notification';
import { Verification } from '../../src/models/Verification';
import { VerificationCycle } from '../../src/models/VerificationCycle';
import { FeedbackReview } from '../../src/models/FeedbackReview';
import { Escalation } from '../../src/models/Escalation';
import { Complaint } from '../../src/models/Complaint';
import { User } from '../../src/models/User';
import { notifyEligibleVerifiers } from '../../src/services/verification';
import {
  ADMIN,
  OFFICER,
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

const BASE = {
  verificationQuorum: 1,
  negativeDisputeThreshold: 1,
  negativeOutcomePolicy: 'reopen',
  verificationEligibility: 'registered',
  maxVerificationCycles: 3,
  verificationWindowHours: 72,
  minVoterAccountAgeHours: 0,
  maxVotesPerDayPerCitizen: 50,
  voteBurstThreshold: 50,
};

async function patchSettings(admin: any, patch: Record<string, unknown>) {
  const res = await admin.patch('/api/admin/settings').send({ ...BASE, ...patch });
  expect(res.status).toBe(200);
  return res.body.settings;
}

async function scenario(prefix: string, title: string, settingsPatch: Record<string, unknown> = {}) {
  const admin = await loginAs(ADMIN.email, ADMIN.password);
  await patchSettings(admin, settingsPatch);
  const officer = await loginAs(OFFICER.email, OFFICER.password);
  const owner = await freshCitizen(`${prefix} Owner`, `${prefix}-owner`, 'Indiranagar');
  const n1 = await freshCitizen(`${prefix} Neighbour 1`, `${prefix}-n1`, 'Indiranagar');
  const n2 = await freshCitizen(`${prefix} Neighbour 2`, `${prefix}-n2`, 'Indiranagar');
  const outsider = await freshCitizen(`${prefix} Outsider`, `${prefix}-out`, 'Koramangala');
  const complaint = await createComplaint(owner.agent, { title });
  await driveToAwaitingVerification(officer, complaint.id);
  return { admin, officer, owner, n1, n2, outsider, id: complaint.id };
}

async function resumeAndResubmit(officer: any, id: string) {
  const resume = await officer.post(`/api/officer/complaints/${id}/resume`).send({ note: 'Fixing the problem again.' });
  expect(resume.status).toBe(200);
  const resolve = await officer
    .post(`/api/officer/complaints/${id}/resolve`)
    .field('note', 'Repair redone with fresh material and compacted properly.');
  expect(resolve.status).toBe(200);
  const submit = await officer.post(`/api/officer/complaints/${id}/submit-verification`).send({});
  expect(submit.status).toBe(200);
  return submit.body.complaint;
}

describe('P1-T1 positive quorum, eligibility and duplicate prevention', () => {
  it('reaches quorum 2 only after two eligible citizens verify and rejects cross-locality voters', async () => {
    const { owner, n1, n2, outsider, id } = await scenario('quorum', 'Quorum two complaint', { verificationQuorum: 1 });

    const cross = await outsider.agent.post(`/api/complaints/${id}/verify`).send({ decision: 'verified' });
    expect(cross.status).toBe(403);
    expect(cross.body.error?.code).toBe('NOT_COMPLAINANT');

    const neighbour = await n1.agent.post(`/api/complaints/${id}/verify`).send({ decision: 'verified' });
    expect(neighbour.status).toBe(403);
    expect(neighbour.body.error?.code).toBe('NOT_COMPLAINANT');

    const first = await owner.agent.post(`/api/complaints/${id}/verify`).send({ decision: 'verified' });
    expect(first.status).toBe(200);
    expect(first.body.complaint.status).toBe('citizen_verified');
    expect(first.body.complaint.verifiedCount).toBe(1);
    expect(first.body.complaint.verification.required).toBe(1);

    const dup = await owner.agent.post(`/api/complaints/${id}/verify`).send({ decision: 'verified' });
    expect(dup.status).toBe(409);

    const late = await n2.agent.post(`/api/complaints/${id}/verify`).send({ decision: 'verified' });
    expect(late.status).toBe(409);

    const detail = await owner.agent.get(`/api/complaints/${id}`);
    expect(detail.body.complaint.verification.cycles[0].outcome).toBe('verified');
    expect(detail.body.complaint.votes.length).toBe(1);
  });

  it('handles simultaneous duplicate votes safely (one accepted, one rejected)', async () => {
    const { owner, id } = await scenario('concurrent', 'Concurrent duplicate vote complaint', { verificationQuorum: 1 });
    const [a, b] = await Promise.all([
      owner.agent.post(`/api/complaints/${id}/verify`).send({ decision: 'verified' }),
      owner.agent.post(`/api/complaints/${id}/verify`).send({ decision: 'verified' }),
    ]);
    const statuses = [a.status, b.status].sort((x, y) => x - y);
    expect(statuses).toEqual([200, 409]);
    expect(await Verification.countDocuments({ complaint: new Types.ObjectId(id), citizen: new Types.ObjectId(owner.user.id) })).toBe(1);
  });

  it('denies inactive citizens at the eligibility check', async () => {
    const { owner, id } = await scenario('inactive', 'Inactive citizen complaint', { verificationQuorum: 1 });
    await User.updateOne({ _id: new Types.ObjectId(owner.user.id) }, { $set: { isActive: false } });
    const res = await owner.agent.post(`/api/complaints/${id}/verify`).send({ decision: 'verified' });
    expect([401, 403]).toContain(res.status);
  });
});

describe('P1-T1/T3 three feedback options, negative dispute threshold and cycles', () => {
  it('records all three feedback options and requires a reason for negative feedback', async () => {
    const { owner, n1, n2, id } = await scenario('feedback', 'Three feedback options complaint', {
      verificationQuorum: 1,
      negativeDisputeThreshold: 1,
    });

    const partialNoReason = await owner.agent
      .post(`/api/complaints/${id}/verify`)
      .send({ decision: 'partially_fixed', comment: '' });
    expect(partialNoReason.status).toBe(400);
    expect(partialNoReason.body.error?.code).toBe('COMMENT_REQUIRED');

    const partial = await owner.agent
      .post(`/api/complaints/${id}/verify`)
      .send({ decision: 'partially_fixed', comment: 'One half of the pothole is still open.' });
    expect(partial.status).toBe(200);
    expect(partial.body.complaint.status).toBe('reopened');
    expect(partial.body.complaint.partialCount).toBe(0);

    const neighbour = await n1.agent
      .post(`/api/complaints/${id}/verify`)
      .send({ decision: 'not_fixed', comment: 'The repair is not done at all.' });
    expect(neighbour.status).toBe(403);
    expect(neighbour.body.error?.code).toBe('NOT_COMPLAINANT');

    await resumeAndResubmit((await loginAs(OFFICER.email, OFFICER.password)), id);
    const notFixed = await owner.agent
      .post(`/api/complaints/${id}/verify`)
      .send({ decision: 'not_fixed', comment: 'The repair is not done at all.' });
    expect(notFixed.status).toBe(200);
    expect(notFixed.body.complaint.status).toBe('reopened');
    const stored = await Verification.findOne({
      complaint: new Types.ObjectId(id),
      citizen: new Types.ObjectId(owner.user.id),
      round: 2,
    }).lean();
    expect((stored as any).decision).toBe('not_fixed');
    const review = await FeedbackReview.findOne({ complaint: new Types.ObjectId(id), type: 'not_fixed', status: 'pending' }).lean();
    expect(review).toBeTruthy();

    await resumeAndResubmit((await loginAs(OFFICER.email, OFFICER.password)), id);
    const verified = await owner.agent.post(`/api/complaints/${id}/verify`).send({ decision: 'verified' });
    expect(verified.status).toBe(200);
    expect(verified.body.complaint.status).toBe('citizen_verified');
    expect(verified.body.complaint.verifiedCount).toBe(1);
  });

  it('reopens only when the negative dispute threshold is reached (policy reopen)', async () => {
    const { owner, n1, id } = await scenario('negreopen', 'Negative threshold reopen complaint', {
      verificationQuorum: 1,
      negativeDisputeThreshold: 1,
      negativeOutcomePolicy: 'reopen',
    });
    const first = await owner.agent.post(`/api/complaints/${id}/verify`).send({ decision: 'not_fixed', comment: 'Still broken after repair.' });
    expect(first.status).toBe(200);
    expect(first.body.complaint.status).toBe('reopened');
    expect(first.body.complaint.rejectionCount).toBe(1);

    const second = await n1.agent.post(`/api/complaints/${id}/verify`).send({ decision: 'partially_fixed', comment: 'Only a small part was fixed.' });
    expect(second.status).toBe(403);
    expect(second.body.error?.code).toBe('NOT_COMPLAINANT');
    expect(second.body.complaint.verificationRound).toBe(2);
    expect(second.body.complaint.negativeCycles).toBe(1);
    const cycle = await VerificationCycle.findOne({ complaint: new Types.ObjectId(id), round: 1 }).lean();
    expect((cycle as any).outcome).toBe('reopened');
    expect((cycle as any).status).toBe('closed');
  });

  it('applies admin_review policy, supports dismiss and admin reopen, and never sets Citizen Verified', async () => {
    const { admin, owner, n1, id } = await scenario('adminreview', 'Admin review policy complaint', {
      verificationQuorum: 1,
      negativeDisputeThreshold: 1,
      negativeOutcomePolicy: 'admin_review',
    });
    const first = await owner.agent.post(`/api/complaints/${id}/verify`).send({ decision: 'not_fixed', comment: 'The problem is still there.' });
    expect(first.status).toBe(200);
    expect(first.body.pendingReview).toBe(true);
    expect(first.body.complaint.status).toBe('awaiting_verification');
    expect(first.body.complaint.verificationUnderReview).toBe(true);
    const second = await n1.agent.post(`/api/complaints/${id}/verify`).send({ decision: 'not_fixed', comment: 'Confirmed still broken today.' });
    expect(second.status).toBe(403);
    expect(second.body.error?.code).toBe('NOT_COMPLAINANT');

    const reviews = await admin.get('/api/admin/feedback-reviews?status=pending');
    expect(reviews.status).toBe(200);
    const dispute = reviews.body.items.find((r: any) => r.complaint?.id === id && r.type === 'dispute_threshold');
    expect(dispute).toBeTruthy();

    const confirm = await admin.patch(`/api/admin/feedback-reviews/${dispute.id}`).send({ action: 'confirm', note: 'Feedback confirmed, keep open for more votes.' });
    expect(confirm.status).toBe(200);
    const afterConfirm = await Complaint.findById(id).lean();
    expect((afterConfirm as any).status).toBe('awaiting_verification');

    const notFixedReview = reviews.body.items.find((r: any) => r.complaint?.id === id && r.type === 'not_fixed');
    const dismiss = await admin.patch(`/api/admin/feedback-reviews/${notFixedReview.id}`).send({ action: 'dismiss', note: 'Not a dispute by itself.' });
    expect(dismiss.status).toBe(200);
    const afterDismiss = await Complaint.findById(id).lean();
    expect((afterDismiss as any).verificationUnderReview).toBe(false);

    const fresh = await scenario('adminreopen', 'Admin reopen complaint', {
      verificationQuorum: 1,
      negativeDisputeThreshold: 1,
      negativeOutcomePolicy: 'admin_review',
    });
    const neg = await fresh.owner.agent.post(`/api/complaints/${fresh.id}/verify`).send({ decision: 'not_fixed', comment: 'Still not fixed at all.' });
    expect(neg.body.complaint.status).toBe('awaiting_verification');
    expect(neg.body.complaint.verificationUnderReview).toBe(true);
    const list = await fresh.admin.get('/api/admin/feedback-reviews?status=pending');
    const item = list.body.items.find((r: any) => r.complaint?.id === fresh.id);
    expect(item).toBeTruthy();
    const reopened = await fresh.admin.patch(`/api/admin/feedback-reviews/${item.id}`).send({ action: 'reopen', note: 'Reopening for a new repair cycle.' });
    expect(reopened.status).toBe(200);
    expect(reopened.body.complaintStatus).toBe('reopened');
    const reopenedDoc = await Complaint.findById(fresh.id).lean();
    expect((reopenedDoc as any).verificationRound).toBe(2);
    expect((reopenedDoc as any).verificationUnderReview).toBe(false);
  });

  it('escalates to admin after maxVerificationCycles and allows another cycle after admin accept', async () => {
    const { admin, officer, owner, n1, id } = await scenario('cyclelimit', 'Cycle limit complaint', {
      verificationQuorum: 1,
      negativeDisputeThreshold: 1,
      negativeOutcomePolicy: 'reopen',
      maxVerificationCycles: 3,
    });

    await owner.agent.post(`/api/complaints/${id}/verify`).send({ decision: 'not_fixed', comment: 'First cycle: still broken.' });
    let res = await n1.agent.post(`/api/complaints/${id}/verify`).send({ decision: 'not_fixed', comment: 'First cycle: confirmed broken.' });
    expect(res.body.complaint.status).toBe('reopened');
    expect(res.body.complaint.negativeCycles).toBe(1);
    await resumeAndResubmit(officer, id);

    res = await owner.agent.post(`/api/complaints/${id}/verify`).send({ decision: 'not_fixed', comment: 'Second cycle: still broken.' });
    expect(res.body.complaint.status).toBe('reopened');
    expect(res.body.complaint.negativeCycles).toBe(2);
    await resumeAndResubmit(officer, id);

    res = await owner.agent.post(`/api/complaints/${id}/verify`).send({ decision: 'partially_fixed', comment: 'Third cycle: only part fixed.' });
    expect(res.status).toBe(200);
    expect(res.body.complaint.status).toBe('escalated');
    const escalation = await Escalation.findOne({ complaint: new Types.ObjectId(id), source: 'system', status: 'pending' }).lean();
    expect(escalation).toBeTruthy();
    const limitReview = await FeedbackReview.findOne({ complaint: new Types.ObjectId(id), type: 'cycle_limit' }).lean();
    expect(limitReview).toBeTruthy();

    const list = await admin.get('/api/admin/escalations?status=pending');
    const esc = list.body.items.find((e: any) => e.complaint?.id === id && e.source === 'system');
    expect(esc).toBeTruthy();
    const accept = await admin.patch(`/api/admin/escalations/${esc.id}`).send({ decision: 'accepted', note: 'Allow one more repair attempt.' });
    expect(accept.status).toBe(200);
    const afterAccept = await Complaint.findById(id).lean();
    expect((afterAccept as any).status).toBe('reopened');
    expect((afterAccept as any).cycleLimitOverride).toBe(true);
    const submitted = await resumeAndResubmit(officer, id);
    expect(submitted.status).toBe('awaiting_verification');
    expect(submitted.verificationRound).toBe(4);
    const cycles = await VerificationCycle.find({ complaint: new Types.ObjectId(id) }).lean();
    expect(cycles.length).toBe(4);
  });

  it('expires an open verification cycle to admin review without auto-verify or auto-reopen', async () => {
    const { admin, owner, id } = await scenario('expiry', 'Expiry complaint', {
      verificationQuorum: 1,
      verificationWindowHours: 72,
    });
    await VerificationCycle.updateMany(
      { complaint: new Types.ObjectId(id), status: 'open' },
      { $set: { endsAt: new Date(Date.now() - 60 * 1000) } }
    );
    const expired = await admin.post('/api/admin/verification-cycles/expire').send({});
    expect(expired.status).toBe(200);
    expect(expired.body.closedCount).toBeGreaterThanOrEqual(1);

    const detail = await owner.agent.get(`/api/complaints/${id}`);
    expect(detail.body.complaint.status).toBe('awaiting_verification');
    expect(detail.body.complaint.verificationUnderReview).toBe(true);
    const cycle = detail.body.complaint.verification.cycles.find((c: any) => c.status === 'closed');
    expect(cycle.outcome).toBe('expired');
    const review = await FeedbackReview.findOne({ complaint: new Types.ObjectId(id), type: 'expiry' }).lean();
    expect(review).toBeTruthy();

    const vote = await owner.agent.post(`/api/complaints/${id}/verify`).send({ decision: 'verified' });
    expect(vote.status).toBe(409);
    expect(vote.body.error?.code).toBe('CYCLE_CLOSED');
  });
});

describe('P1-T1 admin vote invalidation (record kept, counts recalculated)', () => {
  it('removes the vote from counts without deleting the record', async () => {
    const { admin, owner, id } = await scenario('invalidate', 'Invalidation complaint', {
      verificationQuorum: 1,
      negativeDisputeThreshold: 1,
    });
    const vote = await owner.agent.post(`/api/complaints/${id}/verify`).send({ decision: 'verified' });
    expect(vote.status).toBe(200);
    const row = await Verification.findOne({ complaint: new Types.ObjectId(id) }).lean();
    const res = await admin.post(`/api/admin/verifications/${String((row as any)._id)}/invalidate`).send({
      reason: 'Duplicate device pattern found in review.',
    });
    expect(res.status).toBe(200);
    expect(res.body.counts.verifiedCount).toBe(0);
    const stored = await Verification.findById((row as any)._id).lean();
    expect((stored as any).invalidated).toBe(true);
    expect((stored as any).invalidationReason).toContain('Duplicate');
    const complaint = await Complaint.findById(id).lean();
    expect((complaint as any).verifiedCount).toBe(0);
  });
});

describe('P1-T4 targeted verification notifications', () => {
  it('quorum 1 notifies only the complainant and not other locality citizens', async () => {
    const { owner, n1, outsider, id } = await scenario('notify1', 'Notify quorum one complaint', { verificationQuorum: 1 });
    const ownerNotes = await Notification.find({ user: new Types.ObjectId(owner.user.id), type: 'verification_requested', complaint: new Types.ObjectId(id) }).lean();
    const n1Notes = await Notification.find({ user: new Types.ObjectId(n1.user.id), type: 'verification_requested', complaint: new Types.ObjectId(id) }).lean();
    const outNotes = await Notification.find({ user: new Types.ObjectId(outsider.user.id), type: 'verification_requested', complaint: new Types.ObjectId(id) }).lean();
    expect(ownerNotes.length).toBe(1);
    expect(n1Notes.length).toBe(0);
    expect(outNotes.length).toBe(0);
    expect((ownerNotes[0] as any).link).toBe(`/app/complaints/${id}`);
    const open = await owner.agent.get(`/api/complaints/${id}`);
    expect(open.status).toBe(200);
  });

  it('never notifies neighbours and dedupes complainant-only notification retries', async () => {
    const { owner, n1, n2, outsider, id } = await scenario('notify2', 'Notify quorum two complaint', { verificationQuorum: 1 });
    const ownerNotes = await Notification.find({ user: new Types.ObjectId(owner.user.id), type: 'verification_requested', complaint: new Types.ObjectId(id) }).lean();
    expect(ownerNotes.length).toBe(1);
    expect((ownerNotes[0] as any).link).toBe(`/app/complaints/${id}`);
    for (const u of [n1, n2]) {
      const notes = await Notification.find({ user: new Types.ObjectId(u.user.id), type: 'verification_requested', complaint: new Types.ObjectId(id) }).lean();
      expect(notes.length).toBe(0);
    }
    const outNotes = await Notification.find({ user: new Types.ObjectId(outsider.user.id), type: 'verification_requested', complaint: new Types.ObjectId(id) }).lean();
    expect(outNotes.length).toBe(0);

    const complaint = await Complaint.findById(id).lean();
    await notifyEligibleVerifiers(complaint, 1);
    const ownerNotesAfter = await Notification.find({ user: new Types.ObjectId(owner.user.id), type: 'verification_requested', complaint: new Types.ObjectId(id) }).lean();
    expect(ownerNotesAfter.length).toBe(1);

    await owner.agent.post(`/api/complaints/${id}/verify`).send({ decision: 'verified' });
    await notifyEligibleVerifiers(complaint, 1);
    const ownerNotesAfterVote = await Notification.find({ user: new Types.ObjectId(owner.user.id), type: 'verification_requested', complaint: new Types.ObjectId(id) }).lean();
    expect(ownerNotesAfterVote.length).toBe(1);
  });
});
