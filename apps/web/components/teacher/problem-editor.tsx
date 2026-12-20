"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Controller, useFieldArray, useForm, useWatch } from "react-hook-form";
import { CheckCircle2, Copy, GitBranch, Play, Plus, Save, Send, ShieldCheck, Trash2, X } from "lucide-react";
import { STARTER_CODE } from "@dalaoqu/shared";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, FormError, Input, Select, Textarea } from "@/components/ui/form";
import { Badge, StatusBadge, VerdictBadge } from "@/components/ui/badge";
import { ConfirmDialog } from "@/components/ui/confirm";
import { Alert, PageHeader, Spinner, Tabs } from "@/components/ui/misc";
import { Table, THead, Th, Tr, Td } from "@/components/ui/table";
import { useToast } from "@/components/ui/toast";
import { CodeEditor } from "@/components/code/code-editor";
import { ProblemStatement } from "@/components/exam/problem-statement";
import { api, ApiClientError } from "@/lib/client/api";
import { useAction, useErrorText } from "@/lib/client/hooks";
import { useI18n } from "@/lib/i18n/client";
import { fmtDateTime } from "@/lib/format";
import type { VerdictCode } from "@dalaoqu/shared";

export interface OwnerProblem {
  id: string;
  title: string;
  statement: string;
  inputFormat: string;
  outputFormat: string;
  constraints: string;
  difficulty: "EASY" | "MEDIUM" | "HARD";
  language: "CPP" | "PYTHON" | null;
  topic: string;
  tags: string[];
  educationLevel: string | null;
  timeLimitMs: number;
  memoryLimitMb: number;
  points: number;
  starterCodeCpp: string | null;
  starterCodePython: string | null;
  status: "DRAFT" | "PUBLISHED" | "ARCHIVED";
  source: "MANUAL" | "AI";
  validatedAt: string | null;
  validationReport: { passed?: boolean; verdict?: string; passedTests?: number; totalTests?: number; checkedAt?: string } | null;
  updatedAt: string;
  author: { id: string; fullName: string };
  usedInAssessments: number;
  isOwner: boolean;
  referenceSolution: string | null;
  referenceLanguage: "CPP" | "PYTHON" | null;
  teacherNotes: string | null;
  solutionNotes: string | null;
  tests: { id?: string; input: string; expectedOutput: string; isSample: boolean }[];
  hiddenTestCount?: number;
  variants?: { label: string; id: string; title: string; status: string }[];
  variantOf?: { baseProblemId: string; label: string } | null;
}

interface FormValues {
  title: string;
  statement: string;
  inputFormat: string;
  outputFormat: string;
  constraints: string;
  difficulty: "EASY" | "MEDIUM" | "HARD";
  language: "ANY" | "CPP" | "PYTHON";
  topic: string;
  tags: string;
  educationLevel: string;
  timeLimitMs: number;
  memoryLimitMb: number;
  points: number;
  useStarter: boolean;
  starterCodeCpp: string;
  starterCodePython: string;
  referenceLanguage: "CPP" | "PYTHON";
  referenceSolution: string;
  teacherNotes: string;
  solutionNotes: string;
  tests: { input: string; expectedOutput: string; isSample: boolean }[];
}

export interface AiDraft {
  title: string;
  statement: string;
  inputFormat: string;
  outputFormat: string;
  constraints: string;
  difficulty: "EASY" | "MEDIUM" | "HARD";
  timeLimitMs: number;
  memoryLimitMb: number;
  examples: { input: string; output: string }[];
  hiddenTests: { input: string; output: string }[];
  referenceSolution: string;
  solutionNotes: string;
  language: "CPP" | "PYTHON";
  topic: string;
  educationLevel: string;
}
export const AI_DRAFT_KEY = "dq_ai_draft";

