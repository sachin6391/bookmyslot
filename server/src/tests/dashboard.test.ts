import { DateTime } from 'luxon';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { getRedis } from '../config/redis';
import '../models';
import { Booking } from '../models/Booking';
import { clearTestDb, startTestDb, stopTestDb } from './db';
import { auth, registerOwnerWithBusiness } from './helpers';

const app = createApp();
beforeAll(startTestDb);
afterAll(stopTestDb);
beforeEach(async () => {
  await clearTestDb();
  await getRedis().flushall();
});

describe('dashboard stats', () => {
  it('aggregates revenue, busiest hours and top services for confirmed bookings only', async () => {
    const { token, business } = await registerOwnerWithBusiness(app);
    const svc = await request(app)
      .post('/api/services')
      .set(auth(token))
      .send({ name: 'Haircut', priceInPaise: 50000, durationMin: 30 });
    const staff = await request(app).post('/api/staff').set(auth(token)).send({ name: 'Ravi', serviceIds: [svc.body.service._id] });

    const base = DateTime.now().setZone('Asia/Kolkata').plus({ days: 1 }).set({ hour: 10, minute: 0, second: 0, millisecond: 0 });
    const make = (i: number, status: string) => {
      const startAt = base.plus({ hours: i }).toJSDate();
      return {
        businessId: business._id,
        serviceId: svc.body.service._id,
        staffId: staff.body.staff._id,
        customer: { name: 'C', email: `c${i}@t.com` },
        startAt,
        endAt: startAt,
        blockedUntil: startAt,
        status,
        priceInPaise: 50000,
      };
    };
    await Booking.insertMany([make(0, 'confirmed'), make(1, 'confirmed'), make(2, 'cancelled')]);

    const res = await request(app).get('/api/dashboard/stats?days=7').set(auth(token)).expect(200);
    expect(res.body.totals).toMatchObject({ revenue: 100000, bookings: 2, upcoming: 2, averageTicket: 50000 });
    expect(res.body.revenueByDay).toHaveLength(7);
    expect(res.body.revenueByDay.at(-1).revenue).toBe(100000);
    expect(res.body.busiestHours[10].bookings).toBe(1);
    expect(res.body.busiestHours[11].bookings).toBe(1);
    expect(res.body.topServices[0]).toMatchObject({ name: 'Haircut', bookings: 2 });
  });
  it('counts the fee kept from late cancellations as revenue, not as bookings', async () => {
    const { token, business } = await registerOwnerWithBusiness(app);
    const svc = await request(app)
      .post('/api/services')
      .set(auth(token))
      .send({ name: 'Haircut', priceInPaise: 50000, durationMin: 30 });
    const staff = await request(app).post('/api/staff').set(auth(token)).send({ name: 'Ravi', serviceIds: [svc.body.service._id] });

    const base = DateTime.now().setZone('Asia/Kolkata').plus({ days: 1 }).set({ hour: 10, minute: 0, second: 0, millisecond: 0 });
    const paidAt = new Date();
    const make = (i: number, status: string, extra: Record<string, unknown> = {}) => {
      const startAt = base.plus({ hours: i }).toJSDate();
      return {
        businessId: business._id,
        serviceId: svc.body.service._id,
        staffId: staff.body.staff._id,
        customer: { name: 'C', email: `c${i}@t.com` },
        startAt,
        endAt: startAt,
        blockedUntil: startAt,
        status,
        priceInPaise: 50000,
        ...extra,
      };
    };
    await Booking.insertMany([
      make(0, 'confirmed', { paidAt }),
      // late cancel: 30000 refunded, 20000 kept
      make(1, 'cancelled', { paidAt, refund: { status: 'processed', amountInPaise: 30000 } }),
      // a refund still in flight is owed to the customer: only 10000 kept
      make(2, 'cancelled', { paidAt, refund: { status: 'pending', amountInPaise: 40000 } }),
      // full refund and unpaid cancel: nothing kept
      make(3, 'cancelled', { paidAt, refund: { status: 'processed', amountInPaise: 50000 } }),
      make(4, 'cancelled'),
      // payment captured, policy refunds 0%: everything kept
      make(5, 'cancelled', { paidAt }),
      make(6, 'expired'),
    ]);

    const res = await request(app).get('/api/dashboard/stats?days=7').set(auth(token)).expect(200);
    expect(res.body.totals).toMatchObject({
      revenue: 50000 + 20000 + 10000 + 50000,
      cancellationRevenue: 80000,
      bookings: 1,
      averageTicket: 50000,
    });
    expect(res.body.revenueByDay.at(-1)).toMatchObject({ revenue: 130000, bookings: 1 });
    expect(res.body.busiestHours.reduce((n: number, h: { bookings: number }) => n + h.bookings, 0)).toBe(1);
    expect(res.body.topServices[0]).toMatchObject({ name: 'Haircut', bookings: 1, revenue: 130000 });
  });
});
