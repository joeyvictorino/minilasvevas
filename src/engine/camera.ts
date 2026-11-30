// Adapted from littlecity.io by Derek Yao and contributors (MIT licence).
// https://github.com/yaoderek/littlecity.io  ·  original file: src/render/camera.ts
// Changes for Mini Las Vegas: the camera is no longer tied to a 48-column grid. Its target is in
// world units, its limits come from the diorama's own bounds (`CameraLimits`), zoom is measured
// across the smaller side of the view (so one pose frames the same thing on a phone held upright and
// on a wide screen), and there is `lerpPose` for the glide to a landmark.
//
// The camera's maths. Pure: no Three.js, no DOM, so it is unit-tested in Node. The view holds two
// poses, the GOAL the interface steers and the SHOWN pose that eases toward it, and builds its
// projection from `frameOf(shown)`.
//
// The camera is orthographic. It looks at `target` from the direction given by yaw and pitch.

import type { Vec3 } from './mat4';

/** Orthographic orbit camera. */
export interface CameraPose {
  /** Degrees about the vertical axis. 0 looks north (toward −z); 90 looks west (toward −x). */
  yaw: number;
  /** Degrees above the horizon. */
  pitch: number;
  /** 1 shows ZOOM_SPAN world units across the smaller side of the view; 4 shows a quarter of that. */
  zoom: number;
  /** The point looked at, in world units. */
  target: readonly [number, number, number];
}

export interface CameraLimits {
  /** The rectangle of ground the target may roam (world x and z). */
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  /** The widest view allowed, in world units across the smaller side of the view. */
  maxSpan: number;
  /** The closest view allowed, in world units across the smaller side of the view. */
  minSpan: number;
}

/** World units across the smaller side of the view at zoom 1. */
export const ZOOM_SPAN = 100;
export const PITCH_MIN = 16;
export const PITCH_MAX = 82;
/** How far the camera sits from its target. Only the clip planes depend on it. */
export const CAMERA_DISTANCE = 400;
/**
 * The clip planes keep to what can be drawn: anything within 250 units of the target, which from any
 * legal target is the whole diorama, the paper under it and the aircraft over it. The tighter the
 * range, the finer the depth buffer's steps; the coplanar tie-break in the surface shader is counted
 * in those steps (view.ts, Z_STEP).
 */
export const CAMERA_NEAR = CAMERA_DISTANCE - 250;
export const CAMERA_FAR = CAMERA_DISTANCE + 250;
/** Higher is snappier. The shown pose covers 1 − e^(−RATE × dt) of the gap each frame. */
const EASE_RATE = 12;

const DEG = Math.PI / 180;
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/** A legal pose: pitch in range (never from under the table), zoom and target within the limits. */
export function clampPose(p: CameraPose, limits: CameraLimits): CameraPose {
  return {
    yaw: p.yaw,
    pitch: clamp(p.pitch, PITCH_MIN, PITCH_MAX),
    zoom: clamp(p.zoom, ZOOM_SPAN / limits.maxSpan, ZOOM_SPAN / limits.minSpan),
    target: [clamp(p.target[0], limits.minX, limits.maxX), clamp(p.target[1], 0, 12), clamp(p.target[2], limits.minZ, limits.maxZ)],
  };
}

/** Everything the projection needs, in world units. */
export interface CameraFrame {
  /** The looked-at point. */
  target: Vec3;
  /** Unit vectors: screen right, screen up, and the direction the camera looks. */
  right: Vec3;
  up: Vec3;
  forward: Vec3;
  /** Camera position. */
  eye: Vec3;
  /** Half the view's size in world units. */
  halfW: number;
  halfH: number;
}

