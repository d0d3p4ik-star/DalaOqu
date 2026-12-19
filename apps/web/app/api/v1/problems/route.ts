import { z } from "zod";
import { prisma, Prisma } from "@dalaoqu/database";
import { created, readBody, readQuery, route } from "@/lib/server/api";
import { requireTeacher } from "@/lib/server/rbac";
import { rateLimit } from "@/lib/server/rate-limit";
import { PROBLEM_BODY_LIMIT, problemInputSchema, serializeOwnerProblem } from "@/lib/server/domain/problems";
import { createProblem } from "@/lib/server/domain/problem-service";

const listQuery = z.object({
  q: z.string().trim().max(100).optional(),
  scope: z.enum(["mine", "school", "all"]).default("all"),
  language: z.enum(["CPP", "PYTHON", "ANY"]).optional(),
  difficulty: z.enum(["EASY", "MEDIUM", "HARD"]).optional(),
  status: z.enum(["DRAFT", "PUBLISHED", "ARCHIVED"]).optional(),
  topic: z.string().trim().max(80).optional(),
  tag: z.string().trim().max(40).optional(),
  take: z.coerce.number().int().min(1).max(200).default(100),
});

/** GET /api/v1/problems — teacher problem library (own problems + colleagues' published ones). */
export const GET = route(async ({ req }) => {
  const ctx = await requireTeacher();
  const q = readQuery(req, listQuery);
  const ownership: Prisma.ProblemWhereInput =
    q.scope === "mine"
      ? { authorId: ctx.user.id }
      : q.scope === "school"
        ? { authorId: { not: ctx.user.id }, status: "PUBLISHED" }
        : { OR: [{ authorId: ctx.user.id }, { status: "PUBLISHED" }] };
  const where: Prisma.ProblemWhereInput = {
    schoolId: ctx.schoolId,
    deletedAt: null,
    variantOf: null,
    AND: [
      ownership,
      q.q ? { OR: [{ title: { contains: q.q, mode: "insensitive" } }, { topic: { contains: q.q, mode: "insensitive" } }, { tags: { has: q.q } }] } : {},
      q.language === "ANY" ? { language: null } : q.language ? { OR: [{ language: q.language }, { language: null }] } : {},
      q.difficulty ? { difficulty: q.difficulty } : {},
      q.status ? { status: q.status } : {},
      q.topic ? { topic: { equals: q.topic, mode: "insensitive" } } : {},
      q.tag ? { tags: { has: q.tag } } : {},
    ],
  };
  const [rows, topics] = await Promise.all([
    prisma.problem.findMany({
      where,
      orderBy: { updatedAt: "desc" },
      take: q.take,
      select: {
        id: true,
        title: true,
        difficulty: true,
        language: true,
        topic: true,
        tags: true,
        points: true,
        status: true,
        source: true,
        validatedAt: true,
        createdAt: true,
        updatedAt: true,
        authorId: true,
        author: { select: { fullName: true } },
        _count: { select: { testCases: true, assessmentProblems: true, variants: true } },
      },
    }),
    prisma.problem.findMany({
      where: { schoolId: ctx.schoolId, deletedAt: null, topic: { not: "" }, OR: [{ authorId: ctx.user.id }, { status: "PUBLISHED" }] },
      distinct: ["topic"],
      select: { topic: true },
      take: 100,
    }),
  ]);
  return {
    items: rows.map(({ _count, authorId, author, ...p }) => ({
      ...p,
      author: author.fullName,
      isOwner: authorId === ctx.user.id,
      testCount: _count.testCases,
      usedInAssessments: _count.assessmentProblems,
      variantCount: _count.variants,
    })),
    topics: topics.map((t) => t.topic).sort(),
  };
});

/** POST /api/v1/problems — create a draft problem (manual or AI-assisted after teacher review). */
export const POST = route(async ({ req }) => {
  const ctx = await requireTeacher({ write: true });
  await rateLimit(`problem-create:${ctx.user.id}`, 120, 3600);
  const input = await readBody(req, problemInputSchema, PROBLEM_BODY_LIMIT);
  const p = await createProblem(ctx, input);
  return created(serializeOwnerProblem(p));
});
