import Link from "next/link";
import { SiteHeader } from "@/components/SiteHeader";

const features = [
  ["Smart slot engine", "Working hours, staff, buffers and holidays turn into bookable slots automatically."],
  ["No double booking", "Redis slot locks plus MongoDB transactions guarantee one booking per slot."],
  ["Online payments", "Razorpay checkout with verified, idempotent webhooks."],
  ["Reminders", "Email reminders go out 24 hours and 1 hour before every appointment."],
  ["Live dashboard", "New bookings appear instantly, with revenue and busiest-hour charts."],
  ["Public booking page", "Share bookmyslot/b/your-business and start taking bookings."],
];

export default function Home() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-16">
        <section className="mx-auto max-w-2xl text-center">
          <h1 className="text-4xl font-bold tracking-tight text-slate-900 sm:text-5xl">
            Appointments for salons, gyms and consultants
          </h1>
          <p className="mt-4 text-lg text-slate-600">
            Publish your booking page, take payments and stop juggling calls and spreadsheets.
          </p>
          <div className="mt-8 flex justify-center gap-3">
            <Link href="/register" className="rounded-lg bg-indigo-600 px-5 py-2.5 font-medium text-white">
              Create your business
            </Link>
            <Link href="/login" className="rounded-lg border border-slate-300 bg-white px-5 py-2.5 font-medium">
              Log in
            </Link>
          </div>
        </section>
        <section className="mt-16 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {features.map(([title, text]) => (
            <div key={title} className="rounded-xl border border-slate-200 bg-white p-5">
              <h3 className="font-semibold text-slate-900">{title}</h3>
              <p className="mt-1 text-sm text-slate-600">{text}</p>
            </div>
          ))}
        </section>
      </main>
    </>
  );
}
