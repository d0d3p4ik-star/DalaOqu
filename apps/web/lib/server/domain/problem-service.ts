import "server-only";
import { prisma, Prisma } from "@dalaoqu/database";
import { aggregateVerdict, judgeJobStatusSchema } from "@dalaoqu/shared";
import { E } from "../api";
import { logActivity } from "../audit";
import type { TeacherCtx } from "../rbac";
import { dispatchJob, reconcileJobs } from "../judge/jobs";
import { teacherProblemInclude, testsCreateData, validateProblemData, type ProblemInput } from "./problems";

/** Fields of ProblemInput that live on the public Problem row. */
function publicData<T extends Partial<ProblemInput>>(input: T) {
  const {
    tests: _t,
    referenceSolution: _r,
    referenceLanguage: _rl,
    teacherNotes: _n,
    solutionNotes: _s,
    ...rest
  } = input;
  return rest;
}

function privateData(input: Partial<ProblemInput>) {
  const out: Record<string, unknown> = {};
  for (const k of ["referenceSolution", "referenceLanguage", "teacherNotes", "solutionNotes"] as const) {
    if (input[k] !== undefined) out[k] = input[k];
  }
  return out as Prisma.ProblemPrivateUncheckedCreateWithoutProblemInput;
}

export async function createProblem(ctx: TeacherCtx, input: ProblemInput, tx: Prisma.TransactionClient = prisma) {
  const p = await tx.problem.create({
    data: {
      ...publicData(input),
      educationLevel: input.educationLevel ?? null,
      schoolId: ctx.schoolId,
      authorId: ctx.user.id,
      status: "DRAFT",
      private: { create: privateData(input) },
      testCases: { create: testsCreateData(input.tests ?? []) },
    },
    include: teacherProblemInclude,
  });
  await logActivity(
    { schoolId: ctx.schoolId, userId: ctx.user.id, type: "problem.created", entityType: "problem", entityId: p.id, metadata: { title: p.title, source: p.source } },
    tx,
  );
  return p;
}

/** Update; changing tests or the reference solution invalidates previous validation. */
export async function updateProblem(ctx: TeacherCtx, id: string, input: Partial<ProblemInput>) {
  const touchesJudging =
    input.tests !== undefined ||
    input.referenceSolution !== undefined ||
    input.referenceLanguage !== undefined ||
    input.timeLimitMs !== undefined ||
    input.memoryLimitMb !== undefined;
  return prisma.$transaction(async (tx) => {
    if (input.tests !== undefined) {
      await tx.testCase.deleteMany({ where: { problemId: id } });
      await tx.testCase.createMany({ data: testsCreateData(input.tests).map((t) => ({ ...t, problemId: id })) });
    }
    const priv = privateData(input);
    if (Object.keys(priv).length) {
      await tx.problemPrivate.upsert({ where: { problemId: id }, create: { problemId: id, ...priv }, update: priv });
    }
    const p = await tx.problem.update({
      where: { id },
      data: {
        ...publicData(input),
        ...(touchesJudging ? { validatedAt: null, validationReport: Prisma.JsonNull } : {}),
      },
      include: teacherProblemInclude,
    });
    await logActivity({ schoolId: ctx.schoolId, userId: ctx.user.id, type: "problem.updated", entityType: "problem", entityId: id }, tx);
    return p;
  });
}

type FullProblem = Prisma.ProblemGetPayload<{ include: typeof teacherProblemInclude }>;

export function problemToInput(p: FullProblem, includePrivate: boolean): ProblemInput {
  return {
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
    referenceSolution: includePrivate ? (p.private?.referenceSolution ?? null) : null,
    referenceLanguage: includePrivate ? (p.private?.referenceLanguage ?? null) : null,
    teacherNotes: includePrivate ? (p.private?.teacherNotes ?? null) : null,
    solutionNotes: includePrivate ? (p.private?.solutionNotes ?? null) : null,
    tests: p.testCases
      .filter((t) => includePrivate || t.isSample)
      .map((t) => ({ input: t.input, expectedOutput: t.expectedOutput, isSample: t.isSample, weight: t.weight })),
    source: p.source,
  };
}

// ───────────────────────── reference solution check ─────────────────────────

export async function startReferenceRun(ctx: TeacherCtx, problem: FullProblem) {
  const source = problem.private?.referenceSolution;
  if (!source?.trim()) throw E.unprocessable("PROBLEM_NOT_READY", "Reference solution is empty", [{ code: "NO_REFERENCE" }]);
  if (problem.testCases.length === 0) throw E.unprocessable("PROBLEM_NOT_READY", "No test cases", [{ code: "NO_HIDDEN_TESTS" }]);
  const language = problem.private?.referenceLanguage ?? problem.language ?? "CPP";
  const job = await prisma.judgeJob.create({
    data: {
      kind: "REFERENCE",
      problemId: problem.id,
      ownerUserId: ctx.user.id,
      language,
      sourceCode: source,
      timeLimitMs: problem.timeLimitMs,
      memoryLimitMb: problem.memoryLimitMb,
    },
  });
  await dispatchJob(job.id);
  return { jobId: job.id };
}

