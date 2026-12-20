import { Suspense } from "react";
import { BookingFlow } from "@/components/BookingFlow";

export const metadata = { title: "Book an appointment — BookMySlot" };

// Params are request data: read them inside Suspense so the page shell can prerender.
async function BookingFlowForSlug({ params }: { params: Promise<{ businessSlug: string }> }) {
  const { businessSlug } = await params;
  return <BookingFlow slug={businessSlug} />;
}

export default function PublicBookingPage({ params }: PageProps<"/b/[businessSlug]">) {
  return (
    <Suspense fallback={<div className="flex flex-1 items-center justify-center text-sm text-slate-500">Loading…</div>}>
      <BookingFlowForSlug params={params} />
    </Suspense>
  );
}
