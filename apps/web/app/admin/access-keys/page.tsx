"use client";
import { useState } from "react";
import { KeyRound, Plus } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/form";
import { StatusBadge, Badge } from "@/components/ui/badge";
import { EmptyState, LoadingBlock, PageHeader, Alert } from "@/components/ui/misc";
import { Table, THead, Th, Tr, Td } from "@/components/ui/table";
import { ConfirmDialog } from "@/components/ui/confirm";
import { useToast } from "@/components/ui/toast";
import { api } from "@/lib/client/api";
import { useAction, useApi } from "@/lib/client/hooks";
import { useI18n } from "@/lib/i18n/client";
import { fmtDate } from "@/lib/format";
import { KeyGenerateDialog } from "../admin-dialogs";

interface KeyRow {
  id: string;
  type: string;
  hint: string;
  schoolName: string | null;
  status: string;
  activations: number;
  maxActivations: number | null;
  expiresAt: string | null;
  createdAt: string;
  createdBy: string | null;
  description: string | null;
}

export default function AccessKeysPage() {
  const { t, locale } = useI18n();
  const toast = useToast();
  const [type, setType] = useState("");
  const [schoolId, setSchoolId] = useState("");
  const [gen, setGen] = useState(false);
  const [revoke, setRevoke] = useState<KeyRow | null>(null);
  const schools = useApi<{ items: { id: string; name: string }[] }>("admin/schools");
  const params = new URLSearchParams();
  if (type) params.set("type", type);
  if (schoolId) params.set("schoolId", schoolId);
  const { data, reload } = useApi<{ items: KeyRow[] }>(`admin/access-keys?${params}`);
  const { busy, run } = useAction();

  return (
    <div>
      <PageHeader
        title={t("admin.keys.title")}
        description={t("admin.keys.subtitle")}
        actions={<Button icon={<Plus className="size-4" />} onClick={() => setGen(true)}>{t("admin.keys.generate")}</Button>}
      />
      <Alert className="mb-5">{t("admin.keys.explainer")}</Alert>
      <Card>
        <div className="flex flex-wrap gap-2 border-b border-line p-3">
          <Select className="w-60" value={type} onChange={(e) => setType(e.target.value)}>
            <option value="">{t("admin.keys.allTypes")}</option>
            <option value="SCHOOL_ACCESS">{t("keyType.SCHOOL_ACCESS")}</option>
            <option value="TEACHER_INVITATION">{t("keyType.TEACHER_INVITATION")}</option>
          </Select>
          <Select className="w-56" value={schoolId} onChange={(e) => setSchoolId(e.target.value)}>
            <option value="">{t("admin.common.allSchools")}</option>
            {schools.data?.items.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </Select>
        </div>
        {!data ? (
          <LoadingBlock />
        ) : data.items.length === 0 ? (
          <EmptyState icon={<KeyRound className="size-5" />} title={t("admin.keys.empty")} description={t("admin.keys.emptyHint")} />
        ) : (
          <Table>
            <THead>
              <tr>
                <Th>{t("admin.keys.key")}</Th>
                <Th>{t("common.type")}</Th>
                <Th>{t("common.school")}</Th>
                <Th>{t("common.status")}</Th>
                <Th align="right">{t("admin.keys.usage")}</Th>
                <Th>{t("admin.keys.expiresAt")}</Th>
                <Th>{t("common.createdAt")}</Th>
                <Th />
              </tr>
            </THead>
            <tbody>
              {data.items.map((k) => (
                <Tr key={k.id}>
                  <Td mono>
                    {k.hint}
                    {k.description && <div className="font-sans text-[11.5px] text-muted">{k.description}</div>}
                  </Td>
                  <Td><Badge tone="outline">{t(`keyType.${k.type}`)}</Badge></Td>
                  <Td className="text-ink-2">{k.schoolName}</Td>
                  <Td><StatusBadge status={k.status} /></Td>
                  <Td align="right" className="tnum">{k.activations} / {k.maxActivations ?? "∞"}</Td>
                  <Td className="text-ink-2">{fmtDate(k.expiresAt, locale)}</Td>
                  <Td className="text-ink-2">{fmtDate(k.createdAt, locale)}</Td>
                  <Td align="right">
                    {k.status === "ACTIVE" && (
                      <Button size="sm" variant="ghost" className="text-error" onClick={() => setRevoke(k)}>{t("admin.keys.revoke")}</Button>
                    )}
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
      <KeyGenerateDialog open={gen} onClose={() => setGen(false)} onGenerated={reload} />
      <ConfirmDialog
        open={!!revoke}
        onClose={() => setRevoke(null)}
        danger
        busy={busy}
        title={t("admin.keys.revokeTitle")}
        text={t("admin.keys.revokeText", { hint: revoke?.hint ?? "" })}
        confirmLabel={t("admin.keys.revoke")}
        onConfirm={() =>
          run(async () => {
            await api(`admin/access-keys/${revoke!.id}/revoke`, { body: {} });
            toast(t("admin.keys.revoked"));
            setRevoke(null);
            reload();
          })
        }
      />
    </div>
  );
}
