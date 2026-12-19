// Starts a real, project-local PostgreSQL server for development and tests
// (uses the embedded-postgres binaries; data lives in .data/postgres).
// Production uses Neon (or any PostgreSQL) via DATABASE_URL instead.
//
//   npm run db:local            -> port 54329, database "dalaoqu"
//   LOCAL_PG_PORT=54330 LOCAL_PG_DB=dalaoqu_test npm run db:local
import EmbeddedPostgres from "embedded-postgres";
import { existsSync } from "node:fs";
import path from "node:path";

const port = Number(process.env.LOCAL_PG_PORT ?? 54329);
const dbName = process.env.LOCAL_PG_DB ?? "dalaoqu";
const dataDir = path.resolve(process.env.LOCAL_PG_DIR ?? `.data/postgres-${port}`);
const password = process.env.LOCAL_PG_PASSWORD ?? "dalaoqu_local_dev";

const pg = new EmbeddedPostgres({
  databaseDir: dataDir,
  user: "postgres",
  password,
  port,
  persistent: true,
  // builtin C.UTF-8 (PostgreSQL 17+): Unicode-aware lower()/ILIKE, e.g. for Cyrillic names
  initdbFlags: ["--encoding=UTF8", "--locale-provider=builtin", "--builtin-locale=C.UTF-8"],
  onLog: () => {},
});

const fresh = !existsSync(path.join(dataDir, "PG_VERSION"));
if (fresh) await pg.initialise();
await pg.start();
try {
  await pg.createDatabase(dbName);
} catch {
  /* already exists */
}
console.log(`[local-db] PostgreSQL ready: postgresql://postgres:${password}@localhost:${port}/${dbName}`);
console.log("[local-db] Press Ctrl+C to stop.");

const stop = async () => {
  await pg.stop();
  process.exit(0);
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
setInterval(() => {}, 1 << 30);
