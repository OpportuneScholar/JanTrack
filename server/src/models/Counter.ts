import { Schema, model } from 'mongoose';

export interface ICounter {
  key: string;
  seq: number;
}

const counterSchema = new Schema<ICounter>({
  key: { type: String, required: true, unique: true },
  seq: { type: Number, default: 0 },
});

import { scopedModel } from '../db/demoScope';

export const Counter = scopedModel('Counter', model<ICounter>('Counter', counterSchema));
