"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import QRCode from "qrcode";
import { ShieldCheck } from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Field, FormError, Input } from "@/components/ui/form";
import { Badge } from "@/components/ui/badge";
import { DefinitionList, PageHeader } from "@/components/ui/misc";
import { useToast } from "@/components/ui/toast";
import { api } from "@/lib/client/api";
import { useAction } from "@/lib/client/hooks";
import { useT } from "@/lib/i18n/client";
import { PasswordForm } from "./password-form";

interface Props {
  user: { fullName: string; email: string; username: string; role: string; school: string | null; mfaEnabled: boolean };
}

function MfaCard({ enabled }: { enabled: boolean }) {
  const t = useT();
  const router = useRouter();
  const toast = useToast();
  const [setup, setSetup] = useState<{ secret: string; qr: string } | null>(null);
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const { busy, error, run } = useAction();

  return (
    <Card>
      <CardHeader
        title={t("auth.account.mfaTitle")}
        description={t("auth.account.mfaText")}
        actions={enabled ? <Badge tone="success" dot>{t("common.enabled")}</Badge> : <Badge tone="outline">{t("common.disabled")}</Badge>}
      />
      <CardBody className="space-y-4">
        <FormError>{error}</FormError>
        {!enabled && !setup && (
          <Button
            variant="secondary"
            icon={<ShieldCheck className="size-4" />}
            loading={busy}
            onClick={() =>
              run(async () => {
                const r = await api<{ secret: string; otpauthUrl: string }>("auth/mfa", { body: { action: "setup" } });
                setSetup({ secret: r.secret, qr: await QRCode.toDataURL(r.otpauthUrl, { margin: 1, width: 180 }) });
              })
            }
          >
            {t("auth.account.mfaSetup")}
          </Button>
        )}
        {!enabled && setup && (
          <div className="flex flex-col gap-5 sm:flex-row">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={setup.qr} alt="QR" className="size-[180px] rounded-md border border-line" />
            <div className="flex-1 space-y-3">
              <p className="text-[13px] text-muted">{t("auth.account.mfaScan")}</p>
              <code className="block break-all rounded-md border border-line bg-subtle px-3 py-2 font-mono text-[12.5px]">{setup.secret}</code>
              <Field label={t("auth.login.mfaCode")} htmlFor="code">
                <Input id="code" inputMode="numeric" maxLength={6} className="font-mono tracking-[0.3em]" value={code} onChange={(e) => setCode(e.target.value)} />
              </Field>
              <Button
                loading={busy}
                onClick={() =>
                  run(async () => {
                    await api("auth/mfa", { body: { action: "enable", code } });
                    toast(t("auth.account.mfaEnabled"));
                    setSetup(null);
                    router.refresh();
                  })
                }
              >
                {t("auth.account.mfaConfirm")}
              </Button>
            </div>
          </div>
        )}
        {enabled && (
          <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
            <Field label={t("auth.login.password")} htmlFor="mfa-pw">
              <Input id="mfa-pw" type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
            </Field>
            <Field label={t("auth.login.mfaCode")} htmlFor="mfa-code">
              <Input id="mfa-code" inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value)} />
            </Field>
            <Button
              variant="danger"
              loading={busy}
              onClick={() =>
                run(async () => {
                  await api("auth/mfa", { body: { action: "disable", password, code } });
                  toast(t("auth.account.mfaDisabled"));
                  router.refresh();
                })
              }
            >
              {t("auth.account.mfaDisable")}
            </Button>
          </div>
        )}
      </CardBody>
    </Card>
  );
}

export function AccountView({ user }: Props) {
  const t = useT();
  const toast = useToast();
  const { busy, run } = useAction();
  return (
    <div className="space-y-6">
      <PageHeader title={t("nav.account")} description={t("auth.account.subtitle")} />
      <Card>
        <CardHeader title={t("auth.account.profile")} />
        <CardBody className="py-1">
          <DefinitionList
            items={[
              { label: t("auth.register.fullName"), value: user.fullName },
              { label: t("auth.register.email"), value: user.email },
              { label: t("auth.register.username"), value: <span className="font-mono text-[13px]">{user.username}</span> },
              { label: t("auth.account.role"), value: t(`role.${user.role}`) },
              ...(user.school ? [{ label: t("common.school"), value: user.school }] : []),
            ]}
          />
        </CardBody>
      </Card>
      <Card>
        <CardHeader title={t("auth.account.changePassword")} />
        <CardBody>
          <PasswordForm />
        </CardBody>
      </Card>
      <MfaCard enabled={user.mfaEnabled} />
      <Card>
        <CardHeader title={t("auth.account.sessionsTitle")} description={t("auth.account.sessionsText")} />
        <CardBody>
          <Button
            variant="secondary"
            loading={busy}
            onClick={() =>
              run(async () => {
                await api("auth/sessions/revoke", { body: {} });
                toast(t("auth.account.sessionsRevoked"));
              })
            }
          >
            {t("auth.account.revokeSessions")}
          </Button>
        </CardBody>
      </Card>
    </div>
  );
}
