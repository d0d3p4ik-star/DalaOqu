"use client";
import { useState } from "react";
import { Search, Users } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/form";
import { StatusBadge } from "@/components/ui/badge";
import { CopyButton, EmptyState, LoadingBlock, PageHeader, Alert } from "@/components/ui/misc";
import { Table, THead, Th, Tr, Td } from "@/components/ui/table";
import { ConfirmDialog } from "@/components/ui/confirm";
import { Dialog } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import { api } from "@/lib/client/api";
import { useAction, useApi, useDebounced } from "@/lib/client/hooks";
import { useI18n } from "@/lib/i18n/client";
import { fmtDate, fmtDateTime } from "@/lib/format";

interface Teacher {
  id: string;
  fullName: string;
  email: string;
  username: string;
  status: "ACTIVE" | "SUSPENDED";
  lastLoginAt: string | null;
  createdAt: string;
  school: { id: string; name: string; status: string } | null;
  _count: { assessments: number; classes: number; problems: number };
}

export default function AdminTeachersPage() {
  const { t, locale } = useI18n();
  const toast = useToast();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [schoolId, setSchoolId] = useState("");
  const schools = useApi<{ items: { id: string; name: string }[] }>("admin/schools");
  const dq = useDebounced(q);
  const params = new URLSearchParams();
  if (dq) params.set("q", dq);
  if (status) params.set("status", status);
  if (schoolId) params.set("schoolId", schoolId);
  const { data, reload } = useApi<{ items: Teacher[] }>(`admin/teachers?${params}`);
  const [target, setTarget] = useState<{ t: Teacher; action: "status" | "reset" } | null>(null);
  const [temp, setTemp] = useState<string | null>(null);
  const { busy, run, error } = useAction();

  return (
    <div>
      <PageHeader title={t("admin.teachers.title")} description={t("admin.teachers.subtitle")} />
      <Card>
        <div className="flex flex-wrap gap-2 border-b border-line p-3">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-muted" />
            <Input className="pl-8" placeholder={t("admin.teachers.searchPlaceholder")} value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <Select className="w-56" value={schoolId} onChange={(e) => setSchoolId(e.target.value)}>
            <option value="">{t("admin.common.allSchools")}</option>
            {schools.data?.items.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </Select>
          <Select className="w-44" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">{t("admin.common.allStatuses")}</option>
            <option value="ACTIVE">{t("status.USER_ACTIVE")}</option>
            <option value="SUSPENDED">{t("status.USER_SUSPENDED")}</option>
          </Select>
        </div>
        {!data ? (
          <LoadingBlock />
        ) : data.items.length === 0 ? (
          <EmptyState icon={<Users className="size-5" />} title={t("admin.teachers.empty")} description={t("admin.teachers.emptyHint")} />
        ) : (
          <Table>
            <THead>
              <tr>
                <Th>{t("admin.teachers.name")}</Th>
                <Th>{t("common.school")}</Th>
                <Th>{t("common.status")}</Th>
                <Th align="right">{t("nav.assessments")}</Th>
                <Th align="right">{t("common.problems")}</Th>
                <Th>{t("admin.teachers.lastLogin")}</Th>
                <Th>{t("admin.teachers.joined")}</Th>
                <Th />
              </tr>
            </THead>
            <tbody>
              {data.items.map((u) => (
                <Tr key={u.id}>
                  <Td>
                    <div className="font-medium">{u.fullName}</div>
                    <div className="text-[12px] text-muted">{u.email}</div>
                  </Td>
                  <Td className="text-ink-2">{u.school?.name ?? "—"}</Td>
                  <Td><StatusBadge status={u.status} label={t(`status.USER_${u.status}`)} /></Td>
                  <Td align="right" className="tnum">{u._count.assessments}</Td>
                  <Td align="right" className="tnum">{u._count.problems}</Td>
                  <Td className="text-ink-2">{fmtDateTime(u.lastLoginAt, locale)}</Td>
                  <Td className="text-ink-2">{fmtDate(u.createdAt, locale)}</Td>
                  <Td align="right" className="whitespace-nowrap">
                    <Button size="sm" variant="ghost" onClick={() => setTarget({ t: u, action: "reset" })}>{t("admin.teachers.resetPassword")}</Button>
                    <Button size="sm" variant="ghost" className={u.status === "ACTIVE" ? "text-error" : "text-accent"} onClick={() => setTarget({ t: u, action: "status" })}>
                      {u.status === "ACTIVE" ? t("admin.teachers.suspend") : t("admin.teachers.reactivate")}
                    </Button>
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
      <ConfirmDialog
        open={!!target}
        onClose={() => setTarget(null)}
        busy={busy}
        danger={target?.action === "status" && target.t.status === "ACTIVE"}
        title={
          target?.action === "reset"
            ? t("admin.teachers.resetTitle")
            : target?.t.status === "ACTIVE"
              ? t("admin.teachers.suspendTitle")
              : t("admin.teachers.reactivateTitle")
        }
        text={
          target?.action === "reset"
            ? t("admin.teachers.resetText", { name: target.t.fullName })
            : target?.t.status === "ACTIVE"
              ? t("admin.teachers.suspendText", { name: target?.t.fullName ?? "" })
              : t("admin.teachers.reactivateText", { name: target?.t.fullName ?? "" })
        }
        confirmLabel={t("common.confirm")}
        onConfirm={() =>
          run(async () => {
            if (!target) return;
            if (target.action === "reset") {
              const r = await api<{ temporaryPassword: string }>(`admin/teachers/${target.t.id}/reset-password`, { body: {} });
              setTemp(r.temporaryPassword);
            } else {
              await api(`admin/teachers/${target.t.id}/status`, {
                method: "PATCH",
                body: { status: target.t.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE" },
              });
              toast(t("common.saved"));
            }
            setTarget(null);
            reload();
          })
        }
      >
        {error && <Alert tone="error">{error}</Alert>}
      </ConfirmDialog>
      <Dialog open={!!temp} onClose={() => setTemp(null)} title={t("admin.teachers.tempTitle")} footer={<Button onClick={() => setTemp(null)}>{t("common.close")}</Button>}>
        <div className="space-y-3">
          <Alert tone="warning">{t("admin.teachers.tempText")}</Alert>
          <div className="flex items-center justify-between gap-3 rounded-md border border-line px-3 py-2">
            <code className="font-mono text-[14px]">{temp}</code>
            <CopyButton value={temp ?? ""} />
          </div>
        </div>
      </Dialog>
    </div>
  );
}
