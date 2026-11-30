// A site plan for modelling a landmark: what the map has round a spot, drawn in the landmark's OWN
// coordinates (the ones its model is built in), with a grid, so a model can be laid out against the
// real footprints.
//
//   node tools/site.mjs <lat> <lon> <bearing> [radius=5] [out.svg] [--outline <name>]
//
// `bearing` is the compass bearing the landmark's front faces (the model's +z). The plan is seen from
// above with the front toward the BOTTOM of the page: +x runs right, +z runs down. One grid square is
// one world unit (100 m). It prints every building in range with its height and its box in those
// coordinates, and writes an SVG beside the name given (open it in a browser, or pass it to a
// screenshot tool).
//
// It reads src/vegas/data/map.json (© OpenStreetMap contributors, ODbL).

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const [lat, lon, bearing, radiusArg, outArg] = process.argv.slice(2).filter((a, i, all) => !a.startsWith('--') && !(all[i - 1] ?? '').startsWith('--'));
if (lon === undefined || bearing === undefined) {
  console.error('usage: node tools/site.mjs <lat> <lon> <bearing> [radius=5] [out.svg]');
  process.exit(2);
}
const R = Number(radiusArg ?? 5);
const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const geo = readFileSync(here('../src/vegas/geo.ts'), 'utf8');
const [LAT0, LON0] = geo.match(/ORIGIN = \{ lat: ([-\d.]+), lon: ([-\d.]+) \}/).slice(1).map(Number);
const HEIGHT_SCALE = Number(geo.match(/HEIGHT_SCALE = ([\d.]+)/)[1]);
const KX = (111_320 * Math.cos((LAT0 * Math.PI) / 180)) / 100, KZ = 1109.5;
const ox = (Number(lon) - LON0) * KX, oz = -(Number(lat) - LAT0) * KZ;
// The model is turned by θ = 180° − bearing about the vertical; undo it to get its own coordinates.
const th = ((180 - Number(bearing)) * Math.PI) / 180, c = Math.cos(th), s = Math.sin(th);
const local = (wx, wz) => { const dx = wx - ox, dz = wz - oz; return [dx * c - dz * s, dx * s + dz * c]; };
const map = JSON.parse(readFileSync(here('../src/vegas/data/map.json'), 'utf8'));
const ring = (p) => { const o = []; for (let i = 0; i < p.length; i += 2) o.push(local(p[i] / 100, p[i + 1] / 100)); return o; };
const near = (pts) => pts.some(([x, z]) => Math.abs(x) <= R && Math.abs(z) <= R);
const box = (pts) => pts.reduce((b, [x, z]) => [Math.min(b[0], x), Math.min(b[1], z), Math.max(b[2], x), Math.max(b[3], z)], [Infinity, Infinity, -Infinity, -Infinity]);
const f = (v) => v.toFixed(2);

