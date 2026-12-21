import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { env } from '../config/env';
import { setPaymentGateway } from '../config/razorpay';
import { getRedis } from '../config/redis';
import '../models';
import { email, optionalPhone, password, personName } from '../validators/common';
import { createHolidaySchema, createServiceSchema } from '../validators/catalog.validator';
import { clearTestDb, startTestDb, stopTestDb } from './db';
import { auth, registerOwnerWithBusiness } from './helpers';

const app = createApp();
beforeAll(startTestDb);
afterAll(stopTestDb);
beforeEach(async () => {
  await clearTestDb();
  await getRedis().flushall();
});
afterEach(() => setPaymentGateway(undefined));

const ok = (schema: { safeParse: (v: unknown) => { success: boolean } }, v: unknown) => schema.safeParse(v).success;

describe('shared field rules', () => {
  it('names need letters, not just symbols or digits', () => {
    expect(ok(personName, '  Neha  ')).toBe(true);
    expect(ok(personName, '12')).toBe(false);
    expect(ok(personName, ' a ')).toBe(false);
  });

  it('emails are trimmed and lower-cased before the format check', () => {
    expect(email.parse('  Neha@Test.COM ')).toBe('neha@test.com');
    expect(ok(email, 'neha@')).toBe(false);
  });

  it('phones allow +, spaces and dashes with 7-15 digits; empty means none', () => {
    expect(ok(optionalPhone, '+91 98765 43210')).toBe(true);
    expect(ok(optionalPhone, '98765-43210')).toBe(true);
    expect(optionalPhone.parse('')).toBeUndefined();
    expect(ok(optionalPhone, 'call me')).toBe(false);
    expect(ok(optionalPhone, '12345')).toBe(false);
    expect(ok(optionalPhone, '1'.repeat(16))).toBe(false);
  });

  it('passwords need 8+ characters with a letter and a number', () => {
    expect(ok(password, 'password123')).toBe(true);
    expect(ok(password, 'password')).toBe(false);
    expect(ok(password, '12345678')).toBe(false);
    expect(ok(password, 'a1')).toBe(false);
  });

  it('paid services cost at least ₹1, because Razorpay rejects smaller orders', () => {
    const base = { name: 'Cut', durationMin: 30 };
    expect(ok(createServiceSchema, { ...base, priceInPaise: 0 })).toBe(true);
    expect(ok(createServiceSchema, { ...base, priceInPaise: 100 })).toBe(true);
    expect(ok(createServiceSchema, { ...base, priceInPaise: 50 })).toBe(false);
  });

  it('holiday dates must exist on the calendar', () => {
    expect(ok(createHolidaySchema, { date: '2028-02-29' })).toBe(true);
    expect(ok(createHolidaySchema, { date: '2027-02-29' })).toBe(false);
    expect(ok(createHolidaySchema, { date: '2026-13-01' })).toBe(false);
  });
});

describe('validation over HTTP', () => {
  it('returns field errors the form can show next to each input', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ name: '1', email: 'bad', password: 'short', phone: 'abc' })
      .expect(400);
    expect(res.body.message).toBe('Validation failed');
    expect(Object.keys(res.body.details).sort()).toEqual(['email', 'name', 'password', 'phone']);
    expect(res.body.details.password[0]).toMatch(/at least 8/);
  });

  it('rejects a staff login password without an email', async () => {
    const { token } = await registerOwnerWithBusiness(app);
    const res = await request(app).post('/api/staff').set(auth(token)).send({ name: 'Ravi', password: 'secret123' }).expect(400);
    expect(res.body.details.email[0]).toMatch(/email is needed/);
  });

  it('refuses a holiday in the past or the same day twice', async () => {
    const { token } = await registerOwnerWithBusiness(app);
    const past = await request(app).post('/api/holidays').set(auth(token)).send({ date: '2020-01-01' }).expect(400);
    expect(past.body.details.date[0]).toMatch(/today or a later/);
    await request(app).post('/api/holidays').set(auth(token)).send({ date: '2030-01-26' }).expect(201);
    const again = await request(app).post('/api/holidays').set(auth(token)).send({ date: '2030-01-26' }).expect(409);
    expect(again.body.message).toMatch(/already closed/);
  });

  it('lets the owner clear the business phone but not set a bad one', async () => {
    const { token } = await registerOwnerWithBusiness(app);
    await request(app).patch('/api/business/me').set(auth(token)).send({ phone: '' }).expect(200);
    const bad = await request(app).patch('/api/business/me').set(auth(token)).send({ phone: 'n/a' }).expect(400);
    expect(bad.body.details.phone).toBeDefined();
  });
});

describe('payments not configured', () => {
  const saved = { id: env.RAZORPAY_KEY_ID, secret: env.RAZORPAY_KEY_SECRET };
  beforeEach(() => {
    env.RAZORPAY_KEY_ID = undefined;
    env.RAZORPAY_KEY_SECRET = undefined;
  });
  afterEach(() => {
    env.RAZORPAY_KEY_ID = saved.id;
    env.RAZORPAY_KEY_SECRET = saved.secret;
  });

  it('tells the booking page up front and refuses paid bookings without holding the slot', async () => {
    const { token, business } = await registerOwnerWithBusiness(app);
    const svc = await request(app).post('/api/services').set(auth(token)).send({ name: 'Cut', priceInPaise: 50000, durationMin: 30 });
    await request(app).post('/api/staff').set(auth(token)).send({ name: 'Ravi', serviceIds: [svc.body.service._id] });

    // Keys removed above and no fake gateway installed.
    const page = await request(app).get(`/api/public/${business.slug}`).expect(200);
    expect(page.body.business.paymentsEnabled).toBe(false);
    const me = await request(app).get('/api/business/me').set(auth(token)).expect(200);
    expect(me.body.payments).toMatchObject({ enabled: false });
    expect(me.body.payments.reason).toMatch(/Razorpay test keys/);

    // Two days ahead, skipping Sunday (closed by default).
    let ahead = 2;
    const dayOf = (n: number) => new Date(Date.now() + n * 86_400_000);
    if (new Intl.DateTimeFormat('en-US', { timeZone: business.timezone, weekday: 'short' }).format(dayOf(ahead)) === 'Sun') ahead++;
    const date = new Intl.DateTimeFormat('en-CA', { timeZone: business.timezone }).format(dayOf(ahead));
    const { slots } = (await request(app).get(`/api/public/${business.slug}/slots?serviceId=${svc.body.service._id}&date=${date}`)).body;
    expect(slots.length).toBeGreaterThan(0);
    const res = await request(app)
      .post(`/api/public/${business.slug}/bookings`)
      .send({ serviceId: svc.body.service._id, startAt: slots[0].startAt, customer: { name: 'Neha', email: 'neha@test.com' } })
      .expect(503);
    expect(res.body.message).toMatch(/not set up/);

    const after = (await request(app).get(`/api/public/${business.slug}/slots?serviceId=${svc.body.service._id}&date=${date}`)).body;
    expect(after.slots[0].startAt).toBe(slots[0].startAt); // still free
  });
});
