import "server-only";
import { randomInt } from "node:crypto";
import { cookies } from "next/headers";
import { prisma, Prisma, type RoomTimerState } from "@dalaoqu/database";
import { computeTimer, endTimer, pauseTimer, resumeTimer, startTimer, type TimerFields } from "@dalaoqu/shared";
import { ApiError, E } from "../api";
import { logActivity } from "../audit";
import { randomCode, randomDigits, randomToken, sha256 } from "../crypto";
import { env } from "../env";
import { PARTICIPANT_COOKIE } from "../session";
import { recomputeParticipantResult } from "./grading";
import { createSubmission } from "./submissions";

export const ROOM_CODE_RE = /^DALA-\d{6}$/;
/** A participant counts as connected when it polled within this window. */
export const ONLINE_WINDOW_MS = 15_000;

export async function generateRoomCode(): Promise<string> {
  for (let i = 0; i < 12; i++) {
    const code = `DALA-${randomDigits(6)}`;
    if (!(await prisma.room.findUnique({ where: { code }, select: { id: true } }))) return code;
  }
  throw E.conflict("CONFLICT", "Could not allocate a room code");
}

/** Resolve a room by id or by its public code (DALA-######). */
export async function findRoomId(idOrCode: string): Promise<string> {
  const norm = idOrCode.trim().toUpperCase();
  const room = ROOM_CODE_RE.test(norm)
    ? await prisma.room.findUnique({ where: { code: norm }, select: { id: true } })
    : await prisma.room.findUnique({ where: { id: idOrCode }, select: { id: true } });
  if (!room) throw new ApiError(404, "ROOM_NOT_FOUND", "Room not found");
  return room.id;
}

function fields(t: RoomTimerState): TimerFields {
  return {
    status: t.status,
    durationSec: t.durationSec,
    startedAt: t.startedAt,
    endsAt: t.endsAt,
    pausedAt: t.pausedAt,
    remainingAtPauseSec: t.remainingAtPauseSec,
    endedAt: t.endedAt,
  };
}

export function timerView(t: RoomTimerState | null) {
  if (!t) return null;
  return computeTimer(fields(t), new Date());
}

export type TimerAction = "start" | "pause" | "resume" | "end";

/**
 * Apply a timer transition with optimistic concurrency (version column).
 * The new state is computed exclusively from server timestamps.
 */
export async function transitionTimer(roomId: string, action: TimerAction, actorId: string | null, at?: Date): Promise<void> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const t = await prisma.roomTimerState.findUnique({ where: { roomId } });
    if (!t) throw E.notFound("Room not found");
    const now = at ?? new Date();
    let next: TimerFields;
    try {
      const cur = fields(t);
      next =
        action === "start"
          ? startTimer(cur, now)
          : action === "pause"
            ? pauseTimer(cur, now)
            : action === "resume"
              ? resumeTimer(cur, now)
              : endTimer(cur, now);
    } catch {
      throw E.conflict("INVALID_TRANSITION", `Cannot ${action} a room in status ${t.status}`);
    }
    const pausedFor =
      action === "resume" && t.pausedAt ? Math.round((now.getTime() - t.pausedAt.getTime()) / 1000) : 0;
    const done = await prisma.$transaction(async (tx) => {
      const res = await tx.roomTimerState.updateMany({
        where: { roomId, version: t.version },
        data: { ...next, totalPausedSec: { increment: pausedFor }, version: { increment: 1 } },
      });
      if (res.count !== 1) return false;
      await tx.room.update({ where: { id: roomId }, data: { status: next.status } });
      await logActivity(
        { userId: actorId, type: `room.${action === "end" && !actorId ? "expired" : action}`, entityType: "room", entityId: roomId, metadata: { by: actorId ? "teacher" : "system" } },
        tx,
      );
      return true;
    });
    if (done) {
      if (next.status === "ENDED") await finalizeRoom(roomId);
      return;
    }
  }
  throw E.conflict("CONFLICT", "Room state changed concurrently, retry");
}

/**
 * Lazy, idempotent advancement of the room state machine. There is no
 * background scheduler: every read/write of a room calls this, so a
 * scheduled start or an expired deadline is applied on the next request.
 */
