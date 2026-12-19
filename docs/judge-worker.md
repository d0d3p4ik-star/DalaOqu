# Judge Worker

`apps/judge-worker` is a small Node.js HTTP service that compiles and runs untrusted C++/Python code.
It is the **only** place student code is executed — never in the browser, the Next.js process or
Vercel functions. It reports raw execution data; the web backend decides verdicts, attempts and points.

## API (HMAC-authenticated)

| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/health` | none | `{ status, version, queueLength, running, concurrency, sandbox, languages }` |
| POST | `/internal/v1/jobs` | HMAC | Enqueue a job. 202 accepted · 409 duplicate job id (idempotent) · 422 invalid · 503 queue full |
| GET | `/internal/v1/jobs/{jobId}` | HMAC | `{ state: queued|running|done|failed|cancelled, compile, tests[] }` · 404 unknown |
| POST | `/internal/v1/jobs/{jobId}/cancel` | HMAC | Cancel a queued/running job |

**Signature:** headers `x-dala-timestamp` (ms) and
`x-dala-signature = hex(HMAC-SHA256(JUDGE_WORKER_SECRET, METHOD + "\n" + PATH + "\n" + TIMESTAMP + "\n" + BODY))`.
Requests older/newer than 5 minutes are rejected; comparison is constant-time.

**Job request** (validated with Zod, `packages/shared/src/judge-protocol.ts`):
`jobId` (`[A-Za-z0-9_-]{1,64}`), `language` (`CPP`|`PYTHON`), `source` (≤ 64 KB), `tests[]` (≤ 100,
each input ≤ 2 MB, total ≤ 16 MB), `timeLimitMs` (250–10000), `memoryLimitMb` (32–1024),
`outputLimitKb` (≤ 1024), `stopOnFirstFailure`. Body limit 24 MB.

**Per-test result:** `status` (`OK`, `RUNTIME_ERROR`, `TIME_LIMIT`, `MEMORY_LIMIT`, `OUTPUT_LIMIT`,
`SKIPPED`), `stdout`/`stderr` (truncated to 64 KB), `exitCode`, `signal`, `timeMs`, `memoryKb`.
The worker never sees expected outputs and never computes points.

## Web ↔ worker flow

The web app has no background process (it can run on serverless):

1. A submission/run creates a `JudgeJob` row in PostgreSQL and is dispatched immediately.
2. Whenever someone polls (student status, teacher monitor), pending jobs are **reconciled**:
   queued jobs are (re)dispatched with exponential back-off; dispatched ones are polled.
3. If the worker restarted and forgot a job (404), it is re-queued — job ids are idempotent.
4. On completion the web backend compares outputs with the private expected outputs, applies the
   verdict and scoring inside a transaction (row lock on the participant's problem state) and stores
   only metadata for graded submissions (no program output on hidden tests).
5. Infrastructure failures (`INTERNAL_ERROR`) refund the attempt. Jobs that cannot be dispatched stay
   queued while the worker is unavailable (`lastError = JUDGE_UNAVAILABLE`), up to a deadline.

## Isolation (container mode)

Run the provided image (`apps/judge-worker/Dockerfile`) with the settings in `docker-compose.yml`:

* read-only root filesystem, `tmpfs` work directory, `no-new-privileges`, `pids_limit`, memory and CPU limits;
* **all capabilities dropped** except `CHOWN, DAC_OVERRIDE, FOWNER, SETUID, SETGID, KILL`, which the
  supervisor needs to hand each job to an unprivileged user;
* every concurrent job slot runs as its **own UID** (`20000 + slot`) in a private `0700` directory, so a
  judged program cannot read the supervisor's environment (`JUDGE_WORKER_SECRET`) or other jobs' files;
* kernel rlimits via `prlimit`: CPU seconds, address space, processes (`--nproc`), file size, open files,
  no core dumps; wall-clock timeout and output cap enforced by the supervisor;
* peak memory and CPU time measured with `/usr/bin/time`; process groups are killed on timeout;
* judged programs get a minimal environment (`PATH`, `LANG`, `HOME`) — no secrets.

### Remaining risks (be honest about them)

* A container is **not** a virtual machine. Kernel vulnerabilities could allow escapes. For high-stakes
  exams run the worker on a dedicated VM/host, consider gVisor (`runsc`) or Firecracker, and keep the
  kernel patched.
* Network: judged programs can open sockets unless egress is blocked. Run the worker on a network
  without internet access (Docker `internal: true` network or host firewall) and do not place it next to
  sensitive services. Optional `JUDGE_NET_ISOLATION=unshare` wraps programs in a new network namespace
  where the runtime permits unprivileged user namespaces (Docker's default seccomp profile does not).
* Timing is measured on shared hardware; keep `JUDGE_CONCURRENCY` ≤ available CPU cores.

### Unsafe local mode (development only)

`JUDGE_UNSAFE_LOCAL_MODE=true` runs code as a plain child process with only a wall-clock timeout and an
output cap, using the host's `g++`/`python` (`JUDGE_GPP_PATH`, `JUDGE_PYTHON_PATH`). **This is not a
sandbox.** The worker refuses this mode when `NODE_ENV=production`, and `/health` reports
`sandbox: "unsafe-local"` (shown as a warning badge to teachers).

## Configuration

| Variable | Default | Meaning |
|---|---|---|
| `JUDGE_WORKER_SECRET` | — (required, ≥ 32 chars) | Shared HMAC secret (same value in the web app) |
| `JUDGE_PORT` | 4100 | Listen port |
| `JUDGE_CONCURRENCY` | 2 | Parallel jobs (1–16) |
| `JUDGE_MAX_QUEUE` | 500 | Queue capacity (503 when full) |
| `JUDGE_WORK_DIR` | `$TMPDIR/dalaoqu-judge` | Temporary job directories (deleted after each job) |
| `JUDGE_GPP_PATH` / `JUDGE_PYTHON_PATH` | `g++` / `python3` | Toolchain paths |
| `JUDGE_SANDBOX_UID_BASE` | 20000 | First sandbox UID (the image creates 16 users) |
| `JUDGE_UNSAFE_LOCAL_MODE` | false | Development mode without isolation |
| `JUDGE_NET_ISOLATION` | — | `unshare` to run programs in a new network namespace |

## Build and run

```bash
docker build -f apps/judge-worker/Dockerfile -t dalaoqu-judge .
docker compose up -d judge-worker          # uses .env for JUDGE_WORKER_SECRET
curl http://127.0.0.1:4100/health
```

Without Docker (development): `npm run dev:worker` with `JUDGE_UNSAFE_LOCAL_MODE=true`.
