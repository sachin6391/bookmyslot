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

const HOUR = 60 * 60 * 1000;

/** Owner with one service + staff member and bookings at the given hour offsets from now. */
async function businessWithBookings(suffix: string, offsets: { hours: number; name: string; email?: string; status?: string }[]) {
  const { token, business } = await registerOwnerWithBusiness(app, suffix);
  const svc = await request(app).post('/api/services').set(auth(token)).send({ name: 'Cut', priceInPaise: 0, durationMin: 30 });
  const staff = await request(app).post('/api/staff').set(auth(token)).send({ name: 'Ravi', serviceIds: [svc.body.service._id] });
  await Booking.insertMany(
    offsets.map((o) => {
      const startAt = new Date(Date.now() + o.hours * HOUR);
      return {
        businessId: business._id,
        serviceId: svc.body.service._id,
        staffId: staff.body.staff._id,
        customer: { name: o.name, email: o.email ?? `${o.name.toLowerCase().replace(/\W/g, '')}@t.com` },
        startAt,
        endAt: startAt,
        blockedUntil: startAt,
        status: o.status ?? 'confirmed',
        priceInPaise: 0,
      };
    }),
  );
  return token;
}

describe('GET /api/bookings (list)', () => {
  it('paginates with totals, newest first', async () => {
    const token = await businessWithBookings(
      'p',
      Array.from({ length: 7 }, (_, i) => ({ hours: -(i + 1) * 24, name: `Customer ${i}` })),
    );
    const page1 = await request(app).get('/api/bookings?limit=3').set(auth(token)).expect(200);
    expect(page1.body).toMatchObject({ total: 7, page: 1, pages: 3 });
    expect(page1.body.bookings.map((b: { customer: { name: string } }) => b.customer.name)).toEqual([
      'Customer 0',
      'Customer 1',
      'Customer 2',
    ]);
    const page3 = await request(app).get('/api/bookings?limit=3&page=3').set(auth(token)).expect(200);
    expect(page3.body.bookings).toHaveLength(1);
    expect(page3.body.bookings[0].customer.name).toBe('Customer 6');
  });

  it('splits upcoming (soonest first) from past (latest first)', async () => {
    const token = await businessWithBookings('w', [
      { hours: 48, name: 'Later' },
      { hours: 2, name: 'Soon' },
      { hours: -2, name: 'Recent' },
      { hours: -48, name: 'Old' },
    ]);
    const names = (res: request.Response) => res.body.bookings.map((b: { customer: { name: string } }) => b.customer.name);
    expect(names(await request(app).get('/api/bookings?when=upcoming').set(auth(token)))).toEqual(['Soon', 'Later']);
    expect(names(await request(app).get('/api/bookings?when=past').set(auth(token)))).toEqual(['Recent', 'Old']);
  });

  it('searches customer name, email and phone, treating the query as plain text', async () => {
    const token = await businessWithBookings('s', [
      { hours: 5, name: 'Priya Sharma', email: 'priya@t.com' },
      { hours: 6, name: 'Rahul', email: 'rahul.k@t.com' },
      { hours: 7, name: 'Rahulx', email: 'rahulxk@t.com' },
    ]);
    const search = async (q: string) =>
      (await request(app).get(`/api/bookings?q=${encodeURIComponent(q)}`).set(auth(token)).expect(200)).body;
    expect((await search('PRIYA')).total).toBe(1);
    // "." must not act as a regex wildcard: only rahul.k matches, not rahulxk.
    const dotted = await search('rahul.k');
    expect(dotted.total).toBe(1);
    expect(dotted.bookings[0].customer.email).toBe('rahul.k@t.com');
    expect((await search('(')).total).toBe(0); // would be an invalid regex if not escaped
  });

  it('combines status filter and search, and never leaks another business', async () => {
    const a = await businessWithBookings('a', [
      { hours: 3, name: 'Asha' },
      { hours: 4, name: 'Asha', status: 'cancelled' },
    ]);
    await businessWithBookings('b', [{ hours: 3, name: 'Asha' }]);
    const res = await request(app).get('/api/bookings?q=asha&status=cancelled').set(auth(a)).expect(200);
    expect(res.body.total).toBe(1);
    const all = await request(app).get('/api/bookings?q=asha').set(auth(a)).expect(200);
    expect(all.body.total).toBe(2);
  });

  it('rejects an invalid page or search', async () => {
    const token = await businessWithBookings('v', []);
    await request(app).get('/api/bookings?page=0').set(auth(token)).expect(400);
    await request(app).get(`/api/bookings?q=${'x'.repeat(81)}`).set(auth(token)).expect(400);
    await request(app).get('/api/bookings?when=soon').set(auth(token)).expect(400);
  });
});
