// The "Welcome to Fabulous Las Vegas" sign, in the median of the Boulevard south of the Strip.
//
// Betty Willis designed it in 1959 and never copyrighted it; she called it her gift to the city. It
// is eight metres tall in life. On this table it is a hundred, because a diorama of Las Vegas without
// it legible would be wrong, and a model-maker would cheat in exactly this way.
//
// Front (to those arriving from the south): WELCOME in seven silver dollars, TO FABULOUS, LAS VEGAS,
// NEVADA, under a red star. Back: DRIVE CAREFULLY / COME BACK SOON.

import { rotationY, translation, type Vec3 } from '@/engine/mat4';
import { NEON, PATTERN, type MeshBuilder } from '@/engine/mesh';
import { neonBar, pad, palmRow } from '../kit/build';
import { text } from '../kit/letters';
import { plate, rect } from '../kit/shapes';
import { defineLandmark } from '../landmark';
import { NEON_COLORS, PALETTE } from '../palette';

export default defineLandmark({
  id: 'welcome-sign',
  at: { lat: 36.082, lon: -115.1728 },
  bearing: 180,
  claim: [[-0.9, -0.5, 0.9, 0.5]],
  build(ctx) {
    const b = ctx.mesh('sign');
    // The board: a diamond pulled wide, its two ends cut square.
    const W = 0.56, H = 0.3, Y = 0.62, T = 0.035;
    const outline: [number, number][] = [[-W, Y], [-W * 0.72, Y + H * 0.55], [-W * 0.3, Y + H], [W * 0.3, Y + H], [W * 0.72, Y + H * 0.55], [W, Y], [W * 0.72, Y - H * 0.55], [W * 0.3, Y - H], [-W * 0.3, Y - H], [-W * 0.72, Y - H * 0.55]];

    // A strip of garden in the median for it to stand in.
    pad(b, rect(0, 0, 0.5, 0.9), { ink: 'median', color: PALETTE.grass, pattern: PATTERN.grass });
    b.with({ color: PALETTE.stuccoWhite, pattern: PATTERN.metal, ink: 'posts' }, () => {
      for (const sx of [-1, 1]) b.box([sx * 0.3 - 0.022, 0, -0.02], [sx * 0.3 + 0.022, Y - H * 0.6, 0.02], { skip: ['bottom'] });
    });
    b.with({ color: PALETTE.stuccoWhite, pattern: PATTERN.none, ink: 'board' }, () => plate(b, outline, -T, T));

    for (const face of [1, -1]) {
      const turn = face > 0 ? 0 : Math.PI;
      // Everything on a face is built facing +z about the board's middle, then turned to its side.
      b.at(rotationY(turn), () => {
        const z = T + 0.004;
        // The border: yellow bulbs chasing round the edge.
        for (let i = 0; i < outline.length; i++) {
          const p = outline[i]!, q = outline[(i + 1) % outline.length]!;
          neonBar(b, [p[0], p[1], z], [q[0], q[1], z], { color: NEON_COLORS.yellow, size: 0.022, mode: NEON.chase, ink: 'board' });
        }
        if (face > 0) {
          // WELCOME: seven white discs, a red letter on each.
          const letters = 'WELCOME';
          for (let i = 0; i < 7; i++) {
            const x = (i - 3) * 0.092, y = Y + H * 0.56;
            b.with({ color: PALETTE.white, pattern: PATTERN.glow, ink: 'board' }, () => b.at(translation(x, y, z), () => disc(b, 0.041)));
            b.with({ color: NEON_COLORS.red, pattern: PATTERN.neon, ink: 'board' }, () => text(b, letters[i]!, { size: 0.05, x, y: y - 0.025, z: z + 0.003 }));
          }
          b.with({ color: NEON_COLORS.blue, pattern: PATTERN.neon, ink: 'board' }, () => text(b, 'TO FABULOUS', { size: 0.042, y: Y + H * 0.16, z }));
          b.with({ color: NEON_COLORS.red, pattern: PATTERN.neon, ink: 'board' }, () => text(b, 'LAS VEGAS', { size: 0.105, y: Y - H * 0.3, z, bulbs: true }));
          b.with({ color: NEON_COLORS.blue, pattern: PATTERN.neon, ink: 'board' }, () => text(b, 'NEVADA', { size: 0.04, y: Y - H * 0.62, z }));
        } else {
          b.with({ color: NEON_COLORS.red, pattern: PATTERN.neon, ink: 'board' }, () => text(b, 'DRIVE', { size: 0.075, y: Y + H * 0.36, z }));
          b.with({ color: NEON_COLORS.red, pattern: PATTERN.neon, ink: 'board' }, () => text(b, 'CAREFULLY', { size: 0.075, y: Y + H * 0.02, z }));
          b.with({ color: NEON_COLORS.blue, pattern: PATTERN.neon, ink: 'board' }, () => text(b, 'COME BACK SOON', { size: 0.048, y: Y - H * 0.42, z }));
        }
      });
    }

    // The star on top: eight points, red, outlined in white neon, on a short mast.
    const starY = Y + H + 0.17;
    b.with({ color: PALETTE.stuccoWhite, pattern: PATTERN.metal, ink: 'posts' }, () => b.box([-0.012, Y + H, -0.012], [0.012, starY, 0.012]));
    const star: [number, number][] = [];
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2 + Math.PI / 2, r = i % 2 === 0 ? (i % 4 === 0 ? 0.15 : 0.1) : 0.045;
      star.push([Math.cos(a) * r, starY + Math.sin(a) * r]);
    }
    b.with({ color: NEON_COLORS.red, pattern: PATTERN.neon, ink: 'star', edge: NEON.breathe }, () => plate(b, star, -0.014, 0.014));
    for (const z of [0.02, -0.02]) for (let i = 0; i < 16; i++) {
      const p = star[i]!, q = star[(i + 1) % 16]!;
      neonBar(b, [p[0], p[1], z] as Vec3, [q[0], q[1], z] as Vec3, { color: NEON_COLORS.white, size: 0.012, ink: 'star', mode: NEON.twinkle });
    }

    palmRow(b, [-0.12, -0.4], [0.12, -0.4], 2, ctx.seed, 0.3);
    palmRow(b, [-0.1, 0.38], [0.1, 0.38], 2, ctx.seed + 5, 0.24);
    // The lamps that light it from the ground.
    ctx.light(0, 0.3, NEON_COLORS.warm, 0.6);
    ctx.light(0, -0.3, NEON_COLORS.warm, 0.6);
    ctx.add(b);
  },
});

/** A disc facing +z about the builder's origin. */
function disc(b: MeshBuilder, r: number): void {
  const n = 12;
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2;
    b.tri([0, 0, 0], [Math.cos(a0) * r, Math.sin(a0) * r, 0], [Math.cos(a1) * r, Math.sin(a1) * r, 0]);
  }
}
