import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DynamicDrawUsage,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  type Object3D,
  Points,
  PointsMaterial,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from 'three';
import { builtArea, type Cell } from './city-layout';
import { PartBuilder, disposeModel, rng } from './geometry-kit';
import type { SharedMaterials } from './materials';
import { shoreline } from './terrain';
import type { ThemeParams } from './themes';

const MAX_BULBS = 9000;
const SNOW_HEIGHT = 70;
/** Grid of the roof height map, in world units. */
const CELL = 0.5;
/** A drop larger than this between neighbouring roof cells is an edge worth lighting. */
const EDGE_DROP = 0.6;
const BULB_COLORS = ['#ff3b3b', '#2bd46b', '#ffd23f', '#3fa8ff', '#fff1d0'].map(
  (c) => new Color(c),
);
/** Seconds between two steps of the chase. */
const CHASE_STEP = 0.45;

/** What the layer needs from a lot: its building, and whether it shows. */
export interface LitBuilding {
  readonly building: Object3D;
}

/**
 * The Christmas decorations, on top of any lighting mood: falling snow, string
 * lights along every roof edge, snowmen on the free grass and a big tree with
 * a star. Off, nothing of it is drawn.
 */
export class ChristmasLayer {
  readonly root = new Group();

  private readonly snow: Points<BufferGeometry, PointsMaterial>;
  private snowSpeed = new Float32Array(0);
  private readonly bulbs: InstancedMesh<SphereGeometry, MeshBasicMaterial>;
  /** Base color of each bulb, before the chase and the mood dim it. */
  private bulbBase: Color[] = [];
  private decor: Group | null = null;
  /** Bulbs of the big tree, recomputed with the layout. */
  private treeBulbs: Vector3[] = [];
  private radius = 60;
  private brightness = 1;
  private step = -1;
  private enabled = false;
  /** When to re-read the buildings (engine seconds), or null when up to date. */
  private dirtyAt: number | null = null;

  constructor(private readonly materials: SharedMaterials) {
    this.root.name = 'christmas';
    this.root.visible = false;

    this.snow = new Points(
      new BufferGeometry(),
      new PointsMaterial({
        color: '#ffffff',
        size: 0.55,
        map: snowflakeTexture(),
        transparent: true,
        depthWrite: false,
        opacity: 0.95,
      }),
    );
    this.snow.frustumCulled = false;

    this.bulbs = new InstancedMesh(
      new SphereGeometry(0.34, 6, 4),
      new MeshBasicMaterial({ toneMapped: false }),
      MAX_BULBS,
    );
    this.bulbs.instanceMatrix.setUsage(DynamicDrawUsage);
    this.bulbs.count = 0;
    this.bulbs.frustumCulled = false;

    this.root.add(this.snow, this.bulbs);
  }

  get isEnabled(): boolean {
    return this.enabled;
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
    this.root.visible = on;
    // Read the buildings now, unless a re-read is already waiting for them to settle.
    if (on) this.dirtyAt ??= 0;
  }

  /**
   * Lights follow the buildings: re-read them `delay` seconds from `now`,
   * once they have finished growing. A later pending re-read wins.
   */
  markDirty(now: number, delay = 2.5): void {
    this.dirtyAt = Math.max(this.dirtyAt ?? 0, now + delay);
  }

  /** Snowmen, the tree and the snowfall, fitted to the island. */
  layout(cells: readonly Cell[], radius: number): void {
    this.radius = radius;
    this.buildSnow(radius);
    this.buildDecor(cells, radius);
  }

  applyTheme(theme: ThemeParams): void {
    // Bulbs glow brighter as the light falls; snow takes the colour of the sky.
    this.brightness = 0.75 + 0.9 * theme.lamps;
    this.snow.material.color
      .set('#ffffff')
      .lerp(new Color(theme.hemiSky), 0.25)
      .multiplyScalar(0.55 + 0.45 * Math.min(1, theme.hemiIntensity));
    this.step = -1; // repaint the bulbs at the new brightness
  }

