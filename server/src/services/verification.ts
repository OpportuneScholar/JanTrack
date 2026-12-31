import crypto from 'crypto';
import { Types } from 'mongoose';
import { Complaint } from '../models/Complaint';
import { ComplaintHistory } from '../models/ComplaintHistory';
import { Escalation } from '../models/Escalation';
import { FeedbackReview } from '../models/FeedbackReview';
import { User } from '../models/User';
import { Verification, VerificationDoc } from '../models/Verification';
import { VerificationCycle } from '../models/VerificationCycle';
import { env } from '../config/env';
import { ApiError } from '../utils/errors';
import { sameArea } from '../utils/area';
import {
  ComplaintStatus,
  NEGATIVE_DECISIONS,
  PlatformSettings,
  VerificationDecision,
} from '../utils/constants';
import { getSettings } from './settings';
import { notify, notifyAdmins, notifyDepartmentOfficers } from './notifications';
import { logAudit } from './audit';

export function idOf(value: any): string {
  if (!value) return '';
  if (typeof value === 'string') return value;
  if (value._id) return String(value._id);
  return String(value);
}

export function normalizeDecision(raw: unknown): VerificationDecision {
  if (raw === 'rejected') return 'not_fixed'; // Legacy alias for one release.
  if (raw === 'verified' || raw === 'partially_fixed' || raw === 'not_fixed') return raw;
  throw new ApiError(400, 'Select a valid verification response.', 'VALIDATION_ERROR');
}

export function isNegativeDecision(decision: string): boolean {
  return NEGATIVE_DECISIONS.includes(decision as VerificationDecision) || decision === 'rejected';
}

/** True when the user and complaint belong to the same locality (ID first, legacy area text as fallback). */
export function sameLocality(user: any, complaint: any): boolean {
  const userLocality = idOf(user?.address?.localityId || user?.localityId);
  const complaintLocality = idOf(complaint?.location?.localityId);
  if (userLocality || complaintLocality) {
    return Boolean(userLocality && complaintLocality && userLocality === complaintLocality);
  }
  const userArea = user?.address?.area || user?.area || '';
  return Boolean(complaint?.location?.area && userArea && sameArea(userArea, complaint.location.area));
}

export interface EligibilityResult {
  eligible: boolean;
  reason: 'OK' | 'NOT_CITIZEN' | 'NOT_COMPLAINANT' | 'NOT_IN_LOCALITY' | 'INACTIVE_CITIZEN' | 'NOT_VERIFIED_RESIDENT';
  message: string;
}

/**
 * Server-side verification eligibility. Only the active citizen who created
 * the complaint may verify its repair. GPS coordinates and device location
 * are never used to establish ownership or eligibility.
 */
export function checkEligibility(
  user: any,
  complaint: any,
  settings: PlatformSettings
): EligibilityResult {
  if (!user || user.role !== 'citizen') {
    return { eligible: false, reason: 'NOT_CITIZEN', message: 'Only citizens can verify repairs.' };
  }
  if (user.isActive === false) {
    return { eligible: false, reason: 'INACTIVE_CITIZEN', message: 'Inactive accounts cannot verify repairs.' };
  }
  const owner = idOf(complaint.citizen) === idOf(user.id || user._id);
  if (!owner) {
    return {
      eligible: false,
      reason: 'NOT_COMPLAINANT',
      message: 'Only the citizen who submitted this complaint can verify its repair.',
    };
  }
  if (!sameLocality(user, complaint)) {
    return {
      eligible: false,
      reason: 'NOT_IN_LOCALITY',
      message: 'Only citizens registered in the complaint locality can verify this repair.',
    };
  }
  if (settings.verificationEligibility === 'verified' && user.residenceStatus !== 'verified') {
    return {
      eligible: false,
      reason: 'NOT_VERIFIED_RESIDENT',
      message:
        'Your locality is registered, but voting in this pilot needs an approved residence check. Request one in Settings.',
    };
  }
  return { eligible: true, reason: 'OK', message: '' };
}

