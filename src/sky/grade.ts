// What the hour does to the page. Pure, so it is unit-tested without a renderer.
//
// The idea is littlecity.io's (src/render/grade.ts, MIT, Derek Yao and contributors): the composite
// multiplies the whole drawing by a tint, adds a lift, and draws lines in an ink colour, so night is
// the same drawing on dark blue paper, not a dimmed 3D scene. The line stays the darkest thing on
// the page and what is lit stays the brightest.
//
// What is different here is what drives it. littlecity.io runs an eight-minute loop; this page has
// no clock of its own. It is given the sun's real height over Las Vegas (./solar.ts) and reads the
// grade off that: so the page is in daylight when the valley is, goes gold when the sun is low over
// the Spring Mountains, and has its signs fully lit by the end of civil twilight, on the right
// minute of the right day of the year.

import type { Rgb, Sky } from '@/engine/api';
import { parseColor } from '@/engine/mesh';
import type { Vec3 } from '@/engine/mat4';
import type { MoonState, SkyPosition } from './solar';

const rgb = (hex: string): Rgb => {
  const [r, g, b] = parseColor(hex);
  return [r / 255, g / 255, b / 255];
};
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const mix3 = (a: Rgb, b: Rgb, t: number): Rgb => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
const scale3 = (a: Rgb, k: number): Rgb => [a[0] * k, a[1] * k, a[2] * k];
const clamp01 = (t: number): number => Math.min(1, Math.max(0, t));
const smooth = (t: number): number => {
  const x = clamp01(t);
  return x * x * (3 - 2 * x);
};
/** 0 where `v` is at `from`, 1 where it is at `to`, eased; `from` may be the larger. */
const ramp = (from: number, to: number, v: number): number => smooth((v - from) / (to - from));

/** The part of a Sky that is a colour grade: what is blended between the moments of the day. */
interface Key {
  tint: Rgb;
  shade: Rgb;
  lift: Rgb;
  ink: Rgb;
  chroma: number;
  contrast: number;
  sat: number;
  water: number;
  cast: number;
  skyTop: Rgb;
  skyLow: Rgb;
  skyAmt: number;
  vignette: number;
}

/**
 * The page at seven moments, by the sun's height. Per moment:
 *
 *   tint      multiplies faces turned to the light, and the bare paper
 *   shade     multiplies faces turned away from it (dusk: warm light, cool violet shade)
 *   lift      is added afterwards
 *   ink       is the line colour
 *   chroma    saturation of the drawing BEFORE the tint: above 1 pushes materials apart in hue, so
 *             a strong tint does not turn stucco, road and sand into one colour
 *   contrast  a curve on brightness before the tint: above 1 keeps pale things up and lets
 *             mid-tones drop, so towers stand off the ground at night
 *   sat       saturation after the tint
 *   water     multiplies water alone
 *   cast      how dark the cast shade is
 *   sky…      the wash on the paper: its colour high on the page and low on it, and how much it covers
 */
export const GRADE: Record<'day' | 'gold' | 'dusk' | 'blue' | 'night' | 'dawnBlue' | 'dawn' | 'morning', Key> = {
  day: {
    tint: rgb('#ffffff'), shade: rgb('#dadcee'), lift: rgb('#000000'), ink: rgb('#1e1a1c'),
    chroma: 1.06, contrast: 1.06, sat: 1.04, water: 1, cast: 0.86,
    skyTop: rgb('#cfe4f3'), skyLow: rgb('#f2ede3'), skyAmt: 0.2, vignette: 0,
  },
  // The sun a hand above the Spring Mountains: everything it touches is gold, shade goes lilac.
  gold: {
    tint: rgb('#ffeccf'), shade: rgb('#e4d2e6'), lift: rgb('#060304'), ink: rgb('#2a1c1e'),
    chroma: 1.18, contrast: 1.15, sat: 1.03, water: 1, cast: 0.9,
    skyTop: rgb('#b9cdea'), skyLow: rgb('#ffe2bd'), skyAmt: 0.55, vignette: 0.03,
  },
  // Sunset itself: peach low on the page, violet high, the lights coming on.
  dusk: {
    tint: rgb('#ffd3b4'), shade: rgb('#c9b2de'), lift: rgb('#0d050a'), ink: rgb('#2c1826'),
    chroma: 1.32, contrast: 1.4, sat: 1.02, water: 1, cast: 0.85,
    skyTop: rgb('#8a7cc4'), skyLow: rgb('#ffb48a'), skyAmt: 0.9, vignette: 0.1,
  },
  // The blue hour: the sky still glows, the ground is already night. The hour the Strip is photographed in.
  blue: {
    tint: rgb('#8d93d0'), shade: rgb('#666db3'), lift: rgb('#0a0a1e'), ink: rgb('#1b1838'),
    chroma: 1.12, contrast: 1.95, sat: 0.86, water: 0.86, cast: 0.45,
    skyTop: rgb('#2a2f74'), skyLow: rgb('#b9668f'), skyAmt: 1, vignette: 0.2,
  },
  night: {
    tint: rgb('#4f58a0'), shade: rgb('#373f80'), lift: rgb('#070919'), ink: rgb('#0d0d26'),
    chroma: 1, contrast: 2.35, sat: 0.78, water: 0.72, cast: 0.3,
    skyTop: rgb('#0b0e30'), skyLow: rgb('#1d2260'), skyAmt: 1, vignette: 0.3,
  },
  // Before sunrise the same steps come back cooler and pinker than they left.
  dawnBlue: {
    tint: rgb('#8a96cf'), shade: rgb('#6a74b5'), lift: rgb('#09091c'), ink: rgb('#1c1a38'),
    chroma: 1.08, contrast: 1.9, sat: 0.84, water: 0.86, cast: 0.42,
    skyTop: rgb('#2c3a80'), skyLow: rgb('#b77a9c'), skyAmt: 1, vignette: 0.2,
  },
  dawn: {
    tint: rgb('#f4d9e4'), shade: rgb('#c7bfe6'), lift: rgb('#08050d'), ink: rgb('#251b2a'),
    chroma: 1.18, contrast: 1.28, sat: 0.95, water: 0.95, cast: 0.8,
    skyTop: rgb('#9db4ea'), skyLow: rgb('#ffc7b2'), skyAmt: 0.88, vignette: 0.08,
  },
  morning: {
    tint: rgb('#fff3e4'), shade: rgb('#e6dcee'), lift: rgb('#040304'), ink: rgb('#261c1e'),
    chroma: 1.1, contrast: 1.1, sat: 1, water: 1, cast: 0.9,
    skyTop: rgb('#bcd6f0'), skyLow: rgb('#ffeed6'), skyAmt: 0.5, vignette: 0.02,
  },
};

