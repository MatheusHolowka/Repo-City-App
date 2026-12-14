import {
  BoxGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  TorusGeometry,
  type ColorRepresentation,
} from 'three';
import type { Tier } from '../../data/city.models';
import { PartBuilder, between, pick, shade } from '../geometry-kit';

/** What a tier builder knows about the repository it is drawing. */
export interface TierContext {
  random: () => number;
  /** Language accent, toned down for architecture. */
  accent: Color;
  /** 0..1 progress within the tier: buildings grow inside their tier too. */
  progress: number;
  /** Real activity, for details (e.g. more rooftop gear for busier repos). */
  commits: number;
  contributors: number;
}

/** Where the building sits on its lot, for props and animations. */
export interface BuildingShape {
  height: number;
  /** Footprint center and size on the lot (lot center = 0,0; front = +z). */
  cx: number;
  cz: number;
  w: number;
  d: number;
  /** A point on the roof where a balloon or beam anchors. */
  topY: number;
}

const WALLS = ['#f3ede2', '#efe4d2', '#e7ded6', '#f1e9dc', '#e3e8e6', '#f4e6d8', '#dfe5ec'];
const TRIM = '#fbfaf6';
const WOOD = '#6e4b37';
const STONE = '#b7b0a6';
const CONCRETE = ['#d5d6d4', '#c9ccce', '#dcd8d0', '#bfc5cb'];
const DARK_METAL = '#2c333b';
const HEDGE = '#5b8a4c';
const FOLIAGE = ['#5f8f4e', '#6e9f59', '#4f7d45', '#7aa862'];

/** Lit warm, lit cool, or off: the window's own light level (vertex color). */
function windowTone(random: () => number, litShare: number): ColorRepresentation {
  const roll = random();
  if (roll > litShare) return '#1d2226';
  return roll < litShare * 0.18 ? '#bcd2ff' : roll < litShare * 0.3 ? '#ffe7c2' : '#ffffff';
}

interface WindowRun {
  x: number;
  z: number;
  w: number;
  d: number;
  y0: number;
  floors: number;
  floorH: number;
  winW: number;
  winH: number;
  /** Space between windows. */
  gap: number;
  litShare?: number;
  /** Which faces: +z front, -z back, +x right, -x left. */
  faces?: readonly ('front' | 'back' | 'left' | 'right')[];
  frame?: ColorRepresentation | null;
}

/** Punched windows on the faces of a volume, floor by floor. */
function punchedWindows(parts: PartBuilder, random: () => number, run: WindowRun): void {
  const faces = run.faces ?? ['front', 'back', 'left', 'right'];
  const lit = run.litShare ?? 0.72;
  for (const face of faces) {
    const along = face === 'front' || face === 'back' ? run.w : run.d;
    const count = Math.max(1, Math.floor((along - run.gap) / (run.winW + run.gap)));
    const span = count * run.winW + (count - 1) * run.gap;
    for (let f = 0; f < run.floors; f++) {
      const y = run.y0 + f * run.floorH + (run.floorH - run.winH) * 0.55;
      for (let i = 0; i < count; i++) {
        const t = -span / 2 + run.winW / 2 + i * (run.winW + run.gap);
        const depth = 0.08;
        let x = run.x;
        let z = run.z;
        let w = run.winW;
        let d = depth;
        if (face === 'front') z += run.d / 2 + depth / 2 - 0.02;
        if (face === 'back') z -= run.d / 2 + depth / 2 - 0.02;
        if (face === 'right') x += run.w / 2 + depth / 2 - 0.02;
        if (face === 'left') x -= run.w / 2 + depth / 2 - 0.02;
        if (face === 'front' || face === 'back') x += t;
        else {
          z += t;
          w = depth;
          d = run.winW;
        }
        parts.box('window', w, run.winH, d, x, y, z, windowTone(random, lit));
        if (run.frame) {
          // Sill under each window.
          const sw = face === 'front' || face === 'back' ? run.winW + 0.2 : 0.16;
          const sd = face === 'front' || face === 'back' ? 0.16 : run.winW + 0.2;
          parts.box('solid', sw, 0.08, sd, x, y - 0.08, z, run.frame);
        }
      }
    }
  }
}

