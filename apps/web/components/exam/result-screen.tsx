"use client";
import { motion } from "framer-motion";
import { Check, Clock, Hourglass, ListChecks, Send, Trophy } from "lucide-react";
import { Wordmark, Attribution } from "@/components/brand";
import { LocaleSwitch } from "@/components/locale-switch";
import { ButtonLink } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { LoadingBlock, ProgressBar } from "@/components/ui/misc";
import { useApi } from "@/lib/client/hooks";
import { useI18n } from "@/lib/i18n/client";
import { cx, fmtDuration } from "@/lib/format";
import type { ExamState } from "./types";

interface Result {
  assessment: { title: string; teacher: string; mode: "EXAM" | "PRACTICE" };
  displayName: string;
  totalPoints: number;
  maxPoints: number;
  solvedCount: number;
  problemCount: number;
  submissions: number;
  timeSpentSec: number;
  completed: boolean;
  roomEnded: boolean;
  pendingSubmissions: number;
  solutionsRevealed: boolean;
  problems: { label: string; title: string; maxPoints: number; points: number; solved: boolean; attempts: number; solutionNotes?: string | null }[];
}

/** Encouraging message by result band. Messages are localized (ru/kk); no correct answers are shown. */
function band(ratio: number): "high" | "average" | "low" {
  if (ratio >= 0.75) return "high";
  if (ratio >= 0.4) return "average";
  return "low";
}

export function ResultScreen({ state }: { state: ExamState }) {
  const { t } = useI18n();
  const { data } = useApi<Result>("exam/result", { pollMs: 3000 });
  const showBoard = state.assessment.leaderboard !== "HIDDEN" && state.room.status === "ENDED";
  const { data: board } = useApi<{ rank: number; displayName: string; totalPoints: number; solved: number; isMe: boolean }[]>(showBoard ? "exam/leaderboard" : null);

  if (!data) return <LoadingBlock />;
  const ratio = data.maxPoints > 0 ? data.totalPoints / data.maxPoints : 0;
  const b = band(ratio);
  const stats = [
    { icon: Trophy, label: t("exam.result.points"), value: `${data.totalPoints} / ${data.maxPoints}` },
    { icon: Check, label: t("exam.result.solved"), value: `${data.solvedCount} / ${data.problemCount}` },
    { icon: Send, label: t("exam.result.submissions"), value: data.submissions },
    { icon: Clock, label: t("exam.result.time"), value: fmtDuration(data.timeSpentSec * 1000) },
  ];

  return (
    <div className="flex min-h-screen flex-col">
      <header className="flex items-center justify-between px-6 py-5">
        <Wordmark href={null} />
        <LocaleSwitch />
      </header>
      <main className="flex flex-1 justify-center px-6 pb-16 pt-[4vh]">
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35 }} className="w-full max-w-2xl">
          <div className="mb-1 flex items-center gap-2">
            <Badge tone="outline">{data.roomEnded ? t("exam.result.ended") : t("exam.result.finished")}</Badge>
            {data.assessment.mode === "PRACTICE" && <Badge tone="outline">{t("exam.result.practice")}</Badge>}
          </div>
          <h1 className="text-[26px] font-semibold tracking-[-0.02em]">{data.assessment.title}</h1>
          <p className="mt-1 text-[14px] text-muted">{data.displayName} · {data.assessment.teacher}</p>

          <section className="mt-6 rounded-xl border border-line bg-card p-6">
            <div className="flex items-end justify-between gap-4">
              <div>
                <div className="text-[13px] text-muted">{t("exam.result.total")}</div>
                <div className="mt-1 text-[44px] font-semibold leading-none tracking-[-0.03em] tnum">
                  {data.totalPoints}
                  <span className="text-[22px] font-normal text-muted"> / {data.maxPoints}</span>
                </div>
              </div>
              <div className="text-right text-[13px] text-muted">{Math.round(ratio * 100)}%</div>
            </div>
            <ProgressBar className="mt-4 h-2" value={ratio} />
            <p className="mt-5 text-[15px] leading-relaxed text-ink">{t(`exam.result.message.${b}`)}</p>
            <p className="mt-2 text-[13.5px] leading-relaxed text-muted">{t("exam.result.message.general")}</p>
          </section>

          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {stats.map((s) => (
              <div key={s.label} className="rounded-lg border border-line bg-card px-4 py-3">
                <s.icon className="mb-1.5 size-4 text-muted" />
                <div className="text-[12px] text-muted">{s.label}</div>
                <div className="text-[16px] font-semibold tnum">{s.value}</div>
              </div>
            ))}
          </div>

          {data.pendingSubmissions > 0 && (
            <div className="mt-4 flex items-center gap-2 rounded-lg border border-line bg-[#fafaf7] px-4 py-3 text-[13px] text-ink-2">
              <Hourglass className="size-4 text-muted" />
              {t("exam.result.pending", { count: data.pendingSubmissions })}
            </div>
          )}

          <section className="mt-6 rounded-lg border border-line bg-card">
            <h2 className="flex items-center gap-2 border-b border-line px-5 py-3 text-[14px] font-semibold"><ListChecks className="size-4 text-muted" />{t("exam.result.byProblem")}</h2>
            <ul className="divide-y divide-line">
              {data.problems.map((p) => (
                <li key={p.label} className="px-5 py-3">
                  <div className="flex items-center justify-between gap-3 text-[13.5px]">
                    <span className="min-w-0 truncate"><span className="mr-2 font-mono text-muted">{p.label}</span>{p.title}</span>
                    <span className={cx("shrink-0 tnum", p.solved ? "text-success" : "text-muted")}>
                      {p.points} / {p.maxPoints}
                      <span className="ml-2 text-[12px] text-muted">{t("exam.result.attempts", { n: p.attempts })}</span>
                    </span>
                  </div>
                  {data.solutionsRevealed && p.solutionNotes && (
                    <div className="mt-2 rounded-md bg-[#fafaf7] px-3 py-2 text-[13px] leading-relaxed text-ink-2">
                      <div className="mb-0.5 text-[11.5px] font-medium uppercase tracking-wide text-muted">{t("exam.result.solutionNotes")}</div>
                      <div className="whitespace-pre-wrap">{p.solutionNotes}</div>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </section>
          <p className="mt-3 text-[12.5px] text-muted">{t("exam.result.privacyNote")}</p>

          {showBoard && board && board.length > 0 && (
            <section className="mt-6 rounded-lg border border-line bg-card">
              <h2 className="border-b border-line px-5 py-3 text-[14px] font-semibold">{t("exam.result.leaderboard")}</h2>
              <ol className="divide-y divide-line">
                {board.slice(0, 20).map((r) => (
                  <li key={r.rank} className={cx("flex items-center justify-between px-5 py-2 text-[13.5px]", r.isMe && "bg-accent-soft")}>
                    <span><span className="mr-3 inline-block w-5 text-right text-muted tnum">{r.rank}</span>{r.displayName}</span>
                    <span className="tnum">{r.totalPoints}</span>
                  </li>
                ))}
              </ol>
            </section>
          )}

          <div className="mt-8 flex justify-center">
            <ButtonLink href="/" variant="secondary">{t("exam.result.home")}</ButtonLink>
          </div>
        </motion.div>
      </main>
      <footer className="pb-6 text-center">
        <Attribution className="justify-center" />
      </footer>
    </div>
  );
}
