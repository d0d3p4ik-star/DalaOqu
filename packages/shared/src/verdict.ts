import type { TestRunResult } from "./judge-protocol";

export const VERDICTS = [
  "PENDING",
  "ACCEPTED",
  "WRONG_ANSWER",
  "COMPILATION_ERROR",
  "RUNTIME_ERROR",
  "TIME_LIMIT_EXCEEDED",
  "MEMORY_LIMIT_EXCEEDED",
  "OUTPUT_LIMIT_EXCEEDED",
  "INTERNAL_ERROR",
] as const;
export type VerdictCode = (typeof VERDICTS)[number];

export const VERDICT_SHORT: Record<VerdictCode, string> = {
  PENDING: "…",
  ACCEPTED: "AC",
  WRONG_ANSWER: "WA",
  COMPILATION_ERROR: "CE",
  RUNTIME_ERROR: "RE",
  TIME_LIMIT_EXCEEDED: "TLE",
  MEMORY_LIMIT_EXCEEDED: "MLE",
  OUTPUT_LIMIT_EXCEEDED: "OLE",
  INTERNAL_ERROR: "IE",
};

/** Normalise program output: unify line endings, drop trailing spaces and trailing blank lines. */
export function normalizeOutput(s: string): string {
  const lines = s.replace(/\r\n?/g, "\n").split("\n").map((l) => l.replace(/[ \t]+$/, ""));
  while (lines.length && lines[lines.length - 1] === "") lines.pop();
  return lines.join("\n");
}

export function outputsMatch(expected: string, actual: string): boolean {
  return normalizeOutput(expected) === normalizeOutput(actual);
}

export interface JudgedTest {
  id: string;
  verdict: VerdictCode;
  timeMs: number;
  memoryKb: number | null;
}

export interface AggregateVerdict {
  verdict: VerdictCode;
  tests: JudgedTest[];
  passed: number;
  total: number;
  maxTimeMs: number;
  maxMemoryKb: number | null;
  runtimeError: string | null;
}

const STATUS_TO_VERDICT: Record<string, VerdictCode> = {
  RUNTIME_ERROR: "RUNTIME_ERROR",
  TIME_LIMIT: "TIME_LIMIT_EXCEEDED",
  MEMORY_LIMIT: "MEMORY_LIMIT_EXCEEDED",
  OUTPUT_LIMIT: "OUTPUT_LIMIT_EXCEEDED",
  SKIPPED: "PENDING",
};

/**
 * Decide the verdict for a judged submission. The overall verdict is the
 * verdict of the first failing test in order (Codeforces-style); a missing
 * test result is treated as an internal error.
 */
export function aggregateVerdict(
  expected: { id: string; expectedOutput: string }[],
  results: TestRunResult[],
): AggregateVerdict {
  const byId = new Map(results.map((r) => [r.id, r]));
  const tests: JudgedTest[] = [];
  let first: VerdictCode | null = null;
  let runtimeError: string | null = null;
  let passed = 0;
  let maxTimeMs = 0;
  let maxMemoryKb: number | null = null;

  for (const exp of expected) {
    const r = byId.get(exp.id);
    let v: VerdictCode;
    if (!r) v = "INTERNAL_ERROR";
    else if (r.status === "OK") v = outputsMatch(exp.expectedOutput, r.stdout) ? "ACCEPTED" : "WRONG_ANSWER";
    else v = STATUS_TO_VERDICT[r.status] ?? "INTERNAL_ERROR";

    if (r) {
      maxTimeMs = Math.max(maxTimeMs, r.timeMs);
      if (r.memoryKb != null) maxMemoryKb = Math.max(maxMemoryKb ?? 0, r.memoryKb);
    }
    if (v === "ACCEPTED") passed++;
    if (v === "PENDING") v = first ? "PENDING" : "INTERNAL_ERROR";
    if (v !== "ACCEPTED" && v !== "PENDING" && first === null) {
      first = v;
      if (v === "RUNTIME_ERROR" && r) runtimeError = (r.stderr || `exit code ${r.exitCode ?? r.signal}`).slice(0, 4000);
    }
    tests.push({ id: exp.id, verdict: v, timeMs: r?.timeMs ?? 0, memoryKb: r?.memoryKb ?? null });
  }

  return {
    verdict: first ?? "ACCEPTED",
    tests,
    passed,
    total: expected.length,
    maxTimeMs,
    maxMemoryKb,
    runtimeError,
  };
}
