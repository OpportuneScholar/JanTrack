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

describe('Citizen verification and rejection', () => {
  it('lets only the complainant verify, and one verification closes the complaint', async () => {
    const owner = await freshCitizen('Verify Flow Owner', 'verify-owner');
    const officer = await loginAs(OFFICER.email, OFFICER.password);
    const complaint = await createComplaint(owner.agent, { title: 'Streetlight fix ready for verification' });
    await driveToAwaitingVerification(officer, complaint.id);
    const id = complaint.id;

    // A citizen from the same area cannot verify a complaint filed by someone else.
    const neighbour = await freshCitizen('Same Area Neighbour', 'neighbour', 'Indiranagar');
    const neighbourVote = await neighbour.agent
      .post(`/api/complaints/${id}/verify`)
      .send({ decision: 'verified' });
    expect(neighbourVote.status).toBe(403);

    // The complainant verifies once → Citizen Verified (quorum is 1).
    const verify = await owner.agent.post(`/api/complaints/${id}/verify`).send({ decision: 'verified' });
    expect(verify.status).toBe(200);
    expect(verify.body.complaint.status).toBe('citizen_verified');
    expect(verify.body.complaint.verifiedCount).toBe(1);
    expect(verify.body.complaint.verificationRequired).toBe(1);

    // A second vote in the same round is blocked.
    const again = await owner.agent.post(`/api/complaints/${id}/verify`).send({ decision: 'verified' });
    expect(again.status).toBe(409);

    const detail = await owner.agent.get(`/api/complaints/${id}`);
    expect(detail.body.complaint.status).toBe('citizen_verified');
    expect(detail.body.complaint.timeline.some((h: any) => h.action === 'citizen_verified')).toBe(true);
  });

  it('reopens the complaint when the complainant rejects the repair, then accepts re-verification in the next round', async () => {
    const owner = await freshCitizen('Reject Flow Owner', 'reject-owner');
    const officer = await loginAs(OFFICER.email, OFFICER.password);
    const complaint = await createComplaint(owner.agent, { title: 'Pothole reappeared after the first repair' });
    await driveToAwaitingVerification(officer, complaint.id);
    const id = complaint.id;

    // Rejection needs a reason.
    const noReason = await owner.agent.post(`/api/complaints/${id}/verify`).send({ decision: 'rejected' });
    expect(noReason.status).toBe(400);
    const shortReason = await owner.agent
      .post(`/api/complaints/${id}/verify`)
      .send({ decision: 'rejected', comment: 'bad' });
    expect(shortReason.status).toBe(400);

    // A valid rejection reopens the complaint.
    const reject = await owner.agent
      .post(`/api/complaints/${id}/verify`)
      .send({ decision: 'rejected', comment: 'The patch is already sinking again after two days.' });
    expect(reject.status).toBe(200);
    expect(reject.body.complaint.status).toBe('reopened');
    expect(reject.body.complaint.rejectionCount).toBe(1);
    expect(reject.body.complaint.verificationRound).toBe(2);

    // Votes from the rejected round do not count in the new round.
    const votesRound1 = await owner.agent.get(`/api/complaints/${id}`);
    expect(votesRound1.body.complaint.verifiedCount).toBe(0);

    // Officer resumes work and resubmits → round 2 awaiting verification.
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
    expect(docs.filter((v) => v.round === 1 && v.decision === 'rejected').length).toBe(1);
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
