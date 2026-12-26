"use client";
import { ATTACK_PRICE, BORROW_AMOUNT, type DemoRun, type DemoState, type PoolState, type RunKind } from "@keel/shared";
import { useQueryClient } from "@tanstack/react-query";
import gsap from "gsap";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ApiProblem, useDemoState, useRun, useRuns, useStartRun, whyFailed } from "@/lib/api";
import { amount, dayClock, dollars, price, whole } from "@/lib/format";
import { testnetContract } from "@/lib/links";
import { tellVault } from "@/lib/vault-signals";
import { LOANS } from "../../../config/assets";
import { ErrorState, SourceLink, TxLink, Waiting } from "./bits";

const FAKE = price(ATTACK_PRICE);
const STEPS: { kind: RunKind; label: string }[] = [
  { kind: "PUSH", label: `Push the price to ${FAKE}` },
  { kind: "BORROW", label: "Borrow like the attacker" },
  { kind: "RESET", label: "Reset the demo" },
];
const RUN_NAMES: Record<RunKind, string> = {
  PUSH: `Pushed the price to ${FAKE}`,
  BORROW: "Borrowed like the attacker",
  RESET: "Reset the demo",
};

/** What a finished borrow did in each pool. Empty when the run didn't record it. */
const borrowResult = (run: DemoRun) => (run.result ?? {}) as { poolA?: string; poolB?: string };

export function Demo({ bandPct }: { bandPct: number }) {
  const client = useQueryClient();
  const state = useDemoState();
  const runs = useRuns();
  const start = useStartRun();
  const activeId = state.data?.activeRunId ?? null;
  const active = useRun(activeId);

  const pools = state.data?.pools;
  const pushed = state.data?.feedPushed ?? false;
  const paidOut = pools ? Number(pools[0].adaDebt) > 0 : false;
  const busy = start.isPending || activeId !== null;
  const next: RunKind = !pushed ? "PUSH" : paidOut ? "RESET" : "BORROW";

  // When a run we were watching ends, load what it left behind.
  useEffect(() => {
    if (activeId === null) void client.invalidateQueries({ queryKey: ["demo-runs"] });
  }, [activeId, client]);

  const reason = (kind: RunKind): string | null => {
    if (!state.data) return state.isError ? "The pools didn't load." : "Waiting for the pools.";
    if (busy) return "A demo run is in progress.";
    if (kind === "PUSH" && pushed) return "The price is already pushed.";
    if (kind === "BORROW" && !pushed) return "Push the price first.";
    if (kind === "BORROW" && paidOut) return "Ada has already borrowed. Reset the demo first.";
    if (kind === "RESET" && !pushed && !paidOut) return "Nothing to reset yet.";
    return null;
  };

  // The buttons only lock on the next render, so without this a double click would send two requests.
  const sending = useRef(false);
  const run = (kind: RunKind) => {
    if (sending.current) return;
    sending.current = true;
    start.mutate(kind, { onSettled: () => { sending.current = false; } });
  };

  const lastBorrow = paidOut ? runs.data?.find((r) => r.kind === "BORROW" && r.status === "DONE") : undefined;

  // The vaults follow the pools: a door opens only when that pool's borrow really went through.
  const paidOutB = pools ? Number(pools[1].adaDebt) > 0 : false;
  const refusedRun = lastBorrow && borrowResult(lastBorrow).poolB === "REFUSED" ? lastBorrow.id : null;
  const loaded = pools !== undefined;
  useEffect(() => {
    if (loaded) tellVault({ pools: { pushed, paidA: paidOut, paidB: paidOutB, refused: refusedRun } });
  }, [loaded, pushed, paidOut, paidOutB, refusedRun]);

  // Move to the result when our own run ends, so nobody has to look for it.
  const outcome = useRef<HTMLDivElement>(null);
  const wasPending = useRef(false);
  useEffect(() => {
    if (wasPending.current && !start.isPending) outcome.current?.focus({ preventScroll: true });
    if (wasPending.current && !start.isPending) outcome.current?.scrollIntoView({ block: "nearest" });
    wasPending.current = start.isPending;
  }, [start.isPending]);

  return (
    <>
      <div className="demo-top">
        <div>
          <h2>Same borrower. Same collateral. Different protection.</h2>
          <p>
            Two real Blend pools on Stellar testnet, with the same borrower, Ada, and the same collateral. The only
            difference is where each pool gets its price.
          </p>
          <div className="feed">
            <span>Market feed (we control this one, for the demo)</span>
            <b>{!state.data ? (state.isError ? "—" : <Waiting />) : pushed ? <mark>{price(state.data.feedPriceUsd)}</mark> : price(state.data.feedPriceUsd)}</b>
          </div>
        </div>

        <div className="controls">
          {/* First in the page, so Tab goes from the result to the next step. It shows below the steps. */}
          <div className="outcome" ref={outcome} tabIndex={-1} role="status">
            {busy
              ? <Progress mine={start.isPending} kind={start.isPending ? start.variables : active.data?.kind} run={active.data} />
              : pools && <Outcome start={start} again={run} pushed={pushed} borrowed={lastBorrow} pools={pools} />}
          </div>
          <ol>
            {STEPS.map(({ kind, label }) => {
              const why = reason(kind);
              return (
                <li key={kind}>
                  <button
                    className={`btn${next === kind ? " pri" : ""}`} aria-disabled={why !== null}
                    aria-describedby={why ? `why-${kind}` : undefined} onClick={() => why === null && run(kind)}
                  >
                    {label}
                  </button>
                  <small id={`why-${kind}`}>
                    {why ?? (kind === "BORROW" ? `${amount(BORROW_AMOUNT)} USDC, the amount borrowed on 22 Feb` : "")}
                  </small>
                </li>
              );
            })}
          </ol>
        </div>
      </div>

      {state.isError && (state.data
        ? <p className="s">Couldn&apos;t refresh. These are the last numbers we read.</p>
        : (
          <ErrorState
            message={whyFailed(state.error)}
            onRetry={() => void state.refetch()}
          />
        ))}

      <div className="slot" data-vault-slot aria-hidden />
      <div className="pools">
        <PoolCard
          name="Pool A: market price" lock="No lock" about="Takes any price it's given."
          pool={pools?.[0]} failed={state.isError} run={lastBorrow}
        />
        <PoolCard
          name="Pool B: Keel" lock="Keel's lock" about={`Opens only for a price within ${bandPct}% of what the bond is worth.`}
          pool={pools?.[1]} failed={state.isError} run={lastBorrow}
        />
      </div>
      <p className="s">
        These buttons send testnet transactions from our demo accounts. The demo compares {FAKE} with what the bond is
        worth today, and the replay uses that night&apos;s numbers, so the two are a little apart.
      </p>

      <p className="s">
        Pool B does lend at an honest price. On 26 December 2026 we asked it for the same {whole(LOANS.amount)} USDC loan three
        times: <TxLink hash={LOANS.before}>paid before the attack</TxLink>,{" "}
        <TxLink hash={LOANS.during}>refused during it</TxLink>, and <TxLink hash={LOANS.after}>paid once the price recovered</TxLink>.
      </p>

      <RunLog runs={runs.data} failed={runs.isError} onRetry={() => void runs.refetch()} />
    </>
  );
}

