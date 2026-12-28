import bcrypt from 'bcryptjs';
import mongoose, { Connection } from 'mongoose';
import { env } from '../config/env';
import { databaseNameFromUri, isIsolatedDemoDatabase } from '../middleware/demoGuard';
import { clearSettingsCache } from '../services/settings';
import { DemoScope, runWithDemoScope } from './demoScope';
import '../models/all';
import { seedDatabase } from './seed';
import { User } from '../models/User';

interface DemoRuntime {
  scope: DemoScope;
  connection: Connection;
  dbName: string;
  ready: boolean;
}

const REQUIRED_DEMO_ACCOUNTS = [
  { email: 'citizen@jantrack.demo', password: 'Citizen@1234', role: 'citizen' },
  { email: 'roads.officer@jantrack.demo', password: 'Officer@1234', role: 'officer' },
  { email: 'frontline@jantrack.demo', password: 'Frontline@1234', role: 'frontline' },
  { email: 'admin@jantrack.demo', password: 'Admin@1234', role: 'admin' },
];

/** Public judge demo cards. Passwords are returned only after live verification. */
export const JUDGE_DEMO_ACCOUNTS = [
  {
    key: 'citizen',
    label: 'Citizen Demo',
    role: 'citizen',
    name: 'Ravi Kumar',
    email: 'citizen@jantrack.demo',
    password: 'Citizen@1234',
    description: 'Report a public problem, track its progress and verify the repair in your locality.',
    capabilities: ['Submit a complaint with photo and location', 'Track status and timeline', 'Verify or reject a repair', 'Request escalation'],
  },
  {
    key: 'officer',
    label: 'Officer Demo',
    role: 'officer',
    name: 'Arjun Mehta',
    email: 'roads.officer@jantrack.demo',
    password: 'Officer@1234',
    description: 'Review complaints routed to your department, assign field staff and mark work as handled.',
    capabilities: ['Accept department complaints', 'Assign frontline staff', 'Review field evidence', 'Mark work as handled and submit for verification'],
  },
  {
    key: 'frontline',
    label: 'Frontline Staff Demo',
    role: 'frontline',
    name: 'Sunil Yadav',
    email: 'frontline@jantrack.demo',
    password: 'Frontline@1234',
    description: 'Work on complaints assigned to you, post field progress and upload before/after repair evidence.',
    capabilities: ['View assigned complaints and location', 'Post field progress and notes', 'Upload before/after repair photos', 'Send completion update to the officer'],
  },
  {
    key: 'admin',
    label: 'Admin Demo',
    role: 'admin',
    name: 'Maya Rao',
    email: 'admin@jantrack.demo',
    password: 'Admin@1234',
    description: 'Oversee complaints, departments, users, verification reviews and platform settings.',
    capabilities: ['Monitor all complaints and analytics', 'Manage users, departments and localities', 'Review closure flags and escalations', 'Configure SLA and verification settings'],
  },
];

let runtime: DemoRuntime | null = null;
let initPromise: Promise<boolean> | null = null;

export function getIntegratedDemoRuntime(): DemoRuntime | null {
  return runtime && runtime.ready ? runtime : null;
}

export function isIntegratedDemoReady(): boolean {
  return Boolean(runtime?.ready);
}

/** Returns the same MongoDB cluster URI but points it at another database name. */
export function uriWithDatabaseName(uri: string, dbName: string): string {
  const match = String(uri || '').match(/^(mongodb(?:\+srv)?:\/\/[^/?]+)(?:\/[^?]*)?(\?.*)?$/i);
  if (!match) return '';
  return `${match[1]}/${encodeURIComponent(dbName)}${match[2] || ''}`;
}

/**
 * The demo database name used by the integrated isolated demo.
 * In production it defaults to "<production-db>-demo" unless explicitly
 * configured or disabled. It is never the production database itself.
 */
export function demoDatabaseNameForConfig(): string {
  const prodName = databaseNameFromUri(env.mongodbUri);
  const prodIsDemo = /demo/i.test(prodName);
  const configured = (env.demoDatabaseName || '').trim();
  if (configured) return configured;
  if (!env.isProd || prodIsDemo || env.disableIsolatedDemo) return '';
  return `${prodName || 'jantrack'}-demo`;
}

