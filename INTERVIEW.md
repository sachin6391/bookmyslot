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
