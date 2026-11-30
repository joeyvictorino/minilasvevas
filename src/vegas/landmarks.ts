// Landmarks: the buildings and places that are modelled by hand, one file each in ./models, found
// here by file name. A model says where it stands (a latitude and longitude), which way it faces,
// what ground it claims, and how to build itself; this file puts it on the table, gives it a slot
// of its own (so the pointer can light it up and its parts can move), and keeps the list the rest of
// the page works from.
//
// Adding a landmark is adding a file: src/vegas/models/<id>.ts exporting `defineLandmark({...})`
// (from ./landmark.ts),
// and an entry of the same id in src/content/landmarks.ts for what the panel says about it.

import type { Sky, SlotHandle } from '@/engine/api';
import type { LandmarkModel, ModelContext, Part } from './landmark';
import { compose, multiply, rotationY, translation, type Mat4, type Mat4Like } from '@/engine/mat4';
import { MeshBuilder, meshBounds, type MeshData } from '@/engine/mesh';
import { hash, rand } from '@/engine/rand';
import type { Stage } from '@/engine/stage';
import { MAP, ringArea, ringCentre } from './data/map';
import { facing, toWorld } from './geo';
import type { Occupancy } from './kit/occupancy';

export { defineLandmark, type LandmarkModel, type ModelContext, type Part } from './landmark';

/** A landmark on the table. */
export interface Landmark {
  id: string;
  model: LandmarkModel;
  /** Where its origin is on the table, and the matrix that carries its own space to the table's. */
  x: number;
  z: number;
  matrix: Mat4;
  /** Its extent on the table (from its fixed geometry): for framing it and for the pointer. */
  bounds: { min: [number, number, number]; max: [number, number, number] };
  /** Its meshes with the matrix each stands at: what the pointer tests. */
  pick: { mesh: MeshData; matrix: Mat4Like }[];
  /** 0 to 1: lifted as under the pointer. */
  highlight(amount: number): void;
}

/** Every model in ./models, by file. */
const FILES = import.meta.glob<{ default: LandmarkModel }>('./models/*.ts', { eager: true });
export const MODELS: LandmarkModel[] = Object.values(FILES)
  .map((f) => f.default)
  .filter((m): m is LandmarkModel => !!m && typeof m.build === 'function')
  .sort((a, b) => (a.id < b.id ? -1 : 1));

export interface Landmarks {
  list: Landmark[];
  byId: Map<string, Landmark>;
  /** Moves everything that moves. Call once a frame. */
  animate(seconds: number, sky: Sky): void;
}

/** Where a model stands on the table. */
export function placeOf(m: LandmarkModel): { x: number; z: number; matrix: Mat4 } {
  const [x, z] = toWorld(m.at.lat, m.at.lon);
  return { x, z, matrix: compose(translation(x, 0, z), rotationY(facing(m.bearing))) };
}

/** The corners of a model's claims on the table. */
export function claimRings(m: LandmarkModel): [number, number][][] {
  const { matrix } = placeOf(m);
  const at = (x: number, z: number): [number, number] => [matrix[0]! * x + matrix[8]! * z + matrix[12]!, matrix[2]! * x + matrix[10]! * z + matrix[14]!];
  return m.claim.map(([x0, z0, x1, z1]) => [at(x0, z0), at(x1, z0), at(x1, z1), at(x0, z1)]);
}

/**
 * Builds the given models onto the stage, marking the ground each claims. `only`: build just these
 * ids (the workbench looks at one at a time).
 */
