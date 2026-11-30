// The view: the one object the app uses to put the diorama on a canvas. The shape follows
// littlecity.io's TownView (src/render/api.ts, MIT, Derek Yao and contributors), cut down to what a
// finished diorama needs: there is no town to edit, so there are no plans, no ghost and no stage;
// geometry is put into named groups once, things that move are given a slot, and each frame is
// drawn for a moment of the sky.

import type { CameraLimits, CameraPose } from './camera';
import type { Mat4Like, Vec3 } from './mat4';
import type { MeshData } from './mesh';
import type { GroundMap } from './shaders/ground';

export type Rgb = readonly [number, number, number];

/** What the hour says to the page (src/sky/grade.ts makes one from the sun's place over Las Vegas). */
export interface Sky {
  /** Unit vector from the ground toward the light the page is shaded by: the sun, or at night the moon. */
  light: Vec3;
  /** Multiplies faces turned to the light, and the bare paper (sRGB, 0–1 per channel). */
  tint: Rgb;
  /** Multiplies faces turned away from the light. */
  shade: Rgb;
  /** Added after the tint. */
  lift: Rgb;
  /** The ink line colour. */
  ink: Rgb;
  /** Saturation before the tint (keeps materials apart in hue under a strong tint). */
  chroma: number;
  /** A curve on brightness before the tint: above 1 keeps pale things up and drops mid-tones. */
  contrast: number;
  /** Colour saturation after the tint: 1 leaves it alone. */
  sat: number;
  /** Multiplies water alone. */
  water: number;
  /** Cast shadows: how steeply the light falls (the tangent of its height), and how dark they are. */
  slope: number;
  cast: number;
  /** 0 by day to 1 at night: rooms, lamps, street lights, headlights. Leads the darkness a little. */
  night: number;
  /** How hard the signs burn: a little even at noon, 1 from dusk on. */
  neon: number;
  /** 0 by day to 1 in full night. */
  stars: number;
  /** The wash on the paper: its colour at the top of the page and low on it, and how much of the paper it covers. */
  skyTop: Rgb;
  skyLow: Rgb;
  skyAmt: number;
  /** The city's glow on the paper round the table: colour times strength. */
  cityGlow: Rgb;
  /** How much what shines spreads over the page (0 at noon). */
  bloom: number;
  /** How much the city's own light shows on streets and walls (0 by day). */
  cityLight: number;
  /** How far the corners of the page fall away (0 by day). */
  vignette: number;
  /** The moon's age, 0 new to 0.5 full to 1 new again; and 0 to 1, whether it is drawn. */
  moon: number;
  moonUp: number;
  /** How busy the roads are, 0 to 1. */
  traffic: number;
}

/** The colours the patterns and the page need, as '#rrggbb'. */
export interface ViewPalette {
  paper: string;
  ink: string;
  sand: string;
  dirt: string;
  water: string;
  waterDeep: string;
  shallow: string;
  foam: string;
  white: string;
  lamp: string;
  lampCool: string;
  sodium: string;
  paint: string;
  paintYellow: string;
  shrub: string;
  glassDay: string;
  flowerA: string;
  flowerB: string;
  star: string;
  beam: string;
}

export interface ViewOptions {
  /** Where the camera may go. */
  limits: CameraLimits;
  /** The table's footprint (centre and half sizes, world x and z), for its shadow and glow on the paper. */
  slab: { cx: number; cz: number; halfX: number; halfZ: number };
  /** The square of map the grounding picture and the city's light map cover. */
  ground: GroundMap;
  palette: ViewPalette;
  pose: CameraPose;
  /** Device pixel ratio; given, the view keeps to it instead of choosing by how fast frames come. */
  pixelRatio?: number;
  /**
   * Pixel art: one pixel of the drawing is about this many CSS pixels across (a whole number of the
   * screen's own pixels), shown enlarged with no smoothing; the camera moves by whole pixels of it.
   * 0 or left out: the page is drawn smooth, at the screen's own sharpness.
   */
  pixel?: number;
  /** Where the ink lines are computed: 'full' at the canvas resolution, 'half' at half of it. Default: by quality level. */
  ink?: 'auto' | 'full' | 'half';
  /** Keep the drawing buffer readable (screenshots). Default false. */
  preserveDrawingBuffer?: boolean;
  /** Draw into one packed target (./packed.ts). Default: only where the browser draws through Direct3D. */
  packed?: boolean;
}

