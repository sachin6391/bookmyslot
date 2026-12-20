import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { DateTime } from 'luxon';
import { io as connect, type Socket } from 'socket.io-client';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { getRedis } from '../config/redis';
import { sendBookingEmail } from '../jobs/emails';
import { reminderDelays } from '../jobs/queue';
import '../models';
import { closeSocket, initSocket } from '../sockets';
import { clearTestDb, startTestDb, stopTestDb } from './db';
import { auth, registerOwnerWithBusiness } from './helpers';

const app = createApp();
const server = http.createServer(app);
let url = '';
const sockets: Socket[] = [];

beforeAll(async () => {
  await startTestDb();
  initSocket(server);
  await new Promise<void>((resolve) => server.listen(0, resolve));
  url = `http://localhost:${(server.address() as AddressInfo).port}`;
});
afterAll(async () => {
  sockets.forEach((s) => s.close());
  await closeSocket();
  server.close();
  await stopTestDb();
});
beforeEach(async () => {
  await clearTestDb();
  await getRedis().flushall();
});

function connectAs(token: string): Promise<Socket> {
  const socket = connect(url, { auth: { token }, transports: ['websocket'] });
  sockets.push(socket);
  return new Promise((resolve, reject) => {
    socket.on('connect', () => resolve(socket));
    socket.on('connect_error', reject);
  });
}

async function freeServiceBusiness(suffix: string) {
  const { token, business } = await registerOwnerWithBusiness(app, suffix);
  const allOpen = [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, isOpen: true, start: '09:00', end: '18:00' }));
  await request(app).patch('/api/business/me').set(auth(token)).send({ workingHours: allOpen });
  const svc = await request(app)
    .post('/api/services')
    .set(auth(token))
    .send({ name: 'Free consult', priceInPaise: 0, durationMin: 30 });
  await request(app).post('/api/staff').set(auth(token)).send({ name: 'Ravi', serviceIds: [svc.body.service._id] });
  return { token, slug: business.slug as string, serviceId: svc.body.service._id as string };
}

const startAt = () =>
  DateTime.now().setZone('Asia/Kolkata').plus({ days: 2 }).set({ hour: 11, minute: 0, second: 0, millisecond: 0 }).toUTC().toISO();

describe('live dashboard (Socket.io)', () => {
  it('pushes new bookings to the owner of that business only', async () => {
    const a = await freeServiceBusiness('a');
    const b = await freeServiceBusiness('b');
    const ownerA = await connectAs(a.token);
    const ownerB = await connectAs(b.token);

    let bReceived = false;
    ownerB.on('booking:new', () => (bReceived = true));
    const received = new Promise<{ customer: { name: string } }>((resolve) => ownerA.on('booking:new', resolve));

    await request(app)
      .post(`/api/public/${a.slug}/bookings`)
      .send({ serviceId: a.serviceId, startAt: startAt(), customer: { name: 'Neha', email: 'neha@test.com' } })
      .expect(201);

    expect((await received).customer.name).toBe('Neha');
    await new Promise((r) => setTimeout(r, 100));
    expect(bReceived).toBe(false);
  });

  it('rejects connections without a valid owner/staff token', async () => {
    await expect(connectAs('not-a-token')).rejects.toThrow('Unauthorized');
    const customer = await request(app)
      .post('/api/auth/register')
      .send({ name: 'Cust', email: 'c@test.com', password: 'password123', role: 'customer' });
    await expect(connectAs(customer.body.accessToken)).rejects.toThrow('Forbidden');
  });
});

describe('reminders', () => {
  it('schedules 24h and 1h reminders only when they are still in the future', () => {
    const now = Date.parse('2030-01-01T00:00:00Z');
    const in2Days = new Date(now + 48 * 3600_000);
    const in3Hours = new Date(now + 3 * 3600_000);
    expect(reminderDelays(in2Days, now).map((r) => r.kind)).toEqual(['reminder-24h', 'reminder-1h']);
    expect(reminderDelays(in3Hours, now)).toEqual([{ kind: 'reminder-1h', delay: 2 * 3600_000 }]);
  });

  it('does not email reminders for cancelled bookings', async () => {
    const a = await freeServiceBusiness('a');
    const res = await request(app)
      .post(`/api/public/${a.slug}/bookings`)
      .send({ serviceId: a.serviceId, startAt: startAt(), customer: { name: 'Neha', email: 'neha@test.com' } })
      .expect(201);
    const id = res.body.booking._id;

    expect(await sendBookingEmail(id, 'reminder-24h')).toBe(true);
    await request(app).patch(`/api/bookings/${id}/cancel`).set(auth(a.token)).expect(200);
    expect(await sendBookingEmail(id, 'reminder-24h')).toBe(false);
  });
});
