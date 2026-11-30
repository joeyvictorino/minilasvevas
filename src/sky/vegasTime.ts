// The clock in Las Vegas. The diorama keeps Las Vegas time whoever is looking and from wherever:
// every hour shown, and every "what time is it there" asked, goes through the IANA time zone
// America/Los_Angeles (Nevada keeps Pacific time, with its daylight saving), by way of the
// browser's own Intl database. Nothing here trusts the viewer's local time zone.

export const VEGAS_TZ = 'America/Los_Angeles';
/** The Strip at Flamingo Road: where the diorama's sun is reckoned from. */
export const VEGAS = { lat: 36.1147, lon: -115.1728 } as const;

export interface VegasClock {
  year: number;
  /** 1 to 12. */
  month: number;
  day: number;
  /** 0 to 23. */
  hour: number;
  minute: number;
  second: number;
  /** 0 Sunday to 6 Saturday. */
  weekday: number;
  /** Minutes ahead of UTC: −480 on standard time, −420 on daylight time. */
  offsetMinutes: number;
  /** 'PST' or 'PDT'. */
  zone: string;
  /** The hour of the day as a number, 0 to 24 (14.5 is half past two in the afternoon). */
  hours: number;
}

const partsFormat = new Intl.DateTimeFormat('en-US', {
  timeZone: VEGAS_TZ,
  hourCycle: 'h23',
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  hour: 'numeric',
  minute: 'numeric',
  second: 'numeric',
  weekday: 'short',
});
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** What the clocks in Las Vegas say at an instant. */
export function vegasClock(date: Date): VegasClock {
  const got: Record<string, string> = {};
  for (const p of partsFormat.formatToParts(date)) got[p.type] = p.value;
  const year = Number(got.year), month = Number(got.month), day = Number(got.day);
  const hour = Number(got.hour) % 24, minute = Number(got.minute), second = Number(got.second);
  // What that wall time would be as UTC, less the instant itself, is how far Las Vegas is from UTC.
  const asUtc = Date.UTC(year, month - 1, day, hour, minute, second);
  const offsetMinutes = Math.round((asUtc - Math.floor(date.getTime() / 1000) * 1000) / 60_000);
  return {
    year,
    month,
    day,
    hour,
    minute,
    second,
    weekday: Math.max(0, WEEKDAYS.indexOf(got.weekday ?? 'Sun')),
    offsetMinutes,
    zone: offsetMinutes === -420 ? 'PDT' : 'PST',
    hours: hour + minute / 60 + second / 3600,
  };
}

/**
 * The instant at which the clocks in Las Vegas say this. On the night the clocks go forward an hour
 * that never happens there (02:30) is taken as the hour after; on the night they go back, an hour
 * that happens twice is taken the first time.
 */
export function vegasInstant(year: number, month: number, day: number, hour = 0, minute = 0, second = 0): Date {
  const wall = Date.UTC(year, month - 1, day, hour, minute, second);
  // Guess with the offset of the wall time read as an instant, then correct with the offset there.
  let t = wall - vegasClock(new Date(wall)).offsetMinutes * 60_000;
  const again = wall - vegasClock(new Date(t)).offsetMinutes * 60_000;
  if (again !== t) {
    // The two disagree only within a few hours of a change of clocks. Prefer the earlier reading
    // when it gives back the wall time asked for (the hour that happens twice), else the later.
    const c = vegasClock(new Date(Math.min(t, again)));
    t = c.hour === hour && c.minute === minute ? Math.min(t, again) : Math.max(t, again);
  }
  return new Date(t);
}

/** The instant on the Las Vegas calendar day of `date` at which the clocks there say `hours` (0 to 24). */
export function vegasAtHours(date: Date, hours: number): Date {
  const c = vegasClock(date);
  const total = Math.round(Math.min(24, Math.max(0, hours)) * 3600);
  return vegasInstant(c.year, c.month, c.day, Math.floor(total / 3600), Math.floor((total % 3600) / 60), total % 60);
}

const timeFormat = new Intl.DateTimeFormat('en-US', { timeZone: VEGAS_TZ, hour: 'numeric', minute: '2-digit' });
const dateFormat = new Intl.DateTimeFormat('en-US', { timeZone: VEGAS_TZ, weekday: 'short', month: 'short', day: 'numeric' });

/** "8:42 PM" */
export function vegasTimeText(date: Date): string {
  return timeFormat.format(date).replace(/ /g, ' ');
}
/** "Mon, Nov 30" */
export function vegasDateText(date: Date): string {
  return dateFormat.format(date);
}
