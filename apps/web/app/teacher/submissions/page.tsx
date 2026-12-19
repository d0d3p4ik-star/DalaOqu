"use client";
import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowDownUp, Download, ListChecks, Search } from "lucide-react";
import type { VerdictCode } from "@dalaoqu/shared";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/form";
import { Badge, VerdictBadge } from "@/components/ui/badge";
import { EmptyState, LoadingBlock, PageHeader } from "@/components/ui/misc";
import { Table, THead, Th, Tr, Td } from "@/components/ui/table";
import { api } from "@/lib/client/api";
import { useApi, useDebounced } from "@/lib/client/hooks";
import { useI18n } from "@/lib/i18n/client";
import { fmtTime, fmtDate } from "@/lib/format";

interface Item {
  id: string;
  createdAt: string;
  language: "CPP" | "PYTHON";
  verdict: VerdictCode;
  points: number;
  timeMs: number | null;
  memoryKb: number | null;
  attemptNumber: number;
  testsPassed: number;
  testsTotal: number;
  isAuto: boolean;
  attemptRefunded: boolean;
  participantId: string;
  participantNumber: number;
  studentName: string;
  studentCode: string | null;
  assessmentProblemId: string;
  problemLabel: string;
  problemTitle: string;
  roomId: string;
}

const VERDICTS: VerdictCode[] = ["ACCEPTED", "WRONG_ANSWER", "COMPILATION_ERROR", "RUNTIME_ERROR", "TIME_LIMIT_EXCEEDED", "MEMORY_LIMIT_EXCEEDED", "OUTPUT_LIMIT_EXCEEDED", "PENDING", "INTERNAL_ERROR"];

