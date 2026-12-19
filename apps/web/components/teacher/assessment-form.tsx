"use client";
import { useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Plus, Search, X } from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input, Select, Switch, Textarea } from "@/components/ui/form";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Dialog } from "@/components/ui/dialog";
import { Alert, LoadingBlock } from "@/components/ui/misc";
import { useApi, useDebounced } from "@/lib/client/hooks";
import { useT } from "@/lib/i18n/client";
import { cx } from "@/lib/format";

export interface AssessmentValues {
  title: string;
  description: string;
  subject: string;
  language: "CPP" | "PYTHON";
  topics: string[];
  difficulty: "EASY" | "MEDIUM" | "HARD";
  educationLevel: string;
  durationMinutes: number;
  attemptsPerProblem: number | null;
  randomizeOrder: boolean;
  useVariants: boolean;
  leaderboard: "HIDDEN" | "DURING" | "AFTER";
  revealSolutions: boolean;
  autoSubmitOnExpiry: boolean;
  security: { fullscreen: boolean; trackFocus: boolean; flagThreshold: number };
  scoring: { mode: "ATTEMPT_DECAY" | "FIXED" | "PARTIAL"; decayStep: number; minPoints: number };
  classId: string;
  availableFrom: string;
  availableUntil: string;
  mode: "EXAM" | "PRACTICE";
  requireRegistered: boolean;
  isTemplate: boolean;
  problems: { problemId: string; position: number; points: number; title: string; status: string; language: string | null; variantLabel?: string | null }[];
}

export const DEFAULT_ASSESSMENT: AssessmentValues = {
  title: "",
  description: "",
  subject: "Информатика",
  language: "PYTHON",
  topics: [],
  difficulty: "EASY",
  educationLevel: "",
  durationMinutes: 40,
  attemptsPerProblem: 3,
  randomizeOrder: false,
  useVariants: false,
  leaderboard: "HIDDEN",
  revealSolutions: false,
  autoSubmitOnExpiry: true,
  security: { fullscreen: true, trackFocus: true, flagThreshold: 3 },
  scoring: { mode: "ATTEMPT_DECAY", decayStep: 1, minPoints: 1 },
  classId: "",
  availableFrom: "",
  availableUntil: "",
  mode: "EXAM",
  requireRegistered: false,
  isTemplate: false,
  problems: [],
};

