import { PoolMetadata } from "@blend-capital/blend-sdk";
import { Networks, rpc } from "@stellar/stellar-sdk";
import { formatUnits, type MainnetBond, type MainnetPool, type MainnetView } from "@keel/shared";
import { REAL_POOLS, USTRY_RULES } from "../../../../config/assets";
import { fetchEtherfuse, type EtherfuseReading } from "./etherfuse";
import { askKeel, toView } from "./keel";
import { callOp, simulate, stellarAsset, withRetry, type Net } from "./stellar";

const { bonds, pools } = REAL_POOLS;
const url = process.env.STELLAR_MAINNET_RPC_URL || REAL_POOLS.rpcUrl;
const mainnet: Net = { server: new rpc.Server(url), passphrase: Networks.PUBLIC };

/** Blend's pool statuses: 0 and 1 are active. Above that, nobody can borrow. */
const TAKES_LOANS = 1;
const iso = (secs: number) => new Date(secs * 1000).toISOString();
/** A source being down leaves a gap in the table, never a guess. */
const orNull = <T>(p: Promise<T>) => p.catch((e: unknown) => {
  console.error("Reading real pools:", e instanceof Error ? e.message : e);
  return null;
});

async function readBond(oracle: string, decimals: number, bond: (typeof bonds)[number], worth: EtherfuseReading | null): Promise<MainnetBond> {
  const said = await orNull(simulate<{ price: bigint; timestamp: bigint } | null>(
    callOp(oracle, "lastprice", stellarAsset(bond.token)), mainnet,
  ));
  // Keel works with 14 decimals.
  const market = said && (decimals > 14 ? said.price / 10n ** BigInt(decimals - 14) : said.price * 10n ** BigInt(14 - decimals));
  const marketTs = said && Number(said.timestamp);
  const verdict = market !== null && marketTs !== null && worth
    ? await orNull(askKeel({
        market, marketTs, nav: worth.nav, navTs: Math.floor(worth.sourceTime.getTime() / 1000),
        now: Math.floor(Date.now() / 1000), ...USTRY_RULES,
      }))
    : null;
  return {
    symbol: bond.symbol,
    priceUsd: market === null ? null : formatUnits(market),
    pricedAt: marketTs === null ? null : iso(marketTs),
    worthUsd: worth?.navUsd ?? null,
    worthAt: worth?.sourceTime.toISOString() ?? null,
    verdict: verdict && toView(verdict, USTRY_RULES.bandBps),
  };
}

/** The prices real Blend pools use for Etherfuse's bonds, and Keel's decision on each. Only reads. */
export async function mainnetView(): Promise<MainnetView> {
  const worths = Promise.all(bonds.map((b) => orNull(fetchEtherfuse(b))));
  const read = async ({ id, name }: (typeof pools)[number]): Promise<MainnetPool> => {
    const pool = await withRetry(() => PoolMetadata.load({ rpc: url, passphrase: mainnet.passphrase }, id));
    const decimals = await simulate<number>(callOp(pool.oracle, "decimals"), mainnet);
    const listed = (await worths).map((worth, i) => ({ worth, bond: bonds[i]! })).filter(({ bond }) => pool.reserveList.includes(bond.token));
    return {
      id, name, open: pool.status <= TAKES_LOANS,
      bonds: await Promise.all(listed.map(({ bond, worth }) => readBond(pool.oracle, decimals, bond, worth))),
    };
  };
  return {
    pools: await Promise.all(pools.map(async (p) => (await orNull(read(p))) ?? { ...p, open: null, bonds: [] })),
    bandPct: USTRY_RULES.bandBps / 100,
    readAt: new Date().toISOString(),
  };
}