export async function syncRoom(roomId: string) {
  const room = await prisma.room.findUnique({ where: { id: roomId }, include: { timer: true } });
  if (!room?.timer) return;
  const now = new Date();
  const t = room.timer;
  try {
    if (t.status === "WAITING" && room.scheduledStartAt && room.scheduledStartAt <= now) {
      // students in the waiting room poll every few seconds, so the start is applied almost on time;
      // if nobody was connected, the clock starts now rather than eating into the duration
      const lag = now.getTime() - room.scheduledStartAt.getTime();
      await transitionTimer(roomId, "start", null, lag < 60_000 ? room.scheduledStartAt : now);
    } else if (t.status === "RUNNING" && t.endsAt && t.endsAt <= now) {
      // end exactly at the deadline, not at the time of the request
      await transitionTimer(roomId, "end", null, t.endsAt);
    } else if (t.status === "ENDED" && !room.finalizedAt) {
      await finalizeRoom(roomId);
    }
  } catch (e) {
    if (!(e instanceof ApiError)) throw e; // concurrent transition: someone else applied it
  }
}

/**
 * Close a room exactly once: auto-submit unsent drafts (if enabled) and write
 * a result snapshot for every participant. Submissions still being judged
 * refresh the snapshot when their verdict arrives.
 */
export async function finalizeRoom(roomId: string): Promise<void> {
  const claimed = await prisma.room.updateMany({ where: { id: roomId, status: "ENDED", finalizedAt: null }, data: { finalizedAt: new Date() } });
  if (claimed.count !== 1) return;
  const room = await prisma.room.findUniqueOrThrow({
    where: { id: roomId },
    include: { timer: true, assessment: { select: { autoSubmitOnExpiry: true, language: true } } },
  });
  const endedAt = room.timer?.endedAt ?? new Date();
  const participants = await prisma.roomParticipant.findMany({ where: { roomId }, select: { id: true, status: true } });

  if (room.assessment.autoSubmitOnExpiry) {
    for (const p of participants.filter((x) => x.status === "ACTIVE")) {
      const drafts = await prisma.codeDraft.findMany({ where: { participantId: p.id } });
      for (const d of drafts) {
        if (!d.code.trim()) continue;
        const last = await prisma.submission.findFirst({
          where: { participantId: p.id, assessmentProblemId: d.assessmentProblemId },
          orderBy: { createdAt: "desc" },
          select: { sourceCode: true },
        });
        if (last?.sourceCode === d.code) continue; // nothing new since the last submission
        try {
          await createSubmission(
            { participantId: p.id, assessmentProblemId: d.assessmentProblemId, language: d.language, source: d.code, idempotencyKey: `auto-${d.assessmentProblemId}` },
            { isAuto: true },
          );
        } catch (e) {
          if (!(e instanceof ApiError)) console.error("[rooms] auto-submit failed", e);
          // solved / limit reached / pending → nothing to auto-submit
        }
      }
    }
  }

  for (const p of participants) {
    await prisma.$transaction(async (tx) => {
      await tx.roomParticipant.updateMany({ where: { id: p.id, finishedAt: null }, data: { finishedAt: endedAt } });
      await recomputeParticipantResult(tx, p.id);
    });
  }
}

// ───────────────────────── participants ─────────────────────────

export function setParticipantCookie(token: string) {
  return cookies().then((c) =>
    c.set(PARTICIPANT_COOKIE, token, { httpOnly: true, secure: env.secureCookies, sameSite: "lax", path: "/", maxAge: 24 * 3600 }),
  );
}

export async function clearParticipantCookie() {
  (await cookies()).delete(PARTICIPANT_COOKIE);
}

export const participantInclude = {
  room: {
    include: {
      timer: true,
      assessment: {
        select: {
          id: true,
          title: true,
          description: true,
          language: true,
          durationMinutes: true,
          attemptsPerProblem: true,
          leaderboard: true,
          revealSolutions: true,
          security: true,
          mode: true,
          maxScore: true,
          teacher: { select: { fullName: true } },
          school: { select: { name: true, status: true, expiresAt: true } },
        },
      },
    },
  },
} satisfies Prisma.RoomParticipantInclude;

