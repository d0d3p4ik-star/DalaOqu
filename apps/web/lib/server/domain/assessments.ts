import "server-only";
import { z } from "zod";
import { prisma, Prisma } from "@dalaoqu/database";
import { scoringConfigSchema } from "@dalaoqu/shared";
import { E } from "../api";
import type { TeacherCtx } from "../rbac";
import { dateish } from "../admin";
import { patchSchema } from "../patch";

export const securitySchema = z.object({
  /** Ask the student to enter fullscreen (browser fullscreen, not an OS lockdown). */
  fullscreen: z.boolean().default(true),
  /** Record tab-visibility / focus / fullscreen-exit observations. */
  trackFocus: z.boolean().default(true),
  /** After this many observations the participant is flagged for teacher review (never auto-penalised). */
  flagThreshold: z.number().int().min(1).max(100).default(3),
});
export type SecurityConfig = z.infer<typeof securitySchema>;

export function parseSecurity(raw: unknown): SecurityConfig {
  const r = securitySchema.safeParse(raw ?? {});
  return r.success ? r.data : securitySchema.parse({});
}

const problemRef = z.object({
  problemId: z.string().min(1).max(40),
  /** Slot number (1-based). Variants of one task share a slot; each student receives one of them. */
  position: z.number().int().min(1).max(50),
  points: z.number().int().min(1).max(100).default(3),
});

const baseAssessmentSchema = z.object({
  title: z.string().trim().min(2).max(160),
  description: z.string().max(5000).default(""),
  subject: z.string().trim().max(80).default("Informatics"),
  language: z.enum(["CPP", "PYTHON"]),
  topics: z.array(z.string().trim().min(1).max(60)).max(20).default([]),
  difficulty: z.enum(["EASY", "MEDIUM", "HARD"]).default("EASY"),
  educationLevel: z.string().trim().max(60).nullable().optional(),
  durationMinutes: z.number().int().min(0).max(600).default(40),
  /** null = unlimited */
  attemptsPerProblem: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(5), z.literal(10), z.null()]).default(3),
  randomizeOrder: z.boolean().default(false),
  useVariants: z.boolean().default(false),
  leaderboard: z.enum(["HIDDEN", "DURING", "AFTER"]).default("HIDDEN"),
  revealSolutions: z.boolean().default(false),
  autoSubmitOnExpiry: z.boolean().default(true),
  security: securitySchema.default({ fullscreen: true, trackFocus: true, flagThreshold: 3 }),
  scoring: scoringConfigSchema.default({ mode: "ATTEMPT_DECAY", decayStep: 1, minPoints: 1 }),
  classId: z.string().max(40).nullable().optional(),
  availableFrom: dateish.nullable().optional(),
  availableUntil: dateish.nullable().optional(),
  mode: z.enum(["EXAM", "PRACTICE"]).default("EXAM"),
  isTemplate: z.boolean().default(false),
  requireRegistered: z.boolean().default(false),
  problems: z.array(problemRef).max(60).default([]),
});

export const assessmentInputSchema = baseAssessmentSchema.superRefine((a, ctx) => {
  if (a.mode === "EXAM" && a.durationMinutes < 1) ctx.addIssue({ code: "custom", path: ["durationMinutes"], message: "DURATION_REQUIRED" });
  if (a.availableFrom && a.availableUntil && a.availableFrom >= a.availableUntil)
    ctx.addIssue({ code: "custom", path: ["availableUntil"], message: "INVALID_RANGE" });
});
export const assessmentPatchSchema = patchSchema(baseAssessmentSchema);
export type AssessmentInput = z.infer<typeof assessmentInputSchema>;

export const assessmentInclude = {
  class: { select: { id: true, name: true } },
  problems: {
    orderBy: [{ position: "asc" }, { id: "asc" }],
    include: {
      problem: {
        select: {
          id: true,
          title: true,
          difficulty: true,
          language: true,
          topic: true,
          status: true,
          authorId: true,
          deletedAt: true,
          variantOf: { select: { label: true, baseProblemId: true } },
          _count: { select: { testCases: { where: { isSample: false } } } },
        },
      },
    },
  },
  rooms: {
    orderBy: { createdAt: "desc" },
    select: { id: true, code: true, status: true, createdAt: true, scheduledStartAt: true, _count: { select: { participants: true } } },
  },
} satisfies Prisma.AssessmentInclude;

type FullAssessment = Prisma.AssessmentGetPayload<{ include: typeof assessmentInclude }>;

export function serializeAssessment(a: FullAssessment, viewerId: string) {
  const slots = a.useVariants ? new Set(a.problems.map((p) => p.position)) : a.problems;
  return {
    id: a.id,
    title: a.title,
    description: a.description,
    subject: a.subject,
    language: a.language,
    topics: a.topics,
    difficulty: a.difficulty,
    educationLevel: a.educationLevel,
    durationMinutes: a.durationMinutes,
    maxScore: a.maxScore,
    attemptsPerProblem: a.attemptsPerProblem,
    randomizeOrder: a.randomizeOrder,
    useVariants: a.useVariants,
    leaderboard: a.leaderboard,
    revealSolutions: a.revealSolutions,
    autoSubmitOnExpiry: a.autoSubmitOnExpiry,
    security: parseSecurity(a.security),
    scoring: scoringConfigSchema.parse(a.scoring ?? {}),
    classId: a.classId,
    class: a.class,
    availableFrom: a.availableFrom,
    availableUntil: a.availableUntil,
    mode: a.mode,
    status: a.status,
    isTemplate: a.isTemplate,
    requireRegistered: a.requireRegistered,
    publishedAt: a.publishedAt,
    createdAt: a.createdAt,
    updatedAt: a.updatedAt,
    problemCount: a.useVariants ? (slots as Set<number>).size : a.problems.length,
    problems: a.problems.map((ap) => ({
      id: ap.id,
      problemId: ap.problemId,
      position: ap.position,
      points: ap.points,
      title: ap.problem.title,
      difficulty: ap.problem.difficulty,
      language: ap.problem.language,
      topic: ap.problem.topic,
      status: ap.problem.deletedAt ? "ARCHIVED" : ap.problem.status,
      isOwnProblem: ap.problem.authorId === viewerId,
      variantLabel: ap.problem.variantOf?.label ?? null,
      hiddenTests: ap.problem._count.testCases,
    })),
    rooms: a.rooms.map(({ _count, ...r }) => ({ ...r, participants: _count.participants })),
  };
}

