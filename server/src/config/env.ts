import path from 'path';
import dotenv from 'dotenv';

// Load server/.env first, then project root .env, then cwd .env.
dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });
dotenv.config();

function bool(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined || value === '') return fallback;
  return ['true', '1', 'yes', 'on'].includes(value.toLowerCase());
}

function num(value: string | undefined, fallback: number): number {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

const nodeEnv = process.env.NODE_ENV || 'development';
const isProd = nodeEnv === 'production';
const isTest = nodeEnv === 'test';
const serverRoot = path.resolve(__dirname, '../..');
const demoMode = bool(process.env.DEMO_MODE, false);
const allowDemoSeed = bool(process.env.ALLOW_DEMO_SEED, false);
// Explicit operator confirmation that the configured database is dedicated to demo data.
const demoIsolatedDb = bool(process.env.DEMO_ISOLATED_DB, false);
// Optional name for the separate isolated demo database used by the production
// service (default in production: "<production-db>-demo").
const demoDatabaseName = (process.env.DEMO_DATABASE_NAME || '').trim();
// Kill switch: set to true to disable the integrated isolated demo database.
const disableIsolatedDemo = bool(process.env.DISABLE_ISOLATED_DEMO, false);
// Demo seeding is never allowed in production unless the operator explicitly
// opts in with DEMO_MODE=true, ALLOW_DEMO_SEED=true and DEMO_ISOLATED_DB=true
// against an isolated demo database (database name must contain "demo").
const seedRequested = bool(process.env.SEED_ON_START, !isProd && !isTest);
const seedOnStart = seedRequested && (!isProd || (demoMode && allowDemoSeed && demoIsolatedDb));

let jwtSecret = process.env.JWT_SECRET || '';
if (!jwtSecret) {
  if (isProd) {
    throw new Error('JWT_SECRET must be set in production.');
  }
  jwtSecret = 'jantrack-dev-only-secret-do-not-use-in-production';
  // eslint-disable-next-line no-console
  console.warn('[env] JWT_SECRET is not set. Using an insecure development secret.');
}

export const env = {
  nodeEnv,
  isProd,
  isTest,
  port: num(process.env.PORT, 5000),
  host: process.env.HOST || '127.0.0.1',
  clientUrl: process.env.CLIENT_URL || 'http://localhost:5173',
  mongodbUri: process.env.MONGODB_URI || '',
  jwtSecret,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  cookieSecure: bool(process.env.COOKIE_SECURE, isProd),
  geminiApiKey: process.env.GEMINI_API_KEY || '',
  dataGovInApiKey: process.env.DATA_GOV_IN_API_KEY || '',
  geminiModel: process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
  googleClientId: process.env.GOOGLE_CLIENT_ID || '',
  cloudinary: {
    cloudName: process.env.CLOUDINARY_CLOUD_NAME || '',
    apiKey: process.env.CLOUDINARY_API_KEY || '',
    apiSecret: process.env.CLOUDINARY_API_SECRET || '',
  },
  maxUploadMb: num(process.env.MAX_UPLOAD_MB, 5),
  uploadDir: path.resolve(serverRoot, process.env.UPLOAD_DIR || 'uploads'),
  seedOnStart,
  demoMode,
  allowDemoSeed,
  demoIsolatedDb,
  demoDatabaseName,
  disableIsolatedDemo,
  // Optional separate demo deployment URL (cross-domain judge demo). Empty means same origin.
  demoAppUrl: (process.env.DEMO_APP_URL || '').trim(),
  bootstrapAdminEmail: process.env.BOOTSTRAP_ADMIN_EMAIL || '',
  bootstrapAdminPassword: process.env.BOOTSTRAP_ADMIN_PASSWORD || '',
  bootstrapAdminName: process.env.BOOTSTRAP_ADMIN_NAME || 'JanTrack Administrator',
  serveClient: bool(process.env.SERVE_CLIENT, false),
  clientDist: path.resolve(serverRoot, '../client/dist'),
  trustProxy: Number(process.env.TRUST_PROXY || 0) || 0,
  nominatimBaseUrl: 'https://nominatim.openstreetmap.org',
  nominatimUserAgent: 'JanTrack/1.0 (civic accountability demo application)',
};

export const cloudinaryEnabled = Boolean(
  env.cloudinary.cloudName && env.cloudinary.apiKey && env.cloudinary.apiSecret
);
export const geminiEnabled = Boolean(env.geminiApiKey);
