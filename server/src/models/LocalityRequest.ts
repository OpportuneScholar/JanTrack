import { HydratedDocument, Schema, Types, model } from 'mongoose';
import { scopedModel } from '../db/demoScope';

export interface ILocalityRequest {
  _id: Types.ObjectId;
  name: string;
  district: string;
  state: string;
  pincode?: string;
  requesterEmail: string;
  status: 'pending' | 'approved' | 'rejected';
  decisionNote?: string;
  reviewedBy?: Types.ObjectId | null;
  reviewedAt?: Date | null;
  approvedLocality?: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

export type LocalityRequestDoc = HydratedDocument<ILocalityRequest>;

const localityRequestSchema = new Schema<ILocalityRequest>(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    district: { type: String, required: true, trim: true, maxlength: 120 },
    state: { type: String, required: true, trim: true, maxlength: 120 },
    pincode: { type: String, trim: true, maxlength: 12 },
    requesterEmail: { type: String, required: true, trim: true, lowercase: true, maxlength: 120 },
    status: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'pending', index: true },
    decisionNote: { type: String, maxlength: 1000 },
    reviewedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    reviewedAt: { type: Date, default: null },
    approvedLocality: { type: Schema.Types.ObjectId, ref: 'Locality', default: null },
  },
  { timestamps: true }
);

localityRequestSchema.index({ status: 1, createdAt: -1 });
localityRequestSchema.index({ name: 1, district: 1, state: 1, status: 1 });

export const LocalityRequest = scopedModel(
  'LocalityRequest',
  model<ILocalityRequest>('LocalityRequest', localityRequestSchema)
);