/** Continuous window bands per floor (curtain wall), with slab lines between. */
function bandedFacade(
  parts: PartBuilder,
  random: () => number,
  o: {
    x: number;
    z: number;
    w: number;
    d: number;
    y0: number;
    floors: number;
    floorH: number;
    slab: ColorRepresentation;
    litShare?: number;
    rotY?: number;
  },
): void {
  const lit = o.litShare ?? 0.7;
  const segment = 2.2;
  for (let f = 0; f < o.floors; f++) {
    const y = o.y0 + f * o.floorH;
    parts.box('solid', o.w + 0.12, o.floorH * 0.26, o.d + 0.12, o.x, y, o.z, o.slab, o.rotY);
    // Each face split into a few segments so windows light up unevenly.
    for (const [fw, fd, ox, oz] of [
      [o.w, 0, 0, o.d / 2],
      [o.w, 0, 0, -o.d / 2],
      [0, o.d, o.w / 2, 0],
      [0, o.d, -o.w / 2, 0],
    ] as const) {
      const along = fw || fd;
      const n = Math.max(1, Math.round(along / segment));
      for (let i = 0; i < n; i++) {
        const t = -along / 2 + (i + 0.5) * (along / n);
        const bw = fw ? along / n - 0.08 : 0.06;
        const bd = fd ? along / n - 0.08 : 0.06;
        let px = o.x + ox + (fw ? t : 0);
        let pz = o.z + oz + (fd ? t : 0);
        if (o.rotY) {
          const c = Math.cos(o.rotY);
          const s = Math.sin(o.rotY);
          const dx = px - o.x;
          const dz = pz - o.z;
          px = o.x + dx * c + dz * s;
          pz = o.z - dx * s + dz * c;
        }
        parts.box(
          'window',
          bw,
          o.floorH * 0.72,
          bd,
          px,
          y + o.floorH * 0.26,
          pz,
          windowTone(random, lit),
          o.rotY,
        );
      }
    }
  }
}

function door(
  parts: PartBuilder,
  x: number,
  z: number,
  w = 0.9,
  h = 1.7,
  color: ColorRepresentation = WOOD,
): void {
  parts.box('solid', w + 0.24, h + 0.14, 0.1, x, 0, z, TRIM);
  parts.box('solid', w, h, 0.14, x, 0, z + 0.02, color);
  parts.sphere('glow', 0.06, x + w * 0.32, h * 0.5, z + 0.12, '#ffd38a');
}

function rooftopGear(
  parts: PartBuilder,
  random: () => number,
  x: number,
  z: number,
  w: number,
  d: number,
  y: number,
  amount: number,
): void {
  for (let i = 0; i < amount; i++) {
    const bw = between(random, 0.8, 1.8);
    const bd = between(random, 0.8, 1.6);
    const px = x + between(random, -w / 2 + bw, w / 2 - bw);
    const pz = z + between(random, -d / 2 + bd, d / 2 - bd);
    parts.box(
      'solid',
      bw,
      between(random, 0.5, 1.1),
      bd,
      px,
      y,
      pz,
      pick(random, ['#9aa1a8', '#b4b9bd', '#8b9298']),
    );
    if (random() < 0.4) parts.cylinder('solid', 0.3, 0.3, 0.12, px, y + 1.1, pz, '#6c737a', 10);
  }
}

// ---------------------------------------------------------------- tiny house

