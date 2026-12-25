import { Router } from 'express';
import { z } from 'zod';
import { Complaint } from '../models/Complaint';
import { ComplaintHistory } from '../models/ComplaintHistory';
import { Escalation } from '../models/Escalation';
import { User } from '../models/User';
import { Verification } from '../models/Verification';
import { requireAuth, requireRole } from '../middleware/auth';
import { assertValidImages, upload } from '../middleware/upload';
import { ApiError, asyncHandler, escapeRegex, isValidObjectId, parsePagination } from '../utils/errors';
import { parseJsonField, parseWith } from '../utils/validate';
import {
  ACTIVE_STATUSES,
  ComplaintStatus,
  MAX_COMPLAINT_IMAGES,
  STATUS_LABELS,
} from '../utils/constants';
import {
  addHistory,
  applyTransition,
  assertStatus,
  canViewComplaint,
  evaluateSuspiciousClosure,
  idOf,
  nextComplaintId,
  resolveCategoryAndDepartment,
  serializePublicComplaint,
} from '../services/complaints';
import { logAudit } from '../services/audit';
import {
  notify,
  notifyAdmins,
  notifyDepartmentOfficers,
  notifyRole,
} from '../services/notifications';
import { computeSla, pickOfficerForDepartment } from '../services/routing';
import { getSettings } from '../services/settings';
import { saveImages } from '../services/storage';
import { loadComplaintDetail } from '../services/complaints';
import { POPULATE_COMPLAINT, findComplaintByIdOrCode, reloadComplaintDetail } from '../services/loader';
import { areaFilter, sameArea } from '../utils/area';

const router = Router();
router.use(requireAuth);

const locationInputSchema = z.object({
  lat: z.coerce.number().min(-90, 'Latitude is out of range.').max(90, 'Latitude is out of range.'),
  lng: z.coerce.number().min(-180, 'Longitude is out of range.').max(180, 'Longitude is out of range.'),
  address: z.string().trim().max(300).optional().default(''),
  area: z.string().trim().max(120).optional().default(''),
  district: z.string().trim().max(120).optional().default(''),
  state: z.string().trim().max(120).optional().default(''),
  pincode: z.string().trim().max(12).optional().default(''),
  accuracy: z.coerce.number().min(0).max(200000).optional(),
  source: z.enum(['gps', 'map', 'search', 'manual', 'demo']).optional().default('map'),
});

const aiInputSchema = z.object({
  source: z.enum(['gemini', 'fallback', 'none']).optional().default('none'),
  categoryName: z.string().max(120).optional(),
  suggestedDepartment: z.string().max(120).optional(),
  suggestedPriority: z.string().max(20).optional(),
  severity: z.string().max(20).optional(),
  summary: z.string().max(800).optional(),
  improvedTitle: z.string().max(140).optional(),
  improvedDescription: z.string().max(2500).optional(),
  confidence: z.coerce.number().min(0).max(1).optional(),
  reasoning: z.string().max(1000).optional(),
  analyzedAt: z.string().optional(),
});

const createSchema = z.object({
  title: z.string().trim().min(5, 'Title must be at least 5 characters.').max(140),
  description: z.string().trim().min(15, 'Description must be at least 15 characters.').max(3000),
  categoryId: z.string().regex(/^[a-f\d]{24}$/i, 'Select a complaint category.'),
  priority: z.enum(['high', 'medium', 'low']),
  severity: z.enum(['minor', 'moderate', 'major', 'critical']).optional().default('moderate'),
});

