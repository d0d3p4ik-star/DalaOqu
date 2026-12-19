"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { ArrowRight, KeyRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, FormError, Input } from "@/components/ui/form";
import { api, ApiClientError } from "@/lib/client/api";
import { useErrorText } from "@/lib/client/hooks";
import { useT } from "@/lib/i18n/client";

const schema = z.object({
  identifier: z.string().trim().min(1, "required"),
  password: z.string().min(1, "required"),
  mfaCode: z.string().optional(),
});
type Values = z.infer<typeof schema>;

export function LoginForm({ next }: { next: string | null }) {
  const t = useT();
  const router = useRouter();
  const errText = useErrorText();
  const [error, setError] = useState<string | null>(null);
  const [needMfa, setNeedMfa] = useState(false);
  const { register, handleSubmit, formState } = useForm<Values>({ resolver: zodResolver(schema) });

  const onSubmit = async (v: Values) => {
    setError(null);
    try {
      const res = await api<{ redirect: string; mustChangePassword: boolean; role: string }>("auth/login", {
        body: { identifier: v.identifier, password: v.password, mfaCode: needMfa ? v.mfaCode : undefined },
      });
      router.push(!res.mustChangePassword && next ? next : res.redirect);
      router.refresh();
    } catch (e) {
      if (e instanceof ApiClientError && e.code === "MFA_REQUIRED") {
        setNeedMfa(true);
        return;
      }
      setError(errText(e));
    }
  };

  return (
    <div>
      <h1 className="text-[24px] font-semibold tracking-[-0.02em]">{t("auth.login.title")}</h1>
      <p className="mt-1.5 text-[14px] text-muted">{t("auth.login.subtitle")}</p>
      <form onSubmit={handleSubmit(onSubmit)} className="mt-7 space-y-4" noValidate>
        <FormError>{error}</FormError>
        <Field label={t("auth.login.identifier")} htmlFor="identifier" error={formState.errors.identifier && t("errors.field.required")}>
          <Input id="identifier" autoComplete="username" autoFocus {...register("identifier")} aria-invalid={!!formState.errors.identifier} />
        </Field>
        <Field
          label={
            <span className="flex items-center justify-between">
              <span>{t("auth.login.password")}</span>
              <Link href="/forgot-password" className="text-[12.5px] font-normal text-accent hover:underline">
                {t("auth.login.forgot")}
              </Link>
            </span>
          }
          htmlFor="password"
          error={formState.errors.password && t("errors.field.required")}
        >
          <Input id="password" type="password" autoComplete="current-password" {...register("password")} aria-invalid={!!formState.errors.password} />
        </Field>
        {needMfa && (
          <Field label={t("auth.login.mfaCode")} htmlFor="mfaCode" hint={t("auth.login.mfaHint")}>
            <Input id="mfaCode" inputMode="numeric" autoComplete="one-time-code" maxLength={6} autoFocus className="font-mono tracking-[0.3em]" {...register("mfaCode")} />
          </Field>
        )}
        <Button type="submit" className="w-full" size="lg" loading={formState.isSubmitting} icon={needMfa ? <KeyRound className="size-4" /> : undefined}>
          {t("auth.login.submit")}
        </Button>
      </form>
      <div className="mt-8 space-y-3 border-t border-line pt-6 text-[13.5px]">
        <Link href="/join" className="group flex items-center justify-between rounded-lg border border-line bg-card px-4 py-3 hover:border-line-strong">
          <span>
            <span className="block font-medium text-ink">{t("auth.login.studentCta")}</span>
            <span className="block text-[12.5px] text-muted">{t("auth.login.studentCtaHint")}</span>
          </span>
          <ArrowRight className="size-4 text-muted transition-transform group-hover:translate-x-0.5" />
        </Link>
        <p className="text-muted">
          {t("auth.login.teacherNoAccount")}{" "}
          <Link href="/register" className="font-medium text-accent hover:underline">
            {t("auth.login.registerLink")}
          </Link>
        </p>
      </div>
    </div>
  );
}
