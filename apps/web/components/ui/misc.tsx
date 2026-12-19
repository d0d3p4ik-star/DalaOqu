"use client";
import { useState } from "react";
import { motion } from "framer-motion";
import { Check, Copy, Info, Loader2, TriangleAlert, CircleCheck, CircleX } from "lucide-react";
import { useT } from "@/lib/i18n/client";
import { cx } from "@/lib/format";

export function PageHeader({
  title,
  description,
  actions,
  eyebrow,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  eyebrow?: React.ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {eyebrow && <div className="mb-1 text-[12px] font-medium uppercase tracking-[0.06em] text-muted">{eyebrow}</div>}
        <h1 className="text-[22px] font-semibold tracking-[-0.015em] text-ink">{title}</h1>
        {description && <p className="mt-1 max-w-2xl text-[13.5px] text-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Stat({ label, value, hint, tone }: { label: React.ReactNode; value: React.ReactNode; hint?: React.ReactNode; tone?: "default" | "accent" | "error" | "warning" }) {
  return (
    <div className="rounded-lg border border-line bg-card px-4 py-3.5">
      <div className="text-[12.5px] text-muted">{label}</div>
      <div
        className={cx(
          "mt-1 text-[22px] font-semibold tracking-[-0.02em] tnum",
          tone === "accent" && "text-accent",
          tone === "error" && "text-error",
          tone === "warning" && "text-warning",
        )}
      >
        {value}
      </div>
      {hint && <div className="mt-0.5 text-[12px] text-muted">{hint}</div>}
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon?: React.ReactNode;
  title: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cx("flex flex-col items-center px-6 py-12 text-center", className)}>
      {icon && <div className="mb-3 flex size-10 items-center justify-center rounded-lg border border-line bg-[#fafaf7] text-muted">{icon}</div>}
      <div className="text-[14px] font-medium text-ink">{title}</div>
      {description && <p className="mt-1 max-w-sm text-[13px] text-muted">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Spinner({ className, label }: { className?: string; label?: string }) {
  return (
    <div className={cx("flex items-center justify-center gap-2 py-10 text-[13px] text-muted", className)} role="status">
      <Loader2 className="size-4 animate-spin" aria-hidden />
      {label}
    </div>
  );
}

export function LoadingBlock() {
  const t = useT();
  return <Spinner label={t("common.loading")} />;
}

export function CopyButton({ value, label, className }: { value: string; label?: string; className?: string }) {
  const t = useT();
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
        } catch {
          const ta = document.createElement("textarea");
          ta.value = value;
          document.body.appendChild(ta);
          ta.select();
          document.execCommand("copy");
          ta.remove();
        }
        setDone(true);
        setTimeout(() => setDone(false), 1600);
      }}
      className={cx(
        "inline-flex h-8 items-center gap-1.5 rounded-md border border-line bg-card px-2.5 text-[12.5px] font-medium text-ink-2 hover:border-line-strong",
        className,
      )}
    >
      {done ? <Check className="size-3.5 text-success" /> : <Copy className="size-3.5" />}
      {done ? t("common.copied") : (label ?? t("common.copy"))}
    </button>
  );
}

export function Alert({
  tone = "info",
  title,
  children,
  className,
}: {
  tone?: "info" | "warning" | "error" | "success";
  title?: React.ReactNode;
  children?: React.ReactNode;
  className?: string;
}) {
  const Icon = tone === "warning" ? TriangleAlert : tone === "error" ? CircleX : tone === "success" ? CircleCheck : Info;
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={cx(
        "flex gap-3 rounded-lg border px-4 py-3 text-[13px]",
        tone === "info" && "border-line bg-[#fafaf7] text-ink-2",
        tone === "warning" && "border-warning/25 bg-warning-soft text-[#7a5320]",
        tone === "error" && "border-error/25 bg-error-soft text-error",
        tone === "success" && "border-success/25 bg-success-soft text-success",
        className,
      )}
    >
      <Icon className="mt-px size-4 shrink-0" aria-hidden />
      <div className="min-w-0">
        {title && <div className="font-medium">{title}</div>}
        {children && <div className={cx(title && "mt-0.5", "leading-relaxed")}>{children}</div>}
      </div>
    </div>
  );
}

export function ProgressBar({ value, tone = "accent", className }: { value: number; tone?: "accent" | "warning" | "error"; className?: string }) {
  const pct = Math.max(0, Math.min(1, value)) * 100;
  return (
    <div className={cx("h-1.5 w-full overflow-hidden rounded-full bg-subtle", className)}>
      <motion.div
        className={cx("h-full rounded-full", tone === "accent" && "bg-accent", tone === "warning" && "bg-warning", tone === "error" && "bg-error")}
        initial={false}
        animate={{ width: `${pct}%` }}
        transition={{ duration: 0.4, ease: "easeOut" }}
      />
    </div>
  );
}

export function Tabs<T extends string>({
  tabs,
  value,
  onChange,
  className,
}: {
  tabs: { value: T; label: React.ReactNode; count?: number }[];
  value: T;
  onChange: (v: T) => void;
  className?: string;
}) {
  return (
    <div className={cx("flex gap-1 border-b border-line", className)} role="tablist">
      {tabs.map((tab) => (
        <button
          key={tab.value}
          role="tab"
          aria-selected={value === tab.value}
          onClick={() => onChange(tab.value)}
          className={cx(
            "relative -mb-px flex h-9 items-center gap-1.5 px-3 text-[13px] font-medium transition-colors",
            value === tab.value ? "text-ink" : "text-muted hover:text-ink",
          )}
        >
          {tab.label}
          {tab.count != null && <span className="rounded bg-subtle px-1.5 text-[11px] text-muted tnum">{tab.count}</span>}
          {value === tab.value && <motion.span layoutId="tab-underline" className="absolute inset-x-2 -bottom-px h-[2px] bg-ink" />}
        </button>
      ))}
    </div>
  );
}

export function Kbd({ children }: { children: React.ReactNode }) {
  return <kbd className="rounded border border-line bg-card px-1.5 py-px font-mono text-[11px] text-muted">{children}</kbd>;
}

export function DefinitionList({ items }: { items: { label: React.ReactNode; value: React.ReactNode }[] }) {
  return (
    <dl className="divide-y divide-line">
      {items.map((it, i) => (
        <div key={i} className="flex items-baseline justify-between gap-6 py-2.5 text-[13.5px]">
          <dt className="text-muted">{it.label}</dt>
          <dd className="text-right text-ink">{it.value}</dd>
        </div>
      ))}
    </dl>
  );
}
