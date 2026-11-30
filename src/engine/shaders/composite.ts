// Adapted from littlecity.io by Derek Yao and contributors (MIT licence).
// https://github.com/yaoderek/littlecity.io  ·  original file: src/render/shaders/composite.ts
//
// What is Derek Yao's: the ink (lines found from depth, ink id and normal; the pen's wobble that
// travels with the drawing), the grade's arithmetic, the stars, and the paper's grain.
// What is new for Mini Las Vegas: the sky washed onto the paper (a dusk that is peach low and
// violet high, a night that is deep blue with the city's glow round the table), the bloom laid over
// the page, the moon in tonight's phase, and the reading of the fourth channel (surface.ts). Fly
// mode, the ghost preview, the festival and the mist are gone.
//
// Line weight answers to zoom (LOOK.inkWidth*, view.ts): thin and even at the overview, and up
// close the outline of a thing (a depth jump) grows to about a pixel and a half while the lines
// inside it (seams, creases) stay under a pixel.
//
// Ink. A line is drawn wherever, between a pixel and its four neighbours at the pen's half-width,
//   the depth jumps        (a silhouette: one thing in front of another),
//   the ink id changes     (a seam between two surfaces), or
//   the normal turns       (a crease).
// The depth test compares the second difference of depth, which is zero on any flat surface however
// steeply it is seen, so the ground never turns black at low camera angles and thresholds are in
// world units.
//
// The pen: line position wanders by up to about half a CSS pixel and the weight and ink density
// swell and thin slowly along the stroke. The noise lives on the things drawn (see penAt), so a line
// keeps its own wobble when the view pans, orbits or zooms instead of crawling through a noise field
// fixed to the screen.
//
// Then the grade (src/sky/grade.ts), the bloom of everything that shines, stars and the moon on the
// bare paper, and last the paper grain, added after everything so that it survives at any brightness.

import { COLOR, NOISE } from './surface';

