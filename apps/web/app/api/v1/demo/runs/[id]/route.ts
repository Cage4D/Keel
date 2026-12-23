import { getRun } from "@/lib/server/demo";
import { route } from "@/lib/server/http";

export const dynamic = "force-dynamic";

export const GET = route(async (_req: Request, ctx: RouteContext<"/api/v1/demo/runs/[id]">) =>
  getRun((await ctx.params).id));