  /**
   * Called every frame. `lots` is read only when the buildings changed and
   * have had time to finish growing.
   */
  update(elapsed: number, dt: number, animate: boolean, lots: Iterable<LitBuilding>): void {
    if (!this.enabled) return;
    if (this.dirtyAt !== null && elapsed >= this.dirtyAt) {
      const standing = [...lots];
      if (standing.every(isStanding)) {
        this.dirtyAt = null;
        this.placeBulbs(standing);
      } else {
        // Still rising (or squashed by an animation): look again shortly.
        this.dirtyAt = elapsed + 0.5;
      }
    }
    if (animate) this.fall(elapsed, dt);
    const step = animate ? Math.floor(elapsed / CHASE_STEP) : 0;
    if (step !== this.step) {
      this.step = step;
      this.paintBulbs(step);
    }
  }

  dispose(): void {
    this.snow.geometry.dispose();
    this.snow.material.map?.dispose();
    this.snow.material.dispose();
    this.bulbs.geometry.dispose();
    this.bulbs.material.dispose();
    this.bulbs.dispose();
    if (this.decor) disposeModel(this.decor);
  }

  // ------------------------------------------------------------------ snow

  private buildSnow(radius: number): void {
    const random = rng(1225);
    const count = Math.min(5000, Math.round(radius * radius * 0.55));
    const positions = new Float32Array(count * 3);
    this.snowSpeed = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const a = random() * Math.PI * 2;
      const r = Math.sqrt(random()) * radius * 1.1;
      positions.set([Math.cos(a) * r, random() * SNOW_HEIGHT, Math.sin(a) * r], i * 3);
      this.snowSpeed[i] = 2.2 + random() * 2.6;
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(positions, 3).setUsage(DynamicDrawUsage));
    this.snow.geometry.dispose();
    this.snow.geometry = geometry;
  }

  private fall(elapsed: number, dt: number): void {
    const attribute = this.snow.geometry.getAttribute('position') as BufferAttribute;
    const p = attribute.array as Float32Array;
    for (let i = 0; i < this.snowSpeed.length; i++) {
      const j = i * 3;
      p[j] += Math.sin(elapsed * 0.7 + i) * 0.35 * dt;
      p[j + 1] -= this.snowSpeed[i] * dt;
      p[j + 2] += Math.cos(elapsed * 0.5 + i * 1.3) * 0.25 * dt;
      if (p[j + 1] < 0) p[j + 1] += SNOW_HEIGHT;
    }
    attribute.needsUpdate = true;
  }

  // --------------------------------------------------------- snowmen, tree

  private buildDecor(cells: readonly Cell[], radius: number): void {
    if (this.decor) {
      disposeModel(this.decor);
      this.root.remove(this.decor);
    }
    const taken = builtArea(cells);
    const free = (x: number, z: number, margin: number) =>
      !taken(x, z) &&
      Math.hypot(x, z) < radius * shoreline(Math.atan2(z, x)) * 0.86 - margin &&
      // the pond
      Math.hypot(x + radius * 0.62, (z - radius * 0.38) / 1.4) > 10;

    const parts = new PartBuilder();
    const random = rng(2512);
    const golden = Math.PI * (3 - Math.sqrt(5));

    // The big tree: the free spot closest to the city.
    this.treeBulbs = [];
    for (let i = 0; i < 400; i++) {
      const r = 14 + i * 0.35;
      const a = i * golden;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      if (free(x, z, 4) && free(x + 4, z, 4) && free(x - 4, z, 4)) {
        this.treeBulbs = christmasTree(parts, x, z);
        break;
      }
    }

    // Snowmen on the free grass, facing the city, never too close together.
    const wanted = Math.max(3, Math.min(10, Math.round(radius / 9)));
    const placed: { x: number; z: number }[] = [];
    for (let i = 0; i < 600 && placed.length < wanted; i++) {
      const a = random() * Math.PI * 2;
      const r = radius * (0.3 + random() * 0.6);
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      if (!free(x, z, 2)) continue;
      if (placed.some((p) => Math.hypot(p.x - x, p.z - z) < 9)) continue;
      placed.push({ x, z });
      snowman(parts, x, z, Math.atan2(-x, -z) + (random() - 0.5) * 0.8, 0.9 + random() * 0.35);
    }

    this.decor = parts.build(this.materials.slots('warm'), 'christmas-decor');
    this.root.add(this.decor);
  }

  // ------------------------------------------------------------- the lights

  private placeBulbs(lots: Iterable<LitBuilding>): void {
    const positions: Vector3[] = [...this.treeBulbs];
    for (const lot of lots) {
      if (!lot.building.visible) continue;
      for (const point of roofEdges(lot.building, 420)) {
        if (positions.length >= MAX_BULBS) break;
        positions.push(point);
      }
    }
    const matrix = new Matrix4();
    this.bulbs.count = positions.length;
    this.bulbBase = positions.map((p, i) => {
      matrix.makeTranslation(p.x, p.y, p.z);
      this.bulbs.setMatrixAt(i, matrix);
      return BULB_COLORS[(i * 7 + Math.floor(p.y)) % BULB_COLORS.length];
    });
    this.bulbs.instanceMatrix.needsUpdate = true;
    this.step = -1;
  }

  /** The classic chase: one bulb in four shines brighter, and it moves along. */
  private paintBulbs(step: number): void {
    const color = new Color();
    for (let i = 0; i < this.bulbBase.length; i++) {
      const lit = (i + step) % 4 === 0 ? 1.35 : 0.8;
      this.bulbs.setColorAt(i, color.copy(this.bulbBase[i]).multiplyScalar(lit * this.brightness));
    }
    if (this.bulbs.instanceColor) this.bulbs.instanceColor.needsUpdate = true;
  }
}

