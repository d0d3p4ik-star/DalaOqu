"use client";
import { use, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Archive, ArchiveRestore, FileUp, KeyRound, Pencil, Trash2, UserMinus, UserPlus, Users } from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { ConfirmDialog } from "@/components/ui/confirm";
import { EmptyState, LoadingBlock, PageHeader, Stat, Tabs } from "@/components/ui/misc";
import { Table, THead, Th, Tr, Td } from "@/components/ui/table";
import { HBarList } from "@/components/charts";
import { AddStudentDialog, ClassFormDialog, CredentialsDialog, CsvImportDialog, type Credential } from "@/components/teacher/class-dialogs";
import { api } from "@/lib/client/api";
import { useAction, useApi } from "@/lib/client/hooks";
import { useI18n } from "@/lib/i18n/client";
import { fmtDate, fmtPercent } from "@/lib/format";

interface ClassDetail {
  id: string;
  name: string;
  gradeLevel: string | null;
  description: string | null;
  archived: boolean;
  students: { id: string; fullName: string; studentCode: string | null; email: string | null; hasAccount: boolean; username: string | null; lastLoginAt: string | null; examsTaken: number }[];
  assessments: { id: string; title: string; status: string; mode: string; language: string; createdAt: string }[];
}
interface Stats {
  studentCount: number;
  resultCount: number;
  averagePercent: number | null;
  students: { studentId: string; fullName: string; exams: number; averagePercent: number | null }[];
  assessments: { assessmentId: string; title: string; participants: number; averagePercent: number | null }[];
}

