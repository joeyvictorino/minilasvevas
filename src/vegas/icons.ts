// The few shapes that a building outline pulled straight up cannot make.
//
// The city on the table is the supplied city model (src/vegas/buildings.ts), and a model of that kind
// knows one shape: an outline with a flat top. Most of Las Vegas is that. A handful of its best-known
// things are not, and the model has them as a block (the Luxor as a box 111 m tall, the High Roller
// as a solid wall, the Eiffel Tower as a slab, the Strat as a square pillar) or, being of 2021, not at
// all (Sphere). This file is that short list. Each entry takes the model's own building, keeps its
// place, its outline and its height, and gives it its real form, as plainly as the model itself:
//
//   luxor          the model's box, as the pyramid it is; and its beam of light
//   sphere         today's map's round outline, as a ball; all of it a screen
//   high-roller    the model's wall, as a wheel, turning
//   paris          the model's slab, as the tower that tapers
//   strat          the model's pillar, as a shaft and a pod
//   bellagio       nothing changed: the fountains playing on the lake in front of it
//   welcome-sign   not a building, so in no model: the sign, drawn larger than life
//
// `ICONS.on = false` leaves every one of them out and shows the model exactly as it was supplied.

import { FOUNTAIN_SHOW, fountainState, wheelAngle, type TableTime } from './shows';
import type { Sky } from '@/engine/api';
import { compose, rotationX, rotationY, rotationZ, scaling, translation, type Mat4Like, type Vec3 } from '@/engine/mat4';
import { MeshBuilder, NEON, NO_INK, PATTERN, SCREEN, type MeshData } from '@/engine/mesh';
import type { CityBuilding } from './buildings';
import { MAP, ringBounds, ringCentre } from './data/map';
import { facing, tall } from './geo';
import { text } from './kit/letters';
import { bar, blob, cylinder, plate, torus } from './kit/shapes';
import { NEON_COLORS, PALETTE } from './palette';
import type { PlacedSite } from './sites';

export const ICONS = {
  /** false: the supplied model and nothing else. */
  on: true,
};

export interface IconPart {
  /** Where it stands on the table. */
  setMatrix(m: Mat4Like): void;
  /** a: its lights (1 as the hour says, 0 off; above 1 brighter); b: a phase for whatever it animates. */
  setLights(a: number, b?: number): void;
  setVisible(visible: boolean): void;
}

export interface IconContext {
  site: PlacedSite;
  /** The model's buildings on this landmark's ground. */
  buildings: readonly CityBuilding[];
  /** Says that a building of the model is stood in for by a shape made here: it is then not raised. */
  replace(b: CityBuilding): void;
  /** A fresh builder whose ink groups belong to this landmark. Build in the table's own coordinates. */
  mesh(name: string): MeshBuilder;
  /** Puts a finished mesh on the table as part of the landmark (fixed). */
  add(mesh: MeshBuilder | MeshData): void;
  /** A piece that moves, or whose lights are its own: built about its own origin and stood at `matrix`. `air`: a shaft of light. */
  part(name: string, mesh: MeshBuilder | MeshData, matrix: Mat4Like, opts?: { air?: boolean; shines?: boolean }): IconPart;
  /** Called every frame with the page's running time in seconds, the hour's sky, and the time on the table. */
  animate(fn: (seconds: number, sky: Sky, time: TableTime) => void): void;
  /** A floodlight at a point of the table. */
  light(x: number, z: number, color: string, power: number): void;
  /** Where the landmark's name should go, if not over its tallest building. */
  crown?: [number, number, number];
}

type Icon = (ctx: IconContext) => void;

/** The largest of a landmark's buildings that passes a test. */
function pickBuilding(ctx: IconContext, test: (b: CityBuilding) => boolean): CityBuilding | null {
  let best: CityBuilding | null = null;
  for (const b of ctx.buildings) if (test(b) && (!best || b.area > best.area)) best = b;
  return best;
}

/** The direction of an outline's longest side, as an angle about the vertical (0 along +x). */
function longAxis(ring: readonly (readonly [number, number])[]): number {
  let best = 0, angle = 0;
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i]!, q = ring[(i + 1) % ring.length]!;
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (len > best) {
      best = len;
      angle = Math.atan2(q[1] - p[1], q[0] - p[0]);
    }
  }
  return angle;
}

