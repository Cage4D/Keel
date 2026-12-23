import { createHash } from "node:crypto";
import { ETHERFUSE_NAV_URL } from "../../../../config/assets";
import { parseUnits } from "@keel/shared";

export const NAV_URL = process.env.ETHERFUSE_NAV_URL || ETHERFUSE_NAV_URL;

export type EtherfuseReading = {
  nav: bigint;
  navUsd: string;
  basisPoints: number;
  sourceTime: Date;
  body: string;
  sha256: string;
};

const MIN = parseUnits("0.5");
const MAX = parseUnits("5");

type Source = { bond_cost_in_usd?: unknown; updated_at?: unknown } | null;

/**
 * When one of Etherfuse's own sources last confirmed the value. Its `current_time`
 * is only when it answered, so a value that got stuck would still look new.
 */
function lastConfirmed(navUsd: string, sources: unknown): Date | null {
  const times = Object.values((sources ?? {}) as Record<string, Source>)
    .filter((s) => s?.bond_cost_in_usd === navUsd)
    .map((s) => s?.updated_at)
    .filter((t): t is number => typeof t === "number" && t > 0);
  return times.length > 0 ? new Date(Math.max(...times) * 1000) : null;
}

/** Read Etherfuse's response. Throws on anything that doesn't look like USTRY's value. */
export function parseEtherfuse(body: string): EtherfuseReading {
  const json = JSON.parse(body) as Record<string, unknown>;
  const navUsd = json.bond_cost_in_usd;
  const basisPoints = json.current_basis_points;
  if (json.bond_symbol !== "USTRY") throw new Error("Etherfuse answered for another bond");
  if (typeof navUsd !== "string") throw new Error("Etherfuse sent no bond value");
  const nav = parseUnits(navUsd);
  if (nav < MIN || nav > MAX) throw new Error(`Etherfuse's value is out of range: ${navUsd}`);
  if (typeof basisPoints !== "number" || !Number.isInteger(basisPoints)) throw new Error("Etherfuse sent no rate");
  const sourceTime = lastConfirmed(navUsd, json.sources);
  if (!sourceTime) throw new Error("None of Etherfuse's sources confirms its value");
  return { nav, navUsd, basisPoints, sourceTime, body, sha256: createHash("sha256").update(body).digest("hex") };
}

export async function fetchEtherfuse(): Promise<EtherfuseReading> {
  let last: unknown;
  for (let i = 0; i < 3; i++) {
    try {
      const res = await fetch(NAV_URL, { cache: "no-store", signal: AbortSignal.timeout(8_000) });
      if (!res.ok) throw new Error(`Etherfuse answered ${res.status}`);
      return parseEtherfuse(await res.text());
    } catch (e) {
      last = e;
    }
  }
  throw last;
}
