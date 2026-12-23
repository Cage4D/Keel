import { route } from "@/lib/server/http";
import { liveView } from "@/lib/server/live";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export const GET = route(liveView);
