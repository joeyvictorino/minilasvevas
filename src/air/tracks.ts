// From a report every twenty seconds to something that flies.
//
// The feed says where each aircraft was at a moment, and how fast and which way it was going. The page
// draws a little behind the feed (by about one interval between reports), so that for most of the time
// it is drawing between two reports it already has, along a curve that leaves the first in the
// direction the aircraft was flying then and arrives at the second in the direction it was flying
// there. Nothing overshoots: an airliner that has landed and braked is not sent on down the runway at
// its approach speed. Past the newest report an aircraft coasts for a short while, then holds, and
// if nothing more is heard of it, it is let go.
//
// Positions here are in the map's own world (100 m to a unit, x east, z south), unsqueezed; putting
// them on the table is ./projection.ts's work. Pure: no DOM, no clock of its own.

import { toWorld } from '@/vegas/geo';
import type { AirState, Snapshot } from './types';

interface Fix {
  /** Seconds, the feed's clock. */
  t: number;
  x: number;
  z: number;
  /** Metres above the field. */
  h: number;
  ground: boolean;
  /** World units a second. */
  vx: number;
  vz: number;
  /** Metres a second. */
  climb: number;
}

interface Track {
  id: string;
  state: AirState;
  fixes: Fix[];
  /** When the page first heard of it (milliseconds, the page's clock): it is faded in from then. */
  born: number;
}

export interface Flying {
  id: string;
  /** The newest report about it. */
  state: AirState;
  /** Where it is now, in the map's own world. */
  x: number;
  z: number;
  /** Metres above the field. */
  heightM: number;
  onGround: boolean;
  /** World units a second (the map's world). */
  vx: number;
  vz: number;
  /** Metres a second. */
  climb: number;
  /** Seconds since the report it is drawn from (0 while it is between two reports). */
  coasting: number;
  /** 0 to 1: fading in when first heard of, out when lost. */
  presence: number;
}

export const TRACKS = {
  /** How far behind the feed the page draws, as a multiple of the interval between reports, plus a margin in seconds. */
  lagFactor: 1.15,
  lagMargin: 2,
  lagMin: 5,
  lagMax: 80,
  /** Past the newest report: coast this long at the last speed, slowing; then hold. */
  coast: 20,
  /** Nothing heard for this long: gone. */
  lost: 75,
  /** A new aircraft is not drawn further back along its path than this, before its first report. */
  lead: 45,
  /** Seconds to fade in and out. */
  fade: 1.4,
  /** Reports kept per aircraft. */
  keep: 6,
} as const;

/** Metres a second and a compass bearing as world units a second east and south. */
function velocity(speed: number | null, track: number | null): [number, number] {
  if (speed === null || track === null) return [0, 0];
  const a = (track * Math.PI) / 180, s = speed / 100;
  return [Math.sin(a) * s, -Math.cos(a) * s];
}

/** A point and its speed on the cubic that leaves p0 with tangent m0 and arrives at p1 with tangent m1 (u from 0 to 1). */
function hermite(p0: number, m0: number, p1: number, m1: number, u: number): [number, number] {
  const u2 = u * u, u3 = u2 * u;
  const at = (2 * u3 - 3 * u2 + 1) * p0 + (u3 - 2 * u2 + u) * m0 + (-2 * u3 + 3 * u2) * p1 + (u3 - u2) * m1;
  const rate = (6 * u2 - 6 * u) * p0 + (3 * u2 - 4 * u + 1) * m0 + (-6 * u2 + 6 * u) * p1 + (3 * u2 - 2 * u) * m1;
  return [at, rate];
}

export interface Tracks {
  /** A new set of reports. `receivedMs` is the page's clock when it came. */
  ingest(snapshot: Snapshot, receivedMs: number): void;
  /** Everything in the air (and on the airfield) at this moment of the page's clock. */
  sample(nowMs: number): Flying[];
  /** Forget everything (the source changed). */
  clear(): void;
  /** How far behind the feed the page is drawing, in seconds. */
  lag(): number;
  size(): number;
}