function tinyHouse(parts: PartBuilder, ctx: TierContext): BuildingShape {
  const { random, accent } = ctx;
  const s = 0.92 + ctx.progress * 0.16;
  const w = 5.2 * s;
  const d = 4.4 * s;
  const h = 2.5;
  const cz = -1.6;
  const wall = pick(random, WALLS);
  const roof = shade(accent, -0.15);

  parts.box('solid', w + 0.5, 0.35, d + 0.5, 0, 0, cz, STONE);
  parts.box('solid', w, h, d, 0, 0.35, cz, wall);
  // Corner trims.
  for (const sx of [-1, 1])
    for (const sz of [-1, 1])
      parts.box('solid', 0.18, h, 0.18, (sx * w) / 2, 0.35, cz + (sz * d) / 2, TRIM);
  const ridge = random() < 0.5 ? 'x' : 'z';
  parts.gable(w + 0.7, 1.8, d + 0.7, 0, 0.35 + h, cz, roof, ridge);
  // Chimney.
  const cx = (random() < 0.5 ? -1 : 1) * w * 0.28;
  parts.box('solid', 0.55, 1.9, 0.55, cx, 0.35 + h + 0.3, cz - d * 0.15, '#a4614b');
  parts.box('solid', 0.7, 0.14, 0.7, cx, 0.35 + h + 2.2, cz - d * 0.15, '#7c4a3a');

  door(parts, -w * 0.18, cz + d / 2 + 0.02, 0.85, 1.75, shade(accent, -0.35));
  parts.box('solid', 1.4, 0.08, 0.9, -w * 0.18, 2.4, cz + d / 2 + 0.45, roof); // tiny awning
  punchedWindows(parts, random, {
    x: 0,
    z: cz,
    w,
    d,
    y0: 0.35,
    floors: 1,
    floorH: h,
    winW: 0.85,
    winH: 0.95,
    gap: 1.3,
    faces: ['back', 'left', 'right'],
    frame: TRIM,
  });
  parts.box('window', 0.95, 0.95, 0.08, w * 0.22, 1.15, cz + d / 2 + 0.03, windowTone(random, 0.8));
  parts.box('solid', 1.15, 0.08, 0.18, w * 0.22, 1.07, cz + d / 2 + 0.05, TRIM);
  // Flower box under the front window.
  parts.box('solid', 1.0, 0.22, 0.3, w * 0.22, 0.85, cz + d / 2 + 0.16, WOOD);
  for (let i = 0; i < 4; i++)
    parts.sphere(
      'solid',
      0.12,
      w * 0.22 - 0.36 + i * 0.24,
      1.12,
      cz + d / 2 + 0.18,
      pick(random, ['#e85d75', '#f6c445', '#ffffff']),
    );
  // Path stones and a picket fence at the back.
  for (let i = 0; i < 4; i++)
    parts.add('solid', new CylinderGeometry(0.32, 0.32, 0.06, 7), '#cfc8bb', {
      x: -w * 0.18 + (random() - 0.5) * 0.3,
      y: 0.27,
      z: cz + d / 2 + 0.9 + i * 0.75,
    });
  for (let x = -6.6; x <= 6.61; x += 0.6) parts.box('solid', 0.12, 0.7, 0.08, x, 0.24, -6.7, TRIM);
  parts.box('solid', 13.4, 0.08, 0.06, 0, 0.7, -6.7, TRIM);
  // Mailbox and a garden tree.
  parts.cylinder('solid', 0.05, 0.05, 0.9, w * 0.5 + 1.2, 0.24, 2.2, WOOD, 5);
  parts.box('solid', 0.32, 0.26, 0.5, w * 0.5 + 1.2, 1.1, 2.2, accent);
  parts.tree(-w / 2 - 1.8, cz - 0.6, 0.85, pick(random, FOLIAGE), 0.24);
  if (ctx.progress > 0.55)
    parts.tree(w / 2 + 1.6, cz - 1.8, 0.7, pick(random, FOLIAGE), 0.24, 'cone');
  return { height: 0.35 + h + 1.8, cx: 0, cz, w: w + 0.7, d: d + 0.7, topY: 0.35 + h + 1.8 };
}

// --------------------------------------------------------------- middle house

