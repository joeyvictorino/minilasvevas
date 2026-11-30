// Colours. Only palette colours appear in the diorama: a builder picks from here, never a hex of its own.
//
// They are the colours of an isometric city game of the late nineties, as Isometric NYC (Andy Coenen)
// uses them: neutral and a little muted, a warm grey street, tan stone and stucco, terracotta, deep
// greens, a strong blue for water, and glass in the real towers' own tints. The page reduces them
// further to a few levels with a dither (engine/shaders/composite.ts), so they are chosen well apart.

import type { ViewPalette } from '@/engine/api';

export const PALETTE = {
  ink: '#1e1a1c',
  paper: '#cdb383',
  white: '#f4f0e6',

  // ── the valley floor ──
  desert: '#cdb383', //      open desert: warm sand
  desertPale: '#d9c298', //  washes, dry lake
  desertDark: '#b3956a', //  the slab's earth, banks
  lot: '#c4b392', //         city ground between buildings: pale concrete and dust
  lotWarm: '#c2b08c',
  shrub: '#66783f', //       creosote, sage
  // ── mountains ──
  rock: '#a48d72', //        grey-brown limestone (the Spring Mountains, Frenchman Mountain)
  rockPale: '#bca586',
  rockRed: '#b26244', //     Aztec sandstone (Red Rock Canyon's Calico Hills)
  rockCream: '#d0b48a', //   ... and the cream bands in it
  rockViolet: '#8b7c8c', //  far ranges
  snow: '#f0f0ec',
  // ── green and water ──
  grass: '#6ea348', //       fairways and lawns
  grassDark: '#578f3c',
  leaf: '#4a9440',
  leafDark: '#2c6e33',
  palm: '#478c42',
  trunk: '#74563a',
  water: '#3e93d2', //       pools, the Bellagio lake
  waterDeep: '#2c6cb4',
  shallow: '#7cc3e6',
  foam: '#eef7ff',
  // ── roads and the airport ──
  asphalt: '#646369', //     streets: a warm grey
  asphaltDark: '#55545a', // freeways, runways
  concrete: '#b5afa1', //    aprons, plazas, sidewalks
  paint: '#f0ede2',
  paintYellow: '#e6c038',
  // ── walls ──
  stucco: '#d9c7a2', //      the default resort wall: cream
  stuccoWarm: '#cfb487', //  sand
  stuccoPink: '#d6a088', //  terracotta pink
  stuccoPeach: '#ddb585',
  stuccoWhite: '#e9e3d3',
  stuccoGrey: '#b8b3a8',
  stuccoBlue: '#a4b8cf',
  stuccoGold: '#d6b66c',
  stone: '#d2c6ae',
  stoneShade: '#bbb099',
  marble: '#e6e1d4',
  brick: '#ad543d',
  brickDark: '#8b4132',
  concreteDark: '#9a958b',
  // ── roofs ──
  roofTile: '#b55f3c', //    terracotta, sun-bleached
  roofTileDark: '#994c31',
  roofTan: '#c4a87d', //     concrete tile
  roofGrey: '#9e998f', //    flat commercial roofs
  roofWhite: '#d4d0c4',
  roofBlue: '#5575ad',
  roofGreen: '#4b9574',
  roofRed: '#b33d2d',
  roofGold: '#c5942c',
  // ── glass (curtain walls take their tint from here) ──
  glass: '#4c71b5',
  glassBlue: '#3c7cbd',
  glassTeal: '#3c9797',
  glassGreen: '#2c8c55', //  MGM's emerald
  glassGold: '#c5932c', //   Mandalay Bay, the Mirage that was
  glassBronze: '#965c36', // Wynn and Encore
  glassDark: '#384256', //   Luxor's black, Cosmopolitan
  glassRed: '#ad382e', //    Resorts World
  glassSky: '#6ca3d3',
  glassDay: '#30495f', //    what a plain window looks like by day
  // ── metal and trim ──
  metal: '#3c3b45',
  steel: '#7c858f',
  steelDark: '#535963',
  gold: '#cc9c28',
  // ── accents ──
  red: '#cb4735',
  redDark: '#9b382d',
  yellow: '#ecc43c',
  pink: '#e47ba4',
  purple: '#866bbc',
  blue: '#4c6db5',
  teal: '#37968e',
  orange: '#dc762d',
  // ── light ──
  lamp: '#ffd98a', //        a lit room
  lampCool: '#eaf2ff',
  sodium: '#ffb347', //      a street lamp
  star: '#fff6d8',
  beam: '#eef4ff',
} as const;

export type PaletteName = keyof typeof PALETTE;

/**
 * Neon. A sign is drawn in one of these; at night the shader lets it burn in exactly this colour, so
 * they are chosen strong. By day the same sign is the same colour dulled.
 */
export const NEON_COLORS = {
  red: '#ff3b3b',
  hotPink: '#ff3fa4',
  pink: '#ff7ac8',
  magenta: '#e23bff',
  purple: '#9a5cff',
  blue: '#3f8cff',
  cyan: '#35e0ff',
  teal: '#2fe6c0',
  green: '#4dff7a',
  lime: '#c8ff3d',
  yellow: '#ffe23d',
  amber: '#ffb02e',
  orange: '#ff7a2e',
  white: '#fff4dc',
  warm: '#ffd08a',
} as const;

export type NeonName = keyof typeof NEON_COLORS;

/** The colours the renderer's own patterns and page need. */
export const VIEW_PALETTE: ViewPalette = {
  paper: PALETTE.paper,
  ink: PALETTE.ink,
  sand: PALETTE.desert,
  dirt: PALETTE.desertDark,
  water: PALETTE.water,
  waterDeep: PALETTE.waterDeep,
  shallow: PALETTE.shallow,
  foam: PALETTE.foam,
  white: PALETTE.white,
  lamp: PALETTE.lamp,
  lampCool: PALETTE.lampCool,
  sodium: PALETTE.sodium,
  paint: PALETTE.paint,
  paintYellow: PALETTE.paintYellow,
  shrub: PALETTE.shrub,
  glassDay: PALETTE.glassDay,
  flowerA: PALETTE.pink,
  flowerB: PALETTE.yellow,
  star: PALETTE.star,
  beam: PALETTE.beam,
};
