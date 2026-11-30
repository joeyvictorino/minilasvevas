// What buildings are made of: walls raised from an outline, flat and pitched roofs, neon, signs, rows
// of palms. Every landmark model is put together from these (and the shapes in ./shapes.ts), which is
// most of what makes forty landmarks by different hands look like one drawing. docs/ART.md is the
// guide to using them.
//
// Everything here draws into a builder in the model's own space, and names its ink groups from the
// `ink` you pass: one object, one group.

import { compose, rotationY, translation, type Vec3 } from '@/engine/mat4';
import { MeshBuilder, NEON, NO_INK, PATTERN, SCREEN } from '@/engine/mesh';
import { insetRing, ringArea, ringBounds } from '../data/map';
import { NEON_COLORS, PALETTE } from '../palette';
import { text, textWidth } from './letters';
import { waterSheet } from './water';
import type { Pt } from './paths';
import { palm } from './plants';
import { bar, rect } from './shapes';

export interface WallOptions {
  /** A palette colour: the wall for `windows`, the glass for `curtain`. */
  color: string;
  /** PATTERN.windows (the default), .curtain, .plaster, .stone, .marble, .brick, .facade … */
  pattern?: number;
  /** For PATTERN.windows: 1 ribbons of glass, 2 tall narrow bays, 3 a big square grid (default: hotel rooms). */
  style?: number;
  ink: string;
  /** Round the corners' shading (for a curved or many-sided outline). */
  smooth?: boolean;
}

/** Walls raised from an outline ([x, z] points, either way round) from y0 to y1. No roof, no floor. */
export function walls(b: MeshBuilder, ring: readonly Pt[], y0: number, y1: number, o: WallOptions): void {
  b.with({ color: o.color, pattern: o.pattern ?? PATTERN.windows, ink: o.ink, ...(o.style !== undefined ? { edge: o.style } : {}) }, () => b.extrude(ring, y0, y1, { cap: 'none', smooth: o.smooth ?? false }));
}

export interface RoofOptions {
  color?: string;
  pattern?: number;
  ink: string;
  /** How thick the roof slab is (default 0.02) and how far it overhangs the walls (default 0: flush). */
  thick?: number;
  overhang?: number;
}

/** A flat roof over an outline at height y: a slab with its air handlers, standing a hair proud so its edge is drawn. */
export function flatRoof(b: MeshBuilder, ring: readonly Pt[], y: number, o: RoofOptions): void {
  const r = o.overhang ? insetRing(ring, -o.overhang) : ring;
  b.with({ color: o.color ?? PALETTE.roofGrey, pattern: o.pattern ?? PATTERN.roofing, ink: o.ink }, () => b.extrude(r, y - 0.004, y + (o.thick ?? 0.02), { cap: 'top' }));
}

export interface TowerOptions extends WallOptions {
  y0?: number;
  roofColor?: string;
  /** A plant room on the roof, set in from the edge (default true for anything over 1.2 tall). */
  plant?: boolean;
}

/** A plain tower: walls from an outline up to height h, a flat roof, a plant room. The start of most hotels. */
export function tower(b: MeshBuilder, ring: readonly Pt[], h: number, o: TowerOptions): void {
  const y0 = o.y0 ?? 0;
  walls(b, ring, y0, h, o);
  flatRoof(b, ring, h, { ink: `${o.ink}-roof`, color: o.roofColor ?? (o.pattern === PATTERN.curtain ? PALETTE.steelDark : PALETTE.roofGrey) });
  if (o.plant ?? h - y0 > 1.2) {
    const bb = ringBounds(ring);
    const inner = insetRing(ring, Math.min(0.12, Math.min(bb.maxX - bb.minX, bb.maxZ - bb.minZ) * 0.22));
    b.with({ color: PALETTE.stuccoGrey, pattern: PATTERN.none, ink: `${o.ink}-plant` }, () => b.extrude(inner, h + 0.02, h + 0.09, { cap: 'top' }));
  }
}

/** A low hall (a casino floor, a mall, a convention hall): shopfront walls and a flat roof. */
export function hall(b: MeshBuilder, ring: readonly Pt[], h: number, o: { color: string; ink: string; roofColor?: string; pattern?: number; y0?: number }): void {
  walls(b, ring, o.y0 ?? 0, h, { color: o.color, pattern: o.pattern ?? PATTERN.facade, ink: o.ink });
  flatRoof(b, ring, h, { ink: `${o.ink}-roof`, color: o.roofColor ?? PALETTE.roofGrey, thick: 0.012 });
}

