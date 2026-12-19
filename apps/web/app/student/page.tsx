"use client";
import Link from "next/link";
import { ArrowRight, BookOpen } from "lucide-react";
import { Card, CardHeader } from "@/components/ui/card";
import { ButtonLink } from "@/components/ui/button";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { EmptyState, LoadingBlock, PageHeader, Stat } from "@/components/ui/misc";
import { useApi } from "@/lib/client/hooks";
import { useI18n } from "@/lib/i18n/client";
import { fmtDate, fmtPercent } from "@/lib/format";

interface Dash {
  student: { fullName: string; studentCode: string | null; school: string | null };
  stats: { examsTaken: number; practiceSessions: number; averagePercent: number | null; solvedProblems: number };
  upcoming: { id: string; title: string; mode: string; language: string; durationMinutes: number; teacher: string; openRoom: { id: string; code: string; status: string } | null; availableFrom: string | null }[];
  recent: { participantId: string; joinedAt: string; roomStatus: string; assessment: { id: string; title: string; mode: string }; result: { totalPoints: number; maxPoints: number; solvedCount: number; problemCount: number } | null }[];
}

export default function StudentDashboard() {
  const { t, locale } = useI18n();
  const { data } = useApi<Dash>("student/dashboard", { pollMs: 15000 });
  if (!data) return <LoadingBlock />;
  return (
    <div>
      <PageHeader
        title={t("student.dashboard.title", { name: data.student.fullName.split(" ")[0] ?? "" })}
        description={data.student.school ?? undefined}
        actions={<ButtonLink href="/join" icon={<ArrowRight className="size-4" />}>{t("student.dashboard.joinRoom")}</ButtonLink>}
      />
      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label={t("student.dashboard.exams")} value={data.stats.examsTaken} />
        <Stat label={t("student.dashboard.average")} value={fmtPercent(data.stats.averagePercent)} />
        <Stat label={t("student.dashboard.solved")} value={data.stats.solvedProblems} />
        <Stat label={t("student.dashboard.practice")} value={data.stats.practiceSessions} />
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title={t("student.dashboard.upcoming")} description={t("student.dashboard.upcomingHint")} />
          {data.upcoming.length === 0 ? (
            <EmptyState icon={<BookOpen className="size-5" />} title={t("student.dashboard.noUpcoming")} />
          ) : (
            <ul className="divide-y divide-line">
              {data.upcoming.map((a) => (
                <li key={a.id} className="flex items-center justify-between gap-3 px-5 py-3">
                  <div className="min-w-0">
                    <div className="truncate text-[13.5px] font-medium">{a.title}</div>
                    <div className="text-[12px] text-muted">
                      {a.teacher} · {t(`lang.${a.language}`)} · {a.durationMinutes ? `${a.durationMinutes} ${t("common.min")}` : t("exam.untimed")}
                      {a.mode === "PRACTICE" && ` · ${t("teacher.assessments.modePractice")}`}
                    </div>
                  </div>
                  {a.openRoom ? (
                    <ButtonLink size="sm" href={`/join?code=${a.openRoom.code}`}>{t("student.dashboard.enter")}</ButtonLink>
                  ) : (
                    <span className="text-[12px] text-muted">{a.availableFrom ? fmtDate(a.availableFrom, locale) : t("student.dashboard.notOpen")}</span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card>
          <CardHeader title={t("student.dashboard.recent")} actions={<ButtonLink size="sm" variant="ghost" href="/student/exams">{t("common.open")}</ButtonLink>} />
          {data.recent.length === 0 ? (
            <EmptyState title={t("student.dashboard.noRecent")} description={t("student.dashboard.noRecentHint")} />
          ) : (
            <ul className="divide-y divide-line">
              {data.recent.map((r) => (
                <li key={r.participantId}>
                  <Link href={`/student/exams/${r.assessment.id}`} className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-[#fafaf7]">
                    <div className="min-w-0">
                      <div className="truncate text-[13.5px] font-medium">
                        {r.assessment.title}
                        {r.assessment.mode === "PRACTICE" && <Badge tone="outline" className="ml-2">{t("teacher.assessments.modePractice")}</Badge>}
                      </div>
                      <div className="text-[12px] text-muted">{fmtDate(r.joinedAt, locale)}</div>
                    </div>
                    {r.result ? (
                      <span className="shrink-0 text-[13.5px] font-semibold tnum">{r.result.totalPoints} <span className="font-normal text-muted">/ {r.result.maxPoints}</span></span>
                    ) : (
                      <StatusBadge status={r.roomStatus} />
                    )}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