function middleHouse(parts: PartBuilder, ctx: TierContext): BuildingShape {
  const { random, accent } = ctx;
  const w = 7.2 + ctx.progress * 0.8;
  const d = 5.6;
  const fh = 2.5;
  const cz = -1.4;
  const wall = pick(random, WALLS);
  const roof = shade(accent, -0.25);
  const mirror = random() < 0.5 ? -1 : 1;

  parts.box('solid', w + 0.4, 0.35, d + 0.4, 0, 0, cz, STONE);
  parts.box('solid', w, fh * 2, d, 0, 0.35, cz, wall);
  // A band of accent siding on the upper floor.
  parts.box('solid', w + 0.06, fh - 0.2, d + 0.06, 0, 0.35 + fh + 0.1, cz, shade(accent, 0.55));
  parts.box('solid', w + 0.12, 0.14, d + 0.12, 0, 0.35 + fh, cz, TRIM);
  parts.gable(w + 0.8, 2.3, d + 0.8, 0, 0.35 + fh * 2, cz, roof, 'x');
  // Dormer.
  parts.box('solid', 1.4, 1.0, 1.2, mirror * w * 0.22, 0.35 + fh * 2 + 0.2, cz + d / 2 - 0.4, wall);
  parts.gable(1.7, 0.7, 1.5, mirror * w * 0.22, 0.35 + fh * 2 + 1.2, cz + d / 2 - 0.4, roof, 'z');
  parts.box(
    'window',
    0.7,
    0.6,
    0.06,
    mirror * w * 0.22,
    0.35 + fh * 2 + 0.38,
    cz + d / 2 + 0.22,
    windowTone(random, 0.7),
  );

  // Garage wing.
  const gx = mirror * (w / 2 + 1.9);
  parts.box('solid', 3.8, 2.6, 4.6, gx, 0.35, cz + 0.5, wall);
  parts.gable(4.3, 1.3, 5.0, gx, 2.95, cz + 0.5, roof, 'z');
  parts.box('solid', 2.9, 2.0, 0.1, gx, 0.35, cz + 2.85, '#d9dde0');
  for (let i = 0; i < 4; i++)
    parts.box('solid', 2.9, 0.04, 0.12, gx, 0.6 + i * 0.48, cz + 2.86, '#b9bfc4');
  parts.box('solid', 3.2, 0.06, 4.2, gx, 0.22, cz + 5.0, '#a9a49b'); // driveway

  // Porch: deck, two columns and a little roof.
  const px = -mirror * w * 0.18;
  parts.box('solid', 3.0, 0.3, 1.6, px, 0.24, cz + d / 2 + 0.8, '#a88768');
  for (const sx of [-1, 1])
    parts.cylinder('solid', 0.12, 0.12, 2.3, px + sx * 1.3, 0.54, cz + d / 2 + 1.45, TRIM, 8);
  parts.box('solid', 3.3, 0.16, 1.9, px, 2.84, cz + d / 2 + 0.8, roof);
  door(parts, px, cz + d / 2 + 0.02, 1.0, 2.0, shade(accent, -0.4));

  punchedWindows(parts, random, {
    x: 0,
    z: cz,
    w,
    d,
    y0: 0.35,
    floors: 2,
    floorH: fh,
    winW: 1.0,
    winH: 1.2,
    gap: 1.0,
    faces: ['back', 'left', 'right'],
    frame: TRIM,
  });
  punchedWindows(parts, random, {
    x: 0,
    z: cz,
    w,
    d,
    y0: 0.35 + fh,
    floors: 1,
    floorH: fh,
    winW: 1.0,
    winH: 1.2,
    gap: 1.0,
    faces: ['front'],
    frame: TRIM,
  });
  parts.box(
    'window',
    1.3,
    1.3,
    0.08,
    mirror * w * 0.25,
    0.95,
    cz + d / 2 + 0.03,
    windowTone(random, 0.8),
  );
  // Small balcony upstairs.
  parts.box('solid', 2.2, 0.14, 0.9, mirror * w * 0.25, 0.35 + fh, cz + d / 2 + 0.45, TRIM);
  parts.box('solid', 2.2, 0.6, 0.06, mirror * w * 0.25, 0.49 + fh, cz + d / 2 + 0.88, TRIM);

  // Hedge along the back, garden trees.
  parts.box('solid', 13, 0.9, 0.8, 0, 0.24, -6.5, HEDGE);
  parts.tree(-mirror * (w / 2 + 1.2), cz - 2.0, 1.0, pick(random, FOLIAGE), 0.24);
  parts.tree(-mirror * (w / 2 + 2.6), cz + 0.6, 0.75, pick(random, FOLIAGE), 0.24, 'slim');
  return {
    height: 0.35 + fh * 2 + 2.3,
    cx: 0,
    cz,
    w: w + 4,
    d: d + 0.8,
    topY: 0.35 + fh * 2 + 2.3,
  };
}

// --------------------------------------------------------------------- mansion

