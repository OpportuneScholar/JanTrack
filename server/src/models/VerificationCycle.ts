import { HydratedDocument, Schema, Types, model } from 'mongoose';

export type CycleOutcome = 'verified' | 'reopened' | 'expired' | 'admin_closed' | 'superseded';

export interface IVerificationCycle {
  _id: Types.ObjectId;
  complaint: Types.ObjectId;
  round: number;
  status: 'open' | 'closed';
  startedAt: Date;
  endsAt?: Date | null;
  endedAt?: Date | null;
  verifiedCount: number;
  negativeCount: number;
  partialCount: number;
  outcome?: CycleOutcome | null;
  closeReason?: string;
  closedBy?: string;
  createdAt: Date;
  updatedAt: Date;
}

export type VerificationCycleDoc = HydratedDocument<IVerificationCycle>;

const cycleSchema = new Schema<IVerificationCycle>(
  {
    complaint: { type: Schema.Types.ObjectId, ref: 'Complaint', required: true, index: true },
    round: { type: Number, required: true },
    status: { type: String, enum: ['open', 'closed'], default: 'open', index: true },
    startedAt: { type: Date, default: Date.now },
    endsAt: { type: Date, default: null },
    endedAt: { type: Date, default: null },
    verifiedCount: { type: Number, default: 0 },
    negativeCount: { type: Number, default: 0 },
    partialCount: { type: Number, default: 0 },
    outcome: { type: String, enum: ['verified', 'reopened', 'expired', 'admin_closed', 'superseded', null], default: null },
    closeReason: { type: String },
    closedBy: { type: String },
  },
  { timestamps: true }
);

cycleSchema.index({ complaint: 1, round: 1 }, { unique: true });
// Only one open verification cycle per complaint.
cycleSchema.index(
  { complaint: 1 },
  { unique: true, partialFilterExpression: { status: 'open' }, name: 'one_open_cycle_per_complaint' }
);
cycleSchema.index({ status: 1, endsAt: 1 });

import { scopedModel } from '../db/demoScope';

export const VerificationCycle = scopedModel('VerificationCycle', model<IVerificationCycle>('VerificationCycle', cycleSchema));
