import { Router } from 'express';
import { Types } from 'mongoose';
import { z } from 'zod';
import { Complaint } from '../models/Complaint';
import { User } from '../models/User';
import { requireAuth, requireRole } from '../middleware/auth';
import { assertValidImages, upload } from '../middleware/upload';
import { ApiError, asyncHandler, escapeRegex, isValidObjectId, parsePagination } from '../utils/errors';
import { parseWith } from '../utils/validate';
import { MAX_EVIDENCE_UPLOAD, OPEN_STATUSES, STATUSES, STATUS_LABELS, ComplaintStatus } from '../utils/constants';
import { addHistory, applyTransition, assertStatus, idOf, serializePublicComplaint } from '../services/complaints';
import { logAudit } from '../services/audit';
import { notify, notifyDepartmentOfficers } from '../services/notifications';
import { getSettings } from '../services/settings';
import { saveImages } from '../services/storage';
import { POPULATE_COMPLAINT, reloadComplaintDetail } from '../services/loader';

/**
 * Frontline staff workspace.
 *
 * Frontline staff can only view and update complaints assigned to them.
 * They cannot assign complaints, mark final closure, submit for citizen
 * verification, modify verification responses, or access admin settings.
 */
const router = Router();
router.use(requireAuth, requireRole('frontline'));

async function loadAssignedComplaint(id: string, userId: string) {
  if (!isValidObjectId(id)) throw new ApiError(404, 'Complaint not found.');
  const complaint = await Complaint.findById(id);
  if (!complaint) throw new ApiError(404, 'Complaint not found.', 'NOT_FOUND');
  if (idOf(complaint.assignedStaff) !== userId) {
    throw new ApiError(403, 'This complaint is not assigned to you.', 'FORBIDDEN');
  }
  return complaint;
}

router.get(
  '/dashboard',
  asyncHandler(async (req, res) => {
    const user = req.user!;
    const mineId = new Types.ObjectId(user.id);
    const now = new Date();
    const base = { assignedStaff: mineId };
    const [assigned, inProgress, awaitingOfficer, completed, overdue, recent, quorum] = await Promise.all([
      Complaint.countDocuments({ ...base, status: { $in: ['assigned', 'in_progress', 'reopened', 'escalated'] } }),
      Complaint.countDocuments({ ...base, status: 'in_progress' }),
      Complaint.countDocuments({ ...base, status: 'in_progress', frontlineCompletionAt: { $ne: null } }),
      Complaint.countDocuments({ ...base, status: { $in: ['marked_resolved', 'awaiting_verification', 'citizen_verified'] } }),
      Complaint.countDocuments({ ...base, status: { $in: [...OPEN_STATUSES] }, slaDueAt: { $lt: now } }),
      Complaint.find(base).sort({ updatedAt: -1 }).limit(8).populate(POPULATE_COMPLAINT).lean(),
      getSettings().then((s) => s.verificationQuorum),
    ]);
    const deptDoc = user.department
      ? await Complaint.db.model('Department').findById(user.department).select('name code').lean()
      : null;
    res.json({
      department: deptDoc ? { id: String((deptDoc as any)._id), name: (deptDoc as any).name, code: (deptDoc as any).code } : null,
      counts: { assigned, inProgress, awaitingOfficer, completed, overdue },
      items: recent.map((c: any) => serializePublicComplaint(c, { quorum, includeActorNames: true })),
    });
  })
);