/** A triangle that covers the screen. */
export const screenVertex = /* glsl */ `
precision highp float;
in vec3 position;
out vec2 vUv;
void main(){
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

/**
 * The paper, drawn behind everything: the sheet the diorama floats above, with the diorama's soft
 * shadow on it, the sky washed over it in watercolour, and at night the city's glow round the table.
 * It is written already graded (its fourth channel says "keep this colour"), so the sky is exactly
 * the colour the hour asks for.
 */
export const paperFragment = /* glsl */ `
precision highp float;
in vec2 vUv;
uniform vec3 uPaper;        // sRGB
uniform vec3 uInk;          // sRGB, graded
uniform vec3 uTint;         // the grade's tint and lift: what the hour does to bare paper
uniform vec3 uLift;
uniform vec3 uSkyTop;       // the wash at the top of the page, and low on it (sRGB)
uniform vec3 uSkyLow;
uniform float uSkyAmt;      // how much of the paper the wash covers, 0 to 1
uniform vec3 uCityGlow;     // the colour of the city's glow on the paper at night, times its strength
uniform vec3 uEye;          // centre of the camera plane
uniform vec3 uRight;        // camera right * half width
uniform vec3 uUp;           // camera up * half height
uniform vec3 uForward;
uniform vec4 uSlab;         // centre x, centre z, half size x, half size z
uniform float uShadowY;
uniform float uShadow;
uniform vec2 uOut;          // the canvas, CSS pixels
layout(location = 0) out vec4 oColor;
layout(location = 1) out vec4 oId;
${NOISE}
float sdRound(vec2 p, vec2 b, float r){ vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
void main(){
  vec2 ndc = vUv * 2.0 - 1.0;
  vec2 fc = vUv * uOut;
  vec3 p = uEye + uRight * ndc.x + uUp * ndc.y;
  // Where this pixel's ray meets the sheet of paper the diorama floats above.
  float t = (uShadowY - p.y) / min(uForward.y, -0.01);
  vec3 hit = p + uForward * t;
  vec3 col = uPaper * uTint + uLift;
  // The sky: a wash laid from the top of the page, uneven as a loaded brush leaves it, thinning downward.
  float blot = n2(fc * 0.0035 + 3.0) * 0.6 + n2(fc * 0.011 + 9.0) * 0.4;
  float h = vUv.y + (blot - 0.5) * 0.3;
  vec3 wash = mix(uSkyLow, uSkyTop, smoothstep(0.05, 0.95, h));
  float lay = uSkyAmt * (0.82 + 0.18 * blot);
  col = mix(col, wash, clamp(lay, 0.0, 1.0));
  // The city's glow on the paper round the table.
  float dTable = sdRound(hit.xz - uSlab.xy, uSlab.zw, 4.0);
  col += uCityGlow * exp(-max(dTable, 0.0) / 9.0) * (0.75 + 0.25 * blot);
  // The table's shadow.
  float d = sdRound(hit.xz - uSlab.xy - vec2(-1.2, -2.0), uSlab.zw, 5.0);
  float sh = uShadow * (1.0 - smoothstep(-3.0, 6.0, d));
  col = mix(col, uInk, sh);
  oColor = vec4(col, 0.5);
  oId = vec4(0.5, 0.5, 0.0, 0.0);
}
`;

export const compositeFragment = /* glsl */ `
precision highp float;
precision highp sampler2D;
precision highp sampler3D;
in vec2 vUv;
out vec4 oColor;

uniform sampler2D tColor;
uniform sampler2D tId;
uniform sampler2D tDepth;
uniform sampler3D tNoise;
uniform sampler2D tBloom;
#ifdef INK_TEX
uniform sampler2D tInk;
#endif
uniform vec2 uOut;         // this pass's target size, device pixels
uniform float uPR;         // device pixels per CSS pixel in this target
uniform float uTime;
uniform vec3 uEye;         // the camera: centre of its plane, right and up times the half size,
uniform vec3 uRight;       // the way it looks, and the near plane's distance (world units)
uniform vec3 uUp;
uniform vec3 uForward;
uniform float uNear;
uniform float uCss;        // CSS pixels per world unit
uniform float uThick;      // line width of a silhouette, CSS pixels
uniform float uInner;      // width of seams and creases, as a share of it
uniform float uDepthRange; // far - near, world units
uniform float uDepthT;     // depth jump threshold, world units
uniform vec3 uWeights;     // ink strength of a silhouette, a seam, a crease
uniform float uSoft;       // the strength of a line that lies wholly within the background
uniform float uWobble;
uniform float uPaperAmt;
uniform vec3 uInk;
uniform vec3 uTint;
uniform vec3 uLift;
uniform float uSat;
uniform vec3 uShadeTint;   // the tint of faces turned away from the light
uniform vec3 uLightView;   // the light's direction in view space
uniform float uChroma;
uniform float uContrast;
uniform vec3 uStar;
uniform float uStars;
uniform float uBloom;      // how strongly what shines spreads over the page
uniform float uMoon;       // the moon's age: 0 new, 0.25 first quarter, 0.5 full, 0.75 last quarter
uniform float uMoonUp;     // 0 to 1: whether it is drawn at all
uniform float uVignette;
uniform float uLevels;     // pixel art: how many levels of each colour the page is reduced to
uniform float uDither;     // ... and how strongly an ordered dither stands in for the shades between
uniform float uOutline;    // ... and how much of the colour under an outline is left
uniform float uRim;        // ... how pale the line round the top of a roof is
uniform vec3 uUpView;      // straight up, as the camera sees it

${NOISE}
${COLOR}

// Value noise in 3D, four channels at once: a 32-cube of random values (view.ts) read with the
// hardware's filtering at smoothed coordinates, so it is as smooth as computed value noise for one
// texture read instead of eight hashes.
vec4 n3(vec3 p){
  vec3 i = floor(p), f = p - i;
  return texture(tNoise, (i + f * f * (3.0 - 2.0 * f) + 0.5) / 32.0);
}

// The pen at this pixel: x, y the line's wobble (-0.5 to 0.5, CSS pixels), z its weight and w its
// ink density (0 to 1, slow). The noise is read at the world point under the pixel, so it travels
// with the drawing. Across an outline the two sides lie far apart, so it is read at the nearest
// surface within two pixels: both sides of a line, and the line itself, share one point. Its scale
// follows the zoom in powers of two, blended (as the hatching's spacing is), so the wobble stays
// about five pixels long at every zoom and nothing jumps while zooming.
vec4 penAt(vec2 uv){
  vec2 r = 2.0 * uPR / uOut;
  float d = texture(tDepth, uv).x;
#ifndef INK_TEX
  d = min(d, min(texture(tDepth, uv + vec2(r.x, 0.0)).x, texture(tDepth, uv - vec2(r.x, 0.0)).x));
  d = min(d, min(texture(tDepth, uv + vec2(0.0, r.y)).x, texture(tDepth, uv - vec2(0.0, r.y)).x));
#endif
  vec2 ndc = uv * 2.0 - 1.0;
  vec3 p = uEye + uRight * ndc.x + uUp * ndc.y + uForward * (uNear + d * uDepthRange);
  float lod = log2(max(uCss, 1e-3));
  float o = floor(lod), fr = lod - o, s = exp2(o);
  vec2 slow = mix(n3(p * s * 0.04 + 41.0).zw, n3(p * s * 0.08 + 41.0).zw, fr);
#ifdef INK_TEX
  return vec4(0.0, 0.0, slow);          // the lines were found in the ink pass; only the density is left
#else
  vec2 wob = mix(n3(p * s * 0.21).xy, n3(p * s * 0.42).xy, fr);
  return vec4(wob - 0.5, slow);
#endif
}

vec3 decN(vec4 s){ vec2 xy = s.xy * 2.0 - 1.0; return vec3(xy, sqrt(max(0.0, 1.0 - dot(xy, xy)))); }

// The background (the ground, roads, ordinary houses, far mountains) has ink ids of its own, from
// 61440 up: a high byte of 240 or more (engine/mesh.ts, SOFT_INK). A line with background on both
// sides of it is drawn in a lighter pencil; a line round anything else keeps its full weight.
float softId(vec4 s){ return step(239.5 / 255.0, s.z); }
// ... and one id (65535: both bytes full) is for what the pen leaves alone, water in the air: no line
// is drawn where it is on either side.
float quietId(vec4 s){ return step(254.5 / 255.0, s.z) * step(254.5 / 255.0, s.w); }
float gSoft = 0.0;
float gQuiet = 0.0;

// px is the pen's half-width for silhouettes; seams and creases, the lines inside a shape, are
// drawn with a finer one (uInner of it), so a close-up keeps a delicate interior and a firm outline.
// Seams and creases: the ink id changes or the normal turns between a point and its four neighbours.
float surfaceEdgeAt(vec2 uv, vec2 px){
  vec4 s0 = texture(tId, uv);
  vec3 n0 = decN(s0);
  vec2 ox = vec2(px.x * uInner, 0.0), oy = vec2(0.0, px.y * uInner);
  vec4 sa = texture(tId, uv + ox), sb = texture(tId, uv - ox), sc = texture(tId, uv + oy), sd = texture(tId, uv - oy);
  gSoft = min(softId(s0), min(min(softId(sa), softId(sb)), min(softId(sc), softId(sd))));
  gQuiet = max(quietId(s0), max(max(quietId(sa), quietId(sb)), max(quietId(sc), quietId(sd))));
  float eId = step(0.5 / 255.0, abs(sa.z - s0.z) + abs(sa.w - s0.w));
  eId = max(eId, step(0.5 / 255.0, abs(sb.z - s0.z) + abs(sb.w - s0.w)));
  eId = max(eId, step(0.5 / 255.0, abs(sc.z - s0.z) + abs(sc.w - s0.w)));
  eId = max(eId, step(0.5 / 255.0, abs(sd.z - s0.z) + abs(sd.w - s0.w)));
  float turn = min(min(dot(n0, decN(sa)), dot(n0, decN(sb))), min(dot(n0, decN(sc)), dot(n0, decN(sd))));
  float eN = 1.0 - smoothstep(0.8, 0.9, turn);
  return max(eId * uWeights.y, eN * uWeights.z);
}

// Silhouettes: the depth jumps. Depth is read at whole texels, the same distance either side of the
// centre, so that the second difference is exactly zero across a flat surface at any slant and any
// zoom, and large across a jump. At the frame's edge the centre is pulled in until both sides exist.
float depthEdgeAt(vec2 uv, vec2 px){
  ivec2 size = textureSize(tDepth, 0);
  ivec2 o = min(max(ivec2(1), ivec2(px * vec2(size) + 0.5)), (size - 1) / 2);
  ivec2 c = clamp(ivec2(floor(uv * vec2(size))), o, size - 1 - o);
  float dm = texelFetch(tDepth, c, 0).x;
  float da = texelFetch(tDepth, c + ivec2(o.x, 0), 0).x, db = texelFetch(tDepth, c - ivec2(o.x, 0), 0).x;
  float dc = texelFetch(tDepth, c + ivec2(0, o.y), 0).x, dd = texelFetch(tDepth, c - ivec2(0, o.y), 0).x;
  float jump = max(abs(da + db - 2.0 * dm), abs(dc + dd - 2.0 * dm)) * uDepthRange;
  vec4 s0 = texture(tId, uv);
  float drawn = step(0.5 / 255.0, s0.z + s0.w);   // bare paper has ink id 0 and no depth of its own
  return smoothstep(uDepthT, uDepthT * 2.0, jump) * drawn * uWeights.x;
}

// Four rotated sub-samples, a pixel's width apart: cheap anti-aliasing for the ink. Where the picture
// is not super-sampled, silhouettes (the wider outline) keep two: the other two would read the same
// depth texels. Where it is (FINE_DEPTH), each tap has depth texels of its own.
float edge(vec2 uv, float thick){
  vec2 px = thick * uPR * 0.5 / uOut;
  vec2 q = 0.5 / uOut;
  vec2 t1 = vec2(q.x, 0.5 * q.y), t2 = vec2(-0.5 * q.x, q.y), t3 = vec2(-q.x, -0.5 * q.y), t4 = vec2(0.5 * q.x, -q.y);
  // (Each tap is weighed by whether it lies wholly in the background: surfaceEdgeAt leaves that in gSoft.)
#ifdef FINE_DEPTH
  float e = 0.0;
  float s1 = surfaceEdgeAt(uv + t1, px); e += max(s1, depthEdgeAt(uv + t1, px)) * mix(1.0, uSoft, gSoft) * (1.0 - gQuiet);
  float s2 = surfaceEdgeAt(uv + t2, px); e += max(s2, depthEdgeAt(uv + t2, px)) * mix(1.0, uSoft, gSoft) * (1.0 - gQuiet);
  float s3 = surfaceEdgeAt(uv + t3, px); e += max(s3, depthEdgeAt(uv + t3, px)) * mix(1.0, uSoft, gSoft) * (1.0 - gQuiet);
  float s4 = surfaceEdgeAt(uv + t4, px); e += max(s4, depthEdgeAt(uv + t4, px)) * mix(1.0, uSoft, gSoft) * (1.0 - gQuiet);
  return 0.25 * e;
#else
  float s1 = surfaceEdgeAt(uv + t1, px); float k1 = mix(1.0, uSoft, gSoft) * (1.0 - gQuiet);
  float s2 = surfaceEdgeAt(uv + t2, px); float k2 = mix(1.0, uSoft, gSoft) * (1.0 - gQuiet);
  float s3 = surfaceEdgeAt(uv + t3, px); float k3 = mix(1.0, uSoft, gSoft) * (1.0 - gQuiet);
  float s4 = surfaceEdgeAt(uv + t4, px); float k4 = mix(1.0, uSoft, gSoft) * (1.0 - gQuiet);
  float surf = 0.25 * (s1 * k1 + s2 * k2 + s3 * k3 + s4 * k4);
  float depth = 0.5 * (depthEdgeAt(uv + t1, px) * k1 + depthEdgeAt(uv + t3, px) * k3);
  return max(surf, depth);
#endif
}

#ifdef PIXEL
// Pixel art (after Isometric NYC: "every object must have a sharp, jagged, non-anti-aliased pixel
// outline"). One sample a pixel and no smoothing, and every line a single pixel wide.
//
//   x  the dark line: where one thing is in front of another, on the nearer of the two; at a seam
//      between two materials; and in an inner corner (the foot of a wall), where the depth bends inward.
//   y  the pale line: round the top of every roof, just inside its outline. An outer corner (where
//      the depth bends outward: a roof's edge above its own wall) gets no dark line at all.
const int BAYER[16] = int[16](0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5);
vec2 edgePixel(vec2 uv){
  ivec2 size = textureSize(tDepth, 0);
  ivec2 c = clamp(ivec2(floor(uv * vec2(size))), ivec2(2), size - 3);
  vec4 s0 = texelFetch(tId, c, 0);
  vec4 sa = texelFetch(tId, c + ivec2(1, 0), 0), sb = texelFetch(tId, c - ivec2(1, 0), 0);
  vec4 sc = texelFetch(tId, c + ivec2(0, 1), 0), sd = texelFetch(tId, c - ivec2(0, 1), 0);
  float soft = min(softId(s0), min(min(softId(sa), softId(sb)), min(softId(sc), softId(sd))));
  float quiet = max(quietId(s0), max(max(quietId(sa), quietId(sb)), max(quietId(sc), quietId(sd))));
  float eId = max(step(0.5 / 255.0, abs(sa.z - s0.z) + abs(sa.w - s0.w)), step(0.5 / 255.0, abs(sc.z - s0.z) + abs(sc.w - s0.w)));
  vec3 n0 = decN(s0), na = decN(sa), nb = decN(sb), nc = decN(sc), nd = decN(sd);
  float dm = texelFetch(tDepth, c, 0).x;
  float da = texelFetch(tDepth, c + ivec2(1, 0), 0).x, db = texelFetch(tDepth, c - ivec2(1, 0), 0).x;
  float dc = texelFetch(tDepth, c + ivec2(0, 1), 0).x, dd = texelFetch(tDepth, c - ivec2(0, 1), 0).x;
  // The second difference of depth is nothing on any flat surface however steeply it is seen. What
  // counts as a jump grows with the size of a pixel on the ground, so a kink between a roof and its
  // wall seen from far off is not taken for one.
  float limit = max(uDepthT, 2.4 / max(uCss * uPR, 1e-3)) / uDepthRange;
  // Along each axis: is there a jump, and is this pixel on the near side of it? (The jump is on the
  // side whose step in depth is the larger; this pixel is the nearer one if that neighbour is farther.)
  float fx = da - dm, bx = dm - db, fy = dc - dm, by = dm - dd;
  float kx = fx - bx, ky = fy - by;
  float jx = step(limit, abs(kx)), jy = step(limit, abs(ky));
  float nx = abs(fx) > abs(bx) ? step(0.0, fx) : step(bx, 0.0);
  float ny = abs(fy) > abs(by) ? step(0.0, fy) : step(by, 0.0);
  float drawn = step(0.5 / 255.0, s0.z + s0.w);
  float apart = max(jx, jy);
  float outline = max(jx * nx, jy * ny) * drawn;
  // A crease is a turn of the surface with no jump. Seen from outside, a solid's depth bends upward
  // across an outer corner and downward across an inner one, whichever way the corner runs.
  float tx = 1.0 - step(0.86, dot(n0, na)), ty = 1.0 - step(0.86, dot(n0, nc));
  float inner = max(tx * (1.0 - jx) * step(kx, 0.0), ty * (1.0 - jy) * step(ky, 0.0));
  float dark = max(outline * uWeights.x, (1.0 - apart) * max(eId * uWeights.y, inner * uWeights.z));

  // The pale line. This pixel is a roof's (it faces straight up), and either the wall under that
  // roof begins at the next pixel, or the next pixel is the roof's dark outline.
  float up0 = step(0.9, dot(n0, uUpView));
  float wa = 1.0 - step(0.6, dot(na, uUpView)), wb = 1.0 - step(0.6, dot(nb, uUpView));
  float wc = 1.0 - step(0.6, dot(nc, uUpView)), wd = 1.0 - step(0.6, dot(nd, uUpView));
  float da2 = texelFetch(tDepth, c + ivec2(2, 0), 0).x, db2 = texelFetch(tDepth, c - ivec2(2, 0), 0).x;
  float dc2 = texelFetch(tDepth, c + ivec2(0, 2), 0).x, dd2 = texelFetch(tDepth, c - ivec2(0, 2), 0).x;
  // (Only where the roof runs on for two pixels more the other way: a roof three pixels wide is not
  // all rim.)
  float ra = (1.0 - wa) * step(abs(da2 - 2.0 * da + dm), limit * 0.5), rb = (1.0 - wb) * step(abs(db2 - 2.0 * db + dm), limit * 0.5);
  float rc = (1.0 - wc) * step(abs(dc2 - 2.0 * dc + dm), limit * 0.5), rd = (1.0 - wd) * step(abs(dd2 - 2.0 * dd + dm), limit * 0.5);
  float brow = max(max(wa * rb, wb * ra) * (1.0 - jx) * step(0.0, kx), max(wc * rd, wd * rc) * (1.0 - jy) * step(0.0, ky));
  // (The neighbour is an outline pixel if the jump lies beyond it and it is on the near side.)
  float oa = step(limit, (da2 - da) - fx) * (1.0 - wa), ob = step(limit, (db2 - db) + bx) * (1.0 - wb);
  float oc = step(limit, (dc2 - dc) - fy) * (1.0 - wc), od = step(limit, (dd2 - dd) + by) * (1.0 - wd);
  float inside = max(max(oa * rb, ob * ra), max(oc * rd, od * rc));
  // Only once a roof is a few pixels across: from far off a rim round every house is so much grit.
  float near = step(26.0, uCss * uPR);
  float pale = up0 * drawn * (1.0 - outline) * max(brow, inside) * near * (1.0 - eId * (1.0 - apart));
  return vec2(dark * mix(1.0, uSoft, soft), pale) * (1.0 - quiet);
}
#endif

void main(){
  vec2 fc = gl_FragCoord.xy / uPR;     // CSS pixels, so grain and wobble do not depend on the pixel ratio
  float steady = min(uWobble, 1.0);

#ifdef PIXEL
  vec4 pen = vec4(0.0, 0.0, 0.5, 0.5);
  vec2 lines = edgePixel(vUv);
  float e = lines.x;
#else
  vec4 pen = penAt(vUv);
#ifndef INK_TEX
  float weight = mix(1.0, 0.72 + 0.56 * pen.z, steady);
  float e = edge(vUv + pen.xy * uWobble * uPR / uOut, uThick * weight);
#else
  float e = texture(tInk, vUv).r;
#endif
#endif

#if defined(INK_ONLY)
  oColor = vec4(e, e, e, 1.0);
#else
  vec4 c0 = texture(tColor, vUv);
  vec4 sid = texture(tId, vUv);
  float bg = 1.0 - step(0.5 / 255.0, sid.z + sid.w);     // bare paper
  vec3 col = c0.rgb;
  // The fourth channel (surface.ts): up to a half, how much of its own colour the surface keeps
  // through the night; above it, a thing that shines.
  float keep = clamp(c0.a * 2.0, 0.0, 1.0);
  float shine = clamp(c0.a * 2.0 - 1.0, 0.0, 1.0);

  // The grade: the whole page is tinted. What is lit keeps its own colour.
  // (src/sky/grade.ts has the same arithmetic as gradeColor(); change both together.)
  //   chroma    materials are pushed apart in hue first, so a strong tint cannot merge them;
  //   contrast  pale things keep their brightness and mid-tones drop;
  //   tint      warm (or moonlit) on faces turned to the light, cool on faces turned away.
  const vec3 LUM = vec3(0.299, 0.587, 0.114);
  vec3 g = mix(vec3(dot(col, LUM)), col, uChroma);
  g *= pow(max(dot(g, LUM), 1e-3), uContrast - 1.0);
  float facing = mix(dot(decN(sid), uLightView), 1.0, bg);
  g *= mix(uShadeTint, uTint, smoothstep(-0.15, 0.35, facing));
  g = mix(vec3(dot(g, LUM)), g, uSat) + uLift;
  g = mix(g, col, keep);

  if (uStars > 0.0) {
    vec2 sc = fc / 27.0; vec2 ci = floor(sc); vec2 f = fract(sc) - 0.5;
    float r = h1(ci);
    vec2 d = (f - (vec2(h1(ci + 1.7), h1(ci + 5.3)) - 0.5) * 0.7) * 27.0;
    float size = 0.7 + 1.5 * h1(ci + 9.1);
    float twinkle = 0.7 + 0.3 * sin(uTime * (0.8 + r * 2.0) + r * 40.0);
    float star = 1.0 - smoothstep(size * 0.55, size, length(d));
    // the bigger ones are drawn as a little four-point sparkle
    star = max(star, (1.0 - smoothstep(0.0, 0.5, min(abs(d.x), abs(d.y)))) * (1.0 - smoothstep(size, size * 2.6, length(d))) * step(1.6, size));
    // Over a city this bright only the strong stars show: fewer than a village sky has.
    g = mix(g, uStar, star * step(0.88, r) * twinkle * uStars * bg);
    // Rarely, a shooting star: in one window of ~23 s in four, a short bright streak across the
    // paper that draws itself and is gone in under a second.
    float win = floor(uTime / 23.0);
    float tw = uTime - win * 23.0;
    if (h1(vec2(win, 7.7)) > 0.75 && tw < 0.9) {
      vec2 s0 = vec2(h1(vec2(win, 1.3)), 0.55 + 0.4 * h1(vec2(win, 2.9))) * uOut / uPR;
      vec2 sd = normalize(vec2(-1.0, -0.45 - 0.3 * h1(vec2(win, 4.1))));
      float len = 140.0 * tw / 0.9;
      vec2 rel = fc - s0;
      float along = dot(rel, sd), off = abs(dot(rel, vec2(-sd.y, sd.x)));
      float trail = step(0.0, along) * step(along, len) * (along / max(len, 1.0));
      float fadeOut = 1.0 - smoothstep(0.6, 0.9, tw);
      g = mix(g, uStar, (1.0 - smoothstep(0.4, 1.4, off)) * trail * fadeOut * uStars * bg);
    }
  }
  if (uMoonUp > 0.0) {
    // The moon as it is tonight: a pale disc with a pencilled rim, high on the page's right, on bare
    // paper only. Its lit part is the part the sun really lights this evening (src/sky/solar.ts).
    float R = 25.0;
    vec2 mc = vec2(uOut.x / uPR - 118.0, uOut.y / uPR - 104.0);
    vec2 q = (fc - mc) / R;
    float md = length(q);
    float disc = 1.0 - smoothstep(1.0, 1.06, md);
    float k = cos(6.2831853 * uMoon);
    float limb = sqrt(max(0.0, 1.0 - q.y * q.y));
    // waxing: lit on the right; waning: on the left (as seen from the northern hemisphere)
    float edgeX = uMoon < 0.5 ? q.x - k * limb : -q.x - k * limb;
    float lit = disc * smoothstep(-0.04, 0.04, edgeX);
    float mrim = (1.0 - smoothstep(0.0, 0.05, abs(md - 1.03))) * 0.5;
    float seas = 0.82 + 0.18 * n2(q * 3.1 + 2.0) - 0.08 * smoothstep(0.5, 0.2, length(q - vec2(-0.25, 0.3)));
    g = mix(g, uStar * 1.04 * seas, lit * uMoonUp * bg);
    g = mix(g, uStar, disc * (1.0 - lit) * 0.06 * uMoonUp * bg);      // earthshine on the dark part
    g = mix(g, uInk, mrim * uMoonUp * bg * 0.45);
  }

  float dens = mix(1.0, 0.8 + 0.2 * pen.w, steady);
  // A light is not swallowed by its own outline.
  dens *= 1.0 - shine * 0.55;
#ifdef PIXEL
  // An outline is the colour under it, much darkened: a tan wall has a brown edge, a tree a deep green one.
  g = mix(g, mix(g * uOutline, uInk, 0.18), clamp(e, 0.0, 1.0) * dens);
  // ... and the rim of a roof is the roof's own colour, much lightened: a coping, a parapet's top.
  g = mix(g, mix(g, vec3(dot(uTint, vec3(0.3333))), 0.5) * 1.12 + 0.04, clamp(lines.y, 0.0, 1.0) * uRim * (1.0 - shine));
  // A line is one flat colour of the palette along its whole length: no dither breaks it into dots.
  float lined = step(0.3, max(e * dens, lines.y * uRim));
#else
  g = mix(g, uInk, clamp(e * 1.15, 0.0, 1.0) * dens);
#endif

  // Everything that shines spreads over the page: laid on as light is, never darkening.
  if (uBloom > 0.0) {
    vec3 bl = texture(tBloom, vUv).rgb * uBloom;
    g = 1.0 - (1.0 - clamp(g, 0.0, 1.0)) * (1.0 - clamp(bl, 0.0, 1.0));
    g += max(bl - 1.0, 0.0) * 0.3;
  }

  // Paper grain, after everything: per-pixel tooth, short fibres, soft mottling, the odd fleck.
  float speck = h1(floor(fc)) - 0.5;
  float fibre = n2(vec2(fc.x * 0.08 + fc.y * 0.03, fc.y * 0.9 - fc.x * 0.25)) - 0.5;
  float mott = (n2(fc * 0.011) - 0.5) + 0.6 * (n2(fc * 0.032 + 5.0) - 0.5);
  float fleck = step(0.9965, h1(floor(fc * 0.5) + 3.1));
  float grain = speck * 0.05 + fibre * 0.04 + mott * 0.05 - fleck * 0.06;
  float page = 0.4 + 0.6 * dot(uTint, vec3(0.3333));     // darker paper shows less tooth
  g += uPaperAmt * grain * mix(0.36, 1.0, bg) * page * (1.0 - shine);

  // The corners of the page fall away a little at night, as the eye's do.
  vec2 vq = (vUv - 0.5) * vec2(1.1, 1.0);
  g *= 1.0 - uVignette * smoothstep(0.35, 0.95, length(vq));
#ifdef PIXEL
  // An indexed palette, as on the screens of the late nineties: each colour is one of a few levels,
  // and a Bayer pattern stands in for every shade between two of them. No smooth gradients anywhere.
  // The dither is for broad plain things (a roof, a road, a wall, the glow round a lamp). A detail is
  // drawn solid: where a pixel is unlike its neighbours (a window, a car, a parapet) it takes the
  // nearest colour of the palette outright.
  ivec2 ip = ivec2(gl_FragCoord.xy);
  ivec2 top = textureSize(tColor, 0) - 1;
  vec3 qa = abs(c0.rgb - texelFetch(tColor, min(ip + ivec2(1, 0), top), 0).rgb), qb = abs(c0.rgb - texelFetch(tColor, max(ip - ivec2(1, 0), ivec2(0)), 0).rgb);
  vec3 qc = abs(c0.rgb - texelFetch(tColor, min(ip + ivec2(0, 1), top), 0).rgb), qd = abs(c0.rgb - texelFetch(tColor, max(ip - ivec2(0, 1), ivec2(0)), 0).rgb);
  vec3 unlike = max(max(qa, qb), max(qc, qd));
  float plain = 1.0 - smoothstep(0.035, 0.09, max(unlike.r, max(unlike.g, unlike.b)));
  ivec2 bp = ip & 3;
  float bayer = (float(BAYER[bp.y * 4 + bp.x]) + 0.5) / 16.0 - 0.5;
  g = floor(clamp(g, 0.0, 1.0) * uLevels + 0.5 + bayer * uDither * (1.0 - lined) * plain) / uLevels;
#endif
  oColor = vec4(g, 1.0);
#endif
}
`;

/**
 * The bloom: what shines (the fourth channel above a half) is lifted out of the page at half size,
 * squeezed down a few times and spread back up, so a sign has a tight halo and the Strip a wide one.
 * (The down and up filters are the "dual" ones Marius Bjørge described at SIGGRAPH 2015.)
 */
export const bloomPrefilter = /* glsl */ `
precision highp float;
precision highp sampler2D;
in vec2 vUv;
out vec4 oColor;
uniform sampler2D tColor;
uniform vec2 uTexel;       // one texel of the source
vec3 lit(vec2 uv){
  vec4 c = texture(tColor, uv);
  float e = clamp(c.a * 2.0 - 1.0, 0.0, 1.0);
  // Squared: nearer to light than to paint, so a white core stays white and colour carries.
  return c.rgb * c.rgb * e;
}
void main(){
  vec2 o = uTexel * 0.5;
  vec3 s = lit(vUv + vec2(-o.x, -o.y)) + lit(vUv + vec2(o.x, -o.y)) + lit(vUv + vec2(-o.x, o.y)) + lit(vUv + vec2(o.x, o.y));
  oColor = vec4(s * 0.25, 1.0);
}
`;

export const bloomDown = /* glsl */ `
precision highp float;
precision highp sampler2D;
in vec2 vUv;
out vec4 oColor;
uniform sampler2D tSrc;
uniform vec2 uTexel;       // one texel of the source
void main(){
  vec2 o = uTexel;
  vec3 s = texture(tSrc, vUv).rgb * 4.0;
  s += texture(tSrc, vUv + vec2(-o.x, -o.y)).rgb + texture(tSrc, vUv + vec2(o.x, -o.y)).rgb;
  s += texture(tSrc, vUv + vec2(-o.x, o.y)).rgb + texture(tSrc, vUv + vec2(o.x, o.y)).rgb;
  oColor = vec4(s / 8.0, 1.0);
}
`;

export const bloomUp = /* glsl */ `
precision highp float;
precision highp sampler2D;
in vec2 vUv;
out vec4 oColor;
uniform sampler2D tSrc;    // the coarser level, being spread
uniform sampler2D tAdd;    // this level's own light
uniform vec2 uTexel;       // one texel of the coarser level
uniform float uSpread;     // how much of the coarser level carries up
uniform float uOwn;        // how much of this level's own light is kept
void main(){
  vec2 o = uTexel;
  vec3 s = texture(tSrc, vUv + vec2(-2.0 * o.x, 0.0)).rgb + texture(tSrc, vUv + vec2(2.0 * o.x, 0.0)).rgb;
  s += texture(tSrc, vUv + vec2(0.0, -2.0 * o.y)).rgb + texture(tSrc, vUv + vec2(0.0, 2.0 * o.y)).rgb;
  s += (texture(tSrc, vUv + vec2(-o.x, o.y)).rgb + texture(tSrc, vUv + vec2(o.x, o.y)).rgb
      + texture(tSrc, vUv + vec2(-o.x, -o.y)).rgb + texture(tSrc, vUv + vec2(o.x, -o.y)).rgb) * 2.0;
  oColor = vec4(s / 12.0 * uSpread + texture(tAdd, vUv).rgb * uOwn, 1.0);
}
`;
