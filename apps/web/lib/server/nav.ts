import type { NavReading as Row } from "../../generated/prisma/client";
import type { NavReading } from "@keel/shared";
import { db } from "./db";
import { fetchEtherfuse } from "./etherfuse";
import { onchainNav, pushNavOp } from "./keel";
import { claim } from "./lock";
import { keypair, send } from "./stellar";

const SIX_HOURS = 6 * 3600;

export const latestReading = () =>
  db.navReading.findFirst({ where: { symbol: "USTRY" }, orderBy: { fetchedAt: "desc" } });

/** Fetch what the bond is worth, keep the raw response, and write it on-chain. */
export async function refreshNav(): Promise<Row> {
  const r = await fetchEtherfuse();
  const row = await db.navReading.create({
    data: {
      symbol: "USTRY",
      navUsd: r.navUsd,
      basisPoints: r.basisPoints,
      sourceTime: r.sourceTime,
      bodySha256: r.sha256,
      rawBody: r.body,
    },
  });
  const sourceTs = Math.floor(r.sourceTime.getTime() / 1000);
  const current = await onchainNav();
  const old = !current || Date.now() / 1000 - current.writtenAt > SIX_HOURS;
  if (!old && current.nav === r.nav) return row;
  const keeper = keypair("KEEPER_SECRET");
  const { hash } = await send(pushNavOp(keeper.publicKey(), r.nav, sourceTs, r.sha256), keeper);
  return db.navReading.update({ where: { id: row.id }, data: { onchainTx: hash } });
}

/**
 * Refresh if the last on-chain write is over 6 hours old, at most once per 10
 * minutes. Never throws: the last good value stays, and its age shows.
 */
export async function refreshNavIfOld(): Promise<void> {
  try {
    const current = await onchainNav();
    if (current && Date.now() / 1000 - current.writtenAt <= SIX_HOURS && (await latestReading())) return;
    if (await claim("nav-refresh", null, 600)) await refreshNav();
  } catch (e) {
    console.error("NAV refresh failed:", e instanceof Error ? e.message : e);
  }
}

export const readingView = (r: Row): NavReading => ({
  id: r.id,
  navUsd: r.navUsd.toString(),
  basisPoints: r.basisPoints,
  sourceTime: r.sourceTime.toISOString(),
  fetchedAt: r.fetchedAt.toISOString(),
  bodySha256: r.bodySha256,
  onchainTx: r.onchainTx,
});