export type ParticipantCtx = Prisma.RoomParticipantGetPayload<{ include: typeof participantInclude }>;

/** Participant identified by the server-issued, HTTP-only participant cookie (never by display name). */
export async function getParticipant(opts: { roomId?: string; sync?: boolean } = {}): Promise<ParticipantCtx> {
  const token = (await cookies()).get(PARTICIPANT_COOKIE)?.value;
  if (!token || token.length > 200) throw E.unauthenticated();
  let p = await prisma.roomParticipant.findUnique({ where: { tokenHash: sha256(token) }, include: participantInclude });
  if (!p) throw E.unauthenticated();
  if (opts.roomId && p.roomId !== opts.roomId) throw E.forbidden();
  // every authenticated participant request counts as a heartbeat (throttled)
  if (Date.now() - p.lastSeenAt.getTime() > 5000) {
    await prisma.roomParticipant.update({ where: { id: p.id }, data: { lastSeenAt: new Date() } });
  }
  if (opts.sync !== false) {
    await syncRoom(p.roomId);
    p = await prisma.roomParticipant.findUniqueOrThrow({ where: { id: p.id }, include: participantInclude });
  }
  return p;
}

/** Optional variant used by endpoints shared between teachers and participants. */
export async function tryGetParticipant(): Promise<ParticipantCtx | null> {
  try {
    return await getParticipant({ sync: false });
  } catch {
    return null;
  }
}

function shuffle<T>(xs: T[]): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

/** Problems a new participant receives: one variant per slot (if enabled), optional random order. */
export function buildProblemOrder(
  aps: { id: string; position: number }[],
  opts: { useVariants: boolean; randomizeOrder: boolean },
): string[] {
  let picked: string[];
  if (opts.useVariants) {
    const slots = new Map<number, string[]>();
    for (const ap of [...aps].sort((a, b) => a.position - b.position)) slots.set(ap.position, [...(slots.get(ap.position) ?? []), ap.id]);
    picked = [...slots.values()].map((ids) => ids[randomInt(ids.length)]!);
  } else {
    picked = [...aps].sort((a, b) => a.position - b.position).map((a) => a.id);
  }
  return opts.randomizeOrder ? shuffle(picked) : picked;
}

export async function createParticipant(
  room: { id: string; assessmentId: string },
  input: { displayName: string; studentId: string | null },
  assessment: { useVariants: boolean; randomizeOrder: boolean },
) {
  const aps = await prisma.assessmentProblem.findMany({ where: { assessmentId: room.assessmentId }, select: { id: true, position: true } });
  const order = buildProblemOrder(aps, assessment);
  const token = randomToken(32);
  const rejoinCode = randomCode(6);
  const participant = await prisma.$transaction(async (tx) => {
    const seq = await tx.room.update({ where: { id: room.id }, data: { participantSeq: { increment: 1 } }, select: { participantSeq: true } });
    const p = await tx.roomParticipant.create({
      data: {
        roomId: room.id,
        number: seq.participantSeq,
        displayName: input.displayName,
        studentId: input.studentId,
        tokenHash: sha256(token),
        rejoinCodeHash: sha256(`${room.id}:${rejoinCode}`),
        problemOrder: order,
        currentProblemId: order[0] ?? null,
      },
    });
    await tx.participantProblemState.createMany({ data: order.map((apId) => ({ participantId: p.id, assessmentProblemId: apId })) });
    return p;
  });
  await setParticipantCookie(token);
  return { participant, rejoinCode };
}

/** Issue a fresh session token for an existing participant (reconnect from another browser/device). */
export async function rotateParticipantToken(participantId: string) {
  const token = randomToken(32);
  await prisma.roomParticipant.update({ where: { id: participantId }, data: { tokenHash: sha256(token), lastSeenAt: new Date() } });
  await setParticipantCookie(token);
}

export function isOnline(lastSeenAt: Date, now = Date.now()) {
  return now - lastSeenAt.getTime() < ONLINE_WINDOW_MS;
}
