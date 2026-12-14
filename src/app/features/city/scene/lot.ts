import { BoxGeometry, Group, Mesh, MeshBasicMaterial, type Material, type Object3D } from 'three';
import type { Plot } from '../data/city.models';
import { cellToWorld, plotCell } from './city-layout';
import {
  BLOCK,
  LOT,
  PAD_TOP,
  PartBuilder,
  SIDEWALK_TOP,
  accentFrom,
  disposeModel,
  pick,
  rng,
} from './geometry-kit';
import type { SharedMaterials } from './materials';
import { animatedProps, staticProps, type Animated } from './buildings/props';
import { buildTier, lotSurface, type BuildingShape } from './buildings/tiers';
import type { Vitality } from './themes';
import { propsOf, vitalityOf } from './vitality';
import { ghostLot } from './xray';

const HIT_MATERIAL = new MeshBasicMaterial({ visible: false });
const STREET_TREES = ['#5f8f4e', '#6e9f59', '#4f7d45'];

/** Everything that decides how a lot looks: if it is unchanged, nothing is rebuilt. */
function visualKey(plot: Plot): string {
  const props = propsOf(plot);
  return [
    plot.tier,
    Math.round(plot.progress.progressToNext * 10),
    plot.primaryLanguageColor ?? '-',
    props.crane,
    props.flag,
    props.busy,
    props.plaza,
  ].join('|');
}

/** One repository's lot: sidewalk block, building, props. Positioned on its grid cell. */
export class Lot {
  readonly root = new Group();
  /** Ground: sidewalk block, pad and static props. */
  readonly base = new Group();
  /** The building alone, so animations can grow or swap it. */
  readonly building = new Group();
  readonly props = new Group();
  readonly hit: Mesh;
  shape: BuildingShape = { height: 4, cx: 0, cz: 0, w: 6, d: 6, topY: 4 };
  vitality: Vitality = 'dormant';

  private key = '';
  /** The X-ray material while the Raio-X is on. */
  private ghost: Material | null = null;
  private animated: Animated[] = [];
  private disposeProps: () => void = () => undefined;

  constructor(
    public plot: Plot,
    private readonly materials: SharedMaterials,
  ) {
    const { x, z } = cellToWorld(plotCell(plot));
    this.root.position.set(x, 0, z);
    this.root.name = `lot:${plot.id}`;
    this.root.userData['plotId'] = plot.id;
    this.hit = new Mesh(new BoxGeometry(BLOCK, 1, BLOCK), HIT_MATERIAL);
    this.hit.userData['plotId'] = plot.id;
    this.root.add(this.base, this.building, this.props, this.hit);
  }

  get id(): number {
    return this.plot.id;
  }

  /** Did a new snapshot of the plot change how it looks? */
  needsRebuild(plot: Plot): boolean {
    return visualKey(plot) !== this.key;
  }

  /** (Re)draws everything for the plot. */
  build(plot: Plot, now: number): void {
    this.plot = plot;
    this.key = visualKey(plot);
    this.clear();

    const seed = plot.githubRepoId;
    const random = rng(seed);
    const accent = accentFrom(plot.primaryLanguageColor);
    const props = propsOf(plot);
    this.vitality = vitalityOf(plot, now);
    const slots = this.materials.slots(this.vitality);

    // Ground.
    const ground = new PartBuilder();
    const { ground: pad, residential } = lotSurface(plot.tier);
    ground.box('solid', BLOCK, SIDEWALK_TOP, BLOCK, 0, 0, 0, '#d6d2c8');
    ground.box('solid', BLOCK + 0.1, 0.06, BLOCK + 0.1, 0, SIDEWALK_TOP - 0.04, 0, '#b9b4aa'); // curb line
    ground.box('solid', LOT, PAD_TOP - SIDEWALK_TOP, LOT, 0, SIDEWALK_TOP, 0, pad);
    if (residential) {
      for (const [x, z] of [
        [-7.4, 7.4],
        [7.4, 7.4],
        [-7.4, -7.4],
        [7.4, -7.4],
      ] as const) {
        ground.tree(x, z, 0.55, pick(random, STREET_TREES), SIDEWALK_TOP, 'round');
      }
    } else {
      // Paving joints on commercial plazas.
      for (let i = -3; i <= 3; i++)
        ground.box('solid', LOT, 0.012, 0.05, 0, PAD_TOP, i * 2, '#bdb7ab');
    }
    staticProps(ground, props, random);
    this.base.add(ground.build(slots, 'ground'));

    // Building.
    const parts = new PartBuilder();
    this.shape = buildTier(plot.tier, parts, {
      random,
      accent,
      progress: plot.progress.progressToNext,
      commits: plot.metrics.commitsCount,
      contributors: plot.metrics.contributorsCount,
    });
    this.building.add(parts.build(slots, 'building'));

    // Moving props.
    const moving = animatedProps(props, this.shape, accent, this.materials, random);
    this.animated = moving.animated;
    this.disposeProps = moving.dispose;
    for (const a of this.animated) this.props.add(a.object);

    this.hit.scale.y = this.shape.height;
    this.hit.position.y = this.shape.height / 2;
    if (this.ghost) ghostLot(this, this.ghost);
  }

  /** Raio-X on (a material) or off (null); survives rebuilds. */
  setGhost(material: Material | null): void {
    this.ghost = material;
    ghostLot(this, material);
  }

  /** Window light follows how recently the repository got commits. */
  refreshVitality(now: number): void {
    const next = vitalityOf(this.plot, now);
    if (next === this.vitality) return;
    this.vitality = next;
    const material = this.materials.windows[next];
    this.root.traverse((o) => {
      if (!(o instanceof Mesh) || o.userData['slot'] !== 'window') return;
      // Under the X-ray, swap the material it will get back.
      if (o.userData['original']) o.userData['original'] = material;
      else o.material = material;
    });
  }

  update(elapsed: number): void {
    for (const a of this.animated) a.update(elapsed);
  }

  /** Takes the current building out (for upgrade animations) and leaves an empty slot. */
  detachBuilding(): Object3D {
    const old = new Group();
    old.position.copy(this.building.position);
    for (const child of [...this.building.children]) old.add(child);
    return old;
  }

  dispose(): void {
    this.clear();
    this.hit.geometry.dispose();
  }

  private clear(): void {
    disposeModel(this.base);
    disposeModel(this.building);
    this.disposeProps();
    this.base.clear();
    this.building.clear();
    this.props.clear();
    this.animated = [];
  }
}
