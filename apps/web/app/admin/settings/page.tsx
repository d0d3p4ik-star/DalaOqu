"use client";
import { useEffect, useState } from "react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Field, FormError, Input, Switch, Textarea } from "@/components/ui/form";
import { Badge } from "@/components/ui/badge";
import { DefinitionList, LoadingBlock, PageHeader } from "@/components/ui/misc";
import { useToast } from "@/components/ui/toast";
import { api } from "@/lib/client/api";
import { useAction, useApi } from "@/lib/client/hooks";
import { useT } from "@/lib/i18n/client";

interface Settings {
  teacherRegistrationOpen: boolean;
  aiEnabled: boolean;
  aiDailyLimitPerTeacher: number;
  maxRoomParticipants: number;
  announcementRu: string;
  announcementKk: string;
  announcementEn: string;
}

export default function PlatformSettingsPage() {
  const t = useT();
  const toast = useToast();
  const { data } = useApi<{ settings: Settings; integrations: Record<string, string> }>("admin/settings");
  const [s, setS] = useState<Settings | null>(null);
  const { busy, error, run } = useAction();
  useEffect(() => {
    if (data) setS(data.settings);
  }, [data]);
  if (!data || !s) return <LoadingBlock />;
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => setS((x) => (x ? { ...x, [k]: v } : x));

  return (
    <div className="max-w-3xl space-y-5">
      <PageHeader title={t("admin.settings.title")} description={t("admin.settings.subtitle")} />
      <FormError>{error}</FormError>
      <Card>
        <CardHeader title={t("admin.settings.access")} />
        <CardBody className="space-y-5">
          <Switch checked={s.teacherRegistrationOpen} onChange={(v) => set("teacherRegistrationOpen", v)} label={t("admin.settings.registrationOpen")} description={t("admin.settings.registrationOpenHint")} />
          <Field label={t("admin.settings.maxRoomParticipants")}>
            <Input type="number" min={1} max={1000} className="w-40" value={s.maxRoomParticipants} onChange={(e) => set("maxRoomParticipants", Number(e.target.value))} />
          </Field>
        </CardBody>
      </Card>
      <Card>
        <CardHeader title={t("admin.settings.ai")} />
        <CardBody className="space-y-5">
          <Switch checked={s.aiEnabled} onChange={(v) => set("aiEnabled", v)} label={t("admin.settings.aiEnabled")} description={t("admin.settings.aiEnabledHint")} />
          <Field label={t("admin.settings.aiDailyLimit")} hint={t("admin.settings.aiDailyLimitHint")}>
            <Input type="number" min={0} max={500} className="w-40" value={s.aiDailyLimitPerTeacher} onChange={(e) => set("aiDailyLimitPerTeacher", Number(e.target.value))} />
          </Field>
        </CardBody>
      </Card>
      <Card>
        <CardHeader title={t("admin.settings.announcement")} description={t("admin.settings.announcementHint")} />
        <CardBody className="space-y-4">
          <Field label="Русский">
            <Textarea rows={2} value={s.announcementRu} onChange={(e) => set("announcementRu", e.target.value)} />
          </Field>
          <Field label="Қазақша">
            <Textarea rows={2} value={s.announcementKk} onChange={(e) => set("announcementKk", e.target.value)} />
          </Field>
          <Field label="English">
            <Textarea rows={2} value={s.announcementEn} onChange={(e) => set("announcementEn", e.target.value)} />
          </Field>
        </CardBody>
      </Card>
      <div>
        <Button
          loading={busy}
          onClick={() =>
            run(async () => {
              await api("admin/settings", { method: "PATCH", body: s });
              toast(t("common.saved"));
            })
          }
        >
          {t("common.saveChanges")}
        </Button>
      </div>
      <Card>
        <CardHeader title={t("admin.settings.integrations")} description={t("admin.settings.integrationsHint")} />
        <CardBody className="py-1">
          <DefinitionList
            items={Object.entries(data.integrations).map(([k, v]) => ({
              label: t(`admin.settings.integration.${k}`),
              value: v === "configured" ? <Badge tone="success" dot>{t("admin.settings.configured")}</Badge> : <Badge tone="outline">{t("admin.settings.notConfigured")}</Badge>,
            }))}
          />
        </CardBody>
      </Card>
    </div>
  );
}
