"use client";
import { useState } from "react";
import { KeyRound, Plus } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/form";
import { StatusBadge, Badge } from "@/components/ui/badge";
import { EmptyState, LoadingBlock, PageHeader, Alert } from "@/components/ui/misc";
import { Table, THead, Th, Tr, Td } from "@/components/ui/table";
import { useApi } from "@/lib/client/hooks";
import { KeyRowActions, KeyValueCell } from "@/components/admin/key-actions";
import { useI18n } from "@/lib/i18n/client";
import { fmtDate } from "@/lib/format";
import { KeyGenerateDialog } from "../admin-dialogs";

interface KeyRow {
  id: string;
  type: string;
  hint: string;
  rawKey: string | null;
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
  const [type, setType] = useState("");
  const [schoolId, setSchoolId] = useState("");
  const [gen, setGen] = useState(false);
  const schools = useApi<{ items: { id: string; name: string }[] }>("admin/schools");
  const params = new URLSearchParams();
  if (type) params.set("type", type);
  if (schoolId) params.set("schoolId", schoolId);
  const { data, reload } = useApi<{ items: KeyRow[] }>(`admin/access-keys?${params}`);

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
                  <Td><KeyValueCell k={k} /></Td>
                  <Td><Badge tone="outline">{t(`keyType.${k.type}`)}</Badge></Td>
                  <Td className="text-ink-2">{k.schoolName}</Td>
                  <Td><StatusBadge status={k.status} /></Td>
                  <Td align="right" className="tnum">{k.activations} / {k.maxActivations ?? "∞"}</Td>
                  <Td className="text-ink-2">{fmtDate(k.expiresAt, locale)}</Td>
                  <Td className="text-ink-2">{fmtDate(k.createdAt, locale)}</Td>
                  <Td align="right">
                    <KeyRowActions k={k} onChanged={reload} />
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
      <KeyGenerateDialog open={gen} onClose={() => setGen(false)} onGenerated={reload} />
    </div>
  );
}