export function frameOf(pose: CameraPose, width: number, height: number): CameraFrame {
  const yaw = pose.yaw * DEG;
  const pitch = pose.pitch * DEG;
  const cp = Math.cos(pitch), sp = Math.sin(pitch), cy = Math.cos(yaw), sy = Math.sin(yaw);
  // From the target toward the camera.
  const back: Vec3 = [cp * sy, sp, cp * cy];
  const target: Vec3 = [pose.target[0], pose.target[1], pose.target[2]];
  const small = Math.max(1, Math.min(width, height));
  const perPixel = ZOOM_SPAN / pose.zoom / small;
  return {
    target,
    right: [cy, 0, -sy],
    up: [-sp * sy, cp, -sp * cy],
    forward: [-back[0], -back[1], -back[2]],
    eye: [target[0] + back[0] * CAMERA_DISTANCE, target[1] + back[1] * CAMERA_DISTANCE, target[2] + back[2] * CAMERA_DISTANCE],
    halfW: (perPixel * width) / 2,
    halfH: (perPixel * height) / 2,
  };
}

const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** CSS pixel position of a world point. */
export function project(f: CameraFrame, p: Vec3, width: number, height: number): [number, number] {
  const d: Vec3 = [p[0] - f.target[0], p[1] - f.target[1], p[2] - f.target[2]];
  return [((dot(d, f.right) / f.halfW + 1) / 2) * width, ((1 - dot(d, f.up) / f.halfH) / 2) * height];
}

/** How far a world point is along the view from the camera's plane (for sorting labels). */
export function depthOf(f: CameraFrame, p: Vec3): number {
  return dot([p[0] - f.eye[0], p[1] - f.eye[1], p[2] - f.eye[2]], f.forward);
}

/** The world ray under a CSS pixel. It starts on the camera's plane, in front of everything. */
export function rayAt(f: CameraFrame, x: number, y: number, width: number, height: number): { origin: Vec3; dir: Vec3 } {
  const a = ((x / width) * 2 - 1) * f.halfW;
  const b = (1 - (y / height) * 2) * f.halfH;
  return {
    origin: [f.eye[0] + f.right[0] * a + f.up[0] * b, f.eye[1] + f.right[1] * a + f.up[1] * b, f.eye[2] + f.right[2] * a + f.up[2] * b],
    dir: f.forward,
  };
}

/** Where the ray under a CSS pixel meets the ground plane y = `level`. */
export function groundAt(f: CameraFrame, x: number, y: number, width: number, height: number, level = 0): [number, number, number] {
  const r = rayAt(f, x, y, width, height);
  const t = (level - r.origin[1]) / Math.min(r.dir[1], -1e-4);
  return [r.origin[0] + r.dir[0] * t, level, r.origin[2] + r.dir[2] * t];
}

/**
 * World units along the ground (right, and "into the screen") for a screen offset in world units. A
 * vertical screen offset is stretched by 1 / sin(pitch), so the ground under the pointer follows the pointer.
 */
function groundOffset(f: CameraFrame, pitchDeg: number, a: number, b: number): [number, number] {
  const len = Math.hypot(f.up[0], f.up[2]) || 1;
  const stretch = 1 / Math.max(0.17, Math.sin(pitchDeg * DEG));
  return [f.right[0] * a + (f.up[0] / len) * b * stretch, f.right[2] * a + (f.up[2] / len) * b * stretch];
}

/** Slides the target along the ground so the picture moves by (dx, dy) CSS pixels. */
export function panPose(pose: CameraPose, dx: number, dy: number, width: number, height: number, limits: CameraLimits): CameraPose {
  const f = frameOf(pose, width, height);
  const perPixel = (f.halfH * 2) / Math.max(1, height);
  const [mx, mz] = groundOffset(f, pose.pitch, -dx * perPixel, dy * perPixel);
  return clampPose({ ...pose, target: [pose.target[0] + mx, pose.target[1], pose.target[2] + mz] }, limits);
}

