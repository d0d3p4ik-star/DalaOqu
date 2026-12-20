import "server-only";
import { z } from "zod";
import { prisma, Prisma } from "@dalaoqu/database";

export const platformSettingsSchema = z.object({
  teacherRegistrationOpen: z.boolean(),
  aiEnabled: z.boolean(),
  aiDailyLimitPerTeacher: z.number().int().min(0).max(500),
  maxRoomParticipants: z.number().int().min(1).max(1000),
  announcementRu: z.string().max(500),
  announcementKk: z.string().max(500),
  announcementEn: z.string().max(500),
});
export type PlatformSettings = z.infer<typeof platformSettingsSchema>;

export const DEFAULT_SETTINGS: PlatformSettings = {
  teacherRegistrationOpen: true,
  aiEnabled: true,
  aiDailyLimitPerTeacher: 30,
  maxRoomParticipants: 200,
  announcementRu: "",
  announcementKk: "",
  announcementEn: "",
};

export async function getSettings(): Promise<PlatformSettings> {
  const rows = await prisma.platformSetting.findMany({ where: { key: { in: Object.keys(DEFAULT_SETTINGS) } } });
  const out: Record<string, unknown> = { ...DEFAULT_SETTINGS };
  for (const r of rows) out[r.key] = r.value;
  const parsed = platformSettingsSchema.safeParse(out);
  return parsed.success ? parsed.data : DEFAULT_SETTINGS;
}

export async function updateSettings(patch: Partial<PlatformSettings>, actorId: string): Promise<PlatformSettings> {
  await prisma.$transaction(
    Object.entries(patch).map(([key, value]) =>
      prisma.platformSetting.upsert({
        where: { key },
        create: { key, value: value as Prisma.InputJsonValue, updatedById: actorId },
        update: { value: value as Prisma.InputJsonValue, updatedById: actorId },
      }),
    ),
  );
  return getSettings();
}
