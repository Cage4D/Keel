import type { HealthView } from "@keel/shared";
import { USTRY_RULES } from "../../../../../../config/assets";
import { db } from "@/lib/server/db";
import { horizon } from "@/lib/server/horizon";
import { route } from "@/lib/server/http";
import { latestWorth } from "@/lib/server/nav";
import { server, withRetry } from "@/lib/server/stellar";

export const dynamic = "force-dynamic";

const up = (p: Promise<unknown>) => p.then(() => true, () => false);

export const GET = route(async (): Promise<HealthView> => {
  const [dbOk, rpc, horizonOk, worth] = await Promise.all([
    up(db.$queryRaw`SELECT 1`),
    up(withRetry(() => server.getHealth())),
    up(horizon("/")),
    latestWorth(),
  ]);
  const navAgeSecs = worth ? Math.max(0, Math.floor((Date.now() - Date.parse(worth.sourceTime)) / 1000)) : null;
  return { db: dbOk, rpc, horizon: horizonOk, navOk: navAgeSecs !== null && navAgeSecs <= USTRY_RULES.maxNavAgeSecs, navAgeSecs };
});
