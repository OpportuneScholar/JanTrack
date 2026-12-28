import { HydratedDocument, Schema, Types, model } from 'mongoose';

export type FeedbackReviewType = 'not_fixed' | 'dispute_threshold' | 'expiry' | 'vote_burst' | 'cycle_limit';
export type FeedbackReviewStatus = 'pending' | 'under_review' | 'dismissed' | 'reopened' | 'confirmed';

export interface IFeedbackReview {
  _id: Types.ObjectId;
  complaint: Types.ObjectId;
  round: number;
  type: FeedbackReviewType;
  citizen?: Types.ObjectId | null;
  comment?: string;
  status: FeedbackReviewStatus;
  reviewNote?: string;
  reviewedBy?: Types.ObjectId | null;
  reviewedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export type FeedbackReviewDoc = HydratedDocument<IFeedbackReview>;

const feedbackReviewSchema = new Schema<IFeedbackReview>(
  {
    complaint: { type: Schema.Types.ObjectId, ref: 'Complaint', required: true, index: true },
    round: { type: Number, default: 1 },
    type: {
      type: String,
      enum: ['not_fixed', 'dispute_threshold', 'expiry', 'vote_burst', 'cycle_limit'],
      required: true,
    },
    citizen: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    comment: { type: String, maxlength: 1000 },
    status: { type: String, enum: ['pending', 'under_review', 'dismissed', 'reopened', 'confirmed'], default: 'pending', index: true },
    reviewNote: { type: String, maxlength: 2000 },
    reviewedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    reviewedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

feedbackReviewSchema.index({ complaint: 1, round: 1 });
feedbackReviewSchema.index({ status: 1, createdAt: -1 });

import { scopedModel } from '../db/demoScope';

export const FeedbackReview = scopedModel('FeedbackReview', model<IFeedbackReview>('FeedbackReview', feedbackReviewSchema));
