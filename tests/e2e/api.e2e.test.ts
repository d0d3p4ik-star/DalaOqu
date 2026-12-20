/**
 * End-to-end HTTP tests against an isolated stack started by scripts/run-e2e.mjs
 * (fresh PostgreSQL + Judge Worker + Next.js). Tests run in order and share state.
 */
import { spawn, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@dalaoqu/database";
import { Client, uid, until } from "./helpers";

const ADMIN_EMAIL = process.env.SUPER_ADMIN_EMAIL!;
const ADMIN_INITIAL = process.env.SUPER_ADMIN_INITIAL_PASSWORD!;
const ADMIN_NEW = `Owner-${uid()}-77`;
const PASS = (n: string) => `Teacher-${n}-pass-2026`;

const admin = new Client("admin");
const tA = new Client("teacherA");
const tB = new Client("teacherB");
const tB2 = new Client("teacherB2");
let s1 = new Client("student1");
const s2 = new Client("student2");

const st: Record<string, any> = {};
const st_p1 = () => st.p1;

const HIDDEN_INPUT = "1000000 1\n";
const HIDDEN_OUTPUT = "1000001\n";
const SECRET_NOTE = "SECRET-TEACHER-NOTE-" + uid();
const REF_PY = "a, b = map(int, input().split())\nprint(a + b)\n";

beforeAll(async () => {
  await prisma.$connect();
});
afterAll(async () => {
  await prisma.$disconnect();
});

async function verdictOf(c: Client, id: string) {
  const r = await until(
    () => c.get(`submissions/${id}/status`),
    (x) => x.status === 200 && x.body.data.verdict !== "PENDING",
  );
  return r.body.data;
}

// ───────────────────────────── authentication ─────────────────────────────
describe("authentication & Super Admin", () => {
  it("rejects unauthenticated access to admin APIs", async () => {
    expect((await new Client().get("admin/overview")).status).toBe(401);
  });
  it("rejects mutations without the CSRF header", async () => {
    const r = await new Client().req("POST", "auth/login", { identifier: "x", password: "y" }, { csrf: false });
    expect(r.status).toBe(403);
    expect(r.body.error.code).toBe("CSRF_FAILED");
  });
  it("rejects wrong passwords with a uniform error", async () => {
    const r = await new Client().post("auth/login", { identifier: ADMIN_EMAIL, password: "wrong-password-1" });
    expect(r.status).toBe(401);
    expect(r.body.error.code).toBe("INVALID_CREDENTIALS");
  });
  it("Super Admin login requires a password change first", async () => {
    const r = await admin.post("auth/login", { identifier: ADMIN_EMAIL, password: ADMIN_INITIAL });
    expect(r.status).toBe(200);
    expect(r.body.data.role).toBe("SUPER_ADMIN");
    expect(r.body.data.mustChangePassword).toBe(true);
    const blocked = await admin.get("admin/overview");
    expect(blocked.status).toBe(403);
    expect(blocked.body.error.code).toBe("PASSWORD_CHANGE_REQUIRED");
    const ch = await admin.post("auth/password/change", { currentPassword: ADMIN_INITIAL, newPassword: ADMIN_NEW, newPasswordConfirm: ADMIN_NEW });
    expect(ch.status).toBe(200);
    expect((await admin.get("admin/overview")).status).toBe(200);
  });
  it("database refuses a second Super Admin", async () => {
    await expect(
      prisma.user.create({ data: { email: `x-${uid()}@t.test`, username: `x${uid()}`, fullName: "Second", passwordHash: "x", role: "SUPER_ADMIN" } }),
    ).rejects.toThrow();
  });
  it("audit log is append-only", async () => {
    expect(await prisma.adminAuditLog.count()).toBeGreaterThan(0);
    await expect(prisma.adminAuditLog.updateMany({ data: { action: "tampered" } })).rejects.toThrow();
    await expect(prisma.adminAuditLog.deleteMany({})).rejects.toThrow();
  });
  it("audit log never contains raw passwords", async () => {
    const rows = await prisma.adminAuditLog.findMany();
    const blob = JSON.stringify(rows);
    expect(blob).not.toContain(ADMIN_NEW);
    expect(blob).not.toContain(ADMIN_INITIAL);
  });
});

// ───────────────────────────── schools & keys ─────────────────────────────
describe("schools, access keys and teacher registration", () => {
  it("creates two schools", async () => {
    for (const k of ["A", "B"]) {
      const r = await admin.post("admin/schools", { name: `School ${k} ${uid()}`, slug: `school-${k.toLowerCase()}-${uid()}`, city: "Astana", country: "Kazakhstan", contactEmail: `${k}@school.test` });
      expect(r.status).toBe(201);
      st[`school${k}`] = r.body.data.id;
    }
  });
  async function keys(type: string, schoolId: string, extra: object = {}) {
    const r = await admin.post("admin/access-keys", { type, schoolId, ...extra });
    expect(r.status).toBe(201);
    return r.body.data.keys[0];
  }
  it("generates keys; the Super Admin can view them again, never the hash", async () => {
    st.schA = await keys("SCHOOL_ACCESS", st.schoolA, { maxActivations: null });
    st.invA = await keys("TEACHER_INVITATION", st.schoolA);
    st.invA2 = await keys("TEACHER_INVITATION", st.schoolA);
    st.schB = await keys("SCHOOL_ACCESS", st.schoolB, { maxActivations: null });
    st.invBmulti = await keys("TEACHER_INVITATION", st.schoolB, { maxActivations: 2 });
    st.revoked = await keys("TEACHER_INVITATION", st.schoolA);
    st.expired = await keys("TEACHER_INVITATION", st.schoolA);
    expect(st.schA.rawKey).toMatch(/^DALA-SCH-/);
    expect(st.invA.rawKey).toMatch(/^DALA-TCH-/);
    const list = await admin.get(`admin/access-keys?schoolId=${st.schoolA}`);
    const blob = JSON.stringify(list.body);
    expect(list.body.data.items.find((k: any) => k.id === st.schA.id).rawKey).toBe(st.schA.rawKey);
    expect(blob).not.toMatch(/keyHash|keyCiphertext/);
    // teachers never see keys
    expect((await new Client().get(`admin/access-keys`)).status).toBe(401);
    // permanent deletion
    const extra = await keys("TEACHER_INVITATION", st.schoolA);
    expect((await admin.del(`admin/access-keys/${extra.id}`)).status).toBe(204);
    expect(await prisma.accessKey.findUnique({ where: { id: extra.id } })).toBeNull();
    expect(await prisma.adminAuditLog.count({ where: { action: "key.deleted", targetId: extra.id } })).toBe(1);
    expect((await admin.post(`admin/access-keys/${st.revoked.id}/revoke`)).status).toBe(200);
    await prisma.accessKey.update({ where: { id: st.expired.id }, data: { expiresAt: new Date(Date.now() - 60_000) } });
  });
  const reg = (c: Client, n: string, schoolKey: string, invitationKey: string) =>
    c.post("auth/register/teacher", { fullName: `Teacher ${n}`, email: `${n}-${st.run ??= uid()}@teacher.test`, username: `t_${n}_${st.run}`, password: PASS(n), passwordConfirm: PASS(n), schoolKey, invitationKey });

  it("registers a teacher with valid keys", async () => {
    const r = await reg(tA, "a1", st.schA.rawKey, st.invA.rawKey);
    expect(r.status).toBe(201);
    expect((await tA.get("auth/me")).body.data.user.role).toBe("TEACHER");
  });
  it("single-use invitation cannot be reused", async () => {
    const r = await reg(new Client(), "a9", st.schA.rawKey, st.invA.rawKey);
    expect(r.status).toBe(422);
    expect(r.body.error.code).toBe("INVALID_INVITATION_KEY");
  });
  it("invalid school key", async () => {
    const r = await reg(new Client(), "a8", "DALA-SCH-AAAA-BBBB-CCCC-DDDD", st.invA2.rawKey);
    expect(r.body.error.code).toBe("INVALID_SCHOOL_KEY");
  });
  it("keys of different schools", async () => {
    const r = await reg(new Client(), "a7", st.schB.rawKey, st.invA2.rawKey);
    expect(r.body.error.code).toBe("KEY_SCHOOL_MISMATCH");
  });
  it("revoked and expired invitations", async () => {
    expect((await reg(new Client(), "a6", st.schA.rawKey, st.revoked.rawKey)).body.error.code).toBe("INVALID_INVITATION_KEY");
    expect((await reg(new Client(), "a5", st.schA.rawKey, st.expired.rawKey)).body.error.code).toBe("INVALID_INVITATION_KEY");
  });
  it("multi-use invitation respects its activation limit", async () => {
    expect((await reg(tB, "b1", st.schB.rawKey, st.invBmulti.rawKey)).status).toBe(201);
    expect((await reg(tB2, "b2", st.schB.rawKey, st.invBmulti.rawKey)).status).toBe(201);
    const third = await reg(new Client(), "b3", st.schB.rawKey, st.invBmulti.rawKey);
    expect(third.body.error.code).toBe("INVALID_INVITATION_KEY");
    const k = await prisma.accessKey.findUniqueOrThrow({ where: { id: st.invBmulti.id } });
    expect(k.activations).toBe(2);
  });
  it("teachers can log in", async () => {
    const c = new Client();
    const r = await c.post("auth/login", { identifier: `t_a1_${st.run}`, password: PASS("a1") });
    expect(r.status).toBe(200);
    expect(r.body.data.redirect).toBe("/teacher");
  });
});

// ───────────────────────────── teacher content ─────────────────────────────
describe("classes, problems and assessments", () => {
  it("creates a class and imports a CSV with validation preview", async () => {
    const c = await tA.post("classes", { name: `9A-${uid()}`, gradeLevel: "9" });
    expect(c.status).toBe(201);
    st.classA = c.body.data.id;
    const bad = "ФИО;Код;Email\nИванов Иван;S-001;ivan@example.test\nX;S-002;not-an-email\n";
    const preview = await tA.post("classes/import", { classId: st.classA, csv: bad });
    expect(preview.status).toBe(200);
    expect(preview.body.data.committed).toBe(false);
    expect(preview.body.data.invalidCount).toBe(1);
    expect((await tA.post("classes/import", { classId: st.classA, csv: bad, commit: true })).status).toBe(422);
    const good = "ФИО;Код;Email\nИванов Иван;S-001;ivan@example.test\nСериков Арман;S-002;\n";
    const commit = await tA.post("classes/import", { classId: st.classA, csv: good, commit: true, createAccounts: true });
    expect(commit.status).toBe(200);
    expect(commit.body.data.added).toBe(2);
    expect(commit.body.data.credentials).toHaveLength(2);
    st.studentCred = commit.body.data.credentials[0];
    const detail = await tA.get(`classes/${st.classA}`);
    expect(detail.body.data.students).toHaveLength(2);
  });

  const problem = (title: string, extra: object = {}) => ({
    title,
    statement: "Даны два целых числа a и b. Выведите их сумму.",
    inputFormat: "a b",
    outputFormat: "a+b",
    constraints: "|a|,|b| ≤ 10^9",
    difficulty: "EASY",
    topic: "arithmetic",
    timeLimitMs: 2000,
    memoryLimitMb: 256,
    points: 3,
    referenceSolution: REF_PY,
    referenceLanguage: "PYTHON",
    teacherNotes: SECRET_NOTE,
    solutionNotes: "Read two numbers and print the sum.",
    tests: [
      { input: "2 3\n", expectedOutput: "5\n", isSample: true },
      { input: "10 20\n", expectedOutput: "30\n" },
      { input: "-5 5\n", expectedOutput: "0\n" },
      { input: HIDDEN_INPUT, expectedOutput: HIDDEN_OUTPUT },
    ],
    ...extra,
  });

  it("creates problems and validates the reference solution on the judge (Python and C++)", async () => {
    const p1 = await tA.post("problems", problem("Sum"));
    expect(p1.status).toBe(201);
    st.p1 = p1.body.data.id;
    const p2 = await tA.post("problems", {
      ...problem("Square"),
      statement: "Дано n. Выведите n*n.",
      referenceSolution: "#include <iostream>\nint main(){long long n;std::cin>>n;std::cout<<n*n<<\"\\n\";}\n",
      referenceLanguage: "CPP",
      tests: [
        { input: "3\n", expectedOutput: "9\n", isSample: true },
        { input: "12\n", expectedOutput: "144\n" },
        { input: "100000\n", expectedOutput: "10000000000\n" },
      ],
    });
    st.p2 = p2.body.data.id;
    for (const id of [st.p1, st.p2]) {
      const start = await tA.post(`problems/${id}/test-reference-solution`);
      expect(start.status).toBe(200);
      const done = await until(
        () => tA.get(`problems/${id}/test-reference-solution?jobId=${start.body.data.jobId}`),
        (r) => r.body.data?.state === "done" || r.body.data?.state === "failed",
      );
      expect(done.body.data.state).toBe("done");
      expect(done.body.data.passed).toBe(true);
    }
  });
  it("detects a wrong reference solution", async () => {
    const bad = await tA.post("problems", problem("Broken", { referenceSolution: "a, b = map(int, input().split())\nprint(a - b)\n" }));
    const start = await tA.post(`problems/${bad.body.data.id}/test-reference-solution`);
    const done = await until(
      () => tA.get(`problems/${bad.body.data.id}/test-reference-solution?jobId=${start.body.data.jobId}`),
      (r) => r.body.data?.state === "done",
    );
    expect(done.body.data.passed).toBe(false);
    expect(done.body.data.verdict).toBe("WRONG_ANSWER");
    const pub = await tA.post(`problems/${bad.body.data.id}/publish`);
    expect(pub.status).toBe(422);
    expect(pub.body.error.code).toBe("PROBLEM_NOT_READY");
  });
  it("publishes problems (teacher approval)", async () => {
    for (const id of [st.p1, st.p2]) expect((await tA.post(`problems/${id}/publish`)).status).toBe(200);
  });
  it("creates, edits, publishes and duplicates an assessment", async () => {
    const draft = await tA.post("assessments", {
      title: "Контрольная 1",
      language: "PYTHON",
      durationMinutes: 40,
      attemptsPerProblem: 3,
      classId: st.classA,
      problems: [
        { problemId: st.p1, position: 1, points: 3 },
        { problemId: st.p2, position: 2, points: 3 },
      ],
    });
    expect(draft.status).toBe(201);
    st.asmt = draft.body.data.id;
    expect(draft.body.data.maxScore).toBe(6);
    expect(draft.body.data.revealSolutions).toBe(false);
    expect(draft.body.data.leaderboard).toBe("HIDDEN");
    const edit = await tA.patch(`assessments/${st.asmt}`, { description: "Edited", durationMinutes: 30 });
    expect(edit.status).toBe(200);
    expect(edit.body.data.durationMinutes).toBe(30);
    expect((await tA.post(`assessments/${st.asmt}/publish`)).status).toBe(200);
    const dup = await tA.post(`assessments/${st.asmt}/duplicate`, {});
    expect(dup.status).toBe(201);
    expect(dup.body.data.status).toBe("DRAFT");
    const hist = await tA.get(`assessments/${st.asmt}/history`);
    expect(hist.body.data.map((h: any) => h.type)).toEqual(expect.arrayContaining(["assessment.created", "assessment.updated", "assessment.published"]));
  });
  it("persists to PostgreSQL", async () => {
    const a = await prisma.assessment.findUniqueOrThrow({ where: { id: st.asmt }, include: { problems: true } });
    expect(a.status).toBe("PUBLISHED");
    expect(a.problems).toHaveLength(2);
  });
});

// ───────────────────────────── tenant isolation ─────────────────────────────
describe("school isolation", () => {
  it("teacher of school B cannot see school A resources", async () => {
    for (const p of [`problems/${st.p1}`, `assessments/${st.asmt}`, `classes/${st.classA}`, `assessments/${st.asmt}/results`, `analytics/assessments/${st.asmt}`]) {
      const r = await tB.get(p);
      expect([403, 404]).toContain(r.status);
    }
    const list = await tB.get("problems");
    expect(JSON.stringify(list.body)).not.toContain(st.p1);
  });
  it("teacher of school B cannot modify school A resources", async () => {
    expect([403, 404]).toContain((await tB.patch(`problems/${st.p1}`, { title: "hacked" })).status);
    expect([403, 404]).toContain((await tB.del(`assessments/${st.asmt}`)).status);
  });
  it("teachers cannot use Super Admin APIs", async () => {
    expect((await tA.get("admin/schools")).status).toBe(403);
  });
});

// ───────────────────────────── examination ─────────────────────────────
describe("examination room, timer and submissions", () => {
  it("creates a room with a unique code", async () => {
    const r = await tA.post("rooms", { assessmentId: st.asmt });
    expect(r.status).toBe(201);
    expect(r.body.data.code).toMatch(/^DALA-\d{6}$/);
    st.room = r.body.data.id;
    st.code = r.body.data.code;
    expect((await tA.post("rooms", { assessmentId: st.asmt })).status).toBe(409); // one open room per assessment
  });
  it("public status by code", async () => {
    const r = await new Client().get(`rooms/${st.code}/status`);
    expect(r.status).toBe(200);
    expect(r.body.data.status).toBe("WAITING");
    expect(r.body.data.problemCount).toBe(2);
    expect(JSON.stringify(r.body)).not.toContain(HIDDEN_OUTPUT.trim());
  });
  it("students join before the start and wait", async () => {
    const j1 = await s1.post(`rooms/${st.code}/join`, { displayName: "Айгерим" });
    expect(j1.status).toBe(200);
    expect(j1.body.data.rejoinCode).toMatch(/^[A-Z0-9]{6}$/);
    st.s1 = j1.body.data;
    const j2 = await s2.post(`rooms/${st.code}/join`, { displayName: "Bekzat" });
    st.s2 = j2.body.data;
    const state = await s1.get("exam/state");
    expect(state.body.data.room.status).toBe("WAITING");
    expect(state.body.data.problems).toEqual([]);
    expect((await s1.get("exam/problems")).status).toBe(409);
  });
  it("students cannot control the timer or see teacher data", async () => {
    expect((await s1.post(`rooms/${st.room}/start`)).status).toBe(401);
    expect((await s1.get(`rooms/${st.room}/participants`)).status).toBe(401);
    expect((await s1.get("teacher/dashboard")).status).toBe(401);
  });
  it("teacher starts the exam; timer is server-authoritative", async () => {
    const r = await tA.post(`rooms/${st.room}/start`);
    expect(r.status).toBe(200);
    expect(r.body.data.status).toBe("RUNNING");
    const t = await s1.get(`rooms/${st.room}/timer`);
    expect(t.body.data.status).toBe("RUNNING");
    expect(t.body.data.remainingMs).toBeGreaterThan(29 * 60_000);
    expect(t.body.data.remainingMs).toBeLessThanOrEqual(30 * 60_000);
    expect(t.body.data.serverNow).toBeTruthy();
  });
  it("problem statements never contain hidden tests, reference solutions or notes", async () => {
    const r = await s1.get("exam/problems");
    expect(r.status).toBe(200);
    expect(r.body.data).toHaveLength(2);
    const blob = JSON.stringify(r.body);
    expect(blob).not.toContain("1000000 1");
    expect(blob).not.toContain("1000001");
    expect(blob).not.toContain(SECRET_NOTE);
    expect(blob).not.toContain("referenceSolution");
    expect(blob).not.toContain("print(a + b)");
    expect(r.body.data[0].examples.length).toBeGreaterThan(0);
    st.ap = Object.fromEntries(r.body.data.map((p: any) => [p.title, p.assessmentProblemId]));
  });
  it("custom run with own input", async () => {
    const r = await s1.post("submissions/run", { assessmentProblemId: st.ap.Sum, language: "PYTHON", source: REF_PY, stdin: "40 2\n" });
    expect(r.status).toBe(200);
    const done = await until(() => s1.get(`submissions/run/${r.body.data.jobId}`), (x) => x.body.data?.state === "done");
    expect(done.body.data.stdout.trim()).toBe("42");
  });
  it("WA → CE → AC gives 1 point; further submissions refused", async () => {
    const send = (source: string, key = uid() + uid()) =>
      s1.post("submissions/submit", { assessmentProblemId: st.ap.Sum, language: "PYTHON", source, idempotencyKey: key });
    const wa = await send("a, b = map(int, input().split())\nprint(a - b)\n");
    expect(wa.status).toBe(201);
    expect((await verdictOf(s1, wa.body.data.id)).verdict).toBe("WRONG_ANSWER");
    const ce = await send("print(\n");
    expect((await verdictOf(s1, ce.body.data.id)).verdict).toBe("COMPILATION_ERROR");
    const ac = await send(REF_PY);
    const v = await verdictOf(s1, ac.body.data.id);
    expect(v.verdict).toBe("ACCEPTED");
    expect(v.points).toBe(1);
    expect(v.attemptNumber).toBe(3);
    st.s1AcceptedId = ac.body.data.id;
    const again = await send(REF_PY);
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe("ALREADY_SOLVED");
  });
  it("first-attempt AC gives 3 points", async () => {
    const r = await s2.post("submissions/submit", { assessmentProblemId: st.ap.Sum, language: "PYTHON", source: REF_PY, idempotencyKey: uid() + uid() });
    const v = await verdictOf(s2, r.body.data.id);
    expect(v.points).toBe(3);
  });
  it("attempt limit is enforced server-side", async () => {
    const wrong = "n = int(input())\nprint(n)\n";
    for (let i = 0; i < 3; i++) {
      const r = await s2.post("submissions/submit", { assessmentProblemId: st.ap.Square, language: "PYTHON", source: wrong, idempotencyKey: uid() + uid() });
      expect(r.status).toBe(201);
      await verdictOf(s2, r.body.data.id);
    }
    const fourth = await s2.post("submissions/submit", { assessmentProblemId: st.ap.Square, language: "PYTHON", source: wrong, idempotencyKey: uid() + uid() });
    expect(fourth.status).toBe(409);
    expect(fourth.body.error.code).toBe("ATTEMPT_LIMIT_REACHED");
    const state = await s2.get("exam/state");
    expect(state.body.data.problems.find((p: any) => p.assessmentProblemId === st.ap.Square).attemptsLeft).toBe(0);
  });
  it("concurrent submissions create exactly one attempt; retries are idempotent", async () => {
    const src = "n = int(input())\nprint(n * n)\n";
    const keys = Array.from({ length: 5 }, () => uid() + uid());
    const results = await Promise.all(keys.map((k) => s1.post("submissions/submit", { assessmentProblemId: st.ap.Square, language: "PYTHON", source: src, idempotencyKey: k })));
    const createdOnes = results.filter((r) => r.status === 201);
    expect(createdOnes).toHaveLength(1);
    expect(results.filter((r) => r.status === 409).every((r) => r.body.error.code === "SUBMISSION_PENDING")).toBe(true);
    const winnerKey = keys[results.findIndex((r) => r.status === 201)]!;
    const retry = await s1.post("submissions/submit", { assessmentProblemId: st.ap.Square, language: "PYTHON", source: src, idempotencyKey: winnerKey });
    expect(retry.status).toBe(200);
    expect(retry.body.data.duplicate).toBe(true);
    expect(retry.body.data.id).toBe(createdOnes[0]!.body.data.id);
    const v = await verdictOf(s1, createdOnes[0]!.body.data.id);
    expect(v.verdict).toBe("ACCEPTED");
    expect(v.points).toBe(3);
    const count = await prisma.submission.count({ where: { participantId: st.s1.participantId, assessmentProblemId: st.ap.Square } });
    expect(count).toBe(1);
  });
  it("students only see their own submissions; teacher sees source", async () => {
    expect((await s2.get(`submissions/${st.s1AcceptedId}`)).status).toBe(404);
    expect((await tB.get(`submissions/${st.s1AcceptedId}`)).status).toBe(404);
    const own = await s1.get(`submissions/${st.s1AcceptedId}`);
    expect(own.body.data.view).toBe("student");
    expect(own.body.data.sourceCode).toBeUndefined();
    const t = await tA.get(`assessments/${st.asmt}/submissions/${st.s1AcceptedId}`);
    expect(t.status).toBe(200);
    expect(t.body.data.sourceCode).toBe(REF_PY);
    expect(t.body.data.tests.length).toBe(4);
  });
  it("live monitor lists submissions with filters", async () => {
    const all = await tA.get(`assessments/${st.asmt}/submissions?roomId=${st.room}`);
    expect(all.body.data.items.length).toBeGreaterThanOrEqual(8);
    const ac = await tA.get(`assessments/${st.asmt}/submissions?verdict=ACCEPTED`);
    expect(ac.body.data.items.every((s: any) => s.verdict === "ACCEPTED")).toBe(true);
    await tA.get(`rooms/${st.room}/participants`); // warm up the route (dev-mode compile)
    await s1.get("exam/state"); // the exam page polls this every 2.5 s (heartbeat)
    const parts = await tA.get(`rooms/${st.room}/participants`);
    const p1 = parts.body.data.participants.find((p: any) => p.id === st.s1.participantId);
    expect(p1.totalPoints).toBe(4);
    expect(p1.solved).toBe(2);
    expect(p1.online).toBe(true);
  });
  it("integrity events are recorded as observations", async () => {
    for (let i = 0; i < 3; i++) await s2.post("exam/violations", { type: "TAB_HIDDEN", durationMs: 1200 });
    const detail = await tA.get(`rooms/${st.room}/participants/${st.s2.participantId}`);
    expect(detail.body.data.violations).toHaveLength(3);
    expect(detail.body.data.flagged).toBe(true);
  });
  it("leaderboard is hidden from students by default", async () => {
    expect((await s1.get("exam/leaderboard")).status).toBe(403);
  });
  it("pause blocks submissions; resume restores the remaining time", async () => {
    expect((await tA.post(`rooms/${st.room}/pause`)).status).toBe(200);
    const paused = await s2.get("exam/state");
    expect(paused.body.data.room.status).toBe("PAUSED");
    const r = await s2.post("submissions/submit", { assessmentProblemId: st.ap.Square, language: "PYTHON", source: "print(1)", idempotencyKey: uid() + uid() });
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe("ROOM_NOT_RUNNING");
    expect((await tA.post(`rooms/${st.room}/pause`)).status).toBe(409); // invalid transition
    expect((await tA.post(`rooms/${st.room}/resume`)).status).toBe(200);
    expect((await s2.get("exam/state")).body.data.room.status).toBe("RUNNING");
  });
  it("reconnects from a new browser with the rejoin code", async () => {
    const fresh = new Client("student1-new-device");
    const r = await fresh.post(`rooms/${st.code}/join`, { displayName: "айгерим", rejoinCode: st.s1.rejoinCode });
    expect(r.status).toBe(200);
    expect(r.body.data.participantId).toBe(st.s1.participantId);
    expect(r.body.data.reconnected).toBe(true);
    expect((await s1.get("exam/state")).status).toBe(401); // old session token was rotated
    s1 = fresh;
    expect((await s1.get("exam/state")).body.data.totalPoints).toBe(4);
    const wrong = await new Client().post(`rooms/${st.code}/join`, { displayName: "Айгерим", rejoinCode: "ZZZZZZ" });
    expect(wrong.status).toBe(403);
  });
  it("teacher ends the exam; results are final", async () => {
    expect((await tA.post(`rooms/${st.room}/end`)).status).toBe(200);
    const res = await s1.get("exam/result");
    expect(res.status).toBe(200);
    expect(res.body.data.totalPoints).toBe(4);
    expect(res.body.data.maxPoints).toBe(6);
    expect(res.body.data.solvedCount).toBe(2);
    expect(res.body.data.solutionsRevealed).toBe(false);
    const blob = JSON.stringify(res.body);
    expect(blob).not.toContain("1000001");
    expect(blob).not.toContain("print(a + b)");
    expect(blob).not.toContain(SECRET_NOTE);
    expect(blob).not.toContain("solutionNotes");
    const late = await s2.post("submissions/submit", { assessmentProblemId: st.ap.Square, language: "PYTHON", source: "print(1)", idempotencyKey: uid() + uid() });
    expect(late.body.error.code).toBe("ROOM_CLOSED");
    expect((await new Client().post(`rooms/${st.code}/join`, { displayName: "Late" })).body.error.code).toBe("ROOM_CLOSED");
  });
  it("teacher results, ranking and CSV exports", async () => {
    const r = await tA.get(`assessments/${st.asmt}/results`);
    expect(r.body.data.rows[0].displayName).toBe("Айгерим");
    expect(r.body.data.summary.highest).toBe(4);
    const csv = await tA.get(`assessments/${st.asmt}/export`);
    expect(csv.headers.get("content-type")).toContain("text/csv");
    expect(csv.text).toContain("Айгерим");
    const subs = await tA.get(`assessments/${st.asmt}/submissions/export`);
    expect(subs.text).toContain("AC");
    expect(subs.text).toContain("WA");
    const an = await tA.get(`analytics/assessments/${st.asmt}`);
    expect(an.status).toBe(200);
    expect(an.body.data.problems).toHaveLength(2);
    expect(an.body.data.verdicts.ACCEPTED).toBeGreaterThan(0);
  });
});

describe("automatic ending at expiry", () => {
  it("expired timer ends the room and auto-submits drafts", async () => {
    const room = await tA.post("rooms", { assessmentId: st.asmt });
    st.room2 = room.body.data.id;
    const s3 = new Client("student3");
    await s3.post(`rooms/${room.body.data.code}/join`, { displayName: "Dana" });
    await tA.post(`rooms/${st.room2}/start`);
    const probs = await s3.get("exam/problems");
    const apSum = probs.body.data.find((p: any) => p.title === "Sum").assessmentProblemId;
    expect((await s3.put("exam/drafts", { assessmentProblemId: apSum, code: REF_PY })).status).toBe(200);
    // refresh recovery: the draft comes back with the statements
    expect((await s3.get("exam/problems")).body.data.find((p: any) => p.assessmentProblemId === apSum).draft.code).toBe(REF_PY);
    await prisma.roomTimerState.update({ where: { roomId: st.room2 }, data: { endsAt: new Date(Date.now() - 1000) } });
    const state = await s3.get("exam/state");
    expect(state.body.data.room.status).toBe("ENDED");
    const result = await until(() => s3.get("exam/result"), (r) => r.status === 200 && r.body.data.pendingSubmissions === 0);
    expect(result.body.data.totalPoints).toBe(3);
    const auto = await prisma.submission.findFirstOrThrow({ where: { roomId: st.room2 } });
    expect(auto.isAuto).toBe(true);
  });
});

// ───────────────────────────── accounts & suspension ─────────────────────────────
describe("registered students, suspension and sessions", () => {
  it("registered student logs in and sees only their own dashboard", async () => {
    const c = new Client("registered");
    const login = await c.post("auth/login", { identifier: st.studentCred.username, password: st.studentCred.temporaryPassword });
    expect(login.body.data.mustChangePassword).toBe(true);
    const np = `Student-${uid()}-1`;
    expect((await c.post("auth/password/change", { currentPassword: st.studentCred.temporaryPassword, newPassword: np, newPasswordConfirm: np })).status).toBe(200);
    expect((await c.get("student/dashboard")).status).toBe(200);
    expect((await c.get("teacher/dashboard")).status).toBe(403);
    expect((await c.get("admin/overview")).status).toBe(403);
  });
  it("suspended school is read-only but keeps its data", async () => {
    expect((await admin.post(`admin/schools/${st.schoolA}/suspend`, { reason: "test" })).status).toBe(200);
    const create = await tA.post("assessments", { title: "Blocked", language: "PYTHON", durationMinutes: 30 });
    expect(create.status).toBe(403);
    expect(create.body.error.code).toBe("SCHOOL_SUSPENDED");
    expect((await tA.post("rooms", { assessmentId: st.asmt })).body.error.code).toBe("SCHOOL_SUSPENDED");
    const list = await tA.get("assessments");
    expect(list.status).toBe(200);
    expect(list.body.data.length).toBeGreaterThan(0);
    const reg = await new Client().post("auth/register/teacher", { fullName: "Late Teacher", email: `late-${uid()}@t.test`, username: `late_${uid()}`, password: PASS("x"), passwordConfirm: PASS("x"), schoolKey: st.schA.rawKey, invitationKey: st.invA2.rawKey });
    expect(reg.status).toBeGreaterThanOrEqual(400);
    expect((await admin.post(`admin/schools/${st.schoolA}/activate`)).status).toBe(200);
    expect((await tA.post("classes", { name: `10B-${uid()}` })).status).toBe(201);
  });
  it("suspended teacher loses access immediately", async () => {
    const teacher = await prisma.user.findFirstOrThrow({ where: { username: `t_b2_${st.run}` } });
    expect((await admin.patch(`admin/teachers/${teacher.id}/status`, { status: "SUSPENDED" })).status).toBe(200);
    expect([401, 403]).toContain((await tB2.get("teacher/dashboard")).status);
    const login = await new Client().post("auth/login", { identifier: `t_b2_${st.run}`, password: PASS("b2") });
    expect(login.status).toBe(403);
    expect(login.body.error.code).toBe("ACCOUNT_SUSPENDED");
  });
  it("expired sessions are rejected", async () => {
    const teacher = await prisma.user.findFirstOrThrow({ where: { username: `t_b1_${st.run}` } });
    await prisma.session.updateMany({ where: { userId: teacher.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    expect((await tB.get("auth/me")).status).toBe(401);
  });
  it("login is rate limited per identifier", async () => {
    const c = new Client();
    let last = 0;
    for (let i = 0; i < 21; i++) last = (await c.post("auth/login", { identifier: "nobody-" + st.run, password: "wrong-wrong-1" })).status;
    expect(last).toBe(429);
  });
});

describe("school deletion", () => {
  it("deletes a school with all its data; audit log is kept", async () => {
    const slug = `del-${uid()}`;
    const sch = await admin.post("admin/schools", { name: `Delete me ${uid()}`, slug, city: "X", country: "X", contactEmail: "x@del.test" });
    const schoolId = sch.body.data.id;
    const k1 = (await admin.post("admin/access-keys", { type: "SCHOOL_ACCESS", schoolId })).body.data.keys[0];
    const k2 = (await admin.post("admin/access-keys", { type: "TEACHER_INVITATION", schoolId })).body.data.keys[0];
    const t = new Client("teacher-del");
    const pw = PASS("del");
    expect((await t.post("auth/register/teacher", { fullName: "Del Teacher", email: `del-${uid()}@t.test`, username: `del_${uid()}`, password: pw, passwordConfirm: pw, schoolKey: k1.rawKey, invitationKey: k2.rawKey })).status).toBe(201);
    const teacher = await prisma.user.findFirstOrThrow({ where: { schoolId } });
    const cls = await t.post("classes", { name: "D1" });
    await t.post("classes/import", { classId: cls.body.data.id, csv: "ФИО\nУченик Один\n", commit: true });
    const pr = await t.post("problems", { title: "Del", statement: "a+b", referenceSolution: REF_PY, referenceLanguage: "PYTHON", tests: [{ input: "1 2\n", expectedOutput: "3\n", isSample: true }, { input: "2 2\n", expectedOutput: "4\n" }] });
    await t.post(`problems/${pr.body.data.id}/publish`);
    const as = await t.post("assessments", { title: "Del exam", language: "PYTHON", durationMinutes: 10, problems: [{ problemId: pr.body.data.id, position: 1, points: 3 }] });
    await t.post(`assessments/${as.body.data.id}/publish`);
    const room = await t.post("rooms", { assessmentId: as.body.data.id });
    const st = new Client("student-del");
    await st.post(`rooms/${room.body.data.code}/join`, { displayName: "Del Student" });
    await t.post(`rooms/${room.body.data.id}/start`);
    const ap = (await st.get("exam/problems")).body.data[0].assessmentProblemId;
    const sub = await st.post("submissions/submit", { assessmentProblemId: ap, language: "PYTHON", source: REF_PY, idempotencyKey: uid() + uid() });
    await verdictOf(st, sub.body.data.id);
    await t.post(`rooms/${room.body.data.id}/end`);
    const auditBefore = await prisma.adminAuditLog.count({ where: { schoolId } });
    expect(auditBefore).toBeGreaterThan(0);

    // only the Super Admin, and only with the right confirmation
    expect((await t.req("DELETE", `admin/schools/${schoolId}`, { confirmSlug: slug })).status).toBe(403);
    expect((await admin.req("DELETE", `admin/schools/${schoolId}`, { confirmSlug: "wrong" })).status).toBe(422);
    const del = await admin.req("DELETE", `admin/schools/${schoolId}`, { confirmSlug: slug });
    expect(del.status).toBe(200);
    expect(del.body.data.counts.submissions).toBe(1);

    expect(await prisma.school.findUnique({ where: { id: schoolId } })).toBeNull();
    expect(await prisma.user.count({ where: { schoolId } })).toBe(0);
    expect(await prisma.problem.count({ where: { schoolId } })).toBe(0);
    expect(await prisma.assessment.count({ where: { schoolId } })).toBe(0);
    expect(await prisma.student.count({ where: { schoolId } })).toBe(0);
    expect(await prisma.accessKey.count({ where: { schoolId } })).toBe(0);
    expect(await prisma.submission.count({ where: { id: sub.body.data.id } })).toBe(0);
    // audit history kept (account link removed, label kept), still append-only
    expect(await prisma.adminAuditLog.count({ where: { schoolId } })).toBeGreaterThanOrEqual(auditBefore);
    expect(await prisma.adminAuditLog.count({ where: { actorId: teacher.id } })).toBe(0);
    expect(await prisma.adminAuditLog.count({ where: { action: "school.deleted", targetId: schoolId } })).toBe(1);
    await expect(prisma.adminAuditLog.updateMany({ where: { schoolId }, data: { action: "tampered" } })).rejects.toThrow();
    // the deleted teacher can no longer sign in; other schools untouched
    expect((await t.get("auth/me")).status).toBe(401);
    expect((await tA.get(`problems/${st_p1()}`)).status).toBe(200);
  });
});

describe("room deletion", () => {
  it("only an ended room can be deleted, by its own teacher; data goes, the assessment stays", async () => {
    const open = await prisma.room.findFirst({ where: { assessmentId: st.asmt, status: { not: "ENDED" } } });
    if (open) await tA.post(`rooms/${open.id}/end`);
    const room = (await tA.post("rooms", { assessmentId: st.asmt })).body.data;
    const stu = new Client("student-roomdel");
    await stu.post(`rooms/${room.code}/join`, { displayName: "Room Del Student" });
    await tA.post(`rooms/${room.id}/start`);
    const ap = (await stu.get("exam/problems")).body.data[0].assessmentProblemId;
    const sub = await stu.post("submissions/submit", { assessmentProblemId: ap, language: "PYTHON", source: REF_PY, idempotencyKey: uid() + uid() });
    await verdictOf(stu, sub.body.data.id);
    await stu.post("exam/violations", { type: "TAB_HIDDEN" });
    await stu.post("exam/violations", { type: "TAB_RETURNED", durationMs: 3000 });

    // a running exam cannot be deleted; students cannot delete rooms
    const running = await tA.req("DELETE", `rooms/${room.id}`);
    expect(running.status).toBe(409);
    expect(running.body.error.code).toBe("ROOM_ACTIVE");
    expect((await stu.req("DELETE", `rooms/${room.id}`)).status).toBe(401);

    await tA.post(`rooms/${room.id}/end`);
    expect((await tA.req("DELETE", `rooms/${room.id}`)).status).toBe(204);
    expect(await prisma.room.findUnique({ where: { id: room.id } })).toBeNull();
    expect(await prisma.roomParticipant.count({ where: { roomId: room.id } })).toBe(0);
    expect(await prisma.submission.count({ where: { roomId: room.id } })).toBe(0);
    expect(await prisma.assessmentResult.count({ where: { roomId: room.id } })).toBe(0);
    expect(await prisma.violationLog.count({ where: { roomId: room.id } })).toBe(0);
    expect((await tA.get(`assessments/${st.asmt}`)).status).toBe(200);
    expect((await tA.get(`rooms/${room.id}`)).status).toBe(404);
  });
});

describe("optional services", () => {
  it("Gemini unavailable → clear error, manual creation unaffected", async () => {
    const s = await tA.get("ai/status");
    expect(s.body.data.configured).toBe(false);
    const g = await tA.post("ai/problems/generate", { language: "PYTHON", topic: "loops", difficulty: "EASY" });
    expect(g.status).toBe(503);
    expect(g.body.error.code).toBe("AI_UNAVAILABLE");
    expect(JSON.stringify(g.body)).not.toMatch(/key/i);
  });
  it("localized pages (Russian default, Kazakh and English on request)", async () => {
    const ru = await new Client().get("/login");
    expect(ru.text).toContain("Вход в DalaOqu");
    const kk = new Client();
    kk.cookies.set("dq_lang", "kk");
    expect((await kk.get("/login")).text).toContain("DalaOqu жүйесіне");
    const en = new Client();
    en.cookies.set("dq_lang", "en");
    const enTitle: string = JSON.parse(readFileSync(path.resolve(__dirname, "../../apps/web/locales/en/auth.json"), "utf8")).auth.login.title;
    const enPage = (await en.get("/login")).text;
    expect(enPage).toContain(enTitle);
    expect(enPage).toContain('lang="en"');
    expect(enPage).not.toContain("Вход в DalaOqu");
  });
  it("worker restart: a job lost by the worker is re-sent and judged", async () => {
    const killTree = (pid: number) => {
      if (process.platform === "win32") spawnSync("taskkill", ["/pid", String(pid), "/T", "/F"], { stdio: "ignore" });
      else {
        try {
          process.kill(pid);
        } catch {
          /* gone */
        }
      }
    };
    const workerUrl = process.env.JUDGE_WORKER_URL!;
    const room = await tA.post("rooms", { assessmentId: st.asmt });
    expect(room.status).toBe(201);
    const s5 = new Client("student-restart");
    await s5.post(`rooms/${room.body.data.code}/join`, { displayName: "Restart" });
    await tA.post(`rooms/${room.body.data.id}/start`);
    const apSum = (await s5.get("exam/problems")).body.data.find((p: any) => p.title === "Sum").assessmentProblemId;
    // slow but correct: ~1.2 s per test keeps the job running while the worker is killed
    const slow = "import time\ntime.sleep(1.2)\na, b = map(int, input().split())\nprint(a + b)\n";
    const sub = await s5.post("submissions/submit", { assessmentProblemId: apSum, language: "PYTHON", source: slow, idempotencyKey: uid() + uid() });
    expect(sub.status).toBe(201);
    await until(() => prisma.judgeJob.findFirstOrThrow({ where: { submissionId: sub.body.data.id } }), (j) => j.status === "DISPATCHED", 20_000, 200);
    killTree(Number(process.env.E2E_WORKER_PID)); // worker loses its in-memory queue
    await until(() => fetch(`${workerUrl}/health`).then(() => false, () => true), (down) => down, 20_000, 300);
    expect((await s5.get(`submissions/${sub.body.data.id}/status`)).body.data.verdict).toBe("PENDING");
    // new worker process on the same port
    const fresh = spawn("node", ["--import", "tsx", "src/server.ts"], { cwd: path.resolve("apps/judge-worker"), env: process.env, stdio: "ignore", shell: process.platform === "win32" });
    process.env.E2E_WORKER_PID = String(fresh.pid);
    await until(() => fetch(`${workerUrl}/health`).then((r) => r.ok, () => false), (ok) => ok, 30_000, 500);
    const v = await until(() => s5.get(`submissions/${sub.body.data.id}/status`), (r) => r.body.data.verdict !== "PENDING", 120_000, 1000);
    expect(v.body.data.verdict).toBe("ACCEPTED");
    expect(v.body.data.points).toBe(3);
    expect(v.body.data.attemptNumber).toBe(1); // the re-send did not cost an extra attempt
    await tA.post(`rooms/${room.body.data.id}/end`);
  });
  it("worker unavailable → submissions stay queued, status is reported", async () => {
    const pid = Number(process.env.E2E_WORKER_PID);
    expect(pid).toBeGreaterThan(0);
    const room = await tA.post("rooms", { assessmentId: st.asmt });
    const s4 = new Client("student4");
    await s4.post(`rooms/${room.body.data.code}/join`, { displayName: "Timur" });
    await tA.post(`rooms/${room.body.data.id}/start`);
    const probs = await s4.get("exam/problems");
    // stop the worker (on Windows the PID is the shell wrapper: kill the whole tree)
    if (process.platform === "win32") spawnSync("taskkill", ["/pid", String(pid), "/T", "/F"], { stdio: "ignore" });
    else {
      try {
        process.kill(pid);
      } catch {
        /* already stopped */
      }
    }
    await until(() => tA.get("judge/health"), (r) => r.body.data?.available === false, 20_000);
    const sub = await s4.post("submissions/submit", { assessmentProblemId: probs.body.data[0].assessmentProblemId, language: "PYTHON", source: REF_PY, idempotencyKey: uid() + uid() });
    expect(sub.status).toBe(201);
    const status = await s4.get(`submissions/${sub.body.data.id}/status`);
    expect(status.body.data.verdict).toBe("PENDING");
    const job = await prisma.judgeJob.findFirstOrThrow({ where: { submissionId: sub.body.data.id } });
    expect(job.lastError).toBe("JUDGE_UNAVAILABLE");
    expect(job.status).toBe("QUEUED");
  });
});
