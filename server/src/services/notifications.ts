import { Types } from 'mongoose';
import { Notification } from '../models/Notification';
import { User } from '../models/User';

export interface NotifyInput {
  userId: string | Types.ObjectId;
  type: string;
  title: string;
  message: string;
  complaint?: string | Types.ObjectId | null;
  link?: string;
  dedupeKey?: string;
}

export async function notify(input: NotifyInput): Promise<void> {
  try {
    const base = {
      user: input.userId,
      type: input.type,
      title: input.title.slice(0, 200),
      message: input.message.slice(0, 600),
      complaint: input.complaint || null,
      link: input.link,
    };
    if (input.dedupeKey) {
      await Notification.updateOne(
        { dedupeKey: input.dedupeKey },
        { $setOnInsert: { ...base, dedupeKey: input.dedupeKey, readAt: null } },
        { upsert: true }
      );
    } else {
      await Notification.create(base);
    }
  } catch (err: any) {
    // eslint-disable-next-line no-console
    console.error('[notify] Failed to create notification:', err?.message);
  }
}

export async function notifyMany(
  userIds: Array<string | Types.ObjectId>,
  input: Omit<NotifyInput, 'userId'>
): Promise<void> {
  const unique = Array.from(new Set(userIds.map((id) => String(id))));
  await Promise.all(unique.map((id) => notify({ ...input, userId: id })));
}

/** Notifies every active user with a given role (citizens are capped for safety). */
export async function notifyRole(
  role: 'citizen' | 'officer' | 'admin',
  input: Omit<NotifyInput, 'userId'>,
  limit = 500
): Promise<void> {
  const users = await User.find({ role, isActive: true }).select('_id').limit(limit).lean();
  await notifyMany(users.map((u) => u._id), input);
}

export async function notifyAdmins(input: Omit<NotifyInput, 'userId'>): Promise<void> {
  await notifyRole('admin', input);
}

export async function notifyDepartmentOfficers(
  departmentId: string | Types.ObjectId | null | undefined,
  input: Omit<NotifyInput, 'userId'>
): Promise<void> {
  if (!departmentId) return;
  const officers = await User.find({ role: 'officer', isActive: true, department: departmentId })
    .select('_id')
    .lean();
  await notifyMany(officers.map((o) => o._id), input);
}
