import "server-only";
import { prisma } from "@dalaoqu/database";

/**
 * Permanently delete a school and everything that belongs to it, in one
 * transaction (all or nothing). The audit log is kept: entries referencing the
 * school's users lose the account link but keep the actor label.
 */
export async function deleteSchoolCascade(schoolId: string) {
  return prisma.$transaction(
    async (tx) => {
      const [users, assessments, problems, students] = await Promise.all([
        tx.user.findMany({ where: { schoolId }, select: { id: true } }),
        tx.assessment.findMany({ where: { schoolId }, select: { id: true } }),
        tx.problem.findMany({ where: { schoolId }, select: { id: true } }),
        tx.student.findMany({ where: { schoolId }, select: { id: true } }),
      ]);
      const userIds = users.map((u) => u.id);
      const assessmentIds = assessments.map((a) => a.id);
      const problemIds = problems.map((p) => p.id);
      const rooms = await tx.room.findMany({ where: { assessmentId: { in: assessmentIds } }, select: { id: true } });
      const roomIds = rooms.map((r) => r.id);
      const participants = await tx.roomParticipant.findMany({ where: { roomId: { in: roomIds } }, select: { id: true } });
      const participantIds = participants.map((p) => p.id);

      const counts: Record<string, number> = {};
      const del = async (name: string, p: Promise<{ count: number }>) => (counts[name] = (await p).count);

      await del("results", tx.assessmentResult.deleteMany({ where: { assessmentId: { in: assessmentIds } } }));
      await del("submissions", tx.submission.deleteMany({ where: { assessmentId: { in: assessmentIds } } }));
      await del("judgeJobs", tx.judgeJob.deleteMany({ where: { OR: [{ ownerUserId: { in: userIds } }, { problemId: { in: problemIds } }, { ownerParticipantId: { in: participantIds } }] } }));
      await del("rooms", tx.room.deleteMany({ where: { id: { in: roomIds } } }));
      await del("assessments", tx.assessment.deleteMany({ where: { id: { in: assessmentIds } } }));
      await del("problems", tx.problem.deleteMany({ where: { id: { in: problemIds } } }));
      await del("classes", tx.class.deleteMany({ where: { schoolId } }));
      await del("students", tx.student.deleteMany({ where: { id: { in: students.map((s) => s.id) } } }));
      await tx.accessKeyRedemption.deleteMany({ where: { OR: [{ accessKey: { schoolId } }, { userId: { in: userIds } }] } });
      await del("accessKeys", tx.accessKey.deleteMany({ where: { schoolId } }));
      await del("licenses", tx.license.deleteMany({ where: { schoolId } }));
      await tx.activityLog.deleteMany({ where: { OR: [{ schoolId }, { userId: { in: userIds } }] } });
      await del("users", tx.user.deleteMany({ where: { id: { in: userIds } } }));
      await tx.school.delete({ where: { id: schoolId } });
      return counts;
    },
    { timeout: 60_000, maxWait: 10_000 },
  );
}
