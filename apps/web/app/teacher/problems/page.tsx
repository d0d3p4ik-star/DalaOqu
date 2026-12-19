"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { BookOpen, Plus, Search, Sparkles } from "lucide-react";
import { Card } from "@/components/ui/card";
import { ButtonLink } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/form";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { EmptyState, LoadingBlock, PageHeader, Tabs } from "@/components/ui/misc";
import { Table, THead, Th, Tr, Td } from "@/components/ui/table";
import { useApi, useDebounced } from "@/lib/client/hooks";
import { useI18n } from "@/lib/i18n/client";
import { fmtDate } from "@/lib/format";

interface Row {
  id: string;
  title: string;
  difficulty: string;
  language: "CPP" | "PYTHON" | null;
  topic: string;
  tags: string[];
  points: number;
  status: string;
  source: "MANUAL" | "AI";
  validatedAt: string | null;
  updatedAt: string;
  author: string;
  isOwner: boolean;
  testCount: number;
  usedInAssessments: number;
  variantCount: number;
}

export default function ProblemLibrary() {
  const { t, locale } = useI18n();
  const router = useRouter();
  const [scope, setScope] = useState<"all" | "mine" | "school">("all");
  const [q, setQ] = useState("");
  const [language, setLanguage] = useState("");
  const [difficulty, setDifficulty] = useState("");
  const [status, setStatus] = useState("");
  const [topic, setTopic] = useState("");
  const dq = useDebounced(q);
  const params = new URLSearchParams({ scope });
  if (dq) params.set("q", dq);
  if (language) params.set("language", language);
  if (difficulty) params.set("difficulty", difficulty);
  if (status) params.set("status", status);
  if (topic) params.set("topic", topic);
  const { data } = useApi<{ items: Row[]; topics: string[] }>(`problems?${params}`);
  const filtered = !!(q || language || difficulty || status || topic);

  return (
    <div>
      <PageHeader
        title={t("teacher.problems.title")}
        description={t("teacher.problems.subtitle")}
        actions={
          <>
            <ButtonLink href="/teacher/ai" variant="secondary" icon={<Sparkles className="size-4" />}>{t("nav.aiGenerator")}</ButtonLink>
            <ButtonLink href="/teacher/problems/new" icon={<Plus className="size-4" />}>{t("teacher.problems.new")}</ButtonLink>
          </>
        }
      />
      <Card>
        <Tabs
          className="px-3"
          value={scope}
          onChange={setScope}
          tabs={[
            { value: "all", label: t("teacher.problems.scopeAll") },
            { value: "mine", label: t("teacher.problems.scopeMine") },
            { value: "school", label: t("teacher.problems.scopeSchool") },
          ]}
        />
        <div className="flex flex-wrap gap-2 border-b border-line p-3">
          <div className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-muted" />
            <Input className="pl-8" placeholder={t("teacher.problems.search")} value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <Select className="w-40" value={language} onChange={(e) => setLanguage(e.target.value)} aria-label={t("teacher.problems.language")}>
            <option value="">{t("teacher.problems.anyLanguage")}</option>
            <option value="CPP">C++</option>
            <option value="PYTHON">Python</option>
          </Select>
          <Select className="w-36" value={difficulty} onChange={(e) => setDifficulty(e.target.value)} aria-label={t("teacher.problems.difficulty")}>
            <option value="">{t("teacher.problems.anyDifficulty")}</option>
            {["EASY", "MEDIUM", "HARD"].map((d) => <option key={d} value={d}>{t(`difficulty.${d}`)}</option>)}
          </Select>
          <Select className="w-40" value={topic} onChange={(e) => setTopic(e.target.value)} aria-label={t("teacher.problems.topic")}>
            <option value="">{t("teacher.problems.anyTopic")}</option>
            {data?.topics.map((tp) => <option key={tp} value={tp}>{tp}</option>)}
          </Select>
          {scope !== "school" && (
            <Select className="w-36" value={status} onChange={(e) => setStatus(e.target.value)} aria-label={t("common.status")}>
              <option value="">{t("admin.common.allStatuses")}</option>
              <option value="DRAFT">{t("status.DRAFT")}</option>
              <option value="PUBLISHED">{t("status.PUBLISHED")}</option>
            </Select>
          )}
        </div>
        {!data ? (
          <LoadingBlock />
        ) : data.items.length === 0 ? (
          <EmptyState
            icon={<BookOpen className="size-5" />}
            title={filtered ? t("common.noResults") : t("teacher.problems.empty")}
            description={filtered ? undefined : t("teacher.problems.emptyHint")}
            action={!filtered ? <ButtonLink href="/teacher/problems/new">{t("teacher.problems.new")}</ButtonLink> : undefined}
          />
        ) : (
          <Table>
            <THead>
              <tr>
                <Th>{t("teacher.problems.titleField")}</Th>
                <Th>{t("teacher.problems.topic")}</Th>
                <Th>{t("teacher.problems.difficulty")}</Th>
                <Th>{t("teacher.problems.language")}</Th>
                <Th align="right">{t("teacher.problems.tests")}</Th>
                <Th>{t("common.status")}</Th>
                <Th>{t("teacher.problems.author")}</Th>
                <Th>{t("common.updatedAt")}</Th>
              </tr>
            </THead>
            <tbody>
              {data.items.map((p) => (
                <Tr key={p.id} onClick={() => router.push(`/teacher/problems/${p.id}`)}>
                  <Td>
                    <div className="flex items-center gap-2">
                      <span className="font-medium">{p.title}</span>
                      {p.source === "AI" && <Badge tone="outline">AI</Badge>}
                      {p.variantCount > 0 && <Badge tone="outline">{t("teacher.problems.variantsCount", { count: p.variantCount })}</Badge>}
                    </div>
                    {p.tags.length > 0 && <div className="text-[12px] text-muted">{p.tags.join(" · ")}</div>}
                  </Td>
                  <Td className="text-ink-2">{p.topic || "—"}</Td>
                  <Td>{t(`difficulty.${p.difficulty}`)}</Td>
                  <Td>{t(`lang.${p.language ?? "ANY"}`)}</Td>
                  <Td align="right" className="tnum">{p.isOwner ? p.testCount : "—"}</Td>
                  <Td><StatusBadge status={p.status} /></Td>
                  <Td className="text-ink-2">{p.isOwner ? t("teacher.problems.me") : p.author}</Td>
                  <Td className="text-ink-2">{fmtDate(p.updatedAt, locale)}</Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </div>
  );
}
