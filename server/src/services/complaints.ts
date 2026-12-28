import { Types } from 'mongoose';
import { Category } from '../models/Category';
import { Complaint, ComplaintDoc, IComplaint } from '../models/Complaint';
import { ComplaintHistory } from '../models/ComplaintHistory';
import { Counter } from '../models/Counter';
import { Department } from '../models/Department';
import { SuspiciousClosure } from '../models/SuspiciousClosure';
import { User, maskedName } from '../models/User';
import { Verification } from '../models/Verification';
import { VerificationCycle } from '../models/VerificationCycle';
import { AuthUser } from '../middleware/auth';
import { ApiError } from '../utils/errors';
import {
  ComplaintStatus,
  OPEN_STATUSES,
  STATUS_LABELS,
  TRANSITIONS,
  PlatformSettings,
} from '../utils/constants';
import { logAudit } from './audit';
import { notifyAdmins } from './notifications';
import { getSettings } from './settings';
import { sameArea } from '../utils/area';
import { eligibilityForViewer, loadVerificationState } from './verification';
import {
  PUBLIC_ACTOR_LABEL,
  actorDisplayName,
  collectComplaintActors,
  sanitizeTimelineNote,
  viewerRelation,
} from '../utils/identity';

export function idOf(value: any): string {
  if (!value) return '';
  if (typeof value === 'string') return value;
  if (value._id) return String(value._id);
  return String(value);
}

export async function nextComplaintId(): Promise<string> {
  const year = new Date().getFullYear();
  const counter = await Counter.findOneAndUpdate(
    { key: `complaint-${year}` },
    { $inc: { seq: 1 } },
    { new: true, upsert: true }
  );
  return `JT-${year}-${String(counter?.seq ?? 1).padStart(6, '0')}`;
}

export interface ActorInfo {
  id?: string | null;
  name?: string | null;
  role: 'citizen' | 'officer' | 'frontline' | 'admin' | 'system';
}

export async function addHistory(input: {
  complaint: string | Types.ObjectId;
  from: ComplaintStatus | null;
  to: ComplaintStatus;
  action: string;
  actor?: ActorInfo | null;
  note?: string;
  at?: Date;
}): Promise<void> {
  await ComplaintHistory.create({
    complaint: input.complaint,
    fromStatus: input.from,
    toStatus: input.to,
    action: input.action,
    changedBy: input.actor?.id || null,
    changedByRole: input.actor?.role || 'system',
    changedByName: input.actor?.name || undefined,
    note: input.note || undefined,
    createdAt: input.at || new Date(),
  });
}

/**
 * Validates and applies a status transition on a complaint document.
 * The caller may modify other fields on the document first; this function saves the document.
 */
export async function applyTransition(
  complaint: ComplaintDoc,
  opts: { to: ComplaintStatus; action: string; actor?: ActorInfo | null; note?: string; at?: Date }
): Promise<ComplaintDoc> {
  const from = complaint.status;
  const allowed = TRANSITIONS[from] || [];
  if (!allowed.includes(opts.to)) {
    throw new ApiError(
      409,
      `Invalid status change: a complaint in "${STATUS_LABELS[from]}" cannot move to "${STATUS_LABELS[opts.to]}".`,
      'INVALID_TRANSITION'
    );
  }
  const when = opts.at || new Date();
  complaint.status = opts.to;
  if (opts.to === 'assigned' && !complaint.assignedAt) complaint.assignedAt = when;
  if (opts.to === 'marked_resolved') complaint.resolvedAt = when;
  if (opts.to === 'awaiting_verification') complaint.verificationSubmittedAt = when;
  if (opts.to === 'citizen_verified') complaint.verifiedAt = when;
  if (opts.to === 'reopened') complaint.reopenedAt = when;
  await complaint.save();
  await addHistory({
    complaint: complaint._id,
    from,
    to: opts.to,
    action: opts.action,
    actor: opts.actor || { role: 'system', name: 'JanTrack system' },
    note: opts.note,
    at: when,
  });
  return complaint;
}

export function assertStatus(complaint: { status: ComplaintStatus }, expected: ComplaintStatus | ComplaintStatus[], message: string): void {
  const list = Array.isArray(expected) ? expected : [expected];
  if (!list.includes(complaint.status)) {
    throw new ApiError(
      409,
      `${message} The complaint is currently in "${STATUS_LABELS[complaint.status]}" status.`,
      'INVALID_STATUS'
    );
  }
}

