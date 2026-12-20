"use client";

import Link from "next/link";
import { useState } from "react";
import { Alert, Button, Field, Input, formatINR } from "./ui";
import { api, errorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { cancellationPolicyText, formatDateTime, formatTime } from "@/lib/format";
import { loadRazorpay, openCheckout, type RazorpaySuccess } from "@/lib/razorpay";
import type { Business, Service, Staff } from "@/lib/types";
import { useApiData } from "@/lib/useApiData";

interface PublicData {
  business: Omit<Business, "_id" | "currency" | "slotIntervalMin" | "minNoticeMin">;
  services: Service[];
  staff: Pick<Staff, "_id" | "name" | "serviceIds">[];
}
interface Slot {
  startAt: string;
  staffIds: string[];
}
interface CreateResult {
  booking: { _id: string; status: string; startAt: string };
  payment: { orderId: string; amount: number; currency: string; keyId: string } | null;
}

/** YYYY-MM-DD for "today + offset" in the business timezone. */
function localDate(offsetDays: number, timeZone: string) {
  const d = new Date(Date.now() + offsetDays * 86_400_000);
  return new Intl.DateTimeFormat("en-CA", { timeZone }).format(d);
}

function dayChip(date: string) {
  const d = new Date(`${date}T12:00:00Z`);
  return {
    weekday: new Intl.DateTimeFormat("en-IN", { weekday: "short", timeZone: "UTC" }).format(d),
    day: new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "UTC" }).format(d),
    dow: d.getUTCDay(),
  };
}

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <h2 className="mb-3 flex items-center gap-2 font-semibold">
        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-indigo-600 text-xs text-white">{n}</span>
        {title}
      </h2>
      {children}
    </section>
  );
}

const chip = (active: boolean) =>
  `rounded-lg border px-3 py-2 text-sm transition ${
    active ? "border-indigo-600 bg-indigo-600 text-white" : "border-slate-200 bg-white hover:border-indigo-300"
  }`;

