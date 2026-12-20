import type { Locale } from "./i18n/config";

const intl = (l: Locale) => (l === "kk" ? "kk-KZ" : l === "en" ? "en-GB" : "ru-RU");

export function fmtDate(d: string | Date | null | undefined, locale: Locale): string {
  if (!d) return "—";
  return new Date(d).toLocaleDateString(intl(locale), { day: "2-digit", month: "short", year: "numeric" });
}

export function fmtDateTime(d: string | Date | null | undefined, locale: Locale): string {
  if (!d) return "—";
  return new Date(d).toLocaleString(intl(locale), {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function fmtTime(d: string | Date | null | undefined, locale: Locale): string {
  if (!d) return "—";
  return new Date(d).toLocaleTimeString(intl(locale), { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

export function fmtDuration(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = String(m).padStart(2, "0");
  const ss = String(s).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function fmtNum(n: number | null | undefined, digits = 0): string {
  if (n == null || Number.isNaN(n)) return "—";
  return n.toLocaleString("ru-RU", { maximumFractionDigits: digits, minimumFractionDigits: 0 });
}

export function fmtPercent(n: number | null | undefined): string {
  if (n == null || Number.isNaN(n)) return "—";
  return `${Math.round(n * 100)}%`;
}

export function cx(...parts: unknown[]): string {
  return parts.filter((p): p is string => typeof p === "string" && p.length > 0).join(" ");
}
