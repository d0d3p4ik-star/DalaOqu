"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/client/api";

type EventType = "TAB_HIDDEN" | "WINDOW_BLUR" | "FULLSCREEN_EXIT" | "FULLSCREEN_DECLINED" | "PASTE_LARGE";

export interface IntegrityNotice {
  level: number;
  type: EventType;
}

/**
 * Exam-integrity observations. Browser fullscreen is NOT an operating-system
 * lockdown and focus changes have innocent causes, so events are recorded as
 * observations for the teacher's review and the student only gets a warning.
 */
export function useIntegrity(opts: { active: boolean; trackFocus: boolean; fullscreen: boolean }) {
  const [notice, setNotice] = useState<IntegrityNotice | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const hiddenAt = useRef<number | null>(null);
  const blurAt = useRef<number | null>(null);
  const activeRef = useRef(opts.active);
  activeRef.current = opts.active && opts.trackFocus;

  const report = useCallback(async (type: EventType, durationMs?: number) => {
    if (!activeRef.current) return;
    try {
      const r = await api<{ recorded: boolean; level: number }>("exam/violations", {
        body: { type, durationMs: durationMs != null ? Math.round(durationMs) : undefined, clientTimestamp: new Date().toISOString() },
      });
      if (r.recorded) setNotice({ level: r.level, type });
    } catch {
      /* offline: the observation is lost, never block the student */
    }
  }, []);

  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === "hidden") hiddenAt.current = Date.now();
      else if (hiddenAt.current) {
        const d = Date.now() - hiddenAt.current;
        hiddenAt.current = null;
        if (d > 800) report("TAB_HIDDEN", d);
      }
    };
    const onBlur = () => {
      if (document.visibilityState === "visible") blurAt.current = Date.now();
    };
    const onFocus = () => {
      if (blurAt.current) {
        const d = Date.now() - blurAt.current;
        blurAt.current = null;
        // short blurs happen when clicking browser UI or dev tools prompts; ignore under 2 s
        if (d > 2000 && document.visibilityState === "visible") report("WINDOW_BLUR", d);
      }
    };
    const onFs = () => {
      const fs = !!document.fullscreenElement;
      setIsFullscreen((prev) => {
        if (prev && !fs && opts.fullscreen) report("FULLSCREEN_EXIT");
        return fs;
      });
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("blur", onBlur);
    window.addEventListener("focus", onFocus);
    document.addEventListener("fullscreenchange", onFs);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("fullscreenchange", onFs);
    };
  }, [report, opts.fullscreen]);

  const requestFullscreen = useCallback(async () => {
    try {
      await document.documentElement.requestFullscreen();
      return true;
    } catch {
      return false;
    }
  }, []);
  const declineFullscreen = useCallback(() => report("FULLSCREEN_DECLINED"), [report]);
  /** Large pastes into the editor are recorded (an observation, e.g. code from outside the exam). */
  const reportPaste = useCallback((chars: number) => {
    if (chars >= 200) report("PASTE_LARGE");
  }, [report]);

  return { notice, clearNotice: () => setNotice(null), isFullscreen, requestFullscreen, declineFullscreen, reportPaste };
}
