// The stand-in sky: what is drawn when the live feed cannot be had.
//
// It is a pattern, not a recording: arrivals down the real approach paths onto the runways that are
// drawn, departures climbing out, and the tour helicopters that go up and down the Strip after dark,
// at about the rate of an ordinary hour at Harry Reid International. It invents no flight numbers,
// and the page says plainly that it is simulated. Every flight is a pure function of the time, so the
// same moment always shows the same sky, and nothing has to be remembered between frames.
//
// The pattern is the airport's commonest one: landing to the west on 26L and to the south on 19R,
// taking off to the west on 26R.

import { hash, rand } from '@/engine/rand';
import { sunPosition } from '@/sky/solar';
import { VEGAS, vegasClock } from '@/sky/vegasTime';
import { RUNWAYS } from '@/vegas/airport';
import { toGeo, toWorld } from '@/vegas/geo';
import type { AirState, Snapshot } from './types';

/** A point of a route: world units (the map's own, x east and z south), metres above the field, metres a second. */
interface Leg {
  x: number;
  z: number;
  h: number;
  v: number;
}

interface Route {
  legs: Leg[];
  /** Seconds from the start at which each leg's point is reached. */
  at: number[];
  total: number;
}

function routeOf(legs: Leg[]): Route {
  const at = [0];
  for (let i = 1; i < legs.length; i++) {
    const a = legs[i - 1]!, b = legs[i]!;
    const metres = Math.hypot(b.x - a.x, b.z - a.z) * 100;
    at.push(at[i - 1]! + metres / Math.max(1, (a.v + b.v) / 2));
  }
  return { legs, at, total: at[at.length - 1]! };
}

/** Where a flight is, `t` seconds into its route: it speeds up or slows down evenly along each leg. */
function along(route: Route, t: number): { x: number; z: number; h: number; v: number; track: number; climb: number } {
  const { legs, at } = route;
  let i = 0;
  while (i < legs.length - 2 && at[i + 1]! <= t) i++;
  const a = legs[i]!, b = legs[i + 1]!;
  const T = Math.max(1e-3, at[i + 1]! - at[i]!);
  const tau = Math.min(T, Math.max(0, t - at[i]!));
  const metres = Math.hypot(b.x - a.x, b.z - a.z) * 100;
  const accel = (b.v - a.v) / T;
  const u = metres > 0 ? Math.min(1, (a.v * tau + 0.5 * accel * tau * tau) / metres) : 0;
  return {
    x: a.x + (b.x - a.x) * u,
    z: a.z + (b.z - a.z) * u,
    h: a.h + (b.h - a.h) * u,
    v: a.v + accel * tau,
    track: ((Math.atan2(b.x - a.x, -(b.z - a.z)) * 180) / Math.PI + 360) % 360,
    climb: (b.h - a.h) / T,
  };
}

/** A runway end by its name: its threshold, and the unit vector along the runway from it. */
function runwayEnd(name: string): { x: number; z: number; dx: number; dz: number; length: number } {
  for (const r of RUNWAYS) {
    const i = r.ids.indexOf(name);
    if (i < 0) continue;
    const [ax, az] = toWorld(r.ends[i]![0], r.ends[i]![1]);
    const [bx, bz] = toWorld(r.ends[1 - i]![0], r.ends[1 - i]![1]);
    const length = Math.hypot(bx - ax, bz - az);
    return { x: ax, z: az, dx: (bx - ax) / length, dz: (bz - az) / length, length };
  }
  throw new Error(`no runway ${name}`);
}

const GLIDE = Math.tan((3 * Math.PI) / 180);

/**
 * An arrival: in from 40 km out, joining the runway's line 14 km from the threshold, down the usual
 * three-degree slope, onto the paint, and braking to a walk two kilometres on. `side` (−1 to 1) is
 * which side of the line it comes from and how far.
 */