const worldScale = new Vector3();

/** A building at its full height: no birth or construction animation squashing it. */
function isStanding(lot: LitBuilding): boolean {
  if (!lot.building.visible) return true;
  lot.building.updateWorldMatrix(true, false);
  return lot.building.getWorldScale(worldScale).y > 0.995;
}

/**
 * Points along every roof edge of a building, about one unit apart: a height
 * map of its upward faces, then the cells where the roof drops away.
 */
export function roofEdges(building: Object3D, max: number): Vector3[] {
  building.updateWorldMatrix(true, true);
  const heights = new Map<string, number>();
  const key = (ix: number, iz: number) => `${ix},${iz}`;
  const a = new Vector3();
  const b = new Vector3();
  const c = new Vector3();
  const ab = new Vector3();
  const ac = new Vector3();
  const normal = new Vector3();

  building.traverse((object) => {
    const mesh = object as Mesh;
    if (!mesh.isMesh || mesh.userData['slot'] === 'glow' || mesh.userData['slot'] === 'water')
      return;
    const position = mesh.geometry.getAttribute('position');
    if (!position) return;
    const index = mesh.geometry.getIndex();
    const triangles = index ? index.count / 3 : position.count / 3;
    for (let t = 0; t < triangles; t++) {
      const i0 = index ? index.getX(t * 3) : t * 3;
      const i1 = index ? index.getX(t * 3 + 1) : t * 3 + 1;
      const i2 = index ? index.getX(t * 3 + 2) : t * 3 + 2;
      a.fromBufferAttribute(position, i0).applyMatrix4(mesh.matrixWorld);
      b.fromBufferAttribute(position, i1).applyMatrix4(mesh.matrixWorld);
      c.fromBufferAttribute(position, i2).applyMatrix4(mesh.matrixWorld);
      normal.crossVectors(ab.subVectors(b, a), ac.subVectors(c, a));
      const area = normal.length();
      if (area < 1e-6 || normal.y / area < 0.5) continue; // walls and undersides
      rasterize(a, b, c, normal, heights, key);
    }
  });

  const points: Vector3[] = [];
  for (const [k, y] of heights) {
    if (y < 1) continue; // the ground and the lot's own pad
    const [ix, iz] = k.split(',').map(Number);
    if ((ix + iz) % 2 !== 0) continue; // one bulb per unit
    const neighbours = [key(ix + 1, iz), key(ix - 1, iz), key(ix, iz + 1), key(ix, iz - 1)];
    if (!neighbours.some((n) => (heights.get(n) ?? -Infinity) < y - EDGE_DROP)) continue;
    points.push(new Vector3((ix + 0.5) * CELL, y + 0.3, (iz + 0.5) * CELL));
  }
  if (points.length <= max) return points;
  const stride = points.length / max;
  return Array.from({ length: max }, (_, i) => points[Math.floor(i * stride)]);
}

