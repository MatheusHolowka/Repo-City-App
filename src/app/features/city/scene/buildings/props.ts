import {
  BoxGeometry,
  BufferAttribute,
  type BufferGeometry,
  CapsuleGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshStandardMaterial,
  type Object3D,
  PlaneGeometry,
  SphereGeometry,
  type ColorRepresentation,
  type Material,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BLOCK, PAD_TOP, PartBuilder, pick, type Slot } from '../geometry-kit';
import type { SharedMaterials } from '../materials';
import type { PropSet } from '../vitality';
import type { BuildingShape } from './tiers';

/** Something on a lot that moves every frame. */
export interface Animated {
  object: Object3D;
  update(elapsed: number): void;
}

const CAR_COLORS = ['#d64545', '#2f6fdf', '#f2f2ee', '#2b2f36', '#f2b632', '#3f9b74', '#8c96a3'];
const CLOTHES = [
  '#e85d75',
  '#3d7bd9',
  '#f2b632',
  '#4caf7a',
  '#8e6bd6',
  '#ef8a3c',
  '#263445',
  '#e9e4da',
];
const SKIN = ['#f1c9a5', '#d9a47e', '#a86f4c', '#7b4b2f', '#f4d6c0'];

/** A parked car, merged into the lot's static parts. */
export function car(
  parts: PartBuilder,
  x: number,
  z: number,
  rotY: number,
  color: ColorRepresentation,
): void {
  const c = Math.cos(rotY);
  const s = Math.sin(rotY);
  const at = (lx: number, lz: number) => ({ x: x + lx * c + lz * s, z: z - lx * s + lz * c });
  const body = at(0, 0);
  parts.add('solid', new BoxGeometry(1.0, 0.45, 2.1), color, {
    x: body.x,
    y: PAD_TOP + 0.38,
    z: body.z,
    rotY,
  });
  const cabin = at(0, -0.12);
  parts.add('window', new BoxGeometry(0.86, 0.36, 1.1), '#1d2226', {
    x: cabin.x,
    y: PAD_TOP + 0.78,
    z: cabin.z,
    rotY,
  });
  for (const [lx, lz] of [
    [-0.48, 0.66],
    [0.48, 0.66],
    [-0.48, -0.66],
    [0.48, -0.66],
  ] as const) {
    const w = at(lx, lz);
    parts.add('solid', new CylinderGeometry(0.2, 0.2, 0.16, 10), '#1f2328', {
      x: w.x,
      y: PAD_TOP + 0.2,
      z: w.z,
      rotZ: Math.PI / 2,
      rotY,
    });
  }
  const head = at(0, 1.06);
  parts.add('glow', new BoxGeometry(0.8, 0.1, 0.04), '#fff3d6', {
    x: head.x,
    y: PAD_TOP + 0.45,
    z: head.z,
    rotY,
  });
}

