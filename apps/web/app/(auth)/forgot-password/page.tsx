"use client";
import { useState } from "react";
import Link from "next/link";
import { MailCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, FormError, Input } from "@/components/ui/form";
import { api } from "@/lib/client/api";
import { useAction } from "@/lib/client/hooks";
import { useT } from "@/lib/i18n/client";

export default function ForgotPasswordPage() {
  const t = useT();
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const { busy, error, run } = useAction();

  if (sent) {
    return (
      <div>
        <div className="mb-4 flex size-10 items-center justify-center rounded-lg border border-line bg-card text-accent">
          <MailCheck className="size-5" />
        </div>
        <h1 className="text-[22px] font-semibold tracking-[-0.02em]">{t("auth.forgot.sentTitle")}</h1>
        <p className="mt-2 text-[14px] leading-relaxed text-muted">{t("auth.forgot.sentText")}</p>
        <Link href="/login" className="mt-6 inline-block text-[13.5px] font-medium text-accent hover:underline">{t("auth.forgot.backToLogin")}</Link>
      </div>
    );
  }
  return (
    <div>
      <h1 className="text-[24px] font-semibold tracking-[-0.02em]">{t("auth.forgot.title")}</h1>
      <p className="mt-1.5 text-[14px] text-muted">{t("auth.forgot.subtitle")}</p>
      <form
        className="mt-7 space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          const r = await run(() => api("auth/password/forgot", { body: { email } }));
          if (r) setSent(true);
        }}
      >
        <FormError>{error}</FormError>
        <Field label={t("auth.register.email")} htmlFor="email">
          <Input id="email" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Button type="submit" size="lg" className="w-full" loading={busy}>{t("auth.forgot.submit")}</Button>
      </form>
      <Link href="/login" className="mt-6 inline-block text-[13.5px] text-muted hover:text-ink">{t("auth.forgot.backToLogin")}</Link>
    </div>
  );
}
