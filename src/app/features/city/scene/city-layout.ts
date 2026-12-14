import type { Plot } from '../data/city.models';
import { BLOCK, PITCH } from './geometry-kit';

export interface Cell {
  x: number;
  y: number;
}

/** A road piece in world units: a straight strip or a crossing square. */
export interface RoadPiece {
  key: string;
  kind: 'ns' | 'ew' | 'cross';
  x: number;
  z: number;
  w: number;
  d: number;
}

export const ROAD_WIDTH = PITCH - BLOCK;

export const cellKey = (c: Cell) => `${c.x},${c.y}`;

/** Grid cell → world position of the lot's center (y up, grid y → world z). */
export function cellToWorld(c: Cell): { x: number; z: number } {
  return { x: c.x * PITCH, z: c.y * PITCH };
}

/**
 * The streets around the occupied lots only: every occupied cell gets the
 * four strips on its edges and the four crossings at its corners. Shared
 * edges between neighbours appear once.
 */
export function roadPieces(cells: readonly Cell[]): RoadPiece[] {
  const pieces = new Map<string, RoadPiece>();
  const half = PITCH / 2;
  const strip = BLOCK;
  for (const c of cells) {
    const { x, z } = cellToWorld(c);
    // Vertical strips (west/east edges), keyed by the edge between cell columns.
    for (const side of [-1, 1] as const) {
      const ex = c.x * 2 + side; // doubled coordinates: odd numbers are edges
      pieces.set(`ns:${ex},${c.y * 2}`, {
        key: `ns:${ex},${c.y * 2}`,
        kind: 'ns',
        x: x + side * half,
        z,
        w: ROAD_WIDTH,
        d: strip,
      });
      const ez = c.y * 2 + side;
      pieces.set(`ew:${c.x * 2},${ez}`, {
        key: `ew:${c.x * 2},${ez}`,
        kind: 'ew',
        x,
        z: z + side * half,
        w: strip,
        d: ROAD_WIDTH,
      });
    }
    for (const sx of [-1, 1] as const) {
      for (const sz of [-1, 1] as const) {
        const key = `x:${c.x * 2 + sx},${c.y * 2 + sz}`;
        pieces.set(key, {
          key,
          kind: 'cross',
          x: x + sx * half,
          z: z + sz * half,
          w: ROAD_WIDTH,
          d: ROAD_WIDTH,
        });
      }
    }
  }
  return [...pieces.values()];
}

/** Island radius (world units): a natural plain when empty, growing with the city. */
export function islandRadius(cells: readonly Cell[]): number {
  const minimum = PITCH * 3.2;
  let far = 0;
  for (const c of cells) {
    const { x, z } = cellToWorld(c);
    far = Math.max(far, Math.hypot(x, z) + PITCH * 0.75);
  }
  return Math.max(minimum, far + PITCH * 2.2);
}

/** Cells taken by lots or their surrounding streets: nature stays off them. */
export function builtArea(cells: readonly Cell[]): (x: number, z: number) => boolean {
  const pad = PITCH / 2 + ROAD_WIDTH / 2 + 1;
  const centers = cells.map(cellToWorld);
  return (x, z) => centers.some((c) => Math.abs(c.x - x) < pad && Math.abs(c.z - z) < pad);
}

export const plotCell = (p: Plot): Cell => ({ x: p.grid.x, y: p.grid.y });