/** Static props, drawn into the lot's merged parts. */
export function staticProps(parts: PartBuilder, props: PropSet, random: () => number): void {
  if (props.plaza !== 'none') {
    // A round paved plaza at the front, with benches and planters.
    const px = -1.2;
    const pz = 5.3;
    parts.add('solid', new CylinderGeometry(1.75, 1.75, 0.06, 24), '#e7e1d4', {
      x: px,
      y: PAD_TOP,
      z: pz,
    });
    parts.add('solid', new CylinderGeometry(1.9, 1.9, 0.04, 24), '#bdb5a5', {
      x: px,
      y: PAD_TOP - 0.01,
      z: pz,
    });
    for (const side of [-1, 1]) {
      parts.box('solid', 1.1, 0.12, 0.36, px + side * 2.6, PAD_TOP + 0.35, pz, '#8a6a4f');
      parts.box('solid', 0.08, 0.35, 0.3, px + side * 2.6 - 0.45, PAD_TOP, pz, '#3c434b');
      parts.box('solid', 0.08, 0.35, 0.3, px + side * 2.6 + 0.45, PAD_TOP, pz, '#3c434b');
    }
    if (props.plaza === 'fountain') {
      parts.cylinder('solid', 1.25, 1.35, 0.45, px, PAD_TOP, pz, '#d5cfc2', 20);
      parts.cylinder('water', 1.08, 1.08, 0.08, px, PAD_TOP + 0.38, pz, '#ffffff', 20);
      parts.cylinder('solid', 0.18, 0.26, 1.0, px, PAD_TOP + 0.4, pz, '#d5cfc2', 10);
      parts.cylinder('solid', 0.55, 0.3, 0.16, px, PAD_TOP + 1.35, pz, '#d5cfc2', 14);
    } else {
      parts.cylinder('solid', 0.7, 0.8, 0.5, px, PAD_TOP, pz, '#bfb6a6', 12);
      parts.sphere('solid', 0.62, px, PAD_TOP + 0.85, pz, '#5f8f4e', 1);
      parts.sphere(
        'solid',
        0.16,
        px + 0.3,
        PAD_TOP + 1.3,
        pz + 0.2,
        pick(random, ['#e85d75', '#f6c445']),
      );
    }
  }

  if (props.busy) {
    // Parking spots with real cars on the right of the front strip.
    const baseX = 3.9;
    for (let i = 0; i < 3; i++) {
      const x = baseX + i * 1.45;
      if (x > 6.6) break;
      parts.box('solid', 0.06, 0.02, 2.4, x - 0.72, PAD_TOP, 5.4, '#f4f1e8');
      if (random() < 0.85)
        car(parts, x, 5.4, random() < 0.5 ? 0 : Math.PI, pick(random, CAR_COLORS));
    }
    parts.box('solid', 0.06, 0.02, 2.4, baseX + 2 * 1.45 + 0.72, PAD_TOP, 5.4, '#f4f1e8');
  }

  if (props.flag) {
    // Concrete base of the release flag mast (the pole and flag are animated).
    parts.cylinder('solid', 0.38, 0.45, 0.3, -6.1, PAD_TOP, 6.0, '#bdb5a5', 10);
  }
}

