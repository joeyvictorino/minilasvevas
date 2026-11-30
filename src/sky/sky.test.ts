// The sky keeps Las Vegas time, whoever is looking and from wherever.
import { describe, expect, it } from 'vitest';
import { momentAt, vegasSunTimes } from './clock';
import { skyAt } from './grade';
import { moonState, sunPosition } from './solar';
import { VEGAS, vegasAtHours, vegasClock, vegasInstant, vegasTimeText } from './vegasTime';

const minutes = (d: Date): number => {
  const c = vegasClock(d);
  return c.hour * 60 + c.minute + c.second / 60;
};

describe('Las Vegas time', () => {
  it('is Pacific time, standard in winter and daylight in summer', () => {
    const winter = vegasClock(new Date('2026-01-15T20:00:00Z'));
    expect([winter.hour, winter.zone, winter.offsetMinutes]).toEqual([12, 'PST', -480]);
    const summer = vegasClock(new Date('2026-07-15T19:00:00Z'));
    expect([summer.hour, summer.zone, summer.offsetMinutes]).toEqual([12, 'PDT', -420]);
  });

  it('turns a wall time in Las Vegas into the right instant, either side of a change of clocks', () => {
    expect(vegasInstant(2026, 11, 30, 21, 30).toISOString()).toBe('2026-12-01T05:30:00.000Z');
    expect(vegasInstant(2026, 6, 21, 12).toISOString()).toBe('2026-06-21T19:00:00.000Z');
    // The clocks go forward on 8 March 2026 and back on 1 November 2026.
    expect(vegasInstant(2026, 3, 8, 1, 30).toISOString()).toBe('2026-03-08T09:30:00.000Z');
    expect(vegasInstant(2026, 3, 8, 3, 30).toISOString()).toBe('2026-03-08T10:30:00.000Z');
    expect(vegasInstant(2026, 11, 1, 3, 0).toISOString()).toBe('2026-11-01T11:00:00.000Z');
  });

  it('finds an hour of the Las Vegas day whatever the viewer\'s own time zone is', () => {
    // 05:00 UTC on 1 December is still 30 November in Las Vegas.
    const evening = new Date('2026-12-01T05:00:00Z');
    const noon = vegasAtHours(evening, 12);
    expect(vegasClock(noon)).toMatchObject({ year: 2026, month: 11, day: 30, hour: 12, minute: 0 });
    expect(vegasTimeText(noon)).toMatch(/^12:00\sPM$/);
  });
});

describe('the sun over Las Vegas', () => {
  it('rises and sets when the almanac says', () => {
    // 30 November 2026: 6:32 AM and 4:26 PM PST. 21 June 2026: 5:24 AM and 8:01 PM PDT.
    const winter = vegasSunTimes(vegasInstant(2026, 11, 30, 12));
    expect(Math.abs(minutes(winter.sunrise!) - (6 * 60 + 32))).toBeLessThan(3);
    expect(Math.abs(minutes(winter.sunset!) - (16 * 60 + 26))).toBeLessThan(3);
    const summer = vegasSunTimes(vegasInstant(2026, 6, 21, 12));
    expect(Math.abs(minutes(summer.sunrise!) - (5 * 60 + 24))).toBeLessThan(3);
    expect(Math.abs(minutes(summer.sunset!) - (20 * 60 + 1))).toBeLessThan(3);
  });

  it('stands as high at noon as the latitude allows', () => {
    const june = vegasSunTimes(vegasInstant(2026, 6, 21, 12)).noon;
    expect(sunPosition(june, VEGAS.lat, VEGAS.lon).elevation).toBeCloseTo(90 - VEGAS.lat + 23.44, 0);
    const december = vegasSunTimes(vegasInstant(2026, 12, 21, 12)).noon;
    expect(sunPosition(december, VEGAS.lat, VEGAS.lon).elevation).toBeCloseTo(90 - VEGAS.lat - 23.44, 0);
    // In the morning it is in the east, in the afternoon in the west.
    expect(sunPosition(vegasInstant(2026, 6, 21, 8), VEGAS.lat, VEGAS.lon).azimuth).toBeLessThan(180);
    expect(sunPosition(vegasInstant(2026, 6, 21, 17), VEGAS.lat, VEGAS.lon).azimuth).toBeGreaterThan(180);
  });

  it('gives the moon a phase', () => {
    // Full moon of 24 November 2026; new moon of 9 November 2026.
    expect(moonState(new Date('2026-11-24T14:54:00Z'), VEGAS.lat, VEGAS.lon).illuminated).toBeGreaterThan(0.97);
    expect(moonState(new Date('2026-11-09T07:02:00Z'), VEGAS.lat, VEGAS.lon).illuminated).toBeLessThan(0.03);
  });
});

describe('what the hour looks like', () => {
  it('is day at noon and night at midnight, with the lights on', () => {
    const noon = momentAt(vegasInstant(2026, 11, 30, 12)), midnight = momentAt(vegasInstant(2026, 11, 30, 23, 59));
    expect(noon.part).toBe('day');
    expect(noon.sky.night).toBe(0);
    expect(noon.sky.stars).toBe(0);
    expect(midnight.part).toBe('night');
    expect(midnight.sky.night).toBe(1);
    expect(midnight.sky.neon).toBeGreaterThan(0.95);
    expect(midnight.sky.bloom).toBeGreaterThan(noon.sky.bloom);
  });

  it('lights the city before the sky is dark', () => {
    // Twenty minutes after sunset the lamps are coming on and the stars are not yet out.
    const sunset = vegasSunTimes(vegasInstant(2026, 11, 30, 12)).sunset!;
    const dusk = momentAt(new Date(sunset.getTime() + 20 * 60_000));
    expect(dusk.sky.night).toBeGreaterThan(0.3);
    expect(dusk.sky.stars).toBeLessThan(dusk.sky.night);
  });

  it('never jumps: a minute on, the page is almost the same colour', () => {
    let worst = 0;
    const start = vegasInstant(2026, 11, 30, 0).getTime();
    let before = momentAt(new Date(start)).sky;
    for (let m = 1; m <= 24 * 60; m++) {
      const sky = momentAt(new Date(start + m * 60_000)).sky;
      for (let k = 0; k < 3; k++) worst = Math.max(worst, Math.abs(sky.tint[k]! - before.tint[k]!), Math.abs(sky.shade[k]! - before.shade[k]!));
      worst = Math.max(worst, Math.abs(sky.night - before.night), Math.abs(sky.neon - before.neon));
      before = sky;
    }
    expect(worst).toBeLessThan(0.06);
  });

  it('is a pure function of the sun, the moon and the hour', () => {
    const input = { sun: { elevation: -20, azimuth: 300 }, rising: false, moon: { elevation: 40, azimuth: 120, phase: 0.5, illuminated: 1 }, hours: 22 };
    expect(skyAt(input)).toEqual(skyAt(input));
  });
});
