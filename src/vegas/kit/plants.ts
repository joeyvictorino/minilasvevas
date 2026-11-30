// Plants, each from a seed so no two are clones: the fan palms that line the Strip, the shade trees
// of parks and golf courses, the cypress of resort gardens, and desert scrub.
//
// They are small on this table (a palm is a quarter of a unit tall), so they are built from very few
// triangles and one ink group each: a crown reads by its outline, not by its leaves. Crowns sway.
// The round tree and the cypress follow littlecity.io's (scenarios/look/fixtures/tree.gen.ts, MIT,
// Derek Yao and contributors); the palm is new.

import { rotationY, rotationZ, translation, compose } from '@/engine/mat4';
import { parseColor, PATTERN, type MeshBuilder } from '@/engine/mesh';
import { rand } from '@/engine/rand';
import { PALETTE } from '../palette';
import { blob } from './shapes';

/** A palette colour nudged a little lighter or darker and warmer or cooler. */
export function vary(hex: string, r: number, amount = 1): [number, number, number] {
  const [cr, cg, cb] = parseColor(hex);
  const light = 1 + (r - 0.5) * 0.12 * amount;
  const warm = (((r * 7.31) % 1) - 0.5) * 10 * amount;
  const clamp = (v: number): number => Math.max(0, Math.min(255, Math.round(v)));
  return [clamp(cr * light + warm), clamp(cg * light), clamp(cb * light - warm)];
}

/**
 * A fan palm about `height` tall at the builder's origin: a slim leaning trunk and a crown of drooping
 * fronds. `ink` names it (one palm, one outline).
 */
export function palm(b: MeshBuilder, seed: number, height = 0.28, ink: string | number = 'palm'): void {
  const r = (...p: (string | number)[]): number => rand(seed, ...p);
  const h = height * (0.82 + r('h') * 0.36);
  const lean = (r('lean') - 0.5) * 0.16, turn = r('turn') * Math.PI * 2;
  const tr = 0.011 + h * 0.018;
  b.at(compose(rotationY(turn), rotationZ(lean)), () => {
    b.with({ color: vary(PALETTE.trunk, r('tc'), 0.6), pattern: PATTERN.bark, ink: `${ink}-trunk` }, () => b.lathe([[tr * 1.25, 0], [tr, h * 0.5], [tr * 0.85, h]], { segments: 5 }));
    const fronds = 6 + Math.floor(r('n') * 2);
    const reach = h * (0.3 + r('reach') * 0.08);
    b.with({ color: vary(PALETTE.palm, r('lc')), pattern: PATTERN.leaves, ink: `${ink}-crown`, sway: (x, y, z) => Math.min(1, Math.hypot(x, z) / reach) * 0.9 }, () => {
      for (let i = 0; i < fronds; i++) {
        const a = (i / fronds) * Math.PI * 2 + (r('fa', i) - 0.5) * 0.4;
        const len = reach * (0.8 + r('fl', i) * 0.4), wide = len * 0.2;
        const droop = len * (0.25 + r('fd', i) * 0.25);
        b.at(compose(translation(0, h, 0), rotationY(a)), () => {
          // A frond: out and a little up, then over and down to its tip. Both faces are drawn.
          const root: [number, number, number][] = [[0.005, 0, -wide * 0.3], [0.005, 0, wide * 0.3]];
          const mid: [number, number, number][] = [[len * 0.55, len * 0.12, -wide], [len * 0.55, len * 0.12, wide]];
          const tip: [number, number, number] = [len, len * 0.12 - droop, 0];
          b.quad(root[0]!, root[1]!, mid[1]!, mid[0]!);
          b.quad(root[1]!, root[0]!, mid[0]!, mid[1]!);
          b.tri(mid[0]!, mid[1]!, tip);
          b.tri(mid[1]!, mid[0]!, tip);
        });
      }
      // The heart of the crown, so it is not hollow from above.
      blob(b, 0, h + reach * 0.03, 0, reach * 0.2, reach * 0.14, reach * 0.2, 6);
    });
  });
}

/** A shade tree (ash, mesquite, olive): a trunk and a crown of one or two soft masses. */
export function roundTree(b: MeshBuilder, seed: number, height = 0.2, ink: string | number = 'tree'): void {
  const r = (...p: (string | number)[]): number => rand(seed, ...p);
  const h = height * (0.8 + r('h') * 0.4);
  const th = h * 0.4, R = h * (0.34 + r('R') * 0.1);
  b.with({ color: vary(PALETTE.trunk, r('tc'), 0.6), pattern: PATTERN.bark, ink: `${ink}-trunk` }, () => b.at(rotationZ((r('lean') - 0.5) * 0.14), () => b.lathe([[h * 0.045, 0], [h * 0.035, th]], { segments: 5 })));
  b.with({ color: vary(r('kind') < 0.35 ? PALETTE.leafDark : PALETTE.leaf, r('lc')), pattern: PATTERN.leaves, ink: `${ink}-crown`, sway: 0.7 }, () => {
    blob(b, 0, th + R * 0.7, 0, R, R * 0.85, R, 6);
    if (r('two') < 0.55) {
      const a = r('a') * Math.PI * 2;
      blob(b, Math.cos(a) * R * 0.6, th + R * (0.5 + r('y') * 0.5), Math.sin(a) * R * 0.6, R * 0.62, R * 0.55, R * 0.62, 6);
    }
  });
}

/** An Italian cypress: a dark slim flame, the exclamation mark of every resort garden. */
export function cypress(b: MeshBuilder, seed: number, height = 0.3, ink: string | number = 'cypress'): void {
  const r = (...p: (string | number)[]): number => rand(seed, ...p);
  const h = height * (0.8 + r('h') * 0.4), rad = h * 0.13;
  b.with({ color: vary(PALETTE.leafDark, r('c')), pattern: PATTERN.leaves, ink: `${ink}-crown`, sway: (_x, y) => Math.min(1, Math.max(0, y / h)) * 0.6 }, () =>
    b.lathe([[rad * 0.5, 0.01], [rad, h * 0.3], [rad * 0.8, h * 0.65], [0, h]], { segments: 6 }),
  );
}

/** Desert scrub or a clipped hedge ball: one low mass. */
export function shrub(b: MeshBuilder, seed: number, size = 0.06, ink: string | number = 'shrub', color: string = PALETTE.shrub): void {
  const r = (...p: (string | number)[]): number => rand(seed, ...p);
  const s = size * (0.75 + r('s') * 0.5);
  b.with({ color: vary(color, r('c'), 0.8), pattern: PATTERN.leaves, ink: `${ink}`, sway: 0.2 }, () => blob(b, 0, s * 0.5, 0, s, s * 0.62, s, 6));
}
