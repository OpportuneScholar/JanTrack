import { HydratedDocument, Schema, Types, model } from 'mongoose';

export interface ILocality {
  _id: Types.ObjectId;
  name: string;
  district: string;
  tehsil: string;
  state: string;
  pincodes: string[];
  center: { type: 'Point'; coordinates: [number, number] };
  boundary?: { type: 'Polygon'; coordinates: number[][][] } | null;
  isActive: boolean;
  isDemo: boolean;
  kind: 'locality' | 'subdistrict';
  lgdCode?: string;
  createdAt: Date;
  updatedAt: Date;
}

export type LocalityDoc = HydratedDocument<ILocality>;

const localitySchema = new Schema<ILocality>(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    district: { type: String, trim: true, maxlength: 120, default: '' },
    tehsil: { type: String, trim: true, maxlength: 120, default: '' },
    state: { type: String, trim: true, maxlength: 120, default: '' },
    pincodes: { type: [String], default: [] },
    center: {
      type: { type: String, enum: ['Point'], default: 'Point' },
      coordinates: { type: [Number], default: [0, 0] },
    },
    boundary: { type: Schema.Types.Mixed, default: null },
    isActive: { type: Boolean, default: true, index: true },
    isDemo: { type: Boolean, default: false },
    kind: { type: String, enum: ['locality', 'subdistrict'], default: 'locality', index: true },
    lgdCode: { type: String, trim: true, maxlength: 12 },
  },
  { timestamps: true }
);

localitySchema.index({ name: 1, district: 1, state: 1 }, { unique: true, partialFilterExpression: { kind: 'locality' } });
localitySchema.index({ center: '2dsphere' });
localitySchema.index({ lgdCode: 1 }, { unique: true, sparse: true });

import { scopedModel } from '../db/demoScope';

export const Locality = scopedModel('Locality', model<ILocality>('Locality', localitySchema));
