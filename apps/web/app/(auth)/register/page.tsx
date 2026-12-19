"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Field, FormError, Input } from "@/components/ui/form";
import { api } from "@/lib/client/api";
import { useErrorText } from "@/lib/client/hooks";
import { applyServerErrors, fieldMessage } from "@/lib/client/form";
import { useT } from "@/lib/i18n/client";

const schema = z
  .object({
    fullName: z.string().trim().min(2, "required"),
    email: z.string().trim().email("INVALID_EMAIL"),
    username: z.string().trim().min(3, "INVALID_USERNAME").max(32).regex(/^[a-zA-Z0-9_.-]+$/, "INVALID_USERNAME"),
    password: z.string().min(10, "PASSWORD_TOO_SHORT").max(128, "PASSWORD_TOO_LONG"),
    passwordConfirm: z.string(),
    schoolKey: z.string().trim().min(8, "required"),
    invitationKey: z.string().trim().min(8, "required"),
  })
  .refine((d) => d.password === d.passwordConfirm, { message: "PASSWORD_MISMATCH", path: ["passwordConfirm"] });
type Values = z.infer<typeof schema>;

export default function RegisterPage() {
  const t = useT();
  const router = useRouter();
  const errText = useErrorText();
  const [error, setError] = useState<string | null>(null);
  const { register, handleSubmit, formState, setError: setFieldError } = useForm<Values>({ resolver: zodResolver(schema) });
  const err = (k: keyof Values) => fieldMessage(t, formState.errors[k]?.message);

  const onSubmit = async (v: Values) => {
    setError(null);
    try {
      const res = await api<{ redirect: string }>("auth/register/teacher", { body: v });
      router.push(res.redirect);
      router.refresh();
    } catch (e) {
      if (!applyServerErrors(e, setFieldError, t)) setError(errText(e));
    }
  };

  return (
    <div>
      <h1 className="text-[24px] font-semibold tracking-[-0.02em]">{t("auth.register.title")}</h1>
      <p className="mt-1.5 text-[14px] text-muted">{t("auth.register.subtitle")}</p>
      <form onSubmit={handleSubmit(onSubmit)} className="mt-7 space-y-4" noValidate>
        <FormError>{error}</FormError>
        <Field label={t("auth.register.fullName")} htmlFor="fullName" error={err("fullName")}>
          <Input id="fullName" autoComplete="name" {...register("fullName")} aria-invalid={!!formState.errors.fullName} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("auth.register.email")} htmlFor="email" error={err("email")}>
            <Input id="email" type="email" autoComplete="email" {...register("email")} aria-invalid={!!formState.errors.email} />
          </Field>
          <Field label={t("auth.register.username")} htmlFor="username" error={err("username")}>
            <Input id="username" autoComplete="username" {...register("username")} aria-invalid={!!formState.errors.username} />
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("auth.register.password")} htmlFor="password" error={err("password")}>
            <Input id="password" type="password" autoComplete="new-password" {...register("password")} aria-invalid={!!formState.errors.password} />
          </Field>
          <Field label={t("auth.register.passwordConfirm")} htmlFor="passwordConfirm" error={err("passwordConfirm")}>
            <Input id="passwordConfirm" type="password" autoComplete="new-password" {...register("passwordConfirm")} aria-invalid={!!formState.errors.passwordConfirm} />
          </Field>
        </div>
        <p className="-mt-1 text-[12.5px] text-muted">{t("auth.register.passwordRules")}</p>
        <div className="space-y-4 rounded-lg border border-line bg-[#fafaf7] p-4">
          <div className="text-[12.5px] text-muted">{t("auth.register.keysHint")}</div>
          <Field label={t("auth.register.schoolKey")} htmlFor="schoolKey" error={err("schoolKey")}>
            <Input id="schoolKey" placeholder="DALA-SCH-XXXX-XXXX-XXXX-XXXX" className="font-mono uppercase" autoComplete="off" spellCheck={false} {...register("schoolKey")} />
          </Field>
          <Field label={t("auth.register.invitationKey")} htmlFor="invitationKey" error={err("invitationKey")}>
            <Input id="invitationKey" placeholder="DALA-TCH-XXXX-XXXX-XXXX-XXXX" className="font-mono uppercase" autoComplete="off" spellCheck={false} {...register("invitationKey")} />
          </Field>
        </div>
        <Button type="submit" className="w-full" size="lg" loading={formState.isSubmitting}>
          {t("auth.register.submit")}
        </Button>
        <p className="text-[12.5px] text-muted">
          {t("auth.register.consent")}{" "}
          <Link href="/terms" className="text-accent hover:underline">{t("public.footer.terms")}</Link>
          {" · "}
          <Link href="/privacy" className="text-accent hover:underline">{t("public.footer.privacy")}</Link>
        </p>
      </form>
      <p className="mt-6 border-t border-line pt-5 text-[13.5px] text-muted">
        {t("auth.register.haveAccount")}{" "}
        <Link href="/login" className="font-medium text-accent hover:underline">{t("auth.register.loginLink")}</Link>
      </p>
    </div>
  );
}
