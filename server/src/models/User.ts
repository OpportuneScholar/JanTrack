import { HydratedDocument, Schema, Types, model } from 'mongoose';
import type { Role } from '../utils/constants';

export type ResidenceStatus = 'unverified' | 'pending' | 'verified' | 'rejected';

export interface IAddress {
  line?: string;
  area?: string;
  district?: string;
  state?: string;
  pincode?: string;
  localityId?: Types.ObjectId | null;
}

export interface IUser {
  _id: Types.ObjectId;
  name: string;
  email: string;
  passwordHash: string;
  role: Role;
  phone?: string;
  department?: Types.ObjectId | null;
  designation?: string;
  /** Google account subject id when the account is linked to Google Sign-In. */
  googleId?: string | null;
  /** Profile picture URL supplied by Google, when available. */
  profilePicture?: string;
  address?: IAddress;
  isActive: boolean;
  isDemo: boolean;
  mustChangePassword: boolean;
  /** Monotonic version used to revoke all previously issued JWT sessions. */
  tokenVersion?: number;
  residenceStatus: ResidenceStatus;
  lastLoginAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export type UserDoc = HydratedDocument<IUser>;

const addressSchema = new Schema<IAddress>(
  {
    line: { type: String, trim: true, maxlength: 200 },
    area: { type: String, trim: true, maxlength: 120 },
    district: { type: String, trim: true, maxlength: 120 },
    state: { type: String, trim: true, maxlength: 120 },
    pincode: { type: String, trim: true, maxlength: 12 },
    localityId: { type: Schema.Types.ObjectId, ref: 'Locality', default: null },
  },
  { _id: false }
);

const userSchema = new Schema<IUser>(
  {
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 80 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ['citizen', 'officer', 'frontline', 'admin'], default: 'citizen', index: true },
    phone: { type: String, trim: true, maxlength: 20 },
    department: { type: Schema.Types.ObjectId, ref: 'Department', default: null },
    designation: { type: String, trim: true, maxlength: 100 },
    googleId: { type: String, trim: true },
    profilePicture: { type: String, trim: true, maxlength: 500 },
    address: { type: addressSchema, default: {} },
    isActive: { type: Boolean, default: true },
    isDemo: { type: Boolean, default: false },
    mustChangePassword: { type: Boolean, default: false },
    tokenVersion: { type: Number, default: 0, min: 0 },
    residenceStatus: {
      type: String,
      enum: ['unverified', 'pending', 'verified', 'rejected'],
      default: 'unverified',
    },
    lastLoginAt: { type: Date, default: null },
  },
  { timestamps: true }
);

userSchema.index({ role: 1, department: 1, isActive: 1 });
userSchema.index({ googleId: 1 }, { unique: true, sparse: true });
userSchema.index({ 'address.localityId': 1, role: 1, isActive: 1 });

import { scopedModel } from '../db/demoScope';

export const User = scopedModel('User', model<IUser>('User', userSchema));

export function publicUser(u: IUser | UserDoc | Record<string, any>) {
  const dept = u.department as any;
  return {
    id: String(u._id || (u as any).id),
    name: u.name,
    email: u.email,
    role: u.role,
    phone: u.phone || '',
    department:
      dept && typeof dept === 'object' && dept._id
        ? { id: String(dept._id), name: dept.name, code: dept.code }
        : dept
          ? String(dept)
          : null,
    designation: u.designation || '',
    profilePicture: u.profilePicture || '',
    address: u.address || {},
    isActive: u.isActive,
    isDemo: Boolean(u.isDemo),
    mustChangePassword: Boolean(u.mustChangePassword),
    residenceStatus: u.residenceStatus || 'unverified',
    lastLoginAt: u.lastLoginAt || null,
    createdAt: u.createdAt,
  };
}

/** Masks a citizen name for public verification records: "Ravi Kumar" -> "Ravi K." */
export function maskedName(name: string | undefined | null): string {
  if (!name) return 'Citizen';
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0];
  return `${parts[0]} ${parts[parts.length - 1][0].toUpperCase()}.`;
}
