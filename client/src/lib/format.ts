export function formatDateTime(iso: string, timeZone?: string) {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone,
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(iso));
}

export function formatTime(iso: string, timeZone?: string) {
  return new Intl.DateTimeFormat("en-IN", { timeZone, hour: "numeric", minute: "2-digit" }).format(new Date(iso));
}

export const hourLabel = (h: number) => `${h % 12 || 12}${h < 12 ? "am" : "pm"}`;

export const STATUS_META: Record<string, { label: string; tone: "success" | "warning" | "neutral" | "danger" }> = {
  confirmed: { label: "Confirmed", tone: "success" },
  pending_payment: { label: "Awaiting payment", tone: "warning" },
  cancelled: { label: "Cancelled", tone: "neutral" },
  failed: { label: "Payment failed", tone: "danger" },
  expired: { label: "Expired", tone: "neutral" },
};

export const REFUND_LABELS: Record<string, { text: string; tone: "warning" | "info" | "danger" }> = {
  pending: { text: "Refund pending", tone: "warning" },
  processed: { text: "Refunded", tone: "info" },
  failed: { text: "Refund failed", tone: "danger" },
};

export function formatDate(iso: string, timeZone?: string) {
  return new Intl.DateTimeFormat("en-IN", { timeZone, weekday: "long", day: "numeric", month: "long" }).format(new Date(iso));
}

export function formatDuration(min: number) {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  return min % 60 ? `${h} h ${min % 60} min` : `${h} h`;
}

export const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");

/** "Add to Google Calendar" link for a confirmed appointment. */
export function googleCalendarUrl(e: { title: string; startAt: string; durationMin: number; location?: string; details?: string }) {
  const fmt = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const start = new Date(e.startAt);
  const end = new Date(start.getTime() + e.durationMin * 60_000);
  const params = new URLSearchParams({ action: "TEMPLATE", text: e.title, dates: `${fmt(start)}/${fmt(end)}` });
  if (e.location) params.set("location", e.location);
  if (e.details) params.set("details", e.details);
  return `https://calendar.google.com/calendar/render?${params}`;
}

/** "Free cancellation up to 24h before, then 50% refund" */
export function cancellationPolicyText(p: { freeCancelHours: number; lateCancelRefundPercent: number }) {
  const late = p.lateCancelRefundPercent === 0 ? "no refund" : `${p.lateCancelRefundPercent}% refund`;
  if (p.freeCancelHours === 0) return "Full refund if you cancel before the appointment.";
  return `Full refund if you cancel at least ${p.freeCancelHours}h before, ${late} after that.`;
}

/** IANA timezones the browser knows, with the current one kept even if missing. */
export function timeZoneOptions(current?: string) {
  const all = typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : ["Asia/Kolkata", "UTC"];
  return current && !all.includes(current) ? [current, ...all] : all;
}
