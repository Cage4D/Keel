/** The approved scroll story: where the camera stands in each section, and how the parts move. */

export type Rgb = readonly [number, number, number];
const rgb = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as unknown as Rgb;

export const LIGHT = { ground: rgb("#dfd9d4"), text: rgb("#1f1c19"), muted: rgb("#5c544d"), market: rgb("#5c544d") };
export const DARK = { ground: rgb("#151514"), text: rgb("#ecebe6"), muted: rgb("#a29b92"), market: rgb("#e8a184") };
export const FLARE = rgb("#ff5a36");
const BROWN = rgb("#5c544d");
const PALE = rgb("#d9d2c8");
const PALE_ORANGE = rgb("#e8a184");

/** Everything the scroll drives. Colours are numbers so GSAP and Three.js never pass strings around. */
export type State = {
  az: number; el: number; tx: number; ty: number; tz: number; dist: number; shift: number;
  door: number; wheel: number; small: number; retract: number; bolts: number; shake: number;
  dark: number; r: number; g: number; b: number;
  /** How far the coins inside have spilled out: 0 is none, 1 is nearly all. */
  gone: number;
  /** 0 is one vault, 1 is the two-pool pair. */
  twin: number;
  /** On phones: 1 for the size it has below the hero's text, 0 for the size it has above the other sections'. */
  below: number;
  /** On wide screens: 1 where the vault has to stay clear of the text beside it, 0 where it needn't. */
  clear: number;
  /** How wide the text beside the vault is, in pixels. */
  column: number;
};

export type Spot = "centre" | "small" | "bolt" | "bolts" | "inside";
export type Point = { x: number; y: number; z: number };
type Key = {
  az: number; el: number; at: Spot; dist: number; shift: number; dark: 0 | 1; ink: Rgb;
  pose?: Partial<State>;
  /** How many screens of scroll the camera takes to get here. */
  turn?: number;
  /** A label, and the part of the section it shows for (from 4% to 90% unless it says otherwise). */
  tags?: (TagId | [TagId, from: number, to: number])[];
};

const SHUT = { door: 0, retract: 0, bolts: 1, small: 0 };

/**
 * What changes from section to section is how the vault is looked at. It changes side only where the story turns:
 * to the left for "Rewind", back to the right for the night of the attack, and to the left again for the close.
 * Its face is turned 30 degrees to the left, so -30 is straight on and anything past that is its hinge side.
 */
export const KEYS: Record<string, Key> = {
  hero: { az: 22, el: 6, at: "centre", dist: 14.5, shift: 0.2, dark: 0, ink: BROWN, pose: { below: 1, clear: 0 } },
  // From below, closing in.
  incident: { az: 10, el: -4, at: "centre", dist: 13, shift: 0.2, dark: 1, ink: PALE_ORANGE },
  // Straight on, all of it.
  rewind: { az: -30, el: 2, at: "centre", dist: 13.5, shift: -0.2, dark: 0, ink: BROWN, pose: SHUT, tags: ["door", "wheel"] },
  // Tight on the price, then across the door to the lock.
  check: { az: -16, el: 6, at: "small", dist: 6, shift: -0.22, dark: 0, ink: BROWN, tags: [["price", 0, 0.24], ["lock", 0.55, 0.95]] },
  // From above, onto the bolts.
  thirty: { az: -20, el: 35, at: "bolts", dist: 8.9, shift: -0.2, dark: 0, ink: BROWN, tags: ["tick", "lockT"] },
  // So close that the wheel fills the frame, behind the chart too.
  replay: { az: -22, el: 3, at: "small", dist: 5.4, shift: 0.22, dark: 1, ink: PALE_ORANGE, pose: { clear: 0 }, tags: ["priceR"] },
  // A sudden step back and down, in the middle of the space beside the text.
  attack: { az: -14, el: -8, at: "centre", dist: 11.4, shift: 0.19, dark: 1, ink: FLARE, turn: 0.4, tags: ["priceA", "lockA"] },
  // Round to the hinges, then in through the open door.
  nokeel: { az: -62, el: 5, at: "centre", dist: 12.5, shift: 0.2, dark: 1, ink: PALE, tags: [["latch", 0.3, 0.6], ["doorN", 0.84, 1]] },
  // Outside again, straight on.
  counter: { az: -30, el: 4, at: "centre", dist: 12, shift: 0.2, dark: 0, ink: BROWN, pose: { ...SHUT, wheel: 0, gone: 1.7 }, tags: ["doorC"] },
  // The pair is framed by its slot on the page, so only the angle comes from here.
  try: { az: -6, el: 4, at: "centre", dist: 27, shift: 0, dark: 0, ink: BROWN, pose: { twin: 1, clear: 0 }, tags: [["aNo", -0.2, 0.9], ["bLock", -0.2, 0.9]] },
  // The same shot for both dark bands, so the vault holds still from one to the next.
  evidence: { az: 75, el: 8, at: "centre", dist: 13, shift: 0.62, dark: 1, ink: PALE, pose: { twin: 0, clear: 0 } },
  mainnet: { az: 75, el: 8, at: "centre", dist: 13, shift: 0.62, dark: 1, ink: PALE, pose: { twin: 0, clear: 0 } },
  close: { az: -360, el: 5, at: "centre", dist: 13, shift: -0.22, dark: 0, ink: BROWN, pose: { ...SHUT, wheel: 0, column: 520 } },
};

