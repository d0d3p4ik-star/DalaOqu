"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FormError } from "@/components/ui/form";
import { PageHeader } from "@/components/ui/misc";
import { AssessmentForm, DEFAULT_ASSESSMENT, toPayload, type AssessmentValues } from "@/components/teacher/assessment-form";
import { api } from "@/lib/client/api";
import { useAction } from "@/lib/client/hooks";
import { useT } from "@/lib/i18n/client";

export default function NewAssessmentPage() {
  const t = useT();
  const router = useRouter();
  const [value, setValue] = useState<AssessmentValues>(() => ({ ...DEFAULT_ASSESSMENT, subject: t("teacher.assessments.defaultSubject") }));
  const save = useAction();

  // personal defaults from teacher settings
  useEffect(() => {
    api<{ defaultLanguage: "CPP" | "PYTHON"; defaultDurationMinutes: number; defaultAttempts: number | null }>("teacher/settings")
      .then((s) => setValue((v) => ({ ...v, language: s.defaultLanguage, durationMinutes: s.defaultDurationMinutes, attemptsPerProblem: s.defaultAttempts })))
      .catch(() => {});
  }, []);

  const submit = (asTemplate: boolean) =>
    save.run(async () => {
      const a = await api<{ id: string }>("assessments", { body: toPayload({ ...value, isTemplate: asTemplate }) });
      router.push(`/teacher/assessments/${a.id}`);
    });

  return (
    <div>
      <PageHeader
        eyebrow={<Link href="/teacher/assessments" className="hover:text-ink">{t("nav.assessments")}</Link>}
        title={t("nav.createAssessment")}
        description={t("teacher.assessments.newHint")}
        actions={
          <>
            <Button variant="ghost" loading={save.busy} disabled={value.title.trim().length < 2} onClick={() => submit(true)}>{t("teacher.assessments.saveAsTemplate")}</Button>
            <Button icon={<Save className="size-4" />} loading={save.busy} disabled={value.title.trim().length < 2} onClick={() => submit(false)}>{t("teacher.assessments.saveDraft")}</Button>
          </>
        }
      />
      <FormError>{save.error}</FormError>
      <div className="mt-4">
        <AssessmentForm value={value} onChange={setValue} />
      </div>
    </div>
  );
}
