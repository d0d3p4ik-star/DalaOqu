"use client";
import { use } from "react";
import Link from "next/link";
import type { VerdictCode } from "@dalaoqu/shared";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { EmptyState, LoadingBlock, PageHeader, Stat } from "@/components/ui/misc";
import { BarChart, HBarList } from "@/components/charts";
import { Table, THead, Th, Tr, Td } from "@/components/ui/table";
import { VerdictMix } from "@/components/teacher/verdict-mix";
import { useApi, useErrorText } from "@/lib/client/hooks";
import { useI18n } from "@/lib/i18n/client";
import { fmtDate, fmtPercent } from "@/lib/format";

interface Topic {
  topic: string;
  assigned: number;
  solved: number;
  solveRate: number | null;
}
interface Data {
  student: { id: string; fullName: string; studentCode: string | null };
  exams: number;
  averagePercent: number | null;
  solvedProblems: number;
  verdicts: Partial<Record<VerdictCode, number>>;
  progress: { participantId: string; date: string; assessmentId: string; title: string; mode: string; roomCode: string; totalPoints: number | null; maxPoints: number | null; percent: number | null; solved: number | null; submissions: number }[];
  strengths: Topic[];
  needsImprovement: Topic[];
  topics: Topic[];
}

export default function StudentAnalytics({ params }: { params: Promise<{ studentId: string }> }) {
  const { studentId } = use(params);
  const { t, locale } = useI18n();
  const errText = useErrorText();
  const { data, error } = useApi<Data>(`analytics/students/${studentId}`);
  if (error) return <EmptyState title={errText(error)} />;
  if (!data) return <LoadingBlock />;
  const official = data.progress.filter((p) => p.mode === "EXAM" && p.percent != null);
  return (
    <div>
      <PageHeader
        eyebrow={<Link href="/teacher/analytics" className="hover:text-ink">{t("nav.analytics")}</Link>}
        title={data.student.fullName}
        description={data.student.studentCode ?? undefined}
      />
      <div className="mb-6 grid grid-cols-3 gap-3">
        <Stat label={t("teacher.analytics.exams")} value={data.exams} />
        <Stat label={t("teacher.analytics.average")} value={fmtPercent(data.averagePercent)} />
        <Stat label={t("teacher.analytics.solvedProblems")} value={data.solvedProblems} />
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title={t("teacher.analytics.progress")} />
          <CardBody>
            <BarChart data={official.map((p) => ({ label: fmtDate(p.date, locale), value: Math.round((p.percent ?? 0) * 100) }))} format={(v) => `${v}%`} emptyLabel={t("teacher.analytics.noData")} />
          </CardBody>
        </Card>
        <Card>
          <CardHeader title={t("teacher.analytics.verdicts")} />
          <CardBody>
            <VerdictMix verdicts={data.verdicts} />
          </CardBody>
        </Card>
        <Card>
          <CardHeader title={t("teacher.analytics.strengths")} />
          <CardBody>
            {data.strengths.length ? (
              <HBarList max={1} format={(v) => fmtPercent(v)} items={data.strengths.map((s) => ({ label: s.topic, value: s.solveRate ?? 0, hint: `· ${s.solved}/${s.assigned}` }))} />
            ) : (
              <p className="text-[13px] text-muted">{t("teacher.analytics.noData")}</p>
            )}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title={t("teacher.analytics.needsImprovement")} />
          <CardBody>
            {data.needsImprovement.length ? (
              <HBarList max={1} format={(v) => fmtPercent(v)} items={data.needsImprovement.map((s) => ({ label: s.topic, value: s.solveRate ?? 0, hint: `· ${s.solved}/${s.assigned}`, tone: "warning" }))} />
            ) : (
              <p className="text-[13px] text-muted">{t("teacher.analytics.noWeakTopics")}</p>
            )}
          </CardBody>
        </Card>
      </div>
      <Card className="mt-6">
        <CardHeader title={t("teacher.analytics.history")} />
        {data.progress.length === 0 ? (
          <EmptyState title={t("teacher.analytics.noData")} />
        ) : (
          <Table>
            <THead>
              <tr>
                <Th>{t("common.date")}</Th>
                <Th>{t("common.assessment")}</Th>
                <Th align="right">{t("common.points")}</Th>
                <Th align="right">%</Th>
                <Th align="right">{t("teacher.rooms.solved")}</Th>
                <Th align="right">{t("nav.submissions")}</Th>
              </tr>
            </THead>
            <tbody>
              {[...data.progress].reverse().map((p) => (
                <Tr key={p.participantId}>
                  <Td className="text-ink-2">{fmtDate(p.date, locale)}</Td>
                  <Td>
                    <Link className="hover:underline" href={`/teacher/submissions?assessment=${p.assessmentId}&participant=${p.participantId}`}>{p.title}</Link>
                    {p.mode === "PRACTICE" && <Badge tone="outline" className="ml-2">{t("teacher.assessments.modePractice")}</Badge>}
                  </Td>
                  <Td align="right" className="tnum">{p.totalPoints ?? "—"}{p.maxPoints != null && <span className="text-muted"> / {p.maxPoints}</span>}</Td>
                  <Td align="right" className="tnum">{fmtPercent(p.percent)}</Td>
                  <Td align="right" className="tnum">{p.solved ?? "—"}</Td>
                  <Td align="right" className="tnum">{p.submissions}</Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </div>
  );
}
