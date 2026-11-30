// Luxor: the black glass pyramid, the sphinx that guards its door, the obelisk at the kerb, and the
// beam of light that goes straight up from its point.
//
// The pyramid stands on its real base (183 m square). It is drawn a third taller than life rather
// than the table's usual four fifths: at full stretch it would be a spike, and its shape is the
// whole point of it.

import { compose, rotationY, translation, type Vec3 } from '@/engine/mat4';
import { NEON, PATTERN } from '@/engine/mesh';
import { tall } from '../geo';
import { neonBar, pad, palmRow, tower, wallName } from '../kit/build';
import { blob, rect } from '../kit/shapes';
import { defineLandmark } from '../landmark';
import { NEON_COLORS, PALETTE } from '../palette';

export default defineLandmark({
  id: 'luxor',
  at: { lat: 36.0955, lon: -115.1758 },
  bearing: 90,
  claim: [[-1.4, -1.35, 2.35, 2.55]],
  build(ctx) {
    const b = ctx.mesh('luxor');
    const HALF = 0.93, H = 1.46;
    pad(b, rect(0.45, 0.55, 3.6, 3.7), { ink: 'site', color: PALETTE.lotWarm });

    // ── the pyramid: four faces of dark glass meeting at a point
    const corners: Vec3[] = [[-HALF, 0.01, HALF], [HALF, 0.01, HALF], [HALF, 0.01, -HALF], [-HALF, 0.01, -HALF]];
    const apex: Vec3 = [0, H, 0];
    b.with({ color: PALETTE.glassDark, pattern: PATTERN.curtain, ink: 'pyramid' }, () => {
      for (let i = 0; i < 4; i++) b.tri(corners[i]!, corners[(i + 1) % 4]!, apex);
    });
    // Its edges are lit: a line of lights running up each corner to the top.
    for (let i = 0; i < 4; i++) {
      const c = corners[i]!;
      neonBar(b, [c[0] * 1.01, 0.02, c[2] * 1.01], [0, H + 0.01, 0], { color: NEON_COLORS.white, size: 0.016, mode: NEON.sweep, ink: 'pyramid' });
    }
    // The cap the beam comes out of.
    b.with({ color: PALETTE.lampCool, pattern: PATTERN.glow, ink: 'cap' }, () => b.at(compose(translation(0, H - 0.07, 0), rotationY(Math.PI / 4)), () => b.lathe([[0.065, 0], [0, 0.085]], { segments: 4, smooth: false })));

    // ── the two stepped towers to the north, like the tiers of a ziggurat
    for (const [x, z, turn] of [[1.55, -0.45, 0], [1.75, 0.55, 0]] as const) {
      for (let s = 0; s < 4; s++) {
        const w = 0.78 - s * 0.16, h0 = s === 0 ? 0 : tall(30 + s * 16), h1 = tall(46 + s * 16);
        tower(b, rect(x, z, 0.3, w, turn), h1, { y0: h0, color: PALETTE.glassDark, pattern: PATTERN.curtain, ink: `zig${x}:${s}`, plant: false });
      }
    }

    // ── the sphinx: a lion's body in sandstone, a pharaoh's head in a striped headcloth
    b.at(translation(0, 0, 1.42), () => {
      b.with({ color: PALETTE.stuccoGold, pattern: PATTERN.stone, ink: 'sphinx' }, () => {
        b.box([-0.13, 0, -0.42], [0.13, 0.17, 0.2], { skip: ['bottom'] }); //  the body
        b.box([-0.15, 0, 0.2], [-0.05, 0.07, 0.5], { skip: ['bottom'] }); //   the paws
        b.box([0.05, 0, 0.2], [0.15, 0.07, 0.5], { skip: ['bottom'] });
        b.box([-0.16, 0, -0.48], [0.16, 0.2, -0.3], { skip: ['bottom'] }); //  the haunches
      });
      b.with({ color: PALETTE.blue, pattern: PATTERN.stripes, ink: 'headcloth' }, () => {
        b.box([-0.13, 0.17, 0.02], [0.13, 0.4, 0.2]);
        b.box([-0.16, 0.17, -0.02], [0.16, 0.3, 0.1]);
      });
      b.with({ color: PALETTE.stuccoGold, pattern: PATTERN.none, ink: 'face' }, () => blob(b, 0, 0.3, 0.2, 0.075, 0.1, 0.07, 8));
    });
    // The way in, between the paws: a doorway of light.
    b.with({ color: PALETTE.lamp, pattern: PATTERN.glow, ink: 'door' }, () => b.box([-0.14, 0.01, HALF - 0.02], [0.14, 0.15, HALF + 0.04]));

    // ── the obelisk at the kerb, with the name down it
    b.at(translation(0.2, 0, 2.2), () => {
      b.with({ color: PALETTE.stuccoGold, pattern: PATTERN.stone, ink: 'obelisk' }, () => {
        b.at(rotationY(Math.PI / 4), () => b.lathe([[0.075, 0], [0.05, tall(54)], [0, tall(62)]], { segments: 4, smooth: false }));
      });
    });
    wallName(b, 'LUXOR', { x: 0.2, y: 0.18, z: 2.262, width: 0.2, color: NEON_COLORS.amber, ink: 'obelisk' });

    palmRow(b, [-1.2, 1.25], [-0.4, 1.25], 4, ctx.seed);
    palmRow(b, [0.45, 1.25], [1.2, 1.25], 4, ctx.seed + 9);
    palmRow(b, [-0.5, 1.75], [-0.5, 2.3], 3, ctx.seed + 20, 0.24);
    palmRow(b, [0.55, 1.75], [0.55, 2.3], 3, ctx.seed + 30, 0.24);
    // Floodlights round the base: at night the black glass has a faint amber skirt.
    for (const [x, z] of [[-1.1, 1.1], [1.1, 1.1], [1.1, -1.1], [-1.1, -1.1]] as const) ctx.light(x, z, PALETTE.sodium, 0.7);
    ctx.add(b);

    // ── the Sky Beam: a shaft of light straight up from the point
    const beam = ctx.mesh('beam');
    beam.with({ color: PALETTE.beam, pattern: PATTERN.beam }, () => {
      const segs = 10, r0 = 0.05, r1 = 0.5, top = 17;
      for (let i = 0; i < segs; i++) {
        const a0 = (i / segs) * Math.PI * 2, a1 = ((i + 1) / segs) * Math.PI * 2;
        beam.quad([Math.cos(a1) * r0, 0, Math.sin(a1) * r0], [Math.cos(a0) * r0, 0, Math.sin(a0) * r0], [Math.cos(a0) * r1, top, Math.sin(a0) * r1], [Math.cos(a1) * r1, top, Math.sin(a1) * r1], { edge: [0, 0, 1, 1] });
      }
    });
    const shaft = ctx.part('beam', beam, translation(0, H, 0), { air: true });
    // It is lit at dusk and burns all night, with the slow shimmer of dust and moths in it.
    ctx.animate((t, sky) => shaft.setLights(sky.night > 0.25 ? 0.82 + 0.18 * Math.sin(t * 0.9) * Math.sin(t * 0.37) : 0));
  },
});
