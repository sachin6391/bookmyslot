# INTERVIEW.md — explaining BookMySlot

Each phase has a short explanation in simple English (how I would say it in an interview) and
5 questions an interviewer could ask, with short answers. Read them out loud for practice.

---

## Phase 1 — Setup + Auth

### How I explain it
"BookMySlot is a monorepo with two apps: a Next.js client and an Express API, both in TypeScript with strict mode.
On the server I follow MVC: routes only map URLs, controllers read the request and validate it with Zod,
services hold the business logic, and Mongoose models talk to MongoDB. All config comes from environment
variables, and I validate them with Zod at startup, so the app fails fast if a key is missing.

For auth I use two tokens. The access token is a short-lived JWT (15 minutes) that the client keeps in memory
and sends in the Authorization header. The refresh token is a long random string stored in an httpOnly cookie,
so JavaScript cannot read it, which protects it from XSS. In the database I store only its SHA-256 hash.

Refresh tokens rotate: each one works only once. When it is used, I mark it revoked and give a new one in the
same 'family'. If someone uses an old token again, that means it was stolen, so I revoke the whole family and the
user must log in again. Roles are owner, staff and customer, checked by a `requireRole` middleware.
The Next.js app proxies `/api` to Express with rewrites, so the cookie is same-origin and works even when the
frontend is on Vercel and the API is on Render."

### Questions
1. **Why not store the JWT in localStorage?**
   Any XSS script can read localStorage. I keep the access token in memory and the refresh token in an httpOnly cookie that JavaScript cannot touch.
2. **Why is the access token short-lived?**
   A JWT cannot be revoked easily. If it leaks, a 15-minute expiry limits the damage; the refresh token gets a new one silently.
3. **What is refresh-token rotation and reuse detection?**
   Each refresh token is single-use. Using a revoked token again means it was copied, so I revoke every token in that login family.
4. **Why hash refresh tokens in the database?**
   Same reason as passwords: if the database leaks, the attacker cannot use the stored values as tokens.
5. **Why validate env variables with Zod?**
   The server crashes at startup with a clear message instead of failing later at runtime with `undefined` keys.

---

## Phase 2 — Business setup (multi-tenant)

### How I explain it
"Each business is a tenant. An owner registers, then creates one business, which gets a unique slug used in the
public booking link. In the same MongoDB transaction I create the business and save its id on the owner's user,
so I never get a business without an owner or an owner pointing to nothing. After that I issue a fresh access
token, because the token now has to carry the `businessId` claim.

Every tenant collection — services, staff, holidays, and later bookings — has a `businessId` field with an index.
The `businessId` always comes from the verified JWT, never from the request body. Every query filters by it,
for example `findOneAndUpdate({ _id: id, businessId })`. So if owner B sends owner A's service id, the query finds
nothing and returns 404. I have a test that proves this isolation.

Working hours are stored as 7 days with `HH:mm` strings in the business timezone. Staff can override them.
Holidays can close the whole business or one staff member for a date. Services and staff are soft-deleted
(archived), because old bookings still point to them."

### Questions
1. **How do you make the app multi-tenant?**
   Shared database, shared collections, and a `businessId` on every tenant document. The id comes from the JWT and every query filters by it.
2. **Why take `businessId` from the token and not the request?**
   The client can send anything. The token is signed by the server, so the user cannot pretend to be another business.
3. **Why return 404 instead of 403 for another tenant's record?**
   A 403 confirms the record exists. A 404 leaks nothing about other tenants.
4. **Why soft delete services and staff?**
   Past bookings and revenue reports reference them. Hard delete would break history.
5. **What are other multi-tenancy designs?**
   Database-per-tenant or schema-per-tenant give stronger isolation but cost more to run. Shared collections with a tenant key are the usual choice for a SaaS with many small tenants.

---

## Phase 3 — Slot engine + booking (the most important part)