/**
 * A hipped roof (four slopes meeting at a ridge) over a rectangle about (x, z), w wide and d deep, its
 * eaves at height y and its ridge `rise` above. With w equal to d it is a pyramid. Tiled by default.
 */
export function hipRoof(b: MeshBuilder, x: number, z: number, w: number, d: number, y: number, rise: number, o: { color?: string; pattern?: number; ink: string; turn?: number; overhang?: number }): void {
  const ov = o.overhang ?? 0.03;
  const hw = w / 2 + ov, hd = d / 2 + ov;
  // The ridge runs along the longer side, and is as long as the difference between the sides.
  const along = w >= d;
  const ridge = Math.abs(w - d) / 2;
  const rx = along ? ridge : 0, rz = along ? 0 : ridge;
  b.at(compose(translation(x, y, z), rotationY(o.turn ?? 0)), () =>
    b.with({ color: o.color ?? PALETTE.roofTile, pattern: o.pattern ?? PATTERN.shingles, ink: o.ink }, () => {
      const A: Vec3 = [-hw, 0, hd], B: Vec3 = [hw, 0, hd], C: Vec3 = [hw, 0, -hd], D: Vec3 = [-hw, 0, -hd];
      const R0: Vec3 = [-rx, rise, rz], R1: Vec3 = [rx, rise, -rz];
      if (along) {
        b.quad(A, B, R1, R0); //  the slope facing +z
        b.quad(C, D, R0, R1); //  the slope facing −z
        b.tri(B, C, R1);
        b.tri(D, A, R0);
      } else {
        b.quad(B, C, R1, R0); //  the slope facing +x
        b.quad(D, A, R0, R1); //  the slope facing −x
        b.tri(A, B, R0);
        b.tri(C, D, R1);
      }
      // The eaves' underside, so nothing is seen through from below.
      b.quad(A, D, C, B);
    }),
  );
}

/** A box about (x, z): w wide, d deep, from y0 to y1, turned by `turn`. The current colour, pattern and ink are used. */
export function boxAt(b: MeshBuilder, x: number, z: number, w: number, d: number, y0: number, y1: number, turn = 0): void {
  b.at(compose(translation(x, 0, z), rotationY(turn)), () => b.box([-w / 2, y0, -d / 2], [w / 2, y1, d / 2], y0 <= 0.001 ? { skip: ['bottom'] } : {}));
}

/** A tube or a strip of neon from one point to another, `size` thick. */
export function neonBar(b: MeshBuilder, from: Vec3, to: Vec3, o: { color: string; size?: number; mode?: number; ink: string }): void {
  b.with({ color: o.color, pattern: PATTERN.neon, ink: o.ink, edge: o.mode ?? NEON.steady }, () => bar(b, from, to, (o.size ?? 0.02) / 2, { sides: 4 }));
}

/** Neon round the top edge of an outline at height y: the lit crown of a tower. */
export function neonCrown(b: MeshBuilder, ring: readonly Pt[], y: number, o: { color: string; size?: number; mode?: number; ink: string; out?: number }): void {
  const r = insetRing(ring, -(o.out ?? 0.012));
  for (let i = 0; i < r.length; i++) {
    const a = r[i]!, c = r[(i + 1) % r.length]!;
    neonBar(b, [a[0], y, a[1]], [c[0], y, c[1]], o);
  }
}

export interface SignOptions {
  x: number;
  z: number;
  /** The whole height, and the board's width and height. */
  height: number;
  width: number;
  boardHeight: number;
  /** The neon colour of its border and name. */
  color: string;
  /** What it says (capitals and figures; keep it short). */
  name?: string;
  /** A screen below the name, playing adverts. */
  screen?: boolean;
  /** Which way it faces (radians about the vertical; 0 is +z). It reads from both sides. */
  turn?: number;
  ink: string;
  /** How its border moves. Default: a running chase of bulbs. */
  mode?: number;
}

/**
 * A pylon sign, as stands at the kerb of every resort: two legs, a board with the name in lights, a
 * running border and, if you like, a screen. It reads from both sides.
 */
