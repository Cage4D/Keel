import * as THREE from "three";
import type { Rgb } from "./story";

export type Pose = {
  door: number; wheel: number; small: number; retract: number; bolts: number;
  /** 0 to 1: how much of the vault shows, and how far its lines have turned flare. */
  visible: number; flash: number;
  ink: Rgb; ground: Rgb;
};

const rad = THREE.MathUtils.degToRad;
const setColour = (m: THREE.MeshBasicMaterial | THREE.LineBasicMaterial, [r, g, b]: Rgb) =>
  m.color.setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace);

/** One vault: its movable parts, its own materials, and `apply` to put it in a pose. */
export class Vault {
  readonly rig = new THREE.Group();
  readonly parts: Record<"frame" | "door" | "drum" | "wheelBig" | "wheelSmall" | "armUpper" | "armLower", THREE.Object3D>;
  /** How far the bolts are drawn back, along their own length. */
  slid = 0;
  private readonly bolts: { part: THREE.Object3D; home: THREE.Vector3; x: number; y: number }[];
  // Faces are filled with the ground colour, so they hide the lines behind them.
  private readonly fill = new THREE.MeshBasicMaterial({
    side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1, transparent: true,
    // Otherwise Three.js draws every face twice, and looks its shader up again each time.
    forceSinglePass: true,
  });
  private readonly line = new THREE.LineBasicMaterial({ transparent: true });
  private readonly boltFill = this.fill.clone();
  private readonly boltLine = this.line.clone();

  constructor(source: THREE.Object3D, edges: Map<THREE.BufferGeometry, THREE.EdgesGeometry>) {
    const root = source.clone(true);
    this.rig.add(root);
    const find = (name: string) => {
      const part = root.getObjectByName(name);
      if (!part) throw new Error(`The vault model has no ${name}`);
      return part;
    };
    this.parts = {
      frame: find("Frame"), door: find("Door"), drum: find("DoorDrum"), wheelBig: find("WheelBig"),
      wheelSmall: find("WheelSmall"), armUpper: find("ArmUpper"), armLower: find("ArmLower"),
    };
    this.bolts = [find("BoltBar"), this.parts.armUpper, this.parts.armLower].map((part) => ({
      part, home: part.position.clone(), x: Math.cos(part.rotation.z), y: Math.sin(part.rotation.z),
    }));

    const back = new THREE.Mesh(new THREE.PlaneGeometry(4, 4));
    back.position.z = -1.05;
    const inset = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 3.4));
    inset.position.z = -1.07;
    this.parts.frame.add(back, inset);

    const meshes: THREE.Mesh[] = [];
    root.traverse((o) => { if (o instanceof THREE.Mesh) meshes.push(o); });
    for (const mesh of meshes) {
      let onBolt = false;
      for (let o: THREE.Object3D | null = mesh; o; o = o.parent) onBolt ||= this.bolts.some((b) => b.part === o);
      let outline = edges.get(mesh.geometry);
      if (!outline) edges.set(mesh.geometry, (outline = new THREE.EdgesGeometry(mesh.geometry, 1)));
      mesh.material = onBolt ? this.boltFill : this.fill;
      mesh.add(new THREE.LineSegments(outline, onBolt ? this.boltLine : this.line));
    }
  }

  apply(p: Pose) {
    this.parts.door.rotation.y = -rad(p.door);
    this.parts.wheelBig.rotation.z = rad(p.wheel);
    this.parts.wheelSmall.rotation.z = rad(p.small);
    const out = (this.slid = 0.36 * Math.min(1, p.retract));
    for (const b of this.bolts) b.part.position.set(b.home.x - b.x * out, b.home.y - b.y * out, b.home.z);

    this.rig.visible = p.visible > 0.01;
    this.show(this.fill, this.line, p.visible);
    this.show(this.boltFill, this.boltLine, p.visible * p.bolts);
    const flare = [255, 90, 54] as const;
    const ink = p.ink.map((c, i) => c + (flare[i]! - c) * p.flash) as unknown as Rgb;
    for (const m of [this.line, this.boltLine]) setColour(m, ink);
    for (const m of [this.fill, this.boltFill]) setColour(m, p.ground);
  }

  private show(fill: THREE.Material, line: THREE.Material, amount: number) {
    fill.opacity = amount;
    fill.depthWrite = amount > 0.99;
    line.opacity = 0.85 * amount;
    fill.visible = line.visible = amount > 0.01;
  }
}
