// Makes the diorama's map: src/vegas/data/map.json, from OpenStreetMap extracts of the Las Vegas
// Valley. Run once, by hand, when the map should be refreshed; the result is checked in, so building
// the site needs no network.
//
//   node tools/geodata.mjs <dir with the extracts>
//
// The extracts are Overpass API results (JSON, `out tags geom;`) for the box
// 36.058,-115.200,36.184,-115.108, saved as:
//
//   roads.json            way[highway~"^(motorway|motorway_link|trunk|trunk_link|primary|secondary)$"]
//   streets.json          way[highway~"^(tertiary|tertiary_link|residential|unclassified|living_street)$"]   (optional)
//   aero.json             way[aeroway]; relation[aeroway]
//   green.json            way/relation[leisure~"^(golf_course|park|stadium)$"]; way/relation[natural=water];
//                         way[railway~"^(monorail|rail)$"]
//   named_buildings.json  way/relation[building][name]; [building]["building:levels"~"^[1-9][0-9]$"];
//                         [building][height]; way[man_made~"^(tower|ferris_wheel)$"]
//   all_buildings.json    way[building]; relation[building][type=multipolygon]   (every building: optional,
//                         but without it only the named and the tall ones are on the map)
//   relations.json        the relations among the above, fetched again with `out geom;` so that they
//                         carry their members' outlines (golf courses, lakes, buildings in several parts)
//   parts.json            way/relation["building:part"]; way[building=construction];
//                         way[attraction=big_wheel]; all with `out geom;`   (optional: where a building
//                         is mapped in three dimensions, its towers and their heights are its parts)
//
// Map data © OpenStreetMap contributors, available under the Open Database License (ODbL):
// https://www.openstreetmap.org/copyright. The file this writes is a database derived from it and is
// offered under the same licence (CREDITS.md).
//
// Everything is turned into world units here (src/vegas/geo.ts: 1 unit = 100 m, x east, z south) and
// written as whole centimetres-of-a-unit (metres on the ground), which keeps the file small.

import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const dir = process.argv[2];
if (!dir || !existsSync(`${dir}/roads.json`)) {
  console.error('usage: node tools/geodata.mjs <dir holding roads.json, aero.json, green.json, named_buildings.json, poi.json and, if you have it, all_buildings.json>');
  process.exit(2);
}

// ── the projection, read out of src/vegas/geo.ts so there is one source for it ──
const geoSource = readFileSync(fileURLToPath(new URL('../src/vegas/geo.ts', import.meta.url)), 'utf8');
const grab = (re) => {
  const m = geoSource.match(re);
  if (!m) throw new Error(`geodata: could not read ${re} from src/vegas/geo.ts`);
  return m.slice(1).map(Number);
};
const [LAT0, LON0] = grab(/ORIGIN = \{ lat: ([-\d.]+), lon: ([-\d.]+) \}/);
const [SOUTH, NORTH, WEST, EAST] = grab(/CITY_GEO = \{ south: ([-\d.]+), north: ([-\d.]+), west: ([-\d.]+), east: ([-\d.]+) \}/);
const KX = (111_320 * Math.cos((LAT0 * Math.PI) / 180)) / 100, KZ = 110_950 / 100;
const toWorld = (lat, lon) => [(lon - LON0) * KX, -(lat - LAT0) * KZ];
const [MINX, MINZ] = toWorld(NORTH, WEST);
const [MAXX, MAXZ] = toWorld(SOUTH, EAST);
const inCity = (p, margin = 0) => p[0] >= MINX - margin && p[0] <= MAXX + margin && p[1] >= MINZ - margin && p[1] <= MAXZ + margin;

// Relations come back from `out tags geom` without their members; relations.json has them whole.
const whole = new Map((existsSync(`${dir}/relations.json`) ? JSON.parse(readFileSync(`${dir}/relations.json`, 'utf8')).elements : []).map((r) => [r.id, r]));
const load = (f) => JSON.parse(readFileSync(`${dir}/${f}`, 'utf8')).elements.map((e) => (e.type === 'relation' && !e.members && whole.has(e.id) ? whole.get(e.id) : e));
const pts = (geometry) => geometry.map((g) => toWorld(g.lat, g.lon));
const q = (v) => Math.round(v * 100);
const flat = (line) => line.flatMap((p) => [q(p[0]), q(p[1])]);

