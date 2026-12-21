"use client";

import { DAY_NAMES, type WorkingDay } from "@/lib/types";
import { Input, cx } from "./ui";

function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cx("relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors", checked ? "bg-indigo-600" : "bg-slate-300")}
    >
      <span className={cx("inline-block h-5 w-5 rounded-full bg-white shadow transition-transform", checked ? "translate-x-5" : "translate-x-0.5")} />
    </button>
  );
}

export function WorkingHoursEditor({ value, onChange }: { value: WorkingDay[]; onChange: (v: WorkingDay[]) => void }) {
  const update = (day: number, patch: Partial<WorkingDay>) =>
    onChange(value.map((d) => (d.day === day ? { ...d, ...patch } : d)));

  return (
    <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
      {[...value]
        .sort((a, b) => ((a.day + 6) % 7) - ((b.day + 6) % 7)) // Monday first
        .map((d) => {
          const name = DAY_NAMES[d.day];
          const invalid = d.isOpen && d.end <= d.start;
          return (
            <div key={d.day} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 text-sm">
              <div className="flex w-36 items-center gap-3">
                <Switch checked={d.isOpen} onChange={(isOpen) => update(d.day, { isOpen })} label={`Open on ${name}`} />
                <span className={cx("font-medium", d.isOpen ? "text-slate-900" : "text-slate-400")}>{name}</span>
              </div>
              {d.isOpen ? (
                <div className="flex flex-1 flex-wrap items-center gap-2">
                  <div className="w-36">
                    <Input type="time" aria-label={`${name} opens at`} value={d.start} onChange={(e) => update(d.day, { start: e.target.value })} />
                  </div>
                  <span className="text-slate-400">to</span>
                  <div className="w-36">
                    <Input type="time" aria-label={`${name} closes at`} value={d.end} onChange={(e) => update(d.day, { end: e.target.value })} aria-invalid={invalid} />
                  </div>
                  {invalid && <span className="text-xs text-rose-600">Closing time must be after opening time.</span>}
                </div>
              ) : (
                <span className="text-slate-400">Closed</span>
              )}
            </div>
          );
        })}
    </div>
  );
}

export const defaultHours = (): WorkingDay[] =>
  [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, isOpen: day !== 0, start: "09:00", end: "18:00" }));
