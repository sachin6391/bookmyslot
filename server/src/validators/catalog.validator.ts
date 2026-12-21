import { z } from 'zod';
import { dateString, email, objectId, optionalPhone, optionalText, password, personName, workingHours } from './common';

export const createServiceSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(100, 'Name must be at most 100 characters'),
  description: z.string().trim().max(500, 'Description must be at most 500 characters').optional(), // "" clears it
  // Razorpay's smallest order is ₹1, so a paid service must cost at least 100 paise.
  priceInPaise: z
    .number()
    .int('Price must be in whole paise')
    .min(0, 'Price cannot be negative')
    .max(10_000_000, 'Price must be at most ₹1,00,000')
    .refine((p) => p === 0 || p >= 100, 'A paid service must cost at least ₹1 (use 0 for free)'),
  durationMin: z.number().int().min(5, 'Duration must be at least 5 minutes').max(8 * 60, 'Duration must be at most 8 hours'),
  bufferMin: z.number().int().min(0, 'Buffer cannot be negative').max(120, 'Buffer must be at most 120 minutes').default(0),
  isActive: z.boolean().default(true),
});
export const updateServiceSchema = createServiceSchema.partial();

const staffFields = z.object({
  name: personName,
  email: z.union([z.literal(''), email]).optional().transform((v) => (v === '' ? undefined : v)),
  phone: optionalPhone,
  serviceIds: z.array(objectId).max(100).default([]).transform((ids) => [...new Set(ids)]),
  workingHours: workingHours.optional(),
  isActive: z.boolean().default(true),
  // When given, a staff login (role "staff") is created with this password.
  password: password.optional(),
});

export const createStaffSchema = staffFields.refine((s) => !s.password || s.email, {
  message: 'An email is needed for a staff login',
  path: ['email'],
});
export const updateStaffSchema = staffFields
  .omit({ password: true })
  .partial()
  .extend({ workingHours: workingHours.nullable().optional() });

export const createHolidaySchema = z.object({
  date: dateString,
  staffId: objectId.nullable().optional(),
  reason: optionalText(200),
});

export const holidayQuerySchema = z.object({ from: dateString.optional() });

export type CreateServiceInput = z.infer<typeof createServiceSchema>;
export type UpdateServiceInput = z.infer<typeof updateServiceSchema>;
export type CreateStaffInput = z.infer<typeof createStaffSchema>;
export type UpdateStaffInput = z.infer<typeof updateStaffSchema>;
export type CreateHolidayInput = z.infer<typeof createHolidaySchema>;
