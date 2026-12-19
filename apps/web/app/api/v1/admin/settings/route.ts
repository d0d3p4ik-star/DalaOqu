import { route, readBody } from "@/lib/server/api";
import { requireSuperAdmin } from "@/lib/server/rbac";
import { getSettings, platformSettingsSchema, updateSettings } from "@/lib/server/settings";
import { audit } from "@/lib/server/audit";
import { env } from "@/lib/server/env";
import { patchSchema } from "@/lib/server/patch";

export const GET = route(async () => {
  await requireSuperAdmin();
  return {
    settings: await getSettings(),
    integrations: {
      gemini: env.geminiKey ? "configured" : "not_configured",
      judgeWorker: env.judgeUrl && env.judgeSecret ? "configured" : "not_configured",
      email: process.env.SMTP_URL && process.env.MAIL_FROM ? "configured" : "not_configured",
    },
  };
});

export const PATCH = route(async ({ req, ip }) => {
  const admin = await requireSuperAdmin();
  const patch = await readBody(req, patchSchema(platformSettingsSchema, { strict: true }), 8192);
  const settings = await updateSettings(patch, admin.id);
  await audit({ actorId: admin.id, actorLabel: admin.email, action: "settings.updated", targetType: "PlatformSetting", metadata: { changed: Object.keys(patch) }, ip });
  return { settings };
});
