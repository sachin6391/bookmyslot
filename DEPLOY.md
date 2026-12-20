# Deploying BookMySlot

Target setup (all have free tiers):

| Piece | Service |
|---|---|
| Client (Next.js) | **Vercel** |
| Server (Express + Socket.io + BullMQ worker) | **Render** web service |
| Database | **MongoDB Atlas** (M0 free cluster — a replica set, so transactions work) |
| Redis | **Upstash Redis** |
| Payments | **Razorpay test mode** |

Do the steps in this order: the database and Redis first, then the server, then the client, then the webhook.

---

## 1. MongoDB Atlas
1. Create a free account at https://cloud.mongodb.com → **Build a cluster** → **M0 Free**, region Mumbai (`ap-south-1`).
2. **Database Access** → add a user (username + strong password, role *Read and write to any database*).
3. **Network Access** → *Add IP address* → `0.0.0.0/0`. Render's free tier has no fixed outbound IP; the database password is the protection.
4. **Connect** → *Drivers* → copy the URI and add the database name:
   `mongodb+srv://USER:PASSWORD@cluster0.xxxxx.mongodb.net/bookmyslot?retryWrites=true&w=majority`

## 2. Upstash Redis
1. https://console.upstash.com → **Create database** → region close to Render (e.g. `ap-south-1`), TLS on.
2. Copy the **ioredis / Redis URL**. It starts with `rediss://` (two s = TLS):
   `rediss://default:PASSWORD@xxxx.upstash.io:6379`

> BullMQ polls Redis continuously. On Upstash's free plan, watch the daily command quota. If you run out, use the pay-as-you-go plan or Render's Redis (Key Value).

## 3. Razorpay (test mode)
1. Sign up at https://dashboard.razorpay.com and make sure the **Test mode** toggle is on.
2. **Account & Settings → API Keys → Generate test key**. You get `rzp_test_...` and a secret.
   The server refuses any key that does not start with `rzp_test_`.
3. Do the webhook after the server is live (step 6).

## 4. Server on Render
1. Push the repo to GitHub.
2. Render → **New → Web Service** → connect the repo.
   - **Root directory:** `server`
   - **Runtime:** Node (or Docker — the `server/Dockerfile` works as is)
   - **Build command:** `npm ci && npm run build`
   - **Start command:** `npm start`
   - **Health check path:** `/api/health`
3. **Environment variables:**

| Key | Value |
|---|---|
| `NODE_ENV` | `production` |
| `MONGO_URI` | Atlas URI from step 1 |
| `REDIS_URL` | Upstash `rediss://...` URL from step 2 |
| `JWT_ACCESS_SECRET` | output of `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` |
| `CLIENT_URL` | your Vercel URL, e.g. `https://bookmyslot.vercel.app` (fill in after step 5, then redeploy) |
| `RAZORPAY_KEY_ID` | `rzp_test_...` |
| `RAZORPAY_KEY_SECRET` | test secret |
| `RAZORPAY_WEBHOOK_SECRET` | any long random string (reuse it in step 6) |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM` | optional — e.g. Brevo or Gmail app password. Without them, emails are only logged. |

4. Deploy, then open `https://YOUR-API.onrender.com/api/health`; it should return `{"status":"ok"}`.

> **Free-tier caveat:** a free Render instance sleeps after 15 minutes without traffic. While it sleeps, the
> BullMQ worker is not running, so reminders are sent late (when it wakes). For real use, choose a paid instance
> or run the worker as a separate **Background Worker** (`node dist/worker.js`, with `RUN_WORKER=false` on the web service).

## 5. Client on Vercel
1. Vercel → **Add New → Project** → import the repo.
   - **Root directory:** `client` (framework preset: Next.js)
2. **Environment variables:**

| Key | Value |
|---|---|
| `API_URL` | `https://YOUR-API.onrender.com` (Next.js proxies `/api/*` here) |
| `NEXT_PUBLIC_SOCKET_URL` | `https://YOUR-API.onrender.com` (websockets connect directly) |

3. Deploy. Copy the Vercel URL into the server's `CLIENT_URL` on Render and redeploy the server. This is needed for Socket.io CORS.

Why a proxy: the browser calls `https://your-app.vercel.app/api/...`, and Next.js forwards it to Render. The refresh-token
cookie is therefore **first-party**, so it is not blocked as a third-party cookie.

## 6. Razorpay webhook
Razorpay dashboard (test mode) → **Account & Settings → Webhooks → Add new webhook**
- **URL:** `https://YOUR-API.onrender.com/api/payments/webhook`
- **Secret:** the same value as `RAZORPAY_WEBHOOK_SECRET`
- **Events:** `payment.captured`, `payment.failed`, `order.paid`

## 7. Smoke test
1. Open the Vercel URL → **Get started** → register as a business owner → create a business.
2. Add a service and a staff member who performs it.
3. Open `/b/<your-slug>` in a private window → book a slot → pay with a Razorpay test card
   (card `4111 1111 1111 1111`, any future expiry, any CVV; or UPI `success@razorpay`).
4. The owner dashboard shows the booking live, and Render logs show the webhook and the email jobs.

## Run the same stack locally with Docker
```bash
docker compose up --build        # API :5000, Mongo :27017 (replica set rs0), Redis :6379
cd client && npm run dev         # http://localhost:3000
```

## CI
`.github/workflows/ci.yml` runs on every push and PR:
- server: `npm run lint` (ESLint + `tsc --noEmit`), `npm test` (Vitest with an in-memory MongoDB replica set), `npm run build`
- client: `npm run lint`, `npm run build`
- docker: builds the server image

Add a branch protection rule on `main` that requires these checks to pass.
