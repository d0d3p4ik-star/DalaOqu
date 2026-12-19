"use client";
import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Building2, Plus, Search } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/form";
import { StatusBadge, Badge } from "@/components/ui/badge";
import { EmptyState, LoadingBlock, PageHeader } from "@/components/ui/misc";
import { Table, THead, Th, Tr, Td } from "@/components/ui/table";
import { useApi, useDebounced } from "@/lib/client/hooks";
import { useI18n } from "@/lib/i18n/client";
import { fmtDate } from "@/lib/format";
import { SchoolFormDialog, type SchoolRow } from "../admin-dialogs";

function SchoolsInner() {
  const { t, locale } = useI18n();
  const router = useRouter();
  const sp = useSearchParams();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [creating, setCreating] = useState(false);
  useEffect(() => {
    if (sp.get("new")) setCreating(true);
  }, [sp]);
  const dq = useDebounced(q);
  const params = new URLSearchParams();
  if (dq) params.set("q", dq);
  if (status) params.set("status", status);
  const { data, reload } = useApi<{ items: SchoolRow[] }>(`admin/schools?${params}`);

  return (
    <div>
      <PageHeader
        title={t("admin.schools.title")}
        description={t("admin.schools.subtitle")}
        actions={<Button icon={<Plus className="size-4" />} onClick={() => setCreating(true)}>{t("admin.schools.new")}</Button>}
      />
      <Card>
        <div className="flex flex-wrap gap-2 border-b border-line p-3">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-muted" />
            <Input className="pl-8" placeholder={t("admin.schools.searchPlaceholder")} value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <Select className="w-48" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">{t("admin.common.allStatuses")}</option>
            {["ACTIVE", "PENDING", "SUSPENDED", "EXPIRED"].map((s) => (
              <option key={s} value={s}>{t(`status.${s}`)}</option>
            ))}
          </Select>
        </div>
        {!data ? (
          <LoadingBlock />
        ) : data.items.length === 0 ? (
          <EmptyState
            icon={<Building2 className="size-5" />}
            title={q || status ? t("common.noResults") : t("admin.schools.empty")}
            description={q || status ? undefined : t("admin.schools.emptyHint")}
            action={!q && !status ? <Button onClick={() => setCreating(true)}>{t("admin.schools.new")}</Button> : undefined}
          />
        ) : (
          <Table>
            <THead>
              <tr>
                <Th>{t("admin.schools.name")}</Th>
                <Th>{t("admin.schools.city")}</Th>
                <Th>{t("common.status")}</Th>
                <Th>{t("admin.schools.license")}</Th>
                <Th align="right">{t("nav.teachers")}</Th>
                <Th align="right">{t("nav.students")}</Th>
                <Th>{t("admin.schools.expiresAt")}</Th>
                <Th>{t("admin.schools.registered")}</Th>
              </tr>
            </THead>
            <tbody>
              {data.items.map((s) => (
                <Tr key={s.id} onClick={() => router.push(`/admin/schools/${s.id}`)}>
                  <Td>
                    <div className="font-medium">{s.name}</div>
                    <div className="font-mono text-[11.5px] text-muted">{s.slug}</div>
                  </Td>
                  <Td className="text-ink-2">{s.city}, {s.country}</Td>
                  <Td><StatusBadge status={s.effectiveStatus} /></Td>
                  <Td>{s.license ? <Badge tone="outline">{t(`licenseType.${s.license.type}`)}</Badge> : <span className="text-muted">—</span>}</Td>
                  <Td align="right" className="tnum">{s.counts?.teachers ?? 0}</Td>
                  <Td align="right" className="tnum">{s.counts?.students ?? 0}</Td>
                  <Td className="text-ink-2">{fmtDate(s.expiresAt, locale)}</Td>
                  <Td className="text-ink-2">{fmtDate(s.createdAt, locale)}</Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
      <SchoolFormDialog
        open={creating}
        onClose={() => {
          setCreating(false);
          if (sp.get("new")) router.replace("/admin/schools");
        }}
        onSaved={(s) => {
          reload();
          router.push(`/admin/schools/${s.id}`);
        }}
      />
    </div>
  );
}

export default function SchoolsPage() {
  return (
    <Suspense>
      <SchoolsInner />
    </Suspense>
  );
}
