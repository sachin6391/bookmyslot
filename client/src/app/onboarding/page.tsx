"use client";

import { Store } from "lucide-react";
import { useRouter } from "next/navigation";
import { RequireAuth } from "@/components/RequireAuth";
import { SiteHeader } from "@/components/SiteHeader";
import { Alert, Button, Field, Input, Select } from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { timeZoneOptions } from "@/lib/format";
import type { Business } from "@/lib/types";
import { useForm } from "@/lib/useForm";
import { rules } from "@/lib/validation";

export default function OnboardingPage() {
  const { user, applySession } = useAuth();
  const router = useRouter();
  const f = useForm(
    { name: "", slug: "", category: "salon", timezone: "Asia/Kolkata" },
    { name: [rules.text("Business name", 2, 100)], slug: [rules.slug(true)], timezone: [rules.required("Timezone")] },
  );

  const onSubmit = f.handleSubmit(async (v) => {
    const slug = v.slug.trim();
    const res = await api<{ business: Business; accessToken: string }>("/business", {
      method: "POST",
      body: { name: v.name.trim(), category: v.category, timezone: v.timezone, ...(slug && { slug }) },
    });
    applySession({ accessToken: res.accessToken, user: { ...user!, businessId: res.business._id } });
    router.push("/dashboard/services");
  });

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
          <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
            {f.formError && <Alert>{f.formError}</Alert>}
            <Field label="Business name" error={f.errors.name}>
              <Input maxLength={100} placeholder="Glow Salon" {...f.bind("name")} />
            </Field>
            <Field label="Booking link (optional)" error={f.errors.slug} hint="Leave empty to generate one from the name. Lowercase letters, numbers and dashes.">
              <div className="flex rounded-lg shadow-sm">
                <span className="inline-flex items-center rounded-l-lg border border-r-0 border-slate-300 bg-slate-50 px-3 text-sm text-slate-500">/b/</span>
                <Input
                  className="rounded-l-none shadow-none"
                  placeholder="glow-salon"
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
            <Field label="Timezone" error={f.errors.timezone}>
              <Select {...f.bind("timezone")}>
                {timeZoneOptions("Asia/Kolkata").map((tz) => <option key={tz} value={tz}>{tz.replaceAll("_", " ")}</option>)}
              </Select>
            </Field>
            <Button size="lg" loading={f.busy}>{f.busy ? "Creating…" : "Create business"}</Button>
          </form>
        </div>
      </main>
    </RequireAuth>
  );
}
