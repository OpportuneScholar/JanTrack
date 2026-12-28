import { HydratedDocument, Schema, Types, model } from 'mongoose';
import type { ComplaintStatus, EvidenceKind, Priority, Severity } from '../utils/constants';

export interface IComplaintImage {
  _id?: Types.ObjectId;
  url: string;
  publicId?: string;
  kind: EvidenceKind;
  storage: 'cloudinary' | 'local';
  uploadedBy: Types.ObjectId;
  uploadedAt: Date;
  note?: string;
}

export interface IComplaintAi {
  source: 'gemini' | 'fallback' | 'none';
  categoryName?: string;
  suggestedDepartment?: string;
  suggestedPriority?: string;
  severity?: string;
  summary?: string;
  improvedTitle?: string;
  improvedDescription?: string;
  confidence?: number;
  reasoning?: string;
  analyzedAt?: Date;
}

export interface IComplaintLocation {
  lat: number;
  lng: number;
  geo: { type: 'Point'; coordinates: [number, number] };
  address?: string;
  area?: string;
  district?: string;
  state?: string;
  pincode?: string;
  accuracy?: number;
  source?: 'gps' | 'map' | 'search' | 'manual' | 'demo';
  localityId?: Types.ObjectId | null;
}

export interface IOfficialSubmission {
  portal: 'cpgrams' | 'jansunwai_up';
  status: 'started' | 'submitted';
  referenceNumber?: string;
  startedAt: Date;
  submittedAt?: Date | null;
  submittedBy: Types.ObjectId;
}

export interface IComplaint {
  _id: Types.ObjectId;
  complaintId: string;
  title: string;
  description: string;
  citizen: Types.ObjectId;
  category: Types.ObjectId;
  department: Types.ObjectId;
  assignedOfficer?: Types.ObjectId | null;
  /** Frontline staff member assigned to do the field work. */
  assignedStaff?: Types.ObjectId | null;
  priority: Priority;
  severity: Severity;
  status: ComplaintStatus;
  isDemo: boolean;
  location: IComplaintLocation;
  images: IComplaintImage[];
  ai: IComplaintAi;
  resolutionNote?: string;
  slaHours: number;
  slaDueAt: Date;
  assignedAt?: Date | null;
  resolvedAt?: Date | null;
  verificationSubmittedAt?: Date | null;
  verifiedAt?: Date | null;
  reopenedAt?: Date | null;
  verificationRound: number;
  verifiedCount: number;
  rejectedCount: number;
  reopenCount: number;
  rejectionCount: number;
  negativeCount: number;
  partialCount: number;
  negativeCycles: number;
  verificationUnderReview: boolean;
  cycleLimitOverride: boolean;
  /** Latest completion update sent by frontline staff to the responsible officer. */
  frontlineCompletionNote?: string;
  frontlineCompletionAt?: Date | null;
  frontlineCompletionBy?: Types.ObjectId | null;
  officialSubmissions: IOfficialSubmission[];
  createdAt: Date;
  updatedAt: Date;
}

export type ComplaintDoc = HydratedDocument<IComplaint>;

const imageSchema = new Schema<IComplaintImage>(
  {
    url: { type: String, required: true },
    publicId: { type: String },
    kind: { type: String, enum: ['before', 'progress', 'after'], default: 'before' },
    storage: { type: String, enum: ['cloudinary', 'local'], default: 'local' },
    uploadedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    uploadedAt: { type: Date, default: Date.now },
    note: { type: String, maxlength: 300 },
  },
  { _id: true }
);

const aiSchema = new Schema<IComplaintAi>(
  {
    source: { type: String, enum: ['gemini', 'fallback', 'none'], default: 'none' },
    categoryName: String,
    suggestedDepartment: String,
    suggestedPriority: String,
    severity: String,
    summary: String,
    improvedTitle: String,
    improvedDescription: String,
    confidence: Number,
    reasoning: String,
    analyzedAt: Date,
  },
  { _id: false }
);

