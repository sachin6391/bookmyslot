# BookMySlot — Build Plan

## 1. Folder structure

```
bookmyslot/
├── CLAUDE.md  PLAN.md  INTERVIEW.md  README.md  DEPLOY.md
├── docker-compose.yml
├── .github/workflows/ci.yml
├── server/
│   ├── Dockerfile  .env.example  package.json  tsconfig.json  eslint.config.mjs  vitest.config.ts
│   └── src/
│       ├── index.ts              # boot: db, redis, http server, socket, workers
│       ├── app.ts                # express app (no listen) — used by tests
│       ├── config/               # env.ts (zod), db.ts, redis.ts, razorpay.ts
│       ├── models/               # mongoose schemas
│       ├── validators/           # zod schemas per module
│       ├── controllers/          # thin: read req -> call service -> send res
│       ├── services/             # business logic (auth, slots, booking, payment, analytics...)
│       ├── routes/               # express routers
│       ├── middlewares/          # auth, roles, validate, tenant, error handler
│       ├── jobs/                 # BullMQ queues + workers (reminders, booking expiry)
│       ├── sockets/              # socket.io setup + emit helpers
│       ├── utils/                # ApiError, asyncHandler, jwt, crypto, time
│       └── tests/                # vitest + supertest + mongodb-memory-server
└── client/
    ├── package.json  next.config.ts  tsconfig.json  .env.example
    └── src/
        ├── app/
        │   ├── page.tsx                       # landing
        │   ├── login/  register/              # auth
        │   ├── onboarding/                    # owner creates business
        │   ├── dashboard/                     # owner/staff area
        │   │   ├── page.tsx                   # charts + live bookings
        │   │   ├── business/ services/ staff/ holidays/ bookings/
        │   ├── my-bookings/                   # customer bookings
        │   └── b/[businessSlug]/page.tsx      # public booking page
        ├── components/                        # UI pieces
        └── lib/                               # api client, auth context, socket, types
```

## 2. MongoDB schemas

All tenant collections carry `businessId` and are indexed on it.

### User
| field | type | notes |
|---|---|---|
| name | string | |
| email | string | unique, lowercase |
| passwordHash | string | bcrypt |
| role | `owner` \| `staff` \| `customer` | |
| businessId | ObjectId? | set for owner (after onboarding) and staff |
| phone | string? | |
| timestamps | | |

### RefreshToken (sessions)
| field | type | notes |
|---|---|---|
| userId | ObjectId | |
| tokenHash | string | sha256 of the token, unique |
| family | string | rotation family id (reuse detection) |
| expiresAt | Date | TTL index |
| revokedAt | Date? | |

### Business
| field | type | notes |
|---|---|---|
| ownerId | ObjectId | |
| name, description, phone, address | string | |
| slug | string | unique, used in `/b/[slug]` |
| category | `salon` \| `gym` \| `consultant` \| `other` | |
| timezone | string | IANA, default `Asia/Kolkata` |
| currency | string | `INR` |
| slotIntervalMin | number | default 15 |
| minNoticeMin | number | earliest bookable time from now |
| bookingWindowDays | number | how far ahead customers can book |
| workingHours | `[{ day: 0-6, isOpen, start: "HH:mm", end: "HH:mm" }]` | business default |

### Service
`businessId, name, description, priceInPaise (int), durationMin, bufferMin, isActive` — which staff perform it lives only on `Staff.serviceIds` (one source of truth)

### Staff
`businessId, userId?, name, email, phone, serviceIds[], workingHours? (overrides business), isActive, bookingVersion (int — bumped inside booking transactions)`

### Holiday
`businessId, staffId? (null = whole business closed), date ("YYYY-MM-DD" in business tz), reason` — unique `(businessId, staffId, date)`

### Booking
| field | type | notes |
|---|---|---|
| businessId, serviceId, staffId | ObjectId | |
| customerId | ObjectId? | if logged in |
| customer | `{ name, email, phone }` | snapshot |
| startAt, endAt | Date (UTC) | |
| blockedUntil | Date (UTC) | endAt + service buffer; overlap checks use this |
| status | `pending_payment` \| `confirmed` \| `cancelled` \| `failed` \| `expired` | |
| holdsSlot | boolean? | `true` while pending/confirmed, unset otherwise |
| priceInPaise | number | snapshot |
| lockToken | string? | Redis lock owner token |
| holdExpiresAt | Date? | pending booking auto-expires (10 min) |
| razorpayOrderId, razorpayPaymentId | string? | |

Indexes: **unique `(staffId, startAt)` partial on `holdsSlot: true`** (last line of defence against double booking), `(businessId, startAt)`, `(razorpayOrderId)`.

### Payment
`businessId, bookingId, razorpayOrderId (unique), razorpayPaymentId, amountInPaise, currency, status (created|paid|failed), raw` 

### WebhookEvent
`eventId (unique), event, processedAt` — makes webhook handling idempotent.

## 3. API endpoints (`/api`)

