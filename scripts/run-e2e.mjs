// End-to-end test runner. Starts a completely isolated environment —
// fresh PostgreSQL (embedded), migrations, Super Admin bootstrap, a Judge Worker
// and a Next.js server on separate ports — runs the HTTP test-suite against it,
// then tears everything down. The development database is never touched.
//
//   npm run test:all            (unit tests + end-to-end tests)
//   E2E_KEEP=1 npm run test:all (keep the e2e database directory for inspection)
import EmbeddedPostgres from "embedded-postgres";
import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import net from "node:net";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
/** Ask the OS for a free TCP port, so leftovers from an aborted run can never collide. */
const freePort = () =>
  new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
const PG_PORT = await freePort();
const WEB_PORT = await freePort();
const WORKER_PORT = await freePort();
const dataDir = path.join(root, ".data", `e2e-${Date.now()}`);
const pgPassword = randomBytes(12).toString("hex");
const DATABASE_URL = `postgresql://postgres:${pgPassword}@localhost:${PG_PORT}/dalaoqu_e2e`;

// reuse toolchain paths from the developer's .env (g++ / python locations), nothing else
const devEnv = existsSync(path.join(root, ".env"))
  ? Object.fromEntries(
      readFileSync(path.join(root, ".env"), "utf8")
        .split(/\r?\n/)
        .filter((l) => /^(JUDGE_GPP_PATH|JUDGE_PYTHON_PATH)=/.test(l))
        .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]),
    )
  : {};

const secret = () => randomBytes(32).toString("base64url");
const env = {
  ...process.env,
  ...devEnv,
  NODE_ENV: "development",
  DATABASE_URL,
  DIRECT_URL: DATABASE_URL,
  SESSION_SECRET: secret(),
  NEXT_PUBLIC_APP_URL: `http://localhost:${WEB_PORT}`,
  SUPER_ADMIN_EMAIL: "e2e-owner@dalaoqu.test",
  SUPER_ADMIN_INITIAL_PASSWORD: `E2e-${secret().slice(0, 16)}-9`,
  JUDGE_WORKER_URL: `http://localhost:${WORKER_PORT}`,
  JUDGE_WORKER_SECRET: secret(),
  JUDGE_PORT: String(WORKER_PORT),
  JUDGE_UNSAFE_LOCAL_MODE: "true",
  JUDGE_CONCURRENCY: "3",
  GEMINI_API_KEY: "", // the suite verifies the "AI unavailable" fallback
  NEXT_DIST_DIR: ".next-e2e",
  SMTP_URL: "",
};

