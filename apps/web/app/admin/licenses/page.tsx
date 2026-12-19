"use client";
import { useEffect, useState } from "react";
import { BadgeCheck, Plus } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Field, FormError, Input, Select, Textarea } from "@/components/ui/form";
import { StatusBadge } from "@/components/ui/badge";
import { Dialog } from "@/components/ui/dialog";
import { EmptyState, LoadingBlock, PageHeader } from "@/components/ui/misc";
import { Table, THead, Th, Tr, Td } from "@/components/ui/table";
import { useToast } from "@/components/ui/toast";
import { api } from "@/lib/client/api";
import { useAction, useApi } from "@/lib/client/hooks";
import { useI18n } from "@/lib/i18n/client";
import { fmtDate } from "@/lib/format";

interface License {
  id: string;
  type: string;
  status: string;
  effectiveStatus: string;
  maxTeachers: number | null;
  maxStudents: number | null;
  startsAt: string;
  expiresAt: string | null;
  notes: string | null;
  school: { id: string; name: string; status: string };
}

const TYPES = ["TRIAL", "BASIC", "STANDARD", "ENTERPRISE"];

function LicenseDialog({ open, onClose, license, onSaved }: { open: boolean; onClose: () => void; license: License | null; onSaved: () => void }) {
  const { t } = useI18n();
  const schools = useApi<{ items: { id: string; name: string }[] }>(open && !license ? "admin/schools" : null);
  const { busy, error, run, setError } = useAction();
  const [f, setF] = useState({ schoolId: "", type: "STANDARD", status: "ACTIVE", maxTeachers: "", maxStudents: "", expiresAt: "", notes: "" });
  useEffect(() => {
    if (!open) return;
    setError(null);
    setF({
      schoolId: license?.school.id ?? "",
      type: license?.type ?? "STANDARD",
      status: license?.status ?? "ACTIVE",
      maxTeachers: license?.maxTeachers?.toString() ?? "",
      maxStudents: license?.maxStudents?.toString() ?? "",
      expiresAt: license?.expiresAt?.slice(0, 10) ?? "",
      notes: license?.notes ?? "",
    });
  }, [open, license, setError]);
  const set = (k: keyof typeof f, v: string) => setF((x) => ({ ...x, [k]: v }));
  const num = (v: string) => (v ? Number(v) : null);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={license ? t("admin.licenses.edit") : t("admin.licenses.new")}
      description={license ? license.school.name : t("admin.licenses.newHint")}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{t("common.cancel")}</Button>
          <Button
            loading={busy}
            onClick={() =>
              run(async () => {
                const body = { type: f.type, maxTeachers: num(f.maxTeachers), maxStudents: num(f.maxStudents), expiresAt: f.expiresAt || null, notes: f.notes || null };
                if (license) await api(`admin/licenses/${license.id}`, { method: "PATCH", body: { ...body, status: f.status } });
                else await api("admin/licenses", { body: { ...body, schoolId: f.schoolId } });
                onSaved();
                onClose();
              })
            }
          >
            {t("common.save")}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <FormError>{error}</FormError>
        {!license && (
          <Field label={t("common.school")}>
            <Select value={f.schoolId} onChange={(e) => set("schoolId", e.target.value)}>
              <option value="">{t("common.select")}</option>
              {schools.data?.items.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </Select>
          </Field>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("common.type")}>
            <Select value={f.type} onChange={(e) => set("type", e.target.value)}>
              {TYPES.map((x) => <option key={x} value={x}>{t(`licenseType.${x}`)}</option>)}
            </Select>
          </Field>
          {license && (
            <Field label={t("common.status")}>
              <Select value={f.status} onChange={(e) => set("status", e.target.value)}>
                {["ACTIVE", "EXPIRED", "REVOKED"].map((x) => <option key={x} value={x}>{t(`status.${x}`)}</option>)}
              </Select>
            </Field>
          )}
          <Field label={t("admin.licenses.maxTeachers")}>
            <Input type="number" min={1} placeholder="∞" value={f.maxTeachers} onChange={(e) => set("maxTeachers", e.target.value)} />
          </Field>
          <Field label={t("admin.licenses.maxStudents")}>
            <Input type="number" min={1} placeholder="∞" value={f.maxStudents} onChange={(e) => set("maxStudents", e.target.value)} />
          </Field>
          <Field label={t("admin.schools.expiresAt")} hint={t("admin.licenses.expiryHint")}>
            <Input type="date" value={f.expiresAt} onChange={(e) => set("expiresAt", e.target.value)} />
          </Field>
        </div>
        <Field label={t("common.notes")}>
          <Textarea rows={2} value={f.notes} onChange={(e) => set("notes", e.target.value)} />
        </Field>
      </div>
    </Dialog>
  );
}

export default function LicensesPage() {
  const { t, locale } = useI18n();
  const toast = useToast();
  const { data, reload } = useApi<{ items: License[] }>("admin/licenses");
  const [editing, setEditing] = useState<License | null | "new">(null);

  return (
    <div>
      <PageHeader
        title={t("admin.licenses.title")}
        description={t("admin.licenses.subtitle")}
        actions={<Button icon={<Plus className="size-4" />} onClick={() => setEditing("new")}>{t("admin.licenses.new")}</Button>}
      />
      <Card>
        {!data ? (
          <LoadingBlock />
        ) : data.items.length === 0 ? (
          <EmptyState icon={<BadgeCheck className="size-5" />} title={t("admin.licenses.none")} description={t("admin.licenses.emptyHint")} />
        ) : (
          <Table>
            <THead>
              <tr>
                <Th>{t("common.school")}</Th>
                <Th>{t("common.type")}</Th>
                <Th>{t("common.status")}</Th>
                <Th>{t("admin.licenses.seats")}</Th>
                <Th>{t("admin.licenses.period")}</Th>
                <Th />
              </tr>
            </THead>
            <tbody>
              {data.items.map((l) => (
                <Tr key={l.id}>
                  <Td className="font-medium">{l.school.name}</Td>
                  <Td>{t(`licenseType.${l.type}`)}</Td>
                  <Td><StatusBadge status={l.effectiveStatus} /></Td>
                  <Td className="tnum text-ink-2">{l.maxTeachers ?? "∞"} / {l.maxStudents ?? "∞"}</Td>
                  <Td className="text-ink-2">{fmtDate(l.startsAt, locale)} — {l.expiresAt ? fmtDate(l.expiresAt, locale) : "∞"}</Td>
                  <Td align="right"><Button size="sm" variant="ghost" onClick={() => setEditing(l)}>{t("common.edit")}</Button></Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
      <LicenseDialog
        open={editing !== null}
        license={editing === "new" ? null : editing}
        onClose={() => setEditing(null)}
        onSaved={() => {
          toast(t("common.saved"));
          reload();
        }}
      />
    </div>
  );
}
