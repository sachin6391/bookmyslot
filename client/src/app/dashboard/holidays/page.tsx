"use client";

import { useState } from "react";
import { Alert, Button, Card, Field, Input, Select } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import type { Holiday, Staff } from "@/lib/types";
import { useApiData } from "@/lib/useApiData";

export default function HolidaysPage() {
  const holidays = useApiData<{ holidays: Holiday[] }>("/holidays");
  const staff = useApiData<{ staff: Staff[] }>("/staff");
  const [form, setForm] = useState({ date: "", staffId: "", reason: "" });
  const [error, setError] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    try {
      await api("/holidays", {
        method: "POST",
        body: { date: form.date, staffId: form.staffId || null, reason: form.reason || undefined },
      });
      setForm({ date: "", staffId: "", reason: "" });
      await holidays.reload();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  async function remove(id: string) {
    await api(`/holidays/${id}`, { method: "DELETE" });
    await holidays.reload();
  }

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">Holidays & leave</h1>
      <Card title="Add a closed day">
        <form onSubmit={submit} className="grid gap-4 sm:grid-cols-4">
          {error && <div className="sm:col-span-4"><Alert>{error}</Alert></div>}
          <Field label="Date">
            <Input type="date" required value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
          </Field>
          <Field label="Who">
            <Select value={form.staffId} onChange={(e) => setForm({ ...form, staffId: e.target.value })}>
              <option value="">Whole business</option>
              {staff.data?.staff.map((s) => <option key={s._id} value={s._id}>{s.name}</option>)}
            </Select>
          </Field>
          <Field label="Reason">
            <Input value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} placeholder="Diwali" />
          </Field>
          <div className="flex items-end"><Button type="submit">Add</Button></div>
        </form>
      </Card>
      <Card>
        <ul className="divide-y divide-slate-100 text-sm">
          {holidays.data?.holidays.map((h) => (
            <li key={h._id} className="flex items-center justify-between py-2">
              <span>
                <span className="font-medium">{h.date}</span> · {h.staffId?.name ?? "Whole business"}
                {h.reason && <span className="text-slate-500"> — {h.reason}</span>}
              </span>
              <button className="text-rose-600" onClick={() => void remove(h._id)}>Remove</button>
            </li>
          ))}
          {holidays.data?.holidays.length === 0 && <li className="py-6 text-center text-slate-500">No holidays added.</li>}
        </ul>
      </Card>
    </div>
  );
}