router.post(
  '/',
  requireRole('citizen'),
  upload.array('images', MAX_COMPLAINT_IMAGES),
  asyncHandler(async (req, res) => {
    const user = req.user!;
    const data = parseWith(createSchema, req.body);
    const location = parseWith(locationInputSchema, parseJsonField(req.body.location) ?? {});
    const aiRaw = parseJsonField(req.body.ai);
    const aiData = parseWith(aiInputSchema, aiRaw || {});
    const files = assertValidImages(req.files as Express.Multer.File[] | undefined);

    // If the area already has active complaints, the citizen must first confirm this is a different issue.
    const areaName = (location.area || '').trim();
    const duplicateAcknowledged = String(req.body.duplicateAcknowledged || '') === 'true';
    if (areaName && !duplicateAcknowledged) {
      const activeInArea = await Complaint.find({ ...areaFilter(areaName), status: { $in: ACTIVE_STATUSES } })
        .select('complaintId title status')
        .sort({ createdAt: -1 })
        .limit(10)
        .lean();
      if (activeInArea.length > 0) {
        throw new ApiError(
          409,
          `There are ${activeInArea.length} active complaint(s) already registered in ${areaName}. If your problem is the same, do not submit a new complaint. If it is a different issue, confirm and submit again.`,
          'AREA_HAS_ACTIVE_COMPLAINTS',
          {
            area: areaName,
            existing: activeInArea.map((c: any) => ({
              id: String(c._id),
              complaintId: c.complaintId,
              title: c.title,
              status: c.status,
            })),
          }
        );
      }
    }

    const { category, department } = await resolveCategoryAndDepartment(data.categoryId);
    const sla = computeSla(department as any, category as any, data.priority);
    const images = await saveImages(files, 'complaints');
    const officer = await pickOfficerForDepartment(String(department._id));
    const complaintId = await nextComplaintId();

    const ai: Record<string, unknown> = { source: aiData.source };
    if (aiData.categoryName) ai.categoryName = aiData.categoryName;
    if (aiData.suggestedDepartment) ai.suggestedDepartment = aiData.suggestedDepartment;
    if (aiData.suggestedPriority) ai.suggestedPriority = aiData.suggestedPriority;
    if (aiData.severity) ai.severity = aiData.severity;
    if (aiData.summary) ai.summary = aiData.summary;
    if (aiData.improvedTitle) ai.improvedTitle = aiData.improvedTitle;
    if (aiData.improvedDescription) ai.improvedDescription = aiData.improvedDescription;
    if (aiData.confidence !== undefined) ai.confidence = aiData.confidence;
    if (aiData.reasoning) ai.reasoning = aiData.reasoning;
    if (aiData.analyzedAt) {
      const parsed = new Date(aiData.analyzedAt);
      if (!Number.isNaN(parsed.getTime())) ai.analyzedAt = parsed;
    }

    const complaint = await Complaint.create({
      complaintId,
      title: data.title,
      description: data.description,
      citizen: user.id,
      category: category._id,
      department: department._id,
      assignedOfficer: officer ? officer._id : null,
      priority: data.priority,
      severity: data.severity,
      status: 'submitted',
      isDemo: false,
      slaHours: sla.hours,
      slaDueAt: sla.dueAt,
      location: {
        lat: location.lat,
        lng: location.lng,
        geo: { type: 'Point', coordinates: [location.lng, location.lat] },
        address: location.address || undefined,
        area: location.area || undefined,
        district: location.district || undefined,
        state: location.state || undefined,
        pincode: location.pincode || undefined,
        accuracy: location.accuracy,
        source: location.source,
      },
      images: images.map((img) => ({
        url: img.url,
        publicId: img.publicId,
        kind: 'before' as const,
        storage: img.storage,
        uploadedBy: user.id,
        uploadedAt: new Date(),
      })),
      ai,
    });

    await addHistory({
      complaint: complaint._id,
      from: null,
      to: 'submitted',
      action: 'complaint_submitted',
      actor: { id: user.id, name: user.name, role: 'citizen' },
      note: 'Complaint submitted by citizen.',
    });

    const routeNote = officer
      ? `Automatically routed to ${(department as any).name}. Assigned to ${officer.name} for acceptance (workload-based assignment). SLA: ${sla.hours} hours.`
      : `Automatically routed to ${(department as any).name}. No active officer is available yet; awaiting acceptance by a department officer. SLA: ${sla.hours} hours.`;

    await applyTransition(complaint, {
      to: 'under_review',
      action: 'auto_routed',
      actor: { role: 'system', name: 'JanTrack system' },
      note: routeNote,
    });

    const link = `/app/complaints/${complaint._id}`;
    await notify({
      userId: user.id,
      type: 'complaint_submitted',
      title: `Complaint submitted: ${complaintId}`,
      message: `"${complaint.title}" was sent to ${(department as any).name}. Expected deadline: ${sla.hours} hours.`,
      complaint: complaint._id,
      link,
    });
    if (officer) {
      await notify({
        userId: officer._id,
        type: 'new_assignment',
        title: `New complaint assigned: ${complaintId}`,
        message: `${data.priority.toUpperCase()} priority: "${complaint.title}" (${(category as any).name}). Please accept it in your queue.`,
        complaint: complaint._id,
        link,
      });
    } else {
      await notifyDepartmentOfficers(department._id, {
        type: 'new_assignment',
        title: `New complaint in your department: ${complaintId}`,
        message: `"${complaint.title}" needs an officer. Open it to accept.`,
        complaint: complaint._id,
        link,
      });
    }
    await logAudit({
      req,
      actor: user,
      action: 'complaint.created',
      entityType: 'Complaint',
      entityId: String(complaint._id),
      details: { complaintId, category: (category as any).name, department: (department as any).name, priority: data.priority, aiSource: aiData.source },
    });

    const detail = await reloadComplaintDetail(String(complaint._id), user);
    res.status(201).json({ complaint: detail });
  })
);

