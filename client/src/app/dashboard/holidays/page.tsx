"use client";

import { CalendarOff, Trash2 } from "lucide-react";
import { useState } from "react";
import { useConfirm } from "@/components/confirm";
import { useToast } from "@/components/toast";
import { Alert, Badge, Button, Card, EmptyState, Field, Input, PageHeader, Select, Skeleton } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import type { Holiday, Staff } from "@/lib/types";
import { useApiData } from "@/lib/useApiData";

/** "2026-12-25" -> "Fri, 25 Dec 2026" (a calendar date, so no timezone shift). */
const formatDay = (date: string) =>
  new Intl.DateTimeFormat("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));

export default function HolidaysPage() {
  const holidays = useApiData<{ holidays: Holiday[] }>("/holidays");
  const staff = useApiData<{ staff: Staff[] }>("/staff");
  const toast = useToast();
  const { confirm, dialog } = useConfirm();
  const [form, setForm] = useState({ date: "", staffId: "", reason: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      await api("/holidays", {
        method: "POST",
        body: { date: form.date, staffId: form.staffId || null, reason: form.reason || undefined },
      });
      setForm({ date: "", staffId: "", reason: "" });
      toast.success("Closed day added. No one can book it now.");
      await holidays.reload();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function remove(h: Holiday) {
    const ok = await confirm({
      title: "Remove this closed day?",
      message: `${formatDay(h.date)} (${h.staffId?.name ?? "whole business"}) becomes bookable again.`,
      confirmLabel: "Remove",
      danger: true,
    });
    if (!ok) return;
    try {
      await api(`/holidays/${h._id}`, { method: "DELETE" });
      toast.success("Closed day removed.");
    } catch (err) {
      toast.error(errorMessage(err));
    }
    await holidays.reload();
  }

  const list = holidays.data?.holidays;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Holidays & leave" description="Close the whole business for a day, or mark one staff member as away." />
      <Card title="Add a closed day">
        <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1.5fr_auto] lg:items-end">
          {error && <div className="sm:col-span-2 lg:col-span-4"><Alert>{error}</Alert></div>}
          <Field label="Date">
            <Input type="date" required value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
          </Field>
          <Field label="Who">
            <Select value={form.staffId} onChange={(e) => setForm({ ...form, staffId: e.target.value })}>
              <option value="">Whole business</option>
              {staff.data?.staff.map((s) => <option key={s._id} value={s._id}>{s.name}</option>)}
            </Select>
          </Field>
          <Field label="Reason (optional)">
            <Input value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} placeholder="Diwali" />
          </Field>
          <Button type="submit" loading={busy}>Add</Button>
        </form>
      </Card>

      <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
        {holidays.error && <div className="p-4"><Alert>{holidays.error}</Alert></div>}
        {!list ? (
          <div className="space-y-3 p-5">{[0, 1].map((i) => <Skeleton key={i} className="h-10" />)}</div>
        ) : list.length === 0 ? (
          <EmptyState icon={<CalendarOff className="h-5 w-5" />} title="No closed days">
            Add public holidays or staff leave so customers can&apos;t book those days.
          </EmptyState>
        ) : (
          <ul className="divide-y divide-slate-100">
            {list.map((h) => (
              <li key={h._id} className="flex items-center justify-between gap-3 px-5 py-3">
                <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="font-medium text-slate-900">{formatDay(h.date)}</span>
                  {h.staffId ? <Badge tone="info">{h.staffId.name}</Badge> : <Badge tone="warning">Whole business</Badge>}
                  {h.reason && <span className="text-sm text-slate-500">{h.reason}</span>}
                </div>
                <Button size="sm" variant="ghost" className="text-rose-600 hover:bg-rose-50 hover:text-rose-700" onClick={() => void remove(h)} aria-label={`Remove ${formatDay(h.date)}`}>
                  <Trash2 className="h-4 w-4" aria-hidden /> Remove
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>
      {dialog}
    </div>
  );
}
