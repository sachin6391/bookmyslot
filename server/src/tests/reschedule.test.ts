import { DateTime } from 'luxon';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { setPaymentGateway } from '../config/razorpay';
import { getRedis } from '../config/redis';
import { sendBookingEmail } from '../jobs/emails';
import '../models';
import { Booking } from '../models/Booking';
import { clearTestDb, startTestDb, stopTestDb } from './db';
import { auth, fakeGateway, registerOwnerWithBusiness } from './helpers';

const app = createApp();

beforeAll(async () => {
  setPaymentGateway(fakeGateway);
  await startTestDb();
});
afterAll(async () => {
  setPaymentGateway(undefined);
  await stopTestDb();
});
beforeEach(async () => {
  await clearTestDb();
  await getRedis().flushall();
});

const allWeekOpen = [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, isOpen: true, start: '09:00', end: '18:00' }));

async function registerCustomer(n: string) {
  const res = await request(app)
    .post('/api/auth/register')
    .send({ name: `Customer ${n}`, email: `c${n}@test.com`, password: 'password123', role: 'customer' })
    .expect(201);
  return res.body.accessToken as string;
}

/** Business with a free 60-min service and two staff members; bookings are confirmed immediately. */
async function setup(suffix = '1') {
  const { token, business } = await registerOwnerWithBusiness(app, suffix);
  await request(app).patch('/api/business/me').set(auth(token)).send({ workingHours: allWeekOpen }).expect(200);
  const svc = await request(app)
    .post('/api/services')
    .set(auth(token))
    .send({ name: 'Consultation', priceInPaise: 0, durationMin: 60 })
    .expect(201);
  const serviceId = svc.body.service._id as string;
  const staff: string[] = [];
  for (const name of ['Ravi', 'Asha']) {
    const res = await request(app).post('/api/staff').set(auth(token)).send({ name, serviceIds: [serviceId] }).expect(201);
    staff.push(res.body.staff._id as string);
  }

  const day = DateTime.now().setZone('Asia/Kolkata').plus({ days: 3 }).toISODate()!;
  const at = (hhmm: string) => DateTime.fromISO(`${day}T${hhmm}`, { zone: 'Asia/Kolkata' }).toUTC().toISO()!;
  const iso = (hhmm: string) => new Date(at(hhmm)).toISOString();

  async function book(customerToken: string, hhmm: string, staffId = staff[0]) {
    const res = await request(app)
      .post(`/api/public/${business.slug}/bookings`)
      .set(auth(customerToken))
      .send({ serviceId, staffId, startAt: at(hhmm), customer: { name: 'Neha', email: 'neha@test.com' } })
      .expect(201);
    return res.body.booking._id as string;
  }

  return { ownerToken: token, slug: business.slug as string, serviceId, staff, day, at, iso, book };
}

const reschedule = (id: string, token: string, body: Record<string, unknown>) =>
  request(app).patch(`/api/bookings/${id}/reschedule`).set(auth(token)).send(body);

