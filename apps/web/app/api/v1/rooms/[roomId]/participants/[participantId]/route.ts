import { prisma } from "@dalaoqu/database";
import { E, route } from "@/lib/server/api";
import { requireTeacher } from "@/lib/server/rbac";
import { getOwnedRoom, participantsOverview, problemLabels } from "@/lib/server/domain/monitor";
import { timerView } from "@/lib/server/domain/rooms";

/** GET /api/v1/rooms/:roomId/participants/:participantId — individual student details during/after the exam. */
export const GET = route<{ roomId: string; participantId: string }>(async ({ params }) => {
  const ctx = await requireTeacher();
  const room = await getOwnedRoom(ctx, params.roomId);
  const overview = (await participantsOverview(room.id)).find((p) => p.id === params.participantId);
  if (!overview) throw E.notFound("Participant not found");
  const [violations, submissions] = await Promise.all([
    prisma.violationLog.findMany({
      where: { participantId: overview.id },
      orderBy: { createdAt: "asc" },
      select: { id: true, type: true, level: true, durationMs: true, createdAt: true, metadata: true },
    }),
    prisma.submission.findMany({
      where: { participantId: overview.id },
      orderBy: { createdAt: "desc" },
      select: { id: true, createdAt: true, verdict: true, points: true, attemptNumber: true, assessmentProblemId: true, timeMs: true, memoryKb: true, isAuto: true, attemptRefunded: true },
    }),
  ]);
  const labels = problemLabels(room.assessment.problems);
  return {
    ...overview,
    assessmentId: room.assessment.id,
    timer: timerView(room.timer),
    problems: overview.problems.map((p) => ({
      ...p,
      label: labels.get(p.assessmentProblemId) ?? "?",
      title: room.assessment.problems.find((ap) => ap.id === p.assessmentProblemId)?.problem.title ?? "",
    })),
    violations,
    submissionList: submissions.map((s) => ({ ...s, problemLabel: labels.get(s.assessmentProblemId) ?? "?" })),
  };
});
