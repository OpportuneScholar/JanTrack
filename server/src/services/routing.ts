import { Types } from 'mongoose';
import { Complaint } from '../models/Complaint';
import { User } from '../models/User';
import { DEFAULT_SLA_HOURS, OPEN_STATUSES, Priority } from '../utils/constants';

/**
 * Picks the active officer in a department with the fewest open complaints
 * (workload-aware assignment). Returns null when the department has no active officer.
 */
export async function pickOfficerForDepartment(
  departmentId: string | Types.ObjectId | null | undefined
): Promise<{ _id: Types.ObjectId; name: string } | null> {
  if (!departmentId) return null;
  const deptId = new Types.ObjectId(String(departmentId));
  const officers = await User.find({ role: 'officer', isActive: true, department: deptId })
    .select('_id name')
    .lean();
  if (officers.length === 0) return null;

  const counts = await Complaint.aggregate([
    {
      $match: {
        department: deptId,
        assignedOfficer: { $ne: null },
        status: { $in: [...OPEN_STATUSES, 'awaiting_verification'] },
      },
    },
    { $group: { _id: '$assignedOfficer', count: { $sum: 1 } } },
  ]);
  const load = new Map<string, number>(counts.map((c: any) => [String(c._id), Number(c.count)]));
  officers.sort((a, b) => (load.get(String(a._id)) ?? 0) - (load.get(String(b._id)) ?? 0));
  return officers[0] as { _id: Types.ObjectId; name: string };
}

/** SLA hours come from the category override, then the department, then platform defaults. */
export function computeSla(
  department: { slaHours?: Partial<Record<Priority, number>> } | null | undefined,
  category: { slaHours?: Partial<Record<Priority, number>> } | null | undefined,
  priority: Priority
): { hours: number; dueAt: Date } {
  const hours =
    Number(category?.slaHours?.[priority]) ||
    Number(department?.slaHours?.[priority]) ||
    DEFAULT_SLA_HOURS[priority];
  return { hours, dueAt: new Date(Date.now() + hours * 60 * 60 * 1000) };
}