### How I explain it
"The slot engine is a pure function. It takes the date, the business timezone, that day's working hours,
service duration and buffer, the slot interval, the minimum notice, and the list of busy intervals. It walks the
working day step by step and keeps a start time only if the service ends before closing time and the
appointment plus its buffer does not overlap any existing booking. Because it has no database access,
I unit-test it easily. All times are stored in UTC; I use Luxon to convert the business's local working hours
to UTC, so it works across timezones and daylight saving.

The availability service loads the data for the engine: business-wide holidays close the day, staff leave
removes that staff member, staff can have their own hours, and only bookings that still hold a slot count as busy.

To stop double booking I use three layers:
1. **Redis lock** — `SET key token NX PX 600000`. Only one request gets the lock for that staff and start time.
   It also holds the slot for 10 minutes while the customer pays. I release it with a small Lua script that deletes
   the key only if the token is mine, so I never delete someone else's lock.
2. **MongoDB transaction** — inside the transaction I first increment `bookingVersion` on the staff document,
   then check for overlapping bookings, then insert. Two transactions for the same staff now write the same
   document, so MongoDB aborts one with a write conflict. On retry it sees the winner's booking and returns 409.
   This also catches overlapping slots that start at different times, like 10:00–11:00 and 10:30–11:30.
3. **Unique partial index** on `(staffId, startAt)` where `holdsSlot: true`. Cancelled or expired bookings unset
   `holdsSlot`, so they no longer block the slot.

My test fires 2 requests — and also 20 — at the same slot at the same time, and proves exactly one gets 201
and the rest get 409. Another test skips Redis completely and shows the transaction alone is still safe."

### Questions
1. **Why do you need Redis if MongoDB already prevents double booking?**
   Redis rejects losers in about a millisecond, before any database work, and it holds the slot for 10 minutes during payment. MongoDB is the source of truth if Redis fails or the lock expires.
2. **What happens if the server crashes while holding a Redis lock?**
   The lock has a TTL, so it expires on its own after 10 minutes. The pending booking has `holdExpiresAt`, and an expiry step frees it too.
3. **Why not just use the unique index?**
   It only stops the same start time. Overlapping bookings with different start times need the transaction plus the write-conflict trick on the staff document.
4. **Why is the slot engine a pure function?**
   It has no side effects, so unit tests are fast and cover edge cases like buffers, closed days and minimum notice without a database.
5. **How do you handle timezones?**
   I store UTC in the database. Working hours are local `HH:mm` strings that Luxon converts using the business's IANA timezone, so daylight saving is handled correctly.

---

## Phase 4 — Payment (Razorpay)

### How I explain it
"When a customer books a paid service, the slot is held (Redis lock plus a `pending_payment` booking) and the
server creates a Razorpay order for the exact price stored on the booking. The amount never comes from the
client, so nobody can change the price in the browser. The client opens Razorpay Checkout with that order id.

There are two ways I learn that a payment succeeded:
1. **Checkout callback** — the browser sends `order_id`, `payment_id` and `signature`. I recompute
   `HMAC_SHA256(order_id|payment_id, key_secret)` and compare it in constant time.
2. **Webhook** — Razorpay calls my server. I verify `x-razorpay-signature`, an HMAC of the *raw* request body
   with the webhook secret. That's why I keep the raw bytes in the JSON body parser: re-serialising the JSON would
   change the bytes and break the signature.

Both paths can arrive, in any order and more than once, so the handling is idempotent at two levels:
- every webhook event id is stored with a unique index; an event already processed is skipped;
- the state change is a conditional update: `findOneAndUpdate({ orderId, status: 'pending_payment' }, { status: 'confirmed' })`.
  Only the first call matches; later calls change nothing.

If the payment fails or the customer closes the popup, I mark the booking `failed`, unset `holdsSlot` and
delete the Redis lock, so the slot is free again immediately. If a payment succeeds *after* that — Razorpay lets
customers retry — I try to take the slot back with the same transaction rules. If someone else already booked it,
the payment is marked `refund_required`. I only allow test-mode keys (`rzp_test_`)."

