// Client-side checks that mirror server/src/validators (the server stays the source of truth).
import { ApiClientError, errorMessage } from "./api";

export type Rule = (value: string) => string | undefined;
export type Errors<K extends string> = Partial<Record<K, string>>;

const PHONE_RE = /^\+?[0-9][0-9 -]{5,18}[0-9]$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const rules = {
  required: (label: string): Rule => (v) => (v.trim() ? undefined : `${label} is required`),
  name: (label = "Name"): Rule => (v) => {
    const t = v.trim();
    if (!t) return `${label} is required`;
    if (t.length < 2) return `${label} must be at least 2 characters`;
    if (t.length > 80) return `${label} must be at most 80 characters`;
    if (!/\p{L}/u.test(t)) return `${label} must contain letters`;
  },
  text: (label: string, min: number, max: number): Rule => (v) => {
    const t = v.trim();
    if (!t) return `${label} is required`;
    if (t.length < min) return `${label} must be at least ${min} characters`;
    if (t.length > max) return `${label} must be at most ${max} characters`;
  },
  maxLength: (label: string, max: number): Rule => (v) => (v.trim().length > max ? `${label} must be at most ${max} characters` : undefined),
  email: (): Rule => (v) => {
    const t = v.trim();
    if (!t) return "Email is required";
    if (t.length > 254 || !EMAIL_RE.test(t)) return "Enter a valid email address";
  },
  optionalEmail: (): Rule => (v) => (v.trim() && !EMAIL_RE.test(v.trim()) ? "Enter a valid email address" : undefined),
  optionalPhone: (): Rule => (v) => {
    const t = v.trim();
    if (!t) return;
    const digits = t.replace(/\D/g, "").length;
    if (!PHONE_RE.test(t) || digits < 7 || digits > 15) return "Enter a valid phone number, e.g. +91 98765 43210";
  },
  password: (): Rule => (v) => {
    if (!v) return "Password is required";
    if (v.length < 8) return "Password must be at least 8 characters";
    if (v.length > 128) return "Password must be at most 128 characters";
    if (!/[A-Za-z]/.test(v) || !/[0-9]/.test(v)) return "Password must contain a letter and a number";
  },
  optionalPassword: (): Rule => (v) => (v ? rules.password()(v) : undefined),
  slug: (optional = false): Rule => (v) => {
    const t = v.trim();
    if (!t) return optional ? undefined : "Booking link is required";
    if (t.length < 3) return "Booking link must be at least 3 characters";
    if (t.length > 50) return "Booking link must be at most 50 characters";
    if (!SLUG_RE.test(t)) return "Use lowercase letters, numbers and single dashes";
  },
  int: (label: string, min: number, max: number): Rule => (v) => {
    if (v.trim() === "") return `${label} is required`;
    const n = Number(v);
    if (!Number.isInteger(n)) return `${label} must be a whole number`;
    if (n < min) return `${label} must be at least ${min}`;
    if (n > max) return `${label} must be at most ${max}`;
  },
  /** Rupees: 0 = free, otherwise ₹1 to ₹1,00,000 with at most 2 decimals (Razorpay's minimum is ₹1). */
  price: (): Rule => (v) => {
    if (v.trim() === "") return "Price is required";
    const n = Number(v);
    if (!Number.isFinite(n) || n < 0) return "Enter a price of 0 or more";
    if (!/^\d+(\.\d{1,2})?$/.test(v.trim())) return "Use at most 2 decimal places";
    if (n > 0 && n < 1) return "A paid service must cost at least ₹1 (use 0 for free)";
    if (n > 100000) return "Price must be at most ₹1,00,000";
  },
  /** YYYY-MM-DD on or after `today` (both in the business's calendar). */
  dateFrom: (today: string): Rule => (v) => {
    if (!v) return "Date is required";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(new Date(`${v}T00:00:00Z`).getTime())) return "Enter a valid date";
    if (v < today) return "Pick today or a later date";
  },
};

/** Runs each field's rules in order; returns the first message per field. */
export function validate<K extends string>(values: Record<K, string>, schema: Partial<Record<K, Rule[]>>): Errors<K> {
  const errors: Errors<K> = {};
  for (const key of Object.keys(schema) as K[]) {
    for (const rule of schema[key] ?? []) {
      const msg = rule(values[key] ?? "");
      if (msg) {
        errors[key] = msg;
        break;
      }
    }
  }
  return errors;
}

export const hasErrors = (e: Record<string, string | undefined>) => Object.values(e).some(Boolean);

/**
 * Splits an API error into per-field messages (from Zod's fieldErrors) and a general message.
 * Fields the form doesn't show fall back to the general message.
 */
export function serverErrors<K extends string>(err: unknown, fields: readonly K[]): { fields: Errors<K>; message: string } {
  const out: Errors<K> = {};
  if (err instanceof ApiClientError && err.details) {
    const unknown: string[] = [];
    for (const [key, msgs] of Object.entries(err.details)) {
      if (!msgs?.length) continue;
      if ((fields as readonly string[]).includes(key)) out[key as K] = msgs[0];
      else unknown.push(`${key}: ${msgs[0]}`);
    }
    return { fields: out, message: unknown.length ? unknown.join(". ") : hasErrors(out) ? "Please fix the highlighted fields." : err.message };
  }
  return { fields: out, message: errorMessage(err) };
}

/** First invalid field gets focus, so keyboard and screen-reader users land on the problem. */
export function focusFirstError(form: HTMLFormElement | null) {
  form?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
}
