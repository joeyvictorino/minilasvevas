// Aircraft: reading the feed, asking politely, drawing between reports, and the stand-in sky.
import { describe, expect, it } from 'vitest';
import { RUNWAYS } from '@/vegas/airport';
import { CITY, tall, toWorld } from '@/vegas/geo';
import { airlineOf, operatorCode } from './airlines';
import { LAS_BOX, nextDelay, parseStates, POLL, statesUrl } from './opensky';
import { squeeze, squeezeWorld, tableHeight } from './projection';
import { busyAt, simulate } from './simulate';
import { createTracks, TRACKS } from './tracks';
import { shapeOf } from './traffic';
import { FIELD_ELEVATION_M, GEOID_M, type AirState } from './types';

/** An answer of the shape the OpenSky Network gives (states/all with extended=1). */
const SAMPLE = {
  time: 1_796_000_000,
  states: [
    ['a1b2c3', 'SWA1234 ', 'United States', 1_795_999_995, 1_795_999_998, -115.12, 36.09, 990.6, false, 72.5, 265.2, -3.6, null, 1005.8, '4251', false, 0, 4],
    ['a00001', 'N123AB  ', 'United States', 1_795_999_990, 1_795_999_995, -115.16, 36.08, null, true, 6.2, 80, null, null, null, null, false, 0, 2],
    ['c0ffee', '', 'Canada', 1_795_999_996, 1_795_999_996, -115.3, 36.3, 3200, false, 150, 120, 5, null, null, null, false, 0, 0],
    ['dead01', 'OLD1    ', 'United States', 1_795_999_800, 1_795_999_800, -115.2, 36.1, 2000, false, 100, 10, 0, null, 2000, null, false, 0, 4],
    ['4b1d01', 'TRUCK7  ', 'United States', 1_795_999_998, 1_795_999_998, -115.15, 36.08, null, true, 3, 10, null, null, null, null, false, 0, 17],
    ['nopos1', 'DAL55   ', 'United States', null, 1_795_999_998, null, null, 9000, false, 230, 90, 0, null, 9100, null, false, 0, 4],
  ],
};

describe('reading the feed', () => {
  const snap = parseStates(SAMPLE);

  it('keeps what has a fresh position and is an aircraft', () => {
    expect(snap.states.map((s) => s.id)).toEqual(['a1b2c3', 'a00001', 'c0ffee']);
    expect(snap.source).toBe('opensky');
  });

  it('reads height above the field from the satellite altitude, corrected to sea level', () => {
    const swa = snap.states[0]!;
    expect(swa.callsign).toBe('SWA1234');
    expect(swa.operator).toBe('SWA');
    expect(swa.heightM).toBeCloseTo(1005.8 - GEOID_M - FIELD_ELEVATION_M, 5);
    expect(swa.time).toBe(1_795_999_995);
    // No satellite altitude: the pressure altitude will do.
    expect(snap.states[2]!.heightM).toBeCloseTo(3200 - FIELD_ELEVATION_M, 5);
    expect(snap.states[2]!.callsign).toBeNull();
  });

  it('puts an aircraft on the ground on the ground', () => {
    expect(snap.states[1]).toMatchObject({ onGround: true, heightM: 0, operator: null });
  });

  it('takes "no aircraft" for an answer, and refuses what is not one', () => {
    expect(parseStates({ time: 5, states: null }).states).toEqual([]);
    expect(() => parseStates({ states: [] })).toThrow();
    expect(() => parseStates('<html>')).toThrow();
  });

  it('asks for one small box', () => {
    const url = statesUrl();
    expect(url).toContain('https://opensky-network.org/api/states/all?lamin=');
    expect(url).toContain('extended=1');
    // Under 25 square degrees costs a single credit.
    expect((LAS_BOX.lamax - LAS_BOX.lamin) * (LAS_BOX.lomax - LAS_BOX.lomin)).toBeLessThan(25);
    expect(statesUrl('https://relay.example/air?key=1')).toContain('?key=1&lamin=');
  });

  it('knows whose callsign is whose', () => {
    expect(operatorCode('BAW275')).toBe('BAW');
    expect(operatorCode('N123AB')).toBeNull();
    expect(airlineOf('KAL005')?.country).toBe('South Korea');
    expect(shapeOf({ ...snap.states[0]!, category: 8 })).toBe('helicopter');
    expect(shapeOf({ ...snap.states[0]!, category: 0, operator: 'FDX' })).toBe('widebody');
    expect(shapeOf({ ...snap.states[1]!, category: 0, speed: 60 })).toBe('light');
  });
});

