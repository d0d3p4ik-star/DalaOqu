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
  statementLanguage: z.enum(["ru", "kk"]).default("ru"),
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
  const used = await prisma.aIRequestLog.count({ where: { userId, createdAt: { gte: since } } });
  return { enabled: settings.aiEnabled && geminiConfigured(), configured: geminiConfigured(), limit: settings.aiDailyLimitPerTeacher, used, remaining: Math.max(0, settings.aiDailyLimitPerTeacher - used) };
}

function prompt(p: GenerateParams) {
  const lang = p.language === "CPP" ? "C++17" : "Python 3";
  const human = p.statementLanguage === "kk" ? "Kazakh" : "Russian";
  return [
    `You are an experienced author of school programming olympiad and exam problems.`,
    `Create ${p.count} original programming problem(s) for students (${p.educationLevel}).`,
    `Topic: ${p.topic}. Difficulty: ${p.difficulty}. Type: ${p.problemType}. Solution language: ${lang}.`,
    `Write title, statement, inputFormat, outputFormat and constraints in ${human}. Use plain text (no Markdown headings, no LaTeX).`,
    `The problem reads from standard input and writes to standard output. The answer must be unique (exact output comparison, trailing whitespace ignored).`,
    `Provide 1–3 examples and 6–12 hiddenTests including edge cases. Each input and output must end with a newline. Outputs must be exactly what the reference solution prints.`,
    `referenceSolution: a complete, correct ${lang} program. solutionNotes: a short explanation of the idea (in ${human}).`,
    `timeLimitMs between 1000 and 3000; memoryLimitMb 256.`,
    p.extraInstructions ? `Additional teacher instructions: ${p.extraInstructions}` : "",
    `Return ONLY JSON: {"problems":[{"title","statement","inputFormat","outputFormat","constraints","difficulty":"EASY|MEDIUM|HARD","timeLimitMs","memoryLimitMb","examples":[{"input","output"}],"hiddenTests":[{"input","output"}],"referenceSolution","solutionNotes"}]}`,
  ]
    .filter(Boolean)
    .join("\n");
}

async function logRequest(userId: string, schoolId: string | null, params: unknown, success: boolean, errorCode?: string) {
  await prisma.aIRequestLog.create({ data: { userId, schoolId, kind: "problems.generate", params: params as object, success, errorCode: errorCode ?? null } });
}

export async function generateProblems(user: { id: string; schoolId: string | null }, p: GenerateParams): Promise<GeneratedProblem[]> {
  const quota = await aiQuota(user.id);
  if (!quota.configured) throw new ApiError(503, "AI_UNAVAILABLE", "AI generation is not configured");
  if (!quota.enabled) throw new ApiError(503, "AI_UNAVAILABLE", "AI generation is disabled");
  if (quota.remaining <= 0) throw new ApiError(429, "RATE_LIMITED", "Daily AI generation limit reached");

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(env.geminiModel)}:generateContent`;

  /** One provider call. Returns parsed problems, or an error code (transient ones are retried). */
  const attempt = async (): Promise<{ problems: z.infer<typeof generatedBatchSchema>["problems"] } | { error: string; transient: boolean }> => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 110_000);
    let text: string;
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": env.geminiKey! },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: prompt(p) }] }],
          generationConfig: { responseMimeType: "application/json", temperature: 0.8, maxOutputTokens: 16384 },
        }),
        signal: ctrl.signal,
      });
      // provider error details are logged as a status code only, never returned to clients
      if (!res.ok) return { error: `HTTP_${res.status}`, transient: res.status >= 500 };
      const json = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
      text = json.candidates?.[0]?.content?.parts?.map((x) => x.text ?? "").join("") ?? "";
    } catch (e) {
      return { error: (e as Error).name === "AbortError" ? "TIMEOUT" : "NETWORK", transient: true };
    } finally {
      clearTimeout(timer);
    }
    try {
      const cleaned = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "");
      return { problems: generatedBatchSchema.parse(JSON.parse(cleaned)).problems };
    } catch {
      return { error: "INVALID_OUTPUT", transient: true };
    }
  };

  // Gemini sometimes answers 503, times out or returns malformed JSON; one automatic retry
  // keeps the teacher from having to press "Generate" again (stays within the function time limit).
  let result = await attempt();
  if ("error" in result) {
    await logRequest(user.id, user.schoolId, p, false, result.error);
    if (result.transient) {
      await new Promise((r) => setTimeout(r, 2000));
      result = await attempt();
      if ("error" in result) await logRequest(user.id, user.schoolId, p, false, result.error);
    }
  }
  if ("error" in result) {
    if (result.error === "INVALID_OUTPUT") throw new ApiError(422, "AI_INVALID_OUTPUT", "The AI response did not match the expected format; try again");
    throw new ApiError(503, "AI_UNAVAILABLE", "AI provider is unavailable");
  }
  const parsed = result;
  await logRequest(user.id, user.schoolId, p, true);
  const nl = (s: string) => (s.endsWith("\n") ? s : `${s}\n`);
  return parsed.problems.map((x) => ({
    ...x,
    examples: x.examples.map((t) => ({ input: nl(t.input), output: nl(t.output) })),
    hiddenTests: x.hiddenTests.map((t) => ({ input: nl(t.input), output: nl(t.output) })),
  }));
}
