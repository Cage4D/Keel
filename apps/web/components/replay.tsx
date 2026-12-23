"use client";
import type { ReplayPoint, ReplayView, ReplayWindow } from "@keel/shared";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { useReplay } from "@/lib/api";
import { clock, clockSecs, dayClock, price, tradeSize, whole } from "@/lib/format";
import { advance, captionAt, refusedBecause, SPAN, SPEEDS, type Speed } from "@/lib/replay-story";
import { tellVault } from "@/lib/vault-signals";
import { ErrorState, SourceLink } from "./bits";
import { ReplayChart } from "./replay-chart";

/** The nav's Replay link sends this, and the player starts the night from the beginning. */
export const PLAY_REPLAY = "keel:play-replay";

const TABS: { window: ReplayWindow; label: string }[] = [
  { window: "night", label: "The attack night" },
  { window: "30d", label: "The 30 days before" },
];

export function Replay() {
  const [window, setWindow] = useState<ReplayWindow>("night");
  /** Null until someone plays or scrubs: the chart then shows everything. */
  const [cursor, setCursor] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<Speed>(10);
  const [table, setTable] = useState(false);
  const { data: view, isError, refetch } = useReplay(window);

  const [start, end] = SPAN[window];
  const ended = cursor === end && !playing;

  const show = (next: ReplayWindow) => {
    setWindow(next);
    setCursor(null);
    setPlaying(false);
  };

  useEffect(() => {
    const fromTheTop = () => {
      setWindow("night");
      setCursor(SPAN.night[0]);
      setPlaying(true);
    };
    globalThis.addEventListener(PLAY_REPLAY, fromTheTop);
    return () => globalThis.removeEventListener(PLAY_REPLAY, fromTheTop);
  }, []);

  // The clock. It reads the cursor from a ref so a frame never restarts it.
  const at = useRef(cursor);
  useEffect(() => { at.current = cursor; }, [cursor]);
  useEffect(() => {
    if (!playing || !view) return;
    const attackAt = Date.parse(view.summary.attackAt);
    let last = performance.now();
    let frame = requestAnimationFrame(function tick(now) {
      const next = advance(window, attackAt, at.current ?? SPAN[window][0], (now - last) / 1000, speed);
      last = now;
      at.current = next.cursor;
      setCursor(next.cursor);
      if (next.stop) setPlaying(false);
      else frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [playing, speed, view, window]);

  // The vault's small wheel follows the player.
  useEffect(() => {
    tellVault({
      replay: !view || cursor === null || window !== "night" ? null
        : { progress: (cursor - start) / (end - start), attacked: cursor >= Date.parse(view.summary.attackAt) },
    });
  }, [view, cursor, window, start, end]);

  const toggle = () => {
    if (!playing && (cursor === null || ended)) setCursor(start);
    setPlaying(!playing);
  };
  const onScrubKey = (e: KeyboardEvent) => {
    if (e.key !== " ") return;
    e.preventDefault();
    toggle();
  };

  const caption = view && cursor !== null ? captionAt(view, cursor) : null;
  const stamp = window === "night" ? clock : dayClock;
  const button = playing ? "Pause" : cursor === null ? "Play the replay" : ended ? "Watch again" : "Keep playing";

  return (
    <div className="replay">
      <div className="tabs" role="group" aria-label="Which trades to show">
        {TABS.map((t) => (
          <button key={t.window} aria-pressed={window === t.window} onClick={() => show(t.window)}>{t.label}</button>
        ))}
      </div>

      {!view && isError
        ? <ErrorState message="The replay didn't load." onRetry={() => void refetch()} />
        : view
          ? <ReplayChart view={view} cursor={cursor} />
          : <div className="chart empty s">Loading the trades…</div>}

      <div className="player">
        <button className="btn pri" onClick={toggle} disabled={!view}>{button}</button>
        <input
          type="range" min={start} max={end} step={(end - start) / 720} value={cursor ?? start} disabled={!view}
          aria-label="Time" aria-valuetext={`${stamp(cursor ?? start)} UTC`} onKeyDown={onScrubKey}
          onChange={(e) => { setPlaying(false); setCursor(Number(e.target.value)); }}
        />
        <div className="speeds" role="group" aria-label="Speed">
          {SPEEDS.map((s) => <button key={s} aria-pressed={speed === s} onClick={() => setSpeed(s)}>×{s}</button>)}
        </div>
      </div>

      <div className="caption" aria-live={window === "night" || !playing ? "polite" : "off"}>
        <p>
          {caption?.text ?? (view && "These are the real trades from Stellar's public records. Press play to watch them in order.")}
          {caption?.link && <> <SourceLink href={caption.link}>See it on Stellar</SourceLink></>}
        </p>
        {caption?.refused && <p className="refusal">{caption.refused}</p>}
      </div>

      {view && (
        <>
          <p className="summary">
            Keel refused {whole(view.summary.refusedAttack)} attack trade{view.summary.refusedAttack === 1 ? "" : "s"} and{" "}
            {whole(view.summary.refusedNormal)} of {whole(view.summary.totalPoints)} normal trades in the 30 days before.
          </p>
          <button className="btn small" aria-expanded={table} onClick={() => setTable(!table)}>
            {table ? "Hide the table" : "Show as a table"}
          </button>
          {table && <ReplayTable key={window} view={view} />}
          <details className="more">
            <summary>How we built this replay</summary>
            <p className="s">
              Each point is one real USTRY/USDC trade on the Stellar DEX. For each one we asked the Keel contract on
              testnet what it would decide. {view.summary.navMethod}
            </p>
            <p className="s">
              The pool that was attacked read a price feed that Reflector updates from these trades, so it kept using
              the fake price after the trade itself was over.
            </p>
            <p className="s">
              Sources: {view.sources.map((s, i) => (
                <span key={s.url}>{i > 0 && ", "}<SourceLink href={s.url}>{s.label}</SourceLink></span>
              ))}.
            </p>
            <p className="s">Run it yourself: <code>pnpm replay</code></p>
          </details>
        </>
      )}
    </div>
  );
}

const PAGE = 100;

function ReplayTable({ view }: { view: ReplayView }) {
  const [shown, setShown] = useState(PAGE);
  // Refused trades first: they're what people look for among thousands.
  const rows = useMemo(() => {
    if (view.window === "night") return view.points;
    const refused = (p: ReplayPoint) => p.decision === "REFUSED";
    return [...view.points.filter(refused), ...view.points.filter((p) => !refused(p))];
  }, [view]);
  return (
    <>
      <div className="scroll" tabIndex={0} role="region" aria-label="Every trade" data-lenis-prevent>
        <table>
          <thead>
            <tr>
              <th scope="col">Time (UTC)</th><th scope="col">Trade price</th><th scope="col">Trade size</th>
              <th scope="col">Worth</th><th scope="col">Keel</th>
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, shown).map((p) => (
              <tr key={p.tradeId}>
                <td>{view.window === "night" ? clockSecs(p.at) : dayClock(p.at)}</td>
                <td>{p.isAttack ? <mark>{price(p.marketUsd)}</mark> : price(p.marketUsd)}</td>
                <td>{tradeSize(p.quoteUsd)}</td>
                <td>{price(p.navUsd)}</td>
                <td>{p.decision === "ACCEPTED" ? "Accepted" : <b>Refused: {refusedBecause(p)}</b>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length > shown && (
        <p className="s">
          Showing {whole(shown)} of {whole(rows.length)}, refused first.{" "}
          <button className="textbtn" onClick={() => setShown(shown + PAGE * 5)}>Show {PAGE * 5} more</button>
        </p>
      )}
    </>
  );
}
