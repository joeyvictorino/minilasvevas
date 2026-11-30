// Sphere: the largest spherical building on Earth, and all of its outside a screen.
//
// The ball is a part of its own so that the shader knows where its centre is: its `screen` surface in
// `globe` mode shows the Earth turning (the land is real: src/vegas/data/earth.ts, from Natural
// Earth), between washes of colour. It shines by day as well as by night, as the real one does.
//
// It is drawn round, at about one and a half times the map's scale: the table's usual stretch in
// height alone would make an egg of it.

import { translation } from '@/engine/mat4';
import { PATTERN, SCREEN } from '@/engine/mesh';
import { hall, pad, palmRow } from '../kit/build';
import { blob, circle, cylinder, rect } from '../kit/shapes';
import { defineLandmark } from '../landmark';
import { NEON_COLORS, PALETTE } from '../palette';

/** The ball's radius, and how high its centre sits: about a third of it is below its own equator's ring. */
const R = 1.12, CY = 0.62;

export default defineLandmark({
  id: 'sphere',
  at: { lat: 36.12085, lon: -115.1617 },
  bearing: 270,
  claim: [[-1.35, -1.3, 1.35, 1.35]],
  build(ctx) {
    const b = ctx.mesh('base');
    pad(b, circle(1.3, 28), { ink: 'plaza', color: PALETTE.concrete });
    // The ring it sits in, and the low hall on the Strip side where people go in.
    b.with({ color: PALETTE.metal, pattern: PATTERN.metal, ink: 'ring' }, () => cylinder(b, 0, 0, 0.014, 0.16, 0.98, 0.96, { segments: 32, capTop: false }));
    hall(b, rect(0, 1.02, 0.9, 0.34), 0.17, { color: PALETTE.metal, ink: 'entry', roofColor: PALETTE.steelDark });
    // The footbridge toward the Venetian.
    b.with({ color: PALETTE.concrete, pattern: PATTERN.none, ink: 'bridge' }, () => b.box([-0.07, 0.1, 1.15], [0.07, 0.13, 1.34]));
    palmRow(b, [-1.15, 0.9], [-0.6, 1.2], 3, ctx.seed, 0.24);
    palmRow(b, [0.6, 1.2], [1.15, 0.9], 3, ctx.seed + 4, 0.24);
    ctx.add(b);

    // ── the ball
    const m = ctx.mesh('ball');
    m.with({ color: PALETTE.glassDark, pattern: PATTERN.screen, ink: 'ball', edge: SCREEN.globe }, () => blob(m, 0, 0, 0, R, R, R, 36));
    ctx.part('ball', m, translation(0, CY, 0));
    // It lights the whole neighbourhood.
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      ctx.light(Math.cos(a) * 1.5, Math.sin(a) * 1.5, i % 2 ? NEON_COLORS.blue : NEON_COLORS.cyan, 1.4);
    }
  },
});