const children = [];
function start(name, cmd, args, cwd) {
  const child = spawn(cmd, args, { cwd, env, stdio: ["ignore", "pipe", "pipe"], shell: process.platform === "win32" });
  const log = [];
  child.stdout.on("data", (d) => log.push(String(d)));
  child.stderr.on("data", (d) => log.push(String(d)));
  children.push({ name, child, log });
  return { child, log };
}
function run(cmd, args, cwd = root) {
  const r = spawnSync(cmd, args, { cwd, env, stdio: "pipe", shell: process.platform === "win32", encoding: "utf8" });
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(" ")} failed:\n${r.stdout}\n${r.stderr}`);
  return r.stdout;
}
async function waitFor(url, label, timeoutMs = 240_000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    try {
      const r = await fetch(url);
      if (r.status < 500) return;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error(`${label} did not start in time`);
}
function killTree(child) {
  if (!child.pid) return;
  if (process.platform === "win32") spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" });
  else child.kill("SIGTERM");
}

const pg = new EmbeddedPostgres({ databaseDir: dataDir, user: "postgres", password: pgPassword, port: PG_PORT, persistent: true, initdbFlags: ["--encoding=UTF8", "--locale-provider=builtin", "--builtin-locale=C.UTF-8"], onLog: () => {} });

/** Graceful shutdown with pg_ctl (embedded-postgres' own stop() force-kills on Windows and can orphan the postmaster). */
function pgCtlStop() {
  const pkg = `@embedded-postgres/${process.platform === "win32" ? "windows" : process.platform}-${process.arch}`;
  let pkgDir = path.join(root, "node_modules", pkg);
  if (!existsSync(pkgDir)) {
    try {
      // package.json is not exported; resolve the entry point and walk up to the package root
      let d = path.dirname(createRequire(import.meta.url).resolve(pkg));
      while (!existsSync(path.join(d, "native")) && path.dirname(d) !== d) d = path.dirname(d);
      pkgDir = d;
    } catch {
      return false;
    }
  }
  const bin = path.join(pkgDir, "native", "bin", process.platform === "win32" ? "pg_ctl.exe" : "pg_ctl");
  if (!existsSync(bin)) return false;
  const r = spawnSync(bin, ["stop", "-D", dataDir, "-m", "fast", "-w", "-t", "30"], { stdio: "pipe", encoding: "utf8" });
  if (r.status !== 0) console.error("[e2e] pg_ctl stop:", (r.stderr || r.stdout).trim());
  return r.status === 0;
}
let exitCode = 1;
try {
  console.log("[e2e] unit tests");
  const unit = spawnSync("npx", ["vitest", "run", "--config", "tests/vitest.unit.config.ts"], { cwd: root, env, stdio: "inherit", shell: process.platform === "win32" });
  if (unit.status !== 0) throw new Error("unit tests failed");

  console.log("[e2e] starting isolated PostgreSQL");
  await pg.initialise();
  await pg.start();
  await pg.createDatabase("dalaoqu_e2e");
  console.log("[e2e] applying migrations");
  run("npx", ["prisma", "migrate", "deploy", "--schema", "packages/database/prisma/schema.prisma"]);
  console.log("[e2e] bootstrapping Super Admin (twice: the second run must refuse)");
  run("npx", ["tsx", "scripts/bootstrap-super-admin.ts"]);
  const second = run("npx", ["tsx", "scripts/bootstrap-super-admin.ts"]);
  if (!/already exists/i.test(second)) throw new Error("second bootstrap did not refuse");

  console.log("[e2e] starting Judge Worker and Next.js");
  const worker = start("worker", "node", ["--import", "tsx", "src/server.ts"], path.join(root, "apps/judge-worker"));
  writeFileSync(path.join(dataDir, "..", "e2e-worker.pid"), String(worker.child.pid));
  start("web", "npx", ["next", "dev", "-p", String(WEB_PORT)], path.join(root, "apps/web"));
  await waitFor(`http://localhost:${WORKER_PORT}/health`, "worker");
  await waitFor(`http://localhost:${WEB_PORT}/api/v1/auth/me`, "web");
  // warm up route compilation so the first tests don't time out
  await fetch(`http://localhost:${WEB_PORT}/login`).catch(() => {});

  console.log("[e2e] running HTTP test-suite");
  const res = spawnSync("npx", ["vitest", "run", "--config", "tests/vitest.e2e.config.ts"], {
    cwd: root,
    env: { ...env, E2E_BASE_URL: `http://localhost:${WEB_PORT}`, E2E_WORKER_PID: String(worker.child.pid) },
    stdio: "inherit",
    shell: process.platform === "win32",
  });
  exitCode = res.status ?? 1;
} catch (e) {
  console.error("[e2e] error:", e.message);
  for (const c of children) console.error(`--- ${c.name} log (tail) ---\n${c.log.join("").slice(-4000)}`);
} finally {
  for (const c of children) killTree(c.child);
  if (existsSync(path.join(dataDir, "postmaster.pid"))) pgCtlStop();
  await pg.stop().catch(() => {});
  if (!process.env.E2E_KEEP) {
    try {
      rmSync(dataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
    } catch (e) {
      console.error(`[e2e] could not remove ${dataDir}: ${e.message}`);
    }
  }
  rmSync(path.join(dataDir, "..", "e2e-worker.pid"), { force: true });
}
process.exit(exitCode);
