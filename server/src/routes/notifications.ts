import { Router } from 'express';
import { Notification } from '../models/Notification';
import { requireAuth } from '../middleware/auth';
import { ApiError, asyncHandler, isValidObjectId, parsePagination } from '../utils/errors';

const router = Router();
router.use(requireAuth);

function serializeNotification(n: any) {
  return {
    id: String(n._id),
    type: n.type,
    title: n.title,
    message: n.message,
    link: n.link || null,
    complaintId: n.complaint ? String(n.complaint) : null,
    read: Boolean(n.readAt),
    readAt: n.readAt || null,
    createdAt: n.createdAt,
  };
}

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const { page, limit, skip } = parsePagination(req.query as Record<string, any>, 15, 50);
    const filter: Record<string, any> = { user: req.user!.id };
    if (req.query.unreadOnly === 'true') filter.readAt = null;
    const [items, total, unreadCount] = await Promise.all([
      Notification.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      Notification.countDocuments(filter),
      Notification.countDocuments({ user: req.user!.id, readAt: null }),
    ]);
    res.json({
      items: items.map(serializeNotification),
      total,
      page,
      pages: Math.max(1, Math.ceil(total / limit)),
      unreadCount,
    });
  })
);

router.get(
  '/unread-count',
  asyncHandler(async (req, res) => {
    const unreadCount = await Notification.countDocuments({ user: req.user!.id, readAt: null });
    res.json({ unreadCount });
  })
);

router.post(
  '/read-all',
  asyncHandler(async (req, res) => {
    const result = await Notification.updateMany(
      { user: req.user!.id, readAt: null },
      { $set: { readAt: new Date() } }
    );
    res.json({ message: 'All notifications marked as read.', updated: result.modifiedCount });
  })
);

router.post(
  '/:id/read',
  asyncHandler(async (req, res) => {
    if (!isValidObjectId(req.params.id)) throw new ApiError(404, 'Notification not found.');
    const result = await Notification.updateOne(
      { _id: req.params.id, user: req.user!.id },
      { $set: { readAt: new Date() } }
    );
    if (result.matchedCount === 0) throw new ApiError(404, 'Notification not found.');
    res.json({ message: 'Notification marked as read.' });
  })
);

export default router;
