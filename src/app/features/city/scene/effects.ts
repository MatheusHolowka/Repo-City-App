import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  CylinderGeometry,
  Group,
  Mesh,
  NormalBlending,
  type Object3D,
  Points,
  PointsMaterial,
  RingGeometry,
  Vector3,
  type ColorRepresentation,
} from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import type { BuildingShape } from './buildings/tiers';
import { towerCrane } from './buildings/props';
import { PAD_TOP, PartBuilder, disposeModel } from './geometry-kit';
import type { SharedMaterials } from './materials';
import { ease, type Tweens } from './tween';

// ------------------------------------------------------------------ particles

/** A pool of short-lived points: sparks (additive, glowing) or dust/confetti. */
export class Particles {
  readonly points: Points<BufferGeometry, PointsMaterial>;
  private readonly position: Float32Array;
  private readonly color: Float32Array;
  private readonly velocity: Float32Array;
  private readonly life: Float32Array;
  private readonly maxLife: Float32Array;
  private cursor = 0;
  private alive = 0;

  constructor(
    private readonly capacity: number,
    private readonly kind: 'spark' | 'dust',
  ) {
    this.position = new Float32Array(capacity * 3).fill(-9999);
    this.color = new Float32Array(capacity * 3);
    this.velocity = new Float32Array(capacity * 3);
    this.life = new Float32Array(capacity);
    this.maxLife = new Float32Array(capacity);
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(this.position, 3));
    geometry.setAttribute('color', new BufferAttribute(this.color, 3));
    this.points = new Points(
      geometry,
      new PointsMaterial({
        size: kind === 'spark' ? 0.35 : 0.9,
        vertexColors: true,
        transparent: true,
        opacity: kind === 'spark' ? 1 : 0.7,
        depthWrite: false,
        blending: kind === 'spark' ? AdditiveBlending : NormalBlending,
        toneMapped: kind !== 'spark',
      }),
    );
    this.points.frustumCulled = false;
  }

  emit(
    at: Vector3,
    count: number,
    options: {
      color: ColorRepresentation | ColorRepresentation[];
      speed: number;
      up?: number;
      life?: number;
      spread?: number;
    },
  ): void {
    const colors = (Array.isArray(options.color) ? options.color : [options.color]).map(
      (c) => new Color(c),
    );
    const spread = options.spread ?? 0.4;
    for (let n = 0; n < count; n++) {
      const i = this.cursor;
      this.cursor = (this.cursor + 1) % this.capacity;
      const c = colors[n % colors.length];
      this.position.set(
        [at.x + (Math.random() - 0.5) * spread, at.y, at.z + (Math.random() - 0.5) * spread],
        i * 3,
      );
      this.color.set([c.r, c.g, c.b], i * 3);
      const a = Math.random() * Math.PI * 2;
      const s = options.speed * (0.4 + Math.random() * 0.8);
      this.velocity.set(
        [Math.cos(a) * s, (options.up ?? options.speed) * (0.5 + Math.random()), Math.sin(a) * s],
        i * 3,
      );
      const life = (options.life ?? 1) * (0.6 + Math.random() * 0.6);
      this.life[i] = life;
      this.maxLife[i] = life;
    }
    this.alive = this.capacity;
  }

  update(dt: number): void {
    if (this.alive === 0) return;
    const gravity = this.kind === 'spark' ? -14 : 0.6;
    const drag = this.kind === 'spark' ? 0.985 : 0.95;
    let any = 0;
    for (let i = 0; i < this.capacity; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        this.position[i * 3 + 1] = -9999;
        continue;
      }
      any++;
      this.velocity[i * 3] *= drag;
      this.velocity[i * 3 + 2] *= drag;
      this.velocity[i * 3 + 1] = this.velocity[i * 3 + 1] * drag + gravity * dt;
      this.position[i * 3] += this.velocity[i * 3] * dt;
      this.position[i * 3 + 1] += this.velocity[i * 3 + 1] * dt;
      this.position[i * 3 + 2] += this.velocity[i * 3 + 2] * dt;
      if (this.kind === 'spark') {
        // Sparks cool down as they die.
        const k = this.life[i] / this.maxLife[i];
        this.color[i * 3 + 1] *= 0.5 + 0.5 * k ** 0.05;
        this.color[i * 3 + 2] *= 0.4 + 0.6 * k ** 0.05;
      }
    }
    this.alive = any;
    this.points.geometry.getAttribute('position').needsUpdate = true;
    this.points.geometry.getAttribute('color').needsUpdate = true;
  }

  dispose(): void {
    this.points.geometry.dispose();
    this.points.material.dispose();
  }
}