describe('reschedule', () => {
  it('moves the booking, keeps the staff member and frees the old slot', async () => {
    const s = await setup();
    const customer = await registerCustomer('1');
    const id = await s.book(customer, '10:00');

    const res = await reschedule(id, customer, { startAt: s.at('14:00') }).expect(200);
    expect(res.body.booking).toMatchObject({ status: 'confirmed', startAt: s.iso('14:00'), rescheduleCount: 1 });
    expect(res.body.booking.staffId._id).toBe(s.staff[0]);

    const slots = await request(app)
      .get(`/api/public/${s.slug}/slots`)
      .query({ serviceId: s.serviceId, date: s.day, staffId: s.staff[0] })
      .expect(200);
    const starts = slots.body.slots.map((x: { startAt: string }) => x.startAt);
    expect(starts).toContain(s.iso('10:00'));
    expect(starts).not.toContain(s.iso('14:00'));
  });

  it("can move into a time that overlaps the booking's own current slot", async () => {
    const s = await setup();
    const customer = await registerCustomer('1');
    const id = await s.book(customer, '10:00');

    const options = await request(app)
      .get(`/api/bookings/${id}/reschedule-slots`)
      .set(auth(customer))
      .query({ date: s.day, staffId: s.staff[0] })
      .expect(200);
    expect(options.body.slots.map((x: { startAt: string }) => x.startAt)).toContain(s.iso('10:30'));

    await reschedule(id, customer, { startAt: s.at('10:30'), staffId: s.staff[0] }).expect(200);
  });

  it("refuses a time taken by someone else's booking", async () => {
    const s = await setup();
    const [a, b] = [await registerCustomer('a'), await registerCustomer('b')];
    const id = await s.book(a, '10:00');
    await s.book(b, '12:00');

    await reschedule(id, a, { startAt: s.at('12:30'), staffId: s.staff[0] }).expect(409);
    expect((await Booking.findById(id))?.startAt.toISOString()).toBe(s.iso('10:00'));
  });

  it('switches to another free staff member when the current one is busy at the new time', async () => {
    const s = await setup();
    const [a, b] = [await registerCustomer('a'), await registerCustomer('b')];
    const id = await s.book(a, '10:00');
    await s.book(b, '15:00'); // Ravi is busy at 15:00, Asha is free

    const res = await reschedule(id, a, { startAt: s.at('15:00') }).expect(200);
    expect(res.body.booking.staffId._id).toBe(s.staff[1]);
  });

  it('two bookings racing for the same new slot: exactly one wins', async () => {
    const s = await setup();
    const [a, b] = [await registerCustomer('a'), await registerCustomer('b')];
    const idA = await s.book(a, '10:00');
    const idB = await s.book(b, '12:00');

    const results = await Promise.all([
      reschedule(idA, a, { startAt: s.at('16:00'), staffId: s.staff[0] }),
      reschedule(idB, b, { startAt: s.at('16:00'), staffId: s.staff[0] }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await Booking.countDocuments({ staffId: s.staff[0], startAt: new Date(s.at('16:00')), holdsSlot: true })).toBe(1);
  });

  it('the same booking moved twice at once ends up in exactly one place', async () => {
    const s = await setup();
    const customer = await registerCustomer('1');
    const id = await s.book(customer, '10:00');

    const results = await Promise.all([
      reschedule(id, customer, { startAt: s.at('13:00'), staffId: s.staff[0] }),
      reschedule(id, customer, { startAt: s.at('15:00'), staffId: s.staff[0] }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    const winner = results.find((r) => r.status === 200)!.body.booking.startAt;
    expect((await Booking.findById(id))?.startAt.toISOString()).toBe(winner);
    expect((await Booking.findById(id))?.rescheduleCount).toBe(1);
  });

  it('customers can only reschedule inside the free-cancellation window; the owner always can', async () => {
    const s = await setup();
    const customer = await registerCustomer('1');
    const id = await s.book(customer, '10:00');
    await request(app).patch('/api/business/me').set(auth(s.ownerToken)).send({ freeCancelHours: 96 }).expect(200);

    const denied = await reschedule(id, customer, { startAt: s.at('14:00') }).expect(400);
    expect(denied.body.message).toMatch(/96 hours/);
    await reschedule(id, s.ownerToken, { startAt: s.at('14:00') }).expect(200);
  });

  it('only the booking customer and that business can reschedule it', async () => {
    const s = await setup('1');
    const other = await setup('2');
    const customer = await registerCustomer('1');
    const stranger = await registerCustomer('2');
    const id = await s.book(customer, '10:00');

    await reschedule(id, stranger, { startAt: s.at('14:00') }).expect(404);
    await reschedule(id, other.ownerToken, { startAt: s.at('14:00') }).expect(404);
  });

  it('rejects cancelled bookings and the same time', async () => {
    const s = await setup();
    const customer = await registerCustomer('1');
    const id = await s.book(customer, '10:00');

    await reschedule(id, customer, { startAt: s.at('10:00') }).expect(400);
    await request(app).patch(`/api/bookings/${id}/cancel`).set(auth(customer)).expect(200);
    await reschedule(id, customer, { startAt: s.at('14:00') }).expect(400);
  });

  it('reminders made for the old time are skipped after a reschedule', async () => {
    const s = await setup();
    const customer = await registerCustomer('1');
    const id = await s.book(customer, '10:00');
    await reschedule(id, customer, { startAt: s.at('14:00') }).expect(200);

    expect(await sendBookingEmail(id, 'reminder-24h', s.iso('10:00'))).toBe(false);
    expect(await sendBookingEmail(id, 'reminder-24h', s.iso('14:00'))).toBe(true);
  });
});
