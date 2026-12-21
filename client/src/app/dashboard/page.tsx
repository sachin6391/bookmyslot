"use client";

import Link from "next/link";
import { useState } from "react";
import { BusiestHoursChart, RevenueChart, StatTile, TopServicesChart } from "@/components/charts";
import { Alert, formatINR } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { formatDateTime, STATUS_STYLES, statusLabel } from "@/lib/format";
import type { Booking, DashboardStats } from "@/lib/types";
import { useApiData } from "@/lib/useApiData";
import { useLiveBookings } from "@/lib/useLiveBookings";

const RANGES = [7, 30, 90];

export default function DashboardPage() {
  const { user } = useAuth();
  const isOwner = user?.role === "owner";
  const [days, setDays] = useState(30);
  const stats = useApiData<DashboardStats>(isOwner ? `/dashboard/stats?days=${days}` : null);
  const recent = useApiData<{ bookings: Booking[] }>("/bookings?limit=8");
  const [toast, setToast] = useState<string | null>(null);

  useLiveBookings({
    onNew: (b) => {
      recent.setData((prev) => ({ bookings: [b, ...(prev?.bookings ?? [])].slice(0, 8) }));
      setToast(`New booking: ${b.customer.name} · ${b.serviceId?.name ?? ""}`);
      setTimeout(() => setToast(null), 5000);
      if (isOwner) void stats.reload();
    },
    onUpdated: (b) =>
      recent.setData((prev) => prev && { bookings: prev.bookings.map((x) => (x._id === b._id ? b : x)) }),
  });

  const tz = stats.data?.timezone;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Overview</h1>
        {isOwner && (
          <div className="flex rounded-lg border border-slate-200 bg-white p-0.5 text-sm" role="group" aria-label="Date range">
            {RANGES.map((r) => (
              <button
                key={r}
                onClick={() => setDays(r)}
                aria-pressed={days === r}
                className={`rounded-md px-3 py-1 ${days === r ? "bg-indigo-600 text-white" : "text-slate-600"}`}
              >
                {r} days
              </button>
            ))}
          </div>
        )}
      </div>

      {toast && (
        <div role="status" className="fixed right-4 bottom-4 z-50 rounded-lg bg-slate-900 px-4 py-3 text-sm text-white shadow-lg">
          🔔 {toast}
        </div>
      )}
      {stats.error && <Alert>{stats.error}</Alert>}

      {isOwner && stats.data && (
        <>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <StatTile
              label="Revenue"
              value={formatINR(stats.data.totals.revenue)}
              hint={
                stats.data.totals.cancellationRevenue > 0
                  ? `last ${days} days · incl. ${formatINR(stats.data.totals.cancellationRevenue)} late-cancel fees`
                  : `last ${days} days`
              }
            />
            <StatTile label="Bookings" value={String(stats.data.totals.bookings)} hint={`last ${days} days`} />
            <StatTile label="Upcoming" value={String(stats.data.totals.upcoming)} hint="confirmed" />
            <StatTile label="Avg. ticket" value={formatINR(stats.data.totals.averageTicket)} />
          </div>
          <RevenueChart data={stats.data.revenueByDay} />
          <div className="grid gap-6 lg:grid-cols-2">
            <BusiestHoursChart data={stats.data.busiestHours} />
            <TopServicesChart data={stats.data.topServices} />
          </div>
        </>
      )}

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-sm font-semibold">
            <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-500" aria-hidden /> Latest bookings (live)
          </h2>
          <Link href="/dashboard/bookings" className="text-xs font-medium text-indigo-600">
            View all
          </Link>
        </div>
        <ul className="divide-y divide-slate-100 text-sm">
          {recent.data?.bookings.map((b) => (
            <li key={b._id} className="flex items-center justify-between gap-3 py-2">
              <div>
                <div className="font-medium">{b.customer.name}</div>
                <div className="text-xs text-slate-500">
                  {b.serviceId?.name} with {b.staffId?.name} · {formatDateTime(b.startAt, tz)}
                </div>
              </div>
              <span className={`rounded-full px-2 py-0.5 text-xs capitalize ${STATUS_STYLES[b.status]}`}>{statusLabel(b.status)}</span>
            </li>
          ))}
          {recent.data?.bookings.length === 0 && <li className="py-6 text-center text-slate-500">No bookings yet.</li>}
        </ul>
      </section>
    </div>
  );
}
