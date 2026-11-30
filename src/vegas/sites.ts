// The ground each place stands on: for every landmark of src/content/places.ts, where it is and
// which part of the table belongs to it. The buildings of the city model that stand on that ground
// are the landmark: together they light up under the pointer and open its panel.
//
// A site is written in a frame of its own: its origin at a latitude and longitude, +z toward the
// compass bearing given (for a resort on the Strip, toward the Boulevard), +x to the left of
// someone looking that way, and its ground as rectangles [minX, minZ, maxX, maxZ] in that frame, in
// world units (100 m).

import { facing, toWorld } from './geo';
import type { Pt } from './kit/paths';

export interface Site {
  lat: number;
  lon: number;
  bearing: number;
  ground: [number, number, number, number][];
}

export const SITES: Record<string, Site> = {
  'allegiant-stadium': { lat: 36.0907, lon: -115.1833, bearing: 90, ground: [[-2.7, -1.6, 2.1, 1.6]] },
  aria: { lat: 36.1073, lon: -115.1768, bearing: 90, ground: [[-2.45, -2.75, 2.2, 3.25], [2.2, -1.85, 2.8, -0.3]] },
  ballpark: { lat: 36.0994, lon: -115.1716, bearing: 0, ground: [[-1.6, -1.4, 0.95, 1.35]] },
  bellagio: { lat: 36.1129, lon: -115.1765, bearing: 90, ground: [[-3.1, -3, 1.85, 3.25]] },
  'caesars-palace': { lat: 36.1163, lon: -115.1752, bearing: 90, ground: [[-1.5, -3.9, 2.25, 1.75]] },
  'circus-circus': { lat: 36.1376, lon: -115.165, bearing: 90, ground: [[-1.4, -2.2, 1.55, 2.4]] },
  'container-park': { lat: 36.1678, lon: -115.1389, bearing: 27, ground: [[-0.5, -0.45, 0.5, 0.45]] },
  'convention-center': { lat: 36.1307, lon: -115.1515, bearing: 270, ground: [[-3.5, -4.3, 3, 3], [-6, 3, -2, 7.3]] },
  cosmopolitan: { lat: 36.1099, lon: -115.1745, bearing: 90, ground: [[-0.65, -2.35, 0.65, 1.2]] },
  excalibur: { lat: 36.0988, lon: -115.1754, bearing: 90, ground: [[-1.2, -1.35, 1.35, 1.1]] },
  flamingo: { lat: 36.1163, lon: -115.1712, bearing: 270, ground: [[-1.4, -1, 1.15, 1.7]] },
  fontainebleau: { lat: 36.1378, lon: -115.1596, bearing: 270, ground: [[-1.15, -1.95, 1.65, 1.1], [-0.65, 1.1, 1.65, 1.9]] },
  'fremont-street': { lat: 36.17065, lon: -115.1442, bearing: 206, ground: [[-3.55, -1.6, 2.38, 2.7]] },
  'grand-prix-plaza': { lat: 36.1102, lon: -115.1617, bearing: 312, ground: [[-1.4, -0.5, 2.2, 1.05]] },
  'hard-rock': { lat: 36.1212, lon: -115.1741, bearing: 90, ground: [[-1, -1.6, 1.45, 1.45]] },
  'high-roller': { lat: 36.11765, lon: -115.16815, bearing: 270, ground: [[-1.55, -0.45, 1.55, 0.6]] },
  linq: { lat: 36.1184, lon: -115.1711, bearing: 270, ground: [[-1.95, -2, 0.92, 1.7]] },
  luxor: { lat: 36.0955, lon: -115.1758, bearing: 90, ground: [[-1.4, -1.35, 2.35, 2.55]] },
  'mandalay-bay': { lat: 36.092, lon: -115.1748, bearing: 90, ground: [[-5.8, -2.5, 2.9, 1.35], [0.8, -2.8, 1.7, -2.4]] },
  'mgm-grand': { lat: 36.1026, lon: -115.1697, bearing: 270, ground: [[-1.9, -2.3, 1.7, 2.15], [0.3, 2.1, 1.7, 2.72], [-3.1, -1.55, -1.75, -0.45]] },
  'mob-museum': { lat: 36.1728, lon: -115.1413, bearing: 209, ground: [[-0.5, -0.4, 0.5, 0.45]] },
  'neon-museum': { lat: 36.1769, lon: -115.1353, bearing: 295, ground: [[-0.6, -0.85, 0.6, 0.3]] },
  'new-york-new-york': { lat: 36.1021, lon: -115.1745, bearing: 90, ground: [[-1.1, -1.2, 1.25, 1.2]] },
  paris: { lat: 36.1125, lon: -115.1712, bearing: 270, ground: [[-0.75, -2.2, 1.42, 1.35]] },
  'planet-hollywood': { lat: 36.11, lon: -115.1712, bearing: 270, ground: [[-1.35, -2.45, 1.05, 1.35], [1.05, -1.3, 1.95, 1.35]] },
  'resorts-world': { lat: 36.134, lon: -115.1675, bearing: 90, ground: [[-2.5, -1.45, 1.8, 3]] },
  sahara: { lat: 36.1421, lon: -115.1564, bearing: 270, ground: [[-1.7, -1.9, 1.2, 2.4]] },
  'smith-center': { lat: 36.1686, lon: -115.152, bearing: 118, ground: [[-1, -0.95, 0.95, 0.6]] },
  sphere: { lat: 36.12085, lon: -115.1617, bearing: 270, ground: [[-1.35, -1.3, 1.35, 1.35]] },
  strat: { lat: 36.14745, lon: -115.15565, bearing: 180, ground: [[-2.3, -1.8, 1.1, 1.15]] },
  't-mobile-arena': { lat: 36.1028, lon: -115.1784, bearing: 90, ground: [[-1.35, -0.85, 1.05, 1.3], [0.1, 1.3, 1.25, 2.4], [1.2, 1.05, 3, 2.7]] },
  'treasure-island': { lat: 36.1247, lon: -115.1722, bearing: 90, ground: [[-1.1, -0.75, 0.85, 2.1]] },
  unlv: { lat: 36.1048, lon: -115.1443, bearing: 270, ground: [[-2.55, -1.35, 1.1, 0.85]] },
  venetian: { lat: 36.1215, lon: -115.1697, bearing: 270, ground: [[-1.2, -1.45, 1.7, 1.9], [-4.2, -2.5, -1.2, 0.6]] },
  'wedding-chapel': { lat: 36.1552, lon: -115.1494, bearing: 90, ground: [[-0.14, -0.33, 0.52, 0.66]] },
  'welcome-sign': { lat: 36.082, lon: -115.1728, bearing: 180, ground: [[-0.2, -0.16, 0.2, 0.16]] },
  westgate: { lat: 36.1356, lon: -115.1515, bearing: 270, ground: [[-2.5, -1.4, 2, 2.75]] },
  wynn: { lat: 36.1266, lon: -115.1656, bearing: 270, ground: [[-1.3, -1.4, 1.3, 2.3], [-4, -2.9, -1.3, 1]] },
};

