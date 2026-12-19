"use client";
import { useEffect, useRef, useState } from "react";

export interface TimerView {
  status: "WAITING" | "RUNNING" | "PAUSED" | "ENDED";
  durationSec: number;
  remainingMs: number;
  endsAt: string | null;
  startedAt: string | null;
  serverNow: string;
  expired: boolean;
}

/**
 * Displays the server-authoritative timer smoothly between polls. The client
 * never decides anything: it only interpolates the remaining time from the
 * last server snapshot, correcting for the difference between the device clock
 * and the server clock. Returns -1 for untimed rooms.
 */
export function useServerTimer(timer: TimerView | null | undefined): number {
  const offset = useRef(0);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (timer?.serverNow) offset.current = new Date(timer.serverNow).getTime() - Date.now();
  }, [timer?.serverNow]);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, []);
  if (!timer) return 0;
  if (timer.status === "RUNNING" && timer.endsAt) {
    return Math.max(0, new Date(timer.endsAt).getTime() - (now + offset.current));
  }
  return timer.remainingMs;
}
