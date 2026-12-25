import { randomUUID } from "node:crypto";
import type { DemoRun as Row, RunKind } from "../../generated/prisma/client";
import {
  ATTACK_PRICE, BORROW_AMOUNT, describeVerdict, formatUnits, parseUnits,
  type DemoRun, type DemoState, type RunStep,
} from "@keel/shared";
import { USTRY_RULES } from "../../../../config/assets";
import { borrowOp, readPool, repayOp } from "./blend";
import { db } from "./db";
import { deployment, POOLS } from "./deployment";
import { ApiFailure } from "./http";
import { checkUstry, lastPrice, onchainNav, setFeedOp } from "./keel";
import { claim, holder, release } from "./lock";
import { refreshNavIfOld } from "./nav";
import { keypair, RpcUnavailable, send, sendUnchecked, TxFailed } from "./stellar";

const LOCK = "demo";
const LOCK_SECS = 120;
const LEFT_PUSHED_MS = 10 * 60_000;
const [POOL_A, POOL_B] = POOLS;
const KEYS = ["DEMO_ADMIN_SECRET", "ADA_SECRET", "KEEPER_SECRET"];
const PAUSED = "Refused: Keel gave no price";

async function prices() {
  const [feed, nav] = await Promise.all([
    lastPrice(deployment.demoFeedId, deployment.demoUstryId),
    onchainNav(),
  ]);
  if (!feed || !nav) throw new Error("The demo isn't set up: run pnpm keel:configure");
  return { feed: feed.price, nav: nav.nav, pushed: feed.price > 2n * nav.nav };
}

export async function demoState(): Promise<DemoState> {
  const p = await prices();
  const [a, b, activeRunId] = await Promise.all([
    readPool(POOL_A, p.nav), readPool(POOL_B, p.nav),
    // The pools are on Stellar, so they can still be shown while our database is down.
    holder(LOCK).catch(() => null),
  ]);
  return {
    pools: [a.state, b.state],
    feedPushed: p.pushed,
    feedPriceUsd: formatUnits(p.feed),
    navUsd: formatUnits(p.nav),
    activeRunId,
    borrowAmount: BORROW_AMOUNT,
  };
}

/** A run whose function died shows as failed, not as running forever. */
export function runView(r: Row, activeId: string | null): DemoRun {
  const dead = (r.status === "RUNNING" || r.status === "QUEUED") && r.id !== activeId;
  return {
    id: r.id,
    kind: r.kind,
    status: dead ? "FAILED" : r.status,
    steps: r.steps as RunStep[],
    result: r.result ?? null,
    createdAt: r.createdAt.toISOString(),
    finishedAt: r.finishedAt?.toISOString() ?? null,
  };
}

export async function getRun(id: string): Promise<DemoRun> {
  const [row, active] = await Promise.all([db.demoRun.findUnique({ where: { id } }), holder(LOCK)]);
  if (!row) throw new ApiFailure(404, "NOT_FOUND", "That run doesn't exist.");
  return runView(row, active);
}

export async function listRuns(limit: number): Promise<DemoRun[]> {
  const [rows, active] = await Promise.all([
    db.demoRun.findMany({ orderBy: { createdAt: "desc" }, take: limit }),
    holder(LOCK),
  ]);
  return rows.map((r) => runView(r, active));
}

type Outcome = { txHash?: string | null; error?: string | null };

class Runner {
  readonly steps: RunStep[] = [];
  constructor(private readonly id: string) {}

  /** Do one step and save it at once, so the page can show it while the run goes on. */
  async step(label: string, pool: string | null, work: () => Promise<Outcome>) {
    let out: Outcome;
    let failure: unknown;
    try {
      out = await work();
    } catch (e) {
      failure = e;
      out = { txHash: e instanceof TxFailed ? e.hash : null, error: plainError(e) };
    }
    this.steps.push({
      label, pool, txHash: out.txHash ?? null, ok: !out.error, error: out.error ?? null, at: new Date().toISOString(),
    });
    await db.demoRun.update({ where: { id: this.id }, data: { steps: this.steps } });
    if (failure) throw failure;
  }
}

function plainError(e: unknown): string {
  if (e instanceof RpcUnavailable) return "Stellar testnet isn't answering right now. Try again in a minute.";
  // Blend's InvalidHf: the borrow is more than the collateral supports.
  if (e instanceof TxFailed && e.message.includes("Error(Contract, #1205)")) {
    return "Refused: Ada's collateral isn't worth that much.";
  }
  return `Failed: ${e instanceof TxFailed && e.hash ? "Stellar rejected the transaction" : "the transaction couldn't be sent"}`;
}

async function push(run: Runner) {
  const { pushed } = await prices();
  if (pushed) return { alreadyPushed: true };
  await run.step(`Set the market feed to $${ATTACK_PRICE}`, null, async () => ({
    txHash: (await send(setFeedOp(deployment.demoUstryId, parseUnits(ATTACK_PRICE)), keypair("DEMO_ADMIN_SECRET"))).hash,
  }));
  return { feedPriceUsd: ATTACK_PRICE };
}

