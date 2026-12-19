import { describe, expect, it } from "vitest";
import {
  aggregateVerdict,
  codeSimilarity,
  computeTimer,
  endTimer,
  judgeJobRequestSchema,
  normalizeOutput,
  outputsMatch,
  parseCsv,
  parseScoring,
  pauseTimer,
  pointsForAccepted,
  pointsForPartial,
  resumeTimer,
  startTimer,
  toCsv,
  type TestRunResult,
  type TimerFields,
} from "@dalaoqu/shared";

describe("scoring (default 3 / 2 / 1 / 0)", () => {
  const cfg = parseScoring({});
  it("first successful attempt = 3", () => expect(pointsForAccepted(cfg, 3, 1)).toBe(3));
  it("WA → AC = 2", () => expect(pointsForAccepted(cfg, 3, 2)).toBe(2));
  it("CE → WA → AC = 1", () => expect(pointsForAccepted(cfg, 3, 3)).toBe(1));
  it("later attempts stay at 1", () => expect(pointsForAccepted(cfg, 3, 7)).toBe(1));
  it("custom problem points decay by one", () => expect(pointsForAccepted(cfg, 10, 3)).toBe(8));
  it("FIXED mode ignores attempts", () => expect(pointsForAccepted(parseScoring({ mode: "FIXED" }), 5, 4)).toBe(5));
  it("PARTIAL gives proportional credit", () => expect(pointsForPartial(parseScoring({ mode: "PARTIAL" }), 6, 2, 4)).toBe(3));
  it("invalid config falls back to defaults", () => expect(parseScoring({ mode: "NOPE" }).mode).toBe("ATTEMPT_DECAY"));
  it("rejects attempt 0", () => expect(() => pointsForAccepted(cfg, 3, 0)).toThrow());
});

const run = (id: string, stdout: string, status: TestRunResult["status"] = "OK", stderr = ""): TestRunResult => ({
  id,
  status,
  stdout,
  stderr,
  exitCode: status === "OK" ? 0 : 1,
  signal: null,
  timeMs: 10,
  memoryKb: 1000,
});

describe("verdicts", () => {
  const expected = [
    { id: "a", expectedOutput: "5\n" },
    { id: "b", expectedOutput: "1 2 3\n" },
  ];
  it("normalises line endings and trailing whitespace", () => {
    expect(normalizeOutput("1 2 3  \r\n\r\n")).toBe("1 2 3");
    expect(outputsMatch("5\n", "5")).toBe(true);
    expect(outputsMatch("5\n", "6\n")).toBe(false);
  });
  it("ACCEPTED when all tests match", () => {
    expect(aggregateVerdict(expected, [run("a", "5\r\n"), run("b", "1 2 3 \n")]).verdict).toBe("ACCEPTED");
  });
  it("WRONG_ANSWER on the first mismatch", () => {
    const v = aggregateVerdict(expected, [run("a", "5\n"), run("b", "3 2 1\n")]);
    expect(v.verdict).toBe("WRONG_ANSWER");
    expect(v.passed).toBe(1);
  });
  it("first failing test decides (TLE before WA)", () => {
    expect(aggregateVerdict(expected, [run("a", "", "TIME_LIMIT"), run("b", "x")]).verdict).toBe("TIME_LIMIT_EXCEEDED");
  });
  it("RUNTIME_ERROR carries stderr", () => {
    const v = aggregateVerdict(expected, [run("a", "", "RUNTIME_ERROR", "ZeroDivisionError"), run("b", "1 2 3")]);
    expect(v.verdict).toBe("RUNTIME_ERROR");
    expect(v.runtimeError).toContain("ZeroDivisionError");
  });
  it("memory and output limits", () => {
    expect(aggregateVerdict(expected, [run("a", "", "MEMORY_LIMIT"), run("b", "")]).verdict).toBe("MEMORY_LIMIT_EXCEEDED");
    expect(aggregateVerdict(expected, [run("a", "", "OUTPUT_LIMIT"), run("b", "")]).verdict).toBe("OUTPUT_LIMIT_EXCEEDED");
  });
  it("missing worker result → INTERNAL_ERROR", () => {
    expect(aggregateVerdict(expected, [run("a", "5")]).verdict).toBe("INTERNAL_ERROR");
  });
});