### Questions
1. **What does idempotent mean, and why do webhooks need it?**
   Doing it twice gives the same result as doing it once. Razorpay retries webhooks, and both the callback and the webhook can confirm the same payment.
2. **Why verify the signature on the raw body?**
   The HMAC is over exact bytes. Parsing and re-stringifying JSON can change spacing or key order, so verification would fail or could be bypassed.
3. **Why use `timingSafeEqual` for signatures?**
   A normal string compare stops at the first different character, and that timing difference can leak the signature byte by byte.
4. **What if the webhook handler crashes half-way?**
   I set `processedAt` only after success. A retry of that event runs again, which is safe because each step is a conditional update.
5. **Why not trust the client's "payment success" message?**
   Anyone can call the API. Only a valid HMAC signature, made with a secret the client never sees, proves Razorpay approved the payment.

---

## Phase 5 — Reminders (BullMQ) + live updates (Socket.io)

### How I explain it
"Sending emails inside the HTTP request would make booking slow and fragile, so I use BullMQ, a job queue on
Redis. When a booking is confirmed I add three jobs: a confirmation email right away, and two **delayed** jobs
for 24 hours and 1 hour before the appointment. If the booking is only 3 hours away, the 24h reminder is skipped.
Each job has a deterministic id like `reminder-24h-<bookingId>`, so scheduling twice never creates duplicates,
and on cancel I remove the jobs by id. The worker also re-checks that the booking is still confirmed before
sending, in case something changed. Jobs retry 3 times with exponential backoff.

There is also an `expire-hold` job 10 minutes after a pending booking is created. It frees the slot in MongoDB
if the customer never paid. That's a backup to the Redis TTL and the lazy cleanup in the availability query.

For live updates I use Socket.io. The owner's dashboard connects with its access token; the server verifies
the JWT in a handshake middleware and puts the socket into a room called `business:<id>`. When a booking is
confirmed I emit `booking:new` only to that room, so one business never sees another business's bookings.
These side effects are wrapped so that a Redis or socket failure is logged but never breaks the booking itself."

### Questions
1. **Why a queue instead of `setTimeout` for reminders?**
   `setTimeout` is lost on restart or deploy and does not work across multiple servers. BullMQ stores jobs in Redis, so they survive restarts and retry on failure.
2. **How do you avoid sending a reminder for a cancelled booking?**
   I remove the delayed jobs on cancel, and the worker checks `status === 'confirmed'` before sending, as a second guard.
3. **How do you secure the socket connection?**
   The JWT is sent in the handshake `auth` field and verified in `io.use`. Customers are rejected, and owners join only their own business room.
4. **How would you scale Socket.io to several servers?**
   Add the Socket.io Redis adapter so an emit on one server reaches clients connected to another. Also use sticky sessions or websocket-only transport.
5. **Why can the worker run in the same process as the API?**
   It's simpler and fits one free instance. Under load I'd run it as a separate process with `RUN_WORKER=false` on the API, using the `worker.ts` entry point.

---

## Phase 6 — Owner dashboard + public booking page

### How I explain it
"The dashboard stats come from one MongoDB aggregation with `$facet`, so one query returns four results:
revenue per day, busiest hours, top services and totals. Dates are grouped with `$dateToString` and `$hour`
using the business timezone; otherwise a 9:30 AM booking in India would be counted at 4 AM UTC. Days with no
bookings are filled with zeros in code, so the chart's time axis has no gaps. Booking counts and busiest hours use
confirmed bookings only; revenue also includes the fee kept from late cancellations (see Phase 12).

On the client I use Recharts: an area chart for revenue over time and bar charts for busiest hours and top
services. Each chart has a tooltip on hover and a 'Show table' toggle with the exact numbers, which also helps
screen-reader users. The latest-bookings list updates live over Socket.io and shows a small toast.

