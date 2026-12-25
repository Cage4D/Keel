"use client";
import type { NavReading } from "@keel/shared";
import { useEffect, useState } from "react";
import { useRawReading, useReadings } from "@/lib/api";
import { dayClock } from "@/lib/format";
import { sha256 } from "@/lib/sha256";
import { ErrorState, TxLink, Waiting } from "./bits";

/** The last values Keel read from the bond's issuer, each with the response behind it. */
export function Readings() {
  const { data, isError, refetch } = useReadings();
  const [open, setOpen] = useState<string | null>(null);
  if (!data && isError) return <ErrorState message="Recent readings didn't load." onRetry={() => void refetch()} />;
  if (!data) return <p className="s">Loading… <Waiting /></p>;
  if (data.length === 0) return <p className="s">No readings yet. The first one comes with the next visit or scheduled update.</p>;
  return (
    <ul className="readings">
      {data.map((r) => (
        <li key={r.id}>
          <time dateTime={r.fetchedAt}>{dayClock(r.fetchedAt)} UTC</time>
          <b>${r.navUsd}</b>
          <span>{r.onchainTx ? <TxLink hash={r.onchainTx}>On Stellar</TxLink> : "Not written to Stellar"}</span>
          <button
            className="textbtn" aria-expanded={open === r.id} aria-controls={`raw-${r.id}`}
            onClick={() => setOpen(open === r.id ? null : r.id)}
          >
            {open === r.id ? "Hide response" : "Show response"}
            <span className="sr"> from {dayClock(r.fetchedAt)} UTC</span>
          </button>
          <div id={`raw-${r.id}`} hidden={open !== r.id}>{open === r.id && <Raw reading={r} />}</div>
        </li>
      ))}
    </ul>
  );
}

function Raw({ reading }: { reading: NavReading }) {
  const { data, isError, refetch } = useRawReading(reading.id);
  /** What this browser gets when it hashes the response itself. Null where it can't. */
  const [ours, setOurs] = useState<string | null>(null);
  useEffect(() => {
    let current = true;
    if (data) void sha256(data.body).then((hash) => { if (current) setOurs(hash); });
    return () => { current = false; };
  }, [data]);

  if (!data && isError) return <ErrorState message="That response didn't load." onRetry={() => void refetch()} />;
  if (!data) return <p className="s">Loading the response…</p>;
  return (
    <>
      <p className="s">Etherfuse&apos;s exact response:</p>
      <pre tabIndex={0} role="region" aria-label="Etherfuse's response"><code>{data.body}</code></pre>
      <p className="s">Its fingerprint (sha256):</p>
      <code>{reading.bodySha256}</code>
      {ours && (
        <p>
          {ours === reading.bodySha256
            ? <><span aria-hidden>✓ </span>Your browser hashed the response and got the same fingerprint.</>
            : <b>Your browser got a different fingerprint: {ours}</b>}
        </p>
      )}
    </>
  );
}