describe("server-authoritative timer", () => {
  const base: TimerFields = { status: "WAITING", durationSec: 600, startedAt: null, endsAt: null, pausedAt: null, remainingAtPauseSec: null, endedAt: null };
  const t0 = new Date("2026-01-01T10:00:00Z");
  const at = (s: number) => new Date(t0.getTime() + s * 1000);

  it("start sets the deadline from server time", () => {
    const s = startTimer(base, t0);
    expect(s.endsAt!.toISOString()).toBe("2026-01-01T10:10:00.000Z");
    expect(computeTimer(s, at(60)).remainingMs).toBe(540_000);
  });
  it("pause freezes, resume shifts the deadline", () => {
    const s = startTimer(base, t0);
    const p = pauseTimer(s, at(100));
    expect(computeTimer(p, at(400)).remainingMs).toBe(500_000);
    const r = resumeTimer(p, at(400));
    expect(r.endsAt!.toISOString()).toBe(at(900).toISOString());
  });
  it("expires at the deadline", () => {
    const s = startTimer(base, t0);
    const v = computeTimer(s, at(601));
    expect(v.expired).toBe(true);
    expect(v.status).toBe("ENDED");
    expect(v.remainingMs).toBe(0);
  });
  it("rejects invalid transitions", () => {
    expect(() => pauseTimer(base, t0)).toThrow();
    expect(() => resumeTimer(startTimer(base, t0), t0)).toThrow();
    const ended = endTimer(startTimer(base, t0), at(5));
    expect(() => endTimer(ended, at(6))).toThrow();
    expect(() => startTimer(ended, at(6))).toThrow();
  });
  it("untimed practice rooms", () => {
    const s = startTimer({ ...base, durationSec: 0 }, t0);
    expect(s.endsAt).toBeNull();
    expect(computeTimer(s, at(99999)).remainingMs).toBe(-1);
  });
});

describe("judge protocol validation", () => {
  const ok = { jobId: "job_1", language: "PYTHON", source: "print(1)", tests: [{ id: "t", input: "" }], timeLimitMs: 1000, memoryLimitMb: 256, outputLimitKb: 64, stopOnFirstFailure: false };
  it("accepts a valid job", () => expect(judgeJobRequestSchema.safeParse(ok).success).toBe(true));
  it("rejects unsupported language", () => expect(judgeJobRequestSchema.safeParse({ ...ok, language: "JAVA" }).success).toBe(false));
  it("rejects oversized source", () => expect(judgeJobRequestSchema.safeParse({ ...ok, source: "x".repeat(200_000) }).success).toBe(false));
  it("rejects limits out of range", () => {
    expect(judgeJobRequestSchema.safeParse({ ...ok, timeLimitMs: 60_000 }).success).toBe(false);
    expect(judgeJobRequestSchema.safeParse({ ...ok, memoryLimitMb: 8 }).success).toBe(false);
  });
  it("rejects malicious job ids", () => expect(judgeJobRequestSchema.safeParse({ ...ok, jobId: "../../etc" }).success).toBe(false));
});

describe("CSV", () => {
  it("parses quotes, escaped quotes and semicolons", () => {
    expect(parseCsv('name;code\n"Иванов; Иван";A1\n"Say ""hi""";B2\n')).toEqual([
      ["name", "code"],
      ["Иванов; Иван", "A1"],
      ['Say "hi"', "B2"],
    ]);
  });
  it("strips BOM and blank lines", () => expect(parseCsv("\uFEFFa,b\r\n\r\nc,d")).toEqual([["a", "b"], ["c", "d"]]));
  it("escapes formula injection on export", () => {
    const csv = toCsv(["a"], [["=HYPERLINK(\"x\")"], ["-5"], ["+1"]]);
    expect(csv).toContain("'=HYPERLINK");
    expect(csv).toContain("\r\n-5\r\n");
    expect(csv).toContain("'+1");
  });
});

describe("similarity indicator", () => {
  const a = "a, b = map(int, input().split())\ntotal = a + b\nprint(total)\nif total > 10:\n    print('big')\n";
  const renamed = "x, y = map(int, input().split())\ns = x + y\nprint(s)\nif s > 10:\n    print('big')\n";
  const other = "n = int(input())\nfor i in range(n):\n    print(i * i)\nprint('done')\nprint(sum(range(n)))\n";
  it("detects renamed identifiers", () => expect(codeSimilarity(a, renamed)).toBeGreaterThan(0.8));
  it("different programs score low", () => expect(codeSimilarity(a, other)).toBeLessThan(0.5));
  it("tiny programs are not compared", () => expect(codeSimilarity("print(1)", "print(1)")).toBe(0));
});
