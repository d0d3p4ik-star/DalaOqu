"use client";
import { use, useState } from "react";
import Link from "next/link";
import { ArrowLeft, KeyRound, PauseCircle, Pencil, PlayCircle } from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { StatusBadge, Badge } from "@/components/ui/badge";
import { DefinitionList, EmptyState, LoadingBlock, PageHeader, Stat } from "@/components/ui/misc";
import { Table, THead, Th, Tr, Td } from "@/components/ui/table";
import { Textarea, Field } from "@/components/ui/form";
import { ConfirmDialog } from "@/components/ui/confirm";
import { useToast } from "@/components/ui/toast";
import { api } from "@/lib/client/api";
import { useAction, useApi } from "@/lib/client/hooks";
import { useI18n } from "@/lib/i18n/client";
import { fmtDate, fmtDateTime } from "@/lib/format";
import { KeyGenerateDialog, SchoolFormDialog, type SchoolRow } from "../../admin-dialogs";

interface KeyRow {
  id: string;
  type: string;
  hint: string;
  status: string;
  activations: number;
  maxActivations: number | null;
  expiresAt: string | null;
  createdAt: string;
  description: string | null;
}
interface Detail extends SchoolRow {
  teachers: { id: string; fullName: string; email: string; username: string; status: string; lastLoginAt: string | null; createdAt: string }[];
  keys: KeyRow[];
  licenses: { id: string; type: string; status: string; maxTeachers: number | null; maxStudents: number | null; startsAt: string; expiresAt: string | null }[];
}