function mansion(parts: PartBuilder, ctx: TierContext): BuildingShape {
  const { random, accent } = ctx;
  const floors = ctx.progress > 0.5 ? 3 : 2;
  const fh = 2.6;
  const w = 7;
  const d = 6;
  const cz = -1.2;
  const wall = pick(random, ['#f4efe6', '#efe6d8', '#e9e4dc', '#f2ebe0']);
  const roof = shade(accent, -0.45);
  const base = 0.5;

  // Raised plinth with steps.
  parts.box('solid', 13.2, base, 7.0, 0, 0, cz, STONE);
  for (let i = 0; i < 3; i++)
    parts.box('solid', 3.2 - i * 0.3, 0.17, 0.4, 0, i * 0.17, cz + 3.5 + 0.6 - i * 0.4, '#cfc8bb');

  // Central volume.
  const ch = fh * floors;
  parts.box('solid', w, ch, d, 0, base, cz, wall);
  parts.box('solid', w + 0.3, 0.3, d + 0.3, 0, base + ch, cz, TRIM); // cornice
  parts.gable(w + 0.6, 2.2, d + 0.6, 0, base + ch + 0.3, cz, roof, 'x');
  // Wings.
  for (const sx of [-1, 1]) {
    const wx = sx * (w / 2 + 1.55);
    const wh = fh * (floors - 1) + 0.6;
    parts.box('solid', 3.1, wh, d - 1, wx, base, cz - 0.3, wall);
    parts.box('solid', 3.4, 0.24, d - 0.7, wx, base + wh, cz - 0.3, TRIM);
    parts.gable(3.4, 1.4, d - 0.7, wx, base + wh + 0.24, cz - 0.3, roof, 'z');
    punchedWindows(parts, random, {
      x: wx,
      z: cz - 0.3,
      w: 3.1,
      d: d - 1,
      y0: base,
      floors: floors - 1,
      floorH: fh,
      winW: 0.9,
      winH: 1.5,
      gap: 0.6,
      faces: ['front', sx < 0 ? 'left' : 'right'],
      frame: TRIM,
    });
    // Chimneys.
    parts.box('solid', 0.6, 2.2, 0.6, sx * (w / 2 - 0.7), base + ch, cz - 1.5, '#b7a99a');
  }
  // Portico: four columns, entablature, pediment in the accent's dark tone.
  const pz = cz + d / 2 + 1.1;
  parts.box('solid', 4.6, 0.2, 2.4, 0, base, pz - 0.2, '#ddd6c8');
  for (const x of [-1.8, -0.6, 0.6, 1.8]) {
    parts.cylinder('solid', 0.2, 0.24, ch - 0.6, x, base + 0.2, pz + 0.7, TRIM, 12);
    parts.box('solid', 0.55, 0.16, 0.55, x, base + ch - 0.4, pz + 0.7, TRIM);
  }
  parts.box('solid', 4.8, 0.5, 2.6, 0, base + ch - 0.24, pz - 0.15, TRIM);
  parts.gable(4.8, 1.2, 2.6, 0, base + ch + 0.26, pz - 0.15, shade(accent, -0.2), 'z');
  door(parts, 0, cz + d / 2 + 0.02, 1.4, 2.4, shade(accent, -0.5));
  parts.sphere('glow', 0.22, 0, base + ch - 0.9, pz + 0.2, '#ffd9a0'); // lantern

  punchedWindows(parts, random, {
    x: 0,
    z: cz,
    w,
    d,
    y0: base,
    floors,
    floorH: fh,
    winW: 1.0,
    winH: 1.7,
    gap: 0.7,
    faces: ['back', 'left', 'right'],
    frame: TRIM,
  });
  punchedWindows(parts, random, {
    x: 0,
    z: cz,
    w,
    d,
    y0: base + fh,
    floors: floors - 1,
    floorH: fh,
    winW: 1.0,
    winH: 1.7,
    gap: 0.7,
    faces: ['front'],
    frame: TRIM,
  });

  // Pool and deck behind the house.
  parts.box('solid', 9.0, 0.1, 2.8, 0, 0.24, -5.6, '#e3dccd');
  parts.box('water', 7.4, 0.08, 1.8, 0, 0.3, -5.6, '#ffffff');
  // Topiary.
  for (const sx of [-1, 1]) {
    parts.cylinder('solid', 0.35, 0.4, 0.5, sx * 3.0, 0.24, pz + 1.2, '#c7bfb1', 8);
    parts.sphere('solid', 0.6, sx * 3.0, 1.15, pz + 1.2, HEDGE, 1);
    parts.tree(sx * 6.0, cz - 3.0, 1.1, pick(random, FOLIAGE), 0.24, 'cone');
  }
  return { height: base + ch + 2.5, cx: 0, cz, w: 13.2, d: 7, topY: base + ch + 2.5 };
}

// ------------------------------------------------------------- office building