The public page `/b/[businessSlug]` is a step-by-step flow: service, staff (or 'any available'), date, time,
then details. After `POST /bookings`, a free service is confirmed at once. For a paid one, I load Razorpay
Checkout with the order id from the server. On success I send the signature to `/payments/verify`; if the
customer closes the popup I call `/payments/:id/fail` so the slot is released immediately instead of waiting 10 minutes.

With Next.js Cache Components, the page shell is prerendered and the `params` are read inside a `<Suspense>`
boundary. All API calls go through a Next.js rewrite, so the refresh cookie stays same-origin."

### Questions
1. **Why one aggregation with `$facet` instead of four queries?**
   It's one round trip and one scan of the matching bookings. Each facet is a sub-pipeline over the same matched documents.
2. **Why apply the timezone in the aggregation?**
   MongoDB stores UTC. Without the business timezone, days and hours shift, and the busiest-hours chart would be wrong for an Indian salon.
3. **What happens if two customers pick the same time on the public page?**
   Both see it as free, but only one `POST` wins (Redis lock plus transaction). The other gets a 409, a clear message, and a refreshed list of times.
4. **How does the client keep the user logged in?**
   The access token lives in memory. On page load and on any 401, the client calls `/auth/refresh` with the httpOnly cookie. Parallel 401s share a single refresh request.
5. **Why release the slot when the Razorpay popup is closed?**
   Otherwise the slot stays blocked for the full 10-minute hold, and other customers lose it for nothing.

---

## Phase 7 — Docker, CI and deployment

### How I explain it
"The server has a multi-stage Dockerfile. The first stage installs all dependencies and compiles TypeScript.
The second stage starts from a clean Node Alpine image, installs only production dependencies and copies in the
compiled `dist` folder. The final image is small, has no compiler or test tools, runs as the non-root `node`
user, and has a health check on `/api/health`.

`docker-compose` runs the server, MongoDB and Redis together. MongoDB is started as a single-node replica set,
because transactions do not work on a standalone server; the health check initiates the replica set on first start.
The server waits until Mongo and Redis are healthy.

GitHub Actions runs on every push and pull request: lint and type-check, the Vitest suite (including the
double-booking concurrency test, on an in-memory MongoDB replica set), a production build of both apps, and a
Docker image build. In production the client is on Vercel, the API on Render, the database on MongoDB Atlas, and
Redis on Upstash. All secrets live in each platform's environment variables, never in git."

### Questions
1. **Why a multi-stage Docker build?**
   The final image contains only what runs in production — smaller, faster to deploy, and less attack surface.
2. **Why does MongoDB need a replica set here?**
   Multi-document transactions need a replica set. Atlas clusters are replica sets by default; locally I start a single-node one.
3. **How do the tests run in CI without a real database?**
   `mongodb-memory-server` starts a real `mongod` binary in memory as a replica set, and Redis is replaced with `ioredis-mock`. The tests are real integration tests, but need no external service.
4. **How do you keep secrets out of the repository?**
   `.env` is in `.gitignore`, only `.env.example` with empty values is committed, and the server validates required variables at startup.
5. **What breaks on the free tiers, and how would you fix it?**
   Render free sleeps, so delayed reminder jobs run late. I'd use a paid instance or a separate background worker, and keep an eye on the Upstash command quota because BullMQ polls Redis.

---

## Phase 8 — The 60-second project pitch

"BookMySlot is a multi-tenant appointment booking SaaS, like Calendly, for salons, gyms and consultants.
It's a TypeScript monorepo: Next.js on the front end, Express with an MVC structure and MongoDB on the back end.
Owners set up services, staff, hours and holidays; customers book on a public link and pay with Razorpay.

