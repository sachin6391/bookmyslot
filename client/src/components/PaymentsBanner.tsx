"use client";

import { CreditCard } from "lucide-react";
import { useBusiness } from "@/lib/business";

/** Tells the owner why paid services can't be booked, instead of customers finding out at checkout. */
export function PaymentsBanner() {
  const { payments } = useBusiness();
  if (!payments || payments.enabled) return null;
  return (
    <div role="status" className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
      <CreditCard className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      <div>
        <p className="font-medium">Online payments are off, so customers can only book free services.</p>
        <p className="mt-0.5 text-amber-800">{payments.reason}, then restart the API server.</p>
      </div>
    </div>
  );
}