export function createTracks(): Tracks {
  const tracks = new Map<string, Track>();
  /** The feed's clock less the page's, in seconds: the newest few, of which the largest is the truest (least delayed). */
  const offsets: number[] = [];
  let lastSnapshot: number | null = null;
  let interval = 20;
  let lag: number | null = null;
  let lastSample: number | null = null;

  const offset = (): number => (offsets.length ? Math.max(...offsets) : 0);

  return {
    ingest(snapshot, receivedMs) {
      offsets.push(snapshot.time - receivedMs / 1000);
      if (offsets.length > 5) offsets.shift();
      if (lastSnapshot !== null && snapshot.time > lastSnapshot) interval = Math.min(90, Math.max(2, interval * 0.5 + (snapshot.time - lastSnapshot) * 0.5));
      lastSnapshot = snapshot.time;
      for (const s of snapshot.states) {
        // No height and not on the ground: there is nowhere to draw it.
        if (s.heightM === null && !s.onGround) continue;
        const [x, z] = toWorld(s.lat, s.lon);
        const [vx, vz] = velocity(s.speed, s.track);
        const fix: Fix = { t: s.time, x, z, h: s.onGround ? 0 : (s.heightM ?? 0), ground: s.onGround, vx, vz, climb: s.onGround ? 0 : (s.climb ?? 0) };
        let track = tracks.get(s.id);
        if (!track) {
          track = { id: s.id, state: s, fixes: [], born: receivedMs };
          tracks.set(s.id, track);
        }
        const last = track.fixes[track.fixes.length - 1];
        // The same position again (the feed had nothing newer): nothing to add, but it is still there.
        if (last && fix.t <= last.t) {
          track.state = { ...s, time: last.t };
          continue;
        }
        // A leap no aircraft makes (a faulty report, or an address used twice): start again from here.
        if (last && Math.hypot(fix.x - last.x, fix.z - last.z) > (fix.t - last.t) * 4 + 20) track.fixes.length = 0;
        track.fixes.push(fix);
        if (track.fixes.length > TRACKS.keep) track.fixes.shift();
        track.state = s;
      }
    },

    sample(nowMs) {
      const dt = lastSample === null ? 0 : Math.min(1, Math.max(0, (nowMs - lastSample) / 1000));
      lastSample = nowMs;
      const want = Math.min(TRACKS.lagMax, Math.max(TRACKS.lagMin, interval * TRACKS.lagFactor + TRACKS.lagMargin));
      // The lag follows the interval slowly, so that time on the table never jumps or runs backward.
      lag = lag === null ? want : lag + Math.max(-0.4 * dt, Math.min(0.4 * dt, want - lag));
      const t = nowMs / 1000 + offset() - lag;
      const out: Flying[] = [];
      for (const track of tracks.values()) {
        const f = track.fixes;
        const first = f[0], last = f[f.length - 1];
        if (!first || !last) continue;
        if (t - last.t > TRACKS.lost) {
          tracks.delete(track.id);
          continue;
        }
        if (t < first.t - TRACKS.lead) continue;
        let x: number, z: number, h: number, vx: number, vz: number, climb: number, ground: boolean, coasting = 0;
        if (t >= last.t) {
          // Past the newest report: coast, slowing to a stop (on the ground hardly at all: a taxiing
          // aircraft turns corners).
          coasting = t - last.t;
          const reach = last.ground ? 4 : TRACKS.coast;
          const s = Math.min(coasting, reach);
          // Distance covered at a speed that falls linearly to zero over `reach`.
          const run = s - (s * s) / (2 * reach);
          const still = coasting >= reach ? 0 : 1 - coasting / reach;
          x = last.x + last.vx * run;
          z = last.z + last.vz * run;
          h = Math.max(0, last.h + last.climb * run);
          vx = last.vx * still;
          vz = last.vz * still;
          climb = last.climb * still;
          ground = last.ground;
        } else if (t <= first.t) {
          // Before its first report: back along the way it was flying.
          const back = t - first.t;
          x = first.x + first.vx * back;
          z = first.z + first.vz * back;
          h = Math.max(0, first.h + first.climb * back);
          vx = first.vx;
          vz = first.vz;
          climb = first.climb;
          ground = first.ground;
        } else {
          let i = f.length - 2;
          while (i > 0 && f[i]!.t > t) i--;
          const a = f[i]!, b = f[i + 1]!;
          const span = Math.max(1e-3, b.t - a.t), u = (t - a.t) / span;
          const cx = b.x - a.x, cz = b.z - a.z, chord = Math.hypot(cx, cz);
          // The tangents: the speed reported at each end, unless it disagrees wildly with where the
          // aircraft in fact went (then the straight line between the two is the better guess).
          const fair = (mx: number, mz: number): [number, number] => {
            const m = Math.hypot(mx, mz);
            return m > chord * 2.2 + 0.3 || mx * cx + mz * cz < 0 ? [cx, cz] : [mx, mz];
          };
          const [m0x, m0z] = fair(a.vx * span, a.vz * span);
          const [m1x, m1z] = fair(b.vx * span, b.vz * span);
          const px = hermite(a.x, m0x, b.x, m1x, u), pz = hermite(a.z, m0z, b.z, m1z, u);
          x = px[0];
          z = pz[0];
          vx = px[1] / span;
          vz = pz[1] / span;
          h = a.h + (b.h - a.h) * u;
          climb = (b.h - a.h) / span;
          ground = a.ground && b.ground ? true : h < 1;
        }
        const fadeIn = Math.min(1, (nowMs - track.born) / 1000 / TRACKS.fade);
        const fadeOut = Math.min(1, Math.max(0, (TRACKS.lost - (t - last.t)) / TRACKS.fade));
        out.push({ id: track.id, state: track.state, x, z, heightM: h, onGround: ground, vx, vz, climb, coasting, presence: Math.max(0, Math.min(fadeIn, fadeOut)) });
      }
      return out;
    },

    clear() {
      tracks.clear();
      offsets.length = 0;
      lastSnapshot = null;
      lag = null;
    },
    lag: () => lag ?? 0,
    size: () => tracks.size,
  };
}
