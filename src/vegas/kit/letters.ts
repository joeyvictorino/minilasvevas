// Lettering for signs: capitals and figures on a grid five dots wide and seven high, the way a
// marquee of bulbs spells them. A sign's name is geometry like everything else on the table, so it is
// inked, shaded and lit by the same hand; there are no textures.

import { compose, rotationY, translation } from '@/engine/mat4';
import type { MeshBuilder } from '@/engine/mesh';

const GLYPHS: Record<string, string[]> = {
  A: ['.###.', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  B: ['####.', '#...#', '#...#', '####.', '#...#', '#...#', '####.'],
  C: ['.###.', '#...#', '#....', '#....', '#....', '#...#', '.###.'],
  D: ['####.', '#...#', '#...#', '#...#', '#...#', '#...#', '####.'],
  E: ['#####', '#....', '#....', '####.', '#....', '#....', '#####'],
  F: ['#####', '#....', '#....', '####.', '#....', '#....', '#....'],
  G: ['.###.', '#...#', '#....', '#.###', '#...#', '#...#', '.###.'],
  H: ['#...#', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  I: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '#####'],
  J: ['..###', '...#.', '...#.', '...#.', '...#.', '#..#.', '.##..'],
  K: ['#...#', '#..#.', '#.#..', '##...', '#.#..', '#..#.', '#...#'],
  L: ['#....', '#....', '#....', '#....', '#....', '#....', '#####'],
  M: ['#...#', '##.##', '#.#.#', '#.#.#', '#...#', '#...#', '#...#'],
  N: ['#...#', '##..#', '#.#.#', '#..##', '#...#', '#...#', '#...#'],
  O: ['.###.', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  P: ['####.', '#...#', '#...#', '####.', '#....', '#....', '#....'],
  Q: ['.###.', '#...#', '#...#', '#...#', '#.#.#', '#..#.', '.##.#'],
  R: ['####.', '#...#', '#...#', '####.', '#.#..', '#..#.', '#...#'],
  S: ['.####', '#....', '#....', '.###.', '....#', '....#', '####.'],
  T: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '..#..'],
  U: ['#...#', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  V: ['#...#', '#...#', '#...#', '#...#', '#...#', '.#.#.', '..#..'],
  W: ['#...#', '#...#', '#...#', '#.#.#', '#.#.#', '##.##', '#...#'],
  X: ['#...#', '#...#', '.#.#.', '..#..', '.#.#.', '#...#', '#...#'],
  Y: ['#...#', '#...#', '.#.#.', '..#..', '..#..', '..#..', '..#..'],
  Z: ['#####', '....#', '...#.', '..#..', '.#...', '#....', '#####'],
  '0': ['.###.', '#...#', '#..##', '#.#.#', '##..#', '#...#', '.###.'],
  '1': ['..#..', '.##..', '..#..', '..#..', '..#..', '..#..', '.###.'],
  '2': ['.###.', '#...#', '....#', '...#.', '..#..', '.#...', '#####'],
  '3': ['####.', '....#', '....#', '.###.', '....#', '....#', '####.'],
  '4': ['...#.', '..##.', '.#.#.', '#..#.', '#####', '...#.', '...#.'],
  '5': ['#####', '#....', '####.', '....#', '....#', '#...#', '.###.'],
  '6': ['.###.', '#....', '#....', '####.', '#...#', '#...#', '.###.'],
  '7': ['#####', '....#', '...#.', '..#..', '..#..', '..#..', '..#..'],
  '8': ['.###.', '#...#', '#...#', '.###.', '#...#', '#...#', '.###.'],
  '9': ['.###.', '#...#', '#...#', '.####', '....#', '....#', '.###.'],
  '-': ['.....', '.....', '.....', '.###.', '.....', '.....', '.....'],
  '.': ['.....', '.....', '.....', '.....', '.....', '.##..', '.##..'],
  '!': ['..#..', '..#..', '..#..', '..#..', '..#..', '.....', '..#..'],
  '&': ['.##..', '#..#.', '#.#..', '.#...', '#.#.#', '#..#.', '.##.#'],
  "'": ['..#..', '..#..', '.#...', '.....', '.....', '.....', '.....'],
  '*': ['.....', '#.#.#', '.###.', '#####', '.###.', '#.#.#', '.....'],
};

/** How wide a line of lettering is, for a letter height of `size`. */
export function textWidth(str: string, size: number, spacing = 1): number {
  const cell = size / 7;
  return Math.max(0, str.length * (5 + spacing) - spacing) * cell;
}

export interface TextOptions {
  /** The middle of the line's foot. */
  x?: number;
  y?: number;
  z?: number;
  /** The height of a capital. */
  size: number;
  /** Cells between letters. Default 1. */
  spacing?: number;
  /** Each dot a separate bulb (a marquee) rather than strokes run together (painted or cut-out letters). */
  bulbs?: boolean;
  /** Turned about the vertical (radians): 0 faces +z. */
  turn?: number;
  /** Also on the back, reading the right way round from behind. */
  back?: boolean;
  /** How far the back's lettering stands behind the front's. */
  thickness?: number;
}

/**
 * A line of lettering standing upright and facing +z, drawn with the builder's current colour,
 * pattern and ink group (set them first: neon for a lit sign, a plain colour for a painted one, and
 * the SAME ink group as the board it is on, so the letters read by colour and are not each outlined).
 * Lower-case is written as capitals; a character with no glyph is a space.
 */
export function text(b: MeshBuilder, str: string, o: TextOptions): void {
  const cell = o.size / 7, spacing = o.spacing ?? 1;
  const width = textWidth(str, o.size, spacing);
  const gap = o.bulbs ? cell * 0.16 : 0;
  const draw = (mirror: number, z: number): void => {
    let cx = -width / 2;
    for (const ch of str.toUpperCase()) {
      const g = GLYPHS[ch];
      if (g) {
        for (let row = 0; row < 7; row++) {
          const line = g[row]!;
          const y0 = (6 - row) * cell + gap, y1 = (7 - row) * cell - gap;
          for (let col = 0; col < 5; col++) {
            if (line[col] !== '#') continue;
            // Strokes run together along a row; bulbs stay one to a dot.
            let end = col;
            if (!o.bulbs) while (end + 1 < 5 && line[end + 1] === '#') end++;
            const x0 = (cx + col * cell + gap) * mirror, x1 = (cx + (end + 1) * cell - gap) * mirror;
            const l = Math.min(x0, x1), r = Math.max(x0, x1);
            if (mirror > 0) b.quad([l, y0, z], [r, y0, z], [r, y1, z], [l, y1, z]);
            else b.quad([r, y0, z], [l, y0, z], [l, y1, z], [r, y1, z]);
            col = end;
          }
        }
      }
      cx += (5 + spacing) * cell;
    }
  };
  b.at(compose(translation(o.x ?? 0, o.y ?? 0, o.z ?? 0), rotationY(o.turn ?? 0)), () => {
    draw(1, 0);
    if (o.back) draw(-1, -(o.thickness ?? 0.02));
  });
}