function Monitor() {
  const { t, locale } = useI18n();
  const router = useRouter();
  const sp = useSearchParams();
  const [assessment, setAssessment] = useState(sp.get("assessment") ?? "");
  const [room, setRoom] = useState(sp.get("room") ?? "");
  const [problem, setProblem] = useState("");
  const [verdict, setVerdict] = useState("");
  const [participant, setParticipant] = useState(sp.get("participant") ?? "");
  const [sort, setSort] = useState<"desc" | "asc">("desc");
  const [q, setQ] = useState("");
  const [more, setMore] = useState<Item[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const dq = useDebounced(q);

  const { data: assessments } = useApi<{ id: string; title: string; status: string }[]>("assessments?status=PUBLISHED");
  useEffect(() => {
    if (!assessment && assessments?.length) setAssessment(assessments[0]!.id);
  }, [assessments, assessment]);
  const { data: detail } = useApi<{ problems: { id: string; position: number; title: string }[]; rooms: { id: string; code: string; status: string }[] }>(assessment ? `assessments/${assessment}` : null);

  const params = new URLSearchParams({ sort, take: "100" });
  if (room) params.set("roomId", room);
  if (problem) params.set("assessmentProblemId", problem);
  if (verdict) params.set("verdict", verdict);
  if (participant) params.set("participantId", participant);
  if (dq) params.set("q", dq);
  const path = assessment ? `assessments/${assessment}/submissions?${params}` : null;
  const { data } = useApi<{ items: Item[]; nextCursor: string | null }>(path, { pollMs: 3000 });
  useEffect(() => {
    setMore([]);
    setCursor(null);
  }, [path]);
  const nextCursor = cursor ?? data?.nextCursor ?? null;
  const items = [...(data?.items ?? []), ...more];

  const loadMore = async () => {
    if (!nextCursor || !assessment) return;
    const r = await api<{ items: Item[]; nextCursor: string | null }>(`assessments/${assessment}/submissions?${params}&cursor=${nextCursor}`);
    setMore((m) => [...m, ...r.items]);
    setCursor(r.nextCursor ?? "");
  };

  return (
    <div>
      <PageHeader
        title={t("teacher.submissions.title")}
        description={t("teacher.submissions.subtitle")}
        actions={
          assessment && (
            <a href={`/api/v1/assessments/${assessment}/submissions/export?${params}`} className="inline-flex h-9 items-center gap-2 rounded-md border border-line bg-card px-3.5 text-sm font-medium hover:border-line-strong">
              <Download className="size-4" /> {t("common.exportCsv")}
            </a>
          )
        }
      />
      <Card>
        <div className="flex flex-wrap gap-2 border-b border-line p-3">
          <Select className="w-64" value={assessment} onChange={(e) => (setAssessment(e.target.value), setRoom(""), setProblem(""), setParticipant(""))} aria-label={t("common.assessment")}>
            {!assessments?.length && <option value="">{t("teacher.submissions.noAssessments")}</option>}
            {assessments?.map((a) => <option key={a.id} value={a.id}>{a.title}</option>)}
          </Select>
          <Select className="w-40" value={room} onChange={(e) => setRoom(e.target.value)} aria-label={t("teacher.rooms.code")}>
            <option value="">{t("teacher.submissions.allRooms")}</option>
            {detail?.rooms.map((r) => <option key={r.id} value={r.id}>{r.code}</option>)}
          </Select>
          <Select className="w-44" value={problem} onChange={(e) => setProblem(e.target.value)} aria-label={t("common.problem")}>
            <option value="">{t("teacher.submissions.allProblems")}</option>
            {detail?.problems.map((p, i) => <option key={p.id} value={p.id}>{String.fromCharCode(65 + i)}. {p.title}</option>)}
          </Select>
          <Select className="w-48" value={verdict} onChange={(e) => setVerdict(e.target.value)} aria-label={t("teacher.problems.verdict")}>
            <option value="">{t("teacher.submissions.allVerdicts")}</option>
            {VERDICTS.map((v) => <option key={v} value={v}>{t(`verdict.${v}`)}</option>)}
          </Select>
          <div className="relative min-w-[180px] flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-muted" />
            <Input className="pl-8" placeholder={t("teacher.submissions.searchStudent")} value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <Button variant="secondary" icon={<ArrowDownUp className="size-4" />} onClick={() => setSort(sort === "desc" ? "asc" : "desc")}>
            {sort === "desc" ? t("teacher.submissions.newest") : t("teacher.submissions.oldest")}
          </Button>
          {participant && <Button variant="ghost" onClick={() => setParticipant("")}>{t("teacher.submissions.clearStudent")}</Button>}
        </div>
        {!assessment ? (
          <EmptyState icon={<ListChecks className="size-5" />} title={t("teacher.submissions.noAssessments")} description={t("teacher.submissions.noAssessmentsHint")} />
        ) : !data ? (
          <LoadingBlock />
        ) : items.length === 0 ? (
          <EmptyState icon={<ListChecks className="size-5" />} title={t("teacher.submissions.empty")} />
        ) : (
          <>
            <div className="overflow-x-auto">
              <Table>
                <THead>
                  <tr>
                    <Th>ID</Th>
                    <Th>{t("teacher.submissions.when")}</Th>
                    <Th>{t("common.student")}</Th>
                    <Th>{t("common.problem")}</Th>
                    <Th>{t("teacher.assessments.language")}</Th>
                    <Th>{t("teacher.problems.verdict")}</Th>
                    <Th align="right">{t("teacher.submissions.attempt")}</Th>
                    <Th align="right">{t("teacher.problems.time")}</Th>
                    <Th align="right">{t("teacher.submissions.memory")}</Th>
                    <Th align="right">{t("common.points")}</Th>
                  </tr>
                </THead>
                <tbody>
                  {items.map((s) => (
                    <Tr key={s.id} onClick={() => router.push(`/teacher/submissions/${s.id}?assessment=${assessment}`)}>
                      <Td mono className="text-muted">{s.id.slice(-7)}</Td>
                      <Td className="whitespace-nowrap text-ink-2 tnum">
                        {fmtTime(s.createdAt, locale)}
                        <div className="text-[11px] text-muted">{fmtDate(s.createdAt, locale)}</div>
                      </Td>
                      <Td>
                        <button
                          className="text-left font-medium hover:underline"
                          onClick={(e) => {
                            e.stopPropagation();
                            setParticipant(s.participantId);
                          }}
                        >
                          {s.studentName}
                        </button>
                        <div className="text-[11.5px] text-muted">{s.studentCode ?? `#${s.participantNumber}`}</div>
                      </Td>
                      <Td>
                        <span className="font-mono font-medium">{s.problemLabel}</span>
                        <span className="ml-1.5 text-ink-2">{s.problemTitle}</span>
                      </Td>
                      <Td>{s.language === "CPP" ? "C++" : "Python"}</Td>
                      <Td>
                        <div className="flex items-center gap-1.5">
                          <VerdictBadge verdict={s.verdict} />
                          {s.verdict !== "PENDING" && s.verdict !== "ACCEPTED" && s.verdict !== "COMPILATION_ERROR" && s.testsTotal > 0 && (
                            <span className="text-[11.5px] text-muted tnum">{s.testsPassed}/{s.testsTotal}</span>
                          )}
                          {s.isAuto && <Badge tone="outline">{t("teacher.submissions.auto")}</Badge>}
                          {s.attemptRefunded && <Badge tone="outline">{t("teacher.submissions.refunded")}</Badge>}
                        </div>
                      </Td>
                      <Td align="right" className="tnum">{s.attemptNumber}</Td>
                      <Td align="right" className="text-ink-2 tnum">{s.timeMs != null ? `${s.timeMs} ${t("common.ms")}` : "—"}</Td>
                      <Td align="right" className="text-ink-2 tnum">{s.memoryKb != null ? `${Math.round(s.memoryKb / 1024)} ${t("common.mb")}` : "—"}</Td>
                      <Td align="right" className="font-semibold tnum">{s.points}</Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            </div>
            {nextCursor && (
              <div className="border-t border-line p-3 text-center">
                <Button variant="secondary" size="sm" onClick={loadMore}>{t("common.more")}</Button>
              </div>
            )}
          </>
        )}
      </Card>
    </div>
  );
}

export default function SubmissionsPage() {
  return (
    <Suspense>
      <Monitor />
    </Suspense>
  );
}
