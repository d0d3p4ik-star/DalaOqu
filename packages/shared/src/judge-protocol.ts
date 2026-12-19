import { z } from "zod";
import { LIMITS, LANGUAGES } from "./limits";

/**
 * Web → Worker request. The worker never receives expected outputs: it only
 * executes code and reports raw execution data. Verdicts and scores are
 * decided by the web backend.
 */
export const judgeJobRequestSchema = z
  .object({
    jobId: z.string().min(1).max(64).regex(/^[a-zA-Z0-9_-]+$/),
    language: z.enum(LANGUAGES),
    source: z.string().min(1).max(LIMITS.maxSourceBytes),
    tests: z
      .array(
        z.object({
          id: z.string().min(1).max(64),
          input: z.string().max(LIMITS.maxTestInputBytes),
        }),
      )
      .min(1)
      .max(LIMITS.maxTestsPerJob),
    timeLimitMs: z.number().int().min(LIMITS.minTimeLimitMs).max(LIMITS.maxTimeLimitMs),
    memoryLimitMb: z.number().int().min(LIMITS.minMemoryLimitMb).max(LIMITS.maxMemoryLimitMb),
    outputLimitKb: z.number().int().min(1).max(LIMITS.maxOutputLimitKb).default(LIMITS.defaultOutputLimitKb),
    stopOnFirstFailure: z.boolean().default(false),
  })
  .refine(
    (r) => r.tests.reduce((n, t) => n + t.input.length, 0) <= LIMITS.maxTotalTestBytes,
    { message: "Total test input too large", path: ["tests"] },
  )
  .refine((r) => new TextEncoder().encode(r.source).length <= LIMITS.maxSourceBytes, {
    message: "Source code too large",
    path: ["source"],
  });

export type JudgeJobRequest = z.infer<typeof judgeJobRequestSchema>;

export const TEST_RUN_STATUSES = [
  "OK",
  "RUNTIME_ERROR",
  "TIME_LIMIT",
  "MEMORY_LIMIT",
  "OUTPUT_LIMIT",
  "SKIPPED",
] as const;
export type TestRunStatus = (typeof TEST_RUN_STATUSES)[number];

export const testRunResultSchema = z.object({
  id: z.string(),
  status: z.enum(TEST_RUN_STATUSES),
  stdout: z.string(),
  stderr: z.string(),
  exitCode: z.number().int().nullable(),
  signal: z.string().nullable(),
  timeMs: z.number().int().nonnegative(),
  memoryKb: z.number().int().nonnegative().nullable(),
});
export type TestRunResult = z.infer<typeof testRunResultSchema>;

export const JOB_STATES = ["queued", "running", "done", "failed", "cancelled"] as const;
export type JobState = (typeof JOB_STATES)[number];

export const judgeJobStatusSchema = z.object({
  jobId: z.string(),
  state: z.enum(JOB_STATES),
  queuePosition: z.number().int().nullable().optional(),
  compile: z
    .object({ ok: z.boolean(), output: z.string(), timeMs: z.number().int().nonnegative() })
    .nullable()
    .optional(),
  tests: z.array(testRunResultSchema).optional(),
  error: z.string().nullable().optional(),
  sandbox: z.enum(["container", "unsafe-local"]).optional(),
});
export type JudgeJobStatus = z.infer<typeof judgeJobStatusSchema>;

export const workerHealthSchema = z.object({
  status: z.enum(["ok", "degraded"]),
  version: z.string(),
  queueLength: z.number().int(),
  running: z.number().int(),
  concurrency: z.number().int(),
  sandbox: z.enum(["container", "unsafe-local"]),
  languages: z.array(z.string()),
});
export type WorkerHealth = z.infer<typeof workerHealthSchema>;

/** Header names for authenticated web→worker requests. */
export const WORKER_AUTH = {
  timestampHeader: "x-dala-timestamp",
  signatureHeader: "x-dala-signature",
  maxSkewMs: 5 * 60_000,
} as const;
