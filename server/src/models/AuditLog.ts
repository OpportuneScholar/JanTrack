import { HydratedDocument, Schema, Types, model } from 'mongoose';

export interface IAuditLog {
  _id: Types.ObjectId;
  actor?: Types.ObjectId | null;
  actorRole: string;
  action: string;
  entityType: string;
  entityId?: string;
  details?: Record<string, unknown>;
  ip?: string;
  createdAt: Date;
}

export type AuditDoc = HydratedDocument<IAuditLog>;

const auditSchema = new Schema<IAuditLog>(
  {
    actor: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    actorRole: { type: String, default: 'system' },
    action: { type: String, required: true },
    entityType: { type: String, required: true },
    entityId: { type: String },
    details: { type: Schema.Types.Mixed },
    ip: { type: String },
    createdAt: { type: Date, default: Date.now },
  },
  { versionKey: false }
);

auditSchema.index({ createdAt: -1 });
auditSchema.index({ entityType: 1, entityId: 1 });

import { scopedModel } from '../db/demoScope';

export const AuditLog = scopedModel('AuditLog', model<IAuditLog>('AuditLog', auditSchema));
