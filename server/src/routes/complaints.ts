import { Router } from 'express';
import { Types } from 'mongoose';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { env } from '../config/env';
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
import { resolveLocalityInput } from '../services/localities';
import { VerificationCycle } from '../models/VerificationCycle';
import { Locality } from '../models/Locality';
import { castVote, checkEligibility, hashIp, idOf as vIdOf } from '../services/verification';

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
  localityId: z.string().trim().optional().or(z.literal('')),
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

    // Resolve the active locality. The server fills the area display snapshot from the locality name.
    const locality = await resolveLocalityInput({ localityId: (location as any).localityId, area: location.area });
    location.area = locality.name;
    // If the locality already has active complaints, the citizen must first confirm this is a different issue.
    const areaName = locality.name;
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
        area: locality.name,
        localityId: locality._id,
        district: location.district || locality.district || undefined,
        state: location.state || locality.state || undefined,
        pincode: location.pincode || (locality.pincodes && locality.pincodes[0]) || undefined,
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
    const settings = await getSettings();
    const quorum = settings.verificationQuorum;
    const userDoc = await User.findById(user.id).lean();
    if (!userDoc) {
      res.json({ items: [], total: 0, verificationRequired: quorum });
      return;
    }
    const filter: Record<string, any> = { status: 'awaiting_verification' };
    if ((userDoc as any).address?.localityId) filter['location.localityId'] = (userDoc as any).address.localityId;
    else if (user.area) filter['location.area'] = areaFilter(user.area)['location.area'];
    else {
      res.json({ items: [], total: 0, verificationRequired: quorum });
      return;
    }
    const candidates = await Complaint.find(filter)
      .sort({ verificationSubmittedAt: -1 })
      .limit(100)
      .populate(POPULATE_COMPLAINT)
      .lean();
    const ids = candidates.map((c: any) => c._id);
    const [myVotes, cycles] = await Promise.all([
      Verification.find({ complaint: { $in: ids }, citizen: user.id, invalidated: { $ne: true } }).lean(),
      VerificationCycle.find({ complaint: { $in: ids }, status: 'open' }).lean(),
    ]);
    const voted = new Set(myVotes.map((v) => `${v.complaint}:${v.round}`));
    const openIds = new Set(cycles.map((c: any) => `${c.complaint}:${c.round}`));
    const items = candidates
      .filter((c: any) => {
        const eligible = checkEligibility(userDoc, c, settings);
        if (!eligible.eligible) return false;
        if (voted.has(`${c._id}:${c.verificationRound}`)) return false;
        const key = `${c._id}:${c.verificationRound}`;
        // Legacy records without any cycle row stay eligible until the first vote creates the cycle.
        return openIds.has(key) || cycles.length === 0;
      })
      .map((c: any) => serializePublicComplaint(c, { quorum, includeActorNames: true }));
    res.json({ items, total: items.length, verificationRequired: quorum });
  })
);

