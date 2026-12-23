import { ReplayWindow } from "@keel/shared";
import { ApiFailure, route } from "@/lib/server/http";
import { replayView } from "@/lib/server/replay";

export const dynamic = "force-dynamic";

export const GET = route(async (req: Request) => {
  const window = ReplayWindow.safeParse(new URL(req.url).searchParams.get("window") ?? "night");
  if (!window.success) throw new ApiFailure(400, "INVALID_INPUT", "window must be night or 30d");
  return replayView(window.data);
});
