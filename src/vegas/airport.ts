// Harry Reid International Airport, as it is laid out: four runways, the taxiways and aprons between
// them, the terminals and their concourses, and aircraft at the gates.
//
// The taxiways, aprons, buildings and gate positions are OpenStreetMap's (src/vegas/data/map.ts). The
// runways' ends are the surveyed thresholds published by OurAirports (ourairports.com, public
// domain), so an aircraft drawn from live data on final approach comes down on the paint.

import { aircraftMesh, PARKED_LENGTH, type AircraftKind } from '@/air/models';
import { liveryOf } from '@/air/airlines';
import { compose, rotationY, translation } from '@/engine/mat4';
import { MeshBuilder, NEON, PATTERN, type MeshData } from '@/engine/mesh';
import { rand } from '@/engine/rand';
import { MAP, ringArea, ringCentre } from './data/map';
import { facing, tall, toWorld } from './geo';
import type { Occupancy } from './kit/occupancy';
import { ribbon, type Pt } from './kit/paths';
import { cylinder } from './kit/shapes';
import { NEON_COLORS, PALETTE } from './palette';

export interface Runway {
  /** Its two names, one for each way it is used: '08L' and '26R' are the same strip of concrete. */
  ids: [string, string];
  /** The threshold of the first name, and of the second: [lat, lon]. */
  ends: [[number, number], [number, number]];
  /** Feet, as published. */
  lengthFt: number;
}

/** Harry Reid International (KLAS). Source: OurAirports runways.csv, airport_ident KLAS. */
export const RUNWAYS: Runway[] = [
  { ids: ['01L', '19R'], ends: [[36.075327, -115.170364], [36.099663, -115.156434]], lengthFt: 9770 },
  { ids: ['01R', '19L'], ends: [[36.074167, -115.1675], [36.0985, -115.1535]], lengthFt: 9769 },
  { ids: ['08L', '26R'], ends: [[36.076333, -115.171333], [36.076333, -115.121]], lengthFt: 14835 },
  { ids: ['08R', '26L'], ends: [[36.073629, -115.161434], [36.0737, -115.125999]], lengthFt: 10526 },
];
/** The airport's reference point, and the control tower. */
export const AIRPORT = { lat: 36.083361, lon: -115.151817, elevationM: 665 } as const;
export const TOWER = { lat: 36.0849, lon: -115.1416, heightM: 107 } as const;

const RUNWAY_WIDTH = 0.62;

/** A runway's two ends on the table. */
export function runwayLine(r: Runway): [Pt, Pt] {
  return [toWorld(r.ends[0][0], r.ends[0][1]), toWorld(r.ends[1][0], r.ends[1][1])];
}

const SEED = 0xa11;

/** The airfield: its ground, runways, taxiways and aprons, and the buildings on it. */
export function buildAirfield(occ: Occupancy): MeshData {
  // The ground is background (soft lines); the buildings on it are drawn firmly.
  const g = new MeshBuilder({ ink: 'airfield', soft: true });
  const b = new MeshBuilder({ ink: 'airfield' });
  const field = MAP.airport.field;
  if (field.length >= 3) {
    occ.ring(field, 0.05);
    // Bare ground between the runways: the desert, a shade paler for being graded flat.
    g.with({ color: PALETTE.desertPale, pattern: PATTERN.desert, ink: 'field' }, () => g.extrude(field, 0.004, 0.009, { cap: 'top' }));
  }
  // Aprons: concrete.
  MAP.airport.aprons.forEach((ring) => {
    occ.ring(ring, 0.04);
    g.with({ color: PALETTE.concrete, pattern: PATTERN.paving, ink: 'paved' }, () => g.extrude(ring, 0.009, 0.013, { cap: 'top' }));
  });
  // Taxiways, then the runways over them.
  g.with({ color: PALETTE.asphalt, pattern: PATTERN.taxiway, ink: 'paved' }, () => {
    for (const t of MAP.airport.taxiways) ribbon(g, t.line, t.lane ? 0.15 : 0.22, { y: 0.016 });
  });
  for (const r of RUNWAYS) {
    const [a, c] = runwayLine(r);
    g.with({ color: PALETTE.asphaltDark, pattern: PATTERN.runway, ink: 'paved' }, () => ribbon(g, [a, c], RUNWAY_WIDTH, { y: 0.02, fromEnds: true }));
    occ.line([a, c], RUNWAY_WIDTH);
    // Approach lights: a line of them running in toward each threshold.
    const len = Math.hypot(c[0] - a[0], c[1] - a[1]), dx = (c[0] - a[0]) / len, dz = (c[1] - a[1]) / len;
    for (const [end, s] of [[a, -1], [c, 1]] as const) {
      const from: Pt = [end[0] + dx * s * 0.12, end[1] + dz * s * 0.12], to: Pt = [end[0] + dx * s * 1.5, end[1] + dz * s * 1.5];
      // (Laid from the far end inward, so the lights run toward the runway.)
      g.with({ color: NEON_COLORS.white, pattern: PATTERN.neon, ink: 'paved', edge: NEON.chase }, () => ribbon(g, [to, from], 0.05, { y: 0.022 }));
    }
  }

  // The buildings: terminals and concourses in glass under white roofs, cargo sheds and hangars in metal.
  const shed = (ring: Pt[], id: string, glassy: boolean, metres: number): void => {
    if (Math.abs(ringArea(ring)) < 0.01) return;
    occ.ring(ring, 0.05);
    const h = tall(metres);
    b.with({ color: glassy ? PALETTE.glassSky : PALETTE.stuccoGrey, pattern: glassy ? PATTERN.curtain : PATTERN.facade, ink: `${id}-walls` }, () => b.extrude(ring, 0.01, h, { cap: 'none' }));
    b.with({ color: glassy ? PALETTE.roofWhite : PALETTE.roofGrey, pattern: PATTERN.roofing, ink: `${id}-roof` }, () => b.extrude(ring, h - 0.004, h + 0.014, { cap: 'top' }));
  };
  MAP.airport.terminals.forEach((t, i) => shed(t.ring, `term${i}`, !/Cargo|FedEx|Signature|Helicopter|Janet/i.test(t.name), /Terminal [13]$/.test(t.name) ? 20 : 13));
  MAP.airport.hangars.forEach((t, i) => shed(t.ring, `hangar${i}`, false, 15));

  // The control tower: a slim shaft, a flared cab of glass, a mast.
  {
    const [x, z] = toWorld(TOWER.lat, TOWER.lon);
    const h = tall(TOWER.heightM);
    occ.disc(x, z, 0.25);
    b.with({ color: PALETTE.stuccoWhite, pattern: PATTERN.plaster, ink: 'tower-shaft' }, () => {
      b.at(translation(x, 0, z), () => b.lathe([[0.075, 0], [0.055, h * 0.55], [0.06, h * 0.8]], { segments: 8, smooth: false }));
      b.boxAt([x, 0, z], [0.3, tall(9), 0.26], { skip: ['bottom'] });
    });
    b.with({ color: PALETTE.glassTeal, pattern: PATTERN.glass, ink: 'tower-cab' }, () => b.at(translation(x, 0, z), () => b.lathe([[0.06, h * 0.8], [0.115, h * 0.88], [0.105, h * 0.95]], { segments: 8, smooth: false })));
    b.with({ color: PALETTE.roofWhite, pattern: PATTERN.none, ink: 'tower-cap' }, () => cylinder(b, x, z, h * 0.95, h, 0.115, 0.07, { segments: 8, smooth: false }));
    b.with({ color: PALETTE.metal, pattern: PATTERN.metal, ink: 'tower-mast' }, () => cylinder(b, x, z, h, h + 0.12, 0.008, 0.004, { segments: 4, smooth: false }));
    b.with({ color: NEON_COLORS.red, pattern: PATTERN.glow, ink: 'tower-light', edge: 208 }, () => b.boxAt([x, h + 0.12, z], [0.02, 0.02, 0.02]));
  }
  g.add(b);
  return g.build();
}

