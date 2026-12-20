import type { Types } from 'mongoose';
import { Booking } from '../models/Booking';
import { Business, type IBusiness } from '../models/Business';
import { Holiday } from '../models/Holiday';
import { Service, type IService } from '../models/Service';
import { Staff, type IStaff } from '../models/Staff';
import { ApiError } from '../utils/ApiError';
import { addDays, dayRange, generateSlots, todayIn, weekdayOf, type Interval } from './slotEngine';

export interface Slot {
  startAt: Date;
  staffIds: string[];
}

export async function getBusinessBySlug(slug: string) {
  const business = await Business.findOne({ slug });
  if (!business) throw ApiError.notFound('Business not found');
  return business;
}

export async function getActiveService(businessId: Types.ObjectId, serviceId: string) {
  const service = await Service.findOne({ _id: serviceId, businessId, isActive: true });
  if (!service) throw ApiError.notFound('Service not found');
  return service;
}

/** Pending bookings whose payment window ran out give their slot back. */
export async function expireStaleHolds(businessId: Types.ObjectId): Promise<void> {
  await Booking.updateMany(
    { businessId, status: 'pending_payment', holdExpiresAt: { $lt: new Date() } },
    { $set: { status: 'expired' }, $unset: { holdsSlot: 1 } },
  );
}

function assertDateInWindow(business: IBusiness, date: string) {
  const today = todayIn(business.timezone);
  const last = addDays(today, business.bookingWindowDays, business.timezone);
  if (date < today || date > last) throw ApiError.badRequest(`Pick a date between ${today} and ${last}`);
}

async function eligibleStaff(business: IBusiness, service: IService, date: string, staffId?: string) {
  const holidays = await Holiday.find({ businessId: business._id, date });
  if (holidays.some((h) => !h.staffId)) return []; // whole business closed

  const onLeave = new Set(holidays.map((h) => h.staffId!.toString()));
  const staff = await Staff.find({
    businessId: business._id,
    isActive: true,
    serviceIds: service._id,
    ...(staffId && { _id: staffId }),
  });
  return staff.filter((s) => !onLeave.has(s._id.toString()));
}

async function busyByStaff(staffIds: Types.ObjectId[], day: Interval, excludeBookingId?: Types.ObjectId) {
  const bookings = await Booking.find({
    ...(excludeBookingId && { _id: { $ne: excludeBookingId } }),
    staffId: { $in: staffIds },
    holdsSlot: true,
    startAt: { $lt: day.end },
    blockedUntil: { $gt: day.start },
  }).select('staffId startAt blockedUntil');

  const map = new Map<string, Interval[]>();
  for (const b of bookings) {
    const list = map.get(b.staffId.toString()) ?? [];
    list.push({ start: b.startAt, end: b.blockedUntil });
    map.set(b.staffId.toString(), list);
  }
  return map;
}

function hoursFor(staff: IStaff, business: IBusiness, weekday: number) {
  const hours = staff.workingHours?.length ? staff.workingHours : business.workingHours;
  return hours.find((d) => d.day === weekday);
}

/**
 * All free start times for a service on a date, with the staff members free at each time.
 * excludeBookingId: when rescheduling, the booking's own current slot does not count as busy.
 */
export async function getAvailability(
  business: IBusiness,
  service: IService,
  date: string,
  staffId?: string,
  excludeBookingId?: Types.ObjectId,
): Promise<Slot[]> {
  assertDateInWindow(business, date);
  await expireStaleHolds(business._id);

  const staff = await eligibleStaff(business, service, date, staffId);
  if (!staff.length) return [];

  const busy = await busyByStaff(
    staff.map((s) => s._id),
    dayRange(date, business.timezone),
    excludeBookingId,
  );
  const weekday = weekdayOf(date, business.timezone);
  const earliestStart = new Date(Date.now() + business.minNoticeMin * 60_000);
  const slots = new Map<number, string[]>();

  for (const member of staff) {
    const starts = generateSlots({
      date,
      timezone: business.timezone,
      workingDay: hoursFor(member, business, weekday),
      durationMin: service.durationMin,
      bufferMin: service.bufferMin,
      intervalMin: business.slotIntervalMin,
      busy: busy.get(member._id.toString()) ?? [],
      earliestStart,
    });
    for (const start of starts) {
      const ids = slots.get(start.getTime()) ?? [];
      ids.push(member._id.toString());
      slots.set(start.getTime(), ids);
    }
  }

  return [...slots.entries()]
    .sort(([a], [b]) => a - b)
    .map(([time, staffIds]) => ({ startAt: new Date(time), staffIds }));
}
