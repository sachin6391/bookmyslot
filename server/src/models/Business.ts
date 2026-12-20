import { Schema, model, type Types } from 'mongoose';
import { defaultWorkingHours, workingDaySchema, type WorkingDay } from './common';

export const CATEGORIES = ['salon', 'gym', 'consultant', 'other'] as const;

export interface IBusiness {
  _id: Types.ObjectId;
  ownerId: Types.ObjectId;
  name: string;
  slug: string;
  category: (typeof CATEGORIES)[number];
  description?: string;
  phone?: string;
  address?: string;
  timezone: string;
  currency: string;
  slotIntervalMin: number;
  minNoticeMin: number;
  bookingWindowDays: number;
  // Cancellation policy: full refund up to freeCancelHours before the start, after that lateCancelRefundPercent.
  freeCancelHours: number;
  lateCancelRefundPercent: number;
  workingHours: WorkingDay[];
  createdAt: Date;
  updatedAt: Date;
}

const businessSchema = new Schema<IBusiness>(
  {
    ownerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true, lowercase: true },
    category: { type: String, enum: CATEGORIES, default: 'other' },
    description: String,
    phone: String,
    address: String,
    timezone: { type: String, default: 'Asia/Kolkata' },
    currency: { type: String, default: 'INR' },
    slotIntervalMin: { type: Number, default: 15 },
    minNoticeMin: { type: Number, default: 60 },
    bookingWindowDays: { type: Number, default: 30 },
    freeCancelHours: { type: Number, default: 24 },
    lateCancelRefundPercent: { type: Number, default: 50 },
    workingHours: { type: [workingDaySchema], default: defaultWorkingHours },
  },
  { timestamps: true },
);

export const Business = model<IBusiness>('Business', businessSchema);
