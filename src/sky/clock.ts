// The page's sky: what moment it is showing, and what that moment looks like.
//
// By default the moment is now. The page then shows Las Vegas as it is this minute: its sun where the
// real one is, its lights on if the real ones are. A visitor may look at another hour of today (the
// time control); the page says so while they do and comes back to now by itself.

import type { Sky } from '@/engine/api';
import { dayPart, skyAt, type DayPart } from './grade';
import { moonState, sunPosition, sunTimes, type MoonState, type SkyPosition } from './solar';
import { VEGAS, vegasAtHours, vegasClock, vegasInstant, type VegasClock } from './vegasTime';

export interface SkyMoment {
  /** The instant shown. */
  instant: Date;
  /** It is the present moment (not a visitor's preview of another hour). */
  live: boolean;
  sky: Sky;
  sun: SkyPosition;
  moon: MoonState;
  /** What the clocks in Las Vegas say at that instant. */
  clock: VegasClock;
  part: DayPart;
  rising: boolean;
}

/** Everything about one instant over Las Vegas. Pure. */
export function momentAt(instant: Date, live = true): SkyMoment {
  const sun = sunPosition(instant, VEGAS.lat, VEGAS.lon);
  const moon = moonState(instant, VEGAS.lat, VEGAS.lon);
  const clock = vegasClock(instant);
  // In the northern sky the sun is in the east until solar noon.
  const rising = sun.azimuth < 180;
  return { instant, live, sun, moon, clock, rising, part: dayPart(sun.elevation, rising), sky: skyAt({ sun, rising, moon, hours: clock.hours }) };
}

/** Today's sunrise and sunset in Las Vegas, for the Las Vegas calendar day that holds `instant`. */
export function vegasSunTimes(instant: Date): { sunrise: Date | null; sunset: Date | null; noon: Date } {
  const c = vegasClock(instant);
  return sunTimes(vegasInstant(c.year, c.month, c.day, 12), VEGAS.lat, VEGAS.lon);
}

export interface SkyClock {
  /** The moment to draw, given the real time now (milliseconds since the epoch). Call once a frame. */
  update(nowMs: number): SkyMoment;
  /** Looks at another hour of today in Las Vegas (0 to 24), or with null comes back to now. */
  preview(hours: number | null): void;
  /** The hour being previewed, or null while the page shows now. */
  previewing(): number | null;
}

/** How fast the shown moment closes on the one asked for: it sweeps through the hours between, it does not cut. */
const SWEEP_RATE = 3.2;

export function createSkyClock(): SkyClock {
  let asked: number | null = null;
  let shownMs: number | null = null;
  let lastNow: number | null = null;
  let cached: SkyMoment | null = null;
  let cachedFor = NaN;
  return {
    update(nowMs) {
      const dt = lastNow === null ? 0 : Math.min(0.25, Math.max(0, (nowMs - lastNow) / 1000));
      lastNow = nowMs;
      const target = asked === null ? nowMs : vegasAtHours(new Date(nowMs), asked).getTime();
      if (shownMs === null) shownMs = target;
      const gap = target - shownMs;
      // Live and already there: the shown moment is simply now.
      if (Math.abs(gap) < 1500) shownMs = target;
      else shownMs += gap * (1 - Math.exp(-SWEEP_RATE * dt));
      const live = asked === null && shownMs === target;
      // The sun moves a quarter of a degree a minute: once a second is plenty when nothing is sweeping.
      const key = live ? Math.floor(shownMs / 1000) : shownMs;
      if (!cached || key !== cachedFor || cached.live !== live) {
        cached = momentAt(new Date(shownMs), live);
        cachedFor = key;
      }
      return cached;
    },
    preview(hours) {
      asked = hours === null ? null : Math.min(24, Math.max(0, hours));
    },
    previewing: () => asked,
  };
}
