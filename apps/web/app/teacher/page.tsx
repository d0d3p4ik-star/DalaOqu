"use client";
import Link from "next/link";
import { ArrowRight, ClipboardList, FilePlus2, MonitorPlay, SquarePen } from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { ButtonLink } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/badge";
import { EmptyState, LoadingBlock, PageHeader, Stat } from "@/components/ui/misc";
import { BarChart } from "@/components/charts";
import { JudgeStatus } from "@/components/teacher/judge-status";
import { useApi } from "@/lib/client/hooks";
import { useI18n } from "@/lib/i18n/client";
import { fmtDateTime, fmtNum, fmtPercent } from "@/lib/format";
import { activityLabel } from "@/lib/client/activity";

interface Dashboard {
  totals: { assessments: number; activeRooms: number; students: number; completedExams: number; results: number; averagePercent: number | null; problems: number };
  activeRooms: { id: string; code: string; status: string; title: string; participants: number }[];
  performance: { assessmentId: string; title: string; averagePercent: number; participants: number }[];
  activity: { id: string; type: string; metadata: Record<string, unknown>; createdAt: string; entityType: string | null; entityId: string | null }[];
}

export default function TeacherOverview() {
  const { t, locale } = useI18n();
  const { data } = useApi<Dashboard>("teacher/dashboard", { pollMs: 15000 });

  return (
    <div>
      <PageHeader
        title={t("teacher.overview.title")}
        description={t("teacher.overview.subtitle")}
        actions={
          <>
            <ButtonLink href="/teacher/problems/new" variant="secondary" icon={<SquarePen className="size-4" />}>{t("nav.problemCreator")}</ButtonLink>
            <ButtonLink href="/teacher/assessments/new" icon={<FilePlus2 className="size-4" />}>{t("nav.createAssessment")}</ButtonLink>
          </>
        }
      />
      {!data ? (
        <LoadingBlock />
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <Stat label={t("teacher.overview.assessments")} value={fmtNum(data.totals.assessments)} />
            <Stat label={t("teacher.overview.activeRooms")} value={fmtNum(data.totals.activeRooms)} tone={data.totals.activeRooms ? "accent" : "default"} />
            <Stat label={t("teacher.overview.students")} value={fmtNum(data.totals.students)} />
            <Stat label={t("teacher.overview.completed")} value={fmtNum(data.totals.completedExams)} />
            <Stat label={t("teacher.overview.average")} value={fmtPercent(data.totals.averagePercent)} hint={t("teacher.overview.averageHint", { count: data.totals.results })} />
          </div>

          <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
            <Card>
              <CardHeader title={t("teacher.overview.performance")} description={t("teacher.overview.performanceHint")} />
              <CardBody>
                <BarChart
                  data={data.performance.map((p) => ({ label: p.title, value: Math.round(p.averagePercent * 100) }))}
                  format={(v) => `${v}%`}
                  emptyLabel={t("teacher.overview.noResults")}
                />
              </CardBody>
            </Card>
            <Card>
              <CardHeader title={t("teacher.overview.liveNow")} actions={<JudgeStatus compact />} />
              {data.activeRooms.length === 0 ? (
                <EmptyState
                  icon={<MonitorPlay className="size-5" />}
                  title={t("teacher.overview.noRooms")}
                  description={t("teacher.overview.noRoomsHint")}
                  action={<ButtonLink href="/teacher/assessments" variant="secondary" size="sm">{t("nav.assessments")}</ButtonLink>}
                />
              ) : (
                <ul className="divide-y divide-line">
                  {data.activeRooms.map((r) => (
                    <li key={r.id}>
                      <Link href={`/teacher/rooms/${r.id}`} className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-[#fafaf7]">
                        <div className="min-w-0">
                          <div className="truncate text-[13.5px] font-medium">{r.title}</div>
                          <div className="font-mono text-[12px] text-muted">{r.code} · {t("teacher.rooms.participantsCount", { count: r.participants })}</div>
                        </div>
                        <StatusBadge status={r.status} />
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>

          <Card>
            <CardHeader title={t("teacher.overview.activity")} />
            {data.activity.length === 0 ? (
              <EmptyState
                icon={<ClipboardList className="size-5" />}
                title={t("teacher.overview.noActivity")}
                description={t("teacher.overview.gettingStarted")}
                action={<ButtonLink href="/teacher/problems/new" size="sm" icon={<ArrowRight className="size-4" />}>{t("teacher.overview.firstProblem")}</ButtonLink>}
              />
            ) : (
              <ul className="divide-y divide-line">
                {data.activity.map((a) => (
                  <li key={a.id} className="flex items-center justify-between gap-4 px-5 py-2.5 text-[13.5px]">
                    <span className="min-w-0 truncate text-ink-2">{activityLabel(t, a)}</span>
                    <span className="shrink-0 text-[12.5px] text-muted">{fmtDateTime(a.createdAt, locale)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
