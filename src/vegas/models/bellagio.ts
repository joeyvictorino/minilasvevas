// Bellagio, and the fountains in front of it.
//
// The tower stands on its real footprint (three wings, like a bird with its wings a little forward),
// facing east over the lake to the Strip. The lake itself is the map's (src/vegas/green.ts draws every
// sheet of water); this model puts the fountains in it and makes them dance: a long arc of jets that
// sways, a ring that pulses, and the tall shooters that go up some 140 metres in life.

import { compose, scaling, translation } from '@/engine/mat4';
import { PATTERN } from '@/engine/mesh';
import { ringBounds, ringCentre } from '../data/map';
import { tall } from '../geo';
import { band, canopy, frontOf, hall, hipRoof, jet, neonCrown, pad, palmRow, tower, wallName, walls } from '../kit/build';
import { cypress } from '../kit/plants';
import { cylinder, dome, rect } from '../kit/shapes';
import { defineLandmark } from '../landmark';
import { NEON_COLORS, PALETTE } from '../palette';

export default defineLandmark({
  id: 'bellagio',
  at: { lat: 36.1129, lon: -115.1765 },
  bearing: 90,
  claim: [[-3.1, -3.0, 1.85, 3.25]],
  build(ctx) {
    const b = ctx.mesh('bellagio');
    const H = tall(151);

    // ── the ground it stands on: gardens behind, a forecourt to the lake
    pad(b, rect(-0.7, 0.0, 4.9, 5.7), { ink: 'site', color: PALETTE.lotWarm });

    // ── the casino and its halls: low, tiled, round the tower's foot
    hall(b, [[-1.35, 0.25], [1.7, 0.25], [1.7, 1.28], [-1.35, 1.28]], tall(13), { color: PALETTE.stuccoWarm, ink: 'casino', roofColor: PALETTE.roofTile });
    hall(b, rect(1.02, -0.68, 0.7, 0.94), tall(19), { color: PALETTE.stucco, ink: 'theatre', roofColor: PALETTE.roofTileDark });
    hall(b, rect(-1.8, 0.3, 0.74, 1.8), tall(10), { color: PALETTE.concreteDark, ink: 'garage', pattern: PATTERN.windows });
    // The Conservatory's glass roof, behind the lobby.
    b.with({ color: PALETTE.glassTeal, pattern: PATTERN.glass, ink: 'conservatory' }, () => b.box([0.35, tall(13), 0.45], [0.95, tall(13) + 0.07, 0.95]));
    hipRoof(b, 0.65, 0.7, 0.66, 0.56, tall(13) + 0.07, 0.07, { ink: 'conservatory-roof', color: PALETTE.glassSky, pattern: PATTERN.glass, overhang: 0.01 });
    // The village on the lake's north shore: little tiled houses, each its own height.
    for (let i = 0; i < 4; i++) {
      const x = 1.55 + ctx.rand('vx', i) * 0.12, z = 1.45 + i * 0.36, w = 0.3 + ctx.rand('vw', i) * 0.08, d = 0.28, h = 0.16 + ctx.rand('vh', i) * 0.14;
      walls(b, rect(x, z, w, d), 0, h, { color: [PALETTE.stuccoPeach, PALETTE.stuccoPink, PALETTE.stuccoWarm, PALETTE.stucco][i]!, pattern: PATTERN.plaster, ink: `village${i}` });
      hipRoof(b, x, z, w, d, h, 0.07, { ink: `village${i}-roof` });
    }
    canopy(b, 0.2, 1.5, 0.7, 0.36, 0.14, { ink: 'porte', lit: PALETTE.lamp });

    // ── the tower, on its real outline
    const outline = ctx.footprint(/^Bellagio Las Vegas$/, { grow: 1.1 }) ?? [[-0.94, 0.22], [-0.83, 0.47], [-0.35, 0.25], [0.14, 0.14], [0.34, 0.15], [0.82, 0.25], [1.31, 0.46], [1.41, 0.22], [0.92, 0], [0.38, -0.12], [0.37, -1.14], [0.1, -1.15], [0.11, -0.12], [-0.44, 0]];
    tower(b, outline, H, { color: PALETTE.stucco, ink: 'tower', roofColor: PALETTE.roofTile, plant: false });
    // A white cornice under the roof, and a band where the tower meets its base.
    band(b, outline, H - 0.14, H - 0.02, { ink: 'cornice', out: 0.025 });
    band(b, outline, tall(13), tall(13) + 0.05, { ink: 'belt', out: 0.015 });
    // The cupola where the wings meet.
    const mid = ringCentre(outline);
    b.with({ color: PALETTE.stuccoWhite, pattern: PATTERN.plaster, ink: 'drum' }, () => cylinder(b, mid[0] + 0.05, 0.02, H + 0.02, H + 0.2, 0.15, 0.15, { segments: 12 }));
    b.with({ color: PALETTE.roofGreen, pattern: PATTERN.metal, ink: 'cupola' }, () => dome(b, mid[0] + 0.05, H + 0.2, 0.02, 0.16, { height: 0.14, segments: 12 }));
    // Its name in lights, high on the middle of the front, and a warm line of light under the cornice.
    wallName(b, 'BELLAGIO', { x: 0.24, y: H - 0.5, z: frontOf(outline, 0.24) + 0.03, width: 0.8, color: NEON_COLORS.warm, ink: 'tower' });
    // Floodlights at its foot: at night the whole front stands in warm light.
    for (const x of [-0.8, -0.2, 0.5, 1.1]) ctx.light(x, 1.0, PALETTE.lamp, 1.6);
    ctx.light(-2.1, -0.4, PALETTE.lamp, 1.2);
    neonCrown(b, outline, H - 0.15, { color: NEON_COLORS.warm, size: 0.014, ink: 'tower', out: 0.045 });

    // ── the Spa Tower, to the south
    const spa = ctx.footprint(/Bellagio Spa Tower/, { grow: 1.05 }) ?? rect(-2.16, -0.78, 1.2, 0.27);
    tower(b, spa, tall(119), { color: PALETTE.stucco, ink: 'spa', roofColor: PALETTE.roofTile });

    // ── pools among the gardens
    for (const [x, z, w, d] of [[-0.95, -0.55, 0.5, 0.26], [-1.25, -1.2, 0.36, 0.5], [-0.55, -1.25, 0.6, 0.22], [-2.45, -1.4, 0.44, 0.3]] as const) {
      b.with({ color: PALETTE.water, pattern: PATTERN.water, ink: 'pools', edge: 0.3 }, () => b.box([x - w / 2, 0.014, z - d / 2], [x + w / 2, 0.02, z + d / 2], { only: ['top'] }));
    }
    b.with({ color: PALETTE.grass, pattern: PATTERN.grass, ink: 'garden' }, () => b.box([-2.9, 0.014, -2.2], [0.0, 0.017, -0.35], { only: ['top'] }));

    // ── trees: cypress by the walls, palms along the lake and the drive
    for (let i = 0; i < 9; i++) {
      const m = ctx.mesh(`cypress${i}`);
      cypress(m, ctx.seed + i, 0.26);
      b.add(m, translation(-1.2 + i * 0.36, 0.014, 1.36));
    }
    palmRow(b, [-1.7, 3.12], [1.5, 3.12], 11, ctx.seed, 0.27);
    palmRow(b, [1.78, 1.35], [1.78, 3.0], 5, ctx.seed + 50, 0.25);
    ctx.add(b);

    // ── the fountains
    const lake = ctx.water(/Fountains of Bellagio/);
    const lb = lake ? ringBounds(lake) : { minX: -1.6, maxX: 1.5, minZ: 1.45, maxZ: 3.0 };
    const cx = (lb.minX + lb.maxX) / 2, cz = lb.minZ + (lb.maxZ - lb.minZ) * 0.56;
    // (One unit tall: the animation stretches each to the height the music wants.)
    const jetMesh = (name: string, r: number) => {
      const m = ctx.mesh(name);
      jet(m, r);
      return m.build();
    };
    type Jet = { part: ReturnType<typeof ctx.part>; x: number; z: number; kind: 'arc' | 'ring' | 'shooter'; i: number };
    const jets: Jet[] = [];
    const ARC = 23, RING = 12, SHOOTERS = 5;
    const span = (lb.maxX - lb.minX) * 0.8;
    for (let i = 0; i < ARC; i++) {
      const t = i / (ARC - 1) - 0.5;
      const x = cx + t * span, z = cz + 0.42 - t * t * 1.5;
      jets.push({ part: ctx.part('jet', jetMesh(`arc${i}`, 0.016), translation(x, 0.02, z)), x, z, kind: 'arc', i });
    }
    for (let i = 0; i < RING; i++) {
      const a = (i / RING) * Math.PI * 2;
      const x = cx + Math.cos(a) * 0.34, z = cz - 0.12 + Math.sin(a) * 0.22;
      jets.push({ part: ctx.part('jet', jetMesh(`ring${i}`, 0.018), translation(x, 0.02, z)), x, z, kind: 'ring', i });
    }
    for (let i = 0; i < SHOOTERS; i++) {
      const x = cx + (i - (SHOOTERS - 1) / 2) * 0.3, z = cz - 0.12;
      jets.push({ part: ctx.part('jet', jetMesh(`shooter${i}`, 0.024), translation(x, 0.02, z)), x, z, kind: 'shooter', i });
    }
    ctx.animate((t) => {
      // A show of about fifty seconds, then the lake lies still for a quarter of a minute.
      const show = t % 66;
      const on = Math.min(1, show / 3) * Math.min(1, Math.max(0, (52 - show) / 3));
      // Three movements, each taking over from the last.
      const mv = Math.floor(show / 17.5) % 3;
      for (const j of jets) {
        let h = 0;
        if (j.kind === 'arc') {
          const wave = mv === 0 ? Math.sin(t * 1.7 - j.i * 0.42) : mv === 1 ? Math.sin(t * 2.3) * Math.cos(j.i * 0.55 + t * 0.6) : Math.sin(t * 1.2 + Math.abs(j.i - 11) * 0.5);
          h = 0.42 + 0.34 * wave;
        } else if (j.kind === 'ring') {
          h = mv === 1 ? 0.5 + 0.45 * Math.abs(Math.sin(t * 1.1 + j.i * 0.5236)) : 0.3 + 0.3 * Math.sin(t * 1.9 + j.i * 1.05);
        } else {
          // The shooters: a held breath, then all the way up.
          const beat = Math.max(0, Math.sin(t * 0.72 + j.i * (mv === 2 ? 0.9 : 0)));
          h = mv === 0 ? 0 : tall(140) * beat ** 5;
        }
        h *= on;
        j.part.setVisible(h > 0.03);
        if (h > 0.03) j.part.setMatrix(compose(translation(j.x, 0.02, j.z), scaling(1, h, 1)));
      }
    });
  },
});
