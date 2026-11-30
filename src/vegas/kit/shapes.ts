// Small shape helpers shared by the models. The blob and the bead are littlecity.io's
// (scenarios/look/fixtures/shapes.ts, MIT, Derek Yao and contributors); the rest are new.
// docs/ART.md has the idioms.

import { compose, rotationX, rotationY, rotationZ, scaling, translation, type Vec3 } from '@/engine/mat4';
import type { MeshBuilder } from '@/engine/mesh';

/** A ball of radius 1 about the origin as a lathe profile: `rings` steps from the bottom pole to the top. */
function ballProfile(rings: number): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i <= rings; i++) {
    const a = (i / rings) * Math.PI;
    out.push([i === 0 || i === rings ? 0 : Math.sin(a), -Math.cos(a)]);
  }
  return out;
}
const BALL = ballProfile(8);
const SMALL_BALL = ballProfile(4);
const FINE_BALL = ballProfile(16);

/** A blob: a ball squashed to (rx, ry, rz), centred on (x, y, z). Smooth, so it shades in soft bands. */
export function blob(b: MeshBuilder, x: number, y: number, z: number, rx: number, ry = rx, rz = rx, segments = 14): void {
  b.at(compose(translation(x, y, z), scaling(rx, ry, rz)), () => b.lathe(segments <= 6 ? SMALL_BALL : segments >= 28 ? FINE_BALL : BALL, { segments }));
}

/** A bulb or a knob: a tiny low-poly ball. */
export function bead(b: MeshBuilder, x: number, y: number, z: number, r: number): void {
  blob(b, x, y, z, r, r, r, 6);
}

/** The upper part of a ball: a dome of radius r sitting on y, from its rim up (`from` 0 is a full half, toward 1 a shallow cap). */
export function dome(b: MeshBuilder, x: number, y: number, z: number, r: number, opts: { height?: number; segments?: number; rings?: number; from?: number } = {}): void {
  const rings = opts.rings ?? 6, h = opts.height ?? r, from = opts.from ?? 0;
  const profile: [number, number][] = [];
  for (let i = 0; i <= rings; i++) {
    const a = (from + (1 - from) * (i / rings)) * (Math.PI / 2);
    profile.push([i === rings ? 0 : r * Math.cos(a), h * (Math.sin(a) - Math.sin(from * Math.PI / 2)) / (1 - Math.sin(from * Math.PI / 2))]);
  }
  b.at(translation(x, y, z), () => b.lathe(profile, { segments: opts.segments ?? 16 }));
}

/** An upright cylinder (or, with two radii, a tapered one) from y0 to y1 about (x, z). */
export function cylinder(b: MeshBuilder, x: number, z: number, y0: number, y1: number, r0: number, r1 = r0, opts: { segments?: number; smooth?: boolean; capTop?: boolean; capBottom?: boolean } = {}): void {
  b.at(translation(x, 0, z), () => b.lathe([[r0, y0], [r1, y1]], { segments: opts.segments ?? 12, smooth: opts.smooth ?? true, capTop: opts.capTop ?? true, capBottom: opts.capBottom ?? false }));
}

/** A cone from a base of radius r at y0 to a point at y1. `segments` 4 with `smooth` false is a pyramid roof. */
export function cone(b: MeshBuilder, x: number, z: number, y0: number, y1: number, r: number, opts: { segments?: number; smooth?: boolean; turn?: number } = {}): void {
  b.at(compose(translation(x, 0, z), rotationY(opts.turn ?? 0)), () => b.lathe([[r, y0], [0, y1]], { segments: opts.segments ?? 12, smooth: opts.smooth ?? true }));
}

/** A ring (a torus) of radius R and thickness r, lying flat about the Y axis at the builder's origin. */
export function torus(b: MeshBuilder, R: number, r: number, opts: { segments?: number; sides?: number } = {}): void {
  const sides = opts.sides ?? 8;
  const profile: [number, number][] = [];
  for (let i = 0; i <= sides; i++) {
    const a = (i / sides) * Math.PI * 2;
    profile.push([R - r * Math.cos(a), -r * Math.sin(a)]);
  }
  b.lathe(profile, { segments: opts.segments ?? 32 });
}

/**
 * A round bar from a to b of radius r: a pipe, a mast, a spoke, a tube of neon. `sides` 4 is a square
 * bar, cheap and crisp for thin things.
 */
export function bar(b: MeshBuilder, from: Vec3, to: Vec3, r: number, opts: { sides?: number; r1?: number; caps?: boolean } = {}): void {
  const dx = to[0] - from[0], dy = to[1] - from[1], dz = to[2] - from[2];
  const len = Math.hypot(dx, dy, dz);
  if (len < 1e-6) return;
  // Turn the Y axis onto the bar: first about Z by the angle from vertical, then about Y to its bearing.
  const tilt = Math.acos(Math.max(-1, Math.min(1, dy / len)));
  const bearing = Math.atan2(dz, dx);
  const sides = opts.sides ?? 6;
  b.at(compose(translation(from[0], from[1], from[2]), rotationY(-bearing), rotationZ(-tilt)), () =>
    b.lathe([[r, 0], [opts.r1 ?? r, len]], { segments: sides, smooth: sides > 4, capTop: opts.caps ?? true, capBottom: opts.caps ?? true }),
  );
}

