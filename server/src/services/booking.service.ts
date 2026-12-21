import { paymentsUnavailableReason } from '../config/razorpay';
import mongoose, { type Types } from 'mongoose';
import { env } from '../config/env';
import { Booking, type IBooking } from '../models/Booking';
import { Business, type IBusiness } from '../models/Business';
import { Payment } from '../models/Payment';
import { Service, type IService } from '../models/Service';
import { Staff } from '../models/Staff';
import { ApiError } from '../utils/ApiError';
import type {
  CreateBookingInput,
  ListBookingsQuery,
  RescheduleBookingInput,
} from '../validators/booking.validator';
import { getActiveService, getAvailability, getBusinessBySlug } from './availability.service';
import { onBookingCancelled, onBookingConfirmed, onBookingPending, onBookingRescheduled } from './bookingEvents';
import { refundAmountFor, refundPayment } from './refund.service';
import { acquireSlotLock, releaseSlotLock } from './slotLock.service';
import { todayIn } from './slotEngine';
import { DateTime } from 'luxon';

const SLOT_TAKEN = 'This slot was just booked. Please pick another time.';

interface ReserveParams {
  business: IBusiness;
  service: IService;
  staffId: string;
  startAt: Date;
  customer: CreateBookingInput['customer'];
  customerId?: string;
  lockToken: string;
}

function isDuplicateKey(err: unknown) {
  return typeof err === 'object' && err !== null && (err as { code?: number }).code === 11000;
}

/**
 * Writes the booking inside a MongoDB transaction.
 * 1. `$inc staff.bookingVersion` — two concurrent transactions for the same staff member
 *    now write the same document, so MongoDB aborts one with a write conflict
 *    (this also catches overlapping slots with different start times).
 * 2. Re-check overlap inside the transaction (sees the committed winner on retry).
 * 3. Insert; the unique partial index (staffId, startAt) is the final guard.
 */
export async function reserveSlot(p: ReserveParams): Promise<IBooking> {
  const endAt = new Date(p.startAt.getTime() + p.service.durationMin * 60_000);
  const blockedUntil = new Date(endAt.getTime() + p.service.bufferMin * 60_000);
  const isFree = p.service.priceInPaise === 0;
  const session = await mongoose.startSession();

  try {
    let booking: IBooking | undefined;
    await session.withTransaction(async () => {
      const bumped = await Staff.updateOne(
        { _id: p.staffId, businessId: p.business._id },
        { $inc: { bookingVersion: 1 } },
        { session },
      );
      if (!bumped.matchedCount) throw ApiError.notFound('Staff member not found');

      const clash = await Booking.exists({
        staffId: p.staffId,
        holdsSlot: true,
        startAt: { $lt: blockedUntil },
        blockedUntil: { $gt: p.startAt },
      }).session(session);
      if (clash) throw ApiError.conflict(SLOT_TAKEN);

      const [created] = await Booking.create(
        [
          {
            businessId: p.business._id,
            serviceId: p.service._id,
            staffId: p.staffId,
            customerId: p.customerId,
            customer: p.customer,
            startAt: p.startAt,
            endAt,
            blockedUntil,
            priceInPaise: p.service.priceInPaise,
            status: isFree ? 'confirmed' : 'pending_payment',
            holdsSlot: true,
            holdExpiresAt: isFree ? undefined : new Date(Date.now() + env.SLOT_LOCK_TTL_MS),
            lockToken: p.lockToken,
          },
        ],
        { session },
      );
      booking = created;
    });
    if (!booking) throw new Error('Booking transaction did not run');
    return booking;
  } catch (err) {
    if (isDuplicateKey(err)) throw ApiError.conflict(SLOT_TAKEN);
    if (err instanceof mongoose.mongo.MongoServerError && err.hasErrorLabel('TransientTransactionError')) {
      throw ApiError.conflict(SLOT_TAKEN);
    }
    throw err;
  } finally {
    await session.endSession();
  }
}

/** Candidate staff for the requested start time, validated against the slot engine. */
async function staffForSlot(business: IBusiness, service: IService, input: CreateBookingInput) {
  const date = DateTime.fromJSDate(input.startAt, { zone: business.timezone }).toISODate()!;
  if (date < todayIn(business.timezone)) throw ApiError.badRequest('This time is in the past');

  const slots = await getAvailability(business, service, date, input.staffId);
  const slot = slots.find((s) => s.startAt.getTime() === input.startAt.getTime());
  if (!slot) throw ApiError.conflict('This time is not available');
  return slot.staffIds;
}

