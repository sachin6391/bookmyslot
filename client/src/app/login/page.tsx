"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { AuthCard } from "@/components/AuthCard";
import { Alert, Button, Field, Input, PasswordInput } from "@/components/ui";
import { homeFor, useAuth } from "@/lib/auth";
import { useForm } from "@/lib/useForm";
import { rules } from "@/lib/validation";

export default function LoginPage() {
  const { login } = useAuth();
  const router = useRouter();
  const f = useForm({ email: "", password: "" }, { email: [rules.email()], password: [rules.required("Password")] });

  const onSubmit = f.handleSubmit(async (v) => {
    const user = await login(v.email.trim(), v.password);
    router.push(homeFor(user));
  });

  return (
    <AuthCard
      title="Log in"
      subtitle="Welcome back. Log in to manage your bookings."
      footer={
        <>
          New here?{" "}
          <Link href="/register" className="font-medium text-indigo-600">
            Create an account
          </Link>
        </>
      }
    >
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        {f.formError && <Alert>{f.formError}</Alert>}
        <Field label="Email" error={f.errors.email}>
          <Input type="email" autoComplete="email" {...f.bind("email")} />
        </Field>
        <Field label="Password" error={f.errors.password}>
          <PasswordInput autoComplete="current-password" {...f.bind("password")} />
        </Field>
        <Button size="lg" loading={f.busy}>{f.busy ? "Logging in…" : "Log in"}</Button>
      </form>
    </AuthCard>
  );
}
