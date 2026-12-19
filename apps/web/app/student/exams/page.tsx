"use client";
import { useRouter } from "next/navigation";
import { Activity } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { EmptyState, LoadingBlock, PageHeader } from "@/components/ui/misc";
import { Table, THead, Th, Tr, Td } from "@/components/ui/table";
import { useApi } from "@/lib/client/hooks";
import { useI18n } from "@/lib/i18n/client";
import { fmtDate, fmtPercent } from "@/lib/format";

interface Exams {
  taken: {
    participantId: string;
    joinedAt: string;
    roomCode: string;
    roomStatus: string;
    status: string;
    assessment: { id: string; title: string; language: string; mode: string; teacher: string };
    result: { totalPoints: number; maxPoints: number; solvedCount: number; problemCount: number } | null;
  }[];
}

export default function StudentExams() {
  const { t, locale } = useI18n();
  const router = useRouter();
  const { data } = useApi<Exams>("student/exams");
  return (
    <div>
      <PageHeader title={t("student.exams.title")} description={t("student.exams.subtitle")} />
      <Card>
        {!data ? (
          <LoadingBlock />
        ) : data.taken.length === 0 ? (
          <EmptyState icon={<Activity className="size-5" />} title={t("student.dashboard.noRecent")} description={t("student.dashboard.noRecentHint")} />
        ) : (
          <Table>
            <THead>
              <tr>
                <Th>{t("common.date")}</Th>
                <Th>{t("common.assessment")}</Th>
                <Th>{t("common.teacher")}</Th>
                <Th align="right">{t("common.points")}</Th>
                <Th align="right">%</Th>
                <Th align="right">{t("student.exams.solved")}</Th>
              </tr>
            </THead>
            <tbody>
              {data.taken.map((r) => (
                <Tr key={r.participantId} onClick={() => router.push(`/student/exams/${r.assessment.id}`)}>
                  <Td className="text-ink-2">{fmtDate(r.joinedAt, locale)}</Td>
                  <Td>
                    <span className="font-medium">{r.assessment.title}</span>
                    {r.assessment.mode === "PRACTICE" && <Badge tone="outline" className="ml-2">{t("teacher.assessments.modePractice")}</Badge>}
                  </Td>
                  <Td className="text-ink-2">{r.assessment.teacher}</Td>
                  {r.result ? (
                    <>
                      <Td align="right" className="font-semibold tnum">{r.result.totalPoints} <span className="font-normal text-muted">/ {r.result.maxPoints}</span></Td>
                      <Td align="right" className="tnum">{fmtPercent(r.result.maxPoints ? r.result.totalPoints / r.result.maxPoints : 0)}</Td>
                      <Td align="right" className="tnum">{r.result.solvedCount}/{r.result.problemCount}</Td>
                    </>
                  ) : (
                    <Td colSpan={3} align="right"><StatusBadge status={r.roomStatus} /></Td>
                  )}
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </div>
  );
}