export function eligibilityForViewer(
  viewer: { id: string; role: string; localityId?: string | null; area?: string; residenceStatus?: string } | null | undefined,
  complaint: any,
  settings: PlatformSettings
): EligibilityResult {
  if (!viewer) return { eligible: false, reason: 'NOT_CITIZEN', message: 'Log in as a citizen to verify.' };
  const owner = idOf(complaint.citizen) === viewer.id;
  if (viewer.role !== 'citizen') {
    return { eligible: false, reason: 'NOT_CITIZEN', message: 'Only citizens can verify repairs.' };
  }
  return checkEligibility(
    {
      id: viewer.id,
      role: viewer.role,
      isActive: true,
      address: { localityId: viewer.localityId || null, area: viewer.area || '' },
      residenceStatus: viewer.residenceStatus || 'unverified',
    },
    complaint,
    settings
  );
}

async function addSystemHistory(
  complaintId: any,
  from: ComplaintStatus | null,
  to: ComplaintStatus,
  action: string,
  note: string,
  actor: { id?: string | null; name?: string; role: 'citizen' | 'officer' | 'admin' | 'system' } = { role: 'system', name: 'JanTrack system' },
  at = new Date()
) {
  await ComplaintHistory.create({
    complaint: complaintId,
    fromStatus: from,
    toStatus: to,
    action,
    changedBy: actor.id || null,
    changedByRole: actor.role,
    changedByName: actor.name || undefined,
    note,
    createdAt: at,
  });
}

function startEndsAt(settings: PlatformSettings, from = new Date()): Date | null {
  if (!settings.verificationWindowHours || settings.verificationWindowHours <= 0) return null;
  return new Date(from.getTime() + settings.verificationWindowHours * 3600000);
}

/** Returns the open cycle for a complaint, creates one for legacy records, or throws if the round already closed. */
export async function getOrCreateOpenCycle(complaint: any, settings?: PlatformSettings) {
  const s = settings || (await getSettings());
  const existing = await VerificationCycle.findOne({ complaint: complaint._id, status: 'open' });
  if (existing) return existing;
  const sameRound = await VerificationCycle.findOne({ complaint: complaint._id, round: complaint.verificationRound });
  if (sameRound) {
    throw new ApiError(409, 'This verification round is already closed.', 'CYCLE_CLOSED');
  }
  const anyCycle = await VerificationCycle.exists({ complaint: complaint._id });
  if (anyCycle) {
    throw new ApiError(409, 'This verification round is already closed.', 'CYCLE_CLOSED');
  }
  const startedAt = complaint.verificationSubmittedAt || new Date();
  try {
    return await VerificationCycle.create({
      complaint: complaint._id,
      round: complaint.verificationRound || 1,
      status: 'open',
      startedAt,
      endsAt: startEndsAt(s, startedAt),
    });
  } catch (err: any) {
    if (err?.code === 11000) {
      const row = await VerificationCycle.findOne({ complaint: complaint._id, status: 'open' });
      if (row) return row;
      throw new ApiError(409, 'This verification round is already closed.', 'CYCLE_CLOSED');
    }
    throw err;
  }
}

/** Starts a new verification cycle when an officer submits repair evidence for verification. */
export async function startVerificationCycle(complaint: any) {
  const settings = await getSettings();
  const open = await VerificationCycle.findOne({ complaint: complaint._id, status: 'open' });
  if (open) {
    throw new ApiError(409, 'A verification cycle is already open for this complaint.', 'CYCLE_ALREADY_OPEN');
  }
  const round = complaint.verificationRound || 1;
  const existing = await VerificationCycle.findOne({ complaint: complaint._id, round });
  if (existing) {
    throw new ApiError(409, 'This verification round number was already used. Resubmit the complaint.', 'ROUND_REUSED');
  }
  const now = new Date();
  try {
    const cycle = await VerificationCycle.create({
      complaint: complaint._id,
      round,
      status: 'open',
      startedAt: now,
      endsAt: startEndsAt(settings, now),
    });
    await Complaint.updateOne(
      { _id: complaint._id },
      { $set: { verifiedCount: 0, negativeCount: 0, partialCount: 0, verificationUnderReview: false } }
    );
    return cycle;
  } catch (err: any) {
    if (err?.code === 11000) {
      throw new ApiError(409, 'A verification cycle is already open for this complaint.', 'CYCLE_ALREADY_OPEN');
    }
    throw err;
  }
}

