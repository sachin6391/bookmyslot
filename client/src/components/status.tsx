import { Badge, formatINR } from "./ui";
import { REFUND_LABELS, STATUS_META } from "@/lib/format";
import type { Booking } from "@/lib/types";

export function StatusBadge({ status }: { status: string }) {
  const meta = STATUS_META[status] ?? { label: status, tone: "neutral" as const };
  return <Badge tone={meta.tone} dot>{meta.label}</Badge>;
}

export function RefundBadge({ refund }: { refund: NonNullable<Booking["refund"]> }) {
  const meta = REFUND_LABELS[refund.status];
  return <Badge tone={meta.tone}>{meta.text} {formatINR(refund.amountInPaise)}</Badge>;
}
