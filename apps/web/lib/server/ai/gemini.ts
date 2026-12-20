import "server-only";
import { z } from "zod";
import { prisma } from "@dalaoqu/database";
import { LIMITS } from "@dalaoqu/shared";
import { ApiError } from "../api";
import { env } from "../env";
import { getSettings } from "../settings";

/**
 * Google Gemini integration (optional). The key is read from the server-side
 * GEMINI_API_KEY variable only and is sent exclusively from the server to
 * Google; it never reaches the browser. Generated problems are returned as
 * unsaved drafts — a teacher must review, save, test and publish them.
 */

export const generateParamsSchema = z.object({
  language: z.enum(["CPP", "PYTHON"]),
  topic: z.string().trim().min(2).max(120),
  difficulty: z.enum(["EASY", "MEDIUM", "HARD"]),
  educationLevel: z.string().trim().max(60).default("9–11 grade"),
  count: z.number().int().min(1).max(3).default(1),
  problemType: z.string().trim().max(120).default("classic input/output task"),
  statementLanguage: z.enum(["ru", "kk", "en"]).default("ru"),
  extraInstructions: z.string().trim().max(500).optional(),
});
export type GenerateParams = z.infer<typeof generateParamsSchema>;

const testSchema = z.object({ input: z.string().max(LIMITS.maxTestInputBytes), output: z.string().max(LIMITS.maxTestInputBytes) });

export const generatedProblemSchema = z.object({
  title: z.string().trim().min(2).max(160),
  statement: z.string().trim().min(10).max(20000),
  inputFormat: z.string().max(5000),
  outputFormat: z.string().max(5000),
  constraints: z.string().max(5000),
  difficulty: z.enum(["EASY", "MEDIUM", "HARD"]),
  timeLimitMs: z.number().int().min(LIMITS.minTimeLimitMs).max(LIMITS.maxTimeLimitMs).catch(2000),
  memoryLimitMb: z.number().int().min(LIMITS.minMemoryLimitMb).max(LIMITS.maxMemoryLimitMb).catch(256),
  examples: z.array(testSchema).min(1).max(5),
  hiddenTests: z.array(testSchema).min(3).max(30),
  referenceSolution: z.string().min(10).max(LIMITS.maxSourceBytes),
  solutionNotes: z.string().max(5000).default(""),
});
export const generatedBatchSchema = z.object({ problems: z.array(generatedProblemSchema).min(1).max(3) });
export type GeneratedProblem = z.infer<typeof generatedProblemSchema>;

export function geminiConfigured() {
  return !!env.geminiKey;
}

export async function aiQuota(userId: string) {
  const settings = await getSettings();
  const since = new Date(Date.now() - 24 * 3600_000);
  const used = await prisma.aIRequestLog.count({ where: { userId, createdAt: { gte: since }, success: true } });
  return { enabled: settings.aiEnabled && geminiConfigured(), configured: geminiConfigured(), limit: settings.aiDailyLimitPerTeacher, used, remaining: Math.max(0, settings.aiDailyLimitPerTeacher - used) };
}

