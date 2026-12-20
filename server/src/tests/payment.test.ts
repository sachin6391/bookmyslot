import crypto from 'node:crypto';
import { DateTime } from 'luxon';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { setPaymentGateway, type RefundParams } from '../config/razorpay';
import { getRedis } from '../config/redis';
import '../models';
import { Booking } from '../models/Booking';
import { Payment } from '../models/Payment';
import { refundAmountFor } from '../services/refund.service';
import { isSlotLocked } from '../services/slotLock.service';
import { clearTestDb, startTestDb, stopTestDb } from './db';
import { auth, registerOwnerWithBusiness } from './helpers';

const app = createApp();
let orderSeq = 0;
let failOrders = false;
let refundMode: 'processed' | 'pending' | 'error' = 'processed';
let refundCalls: RefundParams[] = [];

beforeAll(startTestDb);
afterAll(async () => {
  setPaymentGateway(undefined);
  await stopTestDb();
});
beforeEach(async () => {
  await clearTestDb();
  await getRedis().flushall();
  failOrders = false;
  refundMode = 'processed';
  refundCalls = [];
  setPaymentGateway({
    async createOrder(p) {
      if (failOrders) throw new Error('gateway down');
      return { id: `order_test_${++orderSeq}`, amount: p.amount, currency: p.currency };
    },
    async refundPayment(p) {
      refundCalls.push(p);
      if (refundMode === 'error') throw new Error('gateway down');
      return { id: `rfnd_${refundCalls.length}`, amount: p.amount, status: refundMode };
    },
  });
});

const sign = (secret: string, data: string) => crypto.createHmac('sha256', secret).update(data).digest('hex');
const customer = { name: 'Neha', email: 'neha@test.com' };

async function bookPaidSlot(hhmm = '10:00', customerToken?: string) {
  const { token, business } = await registerOwnerWithBusiness(app);
  const allOpen = [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, isOpen: true, start: '09:00', end: '18:00' }));
  await request(app).patch('/api/business/me').set(auth(token)).send({ workingHours: allOpen }).expect(200);
  const svc = await request(app)
    .post('/api/services')
    .set(auth(token))
    .send({ name: 'Facial', priceInPaise: 120000, durationMin: 45 })
    .expect(201);
  await request(app).post('/api/staff').set(auth(token)).send({ name: 'Ravi', serviceIds: [svc.body.service._id] });

  const day = DateTime.now().setZone('Asia/Kolkata').plus({ days: 2 }).toISODate();
  const startAt = DateTime.fromISO(`${day}T${hhmm}`, { zone: 'Asia/Kolkata' }).toUTC().toISO();
  const body = { serviceId: svc.body.service._id, startAt, customer };
  const req = request(app).post(`/api/public/${business.slug}/bookings`);
  const res = await (customerToken ? req.set(auth(customerToken)) : req).send(body);
  return { res, body, slug: business.slug as string, ownerToken: token };
}

/** Checkout success as Razorpay would report it to the browser. */
function verify(orderId: string, paymentId = 'pay_abc') {
  return request(app)
    .post('/api/payments/verify')
    .send({
      razorpay_order_id: orderId,
      razorpay_payment_id: paymentId,
      razorpay_signature: sign('test_key_secret', `${orderId}|${paymentId}`),
    });
}

async function registerCustomer() {
  const res = await request(app)
    .post('/api/auth/register')
    .send({ name: 'Neha', email: 'neha@test.com', password: 'password123', role: 'customer' })
    .expect(201);
  return res.body.accessToken as string;
}

/** A customer with a confirmed, paid booking (₹1,200, two days ahead). */
async function paidBooking() {
  const customerToken = await registerCustomer();
  const booked = await bookPaidSlot('10:00', customerToken);
  await verify(booked.res.body.payment.orderId).expect(200);
  return { ...booked, customerToken, bookingId: booked.res.body.booking._id as string };
}

function refundWebhook(event: 'refund.processed' | 'refund.failed', paymentId: string, refundId: string) {
  const raw = JSON.stringify({ event, payload: { refund: { entity: { id: refundId, payment_id: paymentId, amount: 120000 } } } });
  return request(app)
    .post('/api/payments/webhook')
    .set('Content-Type', 'application/json')
    .set('x-razorpay-signature', sign('test_webhook_secret', raw))
    .set('x-razorpay-event-id', `evt_${event}_${refundId}`)
    .send(raw);
}

function webhook(event: string, orderId: string, eventId: string, paymentId = 'pay_1') {
  const raw = JSON.stringify({
    event,
    payload: { payment: { entity: { id: paymentId, order_id: orderId, error_description: 'Card declined' } } },
  });
  return request(app)
    .post('/api/payments/webhook')
    .set('Content-Type', 'application/json')
    .set('x-razorpay-signature', sign('test_webhook_secret', raw))
    .set('x-razorpay-event-id', eventId)
    .send(raw);
}

