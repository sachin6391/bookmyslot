import { isValidObjectId } from 'mongoose';
import { z } from 'zod';

export const objectId = z.string().refine((v) => isValidObjectId(v), 'Invalid id');
export const idParam = z.object({ id: objectId });

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:mm');
/** A real calendar date as YYYY-MM-DD (rejects 2026-02-30). */
export const dateString = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD')
  .refine((v) => {
    const d = new Date(`${v}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
  }, 'Not a valid date');

export const workingDay = z
  .object({ day: z.number().int().min(0).max(6), isOpen: z.boolean(), start: time, end: time })
  .refine((d) => !d.isOpen || d.start < d.end, 'Closing time must be after opening time');

export const workingHours = z
  .array(workingDay)
  .length(7)
  .refine((days) => new Set(days.map((d) => d.day)).size === 7, 'Each weekday must appear once');

// ---- Shared field rules: the client mirrors these in client/src/lib/validation.ts ----

/** Trimmed text; empty strings become undefined so optional fields can be cleared. */
export const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Use at most ${max} characters`)
    .optional()
    .transform((v) => (v === '' ? undefined : v));

export const personName = z
  .string()
  .trim()
  .min(2, 'Name must be at least 2 characters')
  .max(80, 'Name must be at most 80 characters')
  .regex(/\p{L}/u, 'Name must contain letters');

export const email = z
  .string()
  .trim()
  .toLowerCase()
  .max(254, 'Email is too long')
  .pipe(z.email('Enter a valid email address'));

/** 7–15 digits, optional leading +, spaces and dashes allowed ("+91 98765 43210"). */
export const PHONE_RE = /^\+?[0-9][0-9 -]{5,18}[0-9]$/;
export const phone = z
  .string()
  .trim()
  .max(20, 'Phone number is too long')
  .refine((v) => PHONE_RE.test(v) && v.replace(/\D/g, '').length >= 7 && v.replace(/\D/g, '').length <= 15, 'Enter a valid phone number');
/** Optional phone: "" or missing means none. */
export const optionalPhone = z
  .union([z.literal(''), phone])
  .optional()
  .transform((v) => (v === '' ? undefined : v));

export const password = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(128, 'Password must be at most 128 characters')
  .regex(/[A-Za-z]/, 'Password must contain a letter')
  .regex(/[0-9]/, 'Password must contain a number');
