"use client";
import { useI18n, useSetLocale } from "@/lib/i18n/client";
import { LOCALES } from "@/lib/i18n/config";
import { cx } from "@/lib/format";

const LABEL = { ru: "RU", kk: "ҚАЗ", en: "EN" } as const;

export function LocaleSwitch({ className }: { className?: string }) {
  const { locale, t } = useI18n();
  const setLocale = useSetLocale();
  return (
    <div className={cx("inline-flex rounded-md border border-line bg-card p-0.5", className)} role="group" aria-label={t("common.language")}>
      {LOCALES.map((l) => (
        <button
          key={l}
          onClick={() => l !== locale && setLocale(l)}
          aria-pressed={l === locale}
          className={cx(
            "h-6 rounded-[4px] px-2 text-[11.5px] font-medium transition-colors",
            l === locale ? "bg-ink text-white" : "text-muted hover:text-ink",
          )}
        >
          {LABEL[l]}
        </button>
      ))}
    </div>
  );
}