The hardest problem was **double booking**. I solved it in three layers: a Redis lock with a 10-minute TTL
for fast rejection and to hold the slot during payment, a MongoDB transaction that bumps a version on the staff
document to force write conflicts, and a unique partial index as the last guard. I have a test that sends 20
parallel requests for one slot and proves exactly one succeeds.

The second was **payment reliability**. Webhooks are signature-verified on the raw body and processed
idempotently, using event-id de-duplication plus conditional state transitions, and a failed payment releases
the slot immediately. BullMQ sends reminders 24 hours and 1 hour before the appointment, and Socket.io pushes new
bookings live to the owner's dashboard. It runs in Docker with CI on GitHub Actions and is deployed on Vercel,
Render, Atlas and Upstash."

### Questions
1. **What would you change to handle 100x traffic?**
   Run several API instances behind a load balancer with the Socket.io Redis adapter, split out the worker, add read-heavy caching of availability with short TTLs, and index-check the slow queries.
2. **What was the hardest bug or decision?**
   Realising a unique index cannot stop *overlapping* bookings with different start times. That's why I added the version bump inside the transaction.
3. **Why MongoDB and not PostgreSQL?**
   The data is document-shaped (working hours, customer snapshot) and Mongo transactions cover the booking case. In Postgres I would use an exclusion constraint on a time range instead.
4. **How did you test it?**
   Unit tests for the pure slot engine; integration tests with Supertest on a real in-memory MongoDB replica set for auth, tenant isolation, concurrency, payments, webhooks, sockets and analytics; CI on every push.
5. **What did you learn?**
   Correctness under concurrency needs layered guarantees and a test that proves them; and external callbacks like webhooks must always be treated as duplicated and out of order.

---

## Phase 9 — Refunds and cancellation policy

### How I explain it
"Before this phase, cancelling a paid booking freed the slot but kept the customer's money, and a payment that
arrived for a slot someone else had taken was only *marked* `refund_required`. Now both go back through the
Razorpay Refunds API.

**How much** is a pure function, `refundAmountFor`: if the business cancels, it's always a full refund. If the
customer cancels at least `freeCancelHours` before the start, it's a full refund; later, it's
`lateCancelRefundPercent`, rounded down to whole paise because money is stored as integers.

**Never twice** is the important part. Before calling Razorpay I *claim* the refund with a conditional update:
`findOneAndUpdate({ bookingId, status: { $in: ['paid', 'refund_failed'] } }, { status: 'refund_pending' })`.
Only one request can win that update, so a double click, three parallel cancel requests (there's a test for
this), an owner's retry and a webhook can't send two refunds. Cancelling the booking itself is also a conditional
update, so the losing requests get a 409.

**Async result.** Razorpay answers `processed`, `pending` or `failed`. `pending` is finished later by the
`refund.processed` / `refund.failed` webhook, which only changes a payment that is still `refund_pending`, so
duplicate or out-of-order events do nothing. If the API call itself throws, the payment goes to `refund_failed`
and the owner sees a *Retry refund* button.

The booking keeps a small copy of the refund state (`refund: { status, amountInPaise }`) so booking lists can
show it without a join; the Payment document stays the source of truth."

### Questions
1. **How do you make sure a refund is never sent twice?**
   A compare-and-set on the payment status before the gateway call. Only the request that moves it from `paid` to `refund_pending` calls Razorpay; everyone else sees no match and stops.
2. **What if the server crashes after Razorpay refunded but before you saved it?**
   The payment stays `refund_pending`, and the `refund.processed` webhook (matched on the payment id) completes it. If the call timed out instead, the payment is `refund_failed`, but a later `refund.processed` webhook still moves it to `refunded`, so the owner is never offered a retry for money already returned. For a full refund, a duplicate call would also be rejected by Razorpay because the amount would exceed what was captured.
3. **Why compute the refund on the server?**
   Same reason as the price: the client could send any amount. The server uses the stored price, the stored policy and the server clock.
4. **Why does the business cancelling always give a full refund?**
   The customer did nothing wrong. Policy penalties only apply to the customer's own late cancellations.