function arrival(runway: string, side: number): Route {
  const r = runwayEnd(runway);
  // Out along the approach (back from the threshold), and across it (to the right of an arriving pilot).
  const p = (out: number, across: number, v: number, h?: number): Leg => ({ x: r.x - r.dx * out - r.dz * across, z: r.z - r.dz * out + r.dx * across, h: h ?? Math.min(1800, 15 + out * 100 * GLIDE), v });
  return routeOf([
    p(400, side * 150, 118),
    p(250, side * 70, 108),
    p(170, side * 14, 98),
    p(140, 0, 92),
    p(80, 0, 82),
    p(30, 0, 74),
    p(0, 0, 70),
    p(-4, 0, 68, 0),
    p(-9, 0, 55, 0),
    p(-15, 0, 30, 0),
    p(-20, 0, 12, 0),
    p(-21.5, -0.5, 8, 0),
  ]);
}

/**
 * A departure: from the threshold down the runway, off the ground after two kilometres, climbing
 * straight ahead and then turning away (`turn` in degrees, to the pilot's right if positive), out to
 * 40 km.
 */
function departure(runway: string, turn: number): Route {
  const r = runwayEnd(runway);
  const legs: Leg[] = [
    { x: r.x + r.dx * 0.6, z: r.z + r.dz * 0.6, h: 0, v: 4 },
    { x: r.x + r.dx * 8, z: r.z + r.dz * 8, h: 0, v: 48 },
    { x: r.x + r.dx * 21, z: r.z + r.dz * 21, h: 0, v: 82 },
    { x: r.x + r.dx * 32, z: r.z + r.dz * 32, h: 110, v: 88 },
    { x: r.x + r.dx * 60, z: r.z + r.dz * 60, h: 420, v: 100 },
    { x: r.x + r.dx * 95, z: r.z + r.dz * 95, h: 850, v: 118 },
  ];
  // The turn, in four steps, and then away.
  let x = legs[legs.length - 1]!.x, z = legs[legs.length - 1]!.z, h = 850, v = 118;
  let bearing = Math.atan2(r.dx, -r.dz);
  for (let i = 0; i < 4; i++) {
    bearing += ((turn / 4) * Math.PI) / 180;
    x += Math.sin(bearing) * 22;
    z -= Math.cos(bearing) * 22;
    h += 240;
    v += 7;
    legs.push({ x, z, h, v });
  }
  legs.push({ x: x + Math.sin(bearing) * 260, z: z - Math.cos(bearing) * 260, h: 4600, v: 170 });
  return routeOf(legs);
}

/** The tour: up the west side of the Strip to Downtown and back down the east side, 250 m up. */
function stripTour(): Route {
  const at = (lat: number, lon: number, h: number, v: number): Leg => {
    const [x, z] = toWorld(lat, lon);
    return { x, z, h, v };
  };
  return routeOf([
    at(36.0806, -115.1722, 0, 2),
    at(36.0835, -115.1765, 90, 22),
    at(36.0905, -115.1802, 230, 40),
    at(36.105, -115.1806, 250, 46),
    at(36.122, -115.1792, 250, 46),
    at(36.14, -115.1722, 255, 46),
    at(36.158, -115.1618, 260, 46),
    at(36.1702, -115.1502, 260, 42),
    at(36.1742, -115.1418, 260, 36),
    at(36.1702, -115.1352, 260, 36),
    at(36.1602, -115.1392, 255, 44),
    at(36.142, -115.1492, 250, 46),
    at(36.124, -115.1572, 250, 46),
    at(36.108, -115.1622, 250, 46),
    at(36.095, -115.1662, 220, 42),
    at(36.0858, -115.1692, 110, 26),
    at(36.0808, -115.1716, 0, 3),
  ]);
}

/** How busy the airport is through the day, 0 to 1: quiet in the small hours, steady from early morning to midnight. */
export function busyAt(hours: number): number {
  if (hours < 1) return 0.5 - 0.3 * hours;
  if (hours < 5) return 0.2;
  if (hours < 7) return 0.2 + 0.4 * (hours - 5);
  if (hours < 23) return 1;
  return 1 - 0.5 * (hours - 23);
}