function officeBuilding(parts: PartBuilder, ctx: TierContext): BuildingShape {
  const { random, accent } = ctx;
  const floors = 5 + Math.round(ctx.progress * 7);
  const fh = 1.25;
  const w = 10;
  const d = 8.6;
  const cz = -1.4;
  const body = pick(random, CONCRETE);
  const lobbyH = 2.4;

  // Lobby: recessed glass with columns and an accent canopy.
  parts.box('glass', w - 0.8, lobbyH, d - 0.8, 0, 0.24, cz, '#ffffff');
  for (let i = 0; i < 6; i++) {
    const x = -w / 2 + 0.3 + i * ((w - 0.6) / 5);
    parts.box('solid', 0.4, lobbyH, 0.4, x, 0.24, cz + d / 2 - 0.2, body);
    parts.box('solid', 0.4, lobbyH, 0.4, x, 0.24, cz - d / 2 + 0.2, body);
  }
  parts.box('solid', 4.2, 0.22, 1.8, 0, lobbyH - 0.1, cz + d / 2 + 0.7, accent);
  parts.box(
    'glow',
    3.2,
    0.12,
    0.08,
    0,
    lobbyH - 0.05,
    cz + d / 2 + 1.62,
    accent.clone().offsetHSL(0, 0.1, 0.15),
  );
  for (const sx of [-1, 1])
    parts.cylinder(
      'solid',
      0.07,
      0.07,
      lobbyH - 0.1,
      sx * 1.9,
      0.24,
      cz + d / 2 + 1.45,
      DARK_METAL,
      6,
    );

  // Office floors.
  const y0 = 0.24 + lobbyH;
  parts.box('solid', w, floors * fh, d, 0, y0, cz, body);
  punchedWindows(parts, random, {
    x: 0,
    z: cz,
    w,
    d,
    y0,
    floors,
    floorH: fh,
    winW: 1.25,
    winH: 0.85,
    gap: 0.42,
    litShare: 0.66,
  });
  // Vertical accent fins on the corners.
  for (const sx of [-1, 1])
    for (const sz of [-1, 1])
      parts.box(
        'solid',
        0.35,
        floors * fh + 0.6,
        0.35,
        (sx * w) / 2,
        y0,
        cz + (sz * d) / 2,
        shade(accent, -0.3),
      );

  // Parapet and roof.
  const top = y0 + floors * fh;
  parts.box('solid', w + 0.2, 0.55, d + 0.2, 0, top, cz, shade(body, -0.12));
  parts.box('solid', w - 0.6, 0.6, d - 0.6, 0, top + 0.05, cz, '#8f969c');
  rooftopGear(
    parts,
    random,
    0,
    cz,
    w - 1.5,
    d - 1.5,
    top + 0.65,
    2 + Math.min(4, Math.floor(ctx.contributors / 4)),
  );
  // Water tank on legs.
  const tx = -w * 0.28;
  for (const sx of [-1, 1])
    for (const sz of [-1, 1])
      parts.cylinder(
        'solid',
        0.05,
        0.05,
        1.1,
        tx + sx * 0.5,
        top + 0.65,
        cz - 1.6 + sz * 0.5,
        '#5b4a3e',
        4,
      );
  parts.cylinder('solid', 0.75, 0.75, 1.3, tx, top + 1.75, cz - 1.6, '#8a6a52', 12);
  parts.add('solid', new ConeGeometry(0.85, 0.5, 12), '#5d4738', {
    x: tx,
    y: top + 3.3,
    z: cz - 1.6,
  });
  // Rooftop sign in the accent color, lit at night.
  parts.box('solid', 3.6, 0.9, 0.12, w * 0.15, top + 0.6, cz + d / 2 - 0.4, DARK_METAL);
  parts.box(
    'glow',
    3.3,
    0.6,
    0.06,
    w * 0.15,
    top + 0.75,
    cz + d / 2 - 0.3,
    accent.clone().offsetHSL(0, 0.15, 0.12),
  );

  // Bike rack and planters at the entrance.
  parts.box('solid', 1.2, 0.6, 1.2, -w / 2 + 1.2, 0.24, cz + d / 2 + 1.6, '#9c9286');
  parts.sphere('solid', 0.65, -w / 2 + 1.2, 1.15, cz + d / 2 + 1.6, HEDGE, 1);
  parts.box('solid', 1.2, 0.6, 1.2, w / 2 - 1.2, 0.24, cz + d / 2 + 1.6, '#9c9286');
  parts.sphere('solid', 0.65, w / 2 - 1.2, 1.15, cz + d / 2 + 1.6, HEDGE, 1);
  return { height: top + 3.5, cx: 0, cz, w, d, topY: top + 0.6 };
}

// ------------------------------------------------------------ corporate tower

