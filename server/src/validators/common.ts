import { isValidObjectId } from 'mongoose';
import { z } from 'zod';

export const objectId = z.string().refine((v) => isValidObjectId(v), 'Invalid id');
export const idParam = z.object({ id: objectId });

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:mm');
export const dateString = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');

export const workingDay = z
  .object({ day: z.number().int().min(0).max(6), isOpen: z.boolean(), start: time, end: time })
  .refine((d) => !d.isOpen || d.start < d.end, 'start must be before end');

export const workingHours = z
  .array(workingDay)
  .length(7)
  .refine((days) => new Set(days.map((d) => d.day)).size === 7, 'Each weekday must appear once');
