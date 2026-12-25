import { createHash } from "node:crypto";
import { ETHERFUSE_NAV_URL, type Bond } from "../../../../config/assets";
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

const USTRY: Bond = { symbol: "USTRY", url: NAV_URL, min: "0.5", max: "5" };

const LAST_DIGIT = parseUnits("0.000001");

type Source = { bond_cost_in_usd?: unknown; updated_at?: unknown } | null;

/**
 * When one of Etherfuse's own sources last confirmed the value. Its `current_time`
 * is only when it answered, so a value that got stuck would still look new.
 * Etherfuse rounds the two differently, so they may be one apart in the sixth decimal.
 */
function lastConfirmed(nav: bigint, sources: unknown): Date | null {
  const matches = (value: unknown) => {
    if (typeof value !== "string" || !/^\d+(\.\d+)?$/.test(value)) return false;
    const gap = parseUnits(value) - nav;
    return gap <= LAST_DIGIT && gap >= -LAST_DIGIT;
  };
  const times = Object.values((sources ?? {}) as Record<string, Source>)
    .filter((s) => matches(s?.bond_cost_in_usd))
    .map((s) => s?.updated_at)
    .filter((t): t is number => typeof t === "number" && t > 0);
  return times.length > 0 ? new Date(Math.max(...times) * 1000) : null;
}

/** Read Etherfuse's response. Throws on anything that doesn't look like this bond's value. */
export function parseEtherfuse(body: string, bond = USTRY): EtherfuseReading {
  const json = JSON.parse(body) as Record<string, unknown>;
  const navUsd = json.bond_cost_in_usd;
  const basisPoints = json.current_basis_points;
  if (json.bond_symbol !== bond.symbol) throw new Error("Etherfuse answered for another bond");
  if (typeof navUsd !== "string") throw new Error("Etherfuse sent no bond value");
  const nav = parseUnits(navUsd);
  if (nav < parseUnits(bond.min) || nav > parseUnits(bond.max)) throw new Error(`Etherfuse's value is out of range: ${navUsd}`);
  if (typeof basisPoints !== "number" || !Number.isInteger(basisPoints)) throw new Error("Etherfuse sent no rate");
  const sourceTime = lastConfirmed(nav, json.sources);
  if (!sourceTime) throw new Error("None of Etherfuse's sources confirms its value");
  return { nav, navUsd, basisPoints, sourceTime, body, sha256: createHash("sha256").update(body).digest("hex") };
}

export async function fetchEtherfuse(bond = USTRY): Promise<EtherfuseReading> {
  let last: unknown;
  for (let i = 0; i < 3; i++) {
    try {
      const res = await fetch(bond.url, { cache: "no-store", signal: AbortSignal.timeout(8_000) });
      if (!res.ok) throw new Error(`Etherfuse answered ${res.status}`);
      return parseEtherfuse(await res.text(), bond);
    } catch (e) {
      last = e;
    }
  }
  throw last;
}