export interface ComplaintPermissions {
  isOwner: boolean;
  isAssignedOfficer: boolean;
  sameDepartment: boolean;
  canVerify: boolean;
  isEligibleVoter: boolean;
  eligibilityReason?: string;
  hasVerifiedThisRound: boolean;
  canEscalate: boolean;
  canAccept: boolean;
  canStartWork: boolean;
  canAddProgress: boolean;
  canResolve: boolean;
  canSubmitVerification: boolean;
  canResume: boolean;
  canAddEvidence: boolean;
  canAdminEdit: boolean;
  isAssignedStaff: boolean;
  canFrontlineProgress: boolean;
  canFrontlineEvidence: boolean;
  canFrontlineComplete: boolean;
}

export async function getComplaintPermissions(
  user: AuthUser | undefined | null,
  complaint: any
): Promise<ComplaintPermissions> {
  const empty: ComplaintPermissions = {
    isOwner: false,
    isAssignedOfficer: false,
    sameDepartment: false,
    canVerify: false,
    isEligibleVoter: false,
    hasVerifiedThisRound: false,
    canEscalate: false,
    canAccept: false,
    canStartWork: false,
    canAddProgress: false,
    canResolve: false,
    canSubmitVerification: false,
    canResume: false,
    canAddEvidence: false,
    canAdminEdit: false,
    isAssignedStaff: false,
    canFrontlineProgress: false,
    canFrontlineEvidence: false,
    canFrontlineComplete: false,
  };
  if (!user) return empty;

  const status = complaint.status as ComplaintStatus;
  const isOwner = user.role === 'citizen' && idOf(complaint.citizen) === user.id;
  const sameDepartment = user.role === 'officer' && !!user.department && user.department === idOf(complaint.department);
  const assignedId = idOf(complaint.assignedOfficer);
  const isAssignedOfficer = user.role === 'officer' && !!assignedId && assignedId === user.id;
  const canOfficerAct = sameDepartment && (isAssignedOfficer || !assignedId);
  const staffId = idOf(complaint.assignedStaff);
  const isAssignedStaff = user.role === 'frontline' && !!staffId && staffId === user.id;
  const frontlineActive = isAssignedStaff && ['assigned', 'in_progress', 'reopened'].includes(status);

  let hasVerifiedThisRound = false;
  if (user.role === 'citizen' && status === 'awaiting_verification') {
    hasVerifiedThisRound = Boolean(
      await Verification.exists({
        complaint: complaint._id,
        citizen: user.id,
        round: complaint.verificationRound,
        invalidated: { $ne: true },
      })
    );
  }
  // Eligible voters are active citizens registered in the complaint locality.
  const settings = await getSettings();
  const eligibility = eligibilityForViewer(user, complaint, settings);
  let cycleOpen = true;
  if (user.role === 'citizen' && status === 'awaiting_verification') {
    const hasAnyCycle = await VerificationCycle.exists({ complaint: complaint._id });
    if (hasAnyCycle) {
      cycleOpen = Boolean(
        await VerificationCycle.exists({ complaint: complaint._id, round: complaint.verificationRound, status: 'open' })
      );
    }
  }

  return {
    isOwner,
    isAssignedOfficer,
    sameDepartment,
    hasVerifiedThisRound,
    isEligibleVoter: eligibility.eligible,
    eligibilityReason: eligibility.eligible ? undefined : eligibility.reason,
    canVerify:
      eligibility.eligible &&
      status === 'awaiting_verification' &&
      cycleOpen &&
      !hasVerifiedThisRound,
    canEscalate:
      isOwner && ['under_review', 'assigned', 'in_progress', 'marked_resolved', 'awaiting_verification', 'reopened'].includes(status),
    canAccept: canOfficerAct && ['submitted', 'under_review'].includes(status),
    canStartWork: canOfficerAct && status === 'assigned',
    canAddProgress: canOfficerAct && status === 'in_progress',
    canResolve: canOfficerAct && status === 'in_progress',
    canSubmitVerification: canOfficerAct && status === 'marked_resolved',
    canResume: canOfficerAct && status === 'reopened',
    canAddEvidence:
      canOfficerAct && ['assigned', 'in_progress', 'marked_resolved', 'reopened'].includes(status),
    canAdminEdit: user.role === 'admin',
    isAssignedStaff,
    canFrontlineProgress: frontlineActive,
    canFrontlineEvidence: frontlineActive,
    canFrontlineComplete: frontlineActive,
  };
}

