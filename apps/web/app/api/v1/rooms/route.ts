import { z } from "zod";
import { prisma } from "@dalaoqu/database";
import { created, E, readBody, readQuery, route } from "@/lib/server/api";
import { logActivity } from "@/lib/server/audit";
import { dateish } from "@/lib/server/admin";
import { requireTeacher } from "@/lib/server/rbac";
import { generateRoomCode, syncRoom, timerView } from "@/lib/server/domain/rooms";

/** GET /api/v1/rooms — the teacher's examination rooms. */
export const GET = route(async ({ req }) => {
  const ctx = await requireTeacher();
  const q = readQuery(req, z.object({ status: z.enum(["active", "ended", "all"]).default("all"), assessmentId: z.string().max(40).optional() }));
  const where = {
    assessment: { teacherId: ctx.user.id, schoolId: ctx.schoolId },
    ...(q.assessmentId ? { assessmentId: q.assessmentId } : {}),
    ...(q.status === "active" ? { status: { not: "ENDED" as const } } : q.status === "ended" ? { status: "ENDED" as const } : {}),
  };
  const live = await prisma.room.findMany({
    where: { assessment: where.assessment, status: { in: ["WAITING", "RUNNING", "PAUSED"] } },
    select: { id: true },
  });
  await Promise.all(live.map((r) => syncRoom(r.id)));
  const rooms = await prisma.room.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: 200,
    include: {
      timer: true,
      assessment: { select: { id: true, title: true, language: true, mode: true } },
      _count: { select: { participants: true, submissions: true } },
    },
  });
  return rooms.map((r) => ({
    id: r.id,
    code: r.code,
    status: r.status,
    scheduledStartAt: r.scheduledStartAt,
    createdAt: r.createdAt,
    assessment: r.assessment,
    timer: timerView(r.timer),
    participants: r._count.participants,
    submissions: r._count.submissions,
  }));
});

const body = z.object({
  assessmentId: z.string().min(1).max(40),
  /** Optional scheduled start; the room then starts automatically. */
  scheduledStartAt: dateish.nullable().optional(),
});

/** POST /api/v1/rooms — open an examination room with a unique server-generated code. */
export const POST = route(async ({ req }) => {
  const ctx = await requireTeacher({ write: true });
  const b = await readBody(req, body);
  const a = await prisma.assessment.findFirst({
    where: { id: b.assessmentId, teacherId: ctx.user.id, schoolId: ctx.schoolId, deletedAt: null },
    select: { id: true, title: true, status: true, isTemplate: true, durationMinutes: true, mode: true, availableUntil: true },
  });
  if (!a) throw E.notFound("Assessment not found");
  if (a.status !== "PUBLISHED" || a.isTemplate) throw E.unprocessable("ASSESSMENT_NOT_READY", "Assessment must be published", [{ code: "NOT_PUBLISHED" }]);
  if (a.availableUntil && a.availableUntil < new Date()) throw E.unprocessable("ASSESSMENT_NOT_READY", "Availability window has ended", [{ code: "WINDOW_ENDED" }]);
  if (b.scheduledStartAt && b.scheduledStartAt < new Date(Date.now() - 60_000)) {
    throw E.unprocessable("VALIDATION_ERROR", "Scheduled start is in the past", [{ path: "scheduledStartAt", message: "IN_PAST" }]);
  }
  const open = await prisma.room.findFirst({ where: { assessmentId: a.id, status: { not: "ENDED" } }, select: { code: true } });
  if (open) throw E.conflict("CONFLICT", `Room ${open.code} is still open for this assessment`);
  const code = await generateRoomCode();
  const room = await prisma.$transaction(async (tx) => {
    const r = await tx.room.create({
      data: {
        assessmentId: a.id,
        code,
        createdById: ctx.user.id,
        scheduledStartAt: b.scheduledStartAt ?? null,
        timer: { create: { durationSec: a.durationMinutes * 60 } },
      },
      include: { timer: true },
    });
    await logActivity({ schoolId: ctx.schoolId, userId: ctx.user.id, type: "room.created", entityType: "room", entityId: r.id, metadata: { code, assessmentId: a.id } }, tx);
    await logActivity({ schoolId: ctx.schoolId, userId: ctx.user.id, type: "assessment.room_opened", entityType: "assessment", entityId: a.id, metadata: { code } }, tx);
    return r;
  });
  return created({ id: room.id, code: room.code, status: room.status, timer: timerView(room.timer) });
});
