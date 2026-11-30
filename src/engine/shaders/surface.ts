// Adapted from littlecity.io by Derek Yao and contributors (MIT licence).
// https://github.com/yaoderek/littlecity.io  ·  original file: src/render/shaders/surface.ts
//
// What is Derek Yao's: the whole approach (one shader for every surface, stepped tones from the
// normal, pencil patterns drawn in world space, hatching laid on the surface, the grounding shade,
// two targets for the ink pass) and the code of the patterns up to 28, the hatching, the water and
// the shafts of light.
// What is new for Mini Las Vegas: the patterns from 29 up (neon, hotel windows, glass curtain walls,
// LED screens and the Sphere, roads with traffic, runways, the desert floor, city lots, flat roofs,
// shopfronts), the city's own light at night (a map of it baked from everything that shines, read
// here so signs light the street), and what the fourth channel means (below). Fly mode, the ghost
// preview, seasons and the map's edge are gone.
//
// What it does, in order:
//   vertex    slot matrix (things that move), wind sway, varyings
//   fragment  flat stepped shading from the sun or the moon (3–4 tones, shadows drifting cool), then
//             the surface's pattern, then pencil hatching in the shaded tones and the grounding
//             shade, then the city's light
//   outputs   location 0: colour (sRGB), and in alpha how the night treats it:
//                           0 … 0.5   lit by the city: it keeps this share (× 2) of its own colour
//                                     through the night grade
//                           0.5 … 1   it shines: it keeps all of its colour, and blooms by how far
//                                     above a half it is
//             location 1: view normal (xy) and the ink id (two bytes), which the composite pass
//                         turns into ink lines
//
// With OVERLAY defined it is the translucent pass drawn over the finished page: shafts of light and mist.
//
// Adding a pattern: give it an id in PATTERN (src/engine/mesh.ts), add a branch below, and a line to
// docs/ART.md.

export const NOISE = /* glsl */ `
float h1(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h1(i), h1(i + vec2(1.0, 0.0)), f.x), mix(h1(i + vec2(0.0, 1.0)), h1(i + vec2(1.0, 1.0)), f.x), f.y); }
`;

export const COLOR = /* glsl */ `
vec3 toLinear(vec3 c){ return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), c)); }
vec3 toSrgb(vec3 c){ c = max(c, vec3(0.0)); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c)); }
`;

/** The street grid the `lots` pattern draws, in world units: the city blocks are laid out on the same one (src/vegas/blocks.ts). */
export const LOT_GRID = { x: 1.6, z: 0.8 } as const;

export const surfaceVertex = /* glsl */ `
precision highp float;
precision highp int;
precision highp sampler2D;

in vec3 position;
in vec4 normal;   // xyz, and in w the sway (or, for roads and runways, where the vertex is across them)
in vec4 color;    // rgb (sRGB), pattern id / 255 in a
in vec2 ink;      // ink id, edge distance * 256
in float slot;    // 0 = fixed; otherwise a row of the slot table

uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;
uniform sampler2D uSlots;
uniform float uTime;
uniform float uSway;
uniform vec3 uWind;       // the way the wind blows over the ground (x, z), and how hard
uniform float uZStep;     // the coplanar tie-break: one level, in clip-space depth
uniform vec3 uZOrigin;    // depth, worked out near the numbers it works on: the camera's target ...
uniform vec3 uZAxis;      // ... and the way it looks, over half the depth range
uniform float uCss;       // CSS pixels per world unit

out vec3 vW;
out vec3 vN;
out vec3 vVN;
out vec3 vCol;
out float vEdge;
out float vAux;
flat out vec4 vParams;
flat out float vPat;
flat out vec2 vId;
flat out vec3 vOrigin;   // the slot's origin in the world (the Sphere's centre, a beam's foot)

${COLOR}

void main(){
  vec3 p = position;
  vec3 n = normal.xyz;
  vec4 params = vec4(1.0, 0.0, 0.0, 0.0);
  vOrigin = vec3(0.0);
  int s = int(slot + 0.5);
  if (s > 0) {
    ivec2 at = ivec2((s & 63) * 4, s >> 6);
    vec4 r0 = texelFetch(uSlots, at, 0);
    vec4 r1 = texelFetch(uSlots, at + ivec2(1, 0), 0);
    vec4 r2 = texelFetch(uSlots, at + ivec2(2, 0), 0);
    params = texelFetch(uSlots, at + ivec2(3, 0), 0);
    vOrigin = vec3(r0.w, r1.w, r2.w);
    p = vec3(dot(r0.xyz, position) + r0.w, dot(r1.xyz, position) + r1.w, dot(r2.xyz, position) + r2.w);
    n = vec3(dot(r0.xyz, n), dot(r1.xyz, n), dot(r2.xyz, n));
  }
  float pat = color.a * 255.0;
  // The AIRBORNE bit (mesh.ts) only matters to the grounding picture.
  if (pat > 127.5) pat -= 128.0;
  // Two passes share this shader and each draws its own triangles: the page (everything solid) and
  // OVERLAY (shafts of light and mist).
  bool haze = abs(pat - 27.0) < 0.5 || abs(pat - 28.0) < 0.5;
#if defined(OVERLAY)
  if (!haze) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
#else
  if (haze) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
#endif
  float len = length(n);
  n = len > 0.0 ? n / len : vec3(0.0, 1.0, 0.0);

  // Roads and runways carry a number of their own where other things carry their sway.
  bool paved = (pat > 32.5 && pat < 36.5) || abs(pat - 38.0) < 0.5 || abs(pat - 41.0) < 0.5;
  vAux = paved ? max(normal.w, 0.0) : 0.0;
  // A bulb (a glow surface with edge 207) never draws smaller than a couple of pixels: strings of
  // lights and aircraft beacons stay points of light from far off.
  if (abs(pat - 25.0) < 0.5 && abs(ink.y / 256.0 - 207.0) < 0.5) p += n * max(0.0, 1.7 / max(uCss, 1.0) - 0.03);
  // Wind: one field for everything, so a gust crosses the palms of a whole boulevard together.
  float sway = paved ? 0.0 : max(normal.w, 0.0);
  if (sway > 0.0) {
    float gust = 0.6 + 0.4 * sin(uTime * 0.31 + dot(p.xz, vec2(0.11, 0.07))) * sin(uTime * 0.13 - dot(p.xz, vec2(-0.05, 0.09)) + 1.7);
    vec2 w = uWind.xy * uWind.z * gust;
    float st = length(w);
    float ph = uTime * 2.1 + p.x * 0.9 + p.z * 1.3 + params.y;
    vec2 d = w * (0.55 + 0.45 * sin(ph)) + vec2(-w.y, w.x) * 0.25 * sin(ph * 1.7 + 1.3);
    p.xz += d * sway * uSway;
    p.y -= st * sway * uSway * 0.15 * (0.5 + 0.5 * sin(ph));
  }

  vW = p;
  vN = n;
  vVN = mat3(viewMatrix) * n;
  vCol = toLinear(color.rgb);
  vEdge = ink.y / 256.0;
  vParams = params;
  vPat = pat;
  float id = ink.x;
  vId = vec2(floor(id / 256.0), mod(id, 256.0)) / 255.0;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  // The same depth as the matrices give (the camera is orthographic), but measured from the target
  // rather than from the eye hundreds of units away, where a float's rounding is a whole step of the
  // depth buffer: two surfaces in one plane then come out equal, not a step apart one way or the other.
  gl_Position.z = dot(p - uZOrigin, uZAxis) * gl_Position.w;
  // Two surfaces in the same plane (a road laid on the ground, a sign flush with a wall) would
  // otherwise trade pixels as the view turns, and where their ink ids differ every traded pixel draws
  // a seam: a scribble that flickers over the face. Each ink id is nudged toward the eye by its own
  // few depth steps (view.ts, Z_STEP), so one of the two always wins, whichever way the camera looks.
  gl_Position.z -= floor(fract(id * 0.6180339) * 24.0) * uZStep * gl_Position.w;
}
`;

