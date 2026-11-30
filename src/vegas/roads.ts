// The roads: the valley's real freeways and main streets (src/vegas/data/map.ts, from OpenStreetMap),
// laid on the table as ribbons the road patterns can paint lanes and traffic on.
//
// They are where they really are, but wider than life: at the map's scale the Strip would be a
// hairline. On a divided road each carriageway is a line of its own on the map; each is laid a little
// to its own right, so the pair makes one street with a median between and neither overlaps the other.

import { MeshBuilder, PATTERN, type MeshData } from '@/engine/mesh';
import { MAP, type Road } from './data/map';
import { ribbon, type Pt } from './kit/paths';
import { PALETTE } from './palette';

interface Lay {
  /** The ribbon's width, world units. */
  width: number;
  /** Laid this far to the right of the map's line. */
  shift: number;
  /** The share of the pattern's lanes it shows: 1 is the whole road, 0.5 one carriageway of it. */
  lanes: number;
  y: number;
  pattern: number;
  color: string;
  ink: string;
}

/** True for the part of Las Vegas Boulevard that is the Strip, and for its continuation to downtown. */
export const isTheStrip = (r: Road): boolean => /Las Vegas Boulevard/.test(r.name);

function layOf(r: Road): Lay {
  if (r.cls === 'freeway') return { width: r.oneway ? 0.52 : 0.95, shift: r.oneway ? 0.12 : 0, lanes: r.oneway ? 0.5 : 1, y: 0.03, pattern: PATTERN.freeway, color: PALETTE.asphaltDark, ink: 'freeways' };
  if (r.cls === 'ramp') return { width: 0.17, shift: 0, lanes: 0.125, y: 0.026, pattern: PATTERN.freeway, color: PALETTE.asphaltDark, ink: 'freeways' };
  if (isTheStrip(r)) return { width: r.oneway ? 0.32 : 0.56, shift: r.oneway ? 0.075 : 0, lanes: r.oneway ? 0.5 : 1, y: 0.022, pattern: PATTERN.road, color: PALETTE.asphalt, ink: 'roads' };
  // The smaller streets are their real width and plain: a through street, and the street houses stand on.
  if (r.cls === 'street') return { width: 0.2, shift: 0, lanes: 1, y: 0.012, pattern: PATTERN.street, color: PALETTE.asphalt, ink: 'roads' };
  if (r.cls === 'lane') return { width: 0.125, shift: 0, lanes: 1, y: 0.01, pattern: PATTERN.street, color: PALETTE.asphalt, ink: 'roads' };
  if (r.cls === 'primary') return { width: r.oneway ? 0.26 : 0.46, shift: r.oneway ? 0.05 : 0, lanes: r.oneway ? 0.5 : 1, y: 0.018, pattern: PATTERN.road, color: PALETTE.asphalt, ink: 'roads' };
  return { width: r.oneway ? 0.19 : 0.34, shift: r.oneway ? 0.03 : 0, lanes: r.oneway ? 0.25 : 0.5, y: 0.014, pattern: PATTERN.road, color: PALETTE.asphalt, ink: 'roads' };
}

/** A line moved sideways to its right by `d`. */
export function shifted(line: readonly Pt[], d: number): Pt[] {
  if (d === 0) return [...line];
  const n = line.length;
  return line.map((p, i) => {
    const a = line[Math.max(0, i - 1)]!, c = line[Math.min(n - 1, i + 1)]!;
    const dx = c[0] - a[0], dz = c[1] - a[1];
    const len = Math.hypot(dx, dz) || 1;
    // The right-hand side of travel: east is on your right when you go north (toward −z).
    return [p[0] - (dz / len) * d, p[1] + (dx / len) * d] as Pt;
  });
}

export function buildRoads(): MeshData {
  // Every street is one surface (no ink line where two cross); the freeways are another, so a freeway
  // is drawn passing over the streets it bridges.
  const b = new MeshBuilder({ ink: 'roads', soft: true });
  const order: Road['cls'][] = ['lane', 'street', 'secondary', 'primary', 'ramp', 'freeway'];
  for (const cls of order) {
    for (const r of MAP.roads) {
      if (r.cls !== cls) continue;
      const lay = layOf(r);
      b.with({ color: lay.color, pattern: lay.pattern, ink: lay.ink }, () => ribbon(b, shifted(r.line, lay.shift), lay.width, { y: lay.y, lanes: lay.lanes }));
    }
  }
  return b.build();
}

/** Every road as the strip of ground it covers: [line, half width], for clearing buildings off it. */
export function roadFootprints(): { line: Pt[]; half: number }[] {
  // (The smaller streets are no wider than life, and clear nothing.)
  return MAP.roads.filter((r) => r.cls !== 'street' && r.cls !== 'lane').map((r) => {
    const lay = layOf(r);
    return { line: shifted(r.line, lay.shift), half: lay.width / 2 };
  });
}