function Progress({ mine, kind, run }: { mine: boolean; kind: RunKind | undefined; run: DemoRun | undefined }) {
  const doing =
    kind === "PUSH" ? `Setting the market feed to ${FAKE}…`
      : kind === "BORROW" ? (run?.steps.length ? "Sending Pool B borrow…" : "Sending Pool A borrow…")
        : kind === "RESET" ? "Putting things back…" : "Starting…";
  return (
    <>
      {!mine && <p>A demo run is already going. Watching it…</p>}
      <Steps run={run} />
      <p className="doing"><i aria-hidden />{doing}</p>
    </>
  );
}

const Steps = ({ run }: { run: DemoRun | undefined }) => (
  <ul className="steps">
    {run?.steps.map((s) => (
      <li key={s.at}>
        {s.label}: {s.error ?? "done"} {s.txHash && <TxLink hash={s.txHash} />}
      </li>
    ))}
  </ul>
);

function Outcome({ start, again, pushed, borrowed, pools: [a, b] }: {
  start: ReturnType<typeof useStartRun>;
  again: (kind: RunKind) => void;
  pushed: boolean;
  borrowed: DemoRun | undefined;
  pools: DemoState["pools"];
}) {
  const problem =
    // Someone else got there first: the page now follows their run instead.
    start.error instanceof ApiProblem && start.error.code === "DEMO_BUSY" ? null
      : start.error?.message ??
        (start.data?.status === "FAILED" ? start.data.steps.findLast((s) => !s.ok)?.error ?? "it stopped halfway" : null);
  if (problem) {
    return (
      <ErrorState
        message={`That didn't go through: ${problem.replace(/\.$/, "")}.`} retry="Try again"
        onRetry={() => start.variables && again(start.variables)}
      />
    );
  }
  if (borrowed) {
    const { poolA, poolB } = borrowResult(borrowed);
    const expected = poolA === "PAID_OUT" && poolB === "REFUSED";
    return (
      <p>
        <b>
          {expected
            ? `Pool A paid out ${amount(BORROW_AMOUNT)} USDC on a fake price. Pool B refused.`
            : "This run didn't go as expected. Each pool's result is below."}
        </b>
      </p>
    );
  }
  if (pushed) {
    return (
      <p>
        <b>The feed now says {FAKE}.</b> Pool A believes it and would lend Ada up to {dollars(a.adaBorrowLimit)}. At what
        the bond is worth, that&apos;s {dollars(b.adaBorrowLimit)}. Pool B has stopped lending.
      </p>
    );
  }
  if (start.data?.kind === "RESET") return <p>Everything is back to how it was.</p>;
  return <p className="s">Start with step 1. No wallet needed.</p>;
}

