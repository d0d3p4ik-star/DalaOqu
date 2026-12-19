import type { JudgeJobRequest, JudgeJobStatus, JobState } from "@dalaoqu/shared";
import { config } from "./config";
import { executeJob } from "./runners";

interface JobRecord {
  id: string;
  state: JobState;
  request: JudgeJobRequest | null;
  result: Omit<JudgeJobStatus, "jobId" | "state"> | null;
  error: string | null;
  createdAt: number;
  finishedAt: number | null;
  cancelled: boolean;
}

/**
 * Bounded FIFO queue with fixed concurrency. State is in memory on purpose:
 * the web app's database is the source of truth and re-dispatches any job
 * the worker no longer knows (e.g. after a restart).
 */
export class JobQueue {
  private jobs = new Map<string, JobRecord>();
  private waiting: string[] = [];
  private running = 0;
  /** Free execution slots; each slot maps to a dedicated sandbox UID. */
  private freeSlots = Array.from({ length: config.concurrency }, (_, i) => i);

  constructor() {
    setInterval(() => this.evict(), 60_000).unref();
  }

  get stats() {
    return { queueLength: this.waiting.length, running: this.running, concurrency: config.concurrency };
  }

  /** Returns "accepted", "duplicate" (idempotent re-submit) or "full". */
  enqueue(req: JudgeJobRequest): "accepted" | "duplicate" | "full" {
    if (this.jobs.has(req.jobId)) return "duplicate";
    if (this.waiting.length >= config.maxQueue) return "full";
    this.jobs.set(req.jobId, {
      id: req.jobId,
      state: "queued",
      request: req,
      result: null,
      error: null,
      createdAt: Date.now(),
      finishedAt: null,
      cancelled: false,
    });
    this.waiting.push(req.jobId);
    this.pump();
    return "accepted";
  }

  get(id: string): JudgeJobStatus | null {
    const j = this.jobs.get(id);
    if (!j) return null;
    return {
      jobId: j.id,
      state: j.state,
      queuePosition: j.state === "queued" ? this.waiting.indexOf(j.id) + 1 : null,
      ...(j.result ?? {}),
      error: j.error,
    };
  }

  cancel(id: string): boolean {
    const j = this.jobs.get(id);
    if (!j || j.state === "done" || j.state === "failed" || j.state === "cancelled") return false;
    j.cancelled = true;
    if (j.state === "queued") {
      this.waiting = this.waiting.filter((x) => x !== id);
      j.state = "cancelled";
      j.finishedAt = Date.now();
      j.request = null;
    }
    return true;
  }

  private pump() {
    while (this.running < config.concurrency && this.waiting.length) {
      const id = this.waiting.shift()!;
      const job = this.jobs.get(id);
      if (!job || !job.request) continue;
      this.running++;
      job.state = "running";
      const slot = this.freeSlots.shift() ?? 0;
      executeJob(job.request, () => job.cancelled, slot)
        .then((res) => {
          job.result = res;
          job.state = job.cancelled ? "cancelled" : "done";
        })
        .catch((e: unknown) => {
          console.error(`[worker] job ${id} failed`, e);
          job.state = "failed";
          job.error = "EXECUTION_FAILED";
        })
        .finally(() => {
          this.freeSlots.push(slot);
          job.finishedAt = Date.now();
          job.request = null; // drop source code and test data as soon as possible
          this.running--;
          this.pump();
        });
    }
  }

  private evict() {
    const now = Date.now();
    for (const [id, j] of this.jobs) {
      if (j.finishedAt && now - j.finishedAt > config.resultTtlMs) this.jobs.delete(id);
    }
  }
}
