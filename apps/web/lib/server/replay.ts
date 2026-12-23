import type { ReplaySummary, ReplayPoint, ReplayView, ReplayWindow } from "@keel/shared";
import file from "../../../../data/replay/result.json";

const result = file as { summary: ReplaySummary; points: ReplayPoint[] };
const MIDNIGHT = "2026-02-22T00:00:00Z";
const NIGHT_START = "2026-02-21T23:00:00Z";

const tx = (at: string, label: string, txHash: string) =>
  ({ at, label, txHash, url: `https://stellar.expert/explorer/public/tx/${txHash}` });

/** What happened after the fake trade, from the attacker's transactions on Stellar. */
const EVENTS = [
  tx("2026-02-22T00:10:21Z", "One $5.35 trade sets the price to $106.74",
    "60fe039e96e88402d175c8de68e80651874ab125880dd384a1636914ba95bef1"),
  tx("2026-02-22T00:21:51Z", "The attacker supplies 13,003 USTRY",
    "b810ba4a8d7547bb024f17b58c32cc644533176206d0f8178d4ba0a545cb7597"),
  tx("2026-02-22T00:22:09Z", "The attacker borrows 1,000,196.70 USDC",
    "ae721cacee382bdecac8d2c47286ecd42cb4711f658bb2aec7cba60dc64a31ff"),
  tx("2026-02-22T00:24:10Z", "The attacker supplies 140,000 more USTRY",
    "81f304ae627ba294df0f9c0708a58a2fe770b39d65f8cd0efe1d7d6d6cc885a6"),
  tx("2026-02-22T00:24:27Z", "The attacker borrows 61.2 million XLM",
    "3e81a3f7b6e17cc22d0a1f33e9dcf90e5664b125b9e61f108b8d2f082f2d4657"),
];

const SOURCES = [
  { label: "Stellar DEX trades, via Horizon", url: "https://horizon.stellar.org" },
  { label: "What the bond is worth, from Etherfuse", url: "https://api.etherfuse.com/lookup/bonds/cost/USTRY" },
  { label: "BlockSec's analysis of the attack", url: "https://blocksec.com/blog/yieldblox-dao-incident-on-stellar-oracle-misconfiguration-enabled-a-10m-drain" },
];

// Times are all UTC in the same format, so they compare as text.
export const replayView = (window: ReplayWindow): ReplayView => ({
  window,
  points: result.points.filter((p) => (window === "night" ? p.at >= NIGHT_START : p.at < MIDNIGHT)),
  events: window === "night" ? EVENTS : [],
  summary: result.summary,
  sources: SOURCES,
});
