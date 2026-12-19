"use client";
import type { VerdictCode } from "@dalaoqu/shared";
import { HBarList } from "@/components/charts";
import { useI18n } from "@/lib/i18n/client";
import { fmtPercent } from "@/lib/format";

/** Distribution of verdicts (pending excluded). */
export function VerdictMix({ verdicts }: { verdicts: Partial<Record<VerdictCode, number>> }) {
  const { t } = useI18n();
  const entries = Object.entries(verdicts).filter(([k]) => k !== "PENDING") as [VerdictCode, number][];
  const total = entries.reduce((n, [, v]) => n + v, 0);
  if (!total) return <p className="text-[13px] text-muted">{t("teacher.analytics.noData")}</p>;
  return (
    <HBarList
      max={total}
      format={(v) => `${v} · ${fmtPercent(v / total)}`}
      items={entries.sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ label: t(`verdict.${k}`), value: v, tone: k === "ACCEPTED" ? "accent" : k === "COMPILATION_ERROR" ? "warning" : "error" }))}
    />
  );
}