const S = 90; // pixels to a unit
const X = (x) => ((x + R) * S).toFixed(1), Z = (z) => ((z + R) * S).toFixed(1);
const path = (pts, close) => pts.map(([x, z], i) => `${i ? 'L' : 'M'}${X(x)} ${Z(z)}`).join('') + (close ? 'Z' : '');
let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${2 * R * S}" height="${2 * R * S}" style="background:#f2ede3" font-family="sans-serif">`;
for (const a of [...map.golf, ...map.parks]) { const p = ring(a.p); if (near(p)) svg += `<path d="${path(p, true)}" fill="#cfe6b0"/>`; }
for (const a of map.water) { const p = ring(a.p); if (near(p)) svg += `<path d="${path(p, true)}" fill="#8ed2e8" stroke="#3a8fb0" stroke-width="1"/>`; }
for (const r of map.roads) { const p = ring(r.p); if (near(p)) svg += `<path d="${path(p)}" fill="none" stroke="${r.c === 'freeway' ? '#9a958f' : '#c9c2b8'}" stroke-width="${(r.c === 'freeway' ? 0.5 : r.c === 'primary' ? 0.3 : 0.2) * S}" stroke-linecap="round" opacity="0.8"/>`; }
for (const l of map.monorail) { const p = ring(l); if (near(p)) svg += `<path d="${path(p)}" fill="none" stroke="#2a6ebb" stroke-width="2" stroke-dasharray="6 4"/>`; }
console.log(`site at ${lat}, ${lon} facing ${bearing}°: world (${f(ox)}, ${f(oz)}); heights are metres × ${HEIGHT_SCALE} / 100 on the table\n`);
console.log('  x0     z0     x1     z1    metres  table-h  name');
const found = [];
map.buildings.forEach((b) => {
  const p = ring(b.p);
  if (!near(p)) return;
  const bb = box(p), metres = b.h ?? (b.l ? b.l * 3.4 + 1 : 0);
  found.push({ b, p, bb, metres });
});
// Listed tallest first; drawn lowest first, so a tower shows on top of the hall it stands on.
found.sort((a, z) => z.metres - a.metres);
for (const { b, bb, metres } of found) {
  if (b.n || metres >= 30) console.log(`${f(bb[0]).padStart(6)} ${f(bb[1]).padStart(6)} ${f(bb[2]).padStart(6)} ${f(bb[3]).padStart(6)}  ${String(metres ? metres.toFixed(0) : '?').padStart(5)}  ${(metres ? f((metres / 100) * HEIGHT_SCALE) : '?').padStart(6)}   ${b.n ?? `(${b.k || 'building'})`}`);
}
for (const { b, p, bb, metres } of [...found].reverse()) {
  const shade = metres >= 40 ? '#e8b7a8' : metres >= 13 ? '#eed6c4' : '#e6dfd2';
  svg += `<path d="${path(p, true)}" fill="${shade}" stroke="#3a2f2a" stroke-width="1"/>`;
  if (b.n || metres >= 30) {
    svg += `<text x="${X((bb[0] + bb[2]) / 2)}" y="${Z((bb[1] + bb[3]) / 2)}" font-size="11" text-anchor="middle" fill="#3a2f2a">${(b.n ?? '').replace(/&/g, '+').slice(0, 30)}${metres ? ` ${metres.toFixed(0)}m` : ''}</text>`;
  }
}
// With --outline "<name>": that building's outline, point by point, to copy into a model.
const want = process.argv.indexOf('--outline');
if (want > 0) {
  const re = new RegExp(process.argv[want + 1], 'i');
  for (const { b, p } of found) if (re.test(b.n ?? '')) console.log(`\n${b.n}: [${p.map(([x, z]) => `[${f(x)}, ${f(z)}]`).join(', ')}]`);
  for (const a of map.water) if (re.test(a.n ?? '')) console.log(`\n${a.n}: [${ring(a.p).map(([x, z]) => `[${f(x)}, ${f(z)}]`).join(', ')}]`);
}
// The grid, the axes and the origin, over everything.
for (let g = -R; g <= R; g++) {
  svg += `<line x1="${X(g)}" y1="0" x2="${X(g)}" y2="${2 * R * S}" stroke="#3a2f2a" stroke-width="${g === 0 ? 1.4 : 0.4}" opacity="${g === 0 ? 0.7 : 0.35}"/>`;
  svg += `<line x1="0" y1="${Z(g)}" x2="${2 * R * S}" y2="${Z(g)}" stroke="#3a2f2a" stroke-width="${g === 0 ? 1.4 : 0.4}" opacity="${g === 0 ? 0.7 : 0.35}"/>`;
  svg += `<text x="${X(g) - -3}" y="12" font-size="10" fill="#7a6a60">x ${g}</text><text x="3" y="${Z(g) - 3}" font-size="10" fill="#7a6a60">z ${g}</text>`;
}
svg += `<circle cx="${X(0)}" cy="${Z(0)}" r="5" fill="#e56b58"/><text x="${X(0) - -8}" y="${Z(0) - -18}" font-size="12" fill="#bb5a4d">origin · front is down (+z)</text>`;
// North, for bearings.
const nx = s, nz = -c;
svg += `<line x1="${X(R - 0.8)}" y1="${Z(-R + 0.8)}" x2="${X(R - 0.8 + nx * 0.5)}" y2="${Z(-R + 0.8 + nz * 0.5)}" stroke="#bb5a4d" stroke-width="2.5"/><text x="${X(R - 0.8 + nx * 0.68) - 4}" y="${Z(-R + 0.8 + nz * 0.68) - -4}" font-size="12" fill="#bb5a4d">N</text>`;
svg += '</svg>';
const out = outArg ?? 'site.svg';
writeFileSync(out, svg);
console.log(`\n${out}`);
