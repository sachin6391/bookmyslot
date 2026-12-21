import { z } from 'zod';
import { CATEGORIES } from '../models/Business';
import { phone, workingHours } from './common';

const slug = z
  .string()
  .trim()
  .toLowerCase()
  .min(3, 'Booking link must be at least 3 characters')
  .max(50, 'Booking link must be at most 50 characters')
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Only lowercase letters, numbers and single dashes');

const timezone = z.string().refine((tz) => {
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}, 'Invalid timezone');

const int = (label: string, min: number, max: number) =>
  z.number(`${label} must be a number`).int(`${label} must be a whole number`).min(min, `${label} must be at least ${min}`).max(max, `${label} must be at most ${max}`);

// Optional profile text: "" clears the field.
const businessFields = {
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(100, 'Name must be at most 100 characters'),
  slug,
  category: z.enum(CATEGORIES),
  description: z.string().trim().max(1000, 'Description must be at most 1000 characters'),
  phone: z.union([z.literal(''), phone]),
  address: z.string().trim().max(300, 'Address must be at most 300 characters'),
  timezone,
  slotIntervalMin: int('Slot interval', 5, 120),
  minNoticeMin: int('Minimum notice', 0, 7 * 24 * 60),
  bookingWindowDays: int('Booking window', 1, 365),
  freeCancelHours: int('Free-cancellation hours', 0, 7 * 24),
  lateCancelRefundPercent: int('Late refund percent', 0, 100),
  workingHours,
};

export const createBusinessSchema = z.object({
  ...businessFields,
  slug: slug.optional(),
  category: businessFields.category.default('other'),
  description: businessFields.description.optional(),
  phone: businessFields.phone.optional(),
  address: businessFields.address.optional(),
  timezone: timezone.default('Asia/Kolkata'),
  slotIntervalMin: businessFields.slotIntervalMin.optional(),
  minNoticeMin: businessFields.minNoticeMin.optional(),
  bookingWindowDays: businessFields.bookingWindowDays.optional(),
  freeCancelHours: businessFields.freeCancelHours.optional(),
  lateCancelRefundPercent: businessFields.lateCancelRefundPercent.optional(),
  workingHours: workingHours.optional(),
});

export const updateBusinessSchema = z.object(businessFields).partial();

export type CreateBusinessInput = z.infer<typeof createBusinessSchema>;
export type UpdateBusinessInput = z.infer<typeof updateBusinessSchema>;
