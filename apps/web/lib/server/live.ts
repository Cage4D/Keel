import { formatUnits, parseUnits, type LiveView } from "@keel/shared";
import { USTRY_RULES } from "../../../../config/assets";
import { NAV_URL } from "./etherfuse";
import { LAST_TRADE_URL, lastTrade } from "./horizon";
import { askKeel, toView } from "./keel";
import { latestReading, refreshNavIfOld } from "./nav";

/** The last trade we saw, for when Horizon is down. */
let lastSeen: Awaited<ReturnType<typeof lastTrade>> = null;
const NAV_OLD_SECS = 26 * 3600;

/** Every part is read on its own, so one source being down doesn't hide the others. */
export async function liveView(): Promise<LiveView> {
  const [trade, reading] = await Promise.all([
    lastTrade().then((t) => ({ t: (lastSeen = t ?? lastSeen), ok: true }), () => ({ t: lastSeen, ok: false })),
    refreshNavIfOld().then(latestReading).catch(() => null),
  ]);
  const now = Math.floor(Date.now() / 1000);
  const marketTs = trade.t && Math.floor(trade.t.at.getTime() / 1000);
  const navTs = reading && Math.floor(reading.sourceTime.getTime() / 1000);

  const verdict = trade.t && marketTs !== null && reading && navTs !== null
    ? await askKeel({
        market: trade.t.price, marketTs, nav: parseUnits(reading.navUsd.toFixed(14)), navTs, now, ...USTRY_RULES,
      }).then((v) => toView(v, USTRY_RULES.bandBps), () => null)
    : null;

  const navAge = navTs === null ? null : Math.max(0, now - navTs);
  const navOk = navAge !== null && navAge <= NAV_OLD_SECS;
  return {
    market: {
      priceUsd: trade.t && formatUnits(trade.t.price),
      tradedAt: trade.t && trade.t.at.toISOString(),
      ageSecs: marketTs === null ? null : Math.max(0, now - marketTs),
      source: "Stellar DEX, via Horizon",
      sourceUrl: LAST_TRADE_URL,
      ok: trade.ok,
    },
    nav: reading && {
      navUsd: reading.navUsd.toString(),
      sourceTime: reading.sourceTime.toISOString(),
      fetchedAt: reading.fetchedAt.toISOString(),
      ageSecs: navAge ?? 0,
      bodySha256: reading.bodySha256,
      sourceUrl: NAV_URL,
      onchainTx: reading.onchainTx,
      ok: navOk,
    },
    verdict,
    bandPct: USTRY_RULES.bandBps / 100,
    stale: !trade.ok || !navOk || verdict === null,
  };
}