export function pylonSign(b: MeshBuilder, o: SignOptions): void {
  const { height: H, width: W, boardHeight: BH } = o;
  const top = H, foot = H - BH, depth = Math.min(0.09, W * 0.18);
  b.at(compose(translation(o.x, 0, o.z), rotationY(o.turn ?? 0)), () => {
    b.with({ color: PALETTE.stuccoGrey, pattern: PATTERN.plaster, ink: `${o.ink}-legs` }, () => {
      for (const sx of [-1, 1]) b.box([sx * W * 0.32 - 0.03, 0, -depth * 0.4], [sx * W * 0.32 + 0.03, foot, depth * 0.4], { skip: ['bottom'] });
    });
    b.with({ color: PALETTE.metal, pattern: PATTERN.none, ink: `${o.ink}-board` }, () => b.box([-W / 2, foot, -depth / 2], [W / 2, top, depth / 2]));
    const screenH = o.screen ? BH * 0.5 : 0;
    for (const face of [1, -1]) {
      const zf = (depth / 2 + 0.004) * face;
      if (o.screen) {
        b.with({ color: o.color, pattern: PATTERN.screen, ink: `${o.ink}-board`, edge: SCREEN.adverts }, () => {
          const y0 = foot + BH * 0.06, y1 = foot + screenH;
          if (face > 0) b.quad([-W * 0.44, y0, zf], [W * 0.44, y0, zf], [W * 0.44, y1, zf], [-W * 0.44, y1, zf]);
          else b.quad([W * 0.44, y0, zf], [-W * 0.44, y0, zf], [-W * 0.44, y1, zf], [W * 0.44, y1, zf]);
        });
      }
      if (o.name) {
        const room = BH - screenH - BH * 0.2;
        const size = Math.min(room, (W * 0.84 * 7) / Math.max(1, o.name.length * 6 - 1));
        b.with({ color: NEON_COLORS.white, pattern: PATTERN.neon, ink: `${o.ink}-board` }, () => text(b, o.name!, { size, y: foot + screenH + (BH - screenH - size) / 2, z: zf, turn: face > 0 ? 0 : Math.PI }));
      }
    }
    // The border: bulbs chasing round the board.
    const e = depth / 2 + 0.006;
    const corners: Vec3[] = [[-W / 2, foot, e], [W / 2, foot, e], [W / 2, top, e], [-W / 2, top, e]];
    for (const s of [1, -1]) for (let i = 0; i < 4; i++) {
      const p = corners[i]!, q = corners[(i + 1) % 4]!;
      neonBar(b, [p[0], p[1], p[2] * s], [q[0], q[1], q[2] * s], { color: o.color, size: 0.022, mode: o.mode ?? NEON.chase, ink: `${o.ink}-board` });
    }
  });
}

/** A name in lights on a wall: lettering facing `turn`, its foot's middle at (x, y, z), fitted to `width`. */
export function wallName(b: MeshBuilder, name: string, o: { x: number; y: number; z: number; width: number; maxSize?: number; color: string; turn?: number; ink: string; mode?: number; bulbs?: boolean }): void {
  const size = Math.min(o.maxSize ?? 1, (o.width * 7) / Math.max(1, name.length * 6 - 1));
  b.with({ color: o.color, pattern: PATTERN.neon, ink: o.ink, edge: o.mode ?? NEON.steady }, () => text(b, name, { size, x: o.x, y: o.y, z: o.z, turn: o.turn ?? 0, bulbs: o.bulbs ?? false }));
  void textWidth;
}

/** A row of palms from one point of the ground to another, `count` of them, each its own tree. */
export function palmRow(b: MeshBuilder, from: Pt, to: Pt, count: number, seed: number, height = 0.26, ink = 'palms'): void {
  for (let i = 0; i < count; i++) {
    const t = count === 1 ? 0.5 : i / (count - 1);
    const m = new MeshBuilder({ ink: `${ink}:${seed}:${i}`, soft: true });
    palm(m, seed + i * 13, height);
    b.add(m, translation(from[0] + (to[0] - from[0]) * t, 0, from[1] + (to[1] - from[1]) * t));
  }
}