router.get(
  '/mine',
  requireRole('citizen'),
  asyncHandler(async (req, res) => {
    const user = req.user!;
    const { page, limit, skip } = parsePagination(req.query as Record<string, any>, 10, 50);
    const filter: Record<string, any> = { citizen: user.id };
    if (req.query.status && typeof req.query.status === 'string' && req.query.status in STATUS_LABELS) {
      filter.status = req.query.status;
    }
    if (req.query.category && isValidObjectId(req.query.category)) filter.category = req.query.category;
    if (req.query.q && typeof req.query.q === 'string' && req.query.q.trim()) {
      const rx = new RegExp(escapeRegex(req.query.q.trim()), 'i');
      filter.$or = [{ title: rx }, { complaintId: rx }];
    }
    const [items, total, quorum] = await Promise.all([
      Complaint.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).populate(POPULATE_COMPLAINT).lean(),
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
  '/verification-queue',
  requireRole('citizen'),
  asyncHandler(async (req, res) => {
    const user = req.user!;
    const quorum = (await getSettings()).verificationQuorum;
    const candidates = await Complaint.find({ status: 'awaiting_verification', citizen: user.id })
      .sort({ verificationSubmittedAt: -1 })
      .limit(100)
      .populate(POPULATE_COMPLAINT)
      .lean();
    const ids = candidates.map((c: any) => c._id);
    const myVotes = await Verification.find({ complaint: { $in: ids }, citizen: user.id }).lean();
    const voted = new Set(myVotes.map((v) => `${v.complaint}:${v.round}`));
    const items = candidates
      .filter((c: any) => !voted.has(`${c._id}:${c.verificationRound}`))
      .map((c: any) => serializePublicComplaint(c, { quorum, includeActorNames: true }));
    res.json({ items, total: items.length, verificationRequired: quorum });
  })
);

/** Lists every complaint in an area with its status history, for citizens of that area. */
router.get(
  '/area',
  asyncHandler(async (req, res) => {
    const user = req.user!;
    const requested = typeof req.query.area === 'string' ? req.query.area.trim() : '';
    const area = (requested || user.area || '').trim();
    const quorum = (await getSettings()).verificationQuorum;
    if (!area) {
      res.json({ area: '', items: [], total: 0, activeCount: 0, verificationRequired: quorum });
      return;
    }
    const complaints = await Complaint.find(areaFilter(area))
      .sort({ createdAt: -1 })
      .limit(100)
      .populate(POPULATE_COMPLAINT)
      .lean();
    const ids = complaints.map((c: any) => c._id);
    const [histories, votes] = await Promise.all([
      ComplaintHistory.find({ complaint: { $in: ids } }).sort({ createdAt: 1 }).lean(),
      Verification.find({ complaint: { $in: ids } }).populate('citizen', 'name').sort({ createdAt: 1 }).lean(),
    ]);
    const historyBy = new Map<string, any[]>();
    for (const h of histories) {
      const key = String(h.complaint);
      const list = historyBy.get(key) || [];
      list.push(h);
      historyBy.set(key, list);
    }
    const votesBy = new Map<string, any[]>();
    for (const v of votes) {
      const key = String(v.complaint);
      const list = votesBy.get(key) || [];
      list.push(v);
      votesBy.set(key, list);
    }
    const items = complaints.map((c: any) =>
      serializePublicComplaint(c, {
        quorum,
        votes: votesBy.get(String(c._id)) || [],
        history: historyBy.get(String(c._id)) || [],
      })
    );
    res.json({
      area,
      items,
      total: items.length,
      activeCount: items.filter((c: any) => (ACTIVE_STATUSES as string[]).includes(c.status)).length,
      verificationRequired: quorum,
    });
  })
);

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const complaint = await findComplaintByIdOrCode(req.params.id);
    if (!complaint) throw new ApiError(404, 'Complaint not found.', 'NOT_FOUND');
    const populated = await Complaint.findById(complaint._id).populate(POPULATE_COMPLAINT);
    if (!populated) throw new ApiError(404, 'Complaint not found.', 'NOT_FOUND');
    if (!canViewComplaint(req.user, populated)) {
      throw new ApiError(403, 'You do not have permission to view this complaint.', 'FORBIDDEN');
    }
    const detail = await loadComplaintDetail(populated, req.user!);
    res.json({ complaint: detail });
  })
);

