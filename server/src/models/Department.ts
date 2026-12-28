import { HydratedDocument, Schema, Types, model } from 'mongoose';

export interface IDepartment {
  _id: Types.ObjectId;
  name: string;
  code: string;
  description?: string;
  slaHours: { high: number; medium: number; low: number };
  isActive: boolean;
  isDemonstration: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export type DepartmentDoc = HydratedDocument<IDepartment>;

const departmentSchema = new Schema<IDepartment>(
  {
    name: { type: String, required: true, unique: true, trim: true, maxlength: 120 },
    code: { type: String, required: true, unique: true, uppercase: true, trim: true, maxlength: 12 },
    description: { type: String, trim: true, maxlength: 500 },
    slaHours: {
      high: { type: Number, default: 24, min: 1, max: 8760 },
      medium: { type: Number, default: 72, min: 1, max: 8760 },
      low: { type: Number, default: 168, min: 1, max: 8760 },
    },
    isActive: { type: Boolean, default: true },
    isDemonstration: { type: Boolean, default: true },
  },
  { timestamps: true }
);

import { scopedModel } from '../db/demoScope';

export const Department = scopedModel('Department', model<IDepartment>('Department', departmentSchema));
