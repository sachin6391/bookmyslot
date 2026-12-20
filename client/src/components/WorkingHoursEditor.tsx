"use client";

import { DAY_NAMES, type WorkingDay } from "@/lib/types";
import { Input } from "./ui";

export function WorkingHoursEditor({ value, onChange }: { value: WorkingDay[]; onChange: (v: WorkingDay[]) => void }) {
  const update = (day: number, patch: Partial<WorkingDay>) =>
    onChange(value.map((d) => (d.day === day ? { ...d, ...patch } : d)));

  return (
    <div className="flex flex-col gap-2">
      {[...value]
        .sort((a, b) => ((a.day + 6) % 7) - ((b.day + 6) % 7)) // Monday first
        .map((d) => (
          <div key={d.day} className="grid grid-cols-[110px_80px_1fr_1fr] items-center gap-2 text-sm">
            <span className="font-medium">{DAY_NAMES[d.day]}</span>
            <label className="flex items-center gap-1">
              <input type="checkbox" checked={d.isOpen} onChange={(e) => update(d.day, { isOpen: e.target.checked })} />
              Open
            </label>
            <Input type="time" value={d.start} disabled={!d.isOpen} onChange={(e) => update(d.day, { start: e.target.value })} />
            <Input type="time" value={d.end} disabled={!d.isOpen} onChange={(e) => update(d.day, { end: e.target.value })} />
          </div>
        ))}
    </div>
  );
}

export const defaultHours = (): WorkingDay[] =>
  [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, isOpen: day !== 0, start: "09:00", end: "18:00" }));
