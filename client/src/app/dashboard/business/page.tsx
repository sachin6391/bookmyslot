"use client";

import { useState } from "react";
import { WorkingHoursEditor } from "@/components/WorkingHoursEditor";
import { Alert, Button, Card, Field, Input, Select } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import type { Business } from "@/lib/types";
import { useApiData } from "@/lib/useApiData";

export default function BusinessSettingsPage() {
  const { data, error } = useApiData<{ business: Business }>("/business/me");
  if (error) return <Alert>{error}</Alert>;
  if (!data) return <p className="text-sm text-slate-500">Loading…</p>;
  return <BusinessForm initial={data.business} />;
}

function BusinessForm({ initial }: { initial: Business }) {
  const [form, setForm] = useState<Business>(initial);
  const [msg, setMsg] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const set = <K extends keyof Business>(key: K, value: Business[K]) => setForm({ ...form, [key]: value });

  async function save() {
    setBusy(true);
    setMsg(null);
    try {
      const { business } = await api<{ business: Business }>("/business/me", {
        method: "PATCH",
        body: {
          name: form.name,
          slug: form.slug,
          category: form.category,
          description: form.description ?? "",
          phone: form.phone ?? "",
          address: form.address ?? "",
          timezone: form.timezone,
          slotIntervalMin: form.slotIntervalMin,
          minNoticeMin: form.minNoticeMin,
          bookingWindowDays: form.bookingWindowDays,
          freeCancelHours: form.freeCancelHours,
          lateCancelRefundPercent: form.lateCancelRefundPercent,
          workingHours: form.workingHours,
        },
      });
      setForm(business);
      setMsg({ tone: "success", text: "Saved" });
    } catch (err) {
      setMsg({ tone: "error", text: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Business settings</h1>
        <a href={`/b/${form.slug}`} target="_blank" className="text-sm font-medium text-indigo-600">
          Open booking page ↗
        </a>
      </div>
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      <Card title="Profile">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Name">
            <Input value={form.name} onChange={(e) => set("name", e.target.value)} />
          </Field>
          <Field label="Booking link (/b/…)">
            <Input value={form.slug} onChange={(e) => set("slug", e.target.value.toLowerCase())} />
          </Field>
          <Field label="Category">
            <Select value={form.category} onChange={(e) => set("category", e.target.value as Business["category"])}>
              <option value="salon">Salon</option>
              <option value="gym">Gym</option>
              <option value="consultant">Consultant</option>
              <option value="other">Other</option>
            </Select>
          </Field>
          <Field label="Phone">
            <Input value={form.phone ?? ""} onChange={(e) => set("phone", e.target.value)} />
          </Field>
          <Field label="Address">
            <Input value={form.address ?? ""} onChange={(e) => set("address", e.target.value)} />
          </Field>
          <Field label="Timezone">
            <Input value={form.timezone} onChange={(e) => set("timezone", e.target.value)} />
          </Field>
          <div className="sm:col-span-2">
            <Field label="Description">
              <Input value={form.description ?? ""} onChange={(e) => set("description", e.target.value)} />
            </Field>
          </div>
        </div>
      </Card>
      <Card title="Booking rules">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Slot interval (min)">
            <Input type="number" min={5} value={form.slotIntervalMin} onChange={(e) => set("slotIntervalMin", Number(e.target.value))} />
          </Field>
          <Field label="Minimum notice (min)">
            <Input type="number" min={0} value={form.minNoticeMin} onChange={(e) => set("minNoticeMin", Number(e.target.value))} />
          </Field>
          <Field label="Booking window (days)">
            <Input type="number" min={1} value={form.bookingWindowDays} onChange={(e) => set("bookingWindowDays", Number(e.target.value))} />
          </Field>
        </div>
      </Card>
      <Card title="Cancellation policy">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Full refund until (hours before)">
            <Input type="number" min={0} max={168} value={form.freeCancelHours} onChange={(e) => set("freeCancelHours", Number(e.target.value))} />
          </Field>
          <Field label="Refund after that (%)">
            <Input type="number" min={0} max={100} value={form.lateCancelRefundPercent} onChange={(e) => set("lateCancelRefundPercent", Number(e.target.value))} />
          </Field>
        </div>
        <p className="mt-3 text-xs text-slate-500">
          Applies when a customer cancels a paid booking. If you cancel, the customer always gets a full refund.
        </p>
      </Card>
      <Card title="Working hours">
        <WorkingHoursEditor value={form.workingHours} onChange={(v) => set("workingHours", v)} />
      </Card>
      <div>
        <Button onClick={save} disabled={busy}>
          {busy ? "Saving…" : "Save changes"}
        </Button>
      </div>
    </div>
  );
}
