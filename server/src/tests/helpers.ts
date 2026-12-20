import request from 'supertest';
import type { Express } from 'express';

export async function registerOwnerWithBusiness(app: Express, suffix = '1') {
  const reg = await request(app)
    .post('/api/auth/register')
    .send({ name: `Owner ${suffix}`, email: `owner${suffix}@test.com`, password: 'password123', role: 'owner' })
    .expect(201);
  const created = await request(app)
    .post('/api/business')
    .set('Authorization', `Bearer ${reg.body.accessToken}`)
    .send({ name: `Glow Salon ${suffix}`, timezone: 'Asia/Kolkata' })
    .expect(201);
  return { token: created.body.accessToken as string, business: created.body.business };
}

export const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

let fakeOrderSeq = 0;
/** Fake Razorpay: tests must never call the real API. */
export const fakeGateway = {
  async createOrder(p: { amount: number; currency: string }) {
    return { id: `order_fake_${++fakeOrderSeq}`, amount: p.amount, currency: p.currency };
  },
  async refundPayment(p: { amount: number }) {
    return { id: `rfnd_fake_${++fakeOrderSeq}`, amount: p.amount, status: 'processed' as const };
  },
};
