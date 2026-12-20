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

export const STATUS_STYLES: Record<string, string> = {
  confirmed: "bg-emerald-50 text-emerald-700",
  pending_payment: "bg-amber-50 text-amber-700",
  cancelled: "bg-slate-100 text-slate-600",
  failed: "bg-rose-50 text-rose-700",
  expired: "bg-slate-100 text-slate-500",
};

export const statusLabel = (s: string) => s.replace("_", " ");

export const REFUND_LABELS: Record<string, { text: string; style: string }> = {
  pending: { text: "Refund pending", style: "bg-amber-50 text-amber-700" },
  processed: { text: "Refunded", style: "bg-sky-50 text-sky-700" },
  failed: { text: "Refund failed", style: "bg-rose-50 text-rose-700" },
};

/** "Free cancellation up to 24h before, then 50% refund" */
export function cancellationPolicyText(p: { freeCancelHours: number; lateCancelRefundPercent: number }) {
  const late = p.lateCancelRefundPercent === 0 ? "no refund" : `${p.lateCancelRefundPercent}% refund`;
  if (p.freeCancelHours === 0) return "Full refund if you cancel before the appointment.";
  return `Full refund if you cancel at least ${p.freeCancelHours}h before, ${late} after that.`;
}
