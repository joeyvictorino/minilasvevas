// Turns the city model the Council supplied ("las-vegas-nevada-usa", a Wavefront OBJ exported from
// Blender with the BlenderGIS add-on) into the small file the page loads: src/vegas/data/citymodel.json.
//
//   node tools/citymodel.mjs <path to untitled2.obj>
//
// What the OBJ is (found by taking it apart, tools/citymodel.mjs --survey prints the same):
//   - three objects: a base plane (its map texture is not in the archive), the streets as ribbons
//     ("Ways:highway"), and the buildings ("Areas:building");
//   - the buildings are 3,644 separate prisms, each one flat top face over vertical walls: an
//     OpenStreetMap building outline pulled up to a height. So a building is exactly its outline and
//     its height, and that is what is kept here; the page raises the same prism again;
//   - horizontal coordinates are Web Mercator metres (EPSG:3857) less an origin. The origin was found
//     by pairing the model's corner points with the OpenStreetMap nodes they were made from: 2,955
//     pairs agree to within half a metre on one offset, which is ORIGIN below;
//   - heights are 1.6 times the real ones (the Strat is 560 units: 350 m). A building whose height
//     OpenStreetMap did not give has the exporter's default: 32 units, that is 20 m. 3,241 of the 3,644 do.
//
// The page uses only the buildings: their outlines, and their real heights (the file's, divided by 1.6).
// Coordinates are written in the diorama's own world units (src/vegas/geo.ts), to a tenth of a metre.

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** Where the OBJ's (0, 0) is, in Web Mercator metres. */
const ORIGIN = { x: -12821467.8955, y: 4315540.9405 };
/** The OBJ's heights are this many times the real ones. */
const VERTICAL = 1.6;
/** The height the exporter gave a building with none of its own, in the OBJ's units. */
const DEFAULT_HEIGHT = 32;

// The diorama's map projection (the same numbers as src/vegas/geo.ts).
const MAP_ORIGIN = { lat: 36.122, lon: -115.154 };
const M_PER_DEG_LAT = 110_950;
const M_PER_DEG_LON = 111_320 * Math.cos((MAP_ORIGIN.lat * Math.PI) / 180);
const EARTH = 6378137;

/** A point of the OBJ (its x and z) as world x (east) and z (south), in units of 100 m. */
function toWorld(x, z) {
  const mx = x + ORIGIN.x, my = -z + ORIGIN.y;
  const lon = ((mx / EARTH) * 180) / Math.PI;
  const lat = (Math.atan(Math.sinh(my / EARTH)) * 180) / Math.PI;
  return [((lon - MAP_ORIGIN.lon) * M_PER_DEG_LON) / 100, (-(lat - MAP_ORIGIN.lat) * M_PER_DEG_LAT) / 100];
}

const args = process.argv.slice(2);
const survey = args.includes('--survey');
const path = args.find((a) => !a.startsWith('--'));
if (!path) {
  console.error('usage: node tools/citymodel.mjs <path to the .obj> [--survey]');
  process.exit(1);
}

// ── read the OBJ: vertices, and the faces of the buildings object ──
const verts = [];
const faces = [];
let object = '';
for (const line of readFileSync(path, 'utf8').split('\n')) {
  if (line.startsWith('v ')) {
    const p = line.split(/\s+/);
    verts.push([Number(p[1]), Number(p[2]), Number(p[3])]);
  } else if (line.startsWith('o ')) object = line.slice(2).trim();
  else if (line.startsWith('f ') && /building/i.test(object)) faces.push(line.trim().split(/\s+/).slice(1).map((t) => parseInt(t, 10) - 1));
}
if (!faces.length) {
  console.error('no object named like "building" in that file');
  process.exit(1);
}

// ── split into buildings: faces that share a vertex belong to one ──
const parent = new Int32Array(verts.length).fill(-1);
const find = (a) => {
  let r = a;
  while (parent[r] >= 0) r = parent[r];
  // Point everything on the way straight at the root, so the next look is short.
  while (a !== r) {
    const next = parent[a];
    parent[a] = r;
    a = next;
  }
  return r;
};
for (const f of faces) {
  const r = find(f[0]);
  for (let i = 1; i < f.length; i++) {
    const q = find(f[i]);
    if (q !== r) parent[q] = r;
  }
}
const groups = new Map();
for (const f of faces) {
  const r = find(f[0]);
  if (!groups.has(r)) groups.set(r, []);
  groups.get(r).push(f);
}

// ── each building: its top face is its outline, the height of that face its height ──
const buildings = [];
let odd = 0;
for (const fs of groups.values()) {
  let top = -Infinity, base = Infinity;
  for (const f of fs) for (const v of f) {
    top = Math.max(top, verts[v][1]);
    base = Math.min(base, verts[v][1]);
  }
  const tops = fs.filter((f) => f.every((v) => Math.abs(verts[v][1] - top) < 0.01));
  if (tops.length !== 1 || Math.abs(base) > 0.01) {
    odd++;
    continue;
  }
  const ring = [];
  for (const v of tops[0]) {
    const [x, z] = toWorld(verts[v][0], verts[v][2]);
    const p = [Math.round(x * 1000), Math.round(z * 1000)];
    const last = ring[ring.length - 1];
    if (!last || last[0] !== p[0] || last[1] !== p[1]) ring.push(p);
  }
  if (ring.length > 1 && ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1]) ring.pop();
  if (ring.length < 3) continue;
  buildings.push({ height: top, ring });
}
// The same order every time: south to north, west to east.
buildings.sort((a, b) => b.ring[0][1] - a.ring[0][1] || a.ring[0][0] - b.ring[0][0]);

const given = buildings.filter((b) => Math.abs(b.height - DEFAULT_HEIGHT) > 0.01).length;
let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, points = 0;
for (const b of buildings) for (const [x, z] of b.ring) {
  minX = Math.min(minX, x);
  maxX = Math.max(maxX, x);
  minZ = Math.min(minZ, z);
  maxZ = Math.max(maxZ, z);
  points++;
}
console.log(`${buildings.length} buildings (${odd} of another shape left out), ${points} corner points`);
console.log(`${given} with a height of their own, ${buildings.length - given} with the exporter's default (${DEFAULT_HEIGHT / VERTICAL} m)`);
console.log(`covers world x ${minX / 1000} to ${maxX / 1000}, z ${minZ / 1000} to ${maxZ / 1000}`);
if (survey) process.exit(0);

// ── write: [height in decimetres (0 for the default), x0, z0, then each further corner as a step from the one before] ──
const packed = buildings.map((b) => {
  const out = [Math.abs(b.height - DEFAULT_HEIGHT) < 0.01 ? 0 : Math.round((b.height / VERTICAL) * 10), b.ring[0][0], b.ring[0][1]];
  for (let i = 1; i < b.ring.length; i++) out.push(b.ring[i][0] - b.ring[i - 1][0], b.ring[i][1] - b.ring[i - 1][1]);
  return out;
});
const out = {
  about: 'Buildings of the city model supplied for this exhibit (an OpenStreetMap export made with Blender and BlenderGIS, July 2021): outlines and heights only. Made by tools/citymodel.mjs; do not edit by hand. Map data © OpenStreetMap contributors, ODbL.',
  defaultHeight: DEFAULT_HEIGHT / VERTICAL,
  cover: [minX, minZ, maxX, maxZ],
  buildings: packed,
};
const target = fileURLToPath(new URL('../src/vegas/data/citymodel.json', import.meta.url));
writeFileSync(target, JSON.stringify(out));
console.log(`wrote ${target} (${(JSON.stringify(out).length / 1024).toFixed(0)} KB)`);
