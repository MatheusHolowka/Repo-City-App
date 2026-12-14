import { Color, Group, type ColorRepresentation, type Material } from 'three';
import {
  BLOCK,
  LOT,
  PAD_TOP,
  PartBuilder,
  SIDEWALK_TOP,
  pick,
  shade,
  type Slot,
} from './geometry-kit';
import type { InteriorPlan, RoomKind } from './interior-plan';

/**
 * The inside of a building as an exploded dollhouse: one open tray per floor,
 * two back walls, the front cut away. Built only while someone looks at it.
 */

/** Tray side; the lot pad is 14. */
const TRAY = 12;
const HALF = TRAY / 2;
const SLAB = 0.35;
const WALL_H = 3.2;
/** Floor to floor: more than a wall, so the camera sees into every tray. */
export const FLOOR_GAP = 7.4;

const C = {
  wood: '#a9794f',
  woodDark: '#6f4b33',
  woodLight: '#d2b48c',
  white: '#f3f0e8',
  metal: '#59626e',
  dark: '#232a33',
  screenOff: '#1b222b',
  cardboard: '#c49a62',
  gold: '#d9b04c',
  terracotta: '#b8674a',
  leaf: '#4f8a45',
  leafLight: '#6fae57',
  skin: ['#f1c9a5', '#d9a57b', '#a8714a', '#7b4f32', '#f4d8c0'],
  shirts: ['#3f6fb5', '#c8553d', '#2f8f83', '#8a5fb0', '#e0a43a', '#4d5a6a', '#d16b8f'],
  books: ['#9c3d33', '#2f5e8c', '#3f7a4f', '#c18f2e', '#5b4a7a', '#8a8f96', '#b3542e'],
  notes: ['#ffe066', '#ff9fb4', '#9be38f', '#8fd3ff'],
};

const FLOORS: Record<RoomKind, ColorRepresentation> = {
  studio: '#c8a27a',
  living: '#b98d62',
  homeOffice: '#a9835f',
  dining: '#d9d2c4',
  library: '#8f6748',
  lobby: '#e4e0d8',
  lounge: '#c9b8a6',
  openOffice: '#9aa3ab',
  meeting: '#aab3bb',
  serverRoom: '#c9ced4',
  auditorium: '#7d3f3a',
  trophyHall: '#e9e3d6',
};

interface Room {
  kind: RoomKind;
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  /** Floor top. */
  y: number;
  /** Has the side wall at x = -HALF (a left room). */
  wallX: boolean;
}

/** What is still to be placed; rooms take from it in floor order. */
interface Budget {
  desks: number;
  people: number;
  books: number;
  plants: number;
  racks: number;
  trophies: number;
  stickyNotes: number;
  boxes: number;
}

interface Ctx {
  p: PartBuilder;
  random: () => number;
  accent: Color;
  /** Somebody is working: screens and lamps on. */
  lit: boolean;
  monitors: 1 | 2 | 3;
  left: Budget;
  /** Desk capacity of the open-plan rooms still to furnish: desks are shared by capacity. */
  officeCapacityLeft: number;
}

function take(left: Budget, key: keyof Budget, max: number): number {
  const n = Math.max(0, Math.min(left[key], max));
  left[key] -= n;
  return n;
}

/** Places parts around (cx, cz), turned by `rot` (0: the front faces +z). */
function frame(ctx: Ctx, cx: number, y: number, cz: number, rot = 0) {
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  const at = (dx: number, dz: number) => [cx + dx * c + dz * s, cz - dx * s + dz * c] as const;
  return {
    box(
      slot: Slot,
      w: number,
      h: number,
      d: number,
      dx: number,
      dy: number,
      dz: number,
      color: ColorRepresentation,
    ) {
      const [x, z] = at(dx, dz);
      ctx.p.box(slot, w, h, d, x, y + dy, z, color, rot);
    },
    cyl(
      rTop: number,
      rBottom: number,
      h: number,
      dx: number,
      dy: number,
      dz: number,
      color: ColorRepresentation,
      slot: Slot = 'solid',
    ) {
      const [x, z] = at(dx, dz);
      ctx.p.cylinder(slot, rTop, rBottom, h, x, y + dy, z, color, 10);
    },
    ball(
      r: number,
      dx: number,
      dy: number,
      dz: number,
      color: ColorRepresentation,
      slot: Slot = 'solid',
    ) {
      const [x, z] = at(dx, dz);
      ctx.p.smoothSphere(slot, r, x, y + dy, z, color);
    },
  };
}

// ------------------------------------------------------------------ furniture

