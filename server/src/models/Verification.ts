import { HydratedDocument, Schema, Types, model } from 'mongoose';

export interface IVerification {
  _id: Types.ObjectId;
  complaint: Types.ObjectId;
  citizen: Types.ObjectId;
  round: number;
  /** `rejected` is kept as a legacy alias for `not_fixed` and is never written by new code. */
  decision: 'verified' | 'partially_fixed' | 'not_fixed' | 'rejected';
  comment?: string;
  evidenceUrls: string[];
  isComplainant: boolean;
  ipHash?: string;
  userAgent?: string;
  invalidated: boolean;
  invalidatedBy?: Types.ObjectId | null;
  invalidatedAt?: Date | null;
  invalidationReason?: string;
  createdAt: Date;
}

export type VerificationDoc = HydratedDocument<IVerification>;

const verificationSchema = new Schema<IVerification>(
  {
    complaint: { type: Schema.Types.ObjectId, ref: 'Complaint', required: true, index: true },
    citizen: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    round: { type: Number, default: 1 },
    decision: {
      type: String,
      enum: ['verified', 'partially_fixed', 'not_fixed', 'rejected'],
      required: true,
    },
    comment: { type: String, maxlength: 600 },
    evidenceUrls: { type: [String], default: [] },
    isComplainant: { type: Boolean, default: false },
    ipHash: { type: String },
    userAgent: { type: String, maxlength: 300 },
    invalidated: { type: Boolean, default: false },
    invalidatedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    invalidatedAt: { type: Date, default: null },
    invalidationReason: { type: String, maxlength: 500 },
    createdAt: { type: Date, default: Date.now },
  },
  { versionKey: false }
);

// One citizen can record only one verification decision per complaint per repair round.
verificationSchema.index({ complaint: 1, citizen: 1, round: 1 }, { unique: true });
verificationSchema.index({ complaint: 1, round: 1, decision: 1 });
verificationSchema.index({ citizen: 1, createdAt: 1 });
verificationSchema.index({ complaint: 1, createdAt: 1 });

import { scopedModel } from '../db/demoScope';

export const Verification = scopedModel('Verification', model<IVerification>('Verification', verificationSchema));
