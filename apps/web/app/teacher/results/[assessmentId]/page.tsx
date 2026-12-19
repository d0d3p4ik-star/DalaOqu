"use client";
import { Suspense, use, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { BarChart3, Download, Flag, GitCompare } from "lucide-react";
import { Card, CardHeader } from "@/components/ui/card";
import { ButtonLink } from "@/components/ui/button";
import { Select } from "@/components/ui/form";
import { Badge, StatusBadge, VerdictBadge } from "@/components/ui/badge";
import { Alert, EmptyState, LoadingBlock, PageHeader, Stat, Tabs } from "@/components/ui/misc";
import { Table, THead, Th, Tr, Td } from "@/components/ui/table";
import { useApi } from "@/lib/client/hooks";
import { useI18n } from "@/lib/i18n/client";
import { cx, fmtDuration, fmtNum, fmtPercent } from "@/lib/format";
import type { VerdictCode } from "@dalaoqu/shared";

interface Results {
  assessment: { id: string; title: string };
  mode: "EXAM" | "PRACTICE";
  maxScore: number;
  summary: { participants: number; completed: number; completionRate: number | null; average: number | null; highest: number | null; lowest: number | null; flagged: number };
  rows: {
    rank: number;
    participantId: string;
    displayName: string;
    studentCode: string | null;
    roomId: string;
    roomCode: string;
    status: string;
    online: boolean;
    totalPoints: number;
    maxPoints: number;
    percent: number;
    solved: number;
    problemCount: number;
    submissions: number;
    timeSpentSec: number | null;
    completed: boolean;
    violationCount: number;
    flagged: boolean;
  }[];
}
interface Similarity {
  threshold: number;
  pairs: { problemLabel: string; problemTitle: string; similarity: number; a: { submissionId: string; name: string; verdict: VerdictCode }; b: { submissionId: string; name: string; verdict: VerdictCode } }[];
}

function ResultsView({ assessmentId }: { assessmentId: string }) {
  const { t } = useI18n();
  const router = useRouter();
  const sp = useSearchParams();
  const [room, setRoom] = useState(sp.get("room") ?? "");
  const [tab, setTab] = useState<"ranking" | "similarity">("ranking");
  const [threshold, setThreshold] = useState("0.7");
  const roomQ = room ? `?roomId=${room}` : "";
  const { data } = useApi<Results>(`assessments/${assessmentId}/results${roomQ}`, { pollMs: 10000 });
  const { data: detail } = useApi<{ rooms: { id: string; code: string }[] }>(`assessments/${assessmentId}`);
  const { data: sim } = useApi<Similarity>(tab === "similarity" ? `assessments/${assessmentId}/similarity?threshold=${threshold}${room ? `&roomId=${room}` : ""}` : null);

  if (!data) return <LoadingBlock />;
  const s = data.summary;
  return (
    <div>
      <PageHeader
        eyebrow={<Link href="/teacher/results" className="hover:text-ink">{t("nav.results")}</Link>}
        title={data.assessment.title}
        description={data.mode === "PRACTICE" ? t("teacher.results.practiceNote") : t("teacher.results.maxScore", { max: data.maxScore })}
        actions={
          <>
            <Select className="w-40" value={room} onChange={(e) => setRoom(e.target.value)} aria-label={t("teacher.rooms.code")}>
              <option value="">{t("teacher.submissions.allRooms")}</option>
              {detail?.rooms.map((r) => <option key={r.id} value={r.id}>{r.code}</option>)}
            </Select>
            <ButtonLink variant="secondary" href={`/teacher/analytics/assessments/${assessmentId}`} icon={<BarChart3 className="size-4" />}>{t("nav.analytics")}</ButtonLink>
            <a href={`/api/v1/assessments/${assessmentId}/export${roomQ}`} className="inline-flex h-9 items-center gap-2 rounded-md bg-accent px-3.5 text-sm font-medium text-white hover:bg-accent-hover">
              <Download className="size-4" /> {t("common.exportCsv")}
            </a>
          </>
        }
      />
      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-5">
        <Stat label={t("teacher.results.participants")} value={s.participants} />
        <Stat label={t("teacher.results.completion")} value={fmtPercent(s.completionRate)} hint={`${s.completed}/${s.participants}`} />
        <Stat label={t("teacher.results.average")} value={fmtNum(s.average, 2)} />
        <Stat label={t("teacher.results.highest")} value={fmtNum(s.highest, 2)} tone="accent" />
        <Stat label={t("teacher.results.lowest")} value={fmtNum(s.lowest, 2)} />
      </div>
      <Tabs
        className="mb-4"
        value={tab}
        onChange={setTab}
        tabs={[
          { value: "ranking", label: t("teacher.results.ranking") },
          { value: "similarity", label: t("teacher.results.similarity") },
        ]}
      />
      {tab === "ranking" && (
        <Card>
          {data.rows.length === 0 ? (
            <EmptyState title={t("teacher.results.noParticipants")} />
          ) : (
            <Table>
              <THead>
                <tr>
                  <Th>#</Th>
                  <Th>{t("common.student")}</Th>
                  <Th>{t("teacher.rooms.code")}</Th>
                  <Th align="right">{t("common.points")}</Th>
                  <Th align="right">%</Th>
                  <Th align="right">{t("teacher.rooms.solved")}</Th>
                  <Th align="right">{t("nav.submissions")}</Th>
                  <Th align="right">{t("teacher.results.time")}</Th>
                  <Th>{t("common.status")}</Th>
                  <Th align="center">{t("teacher.rooms.integrity")}</Th>
                </tr>
              </THead>
              <tbody>
                {data.rows.map((r) => (
                  <Tr key={r.participantId} onClick={() => router.push(`/teacher/submissions?assessment=${assessmentId}&participant=${r.participantId}`)}>
                    <Td className={cx("tnum", r.rank <= 3 && "font-semibold")}>{r.rank}</Td>
                    <Td>
                      <div className="font-medium">{r.displayName}</div>
                      {r.studentCode && <div className="text-[11.5px] text-muted">{r.studentCode}</div>}
                    </Td>
                    <Td mono className="text-ink-2">{r.roomCode}</Td>
                    <Td align="right" className="font-semibold tnum">{r.totalPoints} <span className="font-normal text-muted">/ {r.maxPoints}</span></Td>
                    <Td align="right" className="tnum">{fmtPercent(r.percent)}</Td>
                    <Td align="right" className="tnum">{r.solved}/{r.problemCount}</Td>
                    <Td align="right" className="tnum">{r.submissions}</Td>
                    <Td align="right" className="tnum text-ink-2">{r.timeSpentSec != null ? fmtDuration(r.timeSpentSec * 1000) : "—"}</Td>
                    <Td>{r.completed ? <Badge tone="outline">{t("teacher.results.completed")}</Badge> : <StatusBadge status={r.status} />}</Td>
                    <Td align="center">{r.flagged ? <Badge tone="warning"><Flag className="size-3" />{r.violationCount}</Badge> : r.violationCount || "—"}</Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
          )}
          {s.flagged > 0 && <div className="border-t border-line px-5 py-2.5 text-[12px] text-muted">{t("teacher.results.flagNote")}</div>}
        </Card>
      )}
      {tab === "similarity" && (
        <Card>
          <CardHeader
            title={t("teacher.results.similarityTitle")}
            description={t("teacher.results.similarityHint")}
            actions={
              <Select className="w-32" value={threshold} onChange={(e) => setThreshold(e.target.value)} aria-label={t("teacher.results.threshold")}>
                {["0.6", "0.7", "0.8", "0.9"].map((v) => <option key={v} value={v}>≥ {Math.round(Number(v) * 100)}%</option>)}
              </Select>
            }
          />
          <div className="px-5 pt-4">
            <Alert tone="info">{t("teacher.results.similarityDisclaimer")}</Alert>
          </div>
          {!sim ? (
            <LoadingBlock />
          ) : sim.pairs.length === 0 ? (
            <EmptyState icon={<GitCompare className="size-5" />} title={t("teacher.results.noSimilar")} />
          ) : (
            <Table className="mt-3">
              <THead>
                <tr>
                  <Th>{t("common.problem")}</Th>
                  <Th>{t("teacher.results.studentA")}</Th>
                  <Th>{t("teacher.results.studentB")}</Th>
                  <Th align="right">{t("teacher.results.similarityScore")}</Th>
                </tr>
              </THead>
              <tbody>
                {sim.pairs.map((p, i) => (
                  <Tr key={i}>
                    <Td><span className="font-mono">{p.problemLabel}</span> <span className="text-ink-2">{p.problemTitle}</span></Td>
                    {[p.a, p.b].map((x) => (
                      <Td key={x.submissionId}>
                        <Link className="hover:underline" href={`/teacher/submissions/${x.submissionId}?assessment=${assessmentId}`}>{x.name}</Link>
                        <span className="ml-2"><VerdictBadge verdict={x.verdict} compact /></span>
                      </Td>
                    ))}
                    <Td align="right" className="font-semibold tnum">{Math.round(p.similarity * 100)}%</Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
          )}
        </Card>
      )}
    </div>
  );
}

export default function ResultsPage({ params }: { params: Promise<{ assessmentId: string }> }) {
  const { assessmentId } = use(params);
  return (
    <Suspense>
      <ResultsView assessmentId={assessmentId} />
    </Suspense>
  );
}
