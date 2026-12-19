import "server-only";
import { prisma } from "@dalaoqu/database";
import { E } from "../api";
import { requireStudentUser } from "../rbac";

/** Registered student: their roster record (created by a teacher). */
export async function requireStudentRecord() {
  const user = await requireStudentUser();
  const student = await prisma.student.findUnique({ where: { userId: user.id } });
  if (!student) throw E.forbidden();
  return { user, student };
}

/** Exams the student took (participations linked to their account) + assigned open/practice ones. */
export async function studentExams(studentId: string) {
  const [participations, classes] = await Promise.all([
    prisma.roomParticipant.findMany({
      where: { studentId },
      orderBy: { joinedAt: "desc" },
      select: {
        id: true,
        joinedAt: true,
        finishedAt: true,
        status: true,
        result: { select: { totalPoints: true, maxPoints: true, solvedCount: true, problemCount: true, submissions: true, timeSpentSec: true, isPractice: true } },
        room: {
          select: {
            id: true,
            code: true,
            status: true,
            assessment: { select: { id: true, title: true, language: true, mode: true, teacher: { select: { fullName: true } } } },
          },
        },
      },
    }),
    prisma.classStudent.findMany({ where: { studentId }, select: { classId: true } }),
  ]);
  const assigned = await prisma.assessment.findMany({
    where: { classId: { in: classes.map((c) => c.classId) }, status: "PUBLISHED", deletedAt: null, isTemplate: false },
    select: {
      id: true,
      title: true,
      language: true,
      mode: true,
      durationMinutes: true,
      availableFrom: true,
      availableUntil: true,
      teacher: { select: { fullName: true } },
      rooms: { where: { status: { not: "ENDED" } }, select: { id: true, code: true, status: true }, take: 1 },
    },
    orderBy: { publishedAt: "desc" },
  });
  return {
    taken: participations.map((p) => ({
      participantId: p.id,
      joinedAt: p.joinedAt,
      finishedAt: p.finishedAt,
      status: p.status,
      roomId: p.room.id,
      roomCode: p.room.code,
      roomStatus: p.room.status,
      assessment: { ...p.room.assessment, teacher: p.room.assessment.teacher.fullName },
      result: p.result,
    })),
    assigned: assigned.map((a) => ({ ...a, teacher: a.teacher.fullName, openRoom: a.rooms[0] ?? null, rooms: undefined })),
  };
}