5. **What happens to a payment for a booking that was cancelled before it was paid?**
   `markPaid` tries to re-take the slot only for expired/failed bookings. A cancelled booking is never revived, so the payment is refunded in full.

---

## Phase 10 — Rescheduling

### How I explain it
"Rescheduling moves a confirmed booking to a new time for the same service and price, so there's no new payment.
It goes through the same three layers as a new booking. First the slot engine checks the new time, with one change:
`getAvailability` takes an `excludeBookingId`, so the booking's own current slot counts as free and you can move
10:00 to 10:30 even though the two overlap. Then there's a Redis lock on the new slot, and then a MongoDB
transaction that bumps the staff version, checks for overlaps (ignoring itself) and updates the booking.

The update is conditional on the *old* staff and start time:
`findOneAndUpdate({ _id, status: 'confirmed', staffId: old, startAt: old }, { $set: new })`. So if the same booking
is moved twice at once, only one request matches; the other gets a 409. That's optimistic concurrency without
a version field. There are tests for both races: two bookings racing for one new slot, and one booking moved
twice in parallel.

If no staff member is chosen, I keep the current one when they're free at the new time; otherwise anyone free.
Customers can reschedule online only inside the free-cancellation window. Otherwise 'move it to next month,
then cancel early' would get around the late-cancellation fee. The owner can always reschedule.

**Reminders.** Email job ids now include the start time (`reminder-24h-<id>-<startMs>`), and each job carries the
`startAt` it was made for. After a move I remove the old reminders and schedule new ones. Even if an old job
slipped through, the worker skips it because the booking's start time no longer matches."

### Questions
1. **Why not cancel and create a new booking?**
   That would need a new payment and refund, lose the booking id and history, and leave a window where the customer has neither slot. A move is one transaction, so it either fully happens or doesn't.
2. **Why exclude the booking's own slot from availability?**
   Otherwise its current interval blocks overlapping new times. Moving 10:00 to 10:30 would look impossible.
3. **How do you stop two concurrent reschedules of the same booking?**
   The update's filter includes the old start time and staff. After the first commit, the second filter no longer matches, so it returns null and I return a 409.
4. **Why put the start time in the reminder job id?**
   BullMQ ignores a job whose id already exists, including completed ones it keeps. With the old ids, a moved booking might never get a 24h reminder for its new time. A start-time-specific id plus a start-time check in the worker makes stale reminders harmless.
5. **Why limit customer reschedules?**
   Rescheduling must not become a way around the cancellation policy. Owners have context, so they aren't limited.

---

## Phase 11 — End-to-end tests (Playwright)

### How I explain it
"The API already had integration tests. Phase 11 tests what a user actually does in a real browser. There are
three journeys: a guest books a free service; a customer registers, pays, reschedules, then cancels and sees the
refund; and the owner sees a new booking appear on the dashboard live, without reloading.

The tests are **self-contained**. Playwright's `webServer` starts an e2e API (`e2e-server.ts`) with an in-memory
MongoDB *replica set* (transactions need one), in-memory Redis, a fake Razorpay gateway and a fixed seed. It also
starts a production build of the Next.js client, pointed at that API. Both run on their own ports, so the tests need
nothing installed, never touch real data, and run the same way on my laptop and in GitHub Actions.

**Payments without Razorpay.** I intercept the `checkout.razorpay.com` script with `page.route` and serve a tiny
stand-in. When it 'pays', it calls a function exposed from the test process, which signs
`order_id|payment_id` with the test key secret. The browser then sends that to `/payments/verify` exactly like
real Checkout would, so the server's real HMAC verification still runs. Only the third party is faked, not my code.

**Not flaky by design.** Locators are by role and label, like a user sees the page, not CSS classes. I wait on real
signals instead of sleeping. For the live test I wait until the Socket.io websocket receives its `40` (connected)
frame before creating the booking. Every run uses unique emails, so tests also pass against an e2e server reused
from a previous run. CI runs it as its own job and uploads the trace and screenshots when it fails."

