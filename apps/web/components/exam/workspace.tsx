"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Check, CircleDot, Flag, Loader2, Maximize, PauseCircle, Play, RotateCcw, Send, TriangleAlert, Wifi, WifiOff } from "lucide-react";
import type { OnMount } from "@monaco-editor/react";
import { STARTER_CODE } from "@dalaoqu/shared";
import { Wordmark } from "@/components/brand";
import { Button } from "@/components/ui/button";
import { Badge, VerdictBadge } from "@/components/ui/badge";
import { ConfirmDialog } from "@/components/ui/confirm";
import { Dialog } from "@/components/ui/dialog";
import { LoadingBlock } from "@/components/ui/misc";
import { useToast } from "@/components/ui/toast";
import { CodeEditor } from "@/components/code/code-editor";
import { ProblemStatement } from "./problem-statement";
import { useIntegrity } from "./use-integrity";
import type { ExamProblem, ExamState, StudentSubmission } from "./types";
import { api, ApiClientError } from "@/lib/client/api";
import { useApi, useErrorText } from "@/lib/client/hooks";
import { useServerTimer } from "@/lib/client/timer";
import { useI18n } from "@/lib/i18n/client";
import { cx, fmtDuration, fmtTime } from "@/lib/format";

type ConsoleTab = "input" | "output" | "submissions";
interface RunResult {
  state: "queued" | "running" | "done" | "failed";
  compile?: { ok: boolean; output: string } | null;
  status?: string | null;
  stdout?: string;
  stderr?: string;
  timeMs?: number | null;
  error?: string;
  workerUnavailable?: boolean;
}