// ------------------------------------------------------------ construction kit

/** A scaffold cage hugging the building's footprint, `height` tall. */
export function scaffold(shape: BuildingShape, height: number, materials: SharedMaterials): Group {
  const parts = new PartBuilder();
  const w = shape.w + 1.0;
  const d = shape.d + 1.0;
  const pole = '#c9ced3';
  const plank = '#b98a55';
  const step = 1.6;
  for (let x = -w / 2; x <= w / 2 + 0.01; x += w / Math.max(2, Math.round(w / 2))) {
    for (const z of [-d / 2, d / 2])
      parts.box('solid', 0.08, height, 0.08, shape.cx + x, PAD_TOP, shape.cz + z, pole);
  }
  for (let z = -d / 2; z <= d / 2 + 0.01; z += d / Math.max(2, Math.round(d / 2))) {
    for (const x of [-w / 2, w / 2])
      parts.box('solid', 0.08, height, 0.08, shape.cx + x, PAD_TOP, shape.cz + z, pole);
  }
  for (let y = step; y < height; y += step) {
    parts.box('solid', w + 0.3, 0.07, 0.07, shape.cx, PAD_TOP + y, shape.cz + d / 2, pole);
    parts.box('solid', w + 0.3, 0.07, 0.07, shape.cx, PAD_TOP + y, shape.cz - d / 2, pole);
    parts.box('solid', 0.07, 0.07, d + 0.3, shape.cx + w / 2, PAD_TOP + y, shape.cz, pole);
    parts.box('solid', 0.07, 0.07, d + 0.3, shape.cx - w / 2, PAD_TOP + y, shape.cz, pole);
    // Planks on the front and one side.
    parts.box('solid', w, 0.06, 0.55, shape.cx, PAD_TOP + y - 0.08, shape.cz + d / 2 + 0.3, plank);
    parts.box('solid', 0.55, 0.06, d, shape.cx + w / 2 + 0.3, PAD_TOP + y - 0.08, shape.cz, plank);
  }
  // Safety netting stripes in construction orange.
  parts.box('solid', w, 0.5, 0.04, shape.cx, PAD_TOP + 0.6, shape.cz + d / 2 + 0.58, '#f07c2c');
  return parts.build(materials.slots('dormant'), 'scaffold');
}

/** A delivery drone with a crate under it. Rotors spin in `update`. */
export function drone(
  materials: SharedMaterials,
  accent: Color,
): { object: Group; spin(t: number): void } {
  const body = new PartBuilder();
  body.box('solid', 0.9, 0.3, 0.9, 0, 0, 0, '#2c333b');
  body.box('glow', 0.5, 0.06, 0.5, 0, 0.3, 0, accent);
  for (const [x, z] of [
    [-0.75, -0.75],
    [0.75, -0.75],
    [-0.75, 0.75],
    [0.75, 0.75],
  ] as const) {
    body.box('solid', 0.9, 0.06, 0.08, x / 2, 0.12, z / 2, '#3c434b', Math.atan2(z, x));
    body.cylinder('solid', 0.06, 0.06, 0.2, x, 0.12, z, '#3c434b', 6);
  }
  body.box('solid', 0.02, 0.9, 0.02, 0, -0.9, 0, '#1f2328');
  body.box('solid', 0.7, 0.6, 0.7, 0, -1.5, 0, '#b07a4f');
  body.box('solid', 0.72, 0.1, 0.72, 0, -1.2, 0, '#8a5d3b');
  body.sphere('glow', 0.07, 0.45, 0.05, 0.45, '#ff4d4d');
  body.sphere('glow', 0.07, -0.45, 0.05, 0.45, '#4dff88');
  const group = body.build(materials.slots('dormant'), 'drone');
  const rotors: Object3D[] = [];
  for (const [x, z] of [
    [-0.75, -0.75],
    [0.75, -0.75],
    [-0.75, 0.75],
    [0.75, 0.75],
  ] as const) {
    const rotorParts = new PartBuilder();
    rotorParts.box('solid', 0.8, 0.02, 0.1, 0, 0, 0, '#9aa1a8');
    const rotor = rotorParts.build(materials.slots('dormant'), 'rotor');
    rotor.position.set(x, 0.25, z);
    rotors.push(rotor);
    group.add(rotor);
  }
  return { object: group, spin: (t) => rotors.forEach((r, i) => (r.rotation.y = t * 40 + i)) };
}

