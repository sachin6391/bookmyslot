import { Queue } from 'bullmq';
import { env } from '../config/env';
import { createRedisConnection, useMockRedis } from '../config/redis';
import type { EmailKind } from './emails';

export const BOOKING_QUEUE = 'booking-jobs';

export type BookingJob =
  | { name: 'email'; data: { bookingId: string; kind: EmailKind; startAt: string } }
  | { name: 'expire-hold'; data: { bookingId: string } };

const HOUR = 60 * 60 * 1000;
export const REMINDERS: { kind: EmailKind; before: number }[] = [
  { kind: 'reminder-24h', before: 24 * HOUR },
  { kind: 'reminder-1h', before: HOUR },
];

let queue: Queue | undefined;

/** null when Redis is mocked (tests / local dev without Redis): jobs are skipped. */
export function getBookingQueue(): Queue | null {
  if (useMockRedis) return null;
  queue ??= new Queue(BOOKING_QUEUE, {
    connection: createRedisConnection(),
    defaultJobOptions: { attempts: 3, backoff: { type: 'exponential', delay: 5000 }, removeOnComplete: 1000, removeOnFail: 5000 },
  });
  return queue;
}

// Deterministic job ids: scheduling twice never creates duplicates, and we can remove jobs on cancel.
// The start time is part of the id, so a rescheduled booking gets fresh reminders for its new time.
const emailJobId = (bookingId: string, kind: EmailKind, startAt: Date) => `${kind}-${bookingId}-${startAt.getTime()}`;

/** Which reminders still make sense: a booking made 3 hours ahead gets only the 1h reminder. */
export function reminderDelays(startAt: Date, now = Date.now()) {
  return REMINDERS.map((r) => ({ kind: r.kind, delay: startAt.getTime() - r.before - now })).filter((r) => r.delay > 0);
}

/** First email ('confirmation' or 'rescheduled') right away, then the reminders that still make sense. */
export async function scheduleBookingEmails(
  bookingId: string,
  startAt: Date,
  first: 'confirmation' | 'rescheduled' = 'confirmation',
): Promise<void> {
  const q = getBookingQueue();
  if (!q) return;
  const data = (kind: EmailKind) => ({ bookingId, kind, startAt: startAt.toISOString() });
  await q.add('email', data(first), { jobId: emailJobId(bookingId, first, startAt) });
  for (const { kind, delay } of reminderDelays(startAt)) {
    await q.add('email', data(kind), { delay, jobId: emailJobId(bookingId, kind, startAt) });
  }
}

/** Removes the reminders scheduled for this start time (the email job also re-checks before sending). */
export async function cancelBookingEmails(bookingId: string, startAt: Date): Promise<void> {
  const q = getBookingQueue();
  if (!q) return;
  await Promise.all(REMINDERS.map((r) => q.remove(emailJobId(bookingId, r.kind, startAt))));
}

/** Backup for the Redis TTL: frees the DB hold if the customer never pays. */
export async function scheduleHoldExpiry(bookingId: string): Promise<void> {
  const q = getBookingQueue();
  if (!q) return;
  await q.add('expire-hold', { bookingId }, { delay: env.SLOT_LOCK_TTL_MS + 5000, jobId: `expire-${bookingId}` });
}

export async function closeQueue(): Promise<void> {
  await queue?.close();
  queue = undefined;
}
