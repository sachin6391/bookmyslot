import mongoose, { type Types } from 'mongoose';
import { env } from '../config/env';
import { Booking, type IBooking } from '../models/Booking';
import { Business, type IBusiness } from '../models/Business';
import { Payment } from '../models/Payment';
import type { IService } from '../models/Service';
import { Staff } from '../models/Staff';
import { ApiError } from '../utils/ApiError';
import type { CreateBookingInput, ListBookingsQuery } from '../validators/booking.validator';
import { getActiveService, getAvailability, getBusinessBySlug } from './availability.service';
import { onBookingCancelled, onBookingConfirmed, onBookingPending } from './bookingEvents';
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

export async function listBookings(user: Requester, q: ListBookingsQuery) {
  const filter: Record<string, unknown> = { businessId: user.businessId };
  if (q.status) filter.status = q.status;
  if (q.staffId) filter.staffId = q.staffId;
  if (user.role === 'staff') filter.staffId = (await staffIdOf(user)) ?? null; // staff see only their own
  if (q.from || q.to) {
    filter.startAt = { ...(q.from && { $gte: new Date(q.from) }), ...(q.to && { $lt: new Date(q.to) }) };
  }
  return Booking.find(filter)
    .sort({ startAt: -1 })
    .limit(q.limit)
    .populate('serviceId', 'name durationMin')
    .populate('staffId', 'name');
}

export function myBookings(customerId: string) {
  return Booking.find({ customerId })
    .sort({ startAt: -1 })
    .limit(100)
    .populate('serviceId', 'name durationMin')
    .populate('staffId', 'name')
    .populate('businessId', 'name slug timezone');
}

export async function cancelBooking(user: Requester, bookingId: string) {
  if (user.role !== 'customer' && !user.businessId) throw ApiError.forbidden('Create your business first');
  const filter =
    user.role === 'customer' ? { _id: bookingId, customerId: user.id } : { _id: bookingId, businessId: user.businessId };
  const existing = await Booking.findOne(filter);
  if (!existing) throw ApiError.notFound('Booking not found');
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
