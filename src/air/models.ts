// Aircraft, as the diorama draws them: a few shapes (an airliner, a wide-body, a regional jet, a
// business jet, a light aircraft, a helicopter) in an airline's colours. They are toys on a table, not
// portraits: the colours are an airline's own two or three, with no logos.
//
// A model points its nose down +z, sits with its wheels on y = 0, and is about 1 unit long before it is
// scaled. Its right wing is therefore toward −x: green light there, red on the left, as on the real thing.

import { compose, rotationX, rotationY, scaling, translation } from '@/engine/mat4';
import { MeshBuilder, PATTERN, airborne, type MeshData } from '@/engine/mesh';
import { blob } from '@/vegas/kit/shapes';
import { PALETTE } from '@/vegas/palette';

export type AircraftKind = 'airliner' | 'widebody' | 'regional' | 'bizjet' | 'light' | 'helicopter';

export interface Livery {
  /** The fuselage. */
  body: string;
  /** The fin. */
  tail: string;
  /** Engines and a band of trim. */
  trim: string;
}

export const PLAIN: Livery = { body: '#f4f4f1', tail: '#7f93ad', trim: '#c9ced6' };

/** How long each kind is on the table (world units) when it is flying: icons, larger than life so they can be seen. */
export const FLYING_LENGTH: Record<AircraftKind, number> = { airliner: 0.9, widebody: 1.25, regional: 0.7, bizjet: 0.55, light: 0.42, helicopter: 0.44 };
/** And parked at a gate, where they must fit between their neighbours: nearly true to the map's scale. */
export const PARKED_LENGTH: Record<AircraftKind, number> = { airliner: 0.45, widebody: 0.7, regional: 0.34, bizjet: 0.24, light: 0.14, helicopter: 0.16 };

const WING = '#dfe2e6';

/**
 * An aircraft's mesh. `flying`: it is left out of the grounding picture (it throws no smear of shade
 * on the roofs it crosses) and shows its landing light.
 */
