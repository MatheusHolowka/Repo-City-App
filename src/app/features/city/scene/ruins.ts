import {
  type Camera,
  DoubleSide,
  Group,
  IcosahedronGeometry,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  type Texture,
} from 'three';
import type { Ruin } from '../data/city.models';
import { cellToWorld, type Cell } from './city-layout';
import {
  BLOCK,
  PAD_TOP,
  PartBuilder,
  SIDEWALK_TOP,
  accentFrom,
  disposeModel,
  rng,
} from './geometry-kit';
import type { SharedMaterials } from './materials';
import { textPlate } from './text-plate';
import { ease, type Tweens } from './tween';

/** How long a crater keeps glowing after the impact, in milliseconds. */
const COOLING_MS = 3 * 60_000;

interface Crater {
  ruin: Ruin;
  root: Group;
  board: Group;
  embers: Mesh<IcosahedronGeometry, MeshBasicMaterial>;
  signMaterial: MeshBasicMaterial;
  texture: Texture;
}

const keyOf = (c: Cell) => `${c.x},${c.y}`;

/**
 * The craters of demolished plots. Each keeps a sign saying which repository
 * stood there, until a new building takes the cell.
 */
export class RuinsLayer {
  readonly root = new Group();
  private readonly craters = new Map<string, Crater>();

  constructor(
    private readonly materials: SharedMaterials,
    private readonly tweens: Tweens,
  ) {
    this.root.name = 'ruins';
  }

  /** Cells the craters keep: their blocks stay on the road grid. */
  cells(): Cell[] {
    return [...this.craters.values()].map((c) => ({ x: c.ruin.grid.x, y: c.ruin.grid.y }));
  }

  has(cell: Cell): boolean {
    return this.craters.has(keyOf(cell));
  }

  /** Exactly these craters (a fresh snapshot), without animation. */
  set(ruins: readonly Ruin[]): void {
    const wanted = new Map(ruins.map((r) => [keyOf(r.grid), r]));
    for (const [key, crater] of this.craters) {
      const ruin = wanted.get(key);
      if (!ruin || ruin.id !== crater.ruin.id) this.drop(key);
    }
    for (const [key, ruin] of wanted) if (!this.craters.has(key)) this.add(ruin, false);
  }

  /** A new crater; `animate` makes it settle in (right after the impact). */
  add(ruin: Ruin, animate: boolean): void {
    const key = keyOf(ruin.grid);
    if (this.craters.has(key)) this.drop(key);
    const crater = craterModel(ruin, this.materials);
    const at = cellToWorld(ruin.grid);
    crater.root.position.set(at.x, 0, at.z);
    this.root.add(crater.root);
    this.craters.set(key, crater);
    if (animate) {
      crater.board.scale.setScalar(0.001);
      void this.tweens.run({ duration: 0.7, delay: 0.6, easing: ease.outBack }, (k) =>
        crater.board.scale.setScalar(Math.max(0.001, k)),
      );
    }
  }

  /** A building is going up on the crater: it sinks away. */
  remove(cell: Cell): void {
    const key = keyOf(cell);
    const crater = this.craters.get(key);
    if (!crater) return;
    this.craters.delete(key);
    void this.tweens
      .run({ duration: 0.6, easing: ease.inCubic }, (k) => {
        crater.root.position.y = -0.5 * k;
        crater.board.scale.setScalar(Math.max(0.001, 1 - k));
      })
      .done.then(() => this.release(crater));
  }

  /** Signs turn to face the camera; embers glow, then cool down. */
  update(elapsed: number, camera: Camera, animate: boolean): void {
    const now = Date.now();
    for (const crater of this.craters.values()) {
      const p = crater.root.position;
      crater.board.rotation.y = Math.atan2(
        camera.position.x - (p.x + crater.board.position.x),
        camera.position.z - (p.z + crater.board.position.z),
      );
      const age = now - Date.parse(crater.ruin.demolishedAt);
      const heat = Math.max(0, 1 - age / COOLING_MS);
      const flicker = animate ? 0.75 + 0.25 * Math.sin(elapsed * 7 + p.x) : 1;
      crater.embers.material.opacity = 0.18 + 0.82 * heat * flicker;
    }
  }

  dispose(): void {
    for (const key of [...this.craters.keys()]) this.drop(key);
  }

  private drop(key: string): void {
    const crater = this.craters.get(key);
    if (!crater) return;
    this.craters.delete(key);
    this.release(crater);
  }

  private release(crater: Crater): void {
    this.root.remove(crater.root);
    disposeModel(crater.root);
    crater.embers.material.dispose();
    crater.signMaterial.dispose();
    crater.texture.dispose();
  }
}

/**
 * A scorched, cracked block: a dark pit with a rim of earth, the meteor half
 * buried in it, rubble of the building in its colors, and a wooden sign.
 */