export function canViewComplaint(user: AuthUser | undefined, complaint: any): boolean {
  if (!user) return false;
  if (user.role === 'admin') return true;
  if (user.role === 'officer') return !!user.department && user.department === idOf(complaint.department);
  // Frontline staff can view only complaints assigned to them.
  if (user.role === 'frontline') return idOf(complaint.assignedStaff) === user.id;
  // Citizens can see their own complaints and complaints in their registered locality.
  if (idOf(complaint.citizen) === user.id) return true;
  const userLocality = idOf((user as any).localityId);
  const complaintLocality = idOf(complaint.location?.localityId);
  if (userLocality || complaintLocality) return Boolean(userLocality && complaintLocality && userLocality === complaintLocality);
  return Boolean(complaint.location?.area && user.area && sameArea(user.area, complaint.location.area));
}

export function serializeEvidence(images: any[] = [], kind?: string) {
  return images
    .filter((img) => !kind || img.kind === kind)
    .map((img) => ({
      id: img._id ? String(img._id) : undefined,
      url: img.url,
      kind: img.kind,
      storage: img.storage,
      uploadedAt: img.uploadedAt,
      note: img.note || '',
    }));
}

/** Data shown on public pages (no private citizen info). */
export function serializePublicComplaint(
  c: any,
  ctx: { votes?: any[]; history?: any[]; quorum: number; includeActorNames?: boolean }
) {
  const cat = c.category;
  const dept = c.department;
  const officer = c.assignedOfficer;
  const noteActors = ctx.includeActorNames ? [] : collectComplaintActors(c, ctx.history);
  return {
    id: String(c._id),
    complaintId: c.complaintId,
    title: c.title,
    description: c.description,
    category: cat && cat.name ? { id: String(cat._id), name: cat.name, slug: cat.slug } : null,
    department: dept && dept.name ? { id: String(dept._id), name: dept.name, code: dept.code } : null,
    officer:
      officer && officer.name
        ? { name: ctx.includeActorNames ? officer.name : maskedName(officer.name), designation: officer.designation || '' }
        : null,
    staff:
      c.assignedStaff && c.assignedStaff.name
        ? {
            id: String(c.assignedStaff._id || c.assignedStaff),
            name: c.assignedStaff.name,
            designation: c.assignedStaff.designation || '',
          }
        : null,
    frontlineCompletionNote: c.frontlineCompletionNote || '',
    frontlineCompletionAt: c.frontlineCompletionAt || null,
    priority: c.priority,
    severity: c.severity,
    status: c.status,
    isDemo: Boolean(c.isDemo),
    location: {
      lat: c.location.lat,
      lng: c.location.lng,
      address: c.location.address || '',
      area: c.location.area || '',
      district: c.location.district || '',
      state: c.location.state || '',
      pincode: c.location.pincode || '',
    },
    images: serializeEvidence(c.images || []),
    aiSource: c.ai?.source || 'none',
    summary: c.ai?.summary || '',
    resolutionNote: c.resolutionNote || '',
    slaHours: c.slaHours,
    slaDueAt: c.slaDueAt,
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
    assignedAt: c.assignedAt || null,
    resolvedAt: c.resolvedAt || null,
    verificationSubmittedAt: c.verificationSubmittedAt || null,
    verifiedAt: c.verifiedAt || null,
    reopenedAt: c.reopenedAt || null,
    verificationRound: c.verificationRound || 1,
    verifiedCount: c.verifiedCount || 0,
    negativeCount: c.negativeCount || 0,
    partialCount: c.partialCount || 0,
    verificationUnderReview: Boolean(c.verificationUnderReview),
    negativeCycles: c.negativeCycles || 0,
    rejectedCount: c.rejectedCount || 0,
    reopenCount: c.reopenCount || 0,
    rejectionCount: c.rejectionCount || 0,
    verificationRequired: ctx.quorum,
    votes: (ctx.votes || []).map((v: any) => ({
      id: String(v._id),
      displayName: maskedName(v.citizen?.name),
      decision: v.decision === 'rejected' ? 'not_fixed' : v.decision,
      comment: v.comment || '',
      evidenceUrls: v.evidenceUrls || [],
      isComplainant: Boolean(v.isComplainant),
      invalidated: Boolean(v.invalidated),
      round: v.round,
      createdAt: v.createdAt,
    })),
    timeline: (ctx.history || []).map((h: any) => ({
      id: String(h._id),
      fromStatus: h.fromStatus || null,
      toStatus: h.toStatus,
      action: h.action,
      changedByName: ctx.includeActorNames
        ? h.changedByName || PUBLIC_ACTOR_LABEL[h.changedByRole] || 'System'
        : PUBLIC_ACTOR_LABEL[h.changedByRole] || 'System',
      changedByRole: h.changedByRole,
      note: ctx.includeActorNames ? h.note || '' : sanitizeTimelineNote(h.note || '', noteActors, 'public'),
      createdAt: h.createdAt,
    })),
  };
}

