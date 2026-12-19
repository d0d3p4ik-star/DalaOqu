"use client";
import { use } from "react";
import Link from "next/link";
import type { VerdictCode } from "@dalaoqu/shared";
import { Card, CardHeader } from "@/components/ui/card";
import { VerdictBadge } from "@/components/ui/badge";
import { EmptyState, LoadingBlock, PageHeader, Stat } from "@/components/ui/misc";
import { Table, THead, Th, Tr, Td } from "@/components/ui/table";
import { useApi, useErrorText } from "@/lib/client/hooks";
import { useI18n } from "@/lib/i18n/client";
import { fmtDateTime, fmtDuration } from "@/lib/format";

interface Attempt {
  participantId: string;
  roomCode: string;
  title: string;
  completed: boolean;
  result: { totalPoints: number; maxPoints: number; solvedCount: number; problemCount: number; submissions: number; timeSpentSec: number } | null;
  submissions: { id: string; attemptNumber: number; verdict: VerdictCode; points: number; timeMs: number | null; createdAt: string; isAuto: boolean }[];
}

export default function StudentExamDetail({ params }: { params: Promise<{ assessmentId: string }> }) {
  const { assessmentId } = use(params);
  const { t, locale } = useI18n();
  const errText = useErrorText();
  const { data, error } = useApi<Attempt[]>(`student/exams/${assessmentId}/results`);
  if (error) return <EmptyState title={errText(error)} />;
  if (!data) return <LoadingBlock />;
  return (
    <div>
      <PageHeader eyebrow={<Link href="/student/exams" className="hover:text-ink">{t("nav.myExams")}</Link>} title={data[0]?.title ?? ""} description={t("student.exams.privacy")} />
      {data.map((a) => (
        <div key={a.participantId} className="mb-8">
          {a.result ? (
            <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
              <Stat label={t("exam.result.points")} value={`${a.result.totalPoints} / ${a.result.maxPoints}`} tone="accent" />
              <Stat label={t("exam.result.solved")} value={`${a.result.solvedCount} / ${a.result.problemCount}`} />
              <Stat label={t("exam.result.submissions")} value={a.result.submissions} />
              <Stat label={t("exam.result.time")} value={fmtDuration(a.result.timeSpentSec * 1000)} />
            </div>
          ) : (
            <p className="mb-4 text-[13px] text-muted">{t("student.exams.inProgress")}</p>
          )}
          <Card>
            <CardHeader title={t("student.exams.history")} description={`${t("teacher.rooms.code")}: ${a.roomCode}`} />
            {a.submissions.length === 0 ? (
              <EmptyState title={t("exam.console.noSubmissions")} />
            ) : (
              <Table>
                <THead>
                  <tr>
                    <Th>{t("common.date")}</Th>
                    <Th align="right">{t("teacher.submissions.attempt")}</Th>
                    <Th>{t("teacher.problems.verdict")}</Th>
                    <Th align="right">{t("common.points")}</Th>
                  </tr>
                </THead>
                <tbody>
                  {a.submissions.map((s) => (
                    <Tr key={s.id}>
                      <Td className="text-ink-2">{fmtDateTime(s.createdAt, locale)}</Td>
                      <Td align="right" className="tnum">{s.attemptNumber}</Td>
                      <Td><VerdictBadge verdict={s.verdict} /></Td>
                      <Td align="right" className="tnum">{s.points}</Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            )}
          </Card>
        </div>
      ))}
    </div>
  );
}