const verifySchema = z.object({
  decision: z.enum(['verified', 'rejected']),
  comment: z.string().trim().max(600).optional().default(''),
});

router.post(
  '/:id/verify',
  requireRole('citizen'),
  asyncHandler(async (req, res) => {
    const user = req.user!;
    const input = parseWith(verifySchema, req.body);
    if (!isValidObjectId(req.params.id)) throw new ApiError(404, 'Complaint not found.');
    const complaint = await Complaint.findById(req.params.id);
    if (!complaint) throw new ApiError(404, 'Complaint not found.', 'NOT_FOUND');
    assertStatus(complaint, 'awaiting_verification', 'This complaint is not open for citizen verification.');
    // Only the complainant, from the same area, can verify the repair.
    if (idOf(complaint.citizen) !== user.id) {
      throw new ApiError(403, 'Only the citizen who filed this complaint can verify the repair.', 'FORBIDDEN');
    }
    if (complaint.location?.area && user.area && !sameArea(user.area, complaint.location.area)) {
      throw new ApiError(403, `Only citizens registered in ${complaint.location.area} can verify this repair.`);
    }
    if (input.decision === 'rejected' && input.comment.trim().length < 5) {
      throw new ApiError(400, 'Please tell us why the repair is not acceptable (at least 5 characters).', 'VALIDATION_ERROR', {
        comment: 'Please add a short reason for rejecting the repair.',
      });
    }

    const round = complaint.verificationRound;
    const isComplainant = idOf(complaint.citizen) === user.id;

    try {
      await Verification.create({
        complaint: complaint._id,
        citizen: user.id,
        round,
        decision: input.decision,
        comment: input.comment || undefined,
        isComplainant,
      });
    } catch (err: any) {
      if (err?.code === 11000) {
        throw new ApiError(409, 'You have already given your verification for this repair.', 'ALREADY_VERIFIED');
      }
      throw err;
    }

    const quorum = (await getSettings()).verificationQuorum;
    const link = `/app/complaints/${complaint._id}`;
    const now = new Date();

    if (input.decision === 'rejected') {
      const updated = await Complaint.findOneAndUpdate(
        { _id: complaint._id, status: 'awaiting_verification', verificationRound: round },
        {
          $set: { status: 'reopened', reopenedAt: now, verifiedCount: 0, verificationRound: round + 1 },
          $inc: { rejectedCount: 1, rejectionCount: 1, reopenCount: 1 },
        },
        { new: true }
      );
      if (!updated) {
        await Verification.deleteOne({ complaint: complaint._id, citizen: user.id, round });
        throw new ApiError(409, 'The complaint changed while you were verifying it. Please reload and try again.', 'CONFLICT');
      }
      await addHistory({
        complaint: complaint._id,
        from: 'awaiting_verification',
        to: 'reopened',
        action: 'rejected_by_citizen',
        actor: { id: user.id, name: user.name, role: 'citizen' },
        note: `Repair rejected by citizen: "${input.comment.trim()}"`,
        at: now,
      });
      await notifyDepartmentOfficers(updated.department, {
        type: 'verification_rejected',
        title: `Repair rejected: ${updated.complaintId}`,
        message: `A citizen rejected the repair for "${updated.title}". Reason: ${input.comment.trim()}`,
        complaint: updated._id,
        link,
      });
      if (idOf(updated.citizen) !== user.id) {
        await notify({
          userId: updated.citizen,
          type: 'complaint_reopened',
          title: `Complaint reopened: ${updated.complaintId}`,
          message: `A citizen rejected the repair for "${updated.title}". The complaint was sent back to the department.`,
          complaint: updated._id,
          link,
        });
      }
      if ((updated.rejectionCount || 0) >= 2) {
        await notifyAdmins({
          type: 'repeated_rejection',
          title: `Repeated rejection: ${updated.complaintId}`,
          message: `"${updated.title}" was rejected ${updated.rejectionCount} times by citizens. Please review.`,
          complaint: updated._id,
          link,
        });
      }
      await logAudit({
        req,
        actor: user,
        action: 'complaint.rejected_by_citizen',
        entityType: 'Complaint',
        entityId: String(updated._id),
        details: { complaintId: updated.complaintId, round, comment: input.comment.trim() },
      });
      res.json({ message: 'You rejected this repair. The complaint was reopened for the department.', complaint: await reloadComplaintDetail(String(updated._id), user) });
      return;
    }

    const incremented = await Complaint.findOneAndUpdate(
      { _id: complaint._id, status: 'awaiting_verification', verificationRound: round },
      { $inc: { verifiedCount: 1 } },
      { new: true }
    );
    if (!incremented) {
      await Verification.deleteOne({ complaint: complaint._id, citizen: user.id, round });
      throw new ApiError(409, 'The complaint changed while you were verifying it. Please reload and try again.', 'CONFLICT');
    }

    let message = `Your verification was recorded (${incremented.verifiedCount} of ${quorum} needed).`;
    if (incremented.verifiedCount >= quorum) {
      const finalized = await Complaint.findOneAndUpdate(
        { _id: complaint._id, status: 'awaiting_verification', verificationRound: round, verifiedCount: { $gte: quorum } },
        { $set: { status: 'citizen_verified', verifiedAt: now } },
        { new: true }
      );
      if (finalized) {
        await addHistory({
          complaint: complaint._id,
          from: 'awaiting_verification',
          to: 'citizen_verified',
          action: 'citizen_verified',
          actor: { role: 'system', name: 'JanTrack system' },
          note: `${finalized.verifiedCount} eligible citizens verified the repair. Complaint is now Citizen Verified.`,
          at: now,
        });
        const finalLink = `/app/complaints/${finalized._id}`;
        await notify({
          userId: finalized.citizen,
          type: 'complaint_verified',
          title: `Complaint verified by citizens: ${finalized.complaintId}`,
          message: `"${finalized.title}" is now Citizen Verified after ${finalized.verifiedCount} citizen verifications.`,
          complaint: finalized._id,
          link: finalLink,
        });
        if (finalized.assignedOfficer) {
          await notify({
            userId: finalized.assignedOfficer,
            type: 'complaint_verified',
            title: `Citizen verified: ${finalized.complaintId}`,
            message: `Citizens verified the repair for "${finalized.title}".`,
            complaint: finalized._id,
            link: finalLink,
          });
        }
        message = `Thank you. The complaint is now Citizen Verified (${finalized.verifiedCount} of ${quorum} citizens agreed).`;
      }
    }
    await logAudit({
      req,
      actor: user,
      action: 'complaint.verified_by_citizen',
      entityType: 'Complaint',
      entityId: String(complaint._id),
      details: { complaintId: complaint.complaintId, round, isComplainant },
    });
    res.json({ message, complaint: await reloadComplaintDetail(String(complaint._id), user) });
  })
);

