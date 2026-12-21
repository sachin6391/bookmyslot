import { ArrowRight, BarChart3, BellRing, CalendarClock, Check, CreditCard, Link2, Lock, Store, UserCheck } from "lucide-react";
import Link from "next/link";
import { Logo } from "@/components/Logo";
import { SiteHeader } from "@/components/SiteHeader";
import { buttonClass } from "@/lib/cx";

const FEATURES = [
  { icon: CalendarClock, title: "Smart slot engine", text: "Working hours, staff, buffers and holidays turn into bookable slots automatically." },
  { icon: Lock, title: "No double booking", text: "Redis slot locks plus MongoDB transactions guarantee one booking per slot." },
  { icon: CreditCard, title: "Online payments & refunds", text: "Razorpay checkout, verified webhooks and a cancellation policy that refunds automatically." },
  { icon: BellRing, title: "Reminders", text: "Email confirmations, plus reminders 24 hours and 1 hour before every appointment." },
  { icon: BarChart3, title: "Live dashboard", text: "New bookings appear instantly, with revenue, busiest hours and top services." },
  { icon: Link2, title: "Your own booking page", text: "Share one link on Instagram, WhatsApp or Google and start taking bookings." },
];

const STEPS = [
  { icon: Store, title: "Set up your business", text: "Add services, staff and working hours. Takes about five minutes." },
  { icon: Link2, title: "Share your link", text: "Customers pick a service, a time and pay, without calling you." },
  { icon: UserCheck, title: "Show up and serve", text: "Reminders cut no-shows. Everything else is on your dashboard." },
];

/** A static preview of the booking page, so the hero shows the product. */
function BookingPreview() {
  const times = ["10:00 am", "10:30 am", "11:00 am", "12:30 pm", "2:00 pm", "3:30 pm"];
  return (
    <div className="relative mx-auto w-full max-w-md" aria-hidden>
      <div className="absolute -inset-6 rounded-[2rem] bg-gradient-to-br from-indigo-200/60 via-violet-200/40 to-transparent blur-2xl" />
      <div className="relative rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl shadow-indigo-900/10">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-600 text-sm font-bold text-white">GS</span>
          <div>
            <div className="font-semibold text-slate-900">Glow Studio</div>
            <div className="text-xs text-slate-500">Haircut · 30 min · ₹499</div>
          </div>
        </div>
        <div className="mt-5 flex gap-2">
          {["Mon 22", "Tue 23", "Wed 24", "Thu 25"].map((d, i) => (
            <div key={d} className={`flex-1 rounded-lg border px-2 py-2 text-center text-xs font-medium ${i === 1 ? "border-indigo-600 bg-indigo-600 text-white" : "border-slate-200 text-slate-600"}`}>
              {d}
            </div>
          ))}
        </div>
        <div className="mt-3 grid grid-cols-3 gap-2">
          {times.map((t, i) => (
            <div key={t} className={`rounded-lg border py-2 text-center text-xs font-medium ${i === 2 ? "border-indigo-600 bg-indigo-50 text-indigo-700" : "border-slate-200 text-slate-600"}`}>
              {t}
            </div>
          ))}
        </div>
        <div className="mt-4 rounded-lg bg-indigo-600 py-2.5 text-center text-sm font-medium text-white">Pay ₹499 &amp; book</div>
      </div>
      <div className="absolute -right-4 -bottom-6 flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg sm:-right-10">
        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-emerald-100 text-emerald-600"><Check className="h-3.5 w-3.5" /></span>
        <span><span className="font-semibold text-slate-900">New booking</span> <span className="text-slate-500">· Priya, 11:00 am</span></span>
      </div>
    </div>
  );
}

