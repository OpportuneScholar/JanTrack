import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createComplaint,
  driveToAwaitingVerification,
  freshCitizen,
  loginAs,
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

describe('Citizen verification and negative feedback (P1 fair rules)', () => {
  it('allows only the complainant to verify; a same-locality neighbour is rejected', async () => {
    const owner = await freshCitizen('Verify Flow Owner', 'verify-owner');
    const officer = await loginAs(OFFICER.email, OFFICER.password);
    const complaint = await createComplaint(owner.agent, { title: 'Streetlight fix ready for verification' });
    await driveToAwaitingVerification(officer, complaint.id);
    const id = complaint.id;

    const neighbour = await freshCitizen('Same Area Neighbour', 'neighbour', 'Indiranagar');
    const neighbourVote = await neighbour.agent.post(`/api/complaints/${id}/verify`).send({ decision: 'verified' });
    expect(neighbourVote.status).toBe(403);
    expect(neighbourVote.body.error?.code).toBe('NOT_COMPLAINANT');

    const ownerVote = await owner.agent.post(`/api/complaints/${id}/verify`).send({ decision: 'verified' });
    expect(ownerVote.status).toBe(200);
    expect(ownerVote.body.complaint.status).toBe('citizen_verified');
    expect(ownerVote.body.complaint.verifiedCount).toBe(1);

    const again = await owner.agent.post(`/api/complaints/${id}/verify`).send({ decision: 'verified' });
    expect(again.status).toBe(409);

    const detail = await owner.agent.get(`/api/complaints/${id}`);
    expect(detail.body.complaint.status).toBe('citizen_verified');
    expect(detail.body.complaint.timeline.some((h: any) => h.action === 'citizen_verified')).toBe(true);
  });

  it('allows only the complainant to submit negative feedback, which reopens at the fixed threshold of 1', async () => {
    const owner = await freshCitizen('Reject Flow Owner', 'reject-owner');
    const neighbour = await freshCitizen('Reject Flow Neighbour', 'reject-neighbour', 'Indiranagar');
    const officer = await loginAs(OFFICER.email, OFFICER.password);
    const complaint = await createComplaint(owner.agent, { title: 'Pothole reappeared after the first repair' });
    await driveToAwaitingVerification(officer, complaint.id);
    const id = complaint.id;

    // Negative feedback needs a reason (legacy `rejected` is accepted as `not_fixed`).
    const noReason = await owner.agent.post(`/api/complaints/${id}/verify`).send({ decision: 'rejected' });
    expect(noReason.status).toBe(400);
    const shortReason = await owner.agent
      .post(`/api/complaints/${id}/verify`)
      .send({ decision: 'rejected', comment: 'bad' });
    expect(shortReason.status).toBe(400);

    // The complainant's negative response reaches the fixed threshold of one.
    const first = await owner.agent
      .post(`/api/complaints/${id}/verify`)
      .send({ decision: 'rejected', comment: 'The patch is already sinking again after two days.' });
    expect(first.status).toBe(200);
    expect(first.body.complaint.status).toBe('reopened');
    expect(first.body.complaint.negativeCount).toBe(0);
    expect(first.body.complaint.rejectionCount).toBe(1);
    expect(first.body.complaint.verificationRound).toBe(2);

    // A neighbour cannot add a second negative vote or influence the outcome.
    const second = await neighbour.agent
      .post(`/api/complaints/${id}/verify`)
      .send({ decision: 'not_fixed', comment: 'I checked the road this morning. The pothole is still open.' });
    expect(second.status).toBe(403);
    expect(second.body.error?.code).toBe('NOT_COMPLAINANT');
    expect(second.body.complaint.status).toBe('awaiting_verification');
    expect(second.body.complaint.rejectionCount).toBe(1);
    expect(second.body.complaint.verificationRound).toBe(2);

    // Counters reset for the next cycle; earlier votes stay in the record.
    const votesRound1 = await owner.agent.get(`/api/complaints/${id}`);
    expect(votesRound1.body.complaint.verifiedCount).toBe(0);
    expect(votesRound1.body.complaint.negativeCount).toBe(0);
    expect(votesRound1.body.complaint.votes.filter((v: any) => v.round === 1).length).toBe(1);
    expect(votesRound1.body.complaint.verification.cycles.some((c: any) => c.round === 1 && c.outcome === 'reopened')).toBe(true);

    // Officer resumes work and resubmits → round 2 awaiting verification with a new open cycle.
    const resume = await officer.post(`/api/officer/complaints/${id}/resume`).send({ note: 'Re-digging and refilling the patch.' });
    expect(resume.status).toBe(200);
    expect(resume.body.complaint.status).toBe('in_progress');

    const resolve = await officer
      .post(`/api/officer/complaints/${id}/resolve`)
      .field('note', 'Old loose material removed. New asphalt laid and rolled flat with a plate compactor.');
    expect(resolve.status).toBe(200);
    const submit = await officer.post(`/api/officer/complaints/${id}/submit-verification`).send({});
    expect(submit.status).toBe(200);
    expect(submit.body.complaint.status).toBe('awaiting_verification');
    expect(submit.body.complaint.verificationRound).toBe(2);

    // The complainant can verify in round 2.
    const revote = await owner.agent.post(`/api/complaints/${id}/verify`).send({ decision: 'verified' });
    expect(revote.status).toBe(200);
    expect(revote.body.complaint.verifiedCount).toBe(1);
    expect(revote.body.complaint.status).toBe('citizen_verified');

    const finalDetail = await owner.agent.get(`/api/complaints/${id}`);
    expect(finalDetail.body.complaint.status).toBe('citizen_verified');
    expect(finalDetail.body.complaint.rejectionCount).toBe(1);
    expect(finalDetail.body.complaint.verifiedCount).toBe(1);
    const docs: any[] = finalDetail.body.complaint.votes || [];
    expect(docs.filter((v) => v.round === 2 && v.decision === 'verified').length).toBe(1);
    expect(docs.filter((v) => v.round === 1 && v.decision === 'not_fixed').length).toBe(1);
  });

  it('asks for a reason when rejecting a repair', async () => {
    const owner = await freshCitizen('Reason Owner', 'reason-owner');
    const officer = await loginAs(OFFICER.email, OFFICER.password);
    const complaint = await createComplaint(owner.agent, { title: 'Pothole fix requires a rejection reason' });
    await driveToAwaitingVerification(officer, complaint.id);

    const empty = await owner.agent
      .post(`/api/complaints/${complaint.id}/verify`)
      .send({ decision: 'rejected', comment: '' });
    expect(empty.status).toBe(400);
    expect(empty.body.error?.fields?.comment || empty.body.error?.message).toBeTruthy();
  });
});
