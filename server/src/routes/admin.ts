import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { Types } from 'mongoose';
import { z } from 'zod';
import { env, geminiEnabled } from '../config/env';
import { AuditLog } from '../models/AuditLog';
import { Category } from '../models/Category';
import { Complaint } from '../models/Complaint';
import { Department } from '../models/Department';
import { Escalation } from '../models/Escalation';
import { SuspiciousClosure } from '../models/SuspiciousClosure';
import { User, publicUser } from '../models/User';
import { Verification } from '../models/Verification';
import { requireAuth, requireRole } from '../middleware/auth';
import { isUsingMemoryDb } from '../db/connect';
import { ApiError, asyncHandler, escapeRegex, isValidObjectId, parsePagination } from '../utils/errors';
import { parseWith } from '../utils/validate';
import {
  ComplaintStatus,
  DEFAULT_SETTINGS,
  DEFAULT_SLA_HOURS,
  OPEN_STATUSES,
  OVERDUE_STATUSES,
  STATUSES,
  STATUS_LABELS,
  TRANSITIONS,
} from '../utils/constants';
import { addHistory, applyTransition, idOf } from '../services/complaints';
import { logAudit } from '../services/audit';
import { notify, notifyAdmins, notifyDepartmentOfficers } from '../services/notifications';
import { clearSettingsCache, getSettings, updateSettings } from '../services/settings';
import { storageMode } from '../services/storage';
import { POPULATE_COMPLAINT, reloadComplaintDetail } from '../services/loader';
import { Locality } from '../models/Locality';
import { LocalityRequest } from '../models/LocalityRequest';
import { FeedbackReview } from '../models/FeedbackReview';
import { ResidenceVerification } from '../models/ResidenceVerification';
import { VerificationCycle } from '../models/VerificationCycle';
import { listActiveLocalities, serializeLocality } from '../services/localities';
import { reviewResidenceRequest } from '../services/residenceVerification';
import { invalidateVote, expireVerificationCycles } from '../services/verification';

const router = Router();
router.use(requireAuth, requireRole('admin'));

