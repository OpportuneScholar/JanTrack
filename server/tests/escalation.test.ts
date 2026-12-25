import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createComplaint,
  freshCitizen,
  loginAs,
  ADMIN,
  setupTestDb,
  teardownTestDb,
} from './helpers';

beforeAll(async () => {
  await setupTestDb();
}, 120000);

afterAll(async () => {
  await teardownTestDb();
});

describe('Escalations', () => {
  it('accepting an escalation reopens the complaint for the department', async () => {
    const owner = await freshCitizen('Escalation Owner', 'esc-owner');
    const admin = await loginAs(ADMIN.email, ADMIN.password);
    const complaint = await createComplaint(owner.agent, { title: 'Pothole ignored for three weeks' });

    // Only the complainant can escalate.
    const { agent: stranger } = await freshCitizen('Escalation Stranger', 'esc-stranger');
    const forbidden = await stranger.post(`/api/complaints/${complaint.id}/escalate`).send({ reason: 'Nothing has happened for a long time on this complaint.' });
    expect(forbidden.status).toBe(403);

    // Reason needs some detail.
    const short = await owner.agent.post(`/api/complaints/${complaint.id}/escalate`).send({ reason: 'too slow' });
    expect(short.status).toBe(400);

    const escalate = await owner.agent
      .post(`/api/complaints/${complaint.id}/escalate`)
      .send({ reason: 'No officer has contacted me or visited the site for three weeks.' });
    expect(escalate.status).toBe(201);
    expect(escalate.body.complaint.status).toBe('escalated');

    // A second escalation while one is pending is blocked.
    const again = await owner.agent
      .post(`/api/complaints/${complaint.id}/escalate`)
      .send({ reason: 'Trying to escalate the same complaint a second time.' });
    expect(again.status).toBe(409);

    // Admin sees it in the pending list.
    const pending = await admin.get('/api/admin/escalations?status=pending&limit=50');
    expect(pending.status).toBe(200);
    const item = pending.body.items.find((e: any) => e.complaint?.id === complaint.id);
    expect(item).toBeTruthy();
    expect(item.previousStatus).toBe('under_review');

    // Decision requires a note.
    const noNote = await admin.patch(`/api/admin/escalations/${item.id}`).send({ decision: 'accepted', note: '' });
    expect(noNote.status).toBe(400);

    const accept = await admin.patch(`/api/admin/escalations/${item.id}`).send({ decision: 'accepted', note: 'Verified the delay with the department. Returning for action.' });
    expect(accept.status).toBe(200);
    expect(accept.body.complaintStatus).toBe('reopened');

    // Deciding twice is blocked.
    const twice = await admin.patch(`/api/admin/escalations/${item.id}`).send({ decision: 'rejected', note: 'Trying to decide again.' });
    expect(twice.status).toBe(409);

    const detail = await owner.agent.get(`/api/complaints/${complaint.id}`);
    expect(detail.body.complaint.status).toBe('reopened');
  });

  it('rejecting an escalation returns the complaint to its previous status', async () => {
    const owner = await freshCitizen('Escalation Reject Owner', 'esc-reject-owner');
    const admin = await loginAs(ADMIN.email, ADMIN.password);
    const complaint = await createComplaint(owner.agent, { title: 'Pothole escalation that will be rejected' });

    const escalate = await owner.agent
      .post(`/api/complaints/${complaint.id}/escalate`)
      .send({ reason: 'I want a senior officer to look at this pothole quickly.' });
    expect(escalate.status).toBe(201);

    const pending = await admin.get('/api/admin/escalations?status=pending&limit=50');
    const item = pending.body.items.find((e: any) => e.complaint?.id === complaint.id);
    expect(item).toBeTruthy();

    const reject = await admin.patch(`/api/admin/escalations/${item.id}`).send({ decision: 'rejected', note: 'The complaint is within its SLA window. The department is on schedule.' });
    expect(reject.status).toBe(200);
    expect(reject.body.complaintStatus).toBe('under_review');

    const detail = await owner.agent.get(`/api/complaints/${complaint.id}`);
    expect(detail.body.complaint.status).toBe('under_review');
  });
});
