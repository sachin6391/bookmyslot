import { Schema, model, type Types } from 'mongoose';

export interface IHoliday {
  _id: Types.ObjectId;
  businessId: Types.ObjectId;
  staffId?: Types.ObjectId | null; // null = whole business closed
  date: string; // "YYYY-MM-DD" in business timezone
  reason?: string;
}

const holidaySchema = new Schema<IHoliday>(
  {
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true },
    staffId: { type: Schema.Types.ObjectId, ref: 'Staff', default: null },
    date: { type: String, required: true },
    reason: String,
  },
  { timestamps: true },
);

holidaySchema.index({ businessId: 1, staffId: 1, date: 1 }, { unique: true });

export const Holiday = model<IHoliday>('Holiday', holidaySchema);
