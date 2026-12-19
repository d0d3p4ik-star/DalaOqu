"use client";
import { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Field, FormError, Input } from "@/components/ui/form";
import { Alert } from "@/components/ui/misc";
import { api } from "@/lib/client/api";
import { useAction } from "@/lib/client/hooks";
import { useT } from "@/lib/i18n/client";

function ResetForm() {
  const t = useT();
  const token = useSearchParams().get("token") ?? "";
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [done, setDone] = useState(false);
  const { busy, error, setError, run } = useAction();

  if (done) {
    return (
      <div className="space-y-5">
        <Alert tone="success" title={t("auth.reset.doneTitle")}>{t("auth.reset.doneText")}</Alert>
        <Link href="/login" className="text-[13.5px] font-medium text-accent hover:underline">{t("auth.forgot.backToLogin")}</Link>
      </div>
    );
  }
  return (
    <div>
      <h1 className="text-[24px] font-semibold tracking-[-0.02em]">{t("auth.reset.title")}</h1>
      <p className="mt-1.5 text-[14px] text-muted">{t("auth.register.passwordRules")}</p>
      <form
        className="mt-7 space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          if (pw !== pw2) return setError(t("errors.field.PASSWORD_MISMATCH"));
          const r = await run(() => api("auth/password/reset", { body: { token, newPassword: pw, newPasswordConfirm: pw2 } }));
          if (r) setDone(true);
        }}
      >
        {!token && <Alert tone="error">{t("errors.INVALID_RESET_TOKEN")}</Alert>}
        <FormError>{error}</FormError>
        <Field label={t("auth.reset.newPassword")} htmlFor="pw">
          <Input id="pw" type="password" autoComplete="new-password" minLength={10} required value={pw} onChange={(e) => setPw(e.target.value)} />
        </Field>
        <Field label={t("auth.register.passwordConfirm")} htmlFor="pw2">
          <Input id="pw2" type="password" autoComplete="new-password" required value={pw2} onChange={(e) => setPw2(e.target.value)} />
        </Field>
        <Button type="submit" size="lg" className="w-full" loading={busy} disabled={!token}>{t("auth.reset.submit")}</Button>
      </form>
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense>
      <ResetForm />
    </Suspense>
  );
}