/** Complete complaint payload for authenticated viewers. */
export function serializeComplaintDetail(
  c: any,
  ctx: {
    viewer: AuthUser;
    votes: any[];
    history: any[];
    quorum: number;
    permissions: ComplaintPermissions;
    flags?: any[];
    verification?: any;
    eligibility?: { eligible: boolean; reason: string; message: string };
  }
) {
  const isPrivileged = ctx.viewer.role === 'admin';
  const relation = viewerRelation(ctx.viewer, c);
  const citizen = c.citizen && c.citizen.name ? c.citizen : null;
  const canSeeCitizen =
    isPrivileged ||
    ctx.viewer.role === 'officer' ||
    ctx.viewer.role === 'frontline' ||
    (citizen !== null && String(citizen._id) === ctx.viewer.id);
  const base = serializePublicComplaint(c, {
    votes: ctx.votes,
    history: ctx.history,
    quorum: ctx.quorum,
    // Owner, admin and department officers keep full names where their role
    // needs them. Non-owner citizens always get masked timeline actor labels.
    includeActorNames: relation !== 'citizen',
  });
  const actors = collectComplaintActors(c, ctx.history);
  const timeline = base.timeline.map((entry: any, index: number) => {
    const historyRow = (ctx.history || [])[index];
    return {
      ...entry,
      changedByName: actorDisplayName(historyRow, relation),
      note: sanitizeTimelineNote(historyRow?.note || '', actors, relation),
    };
  });
  return {
    ...base,
    timeline,
    complainant: canSeeCitizen && citizen
      ? {
          id: String(citizen._id),
          name: citizen.name,
          email: isPrivileged || String(citizen._id) === ctx.viewer.id ? citizen.email : undefined,
          isDemo: Boolean(citizen.isDemo),
        }
      : null,
    ai: {
      source: c.ai?.source || 'none',
      categoryName: c.ai?.categoryName || '',
      suggestedDepartment: c.ai?.suggestedDepartment || '',
      suggestedPriority: c.ai?.suggestedPriority || '',
      severity: c.ai?.severity || '',
      summary: c.ai?.summary || '',
      improvedTitle: c.ai?.improvedTitle || '',
      improvedDescription: c.ai?.improvedDescription || '',
      confidence: c.ai?.confidence ?? null,
      reasoning: c.ai?.reasoning || '',
      analyzedAt: c.ai?.analyzedAt || null,
    },
    flags:
      ctx.viewer.role === 'admin'
        ? (ctx.flags || []).map((f: any) => ({
            id: String(f._id),
            round: f.round,
            reasons: f.reasons,
            score: f.score,
            riskLevel: f.riskLevel,
            status: f.status,
            reviewNote: f.reviewNote || '',
            createdAt: f.createdAt,
          }))
        : undefined,
    permissions: ctx.permissions,
    isEligibleVoter: Boolean(ctx.eligibility?.eligible),
    eligibilityReason: ctx.eligibility?.eligible ? undefined : ctx.eligibility?.reason,
    eligibilityMessage: ctx.eligibility?.eligible ? '' : ctx.eligibility?.message || '',
    localityName: c.location?.area || '',
    officialSubmissions:
      relation === 'owner' || relation === 'admin'
        ? (c.officialSubmissions || []).map((item: any) => ({
            id: String(item._id),
            portal: item.portal,
            status: item.status,
            referenceNumber: item.referenceNumber || '',
            startedAt: item.startedAt,
            submittedAt: item.submittedAt || null,
          }))
        : undefined,
    verification: ctx.verification,
  };
}

export async function loadComplaintDetail(complaintDoc: any, viewer: AuthUser) {
  const id = complaintDoc._id;
  const settings = await getSettings();
  const [vState, history, flags, permissions] = await Promise.all([
    loadVerificationState(complaintDoc, viewer, settings),
    ComplaintHistory.find({ complaint: id }).sort({ createdAt: 1 }).lean(),
    viewer.role === 'admin'
      ? SuspiciousClosure.find({ complaint: id }).sort({ createdAt: -1 }).lean()
      : Promise.resolve([]),
    getComplaintPermissions(viewer, complaintDoc),
  ]);
  return serializeComplaintDetail(complaintDoc, {
    viewer,
    votes: vState.votes,
    history,
    quorum: settings.verificationQuorum,
    permissions,
    flags,
    verification: vState.state,
    eligibility: vState.eligibility,
  });
}

