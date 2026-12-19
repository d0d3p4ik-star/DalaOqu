"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Field, FormError, Input } from "@/components/ui/form";
import { useToast } from "@/components/ui/toast";
import { api, ApiClientError } from "@/lib/client/api";
import { useAction } from "@/lib/client/hooks";
import { fieldMessage } from "@/lib/client/form";
import { useT } from "@/lib/i18n/client";

export function PasswordForm({ forced }: { forced?: boolean }) {
  const t = useT();
  const router = useRouter();
  const toast = useToast();
  const [cur, setCur] = useState("");
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const { busy, error, setError, run } = useAction();

  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        if (pw !== pw2) return setError(t("errors.field.PASSWORD_MISMATCH"));
        try {
          const r = await api<{ redirect: string }>("auth/password/change", {
            body: { currentPassword: cur, newPassword: pw, newPasswordConfirm: pw2 },
          });
          toast(t("auth.account.passwordChanged"));
          setCur("");
          setPw("");
          setPw2("");
          if (forced) {
            router.push(r.redirect);
            router.refresh();
          }
        } catch (err) {
          if (err instanceof ApiClientError && err.code === "VALIDATION_ERROR" && Array.isArray(err.details) && err.details[0]) {
            setError(fieldMessage(t, (err.details[0] as { message: string }).message) ?? null);
          } else await run(() => Promise.reject(err));
        }
      }}
    >
      <FormError>{error}</FormError>
      <Field label={t("auth.account.currentPassword")} htmlFor="cur">
        <Input id="cur" type="password" autoComplete="current-password" required value={cur} onChange={(e) => setCur(e.target.value)} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("auth.reset.newPassword")} htmlFor="pw">
          <Input id="pw" type="password" autoComplete="new-password" required minLength={10} value={pw} onChange={(e) => setPw(e.target.value)} />
        </Field>
        <Field label={t("auth.register.passwordConfirm")} htmlFor="pw2">
          <Input id="pw2" type="password" autoComplete="new-password" required value={pw2} onChange={(e) => setPw2(e.target.value)} />
        </Field>
      </div>
      <p className="text-[12.5px] text-muted">{t("auth.register.passwordRules")}</p>
      <Button type="submit" loading={busy}>{t("auth.account.changePassword")}</Button>
    </form>
  );
}
