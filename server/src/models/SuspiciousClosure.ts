import { HydratedDocument, Schema, Types, model } from 'mongoose';
import type { RiskLevel, SuspiciousStatus } from '../utils/constants';

export interface ISuspiciousClosure {
  _id: Types.ObjectId;
  complaint: Types.ObjectId;
  officer?: Types.ObjectId | null;
  round: number;
  reasons: string[];
  score: number;
  riskLevel: RiskLevel;
  status: SuspiciousStatus;
  reviewNote?: string;
  reviewedBy?: Types.ObjectId | null;
  reviewedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export type SuspiciousDoc = HydratedDocument<ISuspiciousClosure>;

/**
 * A review flag. Flags are indicators for human review by administrators.
 * They are not findings or proof of misconduct.
 */
const suspiciousSchema = new Schema<ISuspiciousClosure>(
  {
    complaint: { type: Schema.Types.ObjectId, ref: 'Complaint', required: true, index: true },
    officer: { type: Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    round: { type: Number, default: 1 },
    reasons: { type: [String], required: true },
    score: { type: Number, default: 0 },
    riskLevel: { type: String, enum: ['low', 'medium', 'high'], default: 'low' },
    status: { type: String, enum: ['pending', 'under_review', 'dismissed', 'confirmed'], default: 'pending' },
    reviewNote: { type: String, maxlength: 2000 },
    reviewedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    reviewedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

suspiciousSchema.index({ complaint: 1, round: 1 }, { unique: true });
suspiciousSchema.index({ status: 1, createdAt: -1 });

import { scopedModel } from '../db/demoScope';

export const SuspiciousClosure = scopedModel('SuspiciousClosure', model<ISuspiciousClosure>('SuspiciousClosure', suspiciousSchema));