/** A canopy on columns (a porte-cochère, a walkway's cover) over a rectangle about (x, z). */
export function canopy(b: MeshBuilder, x: number, z: number, w: number, d: number, y: number, o: { color?: string; ink: string; turn?: number; lit?: string }): void {
  b.at(compose(translation(x, 0, z), rotationY(o.turn ?? 0)), () => {
    b.with({ color: o.color ?? PALETTE.stuccoWhite, pattern: PATTERN.none, ink: `${o.ink}` }, () => b.box([-w / 2, y, -d / 2], [w / 2, y + 0.035, d / 2]));
    b.with({ color: PALETTE.stoneShade, pattern: PATTERN.none, ink: `${o.ink}-cols` }, () => {
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box([sx * (w / 2 - 0.04) - 0.018, 0, sz * (d / 2 - 0.04) - 0.018], [sx * (w / 2 - 0.04) + 0.018, y, sz * (d / 2 - 0.04) + 0.018], { skip: ['bottom', 'top'] });
    });
    // Its underside is all lamps.
    if (o.lit) b.with({ color: o.lit, pattern: PATTERN.glow, ink: `${o.ink}` }, () => b.quad([-w / 2 + 0.02, y - 0.002, -d / 2 + 0.02], [w / 2 - 0.02, y - 0.002, -d / 2 + 0.02], [w / 2 - 0.02, y - 0.002, d / 2 - 0.02], [-w / 2 + 0.02, y - 0.002, d / 2 - 0.02]));
  });
}

/** A paved or planted pad on the ground under a model: its forecourt, its garden. */
export function pad(b: MeshBuilder, ring: readonly Pt[], o: { color?: string; pattern?: number; ink: string; y?: number }): void {
  b.with({ color: o.color ?? PALETTE.concrete, pattern: o.pattern ?? PATTERN.paving, ink: o.ink }, () => b.extrude(ring, 0.006, o.y ?? 0.014, { cap: 'top' }));
}

/** An outline grown (k above 1) or shrunk about its own middle: a quick way to stand a band proud of a wall. */
export function scaled(ring: readonly Pt[], k: number): Pt[] {
  let cx = 0, cz = 0;
  for (const p of ring) {
    cx += p[0];
    cz += p[1];
  }
  cx /= ring.length;
  cz /= ring.length;
  return ring.map(([x, z]) => [cx + (x - cx) * k, cz + (z - cz) * k] as Pt);
}

/** How far forward (+z) an outline reaches at a given x: where its front wall is there. */
export function frontOf(ring: readonly Pt[], x: number): number {
  let best = -Infinity;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!, c = ring[(i + 1) % ring.length]!;
    if ((a[0] - x) * (c[0] - x) > 0 || a[0] === c[0]) continue;
    best = Math.max(best, a[1] + ((x - a[0]) / (c[0] - a[0])) * (c[1] - a[1]));
  }
  return best === -Infinity ? 0 : best;
}

/** A band standing proud of a wall all the way round an outline: a cornice, a belt course. */
export function band(b: MeshBuilder, ring: readonly Pt[], y0: number, y1: number, o: { color?: string; ink: string; out?: number; pattern?: number }): void {
  b.with({ color: o.color ?? PALETTE.stuccoWhite, pattern: o.pattern ?? PATTERN.none, ink: o.ink }, () => b.extrude(insetRing(ring, -(o.out ?? 0.02)), y0, y1));
}

/**
 * A fountain's jet, one unit tall, from a nozzle at the origin: churned white water the pen leaves
 * alone. Make it a part and stretch it (scale y) to the height the water should reach.
 */
export function jet(b: MeshBuilder, r = 0.018): void {
  b.with({ color: PALETTE.foam, pattern: PATTERN.foam, inkId: NO_INK }, () => b.lathe([[r, 0], [r * 0.6, 0.75], [r * 0.9, 0.93], [0, 1]], { segments: 5 }));
}

/** A pool, a canal, a basin: a sheet of water in the shape of an outline, with a pale shore. */
export function pool(b: MeshBuilder, ring: readonly Pt[], o: { ink: string; y?: number; color?: string }): void {
  b.with({ color: o.color ?? PALETTE.water, pattern: PATTERN.water, ink: o.ink }, () => waterSheet(b, ring, o.y ?? 0.02));
}

