import { z } from "zod";
import { prisma } from "@dalaoqu/database";
import { route, readQuery } from "@/lib/server/api";
import { requireSuperAdmin } from "@/lib/server/rbac";

const q = z.object({
  q: z.string().trim().max(100).optional(),
  schoolId: z.string().max(40).optional(),
  status: z.enum(["ACTIVE", "SUSPENDED"]).optional(),
});

export const GET = route(async ({ req }) => {
  await requireSuperAdmin();
  const f = readQuery(req, q);
  const teachers = await prisma.user.findMany({
    where: {
      role: "TEACHER",
      ...(f.schoolId ? { schoolId: f.schoolId } : {}),
      ...(f.status ? { status: f.status } : {}),
      ...(f.q
        ? { OR: [{ fullName: { contains: f.q, mode: "insensitive" } }, { email: { contains: f.q.toLowerCase() } }, { username: { contains: f.q.toLowerCase() } }] }
        : {}),
    },
    select: {
      id: true,
      fullName: true,
      email: true,
      username: true,
      status: true,
      lastLoginAt: true,
      createdAt: true,
      school: { select: { id: true, name: true, status: true } },
      _count: { select: { assessments: true, classes: true, problems: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 500,
  });
  return { items: teachers };
});