// ── geometry helpers ──
/** Douglas–Peucker: drops points that bend the line by less than `tol`. */
function simplify(line, tol) {
  if (line.length < 3) return line;
  const keep = new Uint8Array(line.length);
  keep[0] = keep[line.length - 1] = 1;
  const stack = [[0, line.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    const [ax, az] = line[a], [bx, bz] = line[b];
    const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz);
    let worst = 0, at = -1;
    for (let i = a + 1; i < b; i++) {
      // (A closed ring starts and ends at one point: there the distance is from that point.)
      const d = len < 1e-9 ? Math.hypot(line[i][0] - ax, line[i][1] - az) : Math.abs((line[i][0] - ax) * dz - (line[i][1] - az) * dx) / len;
      if (d > worst) { worst = d; at = i; }
    }
    if (worst > tol && at > 0) { keep[at] = 1; stack.push([a, at], [at, b]); }
  }
  return line.filter((_, i) => keep[i]);
}
/** Cuts a line to the part inside the city (plus a margin), as one or more pieces. */
function clip(line, margin) {
  const out = [];
  let cur = [];
  for (let i = 0; i < line.length; i++) {
    const p = line[i], inside = inCity(p, margin);
    if (inside) {
      if (cur.length === 0 && i > 0) cur.push(cross(line[i - 1], p, margin));
      cur.push(p);
    } else if (cur.length) {
      cur.push(cross(p, line[i - 1], margin));
      out.push(cur);
      cur = [];
    }
  }
  if (cur.length > 1) out.push(cur);
  return out.filter((l) => l.length > 1);
}
/** The point where the segment from `outside` to `inside` crosses the city's edge. */
function cross(outside, inside, margin) {
  let lo = 0, hi = 1;
  for (let i = 0; i < 24; i++) {
    const t = (lo + hi) / 2;
    const p = [outside[0] + (inside[0] - outside[0]) * t, outside[1] + (inside[1] - outside[1]) * t];
    if (inCity(p, margin)) hi = t; else lo = t;
  }
  return [outside[0] + (inside[0] - outside[0]) * hi, outside[1] + (inside[1] - outside[1]) * hi];
}
const lengthOf = (line) => line.reduce((s, p, i) => (i ? s + Math.hypot(p[0] - line[i - 1][0], p[1] - line[i - 1][1]) : 0), 0);
function areaOf(ring) {
  let a = 0;
  for (let i = 0; i < ring.length; i++) { const p = ring[i], n = ring[(i + 1) % ring.length]; a += p[0] * n[1] - n[0] * p[1]; }
  return a / 2;
}
const centroid = (ring) => { let x = 0, z = 0; for (const p of ring) { x += p[0]; z += p[1]; } return [x / ring.length, z / ring.length]; };
/** A closed ring without its repeated last point, simplified; null if nothing is left of it. */
function ringOf(line, tol) {
  let r = line;
  if (r.length > 1 && Math.hypot(r[0][0] - r[r.length - 1][0], r[0][1] - r[r.length - 1][1]) < 1e-6) r = r.slice(0, -1);
  if (r.length < 3) return null;
  // Simplify as a closed line: start from the point furthest from the centroid, so no corner is lost.
  const c = centroid(r);
  let far = 0, at = 0;
  r.forEach((p, i) => { const d = Math.hypot(p[0] - c[0], p[1] - c[1]); if (d > far) { far = d; at = i; } });
  const turned = [...r.slice(at), ...r.slice(0, at), r[at]];
  const s = simplify(turned, tol).slice(0, -1);
  return s.length >= 3 ? s : null;
}
/** Joins lines that meet end to start into longer ones (ways of one road, the members of a relation's outline). */
function chain(lines, directed) {
  const key = (p) => `${Math.round(p[0] * 1000)}:${Math.round(p[1] * 1000)}`;
  const left = lines.map((l) => [...l]);
  const out = [];
  while (left.length) {
    let cur = left.pop();
    let grew = true;
    while (grew) {
      grew = false;
      for (let i = 0; i < left.length; i++) {
        const o = left[i];
        const cs = key(cur[0]), ce = key(cur[cur.length - 1]), os = key(o[0]), oe = key(o[o.length - 1]);
        if (ce === os) cur = [...cur, ...o.slice(1)];
        else if (oe === cs) cur = [...o, ...cur.slice(1)];
        else if (!directed && ce === oe) cur = [...cur, ...[...o].reverse().slice(1)];
        else if (!directed && cs === os) cur = [...[...o].reverse(), ...cur.slice(1)];
        else continue;
        left.splice(i, 1);
        grew = true;
        break;
      }
    }
    out.push(cur);
  }
  return out;
}
/** The outer rings of a way or a multipolygon relation. */
function outlines(e) {
  if (e.geometry) return [pts(e.geometry)];
  if (!e.members) return [];
  const outer = e.members.filter((m) => m.type === 'way' && m.role !== 'inner' && m.geometry).map((m) => pts(m.geometry));
  return chain(outer, false);
}