### Questions
1. **What's the difference between your integration tests and E2E tests?**
   Integration tests call the API with Supertest and check the database: fast and precise. E2E tests drive the real UI in Chromium through the Next.js proxy, cookies, Socket.io and the browser checkout flow. They catch wiring bugs the API tests can't see.
2. **How do you test payments without hitting Razorpay?**
   On the server, the gateway is an interface, and the e2e server swaps in a fake. In the browser, the Checkout script is replaced with a stand-in that returns a correctly signed response, so signature verification is still real.
3. **How do you keep E2E tests from being flaky?**
   Role/label locators, Playwright's auto-waiting assertions, waiting on real events (the websocket connect frame) instead of timeouts, one worker against one seeded backend, and unique data per run.
4. **Why a production build instead of `next dev`?**
   It's what users get: no dev-only behaviour, and the same build CI ships. It also lets the e2e stack run on its own port next to my normal dev server.
5. **Why only three E2E tests?**
   They're slow and expensive compared to API tests, so they cover the money-critical journeys end to end. The edge cases (races, policies, idempotency) live in the 54 faster integration tests.

---

## Phase 12 — Revenue that matches the money

### How I explain it
"After refunds existed, the dashboard was wrong: revenue counted only confirmed bookings. If a customer cancelled
late and got 50% back, the business still kept the other 50%, but the chart showed zero. So I changed what
revenue means: **the money the business keeps**, not the price of confirmed bookings.

In the `$facet` aggregation I add one computed field, `kept`, per booking:
- confirmed → the full price;
- cancelled after payment (`paidAt` set) → price minus `refund.amountInPaise`;
- anything else (unpaid cancel, failed, expired) → 0.

A refund that is still *pending* or has *failed* is subtracted too: that money is owed to the customer, so
counting it as revenue would overstate the numbers. Booking counts, busiest hours and the average ticket still use
confirmed bookings only, because a cancelled appointment never happened. The revenue tile shows how much came from
late-cancel fees, so the owner can see why revenue is higher than bookings × price."

### Questions
1. **Why subtract a refund that hasn't gone through yet?**
   Revenue should be conservative. The business has promised that money back; if the refund fails, the owner retries it, it doesn't become income.
2. **Why not count the cancelled booking in "bookings"?**
   Bookings measures appointments. Mixing in cancellations would inflate the busiest-hours chart and lower the average ticket.
3. **Why use the booking's copy of the refund instead of joining payments?**
   The booking already stores `refund: { status, amountInPaise }` for lists, kept in sync by the refund service, so the aggregation stays a single-collection `$facet` with no `$lookup` per row.
4. **How did you test it?**
   One integration test inserts every case — confirmed, late cancel, pending refund, full refund, unpaid cancel, 0% refund, expired — and checks totals, the daily series, busiest hours and top services.

---

## Phase 13 — UI overhaul

### How I explain it
"The features worked but the UI looked like a prototype. I rebuilt it around a small design system instead of
restyling page by page: `Button` (variants, sizes, loading state), `Badge`, `Card`, `PageHeader`, `EmptyState`,
`Skeleton`, an accessible `Modal`, a promise-based `useConfirm()` that replaces `window.confirm`, and app-wide
toasts. Every page then uses the same pieces, so spacing, colours and states are consistent.

The biggest UX fix was on the owner's bookings page: it loaded up to 200 rows at once. I added server-side
pagination, an Upcoming/Past split, status and staff filters, and search by customer name, email or phone. The
search is a case-insensitive regex, but I escape the user's text first, so `rahul.k` matches only that email and
`(` doesn't crash the query. It is still filtered by `businessId` first, so search can never cross tenants.