router.get(
  '/complaints',
  asyncHandler(async (req, res) => {
    const user = req.user!;
    const { page, limit, skip } = parsePagination(req.query as Record<string, any>, 10, 50);
    const filter: Record<string, any> = { assignedStaff: user.id };
    if (req.query.status && typeof req.query.status === 'string') {
      const list = req.query.status
        .split(',')
        .map((s) => s.trim())
        .filter((s): s is ComplaintStatus => STATUSES.includes(s as ComplaintStatus));
      if (list.length === 0) throw new ApiError(400, 'Invalid status filter.');
      filter.status = list.length === 1 ? list[0] : { $in: list };
    }
    if (req.query.q && typeof req.query.q === 'string' && req.query.q.trim()) {
      const rx = new RegExp(escapeRegex(req.query.q.trim()), 'i');
      filter.$or = [{ title: rx }, { description: rx }, { complaintId: rx }, { 'location.area': rx }];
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
  '/complaints/:id',
  asyncHandler(async (req, res) => {
    const user = req.user!;
    const complaint = await loadAssignedComplaint(req.params.id, user.id);
    const populated = await Complaint.findById(complaint._id).populate(POPULATE_COMPLAINT);
    if (!populated) throw new ApiError(404, 'Complaint not found.', 'NOT_FOUND');
    res.json({ complaint: await reloadComplaintDetail(String(populated._id), user) });
  })
);

const progressSchema = z.object({
  note: z.string().trim().max(1500).optional().default(''),
});

router.post(
  '/complaints/:id/progress',
  upload.array('images', MAX_EVIDENCE_UPLOAD),
  asyncHandler(async (req, res) => {
    const user = req.user!;
    const input = parseWith(progressSchema, req.body);
    const files = assertValidImages(req.files as Express.Multer.File[] | undefined);
    const complaint = await loadAssignedComplaint(req.params.id, user.id);
    assertStatus(complaint, ['assigned', 'in_progress', 'reopened'], 'Field progress can only be updated while work is assigned or in progress.');
    const note = input.note.trim();
    if (!note && files.length === 0) {
      throw new ApiError(400, 'Add a field note or at least one photo to post a progress update.', 'VALIDATION_ERROR');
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
    const actor = { id: user.id, name: user.name, role: 'frontline' as const };
    if (complaint.status === 'assigned' || complaint.status === 'reopened') {
      await applyTransition(complaint, {
        to: 'in_progress',
        action: complaint.status === 'reopened' ? 'field_work_resumed' : 'field_work_started',
        actor,
        note: `${note || 'Field work started.'}${photoText}`,
      });
    } else {
      complaint.updatedAt = new Date();
      await complaint.save();
      await addHistory({
        complaint: complaint._id,
        from: complaint.status,
        to: complaint.status,
        action: 'field_progress_update',
        actor,
        note: `${note || 'Field progress update.'}${photoText}`,
      });
    }
    await notify({
      userId: complaint.citizen,
      type: 'progress_update',
      title: `Field progress: ${complaint.complaintId}`,
      message: `New field update on "${complaint.title}".${note ? ` Note: ${note}` : ''}`,
      complaint: complaint._id,
      link: `/app/complaints/${complaint._id}`,
    });
    if (complaint.assignedOfficer) {
      await notify({
        userId: complaint.assignedOfficer,
        type: 'progress_update',
        title: `Field staff update: ${complaint.complaintId}`,
        message: `${user.name} posted a field update on "${complaint.title}".${note ? ` Note: ${note}` : ''}`,
        complaint: complaint._id,
        link: `/app/complaints/${complaint._id}`,
      });
    }
    await logAudit({ req, actor: user, action: 'complaint.field_progress', entityType: 'Complaint', entityId: String(complaint._id), details: { complaintId: complaint.complaintId, photos: images.length } });
    res.json({ message: 'Field progress update saved.', complaint: await reloadComplaintDetail(String(complaint._id), user) });
  })
);

router.post(
  '/complaints/:id/evidence',
  upload.array('images', MAX_EVIDENCE_UPLOAD),
  asyncHandler(async (req, res) => {
    const user = req.user!;
    const input = parseWith(
      z.object({
        kind: z.enum(['before', 'progress', 'after']).optional().default('after'),
        note: z.string().trim().max(300).optional().default(''),
      }),
      req.body
    );
    const files = assertValidImages(req.files as Express.Multer.File[] | undefined);
    if (files.length === 0) throw new ApiError(400, 'Select at least one image to upload.', 'NO_FILES');
    const complaint = await loadAssignedComplaint(req.params.id, user.id);
    assertStatus(complaint, ['assigned', 'in_progress', 'reopened'], 'Field evidence can only be added while work is assigned or in progress.');
    const images = await saveImages(files, 'complaints');
    for (const img of images) {
      complaint.images.push({
        url: img.url,
        publicId: img.publicId,
        kind: input.kind,
        storage: img.storage,
        uploadedBy: new Types.ObjectId(user.id),
        uploadedAt: new Date(),
        note: input.note || undefined,
      } as any);
    }
    await complaint.save();
    await addHistory({
      complaint: complaint._id,
      from: complaint.status,
      to: complaint.status,
      action: 'field_evidence_added',
      actor: { id: user.id, name: user.name, role: 'frontline' },
      note: `Added ${images.length} ${input.kind} photo${images.length > 1 ? 's' : ''} as field evidence.${input.note ? ` ${input.note}` : ''}`,
    });
    await logAudit({ req, actor: user, action: 'complaint.field_evidence_added', entityType: 'Complaint', entityId: String(complaint._id), details: { complaintId: complaint.complaintId, kind: input.kind, count: images.length } });
    res.json({ message: 'Field evidence uploaded.', complaint: await reloadComplaintDetail(String(complaint._id), user) });
  })
);

router.post(
  '/complaints/:id/submit-completion',
  upload.array('images', MAX_EVIDENCE_UPLOAD),
  asyncHandler(async (req, res) => {
    const user = req.user!;
    const input = parseWith(
      z.object({ note: z.string().trim().min(5, 'Add a short completion note for the officer.').max(2000) }),
      req.body
    );
    const files = assertValidImages(req.files as Express.Multer.File[] | undefined);
    const complaint = await loadAssignedComplaint(req.params.id, user.id);
    assertStatus(complaint, 'in_progress', 'Only work that is in progress can be sent to the officer for review.');
    const images = await saveImages(files, 'complaints');
    for (const img of images) {
      complaint.images.push({
        url: img.url,
        publicId: img.publicId,
        kind: 'after',
        storage: img.storage,
        uploadedBy: new Types.ObjectId(user.id),
        uploadedAt: new Date(),
        note: input.note,
      } as any);
    }
    complaint.frontlineCompletionNote = input.note;
    complaint.frontlineCompletionAt = new Date();
    complaint.frontlineCompletionBy = new Types.ObjectId(user.id);
    await complaint.save();
    const photoText = images.length ? ` (${images.length} after photo${images.length > 1 ? 's' : ''} attached)` : '';
    await addHistory({
      complaint: complaint._id,
      from: complaint.status,
      to: complaint.status,
      action: 'frontline_completion_submitted',
      actor: { id: user.id, name: user.name, role: 'frontline' },
      note: `Frontline staff sent a completion update for officer review: ${input.note}${photoText}`,
    });
    if (complaint.assignedOfficer) {
      await notify({
        userId: complaint.assignedOfficer,
        type: 'field_completion',
        title: `Field work ready for review: ${complaint.complaintId}`,
        message: `${user.name} submitted a completion update for "${complaint.title}". Review it and mark the complaint as Handled if the work is complete.`,
        complaint: complaint._id,
        link: `/app/complaints/${complaint._id}`,
      });
    }
    await notifyDepartmentOfficers(complaint.department, {
      type: 'field_completion',
      title: `Field work ready for review: ${complaint.complaintId}`,
      message: `"${complaint.title}" has a completion update from frontline staff waiting for officer review.`,
      complaint: complaint._id,
      link: `/app/complaints/${complaint._id}`,
    });
    await logAudit({ req, actor: user, action: 'complaint.frontline_completion_submitted', entityType: 'Complaint', entityId: String(complaint._id), details: { complaintId: complaint.complaintId, photos: images.length } });
    res.json({
      message: 'Completion update sent to the responsible officer. The officer will review it and mark the complaint as Handled.',
      complaint: await reloadComplaintDetail(String(complaint._id), user),
    });
  })
);

// Frontline staff lists for officer/admin assignment workflows.
export async function listFrontlineStaff(department?: string | null) {
  const filter: Record<string, any> = { role: 'frontline', isActive: true };
  if (department) filter.department = department;
  const rows = await User.find(filter).select('name designation email').lean();
  return rows.map((s: any) => ({ id: String(s._id), name: s.name, designation: s.designation || 'Frontline staff', email: s.email }));
}

export { STATUS_LABELS };
export default router;