const map = { note: 'GENERATED by tools/geodata.mjs. Map data © OpenStreetMap contributors, ODbL. Units: metres on the ground from the origin in src/vegas/geo.ts, x east, z south.' };

// ── roads ──
{
  const CLASS = { motorway: 'freeway', trunk: 'freeway', motorway_link: 'ramp', trunk_link: 'ramp', primary: 'primary', secondary: 'secondary' };
  const groups = new Map();
  for (const w of load('roads.json')) {
    const t = w.tags;
    if (t.tunnel === 'yes' || t.tunnel === 'building_passage' || t.covered === 'yes') continue;
    const cls = CLASS[t.highway];
    if (!cls) continue;
    const oneway = t.oneway === 'yes' || t.highway.startsWith('motorway') || t.junction === 'roundabout' ? 1 : 0;
    const line = t.oneway === '-1' ? pts(w.geometry).reverse() : pts(w.geometry);
    const name = cls === 'ramp' ? '' : (t.name ?? t.ref ?? '');
    const k = `${cls}|${name}|${oneway}`;
    if (!groups.has(k)) groups.set(k, { cls, name, oneway, lines: [] });
    groups.get(k).lines.push(line);
  }
  const roads = [];
  for (const g of groups.values()) {
    for (const joined of chain(g.lines, g.oneway === 1)) {
      for (const piece of clip(joined, 0.6)) {
        const s = simplify(piece, g.cls === 'ramp' ? 0.035 : 0.025);
        if (lengthOf(s) < (g.cls === 'ramp' ? 0.6 : 0.35)) continue;
        roads.push({ c: g.cls, ...(g.name ? { n: g.name } : {}), ...(g.oneway ? { o: 1 } : {}), p: flat(s) });
      }
    }
  }
  // The smaller streets, where their extract is there (streets.json): through streets and the streets
  // houses stand on. They are drawn at their real width, plain.
  if (existsSync(`${dir}/streets.json`)) {
    const SMALL = { tertiary: 'street', tertiary_link: 'street', residential: 'lane', unclassified: 'lane', living_street: 'lane' };
    const small = new Map();
    for (const w of load('streets.json')) {
      const t = w.tags;
      if (t.tunnel === 'yes' || t.tunnel === 'building_passage' || t.covered === 'yes') continue;
      const cls = SMALL[t.highway];
      if (!cls) continue;
      const k = `${cls}|${t.name ?? w.id}`;
      if (!small.has(k)) small.set(k, { cls, lines: [] });
      small.get(k).lines.push(pts(w.geometry));
    }
    for (const g of small.values()) {
      for (const joined of chain(g.lines, false)) {
        for (const piece of clip(joined, 0.6)) {
          const s = simplify(piece, 0.03);
          if (lengthOf(s) < 0.45) continue;
          roads.push({ c: g.cls, p: flat(s) });
        }
      }
    }
  }
  map.roads = roads;
  const count = (c) => roads.filter((r) => r.c === c).length;
  console.log(`roads: ${roads.length} (${count('freeway')} freeway, ${count('ramp')} ramp, ${count('primary')} primary, ${count('secondary')} secondary, ${count('street')} street, ${count('lane')} lane), ${roads.reduce((s, r) => s + r.p.length / 2, 0)} points`);
}

