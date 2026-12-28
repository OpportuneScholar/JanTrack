import { HydratedDocument, Schema, Types, model } from 'mongoose';

export interface IResidenceVerification {
  _id: Types.ObjectId;
  user: Types.ObjectId;
  status: 'pending' | 'verified' | 'rejected';
  note?: string;
  requestedAt: Date;
  reviewedBy?: Types.ObjectId | null;
  reviewedAt?: Date | null;
  decisionNote?: string;
  createdAt: Date;
  updatedAt: Date;
}

export type ResidenceVerificationDoc = HydratedDocument<IResidenceVerification>;

/**
 * A record of the admin-assisted residence check. It is a participation check
 * inside JanTrack, not a government or legal identity verification.
 */
const residenceSchema = new Schema<IResidenceVerification>(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    status: { type: String, enum: ['pending', 'verified', 'rejected'], default: 'pending', index: true },
    note: { type: String, maxlength: 1000 },
    requestedAt: { type: Date, default: Date.now },
    reviewedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    reviewedAt: { type: Date, default: null },
    decisionNote: { type: String, maxlength: 1000 },
  },
  { timestamps: true }
);

residenceSchema.index({ user: 1, createdAt: -1 });
residenceSchema.index(
  { user: 1 },
  { unique: true, partialFilterExpression: { status: 'pending' }, name: 'one_pending_residence_request_per_user' }
);

import { scopedModel } from '../db/demoScope';

export const ResidenceVerification = scopedModel('ResidenceVerification', model<IResidenceVerification>('ResidenceVerification', residenceSchema));
