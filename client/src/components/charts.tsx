"use client";

import { useState, type ComponentType, type ReactNode } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatINR } from "./ui";
import { hourLabel } from "@/lib/format";
import type { DashboardStats } from "@/lib/types";

// Single-series charts: one validated hue, text stays in text colors, recessive grid.
const SERIES = "#4f46e5"; // indigo-600, the brand colour: 6.3:1 on white
const GRID = "#e2e8f0";
const AXIS_TEXT = { fill: "#64748b", fontSize: 12 };

function TooltipBox({ title, value }: { title: string; value: string }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-md">
      <div className="text-slate-500">{title}</div>
      <div className="font-semibold text-slate-900">{value}</div>
    </div>
  );
}

/** Card with a chart and a table view of the same data (for screen readers and exact values). */
export function ChartCard({ title, chart, table }: { title: string; chart: ReactNode; table: ReactNode }) {
  const [showTable, setShowTable] = useState(false);
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-sm font-semibold text-slate-900">{title}</h2>
        <button onClick={() => setShowTable(!showTable)} className="text-xs font-medium text-indigo-600">
          {showTable ? "Show chart" : "Show table"}
        </button>
      </div>
      {showTable ? <div className="max-h-64 overflow-auto text-sm">{table}</div> : <div className="h-64">{chart}</div>}
    </section>
  );
}

function DataTable({ head, rows }: { head: [string, string]; rows: [string, string][] }) {
  return (
    <table className="w-full text-left">
      <thead className="sticky top-0 bg-white text-slate-500">
        <tr>
          <th className="py-1">{head[0]}</th>
          <th className="py-1 text-right">{head[1]}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(([a, b]) => (
          <tr key={a} className="border-t border-slate-100">
            <td className="py-1">{a}</td>
            <td className="py-1 text-right tabular-nums">{b}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const shortDate = (d: string) =>
  new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${d}T00:00:00Z`));

export function RevenueChart({ data }: { data: DashboardStats["revenueByDay"] }) {
  return (
    <ChartCard
      title="Revenue per day"
      chart={
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid stroke={GRID} vertical={false} />
            <XAxis dataKey="date" tickFormatter={shortDate} tick={AXIS_TEXT} tickLine={false} axisLine={{ stroke: GRID }} minTickGap={24} />
            <YAxis tickFormatter={(v: number) => formatINR(v)} tick={AXIS_TEXT} tickLine={false} axisLine={false} width={70} />
            <Tooltip
              cursor={{ stroke: "#94a3b8", strokeDasharray: "4 4" }}
              content={({ active, payload }) =>
                active && payload?.[0] ? (
                  <TooltipBox
                    title={shortDate(String(payload[0].payload.date))}
                    value={`${formatINR(Number(payload[0].value))} · ${payload[0].payload.bookings} bookings`}
                  />
                ) : null
              }
            />
            <Area type="monotone" dataKey="revenue" stroke={SERIES} strokeWidth={2} fill={SERIES} fillOpacity={0.12} activeDot={{ r: 4, stroke: "#fff", strokeWidth: 2 }} />
          </AreaChart>
        </ResponsiveContainer>
      }
      table={<DataTable head={["Date", "Revenue"]} rows={data.map((d) => [d.date, formatINR(d.revenue)])} />}
    />
  );
}

export function BusiestHoursChart({ data }: { data: DashboardStats["busiestHours"] }) {
  // Show business hours only when there is data outside them.
  const used = data.filter((d) => d.bookings > 0).map((d) => d.hour);
  const from = Math.min(8, ...used);
  const to = Math.max(20, ...used);
  const visible = data.filter((d) => d.hour >= from && d.hour <= to);
  return (
    <ChartCard
      title="Busiest hours (appointment start)"
      chart={
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={visible} margin={{ top: 16, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid stroke={GRID} vertical={false} />
            <XAxis dataKey="hour" tickFormatter={hourLabel} tick={AXIS_TEXT} tickLine={false} axisLine={{ stroke: GRID }} />
            <YAxis allowDecimals={false} tick={AXIS_TEXT} tickLine={false} axisLine={false} width={32} />
            <Tooltip
              cursor={{ fill: "#f1f5f9" }}
              content={({ active, payload }) =>
                active && payload?.[0] ? (
                  <TooltipBox title={hourLabel(Number(payload[0].payload.hour))} value={`${payload[0].value} bookings`} />
                ) : null
              }
            />
            <Bar dataKey="bookings" fill={SERIES} maxBarSize={24} radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      }
      table={<DataTable head={["Hour", "Bookings"]} rows={visible.map((d) => [hourLabel(d.hour), String(d.bookings)])} />}
    />
  );
}

export function TopServicesChart({ data }: { data: DashboardStats["topServices"] }) {
  return (
    <ChartCard
      title="Top services"
      chart={
        data.length === 0 ? (
          <p className="pt-20 text-center text-sm text-slate-500">No confirmed bookings yet.</p>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} layout="vertical" margin={{ top: 0, right: 40, left: 0, bottom: 0 }}>
              <XAxis type="number" hide allowDecimals={false} />
              <YAxis type="category" dataKey="name" tick={AXIS_TEXT} tickLine={false} axisLine={false} width={110} />
              <Tooltip
                cursor={{ fill: "#f1f5f9" }}
                content={({ active, payload }) =>
                  active && payload?.[0] ? (
                    <TooltipBox
                      title={String(payload[0].payload.name)}
                      value={`${payload[0].value} bookings · ${formatINR(Number(payload[0].payload.revenue))}`}
                    />
                  ) : null
                }
              />
              <Bar dataKey="bookings" fill={SERIES} maxBarSize={24} radius={[0, 4, 4, 0]}>
                <LabelList dataKey="bookings" position="right" fill="#334155" fontSize={12} />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        )
      }
      table={
        <DataTable
          head={["Service", "Bookings / revenue"]}
          rows={data.map((s) => [s.name, `${s.bookings} · ${formatINR(s.revenue)}`])}
        />
      }
    />
  );
}

export function StatTile({
  label,
  value,
  hint,
  icon: Icon,
}: {
  label: string;
  value: string;
  hint?: string;
  icon?: ComponentType<{ className?: string }>;
}) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <div className="text-sm font-medium text-slate-500">{label}</div>
        {Icon && (
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600" aria-hidden>
            <Icon className="h-4 w-4" />
          </span>
        )}
      </div>
      <div className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-slate-900 sm:text-3xl">{value}</div>
      {hint && <div className="mt-1 text-xs text-slate-500">{hint}</div>}
    </div>
  );
}
