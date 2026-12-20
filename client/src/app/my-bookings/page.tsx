"use client";

import { useAuth } from "@/lib/auth";
import { RequireAuth } from "@/components/RequireAuth";
import { SiteHeader } from "@/components/SiteHeader";

export default function MyBookingsPage() {
  const { user } = useAuth();
  return (
    <RequireAuth roles={["customer"]}>
      <SiteHeader />
      <main className="mx-auto w-full max-w-4xl p-6">
        <h1 className="text-2xl font-semibold">Hi {user?.name}</h1>
      </main>
    </RequireAuth>
  );
}