The public booking page now has the business up top (hours today, address, phone), service cards with
descriptions, times grouped into morning/afternoon/evening, a sticky summary with the price and cancellation
policy, and a confirmation screen with 'Add to Google Calendar'. On phones it scrolls to the next step after
each choice.

I also fixed real bugs I found while reviewing: archiving a service, deactivating staff and removing a holiday
had no error handling (a failed request silently did nothing); working-hours time inputs had no labels for
screen readers; and fonts came from Google Fonts at build time, so offline builds fell back to Arial. Fonts are
now self-hosted with the `geist` package."

### Questions
1. **Why build a design system for a small app?**
   Consistency and speed. When the loading button, confirm dialog and empty state exist once, every page gets them right, and a fix lands everywhere.
2. **Why server-side pagination instead of paging in the browser?**
   A busy salon has thousands of bookings. Sending all of them is slow and wastes memory; the API returns one page plus `total`, and MongoDB uses the `(businessId, startAt)` index.
3. **What can go wrong with search?**
   Regex injection: user text like `.*` or `(` would change or break the query. I escape it, cap it at 80 characters in Zod, and always scope by `businessId`.
4. **How did you make the modal accessible?**
   `role="dialog"`, `aria-modal`, labelled by its title, focus moves in on open and back on close, Tab is trapped inside, Escape and the backdrop close it, and body scroll is locked.
5. **How did you test the UI?**
   The E2E suite drives the new UI by roles and labels. A new test searches for a booking, checks Escape closes the confirm dialog without cancelling, then cancels and sees the toast. I also took screenshots of every page on desktop and mobile and fixed what looked wrong.

---

## Phase 14 — Validation everywhere, and a payment bug

### How I explain it
"The API already validated every request with Zod, but the rules were thin and the UI showed only one error at
the top of the form. I tightened the server rules in one place (`validators/common.ts`): names must contain letters,
emails are trimmed and lower-cased *before* the format check, phones allow `+`, spaces and dashes with 7–15 digits,
passwords need a letter and a number, dates must exist on the calendar (2027-02-29 is rejected), and holidays
can't be in the past (checked in the business's timezone) or added twice.

On the client, `lib/validation.ts` mirrors those rules and a small `useForm` hook runs them: on submit first, then
live as the user types, so errors disappear as they're fixed. `Field` wires `aria-invalid` and
`aria-describedby` to the input, so a screen reader reads the error with the field, and focus jumps to the first
problem. The server stays the source of truth: its per-field `details` are mapped back onto the same fields.

The payment failure had two causes. Locally there were simply no Razorpay keys, so every paid booking returned
503 at the very last step. Now the public page gets `paymentsEnabled`, stops at service selection with a clear
message, the owner sees a banner saying exactly what to set, the API refuses *before* holding a slot, and a 401 from
Razorpay says 'keys rejected' instead of 'try again'. The second cause was latent: a service priced under ₹1 could
be saved, but Razorpay's minimum order is ₹1, so it could never be paid. Validation now requires 0 or at least ₹1."

### Questions
1. **Why validate on the client if the server validates anyway?**
   Speed and clarity for the user: instant, specific messages without a round trip. The server still validates everything, because any client can be bypassed.
2. **How do you keep the two sets of rules in sync?**
   They live in one file on each side with the same messages, and the server's per-field errors are shown on the same inputs, so a mismatch still produces a clear message. With a shared package I'd import one Zod schema in both.
3. **Why trim before checking the email?**
   Zod runs checks in order. `z.email().trim()` rejects `" a@b.com"` before trimming; `z.string().trim().pipe(z.email())` normalises first.
4. **What did the ₹1 rule fix?**
   Razorpay rejects orders under 100 paise. Without the rule an owner could create a ₹0.50 service that no customer could ever pay for.
5. **Why check payments before reserving the slot?**
   Otherwise a slot is held, an order fails, and the slot is released: wasted work and a confusing error at the last step. Failing early is cheaper and clearer.
