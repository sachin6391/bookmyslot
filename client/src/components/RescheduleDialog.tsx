"use client";

import { useEffect, useState } from "react";
import { Alert, Button, Modal, Skeleton, cx } from "./ui";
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
  cx(
    "rounded-lg border px-3 py-2 text-sm font-medium whitespace-nowrap transition-colors",
    active ? "border-indigo-600 bg-indigo-600 text-white shadow-sm" : "border-slate-200 bg-white text-slate-700 hover:border-indigo-300 hover:bg-indigo-50",
  );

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

  const free = slots?.filter((s) => new Date(s.startAt).getTime() !== currentTime);

  return (
    <Modal
      title="Reschedule booking"
      description={<>{booking.serviceId?.name} · currently {formatDateTime(booking.startAt, timeZone)}</>}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Close</Button>
          <Button onClick={() => void confirmMove()} disabled={!picked} loading={busy}>
            {busy ? "Moving…" : picked ? `Move to ${formatDateTime(picked, timeZone)}` : "Pick a time"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {error && <Alert>{error}</Alert>}
        <div>
          <div className="mb-2 text-sm font-medium text-slate-700">Date</div>
          <div className="scrollbar-none -mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
            {days.map((d) => (
              <button key={d} onClick={() => chooseDate(d)} className={chip(d === date)} aria-pressed={d === date}>
                {dayLabel(d)}
              </button>
            ))}
          </div>
        </div>
        <div>
          <div className="mb-2 text-sm font-medium text-slate-700">Time</div>
          {free === undefined ? (
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">{Array.from({ length: 10 }, (_, i) => <Skeleton key={i} className="h-9" />)}</div>
          ) : free.length === 0 ? (
            <p className="rounded-lg bg-slate-50 px-3 py-6 text-center text-sm text-slate-500">No free times on this day. Try another date.</p>
          ) : (
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
              {free.map((s) => (
                <button key={s.startAt} onClick={() => setPicked(s.startAt)} className={chip(picked === s.startAt)} aria-pressed={picked === s.startAt}>
                  {formatTime(s.startAt, timeZone)}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}
