// The STRAT: the tallest freestanding observation tower in the United States, 350 m (1,149 ft), at the
// north end of the Strip. Three concrete legs lean in to a shaft; the shaft carries a pod of twelve
// storeys; the pod carries a mast with thrill rides on it.

import { compose, rotationY, translation } from '@/engine/mat4';
import { NEON, PATTERN } from '@/engine/mesh';
import { tall } from '../geo';
import { hall, neonBar, pad, palmRow, pylonSign, tower } from '../kit/build';
import { circle, cylinder, rect } from '../kit/shapes';
import { defineLandmark } from '../landmark';
import { NEON_COLORS, PALETTE } from '../palette';

export default defineLandmark({
  id: 'strat',
  at: { lat: 36.14745, lon: -115.15565 },
  bearing: 180,
  claim: [[-2.3, -1.8, 1.1, 1.15]],
  build(ctx) {
    const b = ctx.mesh('strat');
    const TOP = tall(350), POD = tall(252);
    pad(b, rect(-0.6, -0.35, 3.3, 2.9), { ink: 'site', color: PALETTE.lotWarm });

    // ── the casino at its foot, and the hotel's two wings behind
    hall(b, rect(-0.2, -0.1, 2.0, 1.5), tall(14), { color: PALETTE.stuccoWarm, ink: 'casino' });
    tower(b, rect(-0.85, -1.2, 1.25, 0.3), tall(83), { color: PALETTE.stuccoWhite, ink: 'hotel-a' });
    tower(b, rect(-1.35, -0.45, 0.3, 1.4), tall(74), { color: PALETTE.stuccoWhite, ink: 'hotel-b' });

    // ── the tower: three legs to a shaft
    b.with({ color: PALETTE.stoneShade, pattern: PATTERN.plaster, ink: 'shaft' }, () => {
      for (let i = 0; i < 3; i++) {
        b.at(compose(translation(0.08, 0, 0), rotationY((i / 3) * Math.PI * 2 + Math.PI / 6)), () => {
          // A leg: wide and flat at the ground, drawn in to the shaft at a third of the way up.
          b.quad([0.2, 0, 0.5], [-0.2, 0, 0.5], [-0.055, POD * 0.42, 0.075], [0.055, POD * 0.42, 0.075]);
          b.quad([-0.2, 0, 0.5], [-0.2, 0, 0.32], [-0.055, POD * 0.42, 0.02], [-0.055, POD * 0.42, 0.075]);
          b.quad([0.2, 0, 0.32], [0.2, 0, 0.5], [0.055, POD * 0.42, 0.075], [0.055, POD * 0.42, 0.02]);
          b.quad([-0.2, 0, 0.32], [0.2, 0, 0.32], [0.055, POD * 0.42, 0.02], [-0.055, POD * 0.42, 0.02]);
        });
      }
      b.at(translation(0.08, 0, 0), () => b.lathe([[0.1, POD * 0.38], [0.085, POD * 0.7], [0.095, POD]], { segments: 10 }));
    });
    // ── the pod: a flared collar, a drum of glass, decks narrowing above it
    b.at(translation(0.08, 0, 0), () => {
      b.with({ color: PALETTE.stoneShade, pattern: PATTERN.plaster, ink: 'collar' }, () => b.lathe([[0.095, POD - 0.12], [0.3, POD + 0.08]], { segments: 16 }));
      b.with({ color: PALETTE.glassTeal, pattern: PATTERN.curtain, ink: 'pod' }, () => b.lathe([[0.3, POD + 0.08], [0.32, POD + 0.36]], { segments: 16 }));
      b.with({ color: PALETTE.stuccoWhite, pattern: PATTERN.none, ink: 'decks' }, () => b.lathe([[0.32, POD + 0.36], [0.34, POD + 0.4], [0.2, POD + 0.52], [0.11, POD + 0.62]], { segments: 16, capTop: true }));
      // The rides' arms reaching over the edge.
      b.with({ color: NEON_COLORS.red, pattern: PATTERN.neon, ink: 'rides' }, () => {
        b.box([0.2, POD + 0.5, -0.012], [0.44, POD + 0.53, 0.012]);
        b.box([-0.42, POD + 0.5, -0.012], [-0.2, POD + 0.53, 0.012]);
      });
      // The mast, and the Big Shot's carriage that runs up it.
      b.with({ color: PALETTE.stuccoWhite, pattern: PATTERN.metal, ink: 'mast' }, () => b.lathe([[0.045, POD + 0.62], [0.03, TOP - 0.25], [0.008, TOP]], { segments: 6 }));
      b.with({ color: NEON_COLORS.red, pattern: PATTERN.glow, ink: 'beacon', edge: 208 }, () => b.box([-0.014, TOP, -0.014], [0.014, TOP + 0.03, 0.014]));
    });
    // Lights: rings round the pod that change colour, a line up the shaft.
    for (const [y, r] of [[POD + 0.09, 0.31], [POD + 0.37, 0.33], [POD + 0.41, 0.345]] as const) {
      const ring = circle(r, 16, 0.08, 0);
      for (let i = 0; i < ring.length; i++) {
        const p = ring[i]!, q = ring[(i + 1) % ring.length]!;
        neonBar(b, [p[0], y, p[1]], [q[0], y, q[1]], { color: NEON_COLORS.purple, size: 0.016, mode: NEON.hue, ink: 'pod' });
      }
    }
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + Math.PI / 2;
      neonBar(b, [0.08 + Math.cos(a) * 0.1, POD * 0.45, Math.sin(a) * 0.1], [0.08 + Math.cos(a) * 0.1, POD - 0.1, Math.sin(a) * 0.1], { color: NEON_COLORS.white, size: 0.012, mode: NEON.sweep, ink: 'shaft' });
    }
    // The topper on its mast is the beacon; the shaft is floodlit from the casino roof.
    ctx.light(0.08, 0.5, NEON_COLORS.purple, 1.4);
    ctx.light(0.08, -0.4, NEON_COLORS.warm, 1.0);
    cylinder(b, 0.08, 0, tall(14), tall(14) + 0.03, 0.42, 0.42, { segments: 16 });

    pylonSign(b, { x: 0.85, z: 0.95, height: 0.75, width: 0.5, boardHeight: 0.4, color: NEON_COLORS.red, name: 'STRAT', screen: true, ink: 'sign' });
    palmRow(b, [-1.9, 1.0], [0.4, 1.0], 8, ctx.seed, 0.25);
    ctx.add(b);
  },
});
