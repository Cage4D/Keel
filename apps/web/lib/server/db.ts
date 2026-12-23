import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../../generated/prisma/client";

const globals = globalThis as unknown as { prisma?: PrismaClient };

/** One client per server process; dev reloads reuse it. */
export const db = (globals.prisma ??= new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL, max: 5, connectionTimeoutMillis: 8_000 }),
}));
