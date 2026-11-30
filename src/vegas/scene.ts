// Putting the diorama together: the table, the mountains, the roads, the airport, the green, and
// then the city's buildings, which are the supplied city model (./buildings.ts): first the ones that
// make up a landmark, each landmark a group of its own, then all the rest by tile.

import type { CameraLimits } from '@/engine/camera';
import type { Stage } from '@/engine/stage';
import type { ViewOptions } from '@/engine/api';
import { buildAirfield, buildParkedAircraft } from './airport';
import { buildCityTiles, gatherBuildings } from './buildings';
import { earthMask, EARTH_HEIGHT, EARTH_WIDTH } from './data/earth';
import { GROUND, SLAB } from './geo';
import { buildGreen } from './green';
import { createOccupancy } from './kit/occupancy';
import { buildLandmarks, type Landmarks } from './landmarks';
import { VIEW_PALETTE } from './palette';
import { buildRoads, roadFootprints } from './roads';
import { buildGround, buildMountains } from './terrain';

/** Where the camera may go: anywhere over the table, from the whole valley down to one building. */
export const CAMERA_LIMITS: CameraLimits = { minX: SLAB.minX + 4, maxX: SLAB.maxX - 4, minZ: SLAB.minZ + 4, maxZ: SLAB.maxZ - 4, maxSpan: 178, minSpan: 3.2 };

/** What the view needs to know about the table. */
export const TABLE: Pick<ViewOptions, 'limits' | 'slab' | 'ground' | 'palette'> = {
  limits: CAMERA_LIMITS,
  slab: { cx: (SLAB.minX + SLAB.maxX) / 2, cz: (SLAB.minZ + SLAB.maxZ) / 2, halfX: (SLAB.maxX - SLAB.minX) / 2, halfZ: (SLAB.maxZ - SLAB.minZ) / 2 },
  ground: GROUND,
  palette: VIEW_PALETTE,
};

export interface BuildOptions {
  /** The high peaks wear snow (late autumn to spring in Las Vegas). */
  snow: boolean;
  /** Called between the steps of the build, with how far along it is (0 to 1), so a page can show progress. */
  progress?: (done: number, what: string) => void;
  /** Only these landmarks, and none of the rest of the city's buildings (the workbench does, to look at one place). */
  only?: readonly string[];
}

/**
 * Builds the whole table onto the stage. It is a generator: each `yield` is a moment at which the
 * page may draw a frame (a loading line that moves) before the next piece is built. It returns the
 * landmarks, for the pointer and the labels.
 */
export function* buildDiorama(stage: Stage, opts: BuildOptions): Generator<void, Landmarks, void> {
  const step = (done: number, what: string): void => opts.progress?.(done, what);
  const occ = createOccupancy();
  stage.view.setEarth(earthMask(), EARTH_WIDTH, EARTH_HEIGHT);

  step(0.03, 'the desert');
  stage.put('ground', 'ground', buildGround(), { cull: false });
  yield;
  step(0.1, 'the mountains');
  stage.put('mountains', 'mountains', buildMountains(opts.snow), { cull: false });
  yield;

  step(0.18, 'the streets');
  stage.put('roads', 'roads', buildRoads(), { cull: false });
  for (const r of roadFootprints()) occ.line(r.line, r.half + 0.05);
  yield;

  step(0.28, 'the airport');
  stage.put('airfield', 'airfield', buildAirfield(occ), { cull: false });
  yield;
  step(0.36, 'parks and water');
  stage.put('green', 'green', buildGreen(occ), { cull: false });
  yield;

  step(0.44, 'the city');
  gatherBuildings();
  yield;
  step(0.52, 'the landmarks');
  const landmarks = buildLandmarks(stage, opts.only);
  yield;
  if (!opts.only) {
    step(0.7, 'the skyline');
    for (const [tile, mesh] of buildCityTiles()) stage.put(`city:${tile}`, `buildings:${tile}`, mesh);
    yield;
  }
  step(0.88, 'aircraft at the gates');
  stage.put('airfield', 'parked', buildParkedAircraft(), { cull: false });
  yield;

  step(0.95, 'the lights');
  stage.finish();
  step(1, 'done');
  return landmarks;
}
