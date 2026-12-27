import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  ADMIN,
  MAIN_CITIZEN,
  OFFICER,
  agent,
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

async function mainComplaintId(): Promise<string> {
  const owner = await loginAs(MAIN_CITIZEN.email, MAIN_CITIZEN.password);
  const res = await owner.get('/api/complaints/area');
  expect(res.status).toBe(200);
  const main = res.body.items.find((c: any) => /100 Feet Road near school gate/i.test(c.title));
  expect(main).toBeTruthy();
  return main.id;
}

describe('Complaint timeline identity privacy', () => {
  it('hides complainant identity from a same-area neighbour and masks timeline actors', async () => {
    const id = await mainComplaintId();
    const neighbour = await freshCitizen('Neighbour Reader', 'neighbour-reader', 'Indiranagar');
    const res = await neighbour.agent.get(`/api/complaints/${id}`);
    expect(res.status).toBe(200);
    const complaint = res.body.complaint;
    expect(complaint.complainant).toBeNull();

    const serialized = JSON.stringify(complaint);
    expect(serialized).not.toContain('Ravi Kumar');
    expect(serialized).not.toContain('citizen@jantrack.demo');
    expect(serialized).not.toContain('Arjun Mehta');

    const citizenEvents = complaint.timeline.filter((h: any) => h.changedByRole === 'citizen');
    expect(citizenEvents.length).toBeGreaterThan(0);
    for (const event of citizenEvents) {
      expect(event.changedByName).toBe('Citizen');
    }
    const officerEvent = complaint.timeline.find((h: any) => h.changedByRole === 'officer');
    expect(officerEvent).toBeTruthy();
    expect(officerEvent.changedByName).toBe('Arjun M.');
  });

  it('keeps full timeline actor names for the complainant owner', async () => {
    const id = await mainComplaintId();
    const owner = await loginAs(MAIN_CITIZEN.email, MAIN_CITIZEN.password);
    const res = await owner.get(`/api/complaints/${id}`);
    expect(res.status).toBe(200);
    const complaint = res.body.complaint;
    expect(complaint.complainant?.name).toBe('Ravi Kumar');
    expect(complaint.complainant?.email).toBe('citizen@jantrack.demo');
    expect(complaint.timeline.some((h: any) => h.changedByRole === 'citizen' && h.changedByName === 'Ravi Kumar')).toBe(true);
    expect(complaint.timeline.some((h: any) => h.changedByRole === 'officer' && h.changedByName === 'Arjun Mehta')).toBe(true);
  });

  it('shows the complainant name to the assigned department officer but masks citizen timeline actors', async () => {
    const id = await mainComplaintId();
    const officer = await loginAs(OFFICER.email, OFFICER.password);
    const res = await officer.get(`/api/complaints/${id}`);
    expect(res.status).toBe(200);
    const complaint = res.body.complaint;
    expect(complaint.complainant?.name).toBe('Ravi Kumar');
    expect(complaint.complainant?.email).toBeUndefined();
    expect(JSON.stringify(complaint)).not.toContain('citizen@jantrack.demo');
    const citizenEvents = complaint.timeline.filter((h: any) => h.changedByRole === 'citizen');
    expect(citizenEvents.length).toBeGreaterThan(0);
    for (const event of citizenEvents) {
      expect(event.changedByName).toBe('Citizen');
    }
    expect(complaint.timeline.some((h: any) => h.changedByRole === 'officer' && h.changedByName === 'Arjun Mehta')).toBe(true);
  });

  it('keeps full actor names for administrators', async () => {
    const id = await mainComplaintId();
    const admin = await loginAs(ADMIN.email, ADMIN.password);
    const res = await admin.get(`/api/complaints/${id}`);
    expect(res.status).toBe(200);
    const complaint = res.body.complaint;
    expect(complaint.complainant?.email).toBe('citizen@jantrack.demo');
    expect(complaint.timeline.some((h: any) => h.changedByRole === 'citizen' && h.changedByName === 'Ravi Kumar')).toBe(true);
  });

  it('keeps public timelines free of private identity details', async () => {
    const id = await mainComplaintId();
    const res = await agent().get(`/api/public/complaints/${id}`);
    expect(res.status).toBe(200);
    const serialized = JSON.stringify(res.body);
    expect(serialized).not.toContain('Ravi Kumar');
    expect(serialized).not.toContain('citizen@jantrack.demo');
    expect(serialized).not.toContain('Arjun Mehta');
  });
});
