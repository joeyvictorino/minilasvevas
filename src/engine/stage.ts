// The stage: how the diorama's builders hand geometry to the view. One call puts a mesh on the
// page, adds whatever in it shines to the city's light (./lightbake.ts), and remembers it for the
// pointer to find (./pick.ts). The builders never touch the view's groups or the bake themselves.

import type { DioramaView, SlotHandle } from './api';
import { createLightBake, type LightBake } from './lightbake';
import { identity, type Mat4Like } from './mat4';
import { meshBounds, type ColorInput, type MeshData } from './mesh';
import type { GroundMap } from './shaders/ground';

export interface PutOptions {
  /** Left out when off screen. Default true; false for things spread over the whole map. */
  cull?: boolean;
  /** It stands in the grounding picture (throws and takes shade). Default true; false for what flies. */
  ground?: boolean;
  /** Its light is added to the city's. Default true. */
  shines?: boolean;
}

export interface Placed {
  key: string;
  group: string;
  mesh: MeshData;
  /** Where it stands (the identity for a mesh fixed in the world). */
  matrix: Mat4Like;
  /** Its slot, if it has one. */
  slot: SlotHandle | null;
}

export interface Stage {
  readonly view: DioramaView;
  /** Everything put so far, by key. */
  readonly placed: ReadonlyMap<string, Placed>;
  /** A mesh fixed in the world. */
  put(group: string, key: string, mesh: MeshData, opts?: PutOptions): void;
  /**
   * A mesh with a place of its own: it gets a slot, so it can be moved, lit, dimmed or lifted under the
   * pointer by itself, and its vertices are in its own space about `matrix`'s origin.
   */
  place(group: string, key: string, mesh: MeshData, matrix: Mat4Like, opts?: PutOptions): SlotHandle;
  /** A light by hand: `power` is roughly "square units of neon" of that colour at that point of the ground. */
  light(x: number, z: number, color: ColorInput, power: number): void;
  /** Call when everything is in: bakes the city's light and has the grounding picture drawn. */
  finish(): void;
}

export function createStage(view: DioramaView, ground: GroundMap, lightMapSize = 512): Stage {
  const bake: LightBake = createLightBake(ground, lightMapSize);
  const placed = new Map<string, Placed>();
  const groupFor = (name: string, o: PutOptions | undefined) => view.group(name, { cull: o?.cull ?? true, ground: o?.ground ?? true });
  return {
    view,
    placed,
    put(group, key, mesh, o) {
      groupFor(group, o).put(key, mesh);
      if (o?.shines ?? true) bake.addMesh(mesh);
      placed.set(key, { key, group, mesh, matrix: identity(), slot: null });
    },
    place(group, key, mesh, matrix, o) {
      const slot = view.slot({ air: o?.ground === false });
      slot.setMatrix(matrix);
      const g = groupFor(group, o);
      g.put(key, mesh, slot.slot);
      if (mesh.position.length) {
        // Where it stands on the table, for culling: its own box carried there, and a margin for
        // a part that turns or rises about its place.
        const box = meshBounds(mesh), m = matrix;
        const c = [(box.min[0] + box.max[0]) / 2, (box.min[1] + box.max[1]) / 2, (box.min[2] + box.max[2]) / 2];
        const r = Math.hypot(box.max[0] - box.min[0], box.max[1] - box.min[1], box.max[2] - box.min[2]) / 2;
        const scale = Math.max(Math.hypot(m[0]!, m[1]!, m[2]!), Math.hypot(m[4]!, m[5]!, m[6]!), Math.hypot(m[8]!, m[9]!, m[10]!));
        g.bound(m[0]! * c[0]! + m[4]! * c[1]! + m[8]! * c[2]! + m[12]!, m[1]! * c[0]! + m[5]! * c[1]! + m[9]! * c[2]! + m[13]!, m[2]! * c[0]! + m[6]! * c[1]! + m[10]! * c[2]! + m[14]!, r * scale * 1.5 + 1);
      }
      if (o?.shines ?? true) bake.addMesh(mesh, matrix);
      placed.set(key, { key, group, mesh, matrix, slot });
      return slot;
    },
    light(x, z, color, power) {
      bake.addLight(x, z, color, power);
    },
    finish() {
      const map = bake.finish();
      view.setLightMap(map.data, map.width, map.height);
      view.groundChanged();
    },
  };
}