/** A pulsing ring on the ground, used when a lot is plotted or upgraded. */
export function groundRing(
  materials: SharedMaterials,
  color: ColorRepresentation,
): Mesh<RingGeometry, typeof materials.ring> {
  const ring = new Mesh(new RingGeometry(0.85, 1, 64), materials.ring.clone());
  ring.material.color.set(color);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = PAD_TOP + 0.05;
  return ring;
}

/** A column of light from the sky onto the lot (tier upgrades). */
export function lightBeam(materials: SharedMaterials, radius: number, height: number): Mesh {
  const geometry = new CylinderGeometry(radius * 0.6, radius, height, 32, 1, true);
  geometry.translate(0, height / 2, 0);
  const material = materials.beam.clone();
  return new Mesh(geometry, material);
}

// --------------------------------------------------------------------- balloon

export interface BalloonContent {
  avatarUrl: string | null;
  title: string;
  line: string;
  tone: 'commit' | 'release' | 'upgrade' | 'plot' | 'pr';
}

const ICONS: Record<BalloonContent['tone'], string> = {
  commit: '⚒',
  release: '⚑',
  upgrade: '★',
  plot: '⌂',
  pr: '⛭',
};

/**
 * The floating balloon over a building: author avatar and what happened.
 * Plain DOM (textContent only, never HTML from the API), placed by CSS2DRenderer.
 */
export function balloon(content: BalloonContent, stackIndex = 0): CSS2DObject {
  // The wrapper is what CSS2DRenderer positions; the bubble inside can be
  // lifted in screen space so simultaneous balloons stack instead of overlapping.
  const wrapper = document.createElement('div');
  wrapper.setAttribute('aria-hidden', 'true'); // the HUD's live region announces it
  const root = document.createElement('div');
  root.className = `rc-balloon rc-balloon--${content.tone}`;
  root.style.setProperty('--rc-stack', String(stackIndex));
  wrapper.append(root);
  if (content.avatarUrl) {
    const img = document.createElement('img');
    img.src = withSize(content.avatarUrl, 64);
    img.alt = '';
    img.width = 32;
    img.height = 32;
    img.decoding = 'async';
    img.referrerPolicy = 'no-referrer';
    root.append(img);
  } else {
    const icon = document.createElement('span');
    icon.className = 'rc-balloon__icon';
    icon.textContent = ICONS[content.tone];
    root.append(icon);
  }
  const text = document.createElement('div');
  const title = document.createElement('strong');
  title.textContent = content.title;
  const line = document.createElement('span');
  line.textContent = content.line;
  text.append(title, line);
  root.append(text);
  const object = new CSS2DObject(wrapper);
  object.center.set(0.5, 1);
  return object;
}

/** A small hover label with the repository's name. */
export function hoverLabel(): { object: CSS2DObject; set(title: string, subtitle: string): void } {
  const root = document.createElement('div');
  root.className = 'rc-label';
  root.setAttribute('aria-hidden', 'true');
  const title = document.createElement('strong');
  const subtitle = document.createElement('span');
  root.append(title, subtitle);
  const object = new CSS2DObject(root);
  object.center.set(0.5, 1.25);
  return {
    object,
    set: (t, s) => {
      title.textContent = t;
      subtitle.textContent = s;
    },
  };
}

function withSize(url: string, size: number): string {
  try {
    const u = new URL(url);
    if (u.hostname.endsWith('githubusercontent.com')) u.searchParams.set('s', String(size));
    return u.toString();
  } catch {
    return url;
  }
}

// ------------------------------------------------------------------ sequences

export interface SequenceHost {
  tweens: Tweens;
  materials: SharedMaterials;
  sparks: Particles;
  dust: Particles;
  /** Adds an object to the scene under the lot (world-space lot origin). */
  attach(object: Object3D): void;
  detach(object: Object3D): void;
  reducedMotion: boolean;
}

/**
 * The construction show: scaffolding rises around the building, a crane
 * swings in, sparks fly from the top while a drone delivers a crate, then
 * the site is cleared. `grow` makes the building rise from the ground.
 */
