import { DateTime } from 'luxon';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { setPaymentGateway } from '../config/razorpay';
import { getRedis } from '../config/redis';
import '../models';
import { Booking } from '../models/Booking';
import { Business } from '../models/Business';
import { Service } from '../models/Service';
import { reserveSlot } from '../services/booking.service';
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
const customer = { name: 'Neha', email: 'neha@test.com', phone: '9999999999' };

/** Owner + business + one service + one staff. Returns ids and a bookable start time (10:00 IST, 2 days ahead). */
async function setup(priceInPaise = 50000) {
  const { token, business } = await registerOwnerWithBusiness(app);
  await request(app).patch('/api/business/me').set(auth(token)).send({ workingHours: allWeekOpen }).expect(200);
  const svc = await request(app)
    .post('/api/services')
    .set(auth(token))
    .send({ name: 'Haircut', priceInPaise, durationMin: 60 })
    .expect(201);
  const staff = await request(app)
    .post('/api/staff')
    .set(auth(token))
    .send({ name: 'Ravi', serviceIds: [svc.body.service._id] })
    .expect(201);

  const day = DateTime.now().setZone('Asia/Kolkata').plus({ days: 2 }).toISODate()!;
  const at = (hhmm: string) => DateTime.fromISO(`${day}T${hhmm}`, { zone: 'Asia/Kolkata' }).toUTC().toISO()!;
  return { token, slug: business.slug as string, serviceId: svc.body.service._id, staffId: staff.body.staff._id, day, at };
}

describe('slot availability', () => {
  it('lists slots and removes a booked one', async () => {
    const s = await setup();
    const before = await request(app)
      .get(`/api/public/${s.slug}/slots`)
      .query({ serviceId: s.serviceId, date: s.day })
      .expect(200);
    // 09:00..17:00 every 15 minutes = 33 starts
    expect(before.body.slots).toHaveLength(33);

    await request(app)
      .post(`/api/public/${s.slug}/bookings`)
      .send({ serviceId: s.serviceId, startAt: s.at('10:00'), customer })
      .expect(201);

    const after = await request(app)
      .get(`/api/public/${s.slug}/slots`)
      .query({ serviceId: s.serviceId, date: s.day })
      .expect(200);
    const starts = after.body.slots.map((x: { startAt: string }) => new Date(x.startAt).toISOString());
    // 60-min booking at 10:00 blocks starts from 09:15 to 10:45
    expect(starts).not.toContain(new Date(s.at('10:00')).toISOString());
    expect(starts).not.toContain(new Date(s.at('09:15')).toISOString());
    expect(starts).toContain(new Date(s.at('09:00')).toISOString());
    expect(starts).toContain(new Date(s.at('11:00')).toISOString());
  });

  it('returns no slots on a business holiday', async () => {
    const s = await setup();
    await request(app).post('/api/holidays').set(auth(s.token)).send({ date: s.day }).expect(201);
    const res = await request(app)
      .get(`/api/public/${s.slug}/slots`)
      .query({ serviceId: s.serviceId, date: s.day })
      .expect(200);
    expect(res.body.slots).toEqual([]);
  });
});

describe('double booking protection', () => {
  it('two simultaneous requests for the same slot: exactly one succeeds', async () => {
    const s = await setup();
    const body = { serviceId: s.serviceId, staffId: s.staffId, startAt: s.at('10:00'), customer };

    const results = await Promise.all([
      request(app).post(`/api/public/${s.slug}/bookings`).send(body),
      request(app).post(`/api/public/${s.slug}/bookings`).send({ ...body, customer: { ...customer, email: 'b@test.com' } }),
    ]);

    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await Booking.countDocuments({ holdsSlot: true })).toBe(1);
  });

  it('20 parallel requests for one slot still create only one booking', async () => {
    const s = await setup();
    const body = { serviceId: s.serviceId, staffId: s.staffId, startAt: s.at('12:00'), customer };
    const results = await Promise.all(
      Array.from({ length: 20 }, () => request(app).post(`/api/public/${s.slug}/bookings`).send(body)),
    );
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    expect(results.filter((r) => r.status === 409)).toHaveLength(19);
  });

  it('without Redis, the MongoDB transaction alone prevents double booking (same start)', async () => {
    const s = await setup();
    const business = (await Business.findOne({ slug: s.slug }))!;
    const service = (await Service.findById(s.serviceId))!;
    const startAt = new Date(s.at('14:00'));

    const results = await Promise.allSettled(
      ['lock-a', 'lock-b'].map((lockToken) =>
        reserveSlot({ business, service, staffId: s.staffId, startAt, customer, lockToken }),
      ),
    );
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(await Booking.countDocuments({ holdsSlot: true })).toBe(1);
  });

  it('overlapping slots with different start times: only one wins', async () => {
    const s = await setup();
    const business = (await Business.findOne({ slug: s.slug }))!;
    const service = (await Service.findById(s.serviceId))!;

    // 15:00-16:00 and 15:30-16:30 overlap but have different start times,
    // so the unique index cannot catch this — the transaction must.
    const results = await Promise.allSettled([
      reserveSlot({ business, service, staffId: s.staffId, startAt: new Date(s.at('15:00')), customer, lockToken: 'a' }),
      reserveSlot({ business, service, staffId: s.staffId, startAt: new Date(s.at('15:30')), customer, lockToken: 'b' }),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
  });

  it('a cancelled booking frees the slot again', async () => {
    const s = await setup();
    const body = { serviceId: s.serviceId, staffId: s.staffId, startAt: s.at('10:00'), customer };
    const first = await request(app).post(`/api/public/${s.slug}/bookings`).send(body).expect(201);

    await request(app).patch(`/api/bookings/${first.body.booking._id}/cancel`).set(auth(s.token)).expect(200);
    await request(app).post(`/api/public/${s.slug}/bookings`).send(body).expect(201);
  });

  it('free services are confirmed immediately', async () => {
    const s = await setup(0);
    const res = await request(app)
      .post(`/api/public/${s.slug}/bookings`)
      .send({ serviceId: s.serviceId, startAt: s.at('10:00'), customer })
      .expect(201);
    expect(res.body.booking.status).toBe('confirmed');
  });
});