describe('asking politely', () => {
  const ok = (remaining: number | null) => ({ ok: true as const, snapshot: parseStates(SAMPLE), remaining });

  it('asks every twenty seconds, and less often on an unattended screen or with few credits left', () => {
    expect(nextDelay(ok(null), 0, false)).toBe(POLL.active);
    expect(POLL.active).toBeGreaterThanOrEqual(15);
    expect(nextDelay(ok(null), 0, true)).toBe(POLL.idle);
    expect(nextDelay(ok(12), 0, false)).toBe(POLL.active * POLL.thrift);
  });

  it('waits as long as it is told when it is told to wait', () => {
    expect(nextDelay({ ok: false, reason: 'rate', retryAfter: 4321 }, 1, false)).toBe(4321);
    expect(nextDelay({ ok: false, reason: 'rate' }, 1, false)).toBe(POLL.rateWait);
  });

  it('backs off after failures, up to a limit', () => {
    const waits = [1, 2, 3, 4, 5, 6, 9].map((n) => nextDelay({ ok: false, reason: 'network' }, n, false));
    expect(waits).toEqual([30, 60, 120, 240, 480, 600, 600]);
  });
});

describe('drawing between reports', () => {
  const state = (over: Partial<AirState>): AirState => ({ id: 'x', callsign: 'TST1', operator: 'TST', country: null, lat: 36.1, lon: -115.1, heightM: 600, onGround: false, speed: 80, track: 270, climb: -3, time: 1000, category: 4, ...over });
  // 80 m/s due west for 20 s is 1,600 m: 0.0178 degrees of longitude here.
  const west = -115.1 - 1600 / (111_320 * Math.cos((36.1 * Math.PI) / 180));

  it('is half way at half time, and on the reports at the reports', () => {
    const tracks = createTracks();
    tracks.ingest({ time: 1000, source: 'opensky', states: [state({})] }, 0);
    tracks.ingest({ time: 1020, source: 'opensky', states: [state({ lon: west, heightM: 540, time: 1020 })] }, 20_000);
    // The page's clock is the feed's less 1000 s; ask for the feed's 1010 by way of the lag.
    const at = (feedTime: number) => tracks.sample((feedTime - 1000 + tracks.lag()) * 1000).find((f) => f.id === 'x')!;
    tracks.sample(20_000);
    const [x0] = toWorld(36.1, -115.1), [x1] = toWorld(36.1, west);
    expect(at(1010).x).toBeCloseTo((x0 + x1) / 2, 2);
    expect(at(1010).heightM).toBeCloseTo(570, 0);
    expect(at(1020).x).toBeCloseTo(x1, 2);
    // Speed over the ground comes out as it went in: 0.8 units a second, westward.
    expect(at(1010).vx).toBeCloseTo(-0.8, 1);
  });

  it('does not run on for ever past its last report, and lets go of what is lost', () => {
    const tracks = createTracks();
    tracks.ingest({ time: 1000, source: 'opensky', states: [state({})] }, 0);
    tracks.ingest({ time: 1020, source: 'opensky', states: [state({ lon: west, time: 1020 })] }, 20_000);
    tracks.sample(20_000);
    const at = (feedTime: number) => tracks.sample((feedTime - 1000 + tracks.lag()) * 1000).find((f) => f.id === 'x');
    const [x1] = toWorld(36.1, west);
    const coasted = at(1020 + TRACKS.coast + 10)!;
    // At most half the coasting time's worth of flying beyond the report, and then still.
    expect(x1 - coasted.x).toBeLessThanOrEqual(0.8 * TRACKS.coast * 0.5 + 0.01);
    expect(Math.abs(coasted.vx)).toBe(0);
    expect(at(1020 + TRACKS.lost + 5)).toBeUndefined();
    expect(tracks.size()).toBe(0);
  });

  it('does not send a landed aircraft down the runway at its approach speed', () => {
    const tracks = createTracks();
    tracks.ingest({ time: 1000, source: 'opensky', states: [state({ heightM: 0, onGround: true, speed: 60, climb: 0 })] }, 0);
    tracks.sample(0);
    const later = tracks.sample((30 + tracks.lag()) * 1000)[0]!;
    const [x0] = toWorld(36.1, -115.1);
    expect(Math.abs(later.x - x0)).toBeLessThan(1.3);
  });
});

