import { DateTime } from 'luxon';
import { Booking } from '../models/Booking';
import type { IBusiness } from '../models/Business';
import type { IService } from '../models/Service';
import type { IStaff } from '../models/Staff';
import { sendEmail } from '../utils/mailer';

export type EmailKind = 'confirmation' | 'rescheduled' | 'reminder-24h' | 'reminder-1h';

const subjects: Record<EmailKind, string> = {
  confirmation: 'Your booking is confirmed',
  rescheduled: 'Your booking has been moved',
  'reminder-24h': 'Reminder: your appointment is tomorrow',
  'reminder-1h': 'Reminder: your appointment is in 1 hour',
};

export function renderBookingEmail(
  kind: EmailKind,
  data: { customerName: string; businessName: string; serviceName: string; staffName: string; when: string },
): string {
  return `
    <p>Hi ${data.customerName},</p>
    <p>${subjects[kind]}.</p>
    <p><strong>${data.serviceName}</strong> with ${data.staffName} at <strong>${data.businessName}</strong><br/>
    ${data.when}</p>
    <p>See you soon!</p>`;
}

/**
 * Sends the email only if the booking is still confirmed (it may have been cancelled since scheduling)
 * and, when the job was made for a specific start time, still at that time (it may have been rescheduled).
 */
export async function sendBookingEmail(bookingId: string, kind: EmailKind, forStartAt?: string): Promise<boolean> {
  const booking = await Booking.findById(bookingId)
    .populate<{ businessId: IBusiness }>('businessId', 'name timezone')
    .populate<{ serviceId: IService }>('serviceId', 'name')
    .populate<{ staffId: IStaff }>('staffId', 'name');
  if (!booking || booking.status !== 'confirmed') return false;
  if (forStartAt && booking.startAt.toISOString() !== forStartAt) return false;

  const when = DateTime.fromJSDate(booking.startAt, { zone: booking.businessId.timezone }).toFormat(
    "cccc, d LLL yyyy 'at' h:mm a",
  );
  const html = renderBookingEmail(kind, {
    customerName: booking.customer.name,
    businessName: booking.businessId.name,
    serviceName: booking.serviceId.name,
    staffName: booking.staffId.name,
    when,
  });
  await sendEmail(booking.customer.email, subjects[kind], html);
  return true;
}