async function verifyDemoAccounts(): Promise<boolean> {
  for (const account of REQUIRED_DEMO_ACCOUNTS) {
    const user = await User.findOne({ email: account.email }).select('+passwordHash');
    if (!user || !user.isActive || user.role !== account.role || !user.isDemo) return false;
    const ok = await bcrypt.compare(account.password, user.passwordHash);
    if (!ok) return false;
  }
  return true;
}

/**
 * True only when all four demo accounts exist and authenticate in the isolated
 * demo environment. Never returns credentials for an unavailable demo.
 */
export async function judgeDemoAvailable(): Promise<boolean> {
  const runtime = getIntegratedDemoRuntime();
  if (runtime) {
    return runWithDemoScope(runtime.scope, () => verifyDemoAccounts());
  }
  // Local development and tests use the seeded database (demo accounts are allowed there).
  if (!env.isProd) return verifyDemoAccounts();
  return false;
}

async function startIntegratedDemo(): Promise<boolean> {
  // Only the production single-service deployment uses this integration.
  // A dedicated demo service already points MONGODB_URI at its own demo DB.
  if (!env.isProd) return false;
  if (isIsolatedDemoDatabase()) return false;
  if (!env.mongodbUri) return false;

  const prodName = databaseNameFromUri(env.mongodbUri);
  const dbName = demoDatabaseNameForConfig();
  if (!dbName) return false;
  if (!/demo/i.test(dbName)) {
    throw new Error('The isolated demo database name must contain "demo".');
  }
  if (!/^[A-Za-z0-9_-]+$/.test(dbName)) {
    throw new Error('The isolated demo database name contains unsupported characters.');
  }
  if (prodName && dbName.toLowerCase() === prodName.toLowerCase()) {
    throw new Error('The isolated demo database must be different from the production database.');
  }

  const demoUri = uriWithDatabaseName(env.mongodbUri, dbName);
  if (!demoUri) throw new Error('Could not derive the isolated demo database URI.');

  const connection = mongoose.createConnection(demoUri, { serverSelectionTimeoutMS: 15000 });
  await connection.asPromise();

  const models: Record<string, any> = {};
  for (const name of mongoose.modelNames()) {
    const primary = mongoose.model(name);
    models[name] = connection.model(name, primary.schema);
  }
  const scope: DemoScope = { dbName, models };
  runtime = { scope, connection, dbName, ready: false };

  await runWithDemoScope(scope, async () => {
    clearSettingsCache();
    await seedDatabase({ force: false });
    let verified = await verifyDemoAccounts();
    if (!verified) {
      // A dedicated demo database is disposable. Reseed if required demo
      // accounts are missing so judges always get the three main accounts.
      await seedDatabase({ force: true });
      verified = await verifyDemoAccounts();
    }
    if (!verified) {
      throw new Error('The three required demo accounts could not be verified.');
    }
    const complaints = await models.Complaint.estimatedDocumentCount();
    if (complaints === 0) {
      await seedDatabase({ force: true });
      const ok = await verifyDemoAccounts();
      if (!ok) throw new Error('Demo seeding produced no verified demo accounts.');
    }
  });

  runtime.ready = true;
  // eslint-disable-next-line no-console
  console.log(`[demo] Isolated demo database ready (${dbName}). Production data is not used for demo sessions.`);
  return true;
}

/**
 * Starts the isolated demo database in production. Errors are caught by the
 * caller and never stop the production server from running; if it fails,
 * demo cards stay hidden and real logins continue to use production data.
 */
export function initIntegratedDemo(): Promise<boolean> {
  if (initPromise) return initPromise;
  initPromise = startIntegratedDemo().catch((err) => {
    // eslint-disable-next-line no-console
    console.error('[demo] Isolated demo database is unavailable:', err?.message || err);
    runtime = null;
    return false;
  });
  return initPromise;
}

export async function shutdownIntegratedDemo(): Promise<void> {
  if (runtime) {
    const conn = runtime.connection;
    runtime = null;
    initPromise = null;
    await conn.close().catch(() => undefined);
  }
}
