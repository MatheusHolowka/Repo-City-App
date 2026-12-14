import {
  AdditiveBlending,
  type Color,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  type Object3D,
  SphereGeometry,
  Vector3,
} from 'three';
import type { BuildingShape } from './buildings/tiers';
import type { SequenceHost } from './effects';
import { PAD_TOP, PartBuilder, disposeModel } from './geometry-kit';
import { textPlate } from './text-plate';
import { ease } from './tween';

export interface DroneMessage {
  /** 'commit' or 'pr': sets the banner's colors. */
  tone: 'commit' | 'pr';
  /** The big line on the banner, e.g. "+3 commits". */
  title: string;
  /** The small line under it, e.g. who pushed. */
  subtitle: string;
}

/** The banner's headline for a change in open pull requests. */
export function prHeadline(from: number, to: number): string {
  if (to > from) return to - from === 1 ? 'PR aberto' : `${to - from} PRs abertos`;
  if (to === 0) return 'Todos os PRs concluídos';
  return from - to === 1 ? 'PR concluído' : `${from - to} PRs concluídos`;
}

const SCALE = 4.2;
const BANNER = {
  commit: { background: '#14202f', border: '#5fb0ff', title: '#ffffff', subtitle: '#bcd7f5' },
  pr: { background: '#5b2fb3', border: '#e3d4ff', title: '#ffffff', subtitle: '#e7dcff' },
} as const;

/**
 * A courier drone flies in from the edge of the island with a banner saying
 * what happened, hovers over the building, lights it up from above, showers
 * it with confetti in the language's color, and flies away.
 * `onArrive` runs once it is over the roof. Skipped under reduced motion.
 */
