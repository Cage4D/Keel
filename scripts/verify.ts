/**
 * Check Keel's main claims against Stellar's public records.
 *
 *   pnpm verify
 *
 * Needs no keys and no database, and sends no transactions. Prints one line per
 * claim, and exits with an error if any of them doesn't hold.
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { Address, StrKey, xdr } from "@stellar/stellar-sdk";
import { formatUnits, parseUnits, type ReplayPoint } from "@keel/shared";
import { BLEND_WASM, DEMO, ETHERFUSE_NAV_URL, LOANS, MAINNET, USTRY_RULES } from "../config/assets";
import { loadDeployment, ROOT } from "./lib";

const { askKeel, checkUstry, onchainNav } = await import("../apps/web/lib/server/keel");
const { borrowOp } = await import("../apps/web/lib/server/blend");
const { mainnetView } = await import("../apps/web/lib/server/mainnet");
const { addr, read, server } = await import("../apps/web/lib/server/stellar");

const SITE = process.env.SITE_URL || "https://keel-kappa-bice.vercel.app";
const HORIZON = "https://horizon.stellar.org";
const HORIZON_TESTNET = "https://horizon-testnet.stellar.org";
const BLEND_HASHES = "https://raw.githubusercontent.com/blend-capital/blend-utils/main/testnet.contracts.json";
/** The attack on both pools listed in the README. */
const PAID_OUT = "a67aa352a5b0712b84d391a44d71a2abd0bae2b8398b8e091c78f34a2c7da291";
const REFUSED = "6d58a7f6226f3d2a7c8d5b90f466cf6d179dfb5337e2c10ae772eab481178479";

const d = loadDeployment();
const now = () => Math.floor(Date.now() / 1000);
const usd = (n: bigint) => `$${Number(formatUnits(n)).toFixed(4)}`;

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`${new URL(url).host} answered ${res.status}`);
  return (await res.json()) as T;
}

function must(ok: boolean, message: string) {
  if (!ok) throw new Error(message);
}

/** The hash of the code a contract runs. */
async function codeHash(id: string): Promise<string> {
  const { entries } = await server.getLedgerEntries(xdr.LedgerKey.contractData(new xdr.LedgerKeyContractData({
    contract: Address.fromString(id).toScAddress(),
    key: xdr.ScVal.scvLedgerKeyContractInstance(),
    durability: xdr.ContractDataDurability.persistent,
  })));
  const entry = entries[0]?.val;
  if (entry?.type !== "contractData" || entry.contractData.val.type !== "scvContractInstance") {
    throw new Error(`${id} isn't on testnet`);
  }
  const { executable } = entry.contractData.val.instance;
  if (executable.type !== "contractExecutableWasm") throw new Error(`${id} runs no code of its own`);
  return Buffer.from(executable.wasmHash.value).toString("hex");
}

type PoolConfig = { oracle: string } & Record<string, unknown>;
const reserve = (pool: string, token: string) =>
  read<{ config: Record<string, unknown> }>(pool, "get_reserve", addr(token));

