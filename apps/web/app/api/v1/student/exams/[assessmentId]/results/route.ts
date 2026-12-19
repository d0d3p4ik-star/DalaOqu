import { prisma } from "@dalaoqu/database";
import { E, route } from "@/lib/server/api";
import { requireStudentRecord } from "@/lib/server/domain/student-portal";
import { serializeStudentSubmission } from "@/lib/server/domain/submissions";

/**
 * GET /api/v1/student/exams/:assessmentId/results — the student's own results and
 * submission history for an exam. No hidden tests, expected outputs or reference code.
 */
export const GET = route<{ assessmentId: string }>(async ({ params }) => {
  const { student } = await requireStudentRecord();
  const participants = await prisma.roomParticipant.findMany({
    where: { studentId: student.id, room: { assessmentId: params.assessmentId } },
    include: {
      result: true,
      room: { select: { code: true, status: true, assessment: { select: { title: true, revealSolutions: true } } } },
      submissions: { orderBy: { createdAt: "desc" } },
    },
  });
  if (!participants.length) throw E.notFound("Exam not found");
  return participants.map((p) => ({
    participantId: p.id,
    roomCode: p.room.code,
    title: p.room.assessment.title,
    completed: p.room.status === "ENDED" || p.status === "FINISHED",
    result: p.room.status === "ENDED" || p.status === "FINISHED" ? p.result : null,
    submissions: p.submissions.map(serializeStudentSubmission),
  }));
});
