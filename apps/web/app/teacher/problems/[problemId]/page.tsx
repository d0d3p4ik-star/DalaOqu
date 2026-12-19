"use client";
import { use } from "react";
import { ColleagueProblemView, ProblemEditor, type OwnerProblem } from "@/components/teacher/problem-editor";
import { EmptyState, LoadingBlock } from "@/components/ui/misc";
import { ButtonLink } from "@/components/ui/button";
import { useApi, useErrorText } from "@/lib/client/hooks";
import { useT } from "@/lib/i18n/client";

export default function ProblemPage({ params }: { params: Promise<{ problemId: string }> }) {
  const { problemId } = use(params);
  const t = useT();
  const errText = useErrorText();
  const { data, error } = useApi<OwnerProblem>(`problems/${problemId}`);
  if (error) return <EmptyState title={errText(error)} action={<ButtonLink href="/teacher/problems" variant="secondary">{t("nav.problemLibrary")}</ButtonLink>} />;
  if (!data) return <LoadingBlock />;
  return data.isOwner ? <ProblemEditor key={data.id} initial={data} /> : <ColleagueProblemView problem={data} />;
}
