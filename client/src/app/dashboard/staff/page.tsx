"use client";

import { useState } from "react";
import { WorkingHoursEditor, defaultHours } from "@/components/WorkingHoursEditor";
import { Alert, Button, Card, Field, Input } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import type { Service, Staff, WorkingDay } from "@/lib/types";
import { useApiData } from "@/lib/useApiData";

const empty = { name: "", email: "", phone: "", password: "", serviceIds: [] as string[] };

export default function StaffPage() {
  const staff = useApiData<{ staff: Staff[] }>("/staff");
  const services = useApiData<{ services: Service[] }>("/services");
  const [form, setForm] = useState(empty);
  const [editing, setEditing] = useState<Staff | null>(null);
  const [customHours, setCustomHours] = useState<WorkingDay[] | null>(null);
  const [error, setError] = useState("");

  const activeServices = services.data?.services.filter((s) => s.isActive) ?? [];
  const serviceName = (id: string) => services.data?.services.find((s) => s._id === id)?.name ?? "—";

  function startEdit(s: Staff) {
    setEditing(s);
    setForm({ name: s.name, email: s.email ?? "", phone: s.phone ?? "", password: "", serviceIds: s.serviceIds });
    setCustomHours(s.workingHours?.length ? s.workingHours : null);
  }

  function reset() {
    setEditing(null);
    setForm(empty);
    setCustomHours(null);
  }

  function toggleService(id: string) {
    const has = form.serviceIds.includes(id);
    setForm({ ...form, serviceIds: has ? form.serviceIds.filter((x) => x !== id) : [...form.serviceIds, id] });
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const base = {
      name: form.name,
      email: form.email || undefined,
      phone: form.phone || undefined,
      serviceIds: form.serviceIds,
    };
    try {
      if (editing) {
        await api(`/staff/${editing._id}`, { method: "PATCH", body: { ...base, workingHours: customHours } });
      } else {
        await api("/staff", {
          method: "POST",
          body: { ...base, password: form.password || undefined, workingHours: customHours ?? undefined },
        });
      }
      reset();
      await staff.reload();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  async function toggleActive(s: Staff) {
    await api(`/staff/${s._id}`, { method: "PATCH", body: { isActive: !s.isActive } });
    await staff.reload();
  }

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">Staff</h1>
      <Card title={editing ? `Edit ${editing.name}` : "Add a staff member"}>
        <form onSubmit={submit} className="flex flex-col gap-4">
          {error && <Alert>{error}</Alert>}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Name">
              <Input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </Field>
            <Field label="Email">
              <Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </Field>
            <Field label="Phone">
              <Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            </Field>
            {!editing && (
              <Field label="Login password (optional)">
                <Input type="password" minLength={8} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
              </Field>
            )}
          </div>
          <div>
            <p className="mb-2 text-sm font-medium text-slate-700">Services this person performs</p>
            <div className="flex flex-wrap gap-2">
              {activeServices.map((s) => (
                <label key={s._id} className="flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-sm">
                  <input type="checkbox" checked={form.serviceIds.includes(s._id)} onChange={() => toggleService(s._id)} />
                  {s.name}
                </label>
              ))}
              {activeServices.length === 0 && <span className="text-sm text-slate-500">Add services first.</span>}
            </div>
          </div>
          <div>
            <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
              <input
                type="checkbox"
                checked={!!customHours}
                onChange={(e) => setCustomHours(e.target.checked ? defaultHours() : null)}
              />
              Custom working hours (otherwise business hours apply)
            </label>
            {customHours && (
              <div className="mt-3">
                <WorkingHoursEditor value={customHours} onChange={setCustomHours} />
              </div>
            )}
          </div>
          <div className="flex gap-2">
            <Button type="submit">{editing ? "Save" : "Add staff"}</Button>
            {editing && <Button type="button" variant="secondary" onClick={reset}>Cancel</Button>}
          </div>
        </form>
      </Card>
      <Card>
        <table className="w-full text-left text-sm">
          <thead className="text-slate-500">
            <tr><th className="py-2">Name</th><th>Services</th><th>Hours</th><th>Status</th><th /></tr>
          </thead>
          <tbody>
            {staff.data?.staff.map((s) => (
              <tr key={s._id} className="border-t border-slate-100">
                <td className="py-2">
                  <div className="font-medium">{s.name}</div>
                  <div className="text-xs text-slate-500">{s.email}</div>
                </td>
                <td>{s.serviceIds.map(serviceName).join(", ") || "—"}</td>
                <td>{s.workingHours?.length ? "Custom" : "Business"}</td>
                <td>{s.isActive ? <span className="text-emerald-600">Active</span> : <span className="text-slate-400">Inactive</span>}</td>
                <td className="space-x-3 text-right">
                  <button className="text-indigo-600" onClick={() => startEdit(s)}>Edit</button>
                  <button className="text-slate-500" onClick={() => void toggleActive(s)}>{s.isActive ? "Deactivate" : "Activate"}</button>
                </td>
              </tr>
            ))}
            {staff.data?.staff.length === 0 && (
              <tr><td colSpan={5} className="py-6 text-center text-slate-500">No staff yet.</td></tr>
            )}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
