// Finding what is under the pointer. The view gives the ray under a pixel (it is an orthographic
// camera: every ray has the same direction); this file tests it against the triangles of the things
// that can be chosen. Pure: no Three.js, no DOM, so it is unit-tested in Node.
//
// A target is a handful of meshes, each standing at a matrix (a landmark's fixed geometry and its
// moving parts). The ray is carried into each mesh's own space once, tested against the mesh's box,
// and only then against its triangles, so a pointer moving over open desert costs almost nothing.

import { invertAffine, type Mat4Like, type Vec3 } from './mat4';
import { meshBounds, type MeshData } from './mesh';

export interface PickPiece {
  mesh: MeshData;
  matrix: Mat4Like;
}

export interface PickTarget<T> {
  what: T;
  pieces: readonly PickPiece[];
}

export interface PickHit<T> {
  what: T;
  /** How far along the ray, in world units. */
  distance: number;
  point: [number, number, number];
}

export interface Picker<T> {
  /** The nearest target the ray meets, or null. `dir` need not be unit length. */
  pick(origin: Vec3, dir: Vec3): PickHit<T> | null;
}

interface Prepared<T> {
  what: T;
  position: Float32Array;
  inverse: number[];
  min: [number, number, number];
  max: [number, number, number];
}

/** Where a ray enters a box (the parameter along it), or Infinity if it misses. Slab method. */
export function rayBox(o: Vec3, d: Vec3, min: Vec3, max: Vec3): number {
  let t0 = -Infinity, t1 = Infinity;
  for (let k = 0; k < 3; k++) {
    const ok = o[k]!, dk = d[k]!;
    if (Math.abs(dk) < 1e-12) {
      if (ok < min[k]! || ok > max[k]!) return Infinity;
      continue;
    }
    let a = (min[k]! - ok) / dk, b = (max[k]! - ok) / dk;
    if (a > b) [a, b] = [b, a];
    if (a > t0) t0 = a;
    if (b < t1) t1 = b;
    if (t0 > t1) return Infinity;
  }
  return t1 < 0 ? Infinity : Math.max(t0, 0);
}

/**
 * The nearest triangle of a mesh a ray meets, as the parameter along the ray, or Infinity. Both
 * faces of a triangle count (Möller–Trumbore, no culling): a sign is often one sheet seen from behind.
 */
export function rayMesh(position: Float32Array, o: Vec3, d: Vec3, nearest = Infinity): number {
  const ox = o[0], oy = o[1], oz = o[2], dx = d[0], dy = d[1], dz = d[2];
  let best = nearest;
  for (let i = 0; i + 8 < position.length; i += 9) {
    const ax = position[i]!, ay = position[i + 1]!, az = position[i + 2]!;
    const e1x = position[i + 3]! - ax, e1y = position[i + 4]! - ay, e1z = position[i + 5]! - az;
    const e2x = position[i + 6]! - ax, e2y = position[i + 7]! - ay, e2z = position[i + 8]! - az;
    const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x;
    const det = e1x * px + e1y * py + e1z * pz;
    if (det > -1e-12 && det < 1e-12) continue;
    const inv = 1 / det;
    const tx = ox - ax, ty = oy - ay, tz = oz - az;
    const u = (tx * px + ty * py + tz * pz) * inv;
    if (u < 0 || u > 1) continue;
    const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x;
    const v = (dx * qx + dy * qy + dz * qz) * inv;
    if (v < 0 || u + v > 1) continue;
    const t = (e2x * qx + e2y * qy + e2z * qz) * inv;
    if (t >= 0 && t < best) best = t;
  }
  return best;
}

export function createPicker<T>(targets: readonly PickTarget<T>[]): Picker<T> {
  const prepared: Prepared<T>[] = [];
  for (const target of targets) {
    for (const piece of target.pieces) {
      if (piece.mesh.position.length < 9) continue;
      const box = meshBounds(piece.mesh);
      // A little room round it: a flat sign has a box with no thickness.
      const pad = 0.01;
      prepared.push({
        what: target.what,
        position: piece.mesh.position,
        inverse: invertAffine(piece.matrix),
        min: [box.min[0] - pad, box.min[1] - pad, box.min[2] - pad],
        max: [box.max[0] + pad, box.max[1] + pad, box.max[2] + pad],
      });
    }
  }
  return {
    pick(origin, dir) {
      let best = Infinity;
      let hit: T | null = null;
      for (const p of prepared) {
        const m = p.inverse;
        // The ray in the mesh's own space. The direction is carried as it is (not made unit length
        // again), so the parameter along it means the same distance in the world for every mesh.
        const o: Vec3 = [m[0]! * origin[0] + m[4]! * origin[1] + m[8]! * origin[2] + m[12]!, m[1]! * origin[0] + m[5]! * origin[1] + m[9]! * origin[2] + m[13]!, m[2]! * origin[0] + m[6]! * origin[1] + m[10]! * origin[2] + m[14]!];
        const d: Vec3 = [m[0]! * dir[0] + m[4]! * dir[1] + m[8]! * dir[2], m[1]! * dir[0] + m[5]! * dir[1] + m[9]! * dir[2], m[2]! * dir[0] + m[6]! * dir[1] + m[10]! * dir[2]];
        if (rayBox(o, d, p.min, p.max) >= best) continue;
        const t = rayMesh(p.position, o, d, best);
        if (t < best) {
          best = t;
          hit = p.what;
        }
      }
      if (hit === null) return null;
      const len = Math.hypot(dir[0], dir[1], dir[2]) || 1;
      return { what: hit, distance: best * len, point: [origin[0] + dir[0] * best, origin[1] + dir[1] * best, origin[2] + dir[2] * best] };
    },
  };
}
