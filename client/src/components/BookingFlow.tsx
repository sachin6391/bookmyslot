"use client";

import { CalendarPlus, Check, CheckCircle2, Clock, MapPin, Phone, ShieldCheck, Store } from "lucide-react";
import Link from "next/link";
import { useRef, useState, type ReactNode } from "react";
import { Alert, Button, EmptyState, Field, Input, Skeleton, buttonClass, cx, formatINR } from "./ui";
import { api, errorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { cancellationPolicyText, formatDate, formatDuration, formatTime, googleCalendarUrl, initials } from "@/lib/format";
import { loadRazorpay, openCheckout, type RazorpaySuccess } from "@/lib/razorpay";
import type { Business, Service, Staff } from "@/lib/types";
import { useApiData } from "@/lib/useApiData";
import { useForm } from "@/lib/useForm";
import { rules } from "@/lib/validation";

interface PublicData {
  business: Omit<Business, "_id" | "currency" | "slotIntervalMin" | "minNoticeMin"> & { paymentsEnabled?: boolean };
  services: Service[];
  staff: Pick<Staff, "_id" | "name" | "serviceIds">[];
}
interface Slot {
  startAt: string;
  staffIds: string[];
}
interface Customer {
  name: string;
  email: string;
  phone?: string;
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
    day: new Intl.DateTimeFormat("en-IN", { day: "numeric", timeZone: "UTC" }).format(d),
    month: new Intl.DateTimeFormat("en-IN", { month: "short", timeZone: "UTC" }).format(d),
    dow: d.getUTCDay(),
  };
}

/** Hour of the slot in the business timezone, to group times into parts of the day. */
const hourIn = (iso: string, timeZone: string) =>
  Number(new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", hourCycle: "h23" }).format(new Date(iso)));

const DAY_PARTS = [
  { label: "Morning", test: (h: number) => h < 12 },
  { label: "Afternoon", test: (h: number) => h >= 12 && h < 17 },
  { label: "Evening", test: (h: number) => h >= 17 },
];

function Step({ n, title, done, children, id }: { n: number; title: string; done?: boolean; children: ReactNode; id?: string }) {
  return (
    <section id={id} className="scroll-mt-24 animate-slide-up rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
      <h2 className="mb-4 flex items-center gap-3 font-semibold text-slate-900">
        <span
          className={cx(
            "flex h-7 w-7 items-center justify-center rounded-full text-xs font-semibold",
            done ? "bg-emerald-100 text-emerald-700" : "bg-indigo-600 text-white",
          )}
          aria-hidden
        >
          {done ? <Check className="h-4 w-4" /> : n}
        </span>
        {title}
      </h2>
      {children}
    </section>
  );
}

const chip = (active: boolean) =>
  cx(
    "rounded-xl border text-sm font-medium transition-all disabled:cursor-not-allowed disabled:opacity-40",
    active
      ? "border-indigo-600 bg-indigo-600 text-white shadow-md shadow-indigo-600/20"
      : "border-slate-200 bg-white text-slate-700 hover:border-indigo-300 hover:bg-indigo-50/50",
  );

function todayHours(business: PublicData["business"]) {
  const dow = new Date(`${localDate(0, business.timezone)}T12:00:00Z`).getUTCDay();
  const day = business.workingHours.find((w) => w.day === dow);
  return day?.isOpen ? `Open today ${day.start}–${day.end}` : "Closed today";
}

function BusinessHeader({ business }: { business: PublicData["business"] }) {
  const hours = todayHours(business);
  return (
    <header className="relative overflow-hidden bg-gradient-to-br from-indigo-600 via-indigo-600 to-violet-700 text-white">
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_80%_-20%,rgba(255,255,255,0.18),transparent_55%)]" aria-hidden />
      <div className="relative mx-auto max-w-6xl px-4 pt-5 pb-10 sm:px-6">
        <Link href="/" className="text-sm font-medium text-indigo-100 hover:text-white">BookMySlot</Link>
        <div className="mt-6 flex flex-col gap-5 sm:flex-row sm:items-center">
          <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-white text-xl font-bold text-indigo-700 shadow-lg" aria-hidden>
            {initials(business.name)}
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{business.name}</h1>
              <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-xs font-medium capitalize ring-1 ring-white/25">{business.category}</span>
            </div>
            {business.description && <p className="mt-1 max-w-2xl text-indigo-100">{business.description}</p>}
            <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-sm text-indigo-100">
              {business.address && <span className="inline-flex items-center gap-1.5"><MapPin className="h-4 w-4" aria-hidden />{business.address}</span>}
              {business.phone && (
                <a href={`tel:${business.phone}`} className="inline-flex items-center gap-1.5 hover:text-white"><Phone className="h-4 w-4" aria-hidden />{business.phone}</a>
              )}
              <span className="inline-flex items-center gap-1.5"><Clock className="h-4 w-4" aria-hidden />{hours}</span>
            </div>
          </div>
        </div>
      </div>
    </header>
  );
}