/** Writes the height of an upward triangle into the cells whose centre it covers. */
function rasterize(
  a: Vector3,
  b: Vector3,
  c: Vector3,
  normal: Vector3,
  heights: Map<string, number>,
  key: (ix: number, iz: number) => string,
): void {
  const minX = Math.floor(Math.min(a.x, b.x, c.x) / CELL);
  const maxX = Math.floor(Math.max(a.x, b.x, c.x) / CELL);
  const minZ = Math.floor(Math.min(a.z, b.z, c.z) / CELL);
  const maxZ = Math.floor(Math.max(a.z, b.z, c.z) / CELL);
  if ((maxX - minX + 1) * (maxZ - minZ + 1) > 40_000) return;
  for (let ix = minX; ix <= maxX; ix++) {
    for (let iz = minZ; iz <= maxZ; iz++) {
      const x = (ix + 0.5) * CELL;
      const z = (iz + 0.5) * CELL;
      if (!insideXZ(x, z, a, b, c)) continue;
      // The triangle's plane at (x, z).
      const y = a.y - (normal.x * (x - a.x) + normal.z * (z - a.z)) / normal.y;
      const k = key(ix, iz);
      if (y > (heights.get(k) ?? -Infinity)) heights.set(k, y);
    }
  }
}

function insideXZ(x: number, z: number, a: Vector3, b: Vector3, c: Vector3): boolean {
  const s = (p: Vector3, q: Vector3) => (q.x - p.x) * (z - p.z) - (q.z - p.z) * (x - p.x);
  const d1 = s(a, b);
  const d2 = s(b, c);
  const d3 = s(c, a);
  const negative = d1 < 0 || d2 < 0 || d3 < 0;
  const positive = d1 > 0 || d2 > 0 || d3 > 0;
  return !(negative && positive);
}