export const surfaceFragment = /* glsl */ `
precision highp float;
precision highp int;
precision highp sampler2D;

in vec3 vW;
in vec3 vN;
in vec3 vVN;
in vec3 vCol;
in float vEdge;
in float vAux;
flat in vec4 vParams;
flat in float vPat;
flat in vec2 vId;
flat in vec3 vOrigin;

uniform vec3 uLight;
uniform float uTime;
uniform float uPx;        // device pixels per world unit in the render target
uniform float uCss;       // CSS pixels per world unit
uniform float uOutPx;     // the screen's own pixels per world unit (the target may be drawn larger and averaged down)
uniform vec3 uCamRight;
uniform vec3 uCamUp;
uniform float uPencil;
uniform float uHatch;
uniform float uHatchSpacing;
uniform float uNight;     // 0 by day to 1 at night: rooms, lamps, street lights
uniform float uNeon;      // how hard the signs burn: a little by day, 1 at night
uniform float uTraffic;   // how busy the roads are, 0 to 1
// Palette colours the patterns need (linear).
uniform vec3 uInk;
uniform vec3 uSand;
uniform vec3 uDirt;
uniform vec3 uWater;
uniform vec3 uWaterDeep;
uniform vec3 uShallow;
uniform vec3 uFoam;
uniform vec3 uWaterKeep;  // multiplies the water: undoes most of a warm tint's pull toward grey
uniform vec3 uWhite;
uniform vec3 uLamp;       // a lit room
uniform vec3 uLampCool;   // ... a cooler one
uniform vec3 uSodium;     // a street lamp
uniform vec3 uPaint;      // road paint
uniform vec3 uPaintYellow;
uniform vec3 uShrub;      // creosote on the desert floor
uniform vec3 uGlassDay;   // a window by day
uniform vec3 uFlowerA;
uniform vec3 uFlowerB;
// Grounding (shaders/ground.ts): the diorama's heights seen from above, and the shade baked from them.
uniform sampler2D tHeight;
uniform sampler2D tShade;
uniform vec4 uMap;        // x0, z0, 1 / size, top
uniform float uMapRange;
uniform float uGround;    // strength of the whole effect
uniform float uSlope;     // how steeply the light falls: lower is a longer cast shadow
uniform float uCast;      // strength of the cast shadow
// The city's own light (view.ts, the light bake): what everything that shines throws on the ground round it.
uniform sampler2D tLight;
uniform float uLightAmt;  // 0 by day
// The Sphere's world map: land in red.
uniform sampler2D tEarth;

#if defined(OVERLAY)
uniform sampler2D tDepth;
uniform vec2 uCanvas;
uniform vec3 uBeam;
uniform vec3 uTint;
uniform vec3 uLift;
out vec4 oColor;
#else
layout(location = 0) out vec4 oColor;
layout(location = 1) out vec4 oId;
#endif

${NOISE}
${COLOR}

#define CSS uCss
#define PX uPx

vec2 mapUv(vec2 xz){ return (xz - uMap.xy) * uMap.z; }
float heightOver(vec2 xz){ return uMap.w - texture(tHeight, mapUv(xz)).x * uMapRange; }

// How much this point is grounded: 0 open, toward 1 in the deepest contact shade. The lookups are
// nudged by a slow noise, so the edge of the shade wanders like a pencilled one instead of being ruled.
float grounding(vec3 n){
  if (uGround <= 0.0) return 0.0;
#ifdef PIXEL
  vec2 xz = vW.xz;                       // a shadow's edge is ruled, not pencilled
#else
  vec2 xz = vW.xz + (vec2(n2(vW.xz * 1.1), n2(vW.xz * 1.1 + 9.0)) - 0.5) * 0.2;
#endif
  if (n.y > 0.5) {
    vec4 sh = texture(tShade, mapUv(xz));
    float contact = smoothstep(0.06, 0.45, sh.r) * 0.72;
#ifdef PIXEL
    contact *= 0.5;
    float thrown = step(uSlope, sh.g * 3.0) * uCast;      // a hard shadow, as a low-resolution game draws one
#else
    float thrown = smoothstep(uSlope - 0.1, uSlope + 0.1, sh.g * 3.0) * uCast;
#endif
    float cover = smoothstep(0.3, 0.8, heightOver(xz) - vW.y) * 0.8;        // under a canopy, an arch, a deck
    return max(max(contact, thrown), cover);
  }
  if (abs(n.y) < 0.5 && length(n.xz) > 0.1) {
    vec2 away = normalize(n.xz);
    float up = vW.y - heightOver(xz + away * 0.5);                           // height above the ground at the wall's foot
    float foot = (1.0 - smoothstep(0.0, 0.5, up)) * step(-0.08, up) * 0.7;
    float under = heightOver(vW.xz + away * 0.1) - vW.y;                     // just under an eave or a ledge
    float eave = (1.0 - smoothstep(0.04, 0.4, under)) * step(0.05, under) * 0.7;
    return max(foot, eave);
  }
  return 0.0;
}

// One layer of pencil strokes on a surface. p is a position in the surface's own plane (world
// units) and dir the direction the strokes run in that plane, so the strokes belong to the surface
// and do not slide over it when the view moves. Their spacing on the page still stays near
// uHatchSpacing at every zoom: each time the zoom doubles the spacing halves, and the new strokes
// fade in between the old ones, which stay exactly where they were.
float hatchLayer(vec2 p, vec2 dir, float seed){
  float lod = log2(max(CSS, 1.0) / 32.0);
  float o = floor(lod), fr = lod - o, scr = exp2(fr);
  vec2 q = p * (32.0 * exp2(o) / uHatchSpacing);          // in stroke spacings
  float hv = dot(q, vec2(-dir.y, dir.x)) + (mix(n2(q * 0.16 + seed), n2(q * 0.32 + seed), fr) - 0.5) * 1.1 / scr;
  float ha = dot(q, dir);
  float d = abs(fract(hv) - 0.5);
  float stroke = 1.0 - smoothstep(0.14 / scr, 0.36 / scr, d);
  float between = (1.0 - smoothstep(0.14 / scr, 0.36 / scr, 0.5 - d)) * smoothstep(0.1, 0.9, fr);
  // The pencil lifts here and there: patches of strokes, not a ruled screen.
  float lifted = mix(n2(vec2(hv * 0.9 + seed, ha * 0.2)), n2(vec2(hv * 1.8 + seed, ha * 0.4)), fr);
  return max(stroke, between) * smoothstep(0.3, 0.62, lifted);
}

// One layer of wave marks on the water: a short dash along r (level on the page) in a cell of the
// water C wide in the world, its centre moved by up to j. Only the cell the point is in is read.
float waveMarks(vec2 p, vec2 r, float C, float j, float seed, float lenA, float lenB, float taper,
                float wFreq, float wAmp, float wSpeed, float lifeSpeed, float keep, float w, float fw){
  vec2 id = floor(p / C);
  float rr = h1(id + seed);
  if (rr < keep) return 0.0;
  vec2 d = p - (id + 0.5) * C - (vec2(h1(id + seed + 1.7), h1(id + seed + 5.3)) - 0.5) * 2.0 * j;
  vec2 lp = vec2(dot(d, r), dot(d, vec2(-r.y, r.x)));
  float len = lenA + rr * lenB;
  float wav = sin(lp.x * wFreq + rr * 6.0 + uTime * wSpeed) * wAmp;
  float life = 0.5 + 0.5 * sin(uTime * lifeSpeed + rr * 40.0);
  return (1.0 - smoothstep(w - fw, w + fw, abs(lp.y - wav))) * smoothstep(len, len - taper, abs(lp.x)) * smoothstep(0.25, 0.7, life);
}

#ifdef PIXEL
// Pixel art: a mark is on or off, never half-lit, and one thinner than a pixel is drawn a pixel wide.
float lineAA(float d, float w){ return step(d, max(w, fwidth(d) * 0.55)); }
float band(float d, float w){ return step(abs(d), max(w, fwidth(d) * 0.55)); }
#else
float lineAA(float d, float w){ float fw = fwidth(d) * 1.2; return 1.0 - smoothstep(w - fw, w + fw, d); }
float band(float d, float w){ float fw = fwidth(d) * 1.2; return 1.0 - smoothstep(w - fw, w + fw, abs(d)); }
#endif
// Marks whose period shrinks to a couple of pixels fade out instead of turning to noise.
float fade(float period){ return clamp((period * PX - 2.5) / 4.0, 0.0, 1.0); }
// A box from lo to hi inside a cell (f from 0 to 1), with soft edges a pixel wide.
float boxAA(vec2 f, vec2 lo, vec2 hi){
#ifdef PIXEL
  vec2 hard = step(lo, f) * step(f, hi);
  return hard.x * hard.y;
#endif
  vec2 fw = fwidth(f) * 0.9 + 1e-5;
  vec2 a = smoothstep(lo - fw, lo + fw, f) * (1.0 - smoothstep(hi - fw, hi + fw, f));
  return a.x * a.y;
}
// World units per unit of a coordinate that varies smoothly over a surface.
float worldPer(float x){ return 1.0 / max(fwidth(x) * PX, 1e-5); }
// A point of light that never draws smaller than about a pixel: r is its radius in world units.
float lightDot(vec2 d, float r){
  float rr = max(r, 0.9 / PX);
  return (1.0 - smoothstep(rr * 0.35, rr, length(d))) * min(1.0, r / rr * 1.6);
}

// Earth: speckles and strata. Returns the toned colour; the pencil marks come back in pen.
vec3 earthLook(vec3 c, out float pen){
  vec2 p = vec2(vW.x + vW.z, vW.y) * vec2(2.4, 3.4); vec2 ci = floor(p); vec2 f = fract(p) - 0.5;
  float r = h1(ci);
  pen = lineAA(length(f - (vec2(h1(ci + 2.0), h1(ci + 9.0)) - 0.5) * 0.6), 0.07) * step(0.62, r) * 0.35 * fade(0.3);
  pen += lineAA(abs(fract(vW.y * 1.1 + sin((vW.x + vW.z) * 0.6) * 0.08) - 0.5), 0.012) * 0.25;
  return c * (0.97 + 0.06 * n2(vec2(vW.x + vW.z, vW.y * 3.0)));
}

// Rock. Everything is a function of the world position alone (no "along the wall" coordinate), so
// beds and cracks carry on unbroken round the curve of a ridge.
vec3 rockLook(vec3 c, bool top, out float pen){
  if (top) {
    // a flat of bare rock: blotchy, with a few wandering cracks
    vec2 p = vW.xz * 0.5;
    c *= 0.95 + 0.1 * n2(p * 1.3);
    float v = abs(fract(p.x * 0.7 + p.y * 0.45 + n2(p * 0.9) * 1.4) - 0.5);
    pen = lineAA(v, 0.012) * smoothstep(0.45, 0.7, n2(p * 0.5 + 7.0)) * 0.3 * fade(1.0);
    return c;
  }
  // Beds: tilted a few degrees, sagging a little, each of its own thickness and tone.
  float bed = vW.y * 1.25 + vW.x * 0.08 + vW.z * 0.05 + 0.4 * n2(vec2(vW.x + vW.z * 0.7, vW.y * 0.6) * 0.25);
  bed += 0.5 * n2(vec2(bed * 0.85, 3.7));
  float row = floor(bed), f = fract(bed);
  c *= 0.9 + 0.17 * h1(vec2(row, 5.0));
  c *= 1.0 - 0.06 * smoothstep(0.7, 1.0, f);                       // each bed darkens toward its underside
  c *= 0.97 + 0.06 * n2(vec2(vW.x * 0.8 + vW.z, vW.y * 2.0) * 0.8);
  float ax = (vW.x * 0.83 + vW.z * 0.61) * 0.5;                    // runs along any face
  float lifted = smoothstep(0.3, 0.5, n2(vec2(ax * 0.9 + row * 3.1, row * 1.7)));   // the pencil lifts along a bed line
  float line = lineAA(0.5 - abs(f - 0.5), 0.02) * lifted;
  // Cracks: three or four to a face, each wandering down part of it.
  float cx = ax * 0.72;
  float ci = floor(cx), cr = h1(vec2(ci, 9.0));
  float wob = (n2(vec2(vW.y * 0.8 + ci * 5.0, ci)) - 0.5) * 0.34 + (n2(vec2(vW.y * 3.0, ci * 3.0)) - 0.5) * 0.07 + (cr - 0.5) * 0.3;
  float d = abs(fract(cx) - 0.5 - wob) / 0.72;
  float fwc = fwidth(cx) / 0.72 * 1.2 + 1e-4;                      // from the unbroken coordinate: no hairline between cells
  float reach = smoothstep(0.34, 0.52, n2(vec2(ci * 7.0, vW.y * 0.25 + cr * 9.0)));
  float crack = (1.0 - smoothstep(0.017 - fwc, 0.017 + fwc, d)) * step(0.28, cr) * reach;
  pen = max(line * 0.4, crack * 0.5) * fade(0.5);
  return c;
}

// The valley floor seen from above: gravel stipple, creosote, pale washes wandering through it.
vec3 desertLook(vec3 c, out float pen){
  vec2 p = vW.xz;
  c *= 0.955 + 0.06 * n2(p * 0.11 + 3.0) + 0.035 * n2(p * 0.5 + 8.0);
  // dry washes: pale braided threads
  float w1 = abs(n2(p * 0.07 + 21.0) + 0.35 * n2(p * 0.29) - 0.67);
  float wfw = max(fwidth(w1), 1e-4);
  float wash = 1.0 - smoothstep(0.012, 0.012 + wfw * 1.5, w1);
  c = mix(c, c * 1.07 + 0.01, wash * 0.8);
  pen = (1.0 - smoothstep(0.6, 1.8, abs(w1 - 0.016) / wfw)) * 0.12;
  // gravel
  vec2 ps = p * 7.0; vec2 cs = floor(ps); vec2 fs = fract(ps) - 0.5;
  float rs = h1(cs);
  pen += lineAA(length(fs - (vec2(h1(cs + 2.0), h1(cs + 9.0)) - 0.5) * 0.6), 0.09) * step(0.8, rs) * 0.22 * fade(0.14);
  // creosote and sage: dark specks, thicker where a slow noise says so
  float thick = smoothstep(0.3, 0.7, n2(p * 0.16 + 31.0));
  vec2 pb = p * 2.6; vec2 cb = floor(pb); vec2 fb = fract(pb) - 0.5;
  float rb = h1(cb + 3.0);
  fb -= (vec2(h1(cb + 5.3), h1(cb + 1.1)) - 0.5) * 0.7;
  float bush = lineAA(length(fb * vec2(1.0, 1.25)), max(0.11 + 0.08 * rb, 0.9 / PX * 2.6)) * step(1.0 - 0.2 - 0.3 * thick, rb);
  return mix(c, uShrub * (0.85 + 0.3 * rb), bush * 0.82);
}

// The stepped tone for a normal: 1 lit, down to 0.66 facing away.
float toneOf(vec3 n){
  float d = dot(n, uLight);
#ifdef PIXEL
  // Pixel art: fewer tones and further apart. A roof, a wall in the light, a wall out of it.
  return d > 0.72 ? 1.0 : (d > 0.3 ? 0.84 : (d > -0.12 ? 0.64 : 0.52));
#endif
  return d > 0.75 ? 1.0 : (d > 0.35 ? 0.9 : (d > -0.1 ? 0.79 : (d > -0.42 ? 0.71 : 0.66)));
}
vec3 shade(vec3 c, float s){
  // Shadows drift slightly cool and violet rather than just darker: it reads as paint, not plastic.
  return c * s * mix(vec3(1.0), vec3(0.93, 0.92, 1.06), (1.0 - s) * 3.0);
}

float lum(vec3 c){ return dot(c, vec3(0.299, 0.587, 0.114)); }
// A colour turned round the wheel by h (1 is a full turn).
vec3 hueTurn(vec3 c, float h){
  const vec3 k = vec3(0.57735);
  float a = h * 6.2831853, ca = cos(a), sa = sin(a);
  return c * ca + cross(k, c) * sa + k * dot(k, c) * (1.0 - ca);
}
// A run of strong colours (after Inigo Quilez's cosine palettes).
vec3 rainbow(float t){ return 0.5 + 0.5 * cos(6.2831853 * (t + vec3(0.0, 0.33, 0.67))); }

// ── rooms ────────────────────────────────────────────────────────────────────────────────────────
// The lit rooms of a wall at night. wall is the position on the wall (along it, and up), cell the size
// of one room's window bay. Returns the light's colour in rgb and how lit this point is in a.
// From far off single rooms are too small to draw, so they gather: the lattice doubles as often as it
// must for a cell to stay a few pixels wide, and the two nearest sizes are blended, so a tower
// sparkles at every zoom and nothing swims while zooming.
vec4 roomsAt(vec2 wall, vec2 cell, float scale, float share, float seed, vec2 lo, vec2 hi){
  vec2 g = wall / (cell * scale);
  vec2 ci = floor(g), f = fract(g);
  float r = h1(ci + seed), r2 = h1(ci * 1.37 + seed + 4.1);
  // Rooms come on one by one through dusk.
  float at = r / max(share, 1e-3);
  float on = (1.0 - step(1.0, at)) * smoothstep(at * 0.72, at * 0.72 + 0.2, uNight);
  // An occasional television, flickering.
  float tv = step(0.93, r2) * (0.75 + 0.25 * sin(uTime * (5.0 + 9.0 * r) + r * 50.0));
  vec3 c = mix(mix(uLamp, uLampCool, step(0.72, r2)), vec3(0.45, 0.62, 1.0), step(0.93, r2) * 0.8);
  c *= 0.72 + 0.28 * h1(ci + seed + 7.7);
  float m = boxAA(f, lo, hi);
  return vec4(c, m * on * (0.82 + 0.18 * tv));
}
// How many times a wall's lattice has doubled at this zoom (x), how far it is into the change to the
// next size (y: mostly 0, it changes quickly), and how far windows have run together into bands (z).
vec3 wallLod(vec2 cell){
  float lodf = max(0.0, log2(4.6 / max(min(cell.x, cell.y) * uOutPx, 1e-3)));
  float l0 = floor(lodf);
  return vec3(l0, smoothstep(0.72, 1.0, lodf - l0), clamp(lodf * 1.3, 0.0, 1.0));
}
vec4 rooms(vec2 wall, vec2 cell, float share, float seed, vec2 lo, vec2 hi){
  vec3 lod = wallLod(cell);
  vec4 a = roomsAt(wall, cell, exp2(lod.x), share, seed, lo, hi);
  if (lod.y < 0.01) return a;
  vec4 b = roomsAt(wall, cell, exp2(lod.x + 1.0), share, seed + 13.0, lo, hi);
  return mix(a, b, lod.y);
}
// The panes of a wall by day, on the same lattice: single windows up close, and from far off fewer
// and bigger ones run together into bands, as a hand draws a tower it cannot draw every window of.
float panes(vec2 wall, vec2 cell, vec2 lo, vec2 hi, out vec2 cellId){
  vec3 lod = wallLod(cell);
  vec2 l = vec2(mix(lo.x, -0.02, lod.z), lo.y), h = vec2(mix(hi.x, 1.02, lod.z), hi.y);
  vec2 ga = wall / (cell * exp2(lod.x));
  cellId = floor(ga);
  float a = boxAA(fract(ga), l, h);
  if (lod.y < 0.01) return a;
  return mix(a, boxAA(fract(wall / (cell * exp2(lod.x + 1.0))), l, h), lod.y);
}

// ── traffic ──────────────────────────────────────────────────────────────────────────────────────
// Cars on a road. u runs 0 to 1 across it and v is the distance along it; lanes is how many lanes
// there are, half each way. By day a car is a small box of its own colour; at night it is a pair of
// lights, white ahead and red behind, and from far off a lane is a stream of them.
#ifdef PIXEL
// A tree, painted on the ground it stands on: its shadow, and its crown standing a little way up the
// page from its foot, pale toward the light and dark-edged away from it. At most one in each square of
// a grid one cell wide, and that share of the squares have one.
vec3 trees(vec3 col, vec2 p, float cell, float share, float seed, float s){
  if (cell * PX < 9.0) return col;
  vec2 g = p / cell; vec2 ci = floor(g); vec2 f = fract(g);
  if (h1(ci + seed) > share) return col;
  vec2 at = 0.35 + 0.3 * vec2(h1(ci + seed + 3.1), h1(ci + seed + 7.3));
  float rad = 0.15 + 0.07 * h1(ci + seed + 5.5);
  vec3 fw = cross(uCamUp, uCamRight);
  vec2 d = f - at;
  vec2 dc = d - fw.xz / max(-fw.y, 0.25) * rad * 0.9;
  vec2 ds = d + uLight.xz / max(uLight.y, 0.35) * rad * 0.9;
  float crown = step(length(dc), rad);
  col = mix(col, col * 0.64, step(length(ds), rad * 0.95) * (1.0 - crown));
  vec3 leaf = vec3(0.25, 0.47, 0.2) * (0.88 + 0.28 * h1(ci + seed + 9.9));
  float lit = dot(dc, normalize(uLight.xz + 1e-4)) / rad;
  vec3 c = leaf * (lit > 0.3 ? 1.26 : (lit > -0.4 ? 1.0 : 0.74));
  c = mix(c, leaf * 0.5, step(rad * 0.8, length(dc)) * step(lit, 0.35));
  return mix(col, c * (0.5 + 0.5 * s), crown);
}
#endif
vec3 carPaint(float r){
  return r < 0.26 ? vec3(0.9, 0.9, 0.88) : (r < 0.46 ? vec3(0.13, 0.13, 0.16) : (r < 0.66 ? vec3(0.5, 0.52, 0.55) : (r < 0.78 ? vec3(0.62, 0.14, 0.11) : (r < 0.88 ? vec3(0.15, 0.27, 0.56) : (r < 0.95 ? vec3(0.86, 0.68, 0.16) : vec3(0.2, 0.42, 0.28))))));
}
void traffic(float u, float v, float lanes, float speed, float busy, inout vec3 col, inout float emit, inout float pen){
  float lane = u * lanes;
  float li = floor(lane), lf = fract(lane);
  float lanePx = 1.0 / max(fwidth(lane), 1e-4);                // pixels across one lane
  float laneWorld = worldPer(lane);                            // world units across one lane
  float way = li < lanes * 0.5 ? 1.0 : -1.0;
#ifdef PIXEL
  float per = 7.5;                                              // car slots per world unit
  busy *= 0.6;
#else
  float per = 4.2;                                              // car slots per world unit
#endif
  float pace = speed * (0.75 + 0.5 * h1(vec2(li, 2.0)));
  float q = v * way * per - uTime * pace * per + h1(vec2(li, 7.0)) * 31.0;
  float ci = floor(q), cf = fract(q);
  float here = step(h1(vec2(ci, li * 3.1 + 1.0)), busy);
  float r = h1(vec2(ci * 1.7, li + 5.0));
  // by day: the car itself, once a lane is wide enough to hold one
#ifdef PIXEL
  // Pixel art: a car is a sprite a few pixels long, in one of a handful of paints, with a dark
  // band of glass across it once it is long enough to show one.
  float body = boxAA(vec2(cf, lf), vec2(0.2, 0.2), vec2(0.64, 0.8)) * clamp((lanePx - 1.5) / 1.0, 0.0, 1.0) * here;
  vec3 paint = carPaint(r);
  float carPx = 0.44 / max(fwidth(q), 1e-4);
  float screen = boxAA(vec2(way > 0.0 ? cf : 0.84 - cf, lf), vec2(0.44, 0.2), vec2(0.53, 0.8)) * clamp((carPx - 4.5) / 2.0, 0.0, 1.0);
  col = mix(col, mix(paint, paint * 0.4, screen) * (1.0 - 0.75 * uNight), body);
#else
  float body = boxAA(vec2(cf, lf), vec2(0.18, 0.2), vec2(0.82, 0.8)) * clamp((lanePx - 2.2) / 2.0, 0.0, 1.0) * here;
  vec3 paint = r < 0.34 ? vec3(0.93, 0.93, 0.92) : (r < 0.56 ? vec3(0.16, 0.16, 0.19) : (r < 0.78 ? vec3(0.55, 0.57, 0.6) : (r < 0.87 ? vec3(0.58, 0.16, 0.13) : (r < 0.95 ? vec3(0.18, 0.3, 0.55) : vec3(0.86, 0.7, 0.2)))));
  col = mix(col, paint * (1.0 - 0.75 * uNight), body);
#endif
  // at night: its lights. Seen from far off the pair is one point, white going one way and red the other.
  float far = 1.0 - clamp((lanePx - 2.5) / 3.0, 0.0, 1.0);
  // (d is in world units: along the road, and across the lane)
  vec2 d = vec2((cf - 0.5) / per, (lf - 0.5) * laneWorld);
  float head = lightDot(d - vec2(0.3 / per, 0.0), 0.022);
  float tail = lightDot(d + vec2(0.3 / per, 0.0), 0.02);
  float one = lightDot(d, 0.03);
  vec3 white = vec3(1.0, 0.96, 0.84), red = vec3(1.0, 0.16, 0.1);
  vec3 lc = mix(white * head + red * tail, (way > 0.0 ? white : red) * one, far);
  float lmax = max(lc.r, max(lc.g, lc.b));
  float l = clamp(lmax, 0.0, 1.0) * uNight * here;
  col = mix(col, lc / max(lmax, 1e-3), l);
  emit = max(emit, l * 0.8);
}

void main(){
  vec3 n = normalize(vN);
  int pat = int(vPat + 0.5);
  float s = toneOf(n);
  bool top = n.y > 0.9;
  bool side = abs(n.y) < 0.5;
  // A wall that leans (a pyramid's face, a tapered tower) is still a wall to the patterns that draw windows.
  bool wallish = abs(n.y) < 0.8;
  // The horizontal direction along this face, and the coordinate along it.
  vec2 tang = length(n.xz) > 0.05 ? normalize(vec2(-n.z, n.x)) : vec2(1.0, 0.0);
  float along = abs(n.x) > abs(n.z) ? vW.z : vW.x;
  if (!side && !top) along = dot(vW.xz, tang);
  // Walls that are neither north-south nor east-west (a curved tower, a turned wing): along the wall itself.
  if (side && min(abs(n.x), abs(n.z)) > 0.06) along = dot(vW.xz, tang);
  vec2 wall = vec2(along, vW.y);

  vec3 base = vCol;
  float pen = 0.0;      // pencil mark, drawn toward the ink colour
  float emit = 0.0;     // how much it shines of itself
  float keep = 0.0;     // how much of its own colour it keeps through the night (lit by the city)
  float hatchable = 1.0;
  float idSeed = h1(vId * 255.0 + 0.37);
  vec3 col;

#if defined(OVERLAY)
  // Drawn over the finished page. Anything hidden behind the drawing is left out.
  if (gl_FragCoord.z > texture(tDepth, gl_FragCoord.xy / uCanvas).x + 0.00003) discard;
  // A soft patch lying flat (a cloud's shadow, param d below) leaves no depth behind, so that two of
  // them crossing do not cut each other up. Puffs and beams keep their depth.
  gl_FragDepth = pat == 28 && vParams.w > 0.0 ? 1.0 : gl_FragCoord.z;
  vec3 vn = normalize(vVN);
  if (pat == 28) {
    // Mist (spray, cloud): a watercolour wash, thick where the puff faces you and thinning to
    // nothing at its rim, so it has no edge to ink; a slow grain breaks it up like pigment on paper.
    // Graded like the page (it is drawn after the grade). Param a is its opacity.
    vec2 spx = vec2(dot(vW, uCamRight), dot(vW, uCamUp)) * CSS;
    float face = smoothstep(0.0, 0.5, abs(vn.z));
    // Param d > 0: a soft round patch lying flat (a cloud's shadow), d its radius in world units.
    if (vParams.w > 0.0) face = 1.0 - smoothstep(0.0, 1.0, length(vW.xz - vOrigin.xz) / vParams.w);
    float grain = 0.8 + 0.2 * n2(spx * 0.09 + vParams.y * 17.0) + 0.1 * (n2(spx * 0.33) - 0.5);
    float a = clamp(max(vParams.x, 0.0) * face * grain, 0.0, 1.0);
    vec3 c = toSrgb(base) * uTint + uLift;
    if (vParams.w > 0.0) c = toSrgb(base) * uTint * 0.18;
    // Param c > 0.5: a cloud, whose wash is edged with a soft graphite line where it thins.
    if (vParams.z > 0.5 && vParams.w <= 0.0) {
      float rim = smoothstep(0.04, 0.16, face) * (1.0 - smoothstep(0.18, 0.42, face));
      float line = rim * (0.55 + 0.45 * n2(spx * 0.05 + 3.0));
      c = mix(c, toSrgb(uInk) * uTint, line * 0.55);
      a = max(a, line * 0.5 * max(vParams.x, 0.0) * 1.6);
    }
    oColor = vec4(c * a, a);
  } else {
    // A shaft of light: edge runs 0 at the source to 1 at the tip. Seen end on (pointing at you) its
    // walls are edge-on: it fades away there, instead of laying a flat sheet of light over what it
    // comes out of. Its colour is the surface's own (white unless the model says otherwise).
    float side_ = smoothstep(0.15, 0.55, abs(vn.z));
    {
      vec3 off = vW - vOrigin;
      float onPage = length(vec2(dot(off, uCamRight), dot(off, uCamUp)));
      float across = onPage / max(length(off), 1e-3);
      side_ *= mix(smoothstep(0.2, 4.5, onPage), 1.0, smoothstep(0.62, 0.95, across));
    }
    float a = pow(clamp(1.0 - vEdge, 0.0, 1.0), 1.4) * (0.03 + 0.5 * uNight) * max(vParams.x, 0.0) * side_;
    vec3 c = mix(uBeam, toSrgb(base), 0.65);
    oColor = vec4(c * a, 0.0);
  }
#else

  if (pat == 11 && top) {
    // ── water: flat colour, deeper patches, a pale shallow band, little wave marks, foam at the edge
    hatchable = 0.0;
    vec3 c = mix(uWater, base, 0.5);
    float m = n2(vW.xz * 0.6 + vec2(uTime * 0.03, 0.0));
    c = mix(c, uWaterDeep, smoothstep(0.5, 0.8, m) * 0.45);
    float sd = vEdge + (n2(vW.xz * 4.6 + uTime * 0.05) - 0.5) * 0.05;
    c = mix(c, uShallow, (1.0 - smoothstep(0.0, 0.3, sd)) * 0.7);
    c *= uWaterKeep;      // water keeps its blue through a warm dusk (view.ts)
    // Wave marks lie level on the page whichever way the map is turned, each at its own place on
    // the water (waveMarks), so turning the view turns no mark out of its place.
    vec2 r2 = normalize(uCamRight.xz);
    float fwq = fwidth(dot(vW.xz, vec2(-r2.y, r2.x))) * 1.2;
    float open = smoothstep(0.1, 0.25, sd);
    float near = fade(0.14) * open;
    if (near > 0.0) c = mix(c, uFoam, waveMarks(vW.xz - uTime * 0.05, r2, 0.36, 0.07, 0.0, 0.08, 0.06, 0.035, 36.0, 0.01, 1.5, 0.7, 0.45, 0.008, fwq) * 0.85 * near);
    float far = (1.0 - fade(0.14)) * open;
    if (far > 0.0) c = mix(c, uFoam, waveMarks(vW.xz - uTime * 0.1, r2, 1.2, 0.1, 31.0, 0.26, 0.26, 0.13, 8.0, 0.035, 0.9, 0.45, 0.34, max(0.02, 0.75 / PX), fwq) * 0.7 * far);
    float rw = max(0.014, 0.9 / PX);      // the foam line never thins below a pixel
    float ring1 = band(sd - 0.05 - 0.02 * sin(uTime * 1.1), rw);
    c = mix(c, uFoam, clamp(ring1 * 0.9, 0.0, 1.0));
    // Things standing in the water darken it a little where they meet it.
    c *= mix(vec3(1.0), vec3(0.8, 0.84, 0.93), grounding(n) * uGround * smoothstep(0.08, 0.2, sd));
    col = c;
  } else {
    col = shade(base, s);

    if (pat == 1) {
      if (top) {
        // ── grass: ticks, the odd tuft, soft uneven tone, wide patches of deeper green
        vec3 grass = col * (0.965 + 0.07 * n2(vW.xz * 0.45 + 3.0));
        float meadow = n2(vW.xz * 0.21 + 13.0) + (n2(vW.xz * 1.7 + 5.0) - 0.5) * 0.16;
        float mfw = max(fwidth(meadow), 1e-4);
        float deep = smoothstep(0.56 - mfw, 0.56 + mfw, meadow);
        grass *= mix(vec3(1.0), vec3(0.93, 0.965, 0.9), deep);
        grass = mix(grass, grass * vec3(0.78, 0.88, 0.74), (1.0 - smoothstep(0.6, 1.6, abs(meadow - 0.56) / mfw)) * 0.5);
        vec2 p = vW.xz * 3.6; vec2 c = floor(p); vec2 f = fract(p) - 0.5;
        float r = h1(c);
        f -= (vec2(h1(c + 3.1), h1(c + 7.7)) - 0.5) * 0.5;
        vec2 dir = normalize(vec2(1.0, -1.0) + (r - 0.5) * 1.1);
        float t = clamp(dot(f, dir), -0.15, 0.15);
        float m = lineAA(length(f - dir * t), 0.042) * step(0.34, r);
        grass = mix(grass, grass * vec3(0.54, 0.73, 0.5), m * fade(0.28));
        // rare specks of flower colour
        vec2 p3 = vW.xz * 2.3 + 1.7; vec2 c3 = floor(p3); vec2 f3 = fract(p3) - 0.5;
        float r3 = h1(c3 + 4.0);
        f3 -= (vec2(h1(c3 + 6.1), h1(c3 + 9.7)) - 0.5) * 0.7;
        float dotm = lineAA(length(f3), 0.085) * step(0.95, r3) * fade(0.2);
        grass = mix(grass, r3 > 0.975 ? uFlowerA : uFlowerB, dotm);
        col = grass;
#ifdef PIXEL
        col = trees(col, vW.xz, 0.26, 0.3, 5.0, s);
#endif
      } else {
        col *= 0.97 + 0.05 * n2(wall * 3.0);
      }
    } else if (pat == 2) {
      // ── tiles: rows down the slope, short joints, each tile a hair different
      if (n.y > 0.15 && n.y < 0.985) {
        float y = vW.y * 11.0;
        float row = floor(y);
        float x = dot(vW.xz, tang) * 6.0 + row * 0.5 + h1(vec2(row, 1.0)) * 0.3;
        col *= 0.955 + 0.09 * h1(vec2(floor(x), row));
        pen = lineAA(abs(fract(y) - 0.5), 0.05) * 0.22;
        pen += lineAA(abs(fract(x) - 0.5), 0.03) * (1.0 - step(0.35, fract(y + 0.5))) * 0.14;
        pen *= fade(0.09);
      } else if (top) {
        // a flat roof tiled in the same colour: rows across it
        float y = (vW.x + vW.z) * 5.0;
        pen = lineAA(abs(fract(y) - 0.5), 0.05) * 0.16 * fade(0.2);
        col *= 0.97 + 0.06 * h1(vec2(floor(y), 2.0));
      }
    } else if (pat == 3) {
      // ── earth: speckles and strata on the slab's sides
      if (side) col = earthLook(col, pen);
    } else if (pat == 4) {
      // ── stone courses
      float y = vW.y * 6.0; float row = floor(y);
      float a = side ? along : vW.x + vW.z;
      float x = a * 3.2 + row * 0.5;
      float m = lineAA(abs(fract(y) - 0.5), 0.04);
      if (side) {
        m = max(m, lineAA(abs(fract(x) - 0.5), 0.025));
        col *= 0.965 + 0.07 * h1(vec2(floor(x + 0.5), row));
      }
      pen = m * 0.22 * fade(0.16);
    } else if (pat == 5) {
      // ── paving: slabs a third of a unit across, quartered faintly
      if (top) {
        vec2 q = vW.xz * 3.0;
        vec2 f = abs(fract(q) - 0.5);
        pen = lineAA(0.5 - max(f.x, f.y), 0.03) * 0.22 * fade(0.33);
        col *= 0.975 + 0.05 * h1(floor(q));
        // Seen from far off the joints are too fine: a broader, fainter grid stands in for them.
        vec2 g = abs(fract(vW.xz * 0.5) - 0.5);
        pen += lineAA(0.5 - max(g.x, g.y), 0.012) * 0.1 * (1.0 - fade(0.33)) * fade(2.0);
      }
    } else if (pat == 7) {
      // ── glass: a diagonal glint by day; at dusk the windows come on one by one
      hatchable = 0.0;
      float g = fract((vW.x - vW.z) * 2.2 + vW.y * 2.6);
      float glint = smoothstep(0.02, 0.0, abs(g - 0.35) - 0.06) * 0.45;
      col = mix(col, vec3(1.0), glint);
      float at = idSeed * 0.75;
      float on = smoothstep(at, at + 0.12, uNight) * vParams.x * step(0.001, uNight);
      vec3 lit = mix(uLamp, uWhite, glint * 0.5) * (0.9 + 0.1 * h1(vId * 91.0));
      col = mix(col, lit, on);
      emit = on * 0.7;
    } else if (pat == 8) {
      // ── marble: soft tone drift, faint veins, and a bevel under marked top edges
      vec2 p = abs(n.y) > 0.5 ? vW.xz : (abs(n.x) > abs(n.z) ? vec2(vW.z, vW.y) : vec2(vW.x, vW.y));
      col *= 0.955 + 0.08 * n2(p * 0.8 + 7.0);
      float warp = n2(p * 1.3) * 1.8 + n2(p * 3.1) * 0.6;
      float v = abs(fract((p.x * 0.6 + p.y * 0.4) + warp) - 0.5);
      float fd = smoothstep(0.25, 0.7, n2(p * 0.6 + 3.0));
      col = mix(col, col * vec3(0.9, 0.9, 0.96), lineAA(v, 0.05) * fd * 0.5);
      col = mix(col, col * vec3(0.7, 0.72, 0.84), lineAA(v, 0.007) * fd * 0.8);
      if (abs(n.y) < 0.5) {
        col = mix(col, base * 1.02, lineAA(abs(vEdge - 0.032), 0.032));
        pen = lineAA(abs(vEdge - 0.07), 0.006) * 0.5;
      }
    } else if (pat == 9) {
      // ── sand: stipple
      vec2 p = (top ? vW.xz : wall) * 9.0; vec2 c = floor(p); vec2 f = fract(p) - 0.5;
      float r = h1(c);
      pen = lineAA(length(f - (vec2(h1(c + 2.0), h1(c + 9.0)) - 0.5) * 0.6), 0.09) * step(0.74, r) * 0.3 * fade(0.11);
      col *= 0.975 + 0.05 * n2(p * 0.08);
    } else if (pat == 10) {
      // ── rock: beds of stone lying a few degrees off level, a few long cracks
      float penR;
      col = rockLook(col, top, penR);
      pen = penR;
    } else if (pat == 12) {
      // ── stucco: almost flat, a few flecks
      vec2 p = wall * vec2(4.0, 7.0); vec2 c = floor(p); vec2 f = fract(p) - 0.5;
      float r = h1(c);
      f -= (vec2(h1(c + 2.0), h1(c + 9.0)) - 0.5) * 0.6;
      pen = lineAA(abs(f.y), 0.035) * step(abs(f.x), 0.16) * step(0.84, r) * 0.2 * fade(0.14);
      col *= 0.98 + 0.04 * n2(wall * 1.3);
    } else if (pat == 13) {
      // ── brick: running bond
      float y = (top ? vW.z : vW.y) * 10.0; float row = floor(y);
      float x = (top ? vW.x : along) * 4.0 + mod(row, 2.0) * 0.5;
      col *= 0.94 + 0.12 * h1(vec2(floor(x), row));
      pen = max(lineAA(abs(fract(y) - 0.5), 0.05), lineAA(abs(fract(x) - 0.5), 0.02) * step(abs(fract(y + 0.5) - 0.5), 0.4)) * 0.2 * fade(0.1);
    } else if (pat == 17) {
      // ── leaves: scallops and blotches
      vec2 p = (abs(n.y) > 0.8 ? vW.xz : vec2(vW.x + vW.z * 0.6, vW.y * 1.15)) * 5.5;
      vec2 c = floor(p); vec2 f = fract(p) - 0.5;
      float r = h1(c);
      f -= (vec2(h1(c + 3.1), h1(c + 7.7)) - 0.5) * 0.45;
      float arc = lineAA(abs(length(f) - 0.2), 0.035) * step(f.y, 0.03) * step(0.5, r);
      col = shade(base, mix(s, 1.0, 0.3)) * (0.95 + 0.1 * n2(p * 0.33 + 2.0));
      col = mix(col, col * vec3(0.62, 0.78, 0.6), arc * fade(0.18));
    } else if (pat == 18) {
      // ── bark: broken upright strokes
      float x = along * 18.0 + sin(vW.y * 9.0) * 0.6;
      pen = lineAA(abs(fract(x) - 0.5), 0.12) * step(0.4, h1(vec2(floor(x), floor(vW.y * 3.0)))) * 0.24 * fade(0.055);
    } else if (pat == 19) {
      // ── stripes: bands of the surface colour and white
      float a = (top ? vW.x : dot(vW.xz, tang)) * 4.0;
      float bandm = smoothstep(0.5 - fwidth(a), 0.5 + fwidth(a), abs(fract(a) - 0.5) * 2.0);
      col = mix(col, shade(uWhite, s), bandm);
      pen = lineAA(abs(abs(fract(a) - 0.5) - 0.25), 0.012) * 0.22 * fade(0.125);
    } else if (pat == 21) {
      // ── cloth: soft folds
      float a = top ? vW.x : dot(vW.xz, tang);
      col *= 0.96 + 0.05 * sin(a * 16.0 + vW.y * 3.0 + n2(wall * 2.0) * 3.0);
      pen = lineAA(abs(fract(a * 4.0 + 0.3 * sin(vW.y * 5.0)) - 0.5), 0.015) * step(0.6, h1(vec2(floor(a * 4.0), 1.0))) * 0.14 * fade(0.25);
    } else if (pat == 22) {
      // ── metal: one soft streak of light, no pencil
      hatchable = 0.3;
      float g = fract((vW.x - vW.z) * 1.3 + vW.y * 1.7);
      col = mix(col, col * 1.45 + 0.03, smoothstep(0.09, 0.0, abs(g - 0.3)) * 0.5);
    } else if (pat == 23) {
      // ── dirt: speckles and scuffs
      vec2 p = (top ? vW.xz : wall) * 6.0; vec2 c = floor(p); vec2 f = fract(p) - 0.5;
      float r = h1(c);
      f -= (vec2(h1(c + 2.0), h1(c + 9.0)) - 0.5) * 0.6;
      pen = lineAA(length(f), 0.08) * step(0.66, r) * 0.3 * fade(0.16);
      pen += lineAA(abs(f.y + f.x * 0.3), 0.03) * step(abs(f.x), 0.2) * step(r, 0.16) * 0.22 * fade(0.16);
      col *= 0.95 + 0.09 * n2(p * 0.12);
    } else if (pat == 24) {
      // ── foam: a fountain's jet, churned white water. Lit from below at night.
      hatchable = 0.0;
      vec2 p = vec2(along * 9.0, vW.y * 5.0 - uTime * 2.4); vec2 c = floor(p); vec2 f = fract(p) - 0.5;
      float r = h1(c);
      col = mix(col, shade(uWater, s), lineAA(abs(f.x + (r - 0.5) * 0.5), 0.1) * step(0.45, r) * 0.4 * fade(0.11));
      float on = uNight * vParams.x;
      col = mix(col, mix(base, vec3(1.0, 0.95, 0.82), 0.5), on * 0.8);
      emit = on * 0.45;
    } else if (pat == 25) {
      // ── glow: lamps and bulbs. Unshaded by day, radiant at night.
      hatchable = 0.0;
      col = shade(base, mix(s, 1.0, 0.7));
      float on = uNight * vParams.x;
      // A bulb that blinks (edge 207.5 and up): beacons and strobes, each at its own beat (param b).
      if (vEdge > 207.4 && vEdge < 208.6) on *= step(0.86, fract(uTime * 0.9 + vParams.y + idSeed));
      col = mix(col, base * 1.04 + 0.05, on);
      emit = on;
    } else if (pat == 11) {
      // water on a side face (a fall, a basin wall): falling streaks
      hatchable = 0.0;
      float x = along * 9.0 + sin(vW.y * 6.0 - uTime * 3.0) * 0.25;
      col = mix(col, shade(uFoam, s), lineAA(abs(fract(x) - 0.5), 0.08) * step(0.5, h1(vec2(floor(x), 0.0))) * 0.5 * fade(0.11));
    } else if (pat == 29) {
      // ── neon: a sign in its own colour. Dull by day; at night it is the brightest thing on the page.
      hatchable = 0.0;
      float mode = vEdge < 7.5 ? floor(vEdge + 0.5) : 0.0;
      float ph = idSeed * 6.2831 + vParams.y;
      float k = 1.0;
      vec3 c = base;
      if (mode > 0.5) {
        if (mode < 1.5) {
          k = 0.62 + 0.38 * sin(uTime * 1.3 + ph);                                   // breathe
        } else if (mode < 2.5) {
          // chase: bulbs in a row, every third one dark, running
          float q = (side ? along + vW.y : vW.x + vW.z) * 7.0;
          float bulb = floor(q);
          float run = step(0.34, fract(bulb / 3.0 - uTime * 1.6 + ph * 0.1));
          float dotm = mix(1.0, lineAA(abs(fract(q) - 0.5), 0.3), fade(0.14));
          k = mix(0.22, 1.0, run) * dotm;
        } else if (mode < 3.5) {
          // twinkle: sparks that come and go
          vec2 q = (side ? wall : vW.xz) * 11.0;
          vec2 ci = floor(q);
          float r = h1(ci + floor(uTime * 2.6 + h1(ci) * 9.0) * 0.37);
          k = 0.4 + 1.1 * step(0.8, r) * mix(1.0, lineAA(length(fract(q) - 0.5), 0.34), fade(0.09));
        } else if (mode < 4.5) {
          c = hueTurn(base, uTime * 0.07 + ph * 0.16 + (side ? along : vW.x + vW.z) * 0.05);   // the colour turns
        } else if (mode < 5.5) {
          k = 0.25 + 0.75 * step(0.2, n2(vec2(uTime * 7.0, ph * 9.0)));               // flicker
        } else if (mode < 6.5) {
          k = 0.15 + 0.85 * step(0.5, fract(uTime * 0.7 + ph * 0.159));               // blink
        } else {
          k = 0.5 + 0.7 * smoothstep(0.7, 1.0, fract(vW.y * 0.45 - uTime * 0.4 + ph * 0.159));   // sweep
        }
      }
      float on = clamp(uNeon * vParams.x, 0.0, 1.0);
      vec3 unlit = shade(mix(c, vec3(lum(c)), 0.3) * 0.86, mix(s, 1.0, 0.5));
      vec3 lit = c * (0.25 + 0.95 * k) + 0.1 * k;
      col = mix(unlit, lit, on);
      emit = on * clamp(k, 0.0, 1.0);
    } else if (pat == 30) {
      // ── windows: a hotel wall. Rows of windows in a wall of the surface's colour; at night, rooms.
      //    edge picks the building: 1 ribbons of glass, 2 tall narrow bays, 3 a big square grid.
      if (wallish) {
        float style = vEdge < 7.5 ? floor(vEdge + 0.5) : 0.0;
        vec2 cell = style < 0.5 ? vec2(0.115, 0.15) : (style < 1.5 ? vec2(0.6, 0.15) : (style < 2.5 ? vec2(0.085, 0.3) : vec2(0.22, 0.22)));
        vec2 lo = style < 0.5 ? vec2(0.2, 0.26) : (style < 1.5 ? vec2(0.02, 0.3) : (style < 2.5 ? vec2(0.24, 0.1) : vec2(0.12, 0.14)));
        vec2 hi = style < 0.5 ? vec2(0.8, 0.8) : (style < 1.5 ? vec2(0.98, 0.8) : (style < 2.5 ? vec2(0.76, 0.9) : vec2(0.88, 0.86)));
        vec2 cid;
        float win = panes(wall, cell, lo, hi, cid);
        // by day: dark panes with a glint
#ifdef PIXEL
        // Pixel art: "windows as repeating grids of pixel tiles". Dark panes, each a touch different.
        vec3 pane = shade(mix(uGlassDay * 0.82, base, 0.1), s) * (0.86 + 0.28 * h1(cid + idSeed));
        col = mix(col, pane, win * 0.95);
#else
        vec3 pane = shade(mix(uGlassDay, base, 0.3), s) * (0.9 + 0.2 * h1(cid + idSeed));
        float glint = smoothstep(0.03, 0.0, abs(fract((vW.x - vW.z) * 0.7 + vW.y * 0.9) - 0.4) - 0.07) * 0.3;
        pane = mix(pane, vec3(1.0), glint);
        col = mix(col, pane, win * 0.78);
#endif
        // a faint line under each floor, once a floor is tall enough to carry one
        pen = lineAA(abs(fract(wall.y / cell.y) - 0.06), 0.03) * 0.12 * fade(cell.y * 0.5);
        if (uNight > 0.01) {
          vec4 r = rooms(wall, cell, 0.34 + 0.24 * h1(vId * 77.0), idSeed * 37.0, lo, hi);
          float on = r.a * vParams.x;
          col = mix(col, r.rgb, on);
          emit = on * 0.62;
        }
      } else if (top) {
        col *= 0.97 + 0.04 * n2(vW.xz * 2.0);
      }
    } else if (pat == 31) {
      // ── curtain: a wall of glass in the surface's colour. Bands of reflected sky by day; at night
      //    the tower goes dark and its rooms show through, dimmer than a plain window's.
      hatchable = 0.25;
      if (wallish) {
        vec2 cell = vec2(0.19, 0.15);
        vec3 lod = wallLod(cell);
        vec2 g = wall / (cell * exp2(lod.x));
        vec2 f = fract(g);
        float show = 1.0 - lod.y;
        // the sky in it: paler upward, in broad slanting bands
        float sky = clamp(vW.y * 0.09, 0.0, 0.3);
        float bandv = fract((vW.x - vW.z) * 0.33 + vW.y * 0.5 + idSeed);
        float streak = smoothstep(0.0, 0.06, bandv) * (1.0 - smoothstep(0.22, 0.34, bandv));
        col = mix(col, col * 1.35 + 0.05, streak * 0.4 + sky);
        col *= 0.95 + 0.1 * h1(floor(g) + idSeed);
        // floor lines and mullions
#ifdef PIXEL
        // Pixel art: the wall is a grid of panes. A paler band at each floor, a mullion between panes,
        // and here and there a pane a shade darker than its neighbours.
        float fl = step(f.y, 0.2), mu = step(f.x, 0.13);
        col = mix(col, col * 0.8, step(0.62, h1(floor(g) + idSeed + 3.0)) * show * 0.6);
        col = mix(col, col * 1.3 + 0.045, max(fl, mu * 0.55) * show * 0.8);
#else
        pen = max(lineAA(abs(f.y - 0.5) - 0.47, 0.03) * 0.3, lineAA(abs(f.x - 0.5) - 0.48, 0.02) * 0.16) * show;
#endif
        if (uNight > 0.01) {
          vec4 r = rooms(wall, cell, 0.22 + 0.2 * h1(vId * 77.0), idSeed * 37.0, vec2(0.06, 0.1), vec2(0.94, 0.9));
          float on = r.a * vParams.x * 0.85;
          col = mix(col, mix(r.rgb, base * 1.6, 0.25), on);
          emit = on * 0.5;
        }
      } else if (top) {
        col *= 0.97 + 0.04 * n2(vW.xz * 2.0);
      }
    } else if (pat == 32) {
      // ── screen: an LED wall. Moving colour, day and night.
      hatchable = 0.0;
      float mode = vEdge < 7.5 ? floor(vEdge + 0.5) : 0.0;
      vec2 uv = side ? wall : (top ? vW.xz : vec2(dot(vW.xz, tang), vW.y));
      float t = uTime;
      vec3 c;
      float cellSize = 0.045;
      if (mode > 1.5 && mode < 2.5) {
        // The Sphere: a ball about the slot's origin. The Earth turning, between washes of colour.
        vec3 d = normalize(vW - vOrigin);
        float lon = atan(d.z, d.x), lat = asin(clamp(d.y, -1.0, 1.0));
        uv = vec2(lon, lat) * 5.2;
        cellSize = 0.07;
        float show = mod(t, 96.0);
        // the Earth
        // (East is to the right for someone looking at the ball from outside, and it turns that way.)
        vec2 e = vec2(fract((-lon - t * 0.085) / 6.2831853), lat / 3.14159265 + 0.5);
        float land = smoothstep(0.42, 0.58, texture(tEarth, e).r);
        float ice = smoothstep(1.16, 1.3, abs(lat) + 0.12 * (n2(e * vec2(60.0, 30.0)) - 0.5));
        vec3 sea = mix(vec3(0.02, 0.2, 0.62), vec3(0.03, 0.42, 0.85), 0.5 + 0.5 * cos(lat * 2.0));
        vec3 ground = mix(vec3(0.2, 0.62, 0.22), vec3(0.78, 0.66, 0.34), smoothstep(0.35, 0.75, n2(e * vec2(40.0, 20.0)) * (1.0 - abs(lat) * 0.5)));
        vec3 earth = mix(mix(sea, ground, land), vec3(0.96, 0.98, 1.0), ice);
        float cloud = smoothstep(0.62, 0.8, n2(e * vec2(22.0, 11.0) + vec2(t * 0.012, 0.0)) * 0.7 + n2(e * vec2(70.0, 35.0)) * 0.3);
        earth = mix(earth, vec3(1.0), cloud * 0.55);
        // washes of colour: slow bands drifting round the ball
        float v = sin(lon * 3.0 + t * 0.35) + sin(lat * 5.0 - t * 0.27) + sin((lon + lat) * 4.0 + t * 0.2);
        vec3 wash = rainbow(v * 0.14 + t * 0.012 + 0.6);
        // rings travelling pole to pole
        vec3 rings = mix(vec3(1.0, 0.25, 0.5), vec3(0.2, 0.75, 1.0), 0.5 + 0.5 * sin(lat * 9.0 - t * 1.1)) * (0.6 + 0.4 * sin(lon * 12.0 + t * 0.6));
        float a = smoothstep(52.0, 58.0, show) * (1.0 - smoothstep(72.0, 78.0, show));
        float b = smoothstep(72.0, 78.0, show) * (1.0 - smoothstep(90.0, 96.0, show));
        c = mix(mix(earth, wash, a), rings, b);
      } else if (mode > 0.5 && mode < 1.5) {
        // bands of colour scrolling along it (a canopy over a street)
        float q = uv.x * 0.55 - t * 0.5;
        c = rainbow(floor(q) * 0.173 + 0.2 * sin(t * 0.3)) * (0.55 + 0.45 * sin(fract(q) * 3.14159));
        c = mix(c, vec3(1.0), 0.35 * step(0.93, h1(floor(uv * 7.0) + floor(t * 3.0))));
      } else if (mode > 2.5 && mode < 3.5) {
        // adverts: blocks of flat colour, changing like a billboard
        vec2 q = uv / vec2(1.3, 0.85);
        vec2 ci = floor(q);
        float turn = floor(t * 0.16 + h1(ci) * 5.0);
        float r = h1(ci + turn * 0.71);
        c = rainbow(r) * 0.85 + 0.1;
        vec2 f = fract(q);
        c = mix(c, vec3(1.0), 0.8 * boxAA(f, vec2(0.15, 0.36), vec2(0.85, 0.48)) * step(0.4, r));   // a line of "type"
        c = mix(c, c * 0.55, 0.9 * (1.0 - boxAA(f, vec2(0.04, 0.06), vec2(0.96, 0.94))));
      } else if (mode > 3.5 && mode < 4.5) {
        // bursts of light: fireworks on a canopy
        c = vec3(0.04, 0.03, 0.12);
        for (int i = 0; i < 3; i++) {
          float fi = float(i);
          float life = fract(t * 0.21 + fi * 0.37);
          float turn = floor(t * 0.21 + fi * 0.37);
          vec2 at = vec2(h1(vec2(turn, fi)) * 24.0 - 12.0 + floor(uv.x / 24.0) * 24.0 + 12.0, 0.0);
          float dd = length(vec2(uv.x - at.x, (uv.y - 0.5) * 3.0));
          float ring = exp(-pow((dd - life * 5.0) / 0.5, 2.0)) * (1.0 - life);
          c += rainbow(h1(vec2(turn, fi + 3.0))) * ring * 1.3;
        }
      } else {
        // plasma: slow washes in the family of the surface's own colour
        float v = sin(uv.x * 1.3 + t * 0.5) + sin(uv.y * 1.7 - t * 0.33) + sin((uv.x + uv.y) * 0.9 + t * 0.25) + 2.0 * n2(uv * 0.6 + t * 0.07);
        c = mix(rainbow(v * 0.11 + idSeed), base, 0.4);
      }
      // the lamps it is made of
      vec2 lf = fract(uv / cellSize) - 0.5;
      float lamps = mix(1.0, 0.55 + 0.6 * (1.0 - smoothstep(0.2, 0.48, length(lf))), fade(cellSize));
      float on = clamp((0.5 + 0.5 * uNeon) * vParams.x, 0.0, 1.0);
      col = mix(shade(base * 0.35, mix(s, 1.0, 0.6)), c * lamps, on);
      emit = on * (0.3 + 0.55 * uNeon) * clamp(lum(c) * 1.4 + 0.25, 0.0, 1.0);
    } else if (pat == 33 || pat == 34) {
      // ── roads: asphalt, paint, and whatever is driving on it
      hatchable = 0.3;
      if (top) {
        float lanes = pat == 34 ? 8.0 : 4.0;
        float u = vAux, v = vEdge;
        col *= 0.96 + 0.07 * n2(vec2(v * 0.7, u * 3.0) + idSeed * 9.0);
        float lane = u * lanes;
        float lanePx = 1.0 / max(fwidth(lane), 1e-4);
        float marks = clamp((lanePx - 2.0) / 3.0, 0.0, 1.0);
        float lw = fwidth(lane) * 0.9;
        // lane lines: dashes between lanes going the same way
        float lf = abs(fract(lane) - 0.5);
        float between = (1.0 - smoothstep(0.035, 0.035 + lw, 0.5 - lf)) * step(0.5, fract(v * 3.0));
        between *= step(0.6, abs(lane - lanes * 0.5)) * step(0.5, lane) * step(lane, lanes - 0.5);
        // the middle: two yellow lines on a street, a pale barrier on a freeway
        float mid = abs(u - 0.5) * lanes;
        float centre = pat == 34 ? 1.0 - smoothstep(0.16, 0.16 + lw, mid) : (1.0 - smoothstep(0.1, 0.1 + lw, mid)) * smoothstep(0.03 - lw, 0.03, mid);
        // the edges
        float shoulder = 1.0 - smoothstep(0.05, 0.05 + lw, min(u, 1.0 - u) * lanes);
#ifdef PIXEL
        col = mix(col, shade(uPaint, s), clamp(between + shoulder * 0.8 * (pat == 34 ? 1.0 : 0.0), 0.0, 1.0) * marks * 0.85);
        // A street has a pavement down its outer edge.
        if (pat == 33) col = mix(col, shade(vec3(0.71, 0.69, 0.64), s), step(min(u, 1.0 - u) * lanes, 0.3) * clamp((lanePx - 1.5) / 1.5, 0.0, 1.0));
#else
        col = mix(col, shade(uPaint, s), clamp(between + shoulder * 0.8, 0.0, 1.0) * marks * 0.85);
#endif
        col = mix(col, shade(pat == 34 ? uPaint * 0.82 : uPaintYellow, s), centre * marks);
        if (uTraffic > 0.0) traffic(u, v, lanes, pat == 34 ? 0.5 : 0.19, uTraffic * (pat == 34 ? 0.5 : 0.4), col, emit, pen);
        // street lamps: pools of light down both sides at night
        if (uNight > 0.02 && pat == 33) {
          float lv = fract(v * 1.1) - 0.5;
          float lampv = lightDot(vec2(lv / 1.1, (min(u, 1.0 - u) - 0.02) * worldPer(u)), 0.03);
          col = mix(col, uSodium, lampv * uNight);
          emit = max(emit, lampv * uNight * 0.7);
        }
      }
    } else if (pat == 41) {
      // ── street: a small street at its real width. Plain asphalt with a pavement down each side; a
      //    centre line once it is wide enough to carry one; a car now and then; lamps at night.
      hatchable = 0.3;
      if (top) {
        float u = vAux, v = vEdge;
        col *= 0.96 + 0.07 * n2(vec2(v * 0.7, u * 3.0) + idSeed * 9.0);
        float lanePx = 0.5 / max(fwidth(u), 1e-4);                  // pixels across one of its two lanes
        float marks = clamp((lanePx - 3.0) / 3.0, 0.0, 1.0);
        col = mix(col, shade(uPaintYellow, s), lineAA(abs(u - 0.5), 0.03) * step(0.5, fract(v * 5.0)) * marks * 0.8);
        if (uTraffic > 0.0) traffic(u, v, 2.0, 0.11, uTraffic * 0.16, col, emit, pen);
#ifdef PIXEL
        col = mix(col, shade(vec3(0.71, 0.69, 0.64), s), step(min(u, 1.0 - u), 0.13) * clamp((lanePx - 1.5) / 1.5, 0.0, 1.0));
#endif
        if (uNight > 0.02) {
          float lv = fract(v * 1.6) - 0.5;
          float lampv = lightDot(vec2(lv / 1.6, (u - 0.07) * worldPer(u)), 0.022);
          col = mix(col, uSodium, lampv * uNight);
          emit = max(emit, lampv * uNight * 0.6);
        }
      }
    } else if (pat == 35 || pat == 36) {
      // ── runways and taxiways. aux runs 0 to 1 across; edge is the distance from the nearer end.
      hatchable = 0.25;
      if (top) {
        float u = vAux, v = vEdge;
        col *= 0.96 + 0.07 * n2(vec2(v * 0.5, u * 4.0) + idSeed * 9.0);
        float uw = fwidth(u) * 0.9 + 1e-5;
        float wide = clamp((1.0 / max(fwidth(u), 1e-4) - 5.0) / 6.0, 0.0, 1.0);   // drawn only once it is a few pixels across
        if (pat == 35) {
          // rubber, where the wheels come down
          col *= 1.0 - 0.14 * smoothstep(1.0, 3.0, v) * (1.0 - smoothstep(6.0, 9.0, v)) * (1.0 - smoothstep(0.1, 0.3, abs(u - 0.5)));
          float centre = (1.0 - smoothstep(0.02, 0.02 + uw, abs(u - 0.5))) * step(0.42, fract(v * 1.7)) * step(1.0, v);
          float edges = 1.0 - smoothstep(0.035, 0.035 + uw, abs(min(u, 1.0 - u) - 0.06));
          float keys = step(0.3, v) * (1.0 - step(0.85, v)) * step(0.5, fract(u * 8.0 + 0.25)) * step(0.1, u) * step(u, 0.9);
          float aim = step(3.2, v) * (1.0 - step(3.9, v)) * step(0.14, abs(u - 0.5)) * (1.0 - step(0.3, abs(u - 0.5)));
          col = mix(col, shade(uPaint, s), clamp(centre + edges + keys + aim, 0.0, 1.0) * wide * 0.9);
          if (uNight > 0.02) {
            // white lights down both edges and the middle, a bar of green at each threshold
            float across = worldPer(u);
            float lv = (fract(v * 1.6) - 0.5) / 1.6;
            float edgeL = lightDot(vec2(lv, (min(u, 1.0 - u) - 0.015) * across), 0.028);
            float midL = lightDot(vec2((fract(v * 3.2) - 0.5) / 3.2, (u - 0.5) * across), 0.016) * step(0.6, v);
            float bar = (1.0 - smoothstep(0.03, 0.07, abs(v - 0.12))) * step(0.5, fract(u * 14.0));
            vec3 lc = vec3(1.0, 0.97, 0.9) * max(edgeL, midL * 0.7) + vec3(0.2, 1.0, 0.45) * bar;
            float l = clamp(max(lc.r, max(lc.g, lc.b)), 0.0, 1.0) * uNight;
            col = mix(col, lc / max(max(lc.r, max(lc.g, lc.b)), 1e-3), l);
            emit = max(emit, l * 0.85);
          }
        } else {
          float centre = 1.0 - smoothstep(0.035, 0.035 + uw, abs(u - 0.5));
          col = mix(col, shade(uPaintYellow, s), centre * wide * 0.85);
          if (uNight > 0.02) {
            // blue lights down both edges
            float edgeL = lightDot(vec2((fract(v * 2.2) - 0.5) / 2.2, (min(u, 1.0 - u) - 0.03) * worldPer(u)), 0.02);
            col = mix(col, vec3(0.25, 0.45, 1.0), edgeL * uNight);
            emit = max(emit, edgeL * uNight * 0.75);
          }
        }
      }
    } else if (pat == 37) {
      // ── desert: the valley floor. Gravel stipple, creosote, pale washes wandering through it.
      if (top) {
        float penD;
        col = desertLook(col, penD);
        pen = penD;
      } else {
        float penE;
        col = earthLook(col, penE);
        pen = penE;
      }
    } else if (pat == 38) {
      // ── lots: city ground. A faint grid of side streets; at night, a street lamp at every corner
      //    and down every block, which from the air is what Las Vegas is.
      if (top) {
        vec2 p = vW.xz;
        col *= 0.965 + 0.05 * n2(p * 0.3 + 5.0);
        vec2 grid = vec2(${LOT_GRID.x.toFixed(2)}, ${LOT_GRID.z.toFixed(2)});
        vec2 g = p / grid;
        vec2 f = abs(fract(g) - 0.5);                 // 0.5 on a street's centre line
        vec2 dist = (0.5 - f) * grid;                 // world units from the nearest street each way
        float sw = 0.07;
        vec2 dw = fwidth(p) * 0.9 + 1e-5;
        float street = max(1.0 - smoothstep(sw, sw + dw.x, dist.x), 1.0 - smoothstep(sw, sw + dw.y, dist.y));
        float show = fade(sw * 2.0);
#ifdef PIXEL
        // Pixel art: the ground is laid in square tiles fifty metres a side, as a city game's is, and
        // the builder says what each one is (LOT, mesh.ts): bare ground, a car park, back yards, paving.
        float kind = floor(vAux * 8.0 + 0.5);
        vec2 tg = p / 0.5; vec2 ti = floor(tg); vec2 tf = fract(tg);
        float tr = h1(ti + 9.1);
        float kerbs = clamp((0.5 * PX - 12.0) / 8.0, 0.0, 1.0);        // a tile's edge, once a tile is a dozen pixels
        vec3 lampCol = uSodium;
        float lamp = 0.0, glow = 0.0;
        if (kind > 0.5 && kind < 1.5) {
          // ── a car park: tarmac, double rows of stalls with an aisle between, and the cars in them
          col = shade(vec3(0.475, 0.468, 0.455), s) * (0.97 + 0.06 * tr);
          vec2 q = tr < 0.3 ? p.yx : p;
          float rowv = q.y / 0.18, fv = fract(rowv);
          float stall = q.x / 0.03;
          float inRow = step(fv, 0.6);
          vec2 cellId = vec2(floor(stall), floor(rowv) * 2.0 + step(0.3, fv));
          vec2 cf = vec2(fract(stall), fv < 0.3 ? fv / 0.3 : (fv - 0.3) / 0.3);       // across and down one stall
          float big = clamp((0.03 * PX - 1.1) / 0.9, 0.0, 1.0);     // a stall is a pixel wide
          float fine = clamp((0.03 * PX - 3.0) / 2.0, 0.0, 1.0);    // ... three or four
          // paint: the line between the two rows, and a tick between stalls
          float paintM = max(step(abs(fv - 0.3), 0.012), step(cf.x, 0.1) * 0.8) * inRow * fine;
          col = mix(col, shade(uPaint, s) * 0.9, paintM * 0.7);
          float full = 0.3 + 0.55 * h1(ti + 2.7);                   // how full this one is
          float car = step(0.14, cf.x) * step(cf.x, 0.86) * step(0.1, cf.y) * step(cf.y, 0.9) * inRow * step(h1(cellId + tr * 31.0), full);
          vec3 carC = shade(carPaint(h1(cellId * 1.7 + 2.0)), s) * (1.0 - 0.7 * uNight);
          carC = mix(carC, carC * 0.45, step(0.32, cf.y) * step(cf.y, 0.52) * fine);      // its glass
          col = mix(col, carC, car * big);
          // from far off, the grain of a full car park
          col *= 1.0 + (h1(floor(p / 0.045) + 5.5) - 0.5) * 0.2 * (1.0 - big) * full;
          // a planted island down one side of some tiles, and a tree in it now and then
          float island = max(step(tf.x, 0.04) * step(h1(ti + 1.0), 0.55), step(tf.y, 0.04) * step(h1(ti + 2.0), 0.55));
          col = mix(col, shade(vec3(0.66, 0.64, 0.59), s), island * kerbs);
          col = trees(col, p, 0.25, 0.09, 3.0, s);
          // lamps on masts, here and there
          vec2 d = (fract(p / 0.25) - 0.5) * 0.25;
          float mast = step(h1(floor(p / 0.25) + 7.0), 0.55);
          lamp = lightDot(d, 0.02) * mast;
          glow = (1.0 - smoothstep(0.02, 0.16, length(d))) * mast;
          lampCol = mix(uSodium, uLampCool, step(0.5, tr));
        } else if (kind > 1.5 && kind < 2.5) {
          // ── back yards: gravel and dirt, a lawn at some houses, a pool at a few
          vec2 yg = p / 0.17; vec2 yi = floor(yg); vec2 yf = fract(yg);
          float yr = h1(yi + 1.9);
          col = shade(vec3(0.8, 0.72, 0.56), s) * (0.96 + 0.08 * h1(yi + 6.1));
          float close = fade(0.17);
          vec2 lo = vec2(0.12 + 0.3 * h1(yi + 3.3), 0.12 + 0.3 * h1(yi + 7.7));
          float lawn = boxAA(yf, lo, lo + vec2(0.34, 0.3)) * step(yr, 0.34);
          col = mix(col, shade(vec3(0.42, 0.62, 0.3), s), mix(step(yr, 0.34) * 0.12, lawn, close));
          float deck = boxAA(yf, lo - vec2(0.04), lo + vec2(0.32, 0.24)) * step(0.9, yr);
          float swim = boxAA(yf, lo + vec2(0.02), lo + vec2(0.26, 0.18)) * step(0.9, yr);
          col = mix(col, shade(vec3(0.83, 0.81, 0.76), s), deck * close);
          col = mix(col, shade(uWater, s) * 1.08, swim * close);
          col = mix(col, shade(uShrub, s), step(0.985, h1(floor(p / 0.02) + 3.0)) * close * 0.8);
          col = trees(col, p + 0.05, 0.17, 0.36, 2.0, s);
          float porch = step(h1(yi + 4.4), 0.45);
          vec2 d = (yf - vec2(0.3 + 0.4 * h1(yi + 5.0), 0.3 + 0.4 * h1(yi + 8.0))) * 0.17;
          lamp = lightDot(d, 0.012) * porch;
          glow = (1.0 - smoothstep(0.01, 0.08, length(d))) * porch;
          lampCol = uLamp;
        } else if (kind > 2.5) {
          // ── paving: a resort's own ground. Pale slabs, ruled.
          col = shade(vec3(0.76, 0.73, 0.67), s) * (0.97 + 0.05 * tr);
          vec2 sl = abs(fract(p / 0.125) - 0.5);
          col = mix(col, col * 0.93, step(0.46, max(sl.x, sl.y)) * step(9.0, 0.125 * PX));
          col = trees(col, p, 0.2, 0.2, 1.0, s);
          vec2 d = (fract(p / 0.2) - 0.5) * 0.2;
          lamp = lightDot(d, 0.018);
          glow = 1.0 - smoothstep(0.02, 0.15, length(d));
          lampCol = uLamp;
        } else {
          // ── bare ground: a vacant lot. Dirt, scuffed, a bush here and there.
          col *= 0.97 + 0.06 * n2(p * 1.3 + 2.0);
          col = mix(col, shade(uShrub, s), step(0.992, h1(floor(p / 0.025) + 8.0)) * fade(0.1) * 0.8);
          col = trees(col, p, 0.3, 0.04, 4.0, s);
        }
        if (uNight > 0.02) {
          float l = lamp * uNight * (0.7 + 0.3 * tr);
          col = mix(col, lampCol, l);
          emit = max(emit, l * 0.55);
          keep = max(keep, glow * 0.34 * uNight);
          col = mix(col, col * (0.7 + 0.5 * lampCol), glow * 0.34 * uNight);
        }
#else
        col = mix(col, col * vec3(0.9, 0.9, 0.93), street * (0.35 + 0.5 * show));
        pen = max(band(dist.x - sw, 0.006), band(dist.y - sw, 0.006)) * 0.2 * show;
        if (uNight > 0.02) {
          // lamps along the streets
          float lx = lightDot(vec2(dist.x, (fract(p.y / 0.8 + 0.25) - 0.5) * 0.8), 0.028);
          float lz = lightDot(vec2((fract(p.x / 0.8 + 0.25) - 0.5) * 0.8, dist.y), 0.028);
          float l = max(lx, lz) * uNight * (0.7 + 0.3 * h1(floor(p / 0.8)));
          col = mix(col, uSodium, l);
          emit = max(emit, l * 0.55);
          // and the pool of light under each
          vec2 px_ = vec2(dist.x, (fract(p.y / 0.8 + 0.25) - 0.5) * 0.8), pz_ = vec2((fract(p.x / 0.8 + 0.25) - 0.5) * 0.8, dist.y);
          float pool = max(1.0 - smoothstep(0.03, 0.26, length(px_)), 1.0 - smoothstep(0.03, 0.26, length(pz_)));
          keep = max(keep, pool * 0.34 * uNight);
          col = mix(col, col * (0.7 + 0.5 * uSodium), pool * 0.34 * uNight);
        }
#endif
        // The town has no ruled border: over the first stretch inside its edge (the builder passes how
        // far inside a point is in edge) the desert comes in, along a line that wanders.
        if (vEdge < 3.3) {
          float e = vEdge + (n2(p * 0.23 + 17.0) - 0.5) * 2.6 + (n2(p * 1.1) - 0.5) * 0.5;
          float efw = max(fwidth(e), 1e-4);
          float town = smoothstep(1.5 - efw, 1.5 + efw, e);
          float penD;
          vec3 wild = desertLook(shade(uSand, s), penD);
          col = mix(wild, col, town);
          pen = mix(penD, pen, town);
          emit *= town;
          keep *= town;
        }
      }
    } else if (pat == 39) {
      // ── roofing: a flat commercial roof. Air handlers, a seam or two.
#ifdef PIXEL
      if (top) {
        // Pixel art: what stands on a flat roof in every city game. Air handlers: pale boxes, each with
        // its near sides and a shadow, the larger ones with a fan. They are painted, not built: a box
        // stands up from the roof by sliding its top along the way the camera looks.
        // (weathered: broad patches a tone apart, which the dither turns into the grain of an old roof)
        col *= 0.93 + 0.1 * n2(vW.xz * 1.4 + idSeed * 7.0);
        const float CS = 0.3;
        vec2 gq = vW.xz / CS; vec2 c = floor(gq); vec2 f = fract(gq);
        float r = h1(c + idSeed * 3.0);
        float showU = step(11.0, CS * PX);
        if (r > 0.56 && showU > 0.0) {
          vec3 fw = cross(uCamUp, uCamRight);                        // the way the camera looks
          vec2 rise = fw.xz / max(-fw.y, 0.25);                      // where a point one unit up is seen, over the roof
          vec2 size = vec2(0.2 + 0.24 * h1(c + 4.1), 0.18 + 0.2 * h1(c + 6.7));
          vec2 lo = vec2(0.22) + 0.14 * vec2(h1(c + 1.3), h1(c + 2.9));
          vec2 hi = lo + size;
          float tallU = 0.016 + 0.02 * h1(c + 8.3);
          vec2 lift = rise * tallU / CS;
          float topF = boxAA(f - lift, lo, hi);
          float body = max(topF, max(boxAA(f, lo, hi), boxAA(f - lift * 0.5, lo, hi)));
          vec2 thrownBy = -uLight.xz / max(uLight.y, 0.3) * tallU / CS;
          float shadow = max(boxAA(f - thrownBy, lo, hi), boxAA(f - thrownBy * 0.5, lo, hi)) * (1.0 - body);
          col = mix(col, col * 0.68, shadow * showU);
          // (the roof's own colour, brought toward a pale grey: a unit on a dark roof is not a white speck)
          vec3 unitCol = mix(base, r > 0.85 ? vec3(0.82, 0.83, 0.84) : (r > 0.7 ? vec3(0.62, 0.62, 0.61) : vec3(0.74, 0.72, 0.68)), 0.5);
          // which of its two near sides: the one past the top's edge across, or along
          vec2 over = f - lift;
          bool across = over.x < lo.x || over.x > hi.x;
          float sideTone = toneOf(across ? vec3(-sign(fw.x), 0.0, 0.0) : vec3(0.0, 0.0, -sign(fw.z)));
          col = mix(col, shade(unitCol, sideTone) * 0.9, (body - topF) * showU);
          vec3 topC = shade(unitCol, s);
          vec2 mid = (over - (lo + hi) * 0.5) / size;
          topC = mix(topC, topC * 0.6, step(length(mid), 0.3) * step(0.78, r) * step(18.0, CS * PX));
          col = mix(col, topC, topF * showU);
        }
      } else if (side) {
        col *= 0.98 + 0.04 * n2(wall * 1.3);
      }
#else
      if (top) {
        vec2 p = vW.xz * 4.2; vec2 c = floor(p); vec2 f = fract(p);
        float r = h1(c + idSeed * 3.0);
        vec2 lo = vec2(0.2 + 0.3 * h1(c + 1.3), 0.2 + 0.3 * h1(c + 2.9));
        vec2 hi = lo + vec2(0.22 + 0.2 * h1(c + 4.1), 0.2 + 0.16 * h1(c + 6.7));
        float unit = boxAA(f, lo, hi) * step(0.62, r) * fade(0.1);
        float shadow = boxAA(f, lo + vec2(0.04, 0.05), hi + vec2(0.05, 0.07)) * step(0.62, r) * fade(0.1);
        col = mix(col, col * 0.84, shadow * (1.0 - unit));
        col = mix(col, col * 1.06 + 0.02, unit);
        col *= 0.97 + 0.05 * n2(vW.xz * 0.9 + idSeed * 7.0);
        pen = lineAA(abs(fract(vW.x * 0.9 + idSeed) - 0.5), 0.008) * 0.12 * fade(1.0);
      } else if (side) {
        col *= 0.98 + 0.04 * n2(wall * 1.3);
      }
#endif
    } else if (pat == 40) {
      // ── facade: a low commercial wall. A band of shopfront at its foot, lit at night; plain above.
      //    With edge 1 it is a row of houses: small windows, and at night a lamp on in about half of them.
      if (side) {
        bool homes = vEdge > 0.5 && vEdge < 1.5;
        float h = vW.y - (vOrigin.y + vParams.w);
        float top_ = homes ? 0.045 : 0.1, foot = homes ? 0.016 : 0.012;
        float shop = (1.0 - smoothstep(top_, top_ + fwidth(vW.y), h)) * smoothstep(foot, foot + fwidth(vW.y), h);
        float gx = along * (homes ? 9.0 : 4.5);
        float bayId = floor(gx);
        float bay = (homes ? step(0.3, fract(gx)) * step(fract(gx), 0.75) : step(0.12, fract(gx))) * step(homes ? 0.25 : 0.3, h1(vec2(bayId, idSeed * 9.0)));
        float glass = shop * bay;
        col = mix(col, shade(mix(uGlassDay, base, 0.25), s), glass * (0.4 + 0.6 * fade(0.2)) * (homes ? fade(0.11) : 1.0));
        col *= 0.98 + 0.04 * n2(wall * 1.3);
        if (uNight > 0.01) {
          float r = h1(vec2(bayId, idSeed * 5.0));
          float lit = homes ? step(r, 0.5) * smoothstep(r, r + 0.3, uNight) : step(r, 0.8) * smoothstep(0.1, 0.5, uNight);
          // From far off a house's window is less than a pixel: the whole band glows a little instead.
          float far = homes ? 1.0 - fade(0.11) : 0.0;
          float on = mix(glass * lit, shop * 0.4 * smoothstep(0.2, 0.7, uNight), far) * vParams.x;
          col = mix(col, mix(uLamp, uLampCool, step(0.7, h1(vec2(bayId, 3.0)))), on);
          emit = on * (homes ? 0.5 : 0.6);
        }
      }
    }

    // ── pencil hatching in the shade, laid on the surface itself (see hatchLayer): it stays put when
    //    the view pans, orbits or zooms.
    bool flatish = abs(n.y) > 0.7;
    vec2 hp = flatish ? vW.xz : vec2(dot(vW.xz, tang), vW.y);
    float ang = (flatish ? 0.35 : 0.95) + (h1(vId * 91.7) - 0.5) * 0.4;
    vec2 hd = vec2(cos(ang), sin(ang));
    float depth = s > 0.95 ? 0.22 : (s > 0.85 ? 0.5 : (s > 0.75 ? 0.8 : 1.0));
    // Grounding: a cooler, darker tone, and the pencil pressed harder there.
#ifdef PIXEL
    float gnd = grounding(n) * uGround;      // a shadow falls on whatever is under it: a street as well as a lawn
#else
    float gnd = hatchable > 0.2 ? grounding(n) * uGround : 0.0;
#endif
#ifdef PIXEL
    col *= mix(vec3(1.0), vec3(0.56, 0.58, 0.72), gnd * (1.0 - emit));
#else
    col *= mix(vec3(1.0), vec3(0.76, 0.77, 0.9), gnd * (1.0 - emit));
    depth = max(depth, gnd * 1.15);
    float amount = hatchLayer(hp, hd, 0.0) * depth;
    if (s < 0.75) {
      // the darkest faces get a second, crossing layer
      amount = max(amount, hatchLayer(hp / 1.3, vec2(-hd.y, hd.x), 9.0) * 0.6);
    }
    col *= 1.0 - uHatch * hatchable * amount * 0.17 * (1.0 - emit);
#endif
    col = mix(col, uInk, clamp(pen * uPencil, 0.0, 1.0) * (1.0 - emit));
  }

  // ── the city's own light: whatever shines nearby lights this too, and it keeps that much of its
  //    colour through the night. Strongest at street level, fading up a wall.
  if (uLightAmt > 0.0 && emit < 0.98) {
    // A wall is lit by what is in front of it, not by what is behind it.
    vec2 from = side ? vW.xz + normalize(n.xz + 1e-5) * 0.4 : vW.xz;
    vec3 L = texture(tLight, mapUv(from)).rgb;
    L = L * L * 4.0;                       // stored as a square root (engine/lightbake.ts)
    float rise = max(vW.y - 0.05, 0.0);
    L *= uLightAmt / (1.0 + rise * rise * 0.22);
    float Lm = max(L.r, max(L.g, L.b));
    if (Lm > 0.003) {
      vec3 hue = L / Lm;
      float k = 1.0 - exp(-Lm * 2.4);
      col = mix(col, col * (0.5 + 0.8 * hue) + hue * 0.05, k * (1.0 - emit));
      keep = max(keep, k * 0.92);
    }
  }

  keep = max(keep, clamp(vParams.z, 0.0, 1.0) * 0.45);
  float lit = 0.5 * clamp(keep, 0.0, 1.0);
  float a = emit <= 0.0 ? lit : mix(lit, 0.5 + 0.5 * clamp(emit, 0.0, 1.0), smoothstep(0.0, 0.18, emit));
  // Seen under the pointer (param c of the slot): lifted a little toward the paper, like a highlighter's pass.
  col = mix(col, vec3(1.0, 0.93, 0.7), clamp(vParams.z, 0.0, 1.0) * 0.16);
  oColor = vec4(toSrgb(col), a);
  oId = vec4(normalize(vVN).xy * 0.5 + 0.5, vId);
#endif
}
`;
