"use client";
import { use, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BarChart3, Copy, LayoutTemplate, ListChecks, MonitorPlay, Save, Send, Trash2, Trophy } from "lucide-react";
import { Card, CardHeader } from "@/components/ui/card";
import { Button, ButtonLink } from "@/components/ui/button";
import { Field, FormError, Input } from "@/components/ui/form";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { ConfirmDialog } from "@/components/ui/confirm";
import { Dialog } from "@/components/ui/dialog";
import { Alert, LoadingBlock, PageHeader, Tabs } from "@/components/ui/misc";
import { Table, THead, Th, Tr, Td } from "@/components/ui/table";
import { useToast } from "@/components/ui/toast";
import { AssessmentForm, toLocalInput, toPayload, type AssessmentValues } from "@/components/teacher/assessment-form";
import { api } from "@/lib/client/api";
import { useAction, useApi } from "@/lib/client/hooks";
import { useI18n } from "@/lib/i18n/client";
import { activityLabel } from "@/lib/client/activity";
import { fmtDateTime } from "@/lib/format";

interface Detail extends Omit<AssessmentValues, "classId" | "availableFrom" | "availableUntil" | "educationLevel" | "problems"> {
  id: string;
  status: "DRAFT" | "PUBLISHED" | "ARCHIVED";
  classId: string | null;
  educationLevel: string | null;
  availableFrom: string | null;
  availableUntil: string | null;
  maxScore: number;
  publishedAt: string | null;
  problemCount: number;
  problems: { id: string; problemId: string; position: number; points: number; title: string; status: string; language: string | null; variantLabel: string | null }[];
  rooms: { id: string; code: string; status: string; createdAt: string; scheduledStartAt: string | null; participants: number }[];
  publishIssues: { code: string; problemId?: string }[];
}

function toValues(d: Detail): AssessmentValues {
  return {
    ...d,
    classId: d.classId ?? "",
    educationLevel: d.educationLevel ?? "",
    availableFrom: toLocalInput(d.availableFrom),
    availableUntil: toLocalInput(d.availableUntil),
    problems: d.problems.map((p) => ({ problemId: p.problemId, position: p.position, points: p.points, title: p.title, status: p.status, language: p.language, variantLabel: p.variantLabel })),
  };
}

