import { Router } from 'express';
import { Category } from '../models/Category';
import { Department } from '../models/Department';
import { asyncHandler } from '../utils/errors';
import { getSettings } from '../services/settings';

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
  '/status-options',
  asyncHandler(async (_req, res) => {
    const settings = await getSettings();
    res.json({ verificationQuorum: settings.verificationQuorum, publicExplorerEnabled: settings.publicExplorerEnabled });
  })
);

export default router;