function prompt(p: GenerateParams, index: number) {
  const lang = p.language === "CPP" ? "C++17" : "Python 3";
  const human = p.statementLanguage === "kk" ? "Kazakh" : p.statementLanguage === "en" ? "English" : "Russian";
  return [
    `You are an experienced author of school programming olympiad and exam problems.`,
    `Create ONE original programming problem for students (${p.educationLevel}).`,
    p.count > 1 ? `This is problem ${index + 1} of ${p.count} in one set: make it clearly different from the others (another idea or sub-topic, variant #${index + 1}).` : "",
    `Topic: ${p.topic}. Difficulty: ${p.difficulty}. Type: ${p.problemType}. Solution language: ${lang}.`,
    `Write title, statement, inputFormat, outputFormat, constraints and solutionNotes in ${human}. Plain text only (no Markdown, no LaTeX).`,
    `The program reads standard input and writes standard output. The correct output must be unique (exact comparison, trailing whitespace ignored).`,
    `Give 2 examples and 6–10 hiddenTests including edge cases. Keep every test small (input under 2000 characters). Every input and output ends with a newline.`,
    `Each expected output MUST be exactly what referenceSolution prints for that input — compute it carefully.`,
    `referenceSolution: a complete, correct ${lang} program. timeLimitMs: 1000–3000. memoryLimitMb: 256.`,
    p.extraInstructions ? `Additional teacher instructions (follow them): ${p.extraInstructions}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

/** Response schema (OpenAPI subset) — Gemini must answer exactly in this structure. */
const TEST_SCHEMA = { type: "OBJECT", properties: { input: { type: "STRING" }, output: { type: "STRING" } }, required: ["input", "output"], propertyOrdering: ["input", "output"] };
const RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    title: { type: "STRING" },
    statement: { type: "STRING" },
    inputFormat: { type: "STRING" },
    outputFormat: { type: "STRING" },
    constraints: { type: "STRING" },
    difficulty: { type: "STRING", enum: ["EASY", "MEDIUM", "HARD"] },
    timeLimitMs: { type: "INTEGER" },
    memoryLimitMb: { type: "INTEGER" },
    examples: { type: "ARRAY", items: TEST_SCHEMA, minItems: 1, maxItems: 3 },
    hiddenTests: { type: "ARRAY", items: TEST_SCHEMA, minItems: 3, maxItems: 12 },
    referenceSolution: { type: "STRING" },
    solutionNotes: { type: "STRING" },
  },
  required: ["title", "statement", "inputFormat", "outputFormat", "constraints", "difficulty", "timeLimitMs", "memoryLimitMb", "examples", "hiddenTests", "referenceSolution", "solutionNotes"],
  propertyOrdering: ["title", "statement", "inputFormat", "outputFormat", "constraints", "difficulty", "timeLimitMs", "memoryLimitMb", "examples", "hiddenTests", "referenceSolution", "solutionNotes"],
};

/** Stable free fallback used when the configured model is overloaded. */
const FALLBACK_MODEL = "gemini-3.5-flash-lite";

async function logRequest(userId: string, schoolId: string | null, params: unknown, success: boolean, errorCode?: string) {
  await prisma.aIRequestLog.create({ data: { userId, schoolId, kind: "problems.generate", params: params as object, success, errorCode: errorCode ?? null } });
}

export async function generateProblems(user: { id: string; schoolId: string | null }, p: GenerateParams): Promise<GeneratedProblem[]> {
  const quota = await aiQuota(user.id);
  if (!quota.configured) throw new ApiError(503, "AI_UNAVAILABLE", "AI generation is not configured");
  if (!quota.enabled) throw new ApiError(503, "AI_UNAVAILABLE", "AI generation is disabled");
  if (quota.remaining <= 0) throw new ApiError(429, "RATE_LIMITED", "Daily AI generation limit reached");

  const deadline = Date.now() + 250_000; // stay inside the 300 s function limit
  const models = [...new Set([env.geminiModel, FALLBACK_MODEL])];

  type Attempt = { problem: GeneratedProblem } | { error: string; transient: boolean };
  /** One provider call for one problem. */
  const call = async (model: string, index: number, withSchema: boolean): Promise<Attempt> => {
    const budget = Math.min(100_000, deadline - Date.now());
    if (budget < 10_000) return { error: "TIMEOUT", transient: false };
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), budget);
    let text: string;
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": env.geminiKey! },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: prompt(p, index) }] }],
          generationConfig: {
            responseMimeType: "application/json",
            ...(withSchema ? { responseSchema: RESPONSE_SCHEMA } : {}),
            temperature: 0.7,
            maxOutputTokens: 8192,
          },
        }),
        signal: ctrl.signal,
      });
      // provider error details are logged as a status code only, never returned to clients
      if (!res.ok) return { error: `HTTP_${res.status}`, transient: res.status >= 500 || res.status === 429 };
      const json = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
      text = json.candidates?.[0]?.content?.parts?.map((x) => x.text ?? "").join("") ?? "";
    } catch (e) {
      return { error: (e as Error).name === "AbortError" ? "TIMEOUT" : "NETWORK", transient: true };
    } finally {
      clearTimeout(timer);
    }
    try {
      const cleaned = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "");
      const raw = JSON.parse(cleaned) as unknown;
      const one = raw && typeof raw === "object" && Array.isArray((raw as { problems?: unknown[] }).problems) ? (raw as { problems: unknown[] }).problems[0] : raw;
      return { problem: generatedProblemSchema.parse(one) };
    } catch {
      return { error: "INVALID_OUTPUT", transient: true };
    }
  };

  /** Up to 3 tries per problem: main model, main model again, fallback model. */
  const generateOne = async (index: number): Promise<Attempt> => {
    const plan = [models[0]!, models[0]!, models[1] ?? models[0]!];
    let withSchema = true;
    let last: Attempt = { error: "UNKNOWN", transient: true };
    for (let i = 0; i < plan.length; i++) {
      last = await call(plan[i]!, index, withSchema);
      if ("problem" in last) {
        await logRequest(user.id, user.schoolId, { ...p, index, model: plan[i] }, true);
        return last;
      }
      await logRequest(user.id, user.schoolId, { ...p, index, model: plan[i] }, false, last.error);
      if (last.error === "HTTP_400" && withSchema) {
        withSchema = false; // model does not accept the schema → retry with the plain JSON instruction
        continue;
      }
      if (!last.transient) break;
      if (i < plan.length - 1) await new Promise((r) => setTimeout(r, 2500 * (i + 1)));
    }
    return last;
  };

  const results = await Promise.all(Array.from({ length: p.count }, (_, i) => generateOne(i)));
  const problems = results.flatMap((r) => ("problem" in r ? [r.problem] : []));
  if (!problems.length) {
    const errors = results.map((r) => ("error" in r ? r.error : ""));
    if (errors.some((e) => e === "HTTP_400" || e === "HTTP_401" || e === "HTTP_403")) throw new ApiError(503, "AI_UNAVAILABLE", "AI provider rejected the request");
    if (errors.every((e) => e === "INVALID_OUTPUT")) throw new ApiError(422, "AI_INVALID_OUTPUT", "The AI response did not match the expected format; try again");
    throw new ApiError(503, "AI_BUSY", "AI provider is overloaded; try again later");
  }
  const parsed = { problems };
  const nl = (s: string) => (s.endsWith("\n") ? s : `${s}\n`);
  return parsed.problems.map((x) => ({
    ...x,
    examples: x.examples.map((t) => ({ input: nl(t.input), output: nl(t.output) })),
    hiddenTests: x.hiddenTests.map((t) => ({ input: nl(t.input), output: nl(t.output) })),
  }));
}
