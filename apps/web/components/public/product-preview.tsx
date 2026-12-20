"use client";
import { Check, CircleDot, Play, Send } from "lucide-react";
import type { VerdictCode } from "@dalaoqu/shared";
import { Badge, VerdictBadge } from "@/components/ui/badge";
import { Wordmark } from "@/components/brand";
import { useI18n, useT } from "@/lib/i18n/client";
import { cx } from "@/lib/format";

/**
 * Static preview built from the application's real UI components with
 * clearly labelled sample data (no screenshots of fabricated usage).
 */
export function ExamPreview() {
  const t = useT();
  const code = [
    ["kw", "def"], ["fn", " main"], ["p", "():"], ["nl", ""],
    ["p", "    n = "], ["fn", "int"], ["p", "("], ["fn", "input"], ["p", "())"], ["nl", ""],
    ["p", "    a = "], ["fn", "list"], ["p", "("], ["fn", "map"], ["p", "("], ["fn", "int"], ["p", ", "], ["fn", "input"], ["p", "().split()))"], ["nl", ""],
    ["p", "    m = "], ["fn", "max"], ["p", "(a)"], ["nl", ""],
    ["p", "    "], ["fn", "print"], ["p", "(m, a.count(m))"], ["nl", ""],
    ["nl", ""],
    ["kw", "if"], ["p", " __name__ == "], ["str", '"__main__"'], ["p", ":"], ["nl", ""],
    ["p", "    main()"],
  ] as const;
  const lines: (readonly [string, string])[][] = [[]];
  for (const tok of code) {
    if (tok[0] === "nl") lines.push([]);
    else lines[lines.length - 1]!.push(tok);
  }
  const color: Record<string, string> = { kw: "text-[#9fd3b4]", fn: "text-[#dfe5e0]", str: "text-[#e2c08d]", p: "text-[#c9d1cb]" };
  return (
    <div className="overflow-hidden rounded-xl border border-line bg-card shadow-[var(--shadow-pop)]">
      <div className="flex h-10 items-center justify-between border-b border-line px-4">
        <div className="flex items-center gap-3">
          <Wordmark href={null} size="sm" />
          <span className="hidden text-[12.5px] text-muted sm:inline">{t("public.preview.examTitle")}</span>
        </div>
        <div className="flex items-center gap-2">
          <Badge tone="outline">{t("common.sampleData")}</Badge>
          <span className="rounded-md border border-line px-2 py-0.5 font-mono text-[13px] font-semibold tnum">27:41</span>
        </div>
      </div>
      <div className="grid md:grid-cols-[0.9fr_1.1fr]">
        <div className="border-b border-line p-5 md:border-b-0 md:border-r">
          <div className="mb-4 flex gap-1">
            {[
              { l: "A", s: "solved" },
              { l: "B", s: "solved" },
              { l: "C", s: "active" },
              { l: "D", s: "" },
            ].map((x) => (
              <span key={x.l} className={cx("flex h-7 min-w-9 items-center justify-center gap-1 rounded-md border px-2 font-mono text-[12.5px] font-semibold", x.s === "active" ? "border-ink bg-ink text-white" : "border-line text-ink-2")}>
                {x.l}
                {x.s === "solved" && <Check className="size-3 text-success" />}
              </span>
            ))}
          </div>
          <div className="text-[15px] font-semibold"><span className="mr-1.5 font-mono text-muted">C.</span>{t("public.preview.problemTitle")}</div>
          <p className="mt-2 text-[13px] leading-relaxed text-ink-2">{t("public.preview.problemText")}</p>
          <div className="mt-4 grid grid-cols-2 gap-px overflow-hidden rounded-md border border-line bg-line text-[12px]">
            <div className="bg-[#fafaf7] p-2.5">
              <div className="mb-1 text-[10.5px] uppercase tracking-wide text-muted">{t("exam.input")}</div>
              <pre className="font-mono">5{"\n"}1 5 2 5 3</pre>
            </div>
            <div className="bg-[#fafaf7] p-2.5">
              <div className="mb-1 text-[10.5px] uppercase tracking-wide text-muted">{t("exam.output")}</div>
              <pre className="font-mono">5 2</pre>
            </div>
          </div>
          <div className="mt-4 text-[12px] text-muted">{t("exam.attemptsLeft", { left: 2, total: 3 })}</div>
        </div>
        <div className="flex flex-col bg-ide">
          <div className="flex h-9 items-center justify-between border-b border-ide-line bg-ide-2 px-3 text-[12px] text-[#9aa69e]">
            <span className="font-mono">main.py</span>
            <span className="flex items-center gap-1.5">
              <span className="inline-flex h-6 items-center gap-1 rounded border border-[#33403a] px-2 text-[#dfe5e0]"><Play className="size-3" />{t("exam.run")}</span>
              <span className="inline-flex h-6 items-center gap-1 rounded bg-accent px-2 text-white"><Send className="size-3" />{t("exam.submit")}</span>
            </span>
          </div>
          <pre className="flex-1 overflow-hidden px-0 py-3 font-mono text-[12.5px] leading-[1.7]">
            {lines.map((ln, i) => (
              <div key={i} className="flex">
                <span className="w-9 shrink-0 select-none pr-3 text-right text-[#4b5650]">{i + 1}</span>
                <span>{ln.map(([k, v], j) => <span key={j} className={color[k]}>{v}</span>)}</span>
              </div>
            ))}
          </pre>
          <div className="border-t border-ide-line bg-ide-2 px-3 py-2.5 font-sans">
            <div className="flex items-center justify-between rounded border border-ide-line px-3 py-2">
              <span className="text-[12px] text-[#c9d1cb]">{t("exam.attemptN", { n: 2 })} · 14:32:08</span>
              <VerdictBadge verdict="ACCEPTED" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

const ROWS: { name: string; latin: string; cells: ("ok" | "ok1" | "fail2" | "pending" | "")[]; pts: number; verdict: VerdictCode }[] = [
  { name: "Айгерим С.", latin: "Aigerim S.", cells: ["ok", "ok", "ok1", ""], pts: 8, verdict: "ACCEPTED" },
  { name: "Бекзат Н.", latin: "Bekzat N.", cells: ["ok", "ok1", "pending", ""], pts: 5, verdict: "PENDING" },
  { name: "Дана К.", latin: "Dana K.", cells: ["ok1", "fail2", "", ""], pts: 2, verdict: "WRONG_ANSWER" },
  { name: "Тимур А.", latin: "Timur A.", cells: ["ok", "", "", ""], pts: 3, verdict: "COMPILATION_ERROR" },
];

export function MonitorPreview() {
  const t = useT();
  const { locale } = useI18n();
  return (
    <div className="overflow-hidden rounded-xl border border-line bg-card">
      <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
        <span className="text-[13px] font-semibold">{t("teacher.rooms.monitor")}</span>
        <Badge tone="outline">{t("common.sampleData")}</Badge>
      </div>
      <table className="w-full text-[12.5px]">
        <thead>
          <tr className="border-b border-line text-left text-[11px] uppercase tracking-wide text-muted">
            <th className="px-4 py-2 font-medium">{t("common.student")}</th>
            {["A", "B", "C", "D"].map((l) => <th key={l} className="px-2 py-2 text-center font-mono font-medium">{l}</th>)}
            <th className="px-3 py-2 text-right font-medium">{t("common.points")}</th>
            <th className="px-4 py-2 font-medium">{t("public.preview.last")}</th>
          </tr>
        </thead>
        <tbody>
          {ROWS.map((r) => (
            <tr key={r.name} className="border-b border-line last:border-0">
              <td className="px-4 py-2.5">
                <span className="mr-2 inline-block size-1.5 rounded-full bg-success align-middle" />
                {locale === "en" ? r.latin : r.name}
              </td>
              {r.cells.map((c, i) => (
                <td key={i} className="px-2 py-2.5 text-center font-mono">
                  {c === "ok" ? <span className="font-semibold text-success">+</span> : c === "ok1" ? <span className="font-semibold text-success">+1</span> : c === "fail2" ? <span className="text-error">−2</span> : c === "pending" ? <CircleDot className="mx-auto size-3 animate-pulse text-muted motion-reduce:animate-none" /> : <span className="text-line-strong">·</span>}
                </td>
              ))}
              <td className="px-3 py-2.5 text-right font-semibold tnum">{r.pts}</td>
              <td className="px-4 py-2.5"><VerdictBadge verdict={r.verdict} compact /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