// ── the airport ──
{
  const aero = load('aero.json');
  const taxi = [];
  for (const w of aero) {
    if (!w.geometry || !['taxiway', 'taxilane'].includes(w.tags.aeroway)) continue;
    for (const piece of clip(pts(w.geometry), 0)) {
      const s = simplify(piece, 0.03);
      if (lengthOf(s) > 0.25) taxi.push({ ...(w.tags.aeroway === 'taxilane' ? { lane: 1 } : {}), p: flat(s) });
    }
  }
  const area = (kind) => aero.filter((e) => e.tags.aeroway === kind).flatMap((e) => outlines(e).map((o) => ({ e, ring: ringOf(o, 0.03) }))).filter((o) => o.ring && Math.abs(areaOf(o.ring)) > 0.02);
  map.airport = {
    // Runway ends are OurAirports' (public domain), which are surveyed thresholds: see src/vegas/airport.ts.
    field: aero.filter((e) => e.tags.aeroway === 'aerodrome').flatMap((e) => outlines(e)).map((o) => ringOf(o, 0.05)).filter(Boolean).sort((a, b) => Math.abs(areaOf(b)) - Math.abs(areaOf(a))).slice(0, 1).map(flat)[0] ?? [],
    taxiways: taxi,
    aprons: area('apron').map((o) => flat(o.ring)),
    terminals: area('terminal').map((o) => ({ n: o.e.tags.name ?? o.e.tags.ref ?? '', p: flat(o.ring) })),
    hangars: area('hangar').map((o) => ({ n: o.e.tags.name ?? '', p: flat(o.ring) })),
    stands: [],
  };
  // Stands: OSM draws each as the lead-in line an aircraft follows to its gate. The end nearer a
  // terminal is where the nose stops; the line's bearing there is the way the aircraft points.
  const terminalPoints = map.airport.terminals.flatMap((t) => { const o = []; for (let i = 0; i < t.p.length; i += 2) o.push([t.p[i] / 100, t.p[i + 1] / 100]); return o; });
  const nearTerminal = (p) => terminalPoints.reduce((m, t) => Math.min(m, Math.hypot(t[0] - p[0], t[1] - p[1])), Infinity);
  for (const w of aero) {
    if (w.tags.aeroway !== 'parking_position' || !w.geometry || w.geometry.length < 2) continue;
    let line = pts(w.geometry);
    if (nearTerminal(line[0]) < nearTerminal(line[line.length - 1])) line = line.reverse();
    const nose = line[line.length - 1], before = line[line.length - 2];
    if (!inCity(nose) || nearTerminal(nose) > 1.2) continue;
    const bearing = (Math.atan2(nose[0] - before[0], -(nose[1] - before[1])) * 180) / Math.PI;
    map.airport.stands.push([q(nose[0]), q(nose[1]), Math.round((bearing + 360) % 360)]);
  }
  const a = map.airport;
  console.log(`airport: field of ${a.field.length / 2} points, ${a.taxiways.length} taxiways, ${a.aprons.length} aprons, ${a.terminals.length} terminals (${a.terminals.map((t) => t.n).join(', ')}), ${a.hangars.length} hangars, ${a.stands.length} stands`);
}

