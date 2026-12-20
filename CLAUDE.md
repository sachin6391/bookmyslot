# CLAUDE.md — BookMySlot

## Project
BookMySlot is a multi-tenant appointment booking SaaS (Calendly-like) for salons, gyms and consultants.
A business owner sets up services, staff, working hours and holidays; customers book a slot on the
public page `/b/[businessSlug]` and pay with Razorpay.

## Stack
- **client/** — Next.js (App Router) + TypeScript + Tailwind CSS, Recharts, socket.io-client
- **server/** — Node.js + Express + TypeScript, MongoDB (Mongoose), Redis (ioredis), BullMQ, Socket.io, Razorpay (test mode only)
- Docker + docker-compose for server, mongo, redis. GitHub Actions for CI.

## Structure
Monorepo: `/client` and `/server` are independent npm projects. See `PLAN.md` for the full design.

## Rules
- TypeScript everywhere with `strict: true`. No `any` unless unavoidable (then explain why).
- Validate every request body/query/params with **Zod** (`server/src/validators`).
- Backend follows **MVC**: `routes -> controllers -> services -> models`. Controllers stay thin; business logic lives in services.
- **Multi-tenant**: every query on tenant data (services, staff, holidays, bookings, payments) MUST be filtered by `businessId`.
- Config comes from `.env` via `server/src/config/env.ts` (Zod-validated). Never hardcode keys. Never commit `.env`.
- Razorpay: test-mode keys only.
- Small, single-purpose functions. Comments only where logic is non-obvious.
- Money is stored in the smallest unit (paise) as integers. Dates are stored in UTC; business timezone is applied in the slot engine and analytics.

## Commands
- server: `npm run dev`, `npm test`, `npm run lint`, `npm run build`
- client: `npm run dev`, `npm run lint`, `npm run build`

## Workflow
- Build phase by phase as listed in `PLAN.md`. After each phase: run and test it, then commit (`Phase N: ...`), and add the interview notes to `INTERVIEW.md`.
