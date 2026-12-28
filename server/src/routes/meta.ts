import { Router } from 'express';
import { Category } from '../models/Category';
import { Department } from '../models/Department';
import { asyncHandler, escapeRegex } from '../utils/errors';
import { getSettings } from '../services/settings';
import { demoAccountsAllowed } from '../middleware/demoGuard';
import { JUDGE_DEMO_ACCOUNTS, isIntegratedDemoReady, judgeDemoAvailable } from '../db/integratedDemo';
import { env } from '../config/env';
import { listActiveLocalities, serializeLocality } from '../services/localities';
import { Locality } from '../models/Locality';
import { LocalityRequest } from '../models/LocalityRequest';
import { parseWith } from '../utils/validate';
import { z } from 'zod';

const router = Router();

router.get(
  '/departments',
  asyncHandler(async (_req, res) => {
    const departments = await Department.find({ isActive: true })
      .select('name code description slaHours isDemonstration')
      .sort({ name: 1 })
      .lean();
    res.json({
      departments: departments.map((d) => ({
        id: String(d._id),
        name: d.name,
        code: d.code,
        description: d.description || '',
        slaHours: d.slaHours,
        isDemonstration: Boolean(d.isDemonstration),
      })),
    });
  })
);

router.get(
  '/categories',
  asyncHandler(async (_req, res) => {
    const categories = await Category.find({ isActive: true })
      .populate('department', 'name code isActive')
      .sort({ name: 1 })
      .lean();
    res.json({
      categories: categories
        .filter((c: any) => c.department && c.department.isActive)
        .map((c: any) => ({
          id: String(c._id),
          name: c.name,
          slug: c.slug,
          description: c.description || '',
          keywords: c.keywords || [],
          basePriority: c.basePriority,
          department: { id: String(c.department._id), name: c.department.name, code: c.department.code },
        })),
    });
  })
);

router.get(
  '/localities',
  asyncHandler(async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    const localities = await listActiveLocalities(q);
    res.json({ localities: (localities as any[]).map(serializeLocality) });
  })
);

const localityRequestSchema = z.object({
  name: z.string().trim().min(2).max(120),
  district: z.string().trim().min(2).max(120),
  state: z.string().trim().min(2).max(120),
  pincode: z.string().trim().max(12).optional().or(z.literal('')),
  requesterEmail: z.string().trim().email().max(120),
});

