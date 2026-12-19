import { z } from "zod";
import { prisma } from "@dalaoqu/database";
import { ApiError, E, readBody, route } from "@/lib/server/api";
import { logActivity } from "@/lib/server/audit";
import { sha256 } from "@/lib/server/crypto";
import { rateLimit } from "@/lib/server/rate-limit";
import { effectiveSchoolStatus, getSessionUser } from "@/lib/server/session";
import { getSettings } from "@/lib/server/settings";
import { createParticipant, findRoomId, rotateParticipantToken, syncRoom, tryGetParticipant } from "@/lib/server/domain/rooms";

const body = z.object({
  displayName: z
    .string()
    .trim()
    .min(2, "NAME_TOO_SHORT")
    .max(60, "NAME_TOO_LONG")
    .regex(/^[\p{L}\p{N} .'\-_]+$/u, "NAME_INVALID"),
  /** Code shown once at first join; lets a student reconnect from another browser or device. */
  rejoinCode: z.string().trim().toUpperCase().max(12).optional(),
});

/**
 * POST /api/v1/rooms/:roomId/join — join by room id or code. The server issues a
 * random participant token in an HTTP-only cookie; the display name is never
 * used for authorisation.
 */
export const POST = route<{ roomId: string }>(async ({ req, params, ip }) => {
  await rateLimit(`join:${ip ?? "unknown"}`, 40, 300);
  const roomId = await findRoomId(params.roomId);
  await syncRoom(roomId);
  const room = await prisma.room.findUniqueOrThrow({
    where: { id: roomId },
    include: {
      assessment: {
        select: {
          id: true,
          schoolId: true,
          classId: true,
          useVariants: true,
          randomizeOrder: true,
          requireRegistered: true,
          availableUntil: true,
          school: { select: { status: true, expiresAt: true, requireRegisteredStudents: true } },
        },
      },
      _count: { select: { participants: true } },
    },
  });
  const a = room.assessment;
  const input = await readBody(req, body);

  // 1. reconnect with the existing participant cookie
  const current = await tryGetParticipant();
  if (current?.roomId === room.id) {
    if (current.status === "LEFT" && room.status !== "ENDED") {
      await prisma.roomParticipant.update({ where: { id: current.id }, data: { status: "ACTIVE" } });
    }
    return { participantId: current.id, roomId: room.id, number: current.number, displayName: current.displayName, reconnected: true, rejoinCode: null };
  }

  // 2. registered student accounts
  const user = await getSessionUser();
  const registered = user?.role === "STUDENT" && user.schoolId === a.schoolId && user.status === "ACTIVE" && !user.mustChangePassword;
  const student = registered ? await prisma.student.findUnique({ where: { userId: user!.id } }) : null;
  if (student) {
    const existing = await prisma.roomParticipant.findFirst({ where: { roomId: room.id, studentId: student.id } });
    if (existing) {
      await rotateParticipantToken(existing.id);
      if (existing.status === "LEFT" && room.status !== "ENDED") await prisma.roomParticipant.update({ where: { id: existing.id }, data: { status: "ACTIVE" } });
      return { participantId: existing.id, roomId: room.id, number: existing.number, displayName: existing.displayName, reconnected: true, rejoinCode: null };
    }
  }

  // 3. reconnect with the rejoin code
  if (input.rejoinCode) {
    await rateLimit(`rejoin:${room.id}:${ip ?? "unknown"}`, 10, 600);
    // match on the code hash, then compare names in JS (case-insensitive for any alphabet,
    // independent of the database collation)
    const norm = (s: string) => s.normalize("NFC").trim().toLocaleLowerCase("ru");
    const candidates = await prisma.roomParticipant.findMany({
      where: { roomId: room.id, rejoinCodeHash: sha256(`${room.id}:${input.rejoinCode}`) },
    });
    const existing = candidates.find((c) => norm(c.displayName) === norm(input.displayName));
    if (!existing) throw E.forbidden("FORBIDDEN", "Invalid rejoin code");
    await rotateParticipantToken(existing.id);
    if (existing.status === "LEFT" && room.status !== "ENDED") await prisma.roomParticipant.update({ where: { id: existing.id }, data: { status: "ACTIVE" } });
    await logActivity({ type: "room.participant_rejoined", entityType: "room", entityId: room.id, metadata: { number: existing.number } });
    return { participantId: existing.id, roomId: room.id, number: existing.number, displayName: existing.displayName, reconnected: true, rejoinCode: null };
  }

  // 4. new participant
  if (room.status === "ENDED") throw new ApiError(409, "ROOM_CLOSED", "The examination has ended");
  if (effectiveSchoolStatus(a.school) !== "ACTIVE") throw new ApiError(403, "SCHOOL_SUSPENDED", "School is not active");
  if (a.availableUntil && a.availableUntil < new Date()) throw new ApiError(409, "ROOM_CLOSED", "The availability window has ended");
  const settings = await getSettings();
  if (room._count.participants >= settings.maxRoomParticipants) throw new ApiError(409, "ROOM_CLOSED", "Room is full");
  const mustRegister = a.requireRegistered || a.school.requireRegisteredStudents;
  if (mustRegister && !student) throw new ApiError(403, "REGISTRATION_REQUIRED", "Sign in with a student account to join");
  if (student && a.classId) {
    const inClass = await prisma.classStudent.findUnique({ where: { classId_studentId: { classId: a.classId, studentId: student.id } } });
    if (!inClass && mustRegister) throw new ApiError(403, "NOT_IN_CLASS", "You are not in the class assigned to this examination");
  }
  const displayName = student ? student.fullName.slice(0, 60) : input.displayName;
  const { participant, rejoinCode } = await createParticipant(room, { displayName, studentId: student?.id ?? null }, a);
  await logActivity({ schoolId: a.schoolId, type: "room.participant_joined", entityType: "room", entityId: room.id, metadata: { number: participant.number } });
  return { participantId: participant.id, roomId: room.id, number: participant.number, displayName, reconnected: false, rejoinCode };
});
