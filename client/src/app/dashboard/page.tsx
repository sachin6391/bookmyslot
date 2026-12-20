"use client";

import { useAuth } from "@/lib/auth";
import { RequireAuth } from "@/components/RequireAuth";
import { SiteHeader } from "@/components/SiteHeader";

export default function DashboardPage() {
  const { user } = useAuth();
  return (
    <RequireAuth roles={["owner", "staff"]}>
      <SiteHeader />
      <main className="mx-auto w-full max-w-6xl p-6">
        <h1 className="text-2xl font-semibold">Welcome, {user?.name}</h1>
        <p className="text-slate-600">Role: {user?.role}</p>
      </main>
    </RequireAuth>
  );
}