function person(ctx: Ctx, x: number, y: number, z: number, rot: number, seated: boolean): void {
  const f = frame(ctx, x, y, z, rot);
  const shirt = pick(ctx.random, C.shirts);
  const skin = pick(ctx.random, C.skin);
  const hip = seated ? 0.47 : 0.85;
  if (seated) {
    f.box('solid', 0.34, 0.14, 0.42, 0, hip - 0.04, 0.12, '#38424f');
    f.box('solid', 0.3, 0.42, 0.12, 0, 0.05, 0.32, '#38424f');
  } else {
    f.box('solid', 0.32, hip, 0.18, 0, 0, 0, '#38424f');
  }
  f.cyl(0.17, 0.2, 0.55, 0, hip + 0.08, 0, shirt);
  f.ball(0.15, 0, hip + 0.8, 0, skin);
  f.ball(
    0.155,
    0,
    hip + 0.86,
    -0.03,
    pick(ctx.random, ['#2b1d14', '#4a3222', '#1a1a1a', '#8a6a3c']),
  );
}

function chair(
  ctx: Ctx,
  x: number,
  y: number,
  z: number,
  rot: number,
  color: ColorRepresentation,
): void {
  const f = frame(ctx, x, y, z, rot);
  f.cyl(0.04, 0.04, 0.4, 0, 0, 0, C.metal);
  f.box('solid', 0.48, 0.08, 0.46, 0, 0.4, 0, color);
  f.box('solid', 0.46, 0.5, 0.07, 0, 0.48, 0.22, color);
}

/** A desk facing -z (its user sits on the +z side), with monitors and a chair. */
function desk(ctx: Ctx, x: number, y: number, z: number, rot: number, seated: boolean): void {
  const f = frame(ctx, x, y, z, rot);
  f.box('solid', 1.5, 0.06, 0.75, 0, 0.72, 0, C.white);
  f.box('solid', 0.06, 0.72, 0.68, -0.7, 0, 0, C.metal);
  f.box('solid', 0.06, 0.72, 0.68, 0.7, 0, 0, C.metal);
  const screen = ctx.lit ? shade(ctx.accent, 0.45) : C.screenOff;
  const n = ctx.monitors;
  for (let i = 0; i < n; i++) {
    const dx = (i - (n - 1) / 2) * 0.5;
    f.box('solid', 0.05, 0.2, 0.05, dx, 0.78, -0.24, C.dark);
    f.box('solid', 0.48, 0.32, 0.04, dx, 0.96, -0.25, C.dark);
    f.box(ctx.lit ? 'glow' : 'solid', 0.42, 0.26, 0.01, dx, 0.99, -0.225, screen);
  }
  f.box('solid', 0.42, 0.02, 0.14, 0, 0.78, 0.08, '#d9dde2'); // keyboard
  chair(ctx, ...at(offset(x, z, rot, 0, 0.62), y), rot, '#3d4652');
  if (seated) person(ctx, ...at(offset(x, z, rot, 0, 0.6), y), rot + Math.PI, true);
}

/** A floor point (x, z) at height y, in the (x, y, z) order the furniture takes. */
function at([x, z]: [number, number], y: number): [number, number, number] {
  return [x, y, z];
}

/** (dx, dz) in an item's frame, as world x, z. */
function offset(x: number, z: number, rot: number, dx: number, dz: number): [number, number] {
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  return [x + dx * c + dz * s, z - dx * s + dz * c];
}

function plant(ctx: Ctx, x: number, y: number, z: number, big = false): void {
  const k = big ? 1.5 : 1;
  ctx.p.cylinder('solid', 0.24 * k, 0.18 * k, 0.42 * k, x, y, z, C.terracotta, 8);
  ctx.p.sphere('solid', 0.4 * k, x, y + 0.75 * k, z, C.leaf, 1);
  ctx.p.sphere('solid', 0.28 * k, x + 0.18 * k, y + 1.05 * k, z - 0.1 * k, C.leafLight, 1);
}

function lamp(ctx: Ctx, x: number, y: number, z: number): void {
  ctx.p.cylinder('solid', 0.18, 0.2, 0.04, x, y, z, C.dark, 8);
  ctx.p.cylinder('solid', 0.025, 0.025, 1.5, x, y, z, C.dark, 6);
  ctx.p.cylinder(
    ctx.lit ? 'glow' : 'solid',
    0.16,
    0.26,
    0.3,
    x,
    y + 1.45,
    z,
    ctx.lit ? '#ffe2a8' : '#efe4cf',
    10,
  );
}

