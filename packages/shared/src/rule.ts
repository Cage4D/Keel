import type { Refusal } from "./schemas";

/** The order matches the contract's `Refusal` enum, which starts at 1. */
export const REFUSALS = [
  "ABOVE_BAND",
  "BELOW_BAND",
  "MARKET_STALE",
  "NAV_STALE",
  "NOT_ENOUGH_FRESH",
  "SOURCES_DISAGREE",
  "UNKNOWN_ASSET",
] as const satisfies readonly Refusal[];

export type BandRule = { bandBps: number; maxMarketAgeSecs: number; maxNavAgeSecs: number };

export type Verdict = {
  accepted: boolean;
  price: bigint | null;
  timestamp: number | null;
  market: bigint | null;
  nav: bigint | null;
  gapBps: number | null;
  refusal: Refusal | null;
};

const BPS = 10_000n;
/** How far ahead of the ledger a source's clock may run. */
const MAX_CLOCK_SKEW_SECS = 300;
const I32_MAX = 2n ** 31n - 1n;
const I32_MIN = -(2n ** 31n);
const abs = (n: bigint) => (n < 0n ? -n : n);

/**
 * TypeScript port of the contract's band rule (contracts/keel/src/rules.rs).
 * A test runs both over the same trades and fails on any difference.
 */
export function evaluateNav(
  input: { market: bigint; marketTs: number; nav: bigint; navTs: number; now: number } & BandRule,
): Verdict {
  const { market, nav, now } = input;
  const refuse = (refusal: Refusal, gapBps: number | null = null): Verdict => ({
    accepted: false, price: null, timestamp: null, market, nav, gapBps, refusal,
  });
  const fresh = (price: bigint, ts: number, maxAge: number) =>
    price > 0n && Math.max(0, now - ts) <= maxAge && ts <= now + MAX_CLOCK_SKEW_SECS;

  if (!fresh(nav, input.navTs, input.maxNavAgeSecs)) return refuse("NAV_STALE");
  if (!fresh(market, input.marketTs, input.maxMarketAgeSecs)) return refuse("MARKET_STALE");

  const diff = market - nav;
  const raw = (diff * BPS) / nav;
  const gapBps = Number(raw > I32_MAX ? I32_MAX : raw < I32_MIN ? I32_MIN : raw);
  if (abs(diff) * BPS > nav * BigInt(input.bandBps)) {
    return refuse(diff > 0n ? "ABOVE_BAND" : "BELOW_BAND", gapBps);
  }
  return {
    accepted: true, price: market, timestamp: Math.min(input.marketTs, input.navTs),
    market, nav, gapBps, refusal: null,
  };
}

/** The sentence the site shows for a decision. */
export function describeVerdict(
  v: { accepted: boolean; refusal: Refusal | null; market: bigint | null; nav: bigint | null },
  bandBps: number,
): string {
  if (v.accepted) return `Accepted: within ${bandBps / 100}% of what it's worth`;
  const ratio = v.market && v.nav ? Number((v.market * 1000n) / v.nav) / 1000 : null;
  const pct = v.market && v.nav ? Number(((v.market - v.nav) * BPS) / v.nav) / 100 : 0;
  switch (v.refusal) {
    case "ABOVE_BAND":
      if (ratio === null) return "Refused: above what the bond is worth";
      if (ratio > 1_001) return "Refused: over 1,000× above what the bond is worth";
      return ratio >= 3
        ? `Refused: ${Math.round(ratio - 1).toLocaleString("en-US")}× above what the bond is worth`
        : `Refused: ${pct.toFixed(1)}% above what the bond is worth`;
    case "BELOW_BAND":
      return ratio === null
        ? "Refused: below what the bond is worth"
        : `Refused: ${(-pct).toFixed(1)}% below what the bond is worth`;
    case "MARKET_STALE":
      return "Refused: no recent trade";
    case "NAV_STALE":
      return "Refused: the bond's value is out of date";
    case "NOT_ENOUGH_FRESH":
      return "Refused: too few price sources are up to date";
    case "SOURCES_DISAGREE":
      return "Refused: the price sources disagree";
    default:
      return "Refused: Keel doesn't price this asset";
  }
}
