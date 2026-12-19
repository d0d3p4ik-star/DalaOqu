export type TimerStatus = "WAITING" | "RUNNING" | "PAUSED" | "ENDED";

export interface TimerFields {
  status: TimerStatus;
  durationSec: number;
  startedAt: Date | null;
  endsAt: Date | null;
  pausedAt: Date | null;
  remainingAtPauseSec: number | null;
  endedAt: Date | null;
}

export interface TimerView {
  status: TimerStatus;
  durationSec: number;
  remainingMs: number;
  endsAt: string | null;
  startedAt: string | null;
  serverNow: string;
  /** -1 means untimed (practice mode). */
  /** true when the stored status is RUNNING but the deadline has passed. */
  expired: boolean;
}

/** Pure, server-authoritative computation of the remaining time. */
export function computeTimer(t: TimerFields, now: Date): TimerView {
  let remainingMs: number;
  let expired = false;
  switch (t.status) {
    case "WAITING":
      remainingMs = t.durationSec > 0 ? t.durationSec * 1000 : -1;
      break;
    case "RUNNING":
      if (!t.endsAt) {
        remainingMs = -1; // untimed (practice)
        break;
      }
      remainingMs = Math.max(0, t.endsAt.getTime() - now.getTime());
      expired = remainingMs <= 0;
      break;
    case "PAUSED":
      remainingMs = t.remainingAtPauseSec == null ? -1 : Math.max(0, t.remainingAtPauseSec * 1000);
      break;
    case "ENDED":
    default:
      remainingMs = 0;
  }
  return {
    status: expired ? "ENDED" : t.status,
    durationSec: t.durationSec,
    remainingMs,
    endsAt: t.endsAt?.toISOString() ?? null,
    startedAt: t.startedAt?.toISOString() ?? null,
    serverNow: now.toISOString(),
    expired,
  };
}

/** State transitions. Each returns the new persisted fields or throws on an invalid transition. */
export function startTimer(t: TimerFields, now: Date): TimerFields {
  if (t.status !== "WAITING") throw new Error("INVALID_TRANSITION");
  const endsAt = t.durationSec > 0 ? new Date(now.getTime() + t.durationSec * 1000) : null;
  return { ...t, status: "RUNNING", startedAt: now, endsAt };
}

export function pauseTimer(t: TimerFields, now: Date): TimerFields {
  if (t.status !== "RUNNING") throw new Error("INVALID_TRANSITION");
  const remaining = t.endsAt ? Math.max(0, Math.round((t.endsAt.getTime() - now.getTime()) / 1000)) : null;
  return { ...t, status: "PAUSED", pausedAt: now, remainingAtPauseSec: remaining, endsAt: null };
}

export function resumeTimer(t: TimerFields, now: Date): TimerFields {
  if (t.status !== "PAUSED") throw new Error("INVALID_TRANSITION");
  const remaining = t.remainingAtPauseSec;
  return {
    ...t,
    status: "RUNNING",
    pausedAt: null,
    remainingAtPauseSec: null,
    endsAt: remaining == null ? null : new Date(now.getTime() + remaining * 1000),
  };
}

export function endTimer(t: TimerFields, now: Date): TimerFields {
  if (t.status === "ENDED") throw new Error("INVALID_TRANSITION");
  return { ...t, status: "ENDED", endedAt: now, pausedAt: null, remainingAtPauseSec: 0 };
}