/**
 * Public booking flow: validate slot -> Redis lock (fast fail, 10 min hold) -> DB transaction.
 * With "any staff", we try each free staff member until one lock succeeds.
 */
export async function createBooking(slug: string, input: CreateBookingInput, customerId?: string) {
  const business = await getBusinessBySlug(slug);
  const service = await getActiveService(business._id, input.serviceId);
  // Fail before holding a slot when a paid service can't be paid for.
  const paymentsOff = service.priceInPaise > 0 ? paymentsUnavailableReason() : null;
  if (paymentsOff) throw new ApiError(503, paymentsOff);
  const candidates = await staffForSlot(business, service, input);

  for (const staffId of candidates) {
    const lockToken = await acquireSlotLock(staffId, input.startAt);
    if (!lockToken) continue;

    try {
      const booking = await reserveSlot({ ...input, business, service, staffId, customerId, lockToken });
      if (booking.status === 'confirmed') {
        // Free service: the booking row itself now protects the slot.
        await releaseSlotLock(staffId, input.startAt, lockToken);
        await onBookingConfirmed(booking);
      } else {
        await onBookingPending(booking);
      }
      return { booking, business, service };
    } catch (err) {
      await releaseSlotLock(staffId, input.startAt, lockToken);
      if (err instanceof ApiError && err.statusCode === 409) continue;
      throw err;
    }
  }
  throw ApiError.conflict(SLOT_TAKEN);
}

/** Free the slot (DB + Redis) for a booking that did not complete. */
export async function releaseBooking(
  bookingId: Types.ObjectId | string,
  status: 'failed' | 'expired' | 'cancelled',
  fromStatuses: IBooking['status'][],
): Promise<IBooking | null> {
  const booking = await Booking.findOneAndUpdate(
    { _id: bookingId, status: { $in: fromStatuses } },
    {
      $set: { status, ...(status === 'cancelled' && { cancelledAt: new Date() }) },
      $unset: { holdsSlot: 1 },
    },
    { new: true },
  );
  if (booking?.lockToken) await releaseSlotLock(booking.staffId.toString(), booking.startAt, booking.lockToken);
  return booking;
}

interface Requester {
  id: string;
  role: string;
  businessId?: string;
}

async function staffIdOf(user: Requester): Promise<Types.ObjectId | undefined> {
  const staff = await Staff.findOne({ userId: user.id, businessId: user.businessId }).select('_id');
  return staff?._id;
}

const escapeRegex = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * One page of the business's bookings, newest first ("upcoming": soonest first).
 * Returns the page plus totals so the UI can paginate.
 */
export async function listBookings(user: Requester, q: ListBookingsQuery) {
  const filter: Record<string, unknown> = { businessId: user.businessId };
  if (q.status) filter.status = q.status;
  if (q.staffId) filter.staffId = q.staffId;
  if (user.role === 'staff') filter.staffId = (await staffIdOf(user)) ?? null; // staff see only their own

  const startAt: Record<string, Date> = {};
  if (q.from) startAt.$gte = new Date(q.from);
  if (q.to) startAt.$lt = new Date(q.to);
  const now = new Date();
  if (q.when === 'upcoming' && !(startAt.$gte && startAt.$gte > now)) startAt.$gte = now;
  if (q.when === 'past' && !(startAt.$lt && startAt.$lt < now)) startAt.$lt = now;
  if (Object.keys(startAt).length) filter.startAt = startAt;

  if (q.q) {
    const re = new RegExp(escapeRegex(q.q), 'i');
    filter.$or = [{ 'customer.name': re }, { 'customer.email': re }, { 'customer.phone': re }];
  }

  const [bookings, total] = await Promise.all([
    Booking.find(filter)
      .sort({ startAt: q.when === 'upcoming' ? 1 : -1 })
      .skip((q.page - 1) * q.limit)
      .limit(q.limit)
      .populate('serviceId', 'name durationMin')
      .populate('staffId', 'name'),
    Booking.countDocuments(filter),
  ]);
  return { bookings, total, page: q.page, pages: Math.max(1, Math.ceil(total / q.limit)) };
}

export function myBookings(customerId: string) {
  return Booking.find({ customerId })
    .sort({ startAt: -1 })
    .limit(100)
    .populate('serviceId', 'name durationMin')
    .populate('staffId', 'name')
    .populate('businessId', 'name slug timezone');
}

