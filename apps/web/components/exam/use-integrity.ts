"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/client/api";

type EventType = "TAB_HIDDEN" | "WINDOW_BLUR" | "FULLSCREEN_EXIT" | "FULLSCREEN_DECLINED" | "PASTE_LARGE" | "TAB_RETURNED" | "WINDOW_RETURNED" | "FULLSCREEN_RETURNED";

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
  /** The student was in fullscreen and left it; stays true until they return. */
  const [fullscreenLost, setFullscreenLost] = useState(false);
  const fsRef = useRef(false);
  const hiddenAt = useRef<number | null>(null);
  const blurAt = useRef<number | null>(null);
  const blurReported = useRef(false);
  const fsLostAt = useRef<number | null>(null);
  const activeRef = useRef(opts.active);
  activeRef.current = opts.active && opts.trackFocus;

  const report = useCallback(async (type: EventType, durationMs?: number) => {
    if (!activeRef.current) return;
    try {
      const r = await api<{ recorded: boolean; level: number }>("exam/violations", {
        body: { type, durationMs: durationMs != null ? Math.round(durationMs) : undefined, clientTimestamp: new Date().toISOString() },
      });
      if (r.recorded && r.level > 0) setNotice({ level: r.level, type });
    } catch {
      /* offline: the observation is lost, never block the student */
    }
  }, []);

  useEffect(() => {
    // Leaving is reported the moment it happens (the teacher sees it live); returning is reported with the time away.
    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        if (hiddenAt.current == null) {
          hiddenAt.current = Date.now();
          report("TAB_HIDDEN");
        }
      } else if (hiddenAt.current != null) {
        const d = Date.now() - hiddenAt.current;
        hiddenAt.current = null;
        report("TAB_RETURNED", d);
      }
    };
    // Window blur (another program in front) — only after 2 s, to ignore clicks on browser UI.
    let blurTimer: ReturnType<typeof setTimeout> | null = null;
    const onBlur = () => {
      if (document.visibilityState !== "visible" || blurAt.current != null) return;
      blurAt.current = Date.now();
      blurReported.current = false;
      blurTimer = setTimeout(() => {
        if (blurAt.current != null && document.visibilityState === "visible" && !document.hasFocus()) {
          blurReported.current = true;
          report("WINDOW_BLUR");
        }
      }, 2000);
    };
    const onFocus = () => {
      if (blurTimer) clearTimeout(blurTimer);
      if (blurAt.current != null) {
        const d = Date.now() - blurAt.current;
        blurAt.current = null;
        if (blurReported.current) report("WINDOW_RETURNED", d);
        blurReported.current = false;
      }
    };
    const onFs = () => {
      const fs = !!document.fullscreenElement;
      if (fsRef.current && !fs && opts.fullscreen) {
        report("FULLSCREEN_EXIT");
        fsLostAt.current = Date.now();
        setFullscreenLost(true);
      }
      if (fs && fsLostAt.current != null) {
        report("FULLSCREEN_RETURNED", Date.now() - fsLostAt.current);
        fsLostAt.current = null;
      }
      if (fs) setFullscreenLost(false);
      fsRef.current = fs;
      setIsFullscreen(fs);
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
      if (blurTimer) clearTimeout(blurTimer);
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
  /** Declining is recorded once per prompt (the dialog's button and its close handler both call this). */
  const declinedRef = useRef(false);
  const declineFullscreen = useCallback(() => {
    if (declinedRef.current) return;
    declinedRef.current = true;
    setTimeout(() => (declinedRef.current = false), 1500);
    report("FULLSCREEN_DECLINED");
  }, [report]);
  /** Large pastes into the editor are recorded (an observation, e.g. code from outside the exam). */
  const reportPaste = useCallback((chars: number) => {
    if (chars >= 200) report("PASTE_LARGE");
  }, [report]);

  const fullscreenSupported = typeof document !== "undefined" && !!document.fullscreenEnabled;
  return { notice, clearNotice: () => setNotice(null), isFullscreen, fullscreenLost, fullscreenSupported, requestFullscreen, declineFullscreen, reportPaste };
}
