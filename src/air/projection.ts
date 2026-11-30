// Where the sky goes on the table.
//
// Over the city itself an aircraft is drawn exactly where it is: an airliner on final approach comes
// down the real approach path and lands on the runway that is drawn (src/vegas/airport.ts). But the
// table is only eight kilometres by fourteen, and an approach begins forty kilometres out. So, as a
// model-maker draws the mountains in to the rim, the sky beyond the city is drawn in too: distance
// outside the city's rectangle is squeezed, gently at first and more and more further out, so that an
// aircraft 45 km away is found just past the table's edge, small, and grows and quickens as it comes.
// Height is treated the same way: true to the table's scale near the ground (where it must agree
// with the buildings), squeezed above that, so that an aircraft at cruising height is still in the picture.
//
// Pure functions: unit-tested in Node.

import { CITY, RIM, tall, toWorld } from '@/vegas/geo';

/** How far beyond the city's rectangle the squeezed sky reaches, on each side (world units): the rim and a little past the table's edge. */
const ROOM = { west: RIM.west + 5, east: RIM.east + 5, north: RIM.north + 5, south: RIM.south + 6 } as const;
/** The distance (world units, to the map's scale) that is squeezed into that room: 45 km. */
const REACH = 450;

/**
 * Squeezes a distance beyond an edge: 0 stays 0 and leaves at the same speed (no jolt as an aircraft
 * crosses the edge of the city), and `REACH` arrives at `room`. Returns the squeezed distance and how
 * much a small step out there is shortened (1 at the edge, falling away).
 */
export function squeeze(over: number, room: number): { at: number; rate: number } {
  if (over <= 0) return { at: over, rate: 1 };
  // at = k · ln(1 + over / k): its slope at 0 is 1 whatever k is, and k is chosen so that REACH lands on `room`.
  const k = kFor(room);
  return { at: k * Math.log(1 + over / k), rate: 1 / (1 + over / k) };
}

const kCache = new Map<number, number>();
/** The k for which k · ln(1 + REACH / k) = room, found by bisection (so that the squeeze starts with a rate of exactly 1). */
function kFor(room: number): number {
  let k = kCache.get(room);
  if (k !== undefined) return k;
  let lo = 1e-3, hi = room;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (mid * Math.log(1 + REACH / mid) < room) lo = mid;
    else hi = mid;
  }
  k = (lo + hi) / 2;
  kCache.set(room, k);
  return k;
}

/** Up to this height above the field (metres), height is drawn to the table's own scale. */
const TRUE_HEIGHT_M = 300;
/** Above it, each further `HEIGHT_FOLD` metres adds less and less. */
const HEIGHT_FOLD_M = 167;

/** A height above the airport in metres as a height above the table. */
export function tableHeight(heightM: number): number {
  const h = Math.max(0, heightM);
  if (h <= TRUE_HEIGHT_M) return tall(h);
  // Continuous in value and in slope at the join: tall() is linear, and d/dh of fold·ln(1 + x/fold) at 0 is 1.
  return tall(TRUE_HEIGHT_M) + tall(HEIGHT_FOLD_M) * Math.log(1 + (h - TRUE_HEIGHT_M) / HEIGHT_FOLD_M);
}

export interface TablePlace {
  /** World units on the table. */
  x: number;
  y: number;
  z: number;
  /** 1 over the city, falling toward 0 far out: how much of its size and speed a thing keeps there. */
  near: number;
}

/**
 * A point of the map's own (unsqueezed) world as a point of the table. `rx` and `rz` say how much a
 * small step east or south is shortened there (for drawing which way a thing is really heading on the page).
 */
export function squeezeWorld(wx: number, wz: number): { x: number; z: number; near: number; rx: number; rz: number } {
  let x = wx, z = wz, rx = 1, rz = 1;
  if (wx > CITY.maxX) {
    const s = squeeze(wx - CITY.maxX, ROOM.east);
    x = CITY.maxX + s.at;
    rx = s.rate;
  } else if (wx < CITY.minX) {
    const s = squeeze(CITY.minX - wx, ROOM.west);
    x = CITY.minX - s.at;
    rx = s.rate;
  }
  if (wz > CITY.maxZ) {
    const s = squeeze(wz - CITY.maxZ, ROOM.south);
    z = CITY.maxZ + s.at;
    rz = s.rate;
  } else if (wz < CITY.minZ) {
    const s = squeeze(CITY.minZ - wz, ROOM.north);
    z = CITY.minZ - s.at;
    rz = s.rate;
  }
  return { x, z, near: Math.min(rx, rz), rx, rz };
}

/** Where an aircraft at a latitude, longitude and height above the field is drawn. */
export function toTable(lat: number, lon: number, heightM: number): TablePlace {
  const [wx, wz] = toWorld(lat, lon);
  const s = squeezeWorld(wx, wz);
  return { x: s.x, y: tableHeight(heightM), z: s.z, near: s.near };
}
