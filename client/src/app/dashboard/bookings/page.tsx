"use client";

import { CalendarSearch, ChevronLeft, ChevronRight, Search } from "lucide-react";
import { useEffect, useState } from "react";
import { useConfirm } from "@/components/confirm";
import { RescheduleDialog } from "@/components/RescheduleDialog";
import { RefundBadge, StatusBadge } from "@/components/status";
import { useToast } from "@/components/toast";
import { Alert, Button, EmptyState, Input, PageHeader, Select, Skeleton, cx, formatINR } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useBusiness } from "@/lib/business";
import { formatDateTime, initials } from "@/lib/format";
import type { Booking, BookingStatus, Staff } from "@/lib/types";
import { useApiData } from "@/lib/useApiData";
import { useLiveBookings } from "@/lib/useLiveBookings";

const PAGE_SIZE = 20;
const TABS = [
  { id: "upcoming", label: "Upcoming" },
  { id: "past", label: "Past" },
  { id: "", label: "All" },
] as const;
type When = (typeof TABS)[number]["id"];

interface BookingPage {
  bookings: Booking[];
  total: number;
  page: number;
  pages: number;
}

/** The value, but only after it has stopped changing for `ms` (search-as-you-type). */
function useDebounced<T>(value: T, ms = 300) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return debounced;
}

function Actions({ b, onReschedule, onCancel, onRetry, canRetry }: {
  b: Booking;
  onReschedule: () => void;
  onCancel: () => void;
  onRetry: () => void;
  canRetry: boolean;
}) {
  const upcoming = new Date(b.startAt) > new Date();
  return (
    <div className="flex flex-wrap justify-end gap-1.5">
      {upcoming && b.status === "confirmed" && <Button size="sm" variant="secondary" onClick={onReschedule}>Reschedule</Button>}
      {upcoming && ["confirmed", "pending_payment"].includes(b.status) && (
        <Button size="sm" variant="ghost" className="text-rose-600 hover:bg-rose-50 hover:text-rose-700" onClick={onCancel}>Cancel</Button>
      )}
      {canRetry && b.refund?.status === "failed" && <Button size="sm" onClick={onRetry}>Retry refund</Button>}
    </div>
  );
}

