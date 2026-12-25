import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Lenis from "lenis";
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { onVaultSignals, vaultSignals, type VaultSignals } from "@/lib/vault-signals";
import { lineTo, placeCaption, type Box } from "./captions";
import { Coins } from "./coins";
import { Vault } from "./model";
import { DARK, KEYS, LIGHT, MOVES, TAGS, type Rgb, type Spot, type State, type TagId } from "./story";

/** Phones and upright tablets. The same rule as the phone layout in globals.css. */
const PHONE = "(max-width: 800px) or ((max-width: 1100px) and (orientation: portrait))";
/** Small phones only: text never stops while it scrolls. The same rule as in globals.css. */
const FLOW = "(max-width: 640px)";
/** On upright tablets the vault stands whole between the menu and the text, which stays this far down. The same as in globals.css. */
const BAND = { nav: 72, end: 0.4 };
/** The closed vault's height in the model's units, with a little air. */
const TALL = 4.7;
/** How much larger than its box the hero's still picture is drawn, on phones. The same as in globals.css. */
const HERO_FILL = 1.3;
/** How much of the scene, in the model's units, the two-pool slot has to hold. */
const PAIR = { tall: 5.3, openDoor: 4.9 };
/** tan of half the camera's 24 degree angle, doubled: the scene's height at distance 1. */
const VIEW = 2 * Math.tan(THREE.MathUtils.degToRad(12));

const rad = THREE.MathUtils.degToRad;
const { lerp, clamp } = THREE.MathUtils;
const mix = (a: Rgb, b: Rgb, t: number) => a.map((c, i) => c + (b[i]! - c) * t) as unknown as Rgb;
const css = (c: Rgb) => `rgb(${c.map(Math.round).join(" ")})`;
/** What .box's text takes from the page's gutter on, as in globals.css. */
const COLUMN = 470 - 24;
/** How much of the page's width a text column takes, on either side. */
const textEnd = (width: number, column: number) => clamp(width * 0.06, 20, 88) + column;
const rest = () => ({ door: 0, wheel: 0, small: 0, retract: 0, flash: 0, shake: 0 });

/**
 * Draws the vault behind the page and moves it with the scroll.
 * Resolves once the first frame is on screen, or with nothing if `signal` was aborted while it loaded.
 * `giveUp` is called if this device can't keep up.
 */
