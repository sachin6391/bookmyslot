"use client";

import { useState, type ChangeEvent, type FormEvent } from "react";
import { focusFirstError, hasErrors, serverErrors, validate, type Errors, type Rule } from "./validation";

/**
 * Form state + validation in one place:
 * - checks on submit, then live on every change (so errors clear as the user fixes them);
 * - focuses the first invalid field;
 * - maps the server's per-field errors back onto the fields.
 */
export function useForm<K extends string>(initial: Record<K, string>, schema: Partial<Record<K, Rule[]>> | ((v: Record<K, string>) => Partial<Record<K, Rule[]>>)) {
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState<Errors<K>>({});
  const [formError, setFormError] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const fields = Object.keys(initial) as K[];

  const check = (v: Record<K, string>) => validate(v, typeof schema === "function" ? schema(v) : schema);

  function setValue(key: K, value: string) {
    const next = { ...values, [key]: value };
    setValues(next);
    if (submitted) setErrors(check(next));
  }

  const bind = (key: K) => ({
    name: key,
    value: values[key],
    onChange: (e: ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setValue(key, e.target.value),
  });

  /** Wraps the submit handler: runs only when the form is valid; server errors land on their fields. */
  const handleSubmit = (action: (v: Record<K, string>) => Promise<unknown>) => async (e?: FormEvent<HTMLFormElement>) => {
    e?.preventDefault();
    const form = e?.currentTarget ?? null;
    setSubmitted(true);
    setFormError("");
    const found = check(values);
    setErrors(found);
    if (hasErrors(found)) {
      requestAnimationFrame(() => focusFirstError(form));
      return;
    }
    setBusy(true);
    try {
      await action(values);
    } catch (err) {
      const mapped = serverErrors(err, fields);
      setErrors(mapped.fields);
      setFormError(mapped.message);
      requestAnimationFrame(() => focusFirstError(form));
    } finally {
      setBusy(false);
    }
  };

  const reset = (next: Record<K, string> = initial) => {
    setValues(next);
    setErrors({});
    setSubmitted(false);
    setFormError("");
  };

  return { values, setValue, setValues, bind, errors, formError, busy, handleSubmit, reset };
}
