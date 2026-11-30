// Adapted from littlecity.io by Derek Yao and contributors (MIT licence).
// https://github.com/yaoderek/littlecity.io  ·  original file: src/render/index.ts
//
// What is Derek Yao's: how a frame is made (everything drawn once into two targets by one material,
// the grounding picture from above, a composite that inks and grades the page, an overlay for
// light), the coplanar tie-break, the packed target for Direct3D, the quality levels, the line
// weight that answers to zoom.
// What is new for Mini Las Vegas: there is no town to rebuild, so the plans, structures, layers,
// ghost, fly mode and seasons are gone and geometry is simply put into named groups; the bloom
// chain; the city's light map; a sky that comes from the hour over Las Vegas (./api.ts, Sky); and a
// camera that can glide to a landmark.
//
//   pool.ts / poolmesh.ts   geometry: each group is ONE vertex pool and one draw call.
//   slots.ts                movement: anything that moves has a slot (a matrix and four params in a
//                           float texture).
//   shaders/surface.ts      the one material: stepped shading, patterns, hatching; writes colour +
//                           how it shines, and normal + ink id, in a single pass (two render targets).
//   shaders/composite.ts    the paper and its sky, ink lines, the grade, bloom, stars, paper grain.
//   camera.ts               pure maths, unit-tested.
//
// A frame is a handful of passes whatever the diorama holds: (when stale) the grounding picture;
// paper + groups into the two-target buffer; (optionally) a half-resolution ink mask; the bloom
// chain, at night; the composite to the canvas; and the overlay (shafts of light, mist).

import * as THREE from 'three';
import type { DioramaView, Group, Rgb, Sky, SlotHandle, ViewOptions, ViewStats } from './api';
import {
  CAMERA_FAR,
  CAMERA_NEAR,
  clampPose,
  easePose,
  frameOf,
  lerpPose,
  panPose,
  pixelsPerUnit,
  project,
  rayAt,
  samePose,
  turnBetween,
  twistPose,
  zoomPose,
  type CameraFrame,
  type CameraPose,
} from './camera';
import { LOOK } from './look';
import type { Vec3 } from './mat4';
import { isAirMesh, parseColor } from './mesh';
import { packOutputs, unpackFragment, usesDirect3D } from './packed';
import { PoolMesh } from './poolmesh';
import { qualityLevels, type Quality } from './quality';
import { bloomDown, bloomPrefilter, bloomUp, compositeFragment, paperFragment, screenVertex } from './shaders/composite';
import { heightFragment, heightVertex, shadeFragment } from './shaders/ground';
import { surfaceFragment, surfaceVertex } from './shaders/surface';
import { SLOT_AIR, SLOT_WIDTH, SlotTable } from './slots';

export type { DioramaView, Group, Sky, SlotHandle, ViewOptions, ViewStats } from './api';

/**
 * The coplanar tie-break (shaders/surface.ts): each ink id is drawn 0 to 23 of these nearer the eye,
 * in clip-space depth. One and a half steps of the 24-bit depth buffer: more than the rounding that
 * makes two surfaces in one plane fight, so of two such surfaces the same one wins every frame.
 */
const Z_STEP = 1.5 * (2 / 2 ** 24);
/** How far under the ground the sheet of paper lies (where the table's shadow falls). */
const PAPER_Y = -5;

const srgbToLinear = (c: number): number => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
function setSrgb(v: THREE.Vector3, hex: string): void {
  const [r, g, b] = parseColor(hex);
  v.set(r / 255, g / 255, b / 255);
}
function setLinear(v: THREE.Vector3, hex: string): void {
  const [r, g, b] = parseColor(hex);
  v.set(srgbToLinear(r / 255), srgbToLinear(g / 255), srgbToLinear(b / 255));
}
const set3 = (v: THREE.Vector3, c: Rgb | Vec3): THREE.Vector3 => v.set(c[0], c[1], c[2]);

/** True on phones: small screen and a coarse pointer. They bake the soft grounding shade smaller. */
function looksLikePhone(): boolean {
  const g = globalThis as { matchMedia?: (q: string) => { matches: boolean }; screen?: { width: number; height: number } };
  const coarse = g.matchMedia?.('(pointer: coarse)').matches ?? false;
  const small = Math.min(g.screen?.width ?? 4000, g.screen?.height ?? 4000) < 700;
  return coarse && small;
}

interface GroupEntry {
  pool: PoolMesh;
  ground: boolean;
}

