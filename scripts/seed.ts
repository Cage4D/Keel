/**
 * Fill the database: one real NAV reading, and one full demo run if this machine
 * holds the demo keys. Without keys the site still shows live and replay data.
 */
import "./lib";

const { refreshNav } = await import("../apps/web/lib/server/nav");
const { startRun } = await import("../apps/web/lib/server/demo");
const { db } = await import("../apps/web/lib/server/db");

const missing = ["DEMO_ADMIN_SECRET", "ADA_SECRET", "KEEPER_SECRET"].filter((k) => !process.env[k]);
if (missing.length > 0) {
  console.log(`Skipping the demo run: ${missing.join(", ")} not set in apps/web/.env.`);
} else {
  const reading = await refreshNav();
  console.log(`USTRY is worth $${reading.navUsd}. Written on-chain: ${reading.onchainTx ?? "already up to date"}`);
  for (const kind of ["RESET", "PUSH", "BORROW", "RESET"] as const) {
    const run = await startRun(kind);
    console.log(`${kind}: ${run.status}`);
    for (const s of run.steps) console.log(`  ${s.label}: ${s.error ?? "done"}${s.txHash ? ` (${s.txHash})` : ""}`);
  }
}
await db.$disconnect();
