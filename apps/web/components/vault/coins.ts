import * as THREE from "three";
import type { Rgb } from "./story";

const RADIUS = 0.27;
const HALF = 0.03;
const COUNT = 26;
/** How much of the drain one coin's trip takes, and when the last coin sets off. */
const TRIP = 0.42;
const LAST = 0.78;

type Flat = [x: number, y: number][];
/** The same steady "random" numbers every time, so scrolling back retraces the same paths. */
const chance = (n: number) => Math.abs(Math.sin(n * 127.1 + 11.7) * 43758.5453) % 1;
const arc = (cx: number, cy: number, r: number, from: number, to: number, steps: number): Flat =>
  Array.from({ length: steps + 1 }, (_, i) => {
    const a = THREE.MathUtils.degToRad(from + ((to - from) * i) / steps);
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  });
/** The outline of a stroke of this width along a path. */
const stroke = (path: Flat, width: number): Flat => {
  const side = (sign: number): Flat => path.map(([x, y], i) => {
    const [ax, ay] = path[Math.max(0, i - 1)]!;
    const [bx, by] = path[Math.min(path.length - 1, i + 1)]!;
    const length = Math.hypot(bx - ax, by - ay);
    return [x - (sign * width * (by - ay)) / length / 2, y + (sign * width * (bx - ax)) / length / 2];
  });
  const outline = [...side(1), ...side(-1).reverse()];
  return [...outline, outline[0]!];
};

/** What left the pool on 22 February: USDC (a dollar sign) and XLM (Stellar's ring with two slashes). */
const MARKS: Flat[][] = [
  [
    stroke([...arc(0, 0.05, 0.055, 30, 270, 12), ...arc(0, -0.06, 0.055, 90, -150, 12)], 0.022),
    stroke([[0, 0.105], [0, 0.155]], 0.022),
    stroke([[0, -0.115], [0, -0.165]], 0.022),
  ],
  [
    stroke(arc(0, 0, 0.115, 45, 190, 14), 0.02),
    stroke(arc(0, 0, 0.115, 225, 370, 14), 0.02),
    stroke([[-0.17, -0.06], [0.17, 0.11]], 0.02),
    stroke([[-0.17, -0.11], [0.17, 0.06]], 0.02),
  ],
];

const coinLines = (mark: Flat[]) => {
  const at: number[] = [];
  const draw = (path: Flat, z: number) => {
    for (let i = 1; i < path.length; i++) at.push(...path[i - 1]!, z, ...path[i]!, z);
  };
  for (const z of [HALF, -HALF]) {
    draw(arc(0, 0, RADIUS, 0, 360, 40), z);
    draw(arc(0, 0, RADIUS * 0.82, 0, 360, 32), z);
    // Mirrored on the back, so it reads the right way round from both sides.
    for (const path of mark) draw(path.map(([x, y]) => [z > 0 ? x : -x, y]), z);
  }
  for (const [x, y] of arc(0, 0, RADIUS, 0, 360, 40)) at.push(x, y, HALF, x, y, -HALF);
  return new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(at, 3));
};

/** The lenders' money: coins inside the vault, which spill out through the open door. They live in the frame's space. */
export class Coins {
  readonly group = new THREE.Group();
  private readonly fill = new THREE.MeshBasicMaterial({ polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
  private readonly line = new THREE.LineBasicMaterial({ transparent: true, opacity: 0.85 });
  private readonly body = new THREE.CylinderGeometry(RADIUS, RADIUS, HALF * 2, 40).rotateX(Math.PI / 2);
  private readonly faces = MARKS.map(coinLines);
  private readonly coins: { on: THREE.Object3D; from: THREE.Vector3; sets: number; right: number; up: number; out: number; turn: number }[];

  constructor() {
    this.coins = Array.from({ length: COUNT }, (_, i) => {
      const on = new THREE.Mesh(this.body, this.fill);
      on.add(new THREE.LineSegments(this.faces[i % 2], this.line));
      this.group.add(on);
      // Spread evenly over the round opening, nearer coins leaving first.
      const angle = i * 2.4;
      const r = 1.08 * Math.sqrt((i + 0.5) / COUNT);
      return {
        on, from: new THREE.Vector3(0.35 + r * Math.cos(angle), r * Math.sin(angle), -0.45 - 0.45 * chance(i)),
        sets: LAST * ((i * 11) % COUNT) / (COUNT - 1),
        right: 0.3 + 1.5 * chance(i + 40), up: 0.5 + 0.9 * chance(i + 80), out: 2.6 + 1.4 * chance(i + 120),
        turn: (chance(i + 160) - 0.5) * 2,
      };
    });
  }

  /** `gone` goes from 0, all inside, to past 1, all out of sight. */
  apply(gone: number, visible: boolean, seconds: number, ink: Rgb, ground: Rgb) {
    this.group.visible = visible;
    if (!visible) return;
    this.line.color.setRGB(ink[0] / 255, ink[1] / 255, ink[2] / 255, THREE.SRGBColorSpace);
    this.fill.color.setRGB(ground[0] / 255, ground[1] / 255, ground[2] / 255, THREE.SRGBColorSpace);
    for (const [i, { on, from, sets, right, up, out, turn }] of this.coins.entries()) {
      const t = Math.max(0, (gone - sets) / TRIP);
      // Straight out until it's clear of the opening, then to the right and down.
      const free = Math.max(0, t - 0.25);
      on.position.set(
        from.x * (1 - 0.3 * Math.min(1, t * 4)) + right * free * 2,
        from.y * (1 - 0.3 * Math.min(1, t * 4)) + up * free * 2 - 7 * free * free + Math.sin(seconds + i) * 0.025,
        from.z + out * t * 1.2,
      );
      on.rotation.set(turn * (0.5 + t * 5), turn * 0.6 + t * 4 * Math.sign(turn) + Math.sin(seconds * 0.6 + i) * 0.12, turn * 0.4);
      on.visible = t < 2;
    }
  }

  dispose() {
    for (const g of [this.body, ...this.faces]) g.dispose();
    this.fill.dispose();
    this.line.dispose();
  }
}
