import { z } from "zod";

/**
 * Scoring configuration stored on each assessment.
 *  - ATTEMPT_DECAY (default): points = max(P - (attempt-1)*decayStep, minPoints).
 *    With P = 3, decayStep = 1, minPoints = 1 → 3 / 2 / 1 / 1 …
 *  - FIXED: full P points on acceptance, regardless of attempt.
 *  - PARTIAL: P × (passed hidden tests / total) — best attempt counts.
 */
export const scoringConfigSchema = z.object({
  mode: z.enum(["ATTEMPT_DECAY", "FIXED", "PARTIAL"]).default("ATTEMPT_DECAY"),
  decayStep: z.number().min(0).max(100).default(1),
  minPoints: z.number().min(0).max(100).default(1),
});
export type ScoringConfig = z.infer<typeof scoringConfigSchema>;

export const DEFAULT_SCORING: ScoringConfig = { mode: "ATTEMPT_DECAY", decayStep: 1, minPoints: 1 };

export function parseScoring(raw: unknown): ScoringConfig {
  const r = scoringConfigSchema.safeParse(raw ?? {});
  return r.success ? r.data : DEFAULT_SCORING;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Points for an ACCEPTED submission on the given (1-based) attempt. */
export function pointsForAccepted(cfg: ScoringConfig, problemPoints: number, attemptNumber: number): number {
  if (attemptNumber < 1) throw new Error("attemptNumber must be >= 1");
  switch (cfg.mode) {
    case "FIXED":
    case "PARTIAL":
      return problemPoints;
    case "ATTEMPT_DECAY": {
      const raw = problemPoints - (attemptNumber - 1) * cfg.decayStep;
      return round2(Math.max(raw, Math.min(cfg.minPoints, problemPoints)));
    }
  }
}

/** Points for a non-accepted submission (only PARTIAL awards anything). */
export function pointsForPartial(cfg: ScoringConfig, problemPoints: number, passed: number, total: number): number {
  if (cfg.mode !== "PARTIAL" || total <= 0) return 0;
  return round2((problemPoints * passed) / total);
}
