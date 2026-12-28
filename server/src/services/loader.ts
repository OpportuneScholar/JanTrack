import { Types } from 'mongoose';
import { Complaint } from '../models/Complaint';
import { AuthUser } from '../middleware/auth';
import { ApiError, isValidObjectId } from '../utils/errors';
import { loadComplaintDetail } from './complaints';

export const POPULATE_COMPLAINT = [
  { path: 'category', select: 'name slug basePriority' },
  { path: 'department', select: 'name code' },
  { path: 'assignedOfficer', select: 'name designation email' },
  { path: 'assignedStaff', select: 'name designation email' },
  { path: 'citizen', select: 'name email isDemo' },
];

export async function findComplaintByIdOrCode(idOrCode: string) {
  if (isValidObjectId(idOrCode)) return Complaint.findById(idOrCode);
  return Complaint.findOne({ complaintId: String(idOrCode).toUpperCase() });
}

export async function reloadComplaintDetail(id: string, viewer: AuthUser) {
  const doc = await Complaint.findById(id).populate(POPULATE_COMPLAINT);
  if (!doc) throw new ApiError(404, 'Complaint not found.', 'NOT_FOUND');
  return loadComplaintDetail(doc, viewer);
}

export function toObjectId(value: string): Types.ObjectId {
  return new Types.ObjectId(value);
}
