import { db } from "./db";

/**
 * Claim a lock that expires by itself. One statement, so two serverless
 * functions can't both get it. Returns false if someone else holds it.
 */
export async function claim(name: string, runId: string | null, seconds: number): Promise<boolean> {
  const rows = await db.$queryRaw<unknown[]>`
    INSERT INTO "Lock" ("name", "runId", "expiresAt")
    VALUES (${name}, ${runId}, now() + make_interval(secs => ${seconds}))
    ON CONFLICT ("name") DO UPDATE SET "runId" = EXCLUDED."runId", "expiresAt" = EXCLUDED."expiresAt"
    WHERE "Lock"."expiresAt" < now()
    RETURNING "name"`;
  return rows.length > 0;
}

/** Let go early, but only of our own claim. */
export async function release(name: string, runId: string) {
  await db.$executeRaw`UPDATE "Lock" SET "runId" = NULL, "expiresAt" = now() WHERE "name" = ${name} AND "runId" = ${runId}`;
}

export async function holder(name: string): Promise<string | null> {
  const [row] = await db.$queryRaw<{ runId: string | null }[]>`
    SELECT "runId" FROM "Lock" WHERE "name" = ${name} AND "expiresAt" > now()`;
  return row?.runId ?? null;
}
