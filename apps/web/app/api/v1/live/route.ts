import { after } from "next/server";
import { route } from "@/lib/server/http";
import { liveView } from "@/lib/server/live";
import { refreshNavIfOld } from "@/lib/server/nav";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export const GET = route(async () => {
  const view = await liveView();
  after(refreshNavIfOld);
  return view;
});