/** ISO → value for <input type="datetime-local"> (local time). */
export function toLocalInput(iso: string | null | undefined) {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
const fromLocalInput = (v: string) => (v ? new Date(v).toISOString() : null);

export function toPayload(v: AssessmentValues) {
  return {
    title: v.title.trim(),
    description: v.description,
    subject: v.subject.trim() || "Informatics",
    language: v.language,
    topics: v.topics,
    difficulty: v.difficulty,
    educationLevel: v.educationLevel.trim() || null,
    durationMinutes: Number(v.durationMinutes),
    attemptsPerProblem: v.attemptsPerProblem,
    randomizeOrder: v.randomizeOrder,
    useVariants: v.useVariants,
    leaderboard: v.leaderboard,
    revealSolutions: v.revealSolutions,
    autoSubmitOnExpiry: v.autoSubmitOnExpiry,
    security: { ...v.security, flagThreshold: Number(v.security.flagThreshold) },
    scoring: { ...v.scoring, decayStep: Number(v.scoring.decayStep), minPoints: Number(v.scoring.minPoints) },
    classId: v.classId || null,
    availableFrom: fromLocalInput(v.availableFrom),
    availableUntil: fromLocalInput(v.availableUntil),
    mode: v.mode,
    requireRegistered: v.requireRegistered,
    isTemplate: v.isTemplate,
    problems: v.problems.map((p) => ({ problemId: p.problemId, position: p.position, points: Number(p.points) })),
  };
}

const PRESETS = [15, 30, 40, 60];
const ATTEMPTS: (number | null)[] = [1, 2, 3, 5, null];

export function AssessmentForm({ value, onChange, lockedProblems }: { value: AssessmentValues; onChange: (v: AssessmentValues) => void; lockedProblems?: boolean }) {
  const t = useT();
  const [picker, setPicker] = useState(false);
  const [topicDraft, setTopicDraft] = useState("");
  const { data: classes } = useApi<{ id: string; name: string; archived: boolean }[]>("classes");
  const set = <K extends keyof AssessmentValues>(k: K, v: AssessmentValues[K]) => onChange({ ...value, [k]: v });
  const custom = !PRESETS.includes(value.durationMinutes);

  const maxScore = useMemo(() => {
    if (!value.useVariants) return value.problems.reduce((n, p) => n + Number(p.points || 0), 0);
    const slots = new Map<number, number>();
    for (const p of value.problems) slots.set(p.position, Math.max(slots.get(p.position) ?? 0, Number(p.points || 0)));
    return [...slots.values()].reduce((a, b) => a + b, 0);
  }, [value.problems, value.useVariants]);

  const renumber = (ps: AssessmentValues["problems"]) => (value.useVariants ? ps : ps.map((p, i) => ({ ...p, position: i + 1 })));
  const move = (i: number, d: -1 | 1) => {
    const ps = [...value.problems];
    const j = i + d;
    if (j < 0 || j >= ps.length) return;
    [ps[i], ps[j]] = [ps[j]!, ps[i]!];
    set("problems", renumber(ps));
  };
  const notPublished = value.problems.filter((p) => p.status !== "PUBLISHED");
  const mismatch = value.problems.filter((p) => p.language && p.language !== value.language);

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader title={t("teacher.assessments.general")} />
        <CardBody className="grid gap-4 md:grid-cols-2">
          <Field label={t("teacher.assessments.titleField")} className="md:col-span-2">
            <Input value={value.title} maxLength={160} onChange={(e) => set("title", e.target.value)} />
          </Field>
          <Field label={t("common.description")} className="md:col-span-2" hint={t("teacher.assessments.descriptionHint")}>
            <Textarea rows={3} value={value.description} onChange={(e) => set("description", e.target.value)} />
          </Field>
          <Field label={t("teacher.assessments.subject")}>
            <Input value={value.subject} onChange={(e) => set("subject", e.target.value)} />
          </Field>
          <Field label={t("teacher.assessments.language")}>
            <Select value={value.language} disabled={lockedProblems} onChange={(e) => set("language", e.target.value as "CPP" | "PYTHON")}>
              <option value="PYTHON">Python</option>
              <option value="CPP">C++</option>
            </Select>
          </Field>
          <Field label={t("teacher.problems.difficulty")}>
            <Select value={value.difficulty} onChange={(e) => set("difficulty", e.target.value as AssessmentValues["difficulty"])}>
              {["EASY", "MEDIUM", "HARD"].map((d) => <option key={d} value={d}>{t(`difficulty.${d}`)}</option>)}
            </Select>
          </Field>
          <Field label={t("teacher.problems.level")}>
            <Input value={value.educationLevel} placeholder={t("teacher.problems.levelPlaceholder")} onChange={(e) => set("educationLevel", e.target.value)} />
          </Field>
          <Field label={t("teacher.assessments.topics")} className="md:col-span-2">
            <div className="flex flex-wrap items-center gap-1.5 rounded-md border border-line bg-card px-2 py-1.5">
              {value.topics.map((tp) => (
                <Badge key={tp} tone="neutral">
                  {tp}
                  <button type="button" onClick={() => set("topics", value.topics.filter((x) => x !== tp))} aria-label={t("common.remove")}>
                    <X className="size-3" />
                  </button>
                </Badge>
              ))}
              <input
                className="min-w-[140px] flex-1 bg-transparent px-1 text-sm outline-none"
                value={topicDraft}
                placeholder={t("teacher.assessments.topicsPlaceholder")}
                onChange={(e) => setTopicDraft(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.key === "Enter" || e.key === ",") && topicDraft.trim()) {
                    e.preventDefault();
                    if (!value.topics.includes(topicDraft.trim()) && value.topics.length < 20) set("topics", [...value.topics, topicDraft.trim()]);
                    setTopicDraft("");
                  }
                }}
              />
            </div>
          </Field>
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title={t("teacher.assessments.problemsSection")}
          description={t("teacher.assessments.problemsSummary", { count: value.problems.length, max: maxScore })}
          actions={<Button size="sm" icon={<Plus className="size-4" />} disabled={lockedProblems} onClick={() => setPicker(true)}>{t("teacher.assessments.addProblems")}</Button>}
        />
        <CardBody className="space-y-3">
          {lockedProblems && <Alert tone="info">{t("teacher.assessments.problemsLocked")}</Alert>}
          {notPublished.length > 0 && <Alert tone="warning">{t("teacher.assessments.unpublishedWarning", { count: notPublished.length })}</Alert>}
          {mismatch.length > 0 && <Alert tone="error">{t("teacher.assessments.languageMismatch")}</Alert>}
          {value.problems.length === 0 ? (
            <p className="py-4 text-center text-[13px] text-muted">{t("teacher.assessments.noProblems")}</p>
          ) : (
            <ul className="divide-y divide-line rounded-md border border-line">
              {value.problems.map((p, i) => (
                <li key={p.problemId} className="flex flex-wrap items-center gap-3 px-3 py-2.5">
                  {value.useVariants ? (
                    <Field className="w-20" label={<span className="text-[11px]">{t("teacher.assessments.slot")}</span>}>
                      <Input
                        type="number"
                        min={1}
                        max={50}
                        disabled={lockedProblems}
                        value={p.position}
                        onChange={(e) => set("problems", value.problems.map((x, k) => (k === i ? { ...x, position: Number(e.target.value) || 1 } : x)))}
                      />
                    </Field>
                  ) : (
                    <span className="w-6 text-center font-mono text-[13px] text-muted">{String.fromCharCode(65 + i)}</span>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13.5px] font-medium">
                      {p.title}
                      {p.variantLabel && <Badge tone="outline" className="ml-2">{t("teacher.problems.variantLabel", { label: p.variantLabel })}</Badge>}
                    </div>
                    <div className="mt-0.5 flex items-center gap-2 text-[12px] text-muted">
                      <StatusBadge status={p.status} />
                      <span>{t(`lang.${p.language ?? "ANY"}`)}</span>
                    </div>
                  </div>
                  <Field className="w-24" label={<span className="text-[11px]">{t("common.points")}</span>}>
                    <Input type="number" min={1} max={100} value={p.points} disabled={lockedProblems} onChange={(e) => set("problems", value.problems.map((x, k) => (k === i ? { ...x, points: Number(e.target.value) } : x)))} />
                  </Field>
                  {!lockedProblems && (
                    <div className="flex gap-0.5">
                      <Button size="sm" variant="ghost" icon={<ArrowUp className="size-3.5" />} onClick={() => move(i, -1)} aria-label="Up" />
                      <Button size="sm" variant="ghost" icon={<ArrowDown className="size-3.5" />} onClick={() => move(i, 1)} aria-label="Down" />
                      <Button size="sm" variant="ghost" icon={<X className="size-3.5" />} onClick={() => set("problems", renumber(value.problems.filter((_, k) => k !== i)))} aria-label={t("common.remove")} />
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
          <div className="grid gap-3 pt-2 md:grid-cols-2">
            <Switch checked={value.randomizeOrder} onChange={(v) => set("randomizeOrder", v)} label={t("teacher.assessments.randomize")} description={t("teacher.assessments.randomizeHint")} />
            <Switch
              checked={value.useVariants}
              disabled={lockedProblems}
              onChange={(v) => onChange({ ...value, useVariants: v, problems: v ? value.problems : value.problems.map((p, i) => ({ ...p, position: i + 1 })) })}
              label={t("teacher.assessments.variants")}
              description={t("teacher.assessments.variantsHint")}
            />
          </div>
        </CardBody>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title={t("teacher.assessments.timeAndAttempts")} />
          <CardBody className="space-y-4">
            <Field label={t("teacher.assessments.mode")}>
              <Select value={value.mode} onChange={(e) => onChange({ ...value, mode: e.target.value as "EXAM" | "PRACTICE", durationMinutes: e.target.value === "PRACTICE" ? 0 : value.durationMinutes || 40 })}>
                <option value="EXAM">{t("teacher.assessments.modeExam")}</option>
                <option value="PRACTICE">{t("teacher.assessments.modePractice")}</option>
              </Select>
            </Field>
            <Field label={t("teacher.assessments.duration")} hint={value.mode === "PRACTICE" ? t("teacher.assessments.practiceDurationHint") : undefined}>
              <div className="flex flex-wrap items-center gap-1.5">
                {value.mode === "PRACTICE" && (
                  <button type="button" onClick={() => set("durationMinutes", 0)} className={cx("h-8 rounded-md border px-3 text-[13px]", value.durationMinutes === 0 ? "border-accent bg-accent-soft text-accent" : "border-line bg-card text-ink-2 hover:border-line-strong")}>
                    {t("teacher.assessments.untimed")}
                  </button>
                )}
                {PRESETS.map((m) => (
                  <button key={m} type="button" onClick={() => set("durationMinutes", m)} className={cx("h-8 rounded-md border px-3 text-[13px] tnum", value.durationMinutes === m ? "border-accent bg-accent-soft text-accent" : "border-line bg-card text-ink-2 hover:border-line-strong")}>
                    {m} {t("common.min")}
                  </button>
                ))}
                <div className="flex items-center gap-1.5">
                  <Input type="number" min={value.mode === "PRACTICE" ? 0 : 1} max={600} className={cx("h-8 w-20", custom && value.durationMinutes !== 0 && "border-accent")} value={value.durationMinutes} onChange={(e) => set("durationMinutes", Number(e.target.value))} aria-label={t("teacher.assessments.custom")} />
                  <span className="text-[12.5px] text-muted">{t("teacher.assessments.custom")}</span>
                </div>
              </div>
            </Field>
            <Field label={t("teacher.assessments.attempts")} hint={t("teacher.assessments.attemptsHint")}>
              <div className="flex flex-wrap gap-1.5">
                {ATTEMPTS.map((a) => (
                  <button key={String(a)} type="button" onClick={() => set("attemptsPerProblem", a)} className={cx("h-8 rounded-md border px-3 text-[13px]", value.attemptsPerProblem === a ? "border-accent bg-accent-soft text-accent" : "border-line bg-card text-ink-2 hover:border-line-strong")}>
                    {a === null ? t("common.unlimited") : a}
                  </button>
                ))}
              </div>
            </Field>
            <Field label={t("teacher.assessments.scoring")}>
              <Select value={value.scoring.mode} onChange={(e) => set("scoring", { ...value.scoring, mode: e.target.value as AssessmentValues["scoring"]["mode"] })}>
                <option value="ATTEMPT_DECAY">{t("teacher.assessments.scoringDecay")}</option>
                <option value="FIXED">{t("teacher.assessments.scoringFixed")}</option>
                <option value="PARTIAL">{t("teacher.assessments.scoringPartial")}</option>
              </Select>
            </Field>
            {value.scoring.mode === "ATTEMPT_DECAY" && (
              <div className="grid grid-cols-2 gap-3">
                <Field label={t("teacher.assessments.decayStep")}>
                  <Input type="number" min={0} max={100} value={value.scoring.decayStep} onChange={(e) => set("scoring", { ...value.scoring, decayStep: Number(e.target.value) })} />
                </Field>
                <Field label={t("teacher.assessments.minPoints")}>
                  <Input type="number" min={0} max={100} value={value.scoring.minPoints} onChange={(e) => set("scoring", { ...value.scoring, minPoints: Number(e.target.value) })} />
                </Field>
              </div>
            )}
            <p className="text-[12.5px] text-muted">{t(`teacher.assessments.scoringExplain.${value.scoring.mode}`)}</p>
            <Switch checked={value.autoSubmitOnExpiry} onChange={(v) => set("autoSubmitOnExpiry", v)} label={t("teacher.assessments.autoSubmit")} description={t("teacher.assessments.autoSubmitHint")} />
          </CardBody>
        </Card>

        <Card>
          <CardHeader title={t("teacher.assessments.accessAndIntegrity")} />
          <CardBody className="space-y-4">
            <Field label={t("common.class")} hint={t("teacher.assessments.classHint")}>
              <Select value={value.classId} onChange={(e) => set("classId", e.target.value)}>
                <option value="">{t("teacher.assessments.noClass")}</option>
                {classes?.filter((c) => !c.archived || c.id === value.classId).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </Select>
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label={t("teacher.assessments.availableFrom")}>
                <Input type="datetime-local" value={value.availableFrom} onChange={(e) => set("availableFrom", e.target.value)} />
              </Field>
              <Field label={t("teacher.assessments.availableUntil")}>
                <Input type="datetime-local" value={value.availableUntil} onChange={(e) => set("availableUntil", e.target.value)} />
              </Field>
            </div>
            <Switch checked={value.requireRegistered} onChange={(v) => set("requireRegistered", v)} label={t("teacher.assessments.requireRegistered")} description={t("teacher.assessments.requireRegisteredHint")} />
            <Switch checked={value.security.fullscreen} onChange={(v) => set("security", { ...value.security, fullscreen: v })} label={t("teacher.assessments.fullscreen")} description={t("teacher.assessments.fullscreenHint")} />
            <Switch checked={value.security.trackFocus} onChange={(v) => set("security", { ...value.security, trackFocus: v })} label={t("teacher.assessments.trackFocus")} description={t("teacher.assessments.trackFocusHint")} />
            {value.security.trackFocus && (
              <Field label={t("teacher.assessments.flagThreshold")} hint={t("teacher.assessments.flagThresholdHint")}>
                <Input type="number" min={1} max={100} className="w-24" value={value.security.flagThreshold} onChange={(e) => set("security", { ...value.security, flagThreshold: Number(e.target.value) })} />
              </Field>
            )}
            <Field label={t("teacher.assessments.leaderboard")}>
              <Select value={value.leaderboard} onChange={(e) => set("leaderboard", e.target.value as AssessmentValues["leaderboard"])}>
                <option value="HIDDEN">{t("teacher.assessments.leaderboardHidden")}</option>
                <option value="AFTER">{t("teacher.assessments.leaderboardAfter")}</option>
                <option value="DURING">{t("teacher.assessments.leaderboardDuring")}</option>
              </Select>
            </Field>
            <Switch checked={value.revealSolutions} onChange={(v) => set("revealSolutions", v)} label={t("teacher.assessments.revealSolutions")} description={t("teacher.assessments.revealSolutionsHint")} />
          </CardBody>
        </Card>
      </div>

      <ProblemPicker
        open={picker}
        onClose={() => setPicker(false)}
        language={value.language}
        selected={value.problems.map((p) => p.problemId)}
        onAdd={(items) => {
          const next = [...value.problems];
          for (const it of items) {
            if (next.some((p) => p.problemId === it.id)) continue;
            const pos = value.useVariants ? Math.max(0, ...next.map((p) => p.position)) + 1 : next.length + 1;
            next.push({ problemId: it.id, position: pos, points: it.points, title: it.title, status: it.status, language: it.language });
          }
          set("problems", next);
          setPicker(false);
        }}
      />
    </div>
  );
}

interface PickRow {
  id: string;
  title: string;
  difficulty: string;
  language: "CPP" | "PYTHON" | null;
  topic: string;
  points: number;
  status: string;
  isOwner: boolean;
  author: string;
}

function ProblemPicker({ open, onClose, onAdd, selected, language }: { open: boolean; onClose: () => void; onAdd: (rows: PickRow[]) => void; selected: string[]; language: string }) {
  const t = useT();
  const [q, setQ] = useState("");
  const [chosen, setChosen] = useState<PickRow[]>([]);
  const dq = useDebounced(q);
  useEffect(() => {
    if (open) setChosen([]);
  }, [open]);
  const { data } = useApi<{ items: PickRow[] }>(open ? `problems?language=${language}${dq ? `&q=${encodeURIComponent(dq)}` : ""}` : null);
  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="lg"
      title={t("teacher.assessments.pickTitle")}
      description={t("teacher.assessments.pickHint")}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{t("common.cancel")}</Button>
          <Button disabled={!chosen.length} onClick={() => onAdd(chosen)}>{t("teacher.assessments.addSelected", { count: chosen.length })}</Button>
        </>
      }
    >
      <div className="relative mb-3">
        <Search className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-muted" />
        <Input className="pl-8" autoFocus placeholder={t("teacher.problems.search")} value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {!data ? (
        <LoadingBlock />
      ) : data.items.length === 0 ? (
        <p className="py-6 text-center text-[13px] text-muted">{t("common.noResults")}</p>
      ) : (
        <ul className="max-h-[50vh] divide-y divide-line overflow-auto rounded-md border border-line">
          {data.items.map((p) => {
            const already = selected.includes(p.id);
            return (
              <li key={p.id} className="px-3 py-2">
                <Checkbox
                  disabled={already}
                  checked={already || chosen.some((c) => c.id === p.id)}
                  onChange={(v) => setChosen(v ? [...chosen, p] : chosen.filter((c) => c.id !== p.id))}
                  label={
                    <span className="flex flex-wrap items-center gap-2">
                      {p.title}
                      <StatusBadge status={p.status} />
                    </span>
                  }
                  description={`${t(`difficulty.${p.difficulty}`)} · ${t(`lang.${p.language ?? "ANY"}`)}${p.topic ? ` · ${p.topic}` : ""}${p.isOwner ? "" : ` · ${p.author}`}`}
                />
              </li>
            );
          })}
        </ul>
      )}
    </Dialog>
  );
}