/** The sun's height (degrees) at which each moment is at its fullest. */
export const SUN_AT = { day: 16, low: 5, horizon: -1.2, blue: -5.5, night: -13 } as const;

function blend(a: Key, b: Key, t: number): Key {
  return {
    tint: mix3(a.tint, b.tint, t),
    shade: mix3(a.shade, b.shade, t),
    lift: mix3(a.lift, b.lift, t),
    ink: mix3(a.ink, b.ink, t),
    chroma: mix(a.chroma, b.chroma, t),
    contrast: mix(a.contrast, b.contrast, t),
    sat: mix(a.sat, b.sat, t),
    water: mix(a.water, b.water, t),
    cast: mix(a.cast, b.cast, t),
    skyTop: mix3(a.skyTop, b.skyTop, t),
    skyLow: mix3(a.skyLow, b.skyLow, t),
    skyAmt: mix(a.skyAmt, b.skyAmt, t),
    vignette: mix(a.vignette, b.vignette, t),
  };
}

/** The grade for a height of the sun, on its way up (`rising`) or down. */
export function keyAt(elevation: number, rising: boolean): Key {
  const low = rising ? GRADE.morning : GRADE.gold;
  const horizon = rising ? GRADE.dawn : GRADE.dusk;
  const blue = rising ? GRADE.dawnBlue : GRADE.blue;
  const e = elevation;
  if (e >= SUN_AT.day) return GRADE.day;
  if (e >= SUN_AT.low) return blend(low, GRADE.day, smooth((e - SUN_AT.low) / (SUN_AT.day - SUN_AT.low)));
  if (e >= SUN_AT.horizon) return blend(horizon, low, smooth((e - SUN_AT.horizon) / (SUN_AT.low - SUN_AT.horizon)));
  if (e >= SUN_AT.blue) return blend(blue, horizon, smooth((e - SUN_AT.blue) / (SUN_AT.horizon - SUN_AT.blue)));
  if (e >= SUN_AT.night) return blend(GRADE.night, blue, smooth((e - SUN_AT.night) / (SUN_AT.blue - SUN_AT.night)));
  return GRADE.night;
}

export type DayPart = 'night' | 'dawn' | 'sunrise' | 'morning' | 'day' | 'golden hour' | 'sunset' | 'dusk';

/** A word for the hour, for the clock on the page. */
export function dayPart(elevation: number, rising: boolean): DayPart {
  if (elevation >= SUN_AT.day - 4) return rising && elevation < 35 ? 'morning' : 'day';
  if (elevation >= 1.5) return rising ? 'morning' : 'golden hour';
  if (elevation >= -1.6) return rising ? 'sunrise' : 'sunset';
  if (elevation >= -9) return rising ? 'dawn' : 'dusk';
  return 'night';
}

