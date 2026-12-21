import { env } from '../config/env';
import { gatewayErrorMessage, getPaymentGateway } from '../config/razorpay';
import { Booking, type IBooking } from '../models/Booking';
import type { IBusiness } from '../models/Business';
import { Payment } from '../models/Payment';
import { WebhookEvent } from '../models/WebhookEvent';
import { ApiError } from '../utils/ApiError';
import { hmacSha256, safeEqual, sha256 } from '../utils/crypto';
import { parse } from '../utils/validate';
import { webhookSchema, type VerifyPaymentInput } from '../validators/payment.validator';
import { reclaimSlot, releaseBooking } from './booking.service';
import { onBookingConfirmed } from './bookingEvents';
import { applyRefundWebhook, refundPayment } from './refund.service';
import { releaseSlotLock } from './slotLock.service';

export interface CheckoutOrder {
  orderId: string;
  amount: number;
  currency: string;
  keyId: string;
}

/** Creates the Razorpay order for a pending booking. If that fails, the held slot is released. */
export async function createOrderForBooking(booking: IBooking, business: IBusiness): Promise<CheckoutOrder> {
  try {
    const gateway = getPaymentGateway();
    const order = await gateway.createOrder({
      amount: booking.priceInPaise,
      currency: business.currency,
      receipt: booking._id.toString(),
      notes: { bookingId: booking._id.toString(), businessId: business._id.toString() },
    });

    await Payment.create({
      businessId: business._id,
      bookingId: booking._id,
      razorpayOrderId: order.id,
      amountInPaise: order.amount,
      currency: order.currency,
    });
    await Booking.updateOne({ _id: booking._id }, { razorpayOrderId: order.id });
    return { orderId: order.id, amount: order.amount, currency: order.currency, keyId: env.RAZORPAY_KEY_ID! };
  } catch (err) {
    await releaseBooking(booking._id, 'failed', ['pending_payment']);
    if (err instanceof ApiError) throw err;
    console.error('Razorpay order creation failed', err);
    throw new ApiError(502, gatewayErrorMessage(err));
  }
}

/**
 * Idempotent: the conditional update matches only a pending booking,
 * so a second call (checkout callback + webhook, or a webhook retry) changes nothing.
 */
export async function markPaid(orderId: string, paymentId: string): Promise<IBooking | null> {
  let booking: IBooking | null = await Booking.findOneAndUpdate(
    { razorpayOrderId: orderId, status: 'pending_payment' },
    { $set: { status: 'confirmed', razorpayPaymentId: paymentId, paidAt: new Date() }, $unset: { holdExpiresAt: 1 } },
    { new: true },
  );

  if (!booking) {
    const existing = await Booking.findOne({ razorpayOrderId: orderId });
    if (!existing) throw ApiError.notFound('No booking for this order');
    if (existing.status === 'confirmed') return existing; // already processed

    // Paid after the hold expired / failed / was cancelled: confirm only if the slot is still free.
    booking = await reclaimSlot(existing._id);
    if (!booking) {
      // The customer paid for a slot we can no longer give them: send the money back right away.
      await Payment.updateOne(
        { razorpayOrderId: orderId, status: { $in: ['created', 'failed'] } },
        { status: 'paid', razorpayPaymentId: paymentId },
      );
      await refundPayment({ razorpayOrderId: orderId }, existing.priceInPaise, 'Slot no longer available');
      return null;
    }
    await Booking.updateOne({ _id: booking._id }, { razorpayPaymentId: paymentId, paidAt: new Date() });
  }

  await Payment.updateOne({ razorpayOrderId: orderId }, { status: 'paid', razorpayPaymentId: paymentId });
  // The booking row now protects the slot; the Redis hold is no longer needed.
  if (booking.lockToken) await releaseSlotLock(booking.staffId.toString(), booking.startAt, booking.lockToken);
  await onBookingConfirmed(booking);
  return booking;
}

/** Payment failed: free the slot right away (DB + Redis). Idempotent like markPaid. */
export async function markFailed(orderId: string, reason?: string): Promise<void> {
  const booking = await Booking.findOne({ razorpayOrderId: orderId, status: 'pending_payment' });
  if (booking) await releaseBooking(booking._id, 'failed', ['pending_payment']);
  await Payment.updateOne({ razorpayOrderId: orderId, status: 'created' }, { status: 'failed', failureReason: reason });
}

/** Razorpay Checkout returns signature = HMAC_SHA256(order_id|payment_id, key_secret). */
export async function verifyCheckout(input: VerifyPaymentInput) {
  const expected = hmacSha256(env.RAZORPAY_KEY_SECRET ?? '', `${input.razorpay_order_id}|${input.razorpay_payment_id}`);
  if (!safeEqual(expected, input.razorpay_signature)) throw ApiError.badRequest('Invalid payment signature');

  const booking = await markPaid(input.razorpay_order_id, input.razorpay_payment_id);
  if (!booking) throw ApiError.conflict('Payment received but the slot is no longer available; it will be refunded');
  return booking;
}

export async function failFromClient(bookingId: string, orderId: string, reason?: string) {
  const booking = await Booking.findOne({ _id: bookingId, razorpayOrderId: orderId });
  if (!booking) throw ApiError.notFound('Booking not found');
  await markFailed(orderId, reason ?? 'Checkout closed or failed');
}

export function verifyWebhookSignature(rawBody: Buffer | undefined, signature: string | undefined): void {
  if (!env.RAZORPAY_WEBHOOK_SECRET) throw new ApiError(503, 'Webhook secret not configured');
  if (!rawBody || !signature) throw ApiError.badRequest('Missing webhook signature');
  // Signature is over the exact raw bytes, not re-serialised JSON.
  const expected = hmacSha256(env.RAZORPAY_WEBHOOK_SECRET, rawBody);
  if (!safeEqual(expected, signature)) throw ApiError.badRequest('Invalid webhook signature');
}

async function processEvent(body: unknown): Promise<void> {
  const { event, payload } = parse(webhookSchema, body);

  const refund = payload.refund?.entity;
  if (refund && (event === 'refund.processed' || event === 'refund.failed')) {
    await applyRefundWebhook(refund.payment_id, refund.id, event === 'refund.processed');
    return;
  }

  const payment = payload.payment?.entity;
  if (!payment) return;

  if (event === 'payment.captured' || event === 'order.paid') {
    await markPaid(payment.order_id, payment.id);
  } else if (event === 'payment.failed') {
    await markFailed(payment.order_id, payment.error_description ?? 'Payment failed');
  }
}

/**
 * Webhook idempotency:
 * - each event id is recorded; an event already processed is skipped (Razorpay retries deliveries)
 * - if processing crashed half-way, processedAt is missing, so a retry processes it again —
 *   safe because markPaid/markFailed are conditional updates.
 */
export async function handleWebhook(rawBody: Buffer | undefined, signature: string | undefined, eventId?: string) {
  verifyWebhookSignature(rawBody, signature);
  const body = JSON.parse(rawBody!.toString('utf8')) as { event?: string };
  const id = eventId ?? sha256(rawBody!.toString('utf8'));

  const record = await WebhookEvent.findOneAndUpdate(
    { eventId: id },
    { $setOnInsert: { eventId: id, event: body.event ?? 'unknown' } },
    { upsert: true, new: true },
  );
  if (record.processedAt) return { duplicate: true };

  await processEvent(body);
  await WebhookEvent.updateOne({ _id: record._id }, { processedAt: new Date() });
  return { duplicate: false };
}