/** A booking the requester may act on: customers their own, owner/staff their business's. */
async function findAccessibleBooking(user: Requester, bookingId: string) {
  if (user.role !== 'customer' && !user.businessId) throw ApiError.forbidden('Create your business first');
  const filter =
    user.role === 'customer' ? { _id: bookingId, customerId: user.id } : { _id: bookingId, businessId: user.businessId };
  const booking = await Booking.findOne(filter);
  if (!booking) throw ApiError.notFound('Booking not found');
  return booking;
}

export async function cancelBooking(user: Requester, bookingId: string) {
  const existing = await findAccessibleBooking(user, bookingId);
  if (existing.startAt < new Date()) throw ApiError.badRequest('Past bookings cannot be cancelled');

  const booking = await releaseBooking(existing._id, 'cancelled', ['pending_payment', 'confirmed']);
  if (!booking) throw ApiError.conflict(`Booking is already ${existing.status}`);

  if (existing.status === 'pending_payment') {
    // Not paid yet. If a payment still arrives, markPaid sees a cancelled booking and refunds it.
    await Payment.updateOne({ bookingId: booking._id, status: 'created' }, { status: 'failed', failureReason: 'Booking cancelled' });
  } else if (booking.razorpayPaymentId) {
    await refundCancelledBooking(booking, user.role === 'customer' ? 'customer' : 'business');
  }

  await onBookingCancelled(booking);
  return Booking.findById(booking._id);
}

async function refundCancelledBooking(booking: IBooking, cancelledBy: 'customer' | 'business') {
  const business = await Business.findById(booking.businessId).select('freeCancelHours lateCancelRefundPercent');
  if (!business) return;
  const amount = refundAmountFor({ priceInPaise: booking.priceInPaise, startAt: booking.startAt, cancelledBy, policy: business });
  const reason = cancelledBy === 'customer' ? 'Cancelled by customer' : 'Cancelled by business';
  await refundPayment({ bookingId: booking._id }, amount, reason);
}

export async function getPublicBookingStatus(slug: string, bookingId: string) {
  const business = await getBusinessBySlug(slug);
  const booking = await Booking.findOne({ _id: bookingId, businessId: business._id })
    .select('status startAt endAt priceInPaise customer.name serviceId staffId')
    .populate('serviceId', 'name')
    .populate('staffId', 'name');
  if (!booking) throw ApiError.notFound('Booking not found');
  return booking;
}

/**
 * A payment succeeded after the booking had already expired or failed
 * (e.g. customer retried in the Razorpay popup). Take the slot back only if it is still free,
 * using the same transaction rules as reserveSlot.
 */
export async function reclaimSlot(bookingId: Types.ObjectId): Promise<IBooking | null> {
  const session = await mongoose.startSession();
  try {
    let result: IBooking | null = null;
    await session.withTransaction(async () => {
      const booking = await Booking.findById(bookingId).session(session);
      if (!booking || !['expired', 'failed'].includes(booking.status)) return;

      await Staff.updateOne({ _id: booking.staffId }, { $inc: { bookingVersion: 1 } }, { session });
      const clash = await Booking.exists({
        _id: { $ne: booking._id },
        staffId: booking.staffId,
        holdsSlot: true,
        startAt: { $lt: booking.blockedUntil },
        blockedUntil: { $gt: booking.startAt },
      }).session(session);
      if (clash) return;

      booking.status = 'confirmed';
      booking.holdsSlot = true;
      result = await booking.save({ session });
    });
    return result;
  } catch (err) {
    if (isDuplicateKey(err)) return null;
    throw err;
  } finally {
    await session.endSession();
  }
}

const HOUR = 60 * 60 * 1000;

/**
 * Loads what a reschedule needs and checks it is allowed.
 * Customers can move a booking online only inside the free-cancellation window,
 * otherwise "move to next month, then cancel" would dodge the late-cancellation rule.
 */
async function rescheduleContext(user: Requester, bookingId: string) {
  const booking = await findAccessibleBooking(user, bookingId);
  if (booking.status !== 'confirmed') throw ApiError.badRequest('Only confirmed bookings can be rescheduled');
  if (booking.startAt <= new Date()) throw ApiError.badRequest('Past bookings cannot be rescheduled');

  const [business, service] = await Promise.all([
    Business.findById(booking.businessId),
    Service.findOne({ _id: booking.serviceId, businessId: booking.businessId }),
  ]);
  if (!business || !service) throw ApiError.notFound('Booking not found');

  const hoursLeft = (booking.startAt.getTime() - Date.now()) / HOUR;
  if (user.role === 'customer' && hoursLeft < business.freeCancelHours) {
    throw ApiError.badRequest(`Bookings can be rescheduled online up to ${business.freeCancelHours} hours before the start`);
  }
  return { booking, business, service };
}

