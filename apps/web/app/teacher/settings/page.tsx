"use client";
import { useEffect, useState } from "react";
import { Save } from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Button, ButtonLink } from "@/components/ui/button";
import { Field, FormError, Input, Select } from "@/components/ui/form";
import { DefinitionList, LoadingBlock, PageHeader } from "@/components/ui/misc";
import { LocaleSwitch } from "@/components/locale-switch";
import { useToast } from "@/components/ui/toast";
import { JudgeStatus } from "@/components/teacher/judge-status";
import { api } from "@/lib/client/api";
import { useAction, useApi } from "@/lib/client/hooks";
import { useI18n } from "@/lib/i18n/client";

interface Settings {
  defaultLanguage: "CPP" | "PYTHON";
  defaultDurationMinutes: number;
  defaultAttempts: number | null;
  monitorSound: boolean;
}
interface School {
  name: string;
  city: string;
  country: string;
  effectiveStatus: string;
  expiresAt: string | null;
}

export default function TeacherSettingsPage() {
  const { t } = useI18n();
  const toast = useToast();
  const { data } = useApi<Settings>("teacher/settings");
  const { data: school } = useApi<School>("school");
  const { data: ai } = useApi<{ enabled: boolean; configured: boolean; remaining: number; limit: number }>("ai/status");
  const [f, setF] = useState<Settings | null>(null);
  const save = useAction();
  useEffect(() => {
    if (data) setF(data);
  }, [data]);
  if (!f) return <LoadingBlock />;

  return (
    <div>
      <PageHeader title={t("teacher.settings.title")} description={t("teacher.settings.subtitle")} actions={<ButtonLink href="/account" variant="secondary">{t("nav.account")}</ButtonLink>} />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title={t("teacher.settings.defaults")} description={t("teacher.settings.defaultsHint")} />
          <CardBody>
            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                save.run(async () => {
                  await api("teacher/settings", { method: "PATCH", body: { ...f, defaultDurationMinutes: Number(f.defaultDurationMinutes) } });
                  toast(t("common.saved"));
                });
              }}
            >
              <FormError>{save.error}</FormError>
              <Field label={t("teacher.assessments.language")}>
                <Select value={f.defaultLanguage} onChange={(e) => setF({ ...f, defaultLanguage: e.target.value as Settings["defaultLanguage"] })}>
                  <option value="PYTHON">Python</option>
                  <option value="CPP">C++</option>
                </Select>
              </Field>
              <Field label={t("teacher.settings.defaultDuration")}>
                <Input type="number" min={1} max={600} value={f.defaultDurationMinutes} onChange={(e) => setF({ ...f, defaultDurationMinutes: Number(e.target.value) })} />
              </Field>
              <Field label={t("teacher.assessments.attempts")}>
                <Select value={f.defaultAttempts === null ? "null" : String(f.defaultAttempts)} onChange={(e) => setF({ ...f, defaultAttempts: e.target.value === "null" ? null : Number(e.target.value) })}>
                  {[1, 2, 3, 5].map((n) => <option key={n} value={n}>{n}</option>)}
                  <option value="null">{t("common.unlimited")}</option>
                </Select>
              </Field>
              <Button type="submit" icon={<Save className="size-4" />} loading={save.busy}>{t("common.save")}</Button>
            </form>
          </CardBody>
        </Card>
        <div className="space-y-6">
          <Card>
            <CardHeader title={t("common.language")} />
            <CardBody>
              <LocaleSwitch />
            </CardBody>
          </Card>
          <Card>
            <CardHeader title={t("teacher.settings.school")} />
            <CardBody>
              {school ? (
                <DefinitionList
                  items={[
                    { label: t("common.school"), value: school.name },
                    { label: t("teacher.settings.location"), value: `${school.city}, ${school.country}` },
                    { label: t("common.status"), value: t(`status.${school.effectiveStatus}`) },
                  ]}
                />
              ) : (
                <LoadingBlock />
              )}
            </CardBody>
          </Card>
          <Card>
            <CardHeader title={t("teacher.settings.services")} />
            <CardBody>
              <DefinitionList
                items={[
                  { label: t("teacher.settings.judge"), value: <JudgeStatus /> },
                  {
                    label: t("teacher.settings.ai"),
                    value: ai ? (ai.enabled ? t("teacher.settings.aiQuota", { remaining: ai.remaining, limit: ai.limit }) : ai.configured ? t("teacher.ai.disabled") : t("teacher.ai.notConfigured")) : "…",
                  },
                ]}
              />
            </CardBody>
          </Card>
        </div>
      </div>
    </div>
  );
}
