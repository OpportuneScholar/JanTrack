import { HydratedDocument, Schema, Types, model } from 'mongoose';
import type { ComplaintStatus } from '../utils/constants';

export interface IComplaintHistory {
  _id: Types.ObjectId;
  complaint: Types.ObjectId;
  fromStatus: ComplaintStatus | null;
  toStatus: ComplaintStatus;
  action: string;
  changedBy?: Types.ObjectId | null;
  changedByRole: 'citizen' | 'officer' | 'frontline' | 'admin' | 'system';
  changedByName?: string;
  note?: string;
  createdAt: Date;
}

export type HistoryDoc = HydratedDocument<IComplaintHistory>;

const historySchema = new Schema<IComplaintHistory>(
  {
    complaint: { type: Schema.Types.ObjectId, ref: 'Complaint', required: true, index: true },
    fromStatus: { type: String, default: null },
    toStatus: { type: String, required: true },
    action: { type: String, required: true },
    changedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    changedByRole: { type: String, enum: ['citizen', 'officer', 'frontline', 'admin', 'system'], default: 'system' },
    changedByName: { type: String },
    note: { type: String, maxlength: 2000 },
    createdAt: { type: Date, default: Date.now },
  },
  { versionKey: false }
);

historySchema.index({ complaint: 1, createdAt: 1 });

import { scopedModel } from '../db/demoScope';

export const ComplaintHistory = scopedModel('ComplaintHistory', model<IComplaintHistory>('ComplaintHistory', historySchema));
