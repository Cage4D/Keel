import { describeVerdict, formatUnits, REFUSALS, type BandRule, type KeelVerdict, type Refusal, type Verdict } from "@keel/shared";
import { deployment } from "./deployment";
import { addr, bytes, callOp, i128, read, stellarAsset, sym, u32, u64 } from "./stellar";
import { xdr } from "@stellar/stellar-sdk";

type RawVerdict = {
  accepted: boolean;
  price: bigint | null | undefined;
  timestamp: bigint | null | undefined;
  market: bigint | null | undefined;
  nav: bigint | null | undefined;
  gap_bps: number | null | undefined;
  refusal: number;
};

export function fromContract(v: RawVerdict): Verdict {
  return {
    accepted: v.accepted,
    price: v.price ?? null,
    timestamp: v.timestamp == null ? null : Number(v.timestamp),
    market: v.market ?? null,
    nav: v.nav ?? null,
    gapBps: v.gap_bps ?? null,
    refusal: v.refusal === 0 ? null : (REFUSALS[v.refusal - 1] as Refusal),
  };
}

const usd = (n: bigint | null) => (n === null ? null : formatUnits(n));

export function toView(v: Verdict, bandBps: number): KeelVerdict {
  return {
    decision: v.accepted ? "ACCEPTED" : "REFUSED",
    priceUsd: usd(v.price),
    marketUsd: usd(v.market),
    navUsd: usd(v.nav),
    gapPct: v.gapBps === null ? null : v.gapBps / 100,
    refusal: v.refusal,
    summary: describeVerdict(v, bandBps),
  };
}

/** Ask the contract for its decision on these numbers. Sends nothing. */
export async function askKeel(
  p: { market: bigint; marketTs: number; nav: bigint; navTs: number; now: number } & BandRule,
): Promise<Verdict> {
  return fromContract(await read<RawVerdict>(
    deployment.keelId, "evaluate_nav",
    i128(p.market), u64(p.marketTs), i128(p.nav), u64(p.navTs),
    u32(p.bandBps), u64(p.maxMarketAgeSecs), u64(p.maxNavAgeSecs), u64(p.now),
  ));
}

export type NavPoint = { market: bigint; nav: bigint; at: number };

/** Ask the contract about many past moments in one call. */
export async function askKeelMany(points: NavPoint[], bandBps: number): Promise<Verdict[]> {
  const entry = (k: string, v: xdr.ScVal) => new xdr.ScMapEntry({ key: sym(k), val: v });
  const list = xdr.ScVal.scvVec(points.map((p) => xdr.ScVal.scvMap([
    entry("at", u64(p.at)), entry("market", i128(p.market)), entry("nav", i128(p.nav)),
  ])));
  const out = await read<RawVerdict[]>(deployment.keelId, "evaluate_nav_many", list, u32(bandBps));
  return out.map(fromContract);
}

/** Keel's decision on Demo USTRY right now, from its own on-chain sources. */
export const checkUstry = async () =>
  fromContract(await read<RawVerdict>(deployment.keelId, "check", stellarAsset(deployment.demoUstryId)));

export type OnchainNav = { nav: bigint; sourceTs: number; writtenAt: number; sha256: string };

export async function onchainNav(): Promise<OnchainNav | null> {
  const r = await read<{ nav: bigint; source_ts: bigint; written_at: bigint; source_sha256: Uint8Array } | null>(
    deployment.keelNavId, "latest", addr(deployment.demoUstryId),
  );
  return r && {
    nav: r.nav,
    sourceTs: Number(r.source_ts),
    writtenAt: Number(r.written_at),
    sha256: Buffer.from(r.source_sha256).toString("hex"),
  };
}

export const pushNavOp = (keeper: string, nav: bigint, sourceTs: number, sha256: string) =>
  callOp(deployment.keelNavId, "push", addr(keeper), addr(deployment.demoUstryId), i128(nav), u64(sourceTs), bytes(sha256));

export const setFeedOp = (token: string, price: bigint) =>
  callOp(deployment.demoFeedId, "set_price", addr(token), i128(price));

/** What a price source tells a pool. Null when it gives no price. */
export const lastPrice = async (oracle: string, token: string) =>
  (await read<{ price: bigint; timestamp: bigint } | null>(oracle, "lastprice", stellarAsset(token))) ?? null;
