// Verifies that every literal translation key used in the web app exists in
// both locales (ru, kk). Dynamic keys like t(`verdict.${v}`) are checked by
// prefix: the prefix must exist as an object in both dictionaries.
//   node scripts/check-i18n.mjs        → exit 1 when keys are missing
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "../apps/web");
const load = (lang) => {
  const dir = path.join(root, "locales", lang);
  return readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .reduce((acc, f) => ({ ...acc, ...JSON.parse(readFileSync(path.join(dir, f), "utf8")) }), {});
};
const dicts = { ru: load("ru"), kk: load("kk") };
const get = (obj, key) => key.split(".").reduce((o, k) => (o && typeof o === "object" ? o[k] : undefined), obj);

function walk(dir, out = []) {
  for (const f of readdirSync(dir)) {
    if (f === "node_modules" || f.startsWith(".next")) continue;
    const p = path.join(dir, f);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(tsx?|mts)$/.test(f)) out.push(p);
  }
  return out;
}

const literal = /\bt\(\s*["']([a-zA-Z][\w.-]*)["']/g;
const dynamic = /\bt\(\s*`([a-zA-Z][\w.]*)\.\$\{/g;
const missing = [];
for (const file of walk(path.join(root, "app")).concat(walk(path.join(root, "components")), walk(path.join(root, "lib")))) {
  const src = readFileSync(file, "utf8");
  for (const [, key] of src.matchAll(literal)) {
    if (!key.includes(".")) continue;
    for (const lang of ["ru", "kk"]) if (typeof get(dicts[lang], key) !== "string") missing.push(`${lang}  ${key}  (${path.relative(root, file)})`);
  }
  for (const [, prefix] of src.matchAll(dynamic)) {
    for (const lang of ["ru", "kk"]) if (typeof get(dicts[lang], prefix) !== "object") missing.push(`${lang}  ${prefix}.*  (${path.relative(root, file)})`);
  }
}
const uniq = [...new Set(missing)].sort();
if (uniq.length) {
  console.error(`Missing translation keys (${uniq.length}):\n` + uniq.join("\n"));
  process.exit(1);
}
console.log("i18n: all referenced keys exist in ru and kk");
