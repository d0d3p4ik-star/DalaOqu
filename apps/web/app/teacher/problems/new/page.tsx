"use client";
import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { ProblemEditor } from "@/components/teacher/problem-editor";

function NewProblem() {
  const sp = useSearchParams();
  return <ProblemEditor initial={null} fromAi={sp.get("from") === "ai"} />;
}

export default function NewProblemPage() {
  return (
    <Suspense>
      <NewProblem />
    </Suspense>
  );
}
