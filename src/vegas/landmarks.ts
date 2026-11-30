// Landmarks: the places a visitor can choose. A landmark is not a model of its own: it is the
// buildings of the city model that stand on its ground (src/vegas/sites.ts), put together in one
// group with a slot of its own, so that the pointer can light them up as one and a click on any of
// them opens the same panel. The few shapes a pulled-up outline cannot make are added to their
// landmark by ./icons.ts.

import type { Sky } from '@/engine/api';
import { identity, type Mat4Like } from '@/engine/mat4';
import { MeshBuilder, meshBounds, type MeshData } from '@/engine/mesh';
import type { Stage } from '@/engine/stage';
import { builderFor, gatherBuildings, PLACE_LIGHT, raise, type CityBuilding } from './buildings';
import { tall } from './geo';
import { iconsFor, type IconContext } from './icons';
import type { TableTime } from './shows';
import { PLACED_SITES, type PlacedSite } from './sites';

/** A landmark on the table. */
export interface Landmark {
  id: string;
  site: PlacedSite;
  /** The middle of its ground. */
  x: number;
  z: number;
  /** Its extent on the table: for framing it. */
  bounds: { min: [number, number, number]; max: [number, number, number] };
  /** The top of its tallest part: where its name goes. */
  crown: [number, number, number];
  /** Its meshes with the matrix each stands at: what the pointer tests. */
  pick: { mesh: MeshData; matrix: Mat4Like }[];
  /** 0 to 1: lifted as under the pointer. */
  highlight(amount: number): void;
  /** How many buildings of the city model it is made of. */
  buildings: number;
}

export interface Landmarks {
  list: Landmark[];
  byId: Map<string, Landmark>;
  /** Moves everything that moves. Call once a frame. */
  animate(seconds: number, sky: Sky, time: TableTime): void;
}

/** Puts the landmarks on the stage. `only`: just these (the workbench looks at one at a time). */
export function buildLandmarks(stage: Stage, only?: readonly string[]): Landmarks {
  const list: Landmark[] = [];
  const animators: ((seconds: number, sky: Sky, time: TableTime) => void)[] = [];
  const byPlace = new Map<string, CityBuilding[]>();
  for (const b of gatherBuildings()) {
    if (!b.place) continue;
    if (!byPlace.has(b.place)) byPlace.set(b.place, []);
    byPlace.get(b.place)!.push(b);
  }
  for (const site of PLACED_SITES) {
    if (only && !only.includes(site.id)) continue;
    const group = `lm:${site.id}`;
    const mine = byPlace.get(site.id) ?? [];
    const light = PLACE_LIGHT[site.id];
    const lifters: ((a: number) => void)[] = [];
    const pick: Landmark['pick'] = [];
    let parts = 0;

    // What ./icons.ts has for this place: shapes of its own, and which of the model's buildings they stand in for.
    const fixed = new MeshBuilder({ ink: site.id });
    const replaced = new Set<string>();
    const ctx: IconContext = {
      site,
      buildings: mine,
      replace: (b) => void replaced.add(b.id),
      mesh: (name) => new MeshBuilder({ ink: `${site.id}:${name}` }),
      add: (m) => void fixed.add(m instanceof MeshBuilder ? m.build() : m),
      part(name, m, matrix, o) {
        const data = m instanceof MeshBuilder ? m.build() : m;
        const key = `${group}:${name}:${parts++}`;
        const slot = stage.place(o?.air ? 'air' : group, key, data, matrix, { cull: !o?.air, ground: !o?.air, shines: o?.shines ?? !o?.air });
        if (!o?.air) pick.push({ mesh: data, matrix });
        let lights = 1, phase = 0, lifted = 0;
        const push = (): void => slot.setParams(lights, phase, lifted, 0);
        lifters.push((a) => {
          lifted = a;
          push();
        });
        return {
          setMatrix: (mm) => slot.setMatrix(mm),
          setLights(a, b = phase) {
            lights = a;
            phase = b;
            push();
          },
          setVisible: (v) => slot.setVisible(v),
        };
      },
      animate: (fn) => void animators.push(fn),
      light: (x, z, color, power) => stage.light(x, z, color, power),
    };
    iconsFor(site.id)?.(ctx);

    // The model's buildings on this ground.
    let top = 0, crown: [number, number, number] = [site.x, 0.4, site.z];
    for (const b of mine) {
      if (replaced.has(b.id)) continue;
      const m = builderFor(b);
      raise(m, b, light ? { crown: light } : {});
      fixed.add(m.build());
      const h = tall(b.metres);
      if (h > top) {
        top = h;
        crown = [b.centre[0], h, b.centre[1]];
      }
      // Its floodlights: a tower stands in its resort's colour at night.
      if (light && b.metres >= 40) stage.light(b.centre[0], b.centre[1], light, Math.min(2.2, 0.5 + Math.sqrt(b.area) * 1.6));
    }
    const data = fixed.build();
    const root = stage.place(group, `${group}:fixed`, data, identity());
    pick.unshift({ mesh: data, matrix: identity() });
    lifters.push((a) => root.setParams(1, 0, a, 0));

    // Its extent: the box round everything it is made of.
    const min: [number, number, number] = [Infinity, Infinity, Infinity], max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
    for (const piece of pick) {
      if (!piece.mesh.position.length) continue;
      const box = meshBounds(piece.mesh), mm = piece.matrix;
      for (const cx of [box.min[0], box.max[0]]) {
        for (const cy of [box.min[1], box.max[1]]) {
          for (const cz of [box.min[2], box.max[2]]) {
            const w = [mm[0]! * cx + mm[4]! * cy + mm[8]! * cz + mm[12]!, mm[1]! * cx + mm[5]! * cy + mm[9]! * cz + mm[13]!, mm[2]! * cx + mm[6]! * cy + mm[10]! * cz + mm[14]!];
            for (let k = 0; k < 3; k++) {
              min[k] = Math.min(min[k]!, w[k]!);
              max[k] = Math.max(max[k]!, w[k]!);
            }
          }
        }
      }
    }
    if (min[0] === Infinity) {
      min.splice(0, 3, site.x - 0.6, 0, site.z - 0.6);
      max.splice(0, 3, site.x + 0.6, 0.4, site.z + 0.6);
    }
    // An icon may stand taller than any building here: the name goes over the highest thing.
    if (max[1] > top + 0.05 && replaced.size + parts > 0) {
      const iconTop = ctx.crown;
      crown = iconTop ?? [(min[0] + max[0]) / 2, max[1], (min[2] + max[2]) / 2];
    }
    list.push({
      id: site.id,
      site,
      x: (min[0] + max[0]) / 2,
      z: (min[2] + max[2]) / 2,
      bounds: { min, max },
      crown,
      pick,
      highlight: (a) => lifters.forEach((f) => f(a)),
      buildings: mine.length - replaced.size,
    });
  }
  return {
    list,
    byId: new Map(list.map((l) => [l.id, l])),
    animate(seconds, sky, time) {
      for (const fn of animators) fn(seconds, sky, time);
    },
  };
}