type PartName = "frame" | "drum" | "wheelBig" | "wheelSmall" | "armUpper" | "armLower";
type Tag = { vault: "main" | "second"; part: PartName; point: [number, number, number]; dx: number; dy: number };

const ON_DOOR: Tag["point"] = [0.62, -0.72, 0.33];
const main = (part: PartName, point: Tag["point"], dx: number, dy: number): Tag => ({ vault: "main", part, point, dx, dy });

/** Which point each label points at, and how far away it sits. Its words live in the page, in <Labels>. */
export const TAGS = {
  door: main("drum", ON_DOOR, 170, 120),
  wheel: main("wheelBig", [0, 0.42, 0], -190, -120),
  price: main("wheelSmall", [0, 0, 0], 70, -215),
  lock: main("armUpper", [2.2, 0, 0], 80, 130),
  tick: main("wheelSmall", [0, 0, 0], 50, 150),
  lockT: main("armUpper", [2.2, 0, 0], 150, 50),
  priceR: main("wheelSmall", [0, 0, 0], 90, -235),
  priceA: main("wheelSmall", [0, 0, 0], 190, -150),
  lockA: main("armLower", [2.2, 0, 0], 170, 110),
  latch: main("frame", [1.55, 1.5, 0.3], 150, -90),
  doorN: main("frame", [0.35, 0, -0.3], 60, 90),
  doorC: main("drum", ON_DOOR, 170, 120),
  aNo: { vault: "second", part: "frame", point: [1.55, 1.5, 0.3], dx: 70, dy: -20 },
  bLock: main("armUpper", [2.2, 0, 0], 70, -20),
} satisfies Record<string, Tag>;
export type TagId = keyof typeof TAGS;

const aim = ({ x, y, z }: Point) => ({ tx: x, ty: y, tz: z });

/** What moves inside a section: the parts, and sometimes the camera. `a` is where it starts, `b` how far it scrolls while its text stays put. */
export const MOVES: Record<string, (tl: gsap.core.Timeline, s: State, a: number, b: number, spots: Record<Spot, Point>) => void> = {
  incident: (tl, s, a, b) => tl
    .to(s, { dist: 10, duration: b, ease: "sine.inOut" }, a)
    .to(s, { small: "+=900", duration: b * 0.45, ease: "power2.out" }, a)
    .to(s, { wheel: -25, duration: b * 0.12 }, a + b * 0.3)
    .to(s, { wheel: 0, duration: b * 0.2, ease: "back.out(3)" }, a + b * 0.42)
    .to(s, { shake: 1, duration: b * 0.05 }, a + b * 0.4)
    .to(s, { shake: 0, duration: b * 0.25 }, a + b * 0.45),
  rewind: (tl, s, a, b) => tl.to(s, { wheel: -90, duration: b * 0.7, ease: "power1.inOut" }, a),
  check: (tl, s, a, b, spots) => tl
    .to(s, { small: 120, duration: b * 0.35, ease: "power1.inOut" }, a)
    .to(s, { ...aim(spots.bolt), az: -28, dist: 5.8, shift: -0.15, duration: b * 0.42, ease: "sine.inOut" }, a + b * 0.18),
  thirty: (tl, s, a, b) => {
    for (let i = 0; i < 10; i++) {
      const at = a + b * (i / 10);
      tl.to(s, { small: "+=36", retract: 0.75, duration: b * 0.035 }, at).to(s, { retract: 0, duration: b * 0.035 }, at + b * 0.05);
    }
  },
  replay: (tl, s, a, b) => tl
    .to(s, { small: "+=60", duration: b * 0.5 }, a)
    .to(s, { small: "+=540", duration: b * 0.4, ease: "power3.in" }, a + b * 0.5)
    .to(s, { dist: 4.8, duration: b * 0.9 }, a),
  attack: (tl, s, a, b) => tl
    .to(s, { small: "+=1080", duration: b * 0.3, ease: "power2.out" }, a)
    .to(s, { wheel: -720, duration: b * 0.45, ease: "power1.in" }, a + b * 0.25)
    .to(s, { shake: 1, duration: b * 0.08 }, a + b * 0.3)
    .to(s, { shake: 0, duration: b * 0.3 }, a + b * 0.6),
  nokeel: (tl, s, a, b, spots) => tl
    .to(s, { retract: 1, duration: b * 0.2 }, a)
    .to(s, { bolts: 0, duration: b * 0.15 }, a + b * 0.15)
    .to(s, { wheel: "-=1080", duration: b * 0.3 }, a + b * 0.15)
    .to(s, { door: 140, duration: b * 0.5, ease: "power2.inOut" }, a + b * 0.3)
    .to(s, { gone: 1, duration: b * 0.42 }, a + b * 0.58)
    // The camera comes round as the door swings past it, then goes in.
    .to(s, { az: -20, el: 2, duration: b * 0.5, ease: "sine.inOut" }, a + b * 0.32)
    .to(s, { ...aim(spots.inside), dist: 6.2, shift: 0.25, duration: b * 0.48, ease: "power2.inOut" }, a + b * 0.42),
};
