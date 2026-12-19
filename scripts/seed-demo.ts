/**
 * Optional demo data for local development and demonstrations.
 *
 *   npm run seed:demo
 *
 * Creates ONE clearly labelled sample school ("Демо-школа (образец данных)") with a
 * demo teacher, a class with sample students, three published problems with
 * hidden tests and a published assessment. Everything is marked as sample data.
 * The demo teacher's password is generated randomly and printed once to this
 * terminal (it is never stored in plain text). Refuses to run in production or twice.
 */
import { randomBytes, randomInt } from "node:crypto";
import { hash } from "@node-rs/argon2";
import { prisma } from "../packages/database/src/index";

const SLUG = "demo-school-sample";

function password() {
  const a = "ABCDEFGHJKMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz";
  let s = "";
  for (let i = 0; i < 10; i++) s += a[randomInt(a.length)];
  return `Demo-${s}-${randomInt(10, 99)}`;
}

const problems = [
  {
    title: "Сумма двух чисел",
    topic: "арифметика",
    difficulty: "EASY" as const,
    statement: "Даны два целых числа a и b. Выведите их сумму.",
    inputFormat: "В одной строке два целых числа a и b через пробел.",
    outputFormat: "Одно число — a + b.",
    constraints: "−10^9 ≤ a, b ≤ 10^9",
    ref: "a, b = map(int, input().split())\nprint(a + b)\n",
    tests: [
      ["2 3\n", "5\n", true],
      ["-7 7\n", "0\n", false],
      ["1000000000 1000000000\n", "2000000000\n", false],
      ["-1000000000 1\n", "-999999999\n", false],
    ],
  },
  {
    title: "Чётные числа",
    topic: "циклы",
    difficulty: "EASY" as const,
    statement: "Дано число n. Выведите все чётные числа от 1 до n включительно через пробел. Если таких чисел нет, выведите 0.",
    inputFormat: "Одно целое число n.",
    outputFormat: "Чётные числа через пробел или 0.",
    constraints: "1 ≤ n ≤ 1000",
    ref: "n = int(input())\nr = [str(i) for i in range(2, n + 1, 2)]\nprint(' '.join(r) if r else 0)\n",
    tests: [
      ["7\n", "2 4 6\n", true],
      ["1\n", "0\n", false],
      ["2\n", "2\n", false],
      ["10\n", "2 4 6 8 10\n", false],
    ],
  },
  {
    title: "Максимум в массиве",
    topic: "массивы",
    difficulty: "MEDIUM" as const,
    statement: "Дан массив из n целых чисел. Найдите максимальный элемент и количество его вхождений.",
    inputFormat: "В первой строке n. Во второй — n целых чисел через пробел.",
    outputFormat: "Два числа: максимум и количество его вхождений.",
    constraints: "1 ≤ n ≤ 10^5, |a_i| ≤ 10^9",
    ref: "n = int(input())\na = list(map(int, input().split()))\nm = max(a)\nprint(m, a.count(m))\n",
    tests: [
      ["5\n1 5 2 5 3\n", "5 2\n", true],
      ["1\n-4\n", "-4 1\n", false],
      ["4\n-1 -2 -1 -3\n", "-1 2\n", false],
      ["6\n7 7 7 7 7 7\n", "7 6\n", false],
    ],
  },
];

async function main() {
  if (process.env.NODE_ENV === "production") throw new Error("seed:demo is for development only");
  if (await prisma.school.findUnique({ where: { slug: SLUG } })) {
    console.log("[seed] Demo data already exists — nothing changed.");
    return;
  }
  const pw = password();
  const username = `demo_teacher_${randomBytes(2).toString("hex")}`;
  const result = await prisma.$transaction(async (tx) => {
    const school = await tx.school.create({
      data: { name: "Демо-школа (образец данных)", slug: SLUG, city: "Астана", country: "Казахстан", contactEmail: "demo@dalaoqu.invalid", status: "ACTIVE", notes: "Sample data created by `npm run seed:demo`." },
    });
    const teacher = await tx.user.create({
      data: {
        email: `${username}@dalaoqu.invalid`,
        username,
        fullName: "Демо Учитель",
        passwordHash: await hash(pw, { algorithm: 2, memoryCost: 19456, timeCost: 2, parallelism: 1 }),
        role: "TEACHER",
        schoolId: school.id,
      },
    });
    const cls = await tx.class.create({ data: { name: "9А (образец)", gradeLevel: "9", schoolId: school.id, teacherId: teacher.id } });
    const names = ["Айгерим Сапарова", "Бекзат Нурланов", "Дана Ким", "Тимур Ахметов"];
    for (const [i, fullName] of names.entries()) {
      const s = await tx.student.create({ data: { schoolId: school.id, fullName, studentCode: `DEMO-${i + 1}`, createdById: teacher.id } });
      await tx.classStudent.create({ data: { classId: cls.id, studentId: s.id } });
    }
    const created = [];
    for (const p of problems) {
      created.push(
        await tx.problem.create({
          data: {
            schoolId: school.id,
            authorId: teacher.id,
            title: p.title,
            statement: p.statement,
            inputFormat: p.inputFormat,
            outputFormat: p.outputFormat,
            constraints: p.constraints,
            difficulty: p.difficulty,
            topic: p.topic,
            tags: ["образец"],
            status: "PUBLISHED",
            private: { create: { referenceSolution: p.ref, referenceLanguage: "PYTHON", teacherNotes: "Образец данных", solutionNotes: "Разбор: см. эталонную идею в условии." } },
            testCases: { create: p.tests.map(([input, expectedOutput, isSample], i) => ({ order: i + 1, input: input as string, expectedOutput: expectedOutput as string, isSample: isSample as boolean })) },
          },
        }),
      );
    }
    const assessment = await tx.assessment.create({
      data: {
        schoolId: school.id,
        teacherId: teacher.id,
        title: "Контрольная работа №1 (образец)",
        description: "Демонстрационная работа с образцом данных.",
        subject: "Информатика",
        language: "PYTHON",
        topics: ["арифметика", "циклы", "массивы"],
        durationMinutes: 40,
        attemptsPerProblem: 3,
        maxScore: 9,
        classId: cls.id,
        status: "PUBLISHED",
        publishedAt: new Date(),
        security: { fullscreen: true, trackFocus: true, flagThreshold: 3 },
        scoring: { mode: "ATTEMPT_DECAY", decayStep: 1, minPoints: 1 },
        problems: { create: created.map((p, i) => ({ problemId: p.id, position: i + 1, points: 3 })) },
      },
    });
    return { school, teacher, assessment };
  });
  console.log("[seed] Demo data created (all marked as sample data).");
  console.log(`[seed]   school:   ${result.school.name}`);
  console.log(`[seed]   teacher:  ${username}`);
  console.log(`[seed]   password: ${pw}   (shown once — store it if you need it)`);
  console.log(`[seed]   assessment: ${result.assessment.title}`);
}

main()
  .catch((e) => {
    console.error("[seed] failed:", e.message);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
