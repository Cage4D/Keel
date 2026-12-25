import type { NavReading as Row } from "../../generated/prisma/client";
import { formatUnits, type NavReading } from "@keel/shared";
import { db } from "./db";
import { fetchEtherfuse } from "./etherfuse";
import { onchainNav, pushNavOp } from "./keel";
import { claim } from "./lock";
import { keypair, send } from "./stellar";

const SIX_HOURS = 6 * 3600;

export const latestReading = () =>
  db.navReading.findFirst({ where: { symbol: "USTRY" }, orderBy: { fetchedAt: "desc" } });

/** Fetch what the bond is worth, keep the raw response, and write it on-chain. */
export async function refreshNav({ write = true } = {}): Promise<Row> {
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
  // A copy without the keeper's key still shows the value, just without its own on-chain record.
  if (!write || !process.env.KEEPER_SECRET) return row;
  const keeper = keypair("KEEPER_SECRET");
  const { hash } = await send(pushNavOp(keeper.publicKey(), r.nav, sourceTs, r.sha256), keeper);
  return db.navReading.update({ where: { id: row.id }, data: { onchainTx: hash } });
}

/**
 * Refresh if the last on-chain write, or our own last reading, is over 6 hours old, at most once per 10
 * minutes. Never throws: the last good value stays, and its age shows.
 */
export async function refreshNavIfOld(): Promise<void> {
  try {
    const current = await onchainNav();
    const old = !current || Date.now() / 1000 - current.writtenAt > SIX_HOURS;
    const reading = await latestReading();
    // Another copy of the site may have written to Stellar. This one still needs a recent reading to show.
    if (!old && reading && Date.now() - reading.fetchedAt.getTime() <= SIX_HOURS * 1000) return;
    if (await claim("nav-refresh", null, 600)) await refreshNav({ write: old });
  } catch (e) {
    console.error("NAV refresh failed:", e instanceof Error ? e.message : e);
  }
}

export type Worth = Pick<NavReading, "navUsd" | "sourceTime" | "fetchedAt" | "bodySha256" | "onchainTx">;

/** What the bond is worth: our last reading, or what's on Stellar while our database is down. */
export async function latestWorth(): Promise<Worth | null> {
  // Only a site with no reading yet has to wait for one. The routes refresh old ones after they answer.
  const reading = await latestReading()
    .then((r) => r ?? refreshNavIfOld().then(latestReading))
    .catch(() => null);
  if (reading) {
    const { navUsd, sourceTime, fetchedAt, bodySha256, onchainTx } = readingView(reading);
    return { navUsd, sourceTime, fetchedAt, bodySha256, onchainTx };
  }
  const stored = await onchainNav().catch(() => null);
  return stored && {
    navUsd: formatUnits(stored.nav),
    sourceTime: new Date(stored.sourceTs * 1000).toISOString(),
    fetchedAt: new Date(stored.writtenAt * 1000).toISOString(),
    bodySha256: stored.sha256,
    onchainTx: null,
  };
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
