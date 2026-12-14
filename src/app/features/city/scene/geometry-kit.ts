import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  CylinderGeometry,
  Euler,
  ExtrudeGeometry,
  Group,
  IcosahedronGeometry,
  Matrix4,
  Mesh,
  Quaternion,
  Shape,
  SphereGeometry,
  Vector3,
  type ColorRepresentation,
  type Material,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** Lot grid: a block of PITCH × PITCH per grid cell, roads between blocks. */
export const PITCH = 20;
/** Sidewalk block inside a cell. */
export const BLOCK = 16;
/** The buildable pad on top of the block. */
export const LOT = 14;
export const SIDEWALK_TOP = 0.18;
export const PAD_TOP = 0.24;

/** Material slots of a merged model: one mesh (one draw call) per slot. */
export type Slot = 'solid' | 'glass' | 'window' | 'glow' | 'water';

/** Deterministic PRNG (mulberry32): the same repository always gets the same house. */
export function rng(seed: number): () => number {
  let a = seed >>> 0 || 0x9e3779b9;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const pick = <T>(random: () => number, items: readonly T[]): T =>
  items[Math.floor(random() * items.length) % items.length];

export const between = (random: () => number, min: number, max: number) =>
  min + (max - min) * random();

/** A geometry ready to merge: non-indexed, no UVs, with a per-vertex color. */
function prepare(
  geometry: BufferGeometry,
  color: ColorRepresentation,
  matrix: Matrix4,
): BufferGeometry {
  let g = geometry.index ? geometry.toNonIndexed() : geometry;
  if (g === geometry) g = geometry.clone();
  g.deleteAttribute('uv');
  if (g.getAttribute('uv1')) g.deleteAttribute('uv1');
  g.applyMatrix4(matrix);
  const c = new Color(color);
  const count = g.getAttribute('position').count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new BufferAttribute(colors, 3));
  geometry.dispose();
  return g;
}

const tmpMatrix = new Matrix4();
const tmpQuat = new Quaternion();
const tmpEuler = new Euler();

export interface Placement {
  x?: number;
  y?: number;
  z?: number;
  rotX?: number;
  rotY?: number;
  rotZ?: number;
  sx?: number;
  sy?: number;
  sz?: number;
}

function matrixOf(p: Placement): Matrix4 {
  tmpEuler.set(p.rotX ?? 0, p.rotY ?? 0, p.rotZ ?? 0);
  tmpQuat.setFromEuler(tmpEuler);
  return tmpMatrix.compose(
    new Vector3(p.x ?? 0, p.y ?? 0, p.z ?? 0),
    tmpQuat,
    new Vector3(p.sx ?? 1, p.sy ?? 1, p.sz ?? 1),
  );
}

/**
 * Collects a model's parts by material slot, then merges each slot into one
 * geometry. A building of hundreds of boxes stays a handful of draw calls.
 */
export class PartBuilder {
  private readonly parts = new Map<Slot, BufferGeometry[]>();

  add(
    slot: Slot,
    geometry: BufferGeometry,
    color: ColorRepresentation,
    placement: Placement = {},
  ): this {
    const list = this.parts.get(slot) ?? [];
    list.push(prepare(geometry, color, matrixOf(placement)));
    this.parts.set(slot, list);
    return this;
  }

  /** A box whose bottom face sits at `y`. */
  box(
    slot: Slot,
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    color: ColorRepresentation,
    rotY = 0,
  ): this {
    return this.add(slot, new BoxGeometry(w, h, d), color, { x, y: y + h / 2, z, rotY });
  }

  /** A cylinder whose bottom sits at `y`. */
  cylinder(
    slot: Slot,
    rTop: number,
    rBottom: number,
    h: number,
    x: number,
    y: number,
    z: number,
    color: ColorRepresentation,
    segments = 10,
  ): this {
    return this.add(slot, new CylinderGeometry(rTop, rBottom, h, segments), color, {
      x,
      y: y + h / 2,
      z,
    });
  }

  sphere(
    slot: Slot,
    r: number,
    x: number,
    y: number,
    z: number,
    color: ColorRepresentation,
    detail = 0,
  ): this {
    return this.add(slot, new IcosahedronGeometry(r, detail), color, { x, y, z });
  }