/** Free times for moving this booking; its own current slot counts as free. */
export async function rescheduleSlots(user: Requester, bookingId: string, q: { date: string; staffId?: string }) {
  const { booking, business, service } = await rescheduleContext(user, bookingId);
  return getAvailability(business, service, q.date, q.staffId, booking._id);
}

/**
 * Same transaction rules as reserveSlot, but updates the existing booking instead of inserting one.
 * The update is conditional on the old staff + start time, so two concurrent reschedules of the
 * same booking cannot both win.
 */
async function moveBooking(booking: IBooking, service: IService, staffId: string, startAt: Date): Promise<IBooking> {
  const endAt = new Date(startAt.getTime() + service.durationMin * 60_000);
  const blockedUntil = new Date(endAt.getTime() + service.bufferMin * 60_000);
  const session = await mongoose.startSession();

  try {
    let moved: IBooking | null = null;
    await session.withTransaction(async () => {
      await Staff.updateOne({ _id: staffId, businessId: booking.businessId }, { $inc: { bookingVersion: 1 } }, { session });

      const clash = await Booking.exists({
        _id: { $ne: booking._id },
        staffId,
        holdsSlot: true,
        startAt: { $lt: blockedUntil },
        blockedUntil: { $gt: startAt },
      }).session(session);
      if (clash) throw ApiError.conflict(SLOT_TAKEN);

      moved = await Booking.findOneAndUpdate(
        { _id: booking._id, status: 'confirmed', staffId: booking.staffId, startAt: booking.startAt },
        {
          $set: { staffId, startAt, endAt, blockedUntil, rescheduledAt: new Date() },
          $inc: { rescheduleCount: 1 },
          $unset: { lockToken: 1 },
        },
        { session, returnDocument: 'after' },
      );
      if (!moved) throw ApiError.conflict('This booking was changed meanwhile. Please reload and try again.');
    });
    if (!moved) throw new Error('Reschedule transaction did not run');
    return moved;
  } catch (err) {
    if (isDuplicateKey(err)) throw ApiError.conflict(SLOT_TAKEN);
    if (err instanceof mongoose.mongo.MongoServerError && err.hasErrorLabel('TransientTransactionError')) {
      throw ApiError.conflict(SLOT_TAKEN);
    }
    throw err;
  } finally {
    await session.endSession();
  }
}

/** Without a chosen staff member, keep the current one when they are free at the new time. */
function rescheduleCandidates(slotStaff: string[], currentStaffId: string) {
  return slotStaff.includes(currentStaffId)
    ? [currentStaffId, ...slotStaff.filter((id) => id !== currentStaffId)]
    : slotStaff;
}

/**
 * Moves a confirmed booking to a new time (same service and price, so no new payment).
 * Same layers as a new booking: slot engine check -> Redis lock on the new slot -> transaction.
 */
export async function rescheduleBooking(user: Requester, bookingId: string, input: RescheduleBookingInput) {
  const { booking, business, service } = await rescheduleContext(user, bookingId);
  const sameStaff = !input.staffId || input.staffId === booking.staffId.toString();
  if (input.startAt.getTime() === booking.startAt.getTime() && sameStaff) {
    throw ApiError.badRequest('Pick a different time');
  }

  const date = DateTime.fromJSDate(input.startAt, { zone: business.timezone }).toISODate()!;
  const slots = await getAvailability(business, service, date, input.staffId, booking._id);
  const slot = slots.find((s) => s.startAt.getTime() === input.startAt.getTime());
  if (!slot) throw ApiError.conflict('This time is not available');

  for (const staffId of rescheduleCandidates(slot.staffIds, booking.staffId.toString())) {
    const lockToken = await acquireSlotLock(staffId, input.startAt);
    if (!lockToken) continue;
    try {
      const moved = await moveBooking(booking, service, staffId, input.startAt);
      await onBookingRescheduled(moved, booking.startAt);
      return Booking.findById(moved._id).populate('serviceId', 'name durationMin').populate('staffId', 'name');
    } catch (err) {
      if (err instanceof ApiError && err.statusCode === 409 && err.message === SLOT_TAKEN) continue;
      throw err;
    } finally {
      // The booking row protects the new slot once committed; the lock only guarded the write.
      await releaseSlotLock(staffId, input.startAt, lockToken);
    }
  }
  throw ApiError.conflict(SLOT_TAKEN);
}