function rug(
  ctx: Ctx,
  x: number,
  y: number,
  z: number,
  w: number,
  d: number,
  color: ColorRepresentation,
): void {
  ctx.p.box('solid', w, 0.025, d, x, y, z, color);
}

/** A shelf against a wall (its back toward -z in its frame) with `books` books. */
function bookshelf(
  ctx: Ctx,
  x: number,
  y: number,
  z: number,
  rot: number,
  books: number,
  trophies = 0,
): void {
  const f = frame(ctx, x, y, z, rot);
  const w = 1.6;
  f.box('solid', 0.06, 2.0, 0.4, -w / 2, 0, 0, C.woodDark);
  f.box('solid', 0.06, 2.0, 0.4, w / 2, 0, 0, C.woodDark);
  f.box('solid', w, 2.0, 0.03, 0, 0, -0.19, shade(C.woodDark, -0.2));
  for (let s = 0; s <= 4; s++) f.box('solid', w, 0.04, 0.4, 0, s * 0.49, 0, C.woodDark);
  let placed = 0;
  for (let s = 0; s < 4 && placed < books; s++) {
    let cursor = -w / 2 + 0.1;
    for (let i = 0; i < 6 && placed < books; i++, placed++) {
      const h = 0.3 + ctx.random() * 0.12;
      const t = 0.12 + ctx.random() * 0.08;
      f.box('solid', t, h, 0.28, cursor + t / 2, s * 0.49 + 0.04, 0.02, pick(ctx.random, C.books));
      cursor += t + 0.08;
    }
  }
  for (let i = 0; i < trophies; i++)
    trophy(ctx, ...at(offset(x, z, rot, -0.5 + i * 0.5, 0), y + 1.98), 0.7);
}

function trophy(ctx: Ctx, x: number, y: number, z: number, k = 1): void {
  ctx.p.box('solid', 0.22 * k, 0.08 * k, 0.22 * k, x, y, z, C.woodDark);
  ctx.p.cylinder('solid', 0.03 * k, 0.05 * k, 0.16 * k, x, y + 0.08 * k, z, C.gold, 8);
  ctx.p.cylinder('solid', 0.16 * k, 0.07 * k, 0.24 * k, x, y + 0.24 * k, z, C.gold, 10);
}

function sofa(
  ctx: Ctx,
  x: number,
  y: number,
  z: number,
  rot: number,
  w: number,
  color: ColorRepresentation,
): void {
  const f = frame(ctx, x, y, z, rot);
  f.box('solid', w, 0.42, 0.9, 0, 0, 0, color);
  f.box('solid', w, 0.55, 0.22, 0, 0.42, -0.34, shade(color, -0.1));
  f.box('solid', 0.2, 0.62, 0.9, -w / 2 + 0.1, 0, 0, shade(color, -0.1));
  f.box('solid', 0.2, 0.62, 0.9, w / 2 - 0.1, 0, 0, shade(color, -0.1));
}

function tv(ctx: Ctx, x: number, y: number, z: number, rot: number): void {
  const f = frame(ctx, x, y, z, rot);
  f.box('solid', 1.8, 0.45, 0.45, 0, 0, 0, C.woodDark);
  f.box('solid', 1.6, 0.92, 0.06, 0, 0.6, -0.05, C.dark);
  f.box(
    ctx.lit ? 'glow' : 'solid',
    1.5,
    0.82,
    0.01,
    0,
    0.65,
    -0.015,
    ctx.lit ? shade(ctx.accent, 0.35) : C.screenOff,
  );
}

function table(
  ctx: Ctx,
  x: number,
  y: number,
  z: number,
  rot: number,
  w: number,
  d: number,
  seats: number,
  color: ColorRepresentation,
): void {
  const f = frame(ctx, x, y, z, rot);
  f.box('solid', w, 0.06, d, 0, 0.72, 0, color);
  for (const sx of [-1, 1])
    for (const sz of [-1, 1])
      f.box(
        'solid',
        0.07,
        0.72,
        0.07,
        sx * (w / 2 - 0.12),
        0,
        sz * (d / 2 - 0.12),
        shade(color, -0.25),
      );
  const perSide = Math.ceil(seats / 2);
  for (let i = 0; i < seats; i++) {
    const side = i % 2 === 0 ? 1 : -1;
    const slot = Math.floor(i / 2);
    const dx = (slot - (perSide - 1) / 2) * Math.min(0.75, (w - 0.3) / perSide);
    chair(
      ctx,
      ...at(offset(x, z, rot, dx, side * (d / 2 + 0.3)), y),
      rot + (side > 0 ? 0 : Math.PI),
      '#7a5d47',
    );
  }
}

