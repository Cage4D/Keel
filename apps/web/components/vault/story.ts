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
  /** 0 is one vault, 1 is the two-pool pair. */
  twin: number;
  /** On phones: 1 for the size it has below the hero's text, 0 for the size it has above the other sections'. */
  below: number;
};

export type Spot = "centre" | "small" | "bolts" | "open" | "attack" | "thirty";
type Key = {
  az: number; el: number; at: Spot; dist: number; shift: number; dark: 0 | 1; ink: Rgb;
  pose?: Partial<State>;
  /** A label, and the part of the section it shows for (from 4% to 90% unless it says otherwise). */
  tags?: (TagId | [TagId, from: number, to: number])[];
};

const SHUT = { door: 0, retract: 0, bolts: 1, small: 0 };

export const KEYS: Record<string, Key> = {
  hero: { az: 22, el: 6, at: "centre", dist: 14.5, shift: 0.2, dark: 0, ink: BROWN, pose: { below: 1 } },
  incident: { az: -12, el: 5, at: "centre", dist: 13, shift: 0.22, dark: 1, ink: PALE_ORANGE },
  rewind: { az: -10, el: 4, at: "centre", dist: 13.5, shift: 0.2, dark: 0, ink: BROWN, pose: SHUT, tags: ["door", "wheel"] },
  check: { az: 26, el: 6, at: "small", dist: 7.6, shift: -0.2, dark: 0, ink: BROWN, tags: [["price", 0, 0.33], ["lock", 0.42, 0.95]] },
  thirty: { az: -20, el: 9, at: "thirty", dist: 9, shift: 0.2, dark: 0, ink: BROWN, tags: ["tick", "lockT"] },
  replay: { az: 18, el: 4, at: "small", dist: 9.5, shift: -0.2, dark: 1, ink: PALE_ORANGE, tags: ["priceR"] },
  attack: { az: -12, el: 3, at: "attack", dist: 12.5, shift: -0.2, dark: 1, ink: FLARE, tags: ["priceA", "lockA"] },
  nokeel: { az: 40, el: 8, at: "open", dist: 12, shift: 0.2, dark: 1, ink: PALE, tags: ["latch", "doorN"] },
  counter: { az: -15, el: 6, at: "centre", dist: 12, shift: 0.2, dark: 0, ink: BROWN, pose: { ...SHUT, wheel: 0 }, tags: ["doorC"] },
  // The pair is framed by its slot on the page, so only the angle comes from here.
  try: { az: -6, el: 4, at: "centre", dist: 27, shift: 0, dark: 0, ink: BROWN, pose: { twin: 1 }, tags: [["aNo", -0.2, 0.9], ["bLock", -0.2, 0.9]] },
  evidence: { az: 75, el: 8, at: "centre", dist: 13, shift: 0.62, dark: 1, ink: PALE, pose: { twin: 0 } },
  close: { az: -360, el: 5, at: "centre", dist: 13, shift: -0.22, dark: 0, ink: BROWN, pose: { ...SHUT, wheel: 0 } },
};

type PartName = "frame" | "drum" | "wheelBig" | "wheelSmall" | "armUpper" | "armLower";
type Tag = { vault: "main" | "second"; part: PartName; point: [number, number, number]; dx: number; dy: number };

const ON_DOOR: Tag["point"] = [0.62, -0.72, 0.33];
const main = (part: PartName, point: Tag["point"], dx: number, dy: number): Tag => ({ vault: "main", part, point, dx, dy });

/** Which point each label points at, and how far away it sits. Its words live in the page, in <Labels>. */
export const TAGS = {
  door: main("drum", ON_DOOR, 170, 120),
  wheel: main("wheelBig", [0, 0.42, 0], -190, -120),
  price: main("wheelSmall", [0, 0, 0], -190, -140),
  lock: main("armUpper", [2.2, 0, 0], 170, -110),
  tick: main("wheelSmall", [0, 0, 0], 190, -150),
  lockT: main("armUpper", [2.2, 0, 0], 150, 50),
  priceR: main("wheelSmall", [0, 0, 0], -200, -150),
  priceA: main("wheelSmall", [0, 0, 0], 190, -150),
  lockA: main("armLower", [2.2, 0, 0], 170, 110),
  latch: main("frame", [1.55, 1.5, 0.3], 150, -90),
  doorN: main("frame", [1.6, -0.45, 0], 150, 150),
  doorC: main("drum", ON_DOOR, 170, 120),
  aNo: { vault: "second", part: "frame", point: [1.55, 1.5, 0.3], dx: 70, dy: -20 },
  bLock: main("armUpper", [2.2, 0, 0], 70, -20),
} satisfies Record<string, Tag>;
export type TagId = keyof typeof TAGS;

/** Part moves inside a section. `a` is where it starts, `b` how far it scrolls while its text stays put. */
export const MOVES: Record<string, (tl: gsap.core.Timeline, s: State, a: number, b: number, bolts: { x: number; y: number; z: number }) => void> = {
  incident: (tl, s, a, b) => tl
    .to(s, { small: "+=900", duration: b * 0.45, ease: "power2.out" }, a)
    .to(s, { wheel: -25, duration: b * 0.12 }, a + b * 0.3)
    .to(s, { wheel: 0, duration: b * 0.2, ease: "back.out(3)" }, a + b * 0.42)
    .to(s, { shake: 1, duration: b * 0.05 }, a + b * 0.4)
    .to(s, { shake: 0, duration: b * 0.25 }, a + b * 0.45),
  rewind: (tl, s, a, b) => tl.to(s, { wheel: -90, duration: b * 0.7, ease: "power1.inOut" }, a),
  check: (tl, s, a, b, bolts) => tl
    .to(s, { small: 120, duration: b * 0.35, ease: "power1.inOut" }, a)
    .to(s, { az: -30, el: 10, tx: bolts.x, ty: bolts.y, tz: bolts.z, dist: 10.5, duration: b * 0.25, ease: "power2.inOut" }, a + b * 0.35),
  thirty: (tl, s, a, b) => {
    for (let i = 0; i < 10; i++) {
      const at = a + b * (i / 10);
      tl.to(s, { small: "+=36", retract: 0.75, duration: b * 0.035 }, at).to(s, { retract: 0, duration: b * 0.035 }, at + b * 0.05);
    }
  },
  replay: (tl, s, a, b) => tl
    .to(s, { small: "+=60", duration: b * 0.5 }, a)
    .to(s, { small: "+=540", duration: b * 0.4, ease: "power3.in" }, a + b * 0.5)
    .to(s, { dist: 8.5, duration: b * 0.9 }, a),
  attack: (tl, s, a, b) => tl
    .to(s, { small: "+=1080", duration: b * 0.3, ease: "power2.out" }, a)
    .to(s, { wheel: -720, duration: b * 0.45, ease: "power1.in" }, a + b * 0.25)
    .to(s, { shake: 1, duration: b * 0.08 }, a + b * 0.3)
    .to(s, { shake: 0, duration: b * 0.3 }, a + b * 0.6),
  nokeel: (tl, s, a, b) => tl
    .to(s, { retract: 1, duration: b * 0.2 }, a)
    .to(s, { bolts: 0, duration: b * 0.15 }, a + b * 0.15)
    .to(s, { wheel: "-=1080", duration: b * 0.3 }, a + b * 0.15)
    .to(s, { door: 105, duration: b * 0.45, ease: "power2.inOut" }, a + b * 0.35)
    .to(s, { dist: 10.5, duration: b * 0.5 }, a + b * 0.4),
};
