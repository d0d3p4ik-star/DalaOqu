"use client";
import { useState } from "react";
import { GraduationCap, Search } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/form";
import { Badge } from "@/components/ui/badge";
import { EmptyState, LoadingBlock, PageHeader, Stat } from "@/components/ui/misc";
import { Table, THead, Th, Tr, Td } from "@/components/ui/table";
import { useApi, useDebounced } from "@/lib/client/hooks";
import { useI18n } from "@/lib/i18n/client";
import { fmtDate } from "@/lib/format";

interface Row {
  id: string;
  fullName: string;
  studentCode: string | null;
  hasAccount: boolean;
  school: { id: string; name: string };
  classes: number;
  examsTaken: number;
  createdAt: string;
}

export default function AdminStudentsPage() {
  const { t, locale } = useI18n();
  const [q, setQ] = useState("");
  const [schoolId, setSchoolId] = useState("");
  const schools = useApi<{ items: { id: string; name: string }[] }>("admin/schools");
  const dq = useDebounced(q);
  const params = new URLSearchParams();
  if (dq) params.set("q", dq);
  if (schoolId) params.set("schoolId", schoolId);
  const { data } = useApi<{ items: Row[]; totals: { roster: number; examParticipants: number } }>(`admin/students?${params}`);

  return (
    <div>
      <PageHeader title={t("admin.students.title")} description={t("admin.students.subtitle")} />
      {data && (
        <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat label={t("admin.students.roster")} value={data.totals.roster} />
          <Stat label={t("admin.students.participants")} value={data.totals.examParticipants} hint={t("admin.students.participantsHint")} />
        </div>
      )}
      <Card>
        <div className="flex flex-wrap gap-2 border-b border-line p-3">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-muted" />
            <Input className="pl-8" placeholder={t("admin.students.searchPlaceholder")} value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <Select className="w-56" value={schoolId} onChange={(e) => setSchoolId(e.target.value)}>
            <option value="">{t("admin.common.allSchools")}</option>
            {schools.data?.items.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </Select>
        </div>
        {!data ? (
          <LoadingBlock />
        ) : data.items.length === 0 ? (
          <EmptyState icon={<GraduationCap className="size-5" />} title={t("admin.students.empty")} description={t("admin.students.emptyHint")} />
        ) : (
          <Table>
            <THead>
              <tr>
                <Th>{t("admin.students.name")}</Th>
                <Th>{t("admin.students.code")}</Th>
                <Th>{t("common.school")}</Th>
                <Th>{t("admin.students.account")}</Th>
                <Th align="right">{t("nav.classes")}</Th>
                <Th align="right">{t("admin.students.exams")}</Th>
                <Th>{t("common.createdAt")}</Th>
              </tr>
            </THead>
            <tbody>
              {data.items.map((s) => (
                <Tr key={s.id}>
                  <Td className="font-medium">{s.fullName}</Td>
                  <Td mono>{s.studentCode ?? "—"}</Td>
                  <Td className="text-ink-2">{s.school.name}</Td>
                  <Td>{s.hasAccount ? <Badge tone="accent">{t("common.yes")}</Badge> : <span className="text-muted">—</span>}</Td>
                  <Td align="right" className="tnum">{s.classes}</Td>
                  <Td align="right" className="tnum">{s.examsTaken}</Td>
                  <Td className="text-ink-2">{fmtDate(s.createdAt, locale)}</Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </div>
  );
}
