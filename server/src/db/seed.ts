import bcrypt from 'bcryptjs';
import { connectDB, disconnectDB } from './connect';
import { AuditLog } from '../models/AuditLog';
import { Category } from '../models/Category';
import { Complaint } from '../models/Complaint';
import { ComplaintHistory } from '../models/ComplaintHistory';
import { Counter } from '../models/Counter';
import { Department } from '../models/Department';
import { Escalation } from '../models/Escalation';
import { Notification } from '../models/Notification';
import { Setting } from '../models/Setting';
import { SuspiciousClosure } from '../models/SuspiciousClosure';
import { User } from '../models/User';
import { Verification } from '../models/Verification';
import { VerificationCycle } from '../models/VerificationCycle';
import { FeedbackReview } from '../models/FeedbackReview';
import { Locality } from '../models/Locality';
import { LocalityRequest } from '../models/LocalityRequest';
import { ResidenceVerification } from '../models/ResidenceVerification';
import { ensureDemoLocalities } from '../services/localities';
import { normalizeArea } from '../utils/area';
import { DEFAULT_SETTINGS, DEFAULT_SLA_HOURS, EvidenceKind, Priority, Severity, ComplaintStatus } from '../utils/constants';
import { clearSettingsCache } from '../services/settings';
import { env } from '../config/env';
import { demoIsolationConfigured } from '../middleware/demoGuard';

// ---------------------------------------------------------------------------
// Demo credentials. These accounts exist only for local demonstration.
// ---------------------------------------------------------------------------

export const DEMO_CREDENTIALS = [
  { role: 'Administrator', name: 'Maya Rao', email: 'admin@jantrack.demo', password: 'Admin@1234' },
  { role: 'Citizen (main demo)', name: 'Ravi Kumar', email: 'citizen@jantrack.demo', password: 'Citizen@1234' },
  { role: 'Citizen (Lucknow demo)', name: 'Ananya Verma', email: 'lucknow@jantrack.demo', password: 'Citizen@1234' },
  { role: 'Citizen (Lucknow demo)', name: 'Imran Ali', email: 'lucknow2@jantrack.demo', password: 'Citizen@1234' },
  { role: 'Citizen', name: 'Aisha Khan', email: 'aisha@jantrack.demo', password: 'Citizen@1234' },
  { role: 'Citizen', name: 'Mohit Sharma', email: 'mohit@jantrack.demo', password: 'Citizen@1234' },
  { role: 'Citizen', name: 'Sneha Patil', email: 'sneha@jantrack.demo', password: 'Citizen@1234' },
  { role: 'Citizen', name: 'Vikram Singh', email: 'vikram@jantrack.demo', password: 'Citizen@1234' },
  { role: 'Citizen', name: 'Neha Gupta', email: 'neha@jantrack.demo', password: 'Citizen@1234' },
  { role: 'Officer - Road Maintenance', name: 'Arjun Mehta', email: 'roads.officer@jantrack.demo', password: 'Officer@1234' },
  { role: 'Officer - Sanitation', name: 'Priya Nair', email: 'sanitation.officer@jantrack.demo', password: 'Officer@1234' },
  { role: 'Officer - Electrical', name: 'Imran Shaikh', email: 'electrical.officer@jantrack.demo', password: 'Officer@1234' },
  { role: 'Officer - Water Supply', name: 'Deepa Joshi', email: 'water.officer@jantrack.demo', password: 'Officer@1234' },
  { role: 'Officer - Sewerage', name: 'Rahul Verma', email: 'sewerage.officer@jantrack.demo', password: 'Officer@1234' },
  { role: 'Officer - Municipal Engineering', name: 'Kavita Desai', email: 'engineering.officer@jantrack.demo', password: 'Officer@1234' },
  { role: 'Frontline Staff - Road Maintenance', name: 'Sunil Yadav', email: 'frontline@jantrack.demo', password: 'Frontline@1234' },
];

const DEPARTMENTS = [
  { name: 'Road Maintenance', code: 'ROADS', description: 'Road repairs, potholes, footpaths and road safety hazards.', slaHours: { high: 24, medium: 72, low: 168 } },
  { name: 'Sanitation', code: 'SAN', description: 'Garbage collection, street sweeping and waste management.', slaHours: { high: 24, medium: 72, low: 168 } },
  { name: 'Electrical', code: 'ELEC', description: 'Streetlights and public electrical safety.', slaHours: { high: 24, medium: 72, low: 168 } },
  { name: 'Water Supply', code: 'WATER', description: 'Drinking water supply, pipelines and water leakage.', slaHours: { high: 24, medium: 72, low: 168 } },
  { name: 'Sewerage', code: 'SEWER', description: 'Drains, sewers, manholes and wastewater overflow.', slaHours: { high: 24, medium: 72, low: 168 } },
  { name: 'Municipal Engineering', code: 'ENGG', description: 'Public infrastructure such as footpaths, railings, benches and signs.', slaHours: { high: 48, medium: 120, low: 240 } },
];

const CATEGORIES = [
  { name: 'Road Damage & Potholes', slug: 'road-damage-potholes', dept: 'ROADS', basePriority: 'medium', description: 'Damaged roads, potholes, cracks and road hazards.', keywords: ['pothole', 'potholes', 'road', 'pavement', 'asphalt', 'crater', 'speed breaker', 'speedbreaker', 'road damage', 'cracked road', 'bad road', 'road surface'] },
  { name: 'Garbage & Sanitation', slug: 'garbage-sanitation', dept: 'SAN', basePriority: 'medium', description: 'Garbage accumulation, overflowing bins and waste collection.', keywords: ['garbage', 'trash', 'waste', 'dump', 'dumping', 'litter', 'dustbin', 'bin', 'sweeping', 'sanitation', 'rubbish', 'debris', 'not collected'] },
  { name: 'Streetlights & Electrical', slug: 'streetlights-electrical', dept: 'ELEC', basePriority: 'medium', description: 'Broken streetlights, exposed wires and electrical hazards.', keywords: ['streetlight', 'street light', 'street lamp', 'lamp post', 'lamppost', 'light', 'pole', 'wire', 'electrical', 'electric', 'power', 'sparking', 'flicker', 'transformer'] },
  { name: 'Water Supply', slug: 'water-supply', dept: 'WATER', basePriority: 'medium', description: 'Water supply problems, pipeline leakage and low pressure.', keywords: ['water', 'tap', 'pipeline', 'pipe', 'supply', 'leak', 'leakage', 'leaking', 'drinking water', 'no water', 'water tanker', 'tap water'] },
  { name: 'Drainage & Sewage', slug: 'drainage-sewage', dept: 'SEWER', basePriority: 'medium', description: 'Blocked drains, sewage overflow and open manholes.', keywords: ['sewage', 'sewer', 'drain', 'drainage', 'manhole', 'gutter', 'overflow', 'overflowing', 'blocked drain', 'wastewater', 'stink', 'smell'] },
  { name: 'Public Infrastructure', slug: 'public-infrastructure', dept: 'ENGG', basePriority: 'low', description: 'Damaged public property such as footpaths, benches, railings and signs.', keywords: ['footpath', 'sidewalk', 'bench', 'railing', 'signboard', 'sign board', 'park', 'playground', 'bus stop', 'shelter', 'wall', 'bridge', 'public property', 'toilet', 'public building'] },
  { name: 'Other Public Issue', slug: 'other-public-issue', dept: 'ENGG', basePriority: 'medium', description: 'Any other public problem that does not fit the categories above.', keywords: ['other', 'issue', 'problem', 'maintenance', 'stray', 'dog', 'cattle', 'noise'] },
];

