"use client";
import { Clock, Cpu } from "lucide-react";
import { CopyButton } from "@/components/ui/misc";
import { Badge } from "@/components/ui/badge";
import { useT } from "@/lib/i18n/client";

export interface StatementData {
  title: string;
  statement: string;
  inputFormat: string;
  outputFormat: string;
  constraints: string;
  difficulty: string;
  timeLimitMs: number;
  memoryLimitMb: number;
  examples: { input: string; output: string }[];
  points?: number;
  label?: string;
}

/** Student-facing problem statement. Only ever receives public fields and sample tests. */
export function ProblemStatement({ p, dark }: { p: StatementData; dark?: boolean }) {
  const t = useT();
  const section = (title: string, text: string) =>
    text.trim() ? (
      <section className="mt-5">
        <h3 className={dark ? "mb-1.5 text-[13px] font-semibold text-[#dfe5e0]" : "mb-1.5 text-[13px] font-semibold text-ink"}>{title}</h3>
        <div className="prose-statement whitespace-pre-wrap">{text}</div>
      </section>
    ) : null;
  return (
    <article className={dark ? "text-[14px] leading-relaxed text-[#c9d1cb]" : "text-[14px] leading-relaxed text-ink-2"}>
      <header>
        <h2 className={dark ? "text-[18px] font-semibold tracking-[-0.01em] text-white" : "text-[18px] font-semibold tracking-[-0.01em] text-ink"}>
          {p.label && <span className="mr-2 font-mono text-muted">{p.label}.</span>}
          {p.title}
        </h2>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-[12px]">
          <span className="inline-flex items-center gap-1 text-muted"><Clock className="size-3.5" /> {t("exam.timeLimit", { value: p.timeLimitMs / 1000 })}</span>
          <span className="inline-flex items-center gap-1 text-muted"><Cpu className="size-3.5" /> {t("exam.memoryLimit", { value: p.memoryLimitMb })}</span>
          <Badge tone="outline">{t(`difficulty.${p.difficulty}`)}</Badge>
          {p.points != null && <Badge tone="outline">{t("exam.pointsValue", { value: p.points })}</Badge>}
        </div>
      </header>
      <div className="prose-statement mt-4 whitespace-pre-wrap">{p.statement}</div>
      {section(t("exam.inputFormat"), p.inputFormat)}
      {section(t("exam.outputFormat"), p.outputFormat)}
      {section(t("exam.constraints"), p.constraints)}
      {p.examples.length > 0 && (
        <section className="mt-5">
          <h3 className={dark ? "mb-2 text-[13px] font-semibold text-[#dfe5e0]" : "mb-2 text-[13px] font-semibold text-ink"}>{t("exam.examples")}</h3>
          <div className="space-y-3">
            {p.examples.map((ex, i) => (
              <div key={i} className={dark ? "grid gap-px overflow-hidden rounded-md border border-[#2a3134] bg-[#2a3134] sm:grid-cols-2" : "grid gap-px overflow-hidden rounded-md border border-line bg-line sm:grid-cols-2"}>
                {(["input", "output"] as const).map((k) => (
                  <div key={k} className={dark ? "bg-[#14181a]" : "bg-[#fafaf7]"}>
                    <div className="flex items-center justify-between px-3 pt-2 text-[11.5px] uppercase tracking-wide text-muted">
                      {k === "input" ? t("exam.input") : t("exam.output")}
                      <CopyButton value={ex[k]} className={dark ? "h-6 border-[#2a3134] bg-transparent px-1.5 text-[11px] text-[#9aa69e]" : "h-6 px-1.5 text-[11px]"} />
                    </div>
                    <pre className={dark ? "overflow-x-auto px-3 pb-3 pt-1 font-mono text-[13px] text-[#dfe5e0]" : "overflow-x-auto px-3 pb-3 pt-1 font-mono text-[13px] text-ink"}>{ex[k]}</pre>
                  </div>
                ))}
              </div>
            ))}
          </div>
        </section>
      )}
    </article>
  );
}
