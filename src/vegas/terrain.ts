// The table itself: a slab of desert, the city's ground laid on it, and the mountains round its rim.
//
// The city is to scale; the mountains are not. In life the Spring Mountains stand thirty kilometres
// west of the Strip and Frenchman Mountain fifteen east; here they are drawn in to the table's edge,
// much lower than life, as the painted backdrop of a museum diorama is. Their order round the
// compass is true: the high, snow-capped Spring Mountains and the red Calico Hills of Red Rock Canyon
// to the west, the Sheep Range to the north, Frenchman and Sunrise Mountains to the east, and the
// low dark McCullough Range to the south, with a gap where Interstate 15 leaves for California.

import { compose, rotationY, scaling, translation } from '@/engine/mat4';
import { MeshBuilder, PATTERN, type MeshData } from '@/engine/mesh';
import { rand } from '@/engine/rand';
import { CITY, SLAB } from './geo';
import { roundRect } from './kit/shapes';
import { PALETTE } from './palette';

const SEED = 0x1a5;
/** How thick the table is. */
export const SLAB_DEPTH = 1.7;

/** The slab of desert, with the city's ground on it. */
export function buildGround(): MeshData {
  const b = new MeshBuilder({ ink: 'ground', soft: true });
  const cx = (SLAB.minX + SLAB.maxX) / 2, cz = (SLAB.minZ + SLAB.maxZ) / 2;
  const w = SLAB.maxX - SLAB.minX, d = SLAB.maxZ - SLAB.minZ;
  b.with({ color: PALETTE.desert, pattern: PATTERN.desert, ink: 'slab' }, () => b.extrude(roundRect(cx, cz, w, d, 3.5, 6), -SLAB_DEPTH, 0, { cap: 'top', smooth: true }));
  // The city's ground: pale lots with a grid of side streets. `edge` says how far inside the city a
  // point is; the shader lets the desert wander in over the first stretch, so the town has no ruled border.
  const y = 0.004;
  const ring = (inset: number): [number, number][] => [
    [CITY.minX + inset, CITY.minZ + inset],
    [CITY.maxX - inset, CITY.minZ + inset],
    [CITY.maxX - inset, CITY.maxZ - inset],
    [CITY.minX + inset, CITY.maxZ - inset],
  ];
  const outer = ring(-1.2), inner = ring(2.2);
  b.with({ color: PALETTE.lot, pattern: PATTERN.lots, ink: 'city' }, () => {
    for (let i = 0; i < 4; i++) {
      const a = outer[i]!, c = outer[(i + 1) % 4]!, e = inner[(i + 1) % 4]!, f = inner[i]!;
      // (Counter-clockwise seen from above: with z running south, that is a, f, e, c.)
      b.quad([a[0], y, a[1]], [f[0], y, f[1]], [e[0], y, e[1]], [c[0], y, c[1]], { edge: [0, 3.4, 3.4, 0] });
    }
    b.setEdge(3.4);
    b.quad([inner[0]![0], y, inner[0]![1]], [inner[3]![0], y, inner[3]![1]], [inner[2]![0], y, inner[2]![1]], [inner[1]![0], y, inner[1]![1]]);
  });
  return b.build();
}

interface Range {
  /** The line the range runs along, as [x, z] points. */
  along: [number, number][];
  /** How many rows of peaks deep, from the foothills (nearest the city) back. */
  rows: number;
  /** How far apart the rows stand, and which way is "back" (away from the city). */
  step: [number, number];
  /** The height of the back row's peaks, and how much the rows in front fall away from it. */
  height: number;
  /** The colour of the back rows and of the foothills. */
  rock: string;
  foot: string;
  /** Peaks of at least this height wear snow in the cold months (0: never). */
  snowAbove: number;
  /** A stretch of the line (0 to 1) left open: a pass. */
  gap?: [number, number];
}

/**
 * One mountain: a faceted, lopsided mass with a shoulder, longer along the range than across it (a
 * ridge, not a tent), so its edges are drawn as a hand would stroke them. `axis` is the way the range
 * runs there, as an angle about the vertical.
 */
