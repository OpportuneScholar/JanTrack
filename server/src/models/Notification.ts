import { HydratedDocument, Schema, Types, model } from 'mongoose';

export interface INotification {
  _id: Types.ObjectId;
  user: Types.ObjectId;
  type: string;
  title: string;
  message: string;
  complaint?: Types.ObjectId | null;
  link?: string;
  readAt?: Date | null;
  dedupeKey?: string;
  createdAt: Date;
}

export type NotificationDoc = HydratedDocument<INotification>;

const notificationSchema = new Schema<INotification>(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    type: { type: String, required: true },
    title: { type: String, required: true, maxlength: 200 },
    message: { type: String, required: true, maxlength: 600 },
    complaint: { type: Schema.Types.ObjectId, ref: 'Complaint', default: null },
    link: { type: String },
    readAt: { type: Date, default: null },
    dedupeKey: { type: String },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

notificationSchema.index({ user: 1, createdAt: -1 });
notificationSchema.index({ user: 1, readAt: 1 });
notificationSchema.index({ dedupeKey: 1 }, { unique: true, sparse: true });

import { scopedModel } from '../db/demoScope';

export const Notification = scopedModel('Notification', model<INotification>('Notification', notificationSchema));