const locationSchema = new Schema<IComplaintLocation>(
  {
    lat: { type: Number, required: true, min: -90, max: 90 },
    lng: { type: Number, required: true, min: -180, max: 180 },
    geo: {
      type: { type: String, enum: ['Point'], default: 'Point' },
      coordinates: { type: [Number], required: true },
    },
    address: String,
    area: String,
    district: String,
    state: String,
    pincode: String,
    accuracy: Number,
    source: { type: String, enum: ['gps', 'map', 'search', 'manual', 'demo'], default: 'map' },
    localityId: { type: Schema.Types.ObjectId, ref: 'Locality', default: null },
  },
  { _id: false }
);

const officialSubmissionSchema = new Schema<IOfficialSubmission>(
  {
    portal: { type: String, enum: ['cpgrams', 'jansunwai_up'], required: true },
    status: { type: String, enum: ['started', 'submitted'], required: true, default: 'started' },
    referenceNumber: { type: String, trim: true, maxlength: 100 },
    startedAt: { type: Date, default: Date.now },
    submittedAt: { type: Date, default: null },
    submittedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { _id: true }
);

const complaintSchema = new Schema<IComplaint>(
  {
    complaintId: { type: String, required: true, unique: true },
    title: { type: String, required: true, trim: true, maxlength: 140 },
    description: { type: String, required: true, trim: true, maxlength: 3000 },
    citizen: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    category: { type: Schema.Types.ObjectId, ref: 'Category', required: true },
    department: { type: Schema.Types.ObjectId, ref: 'Department', required: true },
    assignedOfficer: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    assignedStaff: { type: Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    priority: { type: String, enum: ['high', 'medium', 'low'], default: 'medium', index: true },
    severity: { type: String, enum: ['minor', 'moderate', 'major', 'critical'], default: 'moderate' },
    status: {
      type: String,
      enum: [
        'submitted',
        'under_review',
        'assigned',
        'in_progress',
        'marked_resolved',
        'awaiting_verification',
        'citizen_verified',
        'reopened',
        'escalated',
      ],
      default: 'submitted',
      index: true,
    },
    isDemo: { type: Boolean, default: false },
    location: { type: locationSchema, required: true },
    images: { type: [imageSchema], default: [] },
    ai: { type: aiSchema, default: () => ({ source: 'none' }) },
    resolutionNote: { type: String, maxlength: 2000 },
    slaHours: { type: Number, required: true },
    slaDueAt: { type: Date, required: true },
    assignedAt: { type: Date, default: null },
    resolvedAt: { type: Date, default: null },
    verificationSubmittedAt: { type: Date, default: null },
    verifiedAt: { type: Date, default: null },
    reopenedAt: { type: Date, default: null },
    verificationRound: { type: Number, default: 1 },
    verifiedCount: { type: Number, default: 0 },
    rejectedCount: { type: Number, default: 0 },
    reopenCount: { type: Number, default: 0 },
    rejectionCount: { type: Number, default: 0 },
    negativeCount: { type: Number, default: 0 },
    partialCount: { type: Number, default: 0 },
    negativeCycles: { type: Number, default: 0 },
    verificationUnderReview: { type: Boolean, default: false },
    cycleLimitOverride: { type: Boolean, default: false },
    frontlineCompletionNote: { type: String, maxlength: 2000 },
    frontlineCompletionAt: { type: Date, default: null },
    frontlineCompletionBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    officialSubmissions: { type: [officialSubmissionSchema], default: [] },
  },
  { timestamps: true }
);

complaintSchema.index({ 'location.geo': '2dsphere' });
complaintSchema.index({ status: 1, createdAt: -1 });
complaintSchema.index({ department: 1, status: 1 });
complaintSchema.index({ assignedOfficer: 1, status: 1 });
complaintSchema.index({ category: 1 });
complaintSchema.index({ slaDueAt: 1 });
complaintSchema.index({ department: 1, createdAt: -1 });
complaintSchema.index({ status: 1, 'location.localityId': 1, verificationSubmittedAt: -1 });

import { scopedModel } from '../db/demoScope';

export const Complaint = scopedModel('Complaint', model<IComplaint>('Complaint', complaintSchema));
