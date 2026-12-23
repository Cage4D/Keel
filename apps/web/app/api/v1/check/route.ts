import { CheckInput, parseUnits } from "@keel/shared";
import { USTRY_RULES } from "../../../../../../config/assets";
import { body, route, throttle } from "@/lib/server/http";
import { askKeel, toView } from "@/lib/server/keel";

export const dynamic = "force-dynamic";

export const POST = route(async (req: Request) => {
  await throttle(req, "check", 20);
  const input = await body(req, CheckInput);
  const now = Math.floor(Date.now() / 1000);
  const verdict = await askKeel({
    market: parseUnits(input.marketUsd), marketTs: now - input.marketAgeSecs,
    nav: parseUnits(input.navUsd), navTs: now - input.navAgeSecs,
    now, ...USTRY_RULES,
  });
  return toView(verdict, USTRY_RULES.bandBps);
});
