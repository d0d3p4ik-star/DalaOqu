"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { ExternalLink, PenLine, RefreshCw, Save, Sparkles } from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Button, ButtonLink } from "@/components/ui/button";
import { Field, FormError, Input, Select, Textarea } from "@/components/ui/form";
import { Badge } from "@/components/ui/badge";
import { Alert, LoadingBlock, PageHeader, Spinner } from "@/components/ui/misc";
import { ProblemStatement } from "@/components/exam/problem-statement";
import { AI_DRAFT_KEY, aiDraftPayload, type AiDraft } from "@/components/teacher/problem-editor";
import { api } from "@/lib/client/api";
import { useAction, useApi } from "@/lib/client/hooks";
import { useI18n } from "@/lib/i18n/client";

interface Status {
  enabled: boolean;
  configured: boolean;
  limit: number;
  used: number;
  remaining: number;
}
interface Generated extends AiDraft {
  validation: { ok: boolean; issues: { level: string; code: string; test?: number }[]; hiddenCount: number; sampleCount: number };
}

type SaveState =
  | { state: "saving" | "checking"; id?: string }
  | { state: "published" | "draft"; id: string }
  | { state: "error"; id?: string; message: string };

export default function AiGeneratorPage() {
  const { t, locale } = useI18n();
  const router = useRouter();
  const { data: status, reload } = useApi<Status>("ai/status");
  const [f, setF] = useState({
    language: "PYTHON",
    topic: "",
    difficulty: "EASY",
    educationLevel: "",
    count: 1,
    problemType: "",
    statementLanguage: locale,
    extraInstructions: "",
  });
  const [results, setResults] = useState<Generated[] | null>(null);
  const gen = useAction();
  /** Per generated problem: save progress and outcome. */
  const [saved, setSaved] = useState<Record<number, SaveState>>({});
  const setSave = (i: number, s: SaveState) => setSaved((m) => ({ ...m, [i]: s }));

  /** One click: save as draft → run the reference solution on the judge → publish if it passes. */
  const saveToBank = async (p: Generated, i: number) => {
    if (saved[i] && saved[i]!.state !== "error") return;
    const { validation: _v, ...draft } = p;
    try {
      setSave(i, { state: "saving" });
      const created = await api<{ id: string }>("problems", { body: aiDraftPayload(draft) });
      setSave(i, { state: "checking", id: created.id });
      const { jobId } = await api<{ jobId: string }>(`problems/${created.id}/test-reference-solution`, { body: {} });
      let run: { state: string; passed?: boolean } = { state: "queued" };
      for (let k = 0; k < 90 && !["done", "failed"].includes(run.state); k++) {
        await new Promise((r) => setTimeout(r, 2000));
        run = await api(`problems/${created.id}/test-reference-solution?jobId=${jobId}`);
      }
      if (run.state === "done" && run.passed) {
        await api(`problems/${created.id}/publish`, { body: {} });
        setSave(i, { state: "published", id: created.id });
      } else {
        setSave(i, { state: "draft", id: created.id });
      }
    } catch (e) {
      setSave(i, { state: "error", id: saved[i]?.id, message: (e as Error).message });
    }
  };
  const saveAll = async () => {
    for (const [i, p] of (results ?? []).entries()) if (!saved[i] || saved[i]!.state === "error") await saveToBank(p, i);
  };

  const generate = () =>
    gen.run(async () => {
      setResults(null);
      setSaved({});
      const r = await api<{ problems: Generated[] }>("ai/problems/generate", {
        body: {
          ...f,
          count: Number(f.count),
          educationLevel: f.educationLevel || undefined,
          problemType: f.problemType || undefined,
          extraInstructions: f.extraInstructions || undefined,
        },
      });
      setResults(r.problems);
      reload();
    });

  const openInEditor = (p: Generated) => {
    const { validation: _v, ...draft } = p;
    sessionStorage.setItem(AI_DRAFT_KEY, JSON.stringify(draft));
    router.push("/teacher/problems/new?from=ai");
  };

  if (!status) return <LoadingBlock />;

  return (
    <div>
      <PageHeader title={t("teacher.ai.title")} description={t("teacher.ai.subtitle")} />
      {!status.enabled ? (
        <Alert tone="warning" title={status.configured ? t("teacher.ai.disabled") : t("teacher.ai.notConfigured")}>
          {t("teacher.ai.manualFallback")}{" "}
          <ButtonLink href="/teacher/problems/new" size="sm" variant="secondary" className="ml-2">{t("nav.problemCreator")}</ButtonLink>
        </Alert>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[360px_1fr]">
          <Card className="self-start">
            <CardHeader title={t("teacher.ai.parameters")} description={t("teacher.ai.quota", { remaining: status.remaining, limit: status.limit })} />
            <CardBody>
              <form className="space-y-4" onSubmit={(e) => (e.preventDefault(), generate())}>
                <FormError>{gen.error}</FormError>
                <div className="grid grid-cols-2 gap-3">
                  <Field label={t("teacher.problems.language")}>
                    <Select value={f.language} onChange={(e) => setF({ ...f, language: e.target.value })}>
                      <option value="PYTHON">Python</option>
                      <option value="CPP">C++</option>
                    </Select>
                  </Field>
                  <Field label={t("teacher.problems.difficulty")}>
                    <Select value={f.difficulty} onChange={(e) => setF({ ...f, difficulty: e.target.value })}>
                      {["EASY", "MEDIUM", "HARD"].map((d) => <option key={d} value={d}>{t(`difficulty.${d}`)}</option>)}
                    </Select>
                  </Field>
                </div>
                <Field label={t("teacher.problems.topic")}>
                  <Input required minLength={2} value={f.topic} placeholder={t("teacher.ai.topicPlaceholder")} onChange={(e) => setF({ ...f, topic: e.target.value })} />
                </Field>
                <Field label={t("teacher.problems.level")}>
                  <Input value={f.educationLevel} placeholder={t("teacher.problems.levelPlaceholder")} onChange={(e) => setF({ ...f, educationLevel: e.target.value })} />
                </Field>
                <Field label={t("teacher.ai.problemType")}>
                  <Input value={f.problemType} placeholder={t("teacher.ai.problemTypePlaceholder")} onChange={(e) => setF({ ...f, problemType: e.target.value })} />
                </Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field label={t("teacher.ai.count")}>
                    <Select value={f.count} onChange={(e) => setF({ ...f, count: Number(e.target.value) })}>
                      {[1, 2, 3].map((n) => <option key={n} value={n}>{n}</option>)}
                    </Select>
                  </Field>
                  <Field label={t("teacher.ai.statementLanguage")}>
                    <Select value={f.statementLanguage} onChange={(e) => setF({ ...f, statementLanguage: e.target.value as "ru" | "kk" | "en" })}>
                      <option value="ru">Русский</option>
                      <option value="kk">Қазақша</option>
                      <option value="en">English</option>
                    </Select>
                  </Field>
                </div>
                <Field label={t("teacher.ai.extra")} hint={t("common.optional")}>
                  <Textarea rows={2} maxLength={500} value={f.extraInstructions} onChange={(e) => setF({ ...f, extraInstructions: e.target.value })} />
                </Field>
                <Button type="submit" className="w-full" icon={<Sparkles className="size-4" />} loading={gen.busy} disabled={f.topic.trim().length < 2 || status.remaining <= 0}>
                  {t("teacher.ai.generate")}
                </Button>
              </form>
            </CardBody>
          </Card>

          <div className="space-y-4">
            <Alert tone="info">{t("teacher.ai.workflow")}</Alert>
            {gen.busy && (
              <Card>
                <Spinner label={t("teacher.ai.generating")} />
              </Card>
            )}
            {results && results.length > 1 && (
              <div className="flex justify-end">
                <Button icon={<Save className="size-4" />} onClick={saveAll} disabled={results.every((_, i) => saved[i] && saved[i]!.state !== "error")}>
                  {t("teacher.ai.saveAll", { n: results.length })}
                </Button>
              </div>
            )}
            {results?.map((p, i) => (
              <Card key={i}>
                <CardHeader
                  title={p.title}
                  description={t("teacher.ai.testSummary", { samples: p.examples.length, hidden: p.hiddenTests.length })}
                  actions={
                    <>
                      {p.validation.ok ? <Badge tone="success">{t("teacher.ai.structureOk")}</Badge> : <Badge tone="warning">{t("teacher.ai.needsReview")}</Badge>}
                      <Button size="sm" variant="secondary" icon={<RefreshCw className="size-3.5" />} onClick={generate} disabled={gen.busy}>{t("teacher.ai.regenerate")}</Button>
                      <Button size="sm" variant="secondary" icon={<PenLine className="size-3.5" />} onClick={() => openInEditor(p)} disabled={!!saved[i] && saved[i]!.state !== "error"}>{t("teacher.ai.reviewEdit")}</Button>
                      {!saved[i] || saved[i]!.state === "error" ? (
                        <Button size="sm" icon={<Save className="size-3.5" />} onClick={() => saveToBank(p, i)}>{t("teacher.ai.saveToBank")}</Button>
                      ) : saved[i]!.state === "saving" || saved[i]!.state === "checking" ? (
                        <Button size="sm" loading disabled>{t(saved[i]!.state === "saving" ? "teacher.ai.saving" : "teacher.ai.checking")}</Button>
                      ) : null}
                    </>
                  }
                />
                <CardBody>
                  {saved[i]?.state === "published" && (
                    <Alert tone="success" className="mb-4">
                      {t("teacher.ai.savedPublished")}{" "}
                      <ButtonLink href={`/teacher/problems/${saved[i]!.id}`} size="sm" variant="secondary" className="ml-2" icon={<ExternalLink className="size-3.5" />}>{t("teacher.ai.open")}</ButtonLink>
                    </Alert>
                  )}
                  {saved[i]?.state === "draft" && (
                    <Alert tone="warning" className="mb-4">
                      {t("teacher.ai.savedDraft")}{" "}
                      <ButtonLink href={`/teacher/problems/${saved[i]!.id}`} size="sm" variant="secondary" className="ml-2" icon={<PenLine className="size-3.5" />}>{t("teacher.ai.fix")}</ButtonLink>
                    </Alert>
                  )}
                  {saved[i]?.state === "error" && <Alert tone="error" className="mb-4">{(saved[i] as { message: string }).message}</Alert>}
                  {p.validation.issues.length > 0 && (
                    <ul className="mb-4 space-y-1 text-[12.5px]">
                      {p.validation.issues.map((x, k) => (
                        <li key={k} className={x.level === "error" ? "text-error" : "text-[#7a5320]"}>
                          {t(`teacher.problems.issue.${x.code}`)}
                          {x.test ? ` — ${t("teacher.problems.testN", { n: x.test })}` : ""}
                        </li>
                      ))}
                    </ul>
                  )}
                  <ProblemStatement p={p} />
                </CardBody>
              </Card>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
