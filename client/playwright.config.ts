import { defineConfig, devices } from "@playwright/test";

// The e2e stack runs on its own ports, so it never touches the normal dev servers (3000 / 5000).
const API_PORT = 5055;
const WEB_PORT = 3100;
const CI = !!process.env.CI;

export default defineConfig({
  testDir: "./e2e",
  // All tests share one seeded backend, so they run one after another.
  workers: 1,
  fullyParallel: false,
  forbidOnly: CI,
  retries: CI ? 1 : 0,
  reporter: CI ? [["github"], ["html", { open: "never" }]] : "list",
  timeout: 60_000,
  use: {
    baseURL: `http://localhost:${WEB_PORT}`,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    {
      // In-memory MongoDB + Redis, fake Razorpay, fixed seed (server/src/scripts/e2e-server.ts).
      command: "npm run e2e:server",
      cwd: "../server",
      url: `http://localhost:${API_PORT}/api/health`,
      env: { E2E_API_PORT: String(API_PORT), E2E_CLIENT_URL: `http://localhost:${WEB_PORT}` },
      reuseExistingServer: !CI,
      timeout: 120_000,
    },
    {
      // Production build: the rewrite target and socket URL are fixed at build time.
      command: `npm run build && npx next start -p ${WEB_PORT}`,
      url: `http://localhost:${WEB_PORT}`,
      env: { API_URL: `http://localhost:${API_PORT}`, NEXT_PUBLIC_SOCKET_URL: `http://localhost:${API_PORT}` },
      reuseExistingServer: !CI,
      timeout: 300_000,
    },
  ],
});