const LOCATIONS: Record<string, { lat: number; lng: number; address: string; area: string; district: string; state: string; pincode: string }> = {
  indiranagar: { lat: 12.9784, lng: 77.6408, address: '100 Feet Road, Indiranagar (demonstration record)', area: 'Indiranagar (demo)', district: 'Bengaluru Urban (demo)', state: 'Karnataka', pincode: '560038' },
  koramangala: { lat: 12.9352, lng: 77.6245, address: '80 Feet Road, Koramangala 4th Block (demonstration record)', area: 'Koramangala (demo)', district: 'Bengaluru Urban (demo)', state: 'Karnataka', pincode: '560034' },
  jayanagar: { lat: 12.925, lng: 77.5938, address: '11th Main Road, Jayanagar 4th Block (demonstration record)', area: 'Jayanagar (demo)', district: 'Bengaluru Urban (demo)', state: 'Karnataka', pincode: '560041' },
  hsr: { lat: 12.9116, lng: 77.6389, address: '27th Main Road, HSR Layout Sector 2 (demonstration record)', area: 'HSR Layout (demo)', district: 'Bengaluru Urban (demo)', state: 'Karnataka', pincode: '560102' },
  whitefield: { lat: 12.9698, lng: 77.75, address: 'Main Road, Whitefield (demonstration record)', area: 'Whitefield (demo)', district: 'Bengaluru Urban (demo)', state: 'Karnataka', pincode: '560066' },
  malleshwaram: { lat: 13.0068, lng: 77.5713, address: 'Sampige Road, Malleshwaram (demonstration record)', area: 'Malleshwaram (demo)', district: 'Bengaluru Urban (demo)', state: 'Karnataka', pincode: '560003' },
  hebbal: { lat: 13.0358, lng: 77.597, address: 'Outer Ring Road, Hebbal (demonstration record)', area: 'Hebbal (demo)', district: 'Bengaluru Urban (demo)', state: 'Karnataka', pincode: '560024' },
  // Lucknow, Uttar Pradesh
  gomtinagar: { lat: 26.8528, lng: 81.0085, address: 'Vibhuti Khand, Gomti Nagar, Lucknow (demonstration record)', area: 'Gomti Nagar (demo)', district: 'Lucknow (demo)', state: 'Uttar Pradesh', pincode: '226010' },
  hazratganj: { lat: 26.8489, lng: 80.9462, address: 'Hazratganj Crossing, Lucknow (demonstration record)', area: 'Hazratganj (demo)', district: 'Lucknow (demo)', state: 'Uttar Pradesh', pincode: '226001' },
  aliganj: { lat: 26.8933, lng: 80.9436, address: 'Sector H, Aliganj, Lucknow (demonstration record)', area: 'Aliganj (demo)', district: 'Lucknow (demo)', state: 'Uttar Pradesh', pincode: '226024' },
  indiranagarlko: { lat: 26.8882, lng: 81.0102, address: 'Indira Nagar Garden Road, Lucknow (demonstration record)', area: 'Indira Nagar (demo)', district: 'Lucknow (demo)', state: 'Uttar Pradesh', pincode: '226016' },
  alambagh: { lat: 26.801, lng: 80.9001, address: 'Alambagh Bus Stand Road, Lucknow (demonstration record)', area: 'Alambagh (demo)', district: 'Lucknow (demo)', state: 'Uttar Pradesh', pincode: '226005' },
};

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

interface DemoSpec {
  title: string;
  description: string;
  citizenKey: 'ravi' | 'aisha' | 'mohit' | 'sneha' | 'vikram' | 'neha' | 'lucknow' | 'lucknow2';
  categorySlug: string;
  priority: Priority;
  severity: Severity;
  status: ComplaintStatus;
  locationKey: keyof typeof LOCATIONS;
  createdAt: Date;
  acceptedAt?: Date;
  startedAt?: Date;
  resolvedAt?: Date;
  verificationSubmittedAt?: Date;
  verifiedAt?: Date;
  reopenedAt?: Date;
  images?: Array<{ url: string; kind: EvidenceKind }>;
  resolutionNote?: string;
  verifiedBy?: string[];
  rejectedBy?: { citizenKey: string; comment: string; at: Date };
  escalation?: { reason: string; at: Date; previousStatus: ComplaintStatus };
  flag?: { reasons: string[]; score: number; riskLevel: 'low' | 'medium' | 'high'; status: 'pending' | 'under_review' };
  officerKey?: string | null;
  staffKey?: string | null;
  reopenCount?: number;
  rejectionCount?: number;
  verificationRound?: number;
}

interface Actor {
  id?: string | null;
  name?: string | null;
  role: 'citizen' | 'officer' | 'frontline' | 'admin' | 'system';
}

function idStr(v: any): string {
  return String(v._id || v);
}

async function clearAll() {
  await Promise.all([
    AuditLog.deleteMany({}),
    Category.deleteMany({}),
    Complaint.deleteMany({}),
    ComplaintHistory.deleteMany({}),
    Counter.deleteMany({}),
    Department.deleteMany({}),
    Escalation.deleteMany({}),
    Notification.deleteMany({}),
    Setting.deleteMany({}),
    SuspiciousClosure.deleteMany({}),
    User.deleteMany({}),
    Verification.deleteMany({}),
    VerificationCycle.deleteMany({}),
    FeedbackReview.deleteMany({}),
    Locality.deleteMany({}),
    LocalityRequest.deleteMany({}),
    ResidenceVerification.deleteMany({}),
  ]);
  clearSettingsCache();
}

