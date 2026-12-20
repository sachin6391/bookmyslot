import { cancelBookingEmails, scheduleBookingEmails, scheduleHoldExpiry } from '../jobs/queue';
import { Booking, type IBooking } from '../models/Booking';
import { emitToBusiness } from '../sockets';

// Side effects must never break the booking itself, so errors are logged, not thrown.
async function safely(label: string, fn: () => Promise<void>) {
  try {
    await fn();
  } catch (err) {
    console.error(`[bookingEvents] ${label} failed:`, err);
  }
}

async function summary(bookingId: IBooking['_id']) {
  return Booking.findById(bookingId).populate('serviceId', 'name durationMin').populate('staffId', 'name').lean();
}

export async function onBookingPending(booking: IBooking): Promise<void> {
  await safely('schedule hold expiry', () => scheduleHoldExpiry(booking._id.toString()));
}

export async function onBookingConfirmed(booking: IBooking): Promise<void> {
  await safely('live update', async () => {
    emitToBusiness(booking.businessId.toString(), 'booking:new', await summary(booking._id));
  });
  await safely('schedule emails', () => scheduleBookingEmails(booking._id.toString(), booking.startAt));
}

export async function onBookingCancelled(booking: IBooking): Promise<void> {
  await safely('live update', async () => {
    emitToBusiness(booking.businessId.toString(), 'booking:updated', await summary(booking._id));
  });
  await safely('cancel emails', () => cancelBookingEmails(booking._id.toString(), booking.startAt));
}

export async function onBookingRescheduled(booking: IBooking, previousStartAt: Date): Promise<void> {
  await safely('live update', async () => {
    emitToBusiness(booking.businessId.toString(), 'booking:updated', await summary(booking._id));
  });
  await safely('move emails', async () => {
    await cancelBookingEmails(booking._id.toString(), previousStartAt);
    await scheduleBookingEmails(booking._id.toString(), booking.startAt, 'rescheduled');
  });
}
