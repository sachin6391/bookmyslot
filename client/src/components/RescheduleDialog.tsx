"use client";

import { useEffect, useState } from "react";
import { Alert, Button } from "./ui";
import { api, errorMessage } from "@/lib/api";
import { formatDateTime, formatTime } from "@/lib/format";
import type { Booking } from "@/lib/types";

interface Slot {
  startAt: string;
  staffIds: string[];
}

/** YYYY-MM-DD for "today + offset" in the business timezone. */
function localDate(offsetDays: number, timeZone?: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone }).format(new Date(Date.now() + offsetDays * 86_400_000));
}

function dayLabel(date: string) {
  const d = new Date(`${date}T12:00:00Z`);
  return new Intl.DateTimeFormat("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(d);
}

const chip = (active: boolean) =>
  `rounded-lg border px-3 py-2 text-sm whitespace-nowrap transition ${
    active ? "border-indigo-600 bg-indigo-600 text-white" : "border-slate-200 bg-white hover:border-indigo-300"
  }`;

/** Pick a new date and time for a confirmed booking. Same service and price, so no payment step. */
export function RescheduleDialog({
  booking,
  timeZone,
  onClose,
  onDone,
}: {
  booking: Booking;
  timeZone?: string;
  onClose: () => void;
  onDone: (updated: Booking) => void;
}) {
  const days = Array.from({ length: 14 }, (_, i) => localDate(i, timeZone));
  // Open on the booking's own day when it is in the visible range.
  const [date, setDate] = useState(() => {
    const own = new Intl.DateTimeFormat("en-CA", { timeZone }).format(new Date(booking.startAt));
    return days.includes(own) ? own : days[0];
  });
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    api<{ slots: Slot[] }>(`/bookings/${booking._id}/reschedule-slots?date=${date}`)
      .then((res) => !cancelled && setSlots(res.slots))
      .catch((err) => {
        if (cancelled) return;
        setSlots([]);
        setError(errorMessage(err));
      });
    return () => {
      cancelled = true;
    };
  }, [booking._id, date]);

  function chooseDate(d: string) {
    setDate(d);
    setSlots(null);
    setPicked(null);
    setError("");
  }

  async function confirmMove() {
    if (!picked) return;
    setBusy(true);
    setError("");
    try {
      const res = await api<{ booking: Booking }>(`/bookings/${booking._id}/reschedule`, {
        method: "PATCH",
        body: { startAt: picked },
      });
      onDone(res.booking);
    } catch (err) {
      setError(errorMessage(err));
      chooseDate(date); // the time may have been taken: reload the list
    } finally {
      setBusy(false);
    }
  }

  const currentTime = new Date(booking.startAt).getTime();

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 p-4 sm:items-center" role="dialog" aria-modal="true" aria-label="Reschedule booking">
      <div className="flex max-h-[90vh] w-full max-w-lg flex-col gap-4 overflow-y-auto rounded-xl bg-white p-5 shadow-xl">
        <div>
          <h2 className="text-lg font-semibold">Reschedule</h2>
          <p className="text-sm text-slate-600">
            {booking.serviceId?.name} · now {formatDateTime(booking.startAt, timeZone)}
          </p>
        </div>

        {error && <Alert>{error}</Alert>}

        <div className="flex gap-2 overflow-x-auto pb-1">
          {days.map((d) => (
            <button key={d} onClick={() => chooseDate(d)} className={chip(d === date)}>
              {dayLabel(d)}
            </button>
          ))}
        </div>

        {slots === null ? (
          <p className="text-sm text-slate-500">Loading times…</p>
        ) : slots.length === 0 ? (
          <p className="text-sm text-slate-500">No free times on this day.</p>
        ) : (
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
            {slots
              .filter((s) => new Date(s.startAt).getTime() !== currentTime)
              .map((s) => (
                <button key={s.startAt} onClick={() => setPicked(s.startAt)} className={chip(picked === s.startAt)}>
                  {formatTime(s.startAt, timeZone)}
                </button>
              ))}
          </div>
        )}

        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>Close</Button>
          <Button onClick={() => void confirmMove()} disabled={!picked || busy}>
            {busy ? "Moving…" : picked ? `Move to ${formatDateTime(picked, timeZone)}` : "Pick a time"}
          </Button>
        </div>
      </div>
    </div>
  );
}
