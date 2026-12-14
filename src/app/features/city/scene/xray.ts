import {
  Group,
  IcosahedronGeometry,
  Mesh,
  MeshBasicMaterial,
  QuadraticBezierCurve3,
  TubeGeometry,
  Vector3,
  type Material,
} from 'three';
import type { CollaborationLink } from './collaboration';
import type { Lot } from './lot';

interface Arc {
  curve: QuadraticBezierCurve3;
  pulses: Mesh[];
  speed: number;
}

/**
 * Raio-X de Colaboração: buildings turn translucent and glowing arcs join
 * the ones that share contributors; pulses travel along each arc.
 */
export class XrayLayer {
  readonly root = new Group();
  /** What buildings look like under the X-ray. */
  readonly ghost = new MeshBasicMaterial({
    color: '#6fb6ec',
    transparent: true,
    opacity: 0.2,
    depthWrite: false,
  });
  /** Solid, not additive: it has to read on the bright day sky too. */
  private readonly arcMaterial = new MeshBasicMaterial({
    color: '#14a0ff',
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
    toneMapped: false,
  });
  private readonly pulseMaterial = new MeshBasicMaterial({ color: '#ffffff', toneMapped: false });
  private readonly pulseGeometry = new IcosahedronGeometry(0.75, 1);
  private arcs: Arc[] = [];

  constructor() {
    this.root.name = 'xray';
    this.root.visible = false;
  }

  get active(): boolean {
    return this.root.visible;
  }

  /** Draws the arcs for the current links between the given lots. */
  build(links: readonly CollaborationLink[], lots: ReadonlyMap<number, Lot>): void {
    this.clear();
    for (const link of links) {
      const a = lots.get(link.a);
      const b = lots.get(link.b);
      if (!a || !b) continue;
      const from = anchor(a);
      const to = anchor(b);
      const distance = from.distanceTo(to);
      const control = from.clone().add(to).multiplyScalar(0.5);
      control.y = Math.max(from.y, to.y) + 16 + distance * 0.6;
      const curve = new QuadraticBezierCurve3(from, control, to);
      const strength = Math.min(link.people.length, 5);
      const tube = new Mesh(
        new TubeGeometry(curve, 48, 0.28 + strength * 0.12, 6, false),
        this.arcMaterial,
      );
      tube.userData['link'] = link;
      this.root.add(tube);
      const pulses: Mesh[] = [];
      for (let i = 0; i < strength + 1; i++) {
        const pulse = new Mesh(this.pulseGeometry, this.pulseMaterial);
        pulse.userData['offset'] = i / (strength + 1);
        pulses.push(pulse);
        this.root.add(pulse);
      }
      this.arcs.push({ curve, pulses, speed: 0.12 + Math.random() * 0.08 });
    }
  }

  setVisible(visible: boolean): void {
    this.root.visible = visible;
  }

  update(elapsed: number): void {
    if (!this.root.visible) return;
    for (const arc of this.arcs) {
      for (const pulse of arc.pulses) {
        const t = (elapsed * arc.speed + (pulse.userData['offset'] as number)) % 1;
        arc.curve.getPoint(t, pulse.position);
        pulse.scale.setScalar(0.7 + Math.sin(t * Math.PI) * 0.6);
      }
    }
    this.arcMaterial.opacity = 0.8 + Math.sin(elapsed * 2) * 0.12;
  }

  dispose(): void {
    this.clear();
    this.ghost.dispose();
    this.arcMaterial.dispose();
    this.pulseMaterial.dispose();
    this.pulseGeometry.dispose();
  }

  private clear(): void {
    for (const child of [...this.root.children]) {
      if (child instanceof Mesh && child.geometry !== this.pulseGeometry) child.geometry.dispose();
      this.root.remove(child);
    }
    this.arcs = [];
  }
}

function anchor(lot: Lot): Vector3 {
  return lot.root.position
    .clone()
    .add(new Vector3(lot.shape.cx, Math.max(2, lot.shape.topY * 0.9), lot.shape.cz));
}

/** Swaps a lot's materials for the X-ray ghost, or back. */
export function ghostLot(lot: Lot, ghost: Material | null): void {
  for (const part of [lot.building, lot.props]) {
    part.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      if (ghost) {
        o.userData['original'] ??= o.material;
        o.material = ghost;
        o.castShadow = false;
      } else if (o.userData['original']) {
        o.material = o.userData['original'] as Material;
        delete o.userData['original'];
        o.castShadow = o.userData['slot'] !== 'glow' && o.userData['slot'] !== 'water';
      }
    });
  }
}
