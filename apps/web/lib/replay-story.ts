import type { ReplayPoint, ReplayView, ReplayWindow } from "@keel/shared";
import { clock, dayClock, price, tradeSize, whole } from "./format";

/** Where each replay starts and ends. */
export const SPAN: Record<ReplayWindow, [start: number, end: number]> = {
  night: [Date.parse("2026-02-21T23:00:00Z"), Date.parse("2026-02-22T01:00:00Z")],
  "30d": [Date.parse("2026-01-23T00:00:00Z"), Date.parse("2026-02-22T00:00:00Z")],
};

export const SPEEDS = [1, 10, 100] as const;
export type Speed = (typeof SPEEDS)[number];
/** At ×1 a whole window takes two minutes, so at ×10 the night takes 12 seconds. */
const SECONDS_AT_X1 = 120;

/** Move the player on. It stops by itself at the attack, and at the end. */
export function advance(window: ReplayWindow, attackAt: number, from: number, secs: number, speed: Speed) {
  const [start, end] = SPAN[window];
  const to = from + ((end - start) / SECONDS_AT_X1) * speed * secs;
  if (from < attackAt && to >= attackAt && attackAt < end) return { cursor: attackAt, stop: true };
  return to >= end ? { cursor: end, stop: true } : { cursor: to, stop: false };
}

export const refusedBecause = (p: ReplayPoint) => {
  const times = Number(p.marketUsd) / Number(p.navUsd);
  return times >= 3
    ? `${whole(times - 1)}× above what the bond is worth`
    : `${Math.abs(p.gapPct)}% ${p.gapPct < 0 ? "below" : "above"} what the bond is worth`;
};

export type Caption = { text: string; refused?: string; link?: string };

function tradeCaption(p: ReplayPoint, window: ReplayWindow): Caption {
  const at = `${window === "night" ? clock(p.at) : dayClock(p.at)} UTC.`;
  const refused = p.decision === "REFUSED" ? `Refused: ${refusedBecause(p)}` : undefined;
  if (p.isAttack) {
    return { text: `${at} One ${tradeSize(p.quoteUsd)} trade pushes the price to ${price(p.marketUsd)}. Keel refuses it.`, refused };
  }
  return { text: `${at} A ${tradeSize(p.quoteUsd)} trade at ${price(p.marketUsd)}. Keel ${refused ? "refuses" : "accepts"} it.`, refused };
}

/** The last thing that happened at or before `cursor`. At the end of the night, the attack again. */
export function captionAt(view: ReplayView, cursor: number): Caption {
  const { window, points, events } = view;
  const attack = points.find((p) => p.isAttack);
  const before = <T extends { at: string }>(list: T[]) => list.findLast((x) => Date.parse(x.at) <= cursor);

  if (attack && Date.parse(attack.at) <= cursor) {
    const event = before(events);
    if (cursor >= SPAN[window][1] || !event || event.at <= attack.at) return tradeCaption(attack, window);
    return { text: `${clock(event.at)} UTC. ${event.label}. The pool still believes the fake price.`, link: event.url };
  }
  const last = before(points);
  return last
    ? tradeCaption(last, window)
    : { text: `${window === "night" ? clock(cursor) : dayClock(cursor)} UTC. No trades yet.` };
}
