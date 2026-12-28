import { Router } from 'express';
import { Types } from 'mongoose';
import { z } from 'zod';
import { Complaint } from '../models/Complaint';
import { SuspiciousClosure } from '../models/SuspiciousClosure';
import { User } from '../models/User';
import { requireAuth, requireRole } from '../middleware/auth';
import { assertValidImages, upload } from '../middleware/upload';
import { ApiError, asyncHandler, escapeRegex, isValidObjectId, parsePagination } from '../utils/errors';
import { parseWith } from '../utils/validate';
import {
  ComplaintStatus,
  MAX_EVIDENCE_UPLOAD,
  OPEN_STATUSES,
  OVERDUE_STATUSES,
  STATUSES,
  STATUS_LABELS,
} from '../utils/constants';
import { addHistory, applyTransition, assertStatus, evaluateSuspiciousClosure, idOf, serializePublicComplaint } from '../services/complaints';
import { logAudit } from '../services/audit';
import { notify, notifyDepartmentOfficers } from '../services/notifications';
import { notifyEligibleVerifiers, startVerificationCycle } from '../services/verification';
import { VerificationCycle } from '../models/VerificationCycle';
import { getSettings } from '../services/settings';
import { saveImages } from '../services/storage';
import { POPULATE_COMPLAINT, reloadComplaintDetail } from '../services/loader';

const router = Router();
router.use(requireAuth, requireRole('officer'));

function requireDepartment(department: string | null | undefined): string {
  if (!department) {
    throw new ApiError(403, 'Your officer account is not assigned to a department. Contact an administrator.', 'NO_DEPARTMENT');
  }
  return department;
}

async function loadOfficerComplaint(id: string, userId: string, department: string) {
  if (!isValidObjectId(id)) throw new ApiError(404, 'Complaint not found.');
  const complaint = await Complaint.findById(id);
  if (!complaint) throw new ApiError(404, 'Complaint not found.', 'NOT_FOUND');
  if (idOf(complaint.department) !== department) {
    throw new ApiError(403, 'You can only access complaints in your department.', 'FORBIDDEN');
  }
  const assignedId = idOf(complaint.assignedOfficer);
  if (assignedId && assignedId !== userId) {
    throw new ApiError(403, 'This complaint is assigned to another officer.', 'FORBIDDEN');
  }
  return complaint;
}