export function BookingFlow({ slug }: { slug: string }) {
  const { user } = useAuth();
  const { data, error: loadError, loading } = useApiData<PublicData>(`/public/${slug}`);

  const [serviceId, setServiceId] = useState("");
  const [staffId, setStaffId] = useState(""); // "" = any available
  const [date, setDate] = useState("");
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [slot, setSlot] = useState<Slot | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmed, setConfirmed] = useState<string | null>(null);

  if (loading) return <div className="flex flex-1 items-center justify-center text-sm text-slate-500">Loading…</div>;
  if (loadError || !data) {
    return (
      <main className="mx-auto max-w-lg p-10 text-center">
        <h1 className="text-xl font-semibold">Business not found</h1>
        <Link href="/" className="mt-4 inline-block text-indigo-600">Go home</Link>
      </main>
    );
  }

  const { business, services, staff } = data;
  const tz = business.timezone;
  const service = services.find((s) => s._id === serviceId);
  const staffForService = staff.filter((s) => s.serviceIds.includes(serviceId));
  const days = Array.from({ length: Math.min(14, business.bookingWindowDays + 1) }, (_, i) => localDate(i, tz));
  const isOpenDay = (dow: number) => business.workingHours.some((w) => w.day === dow && w.isOpen);

  async function loadSlots(next: { serviceId: string; staffId: string; date: string }) {
    setSlot(null);
    setSlots(null);
    setError("");
    if (!next.serviceId || !next.date) return;
    try {
      const params = new URLSearchParams({ serviceId: next.serviceId, date: next.date });
      if (next.staffId) params.set("staffId", next.staffId);
      const res = await api<{ slots: Slot[] }>(`/public/${slug}/slots?${params}`);
      setSlots(res.slots);
    } catch (err) {
      setError(errorMessage(err));
      setSlots([]);
    }
  }

  const choose = (patch: Partial<{ serviceId: string; staffId: string; date: string }>) => {
    const next = { serviceId, staffId, date, ...patch };
    if (patch.serviceId !== undefined) {
      setServiceId(patch.serviceId);
      next.staffId = "";
      setStaffId("");
    }
    if (patch.staffId !== undefined) setStaffId(patch.staffId);
    if (patch.date !== undefined) setDate(patch.date);
    void loadSlots(next);
  };

  async function pay(result: CreateResult, customer: { name: string; email: string; phone?: string }) {
    const payment = result.payment!;
    if (!(await loadRazorpay())) throw new Error("Could not load Razorpay Checkout. Check your connection.");
    openCheckout(
      {
        key: payment.keyId,
        amount: payment.amount,
        currency: payment.currency,
        order_id: payment.orderId,
        name: business.name,
        description: service!.name,
        prefill: { name: customer.name, email: customer.email, contact: customer.phone },
        theme: { color: "#4f46e5" },
        handler: async (res: RazorpaySuccess) => {
          try {
            await api("/payments/verify", { method: "POST", body: res });
            setConfirmed(result.booking.startAt);
          } catch (err) {
            setError(errorMessage(err));
          } finally {
            setBusy(false);
          }
        },
        modal: {
          // Customer closed the popup without paying: give the slot back immediately.
          ondismiss: () => {
            void api(`/payments/${result.booking._id}/fail`, {
              method: "POST",
              body: { razorpayOrderId: payment.orderId, reason: "Checkout closed" },
            }).finally(() => void loadSlots({ serviceId, staffId, date }));
            setError("Payment cancelled. The slot has been released.");
            setBusy(false);
          },
        },
      },
      (msg) => setError(`Payment failed: ${msg}. You can retry in the payment window.`),
    );
  }

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!slot || !service) return;
    const form = new FormData(e.currentTarget);
    const customer = {
      name: String(form.get("name")),
      email: String(form.get("email")),
      phone: String(form.get("phone") || "") || undefined,
    };
    setBusy(true);
    setError("");
    try {
      const result = await api<CreateResult>(`/public/${slug}/bookings`, {
        method: "POST",
        body: { serviceId, staffId: staffId || undefined, startAt: slot.startAt, customer },
      });
      if (!result.payment) {
        setConfirmed(result.booking.startAt);
        setBusy(false);
        return;
      }
      await pay(result, customer);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
      void loadSlots({ serviceId, staffId, date }); // slot may have been taken: refresh
    }
  }

  if (confirmed) {
    return (
      <main className="mx-auto w-full max-w-lg p-6">
        <div className="rounded-xl border border-emerald-200 bg-white p-8 text-center shadow-sm">
          <div className="text-4xl">✅</div>
          <h1 className="mt-3 text-xl font-semibold">Booking confirmed</h1>
          <p className="mt-2 text-slate-600">
            {service?.name} at {business.name}
            <br />
            {formatDateTime(confirmed, tz)}
          </p>
          <p className="mt-3 text-sm text-slate-500">A confirmation email is on its way, with reminders 24 hours and 1 hour before.</p>
          <Button className="mt-6" variant="secondary" onClick={() => { setConfirmed(null); choose({ date }); }}>
            Book another
          </Button>
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-4 p-4 sm:p-6">
      <header className="mb-2">
        <Link href="/" className="text-sm font-bold text-indigo-600">BookMySlot</Link>
        <h1 className="mt-2 text-3xl font-bold">{business.name}</h1>
        {business.description && <p className="mt-1 text-slate-600">{business.description}</p>}
        <p className="mt-1 text-sm text-slate-500">
          {[business.address, business.phone].filter(Boolean).join(" · ")} {`· Times shown in ${tz}`}
        </p>
      </header>

      {error && <Alert>{error}</Alert>}

      <Step n={1} title="Choose a service">
        <div className="grid gap-2 sm:grid-cols-2">
          {services.map((s) => (
            <button key={s._id} onClick={() => choose({ serviceId: s._id })} className={`${chip(s._id === serviceId)} text-left`}>
              <div className="font-medium">{s.name}</div>
              <div className={s._id === serviceId ? "text-indigo-100" : "text-slate-500"}>
                {s.durationMin} min · {s.priceInPaise ? formatINR(s.priceInPaise) : "Free"}
              </div>
            </button>
          ))}
          {services.length === 0 && <p className="text-sm text-slate-500">No services available yet.</p>}
        </div>
      </Step>

      {service && (
        <Step n={2} title="Choose staff">
          <div className="flex flex-wrap gap-2">
            <button onClick={() => choose({ staffId: "" })} className={chip(staffId === "")}>Any available</button>
            {staffForService.map((s) => (
              <button key={s._id} onClick={() => choose({ staffId: s._id })} className={chip(staffId === s._id)}>
                {s.name}
              </button>
            ))}
          </div>
        </Step>
      )}

      {service && (
        <Step n={3} title="Pick a date">
          <div className="flex gap-2 overflow-x-auto pb-1">
            {days.map((d) => {
              const c = dayChip(d);
              const open = isOpenDay(c.dow);
              return (
                <button key={d} disabled={!open} onClick={() => choose({ date: d })} className={`${chip(d === date)} min-w-16 disabled:opacity-40`}>
                  <div className="text-xs">{c.weekday}</div>
                  <div className="font-medium whitespace-nowrap">{c.day}</div>
                </button>
              );
            })}
          </div>
        </Step>
      )}

      {service && date && (
        <Step n={4} title="Pick a time">
          {slots === null ? (
            <p className="text-sm text-slate-500">Loading times…</p>
          ) : slots.length === 0 ? (
            <p className="text-sm text-slate-500">No free times on this day. Try another date.</p>
          ) : (
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
              {slots.map((s) => (
                <button key={s.startAt} onClick={() => setSlot(s)} className={chip(slot?.startAt === s.startAt)}>
                  {formatTime(s.startAt, tz)}
                </button>
              ))}
            </div>
          )}
        </Step>
      )}

      {slot && service && (
        <Step n={5} title="Your details">
          <form onSubmit={submit} className="flex flex-col gap-4">
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Name"><Input name="name" required minLength={2} defaultValue={user?.name} /></Field>
              <Field label="Email"><Input name="email" type="email" required defaultValue={user?.email} /></Field>
              <Field label="Phone"><Input name="phone" type="tel" /></Field>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-slate-50 p-3 text-sm">
              <span>
                <strong>{service.name}</strong> · {formatDateTime(slot.startAt, tz)}
              </span>
              <strong>{service.priceInPaise ? formatINR(service.priceInPaise) : "Free"}</strong>
            </div>
            {service.priceInPaise > 0 && (
              <p className="text-xs text-slate-500">Cancellation policy: {cancellationPolicyText(business)}</p>
            )}
            <Button disabled={busy}>
              {busy ? "Please wait…" : service.priceInPaise ? `Pay ${formatINR(service.priceInPaise)} & book` : "Confirm booking"}
            </Button>
            {!user && (
              <p className="text-center text-xs text-slate-500">
                <Link href="/register" className="text-indigo-600">Create an account</Link> to see and manage your bookings.
              </p>
            )}
          </form>
        </Step>
      )}
    </main>
  );
}