function monthKeys(count: number): string[] {
  const keys: string[] = [];
  const now = new Date();
  for (let i = count - 1; i >= 0; i -= 1) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    keys.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`);
  }
  return keys;
}

function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 100) || 'category';
}

// ---------------------------------------------------------------------------
// Dashboard
// ---------------------------------------------------------------------------

router.get(
  '/dashboard',
  asyncHandler(async (_req, res) => {
    const now = new Date();
    const since30 = new Date(now.getTime() - 30 * 24 * 3600 * 1000);
    const [
      total,
      demoCount,
      statusAgg,
      priorityAgg,
      overdue,
      pendingEscalations,
      pendingFlags,
      last30Submitted,
      last30Resolved,
      last30Verified,
      resolvedAgg,
      recent,
      flagsList,
      escalationsList,
      recentAudit,
      deptCount,
      officerCount,
      citizenCount,
    ] = await Promise.all([
      Complaint.countDocuments(),
      Complaint.countDocuments({ isDemo: true }),
      Complaint.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
      Complaint.aggregate([{ $group: { _id: '$priority', count: { $sum: 1 } } }]),
      Complaint.countDocuments({ status: { $in: OVERDUE_STATUSES }, slaDueAt: { $lt: now } }),
      Escalation.countDocuments({ status: 'pending' }),
      SuspiciousClosure.countDocuments({ status: 'pending' }),
      Complaint.countDocuments({ createdAt: { $gte: since30 } }),
      Complaint.countDocuments({ resolvedAt: { $gte: since30 } }),
      Complaint.countDocuments({ verifiedAt: { $gte: since30 } }),
      Complaint.aggregate([
        { $match: { resolvedAt: { $ne: null } } },
        { $group: { _id: null, avgHours: { $avg: { $divide: [{ $subtract: ['$resolvedAt', '$createdAt'] }, 3600000] } } } },
      ]),
      Complaint.find().sort({ createdAt: -1 }).limit(5).populate(POPULATE_COMPLAINT).lean(),
      SuspiciousClosure.find().sort({ createdAt: -1 }).limit(5).populate('complaint', 'complaintId title status priority').populate('officer', 'name').lean(),
      Escalation.find({ status: 'pending' }).sort({ createdAt: -1 }).limit(5).populate('complaint', 'complaintId title status').populate('requestedBy', 'name').lean(),
      AuditLog.find().sort({ createdAt: -1 }).limit(8).populate('actor', 'name role').lean(),
      Department.countDocuments({ isActive: true }),
      User.countDocuments({ role: 'officer', isActive: true }),
      User.countDocuments({ role: 'citizen', isActive: true }),
    ]);

    const statusCounts: Record<string, number> = {};
    for (const s of STATUSES) statusCounts[s] = 0;
    for (const row of statusAgg) statusCounts[row._id] = row.count;
    const priorityCounts: Record<string, number> = { high: 0, medium: 0, low: 0 };
    for (const row of priorityAgg) priorityCounts[row._id] = row.count;

    res.json({
      totals: {
        all: total,
        demo: demoCount,
        live: total - demoCount,
        open: OPEN_STATUSES.reduce((sum, s) => sum + (statusCounts[s] || 0), 0),
        overdue,
        pendingEscalations,
        pendingFlags,
        pendingSuspicious: pendingFlags,
        departments: deptCount,
        officers: officerCount,
        citizens: citizenCount,
      },
      statusCounts,
      priorityCounts,
      last30: { submitted: last30Submitted, resolved: last30Resolved, verified: last30Verified },
      avgResolutionHours: resolvedAgg[0]?.avgHours ? Number(resolvedAgg[0].avgHours.toFixed(1)) : null,
      recentComplaints: recent.map((c: any) => ({
        id: String(c._id),
        complaintId: c.complaintId,
        title: c.title,
        status: c.status,
        priority: c.priority,
        isDemo: c.isDemo,
        category: c.category?.name || '',
        department: c.department?.name || '',
        createdAt: c.createdAt,
      })),
      pendingSuspiciousList: flagsList.map((f: any) => ({
        id: String(f._id),
        complaintId: f.complaint?.complaintId || '',
        complaintTitle: f.complaint?.title || '',
        complaintMongoId: f.complaint ? String(f.complaint._id) : null,
        officerName: f.officer?.name || 'Unassigned',
        riskLevel: f.riskLevel,
        status: f.status,
        reasons: f.reasons,
        createdAt: f.createdAt,
      })),
      pendingEscalationsList: escalationsList.map((e: any) => ({
        id: String(e._id),
        complaintId: e.complaint?.complaintId || '',
        complaintTitle: e.complaint?.title || '',
        requestedByName: e.requestedBy?.name || 'Citizen',
        reason: e.reason,
        createdAt: e.createdAt,
      })),
      recentAudit: recentAudit.map((a: any) => ({
        id: String(a._id),
        action: a.action,
        entityType: a.entityType,
        entityId: a.entityId || '',
        actorName: a.actor?.name || 'System',
        actorRole: a.actor?.role || a.actorRole || 'system',
        createdAt: a.createdAt,
      })),
    });
  })
);

// ---------------------------------------------------------------------------
// Complaints
// ---------------------------------------------------------------------------

const ADMIN_POPULATE = [
  { path: 'category', select: 'name slug' },
  { path: 'department', select: 'name code' },
  { path: 'assignedOfficer', select: 'name email designation' },
  { path: 'citizen', select: 'name email isDemo' },
];

router.get(
  '/complaints',
  asyncHandler(async (req, res) => {
    const { page, limit, skip } = parsePagination(req.query as Record<string, any>, 12, 100);
    const now = new Date();
    const filter: Record<string, any> = {};
    if (req.query.status && typeof req.query.status === 'string') {
      const list = req.query.status.split(',').filter((s) => STATUSES.includes(s as ComplaintStatus));
      if (list.length) filter.status = list.length === 1 ? list[0] : { $in: list };
    }
    if (req.query.priority && ['high', 'medium', 'low'].includes(String(req.query.priority))) filter.priority = req.query.priority;
    if (req.query.category && isValidObjectId(req.query.category)) filter.category = req.query.category;
    if (req.query.department && isValidObjectId(req.query.department)) filter.department = req.query.department;
    if (req.query.officer === 'unassigned') filter.assignedOfficer = null;
    else if (req.query.officer && isValidObjectId(req.query.officer)) filter.assignedOfficer = req.query.officer;
    if (req.query.isDemo === 'true') filter.isDemo = true;
    if (req.query.isDemo === 'false') filter.isDemo = false;
    if (req.query.overdue === 'true') {
      filter.status = { $in: OVERDUE_STATUSES };
      filter.slaDueAt = { $lt: now };
    }
    if (req.query.q && typeof req.query.q === 'string' && req.query.q.trim()) {
      const rx = new RegExp(escapeRegex(req.query.q.trim()), 'i');
      filter.$or = [{ title: rx }, { description: rx }, { complaintId: rx }, { 'location.area': rx }, { 'location.pincode': rx }];
    }
    const [items, total] = await Promise.all([
      Complaint.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).populate(ADMIN_POPULATE).lean(),
      Complaint.countDocuments(filter),
    ]);
    res.json({
      items: items.map((c: any) => ({
        id: String(c._id),
        complaintId: c.complaintId,
        title: c.title,
        status: c.status,
        priority: c.priority,
        severity: c.severity,
        isDemo: c.isDemo,
        category: c.category?.name || '',
        department: c.department?.name || '',
        departmentId: c.department ? String(c.department._id) : null,
        officer: c.assignedOfficer ? { id: String(c.assignedOfficer._id), name: c.assignedOfficer.name } : null,
        citizenName: c.citizen?.name || '',
        area: c.location?.area || '',
        slaDueAt: c.slaDueAt,
        isOverdue: c.slaDueAt && new Date(c.slaDueAt) < now && (OVERDUE_STATUSES as string[]).includes(c.status),
        verifiedCount: c.verifiedCount || 0,
        reopenCount: c.reopenCount || 0,
        createdAt: c.createdAt,
      })),
      total,
      page,
      pages: Math.max(1, Math.ceil(total / limit)),
      limit,
    });
  })
);

const complaintPatchSchema = z.object({
  officerId: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid officer.').nullable().optional(),
  priority: z.enum(['high', 'medium', 'low']).optional(),
  status: z.enum(STATUSES).optional(),
  note: z.string().trim().max(1000).optional().default(''),
});

router.patch(
  '/complaints/:id',
  asyncHandler(async (req, res) => {
    const admin = req.user!;
    const input = parseWith(complaintPatchSchema, req.body);
    if (!isValidObjectId(req.params.id)) throw new ApiError(404, 'Complaint not found.');
    const complaint = await Complaint.findById(req.params.id);
    if (!complaint) throw new ApiError(404, 'Complaint not found.', 'NOT_FOUND');
    const link = `/app/complaints/${complaint._id}`;
    const actor = { id: admin.id, name: admin.name, role: 'admin' as const };
    const changes: Record<string, unknown> = {};
    const note = input.note.trim();

    if (input.officerId !== undefined) {
      if (input.officerId === null) {
        complaint.assignedOfficer = null;
        await complaint.save();
        await addHistory({ complaint: complaint._id, from: complaint.status, to: complaint.status, action: 'officer_unassigned', actor, note: `Officer unassigned by administrator.${note ? ` ${note}` : ''}` });
        changes.officer = 'unassigned';
      } else {
        const officer = await User.findOne({ _id: input.officerId, role: 'officer', isActive: true }).populate('department', 'name');
        if (!officer) throw new ApiError(400, 'Select an active officer account.', 'INVALID_OFFICER');
        const dept = officer.department as any;
        if (!dept || !dept._id) throw new ApiError(400, 'The selected officer is not assigned to a department.', 'INVALID_OFFICER');
        const prevOfficer = idOf(complaint.assignedOfficer);
        const prevDept = idOf(complaint.department);
        complaint.assignedOfficer = officer._id;
        complaint.department = dept._id;
        await complaint.save();
        if (complaint.status === 'submitted' || complaint.status === 'under_review') {
          await applyTransition(complaint, {
            to: 'assigned',
            action: 'admin_assigned',
            actor,
            note: `Assigned to ${officer.name} (${dept.name}) by administrator.${note ? ` ${note}` : ''}`,
          });
        } else {
          await addHistory({
            complaint: complaint._id,
            from: complaint.status,
            to: complaint.status,
            action: 'officer_assigned',
            actor,
            note: `Assigned to ${officer.name} (${dept.name}) by administrator.${prevDept !== String(dept._id) ? ' Department changed.' : ''}${note ? ` ${note}` : ''}`,
          });
        }
        if (prevOfficer !== String(officer._id)) {
          await notify({
            userId: officer._id,
            type: 'new_assignment',
            title: `Complaint assigned: ${complaint.complaintId}`,
            message: `"${complaint.title}" (${complaint.priority} priority) was assigned to you by an administrator.`,
            complaint: complaint._id,
            link,
          });
        }
        changes.officer = officer.name;
      }
    }

    if (input.priority && input.priority !== complaint.priority) {
      const oldPriority = complaint.priority;
      complaint.priority = input.priority;
      if (!['marked_resolved', 'awaiting_verification', 'citizen_verified'].includes(complaint.status)) {
        const [deptDoc, catDoc] = await Promise.all([
          Department.findById(complaint.department).lean(),
          Category.findById(complaint.category).lean(),
        ]);
        const hours =
          Number((catDoc as any)?.slaHours?.[input.priority]) ||
          Number((deptDoc as any)?.slaHours?.[input.priority]) ||
          DEFAULT_SLA_HOURS[input.priority];
        complaint.slaHours = hours;
        complaint.slaDueAt = new Date(new Date(complaint.createdAt).getTime() + hours * 3600000);
      }
      await complaint.save();
      await addHistory({
        complaint: complaint._id,
        from: complaint.status,
        to: complaint.status,
        action: 'priority_changed',
        actor,
        note: `Priority changed from ${oldPriority} to ${input.priority} by administrator. SLA deadline recalculated where the work was still open.${note ? ` ${note}` : ''}`,
      });
      await notify({
        userId: complaint.citizen,
        type: 'priority_changed',
        title: `Priority updated: ${complaint.complaintId}`,
        message: `The priority of "${complaint.title}" changed from ${oldPriority} to ${input.priority}.`,
        complaint: complaint._id,
        link,
      });
      if (complaint.assignedOfficer) {
        await notify({
          userId: complaint.assignedOfficer,
          type: 'priority_changed',
          title: `Priority changed: ${complaint.complaintId}`,
          message: `"${complaint.title}" priority changed from ${oldPriority} to ${input.priority}.`,
          complaint: complaint._id,
          link,
        });
      }
      changes.priority = `${oldPriority} -> ${input.priority}`;
    }

    if (input.status && input.status !== complaint.status) {
      if (input.status === 'citizen_verified') {
        throw new ApiError(400, 'Only eligible citizens can mark a complaint as Citizen Verified. Administrators cannot close a complaint this way.', 'FORBIDDEN_STATUS');
      }
      const fromStatus = complaint.status;
      await applyTransition(complaint, {
        to: input.status,
        action: 'admin_status_change',
        actor,
        note: note || `Status changed by administrator from ${STATUS_LABELS[fromStatus]} to ${STATUS_LABELS[input.status]}.`,
      });
      await notify({
        userId: complaint.citizen,
        type: 'status_update',
        title: `Complaint updated: ${complaint.complaintId}`,
        message: `"${complaint.title}" status is now ${STATUS_LABELS[complaint.status]}.${note ? ` Note: ${note}` : ''}`,
        complaint: complaint._id,
        link,
      });
      if (complaint.assignedOfficer) {
        await notify({
          userId: complaint.assignedOfficer,
          type: 'status_update',
          title: `Complaint updated by admin: ${complaint.complaintId}`,
          message: `"${complaint.title}" status is now ${STATUS_LABELS[complaint.status]}.${note ? ` Note: ${note}` : ''}`,
          complaint: complaint._id,
          link,
        });
      }
      changes.status = `${fromStatus} -> ${input.status}`;
    }

    if (Object.keys(changes).length === 0 && note) {
      await addHistory({ complaint: complaint._id, from: complaint.status, to: complaint.status, action: 'admin_note', actor, note });
    }
    if (Object.keys(changes).length === 0 && !note) {
      throw new ApiError(400, 'Nothing to update. Select an officer, priority or status, or add a note.');
    }

    await logAudit({ req, actor: admin, action: 'complaint.admin_update', entityType: 'Complaint', entityId: String(complaint._id), details: { complaintId: complaint.complaintId, changes, note: note || undefined } });
    res.json({ message: 'Complaint updated.', complaint: await reloadComplaintDetail(String(complaint._id), admin) });
  })
);

// ---------------------------------------------------------------------------
// Users
// ---------------------------------------------------------------------------

router.get(
  '/users',
  asyncHandler(async (req, res) => {
    const { page, limit, skip } = parsePagination(req.query as Record<string, any>, 15, 100);
    const filter: Record<string, any> = {};
    if (req.query.role && ['citizen', 'officer', 'frontline', 'admin'].includes(String(req.query.role))) filter.role = req.query.role;
    if (req.query.q && typeof req.query.q === 'string' && req.query.q.trim()) {
      const rx = new RegExp(escapeRegex(req.query.q.trim()), 'i');
      filter.$or = [{ name: rx }, { email: rx }];
    }
    const [items, total] = await Promise.all([
      User.find(filter).populate('department', 'name code').sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      User.countDocuments(filter),
    ]);
    res.json({ items: items.map((u: any) => publicUser(u)), total, page, pages: Math.max(1, Math.ceil(total / limit)), limit });
  })
);

const createUserSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters.').max(80),
  email: z.string().trim().toLowerCase().email('Enter a valid email address.').max(120),
  password: z.string().min(8, 'Password must be at least 8 characters.').max(100),
  role: z.enum(['citizen', 'officer', 'frontline', 'admin']),
  departmentId: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid department.').optional().nullable(),
  designation: z.string().trim().max(100).optional().default(''),
  phone: z.string().trim().max(20).optional().default(''),
});

router.post(
  '/users',
  asyncHandler(async (req, res) => {
    const admin = req.user!;
    const input = parseWith(createUserSchema, req.body);
    let departmentId: Types.ObjectId | null = null;
    if (input.role === 'officer' || input.role === 'frontline') {
      if (!input.departmentId) throw new ApiError(400, 'Officers and frontline staff must be assigned to a department.', 'VALIDATION_ERROR', { departmentId: 'Select a department.' });
      const dept = await Department.findById(input.departmentId).lean();
      if (!dept || !dept.isActive) throw new ApiError(400, 'Select a valid active department.', 'INVALID_DEPARTMENT');
      departmentId = new Types.ObjectId(input.departmentId);
    }
    const existing = await User.findOne({ email: input.email }).lean();
    if (existing) throw new ApiError(409, 'A user with this email already exists.', 'EMAIL_TAKEN');
    const passwordHash = await bcrypt.hash(input.password, 10);
    const user = await User.create({
      name: input.name,
      email: input.email,
      passwordHash,
      role: input.role,
      department: departmentId,
      designation: input.designation || undefined,
      phone: input.phone || undefined,
      isActive: true,
      isDemo: false,
    });
    await logAudit({ req, actor: admin, action: 'user.created', entityType: 'User', entityId: String(user._id), details: { email: input.email, role: input.role, departmentId: input.departmentId || null } });
    const populated = await User.findById(user._id).populate('department', 'name code').lean();
    res.status(201).json({ user: publicUser(populated as any) });
  })
);

const updateUserSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  phone: z.string().trim().max(20).optional(),
  role: z.enum(['citizen', 'officer', 'frontline', 'admin']).optional(),
  departmentId: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid department.').nullable().optional(),
  designation: z.string().trim().max(100).optional(),
  isActive: z.boolean().optional(),
});

router.patch(
  '/users/:id',
  asyncHandler(async (req, res) => {
    const admin = req.user!;
    if (!isValidObjectId(req.params.id)) throw new ApiError(404, 'User not found.');
    const input = parseWith(updateUserSchema, req.body);
    const user = await User.findById(req.params.id).populate('department');
    if (!user) throw new ApiError(404, 'User not found.', 'NOT_FOUND');
    const isSelf = String(user._id) === admin.id;
    if (isSelf && input.role && input.role !== user.role) throw new ApiError(400, 'You cannot change your own role.');
    if (isSelf && input.isActive === false) throw new ApiError(400, 'You cannot deactivate your own account.');

    const nextRole = input.role ?? user.role;
    const currentDeptId = (user.department as any)?._id ? String((user.department as any)._id) : null;
    let nextDeptId: string | null = input.departmentId !== undefined ? input.departmentId : currentDeptId;
    if (nextRole === 'officer' || nextRole === 'frontline') {
      if (!nextDeptId) throw new ApiError(400, 'Officers and frontline staff must be assigned to a department.', 'VALIDATION_ERROR', { departmentId: 'Select a department.' });
      const dept = await Department.findById(nextDeptId).lean();
      if (!dept || !dept.isActive) throw new ApiError(400, 'Select a valid active department.', 'INVALID_DEPARTMENT');
    } else {
      nextDeptId = null;
    }

    if (input.name !== undefined) user.name = input.name;
    if (input.phone !== undefined) user.phone = input.phone;
    if (input.designation !== undefined) user.designation = input.designation;
    if (input.isActive !== undefined) user.isActive = input.isActive;
    user.role = nextRole;
    user.department = nextDeptId ? new Types.ObjectId(nextDeptId) : null;
    await user.save();
    await logAudit({ req, actor: admin, action: 'user.updated', entityType: 'User', entityId: String(user._id), details: { role: nextRole, departmentId: nextDeptId, isActive: user.isActive } });
    const populated = await User.findById(user._id).populate('department', 'name code').lean();
    res.json({ user: publicUser(populated as any) });
  })
);

router.post(
  '/users/:id/reset-password',
  asyncHandler(async (req, res) => {
    const admin = req.user!;
    if (!isValidObjectId(req.params.id)) throw new ApiError(404, 'User not found.');
    const input = parseWith(z.object({ newPassword: z.string().min(8, 'Password must be at least 8 characters.').max(100) }), req.body);
    const user = await User.findById(req.params.id).select('+passwordHash');
    if (!user) throw new ApiError(404, 'User not found.', 'NOT_FOUND');
    user.passwordHash = await bcrypt.hash(input.newPassword, 10);
    await user.save();
    await logAudit({ req, actor: admin, action: 'user.password_reset', entityType: 'User', entityId: String(user._id) });
    res.json({ message: `Password reset for ${user.email}.` });
  })
);

// ---------------------------------------------------------------------------
// Departments
// ---------------------------------------------------------------------------

const slaSchema = z.object({
  high: z.coerce.number().int().min(1, 'Minimum 1 hour.').max(8760, 'Maximum 8760 hours.'),
  medium: z.coerce.number().int().min(1, 'Minimum 1 hour.').max(8760, 'Maximum 8760 hours.'),
  low: z.coerce.number().int().min(1, 'Minimum 1 hour.').max(8760, 'Maximum 8760 hours.'),
});

const departmentCreateSchema = z.object({
  name: z.string().trim().min(3, 'Name must be at least 3 characters.').max(120),
  code: z.string().trim().min(2, 'Code must be at least 2 characters.').max(12).regex(/^[A-Za-z0-9_-]+$/, 'Use letters, numbers, hyphen or underscore only.'),
  description: z.string().trim().max(500).optional().default(''),
  slaHours: slaSchema.optional(),
});

const departmentUpdateSchema = z.object({
  name: z.string().trim().min(3).max(120).optional(),
  description: z.string().trim().max(500).optional(),
  slaHours: slaSchema.partial().optional(),
  isActive: z.boolean().optional(),
});

router.get(
  '/departments',
  asyncHandler(async (_req, res) => {
    const [departments, officers, complaintCounts] = await Promise.all([
      Department.find().sort({ name: 1 }).lean(),
      User.aggregate([{ $match: { role: 'officer', department: { $ne: null } } }, { $group: { _id: '$department', count: { $sum: 1 } } }]),
      Complaint.aggregate([{ $group: { _id: '$department', count: { $sum: 1 } } }]),
    ]);
    const officerMap = new Map(officers.map((o: any) => [String(o._id), o.count]));
    const complaintMap = new Map(complaintCounts.map((c: any) => [String(c._id), c.count]));
    res.json({
      departments: departments.map((d: any) => ({
        id: String(d._id),
        name: d.name,
        code: d.code,
        description: d.description || '',
        slaHours: d.slaHours,
        isActive: d.isActive,
        isDemonstration: Boolean(d.isDemonstration),
        officerCount: officerMap.get(String(d._id)) || 0,
        complaintCount: complaintMap.get(String(d._id)) || 0,
        createdAt: d.createdAt,
      })),
    });
  })
);

router.post(
  '/departments',
  asyncHandler(async (req, res) => {
    const admin = req.user!;
    const input = parseWith(departmentCreateSchema, req.body);
    const code = input.code.toUpperCase();
    const [nameTaken, codeTaken] = await Promise.all([
      Department.findOne({ name: new RegExp(`^${escapeRegex(input.name)}$`, 'i') }).lean(),
      Department.findOne({ code }).lean(),
    ]);
    if (nameTaken) throw new ApiError(409, 'A department with this name already exists.', 'DUPLICATE');
    if (codeTaken) throw new ApiError(409, 'A department with this code already exists.', 'DUPLICATE');
    const dept = await Department.create({
      name: input.name,
      code,
      description: input.description || undefined,
      slaHours: input.slaHours || { ...DEFAULT_SLA_HOURS },
      isActive: true,
      isDemonstration: false,
    });
    await logAudit({ req, actor: admin, action: 'department.created', entityType: 'Department', entityId: String(dept._id), details: { name: dept.name, code: dept.code } });
    res.status(201).json({ department: dept });
  })
);

router.patch(
  '/departments/:id',
  asyncHandler(async (req, res) => {
    const admin = req.user!;
    if (!isValidObjectId(req.params.id)) throw new ApiError(404, 'Department not found.');
    const input = parseWith(departmentUpdateSchema, req.body);
    const dept = await Department.findById(req.params.id);
    if (!dept) throw new ApiError(404, 'Department not found.', 'NOT_FOUND');
    if (input.name !== undefined) dept.name = input.name;
    if (input.description !== undefined) dept.description = input.description;
    if (input.isActive !== undefined) dept.isActive = input.isActive;
    if (input.slaHours) {
      dept.slaHours = {
        high: input.slaHours.high ?? dept.slaHours.high,
        medium: input.slaHours.medium ?? dept.slaHours.medium,
        low: input.slaHours.low ?? dept.slaHours.low,
      };
    }
    await dept.save();
    await logAudit({ req, actor: admin, action: 'department.updated', entityType: 'Department', entityId: String(dept._id), details: { name: dept.name, slaHours: dept.slaHours, isActive: dept.isActive } });
    res.json({ department: dept });
  })
);

router.delete(
  '/departments/:id',
  asyncHandler(async (req, res) => {
    const admin = req.user!;
    if (!isValidObjectId(req.params.id)) throw new ApiError(404, 'Department not found.');
    const dept = await Department.findById(req.params.id);
    if (!dept) throw new ApiError(404, 'Department not found.', 'NOT_FOUND');
    const openCount = await Complaint.countDocuments({ department: dept._id, status: { $in: [...OPEN_STATUSES, 'awaiting_verification'] } });
    if (openCount > 0) {
      throw new ApiError(409, `This department has ${openCount} open complaint(s). Resolve or reassign them before deactivating the department.`, 'DEPARTMENT_IN_USE');
    }
    dept.isActive = false;
    await dept.save();
    await logAudit({ req, actor: admin, action: 'department.deactivated', entityType: 'Department', entityId: String(dept._id), details: { name: dept.name } });
    res.json({ message: 'Department deactivated. Historical complaints are kept.' });
  })
);

// ---------------------------------------------------------------------------
// Categories
// ---------------------------------------------------------------------------

function normalizeKeywords(input: unknown): string[] {
  const arr = Array.isArray(input) ? input : typeof input === 'string' ? input.split(',') : [];
  return Array.from(new Set(arr.map((k) => String(k).trim().toLowerCase()).filter(Boolean))).slice(0, 40);
}

const slaPartial = z.object({
  high: z.coerce.number().int().min(1).max(8760).optional(),
  medium: z.coerce.number().int().min(1).max(8760).optional(),
  low: z.coerce.number().int().min(1).max(8760).optional(),
});

const categoryCreateSchema = z.object({
  name: z.string().trim().min(3, 'Name must be at least 3 characters.').max(120),
  departmentId: z.string().regex(/^[a-f\d]{24}$/i, 'Select a department.'),
  description: z.string().trim().max(500).optional().default(''),
  keywords: z.union([z.array(z.string()), z.string()]).optional().default([]),
  basePriority: z.enum(['high', 'medium', 'low']).optional().default('medium'),
  slaHours: slaPartial.optional(),
});

const categoryUpdateSchema = z.object({
  name: z.string().trim().min(3).max(120).optional(),
  departmentId: z.string().regex(/^[a-f\d]{24}$/i).optional(),
  description: z.string().trim().max(500).optional(),
  keywords: z.union([z.array(z.string()), z.string()]).optional(),
  basePriority: z.enum(['high', 'medium', 'low']).optional(),
  slaHours: slaPartial.optional(),
  isActive: z.boolean().optional(),
});

async function uniqueSlug(name: string, excludeId?: string): Promise<string> {
  const base = slugify(name);
  let candidate = base;
  let i = 2;
  // eslint-disable-next-line no-constant-condition
  while (true) {
    const query: Record<string, any> = { slug: candidate };
    if (excludeId) query._id = { $ne: excludeId };
    const exists = await Category.findOne(query).lean();
    if (!exists) return candidate;
    candidate = `${base}-${i}`;
    i += 1;
  }
}

router.get(
  '/categories',
  asyncHandler(async (_req, res) => {
    const categories = await Category.find().populate('department', 'name code isActive').sort({ name: 1 }).lean();
    const counts = await Complaint.aggregate([{ $group: { _id: '$category', count: { $sum: 1 } } }]);
    const countMap = new Map(counts.map((c: any) => [String(c._id), c.count]));
    res.json({
      categories: categories.map((c: any) => ({
        id: String(c._id),
        name: c.name,
        slug: c.slug,
        description: c.description || '',
        keywords: c.keywords || [],
        basePriority: c.basePriority,
        slaHours: c.slaHours || {},
        isActive: c.isActive,
        department: c.department ? { id: String(c.department._id), name: c.department.name, code: c.department.code, isActive: c.department.isActive } : null,
        complaintCount: countMap.get(String(c._id)) || 0,
        createdAt: c.createdAt,
      })),
    });
  })
);

router.post(
  '/categories',
  asyncHandler(async (req, res) => {
    const admin = req.user!;
    const input = parseWith(categoryCreateSchema, req.body);
    const dept = await Department.findById(input.departmentId).lean();
    if (!dept || !dept.isActive) throw new ApiError(400, 'Select a valid active department.', 'INVALID_DEPARTMENT');
    const nameTaken = await Category.findOne({ name: new RegExp(`^${escapeRegex(input.name)}$`, 'i') }).lean();
    if (nameTaken) throw new ApiError(409, 'A category with this name already exists.', 'DUPLICATE');
    const slug = await uniqueSlug(input.name);
    const keywords = normalizeKeywords(input.keywords);
    const category = await Category.create({
      name: input.name,
      slug,
      department: input.departmentId,
      description: input.description || undefined,
      keywords,
      basePriority: input.basePriority,
      slaHours: input.slaHours && Object.keys(input.slaHours).length ? input.slaHours : undefined,
      isActive: true,
    });
    await logAudit({ req, actor: admin, action: 'category.created', entityType: 'Category', entityId: String(category._id), details: { name: category.name, department: dept.name } });
    res.status(201).json({ category: { ...category.toObject(), id: String(category._id) } });
  })
);

router.patch(
  '/categories/:id',
  asyncHandler(async (req, res) => {
    const admin = req.user!;
    if (!isValidObjectId(req.params.id)) throw new ApiError(404, 'Category not found.');
    const input = parseWith(categoryUpdateSchema, req.body);
    const category = await Category.findById(req.params.id);
    if (!category) throw new ApiError(404, 'Category not found.', 'NOT_FOUND');
    if (input.name !== undefined && input.name !== category.name) {
      category.name = input.name;
      category.slug = await uniqueSlug(input.name, String(category._id));
    }
    if (input.departmentId !== undefined) {
      const dept = await Department.findById(input.departmentId).lean();
      if (!dept || !dept.isActive) throw new ApiError(400, 'Select a valid active department.', 'INVALID_DEPARTMENT');
      category.department = new Types.ObjectId(input.departmentId);
    }
    if (input.description !== undefined) category.description = input.description;
    if (input.keywords !== undefined) category.keywords = normalizeKeywords(input.keywords);
    if (input.basePriority !== undefined) category.basePriority = input.basePriority;
    if (input.isActive !== undefined) category.isActive = input.isActive;
    if (input.slaHours !== undefined) {
      category.slaHours = input.slaHours && Object.keys(input.slaHours).length ? input.slaHours : undefined;
    }
    await category.save();
    await logAudit({ req, actor: admin, action: 'category.updated', entityType: 'Category', entityId: String(category._id), details: { name: category.name, isActive: category.isActive } });
    res.json({ category });
  })
);

router.delete(
  '/categories/:id',
  asyncHandler(async (req, res) => {
    const admin = req.user!;
    if (!isValidObjectId(req.params.id)) throw new ApiError(404, 'Category not found.');
    const category = await Category.findById(req.params.id);
    if (!category) throw new ApiError(404, 'Category not found.', 'NOT_FOUND');
    category.isActive = false;
    await category.save();
    await logAudit({ req, actor: admin, action: 'category.deactivated', entityType: 'Category', entityId: String(category._id), details: { name: category.name } });
    res.json({ message: 'Category deactivated. Existing complaints keep their category.' });
  })
);

// ---------------------------------------------------------------------------
// Suspicious closure review
// ---------------------------------------------------------------------------

router.get(
  '/suspicious',
  asyncHandler(async (req, res) => {
    const { page, limit, skip } = parsePagination(req.query as Record<string, any>, 10, 50);
    const filter: Record<string, any> = {};
    if (req.query.status && ['pending', 'under_review', 'dismissed', 'confirmed'].includes(String(req.query.status))) filter.status = req.query.status;
    if (req.query.risk && ['low', 'medium', 'high'].includes(String(req.query.risk))) filter.riskLevel = req.query.risk;
    const [items, total, statusAgg, riskAgg] = await Promise.all([
      SuspiciousClosure.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate('complaint', 'complaintId title status priority department isDemo createdAt')
        .populate('officer', 'name email')
        .populate('reviewedBy', 'name')
        .lean(),
      SuspiciousClosure.countDocuments(filter),
      SuspiciousClosure.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
      SuspiciousClosure.aggregate([{ $group: { _id: '$riskLevel', count: { $sum: 1 } } }]),
    ]);
    const statusCounts: Record<string, number> = { pending: 0, under_review: 0, dismissed: 0, confirmed: 0 };
    for (const row of statusAgg) statusCounts[row._id] = row.count;
    const riskCounts: Record<string, number> = { low: 0, medium: 0, high: 0 };
    for (const row of riskAgg) riskCounts[row._id] = row.count;
    res.json({
      items: items.map((f: any) => ({
        id: String(f._id),
        reasons: f.reasons,
        score: f.score,
        riskLevel: f.riskLevel,
        status: f.status,
        round: f.round,
        reviewNote: f.reviewNote || '',
        reviewedByName: f.reviewedBy?.name || null,
        reviewedAt: f.reviewedAt || null,
        createdAt: f.createdAt,
        officer: f.officer ? { id: String(f.officer._id), name: f.officer.name, email: f.officer.email } : null,
        complaint: f.complaint
          ? { id: String(f.complaint._id), complaintId: f.complaint.complaintId, title: f.complaint.title, status: f.complaint.status, priority: f.complaint.priority, isDemo: f.complaint.isDemo }
          : null,
      })),
      total,
      page,
      pages: Math.max(1, Math.ceil(total / limit)),
      statusCounts,
      riskCounts,
    });
  })
);

router.patch(
  '/suspicious/:id',
  asyncHandler(async (req, res) => {
    const admin = req.user!;
    if (!isValidObjectId(req.params.id)) throw new ApiError(404, 'Review flag not found.');
    const input = parseWith(
      z.object({
        status: z.enum(['under_review', 'dismissed', 'confirmed']),
        reviewNote: z.string().trim().min(3, 'Add a short note that explains your decision.').max(2000),
      }),
      req.body
    );
    const flag = await SuspiciousClosure.findById(req.params.id);
    if (!flag) throw new ApiError(404, 'Review flag not found.', 'NOT_FOUND');
    flag.status = input.status;
    flag.reviewNote = input.reviewNote;
    flag.reviewedBy = new Types.ObjectId(admin.id);
    flag.reviewedAt = new Date();
    await flag.save();
    await logAudit({
      req,
      actor: admin,
      action: 'suspicious.reviewed',
      entityType: 'SuspiciousClosure',
      entityId: String(flag._id),
      details: { decision: input.status, riskLevel: flag.riskLevel, complaint: String(flag.complaint) },
    });
    res.json({
      message:
        input.status === 'confirmed'
          ? 'Review recorded. The flag is confirmed as needing corrective action. This is an internal review decision, not a finding of misconduct.'
          : input.status === 'dismissed'
            ? 'Review recorded. The flag was dismissed with a note.'
            : 'Review recorded. The flag is under review.',
      flag,
    });
  })
);

// ---------------------------------------------------------------------------
// Escalations
// ---------------------------------------------------------------------------

router.get(
  '/escalations',
  asyncHandler(async (req, res) => {
    const { page, limit, skip } = parsePagination(req.query as Record<string, any>, 10, 50);
    const filter: Record<string, any> = {};
    if (req.query.status && ['pending', 'accepted', 'rejected'].includes(String(req.query.status))) filter.status = req.query.status;
    const [items, total, pendingCount] = await Promise.all([
      Escalation.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate('complaint', 'complaintId title status priority department isDemo')
        .populate('requestedBy', 'name email')
        .populate('decidedBy', 'name')
        .lean(),
      Escalation.countDocuments(filter),
      Escalation.countDocuments({ status: 'pending' }),
    ]);
    res.json({
      items: items.map((e: any) => ({
        id: String(e._id),
        reason: e.reason,
        previousStatus: e.previousStatus,
        status: e.status,
        decisionNote: e.decisionNote || '',
        decidedByName: e.decidedBy?.name || null,
        decidedAt: e.decidedAt || null,
        createdAt: e.createdAt,
        source: e.source || 'citizen',
        requestedBy: e.requestedBy ? { name: e.requestedBy.name, email: e.requestedBy.email } : null,
        complaint: e.complaint
          ? { id: String(e.complaint._id), complaintId: e.complaint.complaintId, title: e.complaint.title, status: e.complaint.status, priority: e.complaint.priority, isDemo: e.complaint.isDemo }
          : null,
      })),
      total,
      page,
      pages: Math.max(1, Math.ceil(total / limit)),
      pendingCount,
    });
  })
);

router.patch(
  '/escalations/:id',
  asyncHandler(async (req, res) => {
    const admin = req.user!;
    if (!isValidObjectId(req.params.id)) throw new ApiError(404, 'Escalation not found.');
    const input = parseWith(
      z.object({
        decision: z.enum(['accepted', 'rejected']),
        note: z.string().trim().min(3, 'Add a short note that explains your decision.').max(1000),
      }),
      req.body
    );
    const escalation = await Escalation.findById(req.params.id);
    if (!escalation) throw new ApiError(404, 'Escalation not found.', 'NOT_FOUND');
    if (escalation.status !== 'pending') throw new ApiError(409, 'This escalation was already decided.', 'ALREADY_DECIDED');
    const complaint = await Complaint.findById(escalation.complaint);
    if (!complaint) throw new ApiError(404, 'The complaint for this escalation was not found.', 'NOT_FOUND');
    const actor = { id: admin.id, name: admin.name, role: 'admin' as const };
    const link = `/app/complaints/${complaint._id}`;
    let newStatus = complaint.status;

    if (escalation.status === 'pending' && complaint.status === 'escalated') {
      if (escalation.source === 'system') {
        if (input.decision === 'accepted') {
          complaint.cycleLimitOverride = true;
          await applyTransition(complaint, {
            to: 'reopened',
            action: 'cycle_limit_override',
            actor,
            note: `Administrator accepted the cycle-limit escalation and allowed another repair cycle. ${input.note}`,
          });
        } else {
          await applyTransition(complaint, {
            to: 'reopened',
            action: 'cycle_limit_kept',
            actor,
            note: `Administrator kept the verification cycle limit. Another submission for verification will be escalated for review. ${input.note}`,
          });
        }
      } else if (input.decision === 'accepted') {
        await applyTransition(complaint, {
          to: 'reopened',
          action: 'escalation_accepted',
          actor,
          note: `Administrator accepted the escalation and returned the complaint to the department for action. ${input.note}`,
        });
      } else {
        await applyTransition(complaint, {
          to: 'reopened',
          action: 'escalation_rejected',
          actor,
          note: `Administrator rejected the escalation and reopened the complaint for further action. ${input.note}`,
        });
      }
      newStatus = complaint.status;
    }

    escalation.status = input.decision;
    escalation.decisionNote = input.note;
    escalation.decidedBy = new Types.ObjectId(admin.id);
    escalation.decidedAt = new Date();
    await escalation.save();

    if (escalation.requestedBy) {
      await notify({
        userId: escalation.requestedBy,
        type: 'escalation_update',
        title: `Escalation ${input.decision}: ${complaint.complaintId}`,
        message:
          input.decision === 'accepted'
            ? `Your escalation for "${complaint.title}" was accepted. The complaint was sent back to the department. Note: ${input.note}`
            : `Your escalation for "${complaint.title}" was rejected. The complaint has been reopened for further action. Note: ${input.note}`,
        complaint: complaint._id,
        link,
      });
    }
    if (input.decision === 'accepted') {
      await notifyDepartmentOfficers(complaint.department, {
        type: 'escalation_accepted',
        title: `Escalation accepted: ${complaint.complaintId}`,
        message: `An administrator accepted the escalation for "${complaint.title}". The complaint is reopened for action.`,
        complaint: complaint._id,
        link,
      });
    } else {
      await notifyDepartmentOfficers(complaint.department, {
        type: 'escalation_rejected',
        title: `Escalation rejected: ${complaint.complaintId}`,
        message: `An administrator rejected the escalation for "${complaint.title}". The complaint is reopened for further action.`,
        complaint: complaint._id,
        link,
      });
    }
    await logAudit({
      req,
      actor: admin,
      action: 'escalation.decided',
      entityType: 'Escalation',
      entityId: String(escalation._id),
      details: { complaintId: complaint.complaintId, decision: input.decision, newStatus, note: input.note },
    });
    res.json({ message: `Escalation ${input.decision}.`, complaintStatus: complaint.status });
  })
);

// ---------------------------------------------------------------------------
// Analytics
// ---------------------------------------------------------------------------

router.get(
  '/analytics',
  asyncHandler(async (_req, res) => {
    const now = new Date();
    const since12 = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 11, 1));
    const [
      total,
      demoCount,
      statusAgg,
      priorityAgg,
      overdue,
      categoryAgg,
      deptAgg,
      monthlySubmitted,
      monthlyResolved,
      monthlyVerified,
      resolvedAgg,
      officerAgg,
      flagsAgg,
      votesAgg,
      awaitingCount,
      reopenedCount,
      reclCount,
    ] = await Promise.all([
      Complaint.countDocuments(),
      Complaint.countDocuments({ isDemo: true }),
      Complaint.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
      Complaint.aggregate([{ $group: { _id: '$priority', count: { $sum: 1 } } }]),
      Complaint.countDocuments({ status: { $in: OVERDUE_STATUSES }, slaDueAt: { $lt: now } }),
      Complaint.aggregate([
        {
          $group: {
            _id: '$category',
            count: { $sum: 1 },
            verified: { $sum: { $cond: [{ $eq: ['$status', 'citizen_verified'] }, 1, 0] } },
            resolved: { $sum: { $cond: [{ $ne: ['$resolvedAt', null] }, 1, 0] } },
          },
        },
        { $lookup: { from: 'categories', localField: '_id', foreignField: '_id', as: 'cat' } },
        { $unwind: { path: '$cat', preserveNullAndEmptyArrays: true } },
        { $project: { _id: 0, name: { $ifNull: ['$cat.name', 'Uncategorised'] }, count: 1, verified: 1, resolved: 1 } },
        { $sort: { count: -1 } },
      ]),
      Complaint.aggregate([
        {
          $group: {
            _id: '$department',
            total: { $sum: 1 },
            open: { $sum: { $cond: [{ $in: ['$status', OPEN_STATUSES] }, 1, 0] } },
            resolved: { $sum: { $cond: [{ $ne: ['$resolvedAt', null] }, 1, 0] } },
            verified: { $sum: { $cond: [{ $eq: ['$status', 'citizen_verified'] }, 1, 0] } },
            overdue: {
              $sum: { $cond: [{ $and: [{ $in: ['$status', OVERDUE_STATUSES] }, { $lt: ['$slaDueAt', now] }] }, 1, 0] },
            },
            avgHours: {
              $avg: {
                $cond: [{ $ne: ['$resolvedAt', null] }, { $divide: [{ $subtract: ['$resolvedAt', '$createdAt'] }, 3600000] }, null],
              },
            },
          },
        },
        { $lookup: { from: 'departments', localField: '_id', foreignField: '_id', as: 'dept' } },
        { $unwind: { path: '$dept', preserveNullAndEmptyArrays: true } },
        {
          $project: {
            _id: 0,
            name: { $ifNull: ['$dept.name', 'Unknown'] },
            code: { $ifNull: ['$dept.code', ''] },
            total: 1,
            open: 1,
            resolved: 1,
            verified: 1,
            overdue: 1,
            avgResolutionHours: { $cond: [{ $eq: ['$avgHours', null] }, null, { $round: ['$avgHours', 1] }] },
          },
        },
        { $sort: { total: -1 } },
      ]),
      Complaint.aggregate([
        { $match: { createdAt: { $gte: since12 } } },
        { $group: { _id: { $dateToString: { format: '%Y-%m', date: '$createdAt' } }, count: { $sum: 1 } } },
      ]),
      Complaint.aggregate([
        { $match: { resolvedAt: { $gte: since12 } } },
        { $group: { _id: { $dateToString: { format: '%Y-%m', date: '$resolvedAt' } }, count: { $sum: 1 } } },
      ]),
      Complaint.aggregate([
        { $match: { verifiedAt: { $ne: null, $gte: since12 } } },
        { $group: { _id: { $dateToString: { format: '%Y-%m', date: '$verifiedAt' } }, count: { $sum: 1 } } },
      ]),
      Complaint.aggregate([
        { $match: { resolvedAt: { $ne: null } } },
        { $group: { _id: null, avgHours: { $avg: { $divide: [{ $subtract: ['$resolvedAt', '$createdAt'] }, 3600000] } } } },
      ]),
      Complaint.aggregate([
        { $match: { assignedOfficer: { $ne: null } } },
        {
          $group: {
            _id: '$assignedOfficer',
            total: { $sum: 1 },
            open: { $sum: { $cond: [{ $in: ['$status', [...OPEN_STATUSES, 'awaiting_verification']] }, 1, 0] } },
            resolved: { $sum: { $cond: [{ $ne: ['$resolvedAt', null] }, 1, 0] } },
            verified: { $sum: { $cond: [{ $eq: ['$status', 'citizen_verified'] }, 1, 0] } },
            rejected: { $sum: { $cond: [{ $gt: ['$rejectionCount', 0] }, 1, 0] } },
            reopened: { $sum: { $cond: [{ $gt: ['$reopenCount', 0] }, 1, 0] } },
            overdue: {
              $sum: { $cond: [{ $and: [{ $in: ['$status', OVERDUE_STATUSES] }, { $lt: ['$slaDueAt', now] }] }, 1, 0] },
            },
            avgHours: {
              $avg: {
                $cond: [{ $ne: ['$resolvedAt', null] }, { $divide: [{ $subtract: ['$resolvedAt', '$createdAt'] }, 3600000] }, null],
              },
            },
          },
        },
        { $lookup: { from: 'users', localField: '_id', foreignField: '_id', as: 'user' } },
        { $unwind: { path: '$user', preserveNullAndEmptyArrays: true } },
        { $lookup: { from: 'departments', localField: 'user.department', foreignField: '_id', as: 'dept' } },
        { $unwind: { path: '$dept', preserveNullAndEmptyArrays: true } },
        {
          $project: {
            _id: 0,
            officerId: { $toString: '$_id' },
            name: { $ifNull: ['$user.name', 'Unknown officer'] },
            email: { $ifNull: ['$user.email', ''] },
            department: { $ifNull: ['$dept.name', ''] },
            total: 1,
            open: 1,
            resolved: 1,
            verified: 1,
            rejected: 1,
            reopened: 1,
            overdue: 1,
            avgResolutionHours: { $cond: [{ $eq: ['$avgHours', null] }, null, { $round: ['$avgHours', 1] }] },
          },
        },
        { $sort: { total: -1 } },
        { $limit: 30 },
      ]),
      SuspiciousClosure.aggregate([{ $group: { _id: '$officer', flags: { $sum: 1 }, pending: { $sum: { $cond: [{ $eq: ['$status', 'pending'] }, 1, 0] } } } }]),
      Verification.aggregate([{ $group: { _id: '$decision', count: { $sum: 1 } } }]),
      Complaint.countDocuments({ status: 'awaiting_verification' }),
      Complaint.countDocuments({ reopenCount: { $gt: 0 } }),
      Escalation.countDocuments(),
    ]);

    const statusCounts: Record<string, number> = {};
    for (const s of STATUSES) statusCounts[s] = 0;
    for (const row of statusAgg) statusCounts[row._id] = row.count;
    const priorityCounts: Record<string, number> = { high: 0, medium: 0, low: 0 };
    for (const row of priorityAgg) priorityCounts[row._id] = row.count;

    const flagMap = new Map<string, { flags: number; pending: number }>();
    for (const f of flagsAgg) flagMap.set(String(f._id), { flags: f.flags, pending: f.pending });
    for (const o of officerAgg as any[]) {
      const f = flagMap.get(o.officerId) || { flags: 0, pending: 0 };
      o.flags = f.flags;
      o.pendingFlags = f.pending;
    }

    const keys = monthKeys(12);
    const toMap = (rows: any[]) => new Map<string, number>(rows.map((r) => [r._id, r.count]));
    const s = toMap(monthlySubmitted);
    const r = toMap(monthlyResolved);
    const v = toMap(monthlyVerified);
    const monthlyTrend = keys.map((k) => ({ month: k, submitted: s.get(k) || 0, resolved: r.get(k) || 0, verified: v.get(k) || 0 }));

    res.json({
      generatedAt: now,
      note: 'All figures are calculated live from JanTrack database records. Demo seed records are included and marked; live figures exclude demo records. These are not official government statistics.',
      totals: {
        all: total,
        demo: demoCount,
        live: total - demoCount,
        overdue,
        awaitingVerification: awaitingCount,
        reopenedAnyTime: reopenedCount,
        escalationsAllTime: reclCount,
      },
      statusCounts,
      priorityCounts,
      avgResolutionHours: resolvedAgg[0]?.avgHours ? Number(resolvedAgg[0].avgHours.toFixed(1)) : null,
      categoryWise: categoryAgg,
      departmentWise: deptAgg,
      monthlyTrend,
      officerPerformance: officerAgg,
      verification: {
        verifiedVotes: votesAgg.find((x: any) => x._id === 'verified')?.count || 0,
        rejectedVotes: votesAgg.find((x: any) => x._id === 'rejected')?.count || 0,
      },
    });
  })
);

// ---------------------------------------------------------------------------
// Localities
// ---------------------------------------------------------------------------

const localitySchemaInput = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters.').max(120),
  district: z.string().trim().max(120).optional().default(''),
  tehsil: z.string().trim().max(120).optional().default(''),
  state: z.string().trim().max(120).optional().default(''),
  pincodes: z.union([z.array(z.string()), z.string()]).optional().default([]),
  center: z
    .object({ lat: z.coerce.number().min(-90).max(90), lng: z.coerce.number().min(-180).max(180) })
    .optional(),
  boundary: z.any().optional(),
  isActive: z.boolean().optional(),
  isDemo: z.boolean().optional(),
  kind: z.enum(['locality', 'subdistrict']).optional(),
  lgdCode: z.string().trim().max(12).optional(),
});

function normalizePincodes(value: unknown): string[] {
  const arr = Array.isArray(value) ? value : typeof value === 'string' ? value.split(',') : [];
  return Array.from(new Set(arr.map((p) => String(p).trim()).filter(Boolean))).slice(0, 20);
}

router.get(
  '/localities',
  asyncHandler(async (req, res) => {
    const filter: Record<string, any> = {};
    if (req.query.includeInactive !== 'true') filter.isActive = true;
    if (req.query.q && typeof req.query.q === 'string' && req.query.q.trim()) {
      const rx = new RegExp(escapeRegex(req.query.q.trim()), 'i');
      filter.$or = [{ name: rx }, { district: rx }, { tehsil: rx }, { state: rx }];
    }
    const [localities, userCounts, complaintCounts] = await Promise.all([
      Locality.find(filter).sort({ name: 1 }).limit(500).lean(),
      User.aggregate([{ $match: { 'address.localityId': { $ne: null } } }, { $group: { _id: '$address.localityId', count: { $sum: 1 } } }]),
      Complaint.aggregate([{ $match: { 'location.localityId': { $ne: null } } }, { $group: { _id: '$location.localityId', count: { $sum: 1 } } }]),
    ]);
    const um = new Map(userCounts.map((r: any) => [String(r._id), r.count]));
    const cm = new Map(complaintCounts.map((r: any) => [String(r._id), r.count]));
    res.json({
      localities: (localities as any[]).map((l) => ({
        ...serializeLocality(l),
        userCount: um.get(String(l._id)) || 0,
        complaintCount: cm.get(String(l._id)) || 0,
      })),
    });
  })
);

router.post(
  '/localities',
  asyncHandler(async (req, res) => {
    const admin = req.user!;
    const input = parseWith(localitySchemaInput, req.body);
    const duplicate = await Locality.findOne({ name: input.name, district: input.district, state: input.state }).lean();
    if (duplicate) throw new ApiError(409, 'A locality with this name, district and state already exists.', 'DUPLICATE');
    const doc = await Locality.create({
      name: input.name,
      district: input.district,
      tehsil: input.tehsil,
      state: input.state,
      pincodes: normalizePincodes(input.pincodes),
      center: input.center ? { type: 'Point', coordinates: [input.center.lng, input.center.lat] } : { type: 'Point', coordinates: [0, 0] },
      boundary: input.boundary || null,
      isActive: input.isActive !== false,
      isDemo: Boolean(input.isDemo),
      kind: input.kind || 'locality',
      lgdCode: input.lgdCode || undefined,
    });
    await logAudit({ req, actor: admin, action: 'locality.created', entityType: 'Locality', entityId: String(doc._id), details: { name: doc.name } });
    res.status(201).json({ locality: serializeLocality(doc) });
  })
);

router.patch(
  '/localities/:id',
  asyncHandler(async (req, res) => {
    const admin = req.user!;
    if (!isValidObjectId(req.params.id)) throw new ApiError(404, 'Locality not found.');
    const input = parseWith(localitySchemaInput.partial(), req.body);
    const doc = await Locality.findById(req.params.id);
    if (!doc) throw new ApiError(404, 'Locality not found.', 'NOT_FOUND');
    if (input.name !== undefined) doc.name = input.name;
    if (input.district !== undefined) doc.district = input.district;
    if (input.tehsil !== undefined) doc.tehsil = input.tehsil;
    if (input.state !== undefined) doc.state = input.state;
    if (input.pincodes !== undefined) doc.pincodes = normalizePincodes(input.pincodes);
    if (input.center !== undefined) doc.center = { type: 'Point', coordinates: [input.center.lng, input.center.lat] } as any;
    if (input.boundary !== undefined) doc.boundary = input.boundary || null;
    if (input.isActive !== undefined) doc.isActive = input.isActive;
    if (input.isDemo !== undefined) doc.isDemo = Boolean(input.isDemo);
    if (input.kind !== undefined) doc.kind = input.kind;
    if (input.lgdCode !== undefined) doc.lgdCode = input.lgdCode || undefined;
    await doc.save();
    await logAudit({ req, actor: admin, action: 'locality.updated', entityType: 'Locality', entityId: String(doc._id), details: { name: doc.name, isActive: doc.isActive } });
    res.json({ locality: serializeLocality(doc) });
  })
);

// Deletion is always a deactivation. Existing complaints and users keep their locality reference.
router.delete(
  '/localities/:id',
  asyncHandler(async (req, res) => {
    const admin = req.user!;
    if (!isValidObjectId(req.params.id)) throw new ApiError(404, 'Locality not found.');
    const doc = await Locality.findById(req.params.id);
    if (!doc) throw new ApiError(404, 'Locality not found.', 'NOT_FOUND');
    doc.isActive = false;
    await doc.save();
    await logAudit({ req, actor: admin, action: 'locality.deactivated', entityType: 'Locality', entityId: String(doc._id), details: { name: doc.name } });
    res.json({ message: 'Locality deactivated. Historical records keep their locality reference.' });
  })
);

const lgdImportSchema = z.object({
  rows: z.array(z.object({
    lgdCode: z.string().trim().min(1).max(12),
    name: z.string().trim().min(2).max(120),
    district: z.string().trim().min(2).max(120),
    state: z.string().trim().min(2).max(120),
  })).min(1).max(500),
});

router.post(
  '/localities/import-lgd-subdistricts',
  asyncHandler(async (req, res) => {
    const admin = req.user!;
    const input = parseWith(lgdImportSchema, req.body);
    const uniqueRows = Array.from(new Map(input.rows.map((row) => [row.lgdCode, row])).values());
    const result = await Locality.bulkWrite(uniqueRows.map((row) => ({
      updateOne: {
        filter: {
          $or: [
            { lgdCode: row.lgdCode },
            { name: row.name, district: row.district, state: row.state },
          ],
        },
        update: {
          $set: { name: row.name, district: row.district, state: row.state, tehsil: row.name, kind: 'subdistrict', isActive: true },
          $setOnInsert: { pincodes: [], center: { type: 'Point', coordinates: [0, 0] }, isDemo: false },
        },
        upsert: true,
      },
    })), { ordered: false });
    await logAudit({ req, actor: admin, action: 'locality.lgd_subdistricts_imported', entityType: 'Locality', entityId: 'lgd-bulk-import', details: { rowsReceived: input.rows.length, uniqueRows: uniqueRows.length, upserted: result.upsertedCount, modified: result.modifiedCount } });
    res.json({
      message: 'LGD sub-district rows imported.',
      rowsReceived: input.rows.length,
      uniqueRows: uniqueRows.length,
      created: result.upsertedCount,
      updated: result.modifiedCount,
    });
  })
);

router.get(
  '/locality-requests',
  asyncHandler(async (req, res) => {
    const status = ['pending', 'approved', 'rejected'].includes(String(req.query.status)) ? String(req.query.status) : 'pending';
    const items = await LocalityRequest.find({ status }).sort({ createdAt: -1 }).limit(200).populate('reviewedBy', 'name').populate('approvedLocality', 'name').lean();
    res.json({ items: items.map((row: any) => ({
      id: String(row._id), name: row.name, district: row.district, state: row.state, pincode: row.pincode || '',
      requesterEmail: row.requesterEmail, status: row.status, decisionNote: row.decisionNote || '',
      reviewedAt: row.reviewedAt || null, reviewerName: row.reviewedBy?.name || '',
      approvedLocalityName: row.approvedLocality?.name || '', createdAt: row.createdAt,
    })) });
  })
);

router.patch(
  '/locality-requests/:id',
  asyncHandler(async (req, res) => {
    const admin = req.user!;
    if (!isValidObjectId(req.params.id)) throw new ApiError(404, 'Locality request not found.');
    const input = parseWith(z.object({ action: z.enum(['approve', 'reject']), note: z.string().trim().max(1000).optional().default('') }), req.body);
    const row = await LocalityRequest.findById(req.params.id);
    if (!row) throw new ApiError(404, 'Locality request not found.', 'NOT_FOUND');
    if (row.status !== 'pending') throw new ApiError(409, 'This locality request has already been reviewed.', 'ALREADY_REVIEWED');
    let locality: any = null;
    if (input.action === 'approve') {
      locality = await Locality.findOne({
        name: new RegExp('^' + escapeRegex(row.name) + '
// ---------------------------------------------------------------------------

router.get(
  '/residence-verifications',
  asyncHandler(async (req, res) => {
    const { page, limit, skip } = parsePagination(req.query as Record<string, any>, 15, 100);
    const filter: Record<string, any> = {};
    if (req.query.status && ['pending', 'verified', 'rejected'].includes(String(req.query.status))) filter.status = req.query.status;
    const [items, total] = await Promise.all([
      ResidenceVerification.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate('user', 'name email address residenceStatus')
        .populate('reviewedBy', 'name')
        .lean(),
      ResidenceVerification.countDocuments(filter),
    ]);
    res.json({
      items: (items as any[]).map((r) => ({
        id: String(r._id),
        status: r.status,
        note: r.note || '',
        decisionNote: r.decisionNote || '',
        requestedAt: r.requestedAt || r.createdAt,
        reviewedAt: r.reviewedAt || null,
        reviewedByName: r.reviewedBy?.name || null,
        user: r.user
          ? {
              id: String(r.user._id),
              name: r.user.name,
              email: r.user.email,
              localityName: r.user.address?.area || '',
              residenceStatus: r.user.residenceStatus || 'unverified',
            }
          : null,
      })),
      total,
      page,
      pages: Math.max(1, Math.ceil(total / limit)),
      limit,
    });
  })
);

router.patch(
  '/residence-verifications/:id',
  asyncHandler(async (req, res) => {
    const admin = req.user!;
    if (!isValidObjectId(req.params.id)) throw new ApiError(404, 'Residence check not found.');
    const input = parseWith(
      z.object({
        action: z.enum(['approve', 'reject', 'revoke']),
        note: z.string().trim().min(3, 'Add a short note that explains your decision.').max(1000),
      }),
      req.body
    );
    const row = await reviewResidenceRequest(req.params.id, admin, input.action, input.note, req);
    res.json({ message: `Residence check ${input.action === 'approve' ? 'approved' : input.action === 'reject' ? 'rejected' : 'revoked'}.`, request: row });
  })
);

// ---------------------------------------------------------------------------
// Citizen feedback reviews (separate from suspicious closure flags)
// ---------------------------------------------------------------------------

router.get(
  '/feedback-reviews',
  asyncHandler(async (req, res) => {
    const { page, limit, skip } = parsePagination(req.query as Record<string, any>, 15, 100);
    const filter: Record<string, any> = {};
    if (req.query.status && ['pending', 'under_review', 'dismissed', 'reopened', 'confirmed'].includes(String(req.query.status))) filter.status = req.query.status;
    if (req.query.type) filter.type = String(req.query.type);
    const [items, total, pendingCount] = await Promise.all([
      FeedbackReview.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate('complaint', 'complaintId title status verificationRound verifiedCount negativeCount negativeCycles verificationUnderReview isDemo')
        .populate('citizen', 'name')
        .populate('reviewedBy', 'name')
        .lean(),
      FeedbackReview.countDocuments(filter),
      FeedbackReview.countDocuments({ status: { $in: ['pending', 'under_review'] } }),
    ]);
    res.json({
      items: (items as any[]).map((r) => ({
        id: String(r._id),
        type: r.type,
        status: r.status,
        round: r.round,
        comment: r.comment || '',
        reviewNote: r.reviewNote || '',
        reviewedByName: r.reviewedBy?.name || null,
        reviewedAt: r.reviewedAt || null,
        createdAt: r.createdAt,
        citizenName: r.citizen?.name || '',
        complaint: r.complaint
          ? {
              id: String(r.complaint._id),
              complaintId: r.complaint.complaintId,
              title: r.complaint.title,
              status: r.complaint.status,
              verificationRound: r.complaint.verificationRound,
              verifiedCount: r.complaint.verifiedCount || 0,
              negativeCount: r.complaint.negativeCount || 0,
              negativeCycles: r.complaint.negativeCycles || 0,
              verificationUnderReview: Boolean(r.complaint.verificationUnderReview),
            }
          : null,
      })),
      total,
      page,
      pages: Math.max(1, Math.ceil(total / limit)),
      limit,
      pendingCount,
    });
  })
);

router.patch(
  '/feedback-reviews/:id',
  asyncHandler(async (req, res) => {
    const admin = req.user!;
    if (!isValidObjectId(req.params.id)) throw new ApiError(404, 'Feedback review not found.');
    const input = parseWith(
      z.object({
        action: z.enum(['reopen', 'dismiss', 'confirm']),
        note: z.string().trim().min(3, 'Add a short note that explains your decision.').max(2000),
      }),
      req.body
    );
    const review = await FeedbackReview.findById(req.params.id);
    if (!review) throw new ApiError(404, 'Feedback review not found.', 'NOT_FOUND');
    if (!['pending', 'under_review'].includes(review.status)) {
      throw new ApiError(409, 'This feedback review was already decided.', 'ALREADY_DECIDED');
    }
    const complaint = await Complaint.findById(review.complaint);
    if (!complaint) throw new ApiError(404, 'Complaint not found.', 'NOT_FOUND');
    const actor = { id: admin.id, name: admin.name, role: 'admin' as const };
    const link = `/app/complaints/${complaint._id}`;
    const now = new Date();
    let newStatus = complaint.status;

    if (input.action === 'dismiss') {
      review.status = 'dismissed';
      if (complaint.verificationUnderReview) {
        complaint.verificationUnderReview = false;
        await complaint.save();
      }
    } else if (input.action === 'confirm') {
      // Confirmation records the review outcome only. Admins never set Citizen Verified directly.
      review.status = 'confirmed';
      await addHistory({
        complaint: complaint._id,
        from: complaint.status,
        to: complaint.status,
        action: 'admin_feedback_confirmed',
        actor,
        note: `Administrator confirmed the citizen feedback review: ${input.note}`,
      });
    } else {
      // Reopen must use the normal state machine so lifecycle permissions are never bypassed.
      if (!['awaiting_verification', 'escalated', 'marked_resolved'].includes(complaint.status)) {
        throw new ApiError(409, `A complaint in status "${complaint.status}" cannot be reopened from feedback review.`, 'INVALID_TRANSITION');
      }
      const round = complaint.verificationRound || 1;
      const openCycle = await VerificationCycle.findOne({ complaint: complaint._id, status: 'open' });
      if (openCycle) {
        const closedCycle = await VerificationCycle.findOneAndUpdate(
          { _id: openCycle._id, status: 'open' },
          { $set: { status: 'closed', endedAt: now, outcome: 'reopened', closeReason: 'admin_review_reopen', closedBy: admin.id } },
          { new: true }
        );
        void closedCycle;
      }
      complaint.reopenedAt = now;
      complaint.verificationRound = round + 1;
      complaint.verifiedCount = 0;
      complaint.negativeCount = 0;
      complaint.partialCount = 0;
      complaint.verificationUnderReview = false;
      complaint.rejectionCount = (complaint.rejectionCount || 0) + 1;
      complaint.reopenCount = (complaint.reopenCount || 0) + 1;
      complaint.negativeCycles = (complaint.negativeCycles || 0) + 1;
      await complaint.save();
      // Use the state machine for the status change.
      await applyTransition(complaint, {
        to: 'reopened',
        action: 'admin_review_reopened',
        actor,
        note: `Administrator reopened the complaint after citizen feedback review: ${input.note}`,
      });
      newStatus = complaint.status;
      review.status = 'reopened';
      await notifyDepartmentOfficers(complaint.department, {
        type: 'complaint_reopened',
        title: `Complaint reopened by admin: ${complaint.complaintId}`,
        message: `An administrator reopened "${complaint.title}" after a citizen feedback review. Note: ${input.note}`,
        complaint: complaint._id,
        link,
      });
    }

    review.reviewNote = input.note;
    review.reviewedBy = new Types.ObjectId(admin.id);
    review.reviewedAt = now;
    await review.save();

    await notify({
      userId: complaint.citizen,
      type: 'feedback_review_update',
      title: `Feedback review updated: ${complaint.complaintId}`,
      message: `An administrator reviewed citizen feedback on "${complaint.title}" (${input.action}). Note: ${input.note}`,
      complaint: complaint._id,
      link,
    });
    await logAudit({
      req,
      actor: admin,
      action: 'feedback_review.decided',
      entityType: 'FeedbackReview',
      entityId: String(review._id),
      details: { complaintId: complaint.complaintId, action: input.action, note: input.note, newStatus },
    });
    res.json({ message: 'Feedback review recorded.', review, complaintStatus: complaint.status });
  })
);

// Admin vote invalidation (keeps the vote record, recalculates counts).
router.post(
  '/verifications/:id/invalidate',
  asyncHandler(async (req, res) => {
    const admin = req.user!;
    if (!isValidObjectId(req.params.id)) throw new ApiError(404, 'Verification response not found.');
    const input = parseWith(
      z.object({ reason: z.string().trim().min(3, 'Add a reason for invalidating this response.').max(500) }),
      req.body
    );
    const result = await invalidateVote(req.params.id, admin, input.reason, req);
    res.json({ message: 'Verification response invalidated. The record was kept for audit.', counts: result.counts });
  })
);

// Runs expired verification cycle handling on demand (useful for operations and tests).
router.post(
  '/verification-cycles/expire',
  asyncHandler(async (req, res) => {
    const result = await expireVerificationCycles();
    await logAudit({ req, actor: req.user!, action: 'verification.expire_cycles', entityType: 'VerificationCycle', entityId: 'all', details: result });
    res.json({ message: 'Expired verification cycles processed.', ...result });
  })
);

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

router.get(
  '/settings',
  asyncHandler(async (_req, res) => {
    const settings = await getSettings(true);
    res.json({
      settings,
      defaults: DEFAULT_SETTINGS,
      system: {
        aiConfigured: geminiEnabled,
        aiProvider: geminiEnabled ? `Google Gemini (${env.geminiModel})` : 'Keyword fallback (GEMINI_API_KEY not set)',
        storage: storageMode(),
        database: isUsingMemoryDb() ? 'In-memory development database (demo fallback)' : 'MongoDB',
        nodeEnv: env.nodeEnv,
        maxUploadMb: env.maxUploadMb,
      },
    });
  })
);

const settingsSchema = z.object({
  verificationQuorum: z.coerce.number().int('Use a whole number.').min(1, 'Minimum 1.').max(10, 'Maximum 10.'),
  negativeDisputeThreshold: z.coerce.number().int('Use a whole number.').min(1, 'Minimum 1.').max(10, 'Maximum 10.'),
  negativeOutcomePolicy: z.enum(['reopen', 'admin_review']),
  verificationEligibility: z.enum(['registered', 'verified']),
  maxVerificationCycles: z.coerce.number().int().min(1).max(10),
  verificationWindowHours: z.coerce.number().int().min(0).max(720),
  minVoterAccountAgeHours: z.coerce.number().int().min(0).max(720),
  maxVotesPerDayPerCitizen: z.coerce.number().int().min(0).max(1000),
  voteBurstThreshold: z.coerce.number().int().min(0).max(1000),
  suspiciousFastResolveHours: z.coerce.number().min(0.25, 'Minimum 0.25 hours.').max(720, 'Maximum 720 hours.'),
  suspiciousRepeatThreshold: z.coerce.number().int().min(1).max(50),
  suspiciousReopenThreshold: z.coerce.number().int().min(1).max(20),
  publicExplorerEnabled: z.boolean(),
});

router.patch(
  '/settings',
  asyncHandler(async (req, res) => {
    const admin = req.user!;
    const merged = { ...(await getSettings(true)), ...req.body };
    const input = parseWith(settingsSchema, merged);
    const settings = await updateSettings(input, admin.id);
    clearSettingsCache();
    await logAudit({ req, actor: admin, action: 'settings.updated', entityType: 'Setting', entityId: 'platform', details: input });
    res.json({ settings, message: 'Settings saved.' });
  })
);

// ---------------------------------------------------------------------------
// Audit log
// ---------------------------------------------------------------------------

router.get(
  '/audit',
  asyncHandler(async (req, res) => {
    const { page, limit, skip } = parsePagination(req.query as Record<string, any>, 20, 100);
    const [items, total] = await Promise.all([
      AuditLog.find().sort({ createdAt: -1 }).skip(skip).limit(limit).populate('actor', 'name role email').lean(),
      AuditLog.countDocuments(),
    ]);
    res.json({
      items: items.map((a: any) => ({
        id: String(a._id),
        action: a.action,
        entityType: a.entityType,
        entityId: a.entityId || '',
        details: a.details || null,
        ip: a.ip || '',
        actorName: a.actor?.name || 'System',
        actorRole: a.actor?.role || a.actorRole || 'system',
        createdAt: a.createdAt,
      })),
      total,
      page,
      pages: Math.max(1, Math.ceil(total / limit)),
      limit,
    });
  })
);

export { notifyAdmins };
export default router;
, 'i'),
        district: new RegExp('^' + escapeRegex(row.district) + '
// ---------------------------------------------------------------------------

router.get(
  '/residence-verifications',
  asyncHandler(async (req, res) => {
    const { page, limit, skip } = parsePagination(req.query as Record<string, any>, 15, 100);
    const filter: Record<string, any> = {};
    if (req.query.status && ['pending', 'verified', 'rejected'].includes(String(req.query.status))) filter.status = req.query.status;
    const [items, total] = await Promise.all([
      ResidenceVerification.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate('user', 'name email address residenceStatus')
        .populate('reviewedBy', 'name')
        .lean(),
      ResidenceVerification.countDocuments(filter),
    ]);
    res.json({
      items: (items as any[]).map((r) => ({
        id: String(r._id),
        status: r.status,
        note: r.note || '',
        decisionNote: r.decisionNote || '',
        requestedAt: r.requestedAt || r.createdAt,
        reviewedAt: r.reviewedAt || null,
        reviewedByName: r.reviewedBy?.name || null,
        user: r.user
          ? {
              id: String(r.user._id),
              name: r.user.name,
              email: r.user.email,
              localityName: r.user.address?.area || '',
              residenceStatus: r.user.residenceStatus || 'unverified',
            }
          : null,
      })),
      total,
      page,
      pages: Math.max(1, Math.ceil(total / limit)),
      limit,
    });
  })
);

router.patch(
  '/residence-verifications/:id',
  asyncHandler(async (req, res) => {
    const admin = req.user!;
    if (!isValidObjectId(req.params.id)) throw new ApiError(404, 'Residence check not found.');
    const input = parseWith(
      z.object({
        action: z.enum(['approve', 'reject', 'revoke']),
        note: z.string().trim().min(3, 'Add a short note that explains your decision.').max(1000),
      }),
      req.body
    );
    const row = await reviewResidenceRequest(req.params.id, admin, input.action, input.note, req);
    res.json({ message: `Residence check ${input.action === 'approve' ? 'approved' : input.action === 'reject' ? 'rejected' : 'revoked'}.`, request: row });
  })
);

// ---------------------------------------------------------------------------
// Citizen feedback reviews (separate from suspicious closure flags)
// ---------------------------------------------------------------------------

router.get(
  '/feedback-reviews',
  asyncHandler(async (req, res) => {
    const { page, limit, skip } = parsePagination(req.query as Record<string, any>, 15, 100);
    const filter: Record<string, any> = {};
    if (req.query.status && ['pending', 'under_review', 'dismissed', 'reopened', 'confirmed'].includes(String(req.query.status))) filter.status = req.query.status;
    if (req.query.type) filter.type = String(req.query.type);
    const [items, total, pendingCount] = await Promise.all([
      FeedbackReview.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate('complaint', 'complaintId title status verificationRound verifiedCount negativeCount negativeCycles verificationUnderReview isDemo')
        .populate('citizen', 'name')
        .populate('reviewedBy', 'name')
        .lean(),
      FeedbackReview.countDocuments(filter),
      FeedbackReview.countDocuments({ status: { $in: ['pending', 'under_review'] } }),
    ]);
    res.json({
      items: (items as any[]).map((r) => ({
        id: String(r._id),
        type: r.type,
        status: r.status,
        round: r.round,
        comment: r.comment || '',
        reviewNote: r.reviewNote || '',
        reviewedByName: r.reviewedBy?.name || null,
        reviewedAt: r.reviewedAt || null,
        createdAt: r.createdAt,
        citizenName: r.citizen?.name || '',
        complaint: r.complaint
          ? {
              id: String(r.complaint._id),
              complaintId: r.complaint.complaintId,
              title: r.complaint.title,
              status: r.complaint.status,
              verificationRound: r.complaint.verificationRound,
              verifiedCount: r.complaint.verifiedCount || 0,
              negativeCount: r.complaint.negativeCount || 0,
              negativeCycles: r.complaint.negativeCycles || 0,
              verificationUnderReview: Boolean(r.complaint.verificationUnderReview),
            }
          : null,
      })),
      total,
      page,
      pages: Math.max(1, Math.ceil(total / limit)),
      limit,
      pendingCount,
    });
  })
);

router.patch(
  '/feedback-reviews/:id',
  asyncHandler(async (req, res) => {
    const admin = req.user!;
    if (!isValidObjectId(req.params.id)) throw new ApiError(404, 'Feedback review not found.');
    const input = parseWith(
      z.object({
        action: z.enum(['reopen', 'dismiss', 'confirm']),
        note: z.string().trim().min(3, 'Add a short note that explains your decision.').max(2000),
      }),
      req.body
    );
    const review = await FeedbackReview.findById(req.params.id);
    if (!review) throw new ApiError(404, 'Feedback review not found.', 'NOT_FOUND');
    if (!['pending', 'under_review'].includes(review.status)) {
      throw new ApiError(409, 'This feedback review was already decided.', 'ALREADY_DECIDED');
    }
    const complaint = await Complaint.findById(review.complaint);
    if (!complaint) throw new ApiError(404, 'Complaint not found.', 'NOT_FOUND');
    const actor = { id: admin.id, name: admin.name, role: 'admin' as const };
    const link = `/app/complaints/${complaint._id}`;
    const now = new Date();
    let newStatus = complaint.status;

    if (input.action === 'dismiss') {
      review.status = 'dismissed';
      if (complaint.verificationUnderReview) {
        complaint.verificationUnderReview = false;
        await complaint.save();
      }
    } else if (input.action === 'confirm') {
      // Confirmation records the review outcome only. Admins never set Citizen Verified directly.
      review.status = 'confirmed';
      await addHistory({
        complaint: complaint._id,
        from: complaint.status,
        to: complaint.status,
        action: 'admin_feedback_confirmed',
        actor,
        note: `Administrator confirmed the citizen feedback review: ${input.note}`,
      });
    } else {
      // Reopen must use the normal state machine so lifecycle permissions are never bypassed.
      if (!['awaiting_verification', 'escalated', 'marked_resolved'].includes(complaint.status)) {
        throw new ApiError(409, `A complaint in status "${complaint.status}" cannot be reopened from feedback review.`, 'INVALID_TRANSITION');
      }
      const round = complaint.verificationRound || 1;
      const openCycle = await VerificationCycle.findOne({ complaint: complaint._id, status: 'open' });
      if (openCycle) {
        const closedCycle = await VerificationCycle.findOneAndUpdate(
          { _id: openCycle._id, status: 'open' },
          { $set: { status: 'closed', endedAt: now, outcome: 'reopened', closeReason: 'admin_review_reopen', closedBy: admin.id } },
          { new: true }
        );
        void closedCycle;
      }
      complaint.reopenedAt = now;
      complaint.verificationRound = round + 1;
      complaint.verifiedCount = 0;
      complaint.negativeCount = 0;
      complaint.partialCount = 0;
      complaint.verificationUnderReview = false;
      complaint.rejectionCount = (complaint.rejectionCount || 0) + 1;
      complaint.reopenCount = (complaint.reopenCount || 0) + 1;
      complaint.negativeCycles = (complaint.negativeCycles || 0) + 1;
      await complaint.save();
      // Use the state machine for the status change.
      await applyTransition(complaint, {
        to: 'reopened',
        action: 'admin_review_reopened',
        actor,
        note: `Administrator reopened the complaint after citizen feedback review: ${input.note}`,
      });
      newStatus = complaint.status;
      review.status = 'reopened';
      await notifyDepartmentOfficers(complaint.department, {
        type: 'complaint_reopened',
        title: `Complaint reopened by admin: ${complaint.complaintId}`,
        message: `An administrator reopened "${complaint.title}" after a citizen feedback review. Note: ${input.note}`,
        complaint: complaint._id,
        link,
      });
    }

    review.reviewNote = input.note;
    review.reviewedBy = new Types.ObjectId(admin.id);
    review.reviewedAt = now;
    await review.save();

    await notify({
      userId: complaint.citizen,
      type: 'feedback_review_update',
      title: `Feedback review updated: ${complaint.complaintId}`,
      message: `An administrator reviewed citizen feedback on "${complaint.title}" (${input.action}). Note: ${input.note}`,
      complaint: complaint._id,
      link,
    });
    await logAudit({
      req,
      actor: admin,
      action: 'feedback_review.decided',
      entityType: 'FeedbackReview',
      entityId: String(review._id),
      details: { complaintId: complaint.complaintId, action: input.action, note: input.note, newStatus },
    });
    res.json({ message: 'Feedback review recorded.', review, complaintStatus: complaint.status });
  })
);

// Admin vote invalidation (keeps the vote record, recalculates counts).
router.post(
  '/verifications/:id/invalidate',
  asyncHandler(async (req, res) => {
    const admin = req.user!;
    if (!isValidObjectId(req.params.id)) throw new ApiError(404, 'Verification response not found.');
    const input = parseWith(
      z.object({ reason: z.string().trim().min(3, 'Add a reason for invalidating this response.').max(500) }),
      req.body
    );
    const result = await invalidateVote(req.params.id, admin, input.reason, req);
    res.json({ message: 'Verification response invalidated. The record was kept for audit.', counts: result.counts });
  })
);

// Runs expired verification cycle handling on demand (useful for operations and tests).
router.post(
  '/verification-cycles/expire',
  asyncHandler(async (req, res) => {
    const result = await expireVerificationCycles();
    await logAudit({ req, actor: req.user!, action: 'verification.expire_cycles', entityType: 'VerificationCycle', entityId: 'all', details: result });
    res.json({ message: 'Expired verification cycles processed.', ...result });
  })
);

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

router.get(
  '/settings',
  asyncHandler(async (_req, res) => {
    const settings = await getSettings(true);
    res.json({
      settings,
      defaults: DEFAULT_SETTINGS,
      system: {
        aiConfigured: geminiEnabled,
        aiProvider: geminiEnabled ? `Google Gemini (${env.geminiModel})` : 'Keyword fallback (GEMINI_API_KEY not set)',
        storage: storageMode(),
        database: isUsingMemoryDb() ? 'In-memory development database (demo fallback)' : 'MongoDB',
        nodeEnv: env.nodeEnv,
        maxUploadMb: env.maxUploadMb,
      },
    });
  })
);

const settingsSchema = z.object({
  verificationQuorum: z.coerce.number().int('Use a whole number.').min(1, 'Minimum 1.').max(10, 'Maximum 10.'),
  negativeDisputeThreshold: z.coerce.number().int('Use a whole number.').min(1, 'Minimum 1.').max(10, 'Maximum 10.'),
  negativeOutcomePolicy: z.enum(['reopen', 'admin_review']),
  verificationEligibility: z.enum(['registered', 'verified']),
  maxVerificationCycles: z.coerce.number().int().min(1).max(10),
  verificationWindowHours: z.coerce.number().int().min(0).max(720),
  minVoterAccountAgeHours: z.coerce.number().int().min(0).max(720),
  maxVotesPerDayPerCitizen: z.coerce.number().int().min(0).max(1000),
  voteBurstThreshold: z.coerce.number().int().min(0).max(1000),
  suspiciousFastResolveHours: z.coerce.number().min(0.25, 'Minimum 0.25 hours.').max(720, 'Maximum 720 hours.'),
  suspiciousRepeatThreshold: z.coerce.number().int().min(1).max(50),
  suspiciousReopenThreshold: z.coerce.number().int().min(1).max(20),
  publicExplorerEnabled: z.boolean(),
});

router.patch(
  '/settings',
  asyncHandler(async (req, res) => {
    const admin = req.user!;
    const merged = { ...(await getSettings(true)), ...req.body };
    const input = parseWith(settingsSchema, merged);
    const settings = await updateSettings(input, admin.id);
    clearSettingsCache();
    await logAudit({ req, actor: admin, action: 'settings.updated', entityType: 'Setting', entityId: 'platform', details: input });
    res.json({ settings, message: 'Settings saved.' });
  })
);

// ---------------------------------------------------------------------------
// Audit log
// ---------------------------------------------------------------------------

router.get(
  '/audit',
  asyncHandler(async (req, res) => {
    const { page, limit, skip } = parsePagination(req.query as Record<string, any>, 20, 100);
    const [items, total] = await Promise.all([
      AuditLog.find().sort({ createdAt: -1 }).skip(skip).limit(limit).populate('actor', 'name role email').lean(),
      AuditLog.countDocuments(),
    ]);
    res.json({
      items: items.map((a: any) => ({
        id: String(a._id),
        action: a.action,
        entityType: a.entityType,
        entityId: a.entityId || '',
        details: a.details || null,
        ip: a.ip || '',
        actorName: a.actor?.name || 'System',
        actorRole: a.actor?.role || a.actorRole || 'system',
        createdAt: a.createdAt,
      })),
      total,
      page,
      pages: Math.max(1, Math.ceil(total / limit)),
      limit,
    });
  })
);

export { notifyAdmins };
export default router;
, 'i'),
        state: new RegExp('^' + escapeRegex(row.state) + '
// ---------------------------------------------------------------------------

router.get(
  '/residence-verifications',
  asyncHandler(async (req, res) => {
    const { page, limit, skip } = parsePagination(req.query as Record<string, any>, 15, 100);
    const filter: Record<string, any> = {};
    if (req.query.status && ['pending', 'verified', 'rejected'].includes(String(req.query.status))) filter.status = req.query.status;
    const [items, total] = await Promise.all([
      ResidenceVerification.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate('user', 'name email address residenceStatus')
        .populate('reviewedBy', 'name')
        .lean(),
      ResidenceVerification.countDocuments(filter),
    ]);
    res.json({
      items: (items as any[]).map((r) => ({
        id: String(r._id),
        status: r.status,
        note: r.note || '',
        decisionNote: r.decisionNote || '',
        requestedAt: r.requestedAt || r.createdAt,
        reviewedAt: r.reviewedAt || null,
        reviewedByName: r.reviewedBy?.name || null,
        user: r.user
          ? {
              id: String(r.user._id),
              name: r.user.name,
              email: r.user.email,
              localityName: r.user.address?.area || '',
              residenceStatus: r.user.residenceStatus || 'unverified',
            }
          : null,
      })),
      total,
      page,
      pages: Math.max(1, Math.ceil(total / limit)),
      limit,
    });
  })
);

router.patch(
  '/residence-verifications/:id',
  asyncHandler(async (req, res) => {
    const admin = req.user!;
    if (!isValidObjectId(req.params.id)) throw new ApiError(404, 'Residence check not found.');
    const input = parseWith(
      z.object({
        action: z.enum(['approve', 'reject', 'revoke']),
        note: z.string().trim().min(3, 'Add a short note that explains your decision.').max(1000),
      }),
      req.body
    );
    const row = await reviewResidenceRequest(req.params.id, admin, input.action, input.note, req);
    res.json({ message: `Residence check ${input.action === 'approve' ? 'approved' : input.action === 'reject' ? 'rejected' : 'revoked'}.`, request: row });
  })
);

// ---------------------------------------------------------------------------
// Citizen feedback reviews (separate from suspicious closure flags)
// ---------------------------------------------------------------------------

router.get(
  '/feedback-reviews',
  asyncHandler(async (req, res) => {
    const { page, limit, skip } = parsePagination(req.query as Record<string, any>, 15, 100);
    const filter: Record<string, any> = {};
    if (req.query.status && ['pending', 'under_review', 'dismissed', 'reopened', 'confirmed'].includes(String(req.query.status))) filter.status = req.query.status;
    if (req.query.type) filter.type = String(req.query.type);
    const [items, total, pendingCount] = await Promise.all([
      FeedbackReview.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate('complaint', 'complaintId title status verificationRound verifiedCount negativeCount negativeCycles verificationUnderReview isDemo')
        .populate('citizen', 'name')
        .populate('reviewedBy', 'name')
        .lean(),
      FeedbackReview.countDocuments(filter),
      FeedbackReview.countDocuments({ status: { $in: ['pending', 'under_review'] } }),
    ]);
    res.json({
      items: (items as any[]).map((r) => ({
        id: String(r._id),
        type: r.type,
        status: r.status,
        round: r.round,
        comment: r.comment || '',
        reviewNote: r.reviewNote || '',
        reviewedByName: r.reviewedBy?.name || null,
        reviewedAt: r.reviewedAt || null,
        createdAt: r.createdAt,
        citizenName: r.citizen?.name || '',
        complaint: r.complaint
          ? {
              id: String(r.complaint._id),
              complaintId: r.complaint.complaintId,
              title: r.complaint.title,
              status: r.complaint.status,
              verificationRound: r.complaint.verificationRound,
              verifiedCount: r.complaint.verifiedCount || 0,
              negativeCount: r.complaint.negativeCount || 0,
              negativeCycles: r.complaint.negativeCycles || 0,
              verificationUnderReview: Boolean(r.complaint.verificationUnderReview),
            }
          : null,
      })),
      total,
      page,
      pages: Math.max(1, Math.ceil(total / limit)),
      limit,
      pendingCount,
    });
  })
);

router.patch(
  '/feedback-reviews/:id',
  asyncHandler(async (req, res) => {
    const admin = req.user!;
    if (!isValidObjectId(req.params.id)) throw new ApiError(404, 'Feedback review not found.');
    const input = parseWith(
      z.object({
        action: z.enum(['reopen', 'dismiss', 'confirm']),
        note: z.string().trim().min(3, 'Add a short note that explains your decision.').max(2000),
      }),
      req.body
    );
    const review = await FeedbackReview.findById(req.params.id);
    if (!review) throw new ApiError(404, 'Feedback review not found.', 'NOT_FOUND');
    if (!['pending', 'under_review'].includes(review.status)) {
      throw new ApiError(409, 'This feedback review was already decided.', 'ALREADY_DECIDED');
    }
    const complaint = await Complaint.findById(review.complaint);
    if (!complaint) throw new ApiError(404, 'Complaint not found.', 'NOT_FOUND');
    const actor = { id: admin.id, name: admin.name, role: 'admin' as const };
    const link = `/app/complaints/${complaint._id}`;
    const now = new Date();
    let newStatus = complaint.status;

    if (input.action === 'dismiss') {
      review.status = 'dismissed';
      if (complaint.verificationUnderReview) {
        complaint.verificationUnderReview = false;
        await complaint.save();
      }
    } else if (input.action === 'confirm') {
      // Confirmation records the review outcome only. Admins never set Citizen Verified directly.
      review.status = 'confirmed';
      await addHistory({
        complaint: complaint._id,
        from: complaint.status,
        to: complaint.status,
        action: 'admin_feedback_confirmed',
        actor,
        note: `Administrator confirmed the citizen feedback review: ${input.note}`,
      });
    } else {
      // Reopen must use the normal state machine so lifecycle permissions are never bypassed.
      if (!['awaiting_verification', 'escalated', 'marked_resolved'].includes(complaint.status)) {
        throw new ApiError(409, `A complaint in status "${complaint.status}" cannot be reopened from feedback review.`, 'INVALID_TRANSITION');
      }
      const round = complaint.verificationRound || 1;
      const openCycle = await VerificationCycle.findOne({ complaint: complaint._id, status: 'open' });
      if (openCycle) {
        const closedCycle = await VerificationCycle.findOneAndUpdate(
          { _id: openCycle._id, status: 'open' },
          { $set: { status: 'closed', endedAt: now, outcome: 'reopened', closeReason: 'admin_review_reopen', closedBy: admin.id } },
          { new: true }
        );
        void closedCycle;
      }
      complaint.reopenedAt = now;
      complaint.verificationRound = round + 1;
      complaint.verifiedCount = 0;
      complaint.negativeCount = 0;
      complaint.partialCount = 0;
      complaint.verificationUnderReview = false;
      complaint.rejectionCount = (complaint.rejectionCount || 0) + 1;
      complaint.reopenCount = (complaint.reopenCount || 0) + 1;
      complaint.negativeCycles = (complaint.negativeCycles || 0) + 1;
      await complaint.save();
      // Use the state machine for the status change.
      await applyTransition(complaint, {
        to: 'reopened',
        action: 'admin_review_reopened',
        actor,
        note: `Administrator reopened the complaint after citizen feedback review: ${input.note}`,
      });
      newStatus = complaint.status;
      review.status = 'reopened';
      await notifyDepartmentOfficers(complaint.department, {
        type: 'complaint_reopened',
        title: `Complaint reopened by admin: ${complaint.complaintId}`,
        message: `An administrator reopened "${complaint.title}" after a citizen feedback review. Note: ${input.note}`,
        complaint: complaint._id,
        link,
      });
    }

    review.reviewNote = input.note;
    review.reviewedBy = new Types.ObjectId(admin.id);
    review.reviewedAt = now;
    await review.save();

    await notify({
      userId: complaint.citizen,
      type: 'feedback_review_update',
      title: `Feedback review updated: ${complaint.complaintId}`,
      message: `An administrator reviewed citizen feedback on "${complaint.title}" (${input.action}). Note: ${input.note}`,
      complaint: complaint._id,
      link,
    });
    await logAudit({
      req,
      actor: admin,
      action: 'feedback_review.decided',
      entityType: 'FeedbackReview',
      entityId: String(review._id),
      details: { complaintId: complaint.complaintId, action: input.action, note: input.note, newStatus },
    });
    res.json({ message: 'Feedback review recorded.', review, complaintStatus: complaint.status });
  })
);

// Admin vote invalidation (keeps the vote record, recalculates counts).
router.post(
  '/verifications/:id/invalidate',
  asyncHandler(async (req, res) => {
    const admin = req.user!;
    if (!isValidObjectId(req.params.id)) throw new ApiError(404, 'Verification response not found.');
    const input = parseWith(
      z.object({ reason: z.string().trim().min(3, 'Add a reason for invalidating this response.').max(500) }),
      req.body
    );
    const result = await invalidateVote(req.params.id, admin, input.reason, req);
    res.json({ message: 'Verification response invalidated. The record was kept for audit.', counts: result.counts });
  })
);

// Runs expired verification cycle handling on demand (useful for operations and tests).
router.post(
  '/verification-cycles/expire',
  asyncHandler(async (req, res) => {
    const result = await expireVerificationCycles();
    await logAudit({ req, actor: req.user!, action: 'verification.expire_cycles', entityType: 'VerificationCycle', entityId: 'all', details: result });
    res.json({ message: 'Expired verification cycles processed.', ...result });
  })
);

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

router.get(
  '/settings',
  asyncHandler(async (_req, res) => {
    const settings = await getSettings(true);
    res.json({
      settings,
      defaults: DEFAULT_SETTINGS,
      system: {
        aiConfigured: geminiEnabled,
        aiProvider: geminiEnabled ? `Google Gemini (${env.geminiModel})` : 'Keyword fallback (GEMINI_API_KEY not set)',
        storage: storageMode(),
        database: isUsingMemoryDb() ? 'In-memory development database (demo fallback)' : 'MongoDB',
        nodeEnv: env.nodeEnv,
        maxUploadMb: env.maxUploadMb,
      },
    });
  })
);

const settingsSchema = z.object({
  verificationQuorum: z.coerce.number().int('Use a whole number.').min(1, 'Minimum 1.').max(10, 'Maximum 10.'),
  negativeDisputeThreshold: z.coerce.number().int('Use a whole number.').min(1, 'Minimum 1.').max(10, 'Maximum 10.'),
  negativeOutcomePolicy: z.enum(['reopen', 'admin_review']),
  verificationEligibility: z.enum(['registered', 'verified']),
  maxVerificationCycles: z.coerce.number().int().min(1).max(10),
  verificationWindowHours: z.coerce.number().int().min(0).max(720),
  minVoterAccountAgeHours: z.coerce.number().int().min(0).max(720),
  maxVotesPerDayPerCitizen: z.coerce.number().int().min(0).max(1000),
  voteBurstThreshold: z.coerce.number().int().min(0).max(1000),
  suspiciousFastResolveHours: z.coerce.number().min(0.25, 'Minimum 0.25 hours.').max(720, 'Maximum 720 hours.'),
  suspiciousRepeatThreshold: z.coerce.number().int().min(1).max(50),
  suspiciousReopenThreshold: z.coerce.number().int().min(1).max(20),
  publicExplorerEnabled: z.boolean(),
});

router.patch(
  '/settings',
  asyncHandler(async (req, res) => {
    const admin = req.user!;
    const merged = { ...(await getSettings(true)), ...req.body };
    const input = parseWith(settingsSchema, merged);
    const settings = await updateSettings(input, admin.id);
    clearSettingsCache();
    await logAudit({ req, actor: admin, action: 'settings.updated', entityType: 'Setting', entityId: 'platform', details: input });
    res.json({ settings, message: 'Settings saved.' });
  })
);

// ---------------------------------------------------------------------------
// Audit log
// ---------------------------------------------------------------------------

router.get(
  '/audit',
  asyncHandler(async (req, res) => {
    const { page, limit, skip } = parsePagination(req.query as Record<string, any>, 20, 100);
    const [items, total] = await Promise.all([
      AuditLog.find().sort({ createdAt: -1 }).skip(skip).limit(limit).populate('actor', 'name role email').lean(),
      AuditLog.countDocuments(),
    ]);
    res.json({
      items: items.map((a: any) => ({
        id: String(a._id),
        action: a.action,
        entityType: a.entityType,
        entityId: a.entityId || '',
        details: a.details || null,
        ip: a.ip || '',
        actorName: a.actor?.name || 'System',
        actorRole: a.actor?.role || a.actorRole || 'system',
        createdAt: a.createdAt,
      })),
      total,
      page,
      pages: Math.max(1, Math.ceil(total / limit)),
      limit,
    });
  })
);

export { notifyAdmins };
export default router;
, 'i'),
      });
      if (!locality) {
        locality = await Locality.create({ name: row.name, district: row.district, state: row.state, pincodes: row.pincode ? [row.pincode] : [], isActive: true, isDemo: false, kind: 'locality' });
      } else {
        locality.isActive = true;
        if (row.pincode && !locality.pincodes.includes(row.pincode)) locality.pincodes.push(row.pincode);
        await locality.save();
      }
      row.approvedLocality = locality._id;
      row.status = 'approved';
    } else {
      row.status = 'rejected';
    }
    row.decisionNote = input.note;
    row.reviewedBy = new Types.ObjectId(admin.id);
    row.reviewedAt = new Date();
    await row.save();
    await logAudit({ req, actor: admin, action: 'locality_request.reviewed', entityType: 'LocalityRequest', entityId: String(row._id), details: { action: input.action, localityId: locality ? String(locality._id) : null, note: input.note } });
    res.json({ message: input.action === 'approve' ? 'Locality approved and added to the registration list.' : 'Locality request rejected.', request: { id: String(row._id), status: row.status, locality: locality ? serializeLocality(locality) : null } });
  })
);

// ---------------------------------------------------------------------------
// Admin-assisted residence checks
// ---------------------------------------------------------------------------

router.get(
  '/residence-verifications',
  asyncHandler(async (req, res) => {
    const { page, limit, skip } = parsePagination(req.query as Record<string, any>, 15, 100);
    const filter: Record<string, any> = {};
    if (req.query.status && ['pending', 'verified', 'rejected'].includes(String(req.query.status))) filter.status = req.query.status;
    const [items, total] = await Promise.all([
      ResidenceVerification.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate('user', 'name email address residenceStatus')
        .populate('reviewedBy', 'name')
        .lean(),
      ResidenceVerification.countDocuments(filter),
    ]);
    res.json({
      items: (items as any[]).map((r) => ({
        id: String(r._id),
        status: r.status,
        note: r.note || '',
        decisionNote: r.decisionNote || '',
        requestedAt: r.requestedAt || r.createdAt,
        reviewedAt: r.reviewedAt || null,
        reviewedByName: r.reviewedBy?.name || null,
        user: r.user
          ? {
              id: String(r.user._id),
              name: r.user.name,
              email: r.user.email,
              localityName: r.user.address?.area || '',
              residenceStatus: r.user.residenceStatus || 'unverified',
            }
          : null,
      })),
      total,
      page,
      pages: Math.max(1, Math.ceil(total / limit)),
      limit,
    });
  })
);

router.patch(
  '/residence-verifications/:id',
  asyncHandler(async (req, res) => {
    const admin = req.user!;
    if (!isValidObjectId(req.params.id)) throw new ApiError(404, 'Residence check not found.');
    const input = parseWith(
      z.object({
        action: z.enum(['approve', 'reject', 'revoke']),
        note: z.string().trim().min(3, 'Add a short note that explains your decision.').max(1000),
      }),
      req.body
    );
    const row = await reviewResidenceRequest(req.params.id, admin, input.action, input.note, req);
    res.json({ message: `Residence check ${input.action === 'approve' ? 'approved' : input.action === 'reject' ? 'rejected' : 'revoked'}.`, request: row });
  })
);

// ---------------------------------------------------------------------------
// Citizen feedback reviews (separate from suspicious closure flags)
// ---------------------------------------------------------------------------

router.get(
  '/feedback-reviews',
  asyncHandler(async (req, res) => {
    const { page, limit, skip } = parsePagination(req.query as Record<string, any>, 15, 100);
    const filter: Record<string, any> = {};
    if (req.query.status && ['pending', 'under_review', 'dismissed', 'reopened', 'confirmed'].includes(String(req.query.status))) filter.status = req.query.status;
    if (req.query.type) filter.type = String(req.query.type);
    const [items, total, pendingCount] = await Promise.all([
      FeedbackReview.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate('complaint', 'complaintId title status verificationRound verifiedCount negativeCount negativeCycles verificationUnderReview isDemo')
        .populate('citizen', 'name')
        .populate('reviewedBy', 'name')
        .lean(),
      FeedbackReview.countDocuments(filter),
      FeedbackReview.countDocuments({ status: { $in: ['pending', 'under_review'] } }),
    ]);
    res.json({
      items: (items as any[]).map((r) => ({
        id: String(r._id),
        type: r.type,
        status: r.status,
        round: r.round,
        comment: r.comment || '',
        reviewNote: r.reviewNote || '',
        reviewedByName: r.reviewedBy?.name || null,
        reviewedAt: r.reviewedAt || null,
        createdAt: r.createdAt,
        citizenName: r.citizen?.name || '',
        complaint: r.complaint
          ? {
              id: String(r.complaint._id),
              complaintId: r.complaint.complaintId,
              title: r.complaint.title,
              status: r.complaint.status,
              verificationRound: r.complaint.verificationRound,
              verifiedCount: r.complaint.verifiedCount || 0,
              negativeCount: r.complaint.negativeCount || 0,
              negativeCycles: r.complaint.negativeCycles || 0,
              verificationUnderReview: Boolean(r.complaint.verificationUnderReview),
            }
          : null,
      })),
      total,
      page,
      pages: Math.max(1, Math.ceil(total / limit)),
      limit,
      pendingCount,
    });
  })
);

router.patch(
  '/feedback-reviews/:id',
  asyncHandler(async (req, res) => {
    const admin = req.user!;
    if (!isValidObjectId(req.params.id)) throw new ApiError(404, 'Feedback review not found.');
    const input = parseWith(
      z.object({
        action: z.enum(['reopen', 'dismiss', 'confirm']),
        note: z.string().trim().min(3, 'Add a short note that explains your decision.').max(2000),
      }),
      req.body
    );
    const review = await FeedbackReview.findById(req.params.id);
    if (!review) throw new ApiError(404, 'Feedback review not found.', 'NOT_FOUND');
    if (!['pending', 'under_review'].includes(review.status)) {
      throw new ApiError(409, 'This feedback review was already decided.', 'ALREADY_DECIDED');
    }
    const complaint = await Complaint.findById(review.complaint);
    if (!complaint) throw new ApiError(404, 'Complaint not found.', 'NOT_FOUND');
    const actor = { id: admin.id, name: admin.name, role: 'admin' as const };
    const link = `/app/complaints/${complaint._id}`;
    const now = new Date();
    let newStatus = complaint.status;

    if (input.action === 'dismiss') {
      review.status = 'dismissed';
      if (complaint.verificationUnderReview) {
        complaint.verificationUnderReview = false;
        await complaint.save();
      }
    } else if (input.action === 'confirm') {
      // Confirmation records the review outcome only. Admins never set Citizen Verified directly.
      review.status = 'confirmed';
      await addHistory({
        complaint: complaint._id,
        from: complaint.status,
        to: complaint.status,
        action: 'admin_feedback_confirmed',
        actor,
        note: `Administrator confirmed the citizen feedback review: ${input.note}`,
      });
    } else {
      // Reopen must use the normal state machine so lifecycle permissions are never bypassed.
      if (!['awaiting_verification', 'escalated', 'marked_resolved'].includes(complaint.status)) {
        throw new ApiError(409, `A complaint in status "${complaint.status}" cannot be reopened from feedback review.`, 'INVALID_TRANSITION');
      }
      const round = complaint.verificationRound || 1;
      const openCycle = await VerificationCycle.findOne({ complaint: complaint._id, status: 'open' });
      if (openCycle) {
        const closedCycle = await VerificationCycle.findOneAndUpdate(
          { _id: openCycle._id, status: 'open' },
          { $set: { status: 'closed', endedAt: now, outcome: 'reopened', closeReason: 'admin_review_reopen', closedBy: admin.id } },
          { new: true }
        );
        void closedCycle;
      }
      complaint.reopenedAt = now;
      complaint.verificationRound = round + 1;
      complaint.verifiedCount = 0;
      complaint.negativeCount = 0;
      complaint.partialCount = 0;
      complaint.verificationUnderReview = false;
      complaint.rejectionCount = (complaint.rejectionCount || 0) + 1;
      complaint.reopenCount = (complaint.reopenCount || 0) + 1;
      complaint.negativeCycles = (complaint.negativeCycles || 0) + 1;
      await complaint.save();
      // Use the state machine for the status change.
      await applyTransition(complaint, {
        to: 'reopened',
        action: 'admin_review_reopened',
        actor,
        note: `Administrator reopened the complaint after citizen feedback review: ${input.note}`,
      });
      newStatus = complaint.status;
      review.status = 'reopened';
      await notifyDepartmentOfficers(complaint.department, {
        type: 'complaint_reopened',
        title: `Complaint reopened by admin: ${complaint.complaintId}`,
        message: `An administrator reopened "${complaint.title}" after a citizen feedback review. Note: ${input.note}`,
        complaint: complaint._id,
        link,
      });
    }

    review.reviewNote = input.note;
    review.reviewedBy = new Types.ObjectId(admin.id);
    review.reviewedAt = now;
    await review.save();

    await notify({
      userId: complaint.citizen,
      type: 'feedback_review_update',
      title: `Feedback review updated: ${complaint.complaintId}`,
      message: `An administrator reviewed citizen feedback on "${complaint.title}" (${input.action}). Note: ${input.note}`,
      complaint: complaint._id,
      link,
    });
    await logAudit({
      req,
      actor: admin,
      action: 'feedback_review.decided',
      entityType: 'FeedbackReview',
      entityId: String(review._id),
      details: { complaintId: complaint.complaintId, action: input.action, note: input.note, newStatus },
    });
    res.json({ message: 'Feedback review recorded.', review, complaintStatus: complaint.status });
  })
);

// Admin vote invalidation (keeps the vote record, recalculates counts).
router.post(
  '/verifications/:id/invalidate',
  asyncHandler(async (req, res) => {
    const admin = req.user!;
    if (!isValidObjectId(req.params.id)) throw new ApiError(404, 'Verification response not found.');
    const input = parseWith(
      z.object({ reason: z.string().trim().min(3, 'Add a reason for invalidating this response.').max(500) }),
      req.body
    );
    const result = await invalidateVote(req.params.id, admin, input.reason, req);
    res.json({ message: 'Verification response invalidated. The record was kept for audit.', counts: result.counts });
  })
);

// Runs expired verification cycle handling on demand (useful for operations and tests).
router.post(
  '/verification-cycles/expire',
  asyncHandler(async (req, res) => {
    const result = await expireVerificationCycles();
    await logAudit({ req, actor: req.user!, action: 'verification.expire_cycles', entityType: 'VerificationCycle', entityId: 'all', details: result });
    res.json({ message: 'Expired verification cycles processed.', ...result });
  })
);

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

router.get(
  '/settings',
  asyncHandler(async (_req, res) => {
    const settings = await getSettings(true);
    res.json({
      settings,
      defaults: DEFAULT_SETTINGS,
      system: {
        aiConfigured: geminiEnabled,
        aiProvider: geminiEnabled ? `Google Gemini (${env.geminiModel})` : 'Keyword fallback (GEMINI_API_KEY not set)',
        storage: storageMode(),
        database: isUsingMemoryDb() ? 'In-memory development database (demo fallback)' : 'MongoDB',
        nodeEnv: env.nodeEnv,
        maxUploadMb: env.maxUploadMb,
      },
    });
  })
);

const settingsSchema = z.object({
  verificationQuorum: z.coerce.number().int('Use a whole number.').min(1, 'Minimum 1.').max(10, 'Maximum 10.'),
  negativeDisputeThreshold: z.coerce.number().int('Use a whole number.').min(1, 'Minimum 1.').max(10, 'Maximum 10.'),
  negativeOutcomePolicy: z.enum(['reopen', 'admin_review']),
  verificationEligibility: z.enum(['registered', 'verified']),
  maxVerificationCycles: z.coerce.number().int().min(1).max(10),
  verificationWindowHours: z.coerce.number().int().min(0).max(720),
  minVoterAccountAgeHours: z.coerce.number().int().min(0).max(720),
  maxVotesPerDayPerCitizen: z.coerce.number().int().min(0).max(1000),
  voteBurstThreshold: z.coerce.number().int().min(0).max(1000),
  suspiciousFastResolveHours: z.coerce.number().min(0.25, 'Minimum 0.25 hours.').max(720, 'Maximum 720 hours.'),
  suspiciousRepeatThreshold: z.coerce.number().int().min(1).max(50),
  suspiciousReopenThreshold: z.coerce.number().int().min(1).max(20),
  publicExplorerEnabled: z.boolean(),
});

router.patch(
  '/settings',
  asyncHandler(async (req, res) => {
    const admin = req.user!;
    const merged = { ...(await getSettings(true)), ...req.body };
    const input = parseWith(settingsSchema, merged);
    const settings = await updateSettings(input, admin.id);
    clearSettingsCache();
    await logAudit({ req, actor: admin, action: 'settings.updated', entityType: 'Setting', entityId: 'platform', details: input });
    res.json({ settings, message: 'Settings saved.' });
  })
);

// ---------------------------------------------------------------------------
// Audit log
// ---------------------------------------------------------------------------

router.get(
  '/audit',
  asyncHandler(async (req, res) => {
    const { page, limit, skip } = parsePagination(req.query as Record<string, any>, 20, 100);
    const [items, total] = await Promise.all([
      AuditLog.find().sort({ createdAt: -1 }).skip(skip).limit(limit).populate('actor', 'name role email').lean(),
      AuditLog.countDocuments(),
    ]);
    res.json({
      items: items.map((a: any) => ({
        id: String(a._id),
        action: a.action,
        entityType: a.entityType,
        entityId: a.entityId || '',
        details: a.details || null,
        ip: a.ip || '',
        actorName: a.actor?.name || 'System',
        actorRole: a.actor?.role || a.actorRole || 'system',
        createdAt: a.createdAt,
      })),
      total,
      page,
      pages: Math.max(1, Math.ceil(total / limit)),
      limit,
    });
  })
);

export { notifyAdmins };
export default router;
