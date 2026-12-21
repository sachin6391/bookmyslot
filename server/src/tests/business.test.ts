import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import '../models';
import { clearTestDb, startTestDb, stopTestDb } from './db';
import { auth, registerOwnerWithBusiness } from './helpers';

const app = createApp();

beforeAll(startTestDb);
afterAll(stopTestDb);
beforeEach(clearTestDb);

describe('business setup', () => {
  it('creates a business with a slug and default working hours', async () => {
    const { token, business } = await registerOwnerWithBusiness(app);
    expect(business.slug).toBe('glow-salon-1');
    expect(business.workingHours).toHaveLength(7);

    const me = await request(app).get('/api/business/me').set(auth(token)).expect(200);
    expect(me.body.business.name).toBe('Glow Salon 1');
  });

  it('manages services, staff and holidays', async () => {
    const { token } = await registerOwnerWithBusiness(app);
    const svc = await request(app)
      .post('/api/services')
      .set(auth(token))
      .send({ name: 'Haircut', priceInPaise: 50000, durationMin: 30 })
      .expect(201);

    const staff = await request(app)
      .post('/api/staff')
      .set(auth(token))
      .send({ name: 'Ravi', serviceIds: [svc.body.service._id] })
      .expect(201);

    await request(app)
      .post('/api/holidays')
      .set(auth(token))
      .send({ date: '2030-01-26', staffId: staff.body.staff._id, reason: 'Leave' })
      .expect(201);

    const list = await request(app).get('/api/staff').set(auth(token)).expect(200);
    expect(list.body.staff).toHaveLength(1);
  });

  it('isolates tenants: owner B cannot see or edit owner A data', async () => {
    const a = await registerOwnerWithBusiness(app, 'a');
    const b = await registerOwnerWithBusiness(app, 'b');

    const svc = await request(app)
      .post('/api/services')
      .set(auth(a.token))
      .send({ name: 'Massage', priceInPaise: 100000, durationMin: 60 })
      .expect(201);

    const listB = await request(app).get('/api/services').set(auth(b.token)).expect(200);
    expect(listB.body.services).toHaveLength(0);

    await request(app)
      .patch(`/api/services/${svc.body.service._id}`)
      .set(auth(b.token))
      .send({ priceInPaise: 100 })
      .expect(404);

    // B cannot attach A's service to B's staff either.
    await request(app)
      .post('/api/staff')
      .set(auth(b.token))
      .send({ name: 'Intruder', serviceIds: [svc.body.service._id] })
      .expect(400);
  });

  it('validates working hours', async () => {
    const { token } = await registerOwnerWithBusiness(app);
    await request(app)
      .patch('/api/business/me')
      .set(auth(token))
      .send({ workingHours: [{ day: 1, isOpen: true, start: '18:00', end: '09:00' }] })
      .expect(400);
  });
});
