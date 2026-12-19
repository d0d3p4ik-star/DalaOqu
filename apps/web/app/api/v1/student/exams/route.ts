import { route } from "@/lib/server/api";
import { requireStudentRecord, studentExams } from "@/lib/server/domain/student-portal";

/** GET /api/v1/student/exams — exams the student took and exams assigned to their classes. */
export const GET = route(async () => {
  const { student } = await requireStudentRecord();
  return studentExams(student.id);
});
