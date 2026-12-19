"use client";
import { Suspense, use } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import type { VerdictCode } from "@dalaoqu/shared";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge, VerdictBadge } from "@/components/ui/badge";
import { DefinitionList, EmptyState, LoadingBlock, PageHeader } from "@/components/ui/misc";
import { Table, THead, Th, Tr, Td } from "@/components/ui/table";
import { CodeEditor } from "@/components/code/code-editor";
import { useApi, useErrorText } from "@/lib/client/hooks";
import { useI18n } from "@/lib/i18n/client";
import { fmtDateTime } from "@/lib/format";

interface Detail {
  id: string;
  createdAt: string;
  judgedAt: string | null;
  language: "CPP" | "PYTHON";
  verdict: VerdictCode;
  points: number;
  timeMs: number | null;
  memoryKb: number | null;
  attemptNumber: number;
  testsPassed: number;
  testsTotal: number;
  sourceCode: string;
  compileOutput: string | null;
  runtimeError: string | null;
  isAuto: boolean;
  attemptRefunded: boolean;
  roomId: string;
  participant: { id: string; number: number; displayName: string; student: { studentCode: string | null; fullName: string } | null };
  problem: { assessmentProblemId: string; position: number; points: number; id: string; title: string };
  tests: { order: number; isSample: boolean; verdict: VerdictCode; timeMs: number | null; memoryKb: number | null }[];
  judge: { status: string; lastError: string | null; dispatchAttempts: number } | null;
}

function SubmissionDetail({ submissionId }: { submissionId: string }) {
  const { t, locale } = useI18n();
  const errText = useErrorText();
  const sp = useSearchParams();
  const assessment = sp.get("assessment");
  const { data, error } = useApi<Detail>(assessment ? `assessments/${assessment}/submissions/${submissionId}` : `submissions/${submissionId}`, {
    pollMs: 3000,
  });
  if (error) return <EmptyState title={errText(error)} />;
  if (!data) return <LoadingBlock />;
  const monitorHref = `/teacher/submissions?assessment=${assessment ?? ""}&participant=${data.participant.id}`;

  return (
    <div>
      <PageHeader
        eyebrow={<Link href={`/teacher/submissions?assessment=${assessment ?? ""}`} className="hover:text-ink">{t("nav.submissions")}</Link>}
        title={
          <span className="flex flex-wrap items-center gap-2">
            {t("teacher.submissions.detailTitle", { id: data.id.slice(-7) })}
            <VerdictBadge verdict={data.verdict} />
            {data.isAuto && <Badge tone="outline">{t("teacher.submissions.auto")}</Badge>}
            {data.attemptRefunded && <Badge tone="outline">{t("teacher.submissions.refunded")}</Badge>}
          </span>
        }
        description={`${data.participant.displayName} · ${data.problem.title}`}
      />
      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="min-w-0 space-y-6">
          <Card className="overflow-hidden">
            <CardHeader title={t("teacher.submissions.source")} description={data.language === "CPP" ? "C++17 (g++)" : "Python 3"} />
            <CodeEditor value={data.sourceCode} onChange={() => {}} language={data.language} readOnly height={Math.min(560, 40 + data.sourceCode.split("\n").length * 21)} />
          </Card>
          {data.compileOutput && (
            <Card>
              <CardHeader title={data.verdict === "COMPILATION_ERROR" ? t("teacher.submissions.compileErrors") : t("teacher.submissions.compilerWarnings")} />
              <pre className="max-h-72 overflow-auto bg-ide px-5 py-4 font-mono text-[12.5px] leading-relaxed text-[#f0c9a8]">{data.compileOutput}</pre>
            </Card>
          )}
          {data.runtimeError && (
            <Card>
              <CardHeader title={t("teacher.submissions.runtimeError")} description={t("teacher.submissions.runtimeErrorHint")} />
              <pre className="max-h-72 overflow-auto bg-ide px-5 py-4 font-mono text-[12.5px] leading-relaxed text-[#f0b4b4]">{data.runtimeError}</pre>
            </Card>
          )}
          {data.tests.length > 0 && (
            <Card>
              <CardHeader title={t("teacher.submissions.tests")} description={t("teacher.submissions.testsPassed", { passed: data.testsPassed, total: data.testsTotal })} />
              <Table>
                <THead>
                  <tr>
                    <Th>#</Th>
                    <Th>{t("teacher.problems.verdict")}</Th>
                    <Th align="right">{t("teacher.problems.time")}</Th>
                    <Th align="right">{t("teacher.submissions.memory")}</Th>
                  </tr>
                </THead>
                <tbody>
                  {data.tests.map((r) => (
                    <Tr key={r.order}>
                      <Td className="tnum">
                        {r.order}
                        {r.isSample && <Badge tone="outline" className="ml-1.5">{t("teacher.problems.sampleShort")}</Badge>}
                      </Td>
                      <Td><VerdictBadge verdict={r.verdict} /></Td>
                      <Td align="right" className="tnum text-ink-2">{r.timeMs ?? "—"} {t("common.ms")}</Td>
                      <Td align="right" className="tnum text-ink-2">{r.memoryKb != null ? `${Math.round(r.memoryKb / 1024)} ${t("common.mb")}` : "—"}</Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            </Card>
          )}
        </div>
        <Card className="self-start">
          <CardBody>
            <DefinitionList
              items={[
                { label: t("common.student"), value: <Link className="hover:underline" href={monitorHref}>{data.participant.displayName}</Link> },
                { label: t("teacher.classes.studentCode"), value: data.participant.student?.studentCode ?? `#${data.participant.number}` },
                { label: t("common.problem"), value: `${String.fromCharCode(64 + data.problem.position)} · ${data.problem.title}` },
                { label: t("teacher.assessments.language"), value: data.language === "CPP" ? "C++" : "Python" },
                { label: t("teacher.submissions.attempt"), value: data.attemptNumber },
                { label: t("common.points"), value: `${data.points} / ${data.problem.points}` },
                { label: t("teacher.problems.time"), value: data.timeMs != null ? `${data.timeMs} ${t("common.ms")}` : "—" },
                { label: t("teacher.submissions.memory"), value: data.memoryKb != null ? `${Math.round(data.memoryKb / 1024)} ${t("common.mb")}` : "—" },
                { label: t("teacher.submissions.submittedAt"), value: fmtDateTime(data.createdAt, locale) },
                { label: t("teacher.submissions.judgedAt"), value: fmtDateTime(data.judgedAt, locale) },
                ...(data.judge?.lastError ? [{ label: t("teacher.submissions.judgeNote"), value: t(`errors.${data.judge.lastError === "JUDGE_UNAVAILABLE" ? "JUDGE_UNAVAILABLE" : "INTERNAL_ERROR"}`) }] : []),
              ]}
            />
          </CardBody>
        </Card>
      </div>
    </div>
  );
}

export default function SubmissionDetailPage({ params }: { params: Promise<{ submissionId: string }> }) {
  const { submissionId } = use(params);
  return (
    <Suspense>
      <SubmissionDetail submissionId={submissionId} />
    </Suspense>
  );
}
