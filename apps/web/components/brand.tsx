/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { cx } from "@/lib/format";

/**
 * DalaOqu's own typographic wordmark. "Dala" in ink, "Oqu" (Kazakh: "to read /
 * to study") in the accent green. It is
 * paired with the yurt symbol in <BrandLogo>.
 */
export function Wordmark({ className, href = "/", size = "md" }: { className?: string; href?: string | null; size?: "sm" | "md" | "lg" }) {
  const inner = (
    <span
      className={cx(
        "inline-flex items-baseline font-semibold tracking-[-0.035em] text-ink leading-none",
        size === "sm" && "text-[16px]",
        size === "md" && "text-[19px]",
        size === "lg" && "text-[28px]",
        className,
      )}
      aria-label="DalaOqu"
    >
      <span>Dala</span>
      <span className="text-accent">Oqu</span>
    </span>
  );
  return href ? (
    <Link href={href} className="inline-flex focus-visible:rounded">
      {inner}
    </Link>
  ) : (
    inner
  );
}

/** DalaOqu yurt symbol (from public/brand). `multiply` keeps the white margin invisible on tinted backgrounds. */
export function BrandSymbol({ size = 18, className }: { size?: number; className?: string }) {
  return (
    <img
      src="/brand/dalaoqu-symbol.webp"
      alt="DalaOqu"
      style={{ height: size, width: "auto", mixBlendMode: "multiply" }}
      className={cx("select-none", className)}
      draggable={false}
    />
  );
}

/** Full DalaOqu logo: yurt symbol + wordmark. */
export function BrandLogo({ height = 22, className }: { height?: number; className?: string }) {
  return (
    <span className={cx("inline-flex items-center gap-2", className)} style={{ height }}>
      <BrandSymbol size={height} />
      <Wordmark href={null} size={height >= 40 ? "lg" : "md"} />
    </span>
  );
}

/** Required attribution line. Kept verbatim in every language. */
export const ATTRIBUTION = "Powered by Amir Yermayan • DalaOqu";
export const CREATOR_INSTAGRAM = "https://www.instagram.com/amirisimus/";

/** Attribution text with the creator's name linking to his Instagram. */
export function AttributionText({ className }: { className?: string }) {
  return (
    <span className={className}>
      Powered by{" "}
      <a href={CREATOR_INSTAGRAM} target="_blank" rel="noopener noreferrer" className="underline-offset-2 hover:text-ink hover:underline">
        Amir Yermayan
      </a>{" "}
      • DalaOqu
    </span>
  );
}

export function Attribution({ className, withSymbol = true }: { className?: string; withSymbol?: boolean }) {
  return (
    <span className={cx("inline-flex items-center gap-2 text-[12px] text-muted", className)}>
      {withSymbol && <BrandSymbol size={14} className="opacity-80" />}
      <AttributionText />
    </span>
  );
}
