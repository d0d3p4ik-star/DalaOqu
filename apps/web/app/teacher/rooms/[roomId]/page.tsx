"use client";
import { use, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import QRCode from "qrcode";
import { AnimatePresence, motion } from "framer-motion";
import { CircleCheck, Flag, Pause, Play, QrCode, Square, Trash2, Users, X } from "lucide-react";
import type { VerdictCode } from "@dalaoqu/shared";
import { Card, CardHeader } from "@/components/ui/card";
import { Button, ButtonLink } from "@/components/ui/button";
import { Badge, StatusBadge, VerdictBadge } from "@/components/ui/badge";
import { ConfirmDialog } from "@/components/ui/confirm";
import { Dialog } from "@/components/ui/dialog";
import { Alert, CopyButton, EmptyState, LoadingBlock, PageHeader, ProgressBar } from "@/components/ui/misc";
import { Table, THead, Th, Tr, Td } from "@/components/ui/table";
import { useToast } from "@/components/ui/toast";
import { JudgeStatus } from "@/components/teacher/judge-status";
import { api } from "@/lib/client/api";
import { useAction, useApi, useErrorText } from "@/lib/client/hooks";
import { useServerTimer, type TimerView } from "@/lib/client/timer";
import { useI18n } from "@/lib/i18n/client";
import { cx, fmtDuration, fmtTime } from "@/lib/format";

interface Room {
  id: string;
  code: string;
  status: "WAITING" | "RUNNING" | "PAUSED" | "ENDED";
  scheduledStartAt: string | null;
  timer: TimerView | null;
  participantCount: number;
  submissionCount: number;
  assessment: { id: string; title: string; language: string; mode: string; durationMinutes: number; maxScore: number; attemptsPerProblem: number | null; leaderboard: string; teacher: string };
  problems: { id: string; label: string; title: string; points: number }[];
}
interface PCell {
  assessmentProblemId: string;
  attempts: number;
  solved: boolean;
  points: number;
  lastVerdict: VerdictCode | null;
  pending: boolean;
}
interface Participant {
  id: string;
  number: number;
  displayName: string;
  studentCode: string | null;
  status: string;
  online: boolean;
  lastSeenAt: string;
  currentProblemId: string | null;
  totalPoints: number;
  solved: number;
  problemCount: number;
  submissions: number;
  accepted: number;
  failed: number;
  pending: number;
  violationCount: number;
  flagged: boolean;
  away: { type: string; since: string } | null;
  problems: PCell[];
}
interface FeedItem {
  id: string;
  createdAt: string;
  verdict: VerdictCode;
  points: number;
  attemptNumber: number;
  studentName: string;
  problemLabel: string;
  participantId: string;
  isAuto: boolean;
}

export default function LiveRoomPage({ params }: { params: Promise<{ roomId: string }> }) {
  const { roomId } = use(params);
  const { t, locale } = useI18n();
  const toast = useToast();
  const { data: room, reload: reloadRoom, setData: setRoom } = useApi<Room>(`rooms/${roomId}`, { pollMs: 10000 });
  const live = room ? room.status !== "ENDED" : true;
  const { data: parts, reload: reloadParts } = useApi<{ status: string; timer: TimerView | null; participants: Participant[] }>(`rooms/${roomId}/participants`, { pollMs: live ? 2500 : undefined });
  const { data: feed } = useApi<{ items: FeedItem[] }>(room ? `assessments/${room.assessment.id}/submissions?roomId=${roomId}&take=25` : null, { pollMs: live ? 3000 : undefined });
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const router = useRouter();
  const errText = useErrorText();
  const [qrOpen, setQrOpen] = useState(false);
  const [qr, setQr] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const act = useAction();
  // Once the room has ended, the room record is authoritative (participant polling stops then).
  const ended = room?.status === "ENDED";
  const timer = (ended ? room?.timer : parts?.timer ?? room?.timer) ?? null;
  const remaining = useServerTimer(timer);
  const status = ended ? "ENDED" : ((parts?.status as Room["status"]) ?? room?.status);

  const inviteUrl = typeof window !== "undefined" && room ? `${window.location.origin}/join?code=${room.code}` : "";
  useEffect(() => {
    if (qrOpen && inviteUrl) QRCode.toDataURL(inviteUrl, { margin: 1, width: 320, color: { dark: "#171A18", light: "#FFFFFF" } }).then(setQr);
  }, [qrOpen, inviteUrl]);

  // teacher notifications: student joined, left the exam (red), came back (green), many events
  const seen = useRef<Map<string, { count: number; away: boolean }> | null>(null);
  useEffect(() => {
    if (!parts) return;
    const prev = seen.current;
    const next = new Map(parts.participants.map((p) => [p.id, { count: p.violationCount, away: !!p.away }]));
    if (prev) {
      for (const p of parts.participants) {
        const before = prev.get(p.id);
        if (!before) {
          toast(t("teacher.rooms.notifyJoined", { name: p.displayName }), "info");
          continue;
        }
        if (p.away && !before.away) toast(t("teacher.rooms.notifyLeft", { name: p.displayName, event: t(`teacher.rooms.event.${p.away.type}`) }), "error");
        else if (!p.away && before.away) toast(t("teacher.rooms.notifyReturned", { name: p.displayName }), "success");
        if (p.violationCount > before.count && p.violationCount >= 3 && p.violationCount % 3 === 0) toast(t("teacher.rooms.notifyViolations", { name: p.displayName, count: p.violationCount }), "info");
      }
    }
    seen.current = next;
  }, [parts, toast, t]);

  // room status changes seen by the participant poll (e.g. automatic end at expiry) → refresh header once
  const lastPartsStatus = useRef<string | null>(null);
  useEffect(() => {
    if (!room || !parts || room.status === "ENDED") return;
    if (parts.status !== room.status && lastPartsStatus.current !== parts.status) reloadRoom();
    lastPartsStatus.current = parts.status;
  }, [parts, room, reloadRoom]);

  const control = (action: "start" | "pause" | "resume" | "end") =>
    act.run(async () => {
      const r = await api<Room>(`rooms/${roomId}/${action}`, { body: {} });
      setRoom(r);
      reloadParts();
      setConfirmEnd(false);
    });

  const labels = useMemo(() => new Map(room?.problems.map((p) => [p.id, p.label]) ?? []), [room]);
  if (!room) return <LoadingBlock />;

  const total = room.timer?.durationSec ? room.timer.durationSec * 1000 : 0;
  const online = parts?.participants.filter((p) => p.online).length ?? 0;
  const warn = status === "RUNNING" && remaining >= 0 && remaining <= 5 * 60_000;

  return (
    <div>
      <PageHeader
        eyebrow={<Link href={`/teacher/assessments/${room.assessment.id}`} className="hover:text-ink">{room.assessment.title}</Link>}
        title={
          <span className="flex items-center gap-3">
            <span className="font-mono tracking-tight">{room.code}</span>
            <StatusBadge status={status ?? room.status} />
          </span>
        }
        description={t("teacher.rooms.headline", { teacher: room.assessment.teacher, lang: t(`lang.${room.assessment.language}`) })}
        actions={
          <>
            <JudgeStatus compact />
            <CopyButton value={room.code} label={t("teacher.rooms.copyCode")} />
            <CopyButton value={inviteUrl} label={t("teacher.rooms.copyLink")} />
            <Button variant="secondary" size="sm" icon={<QrCode className="size-4" />} onClick={() => setQrOpen(true)}>QR</Button>
          </>
        }
      />
      {act.error && <Alert tone="error" className="mb-4">{act.error}</Alert>}

      <div className="mb-6 grid gap-4 lg:grid-cols-[1.2fr_1fr_1fr]">
        <Card className="px-5 py-4">
          <div className="text-[12.5px] text-muted">{t("teacher.rooms.remaining")}</div>
          <div className={cx("mt-1 font-mono text-[34px] font-semibold tracking-tight tnum", warn && "text-warning", status === "ENDED" && "text-muted")}>
            {status === "ENDED" ? "00:00" : remaining < 0 ? "∞" : fmtDuration(remaining)}
          </div>
          {total > 0 && status !== "WAITING" && <ProgressBar className="mt-2" value={status === "ENDED" ? 1 : 1 - remaining / total} tone={warn ? "warning" : "accent"} />}
          {status === "WAITING" && room.scheduledStartAt && (
            <div className="mt-1 text-[12.5px] text-muted">{t("teacher.rooms.scheduledFor", { time: fmtTime(room.scheduledStartAt, locale) })}</div>
          )}
          <div className="mt-4 flex flex-wrap gap-2">
            {status === "WAITING" && <Button icon={<Play className="size-4" />} loading={act.busy} onClick={() => control("start")}>{t("teacher.rooms.start")}</Button>}
            {status === "RUNNING" && <Button variant="secondary" icon={<Pause className="size-4" />} loading={act.busy} onClick={() => control("pause")}>{t("teacher.rooms.pause")}</Button>}
            {status === "PAUSED" && <Button icon={<Play className="size-4" />} loading={act.busy} onClick={() => control("resume")}>{t("teacher.rooms.resume")}</Button>}
            {status !== "ENDED" && <Button variant="danger" icon={<Square className="size-4" />} onClick={() => setConfirmEnd(true)}>{t("teacher.rooms.end")}</Button>}
            {status === "ENDED" && <ButtonLink href={`/teacher/results/${room.assessment.id}?room=${room.id}`}>{t("teacher.rooms.viewResults")}</ButtonLink>}
            {status === "ENDED" && <Button variant="secondary" icon={<Trash2 className="size-4" />} onClick={() => setConfirmDelete(true)}>{t("teacher.rooms.delete")}</Button>}
          </div>
        </Card>
        <Card className="px-5 py-4">
          <div className="text-[12.5px] text-muted">{t("teacher.rooms.participants")}</div>
          <div className="mt-1 text-[34px] font-semibold tracking-tight tnum">{parts?.participants.length ?? room.participantCount}</div>
          <div className="mt-1 text-[12.5px] text-muted">{t("teacher.rooms.onlineNow", { count: online })}</div>
        </Card>
        <Card className="px-5 py-4">
          <div className="text-[12.5px] text-muted">{t("teacher.rooms.joinInstructions")}</div>
          <div className="mt-2 text-[13px] text-ink-2">{t("teacher.rooms.joinText")}</div>
          <div className="mt-2 font-mono text-[13px] text-ink">{inviteUrl.replace(/^https?:\/\//, "").split("?")[0]}</div>
        </Card>
      </div>

      <div className="grid gap-6 xl:grid-cols-[1fr_360px]">
        <Card className="min-w-0">
          <CardHeader title={t("teacher.rooms.monitor")} description={t("common.liveUpdates")} />
          {!parts ? (
            <LoadingBlock />
          ) : parts.participants.length === 0 ? (
            <EmptyState icon={<Users className="size-5" />} title={t("teacher.rooms.noParticipants")} description={t("teacher.rooms.noParticipantsHint", { code: room.code })} />
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <THead>
                  <tr>
                    <Th>#</Th>
                    <Th>{t("common.student")}</Th>
                    {room.problems.map((p) => (
                      <Th key={p.id} align="center" className="font-mono">{p.label}</Th>
                    ))}
                    <Th align="right">{t("common.points")}</Th>
                    <Th align="right">{t("teacher.rooms.subsShort")}</Th>
                    <Th align="center">{t("teacher.rooms.integrity")}</Th>
                  </tr>
                </THead>
                <tbody>
                  {parts.participants.map((p) => (
                    <Tr key={p.id} onClick={() => setSelected(p.id)}>
                      <Td className="text-muted tnum">{p.number}</Td>
                      <Td>
                        <div className="flex items-center gap-2">
                          <span className={cx("size-2 shrink-0 rounded-full", p.online ? "bg-success" : "bg-line-strong")} title={p.online ? t("status.ONLINE") : t("status.OFFLINE")} />
                          <span className="font-medium">{p.displayName}</span>
                          {p.status !== "ACTIVE" && <StatusBadge status={p.status} />}
                        </div>
                        <div className="pl-4 text-[11.5px] text-muted">
                          {p.studentCode ? `${p.studentCode} · ` : ""}
                          {p.currentProblemId && status === "RUNNING" ? t("teacher.rooms.workingOn", { label: labels.get(p.currentProblemId) ?? "?" }) : ""}
                        </div>
                      </Td>
                      {room.problems.map((rp) => {
                        const c = p.problems.find((x) => x.assessmentProblemId === rp.id);
                        if (!c) return <Td key={rp.id} align="center" className="text-line-strong">·</Td>;
                        return (
                          <Td key={rp.id} align="center">
                            {c.pending ? (
                              <span className="inline-block size-2 animate-pulse rounded-full bg-muted" title={t("verdict.PENDING")} />
                            ) : c.solved ? (
                              <span className="font-mono text-[12.5px] font-semibold text-success" title={`${c.points}`}>+{c.attempts > 1 ? c.attempts - 1 : ""}</span>
                            ) : c.attempts > 0 ? (
                              <span className="font-mono text-[12.5px] text-error">−{c.attempts}</span>
                            ) : (
                              <span className="text-line-strong">·</span>
                            )}
                          </Td>
                        );
                      })}
                      <Td align="right" className="font-semibold tnum">{p.totalPoints}</Td>
                      <Td align="right" className="text-ink-2 tnum">{p.submissions}</Td>
                      <Td align="center">
                        <span className="inline-flex items-center justify-center gap-1">
                          {p.away && (
                            <span title={`${t(`teacher.rooms.event.${p.away.type}`)} · ${fmtTime(p.away.since, locale)}`}>
                              <Badge tone="error"><Flag className="size-3 fill-current" />{t("teacher.rooms.awayNow")}</Badge>
                            </span>
                          )}
                          {p.flagged ? (
                            <Badge tone="warning"><Flag className="size-3" />{p.violationCount}</Badge>
                          ) : p.violationCount > 0 ? (
                            <span className="text-[12.5px] text-muted tnum">{p.violationCount}</span>
                          ) : !p.away ? (
                            <CircleCheck className="mx-auto size-3.5 text-line-strong" />
                          ) : null}
                        </span>
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            </div>
          )}
          <div className="border-t border-line px-5 py-2.5 text-[12px] text-muted">{t("teacher.rooms.legend")}</div>
        </Card>

        <Card className="self-start">
          <CardHeader title={t("teacher.rooms.feed")} actions={<ButtonLink size="sm" variant="ghost" href={`/teacher/submissions?assessment=${room.assessment.id}&room=${room.id}`}>{t("common.open")}</ButtonLink>} />
          {!feed ? (
            <LoadingBlock />
          ) : feed.items.length === 0 ? (
            <p className="px-5 py-8 text-center text-[13px] text-muted">{t("teacher.rooms.noSubmissions")}</p>
          ) : (
            <ul className="max-h-[560px] divide-y divide-line overflow-y-auto">
              <AnimatePresence initial={false}>
                {feed.items.map((s) => (
                  <motion.li key={s.id} layout initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} className="px-4 py-2.5">
                    <Link href={`/teacher/submissions/${s.id}?assessment=${room.assessment.id}`} className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="truncate text-[13px] font-medium">{s.studentName}</div>
                        <div className="text-[11.5px] text-muted">
                          <span className="font-mono">{s.problemLabel}</span> · #{s.attemptNumber} · {fmtTime(s.createdAt, locale)}
                          {s.isAuto && ` · ${t("teacher.submissions.auto")}`}
                        </div>
                      </div>
                      <VerdictBadge verdict={s.verdict} compact />
                    </Link>
                  </motion.li>
                ))}
              </AnimatePresence>
            </ul>
          )}
        </Card>
      </div>

      <ParticipantDrawer roomId={roomId} participantId={selected} onClose={() => setSelected(null)} />

      <Dialog open={qrOpen} onClose={() => setQrOpen(false)} size="sm" title={t("teacher.rooms.qrTitle")} description={t("teacher.rooms.qrHint")}>
        <div className="flex flex-col items-center gap-3">
          {qr ? <img src={qr} alt={inviteUrl} className="size-64 rounded-md border border-line" /> : <LoadingBlock />}
          <div className="font-mono text-[22px] font-semibold tracking-tight">{room.code}</div>
        </div>
      </Dialog>
      <ConfirmDialog
        open={confirmEnd}
        onClose={() => setConfirmEnd(false)}
        title={t("teacher.rooms.endTitle")}
        text={t("teacher.rooms.endText")}
        confirmLabel={t("teacher.rooms.end")}
        danger
        busy={act.busy}
        onConfirm={() => control("end")}
      />
      <ConfirmDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title={t("teacher.rooms.deleteTitle", { code: room.code })}
        text={t("teacher.rooms.deleteText", { participants: room.participantCount, submissions: room.submissionCount })}
        confirmLabel={t("teacher.rooms.delete")}
        danger
        busy={deleting}
        onConfirm={async () => {
          setDeleting(true);
          try {
            await api(`rooms/${room.id}`, { method: "DELETE" });
            toast(t("teacher.rooms.deleted", { code: room.code }));
            router.replace("/teacher/rooms");
          } catch (e) {
            toast(errText(e), "error");
            setDeleting(false);
            setConfirmDelete(false);
          }
        }}
      />
    </div>
  );
}

interface ParticipantDetail extends Omit<Participant, "problems"> {
  assessmentId: string;
  joinedAt: string;
  finishedAt: string | null;
  timer: TimerView | null;
  problems: (PCell & { label: string; title: string })[];
  violations: { id: string; type: string; level: number; durationMs: number | null; createdAt: string }[];
  submissionList: { id: string; createdAt: string; verdict: VerdictCode; points: number; attemptNumber: number; problemLabel: string; timeMs: number | null; isAuto: boolean; attemptRefunded: boolean }[];
}

function ParticipantDrawer({ roomId, participantId, onClose }: { roomId: string; participantId: string | null; onClose: () => void }) {
  const { t, locale } = useI18n();
  const { data } = useApi<ParticipantDetail>(participantId ? `rooms/${roomId}/participants/${participantId}` : null, { pollMs: 4000 });
  const remaining = useServerTimer(data?.timer);
  const show = data && data.id === participantId;
  return (
    <AnimatePresence>
      {participantId && (
        <div className="fixed inset-0 z-40">
          <motion.div className="absolute inset-0 bg-ink/20" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
          <motion.aside
            className="absolute inset-y-0 right-0 flex w-full max-w-md flex-col border-l border-line bg-card shadow-[var(--shadow-pop)]"
            initial={{ x: 40, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: 40, opacity: 0 }}
            transition={{ duration: 0.2 }}
          >
            <div className="flex items-start justify-between border-b border-line px-5 py-4">
              <div>
                <div className="text-[15px] font-semibold">{show ? data.displayName : "…"}</div>
                {show && (
                  <div className="mt-0.5 flex items-center gap-2 text-[12.5px] text-muted">
                    <span className={cx("size-2 rounded-full", data.online ? "bg-success" : "bg-line-strong")} />
                    {data.online ? t("status.ONLINE") : t("teacher.rooms.lastSeen", { time: fmtTime(data.lastSeenAt, locale) })}
                    {data.studentCode && ` · ${data.studentCode}`}
                  </div>
                )}
              </div>
              <button onClick={onClose} className="rounded-md p-1 text-muted hover:bg-subtle" aria-label={t("common.close")}><X className="size-4" /></button>
            </div>
            {!show ? (
              <LoadingBlock />
            ) : (
              <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
                <div className="grid grid-cols-3 gap-2 text-center">
                  {[
                    [t("common.points"), data.totalPoints],
                    [t("teacher.rooms.solved"), `${data.solved}/${data.problemCount}`],
                    [t("teacher.rooms.remaining"), data.status === "ACTIVE" && remaining >= 0 ? fmtDuration(remaining) : "—"],
                    [t("nav.submissions"), data.submissions],
                    [t("teacher.rooms.accepted"), data.accepted],
                    [t("teacher.rooms.failed"), data.failed],
                  ].map(([k, v]) => (
                    <div key={String(k)} className="rounded-md border border-line px-2 py-2">
                      <div className="text-[11.5px] text-muted">{k}</div>
                      <div className="font-semibold tnum">{v}</div>
                    </div>
                  ))}
                </div>
                <section>
                  <h4 className="mb-2 text-[12.5px] font-semibold uppercase tracking-wide text-muted">{t("common.problems")}</h4>
                  <ul className="space-y-1.5 text-[13px]">
                    {data.problems.map((p) => (
                      <li key={p.assessmentProblemId} className="flex items-center justify-between gap-2">
                        <span className="min-w-0 truncate">
                          <span className="mr-1.5 font-mono text-muted">{p.label}</span>
                          {p.title}
                          {data.currentProblemId === p.assessmentProblemId && <Badge tone="accent" className="ml-2">{t("teacher.rooms.current")}</Badge>}
                        </span>
                        <span className="shrink-0 text-muted tnum">
                          {p.solved ? <span className="text-success">{t("teacher.rooms.solvedPts", { points: p.points })}</span> : t("teacher.rooms.attemptsN", { n: p.attempts })}
                        </span>
                      </li>
                    ))}
                  </ul>
                </section>
                <section>
                  <h4 className="mb-2 text-[12.5px] font-semibold uppercase tracking-wide text-muted">{t("teacher.rooms.integrityEvents")}</h4>
                  <p className="mb-2 text-[12px] text-muted">{t("teacher.rooms.integrityNote")}</p>
                  {data.violations.length === 0 ? (
                    <p className="text-[13px] text-muted">{t("teacher.rooms.noEvents")}</p>
                  ) : (
                    <ul className="space-y-1 text-[13px]">
                      {data.violations.map((v) => (
                        <li key={v.id} className="flex justify-between gap-2">
                          <span className="flex items-start gap-1.5">
                            <Flag
                              className={cx(
                                "mt-[3px] size-3.5 shrink-0",
                                ["TAB_HIDDEN", "WINDOW_BLUR", "FULLSCREEN_EXIT"].includes(v.type)
                                  ? "fill-current text-error"
                                  : v.type.endsWith("_RETURNED")
                                    ? "text-success"
                                    : "text-warning",
                              )}
                            />
                            <span>
                              {t(`teacher.rooms.event.${v.type}`)}
                              {v.durationMs ? ` · ${v.type.endsWith("_RETURNED") ? t("teacher.rooms.awayFor") + " " : ""}${Math.round(v.durationMs / 1000)} ${t("teacher.rooms.sec")}` : ""}
                            </span>
                          </span>
                          <span className="text-muted tnum">{fmtTime(v.createdAt, locale)}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
                <section>
                  <h4 className="mb-2 text-[12.5px] font-semibold uppercase tracking-wide text-muted">{t("teacher.rooms.history")}</h4>
                  {data.submissionList.length === 0 ? (
                    <p className="text-[13px] text-muted">{t("teacher.rooms.noSubmissions")}</p>
                  ) : (
                    <ul className="divide-y divide-line rounded-md border border-line">
                      {data.submissionList.map((s) => (
                        <li key={s.id}>
                          <Link href={`/teacher/submissions/${s.id}?assessment=${data.assessmentId}`} className="flex items-center justify-between gap-2 px-3 py-2 text-[12.5px] hover:bg-[#fafaf7]">
                            <span>
                              <span className="font-mono">{s.problemLabel}</span> · #{s.attemptNumber} · {fmtTime(s.createdAt, locale)}
                            </span>
                            <VerdictBadge verdict={s.verdict} compact />
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </div>
            )}
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}