export function buildLandmarks(stage: Stage, occ: Occupancy | null, claims: Occupancy | null, models: readonly LandmarkModel[] = MODELS): Landmarks {
  const list: Landmark[] = [];
  const animators: ((seconds: number, sky: Sky) => void)[] = [];
  for (const model of models) {
    const { x, z, matrix } = placeOf(model);
    for (const ring of claimRings(model)) {
      occ?.ring(ring, 0.06);
      claims?.ring(ring, 0.02);
    }
    const seed = hash(0x7a5, model.id);
    const group = `lm:${model.id}`;
    const fixed = new MeshBuilder({ ink: model.id });
    const slots: SlotHandle[] = [];
    const lifters: ((a: number) => void)[] = [];
    const pick: Landmark['pick'] = [];
    let count = 0, parts = 0;
    const toData = (m: MeshBuilder | MeshData): MeshData => (m instanceof MeshBuilder ? m.build() : m);
    // The inverse of a turn about the vertical and a slide: turn back by the same angle.
    const toLocal = (wx: number, wz: number): [number, number] => {
      const dx = wx - x, dz = wz - z;
      const c = matrix[0]!, s = matrix[8]!;
      return [dx * c - dz * s, dx * s + dz * c];
    };
    /** The largest named outline of the map within reach of this landmark, in its own space. */
    const nearest = (among: readonly { name: string; ring: readonly (readonly [number, number])[] }[], name: RegExp, within: number): [number, number][] | null => {
      let best: readonly (readonly [number, number])[] | null = null, size = 0;
      for (const a of among) {
        if (!name.test(a.name)) continue;
        const c = ringCentre(a.ring);
        if (Math.hypot(c[0] - x, c[1] - z) > within) continue;
        const s = Math.abs(ringArea(a.ring));
        if (s > size) {
          size = s;
          best = a.ring;
        }
      }
      return best ? best.map((p) => toLocal(p[0], p[1])) : null;
    };
    const ctx: ModelContext = {
      mesh: (name) => new MeshBuilder({ ink: `${model.id}:${name ?? count++}` }),
      add: (m) => void fixed.add(toData(m)),
      part(name, m, local, o) {
        const data = toData(m);
        const key = `${group}:${name}:${parts++}`;
        let at = local ? multiply(matrix, local) : matrix;
        const slot = stage.place(o?.air ? 'air' : group, key, data, at, { cull: !o?.air, ground: !o?.air, shines: o?.shines ?? !o?.air });
        slots.push(slot);
        if (!o?.air) pick.push({ mesh: data, matrix: at });
        let lights = 1, phase = 0, lifted = 0;
        const push = (): void => slot.setParams(lights, phase, lifted, 0);
        const part: Part & { lift(a: number): void } = {
          setMatrix(l) {
            at = multiply(matrix, l);
            slot.setMatrix(at);
          },
          setLights(a, b = phase) {
            lights = a;
            phase = b;
            push();
          },
          setVisible: (v) => slot.setVisible(v),
          lift(a) {
            lifted = a;
            push();
          },
        };
        lifters.push((a) => part.lift(a));
        return part;
      },
      animate: (fn) => void animators.push(fn),
      light(lx, lz, color, power) {
        stage.light(matrix[0]! * lx + matrix[8]! * lz + matrix[12]!, matrix[2]! * lx + matrix[10]! * lz + matrix[14]!, color, power);
      },
      rand: (...p) => rand(seed, ...p),
      seed,
      local(lat, lon) {
        const [wx, wz] = toWorld(lat, lon);
        return toLocal(wx, wz);
      },
      footprint(name, o) {
        const ring = nearest(MAP.buildings, name, o?.within ?? 8);
        if (!ring) return null;
        const grow = o?.grow ?? 1;
        if (grow === 1) return ring;
        const c = ringCentre(ring);
        return ring.map(([px, pz]) => [c[0] + (px - c[0]) * grow, c[1] + (pz - c[1]) * grow] as [number, number]);
      },
      water: (name, o) => nearest(MAP.water, name, o?.within ?? 8),
    };
    model.build(ctx);
    const data = fixed.build();
    const root = stage.place(group, `${group}:fixed`, data, matrix);
    slots.push(root);
    pick.unshift({ mesh: data, matrix });
    lifters.push((a) => root.setParams(1, 0, a, 0));
    // Its extent on the table: the box round everything it is made of, each piece where it stands.
    const min: [number, number, number] = [Infinity, Infinity, Infinity], max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
    for (const piece of pick) {
      if (!piece.mesh.position.length) continue;
      const box = meshBounds(piece.mesh), m = piece.matrix;
      for (const cx of [box.min[0], box.max[0]]) {
        for (const cy of [box.min[1], box.max[1]]) {
          for (const cz of [box.min[2], box.max[2]]) {
            const w = [m[0]! * cx + m[4]! * cy + m[8]! * cz + m[12]!, m[1]! * cx + m[5]! * cy + m[9]! * cz + m[13]!, m[2]! * cx + m[6]! * cy + m[10]! * cz + m[14]!];
            for (let k = 0; k < 3; k++) {
              min[k] = Math.min(min[k]!, w[k]!);
              max[k] = Math.max(max[k]!, w[k]!);
            }
          }
        }
      }
    }
    if (min[0] === Infinity) {
      min.splice(0, 3, x - 1, 0, z - 1);
      max.splice(0, 3, x + 1, 1, z + 1);
    }
    list.push({ id: model.id, model, x, z, matrix, bounds: { min, max }, pick, highlight: (a) => lifters.forEach((f) => f(a)) });
  }
  return {
    list,
    byId: new Map(list.map((l) => [l.id, l])),
    animate(seconds, sky) {
      for (const fn of animators) fn(seconds, sky);
    },
  };
}
