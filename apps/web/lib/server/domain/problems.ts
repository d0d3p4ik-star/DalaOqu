import "server-only";
import { z } from "zod";
import { prisma, Prisma } from "@dalaoqu/database";
import { LIMITS } from "@dalaoqu/shared";
import { E } from "../api";
import type { TeacherCtx } from "../rbac";

export const testCaseInput = z.object({
  input: z.string().max(LIMITS.maxTestInputBytes),
  expectedOutput: z.string().max(LIMITS.maxTestInputBytes),
  isSample: z.boolean().default(false),
  weight: z.number().int().min(1).max(100).default(1),
});

export const problemInputSchema = z.object({
  title: z.string().trim().min(2).max(160),
  statement: z.string().trim().min(1).max(20000),
  inputFormat: z.string().max(5000).default(""),
  outputFormat: z.string().max(5000).default(""),
  constraints: z.string().max(5000).default(""),
  difficulty: z.enum(["EASY", "MEDIUM", "HARD"]).default("EASY"),
  language: z.enum(["CPP", "PYTHON"]).nullable().default(null),
  topic: z.string().trim().max(80).default(""),
  tags: z.array(z.string().trim().min(1).max(40)).max(12).default([]),
  educationLevel: z.string().trim().max(60).nullable().optional(),
  timeLimitMs: z.number().int().min(LIMITS.minTimeLimitMs).max(LIMITS.maxTimeLimitMs).default(2000),
  memoryLimitMb: z.number().int().min(LIMITS.minMemoryLimitMb).max(LIMITS.maxMemoryLimitMb).default(256),
  points: z.number().int().min(1).max(100).default(3),
  starterCodeCpp: z.string().max(LIMITS.maxSourceBytes).nullable().optional(),
  starterCodePython: z.string().max(LIMITS.maxSourceBytes).nullable().optional(),
  referenceSolution: z.string().max(LIMITS.maxSourceBytes).nullable().optional(),
  referenceLanguage: z.enum(["CPP", "PYTHON"]).nullable().optional(),
  teacherNotes: z.string().max(10000).nullable().optional(),
  solutionNotes: z.string().max(10000).nullable().optional(),
  tests: z.array(testCaseInput).max(LIMITS.maxTestsPerJob).optional(),
  source: z.enum(["MANUAL", "AI"]).default("MANUAL"),
});
export type ProblemInput = z.infer<typeof problemInputSchema>;

/** Max body for problem create/update (tests can be large). */
export const PROBLEM_BODY_LIMIT = 8 * 1024 * 1024;

export const teacherProblemInclude = {
  private: true,
  testCases: { orderBy: { order: "asc" } },
  author: { select: { id: true, fullName: true } },
  _count: { select: { assessmentProblems: true } },
} satisfies Prisma.ProblemInclude;

type FullProblem = Prisma.ProblemGetPayload<{ include: typeof teacherProblemInclude }>;

/** Owner view: includes hidden tests and private fields. Only ever sent to the author. */
export function serializeOwnerProblem(p: FullProblem) {
  return {
    id: p.id,
    title: p.title,
    statement: p.statement,
    inputFormat: p.inputFormat,
    outputFormat: p.outputFormat,
    constraints: p.constraints,
    difficulty: p.difficulty,
    language: p.language,
    topic: p.topic,
    tags: p.tags,
    educationLevel: p.educationLevel,
    timeLimitMs: p.timeLimitMs,
    memoryLimitMb: p.memoryLimitMb,
    points: p.points,
    starterCodeCpp: p.starterCodeCpp,
    starterCodePython: p.starterCodePython,
    status: p.status,
    source: p.source,
    validatedAt: p.validatedAt,
    validationReport: p.validationReport,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
    author: p.author,
    usedInAssessments: p._count.assessmentProblems,
    isOwner: true,
    referenceSolution: p.private?.referenceSolution ?? null,
    referenceLanguage: p.private?.referenceLanguage ?? null,
    teacherNotes: p.private?.teacherNotes ?? null,
    solutionNotes: p.private?.solutionNotes ?? null,
    tests: p.testCases.map((t) => ({ id: t.id, order: t.order, input: t.input, expectedOutput: t.expectedOutput, isSample: t.isSample, weight: t.weight })),
  };
}

/** Colleague view (same school, published): statement + samples only, no hidden tests / private data. */
export function serializeColleagueProblem(p: FullProblem) {
  const o = serializeOwnerProblem(p);
  return {
    ...o,
    isOwner: false,
    referenceSolution: null,
    referenceLanguage: null,
    teacherNotes: null,
    solutionNotes: null,
    hiddenTestCount: p.testCases.filter((t) => !t.isSample).length,
    tests: o.tests.filter((t) => t.isSample),
  };
}

/**
 * Explicit field selection for anything a student can receive. Never add
 * private relations here: hidden tests, expected hidden outputs, reference
 * solutions and teacher notes must not leave the server.
 */
