"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { AuthCard } from "@/components/AuthCard";
import { Alert, Button, Field, Input, PasswordInput, Select } from "@/components/ui";
import { homeFor, useAuth } from "@/lib/auth";
import { useForm } from "@/lib/useForm";
import { rules } from "@/lib/validation";

/** Live checklist under the password, so people see the rules before submitting. */
function PasswordChecklist({ value }: { value: string }) {
  const items = [
    { ok: value.length >= 8, text: "8+ characters" },
    { ok: /[A-Za-z]/.test(value), text: "a letter" },
    { ok: /[0-9]/.test(value), text: "a number" },
  ];
  return (
    <ul className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
      {items.map((i) => (
        <li key={i.text} className={i.ok ? "text-emerald-600" : "text-slate-500"}>
          {i.ok ? "✓" : "○"} {i.text}
        </li>
      ))}
    </ul>
  );
}

export default function RegisterPage() {
  const { register } = useAuth();
  const router = useRouter();
  const f = useForm(
    { name: "", email: "", password: "", role: "owner" },
    { name: [rules.name()], email: [rules.email()], password: [rules.password()] },
  );

  const onSubmit = f.handleSubmit(async (v) => {
    const user = await register({
      name: v.name.trim(),
      email: v.email.trim(),
      password: v.password,
      role: v.role === "owner" ? "owner" : "customer",
    });
    router.push(homeFor(user));
  });

  return (
    <AuthCard
      title="Create your account"
      subtitle="Free to start. Set up your booking page in a few minutes."
      footer={
        <>
          Already have an account?{" "}
          <Link href="/login" className="font-medium text-indigo-600">
            Log in
          </Link>
        </>
      }
    >
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        {f.formError && <Alert>{f.formError}</Alert>}
        <Field label="I am a">
          <Select {...f.bind("role")}>
            <option value="owner">Business owner</option>
            <option value="customer">Customer</option>
          </Select>
        </Field>
        <Field label="Name" error={f.errors.name}>
          <Input autoComplete="name" maxLength={80} {...f.bind("name")} />
        </Field>
        <Field label="Email" error={f.errors.email}>
          <Input type="email" autoComplete="email" maxLength={254} {...f.bind("email")} />
        </Field>
        <Field label="Password" error={f.errors.password} hint={<PasswordChecklist value={f.values.password} />}>
          <PasswordInput autoComplete="new-password" maxLength={128} {...f.bind("password")} />
        </Field>
        <Button size="lg" loading={f.busy}>{f.busy ? "Creating…" : "Create account"}</Button>
      </form>
    </AuthCard>
  );
}