const escalateSchema = z.object({
  reason: z.string().trim().min(10, 'Please explain why this complaint needs escalation (at least 10 characters).').max(1000),
});

router.post(
  '/:id/escalate',
  requireRole('citizen'),
  asyncHandler(async (req, res) => {
    const user = req.user!;
    const input = parseWith(escalateSchema, req.body);
    const complaint = await findComplaintByIdOrCode(req.params.id);
    if (!complaint) throw new ApiError(404, 'Complaint not found.', 'NOT_FOUND');
    if (idOf(complaint.citizen) !== user.id) {
      throw new ApiError(403, 'Only the citizen who filed this complaint can request an escalation.', 'FORBIDDEN');
    }
    const allowed: ComplaintStatus[] = ['under_review', 'assigned', 'in_progress', 'marked_resolved', 'awaiting_verification', 'reopened'];
    if (!allowed.includes(complaint.status)) {
      throw new ApiError(409, `This complaint cannot be escalated while it is "${STATUS_LABELS[complaint.status]}".`, 'INVALID_STATUS');
    }
    const pending = await Escalation.findOne({ complaint: complaint._id, status: 'pending' }).lean();
    if (pending) throw new ApiError(409, 'An escalation request for this complaint is already waiting for review.', 'ESCALATION_PENDING');

    const previousStatus = complaint.status;
    const escalation = await Escalation.create({
      complaint: complaint._id,
      requestedBy: user.id,
      reason: input.reason,
      previousStatus,
      status: 'pending',
    });
    await applyTransition(complaint as any, {
      to: 'escalated',
      action: 'escalated_by_citizen',
      actor: { id: user.id, name: user.name, role: 'citizen' },
      note: `Citizen requested escalation: ${input.reason}`,
    });
    const link = `/app/admin/escalations`;
    await notifyAdmins({
      type: 'escalation_requested',
      title: `Escalation requested: ${complaint.complaintId}`,
      message: `"${complaint.title}" was escalated by the complainant. Reason: ${input.reason}`,
      complaint: complaint._id,
      link,
    });
    if (complaint.assignedOfficer) {
      await notify({
        userId: complaint.assignedOfficer,
        type: 'escalation_requested',
        title: `Complaint escalated: ${complaint.complaintId}`,
        message: `The complainant escalated "${complaint.title}". An administrator will review it.`,
        complaint: complaint._id,
        link: `/app/complaints/${complaint._id}`,
      });
    }
    await logAudit({
      req,
      actor: user,
      action: 'complaint.escalation_requested',
      entityType: 'Complaint',
      entityId: String(complaint._id),
      details: { complaintId: complaint.complaintId, escalationId: String(escalation._id), previousStatus },
    });
    res.status(201).json({ message: 'Escalation requested. An administrator will review it.', complaint: await reloadComplaintDetail(String(complaint._id), user) });
  })
);

export default router;