function toForm(p: Partial<OwnerProblem> | null): FormValues {
  return {
    title: p?.title ?? "",
    statement: p?.statement ?? "",
    inputFormat: p?.inputFormat ?? "",
    outputFormat: p?.outputFormat ?? "",
    constraints: p?.constraints ?? "",
    difficulty: p?.difficulty ?? "EASY",
    language: p?.language ?? "ANY",
    topic: p?.topic ?? "",
    tags: (p?.tags ?? []).join(", "),
    educationLevel: p?.educationLevel ?? "",
    timeLimitMs: p?.timeLimitMs ?? 2000,
    memoryLimitMb: p?.memoryLimitMb ?? 256,
    points: p?.points ?? 3,
    useStarter: !!(p?.starterCodeCpp || p?.starterCodePython),
    starterCodeCpp: p?.starterCodeCpp ?? STARTER_CODE.CPP,
    starterCodePython: p?.starterCodePython ?? STARTER_CODE.PYTHON,
    referenceLanguage: p?.referenceLanguage ?? (p?.language === "CPP" ? "CPP" : "PYTHON"),
    referenceSolution: p?.referenceSolution ?? "",
    teacherNotes: p?.teacherNotes ?? "",
    solutionNotes: p?.solutionNotes ?? "",
    tests: p?.tests?.length
      ? p.tests.map((x) => ({ input: x.input, expectedOutput: x.expectedOutput, isSample: x.isSample }))
      : [
          { input: "", expectedOutput: "", isSample: true },
          { input: "", expectedOutput: "", isSample: false },
        ],
  };
}

function fromAiDraft(d: AiDraft): Partial<OwnerProblem> {
  return {
    title: d.title,
    statement: d.statement,
    inputFormat: d.inputFormat,
    outputFormat: d.outputFormat,
    constraints: d.constraints,
    difficulty: d.difficulty,
    language: d.language,
    topic: d.topic,
    educationLevel: d.educationLevel,
    timeLimitMs: d.timeLimitMs,
    memoryLimitMb: d.memoryLimitMb,
    referenceSolution: d.referenceSolution,
    referenceLanguage: d.language,
    solutionNotes: d.solutionNotes,
    tests: [
      ...d.examples.map((e) => ({ input: e.input, expectedOutput: e.output, isSample: true })),
      ...d.hiddenTests.map((e) => ({ input: e.input, expectedOutput: e.output, isSample: false })),
    ],
  };
}

function toPayload(v: FormValues, source: "MANUAL" | "AI") {
  return {
    title: v.title.trim(),
    statement: v.statement,
    inputFormat: v.inputFormat,
    outputFormat: v.outputFormat,
    constraints: v.constraints,
    difficulty: v.difficulty,
    language: v.language === "ANY" ? null : v.language,
    topic: v.topic.trim(),
    tags: v.tags.split(",").map((s) => s.trim()).filter(Boolean).slice(0, 12),
    educationLevel: v.educationLevel.trim() || null,
    timeLimitMs: Number(v.timeLimitMs),
    memoryLimitMb: Number(v.memoryLimitMb),
    points: Number(v.points),
    starterCodeCpp: v.useStarter ? v.starterCodeCpp : null,
    starterCodePython: v.useStarter ? v.starterCodePython : null,
    referenceSolution: v.referenceSolution.trim() ? v.referenceSolution : null,
    referenceLanguage: v.referenceSolution.trim() ? v.referenceLanguage : null,
    teacherNotes: v.teacherNotes || null,
    solutionNotes: v.solutionNotes || null,
    tests: v.tests.map((x) => ({ input: x.input, expectedOutput: x.expectedOutput, isSample: x.isSample, weight: 1 })),
    source,
  };
}

/** Ready-to-save API payload for an AI draft (used by the one-click "save to bank"). */
export function aiDraftPayload(d: AiDraft) {
  return toPayload(toForm(fromAiDraft(d)), "AI");
}

type TabKey = "statement" | "tests" | "solution" | "validation" | "preview";

interface RefRun {
  state: "queued" | "running" | "done" | "failed";
  passed?: boolean;
  verdict?: VerdictCode;
  compileOutput?: string;
  error?: string;
  lastError?: string | null;
  tests?: { order: number; isSample: boolean; verdict: VerdictCode; timeMs: number | null; expected: string; actual: string; stderr: string }[];
}

