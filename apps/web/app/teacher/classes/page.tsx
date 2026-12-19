"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Users } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { EmptyState, LoadingBlock, PageHeader, Tabs } from "@/components/ui/misc";
import { Table, THead, Th, Tr, Td } from "@/components/ui/table";
import { ClassFormDialog } from "@/components/teacher/class-dialogs";
import { useApi } from "@/lib/client/hooks";
import { useI18n } from "@/lib/i18n/client";
import { fmtDate } from "@/lib/format";

interface ClassRow {
  id: string;
  name: string;
  gradeLevel: string | null;
  description: string | null;
  archived: boolean;
  studentCount: number;
  assessmentCount: number;
  createdAt: string;
}

export default function ClassesPage() {
  const { t, locale } = useI18n();
  const router = useRouter();
  const [tab, setTab] = useState<"false" | "true">("false");
  const [creating, setCreating] = useState(false);
  const { data, reload } = useApi<ClassRow[]>(`classes?archived=${tab}`);

  return (
    <div>
      <PageHeader
        title={t("teacher.classes.title")}
        description={t("teacher.classes.subtitle")}
        actions={<Button icon={<Plus className="size-4" />} onClick={() => setCreating(true)}>{t("teacher.classes.new")}</Button>}
      />
      <Card>
        <Tabs
          className="px-3"
          value={tab}
          onChange={setTab}
          tabs={[
            { value: "false", label: t("teacher.classes.active") },
            { value: "true", label: t("teacher.classes.archived") },
          ]}
        />
        {!data ? (
          <LoadingBlock />
        ) : data.length === 0 ? (
          <EmptyState
            icon={<Users className="size-5" />}
            title={tab === "false" ? t("teacher.classes.empty") : t("teacher.classes.emptyArchived")}
            description={tab === "false" ? t("teacher.classes.emptyHint") : undefined}
            action={tab === "false" ? <Button onClick={() => setCreating(true)}>{t("teacher.classes.new")}</Button> : undefined}
          />
        ) : (
          <Table>
            <THead>
              <tr>
                <Th>{t("teacher.classes.name")}</Th>
                <Th>{t("teacher.classes.grade")}</Th>
                <Th align="right">{t("common.students")}</Th>
                <Th align="right">{t("nav.assessments")}</Th>
                <Th>{t("common.createdAt")}</Th>
              </tr>
            </THead>
            <tbody>
              {data.map((c) => (
                <Tr key={c.id} onClick={() => router.push(`/teacher/classes/${c.id}`)}>
                  <Td>
                    <span className="font-medium">{c.name}</span>
                    {c.archived && <Badge tone="outline" className="ml-2">{t("status.ARCHIVED")}</Badge>}
                    {c.description && <div className="max-w-md truncate text-[12.5px] text-muted">{c.description}</div>}
                  </Td>
                  <Td className="text-ink-2">{c.gradeLevel ?? "—"}</Td>
                  <Td align="right" className="tnum">{c.studentCount}</Td>
                  <Td align="right" className="tnum">{c.assessmentCount}</Td>
                  <Td className="text-ink-2">{fmtDate(c.createdAt, locale)}</Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
      <ClassFormDialog
        open={creating}
        onClose={() => setCreating(false)}
        onSaved={(c) => {
          reload();
          router.push(`/teacher/classes/${c.id}`);
        }}
      />
    </div>
  );
}
