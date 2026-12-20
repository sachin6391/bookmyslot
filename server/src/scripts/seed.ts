/* Demo data: `npm run seed`. Removes and recreates the demo business only. */
import bcrypt from 'bcryptjs';
import { DateTime } from 'luxon';
import mongoose from 'mongoose';
import { connectDB } from '../config/db';
import { Booking, Business, Holiday, Payment, Service, Staff, User } from '../models';

const OWNER_EMAIL = 'demo@bookmyslot.dev';
const PASSWORD = 'password123';
const TZ = 'Asia/Kolkata';
const names = ['Aarav', 'Diya', 'Kabir', 'Meera', 'Rohan', 'Saanvi', 'Vihaan', 'Anaya', 'Ishaan', 'Kiara'];

async function clearDemo() {
  const owner = await User.findOne({ email: OWNER_EMAIL });
  const business = owner && (await Business.findOne({ ownerId: owner._id }));
  if (business) {
    const businessId = business._id;
    await Promise.all([
      Booking.deleteMany({ businessId }),
      Payment.deleteMany({ businessId }),
      Service.deleteMany({ businessId }),
      Staff.deleteMany({ businessId }),
      Holiday.deleteMany({ businessId }),
      User.deleteMany({ businessId }),
      business.deleteOne(),
    ]);
  }
  await User.deleteMany({ email: { $in: [OWNER_EMAIL, 'staff@bookmyslot.dev'] } });
}

async function seed() {
  await connectDB();
  await clearDemo();
  const passwordHash = await bcrypt.hash(PASSWORD, 12);

  const owner = await User.create({ name: 'Priya Sharma', email: OWNER_EMAIL, passwordHash, role: 'owner' });
  const business = await Business.create({
    ownerId: owner._id,
    name: 'Glow Studio',
    slug: 'glow-studio',
    category: 'salon',
    description: 'Hair, skin and spa in the heart of Indiranagar.',
    phone: '+91 98765 43210',
    address: '12th Main, Indiranagar, Bengaluru',
    timezone: TZ,
  });
  owner.businessId = business._id;
  await owner.save();

  const services = await Service.create([
    { businessId: business._id, name: 'Haircut', priceInPaise: 49900, durationMin: 30, bufferMin: 10 },
    { businessId: business._id, name: 'Hair colour', priceInPaise: 199900, durationMin: 90, bufferMin: 15 },
    { businessId: business._id, name: 'Facial', priceInPaise: 129900, durationMin: 60 },
    { businessId: business._id, name: 'Head massage', priceInPaise: 59900, durationMin: 30 },
    { businessId: business._id, name: 'Free consultation', priceInPaise: 0, durationMin: 15 },
  ]);
  const allServiceIds = services.map((s) => s._id);

  const staffUser = await User.create({
    name: 'Ravi Kumar',
    email: 'staff@bookmyslot.dev',
    passwordHash,
    role: 'staff',
    businessId: business._id,
  });
  const staff = await Staff.create([
    { businessId: business._id, userId: staffUser._id, name: 'Ravi Kumar', email: staffUser.email, serviceIds: allServiceIds },
    { businessId: business._id, name: 'Anjali Rao', serviceIds: allServiceIds.slice(1, 4) },
  ]);

  // Past confirmed bookings over 60 days so the charts have data (no clashes: one per staff per hour slot).
  const bookings = [];
  const today = DateTime.now().setZone(TZ).startOf('day');
  for (let d = 60; d >= 1; d--) {
    const day = today.minus({ days: d });
    if (day.weekday === 7) continue; // closed on Sunday
    const perDay = 2 + ((d * 7) % 5);
    for (let i = 0; i < perDay; i++) {
      const service = services[(d + i) % 4]!;
      const member = staff[i % 2]!;
      const hour = [10, 11, 12, 15, 16, 17, 18][(d + i * 3) % 7]!;
      const startAt = day.set({ hour });
      const start = startAt.toJSDate();
      const end = startAt.plus({ minutes: service.durationMin }).toJSDate();
      bookings.push({
        businessId: business._id,
        serviceId: service._id,
        staffId: member._id,
        customer: { name: names[(d + i) % names.length]!, email: `customer${d}${i}@example.com` },
        startAt: start,
        endAt: end,
        blockedUntil: new Date(end.getTime() + service.bufferMin * 60_000),
        status: 'confirmed',
        priceInPaise: service.priceInPaise,
        createdAt: startAt.minus({ days: 2 }).toJSDate(),
      });
    }
  }
  // De-duplicate on (staff, start) to respect the unique index.
  const seen = new Set<string>();
  const unique = bookings.filter((b) => {
    const key = `${b.staffId}-${b.startAt.getTime()}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  await Booking.insertMany(unique, { timestamps: false });

  console.log(`Seeded "${business.name}" with ${unique.length} past bookings.`);
  console.log(`Owner login: ${OWNER_EMAIL} / ${PASSWORD}`);
  console.log(`Staff login: staff@bookmyslot.dev / ${PASSWORD}`);
  console.log(`Public page: http://localhost:3000/b/${business.slug}`);
  await mongoose.disconnect();
}

seed().catch((err) => {
  console.error(err);
  process.exit(1);
});
