// The map's data (./map.json and ./buildings.json, made by tools/geodata.mjs from OpenStreetMap),
// unpacked into world units.
//
// Map data © OpenStreetMap contributors, available under the Open Database License:
// https://www.openstreetmap.org/copyright (CREDITS.md).

import rawBuildings from './buildings.json';
import raw from './map.json';
import type { Pt } from '../kit/paths';

export type RoadClass = 'freeway' | 'ramp' | 'primary' | 'secondary' | 'street' | 'lane';

export interface Road {
  cls: RoadClass;
  name: string;
  /** Traffic runs one way, along the line (the other carriageway of a divided road is a line of its own). */
  oneway: boolean;
  line: Pt[];
}
export interface Area {
  name: string;
  ring: Pt[];
}
export interface Building {
  name: string;
  /** Metres, or 0 where the map does not say. */
  height: number;
  /** Storeys, or 0 where the map does not say. */
  levels: number;
  /** What the map calls it: 'hotel', 'casino', 'retail', 'parking', 'tower' … or '' for a plain building. */
  kind: string;
  ring: Pt[];
}
export interface Stand {
  /** Where an aircraft's nose stops. */
  at: Pt;
  /** The compass bearing it points along, degrees. */
  bearing: number;
}

interface RawMap {
  roads: { c: RoadClass; n?: string; o?: 1; p: number[] }[];
  airport: { field: number[]; taxiways: { lane?: 1; p: number[] }[]; aprons: number[][]; terminals: { n: string; p: number[] }[]; hangars: { n: string; p: number[] }[]; stands: number[][] };
  golf: { n?: string; p: number[] }[];
  parks: { n?: string; p: number[] }[];
  water: { n?: string; p: number[] }[];
  monorail: number[][];
  rail: number[][];
}

/** ./buildings.json: every building of today's map, as [height m, storeys, kind, name (or -1), x0, z0, then steps] in thousandths of a unit. */
interface RawBuildings {
  names: string[];
  kinds: string[];
  buildings: number[][];
}

const pts = (p: readonly number[]): Pt[] => {
  const out: Pt[] = [];
  for (let i = 0; i + 1 < p.length; i += 2) out.push([p[i]! / 100, p[i + 1]! / 100]);
  return out;
};
const area = (a: { n?: string; p: number[] }): Area => ({ name: a.n ?? '', ring: pts(a.p) });

const data = raw as unknown as RawMap;
const town = rawBuildings as unknown as RawBuildings;

function unpackBuilding(b: readonly number[]): Building {
  const ring: Pt[] = [];
  let x = 0, z = 0;
  for (let i = 4; i + 1 < b.length; i += 2) {
    x += b[i]!;
    z += b[i + 1]!;
    ring.push([x / 1000, z / 1000]);
  }
  return { name: b[3]! >= 0 ? (town.names[b[3]!] ?? '') : '', height: b[0]!, levels: b[1]!, kind: town.kinds[b[2]!] ?? '', ring };
}

export const MAP = {
  roads: data.roads.map((r): Road => ({ cls: r.c, name: r.n ?? '', oneway: r.o === 1, line: pts(r.p) })),
  airport: {
    /** The airfield's boundary. */
    field: pts(data.airport.field),
    taxiways: data.airport.taxiways.map((t) => ({ lane: t.lane === 1, line: pts(t.p) })),
    aprons: data.airport.aprons.map(pts),
    terminals: data.airport.terminals.map(area),
    hangars: data.airport.hangars.map(area),
    stands: data.airport.stands.map((s): Stand => ({ at: [s[0]! / 100, s[1]! / 100], bearing: s[2] ?? 0 })),
  },
  golf: data.golf.map(area),
  parks: data.parks.map(area),
  water: data.water.map(area),
  monorail: data.monorail.map(pts),
  rail: data.rail.map(pts),
  /** Every building of today's map (some 28,000), named where the map names it. */
  buildings: town.buildings.map(unpackBuilding),
};

// ── a little geometry for rings, shared by the builders ──

/** Twice the signed area is positive for a ring that runs counter-clockwise in (x, z). */
export function ringArea(ring: readonly Pt[]): number {
  let a = 0;
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i]!, n = ring[(i + 1) % ring.length]!;
    a += p[0] * n[1] - n[0] * p[1];
  }
  return a / 2;
}
export function ringCentre(ring: readonly Pt[]): [number, number] {
  let x = 0, z = 0;
  for (const p of ring) {
    x += p[0];
    z += p[1];
  }
  return [x / ring.length, z / ring.length];
}
export function ringBounds(ring: readonly Pt[]): { minX: number; maxX: number; minZ: number; maxZ: number } {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const p of ring) {
    minX = Math.min(minX, p[0]);
    maxX = Math.max(maxX, p[0]);
    minZ = Math.min(minZ, p[1]);
    maxZ = Math.max(maxZ, p[1]);
  }
  return { minX, maxX, minZ, maxZ };
}
export function inRing(ring: readonly Pt[], x: number, z: number): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i]!, b = ring[j]!;
    if (a[1] > z !== b[1] > z && x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}
/** The ring moved inward by `d` (outward if negative): each corner slides along its bisector. Good for small insets of tidy shapes. */
export function insetRing(ring: readonly Pt[], d: number): Pt[] {
  const n = ring.length;
  const sign = ringArea(ring) >= 0 ? 1 : -1;
  const out: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const p = ring[(i + n - 1) % n]!, c = ring[i]!, q = ring[(i + 1) % n]!;
    const ax = c[0] - p[0], az = c[1] - p[1], bx = q[0] - c[0], bz = q[1] - c[1];
    const al = Math.hypot(ax, az) || 1, bl = Math.hypot(bx, bz) || 1;
    // Inward normals of the two edges (to the left of travel for a counter-clockwise ring).
    const n1x = (-az / al) * sign, n1z = (ax / al) * sign, n2x = (-bz / bl) * sign, n2z = (bx / bl) * sign;
    let mx = n1x + n2x, mz = n1z + n2z;
    const ml = Math.hypot(mx, mz);
    if (ml < 1e-6) {
      mx = n1x;
      mz = n1z;
    } else {
      // Lengthened so the edges move by d, but no further than twice (a sharp spike is blunted).
      const k = Math.min(2, 1 / Math.max(0.5, (mx / ml) * n1x + (mz / ml) * n1z));
      mx = (mx / ml) * k;
      mz = (mz / ml) * k;
    }
    out.push([c[0] + mx * d, c[1] + mz * d]);
  }
  return out;
}
