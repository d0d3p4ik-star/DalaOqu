"use client";
import { useState } from "react";
import { Eye, EyeOff, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm";
import { CopyButton } from "@/components/ui/misc";
import { useToast } from "@/components/ui/toast";
import { api } from "@/lib/client/api";
import { useAction } from "@/lib/client/hooks";
import { useT } from "@/lib/i18n/client";

export interface AdminKey {
  id: string;
  hint: string;
  rawKey: string | null;
  status: string;
  description: string | null;
}

/** Full key (hidden until revealed) with a copy button; legacy keys show only their hint. */
export function KeyValueCell({ k }: { k: AdminKey }) {
  const t = useT();
  const [shown, setShown] = useState(false);
  return (
    <div className="min-w-0">
      {k.rawKey ? (
        <div className="flex flex-wrap items-center gap-1.5">
          <code className="font-mono text-[12.5px] tracking-wide">{shown ? k.rawKey : k.hint}</code>
          <button type="button" onClick={() => setShown(!shown)} className="rounded p-1 text-muted hover:bg-subtle hover:text-ink" aria-label={shown ? t("admin.keys.hide") : t("admin.keys.show")}>
            {shown ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
          </button>
          <CopyButton value={k.rawKey} className="h-7 px-2 text-[12px]" />
        </div>
      ) : (
        <div>
          <code className="font-mono text-[12.5px]">{k.hint}</code>
          <div className="text-[11.5px] text-muted">{t("admin.keys.legacyHidden")}</div>
        </div>
      )}
      {k.description && <div className="text-[11.5px] text-muted">{k.description}</div>}
    </div>
  );
}

/** Revoke (active keys) and permanent delete (any key). */
export function KeyRowActions({ k, onChanged }: { k: AdminKey; onChanged: () => void }) {
  const t = useT();
  const toast = useToast();
  const [confirm, setConfirm] = useState<"revoke" | "delete" | null>(null);
  const { busy, error, run } = useAction();
  return (
    <div className="inline-flex gap-1">
      {k.status === "ACTIVE" && (
        <Button size="sm" variant="ghost" className="text-error" onClick={() => setConfirm("revoke")}>{t("admin.keys.revoke")}</Button>
      )}
      <Button size="sm" variant="ghost" icon={<Trash2 className="size-3.5" />} onClick={() => setConfirm("delete")} aria-label={t("common.delete")} />
      <ConfirmDialog
        open={confirm !== null}
        onClose={() => setConfirm(null)}
        danger
        busy={busy}
        title={confirm === "delete" ? t("admin.keys.deleteTitle") : t("admin.keys.revokeTitle")}
        text={confirm === "delete" ? t("admin.keys.deleteText", { hint: k.hint }) : t("admin.keys.revokeText", { hint: k.hint })}
        confirmLabel={confirm === "delete" ? t("common.delete") : t("admin.keys.revoke")}
        onConfirm={() =>
          run(async () => {
            if (confirm === "delete") await api(`admin/access-keys/${k.id}`, { method: "DELETE" });
            else await api(`admin/access-keys/${k.id}/revoke`, { body: {} });
            toast(confirm === "delete" ? t("admin.keys.deleted") : t("admin.keys.revoked"));
            setConfirm(null);
            onChanged();
          })
        }
      >
        {error && <p className="text-[13px] text-error">{error}</p>}
      </ConfirmDialog>
    </div>
  );
}
