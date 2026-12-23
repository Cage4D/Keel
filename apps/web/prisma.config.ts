import "dotenv/config";
import { defineConfig } from "prisma/config";

// `prisma generate` needs no database, so a missing URL only matters to migrate.
export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  // Migrations need a direct connection. Neon's Vercel integration names its one DATABASE_URL_UNPOOLED.
  datasource: {
    url: process.env.DIRECT_URL || process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL || "",
  },
});
