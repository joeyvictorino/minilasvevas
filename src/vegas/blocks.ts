// The rest of the city: the ordinary blocks between the buildings the map names. Nothing here is a
// real building; it is the texture of the valley as it looks from an aircraft window: terracotta and
// tan roofs in rows, a turquoise pool behind one house in four, flat-roofed shops along the main
// streets, the odd empty lot.
//
// The blocks stand on the same grid of side streets the ground's own pattern draws
// (engine/shaders/surface.ts, LOT_GRID), and only where nothing else is: the builders that came
// before have marked the ground they took (kit/occupancy.ts).

import { MeshBuilder, PATTERN, type MeshData } from '@/engine/mesh';
import { rand } from '@/engine/rand';
import { LOT_GRID } from '@/engine/shaders/surface';
import { TILE, tileOf } from './buildings';
import { CITY } from './geo';
import type { Occupancy } from './kit/occupancy';
import { PALETTE } from './palette';

const SEED = 0xb10c;
/** From a street's centre line to the edge of a block: half the street and a strip of pavement. */
const VERGE = 0.11;

const ROOF = [PALETTE.roofTile, PALETTE.roofTile, PALETTE.roofTileDark, PALETTE.roofTan, PALETTE.roofTan, PALETTE.roofGrey, PALETTE.roofWhite, PALETTE.stuccoPeach];
const WALL = [PALETTE.stucco, PALETTE.stuccoWarm, PALETTE.stuccoWhite, PALETTE.stuccoPeach, PALETTE.stuccoPink];
const SHOP = [PALETTE.stuccoWarm, PALETTE.stuccoWhite, PALETTE.stuccoGrey, PALETTE.concrete, PALETTE.stuccoPeach];

/** A row of houses under one tiled roof: a low box with a ridge along it. */
function houseRow(b: MeshBuilder, x0: number, z0: number, x1: number, z1: number, seed: number, ink: string): void {
  const r = (...p: (string | number)[]): number => rand(seed, ...p);
  const eave = 0.05 + r('h') * 0.015, rise = 0.035 + r('rise') * 0.015;
  const wall = WALL[Math.floor(r('w') * WALL.length)]!, roof = ROOF[Math.floor(r('roof') * ROOF.length)]!;
  b.with({ color: wall, pattern: PATTERN.facade, ink, edge: 1 }, () => b.box([x0, 0, z0], [x1, eave, z1], { skip: ['bottom', 'top'] }));
  const zm = (z0 + z1) / 2, o = 0.012;
  b.with({ color: roof, pattern: PATTERN.shingles, ink }, () => {
    // Two slopes and the two gable ends.
    b.quad([x0 - o, eave, z1 + o], [x1 + o, eave, z1 + o], [x1 + o, eave + rise, zm], [x0 - o, eave + rise, zm]);
    b.quad([x1 + o, eave, z0 - o], [x0 - o, eave, z0 - o], [x0 - o, eave + rise, zm], [x1 + o, eave + rise, zm]);
  });
  b.with({ color: wall, pattern: PATTERN.plaster, ink }, () => {
    b.tri([x0, eave, z0], [x0, eave, z1], [x0, eave + rise, zm]);
    b.tri([x1, eave, z1], [x1, eave, z0], [x1, eave + rise, zm]);
  });
}

/** A flat-roofed shop or shed. */
function flatBox(b: MeshBuilder, x0: number, z0: number, x1: number, z1: number, h: number, seed: number, ink: string): void {
  b.with({ color: SHOP[Math.floor(rand(seed, 'c') * SHOP.length)]!, pattern: PATTERN.facade, ink }, () => b.box([x0, 0, z0], [x1, h, z1], { skip: ['bottom', 'top'] }));
  b.with({ color: rand(seed, 'rc') < 0.5 ? PALETTE.roofGrey : PALETTE.roofWhite, pattern: PATTERN.roofing, ink }, () => b.box([x0, h, z0], [x1, h + 0.006, z1], { only: ['top'] }));
}

/**
 * Fills every free block of the city. `busy` says whether a spot is beside a main road (shops there,
 * houses elsewhere). Returns one mesh per tile.
 */
