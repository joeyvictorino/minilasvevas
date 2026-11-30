// The city's real buildings that are not landmarks of their own: every named or tall building in the
// map (src/vegas/data/map.ts, from OpenStreetMap), raised from its true footprint to its true height
// (times the table's height scale) and dressed by a few rules. They are the supporting cast: the
// condominium towers, the malls and garages, the motels and offices that make the skyline between
// the famous shapes the right skyline.
//
// A landmark that is modelled by hand claims its ground first (src/vegas/landmarks.ts); nothing
// generic is raised there.

import { translation } from '@/engine/mat4';
import { MeshBuilder, NEON, PATTERN, type MeshData } from '@/engine/mesh';
import { hash, rand } from '@/engine/rand';
import { MAP, insetRing, ringArea, ringBounds, ringCentre, type Building } from './data/map';
import { tall } from './geo';
import type { Occupancy } from './kit/occupancy';
import type { Pt } from './kit/paths';
import { NEON_COLORS, PALETTE } from './palette';

/** The table is cut into tiles this wide, each one pool of geometry, so what is off screen is not drawn. */
export const TILE = 16;
export const tileOf = (x: number, z: number): string => `${Math.floor(x / TILE)}:${Math.floor(z / TILE)}`;

interface Dress {
  pattern: number;
  color: string;
  /** For the windows pattern: which kind of wall (engine/shaders/surface.ts). */
  style?: number;
}

const STUCCO = [PALETTE.stucco, PALETTE.stuccoWarm, PALETTE.stuccoWhite, PALETTE.stuccoPeach, PALETTE.stuccoGrey, PALETTE.stuccoPink, PALETTE.stuccoBlue];
const GLASS = [PALETTE.glassBlue, PALETTE.glassTeal, PALETTE.glassSky, PALETTE.glassDark, PALETTE.glass, PALETTE.glassGold];
const LOW = [PALETTE.stuccoWarm, PALETTE.stuccoWhite, PALETTE.stucco, PALETTE.stuccoGrey, PALETTE.stuccoPeach, PALETTE.concrete];
const ROOFS = [PALETTE.roofGrey, PALETTE.roofWhite, PALETTE.roofGrey, PALETTE.roofWhite, PALETTE.stoneShade];
const SIGNS = [NEON_COLORS.red, NEON_COLORS.blue, NEON_COLORS.amber, NEON_COLORS.white, NEON_COLORS.pink, NEON_COLORS.cyan, NEON_COLORS.warm, NEON_COLORS.green];

/** Buildings known by name: what they are made of, so the skyline's colours are the real ones. */
const KNOWN: [RegExp, Dress][] = [
  [/Trump/i, { pattern: PATTERN.curtain, color: PALETTE.glassGold }],
  [/Signature at MGM/i, { pattern: PATTERN.curtain, color: PALETTE.glassGold }],
  [/Veer/i, { pattern: PATTERN.curtain, color: PALETTE.stuccoGold }],
  [/Vdara/i, { pattern: PATTERN.curtain, color: PALETTE.glassDark }],
  [/Waldorf|Mandarin/i, { pattern: PATTERN.curtain, color: PALETTE.glassBlue }],
  [/Elara|Palms Place|Sky Tower|Panorama|Martin|Allure/i, { pattern: PATTERN.curtain, color: PALETTE.glassSky }],
  [/Rio|Masquerade|Ipanema|Voodoo/i, { pattern: PATTERN.curtain, color: PALETTE.purple }],
  [/Palms/i, { pattern: PATTERN.windows, color: PALETTE.stuccoWhite }],
  [/Turnberry|Spartacus|^$/i, { pattern: PATTERN.windows, color: PALETTE.stuccoWhite }],
  [/Westgate/i, { pattern: PATTERN.windows, color: PALETTE.stuccoWarm }],
  [/Horseshoe|Bally/i, { pattern: PATTERN.windows, color: PALETTE.stuccoGrey, style: 1 }],
  [/Planet Hollywood/i, { pattern: PATTERN.curtain, color: PALETTE.glassDark }],
  [/Marriott|Grand Chateau|Hilton|Polo Towers|Wyndham/i, { pattern: PATTERN.windows, color: PALETTE.stuccoWarm }],
  [/Golden Nugget/i, { pattern: PATTERN.windows, color: PALETTE.stuccoWhite }],
  [/Wells Fargo|Bank of America|City Hall|Government|Molasky|Zappos/i, { pattern: PATTERN.curtain, color: PALETTE.glassBlue }],
  [/Ogden|Juhl|Newport|Soho|Regency/i, { pattern: PATTERN.windows, color: PALETTE.stuccoGrey, style: 3 }],
  [/Parking|Garage/i, { pattern: PATTERN.windows, color: PALETTE.concreteDark, style: 1 }],
];

