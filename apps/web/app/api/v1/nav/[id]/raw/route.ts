import { db } from "@/lib/server/db";
import { ApiFailure, route } from "@/lib/server/http";

export const dynamic = "force-dynamic";

/** Etherfuse's exact response, so anyone can hash it and compare. */
export const GET = route(async (_req: Request, ctx: RouteContext<"/api/v1/nav/[id]/raw">) => {
  const row = await db.navReading.findUnique({ where: { id: (await ctx.params).id } });
  if (!row) throw new ApiFailure(404, "NOT_FOUND", "That reading doesn't exist.");
  return { body: row.rawBody, sha256: row.bodySha256 };
});
