import { route } from "@/lib/server/api";
import { requireStudentRecord, studentExams } from "@/lib/server/domain/student-portal";

/** GET /api/v1/student/dashboard — the registered student's own data only. */
export const GET = route(async () => {
  const { user, student } = await requireStudentRecord();
  const exams = await studentExams(student.id);
  const official = exams.taken.filter((t) => t.result && !t.result.isPractice);
  const practice = exams.taken.filter((t) => t.result?.isPractice);
  const pct = official.map((t) => (t.result!.maxPoints > 0 ? t.result!.totalPoints / t.result!.maxPoints : 0));
  return {
    student: { fullName: student.fullName, studentCode: student.studentCode, school: user.school?.name ?? null },
    stats: {
      examsTaken: official.length,
      practiceSessions: practice.length,
      averagePercent: pct.length ? pct.reduce((a, b) => a + b, 0) / pct.length : null,
      solvedProblems: official.reduce((n, t) => n + t.result!.solvedCount, 0),
    },
    upcoming: exams.assigned.filter((a) => !exams.taken.some((t) => t.assessment.id === a.id)).slice(0, 10),
    recent: exams.taken.slice(0, 10),
  };
});