/** The airlines whose aircraft stand at the gates, roughly in the shares they fly here. */
const AT_THE_GATES = ['SWA', 'SWA', 'SWA', 'SWA', 'SWA', 'NKS', 'NKS', 'DAL', 'DAL', 'AAL', 'AAL', 'UAL', 'UAL', 'FFT', 'FFT', 'AAY', 'ASA', 'JBU', 'WJA', 'ACA', 'BAW', 'KAL', 'VIR', 'AMX', 'CMP'];

/** Aircraft parked at the gates: at about two stands in three, the same ones every time. */
export function buildParkedAircraft(): MeshData {
  const out = new MeshBuilder({ ink: 'parked' });
  const terminals = MAP.airport.terminals.map((t) => ({ name: t.name, c: ringCentre(t.ring) }));
  MAP.airport.stands.forEach((s, i) => {
    if (rand(SEED, 'here', i) > 0.64) return;
    // Which building is it at? Long-haul wide-bodies use Terminal 3 and the D gates; the private
    // terminals have business jets; the helicopter pads have helicopters.
    let near = '', best = Infinity;
    for (const t of terminals) {
      const d = Math.hypot(t.c[0] - s.at[0], t.c[1] - s.at[1]);
      if (d < best) {
        best = d;
        near = t.name;
      }
    }
    const r = rand(SEED, 'kind', i);
    let kind: AircraftKind = r < 0.86 ? 'airliner' : 'regional';
    let airline = AT_THE_GATES[Math.floor(rand(SEED, 'who', i) * AT_THE_GATES.length)]!;
    if (/Terminal 3|Concourse D/.test(near) && r > 0.8) kind = 'widebody';
    if (/Signature|Janet/.test(near)) {
      kind = 'bizjet';
      airline = 'EJA';
    }
    if (/Helicopter/.test(near)) {
      kind = 'helicopter';
      airline = 'MVK';
    }
    if (/Cargo|FedEx/.test(near)) airline = rand(SEED, 'cargo', i) < 0.6 ? 'FDX' : 'UPS';
    if (kind === 'widebody' && !['BAW', 'KAL', 'VIR', 'DAL', 'UAL', 'AAL', 'FDX', 'UPS'].includes(airline)) airline = 'BAW';
    const len = PARKED_LENGTH[kind];
    // The stand's point is where the nose stops; the aircraft's middle is half a length back.
    const a = (s.bearing * Math.PI) / 180;
    const x = s.at[0] - Math.sin(a) * len * 0.5, z = s.at[1] + Math.cos(a) * len * 0.5;
    out.add(aircraftMesh(kind, liveryOf(airline), len, `parked${i}`, false), compose(translation(x, 0.014, z), rotationY(facing(s.bearing))));
  });
  return out.build();
}