/** A board on the wall behind (x, z), facing +z in its frame, with sticky notes. */
function whiteboard(
  ctx: Ctx,
  x: number,
  y: number,
  z: number,
  rot: number,
  notes: number,
  cork = false,
): void {
  const f = frame(ctx, x, y, z, rot);
  const w = cork ? 1.2 : 2.2;
  f.box('solid', w + 0.08, 1.08, 0.05, 0, 1.08, 0, C.metal);
  f.box('solid', w, 1.0, 0.06, 0, 1.12, 0.01, cork ? '#b98a5a' : '#fbfbf8');
  const cols = cork ? 4 : 6;
  for (let i = 0; i < notes; i++) {
    const cx = -w / 2 + 0.2 + (i % cols) * ((w - 0.3) / cols);
    const cy = 1.92 - Math.floor(i / cols) * 0.24;
    f.box(
      'solid',
      0.17,
      0.17,
      0.02,
      cx + (ctx.random() - 0.5) * 0.05,
      cy - 0.17,
      0.05,
      pick(ctx.random, C.notes),
    );
  }
}

function boxes(ctx: Ctx, x: number, y: number, z: number, count: number): void {
  for (let i = 0; i < count; i++) {
    const layer = Math.floor(i / 4);
    const k = i % 4;
    const bx = x - (k % 2) * 0.62 + (ctx.random() - 0.5) * 0.06;
    const bz = z - Math.floor(k / 2) * 0.62;
    ctx.p.box(
      'solid',
      0.56,
      0.42,
      0.56,
      bx,
      y + layer * 0.42,
      bz,
      shade(C.cardboard, (ctx.random() - 0.5) * 0.15),
      ctx.random() * 0.2,
    );
    ctx.p.box('solid', 0.57, 0.04, 0.12, bx, y + layer * 0.42 + 0.39, bz, '#d8c08f');
  }
}

function serverRack(ctx: Ctx, x: number, y: number, z: number, rot: number): void {
  const f = frame(ctx, x, y, z, rot);
  f.box('solid', 0.6, 2.0, 0.9, 0, 0, 0, '#1f2630');
  for (let i = 0; i < 8; i++) {
    const on = ctx.random() > 0.25;
    f.box(
      on ? 'glow' : 'solid',
      0.4,
      0.03,
      0.01,
      0,
      0.2 + i * 0.22,
      0.455,
      on ? (ctx.random() > 0.85 ? '#ffb347' : '#5dff9c') : '#2f3a44',
    );
  }
}

// ---------------------------------------------------------------------- rooms

/** Three benches of back-to-back desks across the room. */
function openOfficeCapacity(width: number): number {
  return 3 * 2 * Math.max(1, Math.floor((width - 1) / 1.65));
}

function deskGrid(ctx: Ctx, r: Room, count: number): void {
  const w = r.x1 - r.x0;
  const cols = Math.max(1, Math.floor((w - 1) / 1.65));
  const rows = [r.z0 + 2.6, r.z0 + 6.2, r.z0 + 9.8];
  let placed = 0;
  for (const rz of rows) {
    for (const side of [-1, 1]) {
      for (let c = 0; c < cols && placed < count; c++, placed++) {
        const x = r.x0 + 0.5 + 0.8 + c * 1.65;
        // Back to back: the screens meet in the middle of the bench.
        const z = rz + side * 0.42;
        const seated = take(ctx.left, 'people', 1) === 1;
        desk(ctx, x, r.y, z, side > 0 ? 0 : Math.PI, seated);
      }
    }
  }
}

function plantsIn(ctx: Ctx, r: Room, max: number): void {
  const spots: [number, number][] = [
    [r.x1 - 0.6, r.z0 + 0.6],
    [r.x0 + 0.6, r.z1 - 0.6],
    [r.x1 - 0.6, r.z1 - 0.6],
    [r.x0 + 0.6, r.z0 + 0.6],
  ];
  const n = take(ctx.left, 'plants', Math.min(max, spots.length));
  for (let i = 0; i < n; i++) plant(ctx, spots[i][0], r.y, spots[i][1], i === 0);
}

