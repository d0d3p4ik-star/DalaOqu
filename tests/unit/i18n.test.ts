import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const localesDir = path.resolve(__dirname, "../../apps/web/locales");

function flatten(obj: unknown, prefix = ""): Record<string, string> {
  const out: Record<string, string> = {};
  if (obj && typeof obj === "object") {
    for (const [k, v] of Object.entries(obj)) {
      const key = prefix ? `${prefix}.${k}` : k;
      if (v && typeof v === "object") Object.assign(out, flatten(v, key));
      else out[key] = String(v);
    }
  }
  return out;
}

const namespaces = readdirSync(path.join(localesDir, "ru")).filter((f) => f.endsWith(".json"));
/** Every language is compared against Russian, the default and reference language. */
const OTHERS = ["kk", "en"] as const;
const load = (lang: string, ns: string) => flatten(JSON.parse(readFileSync(path.join(localesDir, lang, ns), "utf8")));
const ph = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join(",");

describe("localization: Russian (default), Kazakh and English", () => {
  for (const lang of OTHERS) {
    it(`${lang}: same namespaces as ru`, () => {
      expect(readdirSync(path.join(localesDir, lang)).filter((f) => f.endsWith(".json")).sort()).toEqual([...namespaces].sort());
    });
  }
  for (const ns of namespaces) {
    const ru = load("ru", ns);
    for (const lang of OTHERS) {
      const other = load(lang, ns);
      it(`${lang}/${ns}: identical key sets`, () => {
        expect(Object.keys(other).filter((k) => !(k in ru))).toEqual([]);
        expect(Object.keys(ru).filter((k) => !(k in other))).toEqual([]);
      });
      it(`${lang}/${ns}: no empty strings`, () => {
        expect(Object.entries({ ...ru, ...other }).filter(([, v]) => v.trim() === "").map(([k]) => k)).toEqual([]);
      });
      it(`${lang}/${ns}: placeholders match`, () => {
        expect(Object.keys(ru).filter((k) => other[k] !== undefined && ph(ru[k]!) !== ph(other[k]!))).toEqual([]);
      });
    }
  }
  it("Kazakh strings actually use Kazakh-specific letters somewhere", () => {
    const all = namespaces.map((ns) => readFileSync(path.join(localesDir, "kk", ns), "utf8")).join("");
    expect(/[әғқңөұүһі]/i.test(all)).toBe(true);
  });
  it("English strings contain no Cyrillic, except native language names", () => {
    const leaks = namespaces.flatMap((ns) =>
      Object.entries(load("en", ns))
        .filter(([, v]) => /[А-Яа-яЁё]/.test(v.replace(/Русский|Қазақша|Қазақ тілі|Орыс тілі/g, "")))
        .map(([k]) => `${ns}:${k}`),
    );
    expect(leaks).toEqual([]);
  });
});
