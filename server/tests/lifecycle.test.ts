import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createComplaint,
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

describe('Complaint lifecycle with complainant verification', () => {
  it('routes a new complaint and walks the full path to Citizen Verified', async () => {
    const owner = await freshCitizen('Full Flow Owner', 'flow-owner');
    const officer = await loginAs(OFFICER.email, OFFICER.password);

    // 1. Citizen submits. JanTrack auto-routes it to the department and moves it to Under Review.
    const complaint = await createComplaint(owner.agent);
    expect(complaint.status).toBe('under_review');
    expect(complaint.complaintId).toMatch(/^JT-/);

    const id = complaint.id;

    // 2. Invalid transitions are blocked on the server.
    const resolveTooEarly = await officer.post(`/api/officer/complaints/${id}/resolve`).field('note', 'Trying to resolve before accepting');
    expect(resolveTooEarly.status).toBe(409);
    const submitTooEarly = await officer.post(`/api/officer/complaints/${id}/submit-verification`).send({});
    expect(submitTooEarly.status).toBe(409);
    const verifyTooEarly = await owner.agent.post(`/api/complaints/${id}/verify`).send({ decision: 'verified' });
    expect(verifyTooEarly.status).toBe(409);

    // 3. Officer accepts → Assigned.
    const accept = await officer.post(`/api/officer/complaints/${id}/accept`).send({});
    expect(accept.status).toBe(200);
    expect(accept.body.complaint.status).toBe('assigned');

    // Accepting twice is blocked.
    const acceptAgain = await officer.post(`/api/officer/complaints/${id}/accept`).send({});
    expect(acceptAgain.status).toBe(409);

    // 4. Progress update → In Progress.
    const progress = await officer
      .post(`/api/officer/complaints/${id}/progress`)
      .field('note', 'Work started. The area was barricaded and repair material was arranged.');
    expect(progress.status).toBe(200);
    expect(progress.body.complaint.status).toBe('in_progress');

    // 5. Officer marks work complete → Marked Resolved.
    const resolve = await officer
      .post(`/api/officer/complaints/${id}/resolve`)
      .field('note', 'Pothole was filled with hot-mix asphalt and compacted flat.');
    expect(resolve.status).toBe(200);
    expect(resolve.body.complaint.status).toBe('marked_resolved');

    // 6. Officer submits for citizen verification → Awaiting Citizen Verification.
    const submit = await officer.post(`/api/officer/complaints/${id}/submit-verification`).send({});
    expect(submit.status).toBe(200);
    expect(submit.body.complaint.status).toBe('awaiting_verification');

    // 7. A citizen from another locality cannot verify (P1-T2 locality rule).
    // The complainant verifies once → Citizen Verified.
    const { agent: other } = await freshCitizen('Other Citizen', 'other-voter', 'Koramangala');
    const otherVote = await other.post(`/api/complaints/${id}/verify`).send({ decision: 'verified' });
    expect(otherVote.status).toBe(403);

    const verify = await owner.agent.post(`/api/complaints/${id}/verify`).send({ decision: 'verified' });
    expect(verify.status).toBe(200);
    expect(verify.body.complaint.status).toBe('citizen_verified');
    expect(verify.body.complaint.verifiedCount).toBe(1);

    // 8. Once verified, further votes and officer work actions are blocked.
    const late = await owner.agent.post(`/api/complaints/${id}/verify`).send({ decision: 'verified' });
    expect(late.status).toBe(409);

    const progressAfter = await officer.post(`/api/officer/complaints/${id}/progress`).field('note', 'Should be blocked now');
    expect(progressAfter.status).toBe(409);

    // 9. The final state is recorded in the complaint history.
    const detail = await owner.agent.get(`/api/complaints/${id}`);
    expect(detail.status).toBe(200);
    expect(detail.body.complaint.status).toBe('citizen_verified');
    const actions: string[] = (detail.body.complaint.timeline || []).map((h: any) => h.action);
    expect(actions).toEqual(
      expect.arrayContaining(['complaint_submitted', 'auto_routed', 'accepted_by_officer', 'work_started', 'work_marked_complete', 'submitted_for_verification', 'citizen_verified'])
    );
  });

  // P1-T1 deliberately changes the queue: eligible citizens in the same locality
  // can now see awaiting repairs and vote toward the quorum.
  it('shows awaiting repairs to eligible citizens in the same locality', async () => {
    const owner = await freshCitizen('Queue Owner', 'q-owner');
    const officer = await loginAs(OFFICER.email, OFFICER.password);
    const complaint = await createComplaint(owner.agent, { title: 'Third pothole on the service road' });
    await officer.post(`/api/officer/complaints/${complaint.id}/accept`).send({});
    await officer.post(`/api/officer/complaints/${complaint.id}/progress`).field('note', 'Work started and the site is barricaded.');
    await officer.post(`/api/officer/complaints/${complaint.id}/resolve`).field('note', 'Pothole repaired with hot-mix asphalt.');
    await officer.post(`/api/officer/complaints/${complaint.id}/submit-verification`).send({});

    // The complainant sees their own repair.
    const ownerQueue = await owner.agent.get('/api/complaints/verification-queue');
    expect(ownerQueue.status).toBe(200);
    expect(ownerQueue.body.verificationRequired).toBe(1);
    expect(ownerQueue.body.items.some((c: any) => c.id === complaint.id)).toBe(true);

    // An eligible neighbour in the same locality sees the repair in their queue.
    const neighbour = await freshCitizen('Queue Neighbour', 'q-neighbour', 'Indiranagar');
    const neighbourQueue = await neighbour.agent.get('/api/complaints/verification-queue');
    expect(neighbourQueue.body.items.some((c: any) => c.id === complaint.id)).toBe(true);

    // A citizen from another locality does not see it.
    const outsider = await freshCitizen('Queue Outsider', 'q-outsider', 'Koramangala');
    const outsiderQueue = await outsider.agent.get('/api/complaints/verification-queue');
    expect(outsiderQueue.body.items.some((c: any) => c.id === complaint.id)).toBe(false);

    // After the complainant verifies, it leaves the queue for everyone.
    const vote = await owner.agent.post(`/api/complaints/${complaint.id}/verify`).send({ decision: 'verified' });
    expect(vote.status).toBe(200);
    expect(vote.body.complaint.status).toBe('citizen_verified');
    const queueAfter = await owner.agent.get('/api/complaints/verification-queue');
    expect(queueAfter.body.items.some((c: any) => c.id === complaint.id)).toBe(false);
    const neighbourAfter = await neighbour.agent.get('/api/complaints/verification-queue');
    expect(neighbourAfter.body.items.some((c: any) => c.id === complaint.id)).toBe(false);
  });
});
