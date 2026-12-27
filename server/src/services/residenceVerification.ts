import { Types } from 'mongoose';
import { ResidenceVerification } from '../models/ResidenceVerification';
import { User } from '../models/User';
import { ApiError } from '../utils/errors';
import { logAudit } from './audit';
import { notify, notifyAdmins } from './notifications';

export async function getResidenceStatus(userId: string) {
  const user = await User.findById(userId).select('residenceStatus address').lean();
  const history = await ResidenceVerification.find({ user: userId })
    .sort({ createdAt: -1 })
    .limit(20)
    .populate('reviewedBy', 'name')
    .lean();
  return {
    status: (user as any)?.residenceStatus || 'unverified',
    history: history.map((h: any) => ({
      id: String(h._id),
      status: h.status,
      note: h.note || '',
      decisionNote: h.decisionNote || '',
      requestedAt: h.requestedAt || h.createdAt,
      reviewedByName: h.reviewedBy?.name || null,
      reviewedAt: h.reviewedAt || null,
    })),
  };
}

/** A citizen asks an administrator for an offline residence check. No documents are uploaded. */
export async function requestResidenceCheck(userId: string, note?: string) {
  const user = await User.findById(userId);
  if (!user) throw new ApiError(404, 'User not found.', 'NOT_FOUND');
  if (user.residenceStatus === 'verified') {
    throw new ApiError(409, 'Your residence status is already verified.', 'ALREADY_VERIFIED');
  }
  if (user.residenceStatus === 'pending') {
    throw new ApiError(409, 'A residence check request is already waiting for review.', 'REQUEST_PENDING');
  }
  try {
    const row = await ResidenceVerification.create({
      user: user._id,
      status: 'pending',
      note: note ? note.slice(0, 1000) : undefined,
      requestedAt: new Date(),
    });
    user.residenceStatus = 'pending';
    await user.save();
    await notifyAdmins({
      type: 'residence_requested',
      title: 'Residence check requested',
      message: `${user.name} requested an admin-assisted residence check. This is a participation check, not a legal identity check.`,
      link: '/app/admin/residence',
    });
    await logAudit({
      actor: { id: String(user._id), role: 'citizen' },
      action: 'residence.requested',
      entityType: 'ResidenceVerification',
      entityId: String(row._id),
      details: { userId: String(user._id) },
    });
    return row;
  } catch (err: any) {
    if (err?.code === 11000) {
      throw new ApiError(409, 'A residence check request is already waiting for review.', 'REQUEST_PENDING');
    }
    throw err;
  }
}

export async function reviewResidenceRequest(
  requestId: string,
  admin: { id: string; name: string; role: string },
  action: 'approve' | 'reject' | 'revoke',
  decisionNote: string,
  req?: any
) {
  const note = (decisionNote || '').trim();
  if (note.length < 3) {
    throw new ApiError(400, 'Add a short note that explains your decision.', 'VALIDATION_ERROR');
  }
  let row: any;
  let user: any;

  if (action === 'revoke') {
    const target = await ResidenceVerification.findById(requestId);
    if (!target) throw new ApiError(404, 'Residence check not found.', 'NOT_FOUND');
    user = await User.findById(target.user);
    if (!user) throw new ApiError(404, 'User not found.', 'NOT_FOUND');
    if (user.residenceStatus !== 'verified') {
      throw new ApiError(409, 'This citizen is not currently residence-verified.', 'NOT_VERIFIED');
    }
    row = await ResidenceVerification.create({
      user: user._id,
      status: 'rejected',
      note: 'Verification revoked by administrator.',
      decisionNote: note,
      requestedAt: new Date(),
      reviewedBy: new Types.ObjectId(admin.id),
      reviewedAt: new Date(),
    });
    user.residenceStatus = 'unverified';
  } else {
    row = await ResidenceVerification.findById(requestId);
    if (!row) throw new ApiError(404, 'Residence check not found.', 'NOT_FOUND');
    if (row.status !== 'pending') {
      throw new ApiError(409, 'This residence request was already decided.', 'ALREADY_DECIDED');
    }
    user = await User.findById(row.user);
    if (!user) throw new ApiError(404, 'User not found.', 'NOT_FOUND');
    row.status = action === 'approve' ? 'verified' : 'rejected';
    row.decisionNote = note;
    row.reviewedBy = new Types.ObjectId(admin.id);
    row.reviewedAt = new Date();
    await row.save();
    user.residenceStatus = action === 'approve' ? 'verified' : 'rejected';
  }
  await user.save();

  await notify({
    userId: user._id,
    type: 'residence_update',
    title:
      action === 'approve'
        ? 'Residence check approved'
        : action === 'reject'
          ? 'Residence check not approved'
          : 'Residence verification revoked',
    message:
      action === 'approve'
        ? `Your residence status is now verified for citizen verification. Note: ${note}`
        : action === 'reject'
          ? `Your residence check was not approved. You can request again with correct details. Note: ${note}`
          : `Your residence verification was revoked. Note: ${note}`,
    link: '/app/settings',
  });
  await logAudit({
    req,
    actor: admin as any,
    action: `residence.${action}`,
    entityType: 'ResidenceVerification',
    entityId: String(row._id),
    details: { userId: String(user._id), decisionNote: note },
  });
  return row;
}
