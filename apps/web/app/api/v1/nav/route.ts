import { db } from "@/lib/server/db";
import { limitParam, route } from "@/lib/server/http";
import { readingView } from "@/lib/server/nav";

export const dynamic = "force-dynamic";

export const GET = route(async (req: Request) => {
  const rows = await db.navReading.findMany({ orderBy: { fetchedAt: "desc" }, take: limitParam(req, 10, 100) });
  return rows.map(readingView);
});
