/** Finds each label's caption a clear place near the part it names, and draws the line that joins them. */

export type Box = { left: number; top: number; right: number; bottom: number };
type Dot = { x: number; y: number };
type Room = {
  /** Where captions may stand. */
  area: Box;
  /** The section's own text. */
  text?: Box | undefined;
  /** The captions already placed, and every dot. */
  taken: Box[]; dots: Dot[];
};

/** The least space between a dot and its caption that a line with an elbow needs. */
const GAP = 30;
/** From a caption's top edge to the middle of its title. */
const TITLE = 14;
const BLOCKED = 10_000;

const clamp = (n: number, low: number, high: number) => Math.max(low, Math.min(high, n));
const meet = (a: Box, b: Box, air: number) =>
  a.left < b.right + air && a.right > b.left - air && a.top < b.bottom + air && a.bottom > b.top - air;
const at = (left: number, top: number, w: number, h: number): Box => ({ left, top, right: left + w, bottom: top + h });

/** The line from the dot, as points relative to it. It always sets off towards the caption, so it never folds back. */
export function lineTo({ x, y }: Dot, box: Box): [number, number][] {
  const title = box.top + TITLE - y;
  if (box.left - x >= GAP) return [[0, 0], [box.left - 22 - x, title], [box.left - 6 - x, title]];
  if (x - box.right >= GAP) return [[0, 0], [box.right + 22 - x, title], [box.right + 6 - x, title]];
  return [[0, 0], [clamp(x, box.left + 12, box.right - 12) - x, (box.top > y ? box.top - 4 : box.bottom + 4) - y]];
}

const crosses = (dot: Dot, line: [number, number][], box: Box) => {
  for (let i = 1; i < line.length; i++) {
    const [ax, ay] = line[i - 1]!;
    const [bx, by] = line[i]!;
    for (let t = 0; t <= 1; t += 0.1) {
      const x = dot.x + ax + (bx - ax) * t;
      const y = dot.y + ay + (by - ay) * t;
      if (x > box.left && x < box.right && y > box.top && y < box.bottom) return true;
    }
  }
  return false;
};

/**
 * Tries the place the story asks for first, then the places around the dot, and takes the best clear one.
 * `last` is the choice it made a frame ago: it stays unless another is clearly better, so captions don't flicker.
 */
export function placeCaption(dot: Dot, w: number, h: number, dx: number, dy: number, last: number, { area, text, taken, dots }: Room) {
  const beside = (x: number, y: number) => ({ left: dot.x + (x > 0 ? x : x - w), top: dot.y + y - TITLE });
  const stacked = (down: boolean) => ({ left: dot.x - w / 2, top: down ? dot.y + 44 : dot.y - 44 - h });
  const wishes = [
    beside(dx, dy), stacked(dy > 0), beside(dx, -dy), stacked(dy <= 0), beside(-dx, dy), beside(-dx, -dy),
  ];
  let best = { choice: 0, box: at(0, 0, w, h), cost: Infinity };
  for (const [choice, wish] of wishes.entries()) {
    const top = clamp(wish.top, area.top, area.bottom - h);
    let from = area.left;
    let to = area.right - w;
    if (text && top < text.bottom + 8 && top + h > text.top - 8) {
      if (text.left + text.right > area.left + area.right) to = Math.min(to, text.left - w - 8);
      else from = Math.max(from, text.right + 8);
    }
    const box = at(from > to ? from : clamp(wish.left, from, to), top, w, h);
    const line = lineTo(dot, box);
    const clear = box.left - dot.x >= GAP || dot.x - box.right >= GAP || box.top - dot.y >= 20 || dot.y - box.bottom >= 20;
    let cost = choice * 60 + 0.5 * Math.hypot(box.left - wish.left, box.top - wish.top) - (choice === last ? 40 : 0);
    if (from > to || !clear) cost += BLOCKED;
    if (dots.some((d) => d !== dot && meet(box, { left: d.x, right: d.x, top: d.y, bottom: d.y }, 14))) cost += BLOCKED;
    for (const other of taken) if (meet(box, other, 6) || crosses(dot, line, other)) cost += BLOCKED;
    if (text && crosses(dot, line, text)) cost += BLOCKED;
    if (cost < best.cost) best = { choice, box, cost };
  }
  return best;
}