describe('payments', () => {
  it('creates a Razorpay order for a paid booking and holds the slot', async () => {
    const { res } = await bookPaidSlot();
    expect(res.status).toBe(201);
    expect(res.body.booking.status).toBe('pending_payment');
    expect(res.body.payment).toMatchObject({ amount: 120000, currency: 'INR', keyId: 'rzp_test_dummy' });
    expect(await Payment.countDocuments({ status: 'created' })).toBe(1);
  });

  it('verifies the checkout signature and confirms the booking (idempotent)', async () => {
    const { res } = await bookPaidSlot();
    const orderId = res.body.payment.orderId;
    const body = {
      razorpay_order_id: orderId,
      razorpay_payment_id: 'pay_abc',
      razorpay_signature: sign('test_key_secret', `${orderId}|pay_abc`),
    };

    await request(app).post('/api/payments/verify').send({ ...body, razorpay_signature: 'bad' }).expect(400);
    const ok = await request(app).post('/api/payments/verify').send(body).expect(200);
    expect(ok.body.booking.status).toBe('confirmed');
    await request(app).post('/api/payments/verify').send(body).expect(200); // replay is harmless

    const booking = await Booking.findById(res.body.booking._id);
    expect(booking?.status).toBe('confirmed');
    expect((await Payment.findOne({ razorpayOrderId: orderId }))?.status).toBe('paid');
  });

  it('rejects webhooks with a bad signature', async () => {
    await request(app)
      .post('/api/payments/webhook')
      .set('x-razorpay-signature', 'nope')
      .send({ event: 'payment.captured', payload: {} })
      .expect(400);
  });

  it('processes a webhook event once, even if Razorpay delivers it twice', async () => {
    const { res } = await bookPaidSlot();
    const orderId = res.body.payment.orderId;

    const first = await webhook('payment.captured', orderId, 'evt_1').expect(200);
    const second = await webhook('payment.captured', orderId, 'evt_1').expect(200);
    expect(first.body.duplicate).toBe(false);
    expect(second.body.duplicate).toBe(true);
    expect((await Booking.findById(res.body.booking._id))?.status).toBe('confirmed');
  });

  it('releases the slot (DB and Redis lock) when payment fails', async () => {
    const { res, body, slug } = await bookPaidSlot();
    const staffId = res.body.booking.staffId;
    const startAt = new Date(res.body.booking.startAt);
    expect(await isSlotLocked(staffId, startAt)).toBe(true);

    await webhook('payment.failed', res.body.payment.orderId, 'evt_fail').expect(200);

    expect((await Booking.findById(res.body.booking._id))?.status).toBe('failed');
    expect(await isSlotLocked(staffId, startAt)).toBe(false);
    // Someone else can now book the same slot.
    await request(app).post(`/api/public/${slug}/bookings`).send(body).expect(201);
  });

  it('client can release the hold when the checkout is closed', async () => {
    const { res } = await bookPaidSlot();
    await request(app)
      .post(`/api/payments/${res.body.booking._id}/fail`)
      .send({ razorpayOrderId: res.body.payment.orderId })
      .expect(204);
    expect((await Booking.findById(res.body.booking._id))?.status).toBe('failed');
  });

  it('a late successful payment re-confirms the booking if the slot is still free', async () => {
    const { res } = await bookPaidSlot();
    const orderId = res.body.payment.orderId;
    await webhook('payment.failed', orderId, 'evt_a').expect(200);
    await webhook('payment.captured', orderId, 'evt_b', 'pay_retry').expect(200);
    expect((await Booking.findById(res.body.booking._id))?.status).toBe('confirmed');
  });

  it('refunds a late payment automatically when the slot was taken meanwhile', async () => {
    const { res, body, slug } = await bookPaidSlot();
    const orderId = res.body.payment.orderId;
    await webhook('payment.failed', orderId, 'evt_a').expect(200);
    await request(app).post(`/api/public/${slug}/bookings`).send(body).expect(201); // someone else takes it

    await webhook('payment.captured', orderId, 'evt_b', 'pay_late').expect(200);
    await webhook('order.paid', orderId, 'evt_c', 'pay_late').expect(200); // second event for the same payment

    expect(refundCalls).toEqual([expect.objectContaining({ paymentId: 'pay_late', amount: 120000 })]);
    const booking = await Booking.findById(res.body.booking._id);
    expect(booking?.status).toBe('failed');
    expect(booking?.refund).toMatchObject({ status: 'processed', amountInPaise: 120000 });
    expect((await Payment.findOne({ razorpayOrderId: orderId }))?.status).toBe('refunded');
  });

  it('frees the slot if the order cannot be created', async () => {
    failOrders = true;
    const { res } = await bookPaidSlot();
    expect(res.status).toBe(502);
    expect(await Booking.countDocuments({ holdsSlot: true })).toBe(0);
  });
});

