import { MAINNET } from "../../../../config/assets";

export const HORIZON = process.env.HORIZON_MAINNET_URL || "https://horizon.stellar.org";

export async function horizon<T>(path: string): Promise<T> {
  let last: unknown;
  for (let i = 0; i < 3; i++) {
    try {
      const res = await fetch(`${HORIZON}${path}`, { cache: "no-store", signal: AbortSignal.timeout(8_000) });
      if (res.ok) return (await res.json()) as T;
      last = new Error(`Horizon answered ${res.status}`);
    } catch (e) {
      last = e;
    }
  }
  throw last;
}

const { ustry, usdc } = MAINNET;
const LAST_TRADE = `/trades?${new URLSearchParams({
  base_asset_type: "credit_alphanum12", base_asset_code: ustry.code, base_asset_issuer: ustry.issuer,
  counter_asset_type: "credit_alphanum4", counter_asset_code: usdc.code, counter_asset_issuer: usdc.issuer,
  order: "desc", limit: "1",
})}`;
export const LAST_TRADE_URL = `${HORIZON}${LAST_TRADE}`;

/** The last real USTRY/USDC trade on the Stellar DEX. */
export async function lastTrade(): Promise<{ price: bigint; at: Date } | null> {
  const page = await horizon<{
    _embedded: { records: { ledger_close_time: string; price: { n: string; d: string } }[] };
  }>(LAST_TRADE);
  const t = page._embedded.records[0];
  if (!t) return null;
  return { price: (BigInt(t.price.n) * 10n ** 14n) / BigInt(t.price.d), at: new Date(t.ledger_close_time) };
}
