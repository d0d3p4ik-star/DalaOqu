"use client";
import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { motion } from "framer-motion";
import { ArrowRight, Clock, Code2, KeyRound, ListOrdered, User } from "lucide-react";
import { Wordmark, Attribution } from "@/components/brand";
import { LocaleSwitch } from "@/components/locale-switch";
import { Button, ButtonLink } from "@/components/ui/button";
import { Field, FormError, Input } from "@/components/ui/form";
import { StatusBadge } from "@/components/ui/badge";
import { Alert, CopyButton } from "@/components/ui/misc";
import { api, ApiClientError } from "@/lib/client/api";
import { useAction, useDebounced } from "@/lib/client/hooks";
import { useI18n } from "@/lib/i18n/client";

interface Preview {
  id: string;
  code: string;
  status: string;
  title: string;
  teacher: string;
  school: string;
  language: "CPP" | "PYTHON";
  durationMinutes: number;
  mode: "EXAM" | "PRACTICE";
  problemCount: number;
  requiresRegistration: boolean;
  acceptingParticipants: boolean;
  joined: boolean;
}

const normalizeCode = (v: string) => {
  const digits = v.toUpperCase().replace(/^DALA-?/, "").replace(/\D/g, "").slice(0, 6);
  return digits ? `DALA-${digits}` : "";
};

