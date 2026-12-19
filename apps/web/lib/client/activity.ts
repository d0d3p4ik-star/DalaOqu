import type { Vars } from "@/lib/i18n/config";

type T = (key: string, vars?: Vars) => string;

/** Localised one-line description of an ActivityLog entry. Unknown types fall back to the raw type. */
export function activityLabel(t: T, a: { type: string; metadata?: Record<string, unknown> | null }): string {
  const m = a.metadata ?? {};
  const key = `teacher.activity.${a.type.replace(/\./g, "_")}`;
  const label = t(key, {
    title: typeof m.title === "string" ? m.title : "",
    name: typeof m.name === "string" ? m.name : "",
    code: typeof m.code === "string" ? m.code : "",
    count: typeof m.count === "number" ? m.count : "",
    number: typeof m.number === "number" ? m.number : "",
  });
  return label === key ? a.type : label;
}
