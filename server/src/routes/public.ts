import { Router } from 'express';
import { Types } from 'mongoose';
import { Category } from '../models/Category';
import { Complaint } from '../models/Complaint';
import { ComplaintHistory } from '../models/ComplaintHistory';
import { Department } from '../models/Department';
import { Verification } from '../models/Verification';
import { asyncHandler, ApiError, escapeRegex, isValidObjectId, parsePagination } from '../utils/errors';
import { ACTIVE_STATUSES, OPEN_STATUSES, OVERDUE_STATUSES, STATUSES } from '../utils/constants';
import { getSettings } from '../services/settings';
import { serializePublicComplaint } from '../services/complaints';

const router = Router();

const POPULATE_PUBLIC = [
  { path: 'category', select: 'name slug' },
  { path: 'department', select: 'name code' },
  { path: 'assignedOfficer', select: 'name designation' },
];

function parseListQuery(query: Record<string, any>) {
  const { page, limit, skip } = parsePagination(query, 9, 50);
  const filter: Record<string, any> = {};
  const status = typeof query.status === 'string' && STATUSES.includes(query.status as any) ? query.status : undefined;
  if (status) filter.status = status;
  if (query.priority && ['high', 'medium', 'low'].includes(query.priority)) filter.priority = query.priority;
  if (query.category && isValidObjectId(query.category)) filter.category = new Types.ObjectId(query.category);
  if (query.department && isValidObjectId(query.department)) filter.department = new Types.ObjectId(query.department);
  if (query.pincode && typeof query.pincode === 'string') filter['location.pincode'] = query.pincode.trim();
  if (query.district && typeof query.district === 'string') {
    filter['location.district'] = new RegExp(`^${escapeRegex(query.district.trim())}$`, 'i');
  }
  if (query.q && typeof query.q === 'string' && query.q.trim()) {
    const rx = new RegExp(escapeRegex(query.q.trim()), 'i');
    filter.$or = [{ title: rx }, { description: rx }, { complaintId: rx }, { 'location.area': rx }];
  }
  const lat = Number(query.lat);
  const lng = Number(query.lng);
  const radiusKm = Math.min(50, Math.max(0.5, Number(query.radiusKm) || 5));
  if (Number.isFinite(lat) && Number.isFinite(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180 && (query.lat !== undefined && query.lng !== undefined)) {
    filter['location.geo'] = {
      $geoWithin: { $centerSphere: [[lng, lat], radiusKm / 6378.1] },
    };
  }
  const sortDir = query.sort === 'oldest' ? 1 : -1;
  return { filter, page, limit, skip, sort: { createdAt: sortDir } as Record<string, 1 | -1> };
}

router.get(
  '/stats',
  asyncHandler(async (_req, res) => {
    const now = new Date();
    const [total, demoCount, statusAgg, deptCount, catCount, categoryAgg, deptAgg, voteAgg, avgAgg, recent, overdueCount] =
      await Promise.all([
        Complaint.countDocuments(),
        Complaint.countDocuments({ isDemo: true }),
        Complaint.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
        Department.countDocuments({ isActive: true }),
        Category.countDocuments({ isActive: true }),
        Complaint.aggregate([
          { $group: { _id: '$category', count: { $sum: 1 } } },
          { $lookup: { from: 'categories', localField: '_id', foreignField: '_id', as: 'cat' } },
          { $unwind: { path: '$cat', preserveNullAndEmptyArrays: true } },
          { $project: { _id: 0, name: { $ifNull: ['$cat.name', 'Uncategorised'] }, count: 1 } },
          { $sort: { count: -1 } },
          { $limit: 8 },
        ]),
        Complaint.aggregate([
          {
            $group: {
              _id: '$department',
              count: { $sum: 1 },
              verified: { $sum: { $cond: [{ $eq: ['$status', 'citizen_verified'] }, 1, 0] } },
            },
          },
          { $lookup: { from: 'departments', localField: '_id', foreignField: '_id', as: 'dept' } },
          { $unwind: { path: '$dept', preserveNullAndEmptyArrays: true } },
          { $project: { _id: 0, name: { $ifNull: ['$dept.name', 'Unknown'] }, code: { $ifNull: ['$dept.code', ''] }, count: 1, verified: 1 } },
          { $sort: { count: -1 } },
        ]),
        Verification.aggregate([{ $group: { _id: '$decision', count: { $sum: 1 } } }]),
        Complaint.aggregate([
          { $match: { resolvedAt: { $ne: null } } },
          { $group: { _id: null, avgHours: { $avg: { $divide: [{ $subtract: ['$resolvedAt', '$createdAt'] }, 3600000] } } } },
        ]),
        Complaint.find()
          .sort({ createdAt: -1 })
          .limit(4)
          .populate(POPULATE_PUBLIC)
          .lean(),
        Complaint.countDocuments({ status: { $in: OVERDUE_STATUSES }, slaDueAt: { $lt: now } }),
      ]);

    const statusCounts: Record<string, number> = {};
    for (const s of STATUSES) statusCounts[s] = 0;
    for (const row of statusAgg) statusCounts[row._id] = row.count;

    const openCount = OPEN_STATUSES.reduce((sum, s) => sum + (statusCounts[s] || 0), 0);
    const verifiedVotes = voteAgg.find((v: any) => v._id === 'verified')?.count || 0;
    const rejectedVotes = voteAgg.find((v: any) => v._id === 'rejected')?.count || 0;

    res.json({
      totals: { all: total, demo: demoCount, live: total - demoCount },
      statusCounts,
      open: openCount,
      overdue: overdueCount,
      awaitingVerification: statusCounts.awaiting_verification,
      citizenVerified: statusCounts.citizen_verified,
      reopened: statusCounts.reopened,
      escalated: statusCounts.escalated,
      departments: deptCount,
      categories: catCount,
      verificationVotes: { verified: verifiedVotes, rejected: rejectedVotes },
      avgResolutionHours: avgAgg[0]?.avgHours ? Number(avgAgg[0].avgHours.toFixed(1)) : null,
      categoryWise: categoryAgg,
      departmentWise: deptAgg,
      recent: recent.map((c: any) => serializePublicComplaint(c, { quorum: 4 })),
      note:
        'These figures are calculated from JanTrack complaint records. Demo seed records are included and labelled as demonstration data. They are not official government statistics.',
    });
  })
);

router.get(
  '/complaints',
  asyncHandler(async (req, res) => {
    const settings = await getSettings();
    if (!settings.publicExplorerEnabled) {
      throw new ApiError(403, 'The public complaint explorer is currently turned off by the administrator.', 'EXPLORER_DISABLED');
    }
    const { filter, page, limit, skip, sort } = parseListQuery(req.query as Record<string, any>);
    const [items, total] = await Promise.all([
      Complaint.find(filter).sort(sort).skip(skip).limit(limit).populate(POPULATE_PUBLIC).lean(),
      Complaint.countDocuments(filter),
    ]);
    res.json({
      items: items.map((c: any) => serializePublicComplaint(c, { quorum: settings.verificationQuorum })),
      total,
      page,
      pages: Math.max(1, Math.ceil(total / limit)),
      limit,
      includesDemoData: true,
    });
  })
);

router.get(
  '/complaints/:id',
  asyncHandler(async (req, res) => {
    const settings = await getSettings();
    const id = req.params.id;
    const complaint = await Complaint.findOne(
      isValidObjectId(id) ? { _id: id } : { complaintId: id.toUpperCase() }
    )
      .populate(POPULATE_PUBLIC)
      .lean();
    if (!complaint) throw new ApiError(404, 'Complaint not found.', 'NOT_FOUND');
    const [votes, history] = await Promise.all([
      Verification.find({ complaint: (complaint as any)._id }).populate('citizen', 'name').sort({ createdAt: 1 }).lean(),
      ComplaintHistory.find({ complaint: (complaint as any)._id }).sort({ createdAt: 1 }).lean(),
    ]);
    res.json({
      complaint: serializePublicComplaint(complaint, {
        votes,
        history,
        quorum: settings.verificationQuorum,
        includeActorNames: false,
      }),
    });
  })
);

export { parseListQuery, POPULATE_PUBLIC, ACTIVE_STATUSES };
export default router;
