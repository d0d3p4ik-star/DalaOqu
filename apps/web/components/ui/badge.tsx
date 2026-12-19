"use client";
import { VERDICT_SHORT, type VerdictCode } from "@dalaoqu/shared";
import { useT } from "@/lib/i18n/client";
import { cx } from "@/lib/format";

type Tone = "neutral" | "accent" | "success" | "error" | "warning" | "outline";

const tones: Record<Tone, string> = {
  neutral: "bg-subtle text-ink-2 border-transparent",
  accent: "bg-accent-soft text-accent border-transparent",
  success: "bg-success-soft text-success border-transparent",
  error: "bg-error-soft text-error border-transparent",
  warning: "bg-warning-soft text-warning border-transparent",
  outline: "bg-transparent text-muted border-line",
};

export function Badge({ tone = "neutral", children, className, dot }: { tone?: Tone; children: React.ReactNode; className?: string; dot?: boolean }) {
  return (
    <span
      className={cx(
        "inline-flex h-[22px] items-center gap-1.5 rounded-[5px] border px-2 text-[12px] font-medium whitespace-nowrap",
        tones[tone],
        className,
      )}
    >
      {dot && <span className="size-1.5 rounded-full bg-current" aria-hidden />}
      {children}
    </span>
  );
}

const VERDICT_TONE: Record<VerdictCode, Tone> = {
  PENDING: "neutral",
  ACCEPTED: "success",
  WRONG_ANSWER: "error",
  COMPILATION_ERROR: "warning",
  RUNTIME_ERROR: "error",
  TIME_LIMIT_EXCEEDED: "error",
  MEMORY_LIMIT_EXCEEDED: "error",
  OUTPUT_LIMIT_EXCEEDED: "error",
  INTERNAL_ERROR: "outline",
};

/** Verdict chip: short code (AC/WA/…) + localised label. */
export function VerdictBadge({ verdict, compact }: { verdict: VerdictCode; compact?: boolean }) {
  const t = useT();
  return (
    <Badge tone={VERDICT_TONE[verdict]} className="font-mono tracking-tight">
      {verdict === "PENDING" && <span className="size-1.5 animate-pulse rounded-full bg-current" aria-hidden />}
      <span>{VERDICT_SHORT[verdict]}</span>
      {!compact && <span className="font-sans font-normal">{t(`verdict.${verdict}`)}</span>}
    </Badge>
  );
}

const STATUS_TONE: Record<string, Tone> = {
  ACTIVE: "success",
  PUBLISHED: "success",
  RUNNING: "success",
  PENDING: "warning",
  DRAFT: "neutral",
  WAITING: "accent",
  PAUSED: "warning",
  SUSPENDED: "error",
  REVOKED: "error",
  EXPIRED: "outline",
  EXHAUSTED: "outline",
  ENDED: "outline",
  ARCHIVED: "outline",
  FINISHED: "outline",
  LEFT: "outline",
};

export function StatusBadge({ status, label }: { status: string; label?: string }) {
  const t = useT();
  return (
    <Badge tone={STATUS_TONE[status] ?? "neutral"} dot>
      {label ?? t(`status.${status}`)}
    </Badge>
  );
}
