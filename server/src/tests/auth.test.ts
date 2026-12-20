import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import '../models';
import { clearTestDb, startTestDb, stopTestDb } from './db';

const app = createApp();

beforeAll(startTestDb);
afterAll(stopTestDb);
beforeEach(clearTestDb);

const owner = { name: 'Asha', email: 'asha@test.com', password: 'password123', role: 'owner' };

function refreshCookie(res: request.Response): string {
  const cookies = res.headers['set-cookie'] as unknown as string[];
  return cookies.find((c) => c.startsWith('refreshToken='))!.split(';')[0]!;
}

describe('auth', () => {
  it('registers, logs in and returns the current user', async () => {
    const reg = await request(app).post('/api/auth/register').send(owner).expect(201);
    expect(reg.body.user.role).toBe('owner');
    expect(reg.body.accessToken).toBeTypeOf('string');

    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: owner.email, password: owner.password })
      .expect(200);

    const me = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${login.body.accessToken}`)
      .expect(200);
    expect(me.body.user.email).toBe(owner.email);
  });

  it('rejects bad input and wrong password', async () => {
    await request(app).post('/api/auth/register').send({ email: 'x' }).expect(400);
    await request(app).post('/api/auth/register').send(owner).expect(201);
    await request(app).post('/api/auth/register').send(owner).expect(409);
    await request(app).post('/api/auth/login').send({ ...owner, password: 'wrongpass' }).expect(401);
  });

  it('rotates refresh tokens and detects reuse', async () => {
    const reg = await request(app).post('/api/auth/register').send(owner).expect(201);
    const first = refreshCookie(reg);

    const r1 = await request(app).post('/api/auth/refresh').set('Cookie', first).expect(200);
    const second = refreshCookie(r1);
    expect(second).not.toBe(first);

    // Re-using the first (already rotated) token revokes the whole family...
    await request(app).post('/api/auth/refresh').set('Cookie', first).expect(401);
    // ...so the newer token is dead too.
    await request(app).post('/api/auth/refresh').set('Cookie', second).expect(401);
  });

  it('blocks protected routes without a token', async () => {
    await request(app).get('/api/auth/me').expect(401);
  });
});
