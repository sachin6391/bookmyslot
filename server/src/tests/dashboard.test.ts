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
});
