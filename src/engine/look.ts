// The look of the page. The values and their meanings began as littlecity.io's (src/style/look.ts,
// MIT, Derek Yao and contributors): ink, pencil and paper. The page is now drawn as isometric pixel
// art in the manner of Isometric NYC (Andy Coenen), so the pencil's values are turned down to nothing
// and a few of pixel art's own are added. Setting `pixel` to 0 and the pencil's values back
// (wobble 1, hatch 0.55, pencil 1, paper 1) draws the ink-and-pencil page again.
//
// Every value is live: the renderer reads them each frame, so a tuning tool can change them.

export const LOOK = {
  /**
   * Pixel art: one pixel of the drawing is about this many CSS pixels across, and the page is shown
   * enlarged with no smoothing. 0 draws at the screen's own sharpness.
   */
  pixel: 2,
  /** Pixel art: the finished page is reduced to this many levels of each colour ... */
  levels: 18,
  /** ... with an ordered (Bayer) dither standing in for the shades between: 0 none, 1 full. */
  dither: 1,
  /** Pixel art: how much of the colour under an outline is left (an outline is that colour, darkened). */
  outline: 0.4,
  /** Pixel art: how strongly the pale line round the top of a roof is drawn (0 is none). */
  rim: 1,
  /**
   * Ink line width in CSS pixels. Up close an outline (one thing in front of another) is `inkWidth`
   * and the lines inside a shape (seams, creases) are `inkWidthInner`; at the far overview every
   * line is `inkWidthFar`.
   */
  inkWidth: 1.5,
  inkWidthInner: 0.85,
  inkWidthFar: 0.9,
  /** Screen pixels per world unit at which the line reaches each width. */
  inkNearPx: 64,
  inkFarPx: 9,
  /** How strongly each kind of edge is inked (0–1). Silhouettes are depth jumps. */
  inkSilhouette: 1,
  inkSeam: 0.8,
  inkCrease: 0.55,
  /** Seams and creases fade to this share of their strength at the far overview. */
  inkDetailFar: 0.3,
  /** The strength of a line that lies wholly within the background (ground, roads, ordinary houses), up close. */
  inkSoft: 0.42,
  /** Depth jump (world units, after removing the surface's own slope) that counts as an edge. */
  inkDepth: 0.11,
  /** Static pen wobble: line position, weight variation and ink density variation. */
  wobble: 0,
  /** Pencil hatching in shade: strength, and stroke spacing in CSS pixels. */
  hatch: 0,
  hatchSpacing: 5.5,
  /** Pencil pattern marks (ticks, courses, tiles): overall strength. */
  pencil: 0.8,
  /** Paper grain strength. */
  paper: 0,
  /** Grounding: the contact tone, cover shade and cast shadow that sit pieces on the ground. 0 is off. */
  ground: 1,
  /** How much of its blue water keeps under a warm dusk tint (0 lets it go grey, 1 keeps its hue). */
  waterKeep: 1.1,
  /** Soft shadow of the floating table on the paper. */
  slabShadow: 0,
  /** Wind sway of palms and flags, world units at full strength. */
  sway: 0.09,
  /** How strongly everything that shines spreads over the page (times the hour's own amount). */
  bloom: 1,
  /** How much the city's own light shows on streets and walls at night. */
  cityLight: 1,
};

export type Look = typeof LOOK;
