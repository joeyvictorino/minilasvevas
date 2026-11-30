// Where the sun and the moon are. Pure: an instant and a place in, angles out; no clock, no time zone.
//
// The sun follows the method of the NOAA Solar Calculator (Jean Meeus, "Astronomical Algorithms"):
// good to about a hundredth of a degree for centuries either side of now, which is far finer than a
// drawing needs but means the page's sunset is the valley's sunset to the minute. The moon uses the
// short series from the same book: good to about a degree, enough to draw tonight's phase and to
// know whether it is up.
//
// The instant alone decides where the sun is: a time zone only matters for writing the hour down
// (./vegasTime.ts).

const RAD = Math.PI / 180;
const DEG = 180 / Math.PI;
const sin = (d: number): number => Math.sin(d * RAD);
const cos = (d: number): number => Math.cos(d * RAD);
const tan = (d: number): number => Math.tan(d * RAD);
const norm360 = (d: number): number => ((d % 360) + 360) % 360;

/** Days since noon on 1 January 4713 BC (the astronomers' day count) for an instant. */
export function julianDay(date: Date): number {
  return date.getTime() / 86_400_000 + 2440587.5;
}

interface SunTerms {
  /** Degrees north of the celestial equator. */
  declination: number;
  /** Minutes by which the sundial runs ahead of the clock. */
  equationOfTime: number;
  /** The sun's place along the ecliptic, degrees. */
  longitude: number;
}

function sunTerms(jd: number): SunTerms {
  const T = (jd - 2451545) / 36525;
  const L0 = norm360(280.46646 + T * (36000.76983 + T * 0.0003032));
  const M = 357.52911 + T * (35999.05029 - 0.0001537 * T);
  const e = 0.016708634 - T * (0.000042037 + 0.0000001267 * T);
  const C = sin(M) * (1.914602 - T * (0.004817 + 0.000014 * T)) + sin(2 * M) * (0.019993 - 0.000101 * T) + sin(3 * M) * 0.000289;
  const omega = 125.04 - 1934.136 * T;
  const lambda = L0 + C - 0.00569 - 0.00478 * sin(omega);
  const eps0 = 23 + (26 + (21.448 - T * (46.815 + T * (0.00059 - T * 0.001813))) / 60) / 60;
  const eps = eps0 + 0.00256 * cos(omega);
  const declination = Math.asin(sin(eps) * sin(lambda)) * DEG;
  const y = tan(eps / 2) ** 2;
  const equationOfTime = 4 * DEG * (y * sin(2 * L0) - 2 * e * sin(M) + 4 * e * y * sin(M) * cos(2 * L0) - 0.5 * y * y * sin(4 * L0) - 1.25 * e * e * sin(2 * M));
  return { declination, equationOfTime, longitude: norm360(lambda) };
}

/** How much the air lifts something seen at this height above the horizon (degrees). */
function refraction(elevation: number): number {
  if (elevation > 85) return 0;
  const te = tan(elevation);
  let arcsec: number;
  if (elevation > 5) arcsec = 58.1 / te - 0.07 / te ** 3 + 0.000086 / te ** 5;
  else if (elevation > -0.575) arcsec = 1735 + elevation * (-518.2 + elevation * (103.4 + elevation * (-12.79 + elevation * 0.711)));
  else arcsec = -20.772 / te;
  return arcsec / 3600;
}

export interface SkyPosition {
  /** Degrees above the horizon (negative: below it). */
  elevation: number;
  /** Degrees clockwise from north: 90 is east, 180 south, 270 west. */
  azimuth: number;
}

/** From a declination and an hour angle (degrees west of the meridian) to where it stands in the sky. */
function horizontal(declination: number, hourAngle: number, lat: number): SkyPosition {
  const cosZenith = Math.min(1, Math.max(-1, sin(lat) * sin(declination) + cos(lat) * cos(declination) * cos(hourAngle)));
  const zenith = Math.acos(cosZenith) * DEG;
  const denominator = cos(lat) * sin(zenith);
  let azimuth = 180;
  if (Math.abs(denominator) > 1e-6) {
    const a = Math.acos(Math.min(1, Math.max(-1, (sin(lat) * cosZenith - sin(declination)) / denominator))) * DEG;
    azimuth = hourAngle > 0 ? norm360(a + 180) : norm360(540 - a);
  }
  return { elevation: 90 - zenith, azimuth };
}

