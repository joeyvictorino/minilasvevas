// The look of the page: ink, pencil, paper. The values and their meanings are littlecity.io's
// (src/style/look.ts, MIT, Derek Yao and contributors), retuned for a diorama whose buildings are a
// few world units across and which is seen from much further off as well as close.
//
// Every value is live: the renderer reads them each frame, so a tuning tool can change them.

export const LOOK = {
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
  inkSeam: 0.95,
  inkCrease: 0.8,
  /** Seams and creases fade to this share of their strength at the far overview. */
  inkDetailFar: 0.5,
  /** The strength of a line that lies wholly within the background (ground, roads, ordinary houses), up close. */
  inkSoft: 0.5,
  /** Depth jump (world units, after removing the surface's own slope) that counts as an edge. */
  inkDepth: 0.11,
  /** Static pen wobble: line position, weight variation and ink density variation. */
  wobble: 1,
  /** Pencil hatching in shade: strength, and stroke spacing in CSS pixels. */
  hatch: 0.55,
  hatchSpacing: 5.5,
  /** Pencil pattern marks (ticks, courses, tiles): overall strength. */
  pencil: 1,
  /** Paper grain strength. */
  paper: 1,
  /** Grounding: the contact tone, cover shade and cast shadow that sit pieces on the ground. 0 is off. */
  ground: 0.85,
  /** How much of its blue water keeps under a warm dusk tint (0 lets it go grey, 1 keeps its hue). */
  waterKeep: 1.1,
  /** Soft shadow of the floating table on the paper. */
  slabShadow: 0.17,
  /** Wind sway of palms and flags, world units at full strength. */
  sway: 0.09,
  /** How strongly everything that shines spreads over the page (times the hour's own amount). */
  bloom: 1,
  /** How much the city's own light shows on streets and walls at night. */
  cityLight: 1,
};

export type Look = typeof LOOK;