router.post(
  '/locality-requests',
  asyncHandler(async (req, res) => {
    const input = parseWith(localityRequestSchema, req.body);
    const name = input.name.replace(/\\s+/g, ' ').trim();
    const district = input.district.replace(/\\s+/g, ' ').trim();
    const state = input.state.replace(/\\s+/g, ' ').trim();
    const existing = await Locality.findOne({
      isActive: true,
      name: new RegExp(`^\\\\s*${escapeRegex(name)}\\\\s*import { Router } from 'express';
import { Category } from '../models/Category';
import { Department } from '../models/Department';
import { asyncHandler, escapeRegex } from '../utils/errors';
import { getSettings } from '../services/settings';
import { demoAccountsAllowed } from '../middleware/demoGuard';
import { JUDGE_DEMO_ACCOUNTS, isIntegratedDemoReady, judgeDemoAvailable } from '../db/integratedDemo';
import { env } from '../config/env';
import { listActiveLocalities, serializeLocality } from '../services/localities';
import { Locality } from '../models/Locality';
import { LocalityRequest } from '../models/LocalityRequest';
import { parseWith } from '../utils/validate';
import { z } from 'zod';

const router = Router();

router.get(
  '/departments',
  asyncHandler(async (_req, res) => {
    const departments = await Department.find({ isActive: true })
      .select('name code description slaHours isDemonstration')
      .sort({ name: 1 })
      .lean();
    res.json({
      departments: departments.map((d) => ({
        id: String(d._id),
        name: d.name,
        code: d.code,
        description: d.description || '',
        slaHours: d.slaHours,
        isDemonstration: Boolean(d.isDemonstration),
      })),
    });
  })
);

router.get(
  '/categories',
  asyncHandler(async (_req, res) => {
    const categories = await Category.find({ isActive: true })
      .populate('department', 'name code isActive')
      .sort({ name: 1 })
      .lean();
    res.json({
      categories: categories
        .filter((c: any) => c.department && c.department.isActive)
        .map((c: any) => ({
          id: String(c._id),
          name: c.name,
          slug: c.slug,
          description: c.description || '',
          keywords: c.keywords || [],
          basePriority: c.basePriority,
          department: { id: String(c.department._id), name: c.department.name, code: c.department.code },
        })),
    });
  })
);

router.get(
  '/localities',
  asyncHandler(async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    const localities = await listActiveLocalities(q);
    res.json({ localities: (localities as any[]).map(serializeLocality) });
  })
);

, 'i'),
      district: new RegExp(`^\\\\s*${escapeRegex(district)}\\\\s*import { Router } from 'express';
import { Category } from '../models/Category';
import { Department } from '../models/Department';
import { asyncHandler, escapeRegex } from '../utils/errors';
import { getSettings } from '../services/settings';
import { demoAccountsAllowed } from '../middleware/demoGuard';
import { JUDGE_DEMO_ACCOUNTS, isIntegratedDemoReady, judgeDemoAvailable } from '../db/integratedDemo';
import { env } from '../config/env';
import { listActiveLocalities, serializeLocality } from '../services/localities';
import { Locality } from '../models/Locality';
import { LocalityRequest } from '../models/LocalityRequest';
import { parseWith } from '../utils/validate';
import { z } from 'zod';

const router = Router();

router.get(
  '/departments',
  asyncHandler(async (_req, res) => {
    const departments = await Department.find({ isActive: true })
      .select('name code description slaHours isDemonstration')
      .sort({ name: 1 })
      .lean();
    res.json({
      departments: departments.map((d) => ({
        id: String(d._id),
        name: d.name,
        code: d.code,
        description: d.description || '',
        slaHours: d.slaHours,
        isDemonstration: Boolean(d.isDemonstration),
      })),
    });
  })
);

router.get(
  '/categories',
  asyncHandler(async (_req, res) => {
    const categories = await Category.find({ isActive: true })
      .populate('department', 'name code isActive')
      .sort({ name: 1 })
      .lean();
    res.json({
      categories: categories
        .filter((c: any) => c.department && c.department.isActive)
        .map((c: any) => ({
          id: String(c._id),
          name: c.name,
          slug: c.slug,
          description: c.description || '',
          keywords: c.keywords || [],
          basePriority: c.basePriority,
          department: { id: String(c.department._id), name: c.department.name, code: c.department.code },
        })),
    });
  })
);

router.get(
  '/localities',
  asyncHandler(async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    const localities = await listActiveLocalities(q);
    res.json({ localities: (localities as any[]).map(serializeLocality) });
  })
);

, 'i'),
      state: new RegExp(`^\\\\s*${escapeRegex(state)}\\\\s*import { Router } from 'express';
import { Category } from '../models/Category';
import { Department } from '../models/Department';
import { asyncHandler, escapeRegex } from '../utils/errors';
import { getSettings } from '../services/settings';
import { demoAccountsAllowed } from '../middleware/demoGuard';
import { JUDGE_DEMO_ACCOUNTS, isIntegratedDemoReady, judgeDemoAvailable } from '../db/integratedDemo';
import { env } from '../config/env';
import { listActiveLocalities, serializeLocality } from '../services/localities';
import { Locality } from '../models/Locality';
import { LocalityRequest } from '../models/LocalityRequest';
import { parseWith } from '../utils/validate';
import { z } from 'zod';

const router = Router();

router.get(
  '/departments',
  asyncHandler(async (_req, res) => {
    const departments = await Department.find({ isActive: true })
      .select('name code description slaHours isDemonstration')
      .sort({ name: 1 })
      .lean();
    res.json({
      departments: departments.map((d) => ({
        id: String(d._id),
        name: d.name,
        code: d.code,
        description: d.description || '',
        slaHours: d.slaHours,
        isDemonstration: Boolean(d.isDemonstration),
      })),
    });
  })
);

router.get(
  '/categories',
  asyncHandler(async (_req, res) => {
    const categories = await Category.find({ isActive: true })
      .populate('department', 'name code isActive')
      .sort({ name: 1 })
      .lean();
    res.json({
      categories: categories
        .filter((c: any) => c.department && c.department.isActive)
        .map((c: any) => ({
          id: String(c._id),
          name: c.name,
          slug: c.slug,
          description: c.description || '',
          keywords: c.keywords || [],
          basePriority: c.basePriority,
          department: { id: String(c.department._id), name: c.department.name, code: c.department.code },
        })),
    });
  })
);

router.get(
  '/localities',
  asyncHandler(async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    const localities = await listActiveLocalities(q);
    res.json({ localities: (localities as any[]).map(serializeLocality) });
  })
);

, 'i'),
    }).lean();
    if (existing) {
      res.status(409).json({ error: { message: 'This locality is already available. Search its name and select it from the list.', code: 'LOCALITY_ALREADY_EXISTS' } });
      return;
    }
    const pending = await LocalityRequest.findOne({
      status: 'pending',
      name: new RegExp(`^\\\\s*${escapeRegex(name)}\\\\s*import { Router } from 'express';
import { Category } from '../models/Category';
import { Department } from '../models/Department';
import { asyncHandler, escapeRegex } from '../utils/errors';
import { getSettings } from '../services/settings';
import { demoAccountsAllowed } from '../middleware/demoGuard';
import { JUDGE_DEMO_ACCOUNTS, isIntegratedDemoReady, judgeDemoAvailable } from '../db/integratedDemo';
import { env } from '../config/env';
import { listActiveLocalities, serializeLocality } from '../services/localities';
import { Locality } from '../models/Locality';
import { LocalityRequest } from '../models/LocalityRequest';
import { parseWith } from '../utils/validate';
import { z } from 'zod';

const router = Router();

router.get(
  '/departments',
  asyncHandler(async (_req, res) => {
    const departments = await Department.find({ isActive: true })
      .select('name code description slaHours isDemonstration')
      .sort({ name: 1 })
      .lean();
    res.json({
      departments: departments.map((d) => ({
        id: String(d._id),
        name: d.name,
        code: d.code,
        description: d.description || '',
        slaHours: d.slaHours,
        isDemonstration: Boolean(d.isDemonstration),
      })),
    });
  })
);

router.get(
  '/categories',
  asyncHandler(async (_req, res) => {
    const categories = await Category.find({ isActive: true })
      .populate('department', 'name code isActive')
      .sort({ name: 1 })
      .lean();
    res.json({
      categories: categories
        .filter((c: any) => c.department && c.department.isActive)
        .map((c: any) => ({
          id: String(c._id),
          name: c.name,
          slug: c.slug,
          description: c.description || '',
          keywords: c.keywords || [],
          basePriority: c.basePriority,
          department: { id: String(c.department._id), name: c.department.name, code: c.department.code },
        })),
    });
  })
);

router.get(
  '/localities',
  asyncHandler(async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    const localities = await listActiveLocalities(q);
    res.json({ localities: (localities as any[]).map(serializeLocality) });
  })
);

, 'i'),
      district: new RegExp(`^\\\\s*${escapeRegex(district)}\\\\s*import { Router } from 'express';
import { Category } from '../models/Category';
import { Department } from '../models/Department';
import { asyncHandler, escapeRegex } from '../utils/errors';
import { getSettings } from '../services/settings';
import { demoAccountsAllowed } from '../middleware/demoGuard';
import { JUDGE_DEMO_ACCOUNTS, isIntegratedDemoReady, judgeDemoAvailable } from '../db/integratedDemo';
import { env } from '../config/env';
import { listActiveLocalities, serializeLocality } from '../services/localities';
import { Locality } from '../models/Locality';
import { LocalityRequest } from '../models/LocalityRequest';
import { parseWith } from '../utils/validate';
import { z } from 'zod';

const router = Router();

router.get(
  '/departments',
  asyncHandler(async (_req, res) => {
    const departments = await Department.find({ isActive: true })
      .select('name code description slaHours isDemonstration')
      .sort({ name: 1 })
      .lean();
    res.json({
      departments: departments.map((d) => ({
        id: String(d._id),
        name: d.name,
        code: d.code,
        description: d.description || '',
        slaHours: d.slaHours,
        isDemonstration: Boolean(d.isDemonstration),
      })),
    });
  })
);

router.get(
  '/categories',
  asyncHandler(async (_req, res) => {
    const categories = await Category.find({ isActive: true })
      .populate('department', 'name code isActive')
      .sort({ name: 1 })
      .lean();
    res.json({
      categories: categories
        .filter((c: any) => c.department && c.department.isActive)
        .map((c: any) => ({
          id: String(c._id),
          name: c.name,
          slug: c.slug,
          description: c.description || '',
          keywords: c.keywords || [],
          basePriority: c.basePriority,
          department: { id: String(c.department._id), name: c.department.name, code: c.department.code },
        })),
    });
  })
);

router.get(
  '/localities',
  asyncHandler(async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    const localities = await listActiveLocalities(q);
    res.json({ localities: (localities as any[]).map(serializeLocality) });
  })
);

, 'i'),
      state: new RegExp(`^\\\\s*${escapeRegex(state)}\\\\s*import { Router } from 'express';
import { Category } from '../models/Category';
import { Department } from '../models/Department';
import { asyncHandler, escapeRegex } from '../utils/errors';
import { getSettings } from '../services/settings';
import { demoAccountsAllowed } from '../middleware/demoGuard';
import { JUDGE_DEMO_ACCOUNTS, isIntegratedDemoReady, judgeDemoAvailable } from '../db/integratedDemo';
import { env } from '../config/env';
import { listActiveLocalities, serializeLocality } from '../services/localities';
import { Locality } from '../models/Locality';
import { LocalityRequest } from '../models/LocalityRequest';
import { parseWith } from '../utils/validate';
import { z } from 'zod';

const router = Router();

router.get(
  '/departments',
  asyncHandler(async (_req, res) => {
    const departments = await Department.find({ isActive: true })
      .select('name code description slaHours isDemonstration')
      .sort({ name: 1 })
      .lean();
    res.json({
      departments: departments.map((d) => ({
        id: String(d._id),
        name: d.name,
        code: d.code,
        description: d.description || '',
        slaHours: d.slaHours,
        isDemonstration: Boolean(d.isDemonstration),
      })),
    });
  })
);

router.get(
  '/categories',
  asyncHandler(async (_req, res) => {
    const categories = await Category.find({ isActive: true })
      .populate('department', 'name code isActive')
      .sort({ name: 1 })
      .lean();
    res.json({
      categories: categories
        .filter((c: any) => c.department && c.department.isActive)
        .map((c: any) => ({
          id: String(c._id),
          name: c.name,
          slug: c.slug,
          description: c.description || '',
          keywords: c.keywords || [],
          basePriority: c.basePriority,
          department: { id: String(c.department._id), name: c.department.name, code: c.department.code },
        })),
    });
  })
);

router.get(
  '/localities',
  asyncHandler(async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    const localities = await listActiveLocalities(q);
    res.json({ localities: (localities as any[]).map(serializeLocality) });
  })
);

, 'i'),
    }).lean();
    if (pending) {
      res.status(200).json({ message: 'A request for this locality is already waiting for administrator review.', requestId: String(pending._id) });
      return;
    }
    const request = await LocalityRequest.create({
      name,
      district,
      state,
      pincode: input.pincode || undefined,
      requesterEmail: input.requesterEmail.toLowerCase(),
      status: 'pending',
    });
    res.status(201).json({
      message: 'Locality request submitted. An administrator must review and approve it before it appears in registration.',
      requestId: String(request._id),
    });
  })
);

router.get(
  '/status-options',
  asyncHandler(async (_req, res) => {
    const settings = await getSettings();
    res.json({
      verificationQuorum: settings.verificationQuorum,
      negativeDisputeThreshold: settings.negativeDisputeThreshold,
      verificationEligibility: settings.verificationEligibility,
      maxVerificationCycles: settings.maxVerificationCycles,
      verificationWindowHours: settings.verificationWindowHours,
      publicExplorerEnabled: settings.publicExplorerEnabled,
      demoAccountsEnabled: demoAccountsAllowed() || isIntegratedDemoReady(),
    });
  })
);

router.get(
  '/judge-demo',
  asyncHandler(async (_req, res) => {
    const available = await judgeDemoAvailable();
    res.json({
      available,
      // Optional separate demo deployment. Empty means the current origin.
      demoBaseUrl: env.demoAppUrl || '',
      accounts: available
        ? JUDGE_DEMO_ACCOUNTS.map((a) => ({
            key: a.key,
            label: a.label,
            role: a.role,
            name: a.name,
            email: a.email,
            password: a.password,
            description: a.description,
            capabilities: a.capabilities,
          }))
        : [],
    });
  })
);

export default router;
