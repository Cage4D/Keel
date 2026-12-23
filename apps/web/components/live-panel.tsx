"use client";
import { useLive } from "@/lib/api";
import { ago, dayClock, price } from "@/lib/format";
import { ErrorState, SourceLink, TxLink, Waiting } from "./bits";

/** The last real trade, what the bond is worth, and what Keel says about the two. */
export function LivePanel() {
  const { data, isError, refetch } = useLive();
  if (!data && isError) return <ErrorState message="Live numbers didn't load." onRetry={() => void refetch()} />;

  const { market, nav, verdict } = data ?? {};
  const gap = verdict?.gapPct ?? null;
  return (
    <>
      <dl className="panel">
        <div className="row">
          <dt>
            Last trade on the Stellar DEX
            <small>
              {!market ? "Loading…" : (
                <>
                  {market.tradedAt && (market.ok
                    ? `USTRY, ${ago(market.ageSecs ?? 0)}. `
                    : `Couldn't refresh. As of ${dayClock(market.tradedAt)} UTC. `)}
                  {!market.tradedAt && "Couldn't refresh. "}
                  <SourceLink href={market.sourceUrl}>See the trade</SourceLink>
                </>
              )}
            </small>
          </dt>
          <dd>{!market ? <Waiting /> : market.priceUsd ? price(market.priceUsd) : "—"}</dd>
        </div>
        <div className="row">
          <dt>
            What it&apos;s worth (NAV)
            <small>
              {!data ? "Loading…" : !nav ? "Couldn't refresh. No value from Etherfuse yet." : (
                <>
                  {nav.ok ? `From Etherfuse, ${ago(nav.ageSecs)}. ` : `Couldn't refresh. As of ${dayClock(nav.sourceTime)} UTC. `}
                  <SourceLink href={nav.sourceUrl}>Check it</SourceLink>
                  {nav.onchainTx && <>, <TxLink hash={nav.onchainTx}>on Stellar</TxLink></>}
                </>
              )}
            </small>
          </dt>
          <dd>{!data ? <Waiting /> : nav ? price(nav.navUsd) : "—"}</dd>
        </div>
        <div className="row verdict" aria-live="polite">
          <dt>Keel&apos;s verdict</dt>
          <dd>
            {!data ? <Waiting width="16ch" /> : !verdict ? "—" : (
              <>
                <b>{verdict.decision === "ACCEPTED" && <span aria-hidden>✓ </span>}{verdict.summary}</b>
                {gap !== null && (
                  <small>{Math.abs(gap)}% {gap < 0 ? "below" : "above"} what it&apos;s worth right now</small>
                )}
              </>
            )}
          </dd>
        </div>
      </dl>
      <p className="s">
        {data && !verdict
          ? "Keel can't answer while one of these numbers is missing or Stellar testnet is down."
          : "Most USTRY trades are tiny, so one can move the price."}
      </p>
      {nav && (
        <details className="more">
          <summary>Fingerprint of Etherfuse&apos;s response</summary>
          <p className="s">
            The sha256 of the exact response{nav.onchainTx ? ", also stored on Stellar with the value" : ""}:
          </p>
          <code>{nav.bodySha256}</code>
        </details>
      )}
    </>
  );
}
