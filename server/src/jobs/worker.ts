import { Worker, type Job } from 'bullmq';
import { createRedisConnection, useMockRedis } from '../config/redis';
import { releaseBooking } from '../services/booking.service';
import { sendBookingEmail, type EmailKind } from './emails';
import { BOOKING_QUEUE } from './queue';

async function processJob(job: Job): Promise<string> {
  if (job.name === 'email') {
    const { bookingId, kind, startAt } = job.data as { bookingId: string; kind: EmailKind; startAt?: string };
    return (await sendBookingEmail(bookingId, kind, startAt)) ? 'sent' : 'skipped';
  }
  if (job.name === 'expire-hold') {
    const released = await releaseBooking(job.data.bookingId as string, 'expired', ['pending_payment']);
    return released ? 'expired' : 'already-settled';
  }
  throw new Error(`Unknown job ${job.name}`);
}

export function startWorker(): Worker | null {
  if (useMockRedis) {
    console.warn('Redis is mocked: background jobs (reminders, hold expiry) are disabled');
    return null;
  }
  const worker = new Worker(BOOKING_QUEUE, processJob, { connection: createRedisConnection(), concurrency: 5 });
  worker.on('failed', (job, err) => console.error(`Job ${job?.name}#${job?.id} failed:`, err.message));
  console.log('Background worker started');
  return worker;
}
