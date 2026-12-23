import { timingSafeEqual } from "node:crypto";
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

/** Once a day: refresh what the bond is worth, and put the demo back if it was left mid-attack. */
export const GET = route(async (req: Request) => {
  if (!allowed(req)) throw new ApiFailure(401, "UNAUTHORIZED", "This route is for the daily job.");
  const reading = await refreshNav();
  await resetIfAbandoned();
  return readingView(reading);
});