export default function BookingsPage() {
  const { user } = useAuth();
  const { business } = useBusiness();
  const toast = useToast();
  const { confirm, dialog } = useConfirm();
  const isOwner = user?.role === "owner";
  const tz = business?.timezone;

  const [when, setWhen] = useState<When>("upcoming");
  const [status, setStatus] = useState<BookingStatus | "">("");
  const [staffId, setStaffId] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const q = useDebounced(search.trim());

  const params = new URLSearchParams({ page: String(page), limit: String(PAGE_SIZE) });
  if (when) params.set("when", when);
  if (status) params.set("status", status);
  if (staffId) params.set("staffId", staffId);
  if (q) params.set("q", q);
  const { data, error, loading, reload } = useApiData<BookingPage>(`/bookings?${params}`);
  const staff = useApiData<{ staff: Staff[] }>(isOwner ? "/staff" : null);
  const [moving, setMoving] = useState<Booking | null>(null);

  useLiveBookings({ onNew: () => void reload(), onUpdated: () => void reload() });

  // Any filter change starts again from page 1.
  const filter = <T,>(set: (v: T) => void) => (v: T) => {
    set(v);
    setPage(1);
  };

  async function run(action: () => Promise<unknown>, success: string) {
    try {
      await action();
      toast.success(success);
    } catch (err) {
      toast.error(errorMessage(err));
    }
    await reload();
  }

  async function cancel(b: Booking) {
    const ok = await confirm({
      title: `Cancel ${b.customer.name}'s booking?`,
      message: (
        <>
          {b.serviceId?.name} on {formatDateTime(b.startAt, tz)}. The customer is notified by email.
          {b.paidAt && <> They get a <strong>full refund of {formatINR(b.priceInPaise)}</strong>.</>}
        </>
      ),
      confirmLabel: "Cancel booking",
      danger: true,
    });
    if (ok) await run(() => api(`/bookings/${b._id}/cancel`, { method: "PATCH" }), "Booking cancelled.");
  }

  const retry = (b: Booking) => void run(() => api(`/bookings/${b._id}/refund/retry`, { method: "POST" }), "Refund sent again.");
  const from = data && data.total ? (data.page - 1) * PAGE_SIZE + 1 : 0;
  const to = data ? Math.min(data.page * PAGE_SIZE, data.total) : 0;
  const filtered = !!(q || status || staffId);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Bookings" description="Every appointment, live. Times are shown in your business timezone." />

      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm lg:flex-row lg:items-center">
        <div className="flex rounded-lg bg-slate-100 p-0.5 text-sm" role="tablist" aria-label="When">
          {TABS.map((t) => (
            <button
              key={t.id}
              role="tab"
              aria-selected={when === t.id}
              onClick={() => filter(setWhen)(t.id)}
              className={cx("flex-1 rounded-md px-4 py-1.5 font-medium transition-colors", when === t.id ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900")}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
          <Input
            type="search"
            value={search}
            onChange={(e) => filter(setSearch)(e.target.value)}
            placeholder="Search customer name, email or phone"
            aria-label="Search bookings"
            className="pl-9"
            maxLength={80}
          />
        </div>
        <div className="flex gap-2">
          <Select value={status} onChange={(e) => filter(setStatus)(e.target.value as BookingStatus | "")} aria-label="Filter by status" className="lg:w-44">
            <option value="">All statuses</option>
            <option value="confirmed">Confirmed</option>
            <option value="pending_payment">Awaiting payment</option>
            <option value="cancelled">Cancelled</option>
            <option value="failed">Payment failed</option>
            <option value="expired">Expired</option>
          </Select>
          {isOwner && (
            <Select value={staffId} onChange={(e) => filter(setStaffId)(e.target.value)} aria-label="Filter by staff" className="lg:w-40">
              <option value="">All staff</option>
              {staff.data?.staff.map((s) => <option key={s._id} value={s._id}>{s.name}</option>)}
            </Select>
          )}
        </div>
      </div>

      {error && <Alert>{error}</Alert>}

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm" aria-busy={loading}>
        {!data ? (
          <div className="space-y-3 p-5">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-12" />)}</div>
        ) : data.bookings.length === 0 && data.total > 0 ? (
          // The page we were on emptied (e.g. its last booking was cancelled under a status filter).
          <EmptyState icon={<CalendarSearch className="h-5 w-5" />} title="Nothing left on this page" action={<Button variant="secondary" onClick={() => setPage(data.pages)}>Go to page {data.pages}</Button>}>
            The bookings here changed while you were looking.
          </EmptyState>
        ) : data.bookings.length === 0 ? (
          <EmptyState
            icon={<CalendarSearch className="h-5 w-5" />}
            title={filtered ? "No bookings match your filters" : when === "upcoming" ? "No upcoming bookings" : "No bookings yet"}
            action={filtered && <Button variant="secondary" onClick={() => { setSearch(""); setStatus(""); setStaffId(""); setPage(1); }}>Clear filters</Button>}
          >
            {filtered ? "Try a different search or status." : "Share your booking page to start getting appointments."}
          </EmptyState>
        ) : (
          <>
            {/* Desktop: table */}
            <table className="hidden w-full text-left text-sm md:table">
              <thead className="border-b border-slate-200 bg-slate-50/80 text-xs font-medium tracking-wide text-slate-500 uppercase">
                <tr>
                  <th className="px-5 py-3 font-medium">When</th>
                  <th className="px-3 py-3 font-medium">Customer</th>
                  <th className="px-3 py-3 font-medium">Service</th>
                  <th className="px-3 py-3 text-right font-medium">Price</th>
                  <th className="px-3 py-3 font-medium">Status</th>
                  <th className="px-5 py-3"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.bookings.map((b) => (
                  <tr key={b._id} className="hover:bg-slate-50/60">
                    <td className="px-5 py-3 font-medium whitespace-nowrap text-slate-900">{formatDateTime(b.startAt, tz)}</td>
                    <td className="px-3 py-3">
                      <div className="flex items-center gap-3">
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-semibold text-slate-600" aria-hidden>
                          {initials(b.customer.name)}
                        </span>
                        <div className="min-w-0">
                          <div className="font-medium text-slate-900">{b.customer.name}</div>
                          <div className="truncate text-xs text-slate-500">{b.customer.email}{b.customer.phone && ` · ${b.customer.phone}`}</div>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-3">
                      <div className="text-slate-900">{b.serviceId?.name}</div>
                      <div className="text-xs text-slate-500">with {b.staffId?.name}</div>
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums">{b.priceInPaise ? formatINR(b.priceInPaise) : "Free"}</td>
                    <td className="px-3 py-3">
                      <div className="flex flex-col gap-1">
                        <StatusBadge status={b.status} />
                        {b.refund && <RefundBadge refund={b.refund} />}
                      </div>
                    </td>
                    <td className="px-5 py-3">
                      <Actions b={b} canRetry={isOwner} onReschedule={() => setMoving(b)} onCancel={() => void cancel(b)} onRetry={() => retry(b)} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {/* Mobile: cards */}
            <ul className="divide-y divide-slate-100 md:hidden">
              {data.bookings.map((b) => (
                <li key={b._id} className="flex flex-col gap-2 p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="font-medium text-slate-900">{b.customer.name}</div>
                      <div className="text-sm text-slate-600">{b.serviceId?.name} · {b.staffId?.name}</div>
                      <div className="text-sm text-slate-500">{formatDateTime(b.startAt, tz)}</div>
                    </div>
                    <div className="flex flex-col items-end gap-1">
                      <StatusBadge status={b.status} />
                      {b.refund && <RefundBadge refund={b.refund} />}
                      <span className="text-sm font-medium tabular-nums">{b.priceInPaise ? formatINR(b.priceInPaise) : "Free"}</span>
                    </div>
                  </div>
                  <Actions b={b} canRetry={isOwner} onReschedule={() => setMoving(b)} onCancel={() => void cancel(b)} onRetry={() => retry(b)} />
                </li>
              ))}
            </ul>

            <div className="flex items-center justify-between gap-3 border-t border-slate-200 px-5 py-3 text-sm text-slate-600">
              <span>
                <span className="font-medium text-slate-900">{from}–{to}</span> of <span className="font-medium text-slate-900">{data.total}</span>
              </span>
              <div className="flex items-center gap-2">
                <Button size="sm" variant="secondary" disabled={page <= 1} onClick={() => setPage(page - 1)} aria-label="Previous page">
                  <ChevronLeft className="h-4 w-4" aria-hidden /> Prev
                </Button>
                <span className="tabular-nums">{data.page} / {data.pages}</span>
                <Button size="sm" variant="secondary" disabled={page >= data.pages} onClick={() => setPage(page + 1)} aria-label="Next page">
                  Next <ChevronRight className="h-4 w-4" aria-hidden />
                </Button>
              </div>
            </div>
          </>
        )}
      </section>

      {dialog}
      {moving && (
        <RescheduleDialog
          booking={moving}
          timeZone={tz}
          onClose={() => setMoving(null)}
          onDone={(updated) => {
            setMoving(null);
            toast.success(`Booking moved to ${formatDateTime(updated.startAt, tz)}.`);
            void reload();
          }}
        />
      )}
    </div>
  );
}
