"use client";
import { motion } from "framer-motion";
import { cx } from "@/lib/format";

/** Minimal vertical bar chart (SVG, no dependencies). */
export function BarChart({
  data,
  height = 160,
  format = (v: number) => String(v),
  emptyLabel,
}: {
  data: { label: string; value: number; tone?: "accent" | "error" | "warning" | "muted" }[];
  height?: number;
  format?: (v: number) => string;
  emptyLabel?: string;
}) {
  const max = Math.max(1, ...data.map((d) => d.value));
  if (!data.length || data.every((d) => d.value === 0)) {
    return <div className="flex items-center justify-center text-[13px] text-muted" style={{ height }}>{emptyLabel ?? "—"}</div>;
  }
  return (
    <div className="flex items-end gap-1.5" style={{ height }}>
      {data.map((d, i) => (
        <div key={i} className="group flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1.5">
          <div className="text-[11px] text-muted opacity-0 transition-opacity group-hover:opacity-100 tnum">{format(d.value)}</div>
          <motion.div
            className={cx(
              "w-full max-w-[38px] rounded-t-[3px]",
              (!d.tone || d.tone === "accent") && "bg-accent/85",
              d.tone === "error" && "bg-error/80",
              d.tone === "warning" && "bg-warning/80",
              d.tone === "muted" && "bg-line-strong",
            )}
            initial={{ height: 0 }}
            animate={{ height: `${(d.value / max) * (height - 40)}px` }}
            transition={{ duration: 0.45, delay: i * 0.015, ease: "easeOut" }}
          />
          <div className="w-full truncate text-center text-[10.5px] text-muted">{d.label}</div>
        </div>
      ))}
    </div>
  );
}

/** Horizontal bars with labels — good for rankings and distributions. */
export function HBarList({
  items,
  format = (v: number) => String(v),
  max,
}: {
  items: { label: React.ReactNode; value: number; hint?: React.ReactNode; tone?: "accent" | "error" | "warning" }[];
  format?: (v: number) => string;
  max?: number;
}) {
  const m = max ?? Math.max(1, ...items.map((i) => i.value));
  return (
    <ul className="space-y-2.5">
      {items.map((it, i) => (
        <li key={i}>
          <div className="mb-1 flex items-baseline justify-between gap-3 text-[13px]">
            <span className="min-w-0 truncate text-ink">{it.label}</span>
            <span className="shrink-0 text-muted tnum">
              {format(it.value)}
              {it.hint && <span className="ml-1.5 text-[12px]">{it.hint}</span>}
            </span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-subtle">
            <motion.div
              className={cx("h-full rounded-full", it.tone === "error" ? "bg-error/80" : it.tone === "warning" ? "bg-warning/80" : "bg-accent/85")}
              initial={{ width: 0 }}
              animate={{ width: `${(it.value / m) * 100}%` }}
              transition={{ duration: 0.45, delay: i * 0.02 }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}
