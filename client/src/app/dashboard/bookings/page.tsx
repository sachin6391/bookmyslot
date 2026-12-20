"use client";

import { useState } from "react";
import { Alert, Card, Select, formatINR } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { formatDateTime, STATUS_STYLES, statusLabel } from "@/lib/format";
import type { Booking, BookingStatus } from "@/lib/types";
import { useApiData } from "@/lib/useApiData";
import { useLiveBookings } from "@/lib/useLiveBookings";

export default function BookingsPage() {
  const [status, setStatus] = useState<BookingStatus | "">("confirmed");
  const { data, error, reload } = useApiData<{ bookings: Booking[] }>(`/bookings${status ? `?status=${status}` : ""}`);
  const [actionError, setActionError] = useState("");

  useLiveBookings({ onNew: () => void reload(), onUpdated: () => void reload() });

  async function cancel(b: Booking) {
    if (!confirm(`Cancel ${b.customer.name}'s booking?`)) return;
    setActionError("");
    try {
      await api(`/bookings/${b._id}/cancel`, { method: "PATCH" });
      await reload();
    } catch (err) {
      setActionError(errorMessage(err));
    }
  }

  const upcoming = (b: Booking) => new Date(b.startAt) > new Date();

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Bookings</h1>
        <Select value={status} onChange={(e) => setStatus(e.target.value as BookingStatus | "")} aria-label="Filter by status">
          <option value="">All statuses</option>
          <option value="confirmed">Confirmed</option>
          <option value="pending_payment">Pending payment</option>
          <option value="cancelled">Cancelled</option>
          <option value="failed">Failed</option>
          <option value="expired">Expired</option>
        </Select>
      </div>
      {(error || actionError) && <Alert>{error || actionError}</Alert>}
      <Card className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead className="text-slate-500">
            <tr><th className="py-2">When</th><th>Customer</th><th>Service</th><th>Staff</th><th>Price</th><th>Status</th><th /></tr>
          </thead>
          <tbody>
            {data?.bookings.map((b) => (
              <tr key={b._id} className="border-t border-slate-100">
                <td className="py-2 whitespace-nowrap">{formatDateTime(b.startAt)}</td>
                <td>
                  <div className="font-medium">{b.customer.name}</div>
                  <div className="text-xs text-slate-500">{b.customer.email}{b.customer.phone && ` · ${b.customer.phone}`}</div>
                </td>
                <td>{b.serviceId?.name}</td>
                <td>{b.staffId?.name}</td>
                <td className="tabular-nums">{formatINR(b.priceInPaise)}</td>
                <td><span className={`rounded-full px-2 py-0.5 text-xs capitalize ${STATUS_STYLES[b.status]}`}>{statusLabel(b.status)}</span></td>
                <td className="text-right">
                  {upcoming(b) && ["confirmed", "pending_payment"].includes(b.status) && (
                    <button className="text-rose-600" onClick={() => void cancel(b)}>Cancel</button>
                  )}
                </td>
              </tr>
            ))}
            {data?.bookings.length === 0 && <tr><td colSpan={7} className="py-6 text-center text-slate-500">No bookings found.</td></tr>}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