async function borrow(run: Runner) {
  const p = await prices();
  if (!p.pushed) throw new ApiFailure(409, "INVALID_STATE", "Push the price first.");
  if ((await readPool(POOL_A, p.nav)).debt > 0n) {
    throw new ApiFailure(409, "INVALID_STATE", "Ada has already borrowed. Reset the demo first.");
  }
  const ada = keypair("ADA_SECRET");
  const amount = parseUnits(BORROW_AMOUNT, 7);

  await run.step("Borrow from Pool A", POOL_A.id, async () => ({
    txHash: (await send(borrowOp(POOL_A.id, amount), ada)).hash,
  }));

  let poolB = "REFUSED";
  await run.step("Borrow from Pool B", POOL_B.id, async () => {
    const verdict = await checkUstry();
    try {
      const { hash } = await sendUnchecked(borrowOp(POOL_B.id, amount), ada, deployment.refusedBorrowData);
      poolB = "PAID_OUT";
      return { txHash: hash };
    } catch (e) {
      // Only call it Keel's refusal if the failed transaction itself shows Keel giving no price.
      if (!(e instanceof TxFailed) || !gaveNoPrice(e) || verdict.accepted) throw e;
      const because = verdict.refusal === "ABOVE_BAND" && verdict.market && verdict.nav
        ? `, because the market price is ${Math.round(Number((verdict.market * 100n) / verdict.nav) / 100)}× what the bond is worth.`
        : `. ${describeVerdict(verdict, USTRY_RULES.bandBps)}.`;
      return { txHash: e.hash, error: `${PAUSED}${because}` };
    }
  });
  return { poolA: "PAID_OUT", poolB, amount: BORROW_AMOUNT };
}

const gaveNoPrice = (e: TxFailed) =>
  e.returns.some((r) => r.contract === deployment.keelId && r.method === "lastprice" && r.value == null);

async function reset(run: Runner) {
  const p = await prices();
  // Repay first. At the honest price Ada owes far more than her collateral is worth, and anyone could liquidate her.
  for (const pool of POOLS) {
    const { debt } = await readPool(pool, p.nav);
    if (debt === 0n) continue;
    // Interest keeps adding up until the repayment lands; Blend refunds the extra.
    const amount = debt + debt / 1000n + 10n ** 7n;
    await run.step(`Repay ${pool.name.split(":")[0]}`, pool.id, async () => ({
      txHash: (await send(repayOp(pool.id, amount), keypair("ADA_SECRET"))).hash,
    }));
  }
  if (p.feed !== p.nav) {
    await run.step("Put the market feed back to what the bond is worth", null, async () => ({
      txHash: (await send(setFeedOp(deployment.demoUstryId, p.nav), keypair("DEMO_ADMIN_SECRET"))).hash,
    }));
  }
  return { feedPriceUsd: formatUnits(p.nav) };
}

const RUNS: Record<RunKind, (run: Runner) => Promise<object>> = { PUSH: push, BORROW: borrow, RESET: reset };

/** Run one step of the demo, start to finish. Only one run goes at a time. */
export async function startRun(kind: RunKind): Promise<DemoRun> {
  if (KEYS.some((k) => !process.env[k])) {
    throw new ApiFailure(503, "NO_DEMO_KEYS", "This copy of Keel has no demo keys, so it can't send transactions. See the README.");
  }
  const id = randomUUID();
  if (!(await claim(LOCK, id, LOCK_SECS))) {
    throw new ApiFailure(409, "DEMO_BUSY", "A demo run is already going. Wait for it to finish.", { activeRunId: await holder(LOCK) });
  }
  try {
    await db.demoRun.create({ data: { id, kind, status: "RUNNING" } });
    await refreshNavIfOld();
    const run = new Runner(id);
    const result = await RUNS[kind](run);
    const row = await db.demoRun.update({
      where: { id }, data: { status: "DONE", result, finishedAt: new Date() },
    });
    // There was nothing to do, so there's nothing to keep in the log.
    if (run.steps.length === 0) await db.demoRun.deleteMany({ where: { id } });
    return runView(row, id);
  } catch (e) {
    if (e instanceof ApiFailure) {
      // Nothing was sent, so this isn't a run worth keeping in the log.
      await db.demoRun.deleteMany({ where: { id } });
      throw e;
    }
    console.error(`Demo ${kind} failed:`, e instanceof Error ? e.message : e);
    const row = await db.demoRun.update({ where: { id }, data: { status: "FAILED", finishedAt: new Date() } });
    if (e instanceof RpcUnavailable) throw e;
    return runView(row, id);
  } finally {
    await release(LOCK, id);
  }
}

/** Is there anything to reset: a fake price, or a loan nobody repaid? */
export const needsReset = (s: DemoState) => s.feedPushed || s.pools.some((p) => Number(p.adaDebt) > 0);

/** Put the demo back if someone left it halfway, or a run died partway through. */
export async function resetIfAbandoned(maxAgeMs = LEFT_PUSHED_MS) {
  const state = await demoState();
  if (!needsReset(state) || (await holder(LOCK))) return;
  const last = await db.demoRun.findFirst({ orderBy: { createdAt: "desc" } });
  if (last && Date.now() - last.createdAt.getTime() < maxAgeMs) return;
  await startRun("RESET").catch((e) => {
    if (!(e instanceof ApiFailure)) throw e;
  });
}
