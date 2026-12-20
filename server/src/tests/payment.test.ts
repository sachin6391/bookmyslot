import crypto from 'node:crypto';
import { DateTime } from 'luxon';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { setPaymentGateway } from '../config/razorpay';
import { getRedis } from '../config/redis';
import '../models';
import { Booking } from '../models/Booking';
import { Payment } from '../models/Payment';
import { isSlotLocked } from '../services/slotLock.service';
import { clearTestDb, startTestDb, stopTestDb } from './db';
import { auth, registerOwnerWithBusiness } from './helpers';

const app = createApp();
let orderSeq = 0;
let failOrders = false;

beforeAll(startTestDb);
afterAll(async () => {
  setPaymentGateway(undefined);
  await stopTestDb();
});
beforeEach(async () => {
  await clearTestDb();
  await getRedis().flushall();
  failOrders = false;
  setPaymentGateway({
    async createOrder(p) {
      if (failOrders) throw new Error('gateway down');
      return { id: `order_test_${++orderSeq}`, amount: p.amount, currency: p.currency };
    },
  });
});

const sign = (secret: string, data: string) => crypto.createHmac('sha256', secret).update(data).digest('hex');
const customer = { name: 'Neha', email: 'neha@test.com' };

async function bookPaidSlot(hhmm = '10:00') {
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
  const res = await request(app).post(`/api/public/${business.slug}/bookings`).send(body);
  return { res, body, slug: business.slug as string };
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

  it('marks refund_required when the slot was taken before the late payment', async () => {
    const { res, body, slug } = await bookPaidSlot();
    const orderId = res.body.payment.orderId;
    await webhook('payment.failed', orderId, 'evt_a').expect(200);
    await request(app).post(`/api/public/${slug}/bookings`).send(body).expect(201); // someone else takes it

    await webhook('payment.captured', orderId, 'evt_b', 'pay_late').expect(200);
    expect((await Booking.findById(res.body.booking._id))?.status).toBe('failed');
    expect((await Payment.findOne({ razorpayOrderId: orderId }))?.status).toBe('refund_required');
  });

  it('frees the slot if the order cannot be created', async () => {
    failOrders = true;
    const { res } = await bookPaidSlot();
    expect(res.status).toBe(502);
    expect(await Booking.countDocuments({ holdsSlot: true })).toBe(0);
  });
});
