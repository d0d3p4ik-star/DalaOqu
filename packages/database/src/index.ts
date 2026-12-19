import { PrismaClient, Prisma } from "@prisma/client";

const globalForPrisma = globalThis as unknown as { __dalaoquPrisma?: PrismaClient };

export const prisma: PrismaClient =
  globalForPrisma.__dalaoquPrisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });

if (process.env.NODE_ENV !== "production") globalForPrisma.__dalaoquPrisma = prisma;

export { Prisma };
export * from "@prisma/client";
