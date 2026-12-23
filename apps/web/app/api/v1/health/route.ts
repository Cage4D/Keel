import type { HealthView } from "@keel/shared";
import { db } from "@/lib/server/db";
import { horizon } from "@/lib/server/horizon";
import { route } from "@/lib/server/http";
import { latestReading } from "@/lib/server/nav";
import { server, withRetry } from "@/lib/server/stellar";

export const dynamic = "force-dynamic";

const up = (p: Promise<unknown>) => p.then(() => true, () => false);

export const GET = route(async (): Promise<HealthView> => {
  const [dbOk, rpc, horizonOk, reading] = await Promise.all([
    up(db.$queryRaw`SELECT 1`),
    up(withRetry(() => server.getHealth())),
    up(horizon("/")),
    latestReading().catch(() => null),
  ]);
  const navAgeSecs = reading ? Math.max(0, Math.floor((Date.now() - reading.sourceTime.getTime()) / 1000)) : null;
  return { db: dbOk, rpc, horizon: horizonOk, navOk: navAgeSecs !== null && navAgeSecs <= 26 * 3600, navAgeSecs };
});
