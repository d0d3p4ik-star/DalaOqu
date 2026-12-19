"use client";
import { useRouter } from "next/navigation";
import { Trophy } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { EmptyState, LoadingBlock, PageHeader } from "@/components/ui/misc";
import { Table, THead, Th, Tr, Td } from "@/components/ui/table";
import { useApi } from "@/lib/client/hooks";
import { useI18n } from "@/lib/i18n/client";
import { fmtDate } from "@/lib/format";

interface Row {
  id: string;
  title: string;
  mode: "EXAM" | "PRACTICE";
  status: string;
  updatedAt: string;
  class: { name: string } | null;
  roomCount: number;
  resultCount: number;
  activeRoom: { status: string } | null;
}

export default function ResultsIndex() {
  const { t, locale } = useI18n();
  const router = useRouter();
  const { data } = useApi<Row[]>("assessments?status=PUBLISHED");
  const rows = data?.filter((a) => a.roomCount > 0);
  return (
    <div>
      <PageHeader title={t("teacher.results.title")} description={t("teacher.results.subtitle")} />
      <Card>
        {!rows ? (
          <LoadingBlock />
        ) : rows.length === 0 ? (
          <EmptyState icon={<Trophy className="size-5" />} title={t("teacher.results.empty")} description={t("teacher.results.emptyHint")} />
        ) : (
          <Table>
            <THead>
              <tr>
                <Th>{t("common.assessment")}</Th>
                <Th>{t("common.class")}</Th>
                <Th align="right">{t("teacher.results.participants")}</Th>
                <Th>{t("common.status")}</Th>
                <Th>{t("common.updatedAt")}</Th>
              </tr>
            </THead>
            <tbody>
              {rows.map((a) => (
                <Tr key={a.id} onClick={() => router.push(`/teacher/results/${a.id}`)}>
                  <Td>
                    <span className="font-medium">{a.title}</span>
                    {a.mode === "PRACTICE" && <Badge tone="outline" className="ml-2">{t("teacher.assessments.modePractice")}</Badge>}
                  </Td>
                  <Td className="text-ink-2">{a.class?.name ?? "—"}</Td>
                  <Td align="right" className="tnum">{a.resultCount}</Td>
                  <Td>{a.activeRoom ? <StatusBadge status={a.activeRoom.status} /> : <StatusBadge status="ENDED" />}</Td>
                  <Td className="text-ink-2">{fmtDate(a.updatedAt, locale)}</Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </div>
  );
}
