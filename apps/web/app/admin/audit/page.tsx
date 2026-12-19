"use client";
import { useEffect, useState } from "react";
import { ScrollText, Search } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/form";
import { EmptyState, LoadingBlock, PageHeader } from "@/components/ui/misc";
import { Table, THead, Th, Tr, Td } from "@/components/ui/table";
import { api } from "@/lib/client/api";
import { useDebounced } from "@/lib/client/hooks";
import { useI18n } from "@/lib/i18n/client";
import { fmtDateTime } from "@/lib/format";
import { auditLabel } from "../audit-label";

interface Row {
  id: string;
  action: string;
  actorLabel: string | null;
  targetType: string | null;
  targetId: string | null;
  schoolName: string | null;
  metadata: Record<string, unknown>;
  ip: string | null;
  createdAt: string;
}

const GROUPS = ["auth.", "school.", "teacher.", "key.", "license.", "settings.", "admin."];

export default function AuditPage() {
  const { t, locale } = useI18n();
  const [action, setAction] = useState("");
  const [q, setQ] = useState("");
  const dq = useDebounced(q);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);

  const fetchPage = async (c: string | null) => {
    const p = new URLSearchParams({ limit: "50" });
    if (action) p.set("action", action);
    if (dq) p.set("q", dq);
    if (c) p.set("cursor", c);
    return api<{ items: Row[]; nextCursor: string | null }>(`admin/audit-logs?${p}`);
  };

  useEffect(() => {
    let alive = true;
    fetchPage(null).then((r) => {
      if (!alive) return;
      setRows(r.items);
      setCursor(r.nextCursor);
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [action, dq]);

  return (
    <div>
      <PageHeader title={t("admin.audit.title")} description={t("admin.audit.subtitle")} />
      <Card>
        <div className="flex flex-wrap gap-2 border-b border-line p-3">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-muted" />
            <Input className="pl-8" placeholder={t("admin.audit.searchPlaceholder")} value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <Select className="w-56" value={action} onChange={(e) => setAction(e.target.value)}>
            <option value="">{t("admin.audit.allActions")}</option>
            {GROUPS.map((g) => <option key={g} value={g}>{t(`admin.audit.group.${g.replace(".", "")}`)}</option>)}
          </Select>
        </div>
        {!rows ? (
          <LoadingBlock />
        ) : rows.length === 0 ? (
          <EmptyState icon={<ScrollText className="size-5" />} title={t("admin.audit.empty")} />
        ) : (
          <>
            <Table>
              <THead>
                <tr>
                  <Th>{t("admin.audit.time")}</Th>
                  <Th>{t("admin.audit.action")}</Th>
                  <Th>{t("admin.audit.actor")}</Th>
                  <Th>{t("admin.audit.target")}</Th>
                  <Th>{t("common.school")}</Th>
                  <Th>IP</Th>
                </tr>
              </THead>
              <tbody>
                {rows.map((r) => (
                  <Tr key={r.id}>
                    <Td className="whitespace-nowrap text-ink-2 tnum">{fmtDateTime(r.createdAt, locale)}</Td>
                    <Td>
                      <div>{auditLabel(t, r.action)}</div>
                      <div className="font-mono text-[11px] text-muted">{r.action}</div>
                    </Td>
                    <Td className="text-ink-2">{r.actorLabel ?? "—"}</Td>
                    <Td className="text-[12px] text-muted">
                      {r.targetType ?? "—"}
                      {Object.keys(r.metadata ?? {}).length > 0 && (
                        <div className="max-w-[280px] truncate font-mono text-[11px]" title={JSON.stringify(r.metadata)}>
                          {JSON.stringify(r.metadata)}
                        </div>
                      )}
                    </Td>
                    <Td className="text-ink-2">{r.schoolName ?? "—"}</Td>
                    <Td mono className="text-muted">{r.ip ?? "—"}</Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
            {cursor && (
              <div className="border-t border-line p-3 text-center">
                <Button
                  variant="secondary"
                  size="sm"
                  loading={loadingMore}
                  onClick={async () => {
                    setLoadingMore(true);
                    const r = await fetchPage(cursor).finally(() => setLoadingMore(false));
                    setRows((x) => [...(x ?? []), ...r.items]);
                    setCursor(r.nextCursor);
                  }}
                >
                  {t("common.more")}
                </Button>
              </div>
            )}
          </>
        )}
      </Card>
    </div>
  );
}