/**
 * Evaluates suspicion indicators when an officer submits a resolved complaint
 * for citizen verification. Creates a review flag for administrators when needed.
 * Flags are indicators for human review, not proof of misconduct.
 */
export async function evaluateSuspiciousClosure(complaint: ComplaintDoc): Promise<any | null> {
  const settings: PlatformSettings = await getSettings();
  const now = new Date();
  const reasons: string[] = [];
  let score = 0;

  const resolvedAt = complaint.resolvedAt || now;
  const elapsedHours = (resolvedAt.getTime() - complaint.createdAt.getTime()) / 3600000;
  if (elapsedHours < settings.suspiciousFastResolveHours) {
    const shown = elapsedHours < 1 ? `${Math.max(1, Math.round(elapsedHours * 60))} minutes` : `${elapsedHours.toFixed(1)} hours`;
    reasons.push(
      `Closed unusually quickly: work was marked complete ${shown} after the complaint was created (review threshold: ${settings.suspiciousFastResolveHours} hours).`
    );
    score += 2;
  }

  if (!complaint.images.some((img) => img.kind === 'after')) {
    reasons.push('No after-repair photograph is attached as evidence.');
    score += 2;
  }

  const note = (complaint.resolutionNote || '').trim();
  if (note.length === 0) {
    reasons.push('Resolution note is missing.');
    score += 1;
  } else if (note.length < 10) {
    reasons.push('Resolution note is very short and does not describe the work done.');
    score += 1;
  }

  if (complaint.reopenCount >= settings.suspiciousReopenThreshold) {
    reasons.push(`Complaint was reopened ${complaint.reopenCount} times before this closure.`);
    score += 2;
  }

  if (complaint.assignedOfficer) {
    const since = new Date(now.getTime() - 30 * 24 * 3600 * 1000);
    const priorFlags = await SuspiciousClosure.countDocuments({
      officer: complaint.assignedOfficer,
      createdAt: { $gte: since },
    });
    if (priorFlags >= settings.suspiciousRepeatThreshold) {
      reasons.push(
        `The assigned officer already has ${priorFlags} closure review flags from the last 30 days.`
      );
      score += 2;
    }
  }

  if (reasons.length === 0) return null;

  const existing = await SuspiciousClosure.findOne({
    complaint: complaint._id,
    round: complaint.verificationRound,
  });
  if (existing) return existing;

  const riskLevel = score >= 5 ? 'high' : score >= 3 ? 'medium' : 'low';
  try {
    const flag = await SuspiciousClosure.create({
      complaint: complaint._id,
      officer: complaint.assignedOfficer || null,
      round: complaint.verificationRound,
      reasons,
      score,
      riskLevel,
      status: 'pending',
    });

    await notifyAdmins({
      type: 'suspicious_closure',
      title: `Closure review flag (${riskLevel} risk): ${complaint.complaintId}`,
      message: `A closure submitted for "${complaint.title}" was flagged for human review. Reason: ${reasons[0]}`,
      complaint: complaint._id,
      link: '/app/admin/suspicious',
    });
    await logAudit({
      action: 'suspicious_closure_flagged',
      entityType: 'Complaint',
      entityId: String(complaint._id),
      details: { complaintId: complaint.complaintId, riskLevel, reasons, score },
    });
    return flag;
  } catch (err: any) {
    if (err?.code === 11000) {
      return SuspiciousClosure.findOne({ complaint: complaint._id, round: complaint.verificationRound });
    }
    throw err;
  }
}

/** Loads the category and department for a complaint creation request. */
export async function resolveCategoryAndDepartment(categoryId: string) {
  const category = await Category.findById(categoryId).populate('department');
  if (!category || !category.isActive) {
    throw new ApiError(400, 'Please select a valid complaint category.', 'INVALID_CATEGORY');
  }
  const department = category.department as any;
  if (!department || !department.isActive) {
    throw new ApiError(400, 'The selected category has no active department. Please choose another category.', 'INVALID_DEPARTMENT');
  }
  return { category, department };
}

export const DEPARTMENT_FIELD = 'department';
export { Department, OPEN_STATUSES, User };