function peak(b: MeshBuilder, seed: number, x: number, z: number, radius: number, height: number, color: string, snow: boolean, axis = 0): void {
  const r = (...p: (string | number)[]): number => rand(seed, ...p);
  const sides = 8 + Math.floor(r('n') * 3);
  const turn = r('turn') * Math.PI * 2;
  const long = 1.45 + r('long') * 0.7, wide = 0.82;
  const ca = Math.cos(axis + (r('ax') - 0.5) * 0.5), sa = Math.sin(axis + (r('ax') - 0.5) * 0.5);
  /** A point of the mountain's own plan (u along the ridge, v across it) on the table. */
  const lay = (u: number, y: number, v: number): [number, number, number] => [u * long * ca - v * wide * sa, y, u * long * sa + v * wide * ca];
  const lean: [number, number] = [(r('lx') - 0.5) * radius * 0.7, (r('lz') - 0.5) * radius * 0.3];
  const shoulderAt = 0.46 + r('sh') * 0.2;
  const base: [number, number, number][] = [], mid: [number, number, number][] = [];
  for (let i = 0; i < sides; i++) {
    const a = turn + (i / sides) * Math.PI * 2 + (r('a', i) - 0.5) * 0.4;
    const rr = radius * (0.78 + r('r', i) * 0.44);
    base.push(lay(Math.cos(a) * rr, 0, Math.sin(a) * rr));
    const mr = rr * (0.46 + r('m', i) * 0.2);
    mid.push(lay(lean[0] * shoulderAt + Math.cos(a) * mr, height * (shoulderAt + (r('my', i) - 0.5) * 0.2), lean[1] * shoulderAt + Math.sin(a) * mr));
  }
  const top = lay(lean[0], height, lean[1]);
  b.at(translation(x, 0, z), () => {
    b.with({ color, pattern: PATTERN.rock, ink: 'rock' }, () => {
      for (let i = 0; i < sides; i++) {
        const j = (i + 1) % sides;
        // (Angles run from +x toward +z, which is clockwise seen from above: so outward faces go j before i.)
        b.quad(base[j]!, base[i]!, mid[i]!, mid[j]!);
        if (!snow) b.tri(mid[j]!, mid[i]!, top);
      }
    });
    if (snow) {
      // The snow line: a ragged ring part of the way up the summit cone.
      const line = 0.45 + r('snow') * 0.2;
      const ring: [number, number, number][] = mid.map((m, i) => {
        const t = line + (r('sl', i) - 0.5) * 0.3;
        return [m[0] + (top[0] - m[0]) * t, m[1] + (top[1] - m[1]) * t, m[2] + (top[2] - m[2]) * t];
      });
      for (let i = 0; i < sides; i++) {
        const j = (i + 1) % sides;
        b.with({ color, pattern: PATTERN.rock, ink: 'rock' }, () => b.quad(mid[j]!, mid[i]!, ring[i]!, ring[j]!));
        b.with({ color: PALETTE.snow, pattern: PATTERN.none, ink: 'snow' }, () => b.tri(ring[j]!, ring[i]!, top));
      }
    }
  });
}