// ── green, water, rails ──
{
  const green = load('green.json');
  const areas = (test, minArea, tol) =>
    green.filter(test).flatMap((e) => outlines(e).map((o) => ({ e, ring: ringOf(o, tol) }))).filter((o) => o.ring && Math.abs(areaOf(o.ring)) > minArea && inCity(centroid(o.ring), 1)).map((o) => ({ ...(o.e.tags.name ? { n: o.e.tags.name } : {}), p: flat(o.ring) }));
  map.golf = areas((e) => e.tags.leisure === 'golf_course', 0.5, 0.06);

  map.parks = areas((e) => e.tags.leisure === 'park', 0.25, 0.05);
  // Flood basins are dry nearly all year: on the table they are desert, not water.
  map.water = areas((e) => e.tags.natural === 'water' && !/Detention|Basin/i.test(e.tags.name ?? '') && e.tags.water !== 'basin' && e.tags.intermittent !== 'yes', 0.006, 0.02);
  const lines = (test, tol, min, directed) => chain(green.filter(test).map((e) => pts(e.geometry)), directed).flatMap((l) => clip(l, 0.5)).map((l) => simplify(l, tol)).filter((l) => lengthOf(l) > min).map(flat);
  map.monorail = lines((e) => e.tags.railway === 'monorail' && e.geometry, 0.02, 1, false);
  map.rail = lines((e) => e.tags.railway === 'rail' && e.geometry && !/Siding|Spur|Branch/i.test(e.tags.name ?? '') && e.tags.service === undefined, 0.03, 3, false);
  console.log(`green: ${map.golf.length} golf (${map.golf.map((g) => g.n).join(', ')}), ${map.parks.length} parks, ${map.water.length} water (${map.water.map((g) => g.n ?? '?').join(', ')}), ${map.monorail.length} monorail lines, ${map.rail.length} rail lines`);
}

