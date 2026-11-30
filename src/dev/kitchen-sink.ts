// A test scene: one of everything the renderer can draw, on a bare table. Not part of the diorama;
// it is what the patterns and the lighting were tuned against (preview.html?scene=sink).

import { compose, rotationY, translation } from '@/engine/mat4';
import { MeshBuilder, NEON, PATTERN, SCREEN } from '@/engine/mesh';
import type { Stage } from '@/engine/stage';
import { ribbon } from '@/vegas/kit/paths';
import { arcBand, bar, blob, cone, cylinder, dome, roundRect, torus } from '@/vegas/kit/shapes';
import { NEON_COLORS, PALETTE } from '@/vegas/palette';

export function kitchenSink(stage: Stage): void {
  const b = new MeshBuilder({ ink: 'sink' });

  // the table: desert, with a square of city lots and a lawn
  b.with({ color: PALETTE.desert, pattern: PATTERN.desert, ink: 'ground' }, () => b.box([-24, -1.2, -24], [24, 0, 24]));
  b.with({ color: PALETTE.lot, pattern: PATTERN.lots, ink: 'lots' }, () => b.box([-20, 0, -6], [4, 0.012, 14], { only: ['top'] }));
  b.with({ color: PALETTE.grass, pattern: PATTERN.grass, ink: 'lawn' }, () => b.extrude(roundRect(13, 9, 9, 7, 2.2, 6), 0, 0.02, { cap: 'top' }));
  b.with({ color: PALETTE.concrete, pattern: PATTERN.paving, ink: 'plaza' }, () => b.box([-2, 0, -4], [9, 0.014, 5], { only: ['top'] }));

  // roads
  b.with({ color: PALETTE.asphalt, pattern: PATTERN.road, ink: 'road-a' }, () => ribbon(b, [[-22, 6.5], [-6, 6.5], [4, 7.5], [22, 7.5]], 0.75, { y: 0.02 }));
  b.with({ color: PALETTE.asphalt, pattern: PATTERN.road, ink: 'road-b' }, () => ribbon(b, [[-4.5, -22], [-4.5, 22]], 0.6, { y: 0.024 }));
  b.with({ color: PALETTE.asphaltDark, pattern: PATTERN.freeway, ink: 'freeway' }, () => ribbon(b, [[-22, -14], [-8, -12], [6, -15], [22, -13]], 1.3, { y: 0.02 }));
  b.with({ color: PALETTE.asphaltDark, pattern: PATTERN.runway, ink: 'runway' }, () => ribbon(b, [[-20, 18], [14, 18]], 0.9, { y: 0.02, fromEnds: true }));
  b.with({ color: PALETTE.asphalt, pattern: PATTERN.taxiway, ink: 'taxi' }, () => ribbon(b, [[-20, 16.4], [14, 16.4]], 0.35, { y: 0.02 }));

  // a stucco tower with windows, and a terracotta roof
  b.with({ color: PALETTE.stucco, pattern: PATTERN.windows, ink: 'tower-a' }, () => b.box([-1, 0, -2], [2.2, 4.2, -0.6], { skip: ['bottom'] }));
  b.with({ color: PALETTE.roofTile, pattern: PATTERN.shingles, ink: 'tower-a-roof' }, () => {
    b.box([-1.1, 4.2, -2.1], [2.3, 4.3, -0.5]);
    b.at(translation(0.6, 4.3, -1.3), () => b.lathe([[1.0, 0], [0, 0.55]], { segments: 4, smooth: false }));
  });
  // a curved one (the wall follows its own face)
  b.with({ color: PALETTE.stuccoWhite, pattern: PATTERN.windows, ink: 'tower-curve' }, () => b.extrude(arcBand(5.5, 3.5, 3.2, 0.9, Math.PI * 1.1, Math.PI * 0.8, 14), 0, 3.6, { smooth: true }));
  // glass curtain walls
  b.with({ color: PALETTE.glassGold, pattern: PATTERN.curtain, ink: 'gold' }, () => b.box([-9, 0, -3.5], [-7.4, 4.8, -1.2], { skip: ['bottom'] }));
  b.with({ color: PALETTE.glassTeal, pattern: PATTERN.curtain, ink: 'teal' }, () => b.box([-12, 0, -3.5], [-10.6, 5.6, -2.2], { skip: ['bottom'] }));
  b.with({ color: PALETTE.glassDark, pattern: PATTERN.curtain, ink: 'dark' }, () => b.at(compose(translation(-14.5, 0, 2), rotationY(0.5)), () => b.box([-0.8, 0, -0.8], [0.8, 4.4, 0.8], { skip: ['bottom'] })));
  b.with({ color: PALETTE.glassBronze, pattern: PATTERN.curtain, ink: 'bronze' }, () => b.extrude(arcBand(-9.5, 6, 3, 0.8, Math.PI * 1.2, Math.PI * 0.6, 10), 0, 5, { smooth: true }));
  // window styles side by side
  for (let i = 0; i < 4; i++) {
    b.with({ color: [PALETTE.stuccoPink, PALETTE.stuccoWarm, PALETTE.stuccoGrey, PALETTE.stuccoBlue][i]!, pattern: PATTERN.windows, ink: `style${i}`, edge: i === 0 ? 9 : i }, () => b.box([-18 + i * 2.6, 0, 10], [-16 + i * 2.6, 3 + i * 0.4, 11.2], { skip: ['bottom'] }));
  }

  // low commercial boxes
  for (let i = 0; i < 6; i++) {
    const x = -19 + i * 2.2, w = 1.5, d = 1.1;
    b.with({ color: [PALETTE.stuccoWarm, PALETTE.stuccoWhite, PALETTE.stuccoPeach][i % 3]!, pattern: PATTERN.facade, ink: `shop${i}` }, () => b.box([x, 0, 3.6], [x + w, 0.32, 3.6 + d], { skip: ['bottom', 'top'] }));
    b.with({ color: PALETTE.roofGrey, pattern: PATTERN.roofing, ink: `shop${i}-roof` }, () => b.box([x, 0.32, 3.6], [x + w, 0.34, 3.6 + d]));
  }

  // neon, one of each
  const neon = Object.values(NEON_COLORS);
  const modes = [NEON.steady, NEON.breathe, NEON.chase, NEON.twinkle, NEON.hue, NEON.flicker, NEON.blink, NEON.sweep];
  for (let i = 0; i < 8; i++) {
    const x = -1.5 + i * 1.3;
    b.with({ color: PALETTE.metal, pattern: PATTERN.metal, ink: `post${i}` }, () => b.box([x - 0.04, 0, 2.96], [x + 0.04, 1.6, 3.04]));
    b.with({ color: neon[(i * 2) % neon.length]!, pattern: PATTERN.neon, ink: `neon${i}`, edge: modes[i]! }, () => b.box([x - 0.45, 0.9, 2.9], [x + 0.45, 1.7, 3.1]));
  }
  // a pylon sign with a screen
  b.with({ color: PALETTE.metal, pattern: PATTERN.metal, ink: 'pylon' }, () => b.box([10.3, 0, -3.2], [10.7, 2.6, -2.8]));
  b.with({ color: NEON_COLORS.blue, pattern: PATTERN.screen, ink: 'pylon-screen', edge: SCREEN.adverts }, () => b.box([9.4, 0.9, -3.3], [11.6, 2.5, -2.7]));
  // a wall screen
  b.with({ color: NEON_COLORS.magenta, pattern: PATTERN.screen, ink: 'wall-screen' }, () => b.box([12.5, 0, -6], [17.5, 2.8, -5.6], { skip: ['bottom'] }));
  // a canopy
  b.with({ color: NEON_COLORS.cyan, pattern: PATTERN.screen, ink: 'canopy', edge: SCREEN.bands }, () => b.box([-20, 1.2, -9.4], [-6, 1.3, -8]));
  for (let i = 0; i < 8; i++) b.with({ color: PALETTE.steel, pattern: PATTERN.metal, ink: `col${i}` }, () => b.box([-20 + i * 2, 0, -9.4], [-19.9 + i * 2, 1.2, -9.3]));

  // water
  b.with({ color: PALETTE.water, pattern: PATTERN.water, ink: 'pool' }, () => {
    const outer = roundRect(4, 11.5, 5, 3, 1.2, 6), inner = roundRect(4, 11.5, 3.6, 1.6, 0.7, 6);
    for (let i = 0; i < outer.length; i++) {
      const a = outer[i]!, c = outer[(i + 1) % outer.length]!, d = inner[(i + 1) % inner.length]!, e = inner[i]!;
      b.quad([a[0], 0.03, a[1]], [e[0], 0.03, e[1]], [d[0], 0.03, d[1]], [c[0], 0.03, c[1]], { edge: [0, 0.7, 0.7, 0] });
    }
    b.setEdge(0.7).extrude(inner, 0.02, 0.03, { cap: 'top' });
    b.setEdge(9);
  });
  // a fountain's jets
  for (let i = 0; i < 7; i++) b.with({ color: PALETTE.foam, pattern: PATTERN.foam, ink: 'jets' }, () => cylinder(b, 2.2 + i * 0.6, 11.5, 0.03, 0.8 + 1.4 * Math.sin((i / 6) * Math.PI), 0.05, 0.015, { segments: 6 }));

  // trees
  for (let i = 0; i < 9; i++) {
    const x = 9.5 + (i % 3) * 2.6, z = 7 + Math.floor(i / 3) * 2;
    b.with({ color: PALETTE.trunk, pattern: PATTERN.bark, ink: `trunk${i}` }, () => bar(b, [x, 0, z], [x + 0.05, 0.55, z], 0.03));
    b.with({ color: PALETTE.palm, pattern: PATTERN.leaves, ink: `crown${i}`, sway: 0.8 }, () => blob(b, x + 0.05, 0.62, z, 0.22, 0.12, 0.22));
  }

  // rock
  b.with({ color: PALETTE.rockRed, pattern: PATTERN.rock, ink: 'rock' }, () => {
    cone(b, 17, -16, 0, 4.5, 4.5, { segments: 7, smooth: false });
    cone(b, 13, -18, 0, 3, 3.6, { segments: 6, smooth: false, turn: 0.4 });
  });
  b.with({ color: PALETTE.rock, pattern: PATTERN.rock, ink: 'rock2' }, () => cone(b, 20, -20, 0, 6, 5, { segments: 8, smooth: false, turn: 0.2 }));

  // a dome and a ring
  b.with({ color: PALETTE.stoneShade, pattern: PATTERN.stone, ink: 'drum' }, () => cylinder(b, -16, -18, 0, 1, 1.4, 1.4, { segments: 20 }));
  b.with({ color: PALETTE.roofGold, pattern: PATTERN.metal, ink: 'dome' }, () => dome(b, -16, 1, -18, 1.4, { height: 1.1 }));
  b.with({ color: NEON_COLORS.pink, pattern: PATTERN.neon, ink: 'ring', edge: NEON.hue }, () => b.at(compose(translation(-11, 2.4, -18), rotationY(0.3)), () => b.at([1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1], () => torus(b, 2.2, 0.07, { segments: 40, sides: 6 }))));

  stage.put('sink', 'all', b.build(), { cull: false });

  // the Sphere: its own slot, so the shader knows its centre
  const s = new MeshBuilder({ ink: 'sphere' });
  s.with({ color: PALETTE.glassDark, pattern: PATTERN.screen, ink: 'ball', edge: SCREEN.globe }, () => blob(s, 0, 0, 0, 1.75, 1.5, 1.75, 32));
  stage.place('sink', 'sphere', s.build(), translation(15.5, 1.5, 0.5), { cull: false });

  // a shaft of light
  const beam = new MeshBuilder({ ink: 'beam' });
  beam.with({ color: PALETTE.beam, pattern: PATTERN.beam }, () => {
    const segs = 10, r0 = 0.12, r1 = 0.9, h = 26;
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2, a1 = ((i + 1) / segs) * Math.PI * 2;
      beam.quad([Math.cos(a1) * r0, 0, Math.sin(a1) * r0], [Math.cos(a0) * r0, 0, Math.sin(a0) * r0], [Math.cos(a0) * r1, h, Math.sin(a0) * r1], [Math.cos(a1) * r1, h, Math.sin(a1) * r1], { edge: [0, 0, 1, 1] });
    }
  });
  stage.place('air', 'beam', beam.build(), translation(0.6, 4.85, -1.3), { cull: false, ground: false, shines: false });
}
