// The city's own light, baked once: a map, seen from straight above, of how much light of what
// colour falls on the ground at each point of the diorama from everything in it that shines. The
// surface shader reads it at night, so a sign lights the pavement under it and the wall beside it in
// its own colour, the Strip lies in a river of light, and a dark lot stays dark.
//
// It is worked out from the geometry itself. Every triangle whose pattern shines (neon, a screen, a
// lamp, a wall of windows) gives light in proportion to its area, in its own colour, at the spot on
// the ground in front of it; the whole map is then blurred twice, tightly and widely, so each light
// has a bright pool and a long soft reach. Nothing here needs a GPU: it is a few hundred thousand
// additions, done once when the diorama is built.
//
// Pure: plain arrays in, plain bytes out.

import type { Mat4Like } from './mat4';
import { parseColor, PATTERN, type ColorInput, type MeshData } from './mesh';
import type { GroundMap } from './shaders/ground';

/** How much light a square unit of each shining pattern gives. */
const POWER: Partial<Record<number, number>> = {
  [PATTERN.neon]: 1,
  [PATTERN.screen]: 0.8,
  [PATTERN.glow]: 1.1,
  [PATTERN.windows]: 0.16,
  [PATTERN.curtain]: 0.08,
  [PATTERN.glass]: 0.3,
  [PATTERN.foam]: 0.35,
  [PATTERN.facade]: 0.07,
};

const toLinear = (c: number): number => {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};

export interface LightBake {
  /** Adds the light of everything that shines in a mesh (placed by `matrix`, if it has a slot of its own). */
  addMesh(mesh: MeshData, matrix?: Mat4Like): void;
  /** Adds a light by hand: `power` is roughly "square units of neon" in that colour, at a point on the ground. */
  addLight(x: number, z: number, color: ColorInput, power: number): void;
  /** The finished map: RGBA bytes (the colour's square root, so that dim light keeps its steps), row 0 at the map's low-z edge. */
  finish(): { data: Uint8Array; width: number; height: number };
}

