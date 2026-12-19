import { z } from "zod";
import { prisma, Prisma } from "@dalaoqu/database";
import { created, readBody, route } from "@/lib/server/api";
import { logActivity } from "@/lib/server/audit";
import { requireTeacher } from "@/lib/server/rbac";
import { assessmentInclude, getOwnedAssessment, serializeAssessment } from "@/lib/server/domain/assessments";

const body = z.object({
  /** Save as a reusable template, or create a new draft from a template / existing assessment. */
  asTemplate: z.boolean().default(false),
  title: z.string().trim().min(2).max(160).optional(),
});

/** POST /api/v1/assessments/:assessmentId/duplicate */
export const POST = route<{ assessmentId: string }>(async ({ req, params }) => {
  const ctx = await requireTeacher({ write: true });
  const opts = await readBody(req, body);
  const a = await getOwnedAssessment(ctx, params.assessmentId);
  const copy = await prisma.$transaction(async (tx) => {
    const c = await tx.assessment.create({
      data: {
        schoolId: ctx.schoolId,
        teacherId: ctx.user.id,
        title: opts.title ?? (opts.asTemplate ? a.title : `${a.title} (copy)`.slice(0, 160)),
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
        security: a.security as Prisma.InputJsonValue,
        scoring: a.scoring as Prisma.InputJsonValue,
        classId: opts.asTemplate ? null : a.classId,
        mode: a.mode,
        requireRegistered: a.requireRegistered,
        isTemplate: opts.asTemplate,
        status: "DRAFT",
        problems: { create: a.problems.map((p) => ({ problemId: p.problemId, position: p.position, points: p.points })) },
      },
      include: assessmentInclude,
    });
    await logActivity(
      { schoolId: ctx.schoolId, userId: ctx.user.id, type: opts.asTemplate ? "template.created" : "assessment.duplicated", entityType: "assessment", entityId: c.id, metadata: { from: a.id } },
      tx,
    );
    await logActivity({ schoolId: ctx.schoolId, userId: ctx.user.id, type: "assessment.copied", entityType: "assessment", entityId: a.id, metadata: { to: c.id } }, tx);
    return c;
  });
  return created(serializeAssessment(copy, ctx.user.id));
});
