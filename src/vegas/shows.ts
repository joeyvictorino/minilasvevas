// What on the table keeps the real clock: the things that in life run to a timetable or at a known pace.
// Pure functions of the time in Las Vegas, so that they can be tested and so that the panel and the
// table say the same thing.

import type { VegasClock } from '@/sky/vegasTime';

/** The table's "now": the instant being shown, what Las Vegas's clocks say then, and whether it is the present. */
export interface TableTime {
  /** Milliseconds since the epoch. */
  ms: number;
  clock: VegasClock;
  /** False while a visitor looks at another hour: the clock then stands still at that hour. */
  live: boolean;
}

// ── the High Roller ──────────────────────────────────────────────────────────────────────────────

/** One turn of the High Roller takes half an hour. */
export const WHEEL_PERIOD = 30 * 60;

/** How far round the wheel is at an instant, radians. It turns at its real pace: 0.2 degrees a second. */
export function wheelAngle(ms: number): number {
  const s = (((ms / 1000) % WHEEL_PERIOD) + WHEEL_PERIOD) % WHEEL_PERIOD;
  return (s / WHEEL_PERIOD) * Math.PI * 2;
}

// ── the Fountains of Bellagio ────────────────────────────────────────────────────────────────────

/** About how long one show on the lake lasts, seconds. (The songs run from two and a half minutes to five.) */
export const FOUNTAIN_SHOW = 240;

/**
 * When the shows of one day begin, in minutes after midnight, by the timetable the resort publishes:
 * every half hour through the afternoon (from 3 p.m. on weekdays, from noon on Saturdays and Sundays),
 * then every quarter of an hour from 8 p.m., the last at midnight (1440). Real shows are also called
 * off in high wind, and the timetable changes for some holidays: neither is modelled.
 */
export function fountainStarts(weekday: number): number[] {
  const out: number[] = [];
  for (let m = weekday === 0 || weekday === 6 ? 12 * 60 : 15 * 60; m < 20 * 60; m += 30) out.push(m);
  for (let m = 20 * 60; m <= 24 * 60; m += 15) out.push(m);
  return out;
}

export interface FountainState {
  /** A show is on at this minute. */
  playing: boolean;
  /** Seconds since it began (0 when none is on). */
  since: number;
  /** When the next one begins, minutes after midnight today (1440 is midnight tonight). */
  next: number;
  /** The fountains are within their hours for the day: a show is on, or one is at most half an hour off. */
  open: boolean;
}

export function fountainState(c: VegasClock): FountainState {
  const now = c.hour * 60 + c.minute + c.second / 60;
  const starts = fountainStarts(c.weekday);
  const length = FOUNTAIN_SHOW / 60;
  // The last show of yesterday began at midnight, and is still on for the first minutes of today.
  let began = now < length ? 0 : -1;
  for (const s of starts) if (s <= now && now - s < length) began = s;
  const next = starts.find((s) => s > now) ?? starts[0]!;
  return { playing: began >= 0, since: began >= 0 ? (now - began) * 60 : 0, next, open: began >= 0 || now >= starts[0]! };
}

/** "3:00 PM", "midnight". */
function clockText(minutes: number): string {
  if (minutes >= 1440) return 'midnight';
  const h = Math.floor(minutes / 60), m = Math.round(minutes % 60);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

/** What the fountains are doing, in words, for the Bellagio's panel. */
export function fountainLine(time: TableTime): string {
  const f = fountainState(time.clock);
  if (!time.live) return f.open ? 'At this hour the fountains play: a show every 15 to 30 minutes' : `At this hour the lake is still: the first show is at ${clockText(fountainStarts(time.clock.weekday)[0]!)}`;
  if (f.playing) return 'A fountain show is playing right now';
  return `Next fountain show: ${clockText(f.next)}, as on the real lake`;
}

/** A line about what a place is doing at this moment, for the places that keep the real clock. */
export function statusOf(id: string, time: TableTime): string | null {
  if (id === 'bellagio') return fountainLine(time);
  return null;
}
