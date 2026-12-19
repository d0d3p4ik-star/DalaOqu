"use client";
import { useState } from "react";
import Link from "next/link";
import { Search } from "lucide-react";
import type { VerdictCode } from "@dalaoqu/shared";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/form";
import { LoadingBlock, PageHeader, Stat } from "@/components/ui/misc";
import { BarChart, HBarList } from "@/components/charts";
import { Table, THead, Th, Tr, Td } from "@/components/ui/table";
import { useApi, useDebounced } from "@/lib/client/hooks";
import { VerdictMix } from "@/components/teacher/verdict-mix";
import { useI18n } from "@/lib/i18n/client";
import { fmtPercent } from "@/lib/format";

interface Overview {
  assessments: number;
  results: number;
  averagePercent: number | null;
  completionByAssessment: { assessmentId: string; title: string; participants: number; averagePercent: number }[];
  verdicts: Partial<Record<VerdictCode, number>>;
  topics: { topic: string; assigned: number; attempted: number; solved: number; solveRate: number | null; averagePointsPercent: number | null }[];
}

export default function AnalyticsPage() {
  const { t } = useI18n();
  const { data } = useApi<Overview>("analytics/overview");
  const [q, setQ] = useState("");
  const dq = useDebounced(q);
  const { data: students } = useApi<{ id: string; fullName: string; studentCode: string | null; classes: { name: string }[]; examsTaken: number }[]>(`teacher/students${dq ? `?q=${encodeURIComponent(dq)}` : ""}`);

  if (!data) return <LoadingBlock />;
  return (
    <div>
      <PageHeader title={t("teacher.analytics.title")} description={t("teacher.analytics.subtitle")} />
      <div className="mb-6 grid grid-cols-3 gap-3">
        <Stat label={t("teacher.analytics.assessments")} value={data.assessments} />
        <Stat label={t("teacher.analytics.results")} value={data.results} />
        <Stat label={t("teacher.analytics.average")} value={fmtPercent(data.averagePercent)} />
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title={t("teacher.analytics.byAssessment")} description={t("teacher.analytics.byAssessmentHint")} />
          <CardBody>
            <BarChart data={data.completionByAssessment.map((a) => ({ label: a.title, value: Math.round(a.averagePercent * 100) }))} format={(v) => `${v}%`} emptyLabel={t("teacher.analytics.noData")} />
            {data.completionByAssessment.length > 0 && (
              <ul className="mt-4 space-y-1 text-[12.5px]">
                {data.completionByAssessment.map((a) => (
                  <li key={a.assessmentId}>
                    <Link className="hover:underline" href={`/teacher/analytics/assessments/${a.assessmentId}`}>{a.title}</Link>
                    <span className="text-muted"> · {t("teacher.analytics.participantsN", { count: a.participants })}</span>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title={t("teacher.analytics.verdicts")} />
          <CardBody>
            <VerdictMix verdicts={data.verdicts} />
          </CardBody>
        </Card>
        <Card>
          <CardHeader title={t("teacher.analytics.topics")} description={t("teacher.analytics.topicsHint")} />
          <CardBody>
            {data.topics.length === 0 ? (
              <p className="text-[13px] text-muted">{t("teacher.analytics.noData")}</p>
            ) : (
              <HBarList max={1} format={(v) => fmtPercent(v)} items={data.topics.map((tp) => ({ label: tp.topic, value: tp.solveRate ?? 0, hint: `· ${tp.solved}/${tp.assigned}`, tone: (tp.solveRate ?? 0) < 0.4 ? "warning" : "accent" }))} />
            )}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title={t("teacher.analytics.students")} description={t("teacher.analytics.studentsHint")} />
          <div className="border-b border-line p-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-muted" />
              <Input className="pl-8" placeholder={t("teacher.submissions.searchStudent")} value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
          </div>
          {!students ? (
            <LoadingBlock />
          ) : students.length === 0 ? (
            <p className="px-5 py-6 text-center text-[13px] text-muted">{t("teacher.analytics.noStudents")}</p>
          ) : (
            <div className="max-h-80 overflow-y-auto">
              <Table>
                <THead>
                  <tr>
                    <Th>{t("common.student")}</Th>
                    <Th>{t("nav.classes")}</Th>
                    <Th align="right">{t("teacher.classes.exams")}</Th>
                  </tr>
                </THead>
                <tbody>
                  {students.map((s) => (
                    <Tr key={s.id}>
                      <Td><Link className="font-medium hover:underline" href={`/teacher/analytics/students/${s.id}`}>{s.fullName}</Link></Td>
                      <Td className="text-ink-2">{s.classes.map((c) => c.name).join(", ") || "—"}</Td>
                      <Td align="right" className="tnum">{s.examsTaken}</Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