export function buildBlocks(occ: Occupancy, busy: (x: number, z: number) => boolean): Map<string, MeshData> {
  const tiles = new Map<string, MeshBuilder>();
  const builderAt = (x: number, z: number): MeshBuilder => {
    const key = tileOf(x, z);
    if (!tiles.has(key)) tiles.set(key, new MeshBuilder({ ink: `blocks:${key}`, soft: true }));
    return tiles.get(key)!;
  };
  void TILE;
  const i0 = Math.ceil(CITY.minX / LOT_GRID.x), i1 = Math.floor(CITY.maxX / LOT_GRID.x);
  const j0 = Math.ceil(CITY.minZ / LOT_GRID.z), j1 = Math.floor(CITY.maxZ / LOT_GRID.z);
  for (let j = j0; j < j1; j++) {
    for (let i = i0; i < i1; i++) {
      const bx0 = i * LOT_GRID.x + VERGE, bx1 = (i + 1) * LOT_GRID.x - VERGE;
      const bz0 = j * LOT_GRID.z + VERGE, bz1 = (j + 1) * LOT_GRID.z - VERGE;
      const seed = SEED ^ (i * 7919 + j * 104729);
      // Toward the edge of town the blocks thin out into desert.
      const edge = Math.min(bx0 - CITY.minX, CITY.maxX - bx1, bz0 - CITY.minZ, CITY.maxZ - bz1);
      if (edge < 0.2 || rand(seed, 'edge') > edge / 2.6 + 0.25) continue;
      // Each block is two halves, west and east; each half is built or left by itself.
      for (let half = 0; half < 2; half++) {
        const x0 = half === 0 ? bx0 : (bx0 + bx1) / 2 + 0.03, x1 = half === 0 ? (bx0 + bx1) / 2 - 0.03 : bx1;
        if (occ.share(x0, bz0, x1, bz1) > 0.04) continue;
        const hs = seed + half * 31;
        const r = (...p: (string | number)[]): number => rand(hs, ...p);
        const b = builderAt((x0 + x1) / 2, (bz0 + bz1) / 2);
        const ink = `${i}:${j}:${half}`;
        const kind = r('kind');
        if (busy((x0 + x1) / 2, (bz0 + bz1) / 2)) {
          if (kind < 0.16) continue; // a car park
          // Shops: one long building at the back of its lot, or two side by side.
          const depth = 0.2 + r('d') * 0.14, h = 0.07 + r('h') * 0.06;
          if (kind < 0.6) flatBox(b, x0 + 0.02, bz0 + 0.02, x1 - 0.02, bz0 + 0.02 + depth, h, hs, `${ink}a`);
          else {
            const cut = x0 + (x1 - x0) * (0.4 + r('cut') * 0.2);
            flatBox(b, x0 + 0.02, bz0 + 0.03, cut - 0.03, bz0 + 0.03 + depth, h, hs, `${ink}a`);
            flatBox(b, cut + 0.03, bz1 - 0.03 - depth * 0.9, x1 - 0.02, bz1 - 0.03, h * 0.85, hs + 7, `${ink}b`);
          }
        } else if (kind < 0.08) {
          continue; // an empty lot
        } else if (kind < 0.2) {
          // Apartments: three parallel blocks, three storeys, flat roofs.
          const n = 3, gap = (bz1 - bz0) / n;
          for (let k = 0; k < n; k++) flatBox(b, x0 + 0.03, bz0 + k * gap + 0.03, x1 - 0.03, bz0 + (k + 1) * gap - 0.05, 0.14 + r('ah') * 0.05, hs + k, `${ink}${k}`);
        } else {
          // Houses: a row along each street, back gardens between them, a pool behind one in four.
          const deep = 0.15 + r('deep') * 0.03;
          houseRow(b, x0 + 0.01, bz0 + 0.02, x1 - 0.01, bz0 + 0.02 + deep, hs, `${ink}n`);
          houseRow(b, x0 + 0.01, bz1 - 0.02 - deep, x1 - 0.01, bz1 - 0.02, hs + 3, `${ink}s`);
          const pools = Math.floor(r('pools') * 3.2);
          for (let k = 0; k < pools; k++) {
            const px = x0 + 0.06 + r('px', k) * (x1 - x0 - 0.16), pz = (bz0 + bz1) / 2 + (r('pz', k) - 0.5) * 0.1;
            b.with({ color: PALETTE.water, pattern: PATTERN.water, ink: `${ink}p${k}`, edge: 0.35 }, () => b.box([px, 0, pz - 0.022], [px + 0.045 + r('pw', k) * 0.02, 0.008, pz + 0.022], { only: ['top'] }));
          }
        }
      }
    }
  }
  const out = new Map<string, MeshData>();
  for (const [k, m] of tiles) out.set(k, m.build());
  return out;
}