function furnish(ctx: Ctx, r: Room): void {
  const { x0, x1, z0, z1, y } = r;
  const cx = (x0 + x1) / 2;
  const w = x1 - x0;
  const wallX = x0 + 0.3;
  const back = z0 + 0.3;

  switch (r.kind) {
    case 'studio': {
      // Bed in the back corner, desk on the back wall, kitchen on the side wall.
      const bed = frame(ctx, x0 + 1.3, y, z0 + 1.7);
      bed.box('solid', 1.6, 0.35, 2.4, 0, 0, 0, C.woodDark);
      bed.box('solid', 1.5, 0.2, 2.3, 0, 0.35, 0, C.white);
      bed.box('solid', 1.52, 0.08, 1.4, 0, 0.55, 0.45, shade(ctx.accent, 0.1));
      bed.box('solid', 0.6, 0.15, 0.35, 0, 0.55, -0.85, C.white);
      desk(
        ctx,
        cx + 1.5,
        y,
        back + 0.45,
        0,
        take(ctx.left, 'desks', 1) === 1 && take(ctx.left, 'people', 1) === 1,
      );
      bookshelf(
        ctx,
        cx - 1.2,
        y,
        back + 0.2,
        0,
        take(ctx.left, 'books', 24),
        take(ctx.left, 'trophies', 3),
      );
      whiteboard(ctx, x1 - 1.4, y, back - 0.02, 0, take(ctx.left, 'stickyNotes', 12), true);
      const kitchen = frame(ctx, wallX + 0.35, y, z1 - 3, Math.PI / 2);
      kitchen.box('solid', 2.6, 0.9, 0.65, 0, 0, 0, C.white);
      kitchen.box('solid', 2.7, 0.05, 0.7, 0, 0.9, 0, '#55606b');
      kitchen.box('solid', 0.7, 1.9, 0.7, 1.75, 0, 0, '#dfe4e8');
      rug(ctx, cx + 1.2, y, z1 - 3.2, 3, 2.2, shade(ctx.accent, 0.35));
      sofa(ctx, cx + 1.2, y, z1 - 2.2, Math.PI, 2.2, '#7c8b99');
      lamp(ctx, x1 - 0.7, y, z1 - 3.4);
      table(ctx, cx - 2, y, (z0 + z1) / 2 + 0.4, 0, 1.1, 0.9, 2, C.woodLight);
      plantsIn(ctx, r, 2);
      return;
    }
    case 'living': {
      rug(ctx, cx, y, (z0 + z1) / 2, w - 2, 4.2, shade(ctx.accent, 0.3));
      tv(ctx, wallX + 0.3, y, (z0 + z1) / 2, Math.PI / 2);
      sofa(ctx, x1 - 1.1, y, (z0 + z1) / 2, -Math.PI / 2, 2.6, '#6f7f8f');
      const coffee = frame(ctx, cx + 0.2, y, (z0 + z1) / 2, Math.PI / 2);
      coffee.box('solid', 1.2, 0.06, 0.6, 0, 0.38, 0, C.woodLight);
      coffee.box('solid', 1.0, 0.38, 0.45, 0, 0, 0, C.woodDark);
      const fire = frame(ctx, cx, y, back + 0.25);
      fire.box('solid', 1.8, 1.3, 0.5, 0, 0, 0, '#a59d93');
      fire.box(
        ctx.lit ? 'glow' : 'solid',
        0.9,
        0.55,
        0.02,
        0,
        0.2,
        0.25,
        ctx.lit ? '#ff9a3c' : '#2b2420',
      );
      bookshelf(ctx, cx + 1.8, y, back + 0.2, 0, take(ctx.left, 'books', 24));
      lamp(ctx, x1 - 0.6, y, z0 + 0.8);
      plantsIn(ctx, r, 2);
      return;
    }
    case 'homeOffice': {
      const n = take(ctx.left, 'desks', 6);
      for (let i = 0; i < n; i++) {
        const row = Math.floor(i / 3);
        const x = x0 + 1.2 + (i % 3) * 1.75;
        desk(ctx, x, y, back + 0.5 + row * 2.6, 0, take(ctx.left, 'people', 1) === 1);
      }
      bookshelf(
        ctx,
        // Against the side wall, or the partition in a right-hand room.
        x0 + 0.5,
        y,
        r.wallX ? z1 - 2.5 : z0 + 6.3,
        Math.PI / 2,
        take(ctx.left, 'books', 24),
        take(ctx.left, 'trophies', 3),
      );
      whiteboard(ctx, cx, y, back - 0.02, 0, take(ctx.left, 'stickyNotes', 18));
      plantsIn(ctx, r, 2);
      return;
    }
    case 'dining': {
      const kitchen = frame(ctx, cx, y, back + 0.35);
      kitchen.box('solid', w - 1.4, 0.9, 0.65, 0, 0, 0, C.white);
      kitchen.box('solid', w - 1.3, 0.05, 0.7, 0, 0.9, 0, '#55606b');
      kitchen.box('solid', w - 1.4, 0.7, 0.4, 0, 1.6, -0.1, C.white);
      table(ctx, cx, y, (z0 + z1) / 2 + 0.8, 0, 2.6, 1.1, 6, C.wood);
      ctx.p.cylinder(
        ctx.lit ? 'glow' : 'solid',
        0.05,
        0.35,
        0.3,
        cx,
        y + 2.4,
        (z0 + z1) / 2 + 0.8,
        ctx.lit ? '#ffe2a8' : '#efe4cf',
        10,
      );
      plantsIn(ctx, r, 2);
      return;
    }
    case 'library': {
      const trophies = take(ctx.left, 'trophies', 6);
      for (let i = 0; i < 3; i++)
        bookshelf(
          ctx,
          x0 + 1.1 + i * 1.75,
          y,
          back + 0.2,
          0,
          take(ctx.left, 'books', 24),
          i === 1 ? Math.min(3, trophies) : i === 2 ? Math.max(0, trophies - 3) : 0,
        );
      rug(ctx, cx, y, (z0 + z1) / 2 + 1, w - 1.5, 4, '#7d3f3a');
      sofa(ctx, cx - 1, y, z1 - 2.2, Math.PI, 1.3, '#8b5a3c');
      sofa(ctx, cx + 1.2, y, z1 - 2.2, Math.PI, 1.3, '#8b5a3c');
      lamp(ctx, cx + 0.1, y, z1 - 2.4);
      plantsIn(ctx, r, 2);
      return;
    }
    case 'lobby': {
      // Reception, the company's sign glowing behind it, sofas and a trophy shelf.
      const sign = frame(ctx, cx, y, back);
      sign.box('solid', Math.min(w - 1, 4), 1.1, 0.08, 0, 1.5, 0, C.dark);
      sign.box('glow', Math.min(w - 1.4, 3.4), 0.5, 0.02, 0, 1.8, 0.05, shade(ctx.accent, 0.4));
      const counter = frame(ctx, cx, y, back + 2.2);
      counter.box('solid', 3, 1.05, 0.7, 0, 0, 0, C.white);
      counter.box('solid', 3.1, 0.06, 0.8, 0, 1.05, 0, shade(ctx.accent, -0.1));
      if (take(ctx.left, 'people', 1)) person(ctx, cx, y, back + 1.4, 0, false);
      sofa(ctx, cx - 1.3, y, z1 - 1.6, Math.PI, 2, '#56606b');
      sofa(ctx, cx + 1.3, y, z1 - 1.6, Math.PI, 2, '#56606b');
      rug(ctx, cx, y, z1 - 2.4, w - 1.5, 2.8, shade(ctx.accent, 0.3));
      if (r.wallX)
        bookshelf(
          ctx,
          wallX + 0.2,
          y,
          (z0 + z1) / 2,
          Math.PI / 2,
          0,
          take(ctx.left, 'trophies', 6),
        );
      plantsIn(ctx, r, 3);
      return;
    }
    case 'lounge': {
      const bar = frame(ctx, cx, y, back + 0.35);
      bar.box('solid', w - 1.6, 0.95, 0.65, 0, 0, 0, C.woodDark);
      bar.box('solid', 0.45, 0.6, 0.4, -1, 0.95, -0.05, '#c8ccd0'); // coffee machine
      const ping = frame(ctx, cx, y, (z0 + z1) / 2 + 0.6);
      ping.box('solid', 2.7, 0.06, 1.5, 0, 0.74, 0, '#2f7d5b');
      ping.box('solid', 0.03, 0.15, 1.5, 0, 0.8, 0, C.white);
      ping.box('solid', 0.1, 0.74, 1.2, -1, 0, 0, C.dark);
      ping.box('solid', 0.1, 0.74, 1.2, 1, 0, 0, C.dark);
      ctx.p.smoothSphere('solid', 0.45, x1 - 0.9, y + 0.3, z1 - 1, shade(ctx.accent, 0.2));
      ctx.p.smoothSphere('solid', 0.45, x1 - 2, y + 0.3, z1 - 0.8, '#e0a43a');
      if (take(ctx.left, 'people', 2) === 2) {
        person(ctx, cx - 1.7, y, (z0 + z1) / 2 + 0.6, -Math.PI / 2, false);
        person(ctx, cx + 1.7, y, (z0 + z1) / 2 + 0.6, Math.PI / 2, false);
      }
      plantsIn(ctx, r, 2);
      return;
    }
    case 'openOffice': {
      const capacity = openOfficeCapacity(w);
      const share = Math.ceil(
        (ctx.left.desks * capacity) / Math.max(capacity, ctx.officeCapacityLeft),
      );
      ctx.officeCapacityLeft -= capacity;
      deskGrid(ctx, r, take(ctx.left, 'desks', Math.min(capacity, share)));
      whiteboard(ctx, cx, y, back - 0.02, 0, take(ctx.left, 'stickyNotes', 18));
      plantsIn(ctx, r, 4);
      return;
    }
    case 'meeting': {
      table(ctx, cx, y, (z0 + z1) / 2, Math.PI / 2, 3.6, 1.3, 8, C.white);
      whiteboard(ctx, cx, y, back - 0.02, 0, take(ctx.left, 'stickyNotes', 18));
      // Low glass on the open sides: a full-height pane would hide the room.
      ctx.p.box('glass', 0.06, 1.05, z1 - z0 - 1.2, x0 + 0.1, y, (z0 + z1) / 2 + 0.6, '#cfe6f2');
      ctx.p.box('glass', w - 0.4, 1.05, 0.06, cx, y, z1 - 0.2, '#cfe6f2');
      plantsIn(ctx, r, 1);
      return;
    }
    case 'serverRoom': {
      for (let i = -2; i <= 2; i++)
        ctx.p.box('solid', w - 0.6, 0.012, 0.04, cx, y, (z0 + z1) / 2 + i * 1.2, '#aeb5bd');
      const perRow = Math.floor((w - 1) / 0.68);
      const n = take(ctx.left, 'racks', perRow * 2);
      for (let i = 0; i < n; i++) {
        const row = i < perRow ? 0 : 1;
        const x = x0 + 0.85 + (i % perRow) * 0.68;
        serverRack(ctx, x, y, row === 0 ? z0 + 3 : z0 + 6.2, row === 0 ? 0 : Math.PI);
      }
      plantsIn(ctx, r, 1);
      return;
    }
    case 'auditorium': {
      const stage = frame(ctx, cx, y, back + 1.3);
      stage.box('solid', w - 1, 0.45, 2.4, 0, 0, 0, C.woodDark);
      stage.box('solid', w - 3, 2.2, 0.08, 0, 0.9, -1.2, C.dark);
      stage.box('glow', w - 3.3, 1.9, 0.02, 0, 1.05, -1.15, shade(ctx.accent, 0.4));
      if (ctx.lit) person(ctx, cx - 1.5, y + 0.45, back + 1.6, 0, false);
      const cols = Math.floor((w - 2) / 0.8);
      for (let row = 0; row < 5; row++) {
        const z = back + 4 + row * 1.35;
        for (let c = 0; c < cols; c++) {
          const x = x0 + 1.4 + c * 0.8;
          chair(ctx, x, y + row * 0.12, z, 0, '#9c2f37');
        }
        ctx.p.box(
          'solid',
          w - 1,
          row * 0.12 + 0.01,
          1.35,
          cx,
          y,
          z,
          shade(FLOORS.auditorium, -0.15),
        );
      }
      return;
    }
    case 'trophyHall': {
      const n = take(ctx.left, 'trophies', 12);
      const shelf = frame(ctx, cx, y, back + 0.25);
      shelf.box('solid', w - 1, 0.06, 0.5, 0, 1.2, 0, C.woodDark);
      shelf.box('solid', w - 1, 0.06, 0.5, 0, 2.0, 0, C.woodDark);
      for (let i = 0; i < n; i++) {
        const onShelf = i < 8;
        const x = onShelf ? x0 + 1 + (i % 4) * ((w - 2) / 3.5) : x0 + 1.5 + (i - 8) * 1.1;
        trophy(
          ctx,
          x,
          onShelf ? y + (i < 4 ? 1.26 : 2.06) : y + 0.9,
          onShelf ? back + 0.25 : (z0 + z1) / 2 + 1.5,
          onShelf ? 1.2 : 1.8,
        );
        if (!onShelf) ctx.p.box('solid', 0.5, 0.9, 0.5, x, y, (z0 + z1) / 2 + 1.5, C.white);
      }
      rug(ctx, cx, y, (z0 + z1) / 2 + 1.5, 1.8, z1 - z0 - 3, '#9c2f37');
      plantsIn(ctx, r, 2);
      return;
    }
  }
}

