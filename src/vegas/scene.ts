// Putting the diorama together: the table, the mountains, the roads, the airport, the green, the
// landmarks, the city's real buildings and the ordinary blocks between them, in that order, each
// marking the ground it takes so that what comes after builds round it.

import type { CameraLimits } from '@/engine/camera';
import type { Stage } from '@/engine/stage';
import type { ViewOptions } from '@/engine/api';
import { buildAirfield, buildParkedAircraft } from './airport';
import { buildBlocks } from './blocks';
import { buildGenericBuildings } from './buildings';
import { earthMask, EARTH_HEIGHT, EARTH_WIDTH } from './data/earth';
import { GROUND, SLAB } from './geo';
import { buildGreen } from './green';
import { createOccupancy, type Occupancy } from './kit/occupancy';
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
  /**
   * Builds the landmarks. Called once the ground, roads and airport are down: it marks the ground
   * each landmark claims (in `claims`, so that no generic building is raised there, and in `occ`, so
   * that no ordinary block is) and puts their models on the stage. Left out, the table has none.
   */
  landmarks?: (stage: Stage, occ: Occupancy, claims: Occupancy) => void;
  /** Called between the steps of the build, with how far along it is (0 to 1), so a page can show progress. */
  progress?: (done: number, what: string) => void;
  /** Leave out the city's own buildings and blocks (the workbench does, to look at one landmark on its site). */
  bare?: boolean;
}

/**
 * Builds the whole table onto the stage. It is a generator: each `yield` is a moment at which the
 * page may draw a frame (a loading line that moves) before the next piece is built.
 */
export function* buildDiorama(stage: Stage, opts: BuildOptions): Generator<void, void, void> {
  const step = (done: number, what: string): void => opts.progress?.(done, what);
  const occ = createOccupancy();
  stage.view.setEarth(earthMask(), EARTH_WIDTH, EARTH_HEIGHT);

  step(0.02, 'the desert');
  stage.put('ground', 'ground', buildGround(), { cull: false });
  yield;
  step(0.08, 'the mountains');
  stage.put('mountains', 'mountains', buildMountains(opts.snow), { cull: false });
  yield;

  step(0.14, 'the roads');
  stage.put('roads', 'roads', buildRoads(), { cull: false });
  // Roads take their ground; and a second picture, of what is beside a main road, says where shops go.
  const nearRoad = createOccupancy();
  for (const r of roadFootprints()) {
    occ.line(r.line, r.half + 0.05);
    nearRoad.line(r.line, r.half + 0.55);
  }
  yield;

  step(0.24, 'the airport');
  stage.put('airfield', 'airfield', buildAirfield(occ), { cull: false });
  yield;
  step(0.32, 'parks and water');
  stage.put('green', 'green', buildGreen(occ), { cull: false });
  yield;

  step(0.4, 'the landmarks');
  const claims = createOccupancy();
  opts.landmarks?.(stage, occ, claims);
  yield;

  if (!opts.bare) {
    step(0.62, 'the skyline');
    for (const [tile, mesh] of buildGenericBuildings(occ, (x, z) => claims.at(x, z))) stage.put(`city:${tile}`, `buildings:${tile}`, mesh);
    yield;
    step(0.76, 'the neighbourhoods');
    for (const [tile, mesh] of buildBlocks(occ, (x, z) => nearRoad.at(x, z))) stage.put(`city:${tile}`, `blocks:${tile}`, mesh);
    yield;
  }
  step(0.9, 'aircraft at the gates');
  stage.put('airfield', 'parked', buildParkedAircraft(), { cull: false });
  yield;

  step(0.96, 'the lights');
  stage.finish();
  step(1, 'done');
}
