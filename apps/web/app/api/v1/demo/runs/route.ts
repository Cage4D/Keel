import { StartRun } from "@keel/shared";
import { listRuns, startRun } from "@/lib/server/demo";
import { body, limitParam, route, throttle } from "@/lib/server/http";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export const GET = route((req: Request) => listRuns(limitParam(req, 5, 20)));

export const POST = route(async (req: Request) => {
  await throttle(req, "demo-runs", 6);
  return startRun((await body(req, StartRun)).kind);
});
