import { connectDB, disconnectDB } from './connect';
import { Complaint } from '../models/Complaint';
import { Locality } from '../models/Locality';
import { User } from '../models/User';
import { Verification } from '../models/Verification';
import { VerificationCycle } from '../models/VerificationCycle';
import { ensureDemoLocalities } from '../services/localities';
import { normalizeArea } from '../utils/area';
import { DEFAULT_SETTINGS } from '../utils/constants';
import { getSettings } from '../services/settings';

export interface MigrationSummary {
  localitiesCreated: number;
  usersMapped: number;
  usersAlreadyMapped: number;
  usersUnmapped: Array<{ email: string; area: string }>;
  complaintsMapped: number;
  complaintsAlreadyMapped: number;
  complaintsUnmapped: Array<{ complaintId: string; area: string }>;
  rejectedVotesMigrated: number;
  cyclesCreated: number;
  dryRun: boolean;
}

/**
 * Idempotent V2 locality migration.
 * - Ensures the demonstration locality list exists.
 * - Maps users and complaints to localities by exact normalized area name.
 * - Does NOT guess a locality for a user. Unmatched users are reported as
 *   unmapped/inactive and must select a locality in Settings.
 * - Maps legacy `rejected` votes to `not_fixed`.
 * - Creates one closed VerificationCycle row per old round when votes exist.
 *
 * Safe to run more than once. Use { dryRun: true } to only inspect.
 */