function corporateTower(parts: PartBuilder, ctx: TierContext): BuildingShape {
  const { random, accent } = ctx;
  const floors = 16 + Math.round(ctx.progress * 14);
  const fh = 1.15;
  const cz = -1.2;
  const slab = shade(accent, -0.55);
  const podiumH = 3.6;

  // Podium: glass base, solid band, planted roof.
  parts.box('solid', 12.4, 0.3, 10, 0, 0.24, cz, '#bfc3c4');
  parts.box('glass', 11.6, podiumH - 1.1, 9.2, 0, 0.54, cz, '#ffffff');
  parts.box('solid', 12.0, 1.1, 9.6, 0, podiumH - 0.56, cz, '#d7d9d8');
  parts.box(
    'glow',
    12.04,
    0.14,
    9.64,
    0,
    podiumH - 0.1,
    cz,
    accent.clone().offsetHSL(0, 0.2, 0.15),
  );
  for (let i = 0; i < 5; i++)
    parts.tree(-5 + i * 2.5, cz - 3.8, 0.55, pick(random, FOLIAGE), podiumH + 0.54, 'round');
  // Revolving door and canopy.
  parts.cylinder('glass', 0.9, 0.9, 2.2, 0, 0.54, cz + 4.7, '#ffffff', 16);
  parts.box('solid', 5, 0.2, 2.2, 0, 2.9, cz + 5.4, slab);

  // Shaft with a setback at about two thirds.
  const y0 = podiumH + 0.54;
  const lower = Math.round(floors * 0.66);
  const upper = floors - lower;
  bandedFacade(parts, random, {
    x: 0,
    z: cz,
    w: 8.2,
    d: 7.4,
    y0,
    floors: lower,
    floorH: fh,
    slab,
    litShare: 0.7,
  });
  parts.box('solid', 8.0, lower * fh, 7.2, 0, y0, cz, '#4b5560'); // core behind the glass
  const y1 = y0 + lower * fh;
  parts.box('solid', 8.6, 0.5, 7.8, 0, y1, cz, slab);
  bandedFacade(parts, random, {
    x: 0,
    z: cz,
    w: 6.6,
    d: 6.0,
    y0: y1 + 0.5,
    floors: upper,
    floorH: fh,
    slab,
    litShare: 0.75,
  });
  parts.box('solid', 6.4, upper * fh, 5.8, 0, y1 + 0.5, cz, '#4b5560');
  // Vertical fins up the corners.
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      parts.box('solid', 0.3, lower * fh, 0.3, sx * 4.15, y0, cz + sz * 3.75, '#e4e7ea');
      parts.box('solid', 0.26, upper * fh, 0.26, sx * 3.35, y1 + 0.5, cz + sz * 3.05, '#e4e7ea');
    }

  // Crown: tapered top, glowing ring, mast.
  const y2 = y1 + 0.5 + upper * fh;
  parts.box('solid', 6.8, 0.6, 6.2, 0, y2, cz, slab);
  parts.add('solid', new CylinderGeometry(2.3, 3.8, 2.6, 4), '#dfe3e6', {
    x: 0,
    y: y2 + 1.9,
    z: cz,
    rotY: Math.PI / 4,
  });
  parts.box('glow', 7.0, 0.22, 6.4, 0, y2 + 0.6, cz, accent.clone().offsetHSL(0, 0.25, 0.18));
  parts.cylinder('solid', 0.12, 0.2, 5.5, 0, y2 + 3.2, cz, '#c8ccd0', 6);
  parts.sphere('glow', 0.24, 0, y2 + 8.8, cz, '#ff5a4f');
  return { height: y2 + 9, cx: 0, cz, w: 12.4, d: 10, topY: y2 + 3.2 };
}

// --------------------------------------------------------------- megacorp HQ

