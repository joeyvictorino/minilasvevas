// Colours. Only palette colours appear in the diorama: a model picks from here, never a hex of its own,
// which is what keeps forty buildings by different hands one drawing.
//
// The paper, ink, greens and the pastel walls are littlecity.io's palette (src/style/palette.ts, MIT,
// Derek Yao and contributors); the desert, the glass, the asphalt and the neon are new.

import type { ViewPalette } from '@/engine/api';

export const PALETTE = {
  ink: '#3a2f2a',
  paper: '#f2ede3',
  white: '#fdfaf3',

  // ── the valley floor ──
  desert: '#ead7ae', //      open desert: warm sand
  desertPale: '#f1e3c2', //  washes, dry lake
  desertDark: '#d9c093', //  the slab's earth, banks
  lot: '#e9dfcb', //         city ground between buildings: pale concrete and dust
  lotWarm: '#eadbc0',
  shrub: '#84946a', //       creosote, sage
  // ── mountains ──
  rock: '#c9b49a', //        grey-brown limestone (the Spring Mountains, Frenchman Mountain)
  rockPale: '#ddceb6',
  rockRed: '#d08a6a', //     Aztec sandstone (Red Rock Canyon's Calico Hills)
  rockCream: '#ecd8b8', //   ... and the cream bands in it
  rockViolet: '#b9a6b4', //  far ranges
  snow: '#f7f7f4',
  // ── green and water ──
  grass: '#b4d68c', //       fairways and lawns
  grassDark: '#9cc878',
  leaf: '#8fc572',
  leafDark: '#6aa860',
  palm: '#7fb86a',
  trunk: '#a17a55',
  water: '#8ed2e8', //       pools, the Bellagio lake
  waterDeep: '#5fb4dc',
  shallow: '#c9eef5',
  foam: '#f4fbff',
  // ── roads and the airport ──
  asphalt: '#bdb6ad', //     streets: a warm grey, lighter than life so the page stays a drawing
  asphaltDark: '#a9a39c', // freeways, runways
  concrete: '#e2dccf', //    aprons, plazas, sidewalks
  paint: '#f8f4e8',
  paintYellow: '#f0c84a',
  // ── walls ──
  stucco: '#f3e6cf', //      the default resort wall: cream
  stuccoWarm: '#f1d9b6', //  sand
  stuccoPink: '#f1c7b4', //  terracotta pink
  stuccoPeach: '#f6d2a6',
  stuccoWhite: '#faf5ea',
  stuccoGrey: '#ddd8d0',
  stuccoBlue: '#c4d4e6',
  stuccoGold: '#ecd08e',
  stone: '#efe6d6',
  stoneShade: '#d9cebb',
  marble: '#f8f5ef',
  brick: '#d48c6e',
  brickDark: '#b96b56',
  concreteDark: '#c9c3b8',
  // ── roofs ──
  roofTile: '#dd9a7c', //    terracotta, sun-bleached
  roofTileDark: '#cf8466',
  roofTan: '#e3c9a2', //     concrete tile
  roofGrey: '#cfcac2', //    flat commercial roofs
  roofWhite: '#ece8df',
  roofBlue: '#7d9ccf',
  roofGreen: '#7fbf9c',
  roofRed: '#d9604f',
  roofGold: '#e5b85a',
  // ── glass (curtain walls take their tint from here) ──
  glass: '#7b96cf',
  glassBlue: '#6f9fd0',
  glassTeal: '#69b7b4',
  glassGreen: '#5fae7c', //  MGM's emerald
  glassGold: '#e2b659', //   Mandalay Bay, the Mirage that was
  glassBronze: '#b8794f', // Wynn and Encore
  glassDark: '#57627a', //   Luxor's black, Cosmopolitan
  glassRed: '#c9584c', //    Resorts World
  glassSky: '#9fc4e6',
  glassDay: '#5d7896', //    what a plain window looks like by day
  // ── metal and trim ──
  metal: '#4b4a55',
  steel: '#9aa3ad',
  steelDark: '#6d7480',
  gold: '#e3b33f',
  // ── accents ──
  red: '#e56b58',
  redDark: '#bb5a4d',
  yellow: '#ffd96e',
  pink: '#f4a3bf',
  purple: '#a88fd6',
  blue: '#6d8ccf',
  teal: '#5ab6ae',
  orange: '#f0984e',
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