const REGISTRY: Record<string, Icon> = {
  // ── Luxor: four faces of dark glass from the model's own square to a point at the model's own height
  luxor(ctx) {
    const box = pickBuilding(ctx, (b) => b.metres > 80 && b.area > 2);
    if (!box) return;
    ctx.replace(box);
    const [cx, cz] = box.centre;
    const top = tall(box.metres);
    const b = ctx.mesh('pyramid');
    const ring = box.ring, n = ring.length;
    b.with({ color: PALETTE.glassDark, pattern: PATTERN.curtain, ink: 'pyramid' }, () => {
      for (let i = 0; i < n; i++) {
        const p = ring[i]!, q = ring[(i + 1) % n]!;
        // (Both windings: whichever way the outline runs, one of them faces out.)
        b.tri([p[0], 0.012, p[1]], [q[0], 0.012, q[1]], [cx, top, cz]);
        b.tri([q[0], 0.012, q[1]], [p[0], 0.012, p[1]], [cx, top, cz]);
      }
    });
    // Its edges are lit: a line of light up each corner.
    b.with({ color: NEON_COLORS.white, pattern: PATTERN.neon, ink: 'pyramid', edge: NEON.sweep }, () => {
      for (const p of ring) bar(b, [cx + (p[0] - cx) * 1.005, 0.02, cz + (p[1] - cz) * 1.005], [cx, top + 0.005, cz], 0.006, { sides: 4 });
    });
    ctx.add(b);
    for (const p of ring) ctx.light(cx + (p[0] - cx) * 1.15, cz + (p[1] - cz) * 1.15, PALETTE.sodium, 0.6);
    // The Sky Beam: a shaft of light straight up from the point, lit at dusk and burning all night.
    const beam = ctx.mesh('beam');
    beam.with({ color: PALETTE.beam, pattern: PATTERN.beam }, () => {
      const segs = 10, r0 = 0.04, r1 = 0.42, len = 16;
      for (let i = 0; i < segs; i++) {
        const a0 = (i / segs) * Math.PI * 2, a1 = ((i + 1) / segs) * Math.PI * 2;
        beam.quad([Math.cos(a1) * r0, 0, Math.sin(a1) * r0], [Math.cos(a0) * r0, 0, Math.sin(a0) * r0], [Math.cos(a0) * r1, len, Math.sin(a0) * r1], [Math.cos(a1) * r1, len, Math.sin(a1) * r1], { edge: [0, 0, 1, 1] });
      }
    });
    const shaft = ctx.part('beam', beam, translation(cx, top, cz), { air: true });
    ctx.animate((t, sky) => shaft.setLights(sky.night > 0.25 ? 0.82 + 0.18 * Math.sin(t * 0.9) * Math.sin(t * 0.37) : 0));
    ctx.crown = [cx, top, cz];
  },

  // ── Sphere: the round outline of today's map, as a ball. The whole of it is a screen, day and night.
  sphere(ctx) {
    const round = pickBuilding(ctx, (b) => /Sphere/i.test(b.name) || (b.metres > 90 && b.metres < 130));
    if (round) ctx.replace(round);
    const [cx, cz] = round ? round.centre : [ctx.site.x, ctx.site.z];
    const bb = round ? ringBounds(round.ring) : null;
    // A ball is drawn round: its radius is the outline's, and it reaches the height the map gives.
    const R = bb ? (bb.maxX - bb.minX + bb.maxZ - bb.minZ) / 4 : 0.785;
    const top = tall(round ? round.metres : 112), cy = Math.max(R * 0.55, top - R);
    const base = ctx.mesh('base');
    base.with({ color: PALETTE.steel, pattern: PATTERN.metal, ink: 'ring' }, () => cylinder(base, cx, cz, 0.012, cy - Math.sqrt(Math.max(0, R * R - (R * 0.86) ** 2)) + 0.02, R * 0.88, R * 0.86, { segments: 32, capTop: false }));
    ctx.add(base);
    const ball = ctx.mesh('ball');
    ball.with({ color: PALETTE.glassDark, pattern: PATTERN.screen, ink: 'ball', edge: SCREEN.globe }, () => blob(ball, 0, 0, 0, R, R, R, 36));
    ctx.part('ball', ball, translation(cx, cy, cz));
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      ctx.light(cx + Math.cos(a) * R * 1.4, cz + Math.sin(a) * R * 1.4, i % 2 ? NEON_COLORS.blue : NEON_COLORS.cyan, 1.2);
    }
    ctx.crown = [cx, cy + R, cz];
  },

  // ── the High Roller: a wheel 158 m across where the model has a wall, standing along the same line and to the same height
  'high-roller'(ctx) {
    const slab = pickBuilding(ctx, (b) => b.metres > 140);
    if (!slab) return;
    ctx.replace(slab);
    const [cx, cz] = slab.centre;
    const R = 0.79, hub = Math.max(R + 0.08, tall(slab.metres) - R);
    // The wheel stands along the outline's long side: turned so that its own x axis lies along it.
    const turn = -longAxis(slab.ring);
    const stand = compose(translation(cx, 0, cz), rotationY(turn));
    const b = ctx.mesh('legs');
    b.at(stand, () => {
      b.with({ color: PALETTE.stuccoWhite, pattern: PATTERN.metal, ink: 'legs' }, () => {
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) bar(b, [sx * 0.5, 0, sz * 0.2], [0, hub, sz * 0.09], 0.022, { sides: 6, r1: 0.016 });
      });
      b.with({ color: PALETTE.steel, pattern: PATTERN.metal, ink: 'axle' }, () => b.at(compose(translation(0, hub, 0), rotationX(Math.PI / 2)), () => b.lathe([[0.05, -0.11], [0.06, -0.04], [0.06, 0.04], [0.05, 0.11]], { segments: 10, capTop: true, capBottom: true })));
    });
    ctx.add(b);
    const w = ctx.mesh('wheel');
    w.with({ color: PALETTE.stuccoWhite, pattern: PATTERN.metal, ink: 'rim' }, () => w.at(rotationX(Math.PI / 2), () => torus(w, R, 0.02, { segments: 56, sides: 6 })));
    // The rim's lights, which drift through the colours all night as the real one's do.
    w.with({ color: NEON_COLORS.magenta, pattern: PATTERN.neon, ink: 'rim', edge: NEON.hue }, () => {
      for (const z of [0.026, -0.026]) for (let i = 0; i < 56; i++) {
        const a0 = (i / 56) * Math.PI * 2, a1 = ((i + 1) / 56) * Math.PI * 2;
        bar(w, [Math.cos(a0) * R, Math.sin(a0) * R, z], [Math.cos(a1) * R, Math.sin(a1) * R, z], 0.008, { sides: 4 });
      }
    });
    // The cables that hold the rim to the hub: a few stand for all of them.
    w.with({ color: PALETTE.steel, pattern: PATTERN.metal, ink: 'cables' }, () => {
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2;
        bar(w, [0, 0, i % 2 ? 0.07 : -0.07], [Math.cos(a) * (R - 0.015), Math.sin(a) * (R - 0.015), 0], 0.004, { sides: 3, caps: false });
      }
    });
    // Twenty-eight cabins round the outside of the rim.
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2;
      w.with({ color: PALETTE.glassSky, pattern: PATTERN.glass, ink: `cabin${i}` }, () => blob(w, Math.cos(a) * (R + 0.05), Math.sin(a) * (R + 0.05), 0, 0.036, 0.033, 0.042, 8));
    }
    const at = (spin: number): number[] => compose(translation(cx, hub, cz), rotationY(turn), rotationZ(spin));
    const wheel = ctx.part('wheel', w, at(0));
    // It goes round at the real one's pace, once in half an hour. (Where the real wheel stands at any
    // minute is not known here: only its pace is true. While a visitor looks at another hour the clock
    // is still, and it turns on at the same pace.)
    ctx.animate((t, _sky, time) => wheel.setMatrix(at(wheelAngle(time.ms + (time.live ? 0 : t * 1000)))));
    ctx.light(cx, cz, NEON_COLORS.magenta, 1.0);
    ctx.crown = [cx, hub + R, cz];
  },

  // ── Paris: the Eiffel Tower's half-size copy, on the model's own outline and to its own height
  paris(ctx) {
    const slab = pickBuilding(ctx, (b) => /Eiffel/i.test(b.name) || (b.metres > 150 && b.area < 0.8));
    if (!slab) return;
    ctx.replace(slab);
    const [cx, cz] = slab.centre;
    const bb = ringBounds(slab.ring);
    const H = tall(slab.metres), half = Math.min(bb.maxX - bb.minX, bb.maxZ - bb.minZ) / 2;
    const d1 = H * 0.2, d2 = H * 0.42, d3 = H * 0.9;
    const b = ctx.mesh('eiffel');
    b.at(translation(cx, 0, cz), () => {
      b.with({ color: PALETTE.trunk, pattern: PATTERN.metal, ink: 'tower' }, () => {
        // Four legs leaning in to the first deck, with the open arch between them.
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) bar(b, [sx * half * 0.86, 0, sz * half * 0.86], [sx * half * 0.4, d1, sz * half * 0.4], half * 0.2, { sides: 4, r1: half * 0.15 });
        b.box([-half * 0.56, d1, -half * 0.56], [half * 0.56, d1 + 0.035, half * 0.56]);
        // Above it the four legs are one: a square shaft drawing in, with the second deck and the top one.
        b.at(rotationY(Math.PI / 4), () => {
          const s = Math.SQRT2;
          b.lathe([[half * 0.46 * s, d1 + 0.035], [half * 0.24 * s, d2]], { segments: 4, smooth: false });
          b.lathe([[half * 0.21 * s, d2 + 0.03], [half * 0.1 * s, H * 0.62], [half * 0.055 * s, d3]], { segments: 4, smooth: false });
        });
        b.box([-half * 0.3, d2, -half * 0.3], [half * 0.3, d2 + 0.03, half * 0.3]);
        b.box([-half * 0.09, d3, -half * 0.09], [half * 0.09, d3 + 0.04, half * 0.09]);
        bar(b, [0, d3 + 0.04, 0], [0, H, 0], 0.008, { sides: 4, r1: 0.003 });
      });
      // At night it sparkles: a line of lights up each corner.
      b.with({ color: NEON_COLORS.warm, pattern: PATTERN.neon, ink: 'tower', edge: NEON.twinkle }, () => {
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
          bar(b, [sx * half * 0.9, 0.02, sz * half * 0.9], [sx * half * 0.47, d1, sz * half * 0.47], 0.006, { sides: 4 });
          bar(b, [sx * half * 0.47, d1 + 0.035, sz * half * 0.47], [sx * half * 0.25, d2, sz * half * 0.25], 0.006, { sides: 4 });
          bar(b, [sx * half * 0.22, d2 + 0.03, sz * half * 0.22], [sx * half * 0.06, d3, sz * half * 0.06], 0.005, { sides: 4 });
        }
      });
    });
    ctx.add(b);
    ctx.light(cx, cz, NEON_COLORS.warm, 1.1);
    ctx.crown = [cx, H, cz];
  },

  // ── the Strat: a shaft on three legs, the pod, the mast, to the model's own 350 m
  strat(ctx) {
    const pillar = pickBuilding(ctx, (b) => b.metres > 250);
    if (!pillar) return;
    ctx.replace(pillar);
    const [cx, cz] = pillar.centre;
    const top = tall(pillar.metres), pod = top * 0.72;
    const b = ctx.mesh('tower');
    b.at(translation(cx, 0, cz), () => {
      b.with({ color: PALETTE.stoneShade, pattern: PATTERN.plaster, ink: 'shaft' }, () => {
        for (let i = 0; i < 3; i++) {
          b.at(rotationY((i / 3) * Math.PI * 2 + Math.PI / 6), () => {
            // A leg: wide and flat at the ground, drawn in to the shaft two fifths of the way up.
            b.quad([0.13, 0, 0.3], [-0.13, 0, 0.3], [-0.04, pod * 0.42, 0.055], [0.04, pod * 0.42, 0.055]);
            b.quad([-0.13, 0, 0.3], [-0.13, 0, 0.18], [-0.04, pod * 0.42, 0.012], [-0.04, pod * 0.42, 0.055]);
            b.quad([0.13, 0, 0.18], [0.13, 0, 0.3], [0.04, pod * 0.42, 0.055], [0.04, pod * 0.42, 0.012]);
            b.quad([-0.13, 0, 0.18], [0.13, 0, 0.18], [0.04, pod * 0.42, 0.012], [-0.04, pod * 0.42, 0.012]);
          });
        }
        b.lathe([[0.07, pod * 0.38], [0.06, pod * 0.7], [0.066, pod]], { segments: 10 });
        b.lathe([[0.066, pod - 0.09], [0.2, pod + 0.05]], { segments: 16 });
      });
      b.with({ color: PALETTE.glassTeal, pattern: PATTERN.curtain, ink: 'pod' }, () => b.lathe([[0.2, pod + 0.05], [0.215, pod + 0.25]], { segments: 16 }));
      b.with({ color: PALETTE.stuccoWhite, pattern: PATTERN.none, ink: 'decks' }, () => b.lathe([[0.215, pod + 0.25], [0.225, pod + 0.28], [0.13, pod + 0.37], [0.075, pod + 0.44]], { segments: 16, capTop: true }));
      b.with({ color: PALETTE.stuccoWhite, pattern: PATTERN.metal, ink: 'mast' }, () => b.lathe([[0.03, pod + 0.44], [0.02, top - 0.2], [0.006, top]], { segments: 6 }));
      b.with({ color: NEON_COLORS.red, pattern: PATTERN.glow, ink: 'beacon', edge: 208 }, () => b.box([-0.012, top, -0.012], [0.012, top + 0.025, 0.012]));
      // The rings of light round the pod, and a line up the shaft.
      b.with({ color: NEON_COLORS.purple, pattern: PATTERN.neon, ink: 'pod', edge: NEON.hue }, () => {
        for (const [y, r] of [[pod + 0.06, 0.207], [pod + 0.26, 0.222]] as const) b.at(translation(0, y, 0), () => torus(b, r, 0.007, { segments: 24, sides: 4 }));
      });
      b.with({ color: NEON_COLORS.white, pattern: PATTERN.neon, ink: 'shaft', edge: NEON.sweep }, () => {
        for (let i = 0; i < 3; i++) {
          const a = (i / 3) * Math.PI * 2 + Math.PI / 2;
          bar(b, [Math.cos(a) * 0.072, pod * 0.45, Math.sin(a) * 0.072], [Math.cos(a) * 0.068, pod - 0.1, Math.sin(a) * 0.068], 0.005, { sides: 4 });
        }
      });
    });
    ctx.add(b);
    ctx.light(cx, cz + 0.35, NEON_COLORS.purple, 1.2);
    ctx.light(cx, cz - 0.35, NEON_COLORS.warm, 0.8);
    ctx.crown = [cx, top, cz];
  },

  // ── Bellagio: the buildings are the model's. The fountains play on the lake in front of them.
  bellagio(ctx) {
    let lake: (typeof MAP.water)[number] | null = null;
    for (const w of MAP.water) if (/Fountains of Bellagio/i.test(w.name) && ctx.site.has(...ringCentre(w.ring)) && (!lake || w.ring.length > lake.ring.length)) lake = w;
    if (!lake) return;
    const lb = ringBounds(lake.ring);
    const cx = (lb.minX + lb.maxX) / 2, cz = (lb.minZ + lb.maxZ) / 2;
    // The lake is longer north to south: the jets stand in a line along it.
    const alongZ = lb.maxZ - lb.minZ > lb.maxX - lb.minX;
    const span = (alongZ ? lb.maxZ - lb.minZ : lb.maxX - lb.minX) * 0.72;
    const at = (t: number, across: number): [number, number] => (alongZ ? [cx + across, cz + t * span] : [cx + t * span, cz + across]);
    const jetMesh = (name: string, r: number): MeshData => {
      const m = ctx.mesh(name);
      // (One unit tall: the show stretches each jet to the height the music wants.)
      m.with({ color: PALETTE.foam, pattern: PATTERN.foam, inkId: NO_INK }, () => m.lathe([[r, 0], [r * 0.6, 0.75], [r * 0.9, 0.93], [0, 1]], { segments: 5 }));
      return m.build();
    };
    type Jet = { part: IconPart; x: number; z: number; kind: 'line' | 'ring' | 'shooter'; i: number };
    const jets: Jet[] = [];
    const LINE = 21, RING = 10, SHOOTERS = 4;
    for (let i = 0; i < LINE; i++) {
      const t = i / (LINE - 1) - 0.5;
      const [x, z] = at(t, 0.1 - t * t * 0.5);
      jets.push({ part: ctx.part('jet', jetMesh(`line${i}`, 0.012), translation(x, 0.02, z)), x, z, kind: 'line', i });
    }
    for (let i = 0; i < RING; i++) {
      const a = (i / RING) * Math.PI * 2;
      const [x, z] = at(Math.cos(a) * 0.16, -0.06 + Math.sin(a) * 0.16);
      jets.push({ part: ctx.part('jet', jetMesh(`ring${i}`, 0.013), translation(x, 0.02, z)), x, z, kind: 'ring', i });
    }
    for (let i = 0; i < SHOOTERS; i++) {
      const [x, z] = at((i - (SHOOTERS - 1) / 2) * 0.14, -0.06);
      jets.push({ part: ctx.part('jet', jetMesh(`shooter${i}`, 0.017), translation(x, 0.02, z)), x, z, kind: 'shooter', i });
    }
    ctx.animate((t, _sky, time) => {
      // The fountains play when the real ones do (shows.ts): a show of about four minutes, then the
      // lake lies still until the next. Looking at another hour, they play if that hour is one of theirs.
      const f = fountainState(time.clock);
      const playing = time.live ? f.playing : f.open;
      const show = time.live ? f.since : t % FOUNTAIN_SHOW;
      const on = playing ? Math.min(1, show / 3) * Math.min(1, Math.max(0, (FOUNTAIN_SHOW - 4 - show) / 3)) : 0;
      const mv = Math.floor(show / 17.5) % 3;
      for (const j of jets) {
        let hgt = 0;
        if (j.kind === 'line') {
          const wave = mv === 0 ? Math.sin(t * 1.7 - j.i * 0.42) : mv === 1 ? Math.sin(t * 2.3) * Math.cos(j.i * 0.55 + t * 0.6) : Math.sin(t * 1.2 + Math.abs(j.i - 10) * 0.5);
          hgt = 0.3 + 0.24 * wave;
        } else if (j.kind === 'ring') {
          hgt = mv === 1 ? 0.36 + 0.3 * Math.abs(Math.sin(t * 1.1 + j.i * 0.63)) : 0.2 + 0.2 * Math.sin(t * 1.9 + j.i * 1.05);
        } else {
          // The shooters: a held breath, then all the way up (140 m in life).
          const beat = Math.max(0, Math.sin(t * 0.72 + j.i * (mv === 2 ? 0.9 : 0)));
          hgt = mv === 0 ? 0 : tall(140) * beat ** 5;
        }
        hgt *= on;
        j.part.setVisible(hgt > 0.03);
        if (hgt > 0.03) j.part.setMatrix(compose(translation(j.x, 0.02, j.z), scaling(1, hgt, 1)));
      }
    });
  },

  // ── the Welcome sign: eight metres tall in life, and no building, so in no city model. Drawn about
  //    six times life so that it can be found and read.
  'welcome-sign'(ctx) {
    const SIZE = 0.5;
    const b = ctx.mesh('sign');
    // The board: a diamond pulled wide, its two ends cut square. (Built facing +z, then stood on its site.)
    const W = 0.56, H = 0.3, Y = 0.62, T = 0.035;
    const outline: [number, number][] = [[-W, Y], [-W * 0.72, Y + H * 0.55], [-W * 0.3, Y + H], [W * 0.3, Y + H], [W * 0.72, Y + H * 0.55], [W, Y], [W * 0.72, Y - H * 0.55], [W * 0.3, Y - H], [-W * 0.3, Y - H], [-W * 0.72, Y - H * 0.55]];
    const disc = (r: number): void => {
      for (let i = 0; i < 12; i++) {
        const a0 = (i / 12) * Math.PI * 2, a1 = ((i + 1) / 12) * Math.PI * 2;
        b.tri([0, 0, 0], [Math.cos(a0) * r, Math.sin(a0) * r, 0], [Math.cos(a1) * r, Math.sin(a1) * r, 0]);
      }
    };
    b.at(compose(translation(ctx.site.x, 0, ctx.site.z), rotationY(facing(180)), scaling(SIZE)), () => {
      b.with({ color: PALETTE.stuccoWhite, pattern: PATTERN.metal, ink: 'posts' }, () => {
        for (const sx of [-1, 1]) b.box([sx * 0.3 - 0.022, 0, -0.02], [sx * 0.3 + 0.022, Y - H * 0.6, 0.02], { skip: ['bottom'] });
      });
      b.with({ color: PALETTE.stuccoWhite, pattern: PATTERN.none, ink: 'board' }, () => plate(b, outline, -T, T));
      for (const face of [1, -1]) {
        b.at(rotationY(face > 0 ? 0 : Math.PI), () => {
          const z = T + 0.004;
          // The border: yellow bulbs chasing round the edge.
          b.with({ color: NEON_COLORS.yellow, pattern: PATTERN.neon, ink: 'board', edge: NEON.chase }, () => {
            for (let i = 0; i < outline.length; i++) {
              const p = outline[i]!, q = outline[(i + 1) % outline.length]!;
              bar(b, [p[0], p[1], z] as Vec3, [q[0], q[1], z] as Vec3, 0.011, { sides: 4 });
            }
          });
          if (face > 0) {
            // WELCOME: seven white discs, the silver dollars of the Silver State, a red letter on each.
            const letters = 'WELCOME';
            for (let i = 0; i < 7; i++) {
              const x = (i - 3) * 0.092, y = Y + H * 0.56;
              b.with({ color: PALETTE.white, pattern: PATTERN.none, ink: 'board' }, () => b.at(translation(x, y, z), () => disc(0.041)));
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
      // The star on top: eight points, red, outlined in white light, on a short mast.
      const starY = Y + H + 0.17;
      b.with({ color: PALETTE.stuccoWhite, pattern: PATTERN.metal, ink: 'posts' }, () => b.box([-0.012, Y + H, -0.012], [0.012, starY, 0.012]));
      const star: [number, number][] = [];
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2 + Math.PI / 2, r = i % 2 === 0 ? (i % 4 === 0 ? 0.15 : 0.1) : 0.045;
        star.push([Math.cos(a) * r, starY + Math.sin(a) * r]);
      }
      b.with({ color: NEON_COLORS.red, pattern: PATTERN.neon, ink: 'star', edge: NEON.breathe }, () => plate(b, star, -0.014, 0.014));
      b.with({ color: NEON_COLORS.white, pattern: PATTERN.neon, ink: 'star', edge: NEON.twinkle }, () => {
        for (const z of [0.02, -0.02]) for (let i = 0; i < 16; i++) {
          const p = star[i]!, q = star[(i + 1) % 16]!;
          bar(b, [p[0], p[1], z] as Vec3, [q[0], q[1], z] as Vec3, 0.006, { sides: 4 });
        }
      });
    });
    ctx.add(b);
    ctx.light(ctx.site.x, ctx.site.z + 0.15, NEON_COLORS.warm, 0.5);
    ctx.light(ctx.site.x, ctx.site.z - 0.15, NEON_COLORS.warm, 0.5);
    ctx.crown = [ctx.site.x, (0.62 + 0.3 + 0.32) * SIZE, ctx.site.z];
  },
};

/** What this file has for a landmark, if anything (and if the icons are on). */
export function iconsFor(id: string): Icon | undefined {
  return ICONS.on ? REGISTRY[id] : undefined;
}