export function ProblemEditor({ initial, fromAi }: { initial: OwnerProblem | null; fromAi?: boolean }) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const toast = useToast();
  const errText = useErrorText();
  const [tab, setTab] = useState<TabKey>("statement");
  const [problem, setProblem] = useState<OwnerProblem | null>(initial);
  const [source, setSource] = useState<"MANUAL" | "AI">(initial?.source ?? "MANUAL");
  const [issues, setIssues] = useState<{ level: string; code: string; test?: number }[] | null>(null);
  const [refRun, setRefRun] = useState<RefRun | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const save = useAction();
  const act = useAction();
  const form = useForm<FormValues>({ defaultValues: toForm(initial) });
  const { register, control, handleSubmit, reset, formState } = form;
  const tests = useFieldArray({ control, name: "tests" });
  const values = useWatch({ control });
  const pollRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // AI generator hands over its draft through sessionStorage (never persisted server-side until saved)
  useEffect(() => {
    if (!fromAi || initial) return;
    const raw = sessionStorage.getItem(AI_DRAFT_KEY);
    if (!raw) return;
    try {
      reset(toForm(fromAiDraft(JSON.parse(raw) as AiDraft)));
      setSource("AI");
    } catch {
      /* ignore corrupted draft */
    }
    sessionStorage.removeItem(AI_DRAFT_KEY);
  }, [fromAi, initial, reset]);

  useEffect(() => () => {
    if (pollRef.current) clearTimeout(pollRef.current);
  }, []);

  const onSave = handleSubmit((v) =>
    save.run(async () => {
      const body = toPayload(v, source);
      const p = problem
        ? await api<OwnerProblem>(`problems/${problem.id}`, { method: "PATCH", body })
        : await api<OwnerProblem>("problems", { body });
      setProblem((prev) => ({ ...p, variants: prev?.variants, variantOf: prev?.variantOf }));
      reset(toForm(p));
      setIssues(null);
      toast(t("teacher.problems.savedDraft"));
      if (!problem) router.replace(`/teacher/problems/${p.id}`);
    }),
  );

  const validate = () =>
    act.run(async () => {
      if (!problem) return;
      const r = await api<{ issues: { level: string; code: string; test?: number }[] }>(`problems/${problem.id}/validate`, { body: {} });
      setIssues(r.issues);
    });

  const pollRef_ = (jobId: string) => {
    const tick = async () => {
      try {
        const r = await api<RefRun>(`problems/${problem!.id}/test-reference-solution?jobId=${jobId}`);
        setRefRun(r);
        if (r.state === "queued" || r.state === "running") pollRef.current = setTimeout(tick, 1500);
        else if (r.state === "done") {
          const fresh = await api<OwnerProblem>(`problems/${problem!.id}`);
          setProblem(fresh);
        }
      } catch (e) {
        setRefRun({ state: "failed", error: e instanceof ApiClientError ? e.code : "INTERNAL_ERROR" });
      }
    };
    tick();
  };

  const runReference = () =>
    act.run(async () => {
      if (!problem) return;
      setRefRun({ state: "queued" });
      const { jobId } = await api<{ jobId: string }>(`problems/${problem.id}/test-reference-solution`, { body: {} });
      pollRef_(jobId);
    });

  const publish = () =>
    act.run(async () => {
      try {
        const r = await api<{ problem: OwnerProblem; warnings: { code: string }[] }>(`problems/${problem!.id}/publish`, { body: {} });
        setProblem((prev) => ({ ...r.problem, variants: prev?.variants, variantOf: prev?.variantOf }));
        toast(t("teacher.problems.published"));
      } catch (e) {
        if (e instanceof ApiClientError && Array.isArray(e.details)) {
          setIssues(e.details as { level: string; code: string }[]);
          setTab("validation");
        }
        throw e;
      }
    });

  const duplicate = (asVariant: boolean) =>
    act.run(async () => {
      const p = await api<OwnerProblem>(`problems/${problem!.id}/duplicate`, { body: { asVariant } });
      router.push(`/teacher/problems/${p.id}`);
    });

  const preview = {
    title: values.title || t("teacher.problems.untitled"),
    statement: values.statement ?? "",
    inputFormat: values.inputFormat ?? "",
    outputFormat: values.outputFormat ?? "",
    constraints: values.constraints ?? "",
    difficulty: values.difficulty ?? "EASY",
    timeLimitMs: Number(values.timeLimitMs) || 2000,
    memoryLimitMb: Number(values.memoryLimitMb) || 256,
    points: Number(values.points) || 3,
    examples: (values.tests ?? []).filter((x) => x?.isSample).map((x) => ({ input: x!.input ?? "", output: x!.expectedOutput ?? "" })),
  };
  const dirty = formState.isDirty;
  const report = problem?.validationReport;

  return (
    <div>
      <PageHeader
        eyebrow={<Link href="/teacher/problems" className="hover:text-ink">{t("nav.problemLibrary")}</Link>}
        title={
          <span className="flex flex-wrap items-center gap-2">
            {problem ? problem.title : t("teacher.problems.new")}
            {problem && <StatusBadge status={problem.status} />}
            {source === "AI" && <Badge tone="outline">{t("teacher.problems.aiGenerated")}</Badge>}
            {problem?.variantOf && <Badge tone="outline">{t("teacher.problems.variantLabel", { label: problem.variantOf.label })}</Badge>}
          </span>
        }
        description={problem ? t("teacher.problems.lastSaved", { date: fmtDateTime(problem.updatedAt, locale) }) : t("teacher.problems.newHint")}
        actions={
          <>
            {problem && (
              <>
                <Button variant="ghost" icon={<Copy className="size-4" />} onClick={() => duplicate(false)}>{t("common.duplicate")}</Button>
                {!problem.variantOf && <Button variant="ghost" icon={<GitBranch className="size-4" />} onClick={() => duplicate(true)}>{t("teacher.problems.createVariant")}</Button>}
                <Button variant="ghost" icon={<Trash2 className="size-4" />} onClick={() => setConfirmDelete(true)} aria-label={t("common.delete")} />
              </>
            )}
            <Button variant="secondary" icon={<Save className="size-4" />} loading={save.busy} onClick={onSave}>
              {problem ? t("common.saveChanges") : t("teacher.problems.saveDraft")}
            </Button>
            {problem && problem.status !== "PUBLISHED" && (
              <Button icon={<Send className="size-4" />} loading={act.busy} disabled={dirty} onClick={publish} title={dirty ? t("teacher.problems.saveFirst") : undefined}>
                {t("teacher.problems.approvePublish")}
              </Button>
            )}
          </>
        }
      />
      {(save.error || act.error) && <FormError>{save.error || act.error}</FormError>}
      {fromAi && source === "AI" && !problem && <Alert tone="info" className="mb-4">{t("teacher.problems.aiReviewNotice")}</Alert>}
      {problem && problem.usedInAssessments > 0 && <Alert tone="info" className="mb-4">{t("teacher.problems.usedIn", { count: problem.usedInAssessments })}</Alert>}

      <Card>
        <Tabs
          className="px-3"
          value={tab}
          onChange={setTab}
          tabs={[
            { value: "statement", label: t("teacher.problems.tabStatement") },
            { value: "tests", label: t("teacher.problems.tabTests"), count: values.tests?.length ?? 0 },
            { value: "solution", label: t("teacher.problems.tabSolution") },
            { value: "validation", label: t("teacher.problems.tabValidation") },
            { value: "preview", label: t("teacher.problems.tabPreview") },
          ]}
        />
        <form onSubmit={onSave}>
          <div className={tab === "statement" ? "grid gap-5 p-5 lg:grid-cols-[1fr_280px]" : "hidden"}>
            <div className="space-y-4">
              <Field label={t("teacher.problems.titleField")}>
                <Input {...register("title", { required: true, maxLength: 160 })} />
              </Field>
              <Field label={t("teacher.problems.statement")} hint={t("teacher.problems.statementHint")}>
                <Textarea rows={9} {...register("statement", { required: true })} />
              </Field>
              <div className="grid gap-4 md:grid-cols-2">
                <Field label={t("exam.inputFormat")}>
                  <Textarea rows={3} {...register("inputFormat")} />
                </Field>
                <Field label={t("exam.outputFormat")}>
                  <Textarea rows={3} {...register("outputFormat")} />
                </Field>
              </div>
              <Field label={t("exam.constraints")}>
                <Textarea rows={2} {...register("constraints")} />
              </Field>
            </div>
            <div className="space-y-4">
              <Field label={t("teacher.problems.difficulty")}>
                <Select {...register("difficulty")}>
                  {["EASY", "MEDIUM", "HARD"].map((d) => <option key={d} value={d}>{t(`difficulty.${d}`)}</option>)}
                </Select>
              </Field>
              <Field label={t("teacher.problems.language")} hint={t("teacher.problems.languageHint")}>
                <Select {...register("language")}>
                  <option value="ANY">{t("lang.ANY")}</option>
                  <option value="CPP">C++</option>
                  <option value="PYTHON">Python</option>
                </Select>
              </Field>
              <Field label={t("teacher.problems.topic")}>
                <Input {...register("topic")} placeholder={t("teacher.problems.topicPlaceholder")} />
              </Field>
              <Field label={t("teacher.problems.tags")} hint={t("teacher.problems.tagsHint")}>
                <Input {...register("tags")} />
              </Field>
              <Field label={t("teacher.problems.level")}>
                <Input {...register("educationLevel")} placeholder={t("teacher.problems.levelPlaceholder")} />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label={t("teacher.problems.timeLimit")}>
                  <Input type="number" min={250} max={10000} step={250} {...register("timeLimitMs", { valueAsNumber: true })} />
                </Field>
                <Field label={t("teacher.problems.memoryLimit")}>
                  <Input type="number" min={32} max={1024} step={32} {...register("memoryLimitMb", { valueAsNumber: true })} />
                </Field>
              </div>
              <Field label={t("teacher.problems.points")} hint={t("teacher.problems.pointsHint")}>
                <Input type="number" min={1} max={100} {...register("points", { valueAsNumber: true })} />
              </Field>
            </div>
          </div>

          <div className={tab === "tests" ? "p-5" : "hidden"}>
            <Alert tone="info" className="mb-4">{t("teacher.problems.testsHint")}</Alert>
            <div className="space-y-3">
              {tests.fields.map((f, i) => (
                <div key={f.id} className="rounded-md border border-line">
                  <div className="flex items-center justify-between border-b border-line bg-[#fafaf7] px-3 py-2">
                    <div className="flex items-center gap-3 text-[13px]">
                      <span className="font-medium tnum">{t("teacher.problems.testN", { n: i + 1 })}</span>
                      <Controller
                        control={control}
                        name={`tests.${i}.isSample`}
                        render={({ field }) => <Checkbox checked={field.value} onChange={field.onChange} label={t("teacher.problems.sample")} />}
                      />
                      {!values.tests?.[i]?.isSample && <Badge tone="outline">{t("teacher.problems.hidden")}</Badge>}
                    </div>
                    <Button size="sm" variant="ghost" icon={<X className="size-3.5" />} onClick={() => tests.remove(i)} aria-label={t("common.remove")} />
                  </div>
                  <div className="grid gap-px bg-line md:grid-cols-2">
                    <textarea
                      {...register(`tests.${i}.input`)}
                      rows={3}
                      spellCheck={false}
                      placeholder={t("exam.input")}
                      className="w-full resize-y bg-card px-3 py-2 font-mono text-[12.5px] outline-none focus:bg-[#fcfcfa]"
                    />
                    <textarea
                      {...register(`tests.${i}.expectedOutput`)}
                      rows={3}
                      spellCheck={false}
                      placeholder={t("teacher.problems.expectedOutput")}
                      className="w-full resize-y bg-card px-3 py-2 font-mono text-[12.5px] outline-none focus:bg-[#fcfcfa]"
                    />
                  </div>
                </div>
              ))}
            </div>
            <div className="mt-3 flex gap-2">
              <Button size="sm" variant="secondary" icon={<Plus className="size-4" />} onClick={() => tests.append({ input: "", expectedOutput: "", isSample: false })}>
                {t("teacher.problems.addTest")}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => tests.append({ input: "", expectedOutput: "", isSample: true })}>{t("teacher.problems.addSample")}</Button>
            </div>
          </div>

          <div className={tab === "solution" ? "space-y-5 p-5" : "hidden"}>
            <div className="flex flex-wrap items-end gap-3">
              <Field label={t("teacher.problems.referenceLanguage")} className="w-48">
                <Select {...register("referenceLanguage")}>
                  <option value="CPP">C++</option>
                  <option value="PYTHON">Python</option>
                </Select>
              </Field>
              <p className="pb-2 text-[12.5px] text-muted">{t("teacher.problems.referenceHint")}</p>
            </div>
            <div className="overflow-hidden rounded-md border border-line">
              <Controller
                control={control}
                name="referenceSolution"
                render={({ field }) => <CodeEditor value={field.value} onChange={field.onChange} language={values.referenceLanguage ?? "PYTHON"} height={300} />}
              />
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <Field label={t("teacher.problems.teacherNotes")} hint={t("teacher.problems.teacherNotesHint")}>
                <Textarea rows={4} {...register("teacherNotes")} />
              </Field>
              <Field label={t("teacher.problems.solutionNotes")} hint={t("teacher.problems.solutionNotesHint")}>
                <Textarea rows={4} {...register("solutionNotes")} />
              </Field>
            </div>
            <Controller
              control={control}
              name="useStarter"
              render={({ field }) => <Checkbox checked={field.value} onChange={field.onChange} label={t("teacher.problems.useStarter")} description={t("teacher.problems.useStarterHint")} />}
            />
            {values.useStarter && (
              <div className="grid gap-4 md:grid-cols-2">
                {(["starterCodeCpp", "starterCodePython"] as const).map((k) => (
                  <Field key={k} label={k === "starterCodeCpp" ? "C++" : "Python"}>
                    <Textarea rows={8} className="font-mono text-[12.5px]" spellCheck={false} {...register(k)} />
                  </Field>
                ))}
              </div>
            )}
          </div>
        </form>

        {tab === "validation" && (
          <div className="space-y-5 p-5">
            {!problem ? (
              <Alert tone="info">{t("teacher.problems.saveToValidate")}</Alert>
            ) : (
              <>
                {dirty && <Alert tone="warning">{t("teacher.problems.saveFirst")}</Alert>}
                <div className="grid gap-4 md:grid-cols-2">
                  <Card>
                    <CardHeader
                      title={t("teacher.problems.staticCheck")}
                      description={t("teacher.problems.staticCheckHint")}
                      actions={<Button size="sm" variant="secondary" icon={<ShieldCheck className="size-4" />} loading={act.busy} disabled={dirty} onClick={validate}>{t("teacher.problems.check")}</Button>}
                    />
                    <CardBody>
                      {!issues ? (
                        <p className="text-[13px] text-muted">{t("teacher.problems.notCheckedYet")}</p>
                      ) : issues.length === 0 ? (
                        <p className="flex items-center gap-2 text-[13px] text-success"><CheckCircle2 className="size-4" /> {t("teacher.problems.noIssues")}</p>
                      ) : (
                        <ul className="space-y-1.5 text-[13px]">
                          {issues.map((i, k) => (
                            <li key={k} className={i.level === "error" ? "text-error" : "text-[#7a5320]"}>
                              {t(`teacher.problems.issue.${i.code}`)}
                              {i.test ? ` — ${t("teacher.problems.testN", { n: i.test })}` : ""}
                            </li>
                          ))}
                        </ul>
                      )}
                    </CardBody>
                  </Card>
                  <Card>
                    <CardHeader
                      title={t("teacher.problems.referenceRun")}
                      description={t("teacher.problems.referenceRunHint")}
                      actions={
                        <Button size="sm" icon={<Play className="size-4" />} loading={refRun?.state === "queued" || refRun?.state === "running"} disabled={dirty || !problem.referenceSolution} onClick={runReference}>
                          {t("teacher.problems.runReference")}
                        </Button>
                      }
                    />
                    <CardBody>
                      {!refRun ? (
                        report?.checkedAt ? (
                          <p className={report.passed ? "text-[13px] text-success" : "text-[13px] text-error"}>
                            {report.passed ? t("teacher.problems.lastRunPassed", { date: fmtDateTime(report.checkedAt, locale) }) : t("teacher.problems.lastRunFailed", { date: fmtDateTime(report.checkedAt, locale) })}
                          </p>
                        ) : (
                          <p className="text-[13px] text-muted">{problem.referenceSolution ? t("teacher.problems.notRunYet") : t("teacher.problems.noReference")}</p>
                        )
                      ) : refRun.state === "queued" || refRun.state === "running" ? (
                        <Spinner className="py-2" label={refRun.lastError === "JUDGE_UNAVAILABLE" ? t("teacher.judge.waitingForWorker") : t("teacher.problems.running")} />
                      ) : refRun.state === "failed" ? (
                        <p className="text-[13px] text-error">{t(`errors.${refRun.error === "JUDGE_UNAVAILABLE" ? "JUDGE_UNAVAILABLE" : "INTERNAL_ERROR"}`)}</p>
                      ) : (
                        <div className="flex items-center gap-2 text-[13px]">
                          <VerdictBadge verdict={refRun.verdict!} />
                          {refRun.passed ? t("teacher.problems.allPassed") : t("teacher.problems.someFailed")}
                        </div>
                      )}
                    </CardBody>
                  </Card>
                </div>
                {refRun?.state === "done" && refRun.compileOutput && !refRun.passed && refRun.verdict === "COMPILATION_ERROR" && (
                  <pre className="max-h-60 overflow-auto rounded-md bg-ide p-3 font-mono text-[12px] text-[#f0b4b4]">{refRun.compileOutput}</pre>
                )}
                {refRun?.state === "done" && refRun.tests && refRun.tests.length > 0 && (
                  <div className="overflow-hidden rounded-md border border-line">
                    <Table>
                      <THead>
                        <tr>
                          <Th>#</Th>
                          <Th>{t("teacher.problems.verdict")}</Th>
                          <Th>{t("teacher.problems.expectedOutput")}</Th>
                          <Th>{t("teacher.problems.actualOutput")}</Th>
                          <Th align="right">{t("teacher.problems.time")}</Th>
                        </tr>
                      </THead>
                      <tbody>
                        {refRun.tests.map((r) => (
                          <Tr key={r.order}>
                            <Td className="tnum">
                              {r.order}
                              {r.isSample && <Badge tone="outline" className="ml-1.5">{t("teacher.problems.sampleShort")}</Badge>}
                            </Td>
                            <Td><VerdictBadge verdict={r.verdict} compact /></Td>
                            <Td mono className="max-w-[240px] truncate">{r.expected.trim() || "∅"}</Td>
                            <Td mono className="max-w-[240px] truncate">{r.actual.trim() || r.stderr.split("\n").filter(Boolean).pop() || "∅"}</Td>
                            <Td align="right" className="tnum text-ink-2">{r.timeMs ?? "—"} {t("common.ms")}</Td>
                          </Tr>
                        ))}
                      </tbody>
                    </Table>
                  </div>
                )}
                {problem.variants && (
                  <Card>
                    <CardHeader title={t("teacher.problems.variants")} description={t("teacher.problems.variantsHint")} />
                    <CardBody>
                      {problem.variants.length === 0 ? (
                        <p className="text-[13px] text-muted">{t("teacher.problems.noVariants")}</p>
                      ) : (
                        <ul className="space-y-1.5 text-[13px]">
                          {problem.variants.map((v) => (
                            <li key={v.id} className="flex items-center gap-2">
                              <Badge tone="outline">{v.label}</Badge>
                              <Link className="hover:underline" href={`/teacher/problems/${v.id}`}>{v.title}</Link>
                              <StatusBadge status={v.status} />
                            </li>
                          ))}
                        </ul>
                      )}
                    </CardBody>
                  </Card>
                )}
              </>
            )}
          </div>
        )}
        {tab === "preview" && (
          <div className="p-6">
            <Alert tone="info" className="mb-5">{t("teacher.problems.previewHint")}</Alert>
            <div className="max-w-3xl">
              <ProblemStatement p={preview} />
            </div>
          </div>
        )}
      </Card>

      <ConfirmDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title={t("teacher.problems.deleteTitle")}
        text={t("teacher.problems.deleteText")}
        confirmLabel={t("common.delete")}
        danger
        busy={act.busy}
        onConfirm={() =>
          act.run(async () => {
            try {
              await api(`problems/${problem!.id}`, { method: "DELETE" });
              router.push("/teacher/problems");
            } catch (e) {
              setConfirmDelete(false);
              toast(errText(e), "error");
            }
          })
        }
      />
    </div>
  );
}

