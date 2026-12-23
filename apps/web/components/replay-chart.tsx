"use client";
import type { ReplayPoint, ReplayView, ReplayWindow } from "@keel/shared";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { clock, day, price } from "@/lib/format";
import { SPAN } from "@/lib/replay-story";

const HEIGHT = 250;
const PAD = { top: 26, right: 10, bottom: 28, left: 46 };

const AXES: Record<ReplayWindow, { y: [number, number]; log: boolean; yTicks: number[]; xTicks: string[] }> = {
  night: {
    y: [0.7, 170], log: true, yTicks: [1, 10, 100],
    xTicks: ["2026-02-21T23:00:00Z", "2026-02-21T23:30:00Z", "2026-02-22T00:10:00Z", "2026-02-22T01:00:00Z"],
  },
  "30d": {
    y: [1.005, 1.125], log: false, yTicks: [1.02, 1.05, 1.08, 1.11],
    xTicks: ["2026-01-23T00:00:00Z", "2026-02-02T00:00:00Z", "2026-02-12T00:00:00Z", "2026-02-22T00:00:00Z"],
  },
};

/** A price holds until the next trade, so the line moves in steps. */
const steps = (at: [x: number, y: number][], end: number) =>
  at.map(([x, y], i) => (i ? `H${x.toFixed(1)}V${y.toFixed(1)}` : `M${x.toFixed(1)},${y.toFixed(1)}`)).join("") + `H${end}`;

/** The market's price against Keel's. `cursor` null shows the whole period. */
export function ReplayChart({ view, cursor }: { view: ReplayView; cursor: number | null }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(512);
  const clip = useId();

  useEffect(() => {
    const seen = new ResizeObserver(([entry]) => entry && setWidth(Math.max(260, Math.round(entry.contentRect.width))));
    if (box.current) seen.observe(box.current);
    return () => seen.disconnect();
  }, []);

  const drawn = useMemo(() => {
    const { window, points } = view;
    const axis = AXES[window];
    const [start, end] = SPAN[window];
    const right = width - PAD.right;
    const floor = HEIGHT - PAD.bottom;
    const scale = (v: number) => (axis.log ? Math.log(v) : v);
    const x = (t: number) => PAD.left + ((t - start) / (end - start)) * (right - PAD.left);
    const y = (v: number) =>
      floor - ((scale(v) - scale(axis.y[0])) / (scale(axis.y[1]) - scale(axis.y[0]))) * (floor - PAD.top);
    const spot = (p: ReplayPoint, v = p.marketUsd): [number, number] => [x(Date.parse(p.at)), y(Number(v))];

    const honest = points.filter((p) => !p.isAttack);
    const attackIndex = points.findIndex((p) => p.isAttack);
    const attack = points[attackIndex];
    const before = points[attackIndex - 1];
    const after = points[attackIndex + 1];
    const nav = points.map((p) => [x(Date.parse(p.at)), Number(p.navUsd)] as const);
    const edge = (by: number) => nav.map(([nx, v]) => `${nx.toFixed(1)},${y(v * by).toFixed(1)}`);
    const band = view.summary.bandPct / 100;
    // Two points are enough for what the bond was worth: it grows in a straight line.
    const ends = [nav[0], nav.at(-1)].filter((n) => n !== undefined);

    return {
      axis, right, floor, x, y,
      market: steps(honest.map((p) => spot(p)), right),
      keel: steps(points.filter((p) => p.decision === "ACCEPTED").map((p) => spot(p)), right),
      worth: ends.map(([nx, v], i) => `${i ? "L" : "M"}${nx},${y(v)}`).join(""),
      band: axis.log ? null : [...edge(1 + band), ...edge(1 - band).reverse()].join(" "),
      refused: points.filter((p) => p.decision === "REFUSED" && !p.isAttack).map((p) => spot(p)),
      attack: attack && before && {
        at: Date.parse(attack.at),
        spot: spot(attack),
        price: price(attack.marketUsd),
        usual: `$${Number(before.marketUsd).toFixed(2)}`,
        path: `M${spot(attack)[0]},${spot(before)[1]}V${spot(attack)[1]}` +
          (after ? `H${Math.max(spot(after)[0], spot(attack)[0] + 2)}V${spot(after)[1]}` : ""),
      },
    };
  }, [view, width]);

  const { axis, right, floor, x, y, attack } = drawn;
  const played = cursor === null ? right : x(cursor);
  const attackShown = attack && (cursor === null || cursor >= attack.at);
  const night = view.window === "night";

  return (
    <div className="chart" ref={box}>
      <svg
        width={width} height={HEIGHT} viewBox={`0 0 ${width} ${HEIGHT}`} role="img"
        aria-label={night && attack
          ? `The market price stays near ${attack.usual}, then jumps to ${attack.price} at ${clock(attack.at)} UTC for one trade. Keel refuses that trade.`
          : "Every trade in the 30 days before, against what the bond was worth. All but the refused ones stay inside Keel's band."}
      >
        <clipPath id={clip}><rect x="0" y="0" width={Math.max(0, played)} height={HEIGHT} /></clipPath>
        {axis.yTicks.map((v) => (
          <g key={v}>
            <path className="grid" d={`M${PAD.left},${y(v)}H${right}`} />
            <text className="tick" x={PAD.left - 8} y={y(v) + 4} textAnchor="end">${axis.log ? v : v.toFixed(2)}</text>
          </g>
        ))}
        {axis.xTicks.map((t, i) => (
          <text
            key={t} className="tick" x={x(Date.parse(t))} y={HEIGHT - 8}
            textAnchor={i === 0 ? "start" : i === axis.xTicks.length - 1 ? "end" : "middle"}
          >
            {night ? clock(t) : day(t)}
          </text>
        ))}
        {drawn.band && <polygon className="band" points={drawn.band} />}
        {!night && <path className="worth" d={drawn.worth} />}
        <path className="market ahead" d={drawn.market} />
        <g clipPath={`url(#${clip})`}>
          {night && <path className="keel" d={drawn.keel} />}
          <path className="market" d={drawn.market} />
          {drawn.refused.map(([cx, cy]) => <circle key={cx} className="refused" cx={cx} cy={cy} r="6" />)}
        </g>
        {attack && attackShown && (
          <>
            <path className="fake" d={attack.path} />
            <circle className="fake" cx={attack.spot[0]} cy={attack.spot[1]} r="6" />
            <text className="fake-text" x={attack.spot[0] + 12} y={attack.spot[1] + 5}>Market: {attack.price}</text>
            <text className="keel-text" x={attack.spot[0] + 12} y={y(1) - 14}>Keel: Refused</text>
          </>
        )}
        {attack && (
          <text className="tick" x={PAD.left + 6} y={y(1) - 14}>
            {width > 440 ? `Market and Keel agree, about ${attack.usual}` : `Both ${attack.usual}`}
          </text>
        )}
        {cursor !== null && <path className="cursor" d={`M${played},${PAD.top - 12}V${floor}`} />}
      </svg>
      <ul className="legend s">
        <li><i className="l-market" />Market price</li>
        {night
          ? <li><i className="l-keel" />Keel&apos;s price</li>
          : (
            <>
              <li><i className="l-worth" />What the bond was worth</li>
              <li><i className="l-band" />Keel&apos;s {view.summary.bandPct}%</li>
              <li><i className="l-refused" />Refused</li>
            </>
          )}
      </ul>
    </div>
  );
}