/** Status of a reference run; when complete, compares outputs and stores the validation report. */
export async function referenceRunStatus(ctx: TeacherCtx, problemId: string, jobId: string) {
  const owned = await prisma.judgeJob.findFirst({ where: { id: jobId, kind: "REFERENCE", problemId, ownerUserId: ctx.user.id } });
  if (!owned) throw E.notFound("Job not found");
  await reconcileJobs([jobId]);
  const job = await prisma.judgeJob.findUniqueOrThrow({ where: { id: jobId } });
  if (job.status === "QUEUED" || job.status === "DISPATCHED") {
    return { state: job.status === "QUEUED" ? "queued" : "running", lastError: job.lastError };
  }
  if (job.status === "FAILED" || !job.result) {
    return { state: "failed", error: job.lastError ?? "JOB_FAILED" };
  }
  const status = judgeJobStatusSchema.parse(job.result);
  const tests = await prisma.testCase.findMany({ where: { problemId }, orderBy: { order: "asc" } });
  if (status.compile && !status.compile.ok) {
    const report = { passed: false, verdict: "COMPILATION_ERROR", checkedAt: new Date().toISOString(), jobId };
    await prisma.problem.update({ where: { id: problemId }, data: { validationReport: report, validatedAt: null } });
    return { state: "done", passed: false, verdict: "COMPILATION_ERROR", compileOutput: status.compile.output, tests: [] };
  }
  const agg = aggregateVerdict(tests.map((t) => ({ id: t.id, expectedOutput: t.expectedOutput })), status.tests ?? []);
  const byId = new Map((status.tests ?? []).map((t) => [t.id, t]));
  const rows = tests.map((t, i) => {
    const r = byId.get(t.id);
    return {
      order: t.order,
      isSample: t.isSample,
      verdict: agg.tests[i]!.verdict,
      timeMs: r?.timeMs ?? null,
      memoryKb: r?.memoryKb ?? null,
      expected: t.expectedOutput.slice(0, 2000),
      actual: (r?.stdout ?? "").slice(0, 2000),
      stderr: (r?.stderr ?? "").slice(0, 1000),
    };
  });
  const passed = agg.verdict === "ACCEPTED";
  const report = { passed, verdict: agg.verdict, passedTests: agg.passed, totalTests: agg.total, maxTimeMs: agg.maxTimeMs, checkedAt: new Date().toISOString(), jobId };
  // only store if this job is the latest run (avoid overwriting a newer result)
  const p = await prisma.problem.findUnique({ where: { id: problemId }, select: { validationReport: true } });
  const prevJob = (p?.validationReport as { jobId?: string } | null)?.jobId;
  if (!prevJob || prevJob === jobId || (await prisma.judgeJob.count({ where: { id: prevJob, createdAt: { gt: job.createdAt } } })) === 0) {
    await prisma.problem.update({
      where: { id: problemId },
      data: { validationReport: report, validatedAt: passed ? new Date() : null },
    });
  }
  return { state: "done", passed, verdict: agg.verdict, compileOutput: status.compile?.output ?? "", tests: rows, sandbox: status.sandbox ?? null };
}

/** Publishing = teacher approval. Requires valid test data; a failed reference run blocks it. */
export async function publishProblem(ctx: TeacherCtx, problem: FullProblem) {
  const v = validateProblemData({
    statement: problem.statement,
    tests: problem.testCases,
    referenceSolution: problem.private?.referenceSolution,
  });
  if (!v.ok) throw E.unprocessable("PROBLEM_NOT_READY", "Problem is not ready for publishing", v.issues.filter((i) => i.level === "error"));
  const report = problem.validationReport as { passed?: boolean } | null;
  if (report && report.passed === false) {
    throw E.unprocessable("PROBLEM_NOT_READY", "Reference solution does not pass the tests", [{ code: "REFERENCE_FAILED" }]);
  }
  const p = await prisma.problem.update({ where: { id: problem.id }, data: { status: "PUBLISHED" }, include: teacherProblemInclude });
  await logActivity({ schoolId: ctx.schoolId, userId: ctx.user.id, type: "problem.published", entityType: "problem", entityId: p.id, metadata: { title: p.title } });
  return { problem: p, warnings: v.issues.filter((i) => i.level === "warning") };
}