export async function startVault(
  stage: HTMLElement, layer: HTMLElement, giveUp: () => void, signal: AbortSignal,
): Promise<(() => void) | undefined> {
  gsap.registerPlugin(ScrollTrigger);
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const [gltf] = await Promise.all([new GLTFLoader().loadAsync("/models/keel-vault.glb"), document.fonts.ready]);
  if (signal.aborted) return;
  const renderer = new THREE.WebGLRenderer({ antialias: true });

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(24, 1, 0.05, 200);
  const edges = new Map<THREE.BufferGeometry, THREE.EdgesGeometry>();
  /** The vault that stays for the whole page, and is Pool B in the demo. */
  const vault = new Vault(gltf.scene, edges);
  /** Pool A, only in the demo. */
  const second = new Vault(gltf.scene, edges);
  scene.add(vault.rig, second.rig);
  const coins = new Coins();
  vault.parts.frame.add(coins.group);
  scene.updateMatrixWorld(true);

  const small = vault.parts.wheelSmall.getWorldPosition(new THREE.Vector3());
  const spots: Record<Spot, THREE.Vector3> = {
    centre: new THREE.Vector3(),
    small,
    // The end of the upper bolt, where it goes into the frame.
    bolt: new THREE.Vector3(0.8, 1.15, 1.1),
    bolts: new THREE.Vector3(0.1, 0, 0.4),
    inside: new THREE.Vector3(0.45, 0, -0.1),
  };
  const keyState = (name: string): Partial<State> => {
    const k = KEYS[name]!;
    const { x: tx, y: ty, z: tz } = spots[k.at];
    const [r, g, b] = k.ink;
    return { az: k.az, el: k.el, tx, ty, tz, dist: k.dist, shift: k.shift, dark: k.dark, r, g, b, below: 0, clear: 1, column: COLUMN, ...k.pose };
  };

  const state = {} as State;
  const labelled = {} as Record<TagId, number>;
  const ids = Object.keys(TAGS) as TagId[];
  const sections = [...document.querySelectorAll<HTMLElement>("section[data-key]")].filter((s) => KEYS[s.dataset.key!]);
  const tagsOf = (section: HTMLElement) =>
    (KEYS[section.dataset.key!]!.tags ?? []).map((t) => (Array.isArray(t) ? t : ([t, 0.04, 0.9] as const)));
  const slot = document.querySelector<HTMLElement>("[data-vault-slot]");

  // Size
  let W = 1;
  let H = 1;
  let phone = false;
  let flow = false;
  let ratio = Math.min(devicePixelRatio, 2);
  /** Where the hero's still picture stands on phones. The vault takes its place exactly. */
  let hero = { middle: 0, height: 1 };
  const resize = () => {
    W = stage.clientWidth;
    H = stage.clientHeight;
    phone = matchMedia(PHONE).matches;
    flow = matchMedia(FLOW).matches;
    renderer.setPixelRatio(ratio);
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
  };

  // Scroll story: one timeline, one pixel of scroll per second
  let timeline = gsap.timeline({ paused: true });
  let trigger: ScrollTrigger | undefined;
  let ends: { section: HTMLElement; at: number; top: number; bottom: number }[] = [];
  /** Where each section's text fades in and out, in pixels of scroll. */
  let fades: { text: HTMLElement; from: number; full: number; leave: number; gone: number }[] = [];
  let active = -1;
  const build = () => {
    trigger?.kill();
    timeline.kill();
    // Text taller than the screen scrolls until its end shows, then stays put.
    for (const box of document.querySelectorAll<HTMLElement>(".box")) {
      box.style.setProperty("--stick", `${Math.min(H * (phone ? BAND.end : 0.24), H - box.offsetHeight - (phone ? 0 : 24))}px`);
    }
    const still = document.querySelector(".hero .poster")?.getBoundingClientRect();
    if (phone && still?.height) hero = { middle: still.top + scrollY + still.height / 2, height: still.height };
    Object.assign(state, { door: 0, wheel: 0, small: 0, retract: 0, bolts: 1, shake: 0, gone: 0, twin: 0 }, keyState("hero"));
    for (const id of ids) labelled[id] = 0;
    active = -1;
    const tl = (timeline = gsap.timeline({ paused: true, defaults: { ease: "none" } }));
    ends = sections.map((section, i) => {
      const name = section.dataset.key!;
      const box = section.getBoundingClientRect();
      const top = box.top + scrollY;
      // Where the text stays put, the parts move for as long as it does. Where it never stops, they move in the
      // gap above it: from when the last section's text uncovers the vault until this one's covers it.
      const gap = flow && section.querySelector(".box") ? parseFloat(getComputedStyle(section).paddingTop) : 0;
      // The hero's text is above the vault, so what follows the hero waits for that text to leave.
      const lead = H * (i === 1 ? 0.2 : 0.45);
      const start = gap ? top - lead : top;
      const dwell = gap ? gap - H * 0.5 + lead : Math.max(1, box.height - H);
      const { dark, r, g, b, ...camera } = keyState(name);
      const ink = { dark, r, g, b };
      if (flow && !gap && i > 0) {
        // One vault becomes two, or two become one, while neither is on screen. The last one turns behind the text above.
        if (name === "close") tl.to(state, { ...camera, duration: H * 0.9, ease: "power2.inOut" }, Math.max(0, top - H * 0.95));
        else tl.set(state, camera, Math.max(0, top - H * (name === "try" ? 0.67 : 0.6)));
        // The colours change late and fast, so the text above stays readable.
        tl.to(state, { ...ink, duration: H * 0.3, ease: "power2.inOut" }, Math.max(0, top - H * 0.6));
      } else if (i > 0) {
        const turn = H * (gap ? 0.3 : (KEYS[name]!.turn ?? 0.9));
        tl.to(state, { ...camera, ...ink, duration: turn, ease: "power2.inOut" }, Math.max(0, start - turn - (gap ? 0 : H * 0.05)));
      }
      MOVES[name]?.(tl, state, start, dwell, spots);
      for (const [id, from, to] of tagsOf(section)) {
        tl.to(labelled, { [id]: 1, duration: Math.min(H * 0.18, dwell * 0.12) }, start + dwell * from);
        tl.to(labelled, { [id]: 0, duration: Math.min(H * 0.12, dwell * 0.08) }, start + dwell * to);
      }
      return { section, at: start + dwell, top, bottom: top + box.height };
    });
    for (const { text } of fades) text.style.opacity = text.style.pointerEvents = "";
    // Text fades out where it stands, and the next fades in, so one never pushes the other off the screen.
    fades = reduced || flow ? [] : ends.flatMap(({ section, top, bottom }, i) => {
      if (i === 0) {
        const text = section.querySelector<HTMLElement>(":scope > div:not(.poster)");
        return text ? [{ text, from: -2, full: -1, leave: H * 0.12, gone: H * 0.45 }] : [];
      }
      const text = section.querySelector<HTMLElement>(":scope > .box");
      if (!text) return [];
      // From here on it would move up with its section.
      const release = bottom - text.offsetHeight - parseFloat(text.style.getPropertyValue("--stick"));
      return [{ text, from: top - H * 0.5, full: top - H * 0.24, leave: release - H * 0.15, gone: Math.min(release + H * 0.1, bottom - H * 0.5) }];
    });
    const length = document.documentElement.scrollHeight - innerHeight;
    tl.set({}, {}, Math.max(length, tl.duration()));
    if (reduced) return;
    trigger = ScrollTrigger.create({
      start: 0, end: () => tl.duration(), animation: tl, scrub: flow ? 0.4 : 1, invalidateOnRefresh: false,
    });
    trigger.refresh();
    trigger.getTween()?.progress(1);
    tl.time(Math.min(scrollY, tl.duration()));
  };

  // Without motion the camera cuts to each section, with its parts already where they end up.
  const cut = () => {
    const middle = H / 2;
    let now = 0;
    ends.forEach(({ section }, i) => { if (section.getBoundingClientRect().top <= middle) now = i; });
    if (now === active) return;
    active = now;
    timeline.time(ends[now]!.at);
    for (const id of ids) labelled[id] = 0;
    for (const [id] of tagsOf(ends[now]!.section)) labelled[id] = 1;
  };

  // What isn't the scroll: the lock closing on load, the replay player, and the real pools
  const intro = { retract: 0, wheel: 0 };
  const replay = { small: 0, flash: 0 };
  const poolA = rest();
  const poolB = rest();
  const time = (seconds: number) => (reduced ? 0 : seconds);

  if (!reduced && scrollY < innerHeight) {
    gsap.timeline()
      .to(intro, { retract: 1, wheel: 160, duration: 0.5, ease: "power2.inOut" })
      .to(intro, { retract: 0, wheel: 0, duration: 2.2, ease: "power3.out" });
  }

  const flash = (on: { flash: number }[], hold: number) => {
    if (reduced) return;
    gsap.to(on, { flash: 1, duration: 0.2 });
    gsap.to(on, { flash: 0, duration: 0.8, delay: hold });
  };
  const jolt = () => {
    if (reduced) return;
    gsap.timeline()
      .to(poolB, { wheel: -30, duration: 0.25 })
      .to(poolB, { shake: 1, duration: 0.08 }, 0.2)
      .to(poolB, { shake: 0, duration: 0.3 })
      .to(poolB, { wheel: 0, duration: 0.6, ease: "back.out(3)" }, 0.25);
  };
  const followReplay = (now: VaultSignals["replay"], before: VaultSignals["replay"]) => {
    const turn = now ? now.progress * 600 + (now.attacked ? 1080 : 0) : 0;
    const spike = Boolean(now?.attacked && before && !before.attacked);
    gsap.to(replay, { small: turn, duration: time(spike ? 1.2 : 0.25), ease: "power2.out", overwrite: "auto" });
    if (spike) flash([replay], 1.1);
  };
  const followPools = (now: VaultSignals["pools"], before: VaultSignals["pools"]) => {
    if (!now) return;
    // The first answer only says how things are, so there's nothing to act out.
    const seconds = (s: number) => (before ? time(s) : 0);
    if (now.pushed !== (before?.pushed ?? false)) {
      const turn = now.pushed ? 1080 : 0;
      gsap.to([poolA, poolB], { small: turn, duration: seconds(now.pushed ? 1.2 : 1), ease: "power2.out", overwrite: "auto" });
      gsap.to(poolA, { wheel: now.pushed ? -270 : 0, duration: seconds(1), delay: now.pushed ? seconds(0.9) : 0, ease: "power2.inOut" });
      if (now.pushed && before) {
        flash([poolA, poolB], 1.1);
        gsap.delayedCall(0.9, jolt);
      }
    }
    for (const [pool, paid, was] of [[poolA, now.paidA, before?.paidA], [poolB, now.paidB, before?.paidB]] as const) {
      if (paid === (was ?? false)) continue;
      gsap.to(pool, { door: paid ? 105 : 0, retract: paid ? 1 : 0, duration: seconds(paid ? 1.6 : 1), ease: "power2.inOut" });
    }
    if (before && now.refused && now.refused !== before.refused) jolt();
  };
  followReplay(vaultSignals().replay, null);
  followPools(vaultSignals().pools, null);
  const stopListening = onVaultSignals((now, before) => {
    if (now.replay !== before.replay) followReplay(now.replay, before.replay);
    if (now.pools !== before.pools) followPools(now.pools, before.pools);
  });

  // Labels. Their words are the page's own, so the picture never says anything the text doesn't.
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  layer.append(svg);
  const draw = <K extends "g" | "polyline" | "circle" | "text">(name: K, attributes: Record<string, string | number>, into: Element) => {
    const el = document.createElementNS("http://www.w3.org/2000/svg", name);
    for (const [k, v] of Object.entries(attributes)) el.setAttribute(k, String(v));
    into.append(el);
    return el;
  };
  const labels = sections.flatMap((section) => {
    const words = section.querySelectorAll(".keys li > div, .pool .s > b");
    const pair = section.dataset.key === "try";
    return tagsOf(section).map(([id], i) => {
      const tag = TAGS[id];
      const chip = document.createElement("div");
      chip.className = pair ? "chip short" : "chip";
      chip.innerHTML = pair ? `<b>${words[i]?.textContent?.replace(/\.$/, "") ?? ""}</b>` : (words[i]?.innerHTML ?? "");
      layer.append(chip);
      const pin = draw("g", {}, svg);
      const line = draw("polyline", { fill: "none", stroke: "currentColor" }, pin);
      draw("circle", { r: 3.5, fill: "currentColor" }, pin);
      draw("circle", { r: 9, fill: "none", stroke: "currentColor" }, pin);
      const badge = draw("g", {}, svg);
      draw("circle", { r: 11, fill: "currentColor" }, badge);
      draw("text", { "text-anchor": "middle", "dominant-baseline": "central" }, badge).textContent = String(i + 1);
      const on = tag.vault === "second" ? second : vault;
      return {
        id, tag, on, part: on.parts[tag.part], text: section.querySelector(".box"), pair, chip, pin, line, badge,
        dot: { x: 0, y: 0 }, amount: 0, choice: -1, off: { x: 0, y: 0 },
      };
    });
  });
  const at = new THREE.Vector3();
  const placeLabels = () => {
    // Phones, and pages without motion, number the parts and list what they stand for in the text.
    const numbered = phone || reduced;
    const open = labels.filter((label) => {
      const { id, tag, on, part, text, pair, chip, pin, badge } = label;
      const amount = labelled[id] * (pair ? state.twin : 1);
      at.set(...tag.point);
      // A bolt slides through its label's dot. If the dot rode along, the caption would shake with every tick.
      if (part === on.parts.armUpper || part === on.parts.armLower) at.x += on.slid;
      part.localToWorld(at);
      // The vault shakes, its labels hold still.
      if (on === vault) at.sub(jolted);
      at.project(camera);
      const x = ((at.x + 1) / 2) * W;
      const y = ((1 - at.y) / 2) * H;
      const shown = amount > 0.01 && at.z < 1 && x > 8 && x < W - 8 && y > 80 && y < H - 8;
      const asBadge = shown && numbered && !pair;
      // In small windows the text can cover the part: then there is nothing to point at.
      const over = shown && !asBadge && !phone ? text?.getBoundingClientRect() : undefined;
      const covered = !!over && x > over.left && x < over.right && y > over.top && y < over.bottom;
      const asChip = shown && !asBadge && !phone && !covered;
      badge.style.display = asBadge ? "" : "none";
      pin.style.display = asChip ? "" : "none";
      chip.style.opacity = asChip ? String(Math.max(0, (amount - 0.4) / 0.6)) : "0";
      if (asBadge) {
        badge.setAttribute("transform", `translate(${x} ${y})`);
        badge.style.opacity = String(Math.min(1, amount * 1.5));
      }
      if (!asChip) label.choice = -1;
      label.dot = { x, y };
      label.amount = amount;
      return asChip;
    });
    if (!open.length) return;
    const area = { left: 16, top: 84, right: W - 16, bottom: H - 16 };
    const dots = open.map((label) => label.dot);
    const taken: Box[] = [];
    // The captions keep their distance from the parts as the vault grows and shrinks with the window.
    const scale = clamp(Math.min(W / 1440, H / 900), 0.7, 1.4);
    for (const label of open) {
      const { tag, text, pair, chip, pin, line, dot, amount } = label;
      const w = chip.offsetWidth;
      const h = chip.offsetHeight;
      const dx = Math.sign(tag.dx) * Math.max(48, Math.abs(tag.dx) * scale);
      const { choice, box } = placeCaption(dot, w, h, dx, tag.dy * scale, amount < 0.4 ? -1 : label.choice, {
        area, text: text?.getBoundingClientRect(), taken: pair ? [] : taken, dots,
      });
      taken.push(box);
      // If it has to change place while it shows, it glides there.
      const glide = label.choice < 0 || amount < 0.4 ? 1 : 0.2;
      label.choice = choice;
      const off = (label.off = {
        x: lerp(label.off.x, box.left - dot.x, glide), y: lerp(label.off.y, box.top - dot.y, glide),
      });
      const left = dot.x + off.x;
      const top = dot.y + off.y;
      const points = lineTo(dot, { left, top, right: left + w, bottom: top + h });
      pin.setAttribute("transform", `translate(${dot.x} ${dot.y})`);
      pin.style.opacity = String(Math.min(1, amount * 2));
      line.setAttribute("points", points.map((p) => p.join()).join(" "));
      const length = points.reduce((sum, [px, py], i) => {
        const [qx, qy] = points[i - 1] ?? [px, py];
        return sum + Math.hypot(px - qx, py - qy);
      }, 0);
      line.style.strokeDasharray = String(length);
      line.style.strokeDashoffset = String(length * (1 - Math.min(1, amount * 1.4)));
      chip.classList.toggle("left", dot.x > left + w / 2);
      chip.style.transform = `translate(${left}px, ${top}px)`;
    }
  };

  // Frame
  const root = document.documentElement;
  const shell = [document.querySelector<HTMLElement>(".nav"), layer].filter((el) => el !== null);
  const painted = new Map<HTMLElement, string>();
  /**
   * Fades the page's colours. They're set only on what's on screen: set on the whole page,
   * the browser works out every element's style again on every frame of a fade.
   */
  const paint = (look: string) => {
    if (painted.get(root) !== look) {
      painted.set(root, look);
      // Shows beside the scrollbar, and past the ends of the page.
      root.style.backgroundColor = look;
    }
    const near = ends.filter((s) => s.top < scrollY + H * 1.25 && s.bottom > scrollY - H * 0.25);
    let colours: [string, string][] | undefined;
    for (const el of [...shell, ...near.map((s) => s.section)]) {
      if (painted.get(el) === look) continue;
      painted.set(el, look);
      colours ??= [["--ground", look], ...(["text", "muted", "market"] as const)
        .map((name): [string, string] => [`--${name}`, css(mix(LIGHT[name], DARK[name], state.dark))])];
      for (const [name, value] of colours) el.style.setProperty(name, value);
    }
  };
  const fade = () => {
    for (const { text, from, full, leave, gone } of fades) {
      const amount = Math.min(clamp((scrollY - from) / (full - from), 0, 1), clamp((gone - scrollY) / (gone - leave), 0, 1));
      const look = amount.toFixed(2);
      if (text.style.opacity === look) continue;
      text.style.opacity = look;
      text.style.pointerEvents = amount < 0.3 ? "none" : "";
    }
  };
  let began = -1;
  let scrolled = { y: scrollY, at: 0 };
  /** How far the shake has the vault off its place right now. */
  const jolted = new THREE.Vector3();
  const clear = new THREE.Color();
  const render = (now: number) => {
    if (began < 0) began = now;
    if (reduced) cut();
    const { twin } = state;
    const sway = reduced ? 0 : Math.sin((now - began) * 0.5) * 1.2;
    const az = rad(state.az + sway);
    const el = rad(state.el);

    // The vault steps back to fit a narrow screen.
    let back = clamp(1.45 / (W / H), 1, 2.2);
    // There the text needs the full width, so only a vault meant to leave the screen moves sideways.
    let x = -(phone ? Math.max(0, state.shift - 0.22) * 2.8 : state.shift) * W;
    let y = 0;
    if (!phone) {
      // The shots are framed beside the text on a 1440 by 900 screen. With less room there, step back and over.
      const text = textEnd(W, state.column);
      const planned = textEnd(1440, state.column);
      const step = Math.max(back, ((1440 - planned) / 900) * (H / (W - text)));
      const aside = Math.abs(state.shift);
      const room = (((0.5 + aside) * 1440 - planned) * H) / 900 / step;
      const over = Math.max(0, text + room - (0.5 + aside) * W) * Math.min(1, aside / 0.15);
      back = lerp(back, step, state.clear);
      x -= Math.sign(state.shift) * over * state.clear;
    }
    let dist = state.dist * back;
    if (phone) {
      const band = H * BAND.end - BAND.nav;
      const unit = Math.min(band, W * 0.8) / TALL;
      // Close-ups only lean in a little here, so the whole vault stays in view.
      dist = lerp((H / (VIEW * unit)) * clamp(state.dist / 13, 0.92, 1.08), (H * KEYS.hero!.dist) / (hero.height * HERO_FILL), state.below);
      // It scrolls up with the hero, then stays: mid-screen where the text passes over it, else under the menu.
      y = H / 2 - Math.max(flow ? H / 2 : BAND.nav + band / 2, hero.middle - scrollY);
    }
    let apart = 2.7;
    if (twin > 0 && slot) {
      // The pair stands in its slot on the page, each vault above its own pool, whatever the screen size.
      const box = slot.getBoundingClientRect();
      // Pool A's door swings out to the left, so that side needs room. A phone gets some by standing both further right.
      const nudge = phone ? 0.75 : 0;
      const unit = Math.min(box.height / PAIR.tall, (box.left + box.width / 4) / (PAIR.openDoor - nudge));
      apart = box.width / 4 / unit;
      dist = lerp(dist, H / (VIEW * unit), twin);
      x = lerp(x, W / 2 - (box.left + box.width / 2 + nudge * unit), twin);
      y = lerp(y, H / 2 - (box.top + box.height / 2), twin);
    }
    // Phones keep the whole vault in view, so there the camera only glances at the part a wide screen looks straight at.
    at.set(state.tx, state.ty, state.tz).multiplyScalar(phone ? 0.12 : 1);
    camera.position.set(
      at.x + dist * Math.sin(az) * Math.cos(el),
      at.y + dist * Math.sin(el),
      at.z + dist * Math.cos(az) * Math.cos(el),
    );
    camera.lookAt(at);
    camera.setViewOffset(W, H, x, y, W, H);

    // The scroll sets how hard the vault shakes, so it settles when the scrolling stops instead of rattling on.
    if (scrollY !== scrolled.y) scrolled = { y: scrollY, at: now };
    const settling = clamp(1 - (now - scrolled.at) / 0.6, 0, 1);
    const shake = reduced ? 0 : (state.shake * settling + poolB.shake * twin) * 0.05;
    jolted.set((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake, 0);
    vault.rig.position.set(apart * twin, 0, 0).add(jolted);
    second.rig.position.x = -apart;
    const ground = mix(LIGHT.ground, DARK.ground, state.dark);
    const ink: Rgb = [state.r, state.g, state.b];
    // What the pools are doing shows only in the demo, never in the rest of the story.
    vault.apply({
      door: state.door + poolB.door * twin,
      wheel: state.wheel + intro.wheel + poolB.wheel * twin,
      small: state.small + replay.small + poolB.small * twin,
      retract: state.retract + intro.retract + poolB.retract * twin,
      bolts: state.bolts, visible: 1, flash: Math.max(replay.flash, poolB.flash * twin), ink, ground,
    });
    coins.apply(state.gone, state.door > 1, reduced ? 0 : now - began, ink, ground);
    // Pool A has no lock.
    second.apply({ ...poolA, bolts: 0, visible: twin, ink, ground });

    const look = css(ground);
    paint(look);
    fade();
    renderer.setClearColor(clear.setRGB(ground[0] / 255, ground[1] / 255, ground[2] / 255, THREE.SRGBColorSpace));
    renderer.render(scene, camera);
    placeLabels();
  };

  // If frames come too slowly, draw fewer pixels; if that isn't enough, go back to the still page.
  let frames = 0;
  let spent = 0;
  const watch = (delta: number) => {
    if (delta > 400) return;
    frames++;
    spent += delta;
    if (frames < 60) return;
    const average = spent / frames;
    frames = spent = 0;
    if (average < 40) return;
    if (ratio > 1) {
      ratio = 1;
      resize();
    } else if (average > 90) giveUp();
  };
  const tick = (now: number, delta: number) => {
    lenis?.raf(now * 1000);
    render(now);
    watch(delta);
  };

  const lenis = reduced ? null : new Lenis({ autoRaf: false, anchors: true });
  lenis?.on("scroll", ScrollTrigger.update);
  gsap.ticker.lagSmoothing(0);

  let queued = 0;
  const observer = new ResizeObserver(() => {
    cancelAnimationFrame(queued);
    queued = requestAnimationFrame(() => {
      resize();
      build();
    });
  });
  const lost = (e: Event) => {
    e.preventDefault();
    giveUp();
  };
  renderer.domElement.addEventListener("webglcontextlost", lost);

  resize();
  build();
  stage.append(renderer.domElement);
  render(gsap.ticker.time);
  gsap.ticker.add(tick);
  observer.observe(stage);
  for (const el of document.querySelectorAll("main, .box")) observer.observe(el);

  return () => {
    gsap.ticker.remove(tick);
    observer.disconnect();
    cancelAnimationFrame(queued);
    stopListening();
    trigger?.kill();
    timeline.kill();
    lenis?.destroy();
    gsap.killTweensOf([intro, replay, poolA, poolB]);
    renderer.domElement.removeEventListener("webglcontextlost", lost);
    for (const g of edges.values()) g.dispose();
    coins.dispose();
    renderer.dispose();
    stage.replaceChildren();
    layer.replaceChildren();
    for (const { text } of fades) text.style.opacity = text.style.pointerEvents = "";
    root.style.backgroundColor = "";
    for (const el of painted.keys()) for (const name of ["ground", "text", "muted", "market"]) el.style.removeProperty(`--${name}`);
  };
}
