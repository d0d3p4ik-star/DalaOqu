"use client";
import { useApi } from "@/lib/client/hooks";
import { useT } from "@/lib/i18n/client";
import { Badge } from "@/components/ui/badge";

interface Health {
  configured: boolean;
  available: boolean;
  health: { queueLength: number; running: number; concurrency: number; sandbox: "container" | "unsafe-local" } | null;
}

/** Judge Worker availability, polled every 15 s. */
export function JudgeStatus({ compact }: { compact?: boolean }) {
  const t = useT();
  const { data } = useApi<Health>("judge/health", { pollMs: 15000 });
  if (!data) return null;
  if (!data.configured) return <Badge tone="warning" dot>{t("teacher.judge.notConfigured")}</Badge>;
  if (!data.available) return <Badge tone="error" dot>{t("teacher.judge.unavailable")}</Badge>;
  return (
    <span className="inline-flex items-center gap-2">
      <Badge tone="success" dot>{t("teacher.judge.online")}</Badge>
      {!compact && data.health && (
        <span className="text-[12px] text-muted">
          {t("teacher.judge.queue", { queue: data.health.queueLength, running: data.health.running })}
        </span>
      )}
      {data.health?.sandbox === "unsafe-local" && <Badge tone="warning">{t("teacher.judge.unsafeLocal")}</Badge>}
    </span>
  );
}
