// The workbench (preview.html): one model, or a test scene, on a bare table at any hour. Not part of
// the built site. It is how the models are looked at while they are made, and what tools/shots.mjs
// photographs.
//
//   ?scene=sink            the renderer's test scene (the default)
//   ?t=21.5                the hour in Las Vegas to show (default: now)
//   ?yaw= ?pitch= ?zoom=   the camera;  ?x= ?z= what it looks at
//   ?q=0                   a fixed quality level;  ?pr=2 a fixed pixel ratio
//   ?still=1               freeze the page's own time (animations stop): for comparing pictures

import { LOOK } from '@/engine/look';
import { attachPointer } from '@/engine/pointer';
import { INPUT } from '@/engine/gestures';
import { createStage } from '@/engine/stage';
import { createView } from '@/engine/view';
import { momentAt } from '@/sky/clock';
import { vegasAtHours } from '@/sky/vegasTime';
import { earthMask, EARTH_HEIGHT, EARTH_WIDTH } from '@/vegas/data/earth';
import { VIEW_PALETTE } from '@/vegas/palette';
import { buildDiorama, TABLE } from '@/vegas/scene';
import { kitchenSink } from './kitchen-sink';

const params = new URLSearchParams(location.search);
const num = (name: string, fallback: number): number => {
  const v = params.get(name);
  return v === null || v === '' || Number.isNaN(Number(v)) ? fallback : Number(v);
};

const canvas = document.getElementById('stage') as HTMLCanvasElement;
const scene = params.get('scene') ?? 'sink';
const city = scene === 'city';
const ground = city ? TABLE.ground : { x0: -30, z0: -30, size: 60, top: 40, range: 45 };
const view = createView(canvas, {
  limits: city ? TABLE.limits : { minX: -26, maxX: 26, minZ: -26, maxZ: 26, maxSpan: 90, minSpan: 3 },
  slab: city ? TABLE.slab : { cx: 0, cz: 0, halfX: 24, halfZ: 24 },
  ground,
  palette: VIEW_PALETTE,
  pose: { yaw: num('yaw', 40), pitch: num('pitch', 34), zoom: num('zoom', city ? 0.75 : 2.2), target: [num('x', 0), 0, num('z', 0)] },
  ...(params.has('pr') ? { pixelRatio: num('pr', 1) } : {}),
  ...(params.has('packed') ? { packed: true } : {}),
});
if (params.has('q')) view.setQuality(num('q', 0));
for (const [k, v] of params) if (k.startsWith('look.')) (LOOK as Record<string, number>)[k.slice(5)] = Number(v);

view.setEarth(earthMask(), EARTH_WIDTH, EARTH_HEIGHT);
const stage = createStage(view, ground, city ? 640 : 384);
if (city) {
  const t = performance.now();
  for (const _ of buildDiorama(stage, { snow: true, progress: (d, what) => console.info(`build ${(d * 100).toFixed(0)}% ${what} ${(performance.now() - t).toFixed(0)}ms`) })) void _;
} else {
  kitchenSink(stage);
  stage.finish();
}

attachPointer(canvas, {
  tap: () => {},
  orbit: (dx, dy) => view.orbit(-dx * INPUT.orbitYaw, dy * INPUT.orbitPitch),
  pan: (dx, dy) => view.pan(dx, dy),
  zoom: (f, x, y) => view.zoomBy(f, x, y),
  twist: (deg, x, y) => view.twist(deg, x, y),
  hover: () => {},
  hoverEnd: () => {},
});

const resize = (): void => view.resize(window.innerWidth, window.innerHeight);
window.addEventListener('resize', resize);
resize();

const note = document.getElementById('note')!;
const state = { hours: params.has('t') ? num('t', 12) : null as number | null, still: params.has('still') ? num('still', 1) : null as number | null };
const t0 = performance.now();
let frames = 0;
function frame(): void {
  const now = new Date();
  const instant = state.hours === null ? now : vegasAtHours(now, state.hours);
  const moment = momentAt(instant, state.hours === null);
  const seconds = state.still ?? (performance.now() - t0) / 1000;
  view.render(seconds, moment.sky);
  frames++;
  if (frames % 30 === 1) {
    const c = moment.clock, s = view.stats();
    note.textContent = `${String(c.hour).padStart(2, '0')}:${String(c.minute).padStart(2, '0')} ${c.zone} · ${moment.part} · sun ${moment.sun.elevation.toFixed(1)}° · ${s.drawCalls} calls · ${(s.triangles / 1000).toFixed(0)}k tris · ${view.scale().toFixed(1)} px/unit`;
  }
  requestAnimationFrame(frame);
}

const dev = globalThis as { __ready?: Promise<void>; __setTime?: (h: number | null) => void; __frames?: () => number };
dev.__setTime = (h) => (state.hours = h);
dev.__frames = () => frames;
dev.__ready = view.ready.then(() => {
  requestAnimationFrame(frame);
});
