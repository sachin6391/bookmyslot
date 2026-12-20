"use client";

import { useAuth } from "@/lib/auth";

export default function DashboardPage() {
  const { user } = useAuth();
  return <h1 className="text-2xl font-semibold">Welcome, {user?.name}</h1>;
}
