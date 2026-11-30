// What ground is taken: a coarse picture of the city from above, one cell a tenth of a unit, that the
// builders mark as they lay things down (roads, the airport, parks, real buildings, the landmarks'
// sites) and ask before putting anything generic there. It is why no row of houses sits on a runway.

import { CITY } from '../geo';
import type { Pt } from './paths';

const CELL = 0.1;

export interface Occupancy {
  /** Marks a filled outline (grown outward by `grow`). */
  ring(ring: readonly Pt[], grow?: number): void;
  /** Marks a strip `half` wide either side of a line. */
  line(line: readonly Pt[], half: number): void;
  /** Marks a rectangle. */
  rect(minX: number, minZ: number, maxX: number, maxZ: number): void;
  /** Marks a disc. */
  disc(x: number, z: number, r: number): void;
  /** True if any of the rectangle is taken (or lies outside the city). */
  taken(minX: number, minZ: number, maxX: number, maxZ: number): boolean;
  /** The share of the rectangle that is taken, 0 to 1. */
  share(minX: number, minZ: number, maxX: number, maxZ: number): number;
  at(x: number, z: number): boolean;
}

export function createOccupancy(): Occupancy {
  const w = Math.ceil((CITY.maxX - CITY.minX) / CELL), h = Math.ceil((CITY.maxZ - CITY.minZ) / CELL);
  const grid = new Uint8Array(w * h);
  const ix = (x: number): number => Math.floor((x - CITY.minX) / CELL);
  const iz = (z: number): number => Math.floor((z - CITY.minZ) / CELL);
  const fill = (i0: number, j0: number, i1: number, j1: number): void => {
    // (Wholly off the grid to one side: nothing to mark. A negative end would mean "from the array's end".)
    if (i1 < 0 || i0 > w - 1) return;
    const a = Math.max(0, i0), e = Math.min(w - 1, i1) + 1;
    for (let j = Math.max(0, j0); j <= Math.min(h - 1, j1); j++) grid.fill(1, j * w + a, j * w + e);
  };
  const o: Occupancy = {
    ring(ring, grow = 0) {
      if (ring.length < 3) return;
      let minZ = Infinity, maxZ = -Infinity;
      for (const p of ring) {
        minZ = Math.min(minZ, p[1]);
        maxZ = Math.max(maxZ, p[1]);
      }
      const g = Math.ceil(grow / CELL);
      // Scan lines: for each row of cells, the spans between crossings of the outline.
      for (let j = Math.max(0, iz(minZ)); j <= Math.min(h - 1, iz(maxZ)); j++) {
        const z = CITY.minZ + (j + 0.5) * CELL;
        const xs: number[] = [];
        for (let i = 0, k = ring.length - 1; i < ring.length; k = i++) {
          const a = ring[i]!, b = ring[k]!;
          if (a[1] > z !== b[1] > z) xs.push(a[0] + ((z - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
        }
        xs.sort((p, q) => p - q);
        for (let s = 0; s + 1 < xs.length; s += 2) fill(ix(xs[s]!) - g, j - g, ix(xs[s + 1]!) + g, j + g);
      }
    },
    line(line, half) {
      for (let i = 0; i + 1 < line.length; i++) {
        const a = line[i]!, b = line[i + 1]!;
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const steps = Math.max(1, Math.ceil(len / (CELL * 0.7)));
        for (let s = 0; s <= steps; s++) {
          const x = a[0] + ((b[0] - a[0]) * s) / steps, z = a[1] + ((b[1] - a[1]) * s) / steps;
          fill(ix(x - half), iz(z - half), ix(x + half), iz(z + half));
        }
      }
    },
    rect(minX, minZ, maxX, maxZ) {
      fill(ix(minX), iz(minZ), ix(maxX), iz(maxZ));
    },
    disc(x, z, r) {
      for (let j = iz(z - r); j <= iz(z + r); j++) {
        const dz = CITY.minZ + (j + 0.5) * CELL - z;
        const half = Math.sqrt(Math.max(0, r * r - dz * dz));
        if (half > 0) fill(ix(x - half), j, ix(x + half), j);
      }
    },
    taken(minX, minZ, maxX, maxZ) {
      const i0 = ix(minX), i1 = ix(maxX), j0 = iz(minZ), j1 = iz(maxZ);
      if (i0 < 0 || j0 < 0 || i1 >= w || j1 >= h) return true;
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (grid[j * w + i]) return true;
      return false;
    },
    share(minX, minZ, maxX, maxZ) {
      const i0 = ix(minX), i1 = ix(maxX), j0 = iz(minZ), j1 = iz(maxZ);
      let n = 0, total = 0;
      for (let j = j0; j <= j1; j++) {
        for (let i = i0; i <= i1; i++) {
          total++;
          if (i < 0 || j < 0 || i >= w || j >= h || grid[j * w + i]) n++;
        }
      }
      return total ? n / total : 1;
    },
    at(x, z) {
      const i = ix(x), j = iz(z);
      return i < 0 || j < 0 || i >= w || j >= h || grid[j * w + i] === 1;
    },
  };
  return o;
}
