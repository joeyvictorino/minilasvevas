// The city model the Council supplied for this exhibit, unpacked: 3,644 buildings, each the outline
// of a real building and a height. It is an OpenStreetMap export of the Strip corridor (made with
// Blender and the BlenderGIS add-on, July 2021); tools/citymodel.mjs reads its OBJ file and writes
// ./citymodel.json, and says how the two were lined up.
//
// Map data © OpenStreetMap contributors, available under the Open Database License (CREDITS.md).

import raw from './citymodel.json';
import type { Pt } from '../kit/paths';

export interface ModelBuilding {
  /** Its outline on the table, world units. */
  ring: Pt[];
  /** Its height in real metres: the file's own, or the file's default where OpenStreetMap gave none. */
  height: number;
  /** The file gave it no height of its own: every such building in it is the same 20 m. */
  plain: boolean;
}

interface RawModel {
  defaultHeight: number;
  /** minX, minZ, maxX, maxZ in thousandths of a world unit. */
  cover: [number, number, number, number];
  /** Each: [height in decimetres (0: the default), x0, z0, then steps dx, dz …] in thousandths of a world unit. */
  buildings: number[][];
}

const data = raw as unknown as RawModel;

export const CITY_MODEL = {
  /** The height (metres) of a building the file gave none. */
  defaultHeight: data.defaultHeight,
  /** The part of the table the model covers. */
  cover: { minX: data.cover[0] / 1000, minZ: data.cover[1] / 1000, maxX: data.cover[2] / 1000, maxZ: data.cover[3] / 1000 },
  buildings: data.buildings.map((b): ModelBuilding => {
    const ring: Pt[] = [];
    let x = b[1]!, z = b[2]!;
    ring.push([x / 1000, z / 1000]);
    for (let i = 3; i + 1 < b.length; i += 2) {
      x += b[i]!;
      z += b[i + 1]!;
      ring.push([x / 1000, z / 1000]);
    }
    return { ring, height: b[0] === 0 ? data.defaultHeight : b[0]! / 10, plain: b[0] === 0 };
  }),
};
