// The city's buildings: every building of today's OpenStreetMap that stands on the table
// (src/vegas/data/map.ts), each its real outline raised to a height and drawn in the page's own manner.
//
// The map says three different things about height, and this file puts them together:
//   - a building's outline, sometimes with a height or a number of storeys, usually with neither. One
//     with neither is given a height by what it is and how much ground it covers (guessHeight);
//   - where a building has been mapped in three dimensions, its "parts": each tower and wing as an
//     outline of its own with its own height, inside the building's outline. The parts are what stand
//     there. The outline under them is drawn as the low floor they rise from, or left out when the
//     parts cover it;
//   - nothing at all, for what is no building: the great wheel comes from the map as the strip of
//     ground under its rim and its height (src/vegas/icons.ts makes a wheel of it).
// A part, and a building with no name of its own that stands inside a named one's outline, takes that
// name: it is how a tower is known for its resort's, and the Wynn is bronze and the MGM Grand green.
// What is being built and has not opened (the ballpark, Hard Rock's guitar tower) is left out.

import { translation } from '@/engine/mat4';
import { MeshBuilder, NEON, PATTERN, triangulate, type MeshData } from '@/engine/mesh';
import { hash, rand } from '@/engine/rand';
import { MAP, inRing, ringArea, ringBounds, ringCentre } from './data/map';
import { CITY, tall } from './geo';
import type { Pt } from './kit/paths';
import { NEON_COLORS, PALETTE } from './palette';
import { PLACED_SITES, siteAt } from './sites';

/** The table is cut into tiles this wide, each one pool of geometry, so what is off screen is not drawn. */
export const TILE = 16;
export const tileOf = (x: number, z: number): string => `${Math.floor(x / TILE)}:${Math.floor(z / TILE)}`;

export interface CityBuilding {
  id: string;
  ring: Pt[];
  /** Real metres. */
  metres: number;
  /** Its name on today's map, or ''. */
  name: string;
  /** What the map calls it ('hotel', 'parking', …), or ''. */
  kind: string;
  centre: Pt;
  /** Square world units (a unit is 100 m: 1 is a hectare). */
  area: number;
  /** The landmark whose ground it stands on, if any (src/vegas/sites.ts). */
  place: string | null;
  /** Its height is nobody's measurement: a guess from what kind of building it is. */
  plain: boolean;
}

/** Ground that has been cleared since it was mapped, or is a building site: what the map still has there is left out. */
const CLEARED = ['ballpark'];

/**
 * An outline's own height is kept only if it is well below its tallest part: one as tall as its towers
 * is the towers' height written on the whole resort, and would bury them.
 */
const PODIUM_BELOW = 0.8;
/** An outline its parts cover this much of is on the map only to say where the building is: it is not drawn. */
const COVERED = 0.85;
/** Landmarks whose buildings the map leaves nameless (one is being rebuilt, and has lost its name for now). */
const UNNAMED: Record<string, string> = { 'hard-rock': 'Hard Rock Las Vegas (The Mirage)' };

