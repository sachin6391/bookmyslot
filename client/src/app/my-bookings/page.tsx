"use client";

import { CalendarPlus, CalendarX2, Clock, MapPin, User } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useConfirm } from "@/components/confirm";
import { RequireAuth } from "@/components/RequireAuth";
import { RescheduleDialog } from "@/components/RescheduleDialog";
import { SiteHeader } from "@/components/SiteHeader";
import { RefundBadge, StatusBadge } from "@/components/status";
import { useToast } from "@/components/toast";
import { Alert, Button, EmptyState, PageHeader, Skeleton, buttonClass, formatINR } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { formatDateTime, formatDuration, formatTime, googleCalendarUrl, REFUND_LABELS } from "@/lib/format";
import type { Booking } from "@/lib/types";
import { useApiData } from "@/lib/useApiData";

const bizOf = (b: Booking) => (typeof b.businessId === "object" ? b.businessId : null);

function DateBlock({ iso, timeZone }: { iso: string; timeZone?: string }) {
  const d = new Date(iso);
  const part = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-IN", { timeZone, ...o }).format(d);
  return (
    <div className="flex w-16 shrink-0 flex-col items-center justify-center rounded-xl border border-slate-200 bg-slate-50 py-2 text-center">
      <span className="text-xs font-medium text-indigo-600 uppercase">{part({ month: "short" })}</span>
      <span className="text-2xl leading-none font-semibold text-slate-900">{part({ day: "numeric" })}</span>
      <span className="mt-0.5 text-xs text-slate-500">{part({ weekday: "short" })}</span>
    </div>
  );
}

function BookingCard({ b, onReschedule, onCancel }: { b: Booking; onReschedule: () => void; onCancel: () => void }) {
  const biz = bizOf(b);
  const tz = biz?.timezone;
  const upcoming = new Date(b.startAt) > new Date();
  const canChange = b.status === "confirmed" && upcoming;
  return (
    <article className="flex gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
      <DateBlock iso={b.startAt} timeZone={tz} />
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="font-semibold text-slate-900">{b.serviceId?.name}</h3>
            {biz && (
              <Link href={`/b/${biz.slug}`} className="text-sm font-medium text-indigo-600 hover:text-indigo-700">{biz.name}</Link>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <StatusBadge status={b.status} />
            {b.refund && <RefundBadge refund={b.refund} />}
          </div>
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-600">
          <span className="inline-flex items-center gap-1.5"><Clock className="h-4 w-4 text-slate-400" aria-hidden />{formatTime(b.startAt, tz)}{b.serviceId?.durationMin ? ` · ${formatDuration(b.serviceId.durationMin)}` : ""}</span>
          <span className="inline-flex items-center gap-1.5"><User className="h-4 w-4 text-slate-400" aria-hidden />{b.staffId?.name}</span>
          <span className="font-medium text-slate-900 tabular-nums">{b.priceInPaise ? formatINR(b.priceInPaise) : "Free"}</span>
        </div>
        {canChange && (
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" onClick={onReschedule}>Reschedule</Button>
            <Button size="sm" variant="ghost" className="text-rose-600 hover:bg-rose-50 hover:text-rose-700" onClick={onCancel}>Cancel</Button>
            <a
              className={buttonClass("ghost", "sm")}
              target="_blank"
              rel="noreferrer"
              href={googleCalendarUrl({ title: `${b.serviceId?.name ?? "Appointment"} at ${biz?.name ?? ""}`, startAt: b.startAt, durationMin: b.serviceId?.durationMin ?? 30 })}
            >
              <CalendarPlus className="h-4 w-4" aria-hidden /> Add to calendar
            </a>
          </div>
        )}
      </div>
    </article>
  );
}

function MyBookings() {
  const { data, error, reload } = useApiData<{ bookings: Booking[] }>("/bookings/me");
  const toast = useToast();
  const { confirm, dialog } = useConfirm();
  const [moving, setMoving] = useState<Booking | null>(null);

  async function cancel(b: Booking) {
    const ok = await confirm({
      title: "Cancel this booking?",
      message: b.paidAt
        ? "Any refund follows the business's cancellation policy and goes back to your original payment method."
        : "The time slot will be released for someone else.",
      confirmLabel: "Cancel booking",
      danger: true,
    });
    if (!ok) return;
    try {
      const { booking } = await api<{ booking: Booking }>(`/bookings/${b._id}/cancel`, { method: "PATCH" });
      const refund = booking.refund ? ` Refund of ${formatINR(booking.refund.amountInPaise)}: ${REFUND_LABELS[booking.refund.status].text.toLowerCase()}.` : "";
      toast.success(`Booking cancelled.${refund}`);
    } catch (err) {
      toast.error(errorMessage(err));
    }
    await reload();
  }

  const all = data?.bookings ?? [];
  const isActive = (b: Booking) => new Date(b.startAt) > new Date() && ["confirmed", "pending_payment"].includes(b.status);
  const upcoming = all.filter(isActive).sort((a, b) => a.startAt.localeCompare(b.startAt));
  const history = all.filter((b) => !isActive(b));
  const card = (b: Booking) => <BookingCard key={b._id} b={b} onReschedule={() => setMoving(b)} onCancel={() => void cancel(b)} />;

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-8 px-4 py-8 sm:px-6">
      <PageHeader title="My bookings" description="Reschedule or cancel your appointments online." />
      {error && <Alert>{error}</Alert>}

      {!data ? (
        <div className="flex flex-col gap-3">{[0, 1].map((i) => <Skeleton key={i} className="h-32 rounded-2xl" />)}</div>
      ) : all.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
          <EmptyState icon={<CalendarX2 className="h-5 w-5" />} title="No bookings yet">
            When you book an appointment while logged in, it shows up here.
          </EmptyState>
        </div>
      ) : (
        <>
          <section aria-labelledby="upcoming-heading" className="flex flex-col gap-3">
            <h2 id="upcoming-heading" className="text-sm font-semibold tracking-wide text-slate-500 uppercase">Upcoming</h2>
            {upcoming.length ? upcoming.map(card) : (
              <p className="flex items-center gap-2 rounded-2xl border border-dashed border-slate-300 px-4 py-6 text-sm text-slate-500">
                <MapPin className="h-4 w-4" aria-hidden /> Nothing coming up.
              </p>
            )}
          </section>
          {history.length > 0 && (
            <section aria-labelledby="history-heading" className="flex flex-col gap-3">
              <h2 id="history-heading" className="text-sm font-semibold tracking-wide text-slate-500 uppercase">Past &amp; cancelled</h2>
              {history.map(card)}
            </section>
          )}
        </>
      )}

      {dialog}
      {moving && (
        <RescheduleDialog
          booking={moving}
          timeZone={bizOf(moving)?.timezone}
          onClose={() => setMoving(null)}
          onDone={(updated) => {
            const tz = bizOf(moving)?.timezone;
            setMoving(null);
            toast.success(`Booking moved to ${formatDateTime(updated.startAt, tz)}.`);
            void reload();
          }}
        />
      )}
    </main>
  );
}

export default function MyBookingsPage() {
  return (
    <RequireAuth roles={["customer"]}>
      <SiteHeader />
      <MyBookings />
    </RequireAuth>
  );
}