// ---------------------------------------------------------------------- trays

export interface InteriorModel {
  root: Group;
  /** One group per floor, bottom first (for the reveal animation). */
  trays: Group[];
  height: number;
}

export function buildInterior(
  plan: InteriorPlan,
  options: {
    random: () => number;
    accent: Color;
    lit: boolean;
    slots: Readonly<Record<Slot, Material>>;
  },
): InteriorModel {
  const root = new Group();
  root.name = 'interior';
  const ctx: Ctx = {
    p: new PartBuilder(),
    random: options.random,
    accent: options.accent,
    lit: options.lit,
    monitors: plan.monitors,
    officeCapacityLeft: plan.floors.reduce(
      (sum, f) =>
        sum +
        f.rooms.filter((k) => k === 'openOffice').length *
          openOfficeCapacity(f.rooms.length === 2 ? HALF : TRAY),
      0,
    ),
    left: {
      desks: plan.desks,
      people: plan.people,
      books: plan.books,
      plants: plan.plants,
      racks: plan.racks,
      trophies: plan.trophies,
      stickyNotes: plan.stickyNotes,
      boxes: plan.boxes,
    },
  };
  const trays: Group[] = [];
  const wall = shade(options.accent, 0.72);

  plan.floors.forEach((floor, level) => {
    ctx.p = new PartBuilder();
    const base = PAD_TOP + level * FLOOR_GAP;
    const y = base + SLAB;
    const p = ctx.p;

    // The lot itself, without the street life around the building.
    if (level === 0) {
      p.box('solid', BLOCK, SIDEWALK_TOP, BLOCK, 0, 0, 0, '#d6d2c8');
      p.box('solid', LOT, PAD_TOP - SIDEWALK_TOP, LOT, 0, SIDEWALK_TOP, 0, '#cfcac0');
    }
    // Slab, back walls with windows.
    p.box('solid', TRAY + 0.4, SLAB, TRAY + 0.4, 0, base, 0, '#d8d3ca');
    p.box('solid', 0.25, WALL_H, TRAY + 0.4, -HALF - 0.08, y, 0, wall);
    p.box('solid', TRAY + 0.4, WALL_H, 0.25, 0, y, -HALF - 0.08, wall);
    for (const t of [-3.4, 0, 3.4]) {
      p.box('glass', 0.06, 1.3, 2.2, -HALF + 0.06, y + 1.2, t, '#bfe1f3');
      p.box('glass', 2.2, 1.3, 0.06, t, y + 1.2, -HALF + 0.06, '#bfe1f3');
    }

    const split = floor.rooms.length === 2;
    floor.rooms.forEach((kind, i) => {
      const room: Room = {
        kind,
        x0: split && i === 1 ? 0 : -HALF,
        x1: split && i === 0 ? 0 : HALF,
        z0: -HALF,
        z1: HALF,
        y,
        wallX: !split || i === 0,
      };
      p.box(
        'solid',
        room.x1 - room.x0 - 0.04,
        0.02,
        TRAY - 0.04,
        (room.x0 + room.x1) / 2,
        y - 0.01,
        0,
        FLOORS[kind],
      );
      furnish(ctx, room);
    });
    if (split)
      p.box('solid', 0.16, WALL_H * 0.85, TRAY * 0.6, 0, y, -HALF + TRAY * 0.3, shade(wall, -0.05));

    // Open issues wait in boxes on the ground floor, by the door.
    if (level === 0) boxes(ctx, HALF - 0.6, y, HALF - 0.6, take(ctx.left, 'boxes', 12));

    // Pillars at the back corners hold the trays together.
    if (level > 0) {
      for (const [px, pz] of [
        [-HALF - 0.08, -HALF - 0.08],
        [HALF + 0.05, -HALF - 0.08],
        [-HALF - 0.08, HALF + 0.05],
      ] as const) {
        const h = FLOOR_GAP - SLAB - WALL_H;
        p.box('solid', 0.3, h, 0.3, px, base - h, pz, '#bfb8ad');
      }
    }

    const tray = p.build(options.slots, `floor:${level}`);
    trays.push(tray);
    root.add(tray);
  });

  const height = PAD_TOP + (plan.floors.length - 1) * FLOOR_GAP + SLAB + WALL_H;
  return { root, trays, height };
}

/** The quarter turn that points the open (cut-away) corner at the viewer. */
export function facingToward(dx: number, dz: number): number {
  let best = 0;
  let bestDot = -Infinity;
  for (let k = 0; k < 4; k++) {
    const angle = (k * Math.PI) / 2;
    // The open corner is (+1, +1) in the tray's frame.
    const ox = Math.cos(angle) + Math.sin(angle);
    const oz = -Math.sin(angle) + Math.cos(angle);
    const dot = ox * dx + oz * dz;
    if (dot > bestDot) {
      bestDot = dot;
      best = angle;
    }
  }
  return best;
}