/** Multiplies zoom. With (x, y), the ground point under that CSS pixel stays under it. */
export function zoomPose(pose: CameraPose, factor: number, width: number, height: number, limits: CameraLimits, x?: number, y?: number): CameraPose {
  const zoom = clamp(pose.zoom * factor, ZOOM_SPAN / limits.maxSpan, ZOOM_SPAN / limits.minSpan);
  if (x === undefined || y === undefined || zoom === pose.zoom) return clampPose({ ...pose, zoom }, limits);
  const f = frameOf(pose, width, height);
  const a = ((x / width) * 2 - 1) * f.halfW;
  const b = (1 - (y / height) * 2) * f.halfH;
  const [gx, gz] = groundOffset(f, pose.pitch, a, b);
  const keep = 1 - pose.zoom / zoom;
  return clampPose({ ...pose, zoom, target: [pose.target[0] + gx * keep, pose.target[1], pose.target[2] + gz * keep] }, limits);
}

/** Turns the view by `degrees` about the ground point under a CSS pixel, which stays under it. */
export function twistPose(pose: CameraPose, degrees: number, width: number, height: number, limits: CameraLimits, x: number, y: number): CameraPose {
  const before = frameOf(pose, width, height);
  const pivot = groundAt(before, x, y, width, height, pose.target[1]);
  const a = degrees * DEG;
  const dx = pose.target[0] - pivot[0], dz = pose.target[2] - pivot[2];
  // Turning the camera by +yaw about the vertical carries its target round the pivot the same way.
  const c = Math.cos(a), s = Math.sin(a);
  return clampPose({ ...pose, yaw: pose.yaw + degrees, target: [pivot[0] + dx * c + dz * s, pose.target[1], pivot[2] - dx * s + dz * c] }, limits);
}

/** The shortest way round from one bearing to another, in degrees (−180 to 180). */
export function turnBetween(from: number, to: number): number {
  return ((((to - from) % 360) + 540) % 360) - 180;
}

/** One damping step of the shown pose toward the goal. `dt` in seconds; 0 or less snaps. */
export function easePose(shown: CameraPose, goal: CameraPose, dt: number): CameraPose {
  if (!(dt > 0)) return goal;
  const k = 1 - Math.exp(-EASE_RATE * dt);
  const mix = (a: number, b: number): number => (Math.abs(b - a) < 1e-4 ? b : a + (b - a) * k);
  return {
    yaw: mix(shown.yaw, goal.yaw),
    pitch: mix(shown.pitch, goal.pitch),
    // Zoom eases in log space, so zooming in and out feel alike.
    zoom: Math.abs(goal.zoom - shown.zoom) < 1e-4 ? goal.zoom : Math.exp(mix(Math.log(shown.zoom), Math.log(goal.zoom))),
    target: [mix(shown.target[0], goal.target[0]), mix(shown.target[1], goal.target[1]), mix(shown.target[2], goal.target[2])],
  };
}

/**
 * A pose part of the way from `a` to `b` (t from 0 to 1), for a glide: the bearing goes the short way
 * round, zoom moves in log space, and a long journey lifts the camera on the way (`lift` > 0 pulls
 * the zoom back in the middle, so the map is seen passing underneath rather than rushing by).
 */
export function lerpPose(a: CameraPose, b: CameraPose, t: number, lift = 0): CameraPose {
  const m = (x: number, y: number): number => x + (y - x) * t;
  const arc = 1 - lift * Math.sin(Math.PI * t);
  return {
    yaw: a.yaw + turnBetween(a.yaw, b.yaw) * t,
    pitch: m(a.pitch, b.pitch),
    zoom: Math.exp(m(Math.log(a.zoom), Math.log(b.zoom))) * arc,
    target: [m(a.target[0], b.target[0]), m(a.target[1], b.target[1]), m(a.target[2], b.target[2])],
  };
}

export function samePose(a: CameraPose, b: CameraPose): boolean {
  return a.yaw === b.yaw && a.pitch === b.pitch && a.zoom === b.zoom && a.target[0] === b.target[0] && a.target[1] === b.target[1] && a.target[2] === b.target[2];
}

/** Screen pixels per world unit (CSS pixels). */
export function pixelsPerUnit(pose: CameraPose, width: number, height: number): number {
  return (Math.max(1, Math.min(width, height)) * pose.zoom) / ZOOM_SPAN;
}