// ── buildings ──
// Every building, where the extract of all of them is there (all_buildings.json); the named and the
// tall ones in any case. They go to a file of their own, src/vegas/data/buildings.json: a list of
// names, a list of kinds, and for each building
//   [height in metres, storeys, index of its kind, index of its name (or -1), x0, z0, then each
//    further corner as a step from the one before], in thousandths of a world unit (10 cm).
{
  const SKIP = new Set(['roof', 'carport', 'shed', 'garage', 'garages', 'construction', 'greenhouse', 'ruins', 'static_caravan', 'container', 'tent', 'hut', 'kiosk', 'toilets', 'canopy', 'grandstand_roof']);
  const seen = new Set();
  const names = [], kinds = [], nameAt = new Map(), kindAt = new Map();
  const index = (list, at, v) => {
    if (!at.has(v)) { at.set(v, list.length); list.push(v); }
    return at.get(v);
  };
  const buildings = [];
  let points = 0;
  const put = (ring, height, levels, kind, name) => {
    const row = [Math.round(height), Math.round(levels), index(kinds, kindAt, kind), name ? index(names, nameAt, name) : -1];
    let px = 0, pz = 0;
    ring.forEach((p, i) => {
      const x = Math.round(p[0] * 1000), z = Math.round(p[1] * 1000);
      row.push(i ? x - px : x, i ? z - pz : z);
      px = x;
      pz = z;
    });
    points += ring.length;
    buildings.push(row);
  };
  const all = existsSync(`${dir}/all_buildings.json`) ? load('all_buildings.json') : [];
  // (The named ones first: where the same outline is in both extracts, its name is kept.)
  for (const e of [...load('named_buildings.json'), ...all]) {
    const t = e.tags ?? {};
    if (!t.building && !t.man_made) continue;
    if (SKIP.has(t.building) || t.location === 'underground') continue;
    const height = parseFloat(t.height) || 0;
    const levels = parseFloat(t['building:levels']) || 0;
    for (const outline of outlines(e)) {
      // A house keeps its corners to a metre and a half (there are twenty thousand of them, and each
      // corner is drawn); anything larger, to 60 cm.
      const rough = ringOf(outline, 0.006);
      if (!rough) continue;
      const ring = Math.abs(areaOf(rough)) < 0.05 && height < 12 && levels < 4 ? (ringOf(outline, 0.015) ?? rough) : rough;
      const area = Math.abs(areaOf(ring));
      const c = centroid(ring);
      if (!inCity(c, -0.2)) continue;
      // Under 60 square metres is a shed or a kiosk; anything tall is kept, however slim.
      if (area < 0.006 && height < 30 && levels < 8) continue;
      const k = `${Math.round(c[0] * 200)}:${Math.round(c[1] * 200)}:${Math.round(area * 400)}`;
      if (seen.has(k)) continue;
      seen.add(k);
      const kind = t.tourism === 'hotel' || t.building === 'hotel' ? 'hotel' : t.amenity === 'casino' ? 'casino' : t.building === 'yes' || !t.building ? (t.man_made ?? '') : t.building;
      put(ring, height, levels, kind, t.name);
    }
  }

  // Where a building is mapped in three dimensions, its outline says where it stands and its parts
  // say what stands there: each tower and wing with a height of its own (parts.json). They are listed
  // after the buildings, with the kind 'part'. From the same extract come a hotel that is being
  // rebuilt and still stands (it has storeys, and no opening date), and the great wheel, which is no
  // building: it goes in as the strip of ground under its rim, with the kind 'wheel'.
  let parts = 0;
  if (existsSync(`${dir}/parts.json`)) {
    for (const e of load('parts.json')) {
      const t = e.tags ?? {};
      const part = t['building:part'] !== undefined && t['building:part'] !== 'no';
      const standing = t.building === 'construction' && t.construction === 'hotel' && (t['building:levels'] || t.height) && !t.opening_date;
      const wheel = t.attraction === 'big_wheel' && e.geometry;
      if ((!part && !standing && !wheel) || t.location === 'underground') continue;
      const height = parseFloat(t.height) || 0;
      const levels = parseFloat(t['building:levels']) || 0;
      if (wheel) {
        // The rim's footprint is drawn cabin by cabin. What the page needs is where it stands and
        // which way it runs: a thin rectangle along its longest direction.
        const g = pts(e.geometry);
        const c = centroid(g);
        let far = g[0], d2 = 0;
        for (const p of g) { const d = (p[0] - c[0]) ** 2 + (p[1] - c[1]) ** 2; if (d > d2) { d2 = d; far = p; } }
        const len = Math.sqrt(d2), ux = (far[0] - c[0]) / len, uz = (far[1] - c[1]) / len, half = 0.03;
        const ring = [[c[0] - ux * len - uz * half, c[1] - uz * len + ux * half], [c[0] + ux * len - uz * half, c[1] + uz * len + ux * half], [c[0] + ux * len + uz * half, c[1] + uz * len - ux * half], [c[0] - ux * len + uz * half, c[1] - uz * len - ux * half]];
        if (inCity(c, -0.2)) { put(ring, height, 0, 'wheel', t.name); parts++; }
        continue;
      }
      for (const outline of outlines(e)) {
        const ring = ringOf(outline, 0.006);
        if (!ring) continue;
        const area = Math.abs(areaOf(ring));
        const c = centroid(ring);
        if (!inCity(c, -0.2)) continue;
        // Under 25 square metres is a detail (a chimney, a sign's post), unless it is tall.
        if (area < 0.0025 && height < 30 && levels < 8) continue;
        const k = `p${Math.round(c[0] * 200)}:${Math.round(c[1] * 200)}:${Math.round(area * 400)}:${Math.round(height)}`;
        if (seen.has(k)) continue;
        seen.add(k);
        put(ring, height, levels, part ? 'part' : t.amenity === 'casino' ? 'casino' : (t.construction ?? ''), t.name);
        parts++;
      }
    }
  }
  map.buildings = [];
  const file = fileURLToPath(new URL('../src/vegas/data/buildings.json', import.meta.url));
  const body = JSON.stringify({ names, kinds, buildings });
  writeFileSync(file, body + '\n');
  console.log(`buildings: ${buildings.length} (${parts} of them parts), ${points} points, ${names.length} names; ${buildings.filter((b) => b[0] >= 45).length} of 45 m or more`);
  console.log(`${file}: ${(body.length / 1024).toFixed(0)} KB`);
}

const out = fileURLToPath(new URL('../src/vegas/data/map.json', import.meta.url));
const text = JSON.stringify(map);
writeFileSync(out, text + '\n');
console.log(`${out}: ${(text.length / 1024).toFixed(0)} KB`);