### Auth
| method | path | who |
|---|---|---|
| POST | /auth/register | public (role owner or customer) |
| POST | /auth/login | public |
| POST | /auth/refresh | refresh cookie (rotation) |
| POST | /auth/logout | refresh cookie |
| GET | /auth/me | logged in |

### Business (owner)
| method | path |
|---|---|
| POST | /business — create (onboarding) |
| GET / PATCH | /business/me — profile, settings, working hours |

### Services / Staff / Holidays (owner; staff can read)
| method | path |
|---|---|
| GET, POST | /services |
| PATCH, DELETE | /services/:id |
| GET, POST | /staff |
| PATCH, DELETE | /staff/:id |
| GET, POST | /holidays |
| DELETE | /holidays/:id |

### Bookings (owner/staff)
| method | path |
|---|---|
| GET | /bookings?when=upcoming\|past&q&status&staffId&from&to&page&limit — paginated `{ bookings, total, page, pages }`; `q` searches customer name/email/phone as plain text |
| PATCH | /bookings/:id/cancel — paid booking: refund per cancellation policy |
| POST | /bookings/:id/refund/retry — owner retries a refund that failed at the gateway |
| GET | /bookings/:id/reschedule-slots?date&staffId? — free times for moving this booking (its own slot counts as free) |
| PATCH | /bookings/:id/reschedule `{ startAt, staffId? }` — customer (own, inside the free-cancellation window) or owner/staff |
| GET | /bookings/me (customer) |

### Public (no login)
| method | path |
|---|---|
| GET | /public/:slug — business + active services + staff |
| GET | /public/:slug/slots?serviceId&date&staffId? |
| POST | /public/:slug/bookings — lock slot, create pending booking, create Razorpay order |

### Payments
| method | path |
|---|---|
| POST | /payments/verify — client-side checkout signature verify |
| POST | /payments/webhook — Razorpay webhook (raw body, signature, idempotent) |
| POST | /payments/:bookingId/fail — customer closed/failed checkout -> release slot |

### Dashboard
| GET | /dashboard/stats?days=30 — revenue per day, busiest hours, top services, totals |

### Socket.io
Client connects with access token -> joins room `business:<id>`. Events: `booking:new`, `booking:updated`.

## 4. Double-booking strategy (3 layers)
1. **Redis lock** `SET lock:slot:<staffId>:<startISO> <token> NX PX 600000` — fast rejection, 10-min hold while paying.
2. **MongoDB transaction**: check overlap + `$inc staff.bookingVersion` + insert booking. Concurrent transactions on the same staff write the same document -> write conflict -> one aborts.
3. **Unique partial index** `(staffId, startAt)` where `holdsSlot: true` — even if everything above failed, the DB rejects the duplicate.

## 5. Phase-wise build order
| phase | scope |
|---|---|
| 1 | Setup client + server, env, Mongo connection, JWT access + refresh (rotation, httpOnly cookie), roles |
| 2 | Business profile, services, staff, working hours, holidays — all `businessId`-scoped |
| 3 | Slot engine, public booking API, Redis lock (10 min), transaction + unique index, concurrency test |
| 4 | Razorpay order, verify, webhook signature, idempotent webhook, release lock on failure |
| 5 | BullMQ reminders (24h, 1h) + expiry job, Socket.io live dashboard |
| 6 | Owner dashboard with charts, public booking page `/b/[businessSlug]` |
| 7 | Dockerfile, docker-compose, GitHub Actions CI, deploy guide (Vercel, Render, Atlas, Upstash) |
| 8 | README with mermaid architecture |
| 9 | Refunds: Razorpay Refunds API, cancellation policy (full refund until N hours, then X%), auto-refund of late payments, `refund.*` webhooks, owner retry |
| 10 | Reschedule: move a confirmed booking to a new time in one transaction (same service, no new payment), reminders re-scheduled |
| 11 | Playwright E2E for the booking flow (free + paid with a fake Razorpay), self-contained e2e server, CI job |
| 12 | Analytics revenue = money kept: confirmed price + late-cancel fees (price − refund); counts stay confirmed-only |
| 13 | UI overhaul: design system, public booking page, dashboard shell, bookings search/filters/pagination (API), accessible modals and toasts |
| 14 | Form validation on client and server (shared rules, per-field errors), payments-not-configured handling, ₹1 minimum for paid services |

### Refund rules (phase 9)
- Business fields `freeCancelHours` (default 24) and `lateCancelRefundPercent` (default 50).
- Customer cancels ≥ `freeCancelHours` before start: full refund; later: `lateCancelRefundPercent`, rounded down to whole paise. Owner/staff cancels: always full.
- Payment statuses: `created -> paid -> refund_pending -> refunded | refund_failed` (`refund_failed -> refund_pending` on retry). The booking keeps a copy `refund: { status, amountInPaise }` for lists.
- A payment that arrives for a booking that is cancelled/failed/expired and whose slot is gone is refunded in full automatically.
