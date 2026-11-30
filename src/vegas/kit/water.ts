// Water lying flat: lakes, pools, canals.

import type { MeshBuilder } from '@/engine/mesh';
import { insetRing, ringArea } from '../data/map';
import type { Pt } from './paths';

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