export default function AssessmentDetailPage({ params }: { params: Promise<{ assessmentId: string }> }) {
  const { assessmentId } = use(params);
  const { t, locale } = useI18n();
  const router = useRouter();
  const toast = useToast();
  const { data, reload, setData } = useApi<Detail>(`assessments/${assessmentId}`);
  const [value, setValue] = useState<AssessmentValues | null>(null);
  const [tab, setTab] = useState<"settings" | "rooms" | "history">("settings");
  const [dirty, setDirty] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [roomDialog, setRoomDialog] = useState(false);
  const [scheduled, setScheduled] = useState("");
  const act = useAction();
  const { data: history } = useApi<{ id: string; type: string; metadata: Record<string, unknown>; createdAt: string }[]>(tab === "history" ? `assessments/${assessmentId}/history` : null);

  useEffect(() => {
    if (data && !dirty) setValue(toValues(data));
  }, [data, dirty]);

  if (!data || !value) return <LoadingBlock />;
  const locked = data.rooms.some((r) => r.participants > 0);
  const openRoom = data.rooms.find((r) => r.status !== "ENDED");

  const save = () =>
    act.run(async () => {
      const payload = toPayload(value);
      const body = locked ? (({ problems: _p, language: _l, useVariants: _u, ...rest }) => rest)(payload) : payload;
      const d = await api<Detail>(`assessments/${assessmentId}`, { method: "PATCH", body });
      setData({ ...d, rooms: data.rooms });
      setDirty(false);
      toast(t("common.saved"));
      reload();
    });
  const publish = () =>
    act.run(async () => {
      await api(`assessments/${assessmentId}/publish`, { body: {} });
      toast(t("teacher.assessments.publishedToast"));
      reload();
    });
  const duplicate = (asTemplate: boolean) =>
    act.run(async () => {
      const a = await api<{ id: string }>(`assessments/${assessmentId}/duplicate`, { body: { asTemplate } });
      router.push(`/teacher/assessments/${a.id}`);
    });
  const createRoom = () =>
    act.run(async () => {
      const r = await api<{ id: string }>("rooms", { body: { assessmentId, scheduledStartAt: scheduled ? new Date(scheduled).toISOString() : null } });
      router.push(`/teacher/rooms/${r.id}`);
    });

  return (
    <div>
      <PageHeader
        eyebrow={<Link href="/teacher/assessments" className="hover:text-ink">{data.isTemplate ? t("teacher.assessments.templates") : t("nav.assessments")}</Link>}
        title={
          <span className="flex flex-wrap items-center gap-2">
            {data.title}
            {data.isTemplate ? <Badge tone="outline">{t("teacher.assessments.template")}</Badge> : <StatusBadge status={data.status} />}
            {data.mode === "PRACTICE" && <Badge tone="outline">{t("teacher.assessments.modePractice")}</Badge>}
          </span>
        }
        description={t("teacher.assessments.summary", { problems: data.problemCount, max: data.maxScore, minutes: data.durationMinutes || "∞" })}
        actions={
          <>
            <Button variant="ghost" icon={<Copy className="size-4" />} onClick={() => duplicate(false)}>{t("common.duplicate")}</Button>
            {!data.isTemplate && <Button variant="ghost" icon={<LayoutTemplate className="size-4" />} onClick={() => duplicate(true)}>{t("teacher.assessments.saveAsTemplate")}</Button>}
            <Button variant="ghost" icon={<Trash2 className="size-4" />} onClick={() => setConfirmDelete(true)} aria-label={t("common.delete")} />
            <Button variant="secondary" icon={<Save className="size-4" />} loading={act.busy} disabled={!dirty} onClick={save}>{t("common.saveChanges")}</Button>
            {data.isTemplate ? (
              <Button onClick={() => duplicate(false)}>{t("teacher.assessments.useTemplate")}</Button>
            ) : data.status !== "PUBLISHED" ? (
              <Button icon={<Send className="size-4" />} loading={act.busy} disabled={dirty || data.publishIssues.length > 0} onClick={publish}>{t("common.publish")}</Button>
            ) : openRoom ? (
              <ButtonLink href={`/teacher/rooms/${openRoom.id}`} icon={<MonitorPlay className="size-4" />}>{t("teacher.assessments.openLiveRoom", { code: openRoom.code })}</ButtonLink>
            ) : (
              <Button icon={<MonitorPlay className="size-4" />} disabled={dirty} onClick={() => setRoomDialog(true)}>{t("teacher.assessments.startRoom")}</Button>
            )}
          </>
        }
      />
      <FormError>{act.error}</FormError>
      {!data.isTemplate && data.status !== "PUBLISHED" && data.publishIssues.length > 0 && (
        <Alert tone="warning" className="mb-4" title={t("teacher.assessments.notReady")}>
          <ul className="list-disc pl-4">
            {[...new Set(data.publishIssues.map((i) => i.code))].map((c) => <li key={c}>{t(`teacher.assessments.issue.${c}`)}</li>)}
          </ul>
        </Alert>
      )}
      {data.status === "PUBLISHED" && (
        <div className="mb-4 flex flex-wrap gap-2">
          <ButtonLink size="sm" variant="secondary" href={`/teacher/submissions?assessment=${data.id}`} icon={<ListChecks className="size-4" />}>{t("nav.submissions")}</ButtonLink>
          <ButtonLink size="sm" variant="secondary" href={`/teacher/results/${data.id}`} icon={<Trophy className="size-4" />}>{t("nav.results")}</ButtonLink>
          <ButtonLink size="sm" variant="secondary" href={`/teacher/analytics/assessments/${data.id}`} icon={<BarChart3 className="size-4" />}>{t("nav.analytics")}</ButtonLink>
        </div>
      )}
      <Tabs
        className="mb-5"
        value={tab}
        onChange={setTab}
        tabs={[
          { value: "settings", label: t("teacher.assessments.tabSettings") },
          { value: "rooms", label: t("teacher.assessments.tabRooms"), count: data.rooms.length },
          { value: "history", label: t("teacher.assessments.tabHistory") },
        ]}
      />
      {tab === "settings" && (
        <AssessmentForm
          value={value}
          lockedProblems={locked}
          onChange={(v) => {
            setValue(v);
            setDirty(true);
          }}
        />
      )}
      {tab === "rooms" && (
        <Card>
          <CardHeader title={t("teacher.assessments.tabRooms")} description={t("teacher.assessments.roomsHint")} />
          {data.rooms.length === 0 ? (
            <p className="px-5 py-8 text-center text-[13px] text-muted">{t("teacher.assessments.noRooms")}</p>
          ) : (
            <Table>
              <THead>
                <tr>
                  <Th>{t("teacher.rooms.code")}</Th>
                  <Th>{t("common.status")}</Th>
                  <Th align="right">{t("teacher.rooms.participants")}</Th>
                  <Th>{t("common.createdAt")}</Th>
                </tr>
              </THead>
              <tbody>
                {data.rooms.map((r) => (
                  <Tr key={r.id} onClick={() => router.push(`/teacher/rooms/${r.id}`)}>
                    <Td mono>{r.code}</Td>
                    <Td><StatusBadge status={r.status} /></Td>
                    <Td align="right" className="tnum">{r.participants}</Td>
                    <Td className="text-ink-2">{fmtDateTime(r.createdAt, locale)}</Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
          )}
        </Card>
      )}
      {tab === "history" && (
        <Card>
          {!history ? (
            <LoadingBlock />
          ) : (
            <ul className="divide-y divide-line">
              {history.map((h) => (
                <li key={h.id} className="flex items-center justify-between gap-4 px-5 py-2.5 text-[13.5px]">
                  <span className="text-ink-2">{activityLabel(t, h)}</span>
                  <span className="shrink-0 text-[12.5px] text-muted">{fmtDateTime(h.createdAt, locale)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      <Dialog
        open={roomDialog}
        onClose={() => setRoomDialog(false)}
        title={t("teacher.assessments.startRoom")}
        description={t("teacher.assessments.startRoomHint")}
        footer={
          <>
            <Button variant="secondary" onClick={() => setRoomDialog(false)}>{t("common.cancel")}</Button>
            <Button loading={act.busy} onClick={createRoom}>{t("teacher.assessments.createRoom")}</Button>
          </>
        }
      >
        <Field label={t("teacher.assessments.scheduledStart")} hint={t("teacher.assessments.scheduledStartHint")}>
          <Input type="datetime-local" value={scheduled} onChange={(e) => setScheduled(e.target.value)} />
        </Field>
        {act.error && <p className="mt-3 text-[13px] text-error">{act.error}</p>}
      </Dialog>
      <ConfirmDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title={t("teacher.assessments.deleteTitle")}
        text={data.rooms.length ? t("teacher.assessments.deleteArchiveText") : t("teacher.assessments.deleteText")}
        confirmLabel={t("common.delete")}
        danger
        busy={act.busy}
        onConfirm={() =>
          act.run(async () => {
            await api(`assessments/${assessmentId}`, { method: "DELETE" });
            router.push("/teacher/assessments");
          })
        }
      />
    </div>
  );
}
