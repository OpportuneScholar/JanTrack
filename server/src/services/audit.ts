import { Request } from 'express';
import { AuditLog } from '../models/AuditLog';

export async function logAudit(opts: {
  req?: Request;
  actor?: { id?: string | null; role?: string | null } | null;
  action: string;
  entityType: string;
  entityId?: string;
  details?: Record<string, unknown>;
}): Promise<void> {
  try {
    await AuditLog.create({
      actor: opts.actor?.id || null,
      actorRole: opts.actor?.role || 'system',
      action: opts.action,
      entityType: opts.entityType,
      entityId: opts.entityId,
      details: opts.details,
      ip: opts.req?.ip,
    });
  } catch (err: any) {
    // eslint-disable-next-line no-console
    console.error('[audit] Failed to write audit log:', err?.message);
  }
}
