"use client";

import { Clock, Plus, Scissors } from "lucide-react";
import { useState } from "react";
import { useConfirm } from "@/components/confirm";
import { PaymentsBanner } from "@/components/PaymentsBanner";
import { useToast } from "@/components/toast";
import { Alert, Badge, Button, EmptyState, Field, Input, Modal, PageHeader, Skeleton, Textarea, cx, formatINR } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { useForm } from "@/lib/useForm";
import { rules } from "@/lib/validation";
import { formatDuration } from "@/lib/format";
import type { Service } from "@/lib/types";
import { useApiData } from "@/lib/useApiData";

const empty = { name: "", price: "", durationMin: "30", bufferMin: "0", description: "" };
type Form = typeof empty;

function ServiceForm({ initial, editing, onClose, onSaved }: { initial: Form; editing: Service | null; onClose: () => void; onSaved: () => void }) {
  const f = useForm(initial, {
    name: [rules.text("Name", 2, 100)],
    price: [rules.price()],
    durationMin: [rules.int("Duration", 5, 480)],
    bufferMin: [rules.int("Buffer", 0, 120)],
    description: [rules.maxLength("Description", 500)],
  });

  const onSubmit = f.handleSubmit(async (v) => {
    const body = {
      name: v.name.trim(),
      description: v.description.trim(),
      priceInPaise: Math.round(Number(v.price) * 100),
      durationMin: Number(v.durationMin),
      bufferMin: Number(v.bufferMin),
    };
    await api(editing ? `/services/${editing._id}` : "/services", { method: editing ? "PATCH" : "POST", body });
    onSaved();
  });

  return (
    <Modal
      title={editing ? "Edit service" : "Add a service"}
      description="Customers see the name, description, duration and price on your booking page."
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" type="button" onClick={onClose}>Cancel</Button>
          <Button type="submit" form="service-form" loading={f.busy}>{editing ? "Save changes" : "Add service"}</Button>
        </>
      }
    >
      <form id="service-form" onSubmit={onSubmit} noValidate className="grid gap-4 sm:grid-cols-2">
        {f.formError && <div className="sm:col-span-2"><Alert>{f.formError}</Alert></div>}
        <div className="sm:col-span-2">
          <Field label="Name" error={f.errors.name}><Input maxLength={100} placeholder="Haircut" {...f.bind("name")} /></Field>
        </div>
        <Field label="Price (₹)" error={f.errors.price} hint="Use 0 for a free service. Paid services start at ₹1.">
          <Input type="number" min={0} step="0.01" inputMode="decimal" {...f.bind("price")} />
        </Field>
        <Field label="Duration (min)" error={f.errors.durationMin} hint="5 minutes to 8 hours.">
          <Input type="number" min={5} max={480} step={5} inputMode="numeric" {...f.bind("durationMin")} />
        </Field>
        <div className="sm:col-span-2">
          <Field label="Buffer after (min)" error={f.errors.bufferMin} hint="Clean-up time after each appointment, 0–120. Not shown to customers.">
            <Input type="number" min={0} max={120} step={5} inputMode="numeric" {...f.bind("bufferMin")} />
          </Field>
        </div>
        <div className="sm:col-span-2">
          <Field label="Description" error={f.errors.description} hint={`${f.values.description.length}/500`}>
            <Textarea rows={3} maxLength={500} placeholder="What's included?" {...f.bind("description")} />
          </Field>
        </div>
      </form>
    </Modal>
  );
}

export default function ServicesPage() {
  const { data, error, reload } = useApiData<{ services: Service[] }>("/services");
  const toast = useToast();
  const { confirm, dialog } = useConfirm();
  const [editor, setEditor] = useState<{ service: Service | null } | null>(null);

  const toForm = (s: Service): Form => ({
    name: s.name,
    price: String(s.priceInPaise / 100),
    durationMin: String(s.durationMin),
    bufferMin: String(s.bufferMin),
    description: s.description ?? "",
  });

  async function toggle(s: Service) {
    if (s.isActive) {
      const ok = await confirm({
        title: `Archive "${s.name}"?`,
        message: "It disappears from your booking page. Existing bookings are kept, and you can restore it any time.",
        confirmLabel: "Archive",
        danger: true,
      });
      if (!ok) return;
    }
    try {
      await api(`/services/${s._id}`, { method: "PATCH", body: { isActive: !s.isActive } });
      toast.success(s.isActive ? `${s.name} archived.` : `${s.name} restored.`);
    } catch (err) {
      toast.error(errorMessage(err));
    }
    await reload();
  }

  const services = data?.services;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Services"
        description="What customers can book, how long it takes and what it costs."
        actions={<Button onClick={() => setEditor({ service: null })}><Plus className="h-4 w-4" aria-hidden /> Add service</Button>}
      />
      <PaymentsBanner />
      {error && <Alert>{error}</Alert>}

      {!services ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-40 rounded-2xl" />)}</div>
      ) : services.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
          <EmptyState
            icon={<Scissors className="h-5 w-5" />}
            title="No services yet"
            action={<Button onClick={() => setEditor({ service: null })}><Plus className="h-4 w-4" aria-hidden /> Add your first service</Button>}
          >
            Add what you offer, like a haircut or a consultation, and it appears on your booking page.
          </EmptyState>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {services.map((s) => (
            <article key={s._id} className={cx("flex flex-col rounded-2xl border bg-white p-5 shadow-sm", s.isActive ? "border-slate-200" : "border-dashed border-slate-300 opacity-70")}>
              <div className="flex items-start justify-between gap-3">
                <h3 className="font-semibold text-slate-900">{s.name}</h3>
                {s.isActive ? <Badge tone="success" dot>Active</Badge> : <Badge>Archived</Badge>}
              </div>
              {s.description && <p className="mt-1 line-clamp-2 text-sm text-slate-500">{s.description}</p>}
              <div className="mt-auto pt-4">
                <div className="text-2xl font-semibold tabular-nums text-slate-900">{s.priceInPaise ? formatINR(s.priceInPaise) : "Free"}</div>
                <div className="mt-1 flex items-center gap-1 text-sm text-slate-500">
                  <Clock className="h-4 w-4" aria-hidden /> {formatDuration(s.durationMin)}{s.bufferMin ? ` + ${s.bufferMin} min buffer` : ""}
                </div>
              </div>
              <div className="mt-4 flex gap-2 border-t border-slate-100 pt-4">
                <Button size="sm" variant="secondary" onClick={() => setEditor({ service: s })}>Edit</Button>
                <Button size="sm" variant="ghost" onClick={() => void toggle(s)}>{s.isActive ? "Archive" : "Restore"}</Button>
              </div>
            </article>
          ))}
        </div>
      )}

      {editor && (
        <ServiceForm
          initial={editor.service ? toForm(editor.service) : empty}
          editing={editor.service}
          onClose={() => setEditor(null)}
          onSaved={() => {
            toast.success(editor.service ? "Service updated." : "Service added.");
            setEditor(null);
            void reload();
          }}
        />
      )}
      {dialog}
    </div>
  );
}
