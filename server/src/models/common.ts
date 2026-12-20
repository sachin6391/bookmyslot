import { Schema } from 'mongoose';

export interface WorkingDay {
  day: number; // 0 = Sunday ... 6 = Saturday
  isOpen: boolean;
  start: string; // "HH:mm" in business timezone
  end: string;
}

export const workingDaySchema = new Schema<WorkingDay>(
  {
    day: { type: Number, min: 0, max: 6, required: true },
    isOpen: { type: Boolean, default: true },
    start: { type: String, required: true },
    end: { type: String, required: true },
  },
  { _id: false },
);

/** Mon–Sat 09:00–18:00, Sunday closed. */
export const defaultWorkingHours = (): WorkingDay[] =>
  [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, isOpen: day !== 0, start: '09:00', end: '18:00' }));