describe('where the sky goes on the table', () => {
  it('leaves the city exactly where it is', () => {
    const [x, z] = toWorld(36.11, -115.17);
    expect(squeezeWorld(x, z)).toMatchObject({ x, z, near: 1 });
  });

  it('draws the far sky in to the rim, without a jolt at the edge and without ever turning back', () => {
    expect(squeeze(0, 14)).toEqual({ at: 0, rate: 1 });
    expect(squeeze(1e-6, 14).rate).toBeCloseTo(1, 4);
    expect(squeeze(450, 14).at).toBeCloseTo(14, 3);
    let before = 0;
    for (let d = 1; d <= 450; d += 7) {
      const s = squeeze(d, 14);
      expect(s.at).toBeGreaterThan(before);
      expect(s.rate).toBeLessThan(1);
      before = s.at;
    }
    // 40 km east of the city's edge is on the page, not 40 km away.
    expect(squeezeWorld(CITY.maxX + 400, 0).x).toBeLessThan(CITY.maxX + 16);
  });

  it('draws height true near the ground and squeezed above', () => {
    expect(tableHeight(0)).toBe(0);
    expect(tableHeight(200)).toBeCloseTo(tall(200), 6);
    expect(tableHeight(300.001) - tableHeight(299.999)).toBeCloseTo(tall(0.002), 5);
    expect(tableHeight(3000)).toBeLessThan(tall(900));
    expect(tableHeight(6000)).toBeGreaterThan(tableHeight(3000));
  });
});

describe('the stand-in sky', () => {
  const noon = Date.UTC(2026, 10, 30, 20, 0, 0) / 1000; // noon in Las Vegas

  it('is the same sky at the same moment, and says it is simulated', () => {
    const a = simulate(noon), b = simulate(noon);
    expect(a).toEqual(b);
    expect(a.source).toBe('simulated');
    expect(a.states.length).toBeGreaterThan(1);
    for (const s of a.states) {
      expect(s.simulated).toBe(true);
      expect(s.callsign).toBeNull();
      expect(s.lat).toBeGreaterThan(LAS_BOX.lamin - 0.2);
      expect(s.lat).toBeLessThan(LAS_BOX.lamax + 0.2);
    }
  });

  it('lands its arrivals on the runway that is drawn', () => {
    // Follow one arrival on 26L from when it is first seen until it is on the ground.
    const r = RUNWAYS.find((x) => x.ids.includes('26L'))!;
    const threshold = r.ends[r.ids.indexOf('26L')]!;
    let id: string | null = null, touchdown: AirState | null = null;
    for (let t = noon; t < noon + 1500 && !touchdown; t += 2) {
      const states = simulate(t).states.filter((s) => s.role?.includes('26L'));
      id ??= states.find((s) => (s.heightM ?? 0) > 400)?.id ?? null;
      const mine = states.find((s) => s.id === id);
      if (mine?.onGround) touchdown = mine;
    }
    expect(touchdown).not.toBeNull();
    const [tx, tz] = toWorld(threshold[0], threshold[1]), [x, z] = toWorld(touchdown!.lat, touchdown!.lon);
    // On the paint: within 700 m along it and 30 m of its line.
    expect(Math.hypot(x - tx, z - tz)).toBeLessThan(7);
    expect(Math.abs(z - tz)).toBeLessThan(0.3);
  });

  it('is quiet in the small hours and busy by day', () => {
    expect(busyAt(3)).toBeLessThan(0.3);
    expect(busyAt(14)).toBe(1);
  });
});
