import { chmod, chown, mkdtemp, rm, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import type { JudgeJobRequest, JudgeJobStatus, TestRunResult, TestRunStatus } from "@dalaoqu/shared";
import { LIMITS } from "@dalaoqu/shared";
import { config } from "./config";
import { runProcess, type RunResult } from "./sandbox";

const MAX_RETURNED = LIMITS.maxReturnedStreamBytes;
const trunc = (s: string) => (s.length > MAX_RETURNED ? s.slice(0, MAX_RETURNED) : s);

interface Prepared {
  ok: boolean;
  output: string;
  timeMs: number;
  run: { cmd: string; args: string[]; addressSpaceExtraMb: number };
}

type Identity = { uid: number; gid: number } | undefined;

async function writeOwned(file: string, content: string, id: Identity) {
  await writeFile(file, content, { encoding: "utf8", mode: 0o600 });
  if (id) await chown(file, id.uid, id.gid);
}

async function prepare(req: JudgeJobRequest, dir: string, identity: Identity): Promise<Prepared> {
  if (req.language === "CPP") {
    const src = path.join(dir, "main.cpp");
    const exe = path.join(dir, process.platform === "win32" ? "main.exe" : "main");
    await writeOwned(src, req.source, identity);
    const res = await runProcess(config.gpp, ["-std=c++17", "-O2", "-pipe", "-o", exe, src], {
      cwd: dir,
      stdin: "",
      identity,
      metaFile: path.join(dir, ".meta-compile"),
      limits: { timeLimitMs: LIMITS.compileTimeoutMs, memoryLimitMb: 1024, outputLimitBytes: 64 * 1024, addressSpaceExtraMb: 512, maxProcesses: 32 },
    });
    const output = (res.stderr + (res.stdout ? `\n${res.stdout}` : "")).replaceAll(dir + path.sep, "").replaceAll(dir, ".");
    return {
      ok: res.exitCode === 0 && !res.timedOut,
      output: trunc(res.timedOut ? `${output}\nCompilation timed out` : output),
      timeMs: res.timeMs,
      run: { cmd: exe, args: [], addressSpaceExtraMb: 64 },
    };
  }
  // Python: syntax check first so syntax errors are reported as compilation errors
  const src = path.join(dir, "main.py");
  await writeOwned(src, req.source, identity);
  const check = await runProcess(
    config.python,
    ["-I", "-B", "-c", "import ast,sys; ast.parse(open(sys.argv[1], encoding='utf-8').read(), 'main.py')", src],
    { cwd: dir, stdin: "", identity, metaFile: path.join(dir, ".meta-compile"), limits: { timeLimitMs: 5000, memoryLimitMb: 256, outputLimitBytes: 64 * 1024, addressSpaceExtraMb: 256 } },
  );
  const output = check.stderr.replaceAll(dir + path.sep, "").replaceAll(dir, ".");
  return {
    ok: check.exitCode === 0 && !check.timedOut,
    output: trunc(output),
    timeMs: check.timeMs,
    run: { cmd: config.python, args: ["-I", "-B", src], addressSpaceExtraMb: 160 },
  };
}

function classify(r: RunResult, req: JudgeJobRequest): TestRunStatus {
  const memLimitKb = req.memoryLimitMb * 1024;
  if (r.outputExceeded) return "OUTPUT_LIMIT";
  // Container mode measures CPU time (from /usr/bin/time). Unsafe local mode only has wall-clock
  // time, which includes interpreter start-up, so there only the hard wall limit counts.
  const overCpu = !config.unsafeLocal && r.timeMs > req.timeLimitMs;
  if (r.timedOut || r.signal === "SIGXCPU" || overCpu) return "TIME_LIMIT";
  const memErr = /MemoryError|std::bad_alloc|Cannot allocate memory/i.test(r.stderr);
  if ((r.memoryKb != null && r.memoryKb > memLimitKb) || memErr) return "MEMORY_LIMIT";
  if (r.exitCode !== 0 || r.signal) return "RUNTIME_ERROR";
  return "OK";
}

/** Compile once, run every test, report raw execution data (no verdicts, no scores). */
export async function executeJob(req: JudgeJobRequest, isCancelled: () => boolean, slot = 0): Promise<Omit<JudgeJobStatus, "jobId" | "state">> {
  await mkdir(config.workDir, { recursive: true, mode: 0o711 });
  const dir = await mkdtemp(path.join(config.workDir, "job-"));
  // per-slot unprivileged identity; the job directory is private to it
  const identity: Identity = config.separateUsers ? { uid: config.sandboxUidBase + slot, gid: config.sandboxUidBase + slot } : undefined;
  if (identity) {
    await chown(dir, identity.uid, identity.gid);
    await chmod(dir, 0o700);
  }
  try {
    const prep = await prepare(req, dir, identity);
    const compile = { ok: prep.ok, output: prep.output, timeMs: prep.timeMs };
    if (!prep.ok) return { compile, tests: [], sandbox: config.unsafeLocal ? "unsafe-local" : "container" };

    const tests: TestRunResult[] = [];
    let stop = false;
    for (const test of req.tests) {
      if (isCancelled()) break;
      if (stop) {
        tests.push({ id: test.id, status: "SKIPPED", stdout: "", stderr: "", exitCode: null, signal: null, timeMs: 0, memoryKb: null });
        continue;
      }
      const r = await runProcess(prep.run.cmd, prep.run.args, {
        cwd: dir,
        stdin: test.input,
        identity,
        limits: {
          timeLimitMs: req.timeLimitMs,
          memoryLimitMb: req.memoryLimitMb,
          outputLimitBytes: req.outputLimitKb * 1024,
          addressSpaceExtraMb: prep.run.addressSpaceExtraMb,
        },
      });
      const status = classify(r, req);
      tests.push({
        id: test.id,
        status,
        stdout: trunc(r.stdout),
        stderr: trunc(r.stderr.replaceAll(dir + path.sep, "").replaceAll(dir, ".")),
        exitCode: r.exitCode,
        signal: r.signal,
        timeMs: Math.min(r.timeMs, req.timeLimitMs * 3),
        memoryKb: r.memoryKb,
      });
      if (req.stopOnFirstFailure && status !== "OK") stop = true;
    }
    return { compile, tests, sandbox: config.unsafeLocal ? "unsafe-local" : "container" };
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}