export default function ClassDetailPage({ params }: { params: Promise<{ classId: string }> }) {
  const { classId } = use(params);
  const { t, locale } = useI18n();
  const router = useRouter();
  const { data, reload } = useApi<ClassDetail>(`classes/${classId}`);
  const { data: stats } = useApi<Stats>(`classes/${classId}/statistics`);
  const [tab, setTab] = useState<"students" | "assessments" | "performance">("students");
  const [dialog, setDialog] = useState<"edit" | "add" | "import" | "delete" | null>(null);
  const [removeId, setRemoveId] = useState<string | null>(null);
  const [creds, setCreds] = useState<Credential[]>([]);
  const action = useAction();

  if (!data) return <LoadingBlock />;

  const archive = () =>
    action.run(async () => {
      await api(`classes/${classId}`, { method: "PATCH", body: { archived: !data.archived } });
      reload();
    });
  const issueAccount = (studentId: string) =>
    action.run(async () => {
      const c = await api<Credential>(`classes/${classId}/students/${studentId}/account`, { body: {} });
      setCreds([c]);
      reload();
    });

  return (
    <div>
      <PageHeader
        eyebrow={<Link href="/teacher/classes" className="hover:text-ink">{t("nav.classes")}</Link>}
        title={
          <span className="flex items-center gap-2">
            {data.name}
            {data.archived && <Badge tone="outline">{t("status.ARCHIVED")}</Badge>}
          </span>
        }
        description={data.description ?? (data.gradeLevel ? t("teacher.classes.gradeLabel", { grade: data.gradeLevel }) : undefined)}
        actions={
          <>
            <Button variant="secondary" icon={<Pencil className="size-4" />} onClick={() => setDialog("edit")}>{t("common.edit")}</Button>
            <Button variant="secondary" icon={data.archived ? <ArchiveRestore className="size-4" /> : <Archive className="size-4" />} loading={action.busy} onClick={archive}>
              {data.archived ? t("common.restore") : t("common.archive")}
            </Button>
            <Button variant="danger" icon={<Trash2 className="size-4" />} onClick={() => setDialog("delete")}>{t("common.delete")}</Button>
          </>
        }
      />
      {action.error && <div className="mb-4 text-[13px] text-error">{action.error}</div>}

      <div className="mb-6 grid grid-cols-3 gap-3">
        <Stat label={t("common.students")} value={data.students.length} />
        <Stat label={t("nav.assessments")} value={data.assessments.length} />
        <Stat label={t("teacher.classes.averageScore")} value={fmtPercent(stats?.averagePercent)} hint={stats ? t("teacher.classes.resultsCount", { count: stats.resultCount }) : undefined} />
      </div>

      <Card>
        <Tabs
          className="px-3"
          value={tab}
          onChange={setTab}
          tabs={[
            { value: "students", label: t("common.students"), count: data.students.length },
            { value: "assessments", label: t("nav.assessments"), count: data.assessments.length },
            { value: "performance", label: t("teacher.classes.performance") },
          ]}
        />
        {tab === "students" && (
          <>
            <div className="flex flex-wrap gap-2 border-b border-line p-3">
              <Button size="sm" icon={<UserPlus className="size-4" />} disabled={data.archived} onClick={() => setDialog("add")}>{t("teacher.classes.addStudent")}</Button>
              <Button size="sm" variant="secondary" icon={<FileUp className="size-4" />} disabled={data.archived} onClick={() => setDialog("import")}>{t("teacher.classes.importCsv")}</Button>
            </div>
            {data.students.length === 0 ? (
              <EmptyState icon={<Users className="size-5" />} title={t("teacher.classes.noStudents")} description={t("teacher.classes.noStudentsHint")} />
            ) : (
              <Table>
                <THead>
                  <tr>
                    <Th>{t("teacher.classes.fullName")}</Th>
                    <Th>{t("teacher.classes.studentCode")}</Th>
                    <Th>{t("teacher.classes.account")}</Th>
                    <Th align="right">{t("teacher.classes.exams")}</Th>
                    <Th align="right">{t("common.actions")}</Th>
                  </tr>
                </THead>
                <tbody>
                  {data.students.map((s) => (
                    <Tr key={s.id}>
                      <Td>
                        <Link href={`/teacher/analytics/students/${s.id}`} className="font-medium hover:underline">{s.fullName}</Link>
                        {s.email && <div className="text-[12px] text-muted">{s.email}</div>}
                      </Td>
                      <Td mono>{s.studentCode ?? "—"}</Td>
                      <Td>
                        {s.hasAccount ? (
                          <span className="text-[12.5px]">
                            <span className="font-mono">{s.username}</span>
                            <span className="ml-2 text-muted">{s.lastLoginAt ? fmtDate(s.lastLoginAt, locale) : t("teacher.classes.neverLoggedIn")}</span>
                          </span>
                        ) : (
                          <span className="text-[12.5px] text-muted">{t("teacher.classes.noAccount")}</span>
                        )}
                      </Td>
                      <Td align="right" className="tnum">{s.examsTaken}</Td>
                      <Td align="right">
                        <div className="inline-flex gap-1">
                          <Button size="sm" variant="ghost" icon={<KeyRound className="size-3.5" />} onClick={() => issueAccount(s.id)}>
                            {s.hasAccount ? t("teacher.classes.resetPassword") : t("teacher.classes.createLogin")}
                          </Button>
                          <Button size="sm" variant="ghost" icon={<UserMinus className="size-3.5" />} onClick={() => setRemoveId(s.id)} aria-label={t("common.remove")} />
                        </div>
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            )}
          </>
        )}
        {tab === "assessments" &&
          (data.assessments.length === 0 ? (
            <EmptyState title={t("teacher.classes.noAssessments")} description={t("teacher.classes.noAssessmentsHint")} />
          ) : (
            <Table>
              <THead>
                <tr>
                  <Th>{t("teacher.assessments.titleField")}</Th>
                  <Th>{t("teacher.assessments.language")}</Th>
                  <Th>{t("common.status")}</Th>
                  <Th>{t("common.createdAt")}</Th>
                </tr>
              </THead>
              <tbody>
                {data.assessments.map((a) => (
                  <Tr key={a.id} onClick={() => router.push(`/teacher/assessments/${a.id}`)}>
                    <Td className="font-medium">{a.title}</Td>
                    <Td>{t(`lang.${a.language}`)}</Td>
                    <Td><StatusBadge status={a.status} /></Td>
                    <Td className="text-ink-2">{fmtDate(a.createdAt, locale)}</Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
          ))}
        {tab === "performance" && (
          <div className="grid gap-6 p-5 lg:grid-cols-2">
            <div>
              <h4 className="mb-3 text-[13px] font-semibold">{t("teacher.classes.byStudent")}</h4>
              {stats?.students.some((s) => s.exams > 0) ? (
                <HBarList max={1} format={(v) => fmtPercent(v)} items={stats.students.filter((s) => s.exams > 0).map((s) => ({ label: s.fullName, value: s.averagePercent ?? 0, hint: `· ${s.exams}`, tone: (s.averagePercent ?? 0) < 0.4 ? "warning" : "accent" }))} />
              ) : (
                <p className="text-[13px] text-muted">{t("teacher.classes.noResultsYet")}</p>
              )}
            </div>
            <div>
              <h4 className="mb-3 text-[13px] font-semibold">{t("teacher.classes.byAssessment")}</h4>
              {stats?.assessments.length ? (
                <HBarList max={1} format={(v) => fmtPercent(v)} items={stats.assessments.map((a) => ({ label: a.title, value: a.averagePercent ?? 0, hint: `· ${a.participants}` }))} />
              ) : (
                <p className="text-[13px] text-muted">{t("teacher.classes.noResultsYet")}</p>
              )}
            </div>
          </div>
        )}
      </Card>

      <ClassFormDialog open={dialog === "edit"} initial={data} onClose={() => setDialog(null)} onSaved={() => reload()} />
      <AddStudentDialog open={dialog === "add"} classId={classId} onClose={() => setDialog(null)} onDone={(c) => (reload(), setCreds(c))} />
      <CsvImportDialog open={dialog === "import"} classId={classId} onClose={() => setDialog(null)} onDone={(c) => (reload(), setCreds(c))} />
      <CredentialsDialog creds={creds} onClose={() => setCreds([])} />
      <ConfirmDialog
        open={!!removeId}
        onClose={() => setRemoveId(null)}
        title={t("teacher.classes.removeTitle")}
        text={t("teacher.classes.removeText")}
        confirmLabel={t("common.remove")}
        danger
        busy={action.busy}
        onConfirm={() =>
          action.run(async () => {
            await api(`classes/${classId}/students/${removeId}`, { method: "DELETE" });
            setRemoveId(null);
            reload();
          })
        }
      />
      <ConfirmDialog
        open={dialog === "delete"}
        onClose={() => setDialog(null)}
        title={t("teacher.classes.deleteTitle")}
        text={t("teacher.classes.deleteText")}
        confirmLabel={t("common.delete")}
        danger
        busy={action.busy}
        onConfirm={() =>
          action.run(async () => {
            await api(`classes/${classId}`, { method: "DELETE" });
            router.push("/teacher/classes");
          })
        }
      />
    </div>
  );
}
