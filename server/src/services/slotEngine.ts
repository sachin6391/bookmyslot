import { DateTime } from 'luxon';
import type { WorkingDay } from '../models/common';

export interface Interval {
  start: Date;
  end: Date;
}

export interface SlotInput {
  date: string; // YYYY-MM-DD in the business timezone
  timezone: string;
  workingDay: WorkingDay | undefined;
  durationMin: number;
  bufferMin: number;
  intervalMin: number;
  busy: Interval[]; // existing bookings (start .. blockedUntil)
  earliestStart: Date; // now + minimum notice
}

const overlaps = (a: Interval, b: Interval) => a.start < b.end && a.end > b.start;

/**
 * Pure function: no DB access, easy to unit test.
 * Walks the working day in `intervalMin` steps and keeps start times where
 * the service fits before closing time and the staff member is free
 * (including the buffer after the appointment).
 */
export function generateSlots(input: SlotInput): Date[] {
  const { workingDay: wd } = input;
  if (!wd?.isOpen) return [];

  const open = DateTime.fromISO(`${input.date}T${wd.start}`, { zone: input.timezone });
  const close = DateTime.fromISO(`${input.date}T${wd.end}`, { zone: input.timezone });
  const slots: Date[] = [];

  for (let t = open; t.plus({ minutes: input.durationMin }) <= close; t = t.plus({ minutes: input.intervalMin })) {
    const candidate = { start: t.toJSDate(), end: t.plus({ minutes: input.durationMin + input.bufferMin }).toJSDate() };
    if (candidate.start < input.earliestStart) continue;
    if (input.busy.some((b) => overlaps(candidate, b))) continue;
    slots.push(candidate.start);
  }
  return slots;
}

/** Luxon weekday is 1 (Mon) .. 7 (Sun); we store 0 (Sun) .. 6 (Sat). */
export function weekdayOf(date: string, timezone: string): number {
  return DateTime.fromISO(date, { zone: timezone }).weekday % 7;
}

/** UTC range covering the whole local day. */
export function dayRange(date: string, timezone: string): Interval {
  const start = DateTime.fromISO(date, { zone: timezone }).startOf('day');
  return { start: start.toJSDate(), end: start.plus({ days: 1 }).toJSDate() };
}

export function todayIn(timezone: string): string {
  return DateTime.now().setZone(timezone).toISODate()!;
}

export function addDays(date: string, days: number, timezone: string): string {
  return DateTime.fromISO(date, { zone: timezone }).plus({ days }).toISODate()!;
}