async function closeCycle(
  cycleId: any,
  round: number,
  outcome: 'verified' | 'reopened' | 'expired' | 'admin_closed' | 'superseded',
  closeReason: string,
  closedBy: string
) {
  const counts = await Verification.aggregate([
    { $match: { complaint: cycleId.complaint, round, invalidated: { $ne: true } } },
    { $group: { _id: '$decision', count: { $sum: 1 } } },
  ]);
  const countOf = (...values: string[]) =>
    counts.filter((r: any) => values.includes(r._id)).reduce((sum: number, r: any) => sum + Number(r.count), 0);
  const verifiedCount = countOf('verified');
  const partialCount = countOf('partially_fixed');
  const negativeCount = countOf('partially_fixed', 'not_fixed', 'rejected');
  return VerificationCycle.findOneAndUpdate(
    { _id: cycleId._id, status: 'open' },
    {
      $set: {
        status: 'closed',
        endedAt: new Date(),
        outcome,
        closeReason,
        closedBy,
        verifiedCount,
        negativeCount,
        partialCount,
      },
    },
    { new: true }
  );
}

async function createReview(input: {
  complaint: any;
  round: number;
  type: 'not_fixed' | 'dispute_threshold' | 'expiry' | 'vote_burst' | 'cycle_limit';
  citizen?: any;
  comment?: string;
}) {
  const existing = await FeedbackReview.findOne({
    complaint: input.complaint._id,
    round: input.round,
    type: input.type,
    status: { $in: ['pending', 'under_review'] },
  });
  if (existing && input.type !== 'not_fixed') return existing;
  return FeedbackReview.create({
    complaint: input.complaint._id,
    round: input.round,
    type: input.type,
    citizen: input.citizen || null,
    comment: input.comment,
    status: 'pending',
  });
}

async function finalizeVerified(complaint: any, cycle: any, round: number, by: string, verifiedCount: number, settings: PlatformSettings) {
  const closed = await closeCycle(cycle, round, 'verified', 'positive_quorum', by);
  if (!closed) return null;
  const now = new Date();
  const finalized = await Complaint.findOneAndUpdate(
    { _id: complaint._id, status: 'awaiting_verification', verificationRound: round },
    { $set: { status: 'citizen_verified', verifiedAt: now, verificationUnderReview: false } },
    { new: true }
  );
  if (!finalized) return closed;
  await addSystemHistory(
    complaint._id,
    'awaiting_verification',
    'citizen_verified',
    'citizen_verified',
    `${verifiedCount} eligible citizens verified the repair (quorum: ${settings.verificationQuorum}). Complaint is now Citizen Verified.`,
    undefined,
    now
  );
  const link = `/app/complaints/${finalized._id}`;
  await notify({
    userId: finalized.citizen,
    type: 'complaint_verified',
    title: `Complaint verified by citizens: ${finalized.complaintId}`,
    message: `"${finalized.title}" is now Citizen Verified after ${verifiedCount} citizen verifications.`,
    complaint: finalized._id,
    link,
  });
  if (finalized.assignedOfficer) {
    await notify({
      userId: finalized.assignedOfficer,
      type: 'complaint_verified',
      title: `Citizen verified: ${finalized.complaintId}`,
      message: `Citizens verified the repair for "${finalized.title}".`,
      complaint: finalized._id,
      link,
    });
  }
  return closed;
}

export interface CastVoteInput {
  decision: unknown;
  comment?: string;
  evidenceUrls?: string[];
  ipHash?: string;
  userAgent?: string;
}

/**
 * Records one citizen verification vote. One vote per eligible citizen per
 * round, enforced by the unique database index. Positive quorum and negative
 * dispute threshold are evaluated independently.
 */
