"use client";

import { Check, Mail, Phone, Plus, Users } from "lucide-react";
import { useState } from "react";
import { useConfirm } from "@/components/confirm";
import { useToast } from "@/components/toast";
import { WorkingHoursEditor, defaultHours } from "@/components/WorkingHoursEditor";
import { Alert, Badge, Button, EmptyState, Field, Input, Modal, PageHeader, PasswordInput, Skeleton, cx } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { initials } from "@/lib/format";
import type { Service, Staff, WorkingDay } from "@/lib/types";
import { useApiData } from "@/lib/useApiData";

const empty = { name: "", email: "", phone: "", password: "", serviceIds: [] as string[] };

function StaffForm({ editing, services, onClose, onSaved }: { editing: Staff | null; services: Service[]; onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState(
    editing ? { name: editing.name, email: editing.email ?? "", phone: editing.phone ?? "", password: "", serviceIds: editing.serviceIds } : empty,
  );
  const [customHours, setCustomHours] = useState<WorkingDay[] | null>(editing?.workingHours?.length ? editing.workingHours : null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  function toggleService(id: string) {
    const has = form.serviceIds.includes(id);
    setForm({ ...form, serviceIds: has ? form.serviceIds.filter((x) => x !== id) : [...form.serviceIds, id] });
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    const base = { name: form.name, email: form.email || undefined, phone: form.phone || undefined, serviceIds: form.serviceIds };
    try {
      if (editing) {
        await api(`/staff/${editing._id}`, { method: "PATCH", body: { ...base, workingHours: customHours } });
      } else {
        await api("/staff", { method: "POST", body: { ...base, password: form.password || undefined, workingHours: customHours ?? undefined } });
      }
      onSaved();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <Modal
      title={editing ? `Edit ${editing.name}` : "Add a staff member"}
      size="lg"
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" type="button" onClick={onClose}>Cancel</Button>
          <Button type="submit" form="staff-form" loading={busy}>{editing ? "Save changes" : "Add staff"}</Button>
        </>
      }
    >
      <form id="staff-form" onSubmit={submit} className="flex flex-col gap-5">
        {error && <Alert>{error}</Alert>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Name"><Input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
          <Field label="Phone"><Input type="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></Field>
          <Field label="Email" hint={editing ? undefined : "Needed if they should log in."}>
            <Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </Field>
          {!editing && (
            <Field label="Login password (optional)" hint="Lets them see their own bookings.">
              <PasswordInput minLength={8} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} autoComplete="new-password" />
            </Field>
          )}
        </div>
        <fieldset>
          <legend className="mb-2 text-sm font-medium text-slate-700">Services this person performs</legend>
          <div className="flex flex-wrap gap-2">
            {services.map((s) => {
              const on = form.serviceIds.includes(s._id);
              return (
                <label key={s._id} className={cx("flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-indigo-500", on ? "border-indigo-600 bg-indigo-50 text-indigo-700" : "border-slate-200 text-slate-700 hover:border-slate-300")}>
                  <input type="checkbox" className="sr-only" checked={on} onChange={() => toggleService(s._id)} />
                  <span className={cx("flex h-4 w-4 items-center justify-center rounded border", on ? "border-indigo-600 bg-indigo-600 text-white" : "border-slate-300")} aria-hidden>
                    {on && <Check className="h-3 w-3" />}
                  </span>
                  {s.name}
                </label>
              );
            })}
            {services.length === 0 && <span className="text-sm text-slate-500">Add services first.</span>}
          </div>
        </fieldset>
        <div>
          <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
            <input type="checkbox" className="h-4 w-4 accent-indigo-600" checked={!!customHours} onChange={(e) => setCustomHours(e.target.checked ? defaultHours() : null)} />
            Custom working hours
          </label>
          <p className="mt-1 ml-6 text-xs text-slate-500">Otherwise your business hours apply.</p>
          {customHours && <div className="mt-3"><WorkingHoursEditor value={customHours} onChange={setCustomHours} /></div>}
        </div>
      </form>
    </Modal>
  );
}

export default function StaffPage() {
  const staff = useApiData<{ staff: Staff[] }>("/staff");
  const services = useApiData<{ services: Service[] }>("/services");
  const toast = useToast();
  const { confirm, dialog } = useConfirm();
  const [editor, setEditor] = useState<{ staff: Staff | null } | null>(null);

  const activeServices = services.data?.services.filter((s) => s.isActive) ?? [];
  const serviceName = (id: string) => services.data?.services.find((s) => s._id === id)?.name;

  async function toggleActive(s: Staff) {
    if (s.isActive) {
      const ok = await confirm({
        title: `Deactivate ${s.name}?`,
        message: "They can no longer be booked. Their existing bookings are kept.",
        confirmLabel: "Deactivate",
        danger: true,
      });
      if (!ok) return;
    }
    try {
      await api(`/staff/${s._id}`, { method: "PATCH", body: { isActive: !s.isActive } });
      toast.success(s.isActive ? `${s.name} deactivated.` : `${s.name} activated.`);
    } catch (err) {
      toast.error(errorMessage(err));
    }
    await staff.reload();
  }

  const list = staff.data?.staff;
  const add = <Button onClick={() => setEditor({ staff: null })}><Plus className="h-4 w-4" aria-hidden /> Add staff</Button>;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Staff" description="Who does the work, which services they offer and when they're available." actions={add} />
      {staff.error && <Alert>{staff.error}</Alert>}

      {!list ? (
        <div className="grid gap-4 md:grid-cols-2">{[0, 1].map((i) => <Skeleton key={i} className="h-44 rounded-2xl" />)}</div>
      ) : list.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
          <EmptyState icon={<Users className="h-5 w-5" />} title="No staff yet" action={add}>
            Add at least one person so customers have someone to book with.
          </EmptyState>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {list.map((s) => (
            <article key={s._id} className={cx("flex flex-col rounded-2xl border bg-white p-5 shadow-sm", s.isActive ? "border-slate-200" : "border-dashed border-slate-300 opacity-70")}>
              <div className="flex items-start gap-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-sm font-semibold text-indigo-700" aria-hidden>{initials(s.name)}</span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-semibold text-slate-900">{s.name}</h3>
                    {s.isActive ? <Badge tone="success" dot>Active</Badge> : <Badge>Inactive</Badge>}
                  </div>
                  <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
                    {s.email && <span className="inline-flex items-center gap-1"><Mail className="h-3.5 w-3.5" aria-hidden />{s.email}</span>}
                    {s.phone && <span className="inline-flex items-center gap-1"><Phone className="h-3.5 w-3.5" aria-hidden />{s.phone}</span>}
                    <span>{s.workingHours?.length ? "Custom hours" : "Business hours"}</span>
                  </div>
                </div>
              </div>
              <div className="mt-4 flex flex-wrap gap-1.5">
                {s.serviceIds.map((id) => serviceName(id)).filter(Boolean).map((name) => <Badge key={name} tone="brand">{name}</Badge>)}
                {s.serviceIds.length === 0 && <span className="text-sm text-amber-700">No services assigned, so they can&apos;t be booked.</span>}
              </div>
              <div className="mt-4 flex gap-2 border-t border-slate-100 pt-4">
                <Button size="sm" variant="secondary" onClick={() => setEditor({ staff: s })}>Edit</Button>
                <Button size="sm" variant="ghost" onClick={() => void toggleActive(s)}>{s.isActive ? "Deactivate" : "Activate"}</Button>
              </div>
            </article>
          ))}
        </div>
      )}

      {editor && (
        <StaffForm
          editing={editor.staff}
          services={activeServices}
          onClose={() => setEditor(null)}
          onSaved={() => {
            toast.success(editor.staff ? "Staff member updated." : "Staff member added.");
            setEditor(null);
            void staff.reload();
          }}
        />
      )}
      {dialog}
    </div>
  );
}
