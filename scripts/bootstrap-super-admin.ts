/**
 * One-time, server-side provisioning of the single DalaOqu Super Admin.
 *
 *   npm run bootstrap:admin
 *
 * Reads SUPER_ADMIN_EMAIL / SUPER_ADMIN_INITIAL_PASSWORD (+ optional
 * SUPER_ADMIN_USERNAME / SUPER_ADMIN_FULL_NAME). Refuses to run once a Super
 * Admin exists (the database also enforces a single-row partial unique index).
 * The account must change its password on first login.
 */
import { hash } from "@node-rs/argon2";
import { prisma } from "../packages/database/src/index";

const WEAK = ["admin123", "password", "12345678", "qwerty", "superadmin", "changeme"];

async function main() {
  const email = process.env.SUPER_ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.SUPER_ADMIN_INITIAL_PASSWORD ?? "";
  const username = (process.env.SUPER_ADMIN_USERNAME ?? "superadmin").trim().toLowerCase();
  const fullName = process.env.SUPER_ADMIN_FULL_NAME?.trim() || "Platform Owner";

  const existing = await prisma.user.findFirst({ where: { role: "SUPER_ADMIN" }, select: { id: true } });
  if (existing) {
    console.log("[bootstrap] A Super Admin already exists — bootstrap is disabled. Nothing changed.");
    return;
  }
  if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error("SUPER_ADMIN_EMAIL is missing or invalid");
  if (password.length < 12) throw new Error("SUPER_ADMIN_INITIAL_PASSWORD must be at least 12 characters");
  if (WEAK.some((w) => password.toLowerCase().includes(w))) throw new Error("SUPER_ADMIN_INITIAL_PASSWORD is too weak");

  const passwordHash = await hash(password, { algorithm: 2 /* Argon2id */, memoryCost: 19456, timeCost: 2, parallelism: 1 });
  const user = await prisma.$transaction(async (tx) => {
    const u = await tx.user.create({
      data: { email, username, fullName, passwordHash, role: "SUPER_ADMIN", mustChangePassword: true },
    });
    await tx.platformSetting.upsert({
      where: { key: "bootstrap.completedAt" },
      create: { key: "bootstrap.completedAt", value: new Date().toISOString() },
      update: { value: new Date().toISOString() },
    });
    await tx.adminAuditLog.create({
      data: { actorId: u.id, actorLabel: "bootstrap", action: "admin.bootstrapped", targetType: "User", targetId: u.id, metadata: { email } },
    });
    return u;
  });
  console.log(`[bootstrap] Super Admin created: ${user.email} (username: ${user.username}).`);
  console.log("[bootstrap] Sign in and change the password immediately; then remove SUPER_ADMIN_INITIAL_PASSWORD from the environment.");
}

main()
  .catch((e) => {
    console.error("[bootstrap] failed:", e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
