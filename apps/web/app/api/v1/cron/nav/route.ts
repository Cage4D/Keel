import { timingSafeEqual } from "node:crypto";
import { db } from "@/lib/server/db";
import { resetIfAbandoned } from "@/lib/server/demo";
import { ApiFailure, route } from "@/lib/server/http";
import { readingView, refreshNav } from "@/lib/server/nav";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

function allowed(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const want = Buffer.from(`Bearer ${secret}`);
  const got = Buffer.from(req.headers.get("authorization") ?? "");
  return got.length === want.length && timingSafeEqual(got, want);
}

/** Once a day: refresh what the bond is worth, put the demo back if it was left mid-attack, and clear old request counts. */
export const GET = route(async (req: Request) => {
  if (!allowed(req)) throw new ApiFailure(401, "UNAUTHORIZED", "This route is for the scheduled job.");
  const reading = await refreshNav();
  await resetIfAbandoned();
  await db.rateHit.deleteMany({ where: { window: { lt: new Date(Date.now() - 86_400_000) } } });
  return readingView(reading);
});
