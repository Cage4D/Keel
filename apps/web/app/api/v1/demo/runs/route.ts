import { StartRun } from "@keel/shared";
import { listRuns, startRun } from "@/lib/server/demo";
import { body, limitParam, route, throttle } from "@/lib/server/http";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export const GET = route((req: Request) => listRuns(limitParam(req, 5, 20)));

export const POST = route(async (req: Request) => {
  const { kind } = await body(req, StartRun);
  // Counted on its own, so nobody runs out of requests before they can put the demo back.
  await throttle(req, kind === "RESET" ? "demo-reset" : "demo-runs", 12);
  return startRun(kind);
});
