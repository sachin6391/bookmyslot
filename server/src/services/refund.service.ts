import type { Types } from 'mongoose';
import { getPaymentGateway } from '../config/razorpay';
import { Booking, type RefundStatus } from '../models/Booking';
import type { IBusiness } from '../models/Business';
import { Payment, type IPayment, type PaymentStatus } from '../models/Payment';
import { ApiError } from '../utils/ApiError';

const HOUR = 60 * 60 * 1000;

export type CancelledBy = 'customer' | 'business';

interface RefundQuote {
  priceInPaise: number;
  startAt: Date;
  cancelledBy: CancelledBy;
  policy: Pick<IBusiness, 'freeCancelHours' | 'lateCancelRefundPercent'>;
  now?: Date;
}

/**
 * Cancellation policy, in paise (integers only).
 * - The business cancels: always a full refund.
 * - The customer cancels early enough: full refund; later: lateCancelRefundPercent, rounded down.
 */
export function refundAmountFor({ priceInPaise, startAt, cancelledBy, policy, now = new Date() }: RefundQuote): number {
  if (cancelledBy === 'business') return priceInPaise;
  const hoursLeft = (startAt.getTime() - now.getTime()) / HOUR;
  if (hoursLeft >= policy.freeCancelHours) return priceInPaise;
  return Math.floor((priceInPaise * policy.lateCancelRefundPercent) / 100);
}

async function syncBookingRefund(bookingId: Types.ObjectId, status: RefundStatus, amountInPaise: number) {
  await Booking.updateOne({ _id: bookingId }, { $set: { refund: { status, amountInPaise } } });
}

async function finishRefund(
  paymentId: Types.ObjectId,
  outcome: 'refunded' | 'refund_failed',
  refundId?: string,
  from: PaymentStatus[] = ['refund_pending'],
) {
  const payment = await Payment.findOneAndUpdate(
    { _id: paymentId, status: { $in: from } },
    {
      $set: {
        status: outcome,
        ...(refundId && { refundId }),
        ...(outcome === 'refunded' && { refundedAt: new Date() }),
      },
    },
    { returnDocument: 'after' },
  );
  if (payment) {
    await syncBookingRefund(payment.bookingId, outcome === 'refunded' ? 'processed' : 'failed', payment.refundAmountInPaise ?? 0);
  }
  return payment;
}

/**
 * Refunds a captured payment at Razorpay.
 *
 * Double-refund guard: the payment is first *claimed* with a conditional update
 * (paid | refund_failed -> refund_pending). Only one caller can win that update, so a double click,
 * a retry and a webhook racing each other send at most one refund request.
 * A gateway error leaves the payment in refund_failed, which the owner can retry.
 */
export async function refundPayment(
  filter: { bookingId: Types.ObjectId } | { razorpayOrderId: string },
  amountInPaise: number,
  reason: string,
): Promise<IPayment | null> {
  if (amountInPaise <= 0) return null;

  const claimed = await Payment.findOneAndUpdate(
    { ...filter, status: { $in: ['paid', 'refund_failed'] }, razorpayPaymentId: { $exists: true } },
    { $set: { status: 'refund_pending', refundAmountInPaise: amountInPaise, refundReason: reason } },
    { returnDocument: 'after' },
  );
  if (!claimed) return null;
  await syncBookingRefund(claimed.bookingId, 'pending', amountInPaise);

  try {
    const refund = await getPaymentGateway().refundPayment({
      paymentId: claimed.razorpayPaymentId!,
      amount: amountInPaise,
      receipt: `refund-${claimed.bookingId.toString()}`,
      notes: { bookingId: claimed.bookingId.toString(), businessId: claimed.businessId.toString(), reason },
    });
    if (refund.status === 'processed') return finishRefund(claimed._id, 'refunded', refund.id);
    if (refund.status === 'failed') return finishRefund(claimed._id, 'refund_failed', refund.id);
    // 'pending': Razorpay finishes it later and tells us through the refund.* webhook.
    return Payment.findOneAndUpdate({ _id: claimed._id }, { $set: { refundId: refund.id } }, { returnDocument: 'after' });
  } catch (err) {
    console.error('Razorpay refund failed', err);
    return finishRefund(claimed._id, 'refund_failed');
  }
}

/**
 * refund.processed / refund.failed webhooks. Idempotent: a refunded payment never changes again.
 * "processed" is also accepted from refund_failed: our API call may have timed out after Razorpay
 * had already refunded, and the owner must not be offered a retry for money already returned.
 */
export async function applyRefundWebhook(paymentId: string, refundId: string, processed: boolean): Promise<void> {
  // Match on the payment id: the webhook can arrive before we stored refundId.
  const from: PaymentStatus[] = processed ? ['refund_pending', 'refund_failed'] : ['refund_pending'];
  const payment = await Payment.findOne({ razorpayPaymentId: paymentId, status: { $in: from } }).select('_id');
  if (payment) await finishRefund(payment._id, processed ? 'refunded' : 'refund_failed', refundId, from);
}

/** Owner retries a refund that failed at the gateway, for the same amount. */
export async function retryRefund(businessId: string, bookingId: string): Promise<IPayment> {
  const payment = await Payment.findOne({ bookingId, businessId, status: 'refund_failed' });
  if (!payment) throw ApiError.notFound('No failed refund for this booking');
  const result = await refundPayment(
    { bookingId: payment.bookingId },
    payment.refundAmountInPaise ?? payment.amountInPaise,
    payment.refundReason ?? 'Retry',
  );
  if (!result) throw ApiError.conflict('This refund is already being processed');
  return result;
}
