// What keeps the real clock on the table: the wheel's pace and the fountains' timetable.

import { describe, expect, it } from 'vitest';
import type { VegasClock } from '@/sky/vegasTime';
import { fountainLine, fountainStarts, fountainState, FOUNTAIN_SHOW, wheelAngle, WHEEL_PERIOD } from './shows';

describe('the shows that keep the real clock', () => {
  const at = (weekday: number, hour: number, minute: number, second = 0): VegasClock => ({ year: 2026, month: 11, day: 30, hour, minute, second, weekday, offsetMinutes: -480, zone: 'PST', hours: hour + minute / 60 + second / 3600 });

  it('turns the wheel once in half an hour', () => {
    expect(wheelAngle(0)).toBe(0);
    expect(wheelAngle((WHEEL_PERIOD / 4) * 1000)).toBeCloseTo(Math.PI / 2, 9);
    expect(wheelAngle(WHEEL_PERIOD * 1000 * 7)).toBeCloseTo(0, 9);
    expect(wheelAngle(-1000)).toBeGreaterThan(0);
  });

  it('starts the fountains at three on a weekday and at noon at the weekend', () => {
    expect(fountainStarts(1)[0]).toBe(15 * 60);
    expect(fountainStarts(6)[0]).toBe(12 * 60);
    expect(fountainStarts(0)[0]).toBe(12 * 60);
    // Half-hourly to 7:30, quarter-hourly from 8 to midnight.
    const monday = fountainStarts(1);
    expect(monday).toContain(19 * 60 + 30);
    expect(monday).not.toContain(19 * 60 + 45);
    expect(monday).toContain(20 * 60 + 15);
    expect(monday[monday.length - 1]).toBe(24 * 60);
  });

  it('knows whether a show is on, and when the next one is', () => {
    const morning = fountainState(at(1, 10, 0));
    expect(morning.playing).toBe(false);
    expect(morning.open).toBe(false);
    expect(morning.next).toBe(15 * 60);
    const during = fountainState(at(1, 20, 16, 30));
    expect(during.playing).toBe(true);
    expect(during.since).toBeCloseTo(90, 6);
    const between = fountainState(at(1, 20, 22));
    expect(between.playing).toBe(false);
    expect(between.open).toBe(true);
    expect(between.next).toBe(20 * 60 + 30);
    // The midnight show is still on in the first minutes of the next day.
    expect(fountainState(at(2, 0, 1)).playing).toBe(true);
    expect(fountainState(at(2, 0, Math.ceil(FOUNTAIN_SHOW / 60) + 1)).playing).toBe(false);
  });

  it('says so in words', () => {
    expect(fountainLine({ ms: 0, clock: at(1, 10, 0), live: true })).toBe('Next fountain show: 3:00 PM, as on the real lake');
    expect(fountainLine({ ms: 0, clock: at(6, 10, 0), live: true })).toBe('Next fountain show: 12:00 PM, as on the real lake');
    expect(fountainLine({ ms: 0, clock: at(1, 23, 50), live: true })).toBe('Next fountain show: midnight, as on the real lake');
    expect(fountainLine({ ms: 0, clock: at(1, 20, 1), live: true })).toBe('A fountain show is playing right now');
    expect(fountainLine({ ms: 0, clock: at(1, 9, 0), live: false })).toContain('the first show is at 3:00 PM');
  });
});
