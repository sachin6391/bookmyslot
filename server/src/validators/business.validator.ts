import { z } from 'zod';
import { CATEGORIES } from '../models/Business';
import { workingHours } from './common';

const slug = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Only lowercase letters, numbers and dashes')
  .min(3)
  .max(50);

const timezone = z.string().refine((tz) => {
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}, 'Invalid timezone');

const businessFields = {
  name: z.string().trim().min(2).max(100),
  slug,
  category: z.enum(CATEGORIES),
  description: z.string().max(1000),
  phone: z.string().max(20),
  address: z.string().max(300),
  timezone,
  slotIntervalMin: z.number().int().min(5).max(120),
  minNoticeMin: z.number().int().min(0).max(7 * 24 * 60),
  bookingWindowDays: z.number().int().min(1).max(365),
  freeCancelHours: z.number().int().min(0).max(7 * 24),
  lateCancelRefundPercent: z.number().int().min(0).max(100),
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