interface Indexed<T> {
  item: T;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

/** A coarse grid over outlines, so "which outline is this point in" does not look at every one. */
function gridOf<T>(items: readonly T[], ringOf: (t: T) => readonly Pt[]): (x: number, z: number) => T[] {
  const CELL = 2;
  const cells = new Map<string, Indexed<T>[]>();
  for (const item of items) {
    const b = ringBounds(ringOf(item));
    const e: Indexed<T> = { item, ...b };
    for (let i = Math.floor(b.minX / CELL); i <= Math.floor(b.maxX / CELL); i++) {
      for (let j = Math.floor(b.minZ / CELL); j <= Math.floor(b.maxZ / CELL); j++) {
        const k = `${i}:${j}`;
        if (!cells.has(k)) cells.set(k, []);
        cells.get(k)!.push(e);
      }
    }
  }
  return (x, z) => (cells.get(`${Math.floor(x / CELL)}:${Math.floor(z / CELL)}`) ?? []).filter((e) => x >= e.minX && x <= e.maxX && z >= e.minZ && z <= e.maxZ && inRing(ringOf(e.item), x, z)).map((e) => e.item);
}

const HOME_KINDS = new Set(['house', 'detached', 'residential', 'semidetached_house', 'terrace', 'bungalow', 'static_caravan']);

/** A house, by what the map calls it or, where the map only says "building", by its size. */
export function isHome(kind: string, area: number, metres: number): boolean {
  if (HOME_KINDS.has(kind)) return true;
  return kind === '' && area < 0.042 && metres < 9;
}

/** A fair height in metres for a building nobody measured, from what it is and how much ground it covers (square world units). */
function guessHeight(kind: string, area: number): number {
  if (kind === 'parking') return 13;
  if (kind === 'hotel') return 15;
  if (kind === 'apartments' || kind === 'dormitory') return 10;
  if (kind === 'stadium' || kind === 'grandstand') return 22;
  if (kind === 'church' || kind === 'chapel') return 9;
  if (HOME_KINDS.has(kind)) return area > 0.03 ? 6.5 : 5;
  // A big footprint is a mall, a casino floor or a warehouse: one tall storey. A small one is a shop or a house.
  return area > 1.5 ? 13 : area > 0.3 ? 10 : area > 0.08 ? 8 : area > 0.042 ? 6.5 : 5;
}

let gathered: CityBuilding[] | null = null;

/** Every building on the table, from today's map: buildings, and the parts that stand in them. */
export function gatherBuildings(): CityBuilding[] {
  if (gathered) return gathered;
  const cleared = PLACED_SITES.filter((s) => CLEARED.includes(s.id));
  const onTable = (c: Pt): boolean => c[0] > CITY.minX + 0.2 && c[0] < CITY.maxX - 0.2 && c[1] > CITY.minZ + 0.2 && c[1] < CITY.maxZ - 0.2;
  const said = (b: { height: number; levels: number }): number => (b.height > 0 ? b.height : b.levels > 0 ? b.levels * 3.4 + 1 : 0);

  const mapped = MAP.buildings.map((b, i) => ({ i, b, centre: ringCentre(b.ring), area: Math.abs(ringArea(b.ring)), part: b.kind === 'part', parts: [] as { area: number; metres: number }[] }));
  type Mapped = (typeof mapped)[number];
  const outlineAt = gridOf(mapped.filter((m) => !m.part), (m) => m.b.ring);
  /** The outlines a point is inside, smallest first. */
  const around = (m: Mapped): Mapped[] => outlineAt(m.centre[0], m.centre[1]).filter((w) => w !== m).sort((p, q) => p.area - q.area);
  const out: CityBuilding[] = [];
  const keep = (m: Mapped): boolean => onTable(m.centre) && m.area >= 1e-4 && !cleared.some((s) => s.has(m.centre[0], m.centre[1]));

  // ── the parts: what stands inside an outline
  for (const m of mapped) {
    if (!m.part || !keep(m)) continue;
    const within = around(m);
    const home = within[0];
    const own = said(m.b);
    const lent = own ? 0 : home ? said(home.b) : 0;
    const metres = own || lent || guessHeight('', m.area);
    home?.parts.push({ area: m.area, metres });
    // (The building's name before the part's own: a tower is dressed as its resort.)
    const name = within.find((w) => w.b.name)?.b.name || m.b.name;
    out.push({ id: `o${m.i}`, ring: m.b.ring, metres, name, kind: home?.b.kind ?? '', centre: m.centre, area: m.area, place: null, plain: own === 0 && lent === 0 });
  }
  // ── the buildings themselves
  for (const m of mapped) {
    if (m.part || !keep(m)) continue;
    const own = said(m.b);
    let metres = own || guessHeight(m.b.kind, m.area);
    if (m.parts.length) {
      const tallest = Math.max(...m.parts.map((p) => p.metres));
      const covered = m.parts.reduce((a, p) => a + p.area, 0) / m.area;
      if (covered > COVERED) continue;
      // Under its parts a building is the floor they rise from.
      if (!(own > 0 && own < tallest * PODIUM_BELOW)) metres = Math.min(guessHeight(m.b.kind, m.area), tallest);
    }
    const name = m.b.name || around(m).find((w) => w.b.name && w.area > m.area)?.b.name || '';
    out.push({ id: `o${m.i}`, ring: m.b.ring, metres, name, kind: m.b.kind, centre: m.centre, area: m.area, place: null, plain: own === 0 });
  }
  for (const b of out) {
    b.place = siteAt(b.centre[0], b.centre[1])?.id ?? null;
    if (!b.name && b.place && UNNAMED[b.place]) b.name = UNNAMED[b.place]!;
  }
  gathered = out;
  return out;
}

// ── how a building is drawn ──

interface Dress {
  pattern: number;
  color: string;
  /** For the windows pattern: which kind of wall (engine/shaders/surface.ts). */
  style?: number;
  roof?: string;
}

const glass = (color: string): Dress => ({ pattern: PATTERN.curtain, color });
const wall = (color: string, style?: number, roof?: string): Dress => ({ pattern: PATTERN.windows, color, ...(style !== undefined ? { style } : {}), ...(roof ? { roof } : {}) });

/** Buildings known by name: what they are faced with, so the skyline's colours are the real ones. */
const KNOWN: [RegExp, Dress][] = [
  [/Mandalay Bay|^W Las Vegas|Delano|Four Seasons/i, glass(PALETTE.glassGold)],
  [/Luxor/i, glass(PALETTE.glassDark)],
  [/Excalibur/i, wall(PALETTE.stuccoWhite, 0, PALETTE.roofRed)],
  [/MGM Grand|Hotel MGM/i, glass(PALETTE.glassGreen)],
  [/Signature at MGM/i, glass(PALETTE.glassGold)],
  [/Park MGM|NoMad/i, wall(PALETTE.stuccoWhite, 0, PALETTE.roofGreen)],
  [/New York/i, wall(PALETTE.stuccoWarm, 2)],
  [/Aria\b|ARIA/i, glass(PALETTE.glassSky)],
  [/Vdara/i, glass(PALETTE.glassDark)],
  [/Veer/i, glass(PALETTE.stuccoGold)],
  [/Waldorf|Mandarin/i, glass(PALETTE.glassBlue)],
  [/Cosmopolitan/i, glass(PALETTE.glassDark)],
  [/Bellagio/i, wall(PALETTE.stucco, 0, PALETTE.roofTan)],
  [/Caesars|Augustus|Octavius|Palace Tower|Forum Tower|Julius|Nobu|Colosseum/i, wall(PALETTE.stuccoWhite)],
  [/Mirage|Hard Rock/i, glass(PALETTE.glassGold)],
  [/Treasure Island/i, wall(PALETTE.stuccoPink)],
  [/Venetian|Venezia|Palazzo/i, wall(PALETTE.stucco, 0, PALETTE.roofTile)],
  [/Wynn|Encore/i, glass(PALETTE.glassBronze)],
  [/Trump/i, glass(PALETTE.glassGold)],
  [/Fontainebleau/i, glass(PALETTE.glassBlue)],
  [/Resorts World|Conrad|Crockfords/i, glass(PALETTE.glassRed)],
  [/Circus Circus/i, wall(PALETTE.stuccoWhite, 1, PALETTE.pink)],
  [/Adventuredome/i, glass(PALETTE.pink)],
  [/Sahara/i, wall(PALETTE.stuccoWhite)],
  [/STRAT|Stratosphere/i, wall(PALETTE.stuccoGrey, 1)],
  [/Flamingo/i, glass(PALETTE.pink)],
  [/LINQ|Harrah/i, wall(PALETTE.stuccoWhite, 1)],
  [/Paris|Le Boulevard/i, wall(PALETTE.stucco, 0, PALETTE.roofBlue)],
  [/Planet Hollywood/i, glass(PALETTE.glassDark)],
  [/Horseshoe|Bally/i, wall(PALETTE.stuccoGrey, 1)],
  [/Elara|Palms Place|Sky Tower|Panorama|Martin|Allure|Turnberry|Veer/i, glass(PALETTE.glassSky)],
  [/Rio\b|Masquerade|Ipanema/i, glass(PALETTE.purple)],
  [/Palms/i, wall(PALETTE.stuccoWhite)],
  [/Westgate/i, wall(PALETTE.stuccoWhite)],
  [/Marriott|Grand Chateau|Hilton|Polo Towers|Wyndham|Platinum|Tuscany|Hyatt|Embassy/i, wall(PALETTE.stuccoWarm)],
  [/Golden Nugget|Plaza Hotel|Four Queens|Binion|Fremont Hotel|California Hotel|Main Street Station/i, wall(PALETTE.stuccoWhite)],
  [/Circa/i, glass(PALETTE.glassDark)],
  [/The D\b/i, glass(PALETTE.glassRed)],
  [/Wells Fargo|Bank of America|City Hall|Government|Molasky|Zappos|Federal|Justice/i, glass(PALETTE.glassBlue)],
  [/Ogden|Juhl|Newport|Soho|Regency/i, wall(PALETTE.stuccoGrey, 3)],
  [/Allegiant/i, glass(PALETTE.glassDark)],
  [/T-Mobile Arena/i, glass(PALETTE.glassBronze)],
  [/Thomas & Mack|Cox Pavilion/i, wall(PALETTE.stuccoGrey, 1, PALETTE.roofRed)],
  [/Parking|Garage/i, wall(PALETTE.concreteDark, 1)],
];

/** Ordinary walls, mostly pale: the model is read by its shapes, and the famous towers by their colour. */
const WALLS = [PALETTE.stuccoWhite, PALETTE.stucco, PALETTE.stuccoWhite, PALETTE.stuccoGrey, PALETTE.stuccoWarm, PALETTE.stucco, PALETTE.concrete];
const GLASS = [PALETTE.glassSky, PALETTE.glassBlue, PALETTE.glass, PALETTE.glassTeal, PALETTE.glassDark];
/** Flat roofs: gravel and membrane, mostly grey, some pale. */
const ROOFS = [PALETTE.roofGrey, PALETTE.concreteDark, PALETTE.roofGrey, PALETTE.stoneShade, PALETTE.roofWhite, PALETTE.concrete];

function dressOf(b: CityBuilding, seed: number): Dress {
  const r = rand(seed, 'dress');
  const pale = WALLS[Math.floor(rand(seed, 'w') * WALLS.length)]!;
  if (b.name) {
    for (const [re, d] of KNOWN) {
      if (!re.test(b.name)) continue;
      // A resort's name is on its towers and on the halls round their feet alike. The facing is the
      // towers'; a low hall of the same name is a plain wall with a lit front, under the resort's roof.
      if (b.metres < 30 && !/Parking|Garage|Arena|Stadium|Adventuredome|Thomas & Mack|Cox Pavilion/i.test(b.name)) return { pattern: PATTERN.facade, color: d.pattern === PATTERN.windows ? d.color : pale, ...(d.roof ? { roof: d.roof } : {}) };
      return d;
    }
  }
  if (b.kind === 'parking') return wall(PALETTE.concreteDark, 1);
  // A tower: glass, or a wall of windows.
  if (b.metres >= 40) return r < 0.4 ? glass(GLASS[Math.floor(rand(seed, 'g') * GLASS.length)]!) : wall(pale, r < 0.7 ? 0 : 2);
  // A broad low building is a casino floor, a mall, a hall: blank walls and a lit front, no rows of windows.
  if (b.area > 0.45 || b.metres < 13) return { pattern: PATTERN.facade, color: pale };
  return wall(pale, r < 0.5 ? 0 : r < 0.8 ? 3 : 1);
}

/** The colour a landmark stands in at night: its floodlights, and the line of light round its towers' tops. */
export const PLACE_LIGHT: Record<string, string> = {
  'mandalay-bay': NEON_COLORS.amber,
  luxor: NEON_COLORS.white,
  excalibur: NEON_COLORS.red,
  'new-york-new-york': NEON_COLORS.warm,
  'mgm-grand': NEON_COLORS.green,
  't-mobile-arena': NEON_COLORS.magenta,
  'allegiant-stadium': NEON_COLORS.white,
  aria: NEON_COLORS.cyan,
  cosmopolitan: NEON_COLORS.purple,
  'planet-hollywood': NEON_COLORS.purple,
  bellagio: NEON_COLORS.warm,
  paris: NEON_COLORS.warm,
  'caesars-palace': NEON_COLORS.cyan,
  flamingo: NEON_COLORS.pink,
  linq: NEON_COLORS.purple,
  'hard-rock': NEON_COLORS.amber,
  venetian: NEON_COLORS.warm,
  'treasure-island': NEON_COLORS.pink,
  wynn: NEON_COLORS.amber,
  'resorts-world': NEON_COLORS.red,
  fontainebleau: NEON_COLORS.blue,
  'circus-circus': NEON_COLORS.pink,
  sahara: NEON_COLORS.white,
  strat: NEON_COLORS.purple,
  westgate: NEON_COLORS.blue,
  'convention-center': NEON_COLORS.white,
  'fremont-street': NEON_COLORS.amber,
  unlv: NEON_COLORS.red,
};

export interface RaiseOptions {
  /** A line of light round the top, in this colour (a landmark's towers). */
  crown?: string;
}

/** A flat sheet over an outline at a height: a roof with no edge of its own (nothing is spent on sides nobody sees). */
function sheet(m: MeshBuilder, ring: readonly Pt[], y: number): void {
  // (`triangulate` gives each triangle counter-clockwise in x and z, which seen from above is clockwise:
  // turned round, it faces up.)
  for (const [i, j, k] of triangulate(ring)) m.tri([ring[i]![0], y, ring[i]![1]], [ring[k]![0], y, ring[k]![1]], [ring[j]![0], y, ring[j]![1]], { normals: [[0, 1, 0], [0, 1, 0], [0, 1, 0]] });
}

/** A colour brought a fifth of the way to white: a parapet's, a coping's. */
function paler(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  const up = (v: number): number => Math.round(v + (255 - v) * 0.2);
  return `#${((up((n >> 16) & 255) << 16) | (up((n >> 8) & 255) << 8) | up(n & 255)).toString(16).padStart(6, '0')}`;
}

const HOME_WALLS = [PALETTE.stucco, PALETTE.stuccoWarm, PALETTE.stuccoWhite, PALETTE.stuccoPeach, PALETTE.stuccoGrey];
const HOME_ROOFS = [PALETTE.roofTan, PALETTE.roofTile, PALETTE.roofTan, PALETTE.roofGrey, PALETTE.roofTileDark, PALETTE.roofTan];

/** One building, raised from its outline: walls, and a flat roof a hair proud of them so its edge is drawn. */
export function raise(m: MeshBuilder, b: CityBuilding, opts: RaiseOptions = {}): void {
  const seed = hash(0x9b1, b.id);
  // (A hair of its own on every height: where two outlines overlap and are as tall as each other, one
  // roof lies cleanly over the other instead of the two flickering through one another.)
  const h = Math.max(tall(b.metres), 0.03) + ((seed >>> 8) % 8) * 0.0012;
  if (isHome(b.kind, b.area, b.metres) && !b.name) {
    // A house: there are twenty thousand of them, so each is as few triangles as will do. Its walls
    // have a lit window or two at night; its roof is the tile of the valley, tan or terracotta.
    m.with({ color: HOME_WALLS[seed % HOME_WALLS.length]!, pattern: PATTERN.facade, ink: b.id, edge: 1 }, () => m.extrude(b.ring, 0, h, { cap: 'none' }));
    m.with({ color: HOME_ROOFS[(seed >>> 4) % HOME_ROOFS.length]!, pattern: PATTERN.none, ink: b.id }, () => sheet(m, b.ring, h));
    return;
  }
  const dress = dressOf(b, seed);
  const low = b.metres < 13;
  m.with({ color: dress.color, pattern: dress.pattern, ink: `${b.id}-walls`, ...(dress.style !== undefined ? { edge: dress.style } : {}) }, () => m.extrude(b.ring, 0, h, { cap: 'none' }));
  const roof = dress.roof ?? (dress.pattern === PATTERN.curtain ? PALETTE.steelDark : ROOFS[(seed >>> 3) % ROOFS.length]!);
  if (low && b.area < 0.08) {
    // A small low building: its roof is one flat sheet.
    m.with({ color: roof, pattern: PATTERN.none, ink: `${b.id}-walls` }, () => sheet(m, b.ring, h));
    return;
  }
  // A parapet in the wall's own colour, paler, and the roof inside it. (They share the walls' ink: no
  // line is drawn where they meet. The pale line round the roof's edge is the page's doing.)
  const lip = low ? 0.006 : 0.014;
  m.with({ color: paler(dress.color), pattern: PATTERN.none, ink: `${b.id}-walls` }, () => m.extrude(b.ring, h, h + lip, { cap: 'none' }));
  m.with({ color: roof, pattern: PATTERN.roofing, ink: `${b.id}-walls` }, () => sheet(m, b.ring, h + lip));
  if (opts.crown && b.metres >= 40) {
    // The line of light: a thin band standing just outside the top of the walls, all the way round.
    const ring = b.ring, n = ring.length;
    let signed = 0;
    for (let i = 0; i < n; i++) signed += ring[i]![0] * ring[(i + 1) % n]![1] - ring[(i + 1) % n]![0] * ring[i]![1];
    const out = signed >= 0 ? 1 : -1, y0 = h - tall(3.5), y1 = h - tall(0.6), off = 0.008;
    m.with({ color: opts.crown, pattern: PATTERN.neon, ink: `${b.id}-walls`, edge: NEON.steady }, () => {
      for (let i = 0; i < n; i++) {
        const p = ring[i]!, q = ring[(i + 1) % n]!;
        const dx = q[0] - p[0], dz = q[1] - p[1], len = Math.hypot(dx, dz);
        if (len < 0.04) continue;
        const nx = (dz / len) * out * off, nz = (-dx / len) * out * off;
        // (Both windings: whichever way the outline runs, one of them faces out.)
        m.quad([p[0] + nx, y0, p[1] + nz], [q[0] + nx, y0, q[1] + nz], [q[0] + nx, y1, q[1] + nz], [p[0] + nx, y1, p[1] + nz]);
        m.quad([q[0] + nx, y0, q[1] + nz], [p[0] + nx, y0, p[1] + nz], [p[0] + nx, y1, p[1] + nz], [q[0] + nx, y1, q[1] + nz]);
      }
    });
  }
}

/** A building's own builder: a low, plain one is background and drawn in the softer line. */
export function builderFor(b: CityBuilding): MeshBuilder {
  return new MeshBuilder({ ink: b.id, soft: b.metres < 30 && !b.place });
}

/** Every building that is no landmark's, by tile. */
export function buildCityTiles(): Map<string, MeshData> {
  const tiles = new Map<string, MeshBuilder>();
  for (const b of gatherBuildings()) {
    if (b.place) continue;
    const m = builderFor(b);
    raise(m, b);
    const key = tileOf(b.centre[0], b.centre[1]);
    if (!tiles.has(key)) tiles.set(key, new MeshBuilder({ ink: key }));
    tiles.get(key)!.add(m, translation(0, 0, 0));
  }
  const out = new Map<string, MeshData>();
  for (const [k, m] of tiles) out.set(k, m.build());
  return out;
}