export const studentProblemSelect = {
  id: true,
  title: true,
  statement: true,
  inputFormat: true,
  outputFormat: true,
  constraints: true,
  difficulty: true,
  language: true,
  timeLimitMs: true,
  memoryLimitMb: true,
  starterCodeCpp: true,
  starterCodePython: true,
  testCases: {
    where: { isSample: true },
    orderBy: { order: "asc" },
    select: { input: true, expectedOutput: true },
  },
} satisfies Prisma.ProblemSelect;

export type StudentProblem = Prisma.ProblemGetPayload<{ select: typeof studentProblemSelect }>;

export function serializeStudentProblem(p: StudentProblem, language: "CPP" | "PYTHON") {
  return {
    id: p.id,
    title: p.title,
    statement: p.statement,
    inputFormat: p.inputFormat,
    outputFormat: p.outputFormat,
    constraints: p.constraints,
    difficulty: p.difficulty,
    language,
    timeLimitMs: p.timeLimitMs,
    memoryLimitMb: p.memoryLimitMb,
    starterCode: language === "CPP" ? p.starterCodeCpp : p.starterCodePython,
    examples: p.testCases.map((t) => ({ input: t.input, output: t.expectedOutput })),
  };
}

/** Load a problem the teacher may read (own, or published by a colleague in the same school). */
export async function getReadableProblem(ctx: TeacherCtx, id: string): Promise<{ problem: FullProblem; isOwner: boolean }> {
  const problem = await prisma.problem.findFirst({ where: { id, deletedAt: null }, include: teacherProblemInclude });
  if (!problem || problem.schoolId !== ctx.schoolId) throw E.notFound("Problem not found");
  const isOwner = problem.authorId === ctx.user.id;
  if (!isOwner && problem.status !== "PUBLISHED") throw E.notFound("Problem not found");
  return { problem, isOwner };
}

export async function getOwnedProblem(ctx: TeacherCtx, id: string): Promise<FullProblem> {
  const { problem, isOwner } = await getReadableProblem(ctx, id);
  if (!isOwner) throw E.forbidden();
  return problem;
}

/** A problem cannot be changed while an assessment that uses it is being taken. */
export async function assertProblemNotInLiveRoom(problemId: string) {
  const live = await prisma.room.count({
    where: { status: { in: ["RUNNING", "PAUSED"] }, assessment: { problems: { some: { problemId } } } },
  });
  if (live > 0) throw E.conflict("ASSESSMENT_LOCKED", "Problem is used in a running examination");
}

export interface ValidationIssue {
  level: "error" | "warning";
  code: string;
  test?: number;
}

/** Static validation of a problem's test data (no execution). */
export function validateProblemData(p: { statement: string; tests: { input: string; expectedOutput: string; isSample: boolean }[]; referenceSolution?: string | null }) {
  const issues: ValidationIssue[] = [];
  const hidden = p.tests.filter((t) => !t.isSample);
  if (!p.statement.trim()) issues.push({ level: "error", code: "NO_STATEMENT" });
  if (hidden.length === 0) issues.push({ level: "error", code: "NO_HIDDEN_TESTS" });
  if (!p.tests.some((t) => t.isSample)) issues.push({ level: "warning", code: "NO_SAMPLES" });
  if (!p.referenceSolution?.trim()) issues.push({ level: "warning", code: "NO_REFERENCE" });
  const seen = new Map<string, number>();
  p.tests.forEach((t, i) => {
    const n = i + 1;
    if (!t.expectedOutput.trim()) issues.push({ level: "error", code: "EMPTY_EXPECTED", test: n });
    if (t.input.length > 0 && !t.input.endsWith("\n")) issues.push({ level: "warning", code: "NO_TRAILING_NEWLINE", test: n });
    if (/\r/.test(t.input)) issues.push({ level: "warning", code: "CRLF_INPUT", test: n });
    if (/[^\x09\x0a\x0d\x20-\x7e\u0400-\u04ff]/.test(t.input)) issues.push({ level: "warning", code: "UNUSUAL_CHARS", test: n });
    const prev = seen.get(t.input);
    if (prev !== undefined) issues.push({ level: "warning", code: "DUPLICATE_INPUT", test: n });
    else seen.set(t.input, n);
  });
  return { ok: !issues.some((i) => i.level === "error"), issues, hiddenCount: hidden.length, sampleCount: p.tests.length - hidden.length };
}

export function testsCreateData(tests: z.infer<typeof testCaseInput>[]) {
  // samples first so test numbering is stable for students
  const ordered = [...tests.filter((t) => t.isSample), ...tests.filter((t) => !t.isSample)];
  return ordered.map((t, i) => ({
    order: i + 1,
    input: t.input.replace(/\r\n/g, "\n"),
    expectedOutput: t.expectedOutput.replace(/\r\n/g, "\n"),
    isSample: t.isSample,
    weight: t.weight,
  }));
}