describe('cancellation refunds', () => {
  const cancel = (id: string, token: string) => request(app).patch(`/api/bookings/${id}/cancel`).set(auth(token));

  it('policy: full refund early or when the business cancels, a percentage when the customer cancels late', () => {
    const policy = { freeCancelHours: 24, lateCancelRefundPercent: 50 };
    const now = new Date('2026-01-10T10:00:00Z');
    const quote = (hoursAhead: number, cancelledBy: 'customer' | 'business') =>
      refundAmountFor({ priceInPaise: 99_999, startAt: new Date(now.getTime() + hoursAhead * 3_600_000), cancelledBy, policy, now });

    expect(quote(24, 'customer')).toBe(99_999);
    expect(quote(23, 'customer')).toBe(49_999); // rounded down to whole paise
    expect(quote(1, 'business')).toBe(99_999);
  });

  it('customer cancels early: full refund, booking shows it', async () => {
    const { bookingId, customerToken } = await paidBooking();
    const res = await cancel(bookingId, customerToken).expect(200);

    expect(res.body.booking).toMatchObject({ status: 'cancelled', refund: { status: 'processed', amountInPaise: 120000 } });
    expect(refundCalls).toEqual([expect.objectContaining({ paymentId: 'pay_abc', amount: 120000 })]);
    expect((await Payment.findOne({ bookingId }))?.status).toBe('refunded');
  });

  it('customer cancels late: partial refund as per the business policy', async () => {
    const { bookingId, customerToken, ownerToken } = await paidBooking();
    // Booking is ~2 days away; a 72h free window makes this a late cancellation.
    await request(app).patch('/api/business/me').set(auth(ownerToken)).send({ freeCancelHours: 72, lateCancelRefundPercent: 25 }).expect(200);

    const res = await cancel(bookingId, customerToken).expect(200);
    expect(res.body.booking.refund).toEqual({ status: 'processed', amountInPaise: 30000 });
  });

  it('business cancels: always a full refund', async () => {
    const { bookingId, ownerToken } = await paidBooking();
    await request(app).patch('/api/business/me').set(auth(ownerToken)).send({ freeCancelHours: 72, lateCancelRefundPercent: 0 }).expect(200);

    const res = await cancel(bookingId, ownerToken).expect(200);
    expect(res.body.booking.refund.amountInPaise).toBe(120000);
  });

  it('never refunds twice, even with parallel cancel requests', async () => {
    const { bookingId, customerToken } = await paidBooking();
    const results = await Promise.all([1, 2, 3].map(() => cancel(bookingId, customerToken)));

    expect(results.map((r) => r.status).sort()).toEqual([200, 409, 409]);
    expect(refundCalls).toHaveLength(1);
  });

  it('a gateway error leaves refund_failed, and the owner can retry it', async () => {
    const { bookingId, customerToken, ownerToken } = await paidBooking();
    refundMode = 'error';
    const res = await cancel(bookingId, customerToken).expect(200);
    expect(res.body.booking.refund.status).toBe('failed');
    expect((await Payment.findOne({ bookingId }))?.status).toBe('refund_failed');

    await request(app).post(`/api/bookings/${bookingId}/refund/retry`).set(auth(customerToken)).expect(403);
    refundMode = 'processed';
    const retry = await request(app).post(`/api/bookings/${bookingId}/refund/retry`).set(auth(ownerToken)).expect(200);
    expect(retry.body.refund).toEqual({ status: 'refunded', amountInPaise: 120000 });
    expect(refundCalls).toHaveLength(2);

    await request(app).post(`/api/bookings/${bookingId}/refund/retry`).set(auth(ownerToken)).expect(404);
  });

  it('a pending refund is completed by the refund.processed webhook (idempotent)', async () => {
    const { bookingId, customerToken } = await paidBooking();
    refundMode = 'pending';
    const res = await cancel(bookingId, customerToken).expect(200);
    expect(res.body.booking.refund.status).toBe('pending');

    await refundWebhook('refund.processed', 'pay_abc', 'rfnd_1').expect(200);
    await refundWebhook('refund.failed', 'pay_abc', 'rfnd_1').expect(200); // late/out-of-order event changes nothing

    const payment = await Payment.findOne({ bookingId });
    expect(payment).toMatchObject({ status: 'refunded', refundId: 'rfnd_1' });
    expect((await Booking.findById(bookingId))?.refund?.status).toBe('processed');
  });

  it('a gateway timeout that actually refunded is settled by the webhook, so no retry is offered', async () => {
    const { bookingId, customerToken, ownerToken } = await paidBooking();
    refundMode = 'error';
    await cancel(bookingId, customerToken).expect(200);

    await refundWebhook('refund.processed', 'pay_abc', 'rfnd_late').expect(200);
    expect((await Payment.findOne({ bookingId }))?.status).toBe('refunded');
    await request(app).post(`/api/bookings/${bookingId}/refund/retry`).set(auth(ownerToken)).expect(404);
    expect(refundCalls).toHaveLength(1);
  });

  it('a payment that arrives after the customer cancelled the unpaid booking is refunded', async () => {
    const customerToken = await registerCustomer();
    const { res } = await bookPaidSlot('10:00', customerToken);
    await cancel(res.body.booking._id, customerToken).expect(200);

    await verify(res.body.payment.orderId, 'pay_after_cancel').expect(409);
    expect(refundCalls).toEqual([expect.objectContaining({ paymentId: 'pay_after_cancel', amount: 120000 })]);
    expect((await Booking.findById(res.body.booking._id))?.status).toBe('cancelled');
  });
});