/**
 * An LED screen on a wall: a panel w wide and h tall whose foot's middle is at (x, y, z), facing `turn`
 * (0 is +z). It shows moving colour day and night; `mode` is one of SCREEN (adverts for a billboard).
 * `color` tints it.
 */
export function screenPanel(b: MeshBuilder, o: { x: number; y: number; z: number; w: number; h: number; turn?: number; color?: string; mode?: number; ink: string; back?: boolean }): void {
  b.at(compose(translation(o.x, o.y, o.z), rotationY(o.turn ?? 0)), () =>
    b.with({ color: o.color ?? NEON_COLORS.blue, pattern: PATTERN.screen, ink: o.ink, edge: o.mode ?? SCREEN.adverts }, () => {
      b.quad([-o.w / 2, 0, 0], [o.w / 2, 0, 0], [o.w / 2, o.h, 0], [-o.w / 2, o.h, 0]);
      if (o.back) b.quad([o.w / 2, 0, -0.01], [-o.w / 2, 0, -0.01], [-o.w / 2, o.h, -0.01], [o.w / 2, o.h, -0.01]);
    }),
  );
}

/**
 * Walls between two outlines of the same number of points, one at y0 and one at y1: a tapered tower,
 * a mansard, a stepped crown. No caps (add a flatRoof on the upper outline).
 */
export function loft(b: MeshBuilder, lower: readonly Pt[], upper: readonly Pt[], y0: number, y1: number, o: WallOptions): void {
  const n = Math.min(lower.length, upper.length);
  // Outward faces need the outline counter-clockwise seen from above (z runs south: a negative shoelace).
  let area = 0;
  for (let i = 0; i < n; i++) {
    const p = lower[i]!, q = lower[(i + 1) % n]!;
    area += p[0] * q[1] - q[0] * p[1];
  }
  const flip = area > 0;
  b.with({ color: o.color, pattern: o.pattern ?? PATTERN.windows, ink: o.ink, ...(o.style !== undefined ? { edge: o.style } : {}) }, () => {
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const a = lower[i]!, c = lower[j]!, d = upper[j]!, e = upper[i]!;
      if (flip) b.quad([c[0], y0, c[1]], [a[0], y0, a[1]], [e[0], y1, e[1]], [d[0], y1, d[1]]);
      else b.quad([a[0], y0, a[1]], [c[0], y0, c[1]], [d[0], y1, d[1]], [e[0], y1, e[1]]);
    }
  });
}

/** A gabled roof over a rectangle about (x, z): two slopes meeting at a ridge along its longer side, and the two gable ends. */
export function gableRoof(b: MeshBuilder, x: number, z: number, w: number, d: number, y: number, rise: number, o: { color?: string; pattern?: number; ink: string; turn?: number; wall?: string }): void {
  const hw = w / 2 + 0.02, hd = d / 2 + 0.02;
  b.at(compose(translation(x, y, z), rotationY(o.turn ?? 0)), () => {
    const along = w >= d;
    b.with({ color: o.color ?? PALETTE.roofTile, pattern: o.pattern ?? PATTERN.shingles, ink: o.ink }, () => {
      if (along) {
        b.quad([-hw, 0, hd], [hw, 0, hd], [hw, rise, 0], [-hw, rise, 0]);
        b.quad([hw, 0, -hd], [-hw, 0, -hd], [-hw, rise, 0], [hw, rise, 0]);
      } else {
        b.quad([hw, 0, hd], [hw, 0, -hd], [0, rise, -hd], [0, rise, hd]);
        b.quad([-hw, 0, -hd], [-hw, 0, hd], [0, rise, hd], [0, rise, -hd]);
      }
    });
    b.with({ color: o.wall ?? PALETTE.stucco, pattern: PATTERN.plaster, ink: o.ink }, () => {
      if (along) {
        b.tri([-hw + 0.02, 0, -hd], [-hw + 0.02, 0, hd], [-hw + 0.02, rise, 0]);
        b.tri([hw - 0.02, 0, hd], [hw - 0.02, 0, -hd], [hw - 0.02, rise, 0]);
      } else {
        b.tri([-hw, 0, hd - 0.02], [hw, 0, hd - 0.02], [0, rise, hd - 0.02]);
        b.tri([hw, 0, -hd + 0.02], [-hw, 0, -hd + 0.02], [0, rise, -hd + 0.02]);
      }
    });
  });
}

