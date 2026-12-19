import { prisma } from "@dalaoqu/database";
import { route } from "@/lib/server/api";
import { rateLimit } from "@/lib/server/rate-limit";
import { effectiveSchoolStatus } from "@/lib/server/session";
import { getSettings } from "@/lib/server/settings";
import { findRoomId, syncRoom, timerView, tryGetParticipant } from "@/lib/server/domain/rooms";

/**
 * GET /api/v1/rooms/:roomId/status — public preview by room id or code (DALA-######).
 * Knowing the code is the invitation; only non-sensitive information is returned.
 */
export const GET = route<{ roomId: string }>(async ({ params, ip }) => {
  await rateLimit(`room-status:${ip ?? "unknown"}`, 600, 300);
  const roomId = await findRoomId(params.roomId);
  await syncRoom(roomId);
  const room = await prisma.room.findUniqueOrThrow({
    where: { id: roomId },
    include: {
      timer: true,
      assessment: {
        select: {
          title: true,
          language: true,
          durationMinutes: true,
          mode: true,
          useVariants: true,
          requireRegistered: true,
          availableUntil: true,
          teacher: { select: { fullName: true } },
          school: { select: { name: true, status: true, expiresAt: true, requireRegisteredStudents: true } },
          problems: { select: { position: true } },
        },
      },
      _count: { select: { participants: true } },
    },
  });
  const a = room.assessment;
  const me = await tryGetParticipant();
  const settings = await getSettings();
  const closed =
    room.status === "ENDED" ||
    effectiveSchoolStatus(a.school) !== "ACTIVE" ||
    (a.availableUntil !== null && a.availableUntil < new Date()) ||
    room._count.participants >= settings.maxRoomParticipants;
  return {
    id: room.id,
    code: room.code,
    status: room.status,
    timer: timerView(room.timer),
    scheduledStartAt: room.scheduledStartAt,
    title: a.title,
    teacher: a.teacher.fullName,
    school: a.school.name,
    language: a.language,
    durationMinutes: a.durationMinutes,
    mode: a.mode,
    problemCount: a.useVariants ? new Set(a.problems.map((p) => p.position)).size : a.problems.length,
    participantCount: room._count.participants,
    requiresRegistration: a.requireRegistered || a.school.requireRegisteredStudents,
    acceptingParticipants: !closed,
    joined: me?.roomId === room.id,
  };
});