export async function getOwnedAssessment(ctx: TeacherCtx, id: string) {
  const a = await prisma.assessment.findFirst({
    where: { id, teacherId: ctx.user.id, schoolId: ctx.schoolId, deletedAt: null },
    include: assessmentInclude,
  });
  if (!a) throw E.notFound("Assessment not found");
  return a;
}

/** Lightweight ownership check for sub-resources (submissions, results, exports). */
export async function assertOwnsAssessment(ctx: TeacherCtx, id: string) {
  const a = await prisma.assessment.findFirst({
    where: { id, teacherId: ctx.user.id, schoolId: ctx.schoolId },
    select: { id: true, title: true, mode: true, leaderboard: true, revealSolutions: true, attemptsPerProblem: true },
  });
  if (!a) throw E.notFound("Assessment not found");
  return a;
}

/** Validate referenced problems & class; returns the computed maximum score. */
export async function checkReferences(
  ctx: TeacherCtx,
  input: { language: "CPP" | "PYTHON"; problems: z.infer<typeof problemRef>[]; classId?: string | null; useVariants?: boolean },
) {
  const ids = input.problems.map((p) => p.problemId);
  if (new Set(ids).size !== ids.length) throw E.unprocessable("VALIDATION_ERROR", "Duplicate problem", [{ path: "problems", message: "DUPLICATE_PROBLEM" }]);
  if (ids.length) {
    const found = await prisma.problem.findMany({
      where: { id: { in: ids }, schoolId: ctx.schoolId, deletedAt: null, OR: [{ authorId: ctx.user.id }, { status: "PUBLISHED" }] },
      select: { id: true, language: true },
    });
    if (found.length !== ids.length) throw E.unprocessable("VALIDATION_ERROR", "Unknown problem", [{ path: "problems", message: "PROBLEM_NOT_FOUND" }]);
    const bad = found.filter((p) => p.language && p.language !== input.language);
    if (bad.length) throw E.unprocessable("VALIDATION_ERROR", "Problem language mismatch", bad.map((b) => ({ path: "problems", message: "LANGUAGE_MISMATCH", problemId: b.id })));
  }
  if (input.classId) {
    const c = await prisma.class.findFirst({ where: { id: input.classId, teacherId: ctx.user.id, schoolId: ctx.schoolId } });
    if (!c) throw E.unprocessable("VALIDATION_ERROR", "Unknown class", [{ path: "classId", message: "CLASS_NOT_FOUND" }]);
  }
  return computeMaxScore(input.problems, !!input.useVariants);
}

/** With variants, one problem per slot is assigned (max points of the slot counts); otherwise every problem counts. */
export function computeMaxScore(problems: { position: number; points: number }[], useVariants: boolean) {
  if (!useVariants) return problems.reduce((a, p) => a + p.points, 0);
  const bySlot = new Map<number, number>();
  for (const p of problems) bySlot.set(p.position, Math.max(bySlot.get(p.position) ?? 0, p.points));
  return [...bySlot.values()].reduce((a, b) => a + b, 0);
}

/** Problem list may not change once students have joined a room of this assessment. */
export async function assertProblemsEditable(assessmentId: string) {
  const joined = await prisma.roomParticipant.count({ where: { room: { assessmentId } } });
  if (joined > 0) throw E.conflict("ASSESSMENT_LOCKED", "Students have already joined this assessment");
}

export async function assertNoLiveRoom(assessmentId: string) {
  const live = await prisma.room.count({ where: { assessmentId, status: { in: ["RUNNING", "PAUSED"] } } });
  if (live > 0) throw E.conflict("ASSESSMENT_LOCKED", "An examination room is running");
}

/** Readiness check before publishing. */
export function publishIssues(a: FullAssessment) {
  const issues: { code: string; problemId?: string }[] = [];
  if (a.isTemplate) issues.push({ code: "IS_TEMPLATE" });
  if (a.problems.length === 0) issues.push({ code: "NO_PROBLEMS" });
  for (const ap of a.problems) {
    if (ap.problem.deletedAt || ap.problem.status !== "PUBLISHED") issues.push({ code: "PROBLEM_NOT_PUBLISHED", problemId: ap.problemId });
    if (ap.problem._count.testCases === 0) issues.push({ code: "PROBLEM_WITHOUT_TESTS", problemId: ap.problemId });
    if (ap.problem.language && ap.problem.language !== a.language) issues.push({ code: "LANGUAGE_MISMATCH", problemId: ap.problemId });
  }
  return issues;
}
