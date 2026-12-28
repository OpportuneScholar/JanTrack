import { HydratedDocument, Schema, Types, model } from 'mongoose';

export interface ISetting {
  _id: Types.ObjectId;
  key: string;
  value: unknown;
  updatedBy?: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

export type SettingDoc = HydratedDocument<ISetting>;

const settingSchema = new Schema<ISetting>(
  {
    key: { type: String, required: true, unique: true, trim: true },
    value: { type: Schema.Types.Mixed, required: true },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

import { scopedModel } from '../db/demoScope';

export const Setting = scopedModel('Setting', model<ISetting>('Setting', settingSchema));
