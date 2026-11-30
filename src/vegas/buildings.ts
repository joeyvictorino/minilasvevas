// The city's buildings. They are the city model the Council supplied (src/vegas/data/citymodel.ts):
// every building of the Strip corridor as its real outline pulled up to a height, raised here again
// exactly as that file has it and drawn in the page's own manner.
//
// The model is a picture of July 2021, and of the corridor only. So three things are done to it, and
// no more:
//   - names. The model's buildings have none. Each is given the name of the building that stands
//     there on today's map (src/vegas/data/map.ts), which is how the Wynn is bronze and the MGM green,
//     and how a click on a tower knows which resort it belongs to;
//   - heights that have since been corrected. Where today's map gives the same building a different
//     height, today's is used; a building whose height nobody recorded is given one by its size; and
//     one tower that both have at its half-built height of 2021 is put right by hand (HEIGHT_FIXES);
//   - what is not in it. Buildings on today's map that the model lacks, because they stand outside its
//     edges (Downtown, the airport, the university) or were finished or mapped after it was made
//     (Allegiant Stadium, Excalibur), are raised the same plain way from the same source. And what has
//     been pulled down since (the Tropicana) is left out.

import { translation } from '@/engine/mat4';
import { MeshBuilder, NEON, PATTERN, triangulate, type MeshData } from '@/engine/mesh';
import { hash, rand } from '@/engine/rand';
import { CITY_MODEL } from './data/citymodel';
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
  /** From the supplied model, or from today's map where the model has nothing. */
  source: 'model' | 'map';
  centre: Pt;
  /** Square world units (a unit is 100 m: 1 is a hectare). */
  area: number;
  /** The landmark whose ground it stands on, if any (src/vegas/sites.ts). */
  place: string | null;
  /** Its height is nobody's measurement: the model's default, or a guess from what kind of building it is. */
  plain: boolean;
}

export const BUILDINGS = {
  /**
   * What height to give a building whose height nobody recorded. 'model': the supplied model's own
   * default, 20 m for every one of them, as the file has it. 'guess': by the size of its footprint
   * (a shop is one storey, a casino floor or a warehouse one tall one).
   */
  plainHeights: 'guess' as 'model' | 'guess',
  /** Today's map overrules the model's height for the same building when they differ by more than this share. */
  heightDisagreement: 0.2,
};

/** Ground the model built on that has since been cleared: its buildings there are left out. */
const CLEARED = ['ballpark'];

/**
 * Heights that the model and today's map both have wrong, put right by hand. There is one: the model
 * was made while Resorts World was going up, and has its towers at the 60 m they had reached; the map
 * has not been given their finished height since. They opened in June 2021 at about 205 m.
 */
const HEIGHT_FIXES: { place: string; was: number; now: number }[] = [{ place: 'resorts-world', was: 60, now: 205 }];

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

/** Every building on the table: the model's, named and brought up to date, and what the model lacks. */
export function gatherBuildings(): CityBuilding[] {
  if (gathered) return gathered;
  const cleared = PLACED_SITES.filter((s) => CLEARED.includes(s.id));
  const onTable = (c: Pt): boolean => c[0] > CITY.minX + 0.2 && c[0] < CITY.maxX - 0.2 && c[1] > CITY.minZ + 0.2 && c[1] < CITY.maxZ - 0.2;

  const mapped = MAP.buildings.map((b, i) => ({ i, b, centre: ringCentre(b.ring), area: Math.abs(ringArea(b.ring)), stands: false }));
  const mapAt = gridOf(mapped, (m) => m.b.ring);
  const out: CityBuilding[] = [];

  // ── the model's buildings
  const model = CITY_MODEL.buildings.map((b, i) => ({ i, b, centre: ringCentre(b.ring), area: Math.abs(ringArea(b.ring)) }));
  const modelAt = gridOf(model, (m) => m.b.ring);
  for (const m of model) {
    if (!onTable(m.centre) || m.area < 1e-4) continue;
    if (cleared.some((s) => s.has(m.centre[0], m.centre[1]))) continue;
    // The building of today's map it is: the smallest outline its middle is in.
    const within = mapAt(m.centre[0], m.centre[1]).sort((p, q) => p.area - q.area);
    const named = within.find((w) => w.b.name) ?? within[0];
    // The same building on both (not merely standing inside a resort's outline): of about the same size.
    const same = within.find((w) => w.area / m.area > 0.5 && w.area / m.area < 2);
    let metres = m.b.height, plain = m.b.plain;
    if (same) {
      const theirs = same.b.height > 0 ? same.b.height : same.b.levels > 0 ? same.b.levels * 3.4 + 1 : 0;
      if (theirs > 0 && (plain || Math.abs(theirs - metres) / metres > BUILDINGS.heightDisagreement)) {
        metres = theirs;
        plain = false;
      }
    }
    if (plain && BUILDINGS.plainHeights === 'guess') metres = guessHeight(same?.b.kind ?? '', m.area);
    out.push({ id: `m${m.i}`, ring: m.b.ring, metres, name: named?.b.name ?? '', kind: same?.b.kind ?? '', source: 'model', centre: m.centre, area: m.area, place: null, plain });
  }
  // Which of today's buildings the model has already: one of its buildings stands where this one's
  // middle is (unless that is only a resort's low platform, drawn round everything that stands on
  // it), or this one is drawn round the middle of one of the model's of about its own size.
  for (const m of mapped) {
    const over = modelAt(m.centre[0], m.centre[1]);
    if (over.some((q) => !(q.area > m.area * 4 && !q.b.plain && q.b.height < 10))) m.stands = true;
  }
  for (const q of model) for (const m of mapAt(q.centre[0], q.centre[1])) if (q.area / m.area > 0.33 && q.area / m.area < 3) m.stands = true;

  // ── what the model lacks
  for (const m of mapped) {
    if (m.stands || !onTable(m.centre) || m.area < 1e-4) continue;
    if (cleared.some((s) => s.has(m.centre[0], m.centre[1]))) continue;
    const known = m.b.height > 0 || m.b.levels > 0;
    const metres = m.b.height > 0 ? m.b.height : m.b.levels > 0 ? m.b.levels * 3.4 + 1 : guessHeight(m.b.kind, m.area);
    out.push({ id: `o${m.i}`, ring: m.b.ring, metres, name: m.b.name, kind: m.b.kind, source: 'map', centre: m.centre, area: m.area, place: null, plain: !known });
  }
  for (const b of out) {
    b.place = siteAt(b.centre[0], b.centre[1])?.id ?? null;
    for (const fix of HEIGHT_FIXES) if (b.place === fix.place && b.source === 'model' && Math.abs(b.metres - fix.was) < 1) b.metres = fix.now;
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
