/**
 * Recompute what Keel would have done on 22 February 2026, from public data.
 *
 *   pnpm replay
 *
 * Needs no keys and no database. It fetches every USTRY/USDC trade on the
 * Stellar DEX from Horizon, estimates what the bond was worth at each one, and
 * asks the Keel contract on testnet for its decision. The result goes to
 * data/replay/result.json; if it differs from the committed file, it says so.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { evaluateNav, formatUnits, parseUnits, type ReplayPoint } from "@keel/shared";
import { MAINNET, USTRY_RULES } from "../config/assets";
import { ROOT } from "./lib";

const { askKeelMany } = await import("../apps/web/lib/server/keel");

const HORIZON = process.env.HORIZON_MAINNET_URL || "https://horizon.stellar.org";
const DIR = path.join(ROOT, "data/replay");
const TRADES_FILE = path.join(DIR, "trades.json");
const RESULT_FILE = path.join(DIR, "result.json");

const START = Date.parse("2026-01-23T00:00:00Z");
/** The 30 normal days end here. */
const NORMAL_END = Date.parse("2026-02-22T00:00:00Z");
const END = Date.parse("2026-02-22T01:00:00Z");
/** Other limits to compare with ours, in percent. */
const LIMITS = [0.5, 1, 2, 3, 4, 5, 6, 10];
const BATCH = 100;
const PARALLEL = 6;

type Trade = { id: string; at: string; n: string; d: string; quote: string };
type HorizonTrade = {
  paging_token: string;
  id: string;
  ledger_close_time: string;
  price: { n: string; d: string };
  counter_amount: string;
};

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function getJson<T>(url: string): Promise<T> {
  let last: unknown;
  for (let i = 0; i < 4; i++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(15_000) });
      if (res.ok) return (await res.json()) as T;
      last = new Error(`Horizon answered ${res.status}`);
    } catch (e) {
      last = e;
    }
    await sleep(1_000 * (i + 1));
  }
  throw last;
}

