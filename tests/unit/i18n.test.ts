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

describe("localization: Russian (default) and Kazakh", () => {
  it("both languages have the same namespaces", () => {
    expect(readdirSync(path.join(localesDir, "kk")).filter((f) => f.endsWith(".json")).sort()).toEqual([...namespaces].sort());
  });
  for (const ns of namespaces) {
    const ru = flatten(JSON.parse(readFileSync(path.join(localesDir, "ru", ns), "utf8")));
    const kk = flatten(JSON.parse(readFileSync(path.join(localesDir, "kk", ns), "utf8")));
    it(`${ns}: identical key sets`, () => {
      expect(Object.keys(kk).filter((k) => !(k in ru))).toEqual([]);
      expect(Object.keys(ru).filter((k) => !(k in kk))).toEqual([]);
    });
    it(`${ns}: no empty strings`, () => {
      expect(Object.entries({ ...ru, ...kk }).filter(([, v]) => v.trim() === "").map(([k]) => k)).toEqual([]);
    });
    it(`${ns}: placeholders match`, () => {
      const ph = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join(",");
      expect(Object.keys(ru).filter((k) => kk[k] !== undefined && ph(ru[k]!) !== ph(kk[k]!))).toEqual([]);
    });
  }
  it("Kazakh strings actually use Kazakh-specific letters somewhere", () => {
    const all = namespaces.map((ns) => readFileSync(path.join(localesDir, "kk", ns), "utf8")).join("");
    expect(/[әғқңөұүһі]/i.test(all)).toBe(true);
  });
});
