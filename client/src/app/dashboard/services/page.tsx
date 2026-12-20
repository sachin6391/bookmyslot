"use client";

import { useState } from "react";
import { Alert, Button, Card, Field, Input, formatINR } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import type { Service } from "@/lib/types";
import { useApiData } from "@/lib/useApiData";

const empty = { name: "", price: "", durationMin: "30", bufferMin: "0", description: "" };

export default function ServicesPage() {
  const { data, error, reload } = useApiData<{ services: Service[] }>("/services");
  const [form, setForm] = useState(empty);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formError, setFormError] = useState("");

  function edit(s: Service) {
    setEditingId(s._id);
    setForm({
      name: s.name,
      price: String(s.priceInPaise / 100),
      durationMin: String(s.durationMin),
      bufferMin: String(s.bufferMin),
      description: s.description ?? "",
    });
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setFormError("");
    const body = {
      name: form.name,
      description: form.description || undefined,
      priceInPaise: Math.round(Number(form.price) * 100),
      durationMin: Number(form.durationMin),
      bufferMin: Number(form.bufferMin),
    };
    try {
      await api(editingId ? `/services/${editingId}` : "/services", { method: editingId ? "PATCH" : "POST", body });
      setForm(empty);
      setEditingId(null);
      await reload();
    } catch (err) {
      setFormError(errorMessage(err));
    }
  }

  async function toggle(s: Service) {
    await api(`/services/${s._id}`, { method: "PATCH", body: { isActive: !s.isActive } });
    await reload();
  }

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">Services</h1>
      {error && <Alert>{error}</Alert>}
      <Card title={editingId ? "Edit service" : "Add a service"}>
        <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {formError && <div className="sm:col-span-2 lg:col-span-4"><Alert>{formError}</Alert></div>}
          <Field label="Name">
            <Input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </Field>
          <Field label="Price (₹)">
            <Input required type="number" min={0} step="1" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} />
          </Field>
          <Field label="Duration (min)">
            <Input required type="number" min={5} value={form.durationMin} onChange={(e) => setForm({ ...form, durationMin: e.target.value })} />
          </Field>
          <Field label="Buffer after (min)">
            <Input type="number" min={0} value={form.bufferMin} onChange={(e) => setForm({ ...form, bufferMin: e.target.value })} />
          </Field>
          <div className="sm:col-span-2 lg:col-span-3">
            <Field label="Description">
              <Input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            </Field>
          </div>
          <div className="flex items-end gap-2">
            <Button type="submit">{editingId ? "Save" : "Add service"}</Button>
            {editingId && (
              <Button type="button" variant="secondary" onClick={() => { setEditingId(null); setForm(empty); }}>
                Cancel
              </Button>
            )}
          </div>
        </form>
      </Card>
      <Card>
        <table className="w-full text-left text-sm">
          <thead className="text-slate-500">
            <tr><th className="py-2">Service</th><th>Price</th><th>Duration</th><th>Status</th><th /></tr>
          </thead>
          <tbody>
            {data?.services.map((s) => (
              <tr key={s._id} className="border-t border-slate-100">
                <td className="py-2 font-medium">{s.name}</td>
                <td>{formatINR(s.priceInPaise)}</td>
                <td>{s.durationMin} min{s.bufferMin ? ` + ${s.bufferMin}` : ""}</td>
                <td>{s.isActive ? <span className="text-emerald-600">Active</span> : <span className="text-slate-400">Archived</span>}</td>
                <td className="space-x-3 text-right">
                  <button className="text-indigo-600" onClick={() => edit(s)}>Edit</button>
                  <button className="text-slate-500" onClick={() => void toggle(s)}>{s.isActive ? "Archive" : "Restore"}</button>
                </td>
              </tr>
            ))}
            {data?.services.length === 0 && (
              <tr><td colSpan={5} className="py-6 text-center text-slate-500">No services yet — add your first one above.</td></tr>
            )}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
