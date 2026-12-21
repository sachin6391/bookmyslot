import crypto from "node:crypto";
import { expect, test, type Page, type WebSocket } from "@playwright/test";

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
  const card = page.locator("article", { hasText: "Haircut" });
  await expect(card.getByText("Confirmed", { exact: true })).toBeVisible();

  await card.getByRole("button", { name: "Reschedule" }).click();
  const dialog = page.getByRole("dialog", { name: "Reschedule booking" });
  await dialog.getByRole("button", { name: /^\d{1,2}:\d{2}/ }).last().click();
  await dialog.getByRole("button", { name: /^Move to/ }).click();
  await expect(page.getByText(/Booking moved to/)).toBeVisible();
  await expect(dialog).toBeHidden();

  await card.getByRole("button", { name: "Cancel" }).click();
  await page.getByRole("dialog", { name: "Cancel this booking?" }).getByRole("button", { name: "Cancel booking" }).click();
  await expect(page.getByText("Booking cancelled. Refund of ₹500: refunded.")).toBeVisible();
  await expect(card.getByText("Refunded ₹500")).toBeVisible();
  await expect(card.getByText("Cancelled", { exact: true })).toBeVisible();
});

test("forms explain what is wrong, field by field", async ({ page }) => {
  await page.goto("/register");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByText("Name is required")).toBeVisible();
  await expect(page.getByText("Email is required")).toBeVisible();
  await expect(page.getByText("Password is required")).toBeVisible();
  await expect(page.getByLabel("Name")).toBeFocused(); // first invalid field

  await page.getByLabel("Name").fill("N");
  await page.getByLabel("Email").fill("not-an-email");
  await page.getByLabel(/Password/).fill("password");
  await expect(page.getByText("Name must be at least 2 characters")).toBeVisible();
  await expect(page.getByText("Enter a valid email address")).toBeVisible();
  await expect(page.getByText("Password must contain a letter and a number")).toBeVisible();
  await expect(page.getByLabel("Email")).toHaveAttribute("aria-invalid", "true");

  // Booking details: a bad phone is caught before anything is sent.
  await chooseSlot(page, "Free check-up", 5);
  await page.getByLabel("Name").fill("Guest User");
  await page.getByLabel("Email").fill(`guest-${unique()}@e2e.test`);
  await page.getByLabel("Phone").fill("call me");
  await page.getByRole("button", { name: "Confirm booking" }).click();
  await expect(page.getByText(/Enter a valid phone number/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Booking confirmed" })).toBeHidden();
  await page.getByLabel("Phone").fill("+91 98765 43210");
  await page.getByRole("button", { name: "Confirm booking" }).click();
  await expect(page.getByRole("heading", { name: "Booking confirmed" })).toBeVisible();
});

async function logInAsOwner(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(OWNER.email);
  await page.getByLabel("Password").fill(OWNER.password);
  await page.getByRole("button", { name: "Log in" }).click();
  await page.waitForURL("**/dashboard");
}

test("the owner finds a booking by search and cancels it after confirming", async ({ page, request }) => {
  // A guest books the free service through the public API.
  const { services } = await (await request.get(`${API}/public/${SLUG}`)).json();
  const free = services.find((s: { name: string }) => s.name === "Free check-up");
  const date = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date(Date.now() + 4 * 86_400_000));
  const { slots } = await (await request.get(`${API}/public/${SLUG}/slots?serviceId=${free._id}&date=${date}`)).json();
  const name = `Searchable ${unique()}`;
  const created = await request.post(`${API}/public/${SLUG}/bookings`, {
    data: { serviceId: free._id, startAt: slots[0].startAt, customer: { name, email: `search-${unique()}@e2e.test` } },
  });
  expect(created.status()).toBe(201);

  await logInAsOwner(page);
  await page.getByRole("link", { name: "Bookings" }).click();
  await page.getByLabel("Search bookings").fill(name);
  const row = page.getByRole("row", { name: new RegExp(name) });
  await expect(row).toBeVisible();
  await expect(page.getByText("1–1 of 1")).toBeVisible();

  // Escape closes the confirm dialog without cancelling.
  await row.getByRole("button", { name: "Cancel" }).click();
  const confirm = page.getByRole("dialog", { name: `Cancel ${name}'s booking?` });
  await expect(confirm).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(confirm).toBeHidden();
  await expect(row.getByText("Confirmed", { exact: true })).toBeVisible();

  await row.getByRole("button", { name: "Cancel" }).click();
  await confirm.getByRole("button", { name: "Cancel booking" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Booking cancelled." })).toBeVisible();
  await expect(row.getByText("Cancelled", { exact: true })).toBeVisible();
});

test("the owner sees a new booking appear live on the dashboard", async ({ page, request }) => {
  // Track sockets that joined the business room (socket.io "40" = connected).
  const connected = new Set<WebSocket>();
  page.on("websocket", (ws) =>
    ws.on("framereceived", (frame) => {
      if (String(frame.payload).startsWith("40")) connected.add(ws);
    }),
  );
  await logInAsOwner(page);
  // A fresh load of the bookings page: the overview's socket closes, this page opens its own.
  await page.goto("/dashboard/bookings");
  await expect.poll(() => [...connected].some((ws) => !ws.isClosed())).toBe(true);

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

  await expect(page.getByRole("table").getByText(name)).toBeVisible();
});
