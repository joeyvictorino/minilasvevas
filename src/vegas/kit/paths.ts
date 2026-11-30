// Ribbons laid along lines on the ground: roads, freeways, runways, taxiways, rails.
//
// The road patterns (engine/shaders/surface.ts) need to know where a point is across the road and
// how far along it: a ribbon writes the first into each vertex's `aux` (0 at the right-hand edge as
// you travel along the line, 1 at the left) and the second into `edge`.

import type { MeshBuilder } from '@/engine/mesh';

export type Pt = readonly [number, number];

/** The length of a line through points. */
export function pathLength(points: readonly Pt[]): number {
  let d = 0;
  for (let i = 0; i + 1 < points.length; i++) d += Math.hypot(points[i + 1]![0] - points[i]![0], points[i + 1]![1] - points[i]![1]);
  return d;
}

/** The point a distance along a line, and the way the line runs there. */
export function pointAlong(points: readonly Pt[], distance: number): { at: [number, number]; dir: [number, number] } {
  let d = distance;
  for (let i = 0; i + 1 < points.length; i++) {
    const a = points[i]!, b = points[i + 1]!;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 1e-9) continue;
    if (d <= len || i + 2 === points.length) {
      const t = d / len;
      return { at: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], dir: [(b[0] - a[0]) / len, (b[1] - a[1]) / len] };
    }
    d -= len;
  }
  const p = points[points.length - 1] ?? [0, 0];
  return { at: [p[0], p[1]], dir: [1, 0] };
}

/** Drops points closer together than `gap`, and those that bend the line by next to nothing. */
export function tidy(points: readonly Pt[], gap = 0.05): Pt[] {
  const out: Pt[] = [];
  for (const p of points) {
    const last = out[out.length - 1];
    if (last && Math.hypot(p[0] - last[0], p[1] - last[1]) < gap) continue;
    out.push(p);
  }
  return out;
}

export interface RibbonOptions {
  /** Height above the ground it is laid at. Later ribbons should be laid a hair higher than what they cross. */
  y?: number;
  /** The distance written at the first point (so a road in several pieces keeps one count). */
  from?: number;
  /** A runway: the distance written is from the nearer END, so both thresholds are painted alike. */
  fromEnds?: boolean;
  /**
   * The share of the road pattern's width this ribbon is, from its right-hand edge: 1 (the default) a
   * whole two-way road, 0.5 one carriageway of a divided one (all its lanes then run the ribbon's way).
   */
  lanes?: number;
}

/**
 * Lays a ribbon `width` wide along the points ([x, z] pairs), with mitred corners. The builder's
 * colour, pattern and ink group are used as they are; only `aux` and `edge` are written per vertex.
 */
export function ribbon(b: MeshBuilder, points: readonly Pt[], width: number, opts: RibbonOptions = {}): void {
  const pts = tidy(points, 0.02);
  const n = pts.length;
  if (n < 2) return;
  const y = opts.y ?? 0.01;
  const share = Math.min(1, Math.max(0.01, opts.lanes ?? 1));
  const total = pathLength(pts);
  // The offset to the right-hand side at each point: the mean of the two segments' normals, lengthened
  // so the ribbon keeps its width round a bend (but never by more than twice: a hairpin is cut short).
  const side: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const prev = pts[Math.max(0, i - 1)]!, here = pts[i]!, next = pts[Math.min(n - 1, i + 1)]!;
    const a = norm(here[0] - prev[0], here[1] - prev[1]);
    const c = norm(next[0] - here[0], next[1] - here[1]);
    const t = i === 0 ? c : i === n - 1 ? a : norm(a[0] + c[0], a[1] + c[1]);
    const seg = i === 0 ? c : a;
    const cosHalf = Math.max(0.5, t[0] * seg[0] + t[1] * seg[1]);
    side.push([(-t[1] * width) / 2 / cosHalf, (t[0] * width) / 2 / cosHalf]);
  }
  const mark = (d: number): number => {
    const v = opts.fromEnds ? Math.min(d, total - d) : d + (opts.from ?? 0);
    return Math.min(250, Math.max(0, v));
  };
  let d = 0;
  for (let i = 0; i + 1 < n; i++) {
    const p = pts[i]!, q = pts[i + 1]!, sp = side[i]!, sq = side[i + 1]!;
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
    // A runway's count turns round at its middle: put a vertex there, or the paint would slide.
    const cuts = opts.fromEnds && d < total / 2 && d + len > total / 2 ? [0, (total / 2 - d) / len, 1] : [0, 1];
    for (let k = 0; k + 1 < cuts.length; k++) {
      const t0 = cuts[k]!, t1 = cuts[k + 1]!;
      const at = (t: number, s: number): [number, number, number] => [p[0] + (q[0] - p[0]) * t + (sp[0] + (sq[0] - sp[0]) * t) * s, y, p[1] + (q[1] - p[1]) * t + (sp[1] + (sq[1] - sp[1]) * t) * s];
      const e0 = mark(d + len * t0), e1 = mark(d + len * t1);
      b.quad(at(t0, 1), at(t1, 1), at(t1, -1), at(t0, -1), { aux: [0, 0, share, share], edge: [e0, e1, e1, e0] });
    }
    d += len;
  }
}

function norm(x: number, z: number): [number, number] {
  const len = Math.hypot(x, z);
  return len < 1e-9 ? [1, 0] : [x / len, z / len];
}
