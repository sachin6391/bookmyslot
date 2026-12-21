"use client";

import { ArrowRight, CalendarClock, CalendarDays, IndianRupee, Receipt } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { BusiestHoursChart, RevenueChart, StatTile, TopServicesChart } from "@/components/charts";
import { PaymentsBanner } from "@/components/PaymentsBanner";
import { StatusBadge } from "@/components/status";
import { useToast } from "@/components/toast";
import { Alert, EmptyState, PageHeader, Skeleton, cx, formatINR } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { useBusiness } from "@/lib/business";
import { formatDateTime, initials } from "@/lib/format";
import type { Booking, DashboardStats } from "@/lib/types";
import { useApiData } from "@/lib/useApiData";
import { useLiveBookings } from "@/lib/useLiveBookings";

const RANGES = [7, 30, 90];

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

function RangePicker({ days, onChange }: { days: number; onChange: (d: number) => void }) {
  return (
    <div className="flex rounded-lg border border-slate-200 bg-white p-0.5 text-sm shadow-sm" role="group" aria-label="Date range">
      {RANGES.map((r) => (
        <button
          key={r}
          onClick={() => onChange(r)}
          aria-pressed={days === r}
          className={cx("rounded-md px-3 py-1.5 font-medium transition-colors", days === r ? "bg-indigo-600 text-white shadow-sm" : "text-slate-600 hover:text-slate-900")}
        >
          {r} days
        </button>
      ))}
    </div>
  );
}

function StatsSkeleton() {
  return (
    <>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {RANGES.concat(0).map((r) => <Skeleton key={r} className="h-32 rounded-2xl" />)}
      </div>
      <Skeleton className="h-80 rounded-2xl" />
    </>
  );
}

function RecentBookings({ bookings, tz }: { bookings: Booking[] | undefined; tz?: string }) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 sm:px-6">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
          <span className="relative flex h-2 w-2" aria-hidden>
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
          </span>
          Latest bookings <span className="font-normal text-slate-500">· live</span>
        </h2>
        <Link href="/dashboard/bookings" className="inline-flex items-center gap-1 text-sm font-medium text-indigo-600 hover:text-indigo-700">
          View all <ArrowRight className="h-4 w-4" aria-hidden />
        </Link>
      </div>
      {!bookings ? (
        <div className="space-y-3 p-5">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-10" />)}</div>
      ) : bookings.length === 0 ? (
        <EmptyState icon={<CalendarDays className="h-5 w-5" />} title="No bookings yet">
          Share your booking page and new bookings will appear here instantly.
        </EmptyState>
      ) : (
        <ul className="divide-y divide-slate-100">
          {bookings.map((b) => (
            <li key={b._id} className="flex items-center gap-3 px-5 py-3 sm:px-6">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-semibold text-slate-600" aria-hidden>
                {initials(b.customer.name)}
              </span>
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium text-slate-900">{b.customer.name}</div>
                <div className="truncate text-xs text-slate-500">
                  {b.serviceId?.name} with {b.staffId?.name} · {formatDateTime(b.startAt, tz)}
                </div>
              </div>
              <div className="hidden text-sm font-medium tabular-nums text-slate-700 sm:block">{b.priceInPaise ? formatINR(b.priceInPaise) : "Free"}</div>
              <StatusBadge status={b.status} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default function DashboardPage() {
  const { user } = useAuth();
  const { business } = useBusiness();
  const toast = useToast();
  const isOwner = user?.role === "owner";
  const [days, setDays] = useState(30);
  const stats = useApiData<DashboardStats>(isOwner ? `/dashboard/stats?days=${days}` : null);
  const recent = useApiData<{ bookings: Booking[] }>("/bookings?limit=8");

  useLiveBookings({
    onNew: (b) => {
      recent.setData((prev) => ({ bookings: [b, ...(prev?.bookings ?? [])].slice(0, 8) }));
      toast.info(`New booking: ${b.customer.name} · ${b.serviceId?.name ?? ""}`);
      if (isOwner) void stats.reload();
    },
    onUpdated: (b) => recent.setData((prev) => prev && { bookings: prev.bookings.map((x) => (x._id === b._id ? b : x)) }),
  });

  const tz = stats.data?.timezone ?? business?.timezone;
  const totals = stats.data?.totals;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={`${greeting()}, ${user?.name.split(" ")[0] ?? ""}`}
        description={business ? `Here's how ${business.name} is doing.` : "Here's how your business is doing."}
        actions={isOwner && <RangePicker days={days} onChange={setDays} />}
      />

      {isOwner && <PaymentsBanner />}
      {stats.error && <Alert>{stats.error}</Alert>}

      {isOwner && !stats.data && !stats.error && <StatsSkeleton />}

      {isOwner && totals && stats.data && (
        <>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <StatTile
              label="Revenue"
              icon={IndianRupee}
              value={formatINR(totals.revenue)}
              hint={totals.cancellationRevenue > 0 ? `last ${days} days · incl. ${formatINR(totals.cancellationRevenue)} late-cancel fees` : `last ${days} days`}
            />
            <StatTile label="Bookings" icon={CalendarDays} value={String(totals.bookings)} hint={`confirmed, last ${days} days`} />
            <StatTile label="Upcoming" icon={CalendarClock} value={String(totals.upcoming)} hint="confirmed appointments ahead" />
            <StatTile label="Avg. ticket" icon={Receipt} value={formatINR(Math.round(totals.averageTicket / 100) * 100)} hint="per confirmed booking" />
          </div>
          <RevenueChart data={stats.data.revenueByDay} />
          <div className="grid gap-6 lg:grid-cols-2">
            <BusiestHoursChart data={stats.data.busiestHours} />
            <TopServicesChart data={stats.data.topServices} />
          </div>
        </>
      )}

      {recent.error && <Alert>{recent.error}</Alert>}
      <RecentBookings bookings={recent.data?.bookings} tz={tz} />
    </div>
  );
}