/** A row of columns from one point of the ground to another, with a beam across their heads. */
export function colonnade(b: MeshBuilder, from: Pt, to: Pt, count: number, h: number, o: { color?: string; ink: string; r?: number; beam?: number }): void {
  const r = o.r ?? 0.018;
  b.with({ color: o.color ?? PALETTE.marble, pattern: PATTERN.marble, ink: `${o.ink}-cols` }, () => {
    for (let i = 0; i < count; i++) {
      const t = count === 1 ? 0.5 : i / (count - 1);
      b.at(translation(from[0] + (to[0] - from[0]) * t, 0, from[1] + (to[1] - from[1]) * t), () => b.lathe([[r * 1.3, 0], [r, 0.02], [r * 0.9, h - 0.02], [r * 1.3, h]], { segments: 6 }));
    }
  });
  if (o.beam ?? 0.03) b.with({ color: o.color ?? PALETTE.marble, pattern: PATTERN.none, ink: `${o.ink}-beam` }, () => bar(b, [from[0], h + (o.beam ?? 0.03) / 2, from[1]], [to[0], h + (o.beam ?? 0.03) / 2, to[1]], (o.beam ?? 0.03) / 2 + r, { sides: 4 }));
}

/**
 * A big top: a round tent of alternating gores in two colours, r across at its eaves at height y0 and
 * rising to a point at y1, on a low wall.
 */
export function tent(b: MeshBuilder, x: number, z: number, r: number, y0: number, y1: number, o: { colors: [string, string]; ink: string; gores?: number; wall?: string }): void {
  const n = (o.gores ?? 16) & ~1;
  b.at(translation(x, 0, z), () => {
    b.with({ color: o.wall ?? PALETTE.stuccoWhite, pattern: PATTERN.none, ink: `${o.ink}-wall` }, () => b.lathe([[r * 0.97, 0], [r * 0.97, y0]], { segments: n }));
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2;
      const p0: Vec3 = [Math.cos(a0) * r, y0, Math.sin(a0) * r], p1: Vec3 = [Math.cos(a1) * r, y0, Math.sin(a1) * r];
      // A gore sags a little between the pole and the eave, as canvas does: two flat pieces.
      const mid = 0.45, sag = (y1 - y0) * 0.36;
      const m0: Vec3 = [p0[0] * mid, y0 + sag, p0[2] * mid], m1: Vec3 = [p1[0] * mid, y0 + sag, p1[2] * mid];
      b.with({ color: o.colors[i % 2]!, pattern: PATTERN.cloth, ink: o.ink }, () => {
        b.quad(p1, p0, m0, m1);
        b.tri(m1, m0, [0, y1, 0]);
      });
    }
  });
}

/** A tower crane on a building site: a mast, a long jib and a short counter-jib, in construction yellow. */
export function crane(b: MeshBuilder, x: number, z: number, h: number, o: { ink: string; turn?: number; reach?: number }): void {
  const reach = o.reach ?? h * 0.55;
  b.at(compose(translation(x, 0, z), rotationY(o.turn ?? 0)), () => {
    b.with({ color: PALETTE.yellow, pattern: PATTERN.metal, ink: o.ink }, () => {
      b.box([-0.018, 0, -0.018], [0.018, h, 0.018], { skip: ['bottom'] });
      b.box([-reach * 0.3, h, -0.012], [reach, h + 0.024, 0.012]);
      b.box([-0.03, h + 0.024, -0.03], [0.03, h + 0.09, 0.03]);
      bar(b, [0, h + 0.09, 0], [reach * 0.9, h + 0.024, 0], 0.004, { sides: 3 });
      bar(b, [0, h + 0.09, 0], [-reach * 0.28, h + 0.024, 0], 0.004, { sides: 3 });
    });
    b.with({ color: PALETTE.concreteDark, pattern: PATTERN.none, ink: `${o.ink}-weight` }, () => b.box([-reach * 0.3, h - 0.04, -0.025], [-reach * 0.2, h, 0.025]));
    b.with({ color: NEON_COLORS.red, pattern: PATTERN.glow, ink: `${o.ink}-light`, edge: 208 }, () => b.box([-0.01, h + 0.09, -0.01], [0.01, h + 0.11, 0.01]));
  });
}

export { rect };
