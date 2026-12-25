import { HydratedDocument, Schema, Types, model } from 'mongoose';

export interface IVerification {
  _id: Types.ObjectId;
  complaint: Types.ObjectId;
  citizen: Types.ObjectId;
  round: number;
  decision: 'verified' | 'rejected';
  comment?: string;
  isComplainant: boolean;
  createdAt: Date;
}

export type VerificationDoc = HydratedDocument<IVerification>;

const verificationSchema = new Schema<IVerification>(
  {
    complaint: { type: Schema.Types.ObjectId, ref: 'Complaint', required: true, index: true },
    citizen: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    round: { type: Number, default: 1 },
    decision: { type: String, enum: ['verified', 'rejected'], required: true },
    comment: { type: String, maxlength: 600 },
    isComplainant: { type: Boolean, default: false },
    createdAt: { type: Date, default: Date.now },
  },
  { versionKey: false }
);

// One citizen can record only one verification decision per complaint per repair round.
verificationSchema.index({ complaint: 1, citizen: 1, round: 1 }, { unique: true });
verificationSchema.index({ complaint: 1, createdAt: 1 });

export const Verification = model<IVerification>('Verification', verificationSchema);