function PaymentsOffNotice() {
  return (
    <Alert tone="info">
      This business hasn&apos;t switched on online payments yet, so paid services can&apos;t be booked here. Please call them to
      book, or choose a free service.
    </Alert>
  );
}

/** Name / email / phone with the same rules the API applies. */
function CustomerForm({
  defaults,
  busy,
  submitLabel,
  onBook,
  children,
}: {
  defaults: { name: string; email: string };
  busy: boolean;
  submitLabel: string;
  onBook: (c: Customer) => Promise<void>;
  children?: ReactNode;
}) {
  const f = useForm(
    { name: defaults.name, email: defaults.email, phone: "" },
    { name: [rules.name()], email: [rules.email()], phone: [rules.optionalPhone()] },
  );
  const onSubmit = f.handleSubmit((v) => onBook({ name: v.name.trim(), email: v.email.trim(), phone: v.phone.trim() || undefined }));
  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      {f.formError && <Alert>{f.formError}</Alert>}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name" error={f.errors.name}><Input autoComplete="name" maxLength={80} {...f.bind("name")} /></Field>
        <Field label="Email" error={f.errors.email}><Input type="email" autoComplete="email" maxLength={254} {...f.bind("email")} /></Field>
        <Field label="Phone" error={f.errors.phone} hint="Optional, in case the business needs to reach you.">
          <Input type="tel" inputMode="tel" autoComplete="tel" maxLength={20} placeholder="+91 98765 43210" {...f.bind("phone")} />
        </Field>
      </div>
      {children}
      <Button size="lg" loading={busy} className="w-full sm:w-auto sm:self-end">
        {busy ? "Please wait…" : submitLabel}
      </Button>
    </form>
  );
}

function SummaryRow({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2 text-sm">
      <dt className="text-slate-500">{label}</dt>
      <dd className="text-right font-medium text-slate-900">{value}</dd>
    </div>
  );
}

