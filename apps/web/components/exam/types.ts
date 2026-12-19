import type { VerdictCode } from "@dalaoqu/shared";
import type { TimerView } from "@/lib/client/timer";

export interface ExamState {
  room: { id: string; code: string; status: "WAITING" | "RUNNING" | "PAUSED" | "ENDED"; scheduledStartAt: string | null };
  timer: TimerView | null;
  assessment: {
    id: string;
    title: string;
    description: string;
    teacher: string;
    language: "CPP" | "PYTHON";
    durationMinutes: number;
    attemptsPerProblem: number | null;
    maxScore: number;
    mode: "EXAM" | "PRACTICE";
    leaderboard: "HIDDEN" | "DURING" | "AFTER";
    security: { fullscreen: boolean; trackFocus: boolean; flagThreshold: number };
    problemCount: number;
  };
  participant: { id: string; number: number; displayName: string; status: "ACTIVE" | "LEFT" | "FINISHED"; violationCount: number; currentProblemId: string | null };
  problems: {
    assessmentProblemId: string;
    label: string;
    attemptsUsed: number;
    attemptsLeft: number | null;
    solved: boolean;
    points: number;
    lastVerdict: VerdictCode | null;
    pending: boolean;
  }[];
  totalPoints: number;
}

export interface ExamProblem {
  assessmentProblemId: string;
  label: string;
  points: number;
  id: string;
  title: string;
  statement: string;
  inputFormat: string;
  outputFormat: string;
  constraints: string;
  difficulty: string;
  language: "CPP" | "PYTHON";
  timeLimitMs: number;
  memoryLimitMb: number;
  starterCode: string | null;
  examples: { input: string; output: string }[];
  draft: { code: string; updatedAt: string } | null;
}

export interface StudentSubmission {
  id: string;
  assessmentProblemId: string;
  attemptNumber: number;
  verdict: VerdictCode;
  points: number;
  timeMs: number | null;
  memoryKb: number | null;
  compileOutput: string | null;
  isAuto: boolean;
  attemptRefunded: boolean;
  createdAt: string;
}