/** The mountains round the rim. `snow`: the high peaks wear it (late autumn to spring). */
export function buildMountains(snow: boolean): MeshData {
  const out = new MeshBuilder({ ink: 'mountains', soft: true });
  const W = SLAB.minX, E = SLAB.maxX, N = SLAB.minZ, S = SLAB.maxZ;
  const ranges: Range[] = [
    // West: the Spring Mountains, highest in the north-west (Mount Charleston), red foothills in the middle (Red Rock).
    { along: [[CITY.minX - 3.2, N + 9], [CITY.minX - 3.4, -18], [CITY.minX - 3.0, 22], [CITY.minX - 3.6, S - 14]], rows: 3, step: [-2.7, 0], height: 3.7, rock: PALETTE.rock, foot: PALETTE.rockRed, snowAbove: 3.05 },
    // North: the Sheep Range and Gass Peak.
    { along: [[W + 12, CITY.minZ - 3.0], [-6, CITY.minZ - 3.4], [E - 11, CITY.minZ - 2.8]], rows: 3, step: [0, -2.4], height: 2.9, rock: PALETTE.rockViolet, foot: PALETTE.rockPale, snowAbove: 0 },
    // East: Frenchman Mountain and Sunrise Mountain. They end north of the airport's latitude: to the
    // south-east the valley is open (toward Henderson, Boulder City and the dam), and that is the way
    // the aircraft come in to the east-west runways.
    { along: [[CITY.maxX + 2.8, N + 9], [CITY.maxX + 3.1, -10], [CITY.maxX + 2.7, 16], [CITY.maxX + 3.0, 36]], rows: 2, step: [2.6, 0], height: 2.4, rock: PALETTE.rock, foot: PALETTE.rockPale, snowAbove: 0 },
    // South: the McCullough Range and the Sloan hills, low and dark, open where the interstate goes through.
    { along: [[W + 6, CITY.maxZ + 2.2], [-4, CITY.maxZ + 2.6], [E - 8, CITY.maxZ + 2.2]], rows: 1, step: [0, 2.2], height: 1.6, rock: PALETTE.rockViolet, foot: PALETTE.rockViolet, snowAbove: 0, gap: [0.1, 0.38] },
  ];
  ranges.forEach((range, ri) => {
    const total = range.along.reduce((s, p, i) => (i ? s + Math.hypot(p[0] - range.along[i - 1]![0], p[1] - range.along[i - 1]![1]) : 0), 0);
    for (let row = 0; row < range.rows; row++) {
      const back = row / Math.max(1, range.rows - 1);
      const size = range.rows === 1 ? 1 : 0.5 + 0.5 * back;
      const radius = 2.1 + 1.5 * size;
      const spacing = radius * 1.15;
      const count = Math.floor(total / spacing);
      for (let k = 0; k <= count; k++) {
        const seed = SEED ^ (ri * 7919 + row * 131 + k * 17);
        const t = (k + (rand(seed, 't') - 0.5) * 0.5) / Math.max(1, count);
        if (t < 0 || t > 1) continue;
        if (range.gap && t > range.gap[0] && t < range.gap[1]) continue;
        // Where along the line this peak stands.
        let d = t * total, x = range.along[0]![0], z = range.along[0]![1], axis = 0;
        for (let i = 0; i + 1 < range.along.length; i++) {
          const a = range.along[i]!, c = range.along[i + 1]!;
          const len = Math.hypot(c[0] - a[0], c[1] - a[1]);
          if (d <= len || i + 2 === range.along.length) {
            x = a[0] + ((c[0] - a[0]) * d) / len;
            z = a[1] + ((c[1] - a[1]) * d) / len;
            axis = Math.atan2(c[1] - a[1], c[0] - a[0]);
            break;
          }
          d -= len;
        }
        x += range.step[0] * row + (rand(seed, 'jx') - 0.5) * 1.3;
        z += range.step[1] * row + (rand(seed, 'jz') - 0.5) * 1.3;
        // The west range is highest toward its northern end, where Charleston Peak is.
        const lift = ri === 0 ? 1.18 - 0.5 * t : 0.85 + 0.3 * Math.sin(t * Math.PI);
        const h = range.height * (0.3 + 0.7 * size) * lift * (0.72 + rand(seed, 'h') * 0.5);
        // (A ridge is longer than it is wide: it must still stand wholly on the table.)
        const r = Math.min(radius * (0.8 + rand(seed, 'r') * 0.45), (x - W - 0.4) / 1.6, (E - x - 0.4) / 1.6, (z - N - 0.4) / 1.6, (S - z - 0.4) / 1.6) * 0.82;
        if (r < 0.9) continue;
        // Red Rock: the foothills of the middle of the west range are sandstone, red banded with cream,
        // and low: outcrops at the mountains' feet, not mountains.
        const redRock = ri === 0 && row === 0 && t > 0.3 && t < 0.62;
        const color = row === 0 ? (redRock ? (rand(seed, 'c') < 0.4 ? PALETTE.rockCream : PALETTE.rockRed) : ri === 0 ? PALETTE.rockPale : range.foot) : range.rock;
        const m = new MeshBuilder({ ink: `peak:${ri}:${row}:${k}`, soft: true });
        peak(m, seed, 0, 0, r * (redRock ? 0.8 : 1), h * (redRock ? 0.55 : 1), color, snow && range.snowAbove > 0 && h > range.snowAbove, axis);
        out.add(m, compose(translation(x, 0, z), rotationY(0), scaling(1)));
      }
    }
  });
  return out.build();
}