const draftKey = (participantId: string, apId: string) => `dq-draft:${participantId}:${apId}`;
const newKey = () => (crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`).replace(/[^a-zA-Z0-9_-]/g, "");

export function ExamWorkspace({ state, offline, onCurrentChange, refresh }: { state: ExamState; offline: boolean; onCurrentChange: (id: string) => void; refresh: () => void }) {
  const { t, locale } = useI18n();
  const toast = useToast();
  const errText = useErrorText();
  const a = state.assessment;
  const running = state.room.status === "RUNNING";
  const { data: problems } = useApi<ExamProblem[]>("exam/problems");
  const [activeId, setActiveId] = useState<string | null>(state.participant.currentProblemId);
  const [codes, setCodes] = useState<Record<string, string>>({});
  const [stdin, setStdin] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [tab, setTab] = useState<ConsoleTab>("output");
  const [run, setRun] = useState<RunResult | null>(null);
  const [subs, setSubs] = useState<StudentSubmission[]>([]);
  const [confirmSubmit, setConfirmSubmit] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [confirmFinish, setConfirmFinish] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [consoleH, setConsoleH] = useState(220);
  const [fsPrompt, setFsPrompt] = useState(false);
  const [warned, setWarned] = useState<{ five: boolean; one: boolean }>({ five: false, one: false });
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingKey = useRef<string | null>(null);
  const integrity = useIntegrity({ active: running, trackFocus: a.security.trackFocus, fullscreen: a.security.fullscreen });
  const remaining = useServerTimer(state.timer);
  // Left fullscreen during a running exam that requires it → blocking notice until the student returns.
  const fullscreenLock = a.security.fullscreen && running && integrity.fullscreenSupported && integrity.fullscreenLost && !integrity.isFullscreen && !confirmFinish;
  useEffect(() => {
    if (fullscreenLock) (document.activeElement as HTMLElement | null)?.blur?.(); // no typing behind the lock
  }, [fullscreenLock]);

  // initial problem + drafts (server draft, or a newer local copy, or the starter template)
  useEffect(() => {
    if (!problems?.length) return;
    setActiveId((cur) => cur ?? problems[0]!.assessmentProblemId);
    setCodes((prev) => {
      const next = { ...prev };
      for (const p of problems) {
        if (next[p.assessmentProblemId] !== undefined) continue;
        let code = p.draft?.code ?? p.starterCode ?? STARTER_CODE[p.language];
        try {
          const local = JSON.parse(localStorage.getItem(draftKey(state.participant.id, p.assessmentProblemId)) ?? "null") as { code: string; at: number } | null;
          if (local && (!p.draft || local.at > new Date(p.draft.updatedAt).getTime())) code = local.code;
        } catch {
          /* ignore */
        }
        next[p.assessmentProblemId] = code;
      }
      return next;
    });
    setStdin((prev) => {
      const next = { ...prev };
      for (const p of problems) if (next[p.assessmentProblemId] === undefined) next[p.assessmentProblemId] = p.examples[0]?.input ?? "";
      return next;
    });
  }, [problems, state.participant.id]);

  useEffect(() => {
    if (activeId) onCurrentChange(activeId);
  }, [activeId, onCurrentChange]);

  // fullscreen request (browser fullscreen is not an OS lockdown)
  useEffect(() => {
    if (a.security.fullscreen && running && !document.fullscreenElement) setFsPrompt(true);
  }, [a.security.fullscreen, running]);

  // 5- and 1-minute warnings
  useEffect(() => {
    if (!running || remaining < 0) return;
    if (remaining <= 60_000 && !warned.one) {
      setWarned({ five: true, one: true });
      toast(t("exam.warnOne"), "info");
    } else if (remaining <= 5 * 60_000 && !warned.five) {
      setWarned((w) => ({ ...w, five: true }));
      toast(t("exam.warnFive"), "info");
    }
  }, [remaining, running, warned, toast, t]);

  const active = problems?.find((p) => p.assessmentProblemId === activeId) ?? null;
  const activeState = state.problems.find((p) => p.assessmentProblemId === activeId);
  const code = activeId ? (codes[activeId] ?? "") : "";

  const loadSubs = useCallback(async () => {
    if (!activeId) return;
    try {
      setSubs(await api<StudentSubmission[]>(`problems/${activeId}/submissions/me`));
    } catch {
      /* transient */
    }
  }, [activeId]);
  useEffect(() => {
    loadSubs();
  }, [loadSubs]);
  // keep pending verdicts fresh (each verdict is announced once)
  const announced = useRef(new Set<string>());
  useEffect(() => {
    if (!subs.some((s) => s.verdict === "PENDING")) return;
    const id = setInterval(async () => {
      const pending = subs.filter((s) => s.verdict === "PENDING" && !announced.current.has(s.id));
      for (const s of pending) {
        try {
          const st = await api<{ verdict: StudentSubmission["verdict"]; points: number }>(`submissions/${s.id}/status`);
          if (st.verdict !== "PENDING" && !announced.current.has(s.id)) {
            announced.current.add(s.id);
            toast(t("exam.verdictToast", { verdict: t(`verdict.${st.verdict}`), points: st.points }), st.verdict === "ACCEPTED" ? "success" : "info");
            loadSubs();
            refresh();
          }
        } catch {
          /* retry next tick */
        }
      }
    }, 2000);
    return () => clearInterval(id);
  }, [subs, loadSubs, refresh, toast, t]);

  const persist = useCallback(
    (apId: string, value: string) => {
      try {
        localStorage.setItem(draftKey(state.participant.id, apId), JSON.stringify({ code: value, at: Date.now() }));
      } catch {
        /* storage full */
      }
      if (saveTimer.current) clearTimeout(saveTimer.current);
      setSaved("saving");
      saveTimer.current = setTimeout(async () => {
        try {
          await api("exam/drafts", { method: "PUT", body: { assessmentProblemId: apId, code: value } });
          setSaved("saved");
        } catch {
          setSaved("error");
        }
      }, 1200);
    },
    [state.participant.id],
  );

  const onCode = (v: string) => {
    if (!activeId) return;
    setCodes((c) => ({ ...c, [activeId]: v }));
    if (running) persist(activeId, v);
  };

  const doRun = useCallback(async () => {
    if (!activeId || !running) return;
    setTab("output");
    setRun({ state: "queued" });
    try {
      const { jobId } = await api<{ jobId: string }>("submissions/run", { body: { assessmentProblemId: activeId, language: a.language, source: codes[activeId] ?? "", stdin: stdin[activeId] ?? "" } });
      for (let i = 0; i < 120; i++) {
        await new Promise((r) => setTimeout(r, i < 5 ? 600 : 1200));
        const r = await api<RunResult>(`submissions/run/${jobId}`);
        setRun(r);
        if (r.state === "done" || r.state === "failed") return;
      }
    } catch (e) {
      setRun({ state: "failed", error: e instanceof ApiClientError ? e.code : "INTERNAL_ERROR" });
    }
  }, [activeId, running, a.language, codes, stdin]);

  const doSubmit = useCallback(async () => {
    if (!activeId) return;
    setSubmitting(true);
    // the same key is reused if the request is retried (e.g. network failure), so it can't double-count
    pendingKey.current ??= newKey();
    try {
      await api("submissions/submit", { body: { assessmentProblemId: activeId, language: a.language, source: codes[activeId] ?? "", idempotencyKey: pendingKey.current } });
      pendingKey.current = null;
      setConfirmSubmit(false);
      setTab("submissions");
      toast(t("exam.submitted"));
      await loadSubs();
      refresh();
    } catch (e) {
      if (!(e instanceof ApiClientError && e.code === "NETWORK_ERROR")) pendingKey.current = null;
      setConfirmSubmit(false);
      toast(errText(e), "error");
    } finally {
      setSubmitting(false);
    }
  }, [activeId, a.language, codes, loadSubs, refresh, toast, t, errText]);

  // keyboard shortcuts (outside Monaco)
  const runRef = useRef(doRun);
  runRef.current = doRun;
  const canSubmit = running && !!activeState && !activeState.solved && !activeState.pending && (activeState.attemptsLeft === null || activeState.attemptsLeft > 0);
  const openSubmitRef = useRef(() => {});
  openSubmitRef.current = () => canSubmit && setConfirmSubmit(true);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
        e.preventDefault();
        if (e.shiftKey) openSubmitRef.current();
        else runRef.current();
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (activeId) persist(activeId, codes[activeId] ?? "");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [activeId, codes, persist]);

  const onMount: OnMount = (editor, monaco) => {
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => runRef.current());
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyMod.Shift | monaco.KeyCode.Enter, () => openSubmitRef.current());
    editor.onDidPaste((e) => {
      const model = editor.getModel();
      if (model) integrity.reportPaste(model.getValueInRange(e.range).length);
    });
  };

  // console resize
  const dragging = useRef(false);
  useEffect(() => {
    const move = (e: MouseEvent) => {
      if (!dragging.current) return;
      setConsoleH(Math.min(Math.max(window.innerHeight - e.clientY - 4, 120), window.innerHeight * 0.65));
    };
    const up = () => (dragging.current = false);
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
    return () => {
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
    };
  }, []);

  const lowTime = running && remaining >= 0 && remaining <= 5 * 60_000;
  const solvedCount = state.problems.filter((p) => p.solved).length;
  const activeSubs = useMemo(() => subs.filter((s) => s.assessmentProblemId === activeId), [subs, activeId]);

  if (!problems) return <LoadingBlock />;

  return (
    <div className="flex h-screen flex-col bg-ide">
      {/* top bar */}
      <header className="flex h-12 shrink-0 items-center justify-between gap-4 border-b border-line bg-card px-4">
        <div className="flex min-w-0 items-center gap-4">
          <Wordmark href={null} size="sm" />
          <span className="hidden truncate text-[13.5px] font-medium text-ink-2 md:inline">{a.title}</span>
        </div>
        <div className="flex items-center gap-3">
          <span className="hidden text-[12.5px] text-muted sm:inline">
            {t("exam.progress", { solved: solvedCount, total: state.problems.length })} · {t("exam.pointsShort", { points: state.totalPoints })}
          </span>
          <span className={cx("inline-flex items-center gap-1 text-[12.5px]", offline ? "text-error" : "text-success")} title={offline ? t("exam.connection.offline") : t("exam.connection.online")}>
            {offline ? <WifiOff className="size-4" /> : <Wifi className="size-4" />}
          </span>
          <div className={cx("rounded-md border px-2.5 py-1 font-mono text-[15px] font-semibold tnum", lowTime ? "border-warning/40 bg-warning-soft text-warning" : "border-line text-ink")} aria-live="polite">
            {state.room.status === "PAUSED" ? <span className="inline-flex items-center gap-1"><PauseCircle className="size-4" />{remaining < 0 ? "∞" : fmtDuration(remaining)}</span> : remaining < 0 ? "∞" : fmtDuration(remaining)}
          </div>
          {a.security.fullscreen && !integrity.isFullscreen && running && (
            <Button size="sm" variant="ghost" icon={<Maximize className="size-4" />} onClick={integrity.requestFullscreen} aria-label={t("exam.fullscreen.enter")} />
          )}
          <Button size="sm" variant="secondary" icon={<Flag className="size-4" />} onClick={() => setConfirmFinish(true)}>{t("exam.finish")}</Button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        {/* problem panel */}
        <section className="flex w-[42%] min-w-[320px] max-w-[640px] flex-col border-r border-line bg-card">
          <nav className="flex shrink-0 gap-1 overflow-x-auto border-b border-line px-3 py-2" aria-label={t("exam.problems")}>
            {state.problems.map((p) => (
              <button
                key={p.assessmentProblemId}
                onClick={() => setActiveId(p.assessmentProblemId)}
                className={cx(
                  "flex h-8 min-w-10 items-center justify-center gap-1.5 rounded-md border px-2.5 font-mono text-[13px] font-semibold transition-colors",
                  activeId === p.assessmentProblemId ? "border-ink bg-ink text-white" : "border-line bg-card text-ink-2 hover:border-line-strong",
                )}
                aria-current={activeId === p.assessmentProblemId}
              >
                {p.label}
                {p.solved ? <Check className="size-3.5 text-success" /> : p.pending ? <Loader2 className="size-3 animate-spin" /> : p.attemptsUsed > 0 ? <CircleDot className="size-3 text-error" /> : null}
              </button>
            ))}
          </nav>
          <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
            {active ? <ProblemStatement p={{ ...active, label: state.problems.find((x) => x.assessmentProblemId === active.assessmentProblemId)?.label }} /> : null}
          </div>
          {activeState && (
            <div className="flex shrink-0 items-center justify-between border-t border-line px-6 py-2.5 text-[12.5px] text-muted">
              <span>
                {activeState.solved
                  ? t("exam.solvedFor", { points: activeState.points })
                  : activeState.attemptsLeft === null
                    ? t("exam.attemptsUnlimited", { used: activeState.attemptsUsed })
                    : t("exam.attemptsLeft", { left: activeState.attemptsLeft, total: a.attemptsPerProblem ?? 0 })}
              </span>
              {activeState.lastVerdict && <VerdictBadge verdict={activeState.lastVerdict} compact />}
            </div>
          )}
        </section>

        {/* editor + console */}
        <section className="relative flex min-w-0 flex-1 flex-col">
          <div className="flex h-10 shrink-0 items-center justify-between border-b border-ide-line bg-ide-2 px-3">
            <div className="flex min-w-0 items-center gap-3 whitespace-nowrap text-[12.5px] text-[#9aa69e]">
              <span className="font-mono">{a.language === "CPP" ? "main.cpp" : "main.py"}</span>
              <span className="hidden truncate text-[11.5px] xl:inline">
                {saved === "saving" ? t("exam.draft.saving") : saved === "saved" ? t("exam.draft.saved") : saved === "error" ? <span className="text-[#f0b4b4]">{t("exam.draft.error")}</span> : ""}
              </span>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <button onClick={() => setConfirmReset(true)} disabled={!running} className="inline-flex h-7 items-center gap-1.5 rounded px-2 text-[12.5px] text-[#9aa69e] hover:bg-[#262c2f] hover:text-white disabled:opacity-40">
                <RotateCcw className="size-3.5" /> {t("exam.reset")}
              </button>
              <button onClick={doRun} disabled={!running || run?.state === "queued" || run?.state === "running"} className="inline-flex h-7 items-center gap-1.5 rounded border border-[#33403a] px-2.5 text-[12.5px] font-medium text-[#dfe5e0] hover:bg-[#262c2f] disabled:opacity-40">
                {run?.state === "queued" || run?.state === "running" ? <Loader2 className="size-3.5 animate-spin" /> : <Play className="size-3.5" />} {t("exam.run")}
              </button>
              <button onClick={() => setConfirmSubmit(true)} disabled={!canSubmit} className="inline-flex h-7 items-center gap-1.5 rounded bg-accent px-2.5 text-[12.5px] font-medium text-white hover:bg-accent-hover disabled:opacity-40">
                <Send className="size-3.5" /> {t("exam.submit")}
              </button>
            </div>
          </div>
          <div className="min-h-0 flex-1">
            {activeId && <CodeEditor key={activeId} value={code} onChange={onCode} language={a.language} readOnly={!running} height="100%" onMount={onMount} />}
          </div>
          <div className="h-1.5 shrink-0 cursor-row-resize bg-ide-line hover:bg-accent/60" onMouseDown={() => (dragging.current = true)} role="separator" aria-orientation="horizontal" />
          <div className="flex shrink-0 flex-col bg-ide-2" style={{ height: consoleH }}>
            <div className="flex items-center justify-between border-b border-ide-line px-2">
              <div className="flex">
                {(["output", "input", "submissions"] as ConsoleTab[]).map((k) => (
                  <button key={k} onClick={() => setTab(k)} className={cx("h-8 px-3 text-[12.5px]", tab === k ? "text-white shadow-[inset_0_-2px_0_#9fd3b4]" : "text-[#8a958e] hover:text-[#dfe5e0]")}>
                    {t(`exam.console.${k}`)}
                    {k === "submissions" && activeSubs.length > 0 && <span className="ml-1.5 text-[11px] text-[#8a958e]">{activeSubs.length}</span>}
                  </button>
                ))}
              </div>
              <span className="hidden whitespace-nowrap pr-2 text-[11px] text-[#6f7d74] xl:inline">
                <span className="font-mono text-[#8a958e]">Ctrl+Enter</span> {t("exam.run").toLowerCase()} · <span className="font-mono text-[#8a958e]">Ctrl+Shift+Enter</span> {t("exam.submit").toLowerCase()}
              </span>
            </div>
            <div className="min-h-0 flex-1 overflow-auto p-3 font-mono text-[12.5px] leading-relaxed text-[#dfe5e0]">
              {tab === "input" && (
                <textarea
                  value={activeId ? (stdin[activeId] ?? "") : ""}
                  onChange={(e) => activeId && setStdin({ ...stdin, [activeId]: e.target.value })}
                  spellCheck={false}
                  placeholder={t("exam.console.inputPlaceholder")}
                  className="h-full w-full resize-none bg-transparent outline-none placeholder:text-[#59645d]"
                />
              )}
              {tab === "output" && <RunOutput run={run} />}
              {tab === "submissions" &&
                (activeSubs.length === 0 ? (
                  <span className="text-[#6f7d74]">{t("exam.console.noSubmissions")}</span>
                ) : (
                  <ul className="space-y-2 font-sans">
                    {activeSubs.map((s) => (
                      <li key={s.id} className="rounded border border-ide-line px-3 py-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[12.5px] text-[#c9d1cb]">
                            {t("exam.attemptN", { n: s.attemptNumber })} · {fmtTime(s.createdAt, locale)}
                            {s.isAuto && ` · ${t("exam.autoSubmitted")}`}
                          </span>
                          <span className="flex items-center gap-2">
                            {s.verdict === "ACCEPTED" && <span className="text-[12px] text-[#9fd3b4]">+{s.points}</span>}
                            <VerdictBadge verdict={s.verdict} />
                          </span>
                        </div>
                        {s.timeMs != null && s.verdict !== "COMPILATION_ERROR" && <div className="mt-1 text-[11.5px] text-[#8a958e]">{s.timeMs} {t("common.ms")}{s.memoryKb ? ` · ${Math.round(s.memoryKb / 1024)} ${t("common.mb")}` : ""}</div>}
                        {s.attemptRefunded && <div className="mt-1 text-[11.5px] text-[#e2c08d]">{t("exam.refunded")}</div>}
                        {s.compileOutput && <pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap font-mono text-[12px] text-[#f0c9a8]">{s.compileOutput}</pre>}
                      </li>
                    ))}
                  </ul>
                ))}
            </div>
          </div>

          <AnimatePresence>
            {state.room.status === "PAUSED" && (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="absolute inset-0 z-10 flex items-center justify-center bg-ide/80 backdrop-blur-[1px]">
                <div className="max-w-sm rounded-lg border border-ide-line bg-ide-2 px-6 py-5 text-center">
                  <PauseCircle className="mx-auto size-7 text-[#e2c08d]" />
                  <div className="mt-2 text-[15px] font-semibold text-white">{t("exam.paused.title")}</div>
                  <p className="mt-1 text-[13px] text-[#9aa69e]">{t("exam.paused.text")}</p>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </section>
      </div>

      <ConfirmDialog
        open={confirmSubmit}
        onClose={() => setConfirmSubmit(false)}
        onConfirm={doSubmit}
        busy={submitting}
        title={t("exam.confirmSubmit.title", { label: activeState?.label ?? "" })}
        text={
          activeState?.attemptsLeft != null
            ? t("exam.confirmSubmit.textLimited", { left: Math.max(0, activeState.attemptsLeft - 1) })
            : t("exam.confirmSubmit.text")
        }
        confirmLabel={t("exam.submit")}
      />
      <ConfirmDialog
        open={confirmReset}
        onClose={() => setConfirmReset(false)}
        onConfirm={() => {
          if (active) onCode(active.starterCode ?? STARTER_CODE[active.language]);
          setConfirmReset(false);
        }}
        title={t("exam.confirmReset.title")}
        text={t("exam.confirmReset.text")}
        confirmLabel={t("exam.reset")}
        danger
      />
      <ConfirmDialog
        open={confirmFinish}
        onClose={() => setConfirmFinish(false)}
        onConfirm={async () => {
          try {
            await api("exam/finish", { body: {} });
            integrity.clearNotice();
            if (document.fullscreenElement) await document.exitFullscreen().catch(() => {});
            refresh();
          } catch (e) {
            toast(errText(e), "error");
          }
          setConfirmFinish(false);
        }}
        title={t("exam.confirmFinish.title")}
        text={t("exam.confirmFinish.text")}
        confirmLabel={t("exam.finish")}
      />
      <Dialog
        open={fsPrompt}
        onClose={() => {
          setFsPrompt(false);
          integrity.declineFullscreen();
        }}
        size="sm"
        title={t("exam.fullscreen.title")}
        description={t("exam.fullscreen.text")}
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => {
                setFsPrompt(false);
                integrity.declineFullscreen();
              }}
            >
              {t("exam.fullscreen.later")}
            </Button>
            <Button
              icon={<Maximize className="size-4" />}
              onClick={async () => {
                setFsPrompt(false);
                if (!(await integrity.requestFullscreen())) integrity.declineFullscreen();
              }}
            >
              {t("exam.fullscreen.enter")}
            </Button>
          </>
        }
      />
      <AnimatePresence>
        {fullscreenLock && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[60] flex items-center justify-center bg-ink/80 p-4 backdrop-blur-[2px]"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="fs-lock-title"
          >
            <motion.div initial={{ y: 8, opacity: 0 }} animate={{ y: 0, opacity: 1 }} className="w-full max-w-md rounded-xl border border-line bg-card p-6 text-center shadow-[var(--shadow-pop)]">
              <TriangleAlert className="mx-auto size-7 text-warning" />
              <h2 id="fs-lock-title" className="mt-3 text-[17px] font-semibold">{t("exam.fullscreenLock.title")}</h2>
              <p className="mt-2 text-[13.5px] leading-relaxed text-muted">{t("exam.fullscreenLock.text")}</p>
              <Button size="lg" className="mt-5 w-full" icon={<Maximize className="size-4" />} onClick={() => void integrity.requestFullscreen()}>
                {t("exam.fullscreenLock.return")}
              </Button>
              <p className="mt-3 text-[12px] text-muted">{t("exam.fullscreenLock.note")}</p>
              <Button variant="ghost" size="sm" className="mt-2" icon={<Flag className="size-3.5" />} onClick={() => setConfirmFinish(true)}>
                {t("exam.fullscreenLock.finish")}
              </Button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
      <Dialog
        open={!!integrity.notice && !(fullscreenLock && integrity.notice?.type === "FULLSCREEN_EXIT")}
        onClose={integrity.clearNotice}
        size="sm"
        title={
          <span className="flex items-center gap-2">
            <TriangleAlert className={cx("size-4", (integrity.notice?.level ?? 1) >= 2 ? "text-error" : "text-warning")} />
            {t(`exam.integrity.title${Math.min(3, integrity.notice?.level ?? 1)}`)}
          </span>
        }
        description={integrity.notice ? t(`exam.integrity.text${Math.min(3, integrity.notice.level)}`, { event: t(`exam.integrity.event.${integrity.notice.type}`) }) : undefined}
        footer={<Button onClick={integrity.clearNotice}>{t("exam.integrity.ok")}</Button>}
      />
    </div>
  );
}

function RunOutput({ run }: { run: RunResult | null }) {
  const { t } = useI18n();
  if (!run) return <span className="font-sans text-[#6f7d74]">{t("exam.console.runHint")}</span>;
  if (run.state === "queued" || run.state === "running")
    return (
      <span className="inline-flex items-center gap-2 font-sans text-[#9aa69e]">
        <Loader2 className="size-3.5 animate-spin" />
        {run.workerUnavailable ? t("exam.console.waitingForJudge") : t("exam.console.running")}
      </span>
    );
  if (run.state === "failed") return <span className="font-sans text-[#f0b4b4]">{t(`errors.${run.error === "JUDGE_UNAVAILABLE" ? "JUDGE_UNAVAILABLE" : run.error === "RATE_LIMITED" ? "RATE_LIMITED" : run.error === "SUBMISSION_PENDING" ? "SUBMISSION_PENDING" : "INTERNAL_ERROR"}`)}</span>;
  if (run.compile && !run.compile.ok)
    return (
      <div>
        <div className="mb-1 font-sans text-[#f0c9a8]">{t("verdict.COMPILATION_ERROR")}</div>
        <pre className="whitespace-pre-wrap text-[#f0c9a8]">{run.compile.output}</pre>
      </div>
    );
  const statusLabel: Record<string, string> = {
    OK: t("exam.console.finished"),
    RUNTIME_ERROR: t("verdict.RUNTIME_ERROR"),
    TIME_LIMIT: t("verdict.TIME_LIMIT_EXCEEDED"),
    MEMORY_LIMIT: t("verdict.MEMORY_LIMIT_EXCEEDED"),
    OUTPUT_LIMIT: t("verdict.OUTPUT_LIMIT_EXCEEDED"),
  };
  return (
    <div>
      <div className={cx("mb-2 font-sans text-[11.5px]", run.status === "OK" ? "text-[#9fd3b4]" : "text-[#f0b4b4]")}>
        {statusLabel[run.status ?? ""] ?? run.status}
        {run.timeMs != null && ` · ${run.timeMs} ${t("common.ms")}`}
      </div>
      <pre className="whitespace-pre-wrap">{run.stdout || <span className="font-sans text-[#6f7d74]">{t("exam.console.noOutput")}</span>}</pre>
      {run.stderr && <pre className="mt-2 whitespace-pre-wrap text-[#f0b4b4]">{run.stderr}</pre>}
    </div>
  );
}
