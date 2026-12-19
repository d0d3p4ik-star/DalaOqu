"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { ClipboardList, Copy, Plus, Search } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button, ButtonLink } from "@/components/ui/button";
import { Input } from "@/components/ui/form";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { EmptyState, LoadingBlock, PageHeader, Tabs } from "@/components/ui/misc";
import { Table, THead, Th, Tr, Td } from "@/components/ui/table";
import { api } from "@/lib/client/api";
import { useAction, useApi, useDebounced } from "@/lib/client/hooks";
import { useI18n } from "@/lib/i18n/client";
import { fmtDate } from "@/lib/format";

interface Row {
  id: string;
  title: string;
  language: "CPP" | "PYTHON";
  durationMinutes: number;
  maxScore: number;
  status: string;
  mode: "EXAM" | "PRACTICE";
  isTemplate: boolean;
  updatedAt: string;
  class: { id: string; name: string } | null;
  problemCount: number;
  activeRoom: { id: string; code: string; status: string } | null;
  roomCount: number;
  resultCount: number;
}

export default function AssessmentsPage() {
  const { t, locale } = useI18n();
  const router = useRouter();
  const [tab, setTab] = useState<"all" | "DRAFT" | "PUBLISHED" | "templates">("all");
  const [q, setQ] = useState("");
  const dq = useDebounced(q);
  const params = new URLSearchParams();
  if (tab === "templates") params.set("templates", "true");
  else if (tab !== "all") params.set("status", tab);
  if (dq) params.set("q", dq);
  const { data } = useApi<Row[]>(`assessments?${params}`);
  const act = useAction();

  const applyTemplate = (id: string) =>
    act.run(async () => {
      const a = await api<{ id: string }>(`assessments/${id}/duplicate`, { body: { asTemplate: false } });
      router.push(`/teacher/assessments/${a.id}`);
    });

  return (
    <div>
      <PageHeader
        title={t("teacher.assessments.title")}
        description={t("teacher.assessments.subtitle")}
        actions={<ButtonLink href="/teacher/assessments/new" icon={<Plus className="size-4" />}>{t("nav.createAssessment")}</ButtonLink>}
      />
      {act.error && <div className="mb-3 text-[13px] text-error">{act.error}</div>}
      <Card>
        <Tabs
          className="px-3"
          value={tab}
          onChange={setTab}
          tabs={[
            { value: "all", label: t("common.all") },
            { value: "DRAFT", label: t("status.DRAFT") },
            { value: "PUBLISHED", label: t("status.PUBLISHED") },
            { value: "templates", label: t("teacher.assessments.templates") },
          ]}
        />
        <div className="border-b border-line p-3">
          <div className="relative max-w-sm">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-muted" />
            <Input className="pl-8" placeholder={t("common.search")} value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
        </div>
        {!data ? (
          <LoadingBlock />
        ) : data.length === 0 ? (
          <EmptyState
            icon={<ClipboardList className="size-5" />}
            title={tab === "templates" ? t("teacher.assessments.noTemplates") : t("teacher.assessments.empty")}
            description={tab === "templates" ? t("teacher.assessments.noTemplatesHint") : t("teacher.assessments.emptyHint")}
            action={tab !== "templates" ? <ButtonLink href="/teacher/assessments/new">{t("nav.createAssessment")}</ButtonLink> : undefined}
          />
        ) : (
          <Table>
            <THead>
              <tr>
                <Th>{t("teacher.assessments.titleField")}</Th>
                <Th>{t("teacher.assessments.language")}</Th>
                <Th align="right">{t("common.problems")}</Th>
                <Th align="right">{t("teacher.assessments.duration")}</Th>
                <Th>{t("common.class")}</Th>
                <Th>{t("common.status")}</Th>
                <Th>{t("common.updatedAt")}</Th>
                {tab === "templates" && <Th />}
              </tr>
            </THead>
            <tbody>
              {data.map((a) => (
                <Tr key={a.id} onClick={() => router.push(`/teacher/assessments/${a.id}`)}>
                  <Td>
                    <div className="flex items-center gap-2">
                      <span className="font-medium">{a.title}</span>
                      {a.mode === "PRACTICE" && <Badge tone="outline">{t("teacher.assessments.modePractice")}</Badge>}
                    </div>
                    {a.activeRoom && (
                      <div className="mt-0.5 flex items-center gap-1.5 text-[12px] text-muted">
                        <span className="font-mono">{a.activeRoom.code}</span>
                        <StatusBadge status={a.activeRoom.status} />
                      </div>
                    )}
                  </Td>
                  <Td>{t(`lang.${a.language}`)}</Td>
                  <Td align="right" className="tnum">{a.problemCount}</Td>
                  <Td align="right" className="tnum">{a.durationMinutes ? `${a.durationMinutes} ${t("common.min")}` : "∞"}</Td>
                  <Td className="text-ink-2">{a.class?.name ?? "—"}</Td>
                  <Td><StatusBadge status={a.status} /></Td>
                  <Td className="text-ink-2">{fmtDate(a.updatedAt, locale)}</Td>
                  {tab === "templates" && (
                    <Td align="right">
                      <Button
                        size="sm"
                        variant="secondary"
                        icon={<Copy className="size-3.5" />}
                        onClick={(e) => {
                          e.stopPropagation();
                          applyTemplate(a.id);
                        }}
                      >
                        {t("teacher.assessments.useTemplate")}
                      </Button>
                    </Td>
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
