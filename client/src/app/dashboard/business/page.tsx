"use client";

import { ExternalLink } from "lucide-react";
import { useState } from "react";
import { PaymentsBanner } from "@/components/PaymentsBanner";
import { useToast } from "@/components/toast";
import { WorkingHoursEditor } from "@/components/WorkingHoursEditor";
import { Alert, Button, Card, Field, Input, PageHeader, Select, Skeleton, Textarea, buttonClass } from "@/components/ui";
import { api } from "@/lib/api";
import { useForm } from "@/lib/useForm";
import { rules } from "@/lib/validation";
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

const TEXT_KEYS = ["name", "slug", "category", "timezone", "phone", "address", "description"] as const;
const NUMBER_KEYS = ["slotIntervalMin", "minNoticeMin", "bookingWindowDays", "freeCancelHours", "lateCancelRefundPercent"] as const;
type Key = (typeof TEXT_KEYS)[number] | (typeof NUMBER_KEYS)[number];

// Every value as the string the input holds, so an emptied number field is "required", not 0.
const toValues = (b: Business) =>
  Object.fromEntries([...TEXT_KEYS, ...NUMBER_KEYS].map((k) => [k, String(b[k] ?? "")])) as Record<Key, string>;

const SCHEMA = {
  name: [rules.text("Name", 2, 100)],
  slug: [rules.slug()],
  timezone: [rules.required("Timezone")],
  phone: [rules.optionalPhone()],
  address: [rules.maxLength("Address", 300)],
  description: [rules.maxLength("Description", 1000)],
  slotIntervalMin: [rules.int("Slot interval", 5, 120)],
  minNoticeMin: [rules.int("Minimum notice", 0, 7 * 24 * 60)],
  bookingWindowDays: [rules.int("Booking window", 1, 365)],
  freeCancelHours: [rules.int("Free-cancellation hours", 0, 168)],
  lateCancelRefundPercent: [rules.int("Refund percent", 0, 100)],
};