export async function playConstruction(
  host: SequenceHost,
  lot: { root: Object3D; building: Object3D; shape: BuildingShape },
  /** `drone: false` leaves the delivery out (a courier drone already came). */
  options: { grow: boolean; accent: Color; seconds?: number; drone?: boolean },
): Promise<void> {
  const { tweens, materials } = host;
  const shape = lot.shape;
  const seconds = host.reducedMotion ? 0 : (options.seconds ?? 4.2);
  const origin = lot.root.position;
  const topY = Math.max(3, shape.topY);
  const site = new Group();
  site.position.copy(origin);
  host.attach(site);

  const cage = scaffold(shape, topY + 0.6, materials);
  cage.scale.y = 0.001;
  site.add(cage);

  const crane = towerCrane(shape.height + 4, materials.slots('dormant'));
  crane.position.set(shape.cx + shape.w / 2 + 1.2, 0, shape.cz - shape.d / 2 + 0.2);
  crane.position.x = Math.min(crane.position.x, 7.2);
  crane.scale.setScalar(0.001);
  site.add(crane);
  const jib = crane.getObjectByName('jib')!;

  const flying = drone(materials, options.accent);
  flying.object.visible = options.drone ?? true;
  site.add(flying.object);
  const from = new Vector3(-40, topY + 26, 30);
  const to = new Vector3(shape.cx, topY + 2.6, shape.cz);
  flying.object.position.copy(from);

  if (options.grow) lot.building.scale.y = 0.001;

  // 1. Site setup.
  await Promise.all([
    tweens.run({ duration: 0.7, easing: ease.outCubic }, (k) => (cage.scale.y = Math.max(0.001, k)))
      .done,
    tweens.run({ duration: 0.8, delay: 0.15, easing: ease.outBack }, (k) =>
      crane.scale.setScalar(Math.max(0.001, k)),
    ).done,
  ]);

  // 2. Work: the building rises (or gets a fresh coat), sparks, the drone delivers.
  const work = Math.max(0.01, seconds);
  let lastSpark = 0;
  const sparkPoint = new Vector3();
  const working = tweens.run({ duration: work, easing: ease.linear }, (_k, raw) => {
    if (options.grow) lot.building.scale.y = Math.max(0.001, ease.inOutCubic(raw));
    jib.rotation.y = Math.sin(raw * Math.PI * 2) * 0.9;
    if (host.reducedMotion) return;
    if (raw - lastSpark > 0.045) {
      lastSpark = raw;
      const height = options.grow ? topY * ease.inOutCubic(raw) : topY;
      sparkPoint.set(
        origin.x + shape.cx + (Math.random() - 0.5) * shape.w,
        height + 0.3,
        origin.z + shape.cz + (Math.random() - 0.5) * shape.d,
      );
      host.sparks.emit(sparkPoint, 10, {
        color: ['#fff1b0', '#ffc65c', '#ff9a3d'],
        speed: 3.2,
        up: 4,
        life: 0.7,
      });
      if (Math.random() < 0.35) {
        sparkPoint.set(
          origin.x + shape.cx + (Math.random() - 0.5) * (shape.w + 2),
          0.4,
          origin.z + shape.cz + shape.d / 2 + 0.8,
        );
        host.dust.emit(sparkPoint, 4, {
          color: ['#d8cbb6', '#c7b89f'],
          speed: 0.9,
          up: 0.5,
          life: 1.6,
          spread: 1.4,
        });
      }
    }
  }).done;

  const delivery = (async () => {
    await tweens.run({ duration: work * 0.45, easing: ease.inOutCubic }, (k) => {
      flying.object.position.lerpVectors(from, to, k);
      flying.spin(k * 20);
    }).done;
    if (!host.reducedMotion && flying.object.visible)
      host.dust.emit(new Vector3(origin.x + to.x, to.y - 1.5, origin.z + to.z), 18, {
        color: '#e8dcc6',
        speed: 1.6,
        up: 0.8,
        life: 1,
      });
    await tweens.run({ duration: work * 0.4, delay: work * 0.1, easing: ease.inCubic }, (k) => {
      flying.object.position.lerpVectors(to, new Vector3(50, topY + 30, -40), k);
      flying.spin(20 + k * 20);
    }).done;
  })();

  await Promise.all([working, delivery]);
  lot.building.scale.y = 1;

  // 3. Clear the site.
  await Promise.all([
    tweens.run(
      { duration: 0.6, easing: ease.inCubic },
      (k) => (cage.scale.y = Math.max(0.001, 1 - k)),
    ).done,
    tweens.run({ duration: 0.6, delay: 0.1, easing: ease.inCubic }, (k) =>
      crane.scale.setScalar(Math.max(0.001, 1 - k)),
    ).done,
  ]);
  if (!host.reducedMotion) {
    host.dust.emit(new Vector3(origin.x + shape.cx, 0.6, origin.z + shape.cz), 30, {
      color: ['#e8dcc6', '#d8cbb6'],
      speed: 2.2,
      up: 0.6,
      life: 1.6,
      spread: shape.w,
    });
  }
  host.detach(site);
  disposeModel(site);
}

