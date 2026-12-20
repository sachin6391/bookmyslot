import { Schema, model, type Types } from 'mongoose';

export const BOOKING_STATUSES = ['pending_payment', 'confirmed', 'cancelled', 'failed', 'expired'] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];
export const REFUND_STATUSES = ['pending', 'processed', 'failed'] as const;
export type RefundStatus = (typeof REFUND_STATUSES)[number];

export interface IBooking {
  _id: Types.ObjectId;
  businessId: Types.ObjectId;
  serviceId: Types.ObjectId;
  staffId: Types.ObjectId;
  customerId?: Types.ObjectId;
  customer: { name: string; email: string; phone?: string };
  startAt: Date;
  endAt: Date; // appointment end
  blockedUntil: Date; // endAt + service buffer: the staff is busy until then
  status: BookingStatus;
  holdsSlot?: true; // present only while pending_payment/confirmed (see unique index)
  priceInPaise: number;
  holdExpiresAt?: Date;
  lockToken?: string;
  razorpayOrderId?: string;
  razorpayPaymentId?: string;
  paidAt?: Date;
  cancelledAt?: Date;
  rescheduledAt?: Date;
  rescheduleCount?: number;
  // Copy of the payment's refund state, so booking lists can show it without a join.
  refund?: { status: RefundStatus; amountInPaise: number };
  createdAt: Date;
  updatedAt: Date;
}

const bookingSchema = new Schema<IBooking>(
  {
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true },
    serviceId: { type: Schema.Types.ObjectId, ref: 'Service', required: true },
    staffId: { type: Schema.Types.ObjectId, ref: 'Staff', required: true },
    customerId: { type: Schema.Types.ObjectId, ref: 'User', index: true },
    customer: {
      name: { type: String, required: true },
      email: { type: String, required: true, lowercase: true },
      phone: String,
    },
    startAt: { type: Date, required: true },
    endAt: { type: Date, required: true },
    blockedUntil: { type: Date, required: true },
    status: { type: String, enum: BOOKING_STATUSES, required: true },
    holdsSlot: { type: Boolean },
    priceInPaise: { type: Number, required: true },
    holdExpiresAt: Date,
    lockToken: String,
    razorpayOrderId: { type: String, index: true, sparse: true },
    razorpayPaymentId: String,
    paidAt: Date,
    cancelledAt: Date,
    rescheduledAt: Date,
    rescheduleCount: { type: Number, default: 0 },
    refund: {
      type: new Schema(
        { status: { type: String, enum: REFUND_STATUSES, required: true }, amountInPaise: { type: Number, required: true } },
        { _id: false },
      ),
      default: undefined,
    },
  },
  { timestamps: true },
);

// Last line of defence: one active booking per staff member per start time.
// Partial index: cancelled/failed/expired bookings (holdsSlot unset) do not block the slot.
bookingSchema.index(
  { staffId: 1, startAt: 1 },
  { unique: true, partialFilterExpression: { holdsSlot: true }, name: 'uniq_active_slot' },
);
bookingSchema.index({ businessId: 1, startAt: -1 });
bookingSchema.index({ staffId: 1, holdsSlot: 1, startAt: 1, blockedUntil: 1 });
bookingSchema.index({ status: 1, holdExpiresAt: 1 });

export const Booking = model<IBooking>('Booking', bookingSchema);
