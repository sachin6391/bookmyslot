/*
 * Self-contained API for the Playwright end-to-end tests: `npm run e2e:server`.
 * In-memory MongoDB replica set, in-memory Redis, a fake Razorpay gateway and a small fixed seed,
 * so the browser tests need nothing installed and never touch real data or real payments.
 */
import { E2E_PORT } from './e2e-env'; // must stay the first import
import http from 'node:http';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { createApp } from '../app';
import { connectDB } from '../config/db';
import { setPaymentGateway } from '../config/razorpay';
import { Business, Service, Staff, User } from '../models';
import { initSocket } from '../sockets';

export const E2E = {
  slug: 'e2e-salon',
  ownerEmail: 'owner@e2e.test',
  password: 'password123',
};

async function seed() {
  const passwordHash = await bcrypt.hash(E2E.password, 10);
  const owner = await User.create({ name: 'E2E Owner', email: E2E.ownerEmail, passwordHash, role: 'owner' });
  const business = await Business.create({
    ownerId: owner._id,
    name: 'E2E Salon',
    slug: E2E.slug,
    category: 'salon',
    timezone: 'Asia/Kolkata',
    workingHours: [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, isOpen: true, start: '09:00', end: '18:00' })),
  });
  owner.businessId = business._id;
  await owner.save();

  const services = await Service.create([
    { businessId: business._id, name: 'Free check-up', priceInPaise: 0, durationMin: 30 },
    { businessId: business._id, name: 'Haircut', priceInPaise: 50000, durationMin: 45 },
  ]);
  await Staff.create({ businessId: business._id, name: 'Ravi', serviceIds: services.map((s) => s._id) });
}

async function main() {
  const replSet = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
  await connectDB(replSet.getUri('bookmyslot-e2e'));
  await Promise.all(Object.values(mongoose.models).map((m) => m.syncIndexes()));
  await seed();

  let seq = 0;
  setPaymentGateway({
    async createOrder(p) {
      return { id: `order_e2e_${++seq}`, amount: p.amount, currency: p.currency };
    },
    async refundPayment(p) {
      return { id: `rfnd_e2e_${++seq}`, amount: p.amount, status: 'processed' };
    },
  });

  const server = http.createServer(createApp());
  initSocket(server);
  server.listen(Number(E2E_PORT), () => console.log(`E2E API running on http://localhost:${E2E_PORT}`));

  const shutdown = async () => {
    server.close();
    await mongoose.disconnect();
    await replSet.stop();
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());
}

main().catch((err) => {
  console.error('E2E server failed to start', err);
  process.exit(1);
});
