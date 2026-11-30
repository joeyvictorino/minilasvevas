// What a landmark's model is: the shape every file in ./models exports, and what it is handed to build
// itself with. (This is apart from ./landmarks.ts, which gathers the models, so that a model can
// import its own definition without a circle.)

import type { Sky } from '@/engine/api';
import type { Mat4Like } from '@/engine/mat4';
import type { MeshBuilder, MeshData } from '@/engine/mesh';

/** A part of a landmark that moves, or whose lights are its own. */
export interface Part {
  /** Its place in the landmark's own space (the landmark's place on the table is applied for you). */
  setMatrix(local: Mat4Like): void;
  /** a: its lights (1 as the hour says, 0 off; above 1 brighter); b: a phase for whatever it animates. */
  setLights(a: number, b?: number): void;
  setVisible(visible: boolean): void;
}

export interface ModelContext {
  /** A fresh builder whose ink groups belong to this landmark. Build in the landmark's own space: its origin on the ground, +z its front, +x to the right of someone facing it, y up. */
  mesh(name?: string): MeshBuilder;
  /** Puts a finished mesh on the table as part of the landmark (fixed). Call as often as you like. */
  add(mesh: MeshBuilder | MeshData): void;
  /**
   * Puts a mesh on the table as a part of its own: it can be moved (`setMatrix`), and its lights
   * dimmed or flashed, by itself. `local` is where it sits in the landmark's space; build the mesh
   * about its own origin (a wheel about its axle, a jet from its nozzle). `air`: it flies or is a
   * shaft of light (left out of the grounding picture).
   */
  part(name: string, mesh: MeshBuilder | MeshData, local?: Mat4Like, opts?: { air?: boolean; shines?: boolean }): Part;
  /** Called every frame with the page's running time in seconds and the hour's sky: move the parts here. */
  animate(fn: (seconds: number, sky: Sky) => void): void;
  /** A light by hand at a point of the landmark's ground (its own x and z): `power` is roughly square units of neon. */
  light(x: number, z: number, color: string, power: number): void;
  /** Seeded chance for this landmark: the same every time. */
  rand(...parts: (string | number)[]): number;
  readonly seed: number;
  /** A place on the Earth as a point of the landmark's own ground: for lining a part up with the map. */
  local(lat: number, lon: number): [number, number];
  /**
   * The real outline of a building near the landmark, from the map, in the landmark's own space: the
   * largest one within `within` units (default 8) whose name matches. Raise your walls from it and the
   * model stands on its true footprint. `grow` enlarges it about its middle (1.15 is 15% larger).
   * null if the map has none (tools/site.mjs lists what is there).
   */
  footprint(name: RegExp, opts?: { grow?: number; within?: number }): [number, number][] | null;
  /** The same for a sheet of water (a lake, a pool). */
  water(name: RegExp, opts?: { within?: number }): [number, number][] | null;
}

export interface LandmarkModel {
  /** The same id as its entry in src/content/landmarks.ts. */
  id: string;
  /** Where its origin stands. */
  at: { lat: number; lon: number };
  /** The compass bearing its front faces, in degrees: 90 looks east, 180 south, 270 west. */
  bearing: number;
  /**
   * The ground it takes, as rectangles in its own space: [minX, minZ, maxX, maxZ]. Nothing generic
   * (no building from the map, no ordinary block) is put there. Claim the model's whole site.
   */
  claim: [number, number, number, number][];
  build(ctx: ModelContext): void;
}

export const defineLandmark = (m: LandmarkModel): LandmarkModel => m;
