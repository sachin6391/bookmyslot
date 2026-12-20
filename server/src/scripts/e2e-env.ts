// Imported first by e2e-server.ts: config/env.ts validates process.env as soon as it is imported.
export const E2E_PORT = process.env.E2E_API_PORT ?? '5055';

Object.assign(process.env, {
  NODE_ENV: 'development',
  PORT: E2E_PORT,
  MONGO_URI: 'mongodb://set-at-startup/e2e', // replaced with the in-memory replica set's URI
  REDIS_URL: 'mock',
  CLIENT_URL: process.env.E2E_CLIENT_URL ?? 'http://localhost:3100',
  JWT_ACCESS_SECRET: 'e2e-access-secret-that-is-long-enough-0123456789',
  RAZORPAY_KEY_ID: 'rzp_test_e2e',
  RAZORPAY_KEY_SECRET: 'e2e_key_secret', // the Playwright tests sign fake checkouts with this
  RAZORPAY_WEBHOOK_SECRET: 'e2e_webhook_secret',
});