async function monthKeys(count: number): Promise<string[]> {
  const keys: string[] = [];
  const now = new Date();
  for (let i = count - 1; i >= 0; i -= 1) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    keys.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`);
  }
  return keys;
}

function monthKey(date: Date): string {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
}

router.get(
  '/dashboard',
  asyncHandler(async (req, res) => {
    const user = req.user!;
    const department = requireDepartment(user.department);
    const deptId = new Types.ObjectId(department);
    const mineId = new Types.ObjectId(user.id);
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const base = { department: deptId };

    const [
      mineOpen,
      awaitingAcceptance,
      inProgress,
      awaitingVerification,
      reopenedCount,
      overdue,
      resolvedThisMonth,
      citizenVerified,
      escalatedCount,
      rejectedCount,
      recentQueue,
      overdueList,
      resolvedAgg,
      submittedByMonth,
      resolvedByMonth,
      verifiedByMonth,
      quorum,
      deptDoc,
    ] = await Promise.all([
      Complaint.countDocuments({ ...base, assignedOfficer: mineId, status: { $in: [...OPEN_STATUSES, 'awaiting_verification'] } }),
      Complaint.countDocuments({ ...base, status: { $in: ['submitted', 'under_review'] } }),
      Complaint.countDocuments({ ...base, status: 'in_progress' }),
      Complaint.countDocuments({ ...base, status: 'awaiting_verification' }),
      Complaint.countDocuments({ ...base, status: 'reopened' }),
      Complaint.countDocuments({ ...base, status: { $in: OVERDUE_STATUSES }, slaDueAt: { $lt: now } }),
      Complaint.countDocuments({ ...base, resolvedAt: { $gte: monthStart } }),
      Complaint.countDocuments({ ...base, status: 'citizen_verified' }),
      Complaint.countDocuments({ ...base, status: 'escalated' }),
      Complaint.countDocuments({ ...base, rejectionCount: { $gt: 0 } }),
      Complaint.find({ ...base, status: { $in: ['submitted', 'under_review', 'assigned', 'in_progress', 'reopened', 'escalated'] } })
        .sort({ slaDueAt: 1 })
        .limit(6)
        .populate(POPULATE_COMPLAINT)
        .lean(),
      Complaint.find({ ...base, status: { $in: OVERDUE_STATUSES }, slaDueAt: { $lt: now } })
        .sort({ slaDueAt: 1 })
        .limit(5)
        .populate(POPULATE_COMPLAINT)
        .lean(),
      Complaint.aggregate([
        { $match: { ...base, resolvedAt: { $ne: null } } },
        { $group: { _id: null, avgHours: { $avg: { $divide: [{ $subtract: ['$resolvedAt', '$createdAt'] }, 3600000] } } } },
      ]),
      Complaint.aggregate([
        { $match: { ...base, createdAt: { $gte: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 5, 1)) } } },
        { $group: { _id: { $dateToString: { format: '%Y-%m', date: '$createdAt' } }, count: { $sum: 1 } } },
      ]),
      Complaint.aggregate([
        { $match: { ...base, resolvedAt: { $gte: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 5, 1)) } } },
        { $group: { _id: { $dateToString: { format: '%Y-%m', date: '$resolvedAt' } }, count: { $sum: 1 } } },
      ]),
      Complaint.aggregate([
        { $match: { ...base, verifiedAt: { $ne: null, $gte: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 5, 1)) } } },
        { $group: { _id: { $dateToString: { format: '%Y-%m', date: '$verifiedAt' } }, count: { $sum: 1 } } },
      ]),
      getSettings().then((s) => s.verificationQuorum),
      Complaint.db.model('Department').findById(department).select('name code slaHours').lean(),
    ]);

    const keys = await monthKeys(6);
    const toMap = (rows: any[]) => new Map<string, number>(rows.map((r) => [r._id, r.count]));
    const sMap = toMap(submittedByMonth);
    const rMap = toMap(resolvedByMonth);
    const vMap = toMap(verifiedByMonth);
    const monthly = keys.map((k) => ({
      month: k,
      submitted: sMap.get(k) || 0,
      resolved: rMap.get(k) || 0,
      verified: vMap.get(k) || 0,
    }));

    res.json({
      department: deptDoc ? { id: String((deptDoc as any)._id), name: (deptDoc as any).name, code: (deptDoc as any).code } : null,
      counts: {
        mineOpen,
        awaitingAcceptance,
        inProgress,
        awaitingVerification,
        reopened: reopenedCount,
        overdue,
        resolvedThisMonth,
        citizenVerified,
        escalated: escalatedCount,
        rejected: rejectedCount,
      },
      avgResolutionHours: resolvedAgg[0]?.avgHours ? Number(resolvedAgg[0].avgHours.toFixed(1)) : null,
      queue: recentQueue.map((c: any) => serializePublicComplaint(c, { quorum, includeActorNames: true })),
      overdueList: overdueList.map((c: any) => serializePublicComplaint(c, { quorum, includeActorNames: true })),
      monthly,
    });
  })
);

router.get(
  '/complaints',
  asyncHandler(async (req, res) => {
    const user = req.user!;
    const department = requireDepartment(user.department);
    const { page, limit, skip } = parsePagination(req.query as Record<string, any>, 10, 50);
    const now = new Date();
    const filter: Record<string, any> = { department };

    if (req.query.status && typeof req.query.status === 'string') {
      const list = req.query.status.split(',').map((s) => s.trim()).filter((s): s is ComplaintStatus => STATUSES.includes(s as ComplaintStatus));
      if (list.length === 0) throw new ApiError(400, 'Invalid status filter.');
      filter.status = list.length === 1 ? list[0] : { $in: list };
    }
    if (req.query.priority && ['high', 'medium', 'low'].includes(String(req.query.priority))) {
      filter.priority = req.query.priority;
    }
    if (req.query.category && isValidObjectId(req.query.category)) filter.category = req.query.category;
    if (req.query.mine === 'true') filter.assignedOfficer = user.id;
    if (req.query.from || req.query.to) {
      filter.createdAt = {};
      if (req.query.from) {
        const from = new Date(String(req.query.from));
        if (!Number.isNaN(from.getTime())) filter.createdAt.$gte = from;
      }
      if (req.query.to) {
        const to = new Date(String(req.query.to));
        if (!Number.isNaN(to.getTime())) {
          to.setHours(23, 59, 59, 999);
          filter.createdAt.$lte = to;
        }
      }
      if (Object.keys(filter.createdAt).length === 0) delete filter.createdAt;
    }
    if (req.query.overdue === 'true') {
      filter.status = { $in: OVERDUE_STATUSES };
      filter.slaDueAt = { $lt: now };
    }
    if (req.query.q && typeof req.query.q === 'string' && req.query.q.trim()) {
      const rx = new RegExp(escapeRegex(req.query.q.trim()), 'i');
      filter.$or = [{ title: rx }, { description: rx }, { complaintId: rx }, { 'location.area': rx }, { 'location.pincode': rx }];
    }

    const [items, total, quorum] = await Promise.all([
      Complaint.find(filter).sort({ slaDueAt: 1, createdAt: -1 }).skip(skip).limit(limit).populate(POPULATE_COMPLAINT).lean(),
      Complaint.countDocuments(filter),
      getSettings().then((s) => s.verificationQuorum),
    ]);
    res.json({
      items: items.map((c: any) => serializePublicComplaint(c, { quorum, includeActorNames: true })),
      total,
      page,
      pages: Math.max(1, Math.ceil(total / limit)),
      limit,
    });
  })
);

router.get(
  '/performance',
  asyncHandler(async (req, res) => {
    const user = req.user!;
    const department = requireDepartment(user.department);
    const deptId = new Types.ObjectId(department);
    const now = new Date();
    const base = { department: deptId };

    const [deptDoc, statusAgg, priorityAgg, overdue, resolvedAgg, monthlySubmitted, monthlyResolved, monthlyVerified, officers, officerStats, flagCount, deptIds, verifiedVotes, rejectedVotes] =
      await Promise.all([
        Complaint.db.model('Department').findById(department).select('name code slaHours description').lean(),
        Complaint.aggregate([{ $match: base }, { $group: { _id: '$status', count: { $sum: 1 } } }]),
        Complaint.aggregate([{ $match: base }, { $group: { _id: '$priority', count: { $sum: 1 } } }]),
        Complaint.countDocuments({ ...base, status: { $in: OVERDUE_STATUSES }, slaDueAt: { $lt: now } }),
        Complaint.aggregate([
          { $match: { ...base, resolvedAt: { $ne: null } } },
          { $group: { _id: null, avgHours: { $avg: { $divide: [{ $subtract: ['$resolvedAt', '$createdAt'] }, 3600000] } } } },
        ]),
        Complaint.aggregate([
          { $match: { ...base, createdAt: { $gte: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 11, 1)) } } },
          { $group: { _id: { $dateToString: { format: '%Y-%m', date: '$createdAt' } }, count: { $sum: 1 } } },
        ]),
        Complaint.aggregate([
          { $match: { ...base, resolvedAt: { $gte: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 11, 1)) } } },
          { $group: { _id: { $dateToString: { format: '%Y-%m', date: '$resolvedAt' } }, count: { $sum: 1 } } },
        ]),
        Complaint.aggregate([
          { $match: { ...base, verifiedAt: { $ne: null, $gte: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 11, 1)) } } },
          { $group: { _id: { $dateToString: { format: '%Y-%m', date: '$verifiedAt' } }, count: { $sum: 1 } } },
        ]),
        User.find({ role: 'officer', department: deptId }).select('name designation email isActive').sort({ name: 1 }).lean(),
        Complaint.aggregate([
          { $match: { ...base, assignedOfficer: { $ne: null } } },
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
                $sum: {
                  $cond: [{ $and: [{ $in: ['$status', OVERDUE_STATUSES] }, { $lt: ['$slaDueAt', now] }] }, 1, 0],
                },
              },
              avgHours: {
                $avg: {
                  $cond: [{ $ne: ['$resolvedAt', null] }, { $divide: [{ $subtract: ['$resolvedAt', '$createdAt'] }, 3600000] }, null],
                },
              },
            },
          },
        ]),
        SuspiciousClosure.countDocuments({ complaint: { $in: await Complaint.find(base).distinct('_id') } }),
        Complaint.find(base).distinct('_id'),
        Complaint.aggregate([
          { $match: base },
          { $lookup: { from: 'verifications', localField: '_id', foreignField: 'complaint', as: 'v' } },
          { $unwind: '$v' },
          { $group: { _id: '$v.decision', count: { $sum: 1 } } },
        ]),
        Complaint.aggregate([
          { $match: base },
          { $lookup: { from: 'verifications', localField: '_id', foreignField: 'complaint', as: 'v' } },
          { $unwind: '$v' },
          { $match: { 'v.decision': 'rejected' } },
          { $count: 'count' },
        ]),
      ]);

    const keys = await monthKeys(12);
    const toMap = (rows: any[]) => new Map<string, number>(rows.map((r) => [r._id, r.count]));
    const s = toMap(monthlySubmitted);
    const r = toMap(monthlyResolved);
    const v = toMap(monthlyVerified);
    const monthly = keys.map((k) => ({ month: k, submitted: s.get(k) || 0, resolved: r.get(k) || 0, verified: v.get(k) || 0 }));

    const statusCounts: Record<string, number> = {};
    for (const st of STATUSES) statusCounts[st] = 0;
    for (const row of statusAgg) statusCounts[row._id] = row.count;
    const priorityCounts: Record<string, number> = { high: 0, medium: 0, low: 0 };
    for (const row of priorityAgg) priorityCounts[row._id] = row.count;

    const statMap = new Map<string, any>(officerStats.map((o: any) => [String(o._id), o]));
    const allFlags = await SuspiciousClosure.aggregate([
      { $match: { complaint: { $in: deptIds } } },
      { $group: { _id: '$officer', flags: { $sum: 1 } } },
    ]);
    const flagMap = new Map<string, number>(allFlags.map((f: any) => [String(f._id), f.flags]));

    const totalCount = await Complaint.countDocuments(base);

    res.json({
      department: deptDoc
        ? { id: String((deptDoc as any)._id), name: (deptDoc as any).name, code: (deptDoc as any).code, slaHours: (deptDoc as any).slaHours }
        : null,
      totals: { all: totalCount, overdue, suspiciousFlags: flagCount },
      statusCounts,
      priorityCounts,
      avgResolutionHours: resolvedAgg[0]?.avgHours ? Number(resolvedAgg[0].avgHours.toFixed(1)) : null,
      monthly,
      verification: {
        verifiedVotes: verifiedVotes.find((x: any) => x._id === 'verified')?.count || 0,
        rejectedVotes: verifiedVotes.find((x: any) => x._id === 'rejected')?.count || 0,
        rejectionEvents: rejectedVotes[0]?.count || 0,
      },
      officers: officers.map((o: any) => {
        const st = statMap.get(String(o._id)) || {};
        return {
          id: String(o._id),
          name: o.name,
          designation: o.designation || 'Department Officer',
          email: o.email,
          isActive: o.isActive,
          total: st.total || 0,
          open: st.open || 0,
          resolved: st.resolved || 0,
          verified: st.verified || 0,
          rejected: st.rejected || 0,
          reopened: st.reopened || 0,
          overdue: st.overdue || 0,
          flags: flagMap.get(String(o._id)) || 0,
          avgResolutionHours: typeof st.avgHours === 'number' ? Number(st.avgHours.toFixed(1)) : null,
        };
      }),
    });
  })
);

router.get(
  '/staff',
  asyncHandler(async (req, res) => {
    const user = req.user!;
    const department = requireDepartment(user.department);
    const staff = await User.find({ role: 'frontline', isActive: true, department })
      .select('name designation email')
      .sort({ name: 1 })
      .lean();
    res.json({
      staff: staff.map((s: any) => ({
        id: String(s._id),
        name: s.name,
        designation: s.designation || 'Frontline staff',
        email: s.email,
      })),
    });
  })
);

router.post(
  '/complaints/:id/assign-staff',
  asyncHandler(async (req, res) => {
    const user = req.user!;
    const department = requireDepartment(user.department);
    const input = parseWith(
      z.object({ staffId: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid staff member.').nullable() }),
      req.body
    );
    const complaint = await loadOfficerComplaint(req.params.id, user.id, department);
    assertStatus(complaint, ['assigned', 'in_progress', 'reopened'], 'Frontline staff can only be assigned after the complaint is accepted and before it is marked resolved.');
    if (input.staffId) {
      const staff = await User.findOne({ _id: input.staffId, role: 'frontline', isActive: true, department }).lean();
      if (!staff) throw new ApiError(400, 'Select an active frontline staff member from your department.', 'INVALID_STAFF');
    }
    complaint.assignedStaff = input.staffId ? new Types.ObjectId(input.staffId) : null;
    await complaint.save();
    await addHistory({
      complaint: complaint._id,
      from: complaint.status,
      to: complaint.status,
      action: input.staffId ? 'staff_assigned' : 'staff_unassigned',
      actor: { id: user.id, name: user.name, role: 'officer' },
      note: input.staffId ? 'Officer assigned the complaint to frontline staff.' : 'Officer removed the frontline staff assignment.',
    });
    if (input.staffId) {
      await notify({
        userId: input.staffId,
        type: 'new_assignment',
        title: `New field assignment: ${complaint.complaintId}`,
        message: `You were assigned "${complaint.title}". Open it to view the location and post field updates.`,
        complaint: complaint._id,
        link: `/app/complaints/${complaint._id}`,
      });
    }
    await logAudit({ req, actor: user, action: 'complaint.staff_assigned', entityType: 'Complaint', entityId: String(complaint._id), details: { complaintId: complaint.complaintId, staffId: input.staffId } });
    res.json({ message: input.staffId ? 'Frontline staff assigned.' : 'Frontline staff assignment removed.', complaint: await reloadComplaintDetail(String(complaint._id), user) });
  })
);

const noteSchema = z.object({
  note: z.string().trim().max(2000).optional().default(''),
});

const progressSchema = z.object({
  note: z.string().trim().max(1500).optional().default(''),
});

const resolveSchema = z.object({
  note: z.string().trim().max(2000).optional().default(''),
  kind: z.enum(['before', 'progress', 'after']).optional().default('after'),
});

router.post(
  '/complaints/:id/accept',
  asyncHandler(async (req, res) => {
    const user = req.user!;
    const department = requireDepartment(user.department);
    const complaint = await loadOfficerComplaint(req.params.id, user.id, department);
    assertStatus(complaint, ['submitted', 'under_review'], 'This complaint cannot be accepted now.');
    if (!complaint.assignedOfficer) {
      complaint.assignedOfficer = new Types.ObjectId(user.id);
    }
    await applyTransition(complaint, {
      to: 'assigned',
      action: 'accepted_by_officer',
      actor: { id: user.id, name: user.name, role: 'officer' },
      note: 'Officer accepted the complaint and confirmed the work assignment.',
    });
    await notify({
      userId: complaint.citizen,
      type: 'complaint_accepted',
      title: `Complaint accepted: ${complaint.complaintId}`,
      message: `Your complaint "${complaint.title}" was accepted by the department. Work will start soon.`,
      complaint: complaint._id,
      link: `/app/complaints/${complaint._id}`,
    });
    await logAudit({ req, actor: user, action: 'complaint.accepted', entityType: 'Complaint', entityId: String(complaint._id), details: { complaintId: complaint.complaintId } });
    res.json({ message: 'Complaint accepted. The status is now Assigned.', complaint: await reloadComplaintDetail(String(complaint._id), user) });
  })
);

router.post(
  '/complaints/:id/progress',
  upload.array('images', MAX_EVIDENCE_UPLOAD),
  asyncHandler(async (req, res) => {
    const user = req.user!;
    const department = requireDepartment(user.department);
    const input = parseWith(progressSchema, req.body);
    const files = assertValidImages(req.files as Express.Multer.File[] | undefined);
    const complaint = await loadOfficerComplaint(req.params.id, user.id, department);
    assertStatus(complaint, ['assigned', 'in_progress'], 'Progress can only be updated after the complaint is accepted and before it is marked resolved.');
    const note = input.note.trim();
    if (!note && files.length === 0) {
      throw new ApiError(400, 'Add a work note or at least one photo to post a progress update.', 'VALIDATION_ERROR');
    }
    const images = await saveImages(files, 'complaints');
    for (const img of images) {
      complaint.images.push({
        url: img.url,
        publicId: img.publicId,
        kind: 'progress',
        storage: img.storage,
        uploadedBy: new Types.ObjectId(user.id),
        uploadedAt: new Date(),
        note: note || undefined,
      } as any);
    }
    const photoText = images.length ? ` (${images.length} progress photo${images.length > 1 ? 's' : ''} added)` : '';

    if (complaint.status === 'assigned') {
      await applyTransition(complaint, {
        to: 'in_progress',
        action: 'work_started',
        actor: { id: user.id, name: user.name, role: 'officer' },
        note: `${note || 'Work started.'}${photoText}`,
      });
      await notify({
        userId: complaint.citizen,
        type: 'progress_update',
        title: `Work started: ${complaint.complaintId}`,
        message: `The department started work on "${complaint.title}".${note ? ` Note: ${note}` : ''}`,
        complaint: complaint._id,
        link: `/app/complaints/${complaint._id}`,
      });
    } else {
      complaint.updatedAt = new Date();
      await complaint.save();
      await addHistory({
        complaint: complaint._id,
        from: 'in_progress',
        to: 'in_progress',
        action: 'progress_update',
        actor: { id: user.id, name: user.name, role: 'officer' },
        note: `${note || 'Progress update.'}${photoText}`,
      });
      await notify({
        userId: complaint.citizen,
        type: 'progress_update',
        title: `Progress update: ${complaint.complaintId}`,
        message: `New update on "${complaint.title}".${note ? ` Note: ${note}` : ''}`,
        complaint: complaint._id,
        link: `/app/complaints/${complaint._id}`,
      });
    }
    await logAudit({ req, actor: user, action: 'complaint.progress', entityType: 'Complaint', entityId: String(complaint._id), details: { complaintId: complaint.complaintId, photos: images.length } });
    res.json({ message: 'Progress update saved.', complaint: await reloadComplaintDetail(String(complaint._id), user) });
  })
);

router.post(
  '/complaints/:id/evidence',
  upload.array('images', MAX_EVIDENCE_UPLOAD),
  asyncHandler(async (req, res) => {
    const user = req.user!;
    const department = requireDepartment(user.department);
    const kindParsed = parseWith(z.object({ kind: z.enum(['before', 'progress', 'after']).optional().default('after'), note: z.string().trim().max(300).optional().default('') }), req.body);
    const files = assertValidImages(req.files as Express.Multer.File[] | undefined);
    if (files.length === 0) throw new ApiError(400, 'Select at least one image to upload.', 'NO_FILES');
    const complaint = await loadOfficerComplaint(req.params.id, user.id, department);
    assertStatus(complaint, ['assigned', 'in_progress', 'marked_resolved', 'reopened'], 'Evidence can only be added while work is active or waiting for submission.');
    const images = await saveImages(files, 'complaints');
    for (const img of images) {
      complaint.images.push({
        url: img.url,
        publicId: img.publicId,
        kind: kindParsed.kind,
        storage: img.storage,
        uploadedBy: new Types.ObjectId(user.id),
        uploadedAt: new Date(),
        note: kindParsed.note || undefined,
      } as any);
    }
    await complaint.save();
    await addHistory({
      complaint: complaint._id,
      from: complaint.status,
      to: complaint.status,
      action: 'evidence_added',
      actor: { id: user.id, name: user.name, role: 'officer' },
      note: `Added ${images.length} ${kindParsed.kind} photo${images.length > 1 ? 's' : ''} as evidence.${kindParsed.note ? ` ${kindParsed.note}` : ''}`,
    });
    await logAudit({ req, actor: user, action: 'complaint.evidence_added', entityType: 'Complaint', entityId: String(complaint._id), details: { complaintId: complaint.complaintId, kind: kindParsed.kind, count: images.length } });
    res.json({ message: 'Evidence uploaded.', complaint: await reloadComplaintDetail(String(complaint._id), user) });
  })
);

router.post(
  '/complaints/:id/resolve',
  upload.array('images', MAX_EVIDENCE_UPLOAD),
  asyncHandler(async (req, res) => {
    const user = req.user!;
    const department = requireDepartment(user.department);
    const input = parseWith(resolveSchema, req.body);
    const files = assertValidImages(req.files as Express.Multer.File[] | undefined);
    const complaint = await loadOfficerComplaint(req.params.id, user.id, department);
    assertStatus(complaint, 'in_progress', 'Only a complaint that is In Progress can be marked as work completed.');
    const note = input.note.trim();
    const images = await saveImages(files, 'complaints');
    for (const img of images) {
      complaint.images.push({
        url: img.url,
        publicId: img.publicId,
        kind: input.kind,
        storage: img.storage,
        uploadedBy: new Types.ObjectId(user.id),
        uploadedAt: new Date(),
        note: note || undefined,
      } as any);
    }
    if (note) complaint.resolutionNote = note;
    const photoText = images.length ? ` (${images.length} ${input.kind} photo${images.length > 1 ? 's' : ''} attached)` : '';
    await applyTransition(complaint, {
      to: 'marked_resolved',
      action: 'work_marked_complete',
      actor: { id: user.id, name: user.name, role: 'officer' },
      note: `${note || 'Work marked as completed.'}${photoText}`,
    });
    // The officer has reviewed and handled the frontline completion update.
    if (complaint.frontlineCompletionAt) {
      await addHistory({
        complaint: complaint._id,
        from: 'marked_resolved',
        to: 'marked_resolved',
        action: 'frontline_update_reviewed',
        actor: { id: user.id, name: user.name, role: 'officer' },
        note: 'Officer reviewed the frontline staff completion update and marked the work as completed.',
      });
    }
    await logAudit({ req, actor: user, action: 'complaint.marked_resolved', entityType: 'Complaint', entityId: String(complaint._id), details: { complaintId: complaint.complaintId, photos: images.length, hasNote: Boolean(note) } });
    res.json({ message: 'Work marked as completed. Next step: submit it for citizen verification.', complaint: await reloadComplaintDetail(String(complaint._id), user) });
  })
);

router.post(
  '/complaints/:id/submit-verification',
  asyncHandler(async (req, res) => {
    const user = req.user!;
    const department = requireDepartment(user.department);
    const input = parseWith(noteSchema, req.body);
    const complaint = await loadOfficerComplaint(req.params.id, user.id, department);
    assertStatus(complaint, 'marked_resolved', 'Only completed work can be submitted for citizen verification.');
    const openCycle = await VerificationCycle.exists({ complaint: complaint._id, status: 'open' });
    if (openCycle) {
      throw new ApiError(409, 'A verification cycle is already open for this complaint.', 'CYCLE_ALREADY_OPEN');
    }
    const note = input.note.trim();
    await applyTransition(complaint, {
      to: 'awaiting_verification',
      action: 'submitted_for_verification',
      actor: { id: user.id, name: user.name, role: 'officer' },
      note: note || 'Work submitted for citizen verification.',
    });
    // Verification cycle starts exactly when the repair is submitted for verification.
    const cycle = await startVerificationCycle(complaint);
    // Accountability check: flags go to administrators for human review. A flag is not proof of misconduct.
    const flag = await evaluateSuspiciousClosure(complaint);
    // Notify only eligible verifiers (quorum 1: complainant only).
    await notifyEligibleVerifiers(complaint, cycle.round);
    await logAudit({ req, actor: user, action: 'complaint.submitted_for_verification', entityType: 'Complaint', entityId: String(complaint._id), details: { complaintId: complaint.complaintId, round: cycle.round, reviewFlagCreated: Boolean(flag), riskLevel: flag?.riskLevel } });
    res.json({
      message: flag
        ? 'Submitted for citizen verification. The closure was flagged for administrator review because some evidence or timing checks were not met.'
        : 'Submitted for citizen verification. Eligible citizens in the locality were notified.',
      complaint: await reloadComplaintDetail(String(complaint._id), user),
    });
  })
);

router.post(
  '/complaints/:id/resume',
  asyncHandler(async (req, res) => {
    const user = req.user!;
    const department = requireDepartment(user.department);
    const input = parseWith(noteSchema, req.body);
    const complaint = await loadOfficerComplaint(req.params.id, user.id, department);
    assertStatus(complaint, 'reopened', 'Only a reopened complaint can be resumed.');
    await applyTransition(complaint, {
      to: 'in_progress',
      action: 'work_resumed',
      actor: { id: user.id, name: user.name, role: 'officer' },
      note: input.note.trim() || 'Officer resumed work after the complaint was reopened.',
    });
    await notify({
      userId: complaint.citizen,
      type: 'status_update',
      title: `Work resumed: ${complaint.complaintId}`,
      message: `The department resumed work on "${complaint.title}" after the complaint was reopened.`,
      complaint: complaint._id,
      link: `/app/complaints/${complaint._id}`,
    });
    await logAudit({ req, actor: user, action: 'complaint.resumed', entityType: 'Complaint', entityId: String(complaint._id), details: { complaintId: complaint.complaintId } });
    res.json({ message: 'Work resumed. The status is now In Progress.', complaint: await reloadComplaintDetail(String(complaint._id), user) });
  })
);

export { notifyDepartmentOfficers, STATUS_LABELS };
export default router;
