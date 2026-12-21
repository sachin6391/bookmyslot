"use client";

import { ExternalLink } from "lucide-react";
import { useState } from "react";
import { useToast } from "@/components/toast";
import { WorkingHoursEditor } from "@/components/WorkingHoursEditor";
import { Alert, Button, Card, Field, Input, PageHeader, Select, Skeleton, Textarea, buttonClass } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { useBusiness } from "@/lib/business";
import { cancellationPolicyText, timeZoneOptions } from "@/lib/format";
import type { Business } from "@/lib/types";

export default function BusinessSettingsPage() {
  const { business } = useBusiness();
  if (!business) {
    return (
      <div className="flex flex-col gap-6">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-72 rounded-2xl" />
      </div>
    );
  }
  // Keyed so the form resets if the business is reloaded from elsewhere.
  return <BusinessForm key={business._id} initial={business} />;
}

const PAYLOAD_KEYS = [
  "name", "slug", "category", "description", "phone", "address", "timezone", "slotIntervalMin",
  "minNoticeMin", "bookingWindowDays", "freeCancelHours", "lateCancelRefundPercent", "workingHours",
] as const;

const payload = (b: Business) =>
  Object.fromEntries(PAYLOAD_KEYS.map((k) => [k, b[k] ?? (k === "description" || k === "phone" || k === "address" ? "" : b[k])]));

function BusinessForm({ initial }: { initial: Business }) {
  const { reload } = useBusiness();
  const toast = useToast();
  const [saved, setSaved] = useState<Business>(initial);
  const [form, setForm] = useState<Business>(initial);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const set = <K extends keyof Business>(key: K, value: Business[K]) => setForm({ ...form, [key]: value });
  const dirty = JSON.stringify(payload(form)) !== JSON.stringify(payload(saved));
  const badHours = form.workingHours.some((d) => d.isOpen && d.end <= d.start);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const { business } = await api<{ business: Business }>("/business/me", { method: "PATCH", body: payload(form) });
      setForm(business);
      setSaved(business);
      toast.success("Business settings saved.");
      void reload();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="flex flex-col gap-6">
      <PageHeader
        title="Business settings"
        description="Your profile, booking rules, cancellation policy and opening hours."
        actions={
          <a href={`/b/${saved.slug}`} target="_blank" rel="noreferrer" className={buttonClass("secondary")}>
            <ExternalLink className="h-4 w-4" aria-hidden /> Open booking page
          </a>
        }
      />
      {error && <Alert>{error}</Alert>}

      <Card title="Profile" description="Shown at the top of your booking page.">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Name"><Input required minLength={2} value={form.name} onChange={(e) => set("name", e.target.value)} /></Field>
          <Field label="Booking link" hint="Lowercase letters, numbers and dashes.">
            <div className="flex rounded-lg shadow-sm">
              <span className="inline-flex items-center rounded-l-lg border border-r-0 border-slate-300 bg-slate-50 px-3 text-sm text-slate-500">/b/</span>
              <Input className="rounded-l-none shadow-none" required pattern="[a-z0-9]+(-[a-z0-9]+)*" value={form.slug} onChange={(e) => set("slug", e.target.value.toLowerCase())} />
            </div>
          </Field>
          <Field label="Category">
            <Select value={form.category} onChange={(e) => set("category", e.target.value as Business["category"])}>
              <option value="salon">Salon</option>
              <option value="gym">Gym</option>
              <option value="consultant">Consultant</option>
              <option value="other">Other</option>
            </Select>
          </Field>
          <Field label="Timezone" hint="Customers see times in this timezone.">
            <Select value={form.timezone} onChange={(e) => set("timezone", e.target.value)}>
              {timeZoneOptions(form.timezone).map((tz) => <option key={tz} value={tz}>{tz.replaceAll("_", " ")}</option>)}
            </Select>
          </Field>
          <Field label="Phone"><Input type="tel" value={form.phone ?? ""} onChange={(e) => set("phone", e.target.value)} /></Field>
          <Field label="Address"><Input value={form.address ?? ""} onChange={(e) => set("address", e.target.value)} /></Field>
          <div className="sm:col-span-2">
            <Field label="Description"><Textarea rows={3} value={form.description ?? ""} onChange={(e) => set("description", e.target.value)} /></Field>
          </div>
        </div>
      </Card>

      <Card title="Booking rules" description="How far ahead and how close to the time customers can book.">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Slot interval (min)" hint="A new start time every N minutes.">
            <Input type="number" min={5} step={5} value={form.slotIntervalMin} onChange={(e) => set("slotIntervalMin", Number(e.target.value))} />
          </Field>
          <Field label="Minimum notice (min)" hint="No bookings closer than this.">
            <Input type="number" min={0} value={form.minNoticeMin} onChange={(e) => set("minNoticeMin", Number(e.target.value))} />
          </Field>
          <Field label="Booking window (days)" hint="How far ahead customers can book.">
            <Input type="number" min={1} value={form.bookingWindowDays} onChange={(e) => set("bookingWindowDays", Number(e.target.value))} />
          </Field>
        </div>
      </Card>

      <Card title="Cancellation policy" description="Applies when a customer cancels a paid booking. If you cancel, they always get a full refund.">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Full refund until (hours before)">
            <Input type="number" min={0} max={168} value={form.freeCancelHours} onChange={(e) => set("freeCancelHours", Number(e.target.value))} />
          </Field>
          <Field label="Refund after that (%)">
            <Input type="number" min={0} max={100} value={form.lateCancelRefundPercent} onChange={(e) => set("lateCancelRefundPercent", Number(e.target.value))} />
          </Field>
        </div>
        <div className="mt-4 rounded-lg bg-slate-50 px-4 py-3 text-sm text-slate-600">
          <span className="font-medium text-slate-900">Customers see: </span>
          {cancellationPolicyText(form)}
        </div>
      </Card>

      <Card title="Working hours" description="Staff without custom hours follow these.">
        <WorkingHoursEditor value={form.workingHours} onChange={(v) => set("workingHours", v)} />
      </Card>

      <div className="sticky bottom-4 z-30 rounded-2xl border border-slate-200 bg-white/90 shadow-lg backdrop-blur">
        <div className="flex flex-wrap items-center justify-end gap-3 px-4 py-3">
          <span className="mr-auto text-sm text-slate-500" aria-live="polite">
            {badHours ? "Fix the working hours to save." : dirty ? "You have unsaved changes." : "All changes saved."}
          </span>
          <Button type="button" variant="ghost" disabled={!dirty || busy} onClick={() => setForm(saved)}>Discard</Button>
          <Button type="submit" loading={busy} disabled={!dirty || badHours}>Save changes</Button>
        </div>
      </div>
    </form>
  );
}
