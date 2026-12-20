"use client";

import Link from "next/link";
import { RequireAuth } from "@/components/RequireAuth";
import { RescheduleDialog } from "@/components/RescheduleDialog";
import { SiteHeader } from "@/components/SiteHeader";
import { Alert, Card, formatINR } from "@/components/ui";
import { useState } from "react";
import { api, errorMessage } from "@/lib/api";
import { formatDateTime, REFUND_LABELS, STATUS_STYLES, statusLabel } from "@/lib/format";
import type { Booking } from "@/lib/types";
import { useApiData } from "@/lib/useApiData";

function MyBookings() {
  const { data, error, reload } = useApiData<{ bookings: Booking[] }>("/bookings/me");
  const [message, setMessage] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const [moving, setMoving] = useState<Booking | null>(null);

  async function cancel(b: Booking) {
    const note = b.paidAt ? " Any refund follows the business's cancellation policy." : "";
    if (!confirm(`Cancel this booking?${note}`)) return;
    setMessage(null);
    try {
      const { booking } = await api<{ booking: Booking }>(`/bookings/${b._id}/cancel`, { method: "PATCH" });
      const refund = booking.refund ? ` Refund of ${formatINR(booking.refund.amountInPaise)}: ${REFUND_LABELS[booking.refund.status].text.toLowerCase()}.` : "";
      setMessage({ tone: "success", text: `Booking cancelled.${refund}` });
      await reload();
    } catch (err) {
      setMessage({ tone: "error", text: errorMessage(err) });
    }
  }

  return (
    <main className="mx-auto w-full max-w-3xl p-6">
      <h1 className="mb-6 text-2xl font-semibold">My bookings</h1>
      {error && <Alert>{error}</Alert>}
      {message && <div className="mb-4"><Alert tone={message.tone}>{message.text}</Alert></div>}
      <div className="flex flex-col gap-3">
        {data?.bookings.map((b) => {
          const biz = typeof b.businessId === "object" ? b.businessId : null;
          const canChange = b.status === "confirmed" && new Date(b.startAt) > new Date();
          return (
            <Card key={b._id}>
              <div className="flex items-start justify-between gap-4">
                <div>
                  <div className="font-semibold">{b.serviceId?.name}</div>
                  <div className="text-sm text-slate-600">
                    {biz && <Link href={`/b/${biz.slug}`} className="text-indigo-600">{biz.name}</Link>} · with {b.staffId?.name}
                  </div>
                  <div className="text-sm text-slate-600">{formatDateTime(b.startAt, biz?.timezone)} · {formatINR(b.priceInPaise)}</div>
                </div>
                <div className="flex flex-col items-end gap-2">
                  <span className={`rounded-full px-2 py-0.5 text-xs capitalize ${STATUS_STYLES[b.status]}`}>{statusLabel(b.status)}</span>
                  {b.refund && (
                    <span className={`rounded-full px-2 py-0.5 text-xs ${REFUND_LABELS[b.refund.status].style}`}>
                      {REFUND_LABELS[b.refund.status].text} {formatINR(b.refund.amountInPaise)}
                    </span>
                  )}
                  {canChange && (
                    <div className="flex gap-3 text-sm">
                      <button className="text-indigo-600" onClick={() => setMoving(b)}>Reschedule</button>
                      <button className="text-rose-600" onClick={() => void cancel(b)}>Cancel</button>
                    </div>
                  )}
                </div>
              </div>
            </Card>
          );
        })}
        {data?.bookings.length === 0 && <p className="text-slate-500">You have no bookings yet.</p>}
      </div>
      {moving && (
        <RescheduleDialog
          booking={moving}
          timeZone={typeof moving.businessId === "object" ? moving.businessId.timezone : undefined}
          onClose={() => setMoving(null)}
          onDone={(updated) => {
            setMoving(null);
            setMessage({ tone: "success", text: `Booking moved to ${formatDateTime(updated.startAt, typeof moving.businessId === "object" ? moving.businessId.timezone : undefined)}.` });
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