const DEG = Math.PI / 180;
/** A unit vector toward a point of the sky. World axes: x east, y up, z south. */
export function skyVector(azimuth: number, elevation: number): Vec3 {
  const ce = Math.cos(elevation * DEG);
  return [ce * Math.sin(azimuth * DEG), Math.sin(elevation * DEG), -ce * Math.cos(azimuth * DEG)];
}
function towards(a: Vec3, b: Vec3, t: number): Vec3 {
  const v: [number, number, number] = [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
  const len = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / len, v[1] / len, v[2] / len];
}

/** How busy the roads are by the hour in Las Vegas (0 to 1): never empty, fullest in the evening. */
export function trafficAt(hours: number): number {
  const h = ((hours % 24) + 24) % 24;
  const bump = (centre: number, width: number): number => Math.exp(-(((((h - centre + 36) % 24) - 12) / width) ** 2));
  return clamp01(0.3 + 0.28 * bump(8.5, 2.2) + 0.3 * bump(14, 3.5) + 0.52 * bump(20.5, 3.2));
}

export interface SkyInput {
  sun: SkyPosition;
  /** The sun is on its way up (before solar noon). */
  rising: boolean;
  moon: MoonState;
  /** The hour of the day in Las Vegas, 0 to 24. */
  hours: number;
}

/** The whole sky for a moment: the grade, the light the page is shaded by, and how lit the city is. */
export function skyAt(input: SkyInput): Sky {
  const { sun, moon } = input;
  const e = sun.elevation;
  const key = keyAt(e, input.rising);

  // The light the drawing is shaded by. It comes from the sun's own bearing, so the lit side of every
  // tower is the side the sun is really on; but from an illustrator's height, never so low that roofs
  // and streets lose their top tone (the low sun shows in the tint and in the long shade instead).
  // After dark the moon's bearing, if it is up, and otherwise a light from high in the south-east.
  const sunLight = skyVector(sun.azimuth, Math.min(62, Math.max(52, e)));
  const moonUp = ramp(-2, 5, moon.elevation);
  const nightLight = towards(skyVector(135, 56), skyVector(moon.azimuth, Math.min(62, Math.max(52, moon.elevation))), moonUp * 0.8);
  const dark = ramp(1.5, -7, e);
  const light = towards(sunLight, nightLight, dark);

  // How steeply the light falls for the cast shade: long shadows at a low sun, never endless.
  const sunSlope = Math.min(1.7, Math.max(0.4, Math.tan(Math.max(e, 3) * DEG)));
  const slope = mix(sunSlope, 1.45, dark);

  const night = ramp(4, -5, e);
  const stars = ramp(-6, -14, e);
  // Under a bright moon the page is a shade lighter and cooler; under none, the city has the night to itself.
  const moonlight = moonUp * moon.illuminated * stars;
  const tint = mix3(key.tint, [key.tint[0] * 1.12, key.tint[1] * 1.13, key.tint[2] * 1.1], moonlight);
  // The city's glow on the paper: the warm haze a desert city wears at night.
  const glow = ramp(0, -9, e);
  return {
    light,
    tint,
    shade: key.shade,
    lift: key.lift,
    ink: key.ink,
    chroma: key.chroma,
    contrast: key.contrast,
    sat: key.sat,
    water: key.water,
    slope,
    cast: key.cast,
    night,
    neon: 0.24 + 0.76 * ramp(11, -2, e),
    stars,
    skyTop: key.skyTop,
    skyLow: key.skyLow,
    skyAmt: key.skyAmt,
    cityGlow: scale3(rgb('#ff9a62'), 0.2 * glow),
    bloom: ramp(9, -6, e),
    cityLight: ramp(2.5, -7, e),
    vignette: key.vignette,
    moon: moon.phase,
    moonUp: moonUp * ramp(-3, -9, e),
    traffic: trafficAt(input.hours),
  };
}

const lum = (c: Rgb): number => 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];

/**
 * What the grade does to one colour of the drawing (sRGB in, sRGB out). `facing` is the cosine
 * between the surface and the light: 1 for the paper and for faces square to the light. This is the
 * composite shader's arithmetic (engine/shaders/composite.ts), kept here so it can be tested and
 * reasoned about without a GPU, and so the interface can take the page's colours; change both together.
 */
export function gradeColor(c: Rgb, g: Pick<Sky, 'tint' | 'shade' | 'lift' | 'chroma' | 'contrast' | 'sat'>, facing = 1): Rgb {
  let l = lum(c);
  let out: Rgb = [l + (c[0] - l) * g.chroma, l + (c[1] - l) * g.chroma, l + (c[2] - l) * g.chroma];
  const k = Math.max(lum(out), 1e-3) ** (g.contrast - 1);
  const lit = smooth((facing + 0.15) / 0.5);
  const tint = mix3(g.shade, g.tint, lit);
  out = [out[0] * k * tint[0], out[1] * k * tint[1], out[2] * k * tint[2]];
  l = lum(out);
  return [l + (out[0] - l) * g.sat + g.lift[0], l + (out[1] - l) * g.sat + g.lift[1], l + (out[2] - l) * g.sat + g.lift[2]];
}
