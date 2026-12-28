import { HydratedDocument, Schema, Types, model } from 'mongoose';
import type { ComplaintStatus } from '../utils/constants';

export interface IEscalation {
  _id: Types.ObjectId;
  complaint: Types.ObjectId;
  requestedBy?: Types.ObjectId | null;
  source: 'citizen' | 'system';
  reason: string;
  previousStatus: ComplaintStatus;
  status: 'pending' | 'accepted' | 'rejected';
  decisionNote?: string;
  decidedBy?: Types.ObjectId | null;
  decidedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export type EscalationDoc = HydratedDocument<IEscalation>;

const escalationSchema = new Schema<IEscalation>(
  {
    complaint: { type: Schema.Types.ObjectId, ref: 'Complaint', required: true, index: true },
    requestedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    source: { type: String, enum: ['citizen', 'system'], default: 'citizen' },
    reason: { type: String, required: true, trim: true, maxlength: 1000 },
    previousStatus: { type: String, required: true },
    status: { type: String, enum: ['pending', 'accepted', 'rejected'], default: 'pending', index: true },
    decisionNote: { type: String, maxlength: 1000 },
    decidedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    decidedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

import { scopedModel } from '../db/demoScope';

export const Escalation = scopedModel('Escalation', model<IEscalation>('Escalation', escalationSchema));