export async function castVote(complaintId: any, voter: any, input: CastVoteInput, req?: any) {
  const complaint = await Complaint.findById(complaintId);
  if (!complaint) throw new ApiError(404, 'Complaint not found.', 'NOT_FOUND');
  if (complaint.status !== 'awaiting_verification') {
    throw new ApiError(409, `This complaint is not open for citizen verification. Current status: ${complaint.status}.`, 'INVALID_STATUS');
  }
  const settings = await getSettings();
  const eligibility = checkEligibility(voter, complaint, settings);
  if (!eligibility.eligible) {
    throw new ApiError(403, eligibility.message, eligibility.reason === 'OK' ? 'NOT_ELIGIBLE_VOTER' : eligibility.reason);
  }
  if (settings.minVoterAccountAgeHours > 0) {
    const createdAt = voter.createdAt ? new Date(voter.createdAt).getTime() : Date.now();
    const ageHours = (Date.now() - createdAt) / 3600000;
    if (ageHours < settings.minVoterAccountAgeHours) {
      throw new ApiError(
        403,
        `New accounts cannot vote for ${settings.minVoterAccountAgeHours} hours after registration. Please try again later.`,
        'ACCOUNT_TOO_NEW'
      );
    }
  }
  const decision = normalizeDecision(input.decision);
  const comment = (input.comment || '').trim();
  const negative = isNegativeDecision(decision);
  if (negative && comment.length < 5) {
    throw new ApiError(400, 'Please add a short reason for negative feedback (at least 5 characters).', 'COMMENT_REQUIRED', {
      comment: 'Please add a short reason (at least 5 characters).',
    });
  }
  if (settings.maxVotesPerDayPerCitizen > 0) {
    const dayStart = new Date();
    dayStart.setHours(0, 0, 0, 0);
    const todayCount = await Verification.countDocuments({
      citizen: voter._id,
      invalidated: { $ne: true },
      createdAt: { $gte: dayStart },
    });
    if (todayCount >= settings.maxVotesPerDayPerCitizen) {
      throw new ApiError(429, 'You have reached the daily limit for verification responses.', 'DAILY_VOTE_LIMIT');
    }
  }

  const round = complaint.verificationRound || 1;
  const cycle = await getOrCreateOpenCycle(complaint, settings);
  if (cycle.round !== round) {
    throw new ApiError(409, 'The verification round changed. Please reload and try again.', 'CYCLE_CLOSED');
  }
  const isComplainant = idOf(complaint.citizen) === idOf(voter._id);
  let vote: VerificationDoc;
  try {
    vote = await Verification.create({
      complaint: complaint._id,
      citizen: voter._id,
      round,
      decision,
      comment: comment || undefined,
      evidenceUrls: Array.isArray(input.evidenceUrls) ? input.evidenceUrls.slice(0, 5) : [],
      isComplainant,
      ipHash: input.ipHash || undefined,
      userAgent: input.userAgent ? input.userAgent.slice(0, 300) : undefined,
    });
  } catch (err: any) {
    if (err?.code === 11000) {
      throw new ApiError(409, 'You have already given your verification for this repair round.', 'ALREADY_VOTED');
    }
    throw err;
  }

  const counterField = decision === 'verified' ? 'verifiedCount' : decision === 'partially_fixed' ? 'partialCount' : 'negativeCount';
  const cycleInc: Record<string, number> = { verifiedCount: 0, negativeCount: 0, partialCount: 0 };
  cycleInc[decision === 'verified' ? 'verifiedCount' : 'negativeCount'] = 1;
  if (decision === 'partially_fixed') cycleInc.partialCount = 1;
  const updatedCycle = await VerificationCycle.findOneAndUpdate(
    { _id: cycle._id, status: 'open' },
    { $inc: cycleInc },
    { new: true }
  );
  if (!updatedCycle) {
    await Verification.updateOne({ _id: vote._id }, { $set: { invalidated: true, invalidationReason: 'cycle_closed' } });
    throw new ApiError(409, 'This verification round is already closed.', 'CYCLE_CLOSED');
  }

  const cmpInc: Record<string, number> = { verifiedCount: 0, negativeCount: 0, partialCount: 0 };
  cmpInc[counterField] = 1;
  if (decision === 'partially_fixed') cmpInc.partialCount = 1;
  else cmpInc.negativeCount = 1;
  // Avoid double counting partial: reset explicit increments.
  const complaintInc: Record<string, number> = { verifiedCount: 0, negativeCount: 0, partialCount: 0 };
  if (decision === 'verified') complaintInc.verifiedCount = 1;
  else {
    complaintInc.negativeCount = 1;
    if (decision === 'partially_fixed') complaintInc.partialCount = 1;
  }
  const updatedComplaint = await Complaint.findOneAndUpdate(
    { _id: complaint._id, status: 'awaiting_verification', verificationRound: round },
    { $inc: complaintInc },
    { new: true }
  );
  if (!updatedComplaint) {
    await Verification.updateOne({ _id: vote._id }, { $set: { invalidated: true, invalidationReason: 'round_changed' } });
    throw new ApiError(409, 'The complaint changed while you were verifying it. Please reload and try again.', 'CYCLE_CLOSED');
  }

  const link = `/app/complaints/${complaint._id}`;
  let message = '';
  let pendingReview = false;
  let outcome: string | null = null;

  // ---- Positive quorum -----------------------------------------------------
  if (decision === 'verified') {
    const verifiedCount = updatedCycle.verifiedCount || 0;
    message = `Your verification was recorded (${verifiedCount} of ${settings.verificationQuorum} needed).`;
    if (verifiedCount >= settings.verificationQuorum) {
      const closed = await finalizeVerified(updatedComplaint, updatedCycle, round, String(voter._id), verifiedCount, settings);
      if (closed) {
        outcome = 'verified';
        message = `Thank you. The complaint is now Citizen Verified (${verifiedCount} of ${settings.verificationQuorum} citizens agreed).`;
      }
    }
  }

  // ---- Negative feedback ---------------------------------------------------
  if (negative) {
    const negativeCount = updatedCycle.negativeCount || 0;

    if (decision === 'not_fixed') {
      await createReview({ complaint: updatedComplaint, round, type: 'not_fixed', citizen: voter._id, comment });
      await notifyAdmins({
        type: 'feedback_review',
        title: `Citizen feedback needs review: ${updatedComplaint.complaintId}`,
        message: `A citizen marked the repair as not fixed for "${updatedComplaint.title}". Reason: ${comment}`,
        complaint: updatedComplaint._id,
        link: '/app/admin/reviews',
      });
    }

    if (negativeCount >= settings.negativeDisputeThreshold) {
      if (settings.negativeOutcomePolicy === 'reopen') {
        const nextNegativeCycles = (updatedComplaint.negativeCycles || 0) + 1;
        const limitReached =
          !updatedComplaint.cycleLimitOverride && nextNegativeCycles >= settings.maxVerificationCycles;
        if (limitReached) {
          const closed = await closeCycle(updatedCycle, round, 'reopened', 'cycle_limit_reached', 'system');
          if (closed) {
            await Complaint.findOneAndUpdate(
              { _id: updatedComplaint._id, status: 'awaiting_verification', verificationRound: round },
              {
                $set: {
                  status: 'escalated',
                  verificationRound: round + 1,
                  verifiedCount: 0,
                  negativeCount: 0,
                  partialCount: 0,
                  verificationUnderReview: false,
                  reopenedAt: new Date(),
                },
                $inc: { negativeCycles: 1, rejectionCount: 1, reopenCount: 1 },
              }
            );
            await addSystemHistory(
              updatedComplaint._id,
              'awaiting_verification',
              'escalated',
              'cycle_limit_reached',
              `Maximum verification cycles reached (${settings.maxVerificationCycles}). The complaint was escalated to an administrator for review.`
            );
            await Escalation.create({
              complaint: updatedComplaint._id,
              requestedBy: null,
              source: 'system',
              reason: `Maximum verification cycles reached (${settings.maxVerificationCycles}). Citizen feedback still reports that the repair is incomplete.`,
              previousStatus: 'awaiting_verification',
              status: 'pending',
            });
            await createReview({
              complaint: updatedComplaint,
              round,
              type: 'cycle_limit',
              citizen: voter._id,
              comment,
            });
            await notifyAdmins({
              type: 'cycle_limit_escalation',
              title: `Cycle limit reached: ${updatedComplaint.complaintId}`,
              message: `"${updatedComplaint.title}" reached the maximum of ${settings.maxVerificationCycles} negative verification cycles. It was escalated for admin review.`,
              complaint: updatedComplaint._id,
              link: '/app/admin/escalations',
            });
            outcome = 'escalated';
            message = 'Your feedback was recorded. This complaint reached the maximum verification cycles and was sent to an administrator for review.';
          }
        } else {
          const closed = await closeCycle(updatedCycle, round, 'reopened', 'negative_dispute_threshold', String(voter._id));
          if (closed) {
            const updated = await Complaint.findOneAndUpdate(
              { _id: updatedComplaint._id, status: 'awaiting_verification', verificationRound: round },
              {
                $set: {
                  status: 'reopened',
                  reopenedAt: new Date(),
                  verificationRound: round + 1,
                  verifiedCount: 0,
                  negativeCount: 0,
                  partialCount: 0,
                  verificationUnderReview: false,
                },
                $inc: { rejectionCount: 1, reopenCount: 1, negativeCycles: 1 },
              },
              { new: true }
            );
            if (updated) {
              outcome = 'reopened';
              await addSystemHistory(
                complaint._id,
                'awaiting_verification',
                'reopened',
                'rejected_by_citizen',
                `Citizen negative feedback reached the dispute threshold (${negativeCount} of ${settings.negativeDisputeThreshold}). Latest reason (${decision}): "${comment}"`
              );
              await notifyDepartmentOfficers(updated.department, {
                type: 'verification_rejected',
                title: `Repair rejected: ${updated.complaintId}`,
                message: `Citizen feedback reached the dispute threshold for "${updated.title}". Reason: ${comment}`,
                complaint: updated._id,
                link,
              });
              if (idOf(updated.citizen) !== idOf(voter._id)) {
                await notify({
                  userId: updated.citizen,
                  type: 'complaint_reopened',
                  title: `Complaint reopened: ${updated.complaintId}`,
                  message: `Citizen feedback reached the dispute threshold for "${updated.title}". The complaint was sent back to the department.`,
                  complaint: updated._id,
                  link,
                });
              }
              if ((updated.rejectionCount || 0) >= 2) {
                await notifyAdmins({
                  type: 'repeated_rejection',
                  title: `Repeated negative feedback: ${updated.complaintId}`,
                  message: `"${updated.title}" received negative citizen feedback in ${updated.rejectionCount} cycles. Please review.`,
                  complaint: updated._id,
                  link,
                });
              }
              message = 'Your feedback was recorded. The dispute threshold was reached and the complaint was reopened for the department.';
            }
          } else {
            outcome = 'cycle_closed';
            message = 'Your feedback was recorded. This verification round was already closed.';
          }
        }
      } else {
        // admin_review policy: keep the round open and send it to administrators.
        await Complaint.updateOne(
          { _id: updatedComplaint._id, status: 'awaiting_verification', verificationRound: round },
          { $set: { verificationUnderReview: true } }
        );
        await createReview({
          complaint: updatedComplaint,
          round,
          type: 'dispute_threshold',
          citizen: voter._id,
          comment,
        });
        await notifyAdmins({
          type: 'feedback_review',
          title: `Verification dispute needs review: ${updatedComplaint.complaintId}`,
          message: `Negative citizen feedback reached the dispute threshold (${negativeCount}) for "${updatedComplaint.title}". Latest reason: ${comment}`,
          complaint: updatedComplaint._id,
          link: '/app/admin/reviews',
        });
        pendingReview = true;
        outcome = 'admin_review';
        message = 'Your feedback was recorded. The complaint is under administrator review.';
      }
    } else {
      message = `Your feedback was recorded (${negativeCount} negative response${negativeCount === 1 ? '' : 's'}). The complaint stays open for more citizen feedback.`;
    }
  }

  // ---- Vote burst signal (does not block voting) ---------------------------
  if (settings.voteBurstThreshold > 0) {
    const since = new Date(Date.now() - 10 * 60 * 1000);
    const burst = await Verification.countDocuments({
      complaint: complaint._id,
      round,
      invalidated: { $ne: true },
      createdAt: { $gte: since },
    });
    if (burst > settings.voteBurstThreshold) {
      const existingBurst = await FeedbackReview.exists({
        complaint: complaint._id,
        round,
        type: 'vote_burst',
      });
      if (!existingBurst) {
        await createReview({ complaint: updatedComplaint, round, type: 'vote_burst', comment: `${burst} votes in 10 minutes` });
        await notifyAdmins({
          type: 'vote_burst',
          title: `Unusual voting activity: ${updatedComplaint.complaintId}`,
          message: `${burst} verification responses were recorded in 10 minutes for "${updatedComplaint.title}". This is a signal for review, not proof of misuse.`,
          complaint: updatedComplaint._id,
          link: '/app/admin/reviews',
        });
      }
    }
  }

  await logAudit({
    req,
    actor: { id: String(voter._id), role: 'citizen' },
    action: 'complaint.verified_by_citizen',
    entityType: 'Complaint',
    entityId: String(complaint._id),
    details: { complaintId: complaint.complaintId, round, decision, isComplainant, outcome, pendingReview },
  });

  return { message, pendingReview, outcome, voteId: String(vote._id) };
}