export default function SchoolDetailPage({ params }: { params: Promise<{ schoolId: string }> }) {
  const { schoolId } = use(params);
  const { t, locale } = useI18n();
  const toast = useToast();
  const { data, reload } = useApi<Detail>(`admin/schools/${schoolId}`);
  const [editing, setEditing] = useState(false);
  const [genKeys, setGenKeys] = useState(false);
  const [confirm, setConfirm] = useState<"suspend" | "activate" | null>(null);
  const [reason, setReason] = useState("");
  const { busy, run } = useAction();

  if (!data) return <LoadingBlock />;
  const suspended = data.status === "SUSPENDED";

  return (
    <div className="space-y-5">
      <Link href="/admin/schools" className="inline-flex items-center gap-1.5 text-[13px] text-muted hover:text-ink">
        <ArrowLeft className="size-3.5" /> {t("nav.schools")}
      </Link>
      <PageHeader
        title={
          <span className="flex items-center gap-3">
            {data.name} <StatusBadge status={data.effectiveStatus} />
          </span>
        }
        description={`${data.city}, ${data.country} · ${data.slug}`}
        actions={
          <>
            <Button variant="secondary" icon={<Pencil className="size-4" />} onClick={() => setEditing(true)}>{t("common.edit")}</Button>
            <Button variant="secondary" icon={<KeyRound className="size-4" />} onClick={() => setGenKeys(true)}>{t("admin.keys.generate")}</Button>
            {suspended || data.status === "PENDING" ? (
              <Button icon={<PlayCircle className="size-4" />} onClick={() => setConfirm("activate")}>
                {suspended ? t("admin.schools.reactivate") : t("admin.schools.activate")}
              </Button>
            ) : (
              <Button variant="danger" icon={<PauseCircle className="size-4" />} onClick={() => setConfirm("suspend")}>{t("admin.schools.suspend")}</Button>
            )}
          </>
        }
      />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Stat label={t("nav.teachers")} value={data.counts?.teachers ?? 0} />
        <Stat label={t("nav.students")} value={data.counts?.students ?? 0} />
        <Stat label={t("nav.assessments")} value={data.counts?.assessments ?? 0} />
        <Stat label={t("nav.liveRooms")} value={data.counts?.rooms ?? 0} />
        <Stat label={t("nav.submissions")} value={data.counts?.submissions ?? 0} />
      </div>
      <div className="grid gap-5 lg:grid-cols-[1fr_1.4fr]">
        <Card>
          <CardHeader title={t("admin.schools.details")} />
          <CardBody className="py-1">
            <DefinitionList
              items={[
                { label: t("admin.schools.slug"), value: <span className="font-mono text-[13px]">{data.slug}</span> },
                { label: t("admin.schools.contactEmail"), value: data.contactEmail },
                { label: t("admin.schools.registered"), value: fmtDate(data.createdAt, locale) },
                { label: t("admin.schools.expiresAt"), value: fmtDate(data.expiresAt, locale) },
                { label: t("admin.schools.requireRegistered"), value: data.requireRegisteredStudents ? t("common.yes") : t("common.no") },
                { label: t("common.notes"), value: data.notes || "—" },
              ]}
            />
          </CardBody>
        </Card>
        <Card>
          <CardHeader title={t("nav.licenses")} actions={<Link href="/admin/licenses" className="text-[12.5px] text-accent hover:underline">{t("admin.licenses.manage")}</Link>} />
          {data.licenses.length === 0 ? (
            <EmptyState title={t("admin.licenses.none")} />
          ) : (
            <Table>
              <THead>
                <tr>
                  <Th>{t("common.type")}</Th>
                  <Th>{t("common.status")}</Th>
                  <Th>{t("admin.licenses.seats")}</Th>
                  <Th>{t("admin.licenses.period")}</Th>
                </tr>
              </THead>
              <tbody>
                {data.licenses.map((l) => (
                  <Tr key={l.id}>
                    <Td>{t(`licenseType.${l.type}`)}</Td>
                    <Td><StatusBadge status={l.status} /></Td>
                    <Td className="tnum text-ink-2">{l.maxTeachers ?? "∞"} / {l.maxStudents ?? "∞"}</Td>
                    <Td className="text-ink-2">{fmtDate(l.startsAt, locale)} — {l.expiresAt ? fmtDate(l.expiresAt, locale) : "∞"}</Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
          )}
        </Card>
      </div>
      <Card>
        <CardHeader title={t("nav.teachers")} description={t("admin.schools.teachersHint")} />
        {data.teachers.length === 0 ? (
          <EmptyState title={t("admin.teachers.emptySchool")} description={t("admin.teachers.emptySchoolHint")} />
        ) : (
          <Table>
            <THead>
              <tr>
                <Th>{t("admin.teachers.name")}</Th>
                <Th>{t("common.email")}</Th>
                <Th>{t("common.status")}</Th>
                <Th>{t("admin.teachers.lastLogin")}</Th>
                <Th>{t("admin.teachers.joined")}</Th>
              </tr>
            </THead>
            <tbody>
              {data.teachers.map((u) => (
                <Tr key={u.id}>
                  <Td>
                    <div className="font-medium">{u.fullName}</div>
                    <div className="font-mono text-[11.5px] text-muted">@{u.username}</div>
                  </Td>
                  <Td className="text-ink-2">{u.email}</Td>
                  <Td><StatusBadge status={u.status} label={t(`status.USER_${u.status}`)} /></Td>
                  <Td className="text-ink-2">{fmtDateTime(u.lastLoginAt, locale)}</Td>
                  <Td className="text-ink-2">{fmtDate(u.createdAt, locale)}</Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
      <Card>
        <CardHeader title={t("nav.accessKeys")} description={t("admin.keys.hashedNotice")} actions={<Button size="sm" variant="secondary" onClick={() => setGenKeys(true)}>{t("admin.keys.generate")}</Button>} />
        {data.keys.length === 0 ? (
          <EmptyState title={t("admin.keys.empty")} />
        ) : (
          <Table>
            <THead>
              <tr>
                <Th>{t("admin.keys.key")}</Th>
                <Th>{t("common.type")}</Th>
                <Th>{t("common.status")}</Th>
                <Th align="right">{t("admin.keys.usage")}</Th>
                <Th>{t("admin.keys.expiresAt")}</Th>
                <Th />
              </tr>
            </THead>
            <tbody>
              {data.keys.map((k) => (
                <Tr key={k.id}>
                  <Td mono>{k.hint}{k.description && <div className="font-sans text-[11.5px] text-muted">{k.description}</div>}</Td>
                  <Td><Badge tone="outline">{t(`keyType.${k.type}`)}</Badge></Td>
                  <Td><StatusBadge status={k.status} /></Td>
                  <Td align="right" className="tnum">{k.activations} / {k.maxActivations ?? "∞"}</Td>
                  <Td className="text-ink-2">{fmtDate(k.expiresAt, locale)}</Td>
                  <Td align="right">
                    {k.status === "ACTIVE" && (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-error"
                        onClick={() =>
                          run(async () => {
                            await api(`admin/access-keys/${k.id}/revoke`, { body: {} });
                            toast(t("admin.keys.revoked"));
                            reload();
                          })
                        }
                      >
                        {t("admin.keys.revoke")}
                      </Button>
                    )}
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>

      <SchoolFormDialog open={editing} onClose={() => setEditing(false)} school={data} onSaved={() => { toast(t("common.saved")); reload(); }} />
      <KeyGenerateDialog open={genKeys} onClose={() => setGenKeys(false)} schoolId={data.id} onGenerated={reload} />
      <ConfirmDialog
        open={!!confirm}
        onClose={() => setConfirm(null)}
        title={confirm === "suspend" ? t("admin.schools.suspendTitle") : t("admin.schools.activateTitle")}
        text={confirm === "suspend" ? t("admin.schools.suspendText") : t("admin.schools.activateText")}
        confirmLabel={confirm === "suspend" ? t("admin.schools.suspend") : t("admin.schools.activate")}
        danger={confirm === "suspend"}
        busy={busy}
        onConfirm={() =>
          run(async () => {
            await api(`admin/schools/${data.id}/${confirm}`, { body: { reason: reason || undefined } });
            toast(t("common.saved"));
            setConfirm(null);
            setReason("");
            reload();
          })
        }
      >
        <Field label={t("admin.schools.reason")} hint={t("common.optional")}>
          <Textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
      </ConfirmDialog>
    </div>
  );
}