/** The first ledger that closed at or after `time`. */
async function ledgerAt(time: number): Promise<number> {
  const root = await getJson<{ history_elder_ledger: number; history_latest_ledger: number }>(`${HORIZON}/`);
  let lo = root.history_elder_ledger;
  let hi = root.history_latest_ledger;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    const { closed_at } = await getJson<{ closed_at: string }>(`${HORIZON}/ledgers/${mid}`);
    if (Date.parse(closed_at) < time) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** Horizon matches trades in either direction, and prices them in USDC per USTRY. */
async function fetchTrades(): Promise<Trade[]> {
  const { ustry, usdc } = MAINNET;
  const query = new URLSearchParams({
    base_asset_type: "credit_alphanum12",
    base_asset_code: ustry.code,
    base_asset_issuer: ustry.issuer,
    counter_asset_type: "credit_alphanum4",
    counter_asset_code: usdc.code,
    counter_asset_issuer: usdc.issuer,
    order: "asc",
    limit: "200",
  });
  // Horizon's cursors are the ledger number shifted up 32 bits.
  let cursor = (BigInt(await ledgerAt(START)) * 2n ** 32n).toString();
  const out: Trade[] = [];
  for (;;) {
    query.set("cursor", cursor);
    const page = await getJson<{ _embedded: { records: HorizonTrade[] } }>(`${HORIZON}/trades?${query}`);
    const rows = page._embedded.records;
    for (const r of rows) {
      if (Date.parse(r.ledger_close_time) > END) return out;
      out.push({ id: r.id, at: r.ledger_close_time, n: String(r.price.n), d: String(r.price.d), quote: r.counter_amount });
    }
    const last = rows.at(-1);
    if (!last) return out;
    cursor = last.paging_token;
  }
}

let trades: Trade[];
try {
  console.log("Fetching every USTRY/USDC trade from 23 January to 22 February 2026…");
  trades = await fetchTrades();
  // One trade per line keeps the committed file readable in a diff.
  writeFileSync(TRADES_FILE, `[\n${trades.map((t) => JSON.stringify(t)).join(",\n")}\n]\n`);
} catch (e) {
  if (!existsSync(TRADES_FILE)) throw e;
  console.log(`Horizon isn't answering (${(e as Error).message}). Using the trades saved in data/replay/trades.json.`);
  trades = JSON.parse(readFileSync(TRADES_FILE, "utf8"));
}

// What the bond was worth then. Etherfuse publishes today's value only, so this
// works back from one saved reading, using the yearly rate published with it.
const anchor = JSON.parse(readFileSync(path.join(DIR, "nav-anchor.json"), "utf8")) as {
  navUsd: string;
  basisPoints: number;
  sourceTime: string;
};
const anchorNav = parseUnits(anchor.navUsd);
const anchorSecs = BigInt(Math.floor(Date.parse(anchor.sourceTime) / 1000));
const YEAR_BPS = 10_000n * 365n * 86_400n;
const navAt = (secs: number) =>
  (anchorNav * YEAR_BPS) / (YEAR_BPS + BigInt(anchor.basisPoints) * (anchorSecs - BigInt(secs)));

const inputs = trades.map((t) => {
  const at = Date.parse(t.at) / 1000;
  return { market: (BigInt(t.n) * 10n ** 14n) / BigInt(t.d), nav: navAt(at), at };
});

console.log(`Asking the Keel contract about ${inputs.length} trades…`);
const queue = Array.from({ length: Math.ceil(inputs.length / BATCH) }, (_, i) => i);
const verdicts: Awaited<ReturnType<typeof askKeelMany>>[] = [];
await Promise.all(
  Array.from({ length: PARALLEL }, async () => {
    for (let i = queue.shift(); i !== undefined; i = queue.shift()) {
      verdicts[i] = await askKeelMany(inputs.slice(i * BATCH, (i + 1) * BATCH), USTRY_RULES.bandBps);
    }
  }),
);

const points: ReplayPoint[] = verdicts.flat().map((v, i) => {
  const trade = trades[i]!;
  const input = inputs[i]!;
  return {
    at: trade.at,
    tradeId: trade.id,
    marketUsd: formatUnits(input.market),
    navUsd: formatUnits(input.nav),
    quoteUsd: trade.quote,
    decision: v.accepted ? "ACCEPTED" : "REFUSED",
    refusal: v.refusal,
    gapPct: (v.gapBps ?? 0) / 100,
    // The attack trade is the only one that night at more than twice what the bond was worth.
    isAttack: Date.parse(trade.at) >= NORMAL_END && input.market > 2n * input.nav,
  };
});

const refused = (list: ReplayPoint[]) => list.filter((p) => p.decision === "REFUSED");
const normal = points.filter((p) => Date.parse(p.at) < NORMAL_END);
const attack = points.filter((p) => p.isAttack);
const first = attack[0];
if (!first) throw new Error("The attack trade is missing from Horizon's data");

// The same rule at other limits, in TypeScript. A test checks that copy against the contract.
const limits = LIMITS.map((pct) => {
  const refusedAt = (list: ReplayPoint[]) => list.filter((p) => !evaluateNav({
    market: parseUnits(p.marketUsd), nav: parseUnits(p.navUsd), marketTs: 0, navTs: 0, now: 0,
    ...USTRY_RULES, bandBps: pct * 100,
  }).accepted).length;
  return { pct, refusedNormal: refusedAt(normal), refusedAttack: refusedAt(attack) };
});

const summary = {
  totalPoints: normal.length,
  refusedNormal: refused(normal).length,
  refusedAttack: refused(attack).length,
  attackAt: first.at,
  attackMarketUsd: first.marketUsd,
  attackQuoteUsd: first.quoteUsd,
  navAtAttack: first.navUsd,
  navMethod:
    `Estimated from the value Etherfuse published on ${anchor.sourceTime.slice(0, 10)} ($${anchor.navUsd}) ` +
    `and its ${anchor.basisPoints / 100}% yearly rate. Etherfuse publishes no past values.`,
  bandPct: USTRY_RULES.bandBps / 100,
  limits,
};

const lines = points.map((p) => JSON.stringify(p)).join(",\n");
const text = `{"summary":${JSON.stringify(summary, null, 2)},"points":[\n${lines}\n]}\n`;
const before = existsSync(RESULT_FILE) ? readFileSync(RESULT_FILE, "utf8") : null;
writeFileSync(RESULT_FILE, text);

console.log(`
Attack trade: ${summary.attackAt}, $${Number(summary.attackQuoteUsd).toFixed(2)} at $${Number(summary.attackMarketUsd).toFixed(2)} a token.
The bond was worth about $${Number(summary.navAtAttack).toFixed(4)}.
Keel refused ${summary.refusedAttack} of ${attack.length} attack trades, and ${summary.refusedNormal} of ${summary.totalPoints} trades in the 30 days before.`);
for (const p of refused(normal)) {
  console.log(`  Refused on a normal day: ${p.at}, a $${p.quoteUsd} trade ${p.gapPct}% from what the bond was worth.`);
}
console.log("\nThe same trades at other limits:");
for (const l of limits) {
  console.log(`  ${`${l.pct}%`.padStart(4)}  refuses ${l.refusedNormal} normal trades and ${l.refusedAttack} of ${attack.length} attack trades`);
}
if (before !== null) {
  console.log(
    before === text
      ? "\nSame result as the saved file."
      : "\nThis differs from the saved result. Compare them with: git diff data/replay/result.json",
  );
}
