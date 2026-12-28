import supertest from 'supertest';
import { createApp } from '../src/app';
import { connectDB, disconnectDB } from '../src/db/connect';
import { seedDatabase } from '../src/db/seed';
import { Types } from 'mongoose';
import { User } from '../src/models/User';

export const app = createApp();

export const ROAD_CATEGORY = 'Road Damage & Potholes';
export const OFFICER = { email: 'roads.officer@jantrack.demo', password: 'Officer@1234' };
export const ADMIN = { email: 'admin@jantrack.demo', password: 'Admin@1234' };
export const MAIN_CITIZEN = { email: 'citizen@jantrack.demo', password: 'Citizen@1234' };

export async function setupTestDb(): Promise<void> {
  await connectDB();
  await seedDatabase({ force: true });
}

export async function teardownTestDb(): Promise<void> {
  await disconnectDB();
}

export function agent() {
  return supertest.agent(app);
}

export async function loginAs(email: string, password: string) {
  const a = agent();
  const res = await a.post('/api/auth/login').send({ email, password });
  if (res.status !== 200) {
    throw new Error(`Login failed for ${email}: ${res.status} ${JSON.stringify(res.body)}`);
  }
  return a;
}

let emailCounter = 0;

/** Registers a fresh, unique citizen account and returns its authenticated agent. */
export async function freshCitizen(name: string, prefix = 'citizen', area = 'Indiranagar') {
  emailCounter += 1;
  const email = `${prefix}.${emailCounter}.${Date.now()}@test.local`;
  const a = agent();
  const res = await a.post('/api/auth/register').send({ name, email, password: 'Citizen@1234', area, acceptTerms: true });
  if (res.status !== 201) {
    throw new Error(`Register failed for ${email}: ${res.status} ${JSON.stringify(res.body)}`);
  }
  // The default minimum voter account age is 24 hours. Backdate test accounts so
  // they represent existing residents instead of brand-new registrations.
  await User.collection.updateOne(
    { _id: new Types.ObjectId(String(res.body.user.id)) },
    { $set: { createdAt: new Date(Date.now() - 48 * 3600 * 1000) } }
  );
  return { agent: a, user: res.body.user as { id: string; name: string; email: string; role: string; address?: any }, email };
}

export async function getCategories(): Promise<Array<{ id: string; name: string; department: { id: string; name: string; code: string } }>> {
  const res = await supertest(app).get('/api/meta/categories');
  if (res.status !== 200) throw new Error(`Category list failed: ${res.status}`);
  return res.body.categories;
}

export async function categoryId(name: string): Promise<string> {
  const all = await getCategories();
  const found = all.find((c) => c.name === name);
  if (!found) throw new Error(`Category not found: ${name}`);
  return found.id;
}

export async function getDepartments(): Promise<Array<{ id: string; name: string; code: string }>> {
  const res = await supertest(app).get('/api/meta/departments');
  if (res.status !== 200) throw new Error(`Department list failed: ${res.status}`);
  return res.body.departments;
}

export interface CreateComplaintOverrides {
  title?: string;
  description?: string;
  categoryName?: string;
  priority?: 'high' | 'medium' | 'low';
  area?: string;
  /** Set to false to submit without confirming that the complaint is a different issue. */
  acknowledgeArea?: boolean;
}

/** Creates a complaint through the public API as the given citizen agent. */
export async function createComplaint(citizenAgent: any, overrides: CreateComplaintOverrides = {}) {
  const catId = await categoryId(overrides.categoryName || ROAD_CATEGORY);
  const res = await citizenAgent
    .post('/api/complaints')
    .field('title', overrides.title || 'Large pothole near the bus stop')
    .field(
      'description',
      overrides.description ||
        'There is a large pothole on the main road near the bus stop. Two-wheelers are swerving around it and it is dangerous at night.'
    )
    .field('categoryId', catId)
    .field('priority', overrides.priority || 'medium')
    .field('location', JSON.stringify({ lat: 12.9784, lng: 77.6408, address: '100 Feet Road, Indiranagar', area: overrides.area || 'Indiranagar', source: 'map' }))
    .field('ai', JSON.stringify({ source: 'none' }))
    .field('duplicateAcknowledged', overrides.acknowledgeArea === false ? 'false' : 'true');
  if (res.status !== 201) {
    throw new Error(`Complaint creation failed: ${res.status} ${JSON.stringify(res.body)}`);
  }
  return res.body.complaint as { id: string; complaintId: string; status: string; [key: string]: any };
}

/** Drives a complaint from under_review through officer actions to awaiting_verification. */
export async function driveToAwaitingVerification(
  officerAgent: any,
  complaintId: string,
  options: { resolveNote?: string } = {}
) {
  const accept = await officerAgent.post(`/api/officer/complaints/${complaintId}/accept`).send({});
  if (accept.status !== 200) throw new Error(`Accept failed: ${accept.status} ${JSON.stringify(accept.body)}`);

  const progress = await officerAgent
    .post(`/api/officer/complaints/${complaintId}/progress`)
    .field('note', 'Work started. The area was barricaded and repair material was arranged.');
  if (progress.status !== 200) throw new Error(`Progress failed: ${progress.status} ${JSON.stringify(progress.body)}`);

  const resolve = await officerAgent
    .post(`/api/officer/complaints/${complaintId}/resolve`)
    .field('note', options.resolveNote || 'Pothole was filled with hot-mix asphalt and compacted flat.');
  if (resolve.status !== 200) throw new Error(`Resolve failed: ${resolve.status} ${JSON.stringify(resolve.body)}`);

  const submit = await officerAgent.post(`/api/officer/complaints/${complaintId}/submit-verification`).send({});
  if (submit.status !== 200) throw new Error(`Submit for verification failed: ${submit.status} ${JSON.stringify(submit.body)}`);
  return submit.body.complaint;
}
