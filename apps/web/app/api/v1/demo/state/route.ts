import { after } from "next/server";
import { demoState, needsReset, resetIfAbandoned } from "@/lib/server/demo";
import { route } from "@/lib/server/http";
import { refreshNavIfOld } from "@/lib/server/nav";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export const GET = route(async () => {
  const state = await demoState();
  // After the response: Blend ignores prices over a day old, so keep them current while people look.
  after(async () => {
    await refreshNavIfOld();
    if (needsReset(state)) await resetIfAbandoned();
  });
  return state;
});
