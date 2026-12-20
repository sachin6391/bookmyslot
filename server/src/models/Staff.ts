import { Schema, model, type Types } from 'mongoose';
import { workingDaySchema, type WorkingDay } from './common';

export interface IStaff {
  _id: Types.ObjectId;
  businessId: Types.ObjectId;
  userId?: Types.ObjectId;
  name: string;
  email?: string;
  phone?: string;
  serviceIds: Types.ObjectId[];
  workingHours?: WorkingDay[]; // empty = use business hours
  isActive: boolean;
  bookingVersion: number; // bumped in every booking transaction (see booking.service)
}

const staffSchema = new Schema<IStaff>(
  {
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true, index: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User' },
    name: { type: String, required: true, trim: true },
    email: { type: String, lowercase: true, trim: true },
    phone: String,
    serviceIds: [{ type: Schema.Types.ObjectId, ref: 'Service' }],
    workingHours: { type: [workingDaySchema], default: undefined },
    isActive: { type: Boolean, default: true },
    bookingVersion: { type: Number, default: 0 },
  },
  { timestamps: true },
);

export const Staff = model<IStaff>('Staff', staffSchema);