/** Read-only view of a colleague's published problem (statement and samples only). */
export function ColleagueProblemView({ problem }: { problem: OwnerProblem }) {
  const t = useT2();
  const router = useRouter();
  const act = useAction();
  return (
    <div>
      <PageHeader
        eyebrow={<Link href="/teacher/problems" className="hover:text-ink">{t("nav.problemLibrary")}</Link>}
        title={problem.title}
        description={t("teacher.problems.byColleague", { name: problem.author.fullName })}
        actions={
          <Button
            icon={<Copy className="size-4" />}
            loading={act.busy}
            onClick={() =>
              act.run(async () => {
                const p = await api<OwnerProblem>(`problems/${problem.id}/duplicate`, { body: {} });
                router.push(`/teacher/problems/${p.id}`);
              })
            }
          >
            {t("teacher.problems.copyToMine")}
          </Button>
        }
      />
      <FormError>{act.error}</FormError>
      <Alert tone="info" className="mb-4">{t("teacher.problems.colleagueNotice", { count: problem.hiddenTestCount ?? 0 })}</Alert>
      <Card>
        <CardBody className="max-w-3xl p-6">
          <ProblemStatement
            p={{ ...problem, examples: problem.tests.filter((x) => x.isSample).map((x) => ({ input: x.input, output: x.expectedOutput })) }}
          />
        </CardBody>
      </Card>
    </div>
  );
}

function useT2() {
  return useI18n().t;
}