/** What a building is made of, from its name if it is known and otherwise from what kind of thing it is. */
function dressOf(b: Building, metres: number, seed: number): Dress {
  if (b.name) for (const [re, d] of KNOWN) if (re.source !== '^$' && re.test(b.name)) return d;
  const r = rand(seed, 'dress');
  if (b.kind === 'parking') return { pattern: PATTERN.windows, color: PALETTE.concreteDark, style: 1 };
  if (metres >= 40) return r < 0.42 ? { pattern: PATTERN.curtain, color: GLASS[Math.floor(rand(seed, 'g') * GLASS.length)]! } : { pattern: PATTERN.windows, color: STUCCO[Math.floor(rand(seed, 's') * STUCCO.length)]!, style: r < 0.6 ? 2 : 0 };
  if (metres >= 13) return { pattern: PATTERN.windows, color: STUCCO[Math.floor(rand(seed, 's') * STUCCO.length)]!, style: b.kind === 'hotel' || b.kind === 'apartments' || b.kind === 'residential' ? 0 : r < 0.5 ? 3 : 1 };
  return { pattern: PATTERN.facade, color: LOW[Math.floor(rand(seed, 'l') * LOW.length)]! };
}

/** How tall a building is in metres: what the map says, or a fair guess from what it is. */
export function heightOf(b: Building, area: number): number {
  if (b.height > 0) return b.height;
  if (b.levels > 0) return b.levels * 3.4 + 1;
  if (b.kind === 'parking') return 13;
  if (b.kind === 'hotel') return 15;
  if (b.kind === 'apartments' || b.kind === 'residential' || b.kind === 'dormitory') return 10;
  if (b.kind === 'stadium' || b.kind === 'grandstand') return 22;
  if (b.kind === 'church' || b.kind === 'chapel') return 9;
  // A big footprint with no height is a mall, a casino floor or a warehouse: one tall storey.
  return area > 1.5 ? 11 : area > 0.3 ? 8 : 6;
}

/** The longest edge of a ring, for hanging a sign on. */
function longestEdge(ring: readonly Pt[]): { a: Pt; b: Pt; len: number } {
  let best = { a: ring[0]!, b: ring[1]!, len: 0 };
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!, b = ring[(i + 1) % ring.length]!;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len > best.len) best = { a, b, len };
  }
  return best;
}