export default function Home() {
  return (
    <>
      <SiteHeader />
      <main className="flex-1">
        <section className="relative overflow-hidden">
          <div className="absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_top,rgba(99,102,241,0.12),transparent_60%)]" aria-hidden />
          <div className="mx-auto grid max-w-7xl items-center gap-16 px-4 py-16 sm:px-6 lg:grid-cols-2 lg:py-24">
            <div>
              <span className="inline-flex items-center gap-2 rounded-full border border-indigo-200 bg-white px-3 py-1 text-xs font-medium text-indigo-700 shadow-sm">
                <span className="h-1.5 w-1.5 rounded-full bg-indigo-500" aria-hidden /> For salons, gyms and consultants
              </span>
              <h1 className="mt-6 text-4xl font-bold tracking-tight text-balance text-slate-900 sm:text-5xl lg:text-6xl">
                Appointments that <span className="bg-gradient-to-r from-indigo-600 to-violet-600 bg-clip-text text-transparent">book themselves</span>
              </h1>
              <p className="mt-5 max-w-xl text-lg text-pretty text-slate-600">
                Publish your booking page, take payments online and stop juggling calls, WhatsApp messages and spreadsheets.
              </p>
              <div className="mt-8 flex flex-wrap gap-3">
                <Link href="/register" className={buttonClass("primary", "lg")}>
                  Create your business <ArrowRight className="h-4 w-4" aria-hidden />
                </Link>
                <Link href="/b/glow-studio" className={buttonClass("secondary", "lg")}>See a demo booking page</Link>
              </div>
              <ul className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm text-slate-600">
                {["Free to start", "No double bookings", "UPI, cards and wallets"].map((t) => (
                  <li key={t} className="inline-flex items-center gap-1.5"><Check className="h-4 w-4 text-emerald-600" aria-hidden />{t}</li>
                ))}
              </ul>
            </div>
            <BookingPreview />
          </div>
        </section>

        <section className="border-y border-slate-200 bg-white">
          <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:py-20">
            <h2 className="text-center text-3xl font-semibold tracking-tight text-slate-900">Live in three steps</h2>
            <ol className="mt-12 grid gap-8 md:grid-cols-3">
              {STEPS.map(({ icon: Icon, title, text }, i) => (
                <li key={title} className="relative flex flex-col items-center text-center">
                  <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600 ring-1 ring-indigo-100">
                    <Icon className="h-5 w-5" aria-hidden />
                  </span>
                  <span className="mt-4 text-xs font-semibold tracking-wide text-indigo-600 uppercase">Step {i + 1}</span>
                  <h3 className="mt-1 font-semibold text-slate-900">{title}</h3>
                  <p className="mt-1 max-w-xs text-sm text-slate-600">{text}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:py-20">
          <div className="max-w-2xl">
            <h2 className="text-3xl font-semibold tracking-tight text-slate-900">Everything a busy front desk needs</h2>
            <p className="mt-3 text-slate-600">Built for the hard parts: two people grabbing the same slot, payments that arrive late, and refunds that must never go out twice.</p>
          </div>
          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map(({ icon: Icon, title, text }) => (
              <div key={title} className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm shadow-indigo-600/30">
                  <Icon className="h-5 w-5" aria-hidden />
                </span>
                <h3 className="mt-4 font-semibold text-slate-900">{title}</h3>
                <p className="mt-1 text-sm text-slate-600">{text}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="px-4 pb-16 sm:px-6 lg:pb-24">
          <div className="mx-auto max-w-5xl overflow-hidden rounded-3xl bg-gradient-to-br from-indigo-600 to-violet-700 px-6 py-12 text-center text-white shadow-xl sm:px-12">
            <h2 className="text-3xl font-semibold tracking-tight">Ready to take your first online booking?</h2>
            <p className="mx-auto mt-3 max-w-xl text-indigo-100">Set up takes a few minutes. Your customers will thank you.</p>
            <Link href="/register" className={`${buttonClass("secondary", "lg")} mt-8 border-transparent text-indigo-700`}>
              Get started free <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
          </div>
        </section>
      </main>
      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-4 py-8 text-sm text-slate-500 sm:flex-row sm:px-6">
          <Logo />
          <span>Made for small businesses in India · Payments by Razorpay (test mode)</span>
        </div>
      </footer>
    </>
  );
}