/** A lot is plotted: a ring of light marks it and the block rises out of the grass. */
export async function playPlotting(
  host: SequenceHost,
  lot: { root: Object3D; base: Object3D },
  accent: Color,
): Promise<void> {
  const ring = groundRing(host.materials, accent.clone().offsetHSL(0, 0.2, 0.2));
  ring.position.add(lot.root.position);
  host.attach(ring);
  lot.base.position.y = -0.6;
  lot.base.scale.set(0.001, 1, 0.001);
  await Promise.all([
    host.tweens.run({ duration: 1.1, easing: ease.outCubic }, (k) => {
      ring.scale.setScalar(2 + k * 10);
      ring.material.opacity = 0.9 * (1 - k);
    }).done,
    host.tweens.run({ duration: 0.9, delay: 0.25, easing: ease.outBack }, (k) => {
      lot.base.scale.set(Math.max(0.001, k), 1, Math.max(0.001, k));
      lot.base.position.y = -0.6 * (1 - k);
    }).done,
  ]);
  host.detach(ring);
  ring.geometry.dispose();
  ring.material.dispose();
}

/** Tier upgrade: a beam of light, the old building sinks into dust, the new one is built. */
export async function playUpgrade(
  host: SequenceHost,
  lot: { root: Object3D; building: Object3D; shape: BuildingShape },
  oldBuilding: Object3D,
  accent: Color,
): Promise<void> {
  const origin = lot.root.position;
  const beam = lightBeam(host.materials, Math.max(lot.shape.w, lot.shape.d) * 0.7, 140);
  beam.position.copy(origin);
  const beamMaterial = beam.material as typeof host.materials.beam;
  beamMaterial.color.copy(accent).offsetHSL(0, 0.1, 0.35);
  beamMaterial.opacity = 0;
  host.attach(beam);
  oldBuilding.position.add(origin);
  host.attach(oldBuilding);
  lot.building.visible = false;

  await host.tweens.run(
    { duration: 0.6, easing: ease.outCubic },
    (k) => (beamMaterial.opacity = 0.45 * k),
  ).done;
  if (!host.reducedMotion) {
    host.dust.emit(new Vector3(origin.x, 0.8, origin.z), 60, {
      color: ['#efe6d6', '#d8cbb6'],
      speed: 3,
      up: 1.2,
      life: 2,
      spread: 8,
    });
  }
  await host.tweens.run({ duration: 0.9, easing: ease.inCubic }, (k) => {
    oldBuilding.scale.set(1 - k * 0.1, Math.max(0.001, 1 - k), 1 - k * 0.1);
  }).done;
  host.detach(oldBuilding);
  disposeModel(oldBuilding);
  lot.building.visible = true;

  await playConstruction(host, lot, { grow: true, accent, seconds: 3.4 });

  if (!host.reducedMotion) {
    const top = new Vector3(origin.x + lot.shape.cx, lot.shape.topY + 1, origin.z + lot.shape.cz);
    host.sparks.emit(top, 160, {
      color: ['#ffffff', '#ffe08a', `#${accent.getHexString()}`],
      speed: 7,
      up: 9,
      life: 1.6,
      spread: 1,
    });
  }
  await host.tweens.run(
    { duration: 1.2, easing: ease.inCubic },
    (k) => (beamMaterial.opacity = 0.45 * (1 - k)),
  ).done;
  host.detach(beam);
  beam.geometry.dispose();
  beamMaterial.dispose();
}
