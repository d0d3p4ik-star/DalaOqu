"use client";
import { use } from "react";
import Link from "next/link";
import type { VerdictCode } from "@dalaoqu/shared";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { LoadingBlock, PageHeader, Stat } from "@/components/ui/misc";
import { BarChart } from "@/components/charts";
import { Table, THead, Th, Tr, Td } from "@/components/ui/table";
import { VerdictMix } from "@/components/teacher/verdict-mix";
import { useApi } from "@/lib/client/hooks";
import { useI18n } from "@/lib/i18n/client";
import { fmtDuration, fmtNum, fmtPercent } from "@/lib/format";

interface Data {
  assessment: { id: string; title: string; mode: string };
  participants: number;
  averagePercent: number | null;
  averageTimeSec: number | null;
  verdicts: Partial<Record<VerdictCode, number>>;
  problems: {
    assessmentProblemId: string;
    label: string;
    title: string;
    topic: string;
    difficulty: string;
    assigned: number;
    attempted: number;
    solved: number;
    solveRate: number | null;
    submissions: number;
    acceptanceRate: number | null;
    averageAttempts: number | null;
    averageAttemptsToSolve: number | null;
    averagePointsPercent: number | null;
  }[];
  commonCompileErrors: { message: string; count: number }[];
  scoreDistribution: { from: number; to: number; count: number }[];
  timeDistribution: { fromSec: number; toSec: number; count: number }[];
  summary: { completionRate: number | null; highest: number | null; lowest: number | null };
}

export default function AssessmentAnalytics({ params }: { params: Promise<{ assessmentId: string }> }) {
  const { assessmentId } = use(params);
  const { t } = useI18n();
  const { data } = useApi<Data>(`analytics/assessments/${assessmentId}`);
  if (!data) return <LoadingBlock />;
  return (
    <div>
      <PageHeader
        eyebrow={<Link href="/teacher/analytics" className="hover:text-ink">{t("nav.analytics")}</Link>}
        title={data.assessment.title}
        description={t("teacher.analytics.assessmentHint")}
      />
      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label={t("teacher.results.participants")} value={data.participants} />
        <Stat label={t("teacher.analytics.average")} value={fmtPercent(data.averagePercent)} />
        <Stat label={t("teacher.results.completion")} value={fmtPercent(data.summary.completionRate)} />
        <Stat label={t("teacher.analytics.avgTime")} value={data.averageTimeSec != null ? fmtDuration(data.averageTimeSec * 1000) : "—"} />
      </div>
      <Card className="mb-6">
        <CardHeader title={t("teacher.analytics.problemStats")} description={t("teacher.analytics.problemStatsHint")} />
        <Table>
          <THead>
            <tr>
              <Th>{t("common.problem")}</Th>
              <Th>{t("teacher.problems.topic")}</Th>
              <Th align="right">{t("teacher.analytics.solvedOf")}</Th>
              <Th align="right">{t("teacher.analytics.solveRate")}</Th>
              <Th align="right">{t("teacher.analytics.acceptance")}</Th>
              <Th align="right">{t("teacher.analytics.avgAttempts")}</Th>
              <Th align="right">{t("teacher.analytics.avgToSolve")}</Th>
            </tr>
          </THead>
          <tbody>
            {data.problems.map((p) => (
              <Tr key={p.assessmentProblemId}>
                <Td>
                  <span className="mr-1.5 font-mono font-medium">{p.label}</span>
                  {p.title}
                  <div className="text-[11.5px] text-muted">{t(`difficulty.${p.difficulty}`)}</div>
                </Td>
                <Td className="text-ink-2">{p.topic || "—"}</Td>
                <Td align="right" className="tnum">{p.solved}/{p.assigned}</Td>
                <Td align="right" className="tnum">{fmtPercent(p.solveRate)}</Td>
                <Td align="right" className="tnum">{fmtPercent(p.acceptanceRate)}</Td>
                <Td align="right" className="tnum">{fmtNum(p.averageAttempts, 1)}</Td>
                <Td align="right" className="tnum">{fmtNum(p.averageAttemptsToSolve, 1)}</Td>
              </Tr>
            ))}
          </tbody>
        </Table>
      </Card>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title={t("teacher.analytics.scoreDistribution")} />
          <CardBody>
            <BarChart data={data.scoreDistribution.map((b) => ({ label: `${b.from}–${b.to}%`, value: b.count }))} emptyLabel={t("teacher.analytics.noData")} />
          </CardBody>
        </Card>
        <Card>
          <CardHeader title={t("teacher.analytics.timeDistribution")} />
          <CardBody>
            <BarChart data={data.timeDistribution.map((b) => ({ label: `${Math.round(b.fromSec / 60)}–${Math.round(b.toSec / 60)}`, value: b.count, tone: "muted" }))} emptyLabel={t("teacher.analytics.noData")} />
            <p className="mt-2 text-center text-[11.5px] text-muted">{t("teacher.analytics.minutes")}</p>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title={t("teacher.analytics.verdicts")} />
          <CardBody>
            <VerdictMix verdicts={data.verdicts} />
          </CardBody>
        </Card>
        <Card>
          <CardHeader title={t("teacher.analytics.compileErrors")} description={t("teacher.analytics.compileErrorsHint")} />
          <CardBody>
            {data.commonCompileErrors.length === 0 ? (
              <p className="text-[13px] text-muted">{t("teacher.analytics.noCompileErrors")}</p>
            ) : (
              <ul className="space-y-2">
                {data.commonCompileErrors.map((e) => (
                  <li key={e.message} className="flex items-start justify-between gap-3">
                    <code className="min-w-0 break-words font-mono text-[12px] text-ink-2">{e.message}</code>
                    <span className="shrink-0 text-[12.5px] text-muted tnum">×{e.count}</span>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