function JoinForm() {
  const { t } = useI18n();
  const router = useRouter();
  const sp = useSearchParams();
  const [code, setCode] = useState(normalizeCode(sp.get("code") ?? ""));
  const [name, setName] = useState("");
  const [rejoin, setRejoin] = useState("");
  const [showRejoin, setShowRejoin] = useState(false);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [issued, setIssued] = useState<{ rejoinCode: string; number: number } | null>(null);
  const join = useAction();
  const dCode = useDebounced(code, 350);

  useEffect(() => {
    setPreview(null);
    setPreviewError(null);
    if (!/^DALA-\d{6}$/.test(dCode)) return;
    api<Preview>(`rooms/${dCode}/status`)
      .then(setPreview)
      .catch((e) => setPreviewError(e instanceof ApiClientError ? e.code : "NETWORK_ERROR"));
  }, [dCode]);

  const submit = () =>
    join.run(async () => {
      const r = await api<{ reconnected: boolean; rejoinCode: string | null; number: number }>(`rooms/${code}/join`, {
        body: { displayName: name.trim() || "Student", rejoinCode: showRejoin && rejoin.trim() ? rejoin.trim() : undefined },
      });
      if (r.rejoinCode) setIssued({ rejoinCode: r.rejoinCode, number: r.number });
      else router.push("/exam");
    });

  if (issued) {
    return (
      <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="space-y-5">
        <div>
          <h1 className="text-[22px] font-semibold tracking-[-0.015em]">{t("exam.join.joinedTitle")}</h1>
          <p className="mt-1 text-[13.5px] text-muted">{t("exam.join.joinedText", { number: issued.number })}</p>
        </div>
        <div className="rounded-lg border border-line bg-card p-5">
          <div className="text-[12.5px] text-muted">{t("exam.join.rejoinCode")}</div>
          <div className="mt-1 flex items-center justify-between gap-3">
            <span className="font-mono text-[28px] font-semibold tracking-[0.12em]">{issued.rejoinCode}</span>
            <CopyButton value={issued.rejoinCode} />
          </div>
          <p className="mt-2 text-[12.5px] text-muted">{t("exam.join.rejoinCodeHint")}</p>
        </div>
        <Button size="lg" className="w-full" icon={<ArrowRight className="size-4" />} onClick={() => router.push("/exam")}>{t("exam.join.continue")}</Button>
      </motion.div>
    );
  }

  const registrationNeeded = join.error && preview?.requiresRegistration;
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[24px] font-semibold tracking-[-0.02em]">{t("exam.join.title")}</h1>
        <p className="mt-1 text-[13.5px] text-muted">{t("exam.join.subtitle")}</p>
      </div>
      <form className="space-y-4" onSubmit={(e) => (e.preventDefault(), submit())}>
        <FormError>{join.error}</FormError>
        <Field label={t("exam.join.code")}>
          <Input
            value={code}
            autoFocus={!code}
            inputMode="numeric"
            placeholder="DALA-000000"
            className="h-11 font-mono text-[17px] tracking-wider"
            onChange={(e) => setCode(normalizeCode(e.target.value))}
          />
        </Field>
        {previewError && <Alert tone="error">{t(`errors.${previewError === "ROOM_NOT_FOUND" ? "ROOM_NOT_FOUND" : previewError === "RATE_LIMITED" ? "RATE_LIMITED" : "NETWORK_ERROR"}`)}</Alert>}
        {preview && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="rounded-lg border border-line bg-[#fafaf7] p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-[15px] font-semibold">{preview.title}</div>
                <div className="text-[12.5px] text-muted">{preview.teacher} · {preview.school}</div>
              </div>
              <StatusBadge status={preview.status} />
            </div>
            <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[12.5px] text-ink-2">
              <span className="inline-flex items-center gap-1"><Code2 className="size-3.5 text-muted" />{t(`lang.${preview.language}`)}</span>
              <span className="inline-flex items-center gap-1"><Clock className="size-3.5 text-muted" />{preview.durationMinutes ? `${preview.durationMinutes} ${t("common.min")}` : t("exam.untimed")}</span>
              <span className="inline-flex items-center gap-1"><ListOrdered className="size-3.5 text-muted" />{t("exam.problemsCount", { count: preview.problemCount })}</span>
            </div>
            {!preview.acceptingParticipants && !preview.joined && <p className="mt-3 text-[12.5px] text-error">{t("exam.join.closed")}</p>}
            {preview.requiresRegistration && (
              <p className="mt-3 text-[12.5px] text-ink-2">
                {t("exam.join.registrationRequired")}{" "}
                <Link className="font-medium text-accent hover:underline" href={`/login?next=${encodeURIComponent(`/join?code=${preview.code}`)}`}>{t("exam.join.signIn")}</Link>
              </p>
            )}
          </motion.div>
        )}
        {preview?.joined ? (
          <ButtonLink href="/exam" size="lg" className="w-full" icon={<ArrowRight className="size-4" />}>{t("exam.join.backToExam")}</ButtonLink>
        ) : (
          <>
            <Field label={t("exam.join.name")} hint={preview?.requiresRegistration ? t("exam.join.nameFromAccount") : t("exam.join.nameHint")}>
              <div className="relative">
                <User className="pointer-events-none absolute left-3 top-3 size-4 text-muted" />
                <Input className="h-11 pl-9" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
              </div>
            </Field>
            {showRejoin ? (
              <Field label={t("exam.join.rejoinCode")} hint={t("exam.join.rejoinHint")}>
                <div className="relative">
                  <KeyRound className="pointer-events-none absolute left-3 top-3 size-4 text-muted" />
                  <Input className="h-11 pl-9 font-mono uppercase tracking-wider" maxLength={12} value={rejoin} onChange={(e) => setRejoin(e.target.value.toUpperCase())} />
                </div>
              </Field>
            ) : (
              <button type="button" className="text-[13px] text-muted hover:text-ink" onClick={() => setShowRejoin(true)}>{t("exam.join.haveRejoin")}</button>
            )}
            <Button
              type="submit"
              size="lg"
              className="w-full"
              loading={join.busy}
              disabled={!/^DALA-\d{6}$/.test(code) || (!preview?.requiresRegistration && name.trim().length < 2) || (preview ? !preview.acceptingParticipants && !(showRejoin && rejoin) : false)}
              icon={<ArrowRight className="size-4" />}
            >
              {showRejoin && rejoin ? t("exam.join.reconnect") : t("exam.join.submit")}
            </Button>
            {registrationNeeded && (
              <ButtonLink href={`/login?next=${encodeURIComponent(`/join?code=${code}`)}`} variant="secondary" className="w-full">{t("exam.join.signIn")}</ButtonLink>
            )}
          </>
        )}
      </form>
    </div>
  );
}

export default function JoinPage() {
  const { t } = useI18n();
  return (
    <div className="flex min-h-screen flex-col">
      <header className="flex items-center justify-between px-6 py-5">
        <Wordmark />
        <LocaleSwitch />
      </header>
      <main className="flex flex-1 items-start justify-center px-6 pb-16 pt-[8vh]">
        <div className="w-full max-w-[420px]">
          <Suspense>
            <JoinForm />
          </Suspense>
          <p className="mt-8 text-center text-[12.5px] text-muted">
            {t("exam.join.teacherPrompt")} <Link href="/login" className="font-medium text-ink hover:underline">{t("exam.join.teacherLogin")}</Link>
          </p>
        </div>
      </main>
      <footer className="pb-6 text-center">
        <Attribution className="justify-center" />
      </footer>
    </div>
  );
}