/** Props that move: the PR crane, the release flag, the fountain jet, pedestrians. */
export function animatedProps(
  props: PropSet,
  shape: BuildingShape,
  accent: Color,
  materials: SharedMaterials,
  random: () => number,
): { animated: Animated[]; dispose: () => void } {
  const animated: Animated[] = [];
  const own: { dispose(): void }[] = [];
  const slots = materials.slots('warm');

  if (props.crane) {
    const crane = towerCrane(shape.height + 5, slots);
    crane.position.set(5.7, PAD_TOP, -5.6);
    const jib = crane.getObjectByName('jib')!;
    const phase = random() * 6;
    animated.push({
      object: crane,
      update: (t) => (jib.rotation.y = phase + Math.sin(t * 0.18 + phase) * 1.1),
    });
    own.push({ dispose: () => crane.traverse((o) => o instanceof Mesh && o.geometry.dispose()) });
  }

  if (props.flag) {
    const mast = new Group();
    mast.position.set(-6.1, PAD_TOP + 0.3, 6.0);
    const poleGeometry = new CylinderGeometry(0.05, 0.08, 7, 8);
    poleGeometry.translate(0, 3.5, 0);
    const pole = new Mesh(poleGeometry, materials.scaffold);
    pole.castShadow = true;
    const flagGeometry = new PlaneGeometry(2.2, 1.3, 12, 4);
    flagGeometry.translate(1.1, 0, 0);
    const flagMaterial = new MeshStandardMaterial({
      color: accent.clone().offsetHSL(0, 0.15, 0.05),
      side: DoubleSide,
      roughness: 0.8,
    });
    const flag = new Mesh(flagGeometry, flagMaterial);
    flag.position.y = 6.25;
    flag.castShadow = true;
    flag.name = 'release-flag';
    mast.add(pole, flag);
    const base = flagGeometry.getAttribute('position').clone();
    const pos = flagGeometry.getAttribute('position');
    animated.push({
      object: mast,
      update: (t) => {
        for (let i = 0; i < pos.count; i++) {
          const x = base.getX(i);
          pos.setZ(i, Math.sin(x * 2.4 - t * 4.2) * 0.16 * (x / 2.2));
        }
        pos.needsUpdate = true;
        flagGeometry.computeVertexNormals();
      },
    });
    own.push(poleGeometry, flagGeometry, flagMaterial);
  }

  if (props.plaza === 'fountain') {
    const jetGeometry = new CylinderGeometry(0.02, 0.22, 1, 10, 1, true);
    jetGeometry.translate(0, 0.5, 0);
    const jet = new Mesh(jetGeometry, materials.water);
    jet.position.set(-1.2, PAD_TOP + 1.45, 5.3);
    animated.push({
      object: jet,
      update: (t) => (jet.scale.y = 0.8 + Math.sin(t * 3.1) * 0.25 + Math.sin(t * 7.3) * 0.08),
    });
    own.push(jetGeometry);
  }

  if (props.busy) {
    // Pedestrians walking around the block's sidewalk ring.
    const ring = (BLOCK - 0.8) / 2;
    const perimeter = ring * 8;
    const crowd = new Group();
    const walkers: { mesh: Mesh; offset: number; speed: number }[] = [];
    for (let i = 0; i < 7; i++) {
      const body = new CapsuleGeometry(0.13, 0.42, 3, 6);
      body.translate(0, 0.45, 0);
      paint(body, pick(random, CLOTHES));
      const head = new SphereGeometry(0.12, 8, 6);
      head.translate(0, 0.92, 0);
      paint(head, pick(random, SKIN));
      const geometry = mergeGeometries([body, head])!;
      body.dispose();
      head.dispose();
      const mesh = new Mesh(geometry, materials.solid);
      mesh.castShadow = true;
      crowd.add(mesh);
      walkers.push({
        mesh,
        offset: random() * perimeter,
        speed: (0.7 + random() * 0.6) * (random() < 0.5 ? 1 : -1),
      });
      own.push(geometry);
    }
    animated.push({
      object: crowd,
      update: (t) => {
        for (const w of walkers) {
          const p = (((w.offset + t * w.speed) % perimeter) + perimeter) % perimeter;
          const side = Math.floor(p / (ring * 2));
          const along = (p % (ring * 2)) - ring;
          const [x, z, heading] =
            side === 0
              ? [along, ring, Math.PI / 2]
              : side === 1
                ? [ring, -along, Math.PI]
                : side === 2
                  ? [-along, -ring, -Math.PI / 2]
                  : [-ring, along, 0];
          w.mesh.position.set(x, 0.18 + Math.abs(Math.sin(t * 9 + w.offset)) * 0.04, z);
          w.mesh.rotation.y = w.speed > 0 ? heading : heading + Math.PI;
        }
      },
    });
  }

  return { animated, dispose: () => own.forEach((o) => o.dispose()) };
}