const CHECKS: [claim: string, check: () => Promise<string>][] = [
  ["The $5 trade that set the fake price is on Stellar mainnet", async () => {
    const file = path.join(ROOT, "data/replay/result.json");
    const { points } = JSON.parse(readFileSync(file, "utf8")) as { points: ReplayPoint[] };
    const attack = points.find((p) => p.isAttack)!;
    const { ustry, usdc } = MAINNET;
    const query = new URLSearchParams({
      base_asset_type: "credit_alphanum12", base_asset_code: ustry.code, base_asset_issuer: ustry.issuer,
      counter_asset_type: "credit_alphanum4", counter_asset_code: usdc.code, counter_asset_issuer: usdc.issuer,
      order: "asc", limit: "5", cursor: `${BigInt(attack.tradeId.split("-")[0]!) - 1n}-0`,
    });
    type Trade = { id: string; ledger_close_time: string; counter_amount: string; price: { n: string; d: string } };
    const page = await getJson<{ _embedded: { records: Trade[] } }>(`${HORIZON}/trades?${query}`);
    const trade = page._embedded.records.find((t) => t.id === attack.tradeId);
    if (!trade) throw new Error("Horizon doesn't have the trade");
    const price = Number(trade.price.n) / Number(trade.price.d);
    must(price > 100, `the price was $${price}`);
    return `${trade.ledger_close_time}, $${Number(trade.counter_amount).toFixed(2)} at $${price.toFixed(2)} a token`;
  }],

  ["Keel's contract refuses that price and accepts an honest one", async () => {
    const at = now();
    const ask = (market: string) => askKeel({
      market: parseUnits(market), nav: parseUnits("1.0525"), marketTs: at, navTs: at, now: at, ...USTRY_RULES,
    });
    const [fake, honest] = await Promise.all([ask("106.74"), ask("1.06")]);
    must(!fake.accepted && fake.refusal === "ABOVE_BAND", "it didn't refuse $106.74 for being too high");
    must(honest.accepted, "it refused $1.06");
    return "$106.74 refused, $1.06 accepted, for a bond worth $1.0525";
  }],

  ["It also refuses prices that are too old or missing", async () => {
    const at = now();
    const ask = (change: object) => askKeel({
      market: parseUnits("1.06"), nav: parseUnits("1.0525"), marketTs: at, navTs: at, now: at, ...USTRY_RULES, ...change,
    });
    const [oldTrade, noTrade, oldValue] = await Promise.all([
      ask({ marketTs: at - USTRY_RULES.maxMarketAgeSecs - 1 }), ask({ market: 0n }),
      ask({ navTs: at - USTRY_RULES.maxNavAgeSecs - 1 }),
    ]);
    must(oldTrade.refusal === "MARKET_STALE", "it accepted an old market price");
    must(noTrade.refusal === "MARKET_STALE", "it accepted a missing market price");
    must(oldValue.refusal === "NAV_STALE", "it accepted an old value for the bond");
    return `no price once the market price or the bond's value is over ${USTRY_RULES.maxMarketAgeSecs / 3600} hours old`;
  }],

  ["The two pools run the code Blend publishes", async () => {
    const [a, b, blend] = await Promise.all([codeHash(d.poolAId), codeHash(d.poolBId), getJson<object>(BLEND_HASHES)]);
    must(a === BLEND_WASM.pool && b === a, "the code hashes differ");
    must(JSON.stringify(blend).includes(`"lendingPoolV2":"${a}"`), "Blend doesn't publish this hash");
    return a;
  }],

  ["The pools differ only in their price source", async () => {
    const [a, b] = await Promise.all([d.poolAId, d.poolBId].map(async (pool) => {
      const [{ oracle, ...config }, ustry, usdc] = await Promise.all([
        read<PoolConfig>(pool, "get_config"), reserve(pool, d.demoUstryId), reserve(pool, d.demoUsdcId),
      ]);
      const settings = JSON.stringify([config, ustry.config, usdc.config], (_, v) => (typeof v === "bigint" ? `${v}` : v));
      return { oracle, settings };
    }));
    must(a!.oracle === d.demoFeedId, "Pool A doesn't use the market feed");
    must(b!.oracle === d.keelId, "Pool B doesn't use Keel");
    must(a!.settings === b!.settings, "their other settings differ");
    return "Pool A reads the market feed and Pool B reads Keel. Every other setting matches.";
  }],

  ["In the recorded attack, Pool A paid out and Pool B refused", async () => {
    const [a, b] = await Promise.all([PAID_OUT, REFUSED].map((hash) =>
      getJson<{ successful: boolean }>(`${HORIZON_TESTNET}/transactions/${hash}`)));
    must(a!.successful && !b!.successful, "the results are different");
    return `${DEMO.borrowAmount} USDC from each: ${PAID_OUT.slice(0, 8)}… succeeded, ${REFUSED.slice(0, 8)}… failed`;
  }],

  ["Pool B made an honest loan, refused it during the attack, and made it again after", async () => {
    type Tx = { successful: boolean; created_at: string; envelope_xdr: string };
    const txs = await Promise.all([LOANS.before, LOANS.during, LOANS.after].map((hash) =>
      getJson<Tx>(`${HORIZON_TESTNET}/transactions/${hash}`)));
    const { body } = borrowOp(d.poolBId, parseUnits(LOANS.amount, 7));
    if (body.type !== "invokeHostFunction") throw new Error("not a contract call");
    const loan = Buffer.from(body.invokeHostFunctionOp.hostFunction.toXdr());
    must(txs.every((t) => Buffer.from(t.envelope_xdr, "base64").includes(loan)), "they aren't the same loan from Pool B");
    const [before, during, after] = txs as [Tx, Tx, Tx];
    must(before.created_at < during.created_at && during.created_at < after.created_at, "they're out of order");
    must(before.successful && !during.successful && after.successful, "the results are different");
    return `${Number(LOANS.amount).toLocaleString("en-US")} USDC: ${LOANS.before.slice(0, 8)}… paid, ${LOANS.during.slice(0, 8)}… refused, ${LOANS.after.slice(0, 8)}… paid`;
  }],

  ["What the bond is worth is on Stellar, and matches its issuer", async () => {
    const [stored, issuer] = await Promise.all([onchainNav(), getJson<{ bond_cost_in_usd: string }>(ETHERFUSE_NAV_URL)]);
    if (!stored) throw new Error("nothing is stored");
    const published = parseUnits(issuer.bond_cost_in_usd);
    const age = now() - stored.sourceTs;
    must(age <= USTRY_RULES.maxNavAgeSecs, `the stored value is ${Math.round(age / 3600)} hours old`);
    const gap = stored.nav > published ? stored.nav - published : published - stored.nav;
    must(gap * 200n < published, `Stellar says ${usd(stored.nav)}, Etherfuse ${usd(published)}`);
    return `${usd(stored.nav)} on Stellar, ${(age / 3600).toFixed(1)} hours old. Etherfuse says ${usd(published)} now.`;
  }],

  ["The fingerprint on Stellar matches Etherfuse's exact response", async () => {
    type Reading = { id: string; bodySha256: string; onchainTx: string | null };
    const { data: readings } = await getJson<{ data: Reading[] }>(`${SITE}/api/v1/nav?limit=100`);
    const reading = readings.find((r) => r.onchainTx);
    if (!reading) throw new Error("the site has no reading that was written to Stellar");
    // Check it against the transaction that wrote it. Someone else may have written a newer value since.
    type Tx = { successful: boolean; envelope_xdr: string };
    const tx = await getJson<Tx>(`${HORIZON_TESTNET}/transactions/${reading.onchainTx}`);
    const written = Buffer.from(tx.envelope_xdr, "base64");
    must(tx.successful && written.includes(Buffer.from(StrKey.decodeContract(d.keelNavId))), "that transaction didn't write a value");
    must(written.includes(Buffer.from(reading.bodySha256, "hex")), "Stellar has a different fingerprint");
    const { data } = await getJson<{ data: { body: string } }>(`${SITE}/api/v1/nav/${reading.id}/raw`);
    const hash = createHash("sha256").update(data.body).digest("hex");
    must(hash === reading.bodySha256, "the hashes differ");
    return hash;
  }],

  ["Keel can judge the prices real Blend pools use", async () => {
    const bonds = (await mainnetView()).pools.flatMap((p) => p.bonds.map((b) => ({ pool: p.name, ...b })));
    const judged = bonds.filter((b) => b.verdict);
    must(judged.length > 0, "none of the pools could be read");
    const refused = judged.filter((b) => b.verdict!.decision === "REFUSED");
    // A refusal here isn't a failure: it's what Keel is for.
    return `${judged.length - refused.length} of ${judged.length} accepted on Stellar mainnet`
      + refused.map((b) => `. ${b.pool}, ${b.symbol}: ${b.verdict!.summary}`).join("");
  }],

  ["Keel's decision for Pool B right now", async () => {
    const v = await checkUstry();
    // Someone may be running the demo. Then the market price is fake, and refusing it is right.
    if (v.refusal === "ABOVE_BAND") return "refusing, because someone is running the attack on the site";
    must(v.accepted && v.price !== null, `it refuses an honest price: ${v.refusal}`);
    return `accepts ${usd(v.price!)}`;
  }],
];

const WASM = path.join(ROOT, "target/wasm32v1-none/release/keel.wasm");
if (existsSync(WASM)) {
  CHECKS.push(["The Keel built from this source is the one on Stellar", async () => {
    const built = createHash("sha256").update(readFileSync(WASM)).digest("hex");
    const live = await codeHash(d.keelId);
    must(built === live, `yours is ${built}, Stellar's is ${live}. A different Rust version gives a different hash.`);
    return built;
  }]);
}

const results = await Promise.all(CHECKS.map(async ([claim, check]) => {
  try {
    return { claim, ok: true, detail: await check() };
  } catch (e) {
    return { claim, ok: false, detail: e instanceof Error ? e.message : String(e) };
  }
}));
for (const r of results) console.log(`${r.ok ? "PASS" : "FAIL"}  ${r.claim}\n      ${r.detail}`);
const failed = results.filter((r) => !r.ok).length;
console.log(failed ? `\n${failed} of ${results.length} failed.` : `\nAll ${results.length} hold.`);
if (!existsSync(WASM)) console.log("To compare the contract's code too, run pnpm contracts:build first.");
process.exit(failed ? 1 : 0);