/** A run of bars through points: a pipe that bends, a coaster's rail. */
export function pipe(b: MeshBuilder, points: readonly Vec3[], r: number, opts: { sides?: number; closed?: boolean } = {}): void {
  const n = points.length;
  for (let i = 0; i + 1 < n; i++) bar(b, points[i]!, points[i + 1]!, r, { sides: opts.sides ?? 5, caps: false });
  if (opts.closed && n > 2) bar(b, points[n - 1]!, points[0]!, r, { sides: opts.sides ?? 5, caps: false });
}

/** Points round a circle in the XZ plane: for outlines to extrude. `start` in radians; angle 0 is +X, a quarter turn is +Z. */
export function circle(r: number, segments = 16, cx = 0, cz = 0, start = 0, sweep = Math.PI * 2): [number, number][] {
  const out: [number, number][] = [];
  const full = Math.abs(sweep - Math.PI * 2) < 1e-6;
  const steps = full ? segments : segments + 1;
  for (let i = 0; i < steps; i++) {
    const a = start + (sweep * i) / segments;
    out.push([cx + r * Math.cos(a), cz + r * Math.sin(a)]);
  }
  return out;
}

/** A rectangle's outline about a centre, w wide in x and d deep in z, turned by `turn` radians. */
export function rect(cx: number, cz: number, w: number, d: number, turn = 0): [number, number][] {
  const c = Math.cos(turn), s = Math.sin(turn);
  return ([[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]] as const).map(([x, z]) => [cx + x * c + z * s, cz - x * s + z * c]);
}

/** A rectangle's outline with rounded corners. */
export function roundRect(cx: number, cz: number, w: number, d: number, r: number, perCorner = 4): [number, number][] {
  const out: [number, number][] = [];
  const rr = Math.min(r, w / 2, d / 2);
  const corners: [number, number, number][] = [[cx + w / 2 - rr, cz + d / 2 - rr, 0], [cx - w / 2 + rr, cz + d / 2 - rr, Math.PI / 2], [cx - w / 2 + rr, cz - d / 2 + rr, Math.PI], [cx + w / 2 - rr, cz - d / 2 + rr, Math.PI * 1.5]];
  for (const [x, z, a0] of corners) for (let i = 0; i <= perCorner; i++) out.push([x + rr * Math.cos(a0 + (i / perCorner) * (Math.PI / 2)), z + rr * Math.sin(a0 + (i / perCorner) * (Math.PI / 2))]);
  return out;
}

/** An arc of wall: the outline of a curved slab of the given thickness, for extruding a curved tower. */
export function arcBand(cx: number, cz: number, radius: number, thickness: number, start: number, sweep: number, segments = 12): [number, number][] {
  const outer: [number, number][] = [], inner: [number, number][] = [];
  for (let i = 0; i <= segments; i++) {
    const a = start + (sweep * i) / segments;
    outer.push([cx + (radius + thickness / 2) * Math.cos(a), cz + (radius + thickness / 2) * Math.sin(a)]);
    inner.push([cx + (radius - thickness / 2) * Math.cos(a), cz + (radius - thickness / 2) * Math.sin(a)]);
  }
  return [...outer, ...inner.reverse()];
}

/**
 * A plate standing upright: an outline drawn in the plane that faces +Z ([x, y] points, y up), given a
 * thickness from z0 to z1. A sign's board, a star, a gable, the side of anything cut from a sheet.
 */
export function plate(b: MeshBuilder, outline: readonly (readonly [number, number])[], z0: number, z1: number): void {
  // Extruding works on the ground plane and upward; turned a quarter about X, "up" becomes "toward +z"
  // and the outline's second coordinate becomes height (negated: the turn carries +z to −y).
  b.at(rotationX(Math.PI / 2), () => b.extrude(outline.map(([x, y]) => [x, -y] as [number, number]), z0, z1));
}

/** A flat panel standing upright, facing +Z, its foot's middle at the origin: a sign's face. Front only unless `back`. */
export function panel(b: MeshBuilder, w: number, h: number, opts: { y?: number; z?: number; back?: boolean } = {}): void {
  const y = opts.y ?? 0, z = opts.z ?? 0;
  b.quad([-w / 2, y, z], [w / 2, y, z], [w / 2, y + h, z], [-w / 2, y + h, z]);
  if (opts.back) b.quad([w / 2, y, z], [-w / 2, y, z], [-w / 2, y + h, z], [w / 2, y + h, z]);
}

export { compose, rotationX, rotationY, rotationZ, scaling, translation };