/** Lists complaints in the caller's registered area with status history. The area cannot be chosen by the client. */
router.get(
  '/area',
  requireRole('citizen'),
  asyncHandler(async (req, res) => {
    const user = req.user!;
    const userDoc = await User.findById(user.id).select('address').lean();
    const userLocalityId = vIdOf((userDoc as any)?.address?.localityId);
    const rawUserArea = ((userDoc as any)?.address?.area || user.area || '').trim();
    const localityDoc = userLocalityId ? await Locality.findById(userLocalityId).select('name').lean() : null;
    const userArea = ((localityDoc as any)?.name || rawUserArea).trim();
    const requested = typeof req.query.area === 'string' ? req.query.area.trim() : '';
    if (requested && !sameArea(requested, rawUserArea) && !sameArea(requested, userArea)) {
      throw new ApiError(403, 'You can only view complaints in your own registered locality.', 'FORBIDDEN');
    }
    const area = userArea;
    const quorum = (await getSettings()).verificationQuorum;
    if (!area && !userLocalityId) {
      res.json({ area: '', items: [], total: 0, activeCount: 0, verificationRequired: quorum, unmapped: true });
      return;
    }
    const localityFilter: Record<string, any> = userLocalityId
      ? { $or: [{ 'location.localityId': userLocalityId }, areaFilter(area)] }
      : areaFilter(area);
    const complaints = await Complaint.find(localityFilter)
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

const officialSubmissionSchema = z.object({
  portal: z.enum(['cpgrams', 'jansunwai_up']),
  referenceNumber: z.string().trim().min(4).max(100).optional(),
});

router.post(
  '/:id/official-submissions',
  requireRole('citizen'),
  asyncHandler(async (req, res) => {
    const user = req.user!;
    const input = parseWith(officialSubmissionSchema, req.body);
    const complaint = await findComplaintByIdOrCode(req.params.id);
    if (!complaint) throw new ApiError(404, 'Complaint not found.', 'NOT_FOUND');
    if (idOf(complaint.citizen) !== user.id) {
      throw new ApiError(403, 'Only the citizen who filed this complaint can record an official grievance reference.', 'FORBIDDEN');
    }
    const state = String(complaint.location?.state || '').toLowerCase().replaceAll(' ', '');
    if (input.portal === 'jansunwai_up' && state !== 'uttarpradesh' && state !== 'up') {
      throw new ApiError(400, 'The Uttar Pradesh Jansunwai portal is only available for complaints located in Uttar Pradesh.', 'PORTAL_STATE_MISMATCH');
    }
    const rows = complaint.officialSubmissions || [];
    const row = rows.find((item: any) => item.portal === input.portal && item.status === 'started');
    const actorId = new Types.ObjectId(user.id);
    if (input.referenceNumber) {
      if (row) {
        row.status = 'submitted';
        row.referenceNumber = input.referenceNumber;
        row.submittedAt = new Date();
        row.submittedBy = actorId;
      } else {
        rows.push({
          portal: input.portal,
          status: 'submitted',
          referenceNumber: input.referenceNumber,
          startedAt: new Date(),
          submittedAt: new Date(),
          submittedBy: actorId,
        } as any);
      }
    } else if (!row) {
      const alreadySubmitted = rows.find((item: any) => item.portal === input.portal && item.status === 'submitted');
      if (alreadySubmitted) {
        res.json({ message: 'An official portal reference has already been recorded for this complaint.', complaint: await reloadComplaintDetail(String(complaint._id), user) });
        return;
      }
      rows.push({
        portal: input.portal,
        status: 'started',
        startedAt: new Date(),
        submittedBy: actorId,
      } as any);
    }
    complaint.officialSubmissions = rows as any;
    await complaint.save();
    await logAudit({ req, actor: user, action: input.referenceNumber ? 'complaint.official_reference_recorded' : 'complaint.official_portal_opened', entityType: 'Complaint', entityId: String(complaint._id), details: { complaintId: complaint.complaintId, portal: input.portal, referenceNumberRecorded: Boolean(input.referenceNumber) } });
    res.json({
      message: input.referenceNumber ? 'Government reference number saved. JanTrack has not independently verified it.' : 'Official portal hand-off started. Complete the submission on the government portal, then save its reference number here.',
      complaint: await reloadComplaintDetail(String(complaint._id), user),
    });
  })
);

const verifySchema = z.object({
  decision: z.enum(['verified', 'partially_fixed', 'not_fixed', 'rejected']),
  comment: z.string().trim().max(600).optional().default(''),
  evidenceUrls: z.array(z.string().trim().max(500)).max(5).optional().default([]),
});

const verifyLimiter = env.isTest
  ? (_req: any, _res: any, next: any) => next()
  : rateLimit({
      windowMs: 60 * 1000,
      limit: 20,
      standardHeaders: 'draft-7',
      legacyHeaders: false,
      keyGenerator: (req: any) => req.user?.id || 'anonymous',
      message: { error: { message: 'Too many verification attempts. Please wait a minute and try again.', code: 'RATE_LIMITED' } },
    });

router.post(
  '/:id/verify',
  requireRole('citizen'),
  verifyLimiter,
  asyncHandler(async (req, res) => {
    const user = req.user!;
    const input = parseWith(verifySchema, req.body);
    if (!isValidObjectId(req.params.id)) throw new ApiError(404, 'Complaint not found.');
    const voter = await User.findById(user.id);
    if (!voter) throw new ApiError(401, 'Authentication required. Please log in.');
    const result = await castVote(
      req.params.id,
      voter,
      {
        decision: input.decision,
        comment: input.comment,
        evidenceUrls: input.evidenceUrls,
        ipHash: hashIp(req.ip),
        userAgent: req.headers['user-agent'] || undefined,
      },
      req
    );
    res.json({
      message: result.message,
      pendingReview: result.pendingReview,
      outcome: result.outcome,
      complaint: await reloadComplaintDetail(req.params.id, user),
    });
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
      source: 'citizen',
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
