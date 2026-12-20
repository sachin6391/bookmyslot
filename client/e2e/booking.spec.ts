import crypto from "node:crypto";
import { expect, test, type Page } from "@playwright/test";

// Must match server/src/scripts/e2e-server.ts.
const SLUG = "e2e-salon";
const API = "http://localhost:5055/api";
const RAZORPAY_KEY_SECRET = "e2e_key_secret";
const OWNER = { email: "owner@e2e.test", password: "password123" };

const unique = () => `${Date.now()}${Math.floor(Math.random() * 1000)}`;

/**
 * Stands in for Razorpay Checkout: "pays" at once and hands the page a correctly signed
 * response, so the real server-side HMAC verification still runs.
 */
async function fakeRazorpayCheckout(page: Page) {
  await page.exposeFunction("__e2ePay", (orderId: string) => {
    const paymentId = `pay_e2e_${unique()}`;
    const signature = crypto.createHmac("sha256", RAZORPAY_KEY_SECRET).update(`${orderId}|${paymentId}`).digest("hex");
    return { razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature: signature };
  });
  await page.route("https://checkout.razorpay.com/**", (route) =>
    route.fulfill({
      contentType: "application/javascript",
      body: "window.Razorpay = function (o) { return { on() {}, open() { window.__e2ePay(o.order_id).then(o.handler); } }; };",
    }),
  );
}

/** The numbered step card on the public booking page. */
const step = (page: Page, title: string) => page.locator("section", { has: page.getByRole("heading", { name: title }) });

/** Service -> any staff -> the date `daysAhead` from today -> first free time. */
async function chooseSlot(page: Page, service: string, daysAhead: number) {
  await page.goto(`/b/${SLUG}`);
  await page.getByRole("button", { name: new RegExp(service) }).click();
  await step(page, "Pick a date").getByRole("button").nth(daysAhead).click();
  await step(page, "Pick a time").getByRole("button").first().click();
}

test("a guest books a free service", async ({ page }) => {
  await chooseSlot(page, "Free check-up", 1);

  await page.getByLabel("Name").fill("Guest User");
  await page.getByLabel("Email").fill(`guest-${unique()}@e2e.test`);
  await page.getByRole("button", { name: "Confirm booking" }).click();

  await expect(page.getByRole("heading", { name: "Booking confirmed" })).toBeVisible();
});

test("a customer pays, reschedules, then cancels and gets a full refund", async ({ page }) => {
  await fakeRazorpayCheckout(page);
  const email = `customer-${unique()}@e2e.test`;

  await page.goto("/register");
  await page.getByLabel("I am a").selectOption("customer");
  await page.getByLabel("Name").fill("Neha Customer");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel(/Password/).fill("password123");
  await page.getByRole("button", { name: "Create account" }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/register"));

  // Three days ahead: outside the 24h window, so rescheduling is allowed and the refund is full.
  await chooseSlot(page, "Haircut", 3);
  await expect(page.getByLabel("Email")).toHaveValue(email); // logged in: the booking is linked to the account
  await page.getByRole("button", { name: "Pay ₹500 & book" }).click();
  await expect(page.getByRole("heading", { name: "Booking confirmed" })).toBeVisible();

  await page.goto("/my-bookings");
  const card = page.locator("section", { hasText: "Haircut" });
  await expect(card.getByText("confirmed", { exact: true })).toBeVisible();

  await card.getByRole("button", { name: "Reschedule" }).click();
  const dialog = page.getByRole("dialog", { name: "Reschedule booking" });
  await dialog.getByRole("button", { name: /^\d{1,2}:\d{2}/ }).last().click();
  await dialog.getByRole("button", { name: /^Move to/ }).click();
  await expect(page.getByText(/Booking moved to/)).toBeVisible();
  await expect(dialog).toBeHidden();

  page.once("dialog", (confirm) => void confirm.accept());
  await card.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByText("Booking cancelled. Refund of ₹500: refunded.")).toBeVisible();
  await expect(card.getByText("Refunded ₹500")).toBeVisible();
  await expect(card.getByText("cancelled", { exact: true })).toBeVisible();
});

test("the owner sees a new booking appear live on the dashboard", async ({ page, request }) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill(OWNER.email);
  await page.getByLabel("Password").fill(OWNER.password);
  await page.getByRole("button", { name: "Log in" }).click();
  await page.waitForURL("**/dashboard");

  // Wait until Socket.io has joined the business room (socket.io "40" = connected).
  const socketReady = page
    .waitForEvent("websocket")
    .then((ws) => ws.waitForEvent("framereceived", (frame) => String(frame.payload).startsWith("40")));
  await page.getByRole("link", { name: "Bookings" }).click();
  await socketReady;

  // Someone books through the public API while the owner is watching.
  const { services } = await (await request.get(`${API}/public/${SLUG}`)).json();
  const free = services.find((s: { name: string }) => s.name === "Free check-up");
  const date = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date(Date.now() + 2 * 86_400_000));
  const { slots } = await (await request.get(`${API}/public/${SLUG}/slots?serviceId=${free._id}&date=${date}`)).json();
  const name = `Live Customer ${unique()}`;
  const created = await request.post(`${API}/public/${SLUG}/bookings`, {
    data: { serviceId: free._id, startAt: slots[0].startAt, customer: { name, email: `live-${unique()}@e2e.test` } },
  });
  expect(created.status()).toBe(201);

  await expect(page.getByText(name)).toBeVisible();
});