function craterModel(ruin: Ruin, materials: SharedMaterials): Crater {
  const random = rng(ruin.id * 7919 + 17);
  const accent = accentFrom(ruin.primaryLanguageColor);
  const parts = new PartBuilder();

  // The block, its sidewalk cracked and scorched.
  parts.box('solid', BLOCK, SIDEWALK_TOP, BLOCK, 0, 0, 0, '#a7a196');
  parts.box('solid', BLOCK - 2, PAD_TOP - SIDEWALK_TOP, BLOCK - 2, 0, SIDEWALK_TOP, 0, '#4b423a');
  parts.cylinder('solid', 6.2, 6.6, 0.05, 0, PAD_TOP, 0, '#2f2924', 20);
  parts.cylinder('solid', 4.3, 4.6, 0.05, 0, PAD_TOP + 0.04, 0, '#1b1714', 18);

  // The rim of thrown-up earth.
  for (let i = 0; i < 22; i++) {
    const a = (i / 22) * Math.PI * 2 + random() * 0.2;
    const r = 4.8 + random() * 0.9;
    const size = 0.55 + random() * 0.6;
    parts.sphere(
      'solid',
      size,
      Math.cos(a) * r,
      PAD_TOP + size * 0.35,
      Math.sin(a) * r,
      ['#6b5a4a', '#7d6a57', '#5a4a3d', '#4a3d33'][i % 4],
    );
  }

  // What is left of the building: broken pieces, some in its own color.
  for (let i = 0; i < 14; i++) {
    const a = random() * Math.PI * 2;
    const r = 2.4 + random() * 4.6;
    const w = 0.4 + random() * 1.1;
    const h = 0.25 + random() * 0.6;
    parts.add(
      'solid',
      new IcosahedronGeometry(1, 0).scale(w, h, 0.4 + random() * 0.9),
      i % 3 === 0 ? accent : ['#9aa0a6', '#c9c2b6', '#7b7f84'][i % 3],
      {
        x: Math.cos(a) * r,
        y: PAD_TOP + h * 0.4,
        z: Math.sin(a) * r,
        rotY: random() * Math.PI,
        rotX: (random() - 0.5) * 0.6,
      },
    );
  }

  // The meteor itself, half buried in the middle.
  parts.add('solid', new IcosahedronGeometry(1.4, 1), '#2d2622', {
    x: 0,
    y: PAD_TOP + 0.35,
    z: 0,
    rotY: random() * Math.PI,
  });

  // The sign, by the sidewalk corner nearest the camera's usual side.
  const signX = 3.4;
  const signZ = 5.0;
  parts.cylinder('solid', 0.2, 0.26, 3.6, signX, PAD_TOP, signZ, '#7a5533', 8);

  const root = parts.build(materials.slots('dormant'), `ruin:${ruin.id}`);

  // Glowing embers in the cracks: their own material, so they can cool down.
  const emberParts = new PartBuilder();
  for (let i = 0; i < 16; i++) {
    const a = random() * Math.PI * 2;
    const r = random() < 0.4 ? 1.2 + random() * 0.4 : random() * 4;
    emberParts.sphere(
      'glow',
      0.12 + random() * 0.16,
      Math.cos(a) * r,
      PAD_TOP + 0.1,
      Math.sin(a) * r,
      '#ffffff',
    );
  }
  const emberGroup = emberParts.build(materials.slots('dormant'), 'embers');
  const embers = emberGroup.children[0] as Mesh<IcosahedronGeometry, MeshBasicMaterial>;
  embers.material = new MeshBasicMaterial({
    color: '#ff6a2a',
    transparent: true,
    opacity: 1,
    depthWrite: false,
    toneMapped: false,
  });
  root.add(emberGroup);

  // The board, turning on its posts to face whoever looks.
  const demolished = new Date(ruin.demolishedAt).toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  const texture = textPlate(
    [
      { text: 'AQUI FICAVA', size: 34, weight: 700, color: '#f3dcae' },
      { text: ruin.fullName, size: 54, weight: 800 },
      {
        text: `de ${ruin.builderUsername} · demolido em ${demolished}`,
        size: 26,
        weight: 400,
        color: '#e9dcc6',
      },
    ],
    { background: '#5b3d24', border: '#3d2814' },
  );
  const signMaterial = new MeshBasicMaterial({ map: texture, side: DoubleSide });
  const board = new Group();
  board.name = 'ruin-sign';
  board.position.set(signX, PAD_TOP + 3.6 + 2.0, signZ);
  const face = new Mesh(new PlaneGeometry(9, 4.5), signMaterial);
  board.add(face);
  root.add(board);

  return { ruin, root, board, embers, signMaterial, texture };
}