function PageSkeleton() {
  return (
    <div className="flex flex-1 flex-col">
      <div className="h-48 bg-indigo-600" />
      <div className="mx-auto -mt-4 grid w-full max-w-6xl gap-4 px-4 sm:px-6">
        <Skeleton className="h-64 rounded-2xl" />
      </div>
    </div>
  );
}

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
  const top = useRef<HTMLDivElement>(null);

  if (loading) return <PageSkeleton />;
  if (loadError || !data) {
    return (
      <main className="flex flex-1 items-center justify-center p-6">
        <EmptyState icon={<Store className="h-5 w-5" />} title="Business not found" action={<Link href="/" className={buttonClass("secondary")}>Go home</Link>}>
          This booking link may be wrong, or the business is no longer taking bookings.
        </EmptyState>
      </main>
    );
  }

  const { business, services, staff } = data;
  const tz = business.timezone;
  const service = services.find((s) => s._id === serviceId);
  const staffForService = staff.filter((s) => s.serviceIds.includes(serviceId));
  const staffName = staff.find((s) => s._id === (staffId || slot?.staffIds[0]))?.name;
  const days = Array.from({ length: Math.min(14, business.bookingWindowDays + 1) }, (_, i) => localDate(i, tz));
  const isOpenDay = (dow: number) => business.workingHours.some((w) => w.day === dow && w.isOpen);

  /** On small screens, bring the next step into view after a choice. */
  const reveal = (id: string) =>
    setTimeout(() => {
      if (window.innerWidth < 1024) document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 50);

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

  async function pay(result: CreateResult, customer: Customer) {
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
            top.current?.scrollIntoView();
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

  async function book(customer: Customer) {
    if (!slot || !service) return;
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
        top.current?.scrollIntoView();
        return;
      }
      await pay(result, customer);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
      void loadSlots({ serviceId, staffId, date }); // slot may have been taken: refresh
    }
  }

  const price = service ? (service.priceInPaise ? formatINR(service.priceInPaise) : "Free") : "—";
  // Paid service but the business hasn't set up online payments: say so before the customer fills the form.
  const payBlocked = !!service && service.priceInPaise > 0 && business.paymentsEnabled === false;

  if (confirmed && service) {
    return (
      <div ref={top} className="flex flex-1 flex-col">
        <BusinessHeader business={business} />
        <main className="relative mx-auto -mt-6 w-full max-w-lg px-4 pb-12">
          <div className="animate-slide-up rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-lg sm:p-8">
            <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
              <CheckCircle2 className="h-8 w-8" aria-hidden />
            </span>
            <h1 className="mt-4 text-xl font-semibold text-slate-900">Booking confirmed</h1>
            <p className="mt-1 text-sm text-slate-500">A confirmation email is on its way, with reminders 24 hours and 1 hour before.</p>
            <dl className="mt-6 divide-y divide-slate-100 rounded-xl bg-slate-50 px-4 text-left">
              <SummaryRow label="Service" value={service.name} />
              <SummaryRow label="Date" value={formatDate(confirmed, tz)} />
              <SummaryRow label="Time" value={formatTime(confirmed, tz)} />
              {staffName && <SummaryRow label="With" value={staffName} />}
              <SummaryRow label={service.priceInPaise ? "Paid" : "Price"} value={price} />
            </dl>
            <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-center">
              <a
                className={buttonClass("primary")}
                target="_blank"
                rel="noreferrer"
                href={googleCalendarUrl({ title: `${service.name} at ${business.name}`, startAt: confirmed, durationMin: service.durationMin, location: business.address })}
              >
                <CalendarPlus className="h-4 w-4" aria-hidden /> Add to Google Calendar
              </a>
              {user?.role === "customer" && <Link href="/my-bookings" className={buttonClass("secondary")}>My bookings</Link>}
              <Button variant="ghost" onClick={() => { setConfirmed(null); choose({ date }); }}>Book another</Button>
            </div>
          </div>
        </main>
      </div>
    );
  }

  const summary = (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <h2 className="font-semibold text-slate-900">Your appointment</h2>
      <dl className="mt-3 divide-y divide-slate-100">
        <SummaryRow label="Service" value={service?.name ?? "—"} />
        <SummaryRow label="Duration" value={service ? formatDuration(service.durationMin) : "—"} />
        <SummaryRow label="With" value={staffId ? staffName : service ? "Any available" : "—"} />
        <SummaryRow label="Date" value={date ? formatDate(`${date}T12:00:00Z`, "UTC") : "—"} />
        <SummaryRow label="Time" value={slot ? formatTime(slot.startAt, tz) : "—"} />
      </dl>
      <div className="mt-3 flex items-center justify-between border-t border-slate-200 pt-3">
        <span className="text-sm font-medium text-slate-700">Total</span>
        <span className="text-lg font-semibold tabular-nums text-slate-900">{price}</span>
      </div>
      {service && service.priceInPaise > 0 && (
        <p className="mt-3 flex gap-2 rounded-lg bg-slate-50 p-3 text-xs text-slate-600">
          <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden />
          <span>Secure payment by Razorpay. {cancellationPolicyText(business)}</span>
        </p>
      )}
    </div>
  );

  return (
    <div ref={top} className="flex flex-1 flex-col">
      <BusinessHeader business={business} />
      <div className="relative mx-auto -mt-5 grid w-full max-w-6xl flex-1 gap-6 px-4 pb-12 sm:px-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <main className="flex min-w-0 flex-col gap-4">
          {error && <Alert>{error}</Alert>}

          <Step n={1} title="Choose a service" done={!!service}>
            {services.length === 0 ? (
              <p className="text-sm text-slate-500">No services available yet.</p>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                {services.map((s) => {
                  const active = s._id === serviceId;
                  return (
                    <button
                      key={s._id}
                      onClick={() => { choose({ serviceId: s._id }); reveal("step-date"); }}
                      aria-pressed={active}
                      className={cx(
                        "group relative flex flex-col gap-1 rounded-xl border p-4 text-left transition-all",
                        active ? "border-indigo-600 bg-indigo-50/60 ring-2 ring-indigo-600/20" : "border-slate-200 hover:border-indigo-300 hover:shadow-sm",
                      )}
                    >
                      <span className="flex items-start justify-between gap-3">
                        <span className="font-semibold text-slate-900">{s.name}</span>
                        <span className={cx("shrink-0 font-semibold tabular-nums", s.priceInPaise ? "text-slate-900" : "text-emerald-600")}>
                          {s.priceInPaise ? formatINR(s.priceInPaise) : "Free"}
                        </span>
                      </span>
                      {s.description && <span className="line-clamp-2 text-sm text-slate-500">{s.description}</span>}
                      {s.priceInPaise > 0 && business.paymentsEnabled === false && (
                        <span className="text-xs font-medium text-amber-700">Online payment not available yet</span>
                      )}
                      <span className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-slate-500">
                        <Clock className="h-3.5 w-3.5" aria-hidden /> {formatDuration(s.durationMin)}
                      </span>
                      {active && (
                        <span className="absolute -top-2 -right-2 flex h-6 w-6 items-center justify-center rounded-full bg-indigo-600 text-white shadow" aria-hidden>
                          <Check className="h-3.5 w-3.5" />
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
            {payBlocked && <div className="mt-4"><PaymentsOffNotice /></div>}
          </Step>

          {!payBlocked && service && staffForService.length > 1 && (
            <Step n={2} title="Choose staff" done>
              <div className="flex flex-wrap gap-2">
                <button onClick={() => choose({ staffId: "" })} className={cx(chip(staffId === ""), "px-4 py-2")} aria-pressed={staffId === ""}>
                  Any available
                </button>
                {staffForService.map((s) => (
                  <button key={s._id} onClick={() => choose({ staffId: s._id })} className={cx(chip(staffId === s._id), "flex items-center gap-2 py-1.5 pr-4 pl-1.5")} aria-pressed={staffId === s._id}>
                    <span className={cx("flex h-7 w-7 items-center justify-center rounded-full text-xs font-semibold", staffId === s._id ? "bg-white/20" : "bg-slate-100 text-slate-600")} aria-hidden>
                      {initials(s.name)}
                    </span>
                    {s.name}
                  </button>
                ))}
              </div>
            </Step>
          )}

          {!payBlocked && service && (
            <Step n={staffForService.length > 1 ? 3 : 2} title="Pick a date" done={!!date} id="step-date">
              <div className="scrollbar-none -mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
                {days.map((d, i) => {
                  const c = dayChip(d);
                  const open = isOpenDay(c.dow);
                  return (
                    <button
                      key={d}
                      disabled={!open}
                      onClick={() => { choose({ date: d }); reveal("step-time"); }}
                      aria-pressed={d === date}
                      aria-label={`${c.weekday} ${c.day} ${c.month}${open ? "" : ", closed"}`}
                      className={cx(chip(d === date), "flex min-w-[4.5rem] flex-col items-center px-2 py-2.5")}
                    >
                      <span className={cx("text-xs", d === date ? "text-indigo-100" : "text-slate-500")}>{i === 0 ? "Today" : c.weekday}</span>
                      <span className="text-lg leading-tight font-semibold">{c.day}</span>
                      <span className={cx("text-xs", d === date ? "text-indigo-100" : "text-slate-500")}>{open ? c.month : "Closed"}</span>
                    </button>
                  );
                })}
              </div>
            </Step>
          )}

          {!payBlocked && service && date && (
            <Step n={staffForService.length > 1 ? 4 : 3} title="Pick a time" done={!!slot} id="step-time">
              {slots === null ? (
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">{Array.from({ length: 10 }, (_, i) => <Skeleton key={i} className="h-10" />)}</div>
              ) : slots.length === 0 ? (
                <p className="rounded-xl bg-slate-50 px-4 py-8 text-center text-sm text-slate-500">No free times on this day. Try another date.</p>
              ) : (
                <div className="flex flex-col gap-4">
                  {DAY_PARTS.map((part) => {
                    const list = slots.filter((s) => part.test(hourIn(s.startAt, tz)));
                    if (!list.length) return null;
                    return (
                      <div key={part.label}>
                        <div className="mb-2 text-xs font-medium tracking-wide text-slate-500 uppercase">{part.label}</div>
                        <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                          {list.map((s) => (
                            <button key={s.startAt} onClick={() => { setSlot(s); reveal("step-details"); }} className={cx(chip(slot?.startAt === s.startAt), "py-2.5 tabular-nums")} aria-pressed={slot?.startAt === s.startAt}>
                              {formatTime(s.startAt, tz)}
                            </button>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </Step>
          )}

          {!payBlocked && slot && service && (
            <Step n={staffForService.length > 1 ? 5 : 4} title="Your details" id="step-details">
              <CustomerForm
                defaults={{ name: user?.name ?? "", email: user?.email ?? "" }}
                busy={busy}
                submitLabel={service.priceInPaise ? `Pay ${formatINR(service.priceInPaise)} & book` : "Confirm booking"}
                onBook={book}
              >
                <div className="lg:hidden">{summary}</div>
              </CustomerForm>
              {!user && (
                <p className="mt-3 text-sm text-slate-500 sm:text-right">
                  <Link href="/register" className="font-medium text-indigo-600 hover:text-indigo-700">Create an account</Link> to reschedule or cancel online.
                </p>
              )}
            </Step>
          )}
        </main>

        <aside className="hidden lg:block">
          <div className="sticky top-6 flex flex-col gap-4">
            {summary}
            <p className="text-center text-xs text-slate-400">
              Times shown in {tz} · Powered by{" "}
              <Link href="/" className="font-medium text-slate-500 hover:text-indigo-600">BookMySlot</Link>
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}
