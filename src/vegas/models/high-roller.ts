// The High Roller: the observation wheel behind the LINQ, 167.6 m tall, with 28 glass cabins that
// take half an hour to go round. Here it turns once in about two minutes, so that it can be seen to.
//
// The wheel is a part of its own, built about its axle, and turned every frame. Its rim is ringed
// with lights that drift through the colours all night, as the real one's do.

import { compose, rotationX, rotationZ, translation } from '@/engine/mat4';
import { NEON, PATTERN } from '@/engine/mesh';
import { hall, neonBar, pad, palmRow } from '../kit/build';
import { bar, blob, rect, torus } from '../kit/shapes';
import { defineLandmark } from '../landmark';
import { NEON_COLORS, PALETTE } from '../palette';

/** The wheel's radius and the height of its axle, on the table. */
const R = 1.28, HUB = 1.56;
const CABINS = 28;

export default defineLandmark({
  id: 'high-roller',
  at: { lat: 36.11765, lon: -115.16815 },
  bearing: 270,
  claim: [[-1.55, -0.45, 1.55, 0.6]],
  build(ctx) {
    const b = ctx.mesh('base');
    pad(b, rect(0, 0.05, 3.0, 1.0), { ink: 'site' });
    // The boarding hall under the wheel.
    hall(b, rect(0, 0.3, 1.1, 0.42), 0.2, { color: PALETTE.stuccoWhite, ink: 'hall', roofColor: PALETTE.roofWhite });
    // The legs: two pairs leaning in to the axle from either side, and a strut behind.
    b.with({ color: PALETTE.stuccoWhite, pattern: PATTERN.metal, ink: 'legs' }, () => {
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) bar(b, [sx * 0.85, 0, sz * 0.3], [0, HUB, sz * 0.13], 0.03, { sides: 6, r1: 0.022 });
      bar(b, [0, 0, -0.4], [0, HUB, -0.13], 0.028, { sides: 6 });
    });
    // The axle.
    b.with({ color: PALETTE.steel, pattern: PATTERN.metal, ink: 'axle' }, () => b.at(compose(translation(0, HUB, 0), rotationX(Math.PI / 2)), () => b.lathe([[0.07, -0.16], [0.09, -0.05], [0.09, 0.05], [0.07, 0.16]], { segments: 10, capTop: true, capBottom: true })));
    palmRow(b, [-1.4, 0.5], [-0.7, 0.5], 3, ctx.seed, 0.24);
    palmRow(b, [0.7, 0.5], [1.4, 0.5], 3, ctx.seed + 7, 0.24);
    ctx.add(b);

    // ── the wheel, about its axle
    const w = ctx.mesh('wheel');
    // The rim: one great tube. It stands upright, facing along z.
    w.with({ color: PALETTE.stuccoWhite, pattern: PATTERN.metal, ink: 'rim' }, () => w.at(rotationX(Math.PI / 2), () => torus(w, R, 0.03, { segments: 56, sides: 6 })));
    // Its lights: a ring of colour on each face of the rim.
    for (const z of [0.036, -0.036]) {
      for (let i = 0; i < 56; i++) {
        const a0 = (i / 56) * Math.PI * 2, a1 = ((i + 1) / 56) * Math.PI * 2;
        neonBar(w, [Math.cos(a0) * R, Math.sin(a0) * R, z], [Math.cos(a1) * R, Math.sin(a1) * R, z], { color: NEON_COLORS.magenta, size: 0.02, mode: NEON.hue, ink: 'rim' });
      }
    }
    // The cables that hold the rim to the hub: too fine to draw one by one, so a few stand for all of them.
    w.with({ color: PALETTE.steel, pattern: PATTERN.metal, ink: 'cables' }, () => {
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2;
        bar(w, [0, 0, i % 2 ? 0.1 : -0.1], [Math.cos(a) * (R - 0.02), Math.sin(a) * (R - 0.02), 0], 0.005, { sides: 3, caps: false });
      }
    });
    // The cabins: glass balls round the outside of the rim, each with its own lamp at night.
    for (let i = 0; i < CABINS; i++) {
      const a = (i / CABINS) * Math.PI * 2;
      w.with({ color: PALETTE.glassSky, pattern: PATTERN.glass, ink: `cabin${i}` }, () => blob(w, Math.cos(a) * (R + 0.075), Math.sin(a) * (R + 0.075), 0, 0.055, 0.05, 0.065, 8));
    }
    const wheel = ctx.part('wheel', w, translation(0, HUB, 0));
    ctx.animate((t) => wheel.setMatrix(compose(translation(0, HUB, 0), rotationZ(t * 0.05))));
    // What the rim's lights throw on the ground beneath.
    ctx.light(0, 0.1, NEON_COLORS.magenta, 1.2);
    ctx.light(-0.9, 0.1, NEON_COLORS.blue, 0.6);
    ctx.light(0.9, 0.1, NEON_COLORS.blue, 0.6);
  },
});
