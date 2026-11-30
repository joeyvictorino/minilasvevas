// Green and blue: the golf courses and parks, and every pool, pond and lake, where they really are
// (src/vegas/data/map.ts, from OpenStreetMap). In a desert city these are the colour.

import { translation } from '@/engine/mat4';
import { MeshBuilder, PATTERN, type MeshData } from '@/engine/mesh';
import { rand } from '@/engine/rand';
import { MAP, inRing, insetRing, ringArea, ringBounds, type Area } from './data/map';
import type { Occupancy } from './kit/occupancy';
import type { Pt } from './kit/paths';
import { palm, roundTree } from './kit/plants';
import { circle } from './kit/shapes';
import { PALETTE } from './palette';

const SEED = 0x6e3;

/** Points scattered inside a ring: about `per` to a square unit, the same ones every time. */
export function scatter(ring: readonly Pt[], per: number, seed: number): Pt[] {
  const bb = ringBounds(ring);
  const area = (bb.maxX - bb.minX) * (bb.maxZ - bb.minZ);
  const tries = Math.ceil(area * per);
  const out: Pt[] = [];
  for (let i = 0; i < tries; i++) {
    const x = bb.minX + rand(seed, 'x', i) * (bb.maxX - bb.minX), z = bb.minZ + rand(seed, 'z', i) * (bb.maxZ - bb.minZ);
    if (inRing(ring, x, z)) out.push([x, z]);
  }
  return out;
}

/** A sheet of water in the shape of a ring, with the shore's distance written in so the shader can draw its edge. */
export function waterSheet(b: MeshBuilder, ring: readonly Pt[], y = 0.02): void {
  const area = Math.abs(ringArea(ring));
  const d = Math.min(0.22, Math.sqrt(area) * 0.16);
  // A pool too small for a shore band is one plain sheet.
  if (d < 0.035 || ring.length > 60) {
    b.with({ edge: 0.35 }, () => b.extrude(ring, y - 0.004, y, { cap: 'top' }));
    return;
  }
  const inner = insetRing(ring, d);
  const n = ring.length;
  // Seen from above the top face must run counter-clockwise; the ring may run either way.
  const ccwFromAbove = ringArea(ring) < 0;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const a = ring[i]!, c = ring[j]!, e = inner[j]!, f = inner[i]!;
    if (ccwFromAbove) b.quad([a[0], y, a[1]], [c[0], y, c[1]], [e[0], y, e[1]], [f[0], y, f[1]], { edge: [0, 0, d, d] });
    else b.quad([c[0], y, c[1]], [a[0], y, a[1]], [f[0], y, f[1]], [e[0], y, e[1]], { edge: [0, 0, d, d] });
  }
  b.with({ edge: d }, () => b.extrude(inner, y - 0.004, y, { cap: 'top' }));
}

export function buildGreen(occ: Occupancy): MeshData {
  const out = new MeshBuilder({ ink: 'green', soft: true });
  const lawn = (a: Area, i: number, kind: 'golf' | 'park'): void => {
    occ.ring(a.ring, 0.05);
    out.with({ color: kind === 'golf' ? PALETTE.grass : PALETTE.grassDark, pattern: PATTERN.grass, ink: `${kind}${i}` }, () => out.extrude(a.ring, 0.004, 0.012, { cap: 'top' }));
    const seed = SEED ^ (i * 977 + (kind === 'golf' ? 5 : 11));
    // Trees: a few to the square unit, more in a park than on a fairway.
    scatter(a.ring, kind === 'golf' ? 0.9 : 2.2, seed).forEach((p, k) => {
      const m = new MeshBuilder({ ink: `${kind}${i}:t${k}`, soft: true });
      if (rand(seed, 'palm', k) < (kind === 'golf' ? 0.3 : 0.15)) palm(m, seed + k, 0.26);
      else roundTree(m, seed + k, 0.19);
      out.add(m, translation(p[0], 0.012, p[1]));
    });
    // Bunkers: pale kidney shapes on a golf course.
    if (kind === 'golf') {
      scatter(a.ring, 0.18, seed + 99).forEach((p, k) => {
        const r = 0.12 + rand(seed, 'br', k) * 0.12;
        out.with({ color: PALETTE.desertPale, pattern: PATTERN.sand, ink: `bunker${i}:${k}` }, () => out.extrude(circle(r, 9, p[0], p[1], rand(seed, 'ba', k)).map(([x, z], q) => [x + (q % 3 === 0 ? r * 0.25 : 0), z] as Pt), 0.012, 0.016, { cap: 'top' }));
      });
    }
  };
  MAP.golf.forEach((a, i) => lawn(a, i, 'golf'));
  MAP.parks.forEach((a, i) => lawn(a, i, 'park'));

  MAP.water.forEach((a, i) => {
    occ.ring(a.ring, 0.04);
    out.with({ color: PALETTE.water, pattern: PATTERN.water, ink: `water${i}` }, () => waterSheet(out, a.ring, 0.018));
  });
  return out.build();
}

/** The outline of a named sheet of water (the largest of that name), for a model that stands in it. */
export function waterNamed(name: string): Pt[] | null {
  let best: Pt[] | null = null, size = 0;
  for (const a of MAP.water) {
    if (a.name !== name) continue;
    const s = Math.abs(ringArea(a.ring));
    if (s > size) {
      size = s;
      best = a.ring;
    }
  }
  return best;
}