export async function migrateV2Locality(opts: { dryRun?: boolean } = {}): Promise<MigrationSummary> {
  const dryRun = Boolean(opts.dryRun);
  const summary: MigrationSummary = {
    localitiesCreated: 0,
    usersMapped: 0,
    usersAlreadyMapped: 0,
    usersUnmapped: [],
    complaintsMapped: 0,
    complaintsAlreadyMapped: 0,
    complaintsUnmapped: [],
    rejectedVotesMigrated: 0,
    cyclesCreated: 0,
    dryRun,
  };

  const existingLocalities = await Locality.find().lean();
  const names = new Set((existingLocalities as any[]).map((l) => `${normalizeArea(l.name)}|${normalizeArea(l.district)}|${normalizeArea(l.state)}`));
  for (const d of (await import('../services/localities')).DEMO_LOCALITIES) {
    const key = `${normalizeArea(d.name)}|${normalizeArea(d.district)}|${normalizeArea(d.state)}`;
    if (!names.has(key)) summary.localitiesCreated += 1;
  }
  if (!dryRun && summary.localitiesCreated > 0) {
    await ensureDemoLocalities(true);
  }
  const localities = dryRun
    ? existingLocalities
    : await Locality.find().lean();
  const byName = new Map<string, any>();
  for (const l of localities as any[]) byName.set(normalizeArea(l.name), l);

  const users = await User.find({ role: 'citizen' }).select('email address').lean();
  for (const u of users as any[]) {
    if (u.address?.localityId) {
      summary.usersAlreadyMapped += 1;
      continue;
    }
    const area = u.address?.area || '';
    const locality = byName.get(normalizeArea(area));
    if (!locality) {
      summary.usersUnmapped.push({ email: u.email, area });
      continue;
    }
    summary.usersMapped += 1;
    if (!dryRun) {
      await User.updateOne(
        { _id: u._id },
        {
          $set: {
            'address.localityId': locality._id,
            'address.area': locality.name,
            residenceStatus: 'unverified',
          },
        }
      );
    }
  }

  const complaints = await Complaint.find().select('complaintId location').lean();
  for (const c of complaints as any[]) {
    if (c.location?.localityId) {
      summary.complaintsAlreadyMapped += 1;
      continue;
    }
    const area = c.location?.area || '';
    const locality = byName.get(normalizeArea(area));
    if (!locality) {
      summary.complaintsUnmapped.push({ complaintId: c.complaintId, area });
      continue;
    }
    summary.complaintsMapped += 1;
    if (!dryRun) {
      await Complaint.updateOne(
        { _id: c._id },
        { $set: { 'location.localityId': locality._id, 'location.area': locality.name } }
      );
    }
  }

  const rejectedCount = await Verification.countDocuments({ decision: 'rejected' });
  summary.rejectedVotesMigrated = rejectedCount;
  if (!dryRun && rejectedCount > 0) {
    await Verification.updateMany({ decision: 'rejected' }, { $set: { decision: 'not_fixed' } });
  }

  // Backfill one closed cycle per historical round that has votes and no cycle row.
  const settings = await getSettings(true).catch(() => DEFAULT_SETTINGS as any);
  const windowHours = Number((settings as any).verificationWindowHours ?? 72);
  const groups = await Verification.aggregate([
    {
      $group: {
        _id: { complaint: '$complaint', round: '$round' },
        verifiedCount: { $sum: { $cond: [{ $eq: ['$decision', 'verified'] }, 1, 0] } },
        negativeCount: { $sum: { $cond: [{ $in: ['$decision', ['partially_fixed', 'not_fixed', 'rejected']] }, 1, 0] } },
        partialCount: { $sum: { $cond: [{ $eq: ['$decision', 'partially_fixed'] }, 1, 0] } },
        startedAt: { $min: '$createdAt' },
        endedAt: { $max: '$createdAt' },
      },
    },
  ]);
  for (const g of groups as any[]) {
    const complaint = await Complaint.findById(g._id.complaint).select('status verificationRound verificationSubmittedAt').lean();
    if (!complaint) continue;
    const exists = await VerificationCycle.exists({ complaint: g._id.complaint, round: g._id.round });
    if (exists) continue;
    // Never create a second open cycle: only the current round of an awaiting complaint is opened.
    const isOpenRound =
      (complaint as any).status === 'awaiting_verification' && Number((complaint as any).verificationRound) === Number(g._id.round);
    summary.cyclesCreated += 1;
    if (dryRun) continue;
    const startedAt = (complaint as any).verificationSubmittedAt || g.startedAt || new Date();
    if (isOpenRound) {
      const openExists = await VerificationCycle.exists({ complaint: g._id.complaint, status: 'open' });
      if (openExists) {
        await VerificationCycle.create({
          complaint: g._id.complaint,
          round: g._id.round,
          status: 'closed',
          startedAt,
          endedAt: g.endedAt,
          verifiedCount: g.verifiedCount,
          negativeCount: g.negativeCount,
          partialCount: g.partialCount,
          outcome: 'superseded',
          closeReason: 'migration_existing_round',
          closedBy: 'system',
        });
      } else {
        await VerificationCycle.create({
          complaint: g._id.complaint,
          round: g._id.round,
          status: 'open',
          startedAt,
          endsAt: windowHours > 0 ? new Date(startedAt.getTime() + windowHours * 3600000) : null,
          verifiedCount: g.verifiedCount,
          negativeCount: g.negativeCount,
          partialCount: g.partialCount,
        });
      }
    } else {
      const outcome =
        (complaint as any).status === 'citizen_verified' && g.verifiedCount > 0 ? 'verified' : 'reopened';
      await VerificationCycle.create({
        complaint: g._id.complaint,
        round: g._id.round,
        status: 'closed',
        startedAt,
        endedAt: g.endedAt,
        verifiedCount: g.verifiedCount,
        negativeCount: g.negativeCount,
        partialCount: g.partialCount,
        outcome,
        closeReason: 'migration_backfill',
        closedBy: 'system',
      });
    }
  }

  return summary;
}

async function main() {
  const dryRun = process.argv.includes('--dry-run');
  await connectDB();
  try {
    const summary = await migrateV2Locality({ dryRun });
    // eslint-disable-next-line no-console
    console.log('[migrateV2Locality] summary:', JSON.stringify(summary, null, 2));
  } finally {
    await disconnectDB();
  }
}

if (require.main === module) {
  main().catch((err) => {
    // eslint-disable-next-line no-console
    console.error('[migrateV2Locality] failed:', err?.message || err);
    process.exit(1);
  });
}
