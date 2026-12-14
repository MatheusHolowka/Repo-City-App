import {
  AdditiveBlending,
  Group,
  IcosahedronGeometry,
  Mesh,
  MeshBasicMaterial,
  RingGeometry,
  SphereGeometry,
  Vector3,
} from 'three';
import type { SequenceHost } from './effects';
import { PartBuilder, disposeModel, rng } from './geometry-kit';
import { ease } from './tween';
import { METEOR_FALL_SECONDS } from './timings';

/**
 * A meteor streaks down onto `target` (a demolished lot), trailing fire and
 * smoke, and hits it with a flash, a shockwave and a cloud of dust.
 * `onImpact` runs the moment it lands (the building collapses, the camera
 * shakes); the promise resolves once the show is over.
 */
export async function playMeteor(
  host: SequenceHost,
  target: Vector3,
  onImpact: () => void,
): Promise<void> {
  if (host.reducedMotion) {
    onImpact();
    return;
  }
  const { tweens } = host;
  const rock = meteorModel(host);
  const from = target.clone().add(new Vector3(-46, 82, 34));
  rock.position.copy(from);
  host.attach(rock);

  const trail = new Vector3();
  let lastTrail = 0;
  await tweens.run({ duration: METEOR_FALL_SECONDS, easing: ease.linear }, (_k, raw) => {
    // Accelerating, like something actually falling.
    const k = raw * raw;
    rock.position.lerpVectors(from, target, k);
    rock.rotation.x = raw * 9;
    rock.rotation.z = raw * 6;
    if (raw - lastTrail > 0.02) {
      lastTrail = raw;
      trail.copy(rock.position);
      host.sparks.emit(trail, 14, {
        color: ['#fff3c4', '#ffb347', '#ff6a2a', '#ff3b1f'],
        speed: 1.6,
        up: 0.6,
        life: 0.55,
        spread: 1.6,
      });
      host.dust.emit(trail, 4, {
        color: ['#4a4440', '#6b625b', '#2f2a27'],
        speed: 0.5,
        up: 0.3,
        life: 2.4,
        spread: 1.2,
      });
    }
  }).done;
  host.detach(rock);
  disposeWithOwnMaterials(rock);

  onImpact();
  await impact(host, target);
}

/** Flash, shockwave and debris where it hit. */
async function impact(host: SequenceHost, at: Vector3): Promise<void> {
  const { tweens } = host;
  const fx = new Group();
  fx.position.copy(at);

  const flash = new Mesh(
    new SphereGeometry(1, 24, 16),
    new MeshBasicMaterial({
      color: '#ffd28a',
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      blending: AdditiveBlending,
      toneMapped: false,
    }),
  );
  const shock = new Mesh(
    new RingGeometry(0.8, 1, 64),
    new MeshBasicMaterial({
      color: '#ffe3b0',
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  shock.rotation.x = -Math.PI / 2;
  shock.position.y = 0.3;
  fx.add(flash, shock);
  host.attach(fx);

  host.sparks.emit(at.clone().setY(1), 220, {
    color: ['#fff3c4', '#ffb347', '#ff6a2a'],
    speed: 9,
    up: 11,
    life: 1.4,
    spread: 3,
  });
  host.dust.emit(at.clone().setY(0.8), 220, {
    color: ['#6b625b', '#8c8279', '#4a4440', '#b3a796'],
    speed: 6,
    up: 2.4,
    life: 3.2,
    spread: 8,
  });

  await Promise.all([
    tweens.run({ duration: 0.7, easing: ease.outCubic }, (k) => {
      flash.scale.setScalar(1 + k * 11);
      flash.material.opacity = 0.95 * (1 - k);
    }).done,
    tweens.run({ duration: 1.1, easing: ease.outCubic }, (k) => {
      shock.scale.setScalar(1 + k * 22);
      shock.material.opacity = 0.9 * (1 - k);
    }).done,
  ]);
  host.detach(fx);
  disposeModel(fx);
  flash.material.dispose();
  shock.material.dispose();
}

/** Its geometries, and the materials made for it alone (the shared ones stay). */
function disposeWithOwnMaterials(root: Group): void {
  disposeModel(root);
  root.traverse((o) => {
    const mesh = o as Mesh;
    if (mesh.isMesh && mesh.userData['ownMaterial']) (mesh.material as MeshBasicMaterial).dispose();
  });
}

/** A lumpy rock wrapped in a glowing hot shell. */
function meteorModel(host: SequenceHost): Group {
  const parts = new PartBuilder();
  const geometry = new IcosahedronGeometry(1.6, 1);
  const random = rng(7);
  const position = geometry.getAttribute('position');
  for (let i = 0; i < position.count; i++) {
    const s = 0.82 + random() * 0.32;
    position.setXYZ(i, position.getX(i) * s, position.getY(i) * s, position.getZ(i) * s);
  }
  parts.add('solid', geometry.toNonIndexed(), '#3b322d');
  parts.add('glow', new IcosahedronGeometry(1.95, 1), '#ff7a2e');
  const group = parts.build(host.materials.slots('dormant'), 'meteor');
  // The hot shell: see-through so the rock shows inside it.
  group.traverse((o) => {
    const mesh = o as Mesh;
    if (mesh.isMesh && mesh.userData['slot'] === 'glow') {
      mesh.material = new MeshBasicMaterial({
        color: '#ff8a3d',
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
        blending: AdditiveBlending,
        toneMapped: false,
      });
      mesh.userData['ownMaterial'] = true;
    }
  });
  return group;
}
