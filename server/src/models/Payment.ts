import { Schema, model, type Types } from 'mongoose';

export const PAYMENT_STATUSES = ['created', 'paid', 'failed', 'refund_required'] as const;

export interface IPayment {
  _id: Types.ObjectId;
  businessId: Types.ObjectId;
  bookingId: Types.ObjectId;
  razorpayOrderId: string;
  razorpayPaymentId?: string;
  amountInPaise: number;
  currency: string;
  status: (typeof PAYMENT_STATUSES)[number];
  failureReason?: string;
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
  },
  { timestamps: true },
);

export const Payment = model<IPayment>('Payment', paymentSchema);