export function aircraftMesh(kind: AircraftKind, livery: Livery, length: number, ink: string, flying: boolean): MeshData {
  const b = new MeshBuilder({ ink });
  const pat = (p: number): number => (flying ? airborne(p) : p);
  const solid = pat(PATTERN.none), lamp = pat(PATTERN.glow);
  /** A point of light: `blink` gives it a beat of its own. */
  const light = (x: number, y: number, z: number, color: string, name: string, r = 0.012, blink = false): void => {
    b.with({ color, pattern: lamp, ink: name, edge: blink ? 208 : 207 }, () => blob(b, x, y, z, r, r, r, 6));
  };

  if (kind === 'helicopter') {
    // A tour helicopter: a glassy bubble, a boom, skids, and the blur of its rotor.
    b.at(compose(scaling(length), translation(0, 0.16, 0)), () => {
      b.with({ color: livery.body, pattern: solid, ink: 'body' }, () => blob(b, 0, 0.1, 0.1, 0.2, 0.19, 0.3, 10));
      b.with({ color: PALETTE.glassDark, pattern: solid, ink: 'glass' }, () => blob(b, 0, 0.11, 0.26, 0.16, 0.14, 0.17, 8));
      b.with({ color: livery.tail, pattern: solid, ink: 'boom' }, () => {
        b.at(rotationX(Math.PI / 2), () => b.at(translation(0, -0.55, -0.13), () => b.lathe([[0.02, 0], [0.045, 0.45]], { segments: 6, capBottom: true })));
        b.polygon([[0, 0.08, -0.52], [0, 0.3, -0.6], [0, 0.3, -0.5], [0, 0.14, -0.42]]);
        b.polygon([[0, 0.14, -0.42], [0, 0.3, -0.5], [0, 0.3, -0.6], [0, 0.08, -0.52]]);
      });
      b.with({ color: PALETTE.metal, pattern: solid, ink: 'skids' }, () => {
        for (const sx of [-0.15, 0.15]) b.box([sx - 0.012, -0.16, -0.12], [sx + 0.012, -0.14, 0.34]);
        b.box([-0.012, 0.27, 0.06], [0.012, 0.34, 0.09]);
      });
      // The rotor, turning too fast to see: a pale ring of blades.
      b.with({ color: '#8a8f99', pattern: solid, ink: 'rotor' }, () => {
        for (let i = 0; i < 3; i++) b.at(compose(translation(0, 0.34, 0.075), rotationY((i / 3) * Math.PI * 2)), () => b.box([-0.02, 0, 0], [0.02, 0.008, 0.52]));
      });
      light(0, 0.0, 0.35, '#ffffff', 'landing', 0.02);
      light(0, 0.33, -0.55, '#ff3b3b', 'beacon', 0.016, true);
    });
    return b.build();
  }

  // ── fixed wing ──
  const shape = {
    airliner: { r: 0.052, span: 0.47, sweep: 0.12, chord: 0.18, engines: 2, tailSpan: 0.17, fin: 0.16 },
    widebody: { r: 0.05, span: 0.47, sweep: 0.13, chord: 0.2, engines: 2, tailSpan: 0.17, fin: 0.15 },
    regional: { r: 0.048, span: 0.4, sweep: 0.1, chord: 0.15, engines: -2, tailSpan: 0.15, fin: 0.17 },
    bizjet: { r: 0.055, span: 0.42, sweep: 0.12, chord: 0.16, engines: -2, tailSpan: 0.16, fin: 0.19 },
    light: { r: 0.07, span: 0.62, sweep: 0, chord: 0.17, engines: 0, tailSpan: 0.2, fin: 0.17 },
  }[kind];
  const R = shape.r;
  const highWing = kind === 'light';
  const gear = R * 1.55;
  b.at(compose(scaling(length), translation(0, gear, 0)), () => {
    // The fuselage: a body of revolution from tail to nose.
    b.with({ color: livery.body, pattern: solid, ink: 'body' }, () =>
      b.at(rotationX(Math.PI / 2), () => b.lathe([[0.006, -0.5], [R * 0.55, -0.43], [R * 0.95, -0.27], [R, 0.28], [R * 0.86, 0.4], [R * 0.5, 0.47], [0, 0.5]], { segments: 8 })),
    );
    // A band of trim along the belly: the airline's second colour.
    b.with({ color: livery.trim, pattern: solid, ink: 'body' }, () => b.at(rotationX(Math.PI / 2), () => b.lathe([[R * 0.97, -0.26], [R * 1.012, -0.2], [R * 1.012, 0.2], [R * 0.9, 0.3]], { segments: 8, start: Math.PI * 0.15, sweep: Math.PI * 0.7 })));
    // The cockpit's glass.
    b.with({ color: PALETTE.glassDark, pattern: solid, ink: 'body' }, () => b.at(rotationX(Math.PI / 2), () => b.lathe([[R * 0.9, 0.385], [R * 0.72, 0.435]], { segments: 8, start: Math.PI * 1.22, sweep: Math.PI * 0.56 })));
    // Wings, swept back and tapered: one plank through the body.
    const wy = highWing ? R * 0.85 : -R * 0.45;
    const s = shape.span, sw = shape.sweep, c = shape.chord;
    b.with({ color: WING, pattern: solid, ink: 'wings' }, () =>
      b.extrude([[0, 0.06 + c * 0.5], [s, 0.06 - sw], [s, 0.06 - sw - c * 0.34], [0, 0.06 - c * 0.5], [-s, 0.06 - sw - c * 0.34], [-s, 0.06 - sw]], wy - 0.008, wy + 0.008),
    );
    // The tail: a stabiliser and a fin in the airline's colour.
    const ts = shape.tailSpan;
    const tailY = kind === 'regional' || kind === 'bizjet' ? R * 0.5 + shape.fin : R * 0.25;
    b.with({ color: WING, pattern: solid, ink: 'stab' }, () => b.extrude([[0, -0.36], [ts, -0.45], [ts, -0.49], [0, -0.46], [-ts, -0.49], [-ts, -0.45]], tailY - 0.006, tailY + 0.006));
    b.with({ color: livery.tail, pattern: solid, ink: 'fin' }, () => {
      const f = shape.fin, base = R * 0.6;
      const pts: [number, number, number][] = [[0, base, -0.3], [0, base + f, -0.44], [0, base + f, -0.5], [0, base, -0.47]];
      b.polygon(pts);
      b.polygon([...pts].reverse());
    });
    // Engines: under the wings of an airliner, on the tail of a small jet; a propeller on a light aircraft.
    b.with({ color: livery.trim, pattern: solid, ink: 'engines' }, () => {
      if (shape.engines > 0) {
        for (const sx of [-1, 1]) b.at(compose(translation(sx * s * 0.36, wy - R * 0.5, 0.07), rotationX(Math.PI / 2)), () => b.lathe([[R * 0.36, -0.06], [R * 0.44, 0], [R * 0.4, 0.06]], { segments: 6, capTop: true, capBottom: true }));
      } else if (shape.engines < 0) {
        for (const sx of [-1, 1]) b.at(compose(translation(sx * R * 1.25, R * 0.45, -0.3), rotationX(Math.PI / 2)), () => b.lathe([[R * 0.3, -0.05], [R * 0.36, 0], [R * 0.32, 0.05]], { segments: 6, capTop: true, capBottom: true }));
      } else {
        b.box([-0.012, -0.11, 0.5], [0.012, 0.11, 0.508]);
      }
    });
    // Lights: red on the left wingtip, green on the right, white on the tail, a red beacon that
    // flashes on top, and, flying, the landing light an airliner comes in behind.
    light(s, wy, 0.06 - sw - c * 0.15, '#ff3b3b', 'port', 0.011);
    light(-s, wy, 0.06 - sw - c * 0.15, '#4dff7a', 'starboard', 0.011);
    light(0, R * 0.2, -0.5, '#fff4dc', 'tail', 0.01);
    light(0, R * 1.02, 0.02, '#ff3b3b', 'beacon', 0.011, true);
    if (flying) light(0, -R * 0.7, 0.3, '#ffffff', 'landing', 0.02);
  });
  return b.build();
}

/** A soft round shade to lay on the ground under something that flies (the overlay pass draws it). */
export function shadowMesh(ink: string): MeshData {
  const b = new MeshBuilder({ ink });
  b.with({ color: '#20222e', pattern: PATTERN.mist }, () => {
    const n = 14;
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2;
      b.tri([0, 0, 0], [Math.cos(a1), 0, Math.sin(a1)], [Math.cos(a0), 0, Math.sin(a0)]);
    }
  });
  return b.build();
}