  smoothSphere(
    slot: Slot,
    r: number,
    x: number,
    y: number,
    z: number,
    color: ColorRepresentation,
  ): this {
    return this.add(slot, new SphereGeometry(r, 10, 8), color, { x, y, z });
  }

  /**
   * A gable roof: a triangular prism `w` wide, `d` deep and `h` high, its
   * ridge along `ridge` ('x' or 'z'), its base at `y`.
   */
  gable(
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    color: ColorRepresentation,
    ridge: 'x' | 'z' = 'x',
  ): this {
    const span = ridge === 'x' ? d : w;
    const length = ridge === 'x' ? w : d;
    const shape = new Shape();
    shape.moveTo(-span / 2, 0);
    shape.lineTo(span / 2, 0);
    shape.lineTo(0, h);
    shape.closePath();
    const prism = new ExtrudeGeometry(shape, { depth: length, bevelEnabled: false });
    prism.translate(0, 0, -length / 2);
    return this.add('solid', prism, color, { x, y, z, rotY: ridge === 'x' ? Math.PI / 2 : 0 });
  }

  /** Low-poly tree: trunk plus one or two faceted crowns. */
  tree(
    x: number,
    z: number,
    scale: number,
    foliage: ColorRepresentation,
    y = 0,
    kind: 'round' | 'cone' | 'slim' = 'round',
  ): this {
    const trunk = '#7a5a43';
    this.cylinder('solid', 0.12 * scale, 0.18 * scale, 1.2 * scale, x, y, z, trunk, 6);
    if (kind === 'cone') {
      this.add('solid', new CylinderGeometry(0, 1.1 * scale, 2.6 * scale, 7), foliage, {
        x,
        y: y + 2.3 * scale,
        z,
      });
    } else if (kind === 'slim') {
      this.add('solid', new IcosahedronGeometry(0.75 * scale, 0), foliage, {
        x,
        y: y + 2.1 * scale,
        z,
        sy: 1.8,
      });
    } else {
      this.sphere('solid', 1.05 * scale, x, y + 1.9 * scale, z, foliage);
      this.sphere(
        'solid',
        0.7 * scale,
        x + 0.45 * scale,
        y + 2.5 * scale,
        z - 0.2 * scale,
        foliage,
      );
    }
    return this;
  }

  isEmpty(): boolean {
    return this.parts.size === 0;
  }

  /** One mesh per slot, sharing the given materials. Shadows on. */
  build(materials: Readonly<Record<Slot, Material>>, name = 'model'): Group {
    const group = new Group();
    group.name = name;
    for (const [slot, geometries] of this.parts) {
      const merged = mergeGeometries(geometries, false);
      for (const g of geometries) g.dispose();
      if (!merged) continue;
      merged.computeBoundingBox();
      merged.computeBoundingSphere();
      const mesh = new Mesh(merged, materials[slot]);
      mesh.name = slot;
      mesh.castShadow = slot !== 'glow' && slot !== 'water';
      mesh.receiveShadow = slot !== 'glow';
      mesh.userData['slot'] = slot;
      group.add(mesh);
    }
    this.parts.clear();
    return group;
  }
}

/** Frees the geometries of a model (materials are shared and stay). */
export function disposeModel(root: { traverse(cb: (o: unknown) => void): void }): void {
  root.traverse((o) => {
    if (o instanceof Mesh) o.geometry.dispose();
  });
}

/** A language color turned into a calm architectural accent. */
export function accentFrom(languageColor: string | null): Color {
  const base = new Color(languageColor ?? '#7f95a6');
  const hsl = { h: 0, s: 0, l: 0 };
  base.getHSL(hsl);
  return new Color().setHSL(
    hsl.h,
    Math.min(hsl.s, 0.55) * 0.85,
    Math.min(Math.max(hsl.l, 0.38), 0.62),
  );
}

export function shade(color: ColorRepresentation, amount: number): Color {
  const c = new Color(color);
  return amount >= 0 ? c.lerp(new Color('#ffffff'), amount) : c.lerp(new Color('#101418'), -amount);
}
