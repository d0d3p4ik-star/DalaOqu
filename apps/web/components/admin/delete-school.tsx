"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, FormError, Input } from "@/components/ui/form";
import { useToast } from "@/components/ui/toast";
import { api } from "@/lib/client/api";
import { useAction } from "@/lib/client/hooks";
import { useT } from "@/lib/i18n/client";

/** Danger zone: permanent school deletion, confirmed by typing the school identifier. */
export function DeleteSchoolCard({ school }: { school: { id: string; name: string; slug: string } }) {
  const t = useT();
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const { busy, error, run } = useAction();
  return (
    <Card className="mt-6 border-error/30">
      <CardHeader title={t("common.dangerZone")} />
      <CardBody className="flex flex-wrap items-center justify-between gap-4">
        <div className="max-w-xl text-[13px] text-ink-2">{t("admin.schools.deleteHint")}</div>
        <Button variant="danger" icon={<Trash2 className="size-4" />} onClick={() => (setTyped(""), setOpen(true))}>{t("admin.schools.delete")}</Button>
      </CardBody>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={t("admin.schools.deleteTitle", { name: school.name })}
        description={t("admin.schools.deleteText")}
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)}>{t("common.cancel")}</Button>
            <Button
              variant="danger"
              loading={busy}
              disabled={typed.trim() !== school.slug}
              onClick={() =>
                run(async () => {
                  await api(`admin/schools/${school.id}`, { method: "DELETE", body: { confirmSlug: typed.trim() } });
                  toast(t("admin.schools.deleted"));
                  router.push("/admin/schools");
                })
              }
            >
              {t("admin.schools.deleteConfirm")}
            </Button>
          </>
        }
      >
        <FormError>{error}</FormError>
        <Field label={t("admin.schools.deleteTypeSlug", { slug: school.slug })}>
          <Input value={typed} autoComplete="off" spellCheck={false} className="font-mono" onChange={(e) => setTyped(e.target.value)} />
        </Field>
      </Dialog>
    </Card>
  );
}