/** A named pool of geometry: one draw call. */
export interface Group {
  /** Adds or replaces a mesh. `slot` 0 (the default) is fixed in the world. */
  put(key: string, mesh: MeshData, slot?: number): void;
  remove(key: string): void;
  clear(): void;
  /**
   * Says where the group's geometry is on the table (a sphere holding it), for leaving it out when off
   * screen. Needed when its meshes are placed by slots: their own vertices are then in their own space.
   */
  bound(x: number, y: number, z: number, radius: number): void;
}

/** One thing that can move: a matrix and four free numbers, read by every vertex put with its slot. */
export interface SlotHandle {
  readonly slot: number;
  setMatrix(m: Mat4Like): void;
  /** a: its lights (1 as the hour says, 0 off); b: a phase; c: 0 to 1, lifted as under the pointer; d: free. */
  setParams(a: number, b?: number, c?: number, d?: number): void;
  setVisible(visible: boolean): void;
  release(): void;
}

export interface Ray {
  origin: Vec3;
  dir: Vec3;
}

export interface ViewStats {
  drawCalls: number;
  triangles: number;
  vertices: number;
}

export interface DioramaView {
  readonly canvas: HTMLCanvasElement;
  /** Resolves when the first frame's shaders are built (seconds, on Windows): nothing is drawn before. */
  readonly ready: Promise<void>;

  /**
   * A pool of geometry. `cull`: left out when off screen (give each landmark its own). `ground`: it
   * stands in the grounding picture (false for what flies).
   */
  group(name: string, opts?: { cull?: boolean; ground?: boolean }): Group;
  slot(opts?: { air?: boolean }): SlotHandle;
  /** The city's own light, baked by the caller: RGBA bytes over the ground map's square, row 0 at its north edge. */
  setLightMap(data: Uint8Array, width: number, height: number): void;
  /** The Sphere's world map: one byte per texel, land bright; row 0 at the south pole. */
  setEarth(data: Uint8Array, width: number, height: number): void;
  /** Call after the diorama's geometry is in: the grounding picture is drawn again. */
  groundChanged(): void;

  getCamera(): CameraPose;
  /** The pose on screen now (it eases toward the one set). */
  shownCamera(): CameraPose;
  /** Sets any part of the pose, at once (values are clamped). */
  setCamera(pose: Partial<CameraPose>): void;
  /** Glides to a pose over `seconds`; a long way lifts the camera in between. Any steering ends it. */
  glideTo(pose: Partial<CameraPose>, seconds?: number): void;
  /** True while a glide is under way. */
  gliding(): boolean;
  orbit(dYaw: number, dPitch: number): void;
  pan(dxPixels: number, dyPixels: number): void;
  zoomBy(factor: number, x?: number, y?: number): void;
  twist(degrees: number, x: number, y: number): void;
  screenToRay(x: number, y: number): Ray;
  worldToScreen(p: Vec3): [number, number];
  /** CSS pixels per world unit on screen now. */
  scale(): number;

  quality(): { level: number; levels: { pixelRatio: number; superSample: number; halfInk: boolean; rough?: true }[] };
  /** Pixel art: how many of the screen's own pixels one pixel of the drawing covers (0: it is not pixel art). */
  pixelSize(): number;
  setQuality(level: number): void;
  gpu(): string;

  resize(width: number, height: number): void;
  /** Draws one frame for a moment of the sky. `seconds` is the page's own running time. */
  render(seconds: number, sky: Sky): void;
  stats(): ViewStats;
  dispose(): void;
}