/** A snowman about 2.6 units tall: three snowballs, a hat, a scarf, a carrot. */
function snowman(parts: PartBuilder, x: number, z: number, facing: number, scale: number): void {
  const at = (dx: number, dz: number) => ({
    x: x + (dx * Math.cos(facing) + dz * Math.sin(facing)) * scale,
    z: z + (-dx * Math.sin(facing) + dz * Math.cos(facing)) * scale,
  });
  const snow = '#f4f7fb';
  const s = scale;
  parts.smoothSphere('solid', 0.95 * s, x, 0.8 * s, z, snow);
  parts.smoothSphere('solid', 0.68 * s, x, 2.0 * s, z, snow);
  parts.smoothSphere('solid', 0.48 * s, x, 2.95 * s, z, snow);
  // hat
  parts.cylinder('solid', 0.55 * s, 0.55 * s, 0.08 * s, x, 3.33 * s, z, '#1d1f24', 12);
  parts.cylinder('solid', 0.34 * s, 0.36 * s, 0.6 * s, x, 3.38 * s, z, '#1d1f24', 12);
  parts.cylinder('solid', 0.365 * s, 0.37 * s, 0.12 * s, x, 3.42 * s, z, '#c0392b', 12);
  // scarf
  parts.add('solid', new TorusGeometry(0.5 * s, 0.13 * s, 6, 14), '#d64541', {
    x,
    y: 2.55 * s,
    z,
    rotX: Math.PI / 2,
  });
  const tail = at(0.3, 0.45);
  parts.box('solid', 0.22 * s, 0.7 * s, 0.08 * s, tail.x, 1.95 * s, tail.z, '#d64541', facing);
  // eyes and carrot
  for (const side of [-0.17, 0.17]) {
    const eye = at(side, 0.42);
    parts.sphere('solid', 0.06 * s, eye.x, 3.08 * s, eye.z, '#15171c');
  }
  const nose = at(0, 0.6);
  // Laid along +z first, then turned with the snowman.
  parts.add('solid', new ConeGeometry(0.08 * s, 0.45 * s, 6).rotateX(Math.PI / 2), '#f07f1d', {
    x: nose.x,
    y: 2.95 * s,
    z: nose.z,
    rotY: facing,
  });
  // coal buttons
  for (const [dy, dz] of [
    [2.2, 0.66],
    [1.9, 0.67],
    [1.15, 0.92],
  ]) {
    const button = at(0, dz);
    parts.sphere('solid', 0.07 * s, button.x, dy * s, button.z, '#15171c');
  }
  // stick arms
  for (const side of [-1, 1]) {
    const hand = at(side * 1.05, 0);
    parts.add('solid', new CylinderGeometry(0.04 * s, 0.05 * s, 1.0 * s, 5), '#6b4a32', {
      x: (x + hand.x) / 2 + (hand.x - x) * 0.15,
      y: 2.25 * s,
      z: (z + hand.z) / 2 + (hand.z - z) * 0.15,
      rotY: facing,
      rotZ: side * -1.05,
    });
  }
}

/** A big fir with a golden star; returns where its bulbs go. */
function christmasTree(parts: PartBuilder, x: number, z: number): Vector3[] {
  parts.cylinder('solid', 0.45, 0.6, 1.6, x, 0, z, '#6b4a32', 8);
  const tiers = [
    { y: 1.2, r: 3.6, h: 4.4 },
    { y: 3.9, r: 2.8, h: 3.8 },
    { y: 6.3, r: 1.9, h: 3.2 },
  ];
  for (const tier of tiers) {
    parts.add('solid', new ConeGeometry(tier.r, tier.h, 9), '#1f6b3a', {
      x,
      y: tier.y + tier.h / 2,
      z,
    });
  }
  // the star
  parts.add('glow', new IcosahedronGeometry(0.55, 0), '#ffd86b', { x, y: 9.85, z });
  parts.add('glow', new ConeGeometry(0.22, 1.1, 5), '#ffd86b', { x, y: 9.85, z, rotZ: 0.6 });
  parts.add('glow', new ConeGeometry(0.22, 1.1, 5), '#ffd86b', { x, y: 9.85, z, rotZ: -0.6 });

  // A garland spiralling up the cones.
  const bulbs: Vector3[] = [];
  const turns = 5;
  const steps = 120;
  for (let i = 0; i < steps; i++) {
    const t = i / steps;
    const y = 1.5 + t * 7.6;
    const tier = [...tiers].reverse().find((tt) => y >= tt.y) ?? tiers[0];
    const r = tier.r * (1 - (y - tier.y) / tier.h) + 0.12;
    const a = t * turns * Math.PI * 2;
    bulbs.push(new Vector3(x + Math.cos(a) * r, y, z + Math.sin(a) * r));
  }
  return bulbs;
}

/** A soft round flake, drawn once. */
function snowflakeTexture(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 32;
  const g = canvas.getContext('2d');
  if (g) {
    const gradient = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    gradient.addColorStop(0, 'rgba(255,255,255,1)');
    gradient.addColorStop(0.5, 'rgba(255,255,255,0.8)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gradient;
    g.fillRect(0, 0, 32, 32);
  }
  return new CanvasTexture(canvas);
}