function PoolCard({ name, lock, about, pool, failed, run }: {
  name: string;
  lock: string;
  about: string;
  pool: PoolState | undefined;
  failed: boolean;
  run: DemoRun | undefined;
}) {
  const none = failed ? "—" : <Waiting />;
  const step = pool && run?.steps.find((s) => s.pool === pool.id);
  const paid = pool && Number(pool.adaDebt) > 0;
  const source = pool?.usesKeel ? "Keel" : "the market feed";
  return (
    <article className="pool" aria-label={name}>
      <h3>{name}</h3>
      <p className="s"><b>{lock}.</b> {about}</p>
      <p className="st">
        {!pool ? (failed ? "—" : <Waiting width="14ch" />)
          : paid ? <mark>Paid out {amount(BORROW_AMOUNT)} USDC</mark>
            : pool.borrowingPaused ? `Borrowing paused: ${source} is giving no price`
              : Number(pool.ustryPriceSeen) === Number(ATTACK_PRICE) ? <mark>{FAKE} accepted</mark> : "Lending at an honest price"}
      </p>
      {step && (
        <p className="s">{step.error ?? "The borrow went through."} {step.txHash && <TxLink hash={step.txHash} />}</p>
      )}
      <dl>
        <Figure name="Price this pool sees" value={pool ? (pool.ustryPriceSeen ? price(pool.ustryPriceSeen) : "No price") : none} />
        <Figure
          name="Ada can borrow up to"
          value={!pool ? none : pool.borrowingPaused ? "Nothing while paused" : <Counting value={Number(pool.adaBorrowLimit)} show={dollars} />}
        />
        <Figure name="Ada has borrowed" value={pool ? <Counting value={Number(pool.adaDebt)} show={(n) => `${whole(n)} USDC`} /> : none} />
      </dl>
      <details className="more">
        <summary>Details</summary>
        <dl>
          <Figure name="Ada's collateral" value={pool ? `${whole(pool.adaCollateral)} Demo USTRY` : none} />
          <Figure
            name={pool && !pool.ustryPriceSeen ? "Worth, by the bond's value" : "Worth, at this pool's price"}
            value={pool ? dollars(pool.adaCollateralValue) : none}
          />
          {pool?.borrowingPaused && <Figure name="Her limit at that value" value={dollars(pool.adaBorrowLimit)} />}
          <Figure name="USDC in the pool" value={pool ? whole(pool.usdcAvailable) : none} />
        </dl>
        {pool?.borrowingPaused && (
          <p className="s">Nobody can borrow until {source} gives a price again. Then Ada gets her limit back.</p>
        )}
        {pool && <p className="s"><SourceLink href={testnetContract(pool.id)}>Pool contract</SourceLink></p>}
      </details>
    </article>
  );
}

const Figure = ({ name, value }: { name: string; value: ReactNode }) => (
  <div><dt>{name}</dt><dd>{value}</dd></div>
);

/** Count from the old number to the new one, so a jump is something you see. */
function Counting({ value, show }: { value: number; show: (n: number) => string }) {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const at = { n: from.current };
    const tween = gsap.to(at, {
      n: value, duration: still ? 0 : 1.2, ease: "power2.out",
      onUpdate: () => { from.current = at.n; setShown(at.n); },
    });
    return () => void tween.kill();
  }, [value]);
  return show(shown);
}

function RunLog({ runs, failed, onRetry }: { runs: DemoRun[] | undefined; failed: boolean; onRetry: () => void }) {
  return (
    <section className="log" aria-label="Recent runs">
      <h3>Recent runs</h3>
      {!runs
        ? failed ? <ErrorState message="Recent runs didn't load." onRetry={onRetry} /> : <p className="s">Loading…</p>
        : runs.length === 0 ? <p className="s">No runs yet. Yours will be the first.</p> : (
          <ol>
            {runs.map((r) => (
              <li key={r.id}>
                <time dateTime={r.createdAt}>{dayClock(r.createdAt)} UTC</time>
                <span>{RUN_NAMES[r.kind]}{r.status === "FAILED" ? " (failed)" : r.status === "DONE" ? "" : " (running)"}</span>
                <span>
                  {r.steps.map((s) => s.txHash && (
                    <TxLink key={s.at} hash={s.txHash}>{s.label.replace("Put the market feed back to what the bond is worth", "Put the feed back")}{s.ok ? "" : s.error?.startsWith("Refused") ? ": refused" : ": failed"}</TxLink>
                  ))}
                </span>
              </li>
            ))}
          </ol>
        )}
    </section>
  );
}
