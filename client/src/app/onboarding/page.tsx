"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { RequireAuth } from "@/components/RequireAuth";
import { SiteHeader } from "@/components/SiteHeader";
import { Alert, Button, Card, Field, Input, Select } from "@/components/ui";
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
      <main className="mx-auto w-full max-w-lg p-6">
        <Card title="Set up your business">
          <form onSubmit={onSubmit} className="flex flex-col gap-4">
            {error && <Alert>{error}</Alert>}
            <Field label="Business name">
              <Input name="name" required minLength={2} placeholder="Glow Salon" />
            </Field>
            <Field label="Booking link (optional) — /b/your-link">
              <Input name="slug" placeholder="glow-salon" pattern="[a-z0-9]+(-[a-z0-9]+)*" />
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
              <Input name="timezone" defaultValue="Asia/Kolkata" required />
            </Field>
            <Button disabled={busy}>{busy ? "Creating…" : "Create business"}</Button>
          </form>
        </Card>
      </main>
    </RequireAuth>
  );
}
