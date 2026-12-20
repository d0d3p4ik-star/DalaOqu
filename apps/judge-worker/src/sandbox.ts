import { spawn, spawnSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { config } from "./config";

export interface RunLimits {
  /** CPU time limit for the program (ms). */
  timeLimitMs: number;
  /** Address-space / RSS limit (MB). */
  memoryLimitMb: number;
  outputLimitBytes: number;
  /** Extra virtual memory headroom (interpreters reserve more address space than they use). */
  addressSpaceExtraMb?: number;
  maxProcesses?: number;
}

export interface RunResult {
  stdout: string;
  stderr: string;
  exitCode: number | null;
  signal: string | null;
  timeMs: number;
  memoryKb: number | null;
  timedOut: boolean;
  outputExceeded: boolean;
}

const STDERR_CAP = 64 * 1024;

/**
 * PATH for child processes. In the container it is a fixed system path. In
 * unsafe local mode the compiler's own directory is prepended so programs
 * built with a non-default toolchain (e.g. MinGW on Windows) find its runtime DLLs.
 */
function localPath(): string {
  if (!config.unsafeLocal) return "/usr/local/bin:/usr/bin:/bin";
  const sep = process.platform === "win32" ? ";" : ":";
  const gppDir = path.isAbsolute(config.gpp) ? path.dirname(config.gpp) : null;
  return [gppDir, process.env.PATH ?? process.env.Path].filter(Boolean).join(sep);
}

/**
 * Execute one program with resource limits.
 *
 * Container mode (Linux, inside the hardened Docker image):
 *   prlimit --as/--cpu/--nproc/--fsize/--nofile  → kernel-enforced rlimits
 *   /usr/bin/time -f "%M %U %S"                    → peak RSS + CPU time
 *   optional `unshare -rn`                         → no network namespace
 *   the container itself runs as an unprivileged user with a read-only root
 *   filesystem, tmpfs work dir, dropped capabilities and no-new-privileges.
 *
 * Unsafe local mode: plain child process + wall-clock timeout. Development only.
 */
/**
 * Kill every process owned by a sandbox UID. Runs `kill -9 -1` as that UID: it can
 * only signal processes of the same user, i.e. exactly the leftovers of this slot.
 */
export function reapSandboxUser(identity: { uid: number; gid: number }): void {
  try {
    spawnSync("/bin/sh", ["-c", "kill -9 -1 2>/dev/null; exit 0"], { uid: identity.uid, gid: identity.gid, stdio: "ignore", timeout: 5000 });
  } catch {
    /* nothing to reap */
  }
}

export async function runProcess(
  cmd: string,
  args: string[],
  opts: { cwd: string; stdin: string; limits: RunLimits; metaFile?: string; identity?: { uid: number; gid: number } },
): Promise<RunResult> {
  const { limits } = opts;
  const wallLimitMs = limits.timeLimitMs * 2 + 1000;
  let file = cmd;
  let argv = args;

  if (!config.unsafeLocal) {
    const asMb = limits.memoryLimitMb + (limits.addressSpaceExtraMb ?? 64);
    const cpuSec = Math.ceil(limits.timeLimitMs / 1000) + 1;
    const prefix = [
      "prlimit",
      `--as=${asMb * 1024 * 1024}`,
      `--cpu=${cpuSec}`,
      `--nproc=${limits.maxProcesses ?? 64}`,
      `--fsize=${16 * 1024 * 1024}`,
      "--nofile=64",
      "--core=0",
      "--",
      "/usr/bin/time",
      "-f",
      "%M %U %S",
      "-o",
      opts.metaFile ?? path.join(opts.cwd, ".meta"),
      cmd,
      ...args,
    ];
    if (config.netIsolation) prefix.unshift("unshare", "-rn");
    file = prefix[0]!;
    argv = prefix.slice(1);
  }

  return new Promise((resolve) => {
    const started = process.hrtime.bigint();
    const child = spawn(file, argv, {
      cwd: opts.cwd,
      env: {
        PATH: localPath(),
        LANG: "C.UTF-8",
        HOME: opts.cwd,
        PYTHONIOENCODING: "utf-8",
        ...(process.platform === "win32" ? { SYSTEMROOT: process.env.SYSTEMROOT ?? "C:\\Windows" } : {}),
      },
      detached: process.platform !== "win32",
      ...(opts.identity ? { uid: opts.identity.uid, gid: opts.identity.gid } : {}),
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
    });

    const out: Buffer[] = [];
    const err: Buffer[] = [];
    let outLen = 0;
    let errLen = 0;
    let outputExceeded = false;
    let timedOut = false;
    let settled = false;

    const kill = () => {
      try {
        if (process.platform !== "win32" && child.pid) process.kill(-child.pid, "SIGKILL");
        else child.kill("SIGKILL");
      } catch {
        /* already gone */
      }
    };

    const timer = setTimeout(() => {
      timedOut = true;
      kill();
    }, wallLimitMs);

    child.stdout.on("data", (chunk: Buffer) => {
      outLen += chunk.length;
      if (outLen > limits.outputLimitBytes) {
        outputExceeded = true;
        kill();
        return;
      }
      out.push(chunk);
    });
    child.stderr.on("data", (chunk: Buffer) => {
      if (errLen < STDERR_CAP) err.push(chunk.subarray(0, STDERR_CAP - errLen));
      errLen += chunk.length;
    });
    child.stdin.on("error", () => {}); // EPIPE when the program exits without reading input
    child.stdin.end(opts.stdin);

    const finish = async (code: number | null, signal: NodeJS.Signals | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      // Programs may leave background processes (fork, setsid, daemons). Remove every
      // process of this job's sandbox user so nothing outlives the run or touches the
      // next job's files; then the whole process group as a fallback.
      if (opts.identity) reapSandboxUser(opts.identity);
      kill();
      const wallMs = Number((process.hrtime.bigint() - started) / 1_000_000n);
      let memoryKb: number | null = null;
      let cpuMs: number | null = null;
      if (!config.unsafeLocal) {
        try {
          const meta = (await readFile(opts.metaFile ?? path.join(opts.cwd, ".meta"), "utf8")).trim().split(/\s+/).slice(-3);
          memoryKb = Number(meta[0]) || null;
          cpuMs = Math.round((Number(meta[1]) + Number(meta[2])) * 1000);
          if (Number.isNaN(cpuMs)) cpuMs = null;
        } catch {
          /* killed before time wrote its report */
        }
      }
      let stderr = Buffer.concat(err).toString("utf8");
      // /usr/bin/time prints "Command exited with non-zero status" / "Command terminated by signal" into its -o file, not stderr
      stderr = stderr.replace(/^Command (exited|terminated).*$/gm, "").trimEnd();
      resolve({
        stdout: Buffer.concat(out).toString("utf8"),
        stderr,
        exitCode: code,
        signal: signal ?? null,
        timeMs: cpuMs ?? wallMs,
        memoryKb,
        timedOut,
        outputExceeded,
      });
    };
    child.on("error", (e) => {
      err.push(Buffer.from(String(e.message)));
      void finish(null, null);
    });
    // When the main process exits, background children may still hold stdout open and
    // delay "close": remove them right away so the run ends with its main process.
    child.on("exit", () => {
      setTimeout(() => {
        if (settled) return;
        if (opts.identity) reapSandboxUser(opts.identity);
        kill();
      }, 100);
    });
    child.on("close", (code, signal) => void finish(code, signal));
  });
}