/** Where the sun stands at an instant, seen from a place (degrees; east longitudes positive). */
export function sunPosition(date: Date, lat: number, lon: number): SkyPosition {
  const jd = julianDay(date);
  const { declination, equationOfTime } = sunTerms(jd);
  const utcMinutes = (((jd + 0.5) % 1) + 1) % 1 * 1440;
  const trueSolarMinutes = (((utcMinutes + equationOfTime + 4 * lon) % 1440) + 1440) % 1440;
  const hourAngle = trueSolarMinutes / 4 - 180;
  const p = horizontal(declination, hourAngle, lat);
  return { elevation: p.elevation + refraction(p.elevation), azimuth: p.azimuth };
}

export interface SunTimes {
  /** The instants the sun's upper edge crosses the horizon, or null where it does not that day. */
  sunrise: Date | null;
  sunset: Date | null;
  /** When the sun is highest. */
  noon: Date;
}

/**
 * Sunrise, solar noon and sunset for the day (in the place's own solar reckoning) that holds `date`.
 * The standard definition: the sun's centre 0.833° below the horizon, for its radius and the air's bending.
 */
export function sunTimes(date: Date, lat: number, lon: number): SunTimes {
  // Start from the local solar day's noon, then settle each event with its own equation of time.
  const dayStart = Math.floor(julianDay(date) - 0.5 + lon / 360) + 0.5 - lon / 360;
  const at = (minutesFromSolarMidnight: number): Date => new Date((dayStart + minutesFromSolarMidnight / 1440 - 2440587.5) * 86_400_000);
  const solve = (side: -1 | 0 | 1): Date | null => {
    let guess = 720 + side * 360;
    for (let i = 0; i < 4; i++) {
      const { declination, equationOfTime } = sunTerms(julianDay(at(guess)));
      const noon = 720 - equationOfTime;
      if (side === 0) {
        guess = noon;
        continue;
      }
      const cosH = (cos(90.833) - sin(lat) * sin(declination)) / (cos(lat) * cos(declination));
      if (cosH < -1 || cosH > 1) return null;
      guess = noon + side * Math.acos(cosH) * DEG * 4;
    }
    return at(guess);
  };
  return { sunrise: solve(-1), sunset: solve(1), noon: solve(0)! };
}

export interface MoonState extends SkyPosition {
  /** Its age: 0 new, 0.25 first quarter, 0.5 full, 0.75 last quarter. */
  phase: number;
  /** The share of its disc that is lit, 0 to 1. */
  illuminated: number;
}

/** The moon at an instant, seen from a place. */
export function moonState(date: Date, lat: number, lon: number): MoonState {
  const jd = julianDay(date);
  const d = jd - 2451545;
  const T = d / 36525;
  // Mean longitude, mean anomaly, argument of latitude, mean elongation; the sun's mean anomaly.
  const L = 218.316 + 13.176396 * d;
  const Mm = 134.963 + 13.064993 * d;
  const F = 93.272 + 13.22935 * d;
  const D = 297.850 + 12.190749 * d;
  const Ms = 357.529 + 0.98560028 * d;
  const lambda = L + 6.289 * sin(Mm) + 1.274 * sin(2 * D - Mm) + 0.658 * sin(2 * D) + 0.214 * sin(2 * Mm) - 0.186 * sin(Ms) - 0.114 * sin(2 * F);
  const beta = 5.128 * sin(F) + 0.281 * sin(Mm + F) + 0.278 * sin(Mm - F);
  const eps = 23.4393 - 0.013 * T;
  // Ecliptic to equatorial.
  const x = cos(beta) * cos(lambda);
  const y = cos(eps) * cos(beta) * sin(lambda) - sin(eps) * sin(beta);
  const z = sin(eps) * cos(beta) * sin(lambda) + cos(eps) * sin(beta);
  const ra = Math.atan2(y, x) * DEG;
  const dec = Math.asin(Math.max(-1, Math.min(1, z))) * DEG;
  // The sidereal time at Greenwich, then here.
  const gmst = 280.46061837 + 360.98564736629 * d;
  const hourAngle = ((norm360(gmst + lon - ra) + 180) % 360) - 180;
  const p = horizontal(dec, hourAngle, lat);
  const elongation = norm360(lambda - sunTerms(jd).longitude);
  return { elevation: p.elevation, azimuth: p.azimuth, phase: elongation / 360, illuminated: (1 - cos(elongation)) / 2 };
}