export function createView(canvas: HTMLCanvasElement, opts: ViewOptions): DioramaView {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: false,
    alpha: false,
    depth: true,
    stencil: false,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: opts.preserveDrawingBuffer ?? false,
  });
  const phone = looksLikePhone();
  // Pixel art: the page is drawn small, one pixel of it to a whole number of the screen's own, and the
  // browser shows it enlarged without smoothing. Everything after the scene (lines, bloom, the grade)
  // is then done at that size too, so a line is exactly one pixel of the drawing.
  const screenRatio = globalThis.devicePixelRatio || 1;
  const art = opts.pixel && opts.pixel > 0 ? Math.max(1, Math.round(opts.pixel * screenRatio)) : 0;
  if (art) canvas.style.imageRendering = 'pixelated';
  const fixedQuality = art > 0 || opts.pixelRatio !== undefined || opts.ink === 'full' || opts.ink === 'half';
  const levels: Quality[] = art
    ? [{ pixelRatio: screenRatio / art, superSample: 1, halfInk: false }]
    : fixedQuality
    ? (() => {
        const pr = opts.pixelRatio ?? Math.min(globalThis.devicePixelRatio ?? 1, 2);
        const half = opts.ink === 'half';
        // The drawing is made at 2 device pixels per CSS pixel at least and averaged down: that is
        // what makes the colour edges under the ink smooth. Half-resolution ink skips it.
        return [{ pixelRatio: pr, superSample: half || pr >= 1.5 ? 1 : 2, halfInk: half } as Quality];
      })()
    : qualityLevels(globalThis.devicePixelRatio ?? 1);
  let level = 0;
  let pixelRatio = levels[0]!.pixelRatio;
  let superSample = levels[0]!.superSample;
  let halfInk = levels[0]!.halfInk;
  renderer.setPixelRatio(pixelRatio);
  renderer.autoClear = false;
  renderer.setClearColor(0x000000, 0);
  renderer.info.autoReset = false;

  let width = Math.max(1, canvas.clientWidth || canvas.width || 1);
  let height = Math.max(1, canvas.clientHeight || canvas.height || 1);
  const limits = opts.limits;
  const ground = opts.ground;

  // ── render targets ───────────────────────────────────────────────────────
  // Where the browser draws through Direct3D the scene goes into one packed target, split afterwards
  // into the two below (./packed.ts says why).
  const packed = opts.packed ?? usesDirect3D(renderer.getContext());
  const gpuName = ((): string => {
    const gl = renderer.getContext();
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    return String((info && gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) ?? '');
  })();
  const sceneOut = new THREE.WebGLRenderTarget(4, 4, {
    count: 2,
    type: THREE.UnsignedByteType,
    format: THREE.RGBAFormat,
    minFilter: THREE.NearestFilter,
    magFilter: THREE.NearestFilter,
    generateMipmaps: false,
    depthBuffer: !packed,
    stencilBuffer: false,
    colorSpace: THREE.NoColorSpace,
  });
  const sceneDepth = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
  sceneOut.textures[0]!.minFilter = sceneOut.textures[0]!.magFilter = THREE.LinearFilter; // averages the super-sampled colour down
  let sceneDraw = sceneOut;
  if (packed) {
    sceneDraw = new THREE.WebGLRenderTarget(4, 4, {
      type: THREE.UnsignedShortType,
      format: THREE.RGBAIntegerFormat,
      internalFormat: 'RGBA16UI',
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      generateMipmaps: false,
      depthBuffer: true,
      stencilBuffer: false,
      colorSpace: THREE.NoColorSpace,
    });
  }
  sceneDraw.depthTexture = sceneDepth;
  const colorTex = sceneOut.textures[0]!;
  const idTex = sceneOut.textures[1]!;
  const scenePass = (fragment: string): string => (packed ? packOutputs(fragment) : fragment);

  /** The half-resolution ink mask: made the first time a level uses it. */
  let inkRT: THREE.WebGLRenderTarget | null = null;
  const inkTarget = (): THREE.WebGLRenderTarget => {
    if (inkRT) return inkRT;
    inkRT = new THREE.WebGLRenderTarget(4, 4, { type: THREE.UnsignedByteType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, generateMipmaps: false, colorSpace: THREE.NoColorSpace });
    compositeUniforms.tInk.value = inkRT.texture;
    return inkRT;
  };

  // Grounding: the diorama's heights from straight above, and the shade baked from them.
  const groundSize = phone ? 1024 : 2048;
  const heightRT = new THREE.WebGLRenderTarget(groundSize, groundSize, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: true, stencilBuffer: false, generateMipmaps: false });
  heightRT.depthTexture = new THREE.DepthTexture(groundSize, groundSize, THREE.UnsignedIntType);
  // The shade is soft, so it is baked at half the size.
  const shadeRT = new THREE.WebGLRenderTarget(groundSize / 2, groundSize / 2, { type: THREE.UnsignedByteType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, generateMipmaps: false, colorSpace: THREE.NoColorSpace });

  // Bloom: a chain of ever smaller targets, in half floats where the card can draw into them.
  const floatTargets = renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float');
  const BLOOM_LEVELS = phone ? 4 : 5;
  const bloomTarget = (): THREE.WebGLRenderTarget =>
    new THREE.WebGLRenderTarget(2, 2, { type: floatTargets ? THREE.HalfFloatType : THREE.UnsignedByteType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, generateMipmaps: false, colorSpace: THREE.NoColorSpace });
  const bloomDownRT: THREE.WebGLRenderTarget[] = [];
  const bloomUpRT: THREE.WebGLRenderTarget[] = [];
  for (let i = 0; i < BLOOM_LEVELS; i++) bloomDownRT.push(bloomTarget());
  for (let i = 0; i < BLOOM_LEVELS - 1; i++) bloomUpRT.push(bloomTarget());

  // ── data textures ────────────────────────────────────────────────────────
  const slots = new SlotTable();
  let slotGeneration = -1;
  let slotTex = new THREE.DataTexture(slots.data, SLOT_WIDTH, slots.rows, THREE.RGBAFormat, THREE.FloatType);
  // The pen's noise (shaders/composite.ts): a tiling cube of fixed random values, filtered.
  const noiseData = new Uint8Array(32 * 32 * 32 * 4);
  for (let i = 0, h = 0x2545f491; i < noiseData.length; i++) {
    h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
    h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
    noiseData[i] = (h ^ (h >>> 15)) & 255;
  }
  const noiseTex = new THREE.Data3DTexture(noiseData, 32, 32, 32);
  noiseTex.format = THREE.RGBAFormat;
  noiseTex.minFilter = noiseTex.magFilter = THREE.LinearFilter;
  noiseTex.wrapS = noiseTex.wrapT = noiseTex.wrapR = THREE.RepeatWrapping;
  noiseTex.unpackAlignment = 1;
  noiseTex.needsUpdate = true;
  // The city's light and the Sphere's map start empty: black, and all sea.
  const dataTexture = (data: Uint8Array, w: number, h: number, format: THREE.PixelFormat, wrapS: THREE.Wrapping): THREE.DataTexture => {
    const t = new THREE.DataTexture(data, w, h, format, THREE.UnsignedByteType);
    t.minFilter = t.magFilter = THREE.LinearFilter;
    t.wrapS = wrapS;
    t.wrapT = THREE.ClampToEdgeWrapping;
    t.colorSpace = THREE.NoColorSpace;
    t.unpackAlignment = 1;
    t.needsUpdate = true;
    return t;
  };
  let lightTex = dataTexture(new Uint8Array(4), 1, 1, THREE.RGBAFormat, THREE.ClampToEdgeWrapping);
  let earthTex = dataTexture(new Uint8Array(1), 1, 1, THREE.RedFormat, THREE.RepeatWrapping);

  // ── materials ────────────────────────────────────────────────────────────
  const v3 = (): { value: THREE.Vector3 } => ({ value: new THREE.Vector3() });
  const surfaceUniforms = {
    uSlots: { value: slotTex as THREE.Texture },
    uTime: { value: 0 },
    uSway: { value: 0 },
    uWind: { value: new THREE.Vector3(0.8, 0.6, 0.6) },
    uZStep: { value: Z_STEP },
    uZOrigin: v3(),
    uZAxis: v3(),
    uLight: { value: new THREE.Vector3(0.287, 0.82, 0.49) },
    uPx: { value: 1 },
    uCss: { value: 1 },
    uOutPx: { value: 1 },
    uCamRight: v3(),
    uCamUp: v3(),
    uPencil: { value: 1 },
    uHatch: { value: 0 },
    uHatchSpacing: { value: 5 },
    uNight: { value: 0 },
    uNeon: { value: 0.2 },
    uTraffic: { value: 0.5 },
    uInk: v3(),
    uSand: v3(),
    uDirt: v3(),
    uWater: v3(),
    uWaterDeep: v3(),
    uShallow: v3(),
    uFoam: v3(),
    uWaterKeep: { value: new THREE.Vector3(1, 1, 1) },
    uWhite: v3(),
    uLamp: v3(),
    uLampCool: v3(),
    uSodium: v3(),
    uPaint: v3(),
    uPaintYellow: v3(),
    uShrub: v3(),
    uGlassDay: v3(),
    uFlowerA: v3(),
    uFlowerB: v3(),
    tHeight: { value: heightRT.depthTexture as THREE.Texture },
    tShade: { value: shadeRT.texture as THREE.Texture },
    uMap: { value: new THREE.Vector4(ground.x0, ground.z0, 1 / ground.size, ground.top) },
    uMapRange: { value: ground.range },
    uGround: { value: 0 },
    uSlope: { value: 1.25 },
    uCast: { value: 0.5 },
    tLight: { value: lightTex as THREE.Texture },
    uLightAmt: { value: 0 },
    tEarth: { value: earthTex as THREE.Texture },
    // overlay only
    tDepth: { value: sceneDepth as THREE.Texture },
    uCanvas: { value: new THREE.Vector2(1, 1) },
    uBeam: v3(),
    uTint: v3(),
    uLift: v3(),
  };
  const surfaceMaterial = new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3,
    defines: art ? { PIXEL: 1 } : {},
    vertexShader: surfaceVertex,
    fragmentShader: scenePass(surfaceFragment),
    uniforms: surfaceUniforms,
  });
  const overlayMaterial = new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3,
    defines: art ? { OVERLAY: 1, PIXEL: 1 } : { OVERLAY: 1 },
    vertexShader: surfaceVertex,
    fragmentShader: surfaceFragment,
    uniforms: surfaceUniforms,
    transparent: true,
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.OneFactor,
    blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    depthTest: true,
    depthWrite: true,
  });
  const heightMaterial = new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexShader: heightVertex,
    fragmentShader: heightFragment,
    uniforms: { uSlots: surfaceUniforms.uSlots, uMap: surfaceUniforms.uMap, uMapRange: surfaceUniforms.uMapRange },
    side: THREE.DoubleSide,
    colorWrite: false,
  });
  const shadeUniforms = {
    tHeight: surfaceUniforms.tHeight,
    uMap: surfaceUniforms.uMap,
    uMapRange: surfaceUniforms.uMapRange,
    uToLight: { value: new THREE.Vector2(0.5, 0.86) },
  };
  const shadeMaterial = new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexShader: screenVertex,
    fragmentShader: shadeFragment,
    uniforms: shadeUniforms,
    depthTest: false,
    depthWrite: false,
  });
  const paperUniforms = {
    uPaper: v3(),
    uInk: v3(),
    uTint: v3(),
    uLift: v3(),
    uSkyTop: v3(),
    uSkyLow: v3(),
    uSkyAmt: { value: 0 },
    uCityGlow: v3(),
    uEye: v3(),
    uRight: v3(),
    uUp: v3(),
    uForward: v3(),
    uSlab: { value: new THREE.Vector4(opts.slab.cx, opts.slab.cz, opts.slab.halfX, opts.slab.halfZ) },
    uShadowY: { value: PAPER_Y },
    uShadow: { value: 0 },
    uOut: { value: new THREE.Vector2(1, 1) },
  };
  const paperMaterial = new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexShader: screenVertex,
    fragmentShader: scenePass(paperFragment),
    uniforms: paperUniforms,
    depthTest: false,
    depthWrite: false,
  });
  const compositeUniforms = {
    tColor: { value: colorTex as THREE.Texture },
    tId: { value: idTex as THREE.Texture },
    tDepth: { value: sceneDepth as THREE.Texture },
    tNoise: { value: noiseTex as THREE.Texture },
    tBloom: { value: bloomDownRT[0]!.texture as THREE.Texture },
    tInk: { value: null as THREE.Texture | null },
    uOut: { value: new THREE.Vector2(1, 1) },
    uPR: { value: 1 },
    uTime: { value: 0 },
    uEye: v3(),
    uRight: v3(),
    uUp: v3(),
    uForward: v3(),
    uNear: { value: CAMERA_NEAR },
    uCss: { value: 1 },
    uThick: { value: 1.5 },
    uInner: { value: 1 },
    uDepthRange: { value: CAMERA_FAR - CAMERA_NEAR },
    uDepthT: { value: 0.07 },
    uWeights: v3(),
    uSoft: { value: 0.45 },
    uWobble: { value: 1 },
    uPaperAmt: { value: 1 },
    uInk: v3(),
    uTint: v3(),
    uLift: v3(),
    uSat: { value: 1 },
    uShadeTint: v3(),
    uLightView: v3(),
    uChroma: { value: 1 },
    uContrast: { value: 1 },
    uStar: v3(),
    uStars: { value: 0 },
    uBloom: { value: 0 },
    uMoon: { value: 0.5 },
    uMoonUp: { value: 0 },
    uVignette: { value: 0 },
    uLevels: { value: 18 },
    uDither: { value: 1 },
    uOutline: { value: 0.4 },
    uRim: { value: 1 },
    uUpView: v3(),
  };
  const post = (fragment: string, uniforms: Record<string, THREE.IUniform>, defines: Record<string, number> = {}): THREE.RawShaderMaterial =>
    new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, defines, vertexShader: screenVertex, fragmentShader: fragment, uniforms, depthTest: false, depthWrite: false });
  const compositeDefines = (): Record<string, number> => (art ? { PIXEL: 1 } : halfInk ? { INK_TEX: 1 } : superSample > 1 ? { FINE_DEPTH: 1 } : {});
  const compositeMaterial = post(compositeFragment, compositeUniforms, compositeDefines());
  // The half-resolution ink mask shares the uniforms but has its own target size.
  const inkUniforms = { ...compositeUniforms, uOut: { value: new THREE.Vector2(1, 1) }, uPR: { value: 1 } };
  const inkMaterial = post(compositeFragment, inkUniforms, { INK_ONLY: 1 });
  const prefilterUniforms = { tColor: { value: colorTex as THREE.Texture }, uTexel: { value: new THREE.Vector2() } };
  const prefilterMaterial = post(bloomPrefilter, prefilterUniforms);
  const downUniforms = { tSrc: { value: null as THREE.Texture | null }, uTexel: { value: new THREE.Vector2() } };
  const downMaterial = post(bloomDown, downUniforms);
  const upUniforms = { tSrc: { value: null as THREE.Texture | null }, tAdd: { value: null as THREE.Texture | null }, uTexel: { value: new THREE.Vector2() }, uSpread: { value: 1 }, uOwn: { value: 1 } };
  const upMaterial = post(bloomUp, upUniforms);

  // ── scenes ───────────────────────────────────────────────────────────────
  const screenGeometry = new THREE.BufferGeometry();
  screenGeometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const screenMesh = (material: THREE.Material): THREE.Mesh => {
    const m = new THREE.Mesh(screenGeometry, material);
    m.frustumCulled = false;
    return m;
  };
  const scene = new THREE.Scene();
  const overlayScene = new THREE.Scene();
  const paperMesh = screenMesh(paperMaterial);
  paperMesh.renderOrder = -1;
  scene.add(paperMesh);
  const postMesh = screenMesh(compositeMaterial);
  const postScene = new THREE.Scene().add(postMesh);
  const inkScene = new THREE.Scene().add(screenMesh(inkMaterial));
  const shadeScene = new THREE.Scene().add(screenMesh(shadeMaterial));
  const prefilterScene = new THREE.Scene().add(screenMesh(prefilterMaterial));
  const downScene = new THREE.Scene().add(screenMesh(downMaterial));
  const upScene = new THREE.Scene().add(screenMesh(upMaterial));
  // Packed only: the pass that splits the scene's one target into the colour and the ink ids.
  const unpackUniforms = { tPacked: { value: sceneDraw.texture as THREE.Texture } };
  const unpackMaterial = packed ? post(unpackFragment, unpackUniforms) : null;
  const unpackScene = unpackMaterial ? new THREE.Scene().add(screenMesh(unpackMaterial)) : null;
  // The height pass ignores this camera's matrices (its shader maps the map square itself), but
  // Three.js still culls against it, so it looks straight down at the whole map from above.
  const mapCamera = new THREE.OrthographicCamera(-ground.size, ground.size, ground.size, -ground.size, 1, 400);
  mapCamera.position.set(ground.x0 + ground.size / 2, 200, ground.z0 + ground.size / 2);
  mapCamera.up.set(0, 0, -1);
  mapCamera.lookAt(ground.x0 + ground.size / 2, 0, ground.z0 + ground.size / 2);
  mapCamera.updateMatrixWorld(true);
  let groundStale = true;
  let shadeStale = true;
  const postCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, CAMERA_NEAR, CAMERA_FAR);
  camera.matrixAutoUpdate = false;

  // ── groups ───────────────────────────────────────────────────────────────
  const groups = new Map<string, GroupEntry>();
  const groupOf = (name: string, o: { cull?: boolean; ground?: boolean } = {}): GroupEntry => {
    let g = groups.get(name);
    if (!g) {
      const pool = new PoolMesh(surfaceMaterial, overlayMaterial, o.cull ?? true);
      scene.add(pool.mesh);
      overlayScene.add(pool.overlay);
      g = { pool, ground: o.ground ?? true };
      groups.set(name, g);
    }
    return g;
  };

  // ── camera ───────────────────────────────────────────────────────────────
  let goal: CameraPose = clampPose(opts.pose, limits);
  let shown: CameraPose = goal;
  let frame: CameraFrame = frameOf(shown, width, height);
  let lastSeconds: number | null = null;
  /** A glide under way: from where to where, when it began (page seconds) and how long it takes. */
  let glide: { from: CameraPose; to: CameraPose; start: number | null; seconds: number; lift: number } | null = null;

  const applyCamera = (): void => {
    frame = frameOf(shown, width, height);
    if (art) {
      // Pixel art: the camera stands on the drawing's own pixels. Without this the same wall is cut
      // into pixels a little differently in each frame of a slide, and its windows crawl.
      const across = Math.max(1, Math.round(width * pixelRatio));
      const one = (frame.halfW * 2) / across;
      const { right: r, up: u, eye: e } = frame;
      const a = e[0] * r[0] + e[1] * r[1] + e[2] * r[2], b = e[0] * u[0] + e[1] * u[1] + e[2] * u[2];
      const da = Math.round(a / one) * one - a, db = Math.round(b / one) * one - b;
      const move: Vec3 = [r[0] * da + u[0] * db, r[1] * da + u[1] * db, r[2] * da + u[2] * db];
      frame = { ...frame, eye: [e[0] + move[0], e[1] + move[1], e[2] + move[2]], target: [frame.target[0] + move[0], frame.target[1] + move[1], frame.target[2] + move[2]] };
    }
    camera.left = -frame.halfW;
    camera.right = frame.halfW;
    camera.top = frame.halfH;
    camera.bottom = -frame.halfH;
    camera.updateProjectionMatrix();
    const { right: r, up: u, forward: f, eye: e } = frame;
    // Camera looks down its own −Z: the columns are right, up, back.
    camera.matrix.set(r[0], u[0], -f[0], e[0], r[1], u[1], -f[1], e[1], r[2], u[2], -f[2], e[2], 0, 0, 0, 1);
    camera.matrixWorldNeedsUpdate = true;
    camera.updateMatrixWorld(true);
  };
  const steer = (next: CameraPose): void => {
    glide = null;
    goal = next;
  };

  const resizeTargets = (): void => {
    const w = Math.max(1, Math.round(width * pixelRatio));
    const h = Math.max(1, Math.round(height * pixelRatio));
    const sw = Math.max(1, Math.round(w * superSample)), sh = Math.max(1, Math.round(h * superSample));
    sceneOut.setSize(sw, sh);
    if (sceneDraw !== sceneOut) sceneDraw.setSize(sw, sh);
    if (halfInk) inkTarget().setSize(Math.max(1, w >> 1), Math.max(1, h >> 1));
    for (let i = 0; i < BLOOM_LEVELS; i++) {
      const bw = Math.max(2, w >> (i + 1)), bh = Math.max(2, h >> (i + 1));
      bloomDownRT[i]!.setSize(bw, bh);
      if (i < BLOOM_LEVELS - 1) bloomUpRT[i]!.setSize(bw, bh);
    }
  };
  /** Changes how sharp the page is drawn: the targets are resized, the composite recompiled if it must be. */
  const applyQuality = (q: Quality): void => {
    const shader = q.halfInk !== halfInk || q.superSample > 1 !== superSample > 1;
    pixelRatio = q.pixelRatio;
    superSample = q.superSample;
    halfInk = q.halfInk;
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(width, height, false);
    resizeTargets();
    if (shader) {
      compositeMaterial.defines = compositeDefines();
      compositeMaterial.needsUpdate = true;
    }
  };

  // ── colours that do not change with the hour ─────────────────────────────
  {
    const u = surfaceUniforms, p = opts.palette;
    setLinear(u.uInk.value, p.ink);
    setLinear(u.uSand.value, p.sand);
    setLinear(u.uDirt.value, p.dirt);
    setLinear(u.uWater.value, p.water);
    setLinear(u.uWaterDeep.value, p.waterDeep);
    setLinear(u.uShallow.value, p.shallow);
    setLinear(u.uFoam.value, p.foam);
    setLinear(u.uWhite.value, p.white);
    setLinear(u.uLamp.value, p.lamp);
    setLinear(u.uLampCool.value, p.lampCool);
    setLinear(u.uSodium.value, p.sodium);
    setLinear(u.uPaint.value, p.paint);
    setLinear(u.uPaintYellow.value, p.paintYellow);
    setLinear(u.uShrub.value, p.shrub);
    setLinear(u.uGlassDay.value, p.glassDay);
    setLinear(u.uFlowerA.value, p.flowerA);
    setLinear(u.uFlowerB.value, p.flowerB);
    setSrgb(u.uBeam.value, p.beam);
    setSrgb(paperUniforms.uPaper.value, p.paper);
    setSrgb(compositeUniforms.uStar.value, p.star);
  }

  applyCamera();
  resizeTargets();
  renderer.setSize(width, height, false);

  // The first frame's shaders are handed to the driver now and built in the background where it can
  // (KHR_parallel_shader_compile); nothing is drawn until they are done, so the page stays alive
  // meanwhile instead of freezing in its first frame. On Windows that is seconds.
  let started = false;
  const ready: Promise<void> = (async () => {
    const all = new THREE.Scene();
    for (const m of [surfaceMaterial, paperMaterial]) all.add(screenMesh(m));
    const was = renderer.getRenderTarget();
    renderer.setRenderTarget(sceneDraw);
    const jobs: Promise<unknown>[] = [renderer.compileAsync(all, camera)];
    renderer.setRenderTarget(was);
    const rest = new THREE.Scene();
    for (const m of [overlayMaterial, heightMaterial, shadeMaterial, compositeMaterial, prefilterMaterial, downMaterial, upMaterial, ...(unpackMaterial ? [unpackMaterial] : []), ...(halfInk ? [inkMaterial] : [])]) rest.add(screenMesh(m));
    jobs.push(renderer.compileAsync(rest, camera));
    await Promise.allSettled(jobs);
    started = true;
  })();

  let drawCalls = 0;
  let triangles = 0;
  /** Where the light last cast the grounding's shade from, to know when the sun has moved enough to cast it again. */
  const castFrom = new THREE.Vector2(9, 9);

  const view: DioramaView = {
    canvas,
    ready,

    group(name, o): Group {
      const g = groupOf(name, o);
      return {
        put(key, mesh, slot = 0) {
          g.pool.pool.put(key, 0, mesh, slot);
          if (g.ground && !isAirMesh(mesh)) groundStale = true;
        },
        remove(key) {
          if (g.pool.pool.remove(key) && g.ground) groundStale = true;
        },
        clear() {
          g.pool.pool.clear();
          if (g.ground) groundStale = true;
        },
        bound: (x, y, z, radius) => g.pool.bound(x, y, z, radius),
      };
    },
    slot(o): SlotHandle {
      let s = slots.alloc(o?.air ?? false);
      if (o?.air) slots.setKind(s, SLOT_AIR);
      return {
        get slot() {
          return s;
        },
        setMatrix(m) {
          if (s > 0) slots.setMatrix(s, m);
        },
        setParams(a, b, c, d) {
          if (s > 0) slots.setParams(s, a, b, c, d);
        },
        setVisible(v) {
          if (s > 0) slots.setVisible(s, v);
        },
        release() {
          if (s > 0) slots.release(s);
          s = 0;
        },
      };
    },
    setLightMap(data, w, h) {
      lightTex.dispose();
      lightTex = dataTexture(data, w, h, THREE.RGBAFormat, THREE.ClampToEdgeWrapping);
      surfaceUniforms.tLight.value = lightTex;
    },
    setEarth(data, w, h) {
      earthTex.dispose();
      earthTex = dataTexture(data, w, h, THREE.RedFormat, THREE.RepeatWrapping);
      surfaceUniforms.tEarth.value = earthTex;
    },
    groundChanged() {
      groundStale = true;
    },

    getCamera: () => ({ ...goal, target: [...goal.target] as [number, number, number] }),
    shownCamera: () => ({ ...shown, target: [...shown.target] as [number, number, number] }),
    setCamera(p) {
      glide = null;
      goal = clampPose({ yaw: p.yaw ?? goal.yaw, pitch: p.pitch ?? goal.pitch, zoom: p.zoom ?? goal.zoom, target: p.target ? [p.target[0], p.target[1], p.target[2]] : goal.target }, limits);
      // Setting a pose is a cut, not a glide: screenshots and "reset view" land at once.
      shown = goal;
      applyCamera();
    },
    glideTo(p, seconds) {
      const to = clampPose({ yaw: p.yaw ?? goal.yaw, pitch: p.pitch ?? goal.pitch, zoom: p.zoom ?? goal.zoom, target: p.target ? [p.target[0], p.target[1], p.target[2]] : goal.target }, limits);
      const from = shown;
      // How far it is, in screens: a short hop is a slide, a long way lifts off and comes back down.
      const span = 100 / Math.min(from.zoom, to.zoom);
      const far = Math.hypot(to.target[0] - from.target[0], to.target[2] - from.target[2]) / span;
      const turn = Math.abs(turnBetween(from.yaw, to.yaw)) / 90;
      const zoomed = Math.abs(Math.log(to.zoom / from.zoom));
      const time = seconds ?? Math.min(3.4, 1.1 + 0.55 * far + 0.35 * turn + 0.3 * zoomed);
      glide = { from, to, start: null, seconds: Math.max(0.01, time), lift: Math.min(0.45, Math.max(0, far - 0.6) * 0.22) };
      goal = to;
    },
    gliding: () => glide !== null,
    orbit(dYaw, dPitch) {
      steer(clampPose({ ...goal, yaw: goal.yaw + dYaw, pitch: goal.pitch + dPitch }, limits));
    },
    pan(dx, dy) {
      steer(panPose(goal, dx, dy, width, height, limits));
    },
    zoomBy(factor, x, y) {
      steer(zoomPose(goal, factor, width, height, limits, x, y));
    },
    twist(degrees, x, y) {
      steer(twistPose(goal, degrees, width, height, limits, x, y));
    },
    screenToRay: (x, y) => rayAt(frame, x, y, width, height),
    worldToScreen: (p: Vec3) => project(frame, p, width, height),
    scale: () => pixelsPerUnit(shown, width, height),

    quality: () => ({ level, levels: levels.map((q) => ({ ...q })) }),
    pixelSize: () => art,
    setQuality(next) {
      const to = Math.max(0, Math.min(levels.length - 1, Math.round(next)));
      if (to === level) return;
      level = to;
      applyQuality(levels[to]!);
    },
    gpu: () => gpuName,

    resize(w, h) {
      width = Math.max(1, w);
      height = Math.max(1, h);
      renderer.setSize(width, height, false);
      resizeTargets();
      applyCamera();
    },

    render(seconds, sky) {
      if (!started) return;
      const dt = lastSeconds === null ? 0 : Math.min(0.1, Math.max(0, seconds - lastSeconds));
      lastSeconds = seconds;
      if (glide) {
        glide.start ??= seconds;
        const t = Math.min(1, (seconds - glide.start) / glide.seconds);
        // Ease in and out: it leaves gently and lands gently.
        const e = t * t * t * (t * (t * 6 - 15) + 10);
        shown = lerpPose(glide.from, glide.to, e, glide.lift);
        if (t >= 1) {
          shown = glide.to;
          glide = null;
        }
        applyCamera();
      } else if (!samePose(shown, goal)) {
        shown = easePose(shown, goal, dt);
        applyCamera();
      }

      const css = pixelsPerUnit(shown, width, height);
      const targetPR = pixelRatio * superSample;
      const su = surfaceUniforms;
      su.uTime.value = seconds;
      su.uSway.value = LOOK.sway;
      // The wind: from the south-west, as it mostly is in the valley, wandering a little.
      const bearing = 0.9 + 0.5 * Math.sin(seconds * 0.021) + 0.25 * Math.sin(seconds * 0.057 + 1.3);
      su.uWind.value.set(Math.sin(bearing), -Math.cos(bearing), 0.55 + 0.25 * Math.sin(seconds * 0.11) + 0.15 * Math.sin(seconds * 0.37 + 2.0));
      su.uPx.value = css * targetPR;
      su.uCss.value = css;
      su.uOutPx.value = css * pixelRatio;
      su.uCamRight.value.set(...frame.right);
      su.uCamUp.value.set(...frame.up);
      su.uZOrigin.value.set(...frame.target);
      su.uZAxis.value.set(...frame.forward).multiplyScalar(2 / (CAMERA_FAR - CAMERA_NEAR));
      su.uPencil.value = LOOK.pencil;
      su.uHatch.value = LOOK.hatch;
      su.uHatchSpacing.value = LOOK.hatchSpacing;
      su.uNight.value = sky.night;
      su.uNeon.value = sky.neon;
      su.uTraffic.value = sky.traffic;
      su.uLightAmt.value = sky.cityLight * LOOK.cityLight;
      set3(su.uLight.value, sky.light);
      su.uCanvas.value.set(Math.round(width * pixelRatio), Math.round(height * pixelRatio));
      set3(su.uTint.value, sky.tint);
      set3(su.uLift.value, sky.lift);
      su.uGround.value = LOOK.ground;
      // A warm tint (dusk) multiplies blue water toward grey. Water is drawn with less red and green
      // by the same measure, so after the tint it is still blue: deeper, a little violet, not grey.
      const warm = Math.min(1, Math.max(0, (sky.tint[0] - sky.tint[2]) * 4));
      const low = Math.min(sky.tint[0], sky.tint[1], sky.tint[2]);
      const keep = (channel: number): number => 1 + warm * ((low / Math.max(1e-3, sky.tint[channel]!)) ** (LOOK.waterKeep * 2.2) - 1);
      su.uWaterKeep.value.set(keep(0) * sky.water, keep(1) * sky.water, keep(2) * sky.water);
      su.uSlope.value = sky.slope;
      su.uCast.value = sky.cast;

      const pu = paperUniforms;
      set3(pu.uInk.value, sky.ink);
      set3(pu.uTint.value, sky.tint);
      set3(pu.uLift.value, sky.lift);
      set3(pu.uSkyTop.value, sky.skyTop);
      set3(pu.uSkyLow.value, sky.skyLow);
      pu.uSkyAmt.value = sky.skyAmt;
      set3(pu.uCityGlow.value, sky.cityGlow);
      pu.uEye.value.set(...frame.eye);
      pu.uRight.value.set(frame.right[0] * frame.halfW, frame.right[1] * frame.halfW, frame.right[2] * frame.halfW);
      pu.uUp.value.set(frame.up[0] * frame.halfH, frame.up[1] * frame.halfH, frame.up[2] * frame.halfH);
      pu.uForward.value.set(...frame.forward);
      pu.uShadow.value = LOOK.slabShadow;
      pu.uOut.value.set(width, height);

      const near = Math.max(LOOK.inkFarPx + 1, LOOK.inkNearPx);
      const closeness = Math.min(1, Math.max(0, (css - LOOK.inkFarPx) / (near - LOOK.inkFarPx)));
      // Farther out than the "far" zoom (a phone showing the whole valley), lines keep thinning and
      // interior detail keeps fading, so a tower six pixels wide is a shape, not a blot.
      const beyond = Math.min(1, Math.max(0.3, css / Math.max(1, LOOK.inkFarPx)));
      const detail = (LOOK.inkDetailFar + (1 - LOOK.inkDetailFar) * closeness) * beyond;
      const cu = compositeUniforms;
      cu.uOut.value.set(Math.round(width * pixelRatio), Math.round(height * pixelRatio));
      cu.uPR.value = pixelRatio;
      cu.uTime.value = seconds;
      cu.uEye.value.copy(pu.uEye.value);
      cu.uRight.value.copy(pu.uRight.value);
      cu.uUp.value.copy(pu.uUp.value);
      cu.uForward.value.copy(pu.uForward.value);
      cu.uCss.value = css;
      // Line weight by zoom. Out at the overview every line is the thin far width. Coming in, the
      // outline grows toward inkWidth; the lines inside a shape follow it to the middle zooms and
      // then ease back to inkWidthInner, so a close-up is a pen drawing and not a sticker.
      const outline = (LOOK.inkWidthFar + (LOOK.inkWidth - LOOK.inkWidthFar) * closeness) * Math.max(0.7, beyond);
      const ease = Math.min(1, Math.max(0, (closeness - 0.25) / 0.6));
      const inner = outline + (Math.min(outline, LOOK.inkWidthInner) - outline) * ease * ease * (3 - 2 * ease);
      cu.uThick.value = outline;
      cu.uInner.value = inner / Math.max(1e-3, outline);
      cu.uDepthT.value = LOOK.inkDepth;
      cu.uWeights.value.set(LOOK.inkSilhouette, LOOK.inkSeam * detail, LOOK.inkCrease * detail);
      // The background's own lines: lighter than a landmark's, and fainter still from far off.
      cu.uSoft.value = LOOK.inkSoft * (0.55 + 0.45 * closeness);
      cu.uWobble.value = LOOK.wobble;
      cu.uPaperAmt.value = LOOK.paper;
      cu.uLevels.value = LOOK.levels;
      cu.uDither.value = LOOK.dither;
      cu.uOutline.value = LOOK.outline;
      cu.uRim.value = LOOK.rim;
      cu.uUpView.value.set(frame.right[1], frame.up[1], -frame.forward[1]);
      set3(cu.uInk.value, sky.ink);
      set3(cu.uTint.value, sky.tint);
      set3(cu.uLift.value, sky.lift);
      cu.uSat.value = sky.sat;
      set3(cu.uShadeTint.value, sky.shade);
      cu.uChroma.value = sky.chroma;
      cu.uContrast.value = sky.contrast;
      const L = sky.light;
      const dotL = (a: Vec3): number => a[0] * L[0] + a[1] * L[1] + a[2] * L[2];
      cu.uLightView.value.set(dotL(frame.right), dotL(frame.up), -dotL(frame.forward));
      cu.uStars.value = sky.stars;
      cu.uMoon.value = sky.moon;
      cu.uMoonUp.value = sky.moonUp;
      cu.uVignette.value = sky.vignette;
      const bloom = sky.bloom * LOOK.bloom;
      cu.uBloom.value = bloom;
      cu.uNear.value = CAMERA_NEAR;
      cu.uDepthRange.value = CAMERA_FAR - CAMERA_NEAR;
      if (halfInk && inkRT) {
        inkUniforms.uOut.value.set(inkRT.width, inkRT.height);
        inkUniforms.uPR.value = pixelRatio / 2;
      }

      if (slots.generation !== slotGeneration) {
        slotGeneration = slots.generation;
        slotTex.dispose();
        slotTex = new THREE.DataTexture(slots.data, SLOT_WIDTH, slots.rows, THREE.RGBAFormat, THREE.FloatType);
        surfaceUniforms.uSlots.value = slotTex;
        heightMaterial.uniforms.uSlots!.value = slotTex;
        slots.dirty = true;
      }
      if (slots.dirty) {
        slots.dirty = false;
        slotTex.needsUpdate = true;
      }
      let overlay = false;
      for (const g of groups.values()) {
        g.pool.sync();
        overlay ||= g.pool.overlay.visible;
      }

      renderer.info.reset();
      // Grounding: the height picture is redrawn when geometry changed, and the shade cast from it
      // again when the light has swung a couple of degrees. A still diorama under a still sun pays nothing.
      const lightGround = Math.hypot(L[0], L[2]) || 1;
      const toLightX = L[0] / lightGround, toLightZ = L[2] / lightGround;
      if (Math.hypot(toLightX - castFrom.x, toLightZ - castFrom.y) > 0.035) shadeStale = true;
      if (LOOK.ground > 0 && (groundStale || shadeStale)) {
        if (groundStale) {
          const shownNow: boolean[] = [];
          paperMesh.visible = false;
          for (const g of groups.values()) {
            shownNow.push(g.pool.mesh.visible);
            if (!g.ground) g.pool.mesh.visible = false;
          }
          scene.overrideMaterial = heightMaterial;
          renderer.setRenderTarget(heightRT);
          renderer.clear(true, true, false);
          renderer.render(scene, mapCamera);
          scene.overrideMaterial = null;
          paperMesh.visible = true;
          let i = 0;
          for (const g of groups.values()) g.pool.mesh.visible = shownNow[i++]!;
        }
        groundStale = false;
        shadeStale = false;
        castFrom.set(toLightX, toLightZ);
        shadeUniforms.uToLight.value.set(toLightX, toLightZ);
        renderer.setRenderTarget(shadeRT);
        renderer.render(shadeScene, postCamera);
      }

      renderer.setRenderTarget(sceneDraw);
      renderer.clear(true, true, false);
      renderer.render(scene, camera);
      if (unpackScene) {
        unpackUniforms.tPacked.value = sceneDraw.texture;
        renderer.setRenderTarget(sceneOut);
        renderer.render(unpackScene, postCamera);
      }
      if (halfInk) {
        renderer.setRenderTarget(inkTarget());
        renderer.render(inkScene, postCamera);
      }
      if (bloom > 0.004) {
        // Down: what shines, lifted out at half size, then halved again and again.
        prefilterUniforms.uTexel.value.set(1 / sceneOut.width, 1 / sceneOut.height);
        renderer.setRenderTarget(bloomDownRT[0]!);
        renderer.render(prefilterScene, postCamera);
        for (let i = 1; i < BLOOM_LEVELS; i++) {
          const src = bloomDownRT[i - 1]!;
          downUniforms.tSrc.value = src.texture;
          downUniforms.uTexel.value.set(1 / src.width, 1 / src.height);
          renderer.setRenderTarget(bloomDownRT[i]!);
          renderer.render(downScene, postCamera);
        }
        // Up: each level spread over the one above it and added to that level's own light.
        let coarse = bloomDownRT[BLOOM_LEVELS - 1]!;
        for (let i = BLOOM_LEVELS - 2; i >= 0; i--) {
          upUniforms.tSrc.value = coarse.texture;
          upUniforms.tAdd.value = bloomDownRT[i]!.texture;
          upUniforms.uTexel.value.set(1 / coarse.width, 1 / coarse.height);
          upUniforms.uSpread.value = 0.95;
          upUniforms.uOwn.value = i === 0 ? 0.7 : 0.6;
          renderer.setRenderTarget(bloomUpRT[i]!);
          renderer.render(upScene, postCamera);
          coarse = bloomUpRT[i]!;
        }
        cu.tBloom.value = coarse.texture;
      }
      renderer.setRenderTarget(null);
      renderer.render(postScene, postCamera);
      if (overlay) {
        renderer.clear(false, true, false);
        renderer.render(overlayScene, camera);
      }
      drawCalls = renderer.info.render.calls;
      triangles = renderer.info.render.triangles;
    },

    stats(): ViewStats {
      let vertices = 0;
      for (const g of groups.values()) vertices += g.pool.pool.count - g.pool.pool.garbage;
      return { drawCalls, triangles, vertices };
    },

    dispose() {
      for (const g of groups.values()) g.pool.dispose();
      groups.clear();
      heightRT.depthTexture?.dispose();
      heightRT.dispose();
      shadeRT.dispose();
      sceneDepth.dispose();
      sceneOut.dispose();
      if (sceneDraw !== sceneOut) sceneDraw.dispose();
      for (const t of [...bloomDownRT, ...bloomUpRT]) t.dispose();
      inkRT?.dispose();
      slotTex.dispose();
      noiseTex.dispose();
      lightTex.dispose();
      earthTex.dispose();
      screenGeometry.dispose();
      for (const m of [surfaceMaterial, overlayMaterial, paperMaterial, compositeMaterial, inkMaterial, heightMaterial, shadeMaterial, prefilterMaterial, downMaterial, upMaterial, ...(unpackMaterial ? [unpackMaterial] : [])]) m.dispose();
      renderer.dispose();
    },
  };
  // A handle for the measuring and picture-taking tools.
  (globalThis as { __view?: DioramaView; __renderer?: THREE.WebGLRenderer }).__view = view;
  (globalThis as { __renderer?: THREE.WebGLRenderer }).__renderer = renderer;
  return view;
}