/** One building, raised from its footprint. */
export function raise(m: MeshBuilder, b: Building, id: string): void {
  const area = Math.abs(ringArea(b.ring));
  const seed = hash(0x9b1, id);
  const metres = heightOf(b, area);
  let h = tall(metres);
  const dress = dressOf(b, metres, seed);
  let ring: readonly Pt[] = b.ring;
  // The map draws some resorts as ONE outline with its tower's height: a hall the size of four city
  // blocks, 100 m tall. Such a thing is raised as what it is: a low hall, with a tower on part of it.
  const sprawling = metres >= 40 && area > 1.1;
  if (sprawling) {
    const hallH = tall(11);
    m.with({ color: dress.color, pattern: PATTERN.facade, ink: `${id}-hall` }, () => m.extrude(b.ring, 0, hallH, { cap: 'none' }));
    m.with({ color: ROOFS[seed % ROOFS.length]!, pattern: PATTERN.roofing, ink: `${id}-hallroof` }, () => m.extrude(b.ring, hallH - 0.004, hallH, { cap: 'top' }));
    const bb = ringBounds(b.ring), c = ringCentre(b.ring);
    const w = bb.maxX - bb.minX, d = bb.maxZ - bb.minZ;
    const tw = w >= d ? Math.min(w * 0.62, 2.2) : Math.min(w * 0.3, 0.55), td = w >= d ? Math.min(d * 0.3, 0.55) : Math.min(d * 0.62, 2.2);
    ring = [[c[0] - tw / 2, c[1] - td / 2], [c[0] + tw / 2, c[1] - td / 2], [c[0] + tw / 2, c[1] + td / 2], [c[0] - tw / 2, c[1] + td / 2]];
  }
  const low = dress.pattern === PATTERN.facade;
  if (low) h = Math.max(h, 0.09);
  m.with({ color: dress.color, pattern: dress.pattern, ink: `${id}-walls`, ...(dress.style !== undefined ? { edge: dress.style } : {}) }, () => m.extrude(ring, 0, h, { cap: 'none' }));
  // The roof: a flat one with its air handlers, a hair proud of the walls so its edge is drawn.
  const roofColor = dress.pattern === PATTERN.curtain ? PALETTE.steelDark : ROOFS[(seed >> 3) % ROOFS.length]!;
  m.with({ color: roofColor, pattern: PATTERN.roofing, ink: `${id}-roof` }, () => m.extrude(ring, h - 0.004, h + (low ? 0.008 : 0.02), { cap: 'top' }));
  if (!low && metres >= 30) {
    // A tower has a plant room on its roof, and if it is a hotel its name in lights along its longest side.
    const c = ringCentre(ring);
    const inner = insetRing(ring, Math.min(0.12, Math.sqrt(area) * 0.22));
    if (Math.abs(ringArea(inner)) > 0.006 && Math.abs(ringArea(inner)) < area) {
      m.with({ color: PALETTE.stuccoGrey, pattern: PATTERN.none, ink: `${id}-plant` }, () => m.extrude(inner, h + 0.02, h + 0.02 + tall(4), { cap: 'top' }));
    }
    const hotel = b.kind === 'hotel' || b.kind === 'casino' || /Hotel|Resort|Casino|Suites|Tower|Inn/i.test(b.name);
    if (hotel) {
      const e = longestEdge(ring);
      const dx = (e.b[0] - e.a[0]) / e.len, dz = (e.b[1] - e.a[1]) / e.len;
      // Outward from the building: away from its middle.
      let nx = dz, nz = -dx;
      const mx = (e.a[0] + e.b[0]) / 2, mz = (e.a[1] + e.b[1]) / 2;
      if ((mx - c[0]) * nx + (mz - c[1]) * nz < 0) {
        nx = -nx;
        nz = -nz;
      }
      const half = Math.min(e.len * 0.32, 0.5), sy = h - tall(9), sh = tall(5), off = 0.012;
      const p = (t: number, y: number): [number, number, number] => [mx + dx * t + nx * off, y, mz + dz * t + nz * off];
      const color = SIGNS[(seed >> 5) % SIGNS.length]!;
      m.with({ color, pattern: PATTERN.neon, ink: `${id}-walls`, edge: NEON.steady }, () => {
        // (Whichever way the edge runs, one of the two windings faces out; both are drawn.)
        m.quad(p(-half, sy), p(half, sy), p(half, sy + sh), p(-half, sy + sh));
        m.quad(p(half, sy), p(-half, sy), p(-half, sy + sh), p(half, sy + sh));
      });
    }
  }
}

/**
 * Every generic building, by tile. `claimed` says whether a spot belongs to a landmark that is
 * modelled by hand. Each building raised is marked in `occ`.
 */
export function buildGenericBuildings(occ: Occupancy, claimed: (x: number, z: number) => boolean): Map<string, MeshData> {
  const tiles = new Map<string, MeshBuilder>();
  MAP.buildings.forEach((b, i) => {
    const c = ringCentre(b.ring);
    if (claimed(c[0], c[1])) return;
    const id = `b${i}`;
    // A low shed or shop is background; anything of four storeys or more is drawn firmly.
    const m = new MeshBuilder({ ink: id, soft: heightOf(b, Math.abs(ringArea(b.ring))) < 13 });
    raise(m, b, id);
    occ.ring(b.ring, 0.06);
    const key = tileOf(c[0], c[1]);
    if (!tiles.has(key)) tiles.set(key, new MeshBuilder({ ink: key }));
    tiles.get(key)!.add(m, translation(0, 0, 0));
  });
  const out = new Map<string, MeshData>();
  for (const [k, m] of tiles) out.set(k, m.build());
  return out;
}
