import { Complaint } from '../models/Complaint';
import { OPEN_STATUSES, OVERDUE_STATUSES } from '../utils/constants';
import { notify, notifyAdmins } from './notifications';
import { expireVerificationCycles } from './verification';

/**
 * Scans complaints and creates SLA notifications (approaching deadline, overdue,
 * and critical overdue for administrators). Uses daily dedupe keys.
 */
export async function runSlaChecks(): Promise<void> {
  const now = new Date();
  // Verification windows run on the same scheduler. Expiry never auto-verifies or auto-reopens.
  await expireVerificationCycles(now);
  const soon = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  const today = now.toISOString().slice(0, 10);

  const approaching = await Complaint.find({
    status: { $in: OPEN_STATUSES },
    slaDueAt: { $gt: now, $lte: soon },
    assignedOfficer: { $ne: null },
  })
    .select('_id complaintId title assignedOfficer slaDueAt priority')
    .limit(300)
    .lean();

  for (const c of approaching) {
    if (!c.assignedOfficer) continue;
    await notify({
      userId: c.assignedOfficer,
      type: 'sla_approaching',
      title: `SLA deadline approaching: ${c.complaintId}`,
      message: `"${c.title}" (${c.priority} priority) is due before ${new Date(c.slaDueAt).toISOString().slice(0, 16).replace('T', ' ')} UTC.`,
      complaint: c._id,
      link: `/app/complaints/${c._id}`,
      dedupeKey: `sla-approaching:${c._id}:${today}`,
    });
  }

  const overdue = await Complaint.find({
    status: { $in: OVERDUE_STATUSES },
    slaDueAt: { $lt: now },
  })
    .select('_id complaintId title assignedOfficer department slaDueAt priority')
    .limit(500)
    .lean();

  for (const c of overdue) {
    const hoursLate = (now.getTime() - new Date(c.slaDueAt).getTime()) / 3600000;
    if (c.assignedOfficer) {
      await notify({
        userId: c.assignedOfficer,
        type: 'sla_overdue',
        title: `Overdue complaint: ${c.complaintId}`,
        message: `"${c.title}" passed its deadline about ${Math.round(hoursLate)} hours ago. Please update the complaint.`,
        complaint: c._id,
        link: `/app/complaints/${c._id}`,
        dedupeKey: `sla-overdue:${c._id}:${today}`,
      });
      if (c.priority === 'high' && hoursLate > 24) {
        await notifyAdmins({
          type: 'critical_overdue',
          title: `Critical overdue complaint: ${c.complaintId}`,
          message: `High priority complaint "${c.title}" is overdue by about ${Math.round(hoursLate)} hours.`,
          complaint: c._id,
          link: `/app/complaints/${c._id}`,
          dedupeKey: `critical-overdue:${c._id}:${today}`,
        });
      }
    } else {
      await notifyAdmins({
        type: 'critical_overdue',
        title: `Unassigned overdue complaint: ${c.complaintId}`,
        message: `"${c.title}" is overdue and has no assigned officer.`,
        complaint: c._id,
        link: `/app/admin/complaints`,
        dedupeKey: `unassigned-overdue:${c._id}:${today}`,
      });
    }
  }
}

export function startSlaScheduler(): NodeJS.Timeout {
  const timer = setInterval(() => {
    runSlaChecks().catch((err) => {
      // eslint-disable-next-line no-console
      console.error('[sla] SLA check failed:', err?.message);
    });
  }, 10 * 60 * 1000);
  timer.unref?.();
  runSlaChecks().catch((err) => {
    // eslint-disable-next-line no-console
    console.error('[sla] Initial SLA check failed:', err?.message);
  });
  return timer;
}
