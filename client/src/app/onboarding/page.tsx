"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { RequireAuth } from "@/components/RequireAuth";
import { SiteHeader } from "@/components/SiteHeader";
import { Store } from "lucide-react";
import { Alert, Button, Field, Input, Select } from "@/components/ui";
import { timeZoneOptions } from "@/lib/format";
import { api, errorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { Business } from "@/lib/types";

export default function OnboardingPage() {
  const { user, applySession } = useAuth();
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const slug = String(form.get("slug") || "").trim();
    setBusy(true);
    setError("");
    try {
      const res = await api<{ business: Business; accessToken: string }>("/business", {
        method: "POST",
        body: {
          name: String(form.get("name")),
          category: String(form.get("category")),
          timezone: String(form.get("timezone")),
          ...(slug && { slug }),
        },
      });
      applySession({ accessToken: res.accessToken, user: { ...user!, businessId: res.business._id } });
      router.push("/dashboard/services");
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <RequireAuth roles={["owner"]}>
      <SiteHeader />
      <main className="mx-auto w-full max-w-lg px-4 py-12">
        <div className="mb-8 text-center">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-100 text-indigo-600">
            <Store className="h-6 w-6" aria-hidden />
          </span>
          <h1 className="mt-4 text-2xl font-semibold tracking-tight text-slate-900">Set up your business</h1>
          <p className="mt-1 text-sm text-slate-500">Next you&apos;ll add services and staff. You can change all of this later.</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <form onSubmit={onSubmit} className="flex flex-col gap-4">
            {error && <Alert>{error}</Alert>}
            <Field label="Business name">
              <Input name="name" required minLength={2} placeholder="Glow Salon" />
            </Field>
            <Field label="Booking link (optional)" hint="Leave empty to generate one from the name.">
              <div className="flex rounded-lg shadow-sm">
                <span className="inline-flex items-center rounded-l-lg border border-r-0 border-slate-300 bg-slate-50 px-3 text-sm text-slate-500">/b/</span>
                <Input name="slug" className="rounded-l-none shadow-none" placeholder="glow-salon" pattern="[a-z0-9]+(-[a-z0-9]+)*" />
              </div>
            </Field>
            <Field label="Category">
              <Select name="category" defaultValue="salon">
                <option value="salon">Salon</option>
                <option value="gym">Gym</option>
                <option value="consultant">Consultant</option>
                <option value="other">Other</option>
              </Select>
            </Field>
            <Field label="Timezone">
              <Select name="timezone" defaultValue="Asia/Kolkata" required>
                {timeZoneOptions("Asia/Kolkata").map((tz) => <option key={tz} value={tz}>{tz.replaceAll("_", " ")}</option>)}
              </Select>
            </Field>
            <Button size="lg" loading={busy}>{busy ? "Creating…" : "Create business"}</Button>
          </form>
        </div>
      </main>
    </RequireAuth>
  );
}
