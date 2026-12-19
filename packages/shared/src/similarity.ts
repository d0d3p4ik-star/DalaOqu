/**
 * Code similarity indicator for teacher review. This is NOT plagiarism
 * detection: short or standard solutions are naturally similar. It strips
 * comments, string literals and identifier names, then compares token
 * 4-gram sets with the Jaccard index.
 */
const KEYWORDS = new Set([
  // C++
  "int", "long", "double", "float", "char", "bool", "void", "auto", "const", "return", "if", "else", "for",
  "while", "do", "break", "continue", "switch", "case", "default", "struct", "class", "using", "namespace",
  "include", "vector", "string", "cin", "cout", "endl", "std", "main", "true", "false", "new", "delete",
  // Python
  "def", "in", "range", "print", "input", "and", "or", "not", "elif", "pass", "import", "from", "lambda",
  "None", "True", "False", "len", "map", "split", "list", "dict", "set", "is", "with", "as", "try", "except",
]);

export function tokenizeForSimilarity(source: string): string[] {
  const stripped = source
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/\/\/[^\n]*/g, " ")
    .replace(/#(?!include)[^\n]*/g, " ")
    .replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, " STR ");
  const raw = stripped.match(/[A-Za-z_][A-Za-z0-9_]*|\d+(?:\.\d+)?|[^\sA-Za-z0-9_]/g) ?? [];
  return raw.map((t) => {
    if (/^\d/.test(t)) return "NUM";
    if (/^[A-Za-z_]/.test(t)) return KEYWORDS.has(t) ? t : "ID";
    return t;
  });
}

function shingles(tokens: string[], k = 4): Set<string> {
  const s = new Set<string>();
  for (let i = 0; i + k <= tokens.length; i++) s.add(tokens.slice(i, i + k).join(" "));
  return s;
}

/** Jaccard similarity in [0, 1]. Returns 0 for very short programs (too little signal). */
export function codeSimilarity(a: string, b: string): number {
  const ta = tokenizeForSimilarity(a);
  const tb = tokenizeForSimilarity(b);
  if (ta.length < 12 || tb.length < 12) return 0;
  const sa = shingles(ta);
  const sb = shingles(tb);
  let inter = 0;
  for (const x of sa) if (sb.has(x)) inter++;
  const union = sa.size + sb.size - inter;
  return union === 0 ? 0 : inter / union;
}
