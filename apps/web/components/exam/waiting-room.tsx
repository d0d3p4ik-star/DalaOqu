"use client";
import { motion } from "framer-motion";
import { Clock, Code2, ListOrdered, LogOut, Repeat, User, Wifi, WifiOff } from "lucide-react";
import { useRouter } from "next/navigation";
import { Wordmark, Attribution } from "@/components/brand";
import { LocaleSwitch } from "@/components/locale-switch";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { api } from "@/lib/client/api";
import { useI18n } from "@/lib/i18n/client";
import { fmtTime } from "@/lib/format";
import type { ExamState } from "./types";

export function WaitingRoom({ state, offline }: { state: ExamState; offline: boolean }) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const a = state.assessment;
  const leave = async () => {
    try {
      await api(`rooms/${state.room.id}/leave`, { body: {} });
    } finally {
      router.replace("/join");
    }
  };
  const items = [
    { icon: Code2, label: t("exam.language"), value: t(`lang.${a.language}`) },
    { icon: Clock, label: t("exam.duration"), value: a.durationMinutes ? `${a.durationMinutes} ${t("common.min")}` : t("exam.untimed") },
    { icon: ListOrdered, label: t("exam.problems"), value: a.problemCount },
    { icon: Repeat, label: t("exam.attempts"), value: a.attemptsPerProblem ?? t("common.unlimited") },
  ];
  return (
    <div className="flex min-h-screen flex-col">
      <header className="flex items-center justify-between px-6 py-5">
        <Wordmark href={null} />
        <LocaleSwitch />
      </header>
      <main className="flex flex-1 items-start justify-center px-6 pb-16 pt-[6vh]">
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="w-full max-w-xl">
          <div className="mb-2 flex items-center gap-2">
            <Badge tone="accent" dot>{t("exam.waiting.badge")}</Badge>
            <span className="font-mono text-[12.5px] text-muted">{state.room.code}</span>
          </div>
          <h1 className="text-[26px] font-semibold tracking-[-0.02em]">{a.title}</h1>
          <p className="mt-1 text-[14px] text-muted">{t("exam.waiting.teacher", { name: a.teacher })}</p>
          {a.description && <p className="mt-4 whitespace-pre-wrap text-[14px] leading-relaxed text-ink-2">{a.description}</p>}

          <div className="mt-6 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-4">
            {items.map((it) => (
              <div key={it.label} className="bg-card px-4 py-3">
                <it.icon className="mb-1.5 size-4 text-muted" />
                <div className="text-[12px] text-muted">{it.label}</div>
                <div className="text-[15px] font-semibold">{it.value}</div>
              </div>
            ))}
          </div>

          <div className="mt-6 rounded-lg border border-line bg-card p-5">
            <div className="flex items-center gap-3">
              <span className="relative flex size-2.5">
                <span className="absolute inline-flex size-full animate-ping rounded-full bg-accent/50 motion-reduce:hidden" />
                <span className="relative inline-flex size-2.5 rounded-full bg-accent" />
              </span>
              <div className="text-[14px] font-medium">
                {state.room.scheduledStartAt ? t("exam.waiting.scheduled", { time: fmtTime(state.room.scheduledStartAt, locale) }) : t("exam.waiting.title")}
              </div>
            </div>
            <p className="mt-2 text-[13px] text-muted">{t("exam.waiting.text")}</p>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4 text-[13px]">
              <span className="inline-flex items-center gap-2 text-ink-2">
                <User className="size-4 text-muted" />
                {state.participant.displayName} · #{state.participant.number}
              </span>
              <span className={offline ? "inline-flex items-center gap-1.5 text-error" : "inline-flex items-center gap-1.5 text-success"}>
                {offline ? <WifiOff className="size-4" /> : <Wifi className="size-4" />}
                {offline ? t("exam.connection.offline") : t("exam.connection.online")}
              </span>
            </div>
          </div>
          {(a.security.fullscreen || a.security.trackFocus) && <p className="mt-4 text-[12.5px] text-muted">{t("exam.waiting.integrityNote")}</p>}
          <div className="mt-6">
            <Button variant="ghost" size="sm" icon={<LogOut className="size-4" />} onClick={leave}>{t("exam.waiting.leave")}</Button>
          </div>
        </motion.div>
      </main>
      <footer className="pb-6 text-center">
        <Attribution className="justify-center" />
      </footer>
    </div>
  );
}