export interface PlacedSite {
  id: string;
  /** Its origin on the table. */
  x: number;
  z: number;
  /** A point of the table in the site's own frame. */
  toLocal(x: number, z: number): [number, number];
  /** A point of the site's frame on the table. */
  toTable(x: number, z: number): Pt;
  /** Its ground as outlines on the table. */
  rings: Pt[][];
  has(x: number, z: number): boolean;
}

export function placeSite(id: string, site: Site): PlacedSite {
  const [x, z] = toWorld(site.lat, site.lon);
  const a = facing(site.bearing), c = Math.cos(a), s = Math.sin(a);
  // A turn by `a` about the vertical carries the frame's +z toward +x on the table.
  const toTable = (lx: number, lz: number): Pt => [x + lx * c + lz * s, z - lx * s + lz * c];
  const toLocal = (wx: number, wz: number): [number, number] => {
    const dx = wx - x, dz = wz - z;
    return [dx * c - dz * s, dx * s + dz * c];
  };
  return {
    id,
    x,
    z,
    toLocal,
    toTable,
    rings: site.ground.map(([x0, z0, x1, z1]) => [toTable(x0, z0), toTable(x1, z0), toTable(x1, z1), toTable(x0, z1)]),
    has(wx, wz) {
      const [lx, lz] = toLocal(wx, wz);
      return site.ground.some(([x0, z0, x1, z1]) => lx >= x0 && lx <= x1 && lz >= z0 && lz <= z1);
    },
  };
}

export const PLACED_SITES: PlacedSite[] = Object.entries(SITES).map(([id, s]) => placeSite(id, s));

/** Which landmark's ground a point of the table is on: where two overlap, the one whose origin is nearer. */
export function siteAt(x: number, z: number): PlacedSite | null {
  let best: PlacedSite | null = null, near = Infinity;
  for (const s of PLACED_SITES) {
    if (!s.has(x, z)) continue;
    const d = Math.hypot(x - s.x, z - s.z);
    if (d < near) {
      near = d;
      best = s;
    }
  }
  return best;
}
