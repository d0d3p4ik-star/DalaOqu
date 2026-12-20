"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { MonitorPlay, Trash2 } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button, ButtonLink } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm";
import { useToast } from "@/components/ui/toast";
import { api } from "@/lib/client/api";
import { useErrorText } from "@/lib/client/hooks";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { EmptyState, LoadingBlock, PageHeader, Tabs } from "@/components/ui/misc";
import { Table, THead, Th, Tr, Td } from "@/components/ui/table";
import { useApi } from "@/lib/client/hooks";
import { useI18n } from "@/lib/i18n/client";
import { fmtDateTime, fmtDuration } from "@/lib/format";
import type { TimerView } from "@/lib/client/timer";

interface Row {
  id: string;
  code: string;
  status: string;
  scheduledStartAt: string | null;
  createdAt: string;
  assessment: { id: string; title: string; language: string; mode: string };
  timer: TimerView | null;
  participants: number;
  submissions: number;
}

export default function RoomsPage() {
  const { t, locale } = useI18n();
  const router = useRouter();
  const [tab, setTab] = useState<"active" | "ended">("active");
  const { data, reload } = useApi<Row[]>(`rooms?status=${tab}`, { pollMs: tab === "active" ? 5000 : undefined });
  const [toDelete, setToDelete] = useState<Row | null>(null);
  const toast = useToast();
  const errText = useErrorText();
  const deletable = (r: Row) => r.status === "ENDED" || (r.status === "WAITING" && r.participants === 0);

  return (
    <div>
      <PageHeader
        title={t("teacher.rooms.title")}
        description={t("teacher.rooms.subtitle")}
        actions={<ButtonLink href="/teacher/assessments" variant="secondary">{t("teacher.rooms.openFromAssessment")}</ButtonLink>}
      />
      <Card>
        <Tabs className="px-3" value={tab} onChange={setTab} tabs={[{ value: "active", label: t("teacher.rooms.active") }, { value: "ended", label: t("teacher.rooms.ended") }]} />
        {!data ? (
          <LoadingBlock />
        ) : data.length === 0 ? (
          <EmptyState icon={<MonitorPlay className="size-5" />} title={tab === "active" ? t("teacher.rooms.emptyActive") : t("teacher.rooms.emptyEnded")} description={tab === "active" ? t("teacher.rooms.emptyHint") : undefined} />
        ) : (
          <Table>
            <THead>
              <tr>
                <Th>{t("teacher.rooms.code")}</Th>
                <Th>{t("common.assessment")}</Th>
                <Th>{t("common.status")}</Th>
                <Th align="right">{t("teacher.rooms.remaining")}</Th>
                <Th align="right">{t("teacher.rooms.participants")}</Th>
                <Th align="right">{t("nav.submissions")}</Th>
                <Th>{t("common.createdAt")}</Th>
                <Th />
              </tr>
            </THead>
            <tbody>
              {data.map((r) => (
                <Tr key={r.id} onClick={() => router.push(`/teacher/rooms/${r.id}`)}>
                  <Td mono className="font-medium">{r.code}</Td>
                  <Td>
                    {r.assessment.title}
                    {r.assessment.mode === "PRACTICE" && <Badge tone="outline" className="ml-2">{t("teacher.assessments.modePractice")}</Badge>}
                  </Td>
                  <Td><StatusBadge status={r.status} /></Td>
                  <Td align="right" className="tnum">
                    {r.timer && r.status !== "ENDED" ? (r.timer.remainingMs < 0 ? "∞" : fmtDuration(r.timer.remainingMs)) : "—"}
                  </Td>
                  <Td align="right" className="tnum">{r.participants}</Td>
                  <Td align="right" className="tnum">{r.submissions}</Td>
                  <Td className="text-ink-2">{fmtDateTime(r.createdAt, locale)}</Td>
                  <Td align="right">
                    {deletable(r) && (
                      <Button
                        size="sm"
                        variant="ghost"
                        icon={<Trash2 className="size-3.5" />}
                        aria-label={t("teacher.rooms.delete")}
                        onClick={(e) => {
                          e.stopPropagation();
                          setToDelete(r);
                        }}
                      />
                    )}
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
      <ConfirmDialog
        open={!!toDelete}
        onClose={() => setToDelete(null)}
        onConfirm={async () => {
          if (!toDelete) return;
          try {
            await api(`rooms/${toDelete.id}`, { method: "DELETE" });
            toast(t("teacher.rooms.deleted", { code: toDelete.code }));
            reload();
          } catch (e) {
            toast(errText(e), "error");
          }
          setToDelete(null);
        }}
        title={t("teacher.rooms.deleteTitle", { code: toDelete?.code ?? "" })}
        text={t("teacher.rooms.deleteText", { participants: toDelete?.participants ?? 0, submissions: toDelete?.submissions ?? 0 })}
        confirmLabel={t("teacher.rooms.delete")}
        danger
      />
    </div>
  );
}
