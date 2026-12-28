import { HydratedDocument, Schema, Types, model } from 'mongoose';
import type { Priority } from '../utils/constants';

export interface ICategory {
  _id: Types.ObjectId;
  name: string;
  slug: string;
  department: Types.ObjectId;
  description?: string;
  keywords: string[];
  basePriority: Priority;
  slaHours?: { high?: number; medium?: number; low?: number };
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export type CategoryDoc = HydratedDocument<ICategory>;

const categorySchema = new Schema<ICategory>(
  {
    name: { type: String, required: true, unique: true, trim: true, maxlength: 120 },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 140 },
    department: { type: Schema.Types.ObjectId, ref: 'Department', required: true, index: true },
    description: { type: String, trim: true, maxlength: 500 },
    keywords: { type: [String], default: [] },
    basePriority: { type: String, enum: ['high', 'medium', 'low'], default: 'medium' },
    slaHours: {
      high: { type: Number, min: 1, max: 8760 },
      medium: { type: Number, min: 1, max: 8760 },
      low: { type: Number, min: 1, max: 8760 },
    },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

import { scopedModel } from '../db/demoScope';

export const Category = scopedModel('Category', model<ICategory>('Category', categorySchema));