export async function playDroneDelivery(
  host: SequenceHost,
  lot: { root: Object3D; shape: BuildingShape },
  options: {
    accent: Color;
    message: DroneMessage;
    onArrive?: () => void;
    /** Where the camera is, so the banner turns to face it while hovering. */
    viewer?: () => Vector3;
  },
): Promise<void> {
  if (host.reducedMotion) {
    options.onArrive?.();
    return;
  }
  const { tweens } = host;
  const origin = lot.root.position;
  const shape = lot.shape;
  const roof = new Vector3(origin.x + shape.cx, Math.max(3, shape.topY), origin.z + shape.cz);

  // In from a random side of the sky, out the opposite way.
  const angle = Math.random() * Math.PI * 2;
  const away = new Vector3(Math.cos(angle), 0, Math.sin(angle));
  // Over a low building, high above its roof (and its balloon); beside a
  // tall one, halfway up, where the camera can still see it.
  const tall = roof.y > 22;
  const hover = tall
    ? roof
        .clone()
        .addScaledVector(away, Math.max(shape.w, shape.d) / 2 + 12)
        .setY(Math.min(Math.max(roof.y * 0.62, 28), 44))
    : roof.clone().setY(roof.y + 28);
  const from = hover
    .clone()
    .addScaledVector(away, 85)
    .setY(hover.y + 28);
  const control = hover
    .clone()
    .addScaledVector(away, 30)
    .setY(hover.y + 16);
  const exit = hover
    .clone()
    .addScaledVector(away, -90)
    .setY(hover.y + 34);

  const drone = courierDrone(host, options.accent, options.message);
  drone.object.position.copy(from);
  host.attach(drone.object);

  const trailPoint = new Vector3();
  let lastTrail = 0;
  const trail = (raw: number) => {
    if (raw - lastTrail < 0.03) return;
    lastTrail = raw;
    trailPoint.copy(drone.object.position).setY(drone.object.position.y - 0.4);
    host.sparks.emit(trailPoint, 3, {
      color: ['#ffffff', `#${options.accent.getHexString()}`],
      speed: 0.6,
      up: 0.2,
      life: 0.6,
    });
  };

  // 1. Fly in along a curve, banking into the turn.
  const previous = new Vector3();
  await tweens.run({ duration: 2.3, easing: ease.linear }, (_k, raw) => {
    const t = ease.outCubic(raw);
    previous.copy(drone.object.position);
    bezier(from, control, hover, t, drone.object.position);
    faceAlong(drone.object, previous);
    drone.object.rotation.z = (1 - t) * 0.35;
    drone.tick(raw * 2.3);
    trail(raw);
  }).done;
  options.onArrive?.();

  // 2. Hover: a light from above, confetti on the roof.
  const beamHeight = hover.y - PAD_TOP;
  const beamMaterial = new MeshBasicMaterial({
    color: options.accent,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    side: DoubleSide,
    blending: AdditiveBlending,
    toneMapped: false,
  });
  const beamGeometry = new CylinderGeometry(
    0.5,
    Math.max(shape.w, shape.d) * 0.75,
    beamHeight,
    32,
    1,
    true,
  );
  beamGeometry.translate(0, -beamHeight / 2, 0);
  const beam = new Mesh(beamGeometry, beamMaterial);
  beam.position.copy(hover).setY(hover.y - 0.4);
  beam.visible = !tall;
  host.attach(beam);

  host.sparks.emit(
    tall ? hover.clone().lerp(roof.clone().setY(hover.y), 0.6) : roof.clone().setY(roof.y + 2),
    90,
    {
      color: ['#ffffff', '#ffd86b', `#${options.accent.getHexString()}`, '#ff6b9a', '#6be0ff'],
      speed: 4.5,
      up: 6,
      life: 1.6,
      spread: Math.max(shape.w, shape.d) * 0.6,
    },
  );

  const hoverStart = drone.object.position.clone();
  const flightYaw = drone.object.rotation.y;
  await tweens.run({ duration: 2.2, easing: ease.linear }, (_k, raw) => {
    drone.object.position.copy(hoverStart).setY(hoverStart.y + Math.sin(raw * Math.PI * 3) * 0.5);
    drone.object.rotation.z *= 0.9;
    const viewer = options.viewer?.();
    if (viewer) {
      // Turn the banner's face to the camera.
      const target = Math.atan2(viewer.x - hoverStart.x, viewer.z - hoverStart.z);
      drone.object.rotation.y = lerpAngle(flightYaw, target, ease.outCubic(Math.min(1, raw * 3)));
    }
    drone.tick(2.3 + raw * 2.2);
    beamMaterial.opacity = 0.32 * Math.sin(Math.PI * Math.min(1, raw * 1.15));
  }).done;
  host.detach(beam);
  beamGeometry.dispose();
  beamMaterial.dispose();

  // 3. Off it goes.
  const leaveFrom = drone.object.position.clone();
  await tweens.run({ duration: 1.6, easing: ease.linear }, (_k, raw) => {
    const t = ease.inCubic(raw);
    previous.copy(drone.object.position);
    drone.object.position.lerpVectors(leaveFrom, exit, t);
    if (raw > 0.02) faceAlong(drone.object, previous);
    drone.object.rotation.z = -t * 0.3;
    drone.tick(4.5 + raw * 1.6);
    trail(raw + 2);
  }).done;
  host.detach(drone.object);
  drone.dispose();
}

/**
 * A big courier drone: dark body, four rotors, a blinking beacon, light
 * strips in the language's color, and a banner hanging under it.
 */
