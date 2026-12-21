# BookMySlot

**Multi-tenant appointment booking SaaS for salons, gyms and consultants.**
A business sets up its services, staff, working hours and holidays, then shares one link —
`/b/your-business` — where customers pick a time, pay with Razorpay, and get email reminders.
The owner watches new bookings arrive live on a dashboard with revenue and busiest-hour charts.

![CI](https://github.com/USERNAME/bookmyslot/actions/workflows/ci.yml/badge.svg)

> Live demo: _add your Vercel URL here_ · Demo login: `demo@bookmyslot.dev` / `password123` (after `npm run seed`)

---

## Features

- **Multi-tenant** — every business's data is isolated by `businessId` taken from the signed JWT, with a test that proves it.
- **Auth** — JWT access token (15 min, in memory) + rotating refresh token (httpOnly cookie, hashed in DB, reuse detection). Roles: owner, staff, customer.
- **Business setup** — profile, booking link, services (price, duration, buffer), staff with their own services and hours, holidays and staff leave.
- **Slot engine** — turns working hours, staff, buffers, minimum notice, holidays and existing bookings into free times, timezone-aware.
- **No double booking** — Redis lock + MongoDB transaction + unique partial index; a concurrency test fires 20 parallel requests at one slot.
- **Payments** — Razorpay orders, checkout signature verification, signed and **idempotent** webhooks, slot released when payment fails or the popup is closed.
- **Refunds** — cancellation policy per business (full refund until N hours before, then X%), automatic Razorpay refunds on cancel and for late payments, `refund.*` webhooks, owner can retry a failed refund. A refund is claimed atomically first, so it is never sent twice.
- **Rescheduling** — customers and owners move a booking to a new time with the same three double-booking layers; reminders follow the new time.
- **Reminders** — BullMQ jobs: confirmation, 24 hours before, 1 hour before; auto-expiry of unpaid holds.
- **Live dashboard** — Socket.io pushes new bookings to the owner's room only; charts for revenue (including fees kept from late cancellations), busiest hours and top services.
- **Polished UI** — one design system (buttons, badges, accessible modals, toasts, skeletons, empty states), a public booking page with a sticky summary and times grouped by part of day, a bookings table with search, filters and pagination, mobile layouts and a keyboard-friendly dashboard. Fonts are self-hosted.
- **Validation on both sides** — every form checks fields as you type after the first submit, shows the message under the field and focuses the first problem; the API applies the same rules with Zod and returns per-field errors that land on the right input. If Razorpay keys are missing, the booking page and dashboard say so up front instead of failing at checkout.
- **Production-ready** — Zod validation everywhere, Docker, docker-compose, GitHub Actions CI, deploy guide.

## Tech stack

| Layer | Tech |
|---|---|
| Frontend | Next.js 16 (App Router, Cache Components), React 19, TypeScript, Tailwind CSS 4, Recharts, socket.io-client |
| Backend | Node.js 22, Express 5, TypeScript (strict), Zod 4, MVC |
| Data | MongoDB (Mongoose 9) with transactions, Redis (ioredis) |
| Jobs / realtime | BullMQ, Socket.io |
| Payments | Razorpay (test mode) |
| Testing | Vitest, Supertest, mongodb-memory-server (replica set), ioredis-mock, Playwright (E2E) |
| DevOps | Docker (multi-stage), docker-compose, GitHub Actions, Vercel, Render, MongoDB Atlas, Upstash |

## Architecture

```mermaid
flowchart LR
    subgraph Browser
        C[Customer<br/>/b/business-slug]
        O[Owner dashboard]
    end

    subgraph Vercel
        N[Next.js client<br/>rewrites /api/* to the API]
    end

    subgraph Render
        A[Express API<br/>routes → controllers → services → models]
        S[Socket.io]
        W[BullMQ worker]
    end

    M[(MongoDB Atlas<br/>replica set)]
    R[(Upstash Redis)]
    RZ[Razorpay]
    E[SMTP email]

    C -->|HTTPS| N
    O -->|HTTPS| N
    N -->|/api proxy| A
    O <-->|websocket + JWT| S
    A --> M
    A -->|slot locks, queue| R
    W -->|jobs| R
    W --> M
    W --> E
    A -->|create order| RZ
    RZ -->|signed webhook| A
    C -->|Checkout| RZ
    A -->|booking:new| S
```

### Booking flow

```mermaid
sequenceDiagram
    participant U as Customer
    participant API
    participant Redis
    participant Mongo
    participant RZ as Razorpay
    U->>API: POST /public/:slug/bookings
    API->>API: validate time with slot engine
    API->>Redis: SET lock NX PX 600000
    Redis-->>API: OK (or nil → 409)
    API->>Mongo: transaction: $inc staff.bookingVersion, check overlap, insert pending booking
    API->>RZ: create order (amount from DB)
    API-->>U: booking + order id
    U->>RZ: pay in Checkout
    RZ-->>API: webhook payment.captured (signed)
    API->>Mongo: pending → confirmed (conditional update)
    API->>Redis: release lock
    API-->>U: owner dashboard gets booking:new, reminders queued
```

## How I solved double booking

Two customers can see the same free slot and press **Book** at the same moment. Three layers make sure only one wins:

1. **Redis lock (fast path, 10-minute hold).**
   `SET lock:slot:<staffId>:<startISO> <random token> NX PX 600000` succeeds for exactly one request.
   Losers get `409` in about a millisecond, with no database work. The lock also holds the slot while the customer pays.
   It is released with a Lua compare-and-delete, so a request can only delete **its own** lock.
2. **MongoDB transaction (source of truth).**
   Inside one transaction: `$inc` the staff member's `bookingVersion`, check for an overlapping booking, insert.
   Because every booking transaction for a staff member writes that same document, two concurrent transactions
   hit a **write conflict** and MongoDB aborts one. On retry it sees the winner and returns `409`.
   This also catches **overlapping** times with different starts (10:00–11:00 vs 10:30–11:30), which a unique index cannot.
3. **Unique partial index** on `(staffId, startAt)` where `holdsSlot: true`.
   This is the last line of defence. Cancelled, failed and expired bookings unset `holdsSlot`, so they free the slot again.

Proof — [server/src/tests/booking.test.ts](server/src/tests/booking.test.ts):
- 2 simultaneous requests for one slot → statuses `[201, 409]`, exactly 1 booking in the database
- 20 parallel requests → 1 × `201`, 19 × `409`
- the same race **without Redis** (transaction only) → still exactly one booking
- overlapping slots with different start times → only one wins

## How payment idempotency works

A payment can be reported more than once: the Checkout callback **and** the webhook, and Razorpay retries webhooks.

- **Signatures first.** Checkout: `HMAC_SHA256(order_id|payment_id, key_secret)`. Webhook: `HMAC_SHA256(raw body, webhook_secret)`, computed over the **raw bytes** (the JSON parser keeps `req.rawBody`) and compared with `crypto.timingSafeEqual`.
- **Event de-duplication.** Each webhook's `x-razorpay-event-id` is stored with a unique index. An event already processed is acknowledged and skipped. `processedAt` is written only after success, so a crash half-way lets the retry run again.
- **State-machine updates.** Confirming is `findOneAndUpdate({ razorpayOrderId, status: 'pending_payment' }, { status: 'confirmed' })`. Only the first caller matches; every replay is a no-op.
- **Failure releases the slot.** `payment.failed`, or closing the popup, sets the booking to `failed`, unsets `holdsSlot` and deletes the Redis lock.
- **Late success.** If a payment succeeds after the hold was released, the server re-takes the slot with the same transaction rules. If someone else already has it, the payment is refunded in full automatically.
- The amount always comes from the booking in the database, never from the client. Only `rzp_test_` keys are accepted.

Tests: [server/src/tests/payment.test.ts](server/src/tests/payment.test.ts).

## Project structure

```
bookmyslot/
├── client/                Next.js app
│   └── src/
│       ├── app/           routes: /, /login, /register, /onboarding, /dashboard/*, /my-bookings, /b/[businessSlug]
│       ├── components/    UI, charts, booking flow
│       └── lib/           api client (auto refresh), auth context, socket, types
├── server/                Express API
│   └── src/
│       ├── config/        env (Zod), db, redis, razorpay
│       ├── models/        Mongoose schemas
│       ├── validators/    Zod schemas
│       ├── controllers/   thin HTTP layer
│       ├── services/      business logic (slot engine, booking, payment, analytics)
│       ├── routes/        Express routers
│       ├── middlewares/   auth, roles, tenant guard, errors
│       ├── jobs/          BullMQ queue + worker, email templates
│       ├── sockets/       Socket.io
│       └── tests/         Vitest + Supertest
├── docker-compose.yml
├── .github/workflows/ci.yml
├── PLAN.md  DEPLOY.md  INTERVIEW.md  CLAUDE.md
```

## API overview

| Area | Endpoints |
|---|---|
| Auth | `POST /api/auth/register · login · refresh · logout`, `GET /api/auth/me` |
| Business | `POST /api/business`, `GET/PATCH /api/business/me` |
| Catalog | `/api/services`, `/api/staff`, `/api/holidays` (CRUD, tenant-scoped) |
| Bookings | `GET /api/bookings`, `GET /api/bookings/me`, `PATCH /api/bookings/:id/cancel`, `POST /api/bookings/:id/refund/retry`, `GET /api/bookings/:id/reschedule-slots`, `PATCH /api/bookings/:id/reschedule` |
| Public | `GET /api/public/:slug`, `GET /api/public/:slug/slots`, `POST /api/public/:slug/bookings` |
| Payments | `POST /api/payments/verify`, `POST /api/payments/webhook`, `POST /api/payments/:bookingId/fail` |
| Dashboard | `GET /api/dashboard/stats?days=30` |

Full details: [PLAN.md](PLAN.md).

## Getting started

### Prerequisites
- Node.js 22+
- MongoDB **running as a replica set** (transactions need it) — use Docker, MongoDB Atlas, or a local `mongod --replSet`
- Redis (optional for local development — see below)

### Option A — Docker for the backend
```bash
git clone https://github.com/USERNAME/bookmyslot.git && cd bookmyslot
docker compose up --build            # API :5000 + Mongo (replica set) + Redis
cd client && cp .env.example .env.local && npm install && npm run dev
```

### Option B — run everything locally
```bash
# 1. MongoDB as a single-node replica set (any free port)
mongod --replSet rs0 --port 27018 --dbpath ./.mongo-data
mongosh --port 27018 --eval "rs.initiate({_id:'rs0',members:[{_id:0,host:'127.0.0.1:27018'}]})"

# 2. API
cd server
cp .env.example .env     # set MONGO_URI=mongodb://127.0.0.1:27018/bookmyslot?replicaSet=rs0 and JWT_ACCESS_SECRET
npm install
npm run seed             # optional demo data
npm run dev              # http://localhost:5000

# 3. Client
cd ../client
cp .env.example .env.local
npm install
npm run dev              # http://localhost:3000
```

**No Redis installed?** Set `REDIS_URL=mock` in `server/.env`. Slot locks use an in-memory Redis and background
jobs (reminders) are switched off. Everything else works.

**Payments:** add Razorpay **test** keys to `server/.env` to book paid services. Free services work without keys.
**Emails:** without `SMTP_HOST` they are printed to the console.

### Tests
```bash
cd server
npm test        # 70 tests: auth, tenant isolation, slot engine, concurrency, payments, refunds, reschedule, webhooks, sockets, analytics
npm run lint    # ESLint + tsc --noEmit

cd ../client
npx playwright install chromium   # once
npm run e2e     # browser tests: guest booking, paid booking -> reschedule -> cancel with refund, form validation, owner search + cancel, live dashboard
```
The E2E run is self-contained: Playwright starts `server/src/scripts/e2e-server.ts` (in-memory MongoDB replica set,
in-memory Redis, fake Razorpay, fixed seed) on port 5055 and a production build of the client on port 3100, so it
does not touch your dev servers or data. In the browser, Razorpay Checkout is replaced by a stand-in that returns a
correctly signed response, so the real server-side signature check still runs.
On Windows, if the downloaded MongoDB test binary fails to start (missing VC++ runtime), point the tests at your
installed `mongod` with `MONGOMS_SYSTEM_BINARY=C:/Program Files/MongoDB/Server/<version>/bin/mongod.exe` in `server/.env`.

### Deploy
Step-by-step for Vercel + Render + MongoDB Atlas + Upstash Redis: **[DEPLOY.md](DEPLOY.md)**.

## Screenshots

| | |
|---|---|
| ![Owner dashboard](docs/screenshots/dashboard.png) | ![Public booking page](docs/screenshots/booking-page.png) |
| Owner dashboard — live bookings and charts | Public booking page `/b/glow-studio` |
| ![Services](docs/screenshots/services.png) | ![Razorpay checkout](docs/screenshots/checkout.png) |
| Services and staff setup | Razorpay test checkout |

_Add your own screenshots to `docs/screenshots/`._

## What I would add next
- Socket.io Redis adapter for multiple API instances
- Recurring appointments and Google Calendar sync
- SMS or WhatsApp reminders

## License
MIT