function BusinessForm({ initial }: { initial: Business }) {
  const { reload } = useBusiness();
  const toast = useToast();
  const [saved, setSaved] = useState<Business>(initial);
  const f = useForm(toValues(initial), SCHEMA);
  const [hours, setHours] = useState(initial.workingHours);

  const dirty = JSON.stringify(f.values) !== JSON.stringify(toValues(saved)) || JSON.stringify(hours) !== JSON.stringify(saved.workingHours);
  const badHours = hours.some((d) => d.isOpen && d.end <= d.start);
  const errorCount = Object.values(f.errors).filter(Boolean).length;

  const save = f.handleSubmit(async (v) => {
    if (badHours) throw new Error("Fix the working hours: closing time must be after opening time.");
    const body = {
      ...Object.fromEntries(TEXT_KEYS.map((k) => [k, v[k].trim()])),
      ...Object.fromEntries(NUMBER_KEYS.map((k) => [k, Number(v[k])])),
      workingHours: hours.map(({ day, isOpen, start, end }) => ({ day, isOpen, start, end })),
    };
    const { business } = await api<{ business: Business }>("/business/me", { method: "PATCH", body });
    setSaved(business);
    f.reset(toValues(business));
    setHours(business.workingHours);
    toast.success("Business settings saved.");
    void reload();
  });

  const policy = {
    freeCancelHours: Number(f.values.freeCancelHours) || 0,
    lateCancelRefundPercent: Number(f.values.lateCancelRefundPercent) || 0,
  };

  return (
    <form onSubmit={save} noValidate className="flex flex-col gap-6">
      <PageHeader
        title="Business settings"
        description="Your profile, booking rules, cancellation policy and opening hours."
        actions={
          <a href={`/b/${saved.slug}`} target="_blank" rel="noreferrer" className={buttonClass("secondary")}>
            <ExternalLink className="h-4 w-4" aria-hidden /> Open booking page
          </a>
        }
      />
      <PaymentsBanner />
      {f.formError && <Alert>{f.formError}</Alert>}

      <Card title="Profile" description="Shown at the top of your booking page.">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Name" error={f.errors.name}><Input maxLength={100} {...f.bind("name")} /></Field>
          <Field label="Booking link" error={f.errors.slug} hint="Lowercase letters, numbers and dashes. Changing it breaks links you've already shared.">
            <div className="flex rounded-lg shadow-sm">
              <span className="inline-flex items-center rounded-l-lg border border-r-0 border-slate-300 bg-slate-50 px-3 text-sm text-slate-500">/b/</span>
              <Input
                className="rounded-l-none shadow-none"
                maxLength={50}
                {...f.bind("slug")}
                onChange={(e) => f.setValue("slug", e.target.value.toLowerCase().replace(/\s+/g, "-"))}
              />
            </div>
          </Field>
          <Field label="Category">
            <Select {...f.bind("category")}>
              <option value="salon">Salon</option>
              <option value="gym">Gym</option>
              <option value="consultant">Consultant</option>
              <option value="other">Other</option>
            </Select>
          </Field>
          <Field label="Timezone" error={f.errors.timezone} hint="Customers see times in this timezone.">
            <Select {...f.bind("timezone")}>
              {timeZoneOptions(f.values.timezone).map((tz) => <option key={tz} value={tz}>{tz.replaceAll("_", " ")}</option>)}
            </Select>
          </Field>
          <Field label="Phone" error={f.errors.phone}>
            <Input type="tel" inputMode="tel" maxLength={20} placeholder="+91 98765 43210" {...f.bind("phone")} />
          </Field>
          <Field label="Address" error={f.errors.address}><Input maxLength={300} {...f.bind("address")} /></Field>
          <div className="sm:col-span-2">
            <Field label="Description" error={f.errors.description} hint={`${f.values.description.length}/1000`}>
              <Textarea rows={3} maxLength={1000} {...f.bind("description")} />
            </Field>
          </div>
        </div>
      </Card>

      <Card title="Booking rules" description="How far ahead and how close to the time customers can book.">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Slot interval (min)" error={f.errors.slotIntervalMin} hint="A new start time every N minutes (5–120).">
            <Input type="number" min={5} max={120} step={5} inputMode="numeric" {...f.bind("slotIntervalMin")} />
          </Field>
          <Field label="Minimum notice (min)" error={f.errors.minNoticeMin} hint="No bookings closer than this.">
            <Input type="number" min={0} max={10080} inputMode="numeric" {...f.bind("minNoticeMin")} />
          </Field>
          <Field label="Booking window (days)" error={f.errors.bookingWindowDays} hint="How far ahead customers can book (1–365).">
            <Input type="number" min={1} max={365} inputMode="numeric" {...f.bind("bookingWindowDays")} />
          </Field>
        </div>
      </Card>

      <Card title="Cancellation policy" description="Applies when a customer cancels a paid booking. If you cancel, they always get a full refund.">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Full refund until (hours before)" error={f.errors.freeCancelHours} hint="0–168 hours.">
            <Input type="number" min={0} max={168} inputMode="numeric" {...f.bind("freeCancelHours")} />
          </Field>
          <Field label="Refund after that (%)" error={f.errors.lateCancelRefundPercent} hint="0–100%.">
            <Input type="number" min={0} max={100} inputMode="numeric" {...f.bind("lateCancelRefundPercent")} />
          </Field>
        </div>
        <div className="mt-4 rounded-lg bg-slate-50 px-4 py-3 text-sm text-slate-600">
          <span className="font-medium text-slate-900">Customers see: </span>
          {cancellationPolicyText(policy)}
        </div>
      </Card>

      <Card title="Working hours" description="Staff without custom hours follow these.">
        <WorkingHoursEditor value={hours} onChange={setHours} />
      </Card>

      <div className="sticky bottom-4 z-30 rounded-2xl border border-slate-200 bg-white/90 shadow-lg backdrop-blur">
        <div className="flex flex-wrap items-center justify-end gap-3 px-4 py-3">
          <span className={errorCount || badHours ? "mr-auto text-sm text-rose-600" : "mr-auto text-sm text-slate-500"} aria-live="polite">
            {errorCount ? `${errorCount} field${errorCount > 1 ? "s need" : " needs"} fixing.` : badHours ? "Fix the working hours to save." : dirty ? "You have unsaved changes." : "All changes saved."}
          </span>
          <Button type="button" variant="ghost" disabled={!dirty || f.busy} onClick={() => { f.reset(toValues(saved)); setHours(saved.workingHours); }}>Discard</Button>
          <Button type="submit" loading={f.busy} disabled={!dirty || badHours}>Save changes</Button>
        </div>
      </div>
    </form>
  );
}