export async function seedDatabase(opts: { force?: boolean } = {}): Promise<{ seeded: boolean; summary?: Record<string, number> }> {
  // Demo seeding creates accounts with public passwords. Never allow it in
  // production unless the operator explicitly enables demo mode, demo seeding
  // and isolation against a separate demo database (name contains "demo").
  if (env.isProd && !demoIsolationConfigured()) {
    throw new Error(
      'Demo seeding is disabled in production. Use the secure bootstrap administrator variables instead. Set DEMO_MODE=true, ALLOW_DEMO_SEED=true and DEMO_ISOLATED_DB=true only against a separate demo database whose name contains "demo".'
    );
  }
  const existingUsers = await User.estimatedDocumentCount();
  if (existingUsers > 0 && !opts.force) {
    return { seeded: false };
  }
  if (opts.force) {
    await clearAll();
  } else {
    // Database is empty, but clear any partial leftovers to be safe.
    await clearAll();
  }

  const now = new Date();
  const ago = (ms: number) => new Date(now.getTime() - ms);

  // --- Platform settings -----------------------------------------------------
  for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
    await Setting.create({ key, value });
  }
  clearSettingsCache();

  // --- Localities (admin-managed list; demo flag is clearly set) --------------",
  const localityDocs = await ensureDemoLocalities(true);
  const localityByName = new Map<string, any>();
  for (const l of localityDocs) localityByName.set(normalizeArea(l.name), l);

  // --- Departments -----------------------------------------------------------
  const deptDocs: Record<string, any> = {};
  for (const d of DEPARTMENTS) {
    deptDocs[d.code] = await Department.create({
      name: d.name,
      code: d.code,
      description: d.description,
      slaHours: d.slaHours,
      isActive: true,
      isDemonstration: true,
    });
  }

  // --- Categories ------------------------------------------------------------
  const catDocs: Record<string, any> = {};
  for (const c of CATEGORIES) {
    catDocs[c.slug] = await Category.create({
      name: c.name,
      slug: c.slug,
      department: deptDocs[c.dept]._id,
      description: c.description,
      keywords: c.keywords,
      basePriority: c.basePriority as Priority,
      isActive: true,
    });
  }

  // --- Users -----------------------------------------------------------------
  const adminHash = await bcrypt.hash('Admin@1234', 10);
  const officerHash = await bcrypt.hash('Officer@1234', 10);
  const citizenHash = await bcrypt.hash('Citizen@1234', 10);

  const admin = await User.create({
    name: 'Maya Rao',
    email: 'admin@jantrack.demo',
    passwordHash: adminHash,
    role: 'admin',
    designation: 'Platform Administrator',
    isActive: true,
    isDemo: true,
  });

  const users: Record<string, any> = {};
  const officerDefs = [
    ['roadsOff', 'Arjun Mehta', 'roads.officer@jantrack.demo', 'ROADS', 'Assistant Engineer (Roads)'],
    ['sanOff', 'Priya Nair', 'sanitation.officer@jantrack.demo', 'SAN', 'Sanitation Inspector'],
    ['elecOff', 'Imran Shaikh', 'electrical.officer@jantrack.demo', 'ELEC', 'Electrical Supervisor'],
    ['waterOff', 'Deepa Joshi', 'water.officer@jantrack.demo', 'WATER', 'Water Works Engineer'],
    ['sewerOff', 'Rahul Verma', 'sewerage.officer@jantrack.demo', 'SEWER', 'Sewerage Inspector'],
    ['engOff', 'Kavita Desai', 'engineering.officer@jantrack.demo', 'ENGG', 'Municipal Engineer'],
  ] as const;
  for (const [key, name, email, deptCode, designation] of officerDefs) {
    users[key] = await User.create({
      name,
      email,
      passwordHash: officerHash,
      role: 'officer',
      department: deptDocs[deptCode]._id,
      designation,
      isActive: true,
      isDemo: true,
    });
  }

  // Frontline staff demo account.
  users.frontOff = await User.create({
    name: 'Sunil Yadav',
    email: 'frontline@jantrack.demo',
    passwordHash: await bcrypt.hash('Frontline@1234', 10),
    role: 'frontline',
    department: deptDocs.ROADS._id,
    designation: 'Field Supervisor (Roads)',
    isActive: true,
    isDemo: true,
  });

  // Every citizen has a registered area. Verification and area views use this area.
  const citizenDefs = [
    ['ravi', 'Ravi Kumar', 'citizen@jantrack.demo', 'Indiranagar (demo)', 'Bengaluru Urban (demo)', 'Karnataka', '560038'],
    ['aisha', 'Aisha Khan', 'aisha@jantrack.demo', 'HSR Layout (demo)', 'Bengaluru Urban (demo)', 'Karnataka', '560102'],
    ['mohit', 'Mohit Sharma', 'mohit@jantrack.demo', 'Whitefield (demo)', 'Bengaluru Urban (demo)', 'Karnataka', '560066'],
    ['sneha', 'Sneha Patil', 'sneha@jantrack.demo', 'Malleshwaram (demo)', 'Bengaluru Urban (demo)', 'Karnataka', '560003'],
    ['vikram', 'Vikram Singh', 'vikram@jantrack.demo', 'Jayanagar (demo)', 'Bengaluru Urban (demo)', 'Karnataka', '560041'],
    ['neha', 'Neha Gupta', 'neha@jantrack.demo', 'Hebbal (demo)', 'Bengaluru Urban (demo)', 'Karnataka', '560024'],
    ['lucknow', 'Ananya Verma', 'lucknow@jantrack.demo', 'Gomti Nagar (demo)', 'Lucknow (demo)', 'Uttar Pradesh', '226010'],
    ['lucknow2', 'Imran Ali', 'lucknow2@jantrack.demo', 'Hazratganj (demo)', 'Lucknow (demo)', 'Uttar Pradesh', '226001'],
  ] as const;
  for (const [key, name, email, area, district, state, pincode] of citizenDefs) {
    const locality = localityByName.get(normalizeArea(area));
    users[key] = await User.create({
      name,
      email,
      passwordHash: citizenHash,
      role: 'citizen',
      phone: key === 'ravi' ? '9000000001' : undefined,
      address:
        key === 'ravi'
          ? { line: '12, 4th Cross, Demo Layout', area, district, state, pincode, localityId: locality ? locality._id : null }
          : { area, district, state, pincode, localityId: locality ? locality._id : null },
      isActive: true,
      isDemo: true,
    });
  }

  // Demo accounts are older than the default minimum voter account age.
  await User.collection.updateMany({ isDemo: true }, { $set: { createdAt: ago(90 * DAY) } });

  // --- Complaints ------------------------------------------------------------
  const yearSeq: Record<number, number> = {};
  const nextId = (date: Date) => {
    const y = date.getFullYear();
    yearSeq[y] = (yearSeq[y] || 0) + 1;
    return `JT-${y}-${String(yearSeq[y]).padStart(6, '0')}`;
  };

  const categoryDept: Record<string, { cat: any; dept: any }> = {};
  for (const c of CATEGORIES) {
    categoryDept[c.slug] = { cat: catDocs[c.slug], dept: deptDocs[c.dept] };
  }
  const officerForDeptCode: Record<string, string> = {
    ROADS: 'roadsOff',
    SAN: 'sanOff',
    ELEC: 'elecOff',
    WATER: 'waterOff',
    SEWER: 'sewerOff',
    ENGG: 'engOff',
  };

  const beforeImg = '/uploads/demo/pothole-before.jpg';
  const afterImg = '/uploads/demo/pothole-after.jpg';

  const specs: DemoSpec[] = [
    // 1. Citizen verified: road cave-in (old, with photos and 4 votes)
    {
      title: 'Road cave-in near HSR bus stop',
      description: 'A large section of the road has caved in near the HSR Layout bus stop. The depression is about two feet wide and fills with water. Two-wheelers are swerving to avoid it.',
      citizenKey: 'aisha',
      categorySlug: 'road-damage-potholes',
      priority: 'high',
      severity: 'critical',
      status: 'citizen_verified',
      locationKey: 'hsr',
      createdAt: ago(150 * DAY),
      acceptedAt: ago(150 * DAY - 2 * HOUR),
      startedAt: ago(149 * DAY),
      resolvedAt: ago(148 * DAY),
      verificationSubmittedAt: ago(148 * DAY - 20 * MINUTE),
      verifiedAt: ago(147 * DAY),
      images: [
        { url: beforeImg, kind: 'before' },
        { url: afterImg, kind: 'after' },
      ],
      resolutionNote: 'The cave-in was cleared, filled with gravel and aggregate, compacted, and the road surface was re-laid with fresh asphalt.',
      verifiedBy: ['aisha'],
    },
    // 2. Citizen verified: garbage
    {
      title: 'Overflowing garbage bins at Jayanagar market',
      description: 'Garbage bins outside the Jayanagar 4th Block market have not been emptied for four days. Waste is spilling onto the footpath and the smell is very bad in the evening.',
      citizenKey: 'ravi',
      categorySlug: 'garbage-sanitation',
      priority: 'medium',
      severity: 'moderate',
      status: 'citizen_verified',
      locationKey: 'jayanagar',
      createdAt: ago(120 * DAY),
      acceptedAt: ago(120 * DAY - 3 * HOUR),
      startedAt: ago(119 * DAY),
      resolvedAt: ago(119 * DAY - 2 * HOUR),
      verificationSubmittedAt: ago(119 * DAY - 90 * MINUTE),
      verifiedAt: ago(118 * DAY),
      resolutionNote: 'Bins were emptied, the spilled waste was removed and the area was washed and disinfected. Collection schedule was restored.',
      verifiedBy: ['ravi'],
    },
    // 3. Citizen verified: streetlight
    {
      title: 'Broken streetlight on Koramangala 80 Feet Road',
      description: 'The streetlight in front of the vegetable shop on 80 Feet Road is not working for the last two weeks. The whole stretch is dark at night and it feels unsafe to walk.',
      citizenKey: 'mohit',
      categorySlug: 'streetlights-electrical',
      priority: 'medium',
      severity: 'moderate',
      status: 'citizen_verified',
      locationKey: 'koramangala',
      createdAt: ago(95 * DAY),
      acceptedAt: ago(95 * DAY - 2 * HOUR),
      startedAt: ago(94 * DAY),
      resolvedAt: ago(94 * DAY - 3 * HOUR),
      verificationSubmittedAt: ago(94 * DAY - 100 * MINUTE),
      verifiedAt: ago(93 * DAY),
      resolutionNote: 'The faulty cable and fuse were replaced and the lamp was tested. The streetlight is working again.',
      verifiedBy: ['mohit'],
    },
    // 4. Citizen verified: water leak
    {
      title: 'Water pipeline leaking on Sampige Road',
      description: 'Drinking water is leaking continuously from a pipeline joint near the corner of Sampige Road. A lot of water is being wasted and the road has become slippery.',
      citizenKey: 'sneha',
      categorySlug: 'water-supply',
      priority: 'high',
      severity: 'major',
      status: 'citizen_verified',
      locationKey: 'malleshwaram',
      createdAt: ago(60 * DAY),
      acceptedAt: ago(60 * DAY - 1 * HOUR),
      startedAt: ago(59 * DAY),
      resolvedAt: ago(59 * DAY - 4 * HOUR),
      verificationSubmittedAt: ago(59 * DAY - 3 * HOUR),
      verifiedAt: ago(58 * DAY),
      resolutionNote: 'The damaged pipe joint was cut out and replaced with a new coupling. The leak was stopped and the road was cleaned.',
      verifiedBy: ['sneha'],
    },
    // 5. Under review (awaiting acceptance) - recent
    {
      title: 'Streetlight near Whitefield park gate is not working',
      description: 'The streetlight near the park gate in Whitefield has been dark for three nights. Children play in the park in the evening and the gate area is completely dark.',
      citizenKey: 'ravi',
      categorySlug: 'streetlights-electrical',
      priority: 'low',
      severity: 'minor',
      status: 'under_review',
      locationKey: 'whitefield',
      createdAt: ago(2 * DAY),
    },
    // 6. Assigned - sanitation
    {
      title: 'Garbage not collected for a week in Indiranagar lane',
      description: 'The garbage collection van has not come to our lane in Indiranagar for one week. Household waste is piling up near the corner and stray dogs are spreading it on the road.',
      citizenKey: 'neha',
      categorySlug: 'garbage-sanitation',
      priority: 'medium',
      severity: 'moderate',
      status: 'assigned',
      locationKey: 'indiranagar',
      createdAt: ago(3 * DAY),
      acceptedAt: ago(3 * DAY - 4 * HOUR),
    },
    // 7. In progress (overdue) - water supply
    {
      title: 'No water supply in Hebbal lane 4 for three days',
      description: 'There has been no water supply in lane 4 of our layout in Hebbal for three days. Around 30 families are affected and we are buying water from tankers every day.',
      citizenKey: 'vikram',
      categorySlug: 'water-supply',
      priority: 'medium',
      severity: 'moderate',
      status: 'in_progress',
      locationKey: 'hebbal',
      createdAt: ago(5 * DAY),
      acceptedAt: ago(5 * DAY - 3 * HOUR),
      startedAt: ago(4 * DAY),
    },
    // 8. In progress (high priority, overdue) - open manhole
    {
      title: 'Open manhole on Koramangala footpath',
      description: 'A manhole cover is missing on the footpath near the Koramangala 4th Block junction. The hole is open and deep, and a child almost fell into it yesterday evening. It is very dangerous at night.',
      citizenKey: 'ravi',
      categorySlug: 'drainage-sewage',
      priority: 'high',
      severity: 'critical',
      status: 'in_progress',
      locationKey: 'koramangala',
      createdAt: ago(6 * DAY),
      acceptedAt: ago(6 * DAY - 50 * MINUTE),
      startedAt: ago(6 * DAY - 4 * HOUR),
    },
    // 9. Marked resolved (waiting for officer to submit verification) - infrastructure
    {
      title: 'Damaged footpath tiles near Jayanagar park',
      description: 'Several footpath tiles near the park entrance in Jayanagar are broken and lifted. People trip on them, especially older persons in the morning.',
      citizenKey: 'aisha',
      categorySlug: 'public-infrastructure',
      priority: 'low',
      severity: 'minor',
      status: 'marked_resolved',
      locationKey: 'jayanagar',
      createdAt: ago(12 * DAY),
      acceptedAt: ago(12 * DAY - 5 * HOUR),
      startedAt: ago(10 * DAY),
      resolvedAt: ago(2 * DAY),
      resolutionNote: 'Loose and broken tiles were removed and replaced. The edges were fixed with cement and the surface was levelled.',
    },
    // 10. Awaiting verification by the complainant - MAIN DEMO complaint, before + after photos
    {
      title: 'Large pothole on 100 Feet Road near school gate',
      description: 'There is a large pothole on 100 Feet Road right in front of the school gate. It fills with water after rain and two-wheelers are skidding there every morning. It is getting bigger each week.',
      citizenKey: 'ravi',
      categorySlug: 'road-damage-potholes',
      priority: 'high',
      severity: 'major',
      status: 'awaiting_verification',
      locationKey: 'indiranagar',
      createdAt: ago(4 * DAY),
      acceptedAt: ago(4 * DAY - 2 * HOUR),
      startedAt: ago(3 * DAY),
      resolvedAt: ago(7 * HOUR),
      verificationSubmittedAt: ago(6 * HOUR),
      images: [
        { url: beforeImg, kind: 'before' },
        { url: afterImg, kind: 'after' },
      ],
      resolutionNote: 'The pothole was cleaned of loose mud, filled with aggregate in two layers, compacted with a roller and sealed with fresh asphalt. The surface is now level with the road.',
      verifiedBy: [],
    },
    // 11. Reopened after citizen rejection - sewage overflow
    {
      title: 'Sewage overflowing near school wall in HSR Layout',
      description: 'Sewage water is overflowing from a blocked drain near the school wall in HSR Layout Sector 2. The water is flowing on the road where children walk to school every day.',
      citizenKey: 'sneha',
      categorySlug: 'drainage-sewage',
      priority: 'high',
      severity: 'critical',
      status: 'reopened',
      locationKey: 'hsr',
      createdAt: ago(9 * DAY),
      acceptedAt: ago(9 * DAY - 90 * MINUTE),
      startedAt: ago(9 * DAY - 6 * HOUR),
      resolvedAt: ago(7 * DAY),
      verificationSubmittedAt: ago(7 * DAY - 40 * MINUTE),
      reopenedAt: ago(6 * DAY),
      resolutionNote: 'The drain was cleaned and the blockage was removed.',
      rejectedBy: { citizenKey: 'vikram', comment: 'The drain is still blocked and sewage is flowing on the road today morning. Nothing was fixed.', at: ago(6 * DAY) },
    },
    // 12. Escalated after reopening - potholes on market road
    {
      title: 'Deep potholes on Jayanagar market road causing accidents',
      description: 'There are deep potholes on the road behind Jayanagar market. Two scooter riders fell last week. The holes were partly filled earlier but they opened again within days.',
      citizenKey: 'vikram',
      categorySlug: 'road-damage-potholes',
      priority: 'high',
      severity: 'major',
      status: 'escalated',
      locationKey: 'jayanagar',
      createdAt: ago(20 * DAY),
      acceptedAt: ago(20 * DAY - 4 * HOUR),
      startedAt: ago(19 * DAY),
      resolvedAt: ago(13 * DAY),
      verificationSubmittedAt: ago(13 * DAY - 30 * MINUTE),
      reopenedAt: ago(12 * DAY),
      resolutionNote: 'Potholes were filled with soil and stones.',
      rejectedBy: { citizenKey: 'sneha', comment: 'The potholes opened again the next day. Soil was washed away and the road is still dangerous.', at: ago(12 * DAY) },
      escalation: {
        reason: 'No work has started after the complaint was reopened. The potholes are causing accidents every day and the deadline has passed.',
        at: ago(3 * DAY),
        previousStatus: 'reopened',
      },
    },
    // 13. Suspicious closure flag (high risk, pending) - closed fast without after photo
    {
      title: 'Broken road sign board on Whitefield main road',
      description: 'The road sign board near the Whitefield main road junction is bent and hanging from its pole. It is hard for drivers to read the sign.',
      citizenKey: 'mohit',
      categorySlug: 'road-damage-potholes',
      priority: 'medium',
      severity: 'moderate',
      status: 'awaiting_verification',
      locationKey: 'whitefield',
      createdAt: ago(10 * HOUR),
      acceptedAt: ago(9 * HOUR - 40 * MINUTE),
      startedAt: ago(9 * HOUR - 20 * MINUTE),
      resolvedAt: ago(8 * HOUR - 30 * MINUTE),
      verificationSubmittedAt: ago(8 * HOUR - 10 * MINUTE),
      resolutionNote: 'Fixed.',
      flag: {
        reasons: [
          'Closed unusually quickly: work was marked complete about 1.5 hours after the complaint was created (review threshold: 6 hours).',
          'No after-repair photograph is attached as evidence.',
          'Resolution note is very short and does not describe the work done.',
        ],
        score: 5,
        riskLevel: 'high',
        status: 'pending',
      },
    },
    // 14. Suspicious closure flag (medium risk, pending) - streetlight closed quickly without photo
    {
      title: 'Streetlight flickering on Hebbal Outer Ring Road',
      description: 'The streetlight on the Outer Ring Road service road in Hebbal is flickering all night. It switches on and off every few minutes.',
      citizenKey: 'neha',
      categorySlug: 'streetlights-electrical',
      priority: 'medium',
      severity: 'moderate',
      status: 'awaiting_verification',
      locationKey: 'hebbal',
      createdAt: ago(22 * HOUR),
      acceptedAt: ago(20 * HOUR),
      startedAt: ago(19 * HOUR),
      resolvedAt: ago(18 * HOUR),
      verificationSubmittedAt: ago(17 * HOUR),
      resolutionNote: 'Replaced the fuse and checked the light. It is stable now.',
      flag: {
        reasons: [
          'Closed unusually quickly: work was marked complete about 2.0 hours after the complaint was created (review threshold: 6 hours).',
          'No after-repair photograph is attached as evidence.',
        ],
        score: 4,
        riskLevel: 'medium',
        status: 'pending',
      },
    },
    // -----------------------------------------------------------------------
    // Lucknow demo complaints (Uttar Pradesh). Two active complaints in
    // Gomti Nagar so the duplicate-area pop-up can be tried with lucknow@jantrack.demo.
    // -----------------------------------------------------------------------
    // L1. In progress - Gomti Nagar pothole (active)
    {
      title: 'Deep pothole on Vibhuti Khand road near crossing',
      description: 'A deep pothole has formed on the Vibhuti Khand road near the crossing in Gomti Nagar. Two-wheelers slow down sharply to avoid it and it fills with muddy water after rain.',
      citizenKey: 'lucknow',
      categorySlug: 'road-damage-potholes',
      priority: 'high',
      severity: 'major',
      status: 'in_progress',
      locationKey: 'gomtinagar',
      createdAt: ago(2 * DAY),
      acceptedAt: ago(2 * DAY - 2 * HOUR),
      startedAt: ago(1 * DAY),
    },
    // L2. Under review - Gomti Nagar garbage (active)
    {
      title: 'Garbage not collected in Gomti Nagar sector 4',
      description: 'Household garbage in sector 4 of Gomti Nagar has not been collected for five days. The bins near the park are overflowing and stray dogs are pulling waste onto the road.',
      citizenKey: 'lucknow',
      categorySlug: 'garbage-sanitation',
      priority: 'medium',
      severity: 'moderate',
      status: 'under_review',
      locationKey: 'gomtinagar',
      createdAt: ago(1 * DAY),
    },
    // L3. Awaiting verification by the complainant - Gomti Nagar streetlight
    {
      title: 'Streetlight not working near Gomti Nagar railway station',
      description: 'The streetlight on the road leading to Gomti Nagar railway station has been off for a week. The footpath is completely dark at night and commuters find it unsafe.',
      citizenKey: 'lucknow',
      categorySlug: 'streetlights-electrical',
      priority: 'medium',
      severity: 'moderate',
      status: 'awaiting_verification',
      locationKey: 'gomtinagar',
      createdAt: ago(6 * DAY),
      acceptedAt: ago(6 * DAY - 3 * HOUR),
      startedAt: ago(5 * DAY),
      resolvedAt: ago(2 * DAY),
      verificationSubmittedAt: ago(2 * DAY - 40 * MINUTE),
      images: [
        { url: beforeImg, kind: 'before' },
        { url: afterImg, kind: 'after' },
      ],
      resolutionNote: 'The damaged cable and fuse were replaced and a new LED lamp was fitted. The light was tested at night and is working.',
    },
    // L4. Assigned - Hazratganj open manhole (active)
    {
      title: 'Open manhole on Hazratganj footpath near bookstore',
      description: 'A manhole cover is missing on the footpath near the bookstore in Hazratganj. The hole is open and about two feet deep. A child nearly stepped into it in the evening.',
      citizenKey: 'lucknow2',
      categorySlug: 'drainage-sewage',
      priority: 'high',
      severity: 'critical',
      status: 'assigned',
      locationKey: 'hazratganj',
      createdAt: ago(15 * HOUR),
      acceptedAt: ago(13 * HOUR),
    },
    // L5. Citizen verified - Hazratganj garbage dumping
    {
      title: 'Garbage dumped near Hazratganj crossing every night',
      description: 'Waste is being dumped on the road near Hazratganj crossing every night. By morning the pile spreads on the footpath and gives off a bad smell.',
      citizenKey: 'lucknow2',
      categorySlug: 'garbage-sanitation',
      priority: 'medium',
      severity: 'moderate',
      status: 'citizen_verified',
      locationKey: 'hazratganj',
      createdAt: ago(14 * DAY),
      acceptedAt: ago(14 * DAY - 4 * HOUR),
      startedAt: ago(13 * DAY),
      resolvedAt: ago(13 * DAY - 2 * HOUR),
      verificationSubmittedAt: ago(13 * DAY - 90 * MINUTE),
      verifiedAt: ago(12 * DAY),
      images: [
        { url: beforeImg, kind: 'before' },
        { url: afterImg, kind: 'after' },
      ],
      resolutionNote: 'The dumped waste was cleared and a no-dumping notice board was placed. The area was washed and a night collection point was arranged.',
      verifiedBy: ['lucknow2'],
    },
    // L6. In progress - Aliganj water supply
    {
      title: 'No water supply in Aliganj sector H for two days',
      description: 'There has been no water supply in sector H of Aliganj for two days. Around 40 families are affected and have to buy water from tankers.',
      citizenKey: 'lucknow2',
      categorySlug: 'water-supply',
      priority: 'medium',
      severity: 'moderate',
      status: 'in_progress',
      locationKey: 'aliganj',
      createdAt: ago(5 * DAY),
      acceptedAt: ago(5 * DAY - 3 * HOUR),
      startedAt: ago(4 * DAY),
    },
    // L7. Marked resolved - Indira Nagar footpath
    {
      title: 'Broken footpath tiles near Indira Nagar garden',
      description: 'Several footpath tiles near the garden gate in Indira Nagar are broken and raised. Morning walkers trip on the loose pieces.',
      citizenKey: 'lucknow',
      categorySlug: 'public-infrastructure',
      priority: 'low',
      severity: 'minor',
      status: 'marked_resolved',
      locationKey: 'indiranagarlko',
      createdAt: ago(8 * DAY),
      acceptedAt: ago(8 * DAY - 5 * HOUR),
      startedAt: ago(6 * DAY),
      resolvedAt: ago(1 * DAY),
      resolutionNote: 'Broken tiles were removed and new tiles were fitted and levelled with cement.',
    },
    // L8. Reopened after the complainant rejected the repair - Alambagh sewage overflow
    {
      title: 'Sewage overflowing near Alambagh bus stand',
      description: 'Sewage water is overflowing from a blocked drain near the Alambagh bus stand. The water is spreading on the road and passengers are forced to walk through it.',
      citizenKey: 'lucknow',
      categorySlug: 'drainage-sewage',
      priority: 'high',
      severity: 'critical',
      status: 'reopened',
      locationKey: 'alambagh',
      createdAt: ago(10 * DAY),
      acceptedAt: ago(10 * DAY - 2 * HOUR),
      startedAt: ago(9 * DAY),
      resolvedAt: ago(7 * DAY),
      verificationSubmittedAt: ago(7 * DAY - 45 * MINUTE),
      reopenedAt: ago(6 * DAY),
      resolutionNote: 'The drain was partly cleaned.',
      rejectedBy: { citizenKey: 'lucknow', comment: 'The drain is still blocked and sewage is still flowing on the road near the bus stand.', at: ago(6 * DAY) },
    },
    // F1. Assigned to frontline staff - Indiranagar road repair (active field work)
    {
      title: 'Broken road edge and loose gravel near Indiranagar 100 Feet Road',
      description: 'The road edge near the 100 Feet Road bus shelter has broken away and loose gravel is spread on the road. Two-wheelers skid when they pass over it, especially at night.',
      citizenKey: 'neha',
      categorySlug: 'road-damage-potholes',
      priority: 'medium',
      severity: 'moderate',
      status: 'assigned',
      locationKey: 'indiranagar',
      createdAt: ago(30 * HOUR),
      acceptedAt: ago(28 * HOUR),
      staffKey: 'frontOff',
    },
  ];

  const system: Actor = { role: 'system', name: 'JanTrack system' };
  let complaintsCreated = 0;
  let votesCreated = 0;
  let flagsCreated = 0;
  let escalationsCreated = 0;

  const recentNotificationSpecs: Array<{ userId: string; type: string; title: string; message: string; complaint: any; link: string; createdAt: Date; read?: boolean }> = [];

  for (const spec of specs) {
    const { cat, dept } = categoryDept[spec.categorySlug];
    const citizen = users[spec.citizenKey];
    const deptCode = String(dept.code);
    const officerKey = spec.officerKey === undefined ? officerForDeptCode[deptCode] : spec.officerKey;
    const officer = officerKey ? users[officerKey] : null;
    const slaHours = dept.slaHours?.[spec.priority] || DEFAULT_SLA_HOURS[spec.priority];
    const slaDueAt = new Date(spec.createdAt.getTime() + slaHours * HOUR);
    const loc = LOCATIONS[spec.locationKey];
    const complaintId = nextId(spec.createdAt);
    const hasRejection = Boolean(spec.rejectedBy);
    const round = spec.verificationRound ?? (hasRejection ? 2 : 1);
    const verifiedCount = spec.verifiedBy ? spec.verifiedBy.length : 0;

    const locality = localityByName.get(normalizeArea(loc.area));
    const imageDocs = (spec.images || []).map((img) => ({
      url: img.url,
      kind: img.kind,
      storage: 'local' as const,
      uploadedBy: img.kind === 'before' ? citizen._id : officer ? officer._id : citizen._id,
      uploadedAt: img.kind === 'before' ? spec.createdAt : spec.resolvedAt || spec.createdAt,
    }));

    const complaint = await Complaint.create({
      complaintId,
      title: spec.title,
      description: spec.description,
      citizen: citizen._id,
      category: cat._id,
      department: dept._id,
      assignedOfficer: officer ? officer._id : null,
      assignedStaff: spec.staffKey ? users[spec.staffKey]._id : null,
      priority: spec.priority,
      severity: spec.severity,
      status: spec.status,
      isDemo: true,
      createdAt: spec.createdAt,
      slaHours,
      slaDueAt,
      assignedAt: spec.acceptedAt || null,
      resolvedAt: spec.resolvedAt || null,
      verificationSubmittedAt: spec.verificationSubmittedAt || null,
      verifiedAt: spec.verifiedAt || null,
      reopenedAt: spec.reopenedAt || null,
      verificationRound: round,
      verifiedCount: spec.status === 'citizen_verified' || spec.status === 'awaiting_verification' ? verifiedCount : 0,
      rejectedCount: hasRejection ? 1 : 0,
      reopenCount: spec.reopenCount ?? (hasRejection ? 1 : 0),
      rejectionCount: spec.rejectionCount ?? (hasRejection ? 1 : 0),
      location: {
        lat: loc.lat,
        lng: loc.lng,
        geo: { type: 'Point', coordinates: [loc.lng, loc.lat] },
        address: loc.address,
        area: loc.area,
        localityId: locality ? locality._id : null,
        district: loc.district,
        state: loc.state,
        pincode: loc.pincode,
        source: 'demo',
      },
      images: imageDocs,
      resolutionNote: spec.resolutionNote,
      ai: {
        source: 'fallback',
        categoryName: cat.name,
        suggestedDepartment: dept.name,
        suggestedPriority: spec.priority,
        severity: spec.severity,
        summary: spec.description.length > 220 ? `${spec.description.slice(0, 217)}...` : spec.description,
        improvedTitle: spec.title,
        improvedDescription: spec.description,
        confidence: 0.5,
        reasoning: 'Demonstration seed record: category and priority were produced by the keyword-based fallback analyzer. This is sample data, not a live AI analysis.',
        analyzedAt: spec.createdAt,
      },
    });
    complaintsCreated += 1;

    // --- History timeline ---
    const events: Array<{ at: Date; from: ComplaintStatus | null; to: ComplaintStatus; action: string; actor: Actor; note: string }> = [];
    const push = (at: Date, from: ComplaintStatus | null, to: ComplaintStatus, action: string, actor: Actor, note: string) => {
      events.push({ at, from, to, action, actor, note });
    };
    const citizenActor: Actor = { id: idStr(citizen._id), name: citizen.name, role: 'citizen' };
    const officerActor: Actor = officer
      ? { id: idStr(officer._id), name: officer.name, role: 'officer' }
      : { role: 'officer', name: 'Department officer' };

    push(spec.createdAt, null, 'submitted', 'complaint_submitted', citizenActor, 'Complaint submitted by citizen.');
    push(
      new Date(spec.createdAt.getTime() + 2 * MINUTE),
      'submitted',
      'under_review',
      'auto_routed',
      system,
      officer
        ? `Automatically routed to ${dept.name}. Assigned to ${officer.name} for acceptance (workload-based assignment). SLA: ${slaHours} hours.`
        : `Automatically routed to ${dept.name}. Awaiting acceptance by a department officer. SLA: ${slaHours} hours.`
    );

    const acceptedAt = spec.acceptedAt;
    if (acceptedAt) {
      push(acceptedAt, 'under_review', 'assigned', 'accepted_by_officer', officerActor, 'Officer accepted the complaint and confirmed the work assignment.');
    }
    const startedAt = spec.startedAt;
    if (startedAt) {
      push(startedAt, 'assigned', 'in_progress', 'work_started', officerActor, 'Work started.');
    }
    const resolvedAt = spec.resolvedAt;
    if (resolvedAt) {
      push(
        resolvedAt,
        'in_progress',
        'marked_resolved',
        'work_marked_complete',
        officerActor,
        `${spec.resolutionNote || 'Work marked as completed.'}${spec.images?.some((i) => i.kind === 'after') ? ' (1 after photo attached)' : ''}`
      );
    }
    const verificationSubmittedAt = spec.verificationSubmittedAt;
    if (verificationSubmittedAt) {
      push(verificationSubmittedAt, 'marked_resolved', 'awaiting_verification', 'submitted_for_verification', officerActor, 'Work submitted for citizen verification.');
    }

    // --- Votes and verification-related events ---
    if (spec.rejectedBy) {
      const rejecter = users[spec.rejectedBy.citizenKey];
      await Verification.create({
        complaint: complaint._id,
        citizen: rejecter._id,
        round: 1,
        decision: 'not_fixed',
        comment: spec.rejectedBy.comment,
        isComplainant: String(rejecter._id) === String(citizen._id),
        createdAt: spec.rejectedBy.at,
      });
      votesCreated += 1;
      push(
        spec.rejectedBy.at,
        'awaiting_verification',
        'reopened',
        'rejected_by_citizen',
        { id: idStr(rejecter._id), name: rejecter.name, role: 'citizen' },
        `Repair rejected by citizen: "${spec.rejectedBy.comment}"`
      );
    }

    if (spec.status === 'citizen_verified' && spec.verifiedBy && spec.verifiedAt && verificationSubmittedAt) {
      const span = spec.verifiedAt.getTime() - verificationSubmittedAt.getTime();
      for (let i = 0; i < spec.verifiedBy.length; i += 1) {
        const voter = users[spec.verifiedBy[i]];
        if (!voter) continue;
        await Verification.create({
          complaint: complaint._id,
          citizen: voter._id,
          round,
          decision: 'verified',
          isComplainant: String(voter._id) === String(citizen._id),
          comment: i === 0 ? 'Verified on site. The repair is completed.' : undefined,
          createdAt: new Date(verificationSubmittedAt.getTime() + (span * (i + 1)) / (spec.verifiedBy.length + 1)),
        });
        votesCreated += 1;
      }
      push(
        spec.verifiedAt,
        'awaiting_verification',
        'citizen_verified',
        'citizen_verified',
        system,
        spec.verifiedBy.length > 1 ? `${spec.verifiedBy.length} citizens verified the repair. Complaint is now Citizen Verified.` : 'The complainant verified the repair. Complaint is now Citizen Verified.'
      );
    }

    if (spec.status === 'awaiting_verification' && spec.verifiedBy && verificationSubmittedAt) {
      const baseTime = Math.max(verificationSubmittedAt.getTime(), now.getTime() - 5 * HOUR);
      for (let i = 0; i < spec.verifiedBy.length; i += 1) {
        const voter = users[spec.verifiedBy[i]];
        if (!voter) continue;
        const at = new Date(Math.min(baseTime + (i + 1) * 8 * MINUTE, now.getTime() - MINUTE));
        await Verification.create({
          complaint: complaint._id,
          citizen: voter._id,
          round,
          decision: 'verified',
          isComplainant: String(voter._id) === String(citizen._id),
          comment: i === 0 ? 'Checked the spot. The road is levelled now.' : undefined,
          createdAt: at,
        });
        votesCreated += 1;
      }
    }

    // --- Verification cycle rows ---
    if (verificationSubmittedAt) {
      const windowHours = Number((DEFAULT_SETTINGS as any).verificationWindowHours || 72);
      if (spec.status === 'awaiting_verification') {
        await VerificationCycle.create({
          complaint: complaint._id,
          round,
          status: 'open',
          startedAt: verificationSubmittedAt,
          endsAt: new Date(verificationSubmittedAt.getTime() + windowHours * HOUR),
          verifiedCount: spec.verifiedBy ? spec.verifiedBy.length : 0,
          negativeCount: 0,
          partialCount: 0,
        });
      } else if (spec.status === 'citizen_verified' && spec.verifiedAt) {
        await VerificationCycle.create({
          complaint: complaint._id,
          round,
          status: 'closed',
          startedAt: verificationSubmittedAt,
          endsAt: new Date(verificationSubmittedAt.getTime() + windowHours * HOUR),
          endedAt: spec.verifiedAt,
          verifiedCount: spec.verifiedBy ? spec.verifiedBy.length : 0,
          negativeCount: 0,
          partialCount: 0,
          outcome: 'verified',
          closeReason: 'positive_quorum',
          closedBy: 'system',
        });
      } else if (spec.status === 'reopened' || spec.status === 'escalated') {
        await VerificationCycle.create({
          complaint: complaint._id,
          round: 1,
          status: 'closed',
          startedAt: verificationSubmittedAt,
          endsAt: new Date(verificationSubmittedAt.getTime() + windowHours * HOUR),
          endedAt: spec.reopenedAt || spec.escalation?.at || now,
          verifiedCount: 0,
          negativeCount: hasRejection ? 1 : 0,
          partialCount: 0,
          outcome: 'reopened',
          closeReason: 'negative_dispute_threshold',
          closedBy: 'system',
        });
      }
    }

    // --- Escalation ---
    if (spec.escalation) {
      await Escalation.create({
        complaint: complaint._id,
        requestedBy: citizen._id,
        reason: spec.escalation.reason,
        previousStatus: spec.escalation.previousStatus,
        status: 'pending',
        createdAt: spec.escalation.at,
        updatedAt: spec.escalation.at,
      });
      escalationsCreated += 1;
      push(
        spec.escalation.at,
        spec.escalation.previousStatus,
        'escalated',
        'escalated_by_citizen',
        citizenActor,
        `Citizen requested escalation: ${spec.escalation.reason}`
      );
    }

    // --- Suspicious closure flag ---
    if (spec.flag && spec.verificationSubmittedAt) {
      await SuspiciousClosure.create({
        complaint: complaint._id,
        officer: officer ? officer._id : null,
        round,
        reasons: spec.flag.reasons,
        score: spec.flag.score,
        riskLevel: spec.flag.riskLevel,
        status: spec.flag.status,
        createdAt: new Date(spec.verificationSubmittedAt.getTime() + MINUTE),
      });
      flagsCreated += 1;
    }

    events.sort((a, b) => a.at.getTime() - b.at.getTime());
    await ComplaintHistory.insertMany(
      events.map((e) => ({
        complaint: complaint._id,
        fromStatus: e.from,
        toStatus: e.to,
        action: e.action,
        changedBy: e.actor.id || null,
        changedByRole: e.actor.role,
        changedByName: e.actor.name || undefined,
        note: e.note,
        createdAt: e.at,
      }))
    );

    const lastEventAt = events.length ? events[events.length - 1].at : spec.createdAt;
    await Complaint.updateOne({ _id: complaint._id }, { $set: { updatedAt: lastEventAt } });

    // --- Notifications for recent demo items ---
    if (spec.status === 'awaiting_verification') {
      // Only the complainant, from the same area, can verify the repair.
      recentNotificationSpecs.push({
        userId: String(citizen._id),
        type: 'verification_requested',
        title: `Repair ready to verify: ${complaintId}`,
        message: `A repair for "${spec.title}" is ready for your verification. Open it to verify or reject the work.`,
        complaint: complaint._id,
        link: `/app/complaints/${complaint._id}`,
        createdAt: spec.verificationSubmittedAt || spec.createdAt,
      });
    }
    if (spec.flag) {
      recentNotificationSpecs.push({
        userId: String(admin._id),
        type: 'suspicious_closure',
        title: `Closure review flag (${spec.flag.riskLevel} risk): ${complaintId}`,
        message: `A closure submitted for "${spec.title}" was flagged for human review. Reason: ${spec.flag.reasons[0]}`,
        complaint: complaint._id,
        link: '/app/admin/suspicious',
        createdAt: new Date((spec.verificationSubmittedAt || spec.createdAt).getTime() + MINUTE),
      });
    }
    if (spec.escalation) {
      recentNotificationSpecs.push({
        userId: String(admin._id),
        type: 'escalation_requested',
        title: `Escalation requested: ${complaintId}`,
        message: `"${spec.title}" was escalated by the complainant. Reason: ${spec.escalation.reason}`,
        complaint: complaint._id,
        link: '/app/admin/escalations',
        createdAt: spec.escalation.at,
      });
    }
    if (spec.status === 'under_review' && officer) {
      recentNotificationSpecs.push({
        userId: String(officer._id),
        type: 'new_assignment',
        title: `New complaint assigned: ${complaintId}`,
        message: `${spec.priority.toUpperCase()} priority: "${spec.title}" (${cat.name}). Please accept it in your queue.`,
        complaint: complaint._id,
        link: `/app/complaints/${complaint._id}`,
        createdAt: new Date(spec.createdAt.getTime() + 2 * MINUTE),
      });
    }
    if (spec.rejectedBy) {
      const rejecter = users[spec.rejectedBy.citizenKey];
      if (officer) {
        recentNotificationSpecs.push({
          userId: String(officer._id),
          type: 'verification_rejected',
          title: `Repair rejected: ${complaintId}`,
          message: `A citizen rejected the repair for "${spec.title}". Reason: ${spec.rejectedBy.comment}`,
          complaint: complaint._id,
          link: `/app/complaints/${complaint._id}`,
          createdAt: spec.rejectedBy.at,
        });
      }
      if (spec.escalation) {
        recentNotificationSpecs.push({
          userId: String(citizen._id),
          type: 'complaint_reopened',
          title: `Complaint reopened: ${complaintId}`,
          message: `A citizen rejected the repair for "${spec.title}". The complaint was sent back to the department.`,
          complaint: complaint._id,
          link: `/app/complaints/${complaint._id}`,
          createdAt: spec.rejectedBy.at,
        });
      }
      void rejecter;
    }
  }

  // Keep the complaint-ID counter ahead of seeded IDs.
  for (const [year, seq] of Object.entries(yearSeq)) {
    await Counter.updateOne({ key: `complaint-${year}` }, { $max: { seq } }, { upsert: true });
  }

  // --- Notifications ---
  for (const n of recentNotificationSpecs) {
    await Notification.create({
      user: n.userId,
      type: n.type,
      title: n.title,
      message: n.message,
      complaint: n.complaint,
      link: n.link,
      readAt: null,
      createdAt: n.createdAt,
    });
  }

  // --- A few read notifications for history ---
  const oldComplaint = await Complaint.findOne({ title: /Road cave-in/ }).lean();
  if (oldComplaint) {
    await Notification.create({
      user: users.aisha._id,
      type: 'complaint_verified',
      title: `Complaint verified by citizens: ${(oldComplaint as any).complaintId}`,
      message: `"${(oldComplaint as any).title}" is now Citizen Verified after verification by the complainant.`,
      complaint: (oldComplaint as any)._id,
      link: `/app/complaints/${(oldComplaint as any)._id}`,
      readAt: ago(145 * DAY),
      createdAt: ago(147 * DAY),
    });
  }

  // --- Audit + welcome notifications ---
  await AuditLog.create({
    actor: admin._id,
    actorRole: 'admin',
    action: 'seed.demo_data_created',
    entityType: 'System',
    entityId: 'seed',
    details: { complaints: complaintsCreated, users: 15, departments: DEPARTMENTS.length, categories: CATEGORIES.length, note: 'All records created by the seed script are demonstration data.' },
    createdAt: now,
  });
  for (const key of ['ravi', 'aisha', 'mohit', 'sneha', 'vikram', 'neha', 'lucknow', 'lucknow2']) {
    await Notification.create({
      user: users[key]._id,
      type: 'welcome',
      title: 'Welcome to JanTrack (demo account)',
      message: 'Report a public problem, track progress, and help verify repairs in your city.',
      link: '/app/citizen/submit',
      readAt: ago(30 * DAY),
      createdAt: ago(31 * DAY),
    });
  }

  // Recent SLA checks so officer/admin inboxes have useful items.
  const { runSlaChecks } = await import('../services/slaJob');
  await runSlaChecks().catch(() => undefined);

  return {
    seeded: true,
    summary: {
      departments: DEPARTMENTS.length,
      categories: CATEGORIES.length,
      users: 15,
      complaints: complaintsCreated,
      votes: votesCreated,
      flags: flagsCreated,
      escalations: escalationsCreated,
    },
  };
}

async function main() {
  const force = process.argv.includes('--force');
  await connectDB();
  const result = await seedDatabase({ force });
  if (!result.seeded) {
    // eslint-disable-next-line no-console
    console.log('Database already contains users. Run with --force to replace all data with fresh demo data.');
  } else {
    // eslint-disable-next-line no-console
    console.log('JanTrack demo data seeded:', JSON.stringify(result.summary));
    // eslint-disable-next-line no-console
    console.table(DEMO_CREDENTIALS);
  }
  await disconnectDB();
}

if (require.main === module) {
  main().catch((err) => {
    // eslint-disable-next-line no-console
    console.error('[seed] Failed:', err);
    process.exit(1);
  });
}
