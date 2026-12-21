import { z } from 'zod';
import { BOOKING_STATUSES } from '../models/Booking';
import { dateString, objectId } from './common';

export const slugParam = z.object({ slug: z.string().min(1).max(60) });

export const slotsQuerySchema = z.object({
  serviceId: objectId,
  date: dateString,
  staffId: objectId.optional(),
});

export const createBookingSchema = z.object({
  serviceId: objectId,
  staffId: objectId.optional(), // omitted = any available staff member
  startAt: z.iso.datetime({ offset: true }).transform((v) => new Date(v)),
  customer: z.object({
    name: z.string().trim().min(2).max(80),
    email: z.email().toLowerCase(),
    phone: z.string().trim().max(20).optional(),
  }),
});

export const listBookingsQuerySchema = z.object({
  from: z.iso.datetime({ offset: true }).optional(),
  to: z.iso.datetime({ offset: true }).optional(),
  status: z.enum(BOOKING_STATUSES).optional(),
  staffId: objectId.optional(),
  when: z.enum(['upcoming', 'past']).optional(),
  q: z.string().trim().max(80).optional(), // customer name, email or phone
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(500).default(200),
});

export const rescheduleBookingSchema = z.object({
  startAt: z.iso.datetime({ offset: true }).transform((v) => new Date(v)),
  staffId: objectId.optional(), // omitted = keep the current staff member if free, else anyone free
});

export const rescheduleSlotsQuerySchema = z.object({
  date: dateString,
  staffId: objectId.optional(),
});

export type RescheduleBookingInput = z.infer<typeof rescheduleBookingSchema>;
export type CreateBookingInput = z.infer<typeof createBookingSchema>;
export type ListBookingsQuery = z.infer<typeof listBookingsQuerySchema>;
