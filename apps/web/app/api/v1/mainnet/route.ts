import { NextResponse } from "next/server";
import { route } from "@/lib/server/http";
import { mainnetView } from "@/lib/server/mainnet";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export const GET = route(async () => {
  const data = await mainnetView();
  // Many calls to public servers, so visitors share one answer for five minutes. A gap isn't worth keeping that long.
  const whole = data.pools.every((p) => p.open !== null && p.bonds.every((b) => b.verdict));
  return NextResponse.json({ data }, {
    headers: { "cache-control": `public, max-age=0, s-maxage=${whole ? 300 : 15}, stale-while-revalidate=600` },
  });
});