function courierDrone(
  host: SequenceHost,
  accent: Color,
  message: DroneMessage,
): { object: Group; tick(t: number): void; dispose(): void } {
  const body = new PartBuilder();
  body.box('solid', 1.2, 0.36, 1.2, 0, -0.18, 0, '#20262d');
  body.box('solid', 0.8, 0.2, 0.8, 0, 0.18, 0, '#2c333b');
  body.box('glow', 1.24, 0.06, 0.08, 0, 0.0, 0.6, accent);
  body.box('glow', 1.24, 0.06, 0.08, 0, 0.0, -0.6, accent);
  const arms = [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ] as const;
  for (const [x, z] of arms) {
    body.box('solid', 1.4, 0.08, 0.12, x * 0.5, 0.02, z * 0.5, '#3c434b', -Math.atan2(z, x));
    body.cylinder('solid', 0.1, 0.12, 0.26, x, -0.05, z, '#3c434b', 8);
    body.cylinder('solid', 0.5, 0.5, 0.04, x, 0.22, z, '#59626b', 20);
  }
  body.sphere('glow', 0.08, 0.72, -0.1, 0.72, '#ff4d4d');
  body.sphere('glow', 0.08, -0.72, -0.1, 0.72, '#4dff88');
  // The cords that hold the banner.
  body.box('solid', 0.03, 1.4, 0.03, -1.1, -1.7, 0, '#15191d');
  body.box('solid', 0.03, 1.4, 0.03, 1.1, -1.7, 0, '#15191d');
  const object = body.build(host.materials.slots('dormant'), 'courier-drone');

  const rotors: Object3D[] = [];
  for (const [x, z] of arms) {
    const blades = new PartBuilder();
    blades.box('solid', 1.0, 0.02, 0.12, 0, 0, 0, '#c4cad0');
    blades.box('solid', 1.0, 0.02, 0.12, 0, 0, 0, '#c4cad0', Math.PI / 2);
    const rotor = blades.build(host.materials.slots('dormant'), 'rotor');
    rotor.position.set(x, 0.3, z);
    rotors.push(rotor);
    object.add(rotor);
  }

  const beaconMaterial = new MeshBasicMaterial({ color: '#ff3b3b', toneMapped: false });
  const beacon = new Mesh(new SphereGeometry(0.16, 12, 8), beaconMaterial);
  beacon.position.set(0, 0.42, 0);
  object.add(beacon);

  const colors = BANNER[message.tone];
  const texture = textPlate(
    [
      { text: message.title, size: 70, weight: 800, color: colors.title },
      { text: message.subtitle, size: 34, weight: 600, color: colors.subtitle },
    ],
    { width: 640, height: 220, background: colors.background, border: colors.border },
  );
  // Two faces back to back, so the text reads the right way from either side.
  const bannerMaterial = new MeshBasicMaterial({ map: texture });
  const banner = new Group();
  const front = new Mesh(new PlaneGeometry(3.2, 1.1), bannerMaterial);
  const back = new Mesh(front.geometry, bannerMaterial);
  back.rotation.y = Math.PI;
  banner.add(front, back);
  banner.position.set(0, -2.95, 0);
  object.add(banner);

  object.scale.setScalar(SCALE);

  return {
    object,
    tick: (t) => {
      rotors.forEach((r, i) => (r.rotation.y = t * 45 + i));
      // Blinks twice a second; the banner sways a little.
      beaconMaterial.color.set(Math.floor(t * 4) % 2 === 0 ? '#ff3b3b' : '#4a1010');
      banner.rotation.x = Math.sin(t * 5) * 0.06;
    },
    dispose: () => {
      disposeModel(object);
      beaconMaterial.dispose();
      bannerMaterial.dispose();
      texture.dispose();
    },
  };
}

function lerpAngle(from: number, to: number, k: number): number {
  const delta = Math.atan2(Math.sin(to - from), Math.cos(to - from));
  return from + delta * k;
}

function bezier(a: Vector3, b: Vector3, c: Vector3, t: number, out: Vector3): Vector3 {
  const u = 1 - t;
  return out.set(
    u * u * a.x + 2 * u * t * b.x + t * t * c.x,
    u * u * a.y + 2 * u * t * b.y + t * t * c.y,
    u * u * a.z + 2 * u * t * b.z + t * t * c.z,
  );
}

/** Turns the drone (and its banner) toward where it is going. */
function faceAlong(object: Object3D, previous: Vector3): void {
  const dx = object.position.x - previous.x;
  const dz = object.position.z - previous.z;
  if (dx * dx + dz * dz < 1e-6) return;
  object.rotation.y = Math.atan2(dx, dz) + Math.PI / 2;
}
