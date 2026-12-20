import { z } from 'zod';
import { dateString, objectId, workingHours } from './common';

export const createServiceSchema = z.object({
  name: z.string().trim().min(2).max(100),
  description: z.string().max(500).optional(),
  priceInPaise: z.number().int().min(0).max(10_000_000),
  durationMin: z.number().int().min(5).max(8 * 60),
  bufferMin: z.number().int().min(0).max(120).default(0),
  isActive: z.boolean().default(true),
});
export const updateServiceSchema = createServiceSchema.partial();

export const createStaffSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.email().toLowerCase().optional(),
  phone: z.string().max(20).optional(),
  serviceIds: z.array(objectId).default([]),
  workingHours: workingHours.optional(),
  isActive: z.boolean().default(true),
  // When given, a staff login (role "staff") is created with this password.
  password: z.string().min(8).max(128).optional(),
});
export const updateStaffSchema = createStaffSchema
  .omit({ password: true })
  .partial()
  .extend({ workingHours: workingHours.nullable().optional() });

export const createHolidaySchema = z.object({
  date: dateString,
  staffId: objectId.nullable().optional(),
  reason: z.string().max(200).optional(),
});

export const holidayQuerySchema = z.object({ from: dateString.optional() });

export type CreateServiceInput = z.infer<typeof createServiceSchema>;
export type UpdateServiceInput = z.infer<typeof updateServiceSchema>;
export type CreateStaffInput = z.infer<typeof createStaffSchema>;
export type UpdateStaffInput = z.infer<typeof updateStaffSchema>;
export type CreateHolidayInput = z.infer<typeof createHolidaySchema>;