export function createLightBake(ground: GroundMap, size = 512): LightBake {
  const acc = new Float32Array(size * size * 3);
  const cell = ground.size / size;
  const add = (x: number, z: number, r: number, g: number, b: number): void => {
    const i = Math.floor((x - ground.x0) / cell), j = Math.floor((z - ground.z0) / cell);
    if (i < 0 || j < 0 || i >= size || j >= size) return;
    const k = (j * size + i) * 3;
    acc[k] = acc[k]! + r;
    acc[k + 1] = acc[k + 1]! + g;
    acc[k + 2] = acc[k + 2]! + b;
  };

  return {
    addMesh(mesh, m) {
      const p = mesh.position, nrm = mesh.normal, col = mesh.color, pat = mesh.pattern;
      const tris = p.length / 9;
      const at = (v: number): [number, number, number] => {
        const x = p[v * 3]!, y = p[v * 3 + 1]!, z = p[v * 3 + 2]!;
        if (!m) return [x, y, z];
        return [m[0]! * x + m[4]! * y + m[8]! * z + m[12]!, m[1]! * x + m[5]! * y + m[9]! * z + m[13]!, m[2]! * x + m[6]! * y + m[10]! * z + m[14]!];
      };
      for (let t = 0; t < tris; t++) {
        const v0 = t * 3;
        const power = POWER[pat[v0]! & 127];
        if (!power) continue;
        const a = at(v0), b = at(v0 + 1), c = at(v0 + 2);
        const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
        const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
        const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
        const area = Math.hypot(cx, cy, cz) / 2;
        if (area < 1e-7) continue;
        // The way the face looks (from the stored normal, which a slot's matrix may have turned).
        let nx = nrm[v0 * 3]!, ny = nrm[v0 * 3 + 1]!, nz = nrm[v0 * 3 + 2]!;
        if (m) [nx, ny, nz] = [m[0]! * nx + m[4]! * ny + m[8]! * nz, m[1]! * nx + m[5]! * ny + m[9]! * nz, m[2]! * nx + m[6]! * ny + m[10]! * nz];
        // A face that looks up lights the sky, not the street; one that looks down, the street under it.
        const facing = ny > 0.7 ? 0.3 : 1;
        const r = toLinear(col[v0 * 3]!), g = toLinear(col[v0 * 3 + 1]!), bl = toLinear(col[v0 * 3 + 2]!);
        // Big faces are spread over several points of the map; small ones go in at their middle.
        const n = Math.max(1, Math.min(64, Math.ceil(area / (cell * cell * 2))));
        const each = (area * power * facing) / n / (cell * cell);
        for (let s = 0; s < n; s++) {
          // A fixed scatter over the triangle (the same every time: no random numbers in a build).
          let w0 = ((s * 0.61803398875 + 0.31) % 1), w1 = ((s * 0.7548776662 + 0.17) % 1);
          if (w0 + w1 > 1) { w0 = 1 - w0; w1 = 1 - w1; }
          const w2 = 1 - w0 - w1;
          const x = a[0] * w2 + b[0] * w0 + c[0] * w1, y = a[1] * w2 + b[1] * w0 + c[1] * w1, z = a[2] * w2 + b[2] * w0 + c[2] * w1;
          // Light from high up arrives weaker, and lands in front of the wall it comes from.
          const fall = 1 / (1 + 0.16 * Math.max(0, y));
          const reach = 0.25 + 0.12 * Math.min(6, Math.max(0, y));
          add(x + nx * reach, z + nz * reach, r * each * fall, g * each * fall, bl * each * fall);
        }
      }
    },
    addLight(x, z, color, power) {
      const [r, g, b] = parseColor(color);
      const k = power / (cell * cell);
      add(x, z, toLinear(r) * k, toLinear(g) * k, toLinear(b) * k);
    },
    finish() {
      const tight = blur(acc, size, 0.55 / cell);
      const wide = blur(acc, size, 2.4 / cell);
      const data = new Uint8Array(size * size * 4);
      // One unit of neon a little way off should come out about half-way up the scale.
      const gain = 0.5;
      for (let i = 0; i < size * size; i++) {
        let peak = 0;
        for (let k = 0; k < 3; k++) {
          const v = (tight[i * 3 + k]! * 0.6 + wide[i * 3 + k]! * 2.2) * gain;
          // Stored as a square root: dim light, which is most of the map, keeps its steps in eight bits.
          const byte = Math.min(255, Math.round(Math.sqrt(Math.min(1, v / 4)) * 255));
          data[i * 4 + k] = byte;
          if (byte > peak) peak = byte;
        }
        data[i * 4 + 3] = peak;
      }
      return { data, width: size, height: size };
    },
  };
}

/** A soft blur of radius about `sigma` cells: three passes of a moving average each way, which is as good as a bell. */
function blur(src: Float32Array, size: number, sigma: number): Float32Array {
  // The widths of three box filters that together match a Gaussian of this sigma.
  const ideal = Math.sqrt((12 * sigma * sigma) / 3 + 1);
  let lower = Math.floor(ideal);
  if (lower % 2 === 0) lower--;
  const upper = lower + 2;
  const m = Math.round((12 * sigma * sigma - 3 * lower * lower - 12 * lower - 9) / (-4 * lower - 4));
  let a: Float32Array<ArrayBufferLike> = new Float32Array(src);
  let b: Float32Array<ArrayBufferLike> = new Float32Array(src.length);
  for (let pass = 0; pass < 3; pass++) {
    const r = ((pass < m ? lower : upper) - 1) / 2;
    box(a, b, size, Math.max(0, r), true);
    box(b, a, size, Math.max(0, r), false);
  }
  void b;
  return a;
}

function box(src: Float32Array, dst: Float32Array, size: number, r: number, horizontal: boolean): void {
  const w = 2 * r + 1;
  const step = horizontal ? 3 : size * 3;
  const line = horizontal ? size * 3 : 3;
  for (let l = 0; l < size; l++) {
    for (let k = 0; k < 3; k++) {
      const base = l * line + k;
      let sum = 0;
      for (let i = -r; i <= r; i++) sum += src[base + Math.min(size - 1, Math.max(0, i)) * step]!;
      for (let i = 0; i < size; i++) {
        dst[base + i * step] = sum / w;
        sum += src[base + Math.min(size - 1, i + r + 1) * step]! - src[base + Math.max(0, i - r) * step]!;
      }
    }
  }
}