/** Notifies only the complainant; no other citizen can verify this complaint. */
export async function notifyEligibleVerifiers(complaint: any, round: number, settings?: PlatformSettings) {
  const s = settings || (await getSettings());
  const ownerId = idOf(complaint.citizen);
  const recipientIds = new Set<string>();
  if (ownerId) recipientIds.add(ownerId);

  if (s.verificationQuorum > 1) {
    const filter: Record<string, any> = { role: 'citizen', isActive: true };
    const localityId = idOf(complaint.location?.localityId);
    if (localityId) {
      filter['address.localityId'] = complaint.location.localityId;
    } else if (complaint.location?.area) {
      filter['address.area'] = new RegExp(`^\\s*${String(complaint.location.area).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i');
    } else {
      return [];
    }
    if (s.verificationEligibility === 'verified') filter.residenceStatus = 'verified';
    const citizens = await User.find(filter).select('_id').limit(200).lean();
    for (const c of citizens) recipientIds.add(String(c._id));
  }

  const voted = new Set(
    (
      await Verification.find({ complaint: complaint._id, round }).select('citizen').lean()
    ).map((v: any) => String(v.citizen))
  );
  const recipients = Array.from(recipientIds).filter((id) => !voted.has(id)).slice(0, 200);
  const link = `/app/complaints/${complaint._id}`;
  await Promise.all(
    recipients.map((userId) => {
      const isOwner = userId === ownerId;
      return notify({
        userId,
        type: 'verification_requested',
        title: isOwner
          ? `Your complaint is ready for verification: ${complaint.complaintId}`
          : `Repair ready to verify in your area: ${complaint.complaintId}`,
        message: isOwner
          ? `A repair for "${complaint.title}" is ready for your verification. Open it to verify, report a partial fix, or say it is not fixed.`
          : `A repair for a reported problem in your locality is ready for citizen verification. Open it to check the evidence and record your feedback.`,
        complaint: complaint._id,
        link,
        dedupeKey: `verification-requested:${complaint._id}:${round}:${userId}`,
      });
    })
  );
  return recipients;
}

/** Marks a vote as invalidated (never deletes it) and recalculates the open round counters. */
export async function invalidateVote(voteId: string, admin: { id: string; name: string; role: string }, reason: string, req?: any) {
  const vote = await Verification.findById(voteId);
  if (!vote) throw new ApiError(404, 'Verification response not found.', 'NOT_FOUND');
  if (vote.invalidated) throw new ApiError(409, 'This verification response is already invalidated.', 'ALREADY_INVALIDATED');
  vote.invalidated = true;
  vote.invalidatedBy = new Types.ObjectId(admin.id);
  vote.invalidatedAt = new Date();
  vote.invalidationReason = reason.slice(0, 500);
  await vote.save();

  const complaint = await Complaint.findById(vote.complaint);
  let counts = { verifiedCount: 0, negativeCount: 0, partialCount: 0 };
  const openCycle = await VerificationCycle.findOne({ complaint: vote.complaint, status: 'open' });
  if (complaint && openCycle) {
    const rows = await Verification.aggregate([
      { $match: { complaint: vote.complaint, round: vote.round, invalidated: { $ne: true } } },
      { $group: { _id: '$decision', count: { $sum: 1 } } },
    ]);
    const countOf = (...values: string[]) =>
      rows.filter((r: any) => values.includes(r._id)).reduce((sum: number, r: any) => sum + Number(r.count), 0);
    counts = {
      verifiedCount: countOf('verified'),
      negativeCount: countOf('partially_fixed', 'not_fixed', 'rejected'),
      partialCount: countOf('partially_fixed'),
    };
    await VerificationCycle.updateOne({ _id: openCycle._id }, { $set: counts });
    if (complaint.status === 'awaiting_verification' && complaint.verificationRound === vote.round) {
      await Complaint.updateOne({ _id: complaint._id }, { $set: counts });
      const settings = await getSettings();
      if (counts.verifiedCount >= settings.verificationQuorum) {
        await finalizeVerified(complaint, openCycle, vote.round, admin.id, counts.verifiedCount, settings);
      }
    }
  }
  await logAudit({
    req,
    actor: admin,
    action: 'verification.invalidated',
    entityType: 'Verification',
    entityId: String(vote._id),
    details: { complaint: String(vote.complaint), round: vote.round, reason, decision: vote.decision },
  });
  return { vote, counts };
}

/** Closes open cycles whose verification window expired. No auto-verify and no auto-reopen. */
export async function expireVerificationCycles(now = new Date()) {
  const expired = await VerificationCycle.find({
    status: 'open',
    endsAt: { $ne: null, $lt: now },
  })
    .limit(200)
    .lean();
  let closedCount = 0;
  for (const cycle of expired as any[]) {
    const closed = await closeCycle(cycle, cycle.round, 'expired', 'verification_window_expired', 'system');
    if (!closed) continue;
    closedCount += 1;
    const complaint = await Complaint.findById(cycle.complaint);
    if (!complaint) continue;
    if (complaint.status === 'awaiting_verification' && complaint.verificationRound === cycle.round) {
      await Complaint.updateOne(
        { _id: complaint._id, status: 'awaiting_verification', verificationRound: cycle.round },
        { $set: { verificationUnderReview: true } }
      );
      await addSystemHistory(
        complaint._id,
        'awaiting_verification',
        'awaiting_verification',
        'verification_window_expired',
        'The verification window ended without enough citizen responses. The complaint was sent to administrator review. It was not automatically verified or reopened.'
      );
      await createReview({
        complaint,
        round: cycle.round,
        type: 'expiry',
        comment: 'Verification window expired without a decision.',
      });
      await notifyAdmins({
        type: 'verification_expired',
        title: `Verification expired: ${complaint.complaintId}`,
        message: `Citizen verification closed without a decision for "${complaint.title}". Please review the complaint manually.`,
        complaint: complaint._id,
        link: '/app/admin/reviews',
      });
    }
  }
  return { closedCount };
}

export async function recountRound(complaintId: any, round: number) {
  const rows = await Verification.aggregate([
    { $match: { complaint: new Types.ObjectId(String(complaintId)), round, invalidated: { $ne: true } } },
    { $group: { _id: '$decision', count: { $sum: 1 } } },
  ]);
  const countOf = (...values: string[]) =>
    rows.filter((r: any) => values.includes(r._id)).reduce((sum: number, r: any) => sum + Number(r.count), 0);
  return {
    verifiedCount: countOf('verified'),
    negativeCount: countOf('partially_fixed', 'not_fixed', 'rejected'),
    partialCount: countOf('partially_fixed'),
  };
}

export function hashIp(ip: string | undefined): string {
  if (!ip) return '';
  return crypto.createHmac('sha256', env.jwtSecret).update(String(ip)).digest('hex').slice(0, 32);
}

export async function loadVerificationState(complaint: any, viewer: any, settings?: PlatformSettings) {
  const s = settings || (await getSettings());
  const [cycles, votes, eligibility] = await Promise.all([
    VerificationCycle.find({ complaint: complaint._id }).sort({ round: -1 }).lean(),
    Verification.find({ complaint: complaint._id }).populate('citizen', 'name').sort({ createdAt: 1 }).lean(),
    Promise.resolve(eligibilityForViewer(viewer, complaint, s)),
  ]);
  const open = (cycles as any[]).find((c) => c.status === 'open');
  const complaintId = idOf(complaint._id);
  const hasVoted = votes.some(
    (v: any) => idOf(v.citizen) === viewer?.id && v.round === complaint.verificationRound && !v.invalidated
  );
  return {
    eligibility,
    hasVoted,
    state: {
      round: complaint.verificationRound || 1,
      required: s.verificationQuorum,
      verifiedCount: complaint.verifiedCount || 0,
      negativeCount: complaint.negativeCount || 0,
      partialCount: complaint.partialCount || 0,
      negativeThreshold: s.negativeDisputeThreshold,
      negativeOutcomePolicy: s.negativeOutcomePolicy,
      eligibilityLevel: s.verificationEligibility,
      underReview: Boolean(complaint.verificationUnderReview),
      maxCycles: s.maxVerificationCycles,
      negativeCycles: complaint.negativeCycles || 0,
      roundsRemaining: Math.max(0, s.maxVerificationCycles - (complaint.negativeCycles || 0)),
      windowEndsAt: open?.endsAt || null,
      cycleId: open ? String(open._id) : null,
      cycles: (cycles as any[]).map((c) => ({
        id: String(c._id),
        round: c.round,
        status: c.status,
        startedAt: c.startedAt,
        endsAt: c.endsAt || null,
        endedAt: c.endedAt || null,
        verifiedCount: c.verifiedCount || 0,
        negativeCount: c.negativeCount || 0,
        partialCount: c.partialCount || 0,
        outcome: c.outcome || null,
        closeReason: c.closeReason || '',
      })),
    },
    votes,
    complaintId,
  };
}

// Re-export to avoid unused import warnings in some build setups.
export { NEGATIVE_DECISIONS };
export type { VerificationDecision };