/** A tower crane: lattice mast, cab, jib with trolley and hook, counterweight. */
export function towerCrane(height: number, slots: Readonly<Record<Slot, Material>>): Group {
  const yellow = '#f2b632';
  const mastParts = new PartBuilder();
  const m = 0.9;
  for (const sx of [-1, 1])
    for (const sz of [-1, 1])
      mastParts.box('solid', 0.1, height, 0.1, (sx * m) / 2, 0, (sz * m) / 2, yellow);
  for (let y = 0; y < height; y += 1.2) {
    mastParts.box('solid', m, 0.07, 0.07, 0, y, m / 2, yellow);
    mastParts.box('solid', m, 0.07, 0.07, 0, y, -m / 2, yellow);
    mastParts.box('solid', 0.07, 0.07, m, m / 2, y, 0, yellow);
    mastParts.box('solid', 0.07, 0.07, m, -m / 2, y, 0, yellow);
    mastParts.add('solid', new BoxGeometry(0.06, 1.5, 0.06), yellow, {
      x: 0,
      y: y + 0.6,
      z: m / 2,
      rotZ: 0.64,
    });
    mastParts.add('solid', new BoxGeometry(0.06, 1.5, 0.06), yellow, {
      x: m / 2,
      y: y + 0.6,
      z: 0,
      rotX: 0.64,
    });
  }
  mastParts.box('solid', 2.2, 0.5, 2.2, 0, -0.1, 0, '#8f969c');
  const crane = new Group();
  crane.name = 'crane';
  crane.add(mastParts.build(slots, 'mast'));

  const top = new PartBuilder();
  const jibLength = 11;
  top.box('solid', 1.2, 0.5, 1.2, 0, 0, 0, '#d9a320'); // slewing unit
  top.box('solid', 1.0, 1.0, 1.0, 0.6, 0.5, 0.75, '#f2f2ee'); // cab
  top.box('window', 0.06, 0.6, 0.8, 1.12, 0.7, 0.75, '#ffffff');
  // Jib truss.
  top.box('solid', jibLength, 0.12, 0.12, jibLength / 2 - 1, 0.6, 0.3, yellow);
  top.box('solid', jibLength, 0.12, 0.12, jibLength / 2 - 1, 0.6, -0.3, yellow);
  top.box('solid', jibLength, 0.12, 0.12, jibLength / 2 - 1, 1.3, 0, yellow);
  for (let x = -1; x < jibLength - 1; x += 0.9)
    top.add('solid', new BoxGeometry(0.06, 0.85, 0.06), yellow, { x, y: 0.95, z: 0, rotZ: 0.5 });
  // Counter-jib and counterweight.
  top.box('solid', 4, 0.15, 0.6, -3, 0.6, 0, yellow);
  top.box('solid', 1.2, 1.0, 1.0, -4.3, 0.0, 0, '#8f969c');
  // Peak with tie bars.
  top.box('solid', 0.25, 3.0, 0.25, 0, 0.5, 0, yellow);
  top.add('solid', new BoxGeometry(0.05, 0.05, 1), '#3c434b', {
    x: 3.5,
    y: 2.4,
    z: 0,
    rotY: Math.PI / 2,
    rotZ: -0.27,
    sz: 7.4,
  });
  top.add('solid', new BoxGeometry(0.05, 0.05, 1), '#3c434b', {
    x: -2.2,
    y: 2.3,
    z: 0,
    rotY: Math.PI / 2,
    rotZ: 0.48,
    sz: 4.6,
  });
  // Trolley, cable and hook with a hanging load.
  top.box('solid', 0.5, 0.25, 0.7, 6.5, 0.4, 0, '#3c434b');
  top.box('solid', 0.03, 4.5, 0.03, 6.5, -4.1, 0, '#2b2f36');
  top.box('solid', 0.3, 0.35, 0.3, 6.5, -4.45, 0, '#d9a320');
  top.box('solid', 1.5, 0.5, 0.9, 6.5, -5.0, 0, '#b07a4f');
  top.sphere('glow', 0.12, 0, 3.6, 0, '#ff5a4f');
  const jib = top.build(slots, 'jib');
  jib.name = 'jib';
  jib.position.y = height;
  crane.add(jib);
  return crane;
}

function paint(geometry: BufferGeometry, color: ColorRepresentation): void {
  const c = new Color(color);
  const count = geometry.getAttribute('position').count;
  const data = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) data.set([c.r, c.g, c.b], i * 3);
  geometry.setAttribute('color', new BufferAttribute(data, 3));
  geometry.deleteAttribute('uv');
}