function megacorpHq(parts: PartBuilder, ctx: TierContext): BuildingShape {
  const { random, accent } = ctx;
  const floors = 34 + Math.round(ctx.progress * 14);
  const fh = 1.05;
  const cz = -1.0;
  const slab = shade(accent, -0.6);
  const glowAccent = accent.clone().offsetHSL(0, 0.3, 0.2);
  const podiumH = 4.4;

  // Monumental podium with a glass atrium and a glowing band.
  parts.box('solid', 13.6, 0.4, 11.6, 0, 0.24, cz, '#c4c7c8');
  parts.box('solid', 13.0, podiumH, 11.0, 0, 0.64, cz, '#e1e3e2');
  parts.box('glass', 6.0, podiumH + 1.6, 3.0, 0, 0.64, cz + 4.6, '#ffffff');
  parts.box('glow', 13.04, 0.2, 11.04, 0, podiumH * 0.62, cz, glowAccent);
  punchedWindows(parts, random, {
    x: 0,
    z: cz,
    w: 13.0,
    d: 11.0,
    y0: 0.64,
    floors: 3,
    floorH: podiumH / 3,
    winW: 1.6,
    winH: 0.9,
    gap: 0.5,
    faces: ['left', 'right', 'back'],
  });
  // Roof garden on the podium.
  parts.box('solid', 12, 0.3, 4, 0, podiumH + 0.64, cz - 3.4, '#7da36a');
  for (let i = 0; i < 6; i++)
    parts.tree(
      -5 + i * 2,
      cz - 3.6 + (i % 2) * 0.8,
      0.5,
      pick(random, FOLIAGE),
      podiumH + 0.94,
      i % 2 ? 'cone' : 'round',
    );

  // Main tower: floors turn a little each level, so the tower twists.
  const y0 = podiumH + 0.64;
  const twist = 0.55 / floors;
  const mx = -2.2;
  const mz = cz - 0.3;
  for (let f = 0; f < floors; f++) {
    const taper = 1 - (f / floors) * 0.22;
    const rot = f * twist;
    bandedFacade(parts, random, {
      x: mx,
      z: mz,
      w: 6.6 * taper,
      d: 6.6 * taper,
      y0: y0 + f * fh,
      floors: 1,
      floorH: fh,
      slab,
      litShare: 0.74,
      rotY: rot,
    });
    parts.add('solid', new BoxGeometry(6.4 * taper, fh, 6.4 * taper), '#3c4652', {
      x: mx,
      y: y0 + f * fh + fh / 2,
      z: mz,
      rotY: rot,
    });
    if (f % 10 === 9)
      parts.add('glow', new BoxGeometry(6.9 * taper, 0.16, 6.9 * taper), glowAccent, {
        x: mx,
        y: y0 + (f + 1) * fh,
        z: mz,
        rotY: rot,
      });
  }
  const top = y0 + floors * fh;
  // Spire with a glowing tip.
  parts.add('solid', new CylinderGeometry(0.1, 1.6, 8, 8), '#dfe3e6', { x: mx, y: top + 4, z: mz });
  parts.sphere('glow', 0.4, mx, top + 8.3, mz, glowAccent);
  parts.add('glow', new TorusGeometry(2.4, 0.12, 6, 32), glowAccent, {
    x: mx,
    y: top + 0.4,
    z: mz,
    rotX: Math.PI / 2,
  });

  // Second, shorter tower and a sky bridge between them.
  const sx = 3.6;
  const sz = cz - 1.2;
  const secondFloors = Math.round(floors * 0.62);
  bandedFacade(parts, random, {
    x: sx,
    z: sz,
    w: 4.4,
    d: 4.4,
    y0,
    floors: secondFloors,
    floorH: fh,
    slab,
    litShare: 0.68,
  });
  parts.box('solid', 4.2, secondFloors * fh, 4.2, sx, y0, sz, '#3c4652');
  const sTop = y0 + secondFloors * fh;
  parts.box('solid', 4.8, 0.5, 4.8, sx, sTop, sz, slab);
  parts.cylinder('solid', 1.2, 1.2, 0.2, sx, sTop + 0.5, sz, '#5d656d', 16); // helipad
  parts.add('glow', new TorusGeometry(1.0, 0.06, 4, 24), '#f5f7fa', {
    x: sx,
    y: sTop + 0.72,
    z: sz,
    rotX: Math.PI / 2,
  });
  const bridgeY = y0 + Math.round(secondFloors * 0.7) * fh;
  parts.box('glass', 2.6, 1.6, 2.0, (mx + sx) / 2 + 0.7, bridgeY, (mz + sz) / 2, '#ffffff');
  parts.box('solid', 2.8, 0.2, 2.2, (mx + sx) / 2 + 0.7, bridgeY - 0.2, (mz + sz) / 2, slab);
  parts.box('glow', 2.8, 0.08, 2.24, (mx + sx) / 2 + 0.7, bridgeY + 1.6, (mz + sz) / 2, glowAccent);

  // Plaza logo: a glowing monolith at the entrance.
  parts.box('solid', 1.6, 2.4, 0.5, 4.6, 0.64, cz + 5.0, DARK_METAL);
  parts.box('glow', 1.2, 1.2, 0.06, 4.6, 1.4, cz + 5.27, glowAccent);
  return { height: top + 8.6, cx: mx, cz: mz, w: 13.6, d: 11.6, topY: top + 1 };
}

const BUILDERS: Readonly<Record<Tier, (parts: PartBuilder, ctx: TierContext) => BuildingShape>> = {
  tiny_house: tinyHouse,
  middle_house: middleHouse,
  mansion,
  office_building: officeBuilding,
  corporate_tower: corporateTower,
  megacorp_hq: megacorpHq,
};

/** Draws a repository's building into `parts`. Deterministic for the same input. */
export function buildTier(tier: Tier, parts: PartBuilder, ctx: TierContext): BuildingShape {
  return BUILDERS[tier](parts, ctx);
}

/** Paving of the lot: lawn for homes, stone for commercial tiers. */
export function lotSurface(tier: Tier): { ground: string; residential: boolean } {
  const residential = tier === 'tiny_house' || tier === 'middle_house' || tier === 'mansion';
  return { ground: residential ? '#93bd78' : '#cfcac0', residential };
}
