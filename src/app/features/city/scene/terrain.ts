import {
  BoxGeometry,
  ConeGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  type Object3D,
  RingGeometry,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { builtArea, roadPieces, ROAD_WIDTH, type Cell, type RoadPiece } from './city-layout';
import { PartBuilder, disposeModel, pick, rng } from './geometry-kit';
import type { SharedMaterials } from './materials';
import { ease, type Tweens } from './tween';

const GRASS = ['#8fb874', '#9cc27d', '#86ad6b'];
const FOLIAGE = ['#5f8f4e', '#6e9f59', '#4f7d45', '#7aa862', '#8a9f4e'];
const BLOSSOM = ['#e9a6b8', '#f2c77b', '#e6e1f5'];

/** The radius wobble that makes the island look natural, not a perfect disc. */
export function shoreline(angle: number): number {
  return (
    1 +
    0.045 * Math.sin(angle * 3 + 0.6) +
    0.03 * Math.sin(angle * 7 + 2.1) +
    0.018 * Math.sin(angle * 13)
  );
}

function wobble<T extends CylinderGeometry | ConeGeometry>(
  geometry: T,
  jitter: number,
  seed: number,
): T {
  const random = rng(seed);
  const pos = geometry.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const r = Math.hypot(x, z);
    if (r < 1e-4) continue;
    const a = Math.atan2(z, x);
    const k = shoreline(a) * (1 + (random() - 0.5) * jitter);
    pos.setXYZ(i, x * k, pos.getY(i) * (1 + (random() - 0.5) * jitter * 0.6), z * k);
  }
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * The floating island, the streets around occupied lots and the nature
 * that fills the rest. Rebuilt when the city's footprint changes.
 */
export class Terrain {
  readonly root = new Group();
  private readonly island = new Group();
  private readonly roads = new Group();
  private nature: Object3D | null = null;
  private knownRoads = new Set<string>();
  private radius = 0;

  private readonly grass = new MeshStandardMaterial({
    color: GRASS[0],
    roughness: 1,
    flatShading: true,
  });
  private readonly soil = new MeshStandardMaterial({
    color: '#8b6a4f',
    roughness: 1,
    flatShading: true,
  });
  private readonly rock = new MeshStandardMaterial({
    color: '#6f6259',
    roughness: 1,
    flatShading: true,
  });
  private readonly marker: Mesh<RingGeometry, MeshBasicMaterial>;

  constructor(
    private readonly materials: SharedMaterials,
    private readonly tweens: Tweens,
  ) {
    this.root.name = 'terrain';
    this.marker = new Mesh(new RingGeometry(5.4, 6.2, 48), materials.ring.clone());
    this.marker.rotation.x = -Math.PI / 2;
    this.marker.position.y = 0.06;
    this.marker.visible = false;
    this.root.add(this.island, this.roads, this.marker);
  }

  get currentRadius(): number {
    return this.radius;
  }

  /** Rebuilds for the given occupied cells. New streets unroll from the lot. */
  layout(cells: readonly Cell[], radius: number, options: { animate: boolean }): void {
    if (Math.abs(radius - this.radius) > 0.01)
      this.buildIsland(radius, options.animate && this.radius > 0);
    this.buildNature(cells, radius);
    this.buildRoads(roadPieces(cells), options.animate);
    // The empty city shows a survey marker where the first lot will go.
    this.marker.visible = cells.length === 0;
  }

  /** The island rises from the clouds. */
  async playBirth(): Promise<void> {
    this.root.position.y = -60;
    this.root.scale.setScalar(0.82);
    await this.tweens.run({ duration: 2.2, easing: ease.outBack }, (k) => {
      this.root.position.y = -60 * (1 - k);
      this.root.scale.setScalar(0.82 + 0.18 * k);
    }).done;
  }

  update(elapsed: number): void {
    if (this.marker.visible) {
      const pulse = (Math.sin(elapsed * 2.2) + 1) / 2;
      this.marker.scale.setScalar(1 + pulse * 0.12);
      this.marker.material.opacity = 0.35 + pulse * 0.45;
    }
  }

  /** Christmas: the island's grass under a layer of snow. */
  setSnow(on: boolean): void {
    this.grass.color.set(on ? '#eaf0f4' : GRASS[0]);
  }

  dispose(): void {
    disposeModel(this.root);
    this.grass.dispose();
    this.soil.dispose();
    this.rock.dispose();
    this.marker.material.dispose();
  }

  private buildIsland(radius: number, animate: boolean): void {
    const previous = this.radius;
    this.radius = radius;
    disposeModel(this.island);
    this.island.clear();

    const segments = 72;
    const top = wobble(new CylinderGeometry(radius, radius * 0.985, 1.6, segments, 1), 0.006, 3);
    top.translate(0, -0.8, 0);
    const soil = wobble(
      new CylinderGeometry(radius * 0.985, radius * 0.9, 5, segments, 2),
      0.03,
      5,
    );
    soil.translate(0, -4.1, 0);
    const rock = wobble(new ConeGeometry(radius * 0.9, radius * 0.95, 28, 5), 0.22, 9);
    rock.rotateX(Math.PI);
    rock.translate(0, -6.6 - radius * 0.475, 0);

    const grassMesh = new Mesh(top, this.grass);
    grassMesh.receiveShadow = true;
    const soilMesh = new Mesh(soil, this.soil);
    const rockMesh = new Mesh(rock, this.rock);
    soilMesh.castShadow = rockMesh.castShadow = true;

    // A few boulders hanging under the island.
    const random = rng(41);
    const boulders = [];
    for (let i = 0; i < 9; i++) {
      const a = random() * Math.PI * 2;
      const r = radius * (0.35 + random() * 0.45);
      const g = new ConeGeometry(2 + random() * 4, 6 + random() * 10, 6);
      g.rotateX(Math.PI);
      g.translate(Math.cos(a) * r, -8 - random() * radius * 0.35, Math.sin(a) * r);
      boulders.push(g);
    }
    const boulderMesh = new Mesh(mergeGeometries(boulders), this.rock);
    for (const g of boulders) g.dispose();

    this.island.add(grassMesh, soilMesh, rockMesh, boulderMesh);

    if (animate && previous > 0) {
      const from = previous / radius;
      this.island.scale.set(from, 1, from);
      void this.tweens.run({ duration: 1.4, easing: ease.outCubic }, (k) => {
        const s = from + (1 - from) * k;
        this.island.scale.set(s, 1, s);
      }).done;
    }
  }

  private buildNature(cells: readonly Cell[], radius: number): void {
    if (this.nature) {
      disposeModel(this.nature);
      this.root.remove(this.nature);
    }
    const taken = builtArea(cells);
    const random = rng(1337);
    const parts = new PartBuilder();
    const golden = Math.PI * (3 - Math.sqrt(5));
    const count = Math.round((radius * radius) / 22);
    for (let i = 0; i < count; i++) {
      const a = i * golden + random() * 0.4;
      const rr = Math.sqrt((i + 0.5) / count) * radius * 0.94;
      const x = Math.cos(a) * rr + (random() - 0.5) * 3;
      const z = Math.sin(a) * rr + (random() - 0.5) * 3;
      if (Math.hypot(x, z) > radius * shoreline(Math.atan2(z, x)) * 0.93) continue;
      if (taken(x, z)) continue;
      const roll = random();
      if (roll < 0.42) {
        const kind = pick(random, ['round', 'round', 'cone', 'slim'] as const);
        parts.tree(x, z, 0.9 + random() * 0.9, pick(random, FOLIAGE), 0, kind);
      } else if (roll < 0.55) {
        parts.sphere('solid', 0.5 + random() * 0.9, x, 0.2, z, '#9a948a');
      } else if (roll < 0.75) {
        // grass tufts and flowers
        parts.add('solid', new ConeGeometry(0.35, 0.9, 4), pick(random, GRASS), {
          x,
          y: 0.45,
          z,
          rotY: random() * 3,
        });
        if (random() < 0.5)
          parts.sphere('solid', 0.18, x + 0.4, 0.45, z + 0.2, pick(random, BLOSSOM));
      } else if (roll < 0.8) {
        // a little bush
        parts.sphere('solid', 0.8 + random() * 0.6, x, 0.4, z, pick(random, FOLIAGE));
      }
    }
    // A pond away from the center, when it's free.
    const pondX = -radius * 0.62;
    const pondZ = radius * 0.38;
    if (!taken(pondX, pondZ)) {
      parts.add('water', new CylinderGeometry(6, 6, 0.1, 20), '#ffffff', {
        x: pondX,
        y: 0.03,
        z: pondZ,
        sx: 1.4,
      });
      parts.add('solid', new CylinderGeometry(6.5, 6.7, 0.08, 20), '#cbb994', {
        x: pondX,
        y: 0.0,
        z: pondZ,
        sx: 1.4,
      });
    }
    this.nature = parts.build(this.materials.slots('warm'), 'nature');
    this.root.add(this.nature);
  }

  private buildRoads(pieces: RoadPiece[], animate: boolean): void {
    const fresh = animate ? pieces.filter((p) => !this.knownRoads.has(p.key)) : [];
    const settled = pieces.filter((p) => !fresh.includes(p));
    this.knownRoads = new Set(pieces.map((p) => p.key));

    disposeModel(this.roads);
    this.roads.clear();
    if (settled.length) this.roads.add(this.roadModel(settled));
    if (!fresh.length) return;

    // New streets unroll one after another, then fold into the settled mesh.
    const group = new Group();
    this.roads.add(group);
    const jobs = fresh.map((piece, i) => {
      const model = this.roadModel([piece]);
      model.position.set(piece.x, 0, piece.z);
      for (const child of model.children) child.position.set(-piece.x, 0, -piece.z);
      model.scale.set(piece.kind === 'ew' ? 0.001 : 1, 1, piece.kind === 'ns' ? 0.001 : 1);
      if (piece.kind === 'cross') model.scale.setScalar(0.001);
      group.add(model);
      return this.tweens.run({ duration: 0.45, delay: i * 0.07, easing: ease.outCubic }, (k) => {
        if (piece.kind === 'ew') model.scale.x = Math.max(0.001, k);
        else if (piece.kind === 'ns') model.scale.z = Math.max(0.001, k);
        else model.scale.setScalar(Math.max(0.001, k));
      }).done;
    });
    void Promise.all(jobs).then(() => {
      if (!this.roads.children.includes(group)) return;
      disposeModel(this.roads);
      this.roads.clear();
      this.roads.add(this.roadModel(pieces));
    });
  }

  private roadModel(pieces: readonly RoadPiece[]): Group {
    const parts = new PartBuilder();
    const asphalt = '#5a616b';
    const mark = '#efe9da';
    for (const p of pieces) {
      parts.add('solid', new BoxGeometry(p.w, 0.12, p.d), asphalt, { x: p.x, y: 0.02, z: p.z });
      if (p.kind === 'cross') {
        // Crosswalk stripes on two sides and a street lamp on one corner.
        for (let s = -1.2; s <= 1.21; s += 0.8) {
          parts.add('solid', new BoxGeometry(0.4, 0.02, 1.0), mark, {
            x: p.x + s,
            y: 0.09,
            z: p.z - ROAD_WIDTH / 2 + 0.6,
          });
          parts.add('solid', new BoxGeometry(1.0, 0.02, 0.4), mark, {
            x: p.x - ROAD_WIDTH / 2 + 0.6,
            y: 0.09,
            z: p.z + s,
          });
        }
        continue;
      }
      // Dashed center line along the strip.
      const along = p.kind === 'ns' ? p.d : p.w;
      for (let s = -along / 2 + 1.5; s < along / 2 - 1; s += 2.6) {
        if (p.kind === 'ns')
          parts.add('solid', new BoxGeometry(0.16, 0.02, 1.3), mark, {
            x: p.x,
            y: 0.09,
            z: p.z + s,
          });
        else
          parts.add('solid', new BoxGeometry(1.3, 0.02, 0.16), mark, {
            x: p.x + s,
            y: 0.09,
            z: p.z,
          });
      }
      // A street lamp at the middle of each strip, on the curb.
      const lx = p.kind === 'ns' ? p.x + ROAD_WIDTH / 2 - 0.3 : p.x;
      const lz = p.kind === 'ns' ? p.z : p.z + ROAD_WIDTH / 2 - 0.3;
      parts.cylinder('solid', 0.06, 0.09, 3.2, lx, 0.1, lz, '#3c434b', 6);
      parts.add('glow', new BoxGeometry(0.5, 0.16, 0.5), '#ffd9a0', { x: lx, y: 3.35, z: lz });
    }
    return parts.build(this.materials.slots('warm'), 'roads');
  }
}