/** The airlines of the stand-in flights, roughly in the shares they fly here: [ICAO code, shape]. */
const FLEET: [string, NonNullable<AirState['shape']>][] = [
  ['SWA', 'airliner'], ['SWA', 'airliner'], ['SWA', 'airliner'], ['SWA', 'airliner'], ['SWA', 'airliner'], ['SWA', 'airliner'],
  ['NKS', 'airliner'], ['NKS', 'airliner'], ['DAL', 'airliner'], ['DAL', 'airliner'], ['AAL', 'airliner'], ['AAL', 'airliner'],
  ['UAL', 'airliner'], ['UAL', 'airliner'], ['FFT', 'airliner'], ['FFT', 'airliner'], ['AAY', 'airliner'], ['ASA', 'airliner'],
  ['JBU', 'airliner'], ['WJA', 'airliner'], ['ACA', 'airliner'], ['AMX', 'airliner'], ['VOI', 'airliner'], ['CMP', 'airliner'],
  ['BAW', 'widebody'], ['KAL', 'widebody'], ['VIR', 'widebody'], ['FDX', 'widebody'],
  ['SKW', 'regional'], ['JSX', 'regional'], ['EJA', 'bizjet'], ['EJA', 'bizjet'], ['LXJ', 'bizjet'],
];

interface Pattern {
  name: string;
  /** Seconds between flights at a busy hour. */
  every: number;
  role: string;
  route(k: number): Route;
  helicopter?: boolean;
}

const SEED = 0x51a;
/** Routes are built once for each of a few variants, not for every flight. */
const cache = new Map<string, Route>();
const cached = (key: string, make: () => Route): Route => {
  let r = cache.get(key);
  if (!r) cache.set(key, (r = make()));
  return r;
};

const PATTERNS: Pattern[] = [
  { name: 'a26l', every: 165, role: 'Arriving on runway 26L', route: (k) => cached(`a26l:${k % 5}`, () => arrival('26L', [-0.9, 0.5, -0.3, 0.9, 0.1][k % 5]!)) },
  { name: 'a19r', every: 340, role: 'Arriving on runway 19R', route: (k) => cached(`a19r:${k % 4}`, () => arrival('19R', [0.7, -0.5, 0.25, -0.9][k % 4]!)) },
  { name: 'd26r', every: 190, role: 'Departing from runway 26R', route: (k) => cached(`d26r:${k % 4}`, () => departure('26R', [38, -52, 24, -30][k % 4]!)) },
  { name: 'heli', every: 230, role: 'Sightseeing flight over the Strip', helicopter: true, route: () => cached('heli', stripTour) },
];

/** Every stand-in flight in the air (or on the runway) at a moment: `time` in seconds since 1970. */
export function simulate(time: number): Snapshot {
  const states: AirState[] = [];
  const date = new Date(time * 1000);
  const hours = vegasClock(date).hours;
  const dark = sunPosition(date, VEGAS.lat, VEGAS.lon).elevation < -1;
  for (const p of PATTERNS) {
    const longest = 1500;
    for (let k = Math.floor((time - longest) / p.every); k <= Math.floor(time / p.every); k++) {
      const seed = hash(SEED, p.name, k);
      const start = (k + 0.15 + 0.7 * rand(seed, 'when')) * p.every;
      // Tours fly from mid-morning, a few by day and many once the lights are on, until just before midnight.
      const startHours = (((hours - (time - start) / 3600) % 24) + 24) % 24;
      const chance = p.helicopter ? (startHours < 10 || startHours > 23.5 ? 0 : dark ? 0.85 : 0.3) : busyAt(startHours);
      if (rand(seed, 'flies') >= chance) continue;
      const route = p.route(((k % 20) + 20) % 20);
      const t = time - start;
      if (t < 0 || t > route.total) continue;
      const at = along(route, t);
      const geo = toGeo(at.x, at.z);
      const [operator, shape] = p.helicopter ? (['MVK', 'helicopter'] as const) : FLEET[Math.floor(rand(seed, 'who') * FLEET.length)]!;
      states.push({
        id: `sim-${p.name}-${k}`,
        callsign: null,
        operator,
        country: null,
        lat: geo.lat,
        lon: geo.lon,
        heightM: at.h,
        onGround: at.h <= 0.5,
        speed: at.v,
        track: at.track,
        climb: at.climb,
        time,
        category: p.helicopter ? 8 : shape === 'widebody' ? 6 : shape === 'bizjet' ? 3 : 4,
        simulated: true,
        role: p.role,
        shape,
      });
    }
  }
  return { time, states, source: 'simulated' };
}
