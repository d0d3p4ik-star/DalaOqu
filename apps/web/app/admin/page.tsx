"use client";
import Link from "next/link";
import { ArrowUpRight, Building2 } from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { EmptyState, LoadingBlock, PageHeader, Stat } from "@/components/ui/misc";
import { ButtonLink } from "@/components/ui/button";
import { BarChart } from "@/components/charts";
import { useApi } from "@/lib/client/hooks";
import { useI18n } from "@/lib/i18n/client";
import { fmtDateTime, fmtNum } from "@/lib/format";
import { auditLabel } from "./audit-label";

interface Overview {
  schools: { total: number; active: number; suspended: number; pending: number; expired: number };
  teachers: { total: number; suspended: number };
  students: { roster: number; examParticipants: number };
  activeAssessments: number;
  liveRooms: number;
  totalSubmissions: number;
  submissionsByDay: { day: string; count: number }[];
  recentActivity: { id: string; action: string; actor: string | null; targetType: string | null; createdAt: string }[];
}

export default function AdminOverview() {
  const { t, locale } = useI18n();
  const { data } = useApi<Overview>("admin/overview", { pollMs: 30000 });
  if (!data) return <LoadingBlock />;

  const days: { label: string; value: number }[] = [];
  for (let i = 13; i >= 0; i--) {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - i);
    const hit = data.submissionsByDay.find((r) => new Date(r.day).toDateString() === d.toDateString());
    days.push({ label: d.toLocaleDateString(locale === "kk" ? "kk-KZ" : locale === "en" ? "en-GB" : "ru-RU", { day: "2-digit" }), value: hit?.count ?? 0 });
  }

  return (
    <div>
      <PageHeader
        eyebrow={t("nav.controlCenter")}
        title={t("admin.overview.title")}
        description={t("admin.overview.subtitle")}
        actions={<ButtonLink href="/admin/schools?new=1" icon={<Building2 className="size-4" />}>{t("admin.schools.new")}</ButtonLink>}
      />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label={t("admin.overview.totalSchools")} value={fmtNum(data.schools.total)} hint={t("admin.overview.schoolsHint", { pending: data.schools.pending, expired: data.schools.expired })} />
        <Stat label={t("admin.overview.activeSchools")} value={fmtNum(data.schools.active)} tone="accent" />
        <Stat label={t("admin.overview.suspendedSchools")} value={fmtNum(data.schools.suspended)} tone={data.schools.suspended ? "warning" : "default"} />
        <Stat label={t("admin.overview.totalTeachers")} value={fmtNum(data.teachers.total)} hint={data.teachers.suspended ? t("admin.overview.teachersSuspended", { n: data.teachers.suspended }) : undefined} />
        <Stat label={t("admin.overview.totalStudents")} value={fmtNum(data.students.roster)} hint={t("admin.overview.participantsHint", { n: data.students.examParticipants })} />
        <Stat label={t("admin.overview.activeAssessments")} value={fmtNum(data.activeAssessments)} />
        <Stat label={t("admin.overview.liveRooms")} value={fmtNum(data.liveRooms)} />
        <Stat label={t("admin.overview.totalSubmissions")} value={fmtNum(data.totalSubmissions)} />
      </div>
      <div className="mt-5 grid gap-5 lg:grid-cols-[1.25fr_1fr]">
        <Card>
          <CardHeader title={t("admin.overview.submissionsChart")} description={t("admin.overview.submissionsChartHint")} />
          <CardBody>
            <BarChart data={days} emptyLabel={t("admin.overview.noSubmissions")} />
          </CardBody>
        </Card>
        <Card>
          <CardHeader
            title={t("admin.overview.recentActivity")}
            actions={
              <Link href="/admin/audit" className="inline-flex items-center gap-1 text-[12.5px] text-accent hover:underline">
                {t("nav.auditLogs")} <ArrowUpRight className="size-3.5" />
              </Link>
            }
          />
          {data.recentActivity.length === 0 ? (
            <EmptyState title={t("admin.overview.noActivity")} />
          ) : (
            <ul className="divide-y divide-line">
              {data.recentActivity.map((a) => (
                <li key={a.id} className="flex items-baseline justify-between gap-4 px-5 py-2.5 text-[13px]">
                  <div className="min-w-0">
                    <div className="truncate text-ink">{auditLabel(t, a.action)}</div>
                    <div className="truncate text-[12px] text-muted">{a.actor ?? "—"}</div>
                  </div>
                  <div className="shrink-0 text-[12px] text-muted tnum">{fmtDateTime(a.createdAt, locale)}</div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
