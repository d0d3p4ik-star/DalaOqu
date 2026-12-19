import { z } from "zod";
import { prisma, Prisma } from "@dalaoqu/database";
import { created, readBody, readQuery, route } from "@/lib/server/api";
import { logActivity } from "@/lib/server/audit";
import { requireTeacher } from "@/lib/server/rbac";
import { assessmentInclude, assessmentInputSchema, checkReferences, serializeAssessment } from "@/lib/server/domain/assessments";

const listQuery = z.object({
  q: z.string().trim().max(100).optional(),
  status: z.enum(["DRAFT", "PUBLISHED", "ARCHIVED"]).optional(),
  mode: z.enum(["EXAM", "PRACTICE"]).optional(),
  templates: z.enum(["true", "false", "all"]).default("false"),
  classId: z.string().max(40).optional(),
});

/** GET /api/v1/assessments — the teacher's assessments (and templates). */
export const GET = route(async ({ req }) => {
  const ctx = await requireTeacher();
  const q = readQuery(req, listQuery);
  const where: Prisma.AssessmentWhereInput = {
    teacherId: ctx.user.id,
    schoolId: ctx.schoolId,
    deletedAt: null,
    ...(q.status ? { status: q.status } : {}),
    ...(q.mode ? { mode: q.mode } : {}),
    ...(q.templates === "all" ? {} : { isTemplate: q.templates === "true" }),
    ...(q.classId ? { classId: q.classId } : {}),
    ...(q.q ? { title: { contains: q.q, mode: "insensitive" } } : {}),
  };
  const rows = await prisma.assessment.findMany({
    where,
    orderBy: { updatedAt: "desc" },
    take: 300,
    select: {
      id: true,
      title: true,
      language: true,
      difficulty: true,
      durationMinutes: true,
      maxScore: true,
      status: true,
      mode: true,
      isTemplate: true,
      useVariants: true,
      availableFrom: true,
      availableUntil: true,
      createdAt: true,
      updatedAt: true,
      class: { select: { id: true, name: true } },
      problems: { select: { position: true } },
      rooms: { select: { id: true, code: true, status: true }, orderBy: { createdAt: "desc" } },
      _count: { select: { results: true, submissions: true } },
    },
  });
  return rows.map(({ problems, _count, ...a }) => ({
    ...a,
    problemCount: a.useVariants ? new Set(problems.map((p) => p.position)).size : problems.length,
    activeRoom: a.rooms.find((r) => r.status !== "ENDED") ?? null,
    roomCount: a.rooms.length,
    resultCount: _count.results,
    submissionCount: _count.submissions,
  }));
});

/** POST /api/v1/assessments — create a draft (or template). */
export const POST = route(async ({ req }) => {
  const ctx = await requireTeacher({ write: true });
  const input = await readBody(req, assessmentInputSchema, 512 * 1024);
  const maxScore = await checkReferences(ctx, input);
  const { problems, ...data } = input;
  const a = await prisma.$transaction(async (tx) => {
    const a = await tx.assessment.create({
      data: {
        ...data,
        educationLevel: data.educationLevel ?? null,
        classId: data.classId ?? null,
        availableFrom: data.availableFrom ?? null,
        availableUntil: data.availableUntil ?? null,
        maxScore,
        schoolId: ctx.schoolId,
        teacherId: ctx.user.id,
        status: "DRAFT",
        problems: { create: problems },
      },
      include: assessmentInclude,
    });
    await logActivity(
      { schoolId: ctx.schoolId, userId: ctx.user.id, type: a.isTemplate ? "template.created" : "assessment.created", entityType: "assessment", entityId: a.id, metadata: { title: a.title } },
      tx,
    );
    return a;
  });
  return created(serializeAssessment(a, ctx.user.id));
});
