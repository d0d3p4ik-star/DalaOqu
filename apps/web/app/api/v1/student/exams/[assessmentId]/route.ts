import { E, route } from "@/lib/server/api";
import { requireStudentRecord, studentExams } from "@/lib/server/domain/student-portal";

/** GET /api/v1/student/exams/:assessmentId — one exam from the student's own list. */
export const GET = route<{ assessmentId: string }>(async ({ params }) => {
  const { student } = await requireStudentRecord();
  const exams = await studentExams(student.id);
  const taken = exams.taken.filter((t) => t.assessment.id === params.assessmentId);
  const assigned = exams.assigned.find((a) => a.id === params.assessmentId) ?? null;
  if (!taken.length && !assigned) throw E.notFound("Exam not found");
  return { assessment: taken[0]?.assessment ?? assigned, assigned, attempts: taken };
});
