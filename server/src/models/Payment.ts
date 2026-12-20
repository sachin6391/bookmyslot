import { Schema, model, type Types } from 'mongoose';

// refund_pending: refund asked for (or must be asked for) at the gateway; refunded/refund_failed come from it.
export const PAYMENT_STATUSES = ['created', 'paid', 'failed', 'refund_pending', 'refunded', 'refund_failed'] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export interface IPayment {
  _id: Types.ObjectId;
  businessId: Types.ObjectId;
  bookingId: Types.ObjectId;
  razorpayOrderId: string;
  razorpayPaymentId?: string;
  amountInPaise: number;
  currency: string;
  status: PaymentStatus;
  failureReason?: string;
  refundId?: string;
  refundAmountInPaise?: number;
  refundReason?: string;
  refundedAt?: Date;
}

const paymentSchema = new Schema<IPayment>(
  {
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true, index: true },
    bookingId: { type: Schema.Types.ObjectId, ref: 'Booking', required: true, index: true },
    razorpayOrderId: { type: String, required: true, unique: true },
    razorpayPaymentId: String,
    amountInPaise: { type: Number, required: true },
    currency: { type: String, default: 'INR' },
    status: { type: String, enum: PAYMENT_STATUSES, default: 'created' },
    failureReason: String,
    refundId: { type: String, index: true, sparse: true },
    refundAmountInPaise: Number,
    refundReason: String,
    refundedAt: Date,
  },
  { timestamps: true },
);

export const Payment = model<IPayment>('Payment', paymentSchema);
