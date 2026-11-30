// Live aircraft from the OpenSky Network (https://opensky-network.org), a non-profit association that
// gathers the ADS-B position reports aircraft broadcast, through receivers run by volunteers, and
// gives them to research and non-commercial use.
//
//   GET https://opensky-network.org/api/states/all?lamin=…&lomin=…&lamax=…&lomax=…&extended=1
//
// Asked without an account, as here: positions are ten seconds apart at best, and an address may spend
// 400 "credits" a day; a box under 25 square degrees, like this one, costs one. So the page asks no
// more often than every 20 seconds, stops asking while its tab is hidden, asks less often once nobody
// has touched it for a while, and when it is told to wait (HTTP 429) it waits as long as it is told.
// Whenever the feed cannot be had (no network, the daily allowance spent, a browser that will not let
// the request through) the page says so and draws a stand-in pattern instead (./simulate.ts).
//
// The same code can ask a relay of your own instead (tools/relay): one that passes the request on,
// answers with the header browsers want, and may sign in to OpenSky for a larger allowance.

import { operatorCode } from './airlines';
import { FIELD_ELEVATION_M, GEOID_M, type AirState, type Snapshot } from './types';

export const OPENSKY_URL = 'https://opensky-network.org/api/states/all';

/**
 * The box asked for: the Las Vegas Valley and the approaches to it, about 45 km each way from the
 * airport. 0.8° by 1.0° is 0.8 square degrees: one credit a request.
 */
export const LAS_BOX = { lamin: 35.68, lomin: -115.65, lamax: 36.48, lomax: -114.65 } as const;

export type Box = { lamin: number; lomin: number; lamax: number; lomax: number };

/** The address to ask: the feed's own, or a relay's, with the box on the end. */
export function statesUrl(base: string = OPENSKY_URL, box: Box = LAS_BOX): string {
  const query = `lamin=${box.lamin}&lomin=${box.lomin}&lamax=${box.lamax}&lomax=${box.lomax}&extended=1`;
  return `${base}${base.includes('?') ? '&' : '?'}${query}`;
}

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** A position older than this when the answer was made is not a position any more. */
const STALE_SECONDS = 45;

/**
 * Reads OpenSky's answer. Each state is an array, by position:
 *   0 icao24 · 1 callsign · 2 origin_country · 3 time_position · 4 last_contact · 5 longitude ·
 *   6 latitude · 7 baro_altitude (m) · 8 on_ground · 9 velocity (m/s) · 10 true_track (°) ·
 *   11 vertical_rate (m/s) · 12 sensors · 13 geo_altitude (m) · 14 squawk · 15 spi ·
 *   16 position_source · 17 category (only when asked with extended=1)
 * Anything without a usable position is left out. Throws if the answer is not of that shape at all.
 */
export function parseStates(json: unknown): Snapshot {
  if (typeof json !== 'object' || json === null) throw new Error('not an object');
  const body = json as { time?: unknown; states?: unknown };
  const time = num(body.time);
  if (time === null) throw new Error('no time');
  if (body.states !== null && body.states !== undefined && !Array.isArray(body.states)) throw new Error('states is not a list');
  const states: AirState[] = [];
  for (const row of (body.states as unknown[] | null | undefined) ?? []) {
    if (!Array.isArray(row)) continue;
    const id = typeof row[0] === 'string' ? row[0].trim().toLowerCase() : '';
    const lon = num(row[5]), lat = num(row[6]), at = num(row[3]);
    if (!id || lon === null || lat === null || at === null) continue;
    if (lat < -90 || lat > 90 || lon < -180 || lon > 180) continue;
    if (time - at > STALE_SECONDS) continue;
    const category = num(row[17]) ?? 0;
    // 15 and up are not aircraft: space vehicles, service vehicles on the apron, masts and wires.
    if (category >= 15 || category === 13) continue;
    const onGround = row[8] === true;
    const geo = num(row[13]), baro = num(row[7]);
    // Height above the field: from the satellite altitude where there is one (it does not move with
    // the weather as the pressure altitude does), corrected from the ellipsoid to sea level.
    const height = onGround ? 0 : geo !== null ? geo - GEOID_M - FIELD_ELEVATION_M : baro !== null ? baro - FIELD_ELEVATION_M : null;
    const raw = typeof row[1] === 'string' ? row[1].trim() : '';
    const callsign = raw === '' ? null : raw.toUpperCase();
    states.push({
      id,
      callsign,
      operator: operatorCode(callsign),
      country: typeof row[2] === 'string' && row[2] ? row[2] : null,
      lat,
      lon,
      heightM: height === null ? null : Math.max(0, height),
      onGround,
      speed: num(row[9]),
      track: num(row[10]),
      climb: num(row[11]),
      time: at,
      category,
    });
  }
  return { time, states, source: 'opensky' };
}

export type FetchResult =
  | { ok: true; snapshot: Snapshot; remaining: number | null }
  | { ok: false; reason: 'network' | 'rate' | 'http' | 'parse'; status?: number; retryAfter?: number };

/** Asks once. Never throws: what went wrong is in the answer. */
export async function fetchStates(url: string, timeoutMs = 12_000, fetcher: typeof fetch = fetch): Promise<FetchResult> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), timeoutMs);
  try {
    // A plain GET with no headers of our own, so the browser need not ask leave first (no preflight).
    const res = await fetcher(url, { signal: abort.signal, cache: 'no-store', credentials: 'omit' });
    if (res.status === 429) {
      const wait = Number(res.headers.get('X-Rate-Limit-Retry-After-Seconds') ?? res.headers.get('Retry-After'));
      return { ok: false, reason: 'rate', status: 429, ...(Number.isFinite(wait) && wait > 0 ? { retryAfter: wait } : {}) };
    }
    if (!res.ok) return { ok: false, reason: 'http', status: res.status };
    const left = Number(res.headers.get('X-Rate-Limit-Remaining'));
    try {
      return { ok: true, snapshot: parseStates(await res.json()), remaining: res.headers.has('X-Rate-Limit-Remaining') && Number.isFinite(left) ? left : null };
    } catch {
      return { ok: false, reason: 'parse' };
    }
  } catch {
    // Offline, timed out, or refused by the browser's cross-origin rules: from here they look alike.
    return { ok: false, reason: 'network' };
  } finally {
    clearTimeout(timer);
  }
}

export const POLL = {
  /** Seconds between requests while someone is looking. */
  active: 20,
  /** …and once nobody has touched the page for `idleAfter` seconds (an unattended screen). */
  idle: 60,
  idleAfter: 300,
  /** With few credits left for the day, ask this many times less often. */
  thrift: 4,
  thriftBelow: 60,
  /** After a failure: wait this long, doubling each time, up to the cap. */
  retry: 30,
  retryCap: 600,
  /** Told to wait, but not for how long. */
  rateWait: 900,
} as const;

/** How long to wait before asking again, given how the last request went. Pure, so it can be tested. */
export function nextDelay(result: FetchResult, failures: number, idle: boolean): number {
  if (result.ok) {
    const base = idle ? POLL.idle : POLL.active;
    return result.remaining !== null && result.remaining < POLL.thriftBelow ? base * POLL.thrift : base;
  }
  if (result.reason === 'rate') return Math.max(POLL.active, result.retryAfter ?? POLL.rateWait);
  return Math.min(POLL.retryCap, POLL.retry * 2 ** Math.max(0, failures - 1));
}

export interface FeedStatus {
  /** 'connecting' until the first answer; 'live' while answers come; 'down' when the last request failed. */
  state: 'connecting' | 'live' | 'down';
  /** Why it is down. */
  reason?: 'network' | 'rate' | 'http' | 'parse';
  /** When the last good answer came (milliseconds, the page's clock). */
  lastOk: number | null;
  /** When it will ask again (milliseconds, the page's clock). */
  nextAt: number | null;
}

export interface Feed {
  start(): void;
  stop(): void;
  status(): FeedStatus;
  /** Tell it when somebody last touched the page (milliseconds), so it can slow down when nobody has. */
  touched(atMs: number): void;
}

export interface FeedOptions {
  url?: string;
  onSnapshot(snapshot: Snapshot, receivedMs: number): void;
  onStatus?(status: FeedStatus): void;
  fetcher?: typeof fetch;
}

/** The polite poller: asks, hands on what it gets, and decides when to ask again. */
export function createFeed(opts: FeedOptions): Feed {
  const url = statesUrl(opts.url ?? OPENSKY_URL);
  let status: FeedStatus = { state: 'connecting', lastOk: null, nextAt: null };
  let timer: ReturnType<typeof setTimeout> | null = null;
  let running = false, asking = false, failures = 0, lastTouch = Date.now(), dueAt = 0;

  const set = (next: FeedStatus): void => {
    status = next;
    opts.onStatus?.(status);
  };
  const schedule = (seconds: number): void => {
    if (timer !== null) clearTimeout(timer);
    dueAt = Date.now() + seconds * 1000;
    set({ ...status, nextAt: dueAt });
    // A hidden tab asks nothing: the request is made when someone comes back to it.
    timer = typeof document !== 'undefined' && document.hidden ? null : setTimeout(ask, seconds * 1000);
  };
  const ask = async (): Promise<void> => {
    if (!running || asking) return;
    asking = true;
    timer = null;
    const result = await fetchStates(url, 12_000, opts.fetcher);
    asking = false;
    if (!running) return;
    const idle = Date.now() - lastTouch > POLL.idleAfter * 1000;
    if (result.ok) {
      failures = 0;
      const now = Date.now();
      status = { state: 'live', lastOk: now, nextAt: null };
      opts.onSnapshot(result.snapshot, now);
    } else {
      failures++;
      status = { state: 'down', reason: result.reason, lastOk: status.lastOk, nextAt: null };
    }
    schedule(nextDelay(result, failures, idle));
  };
  const onVisible = (): void => {
    if (!running || document.hidden) {
      if (timer !== null) clearTimeout(timer);
      timer = null;
      return;
    }
    if (timer === null && !asking) timer = setTimeout(ask, Math.max(0, dueAt - Date.now()));
  };

  return {
    start() {
      if (running) return;
      running = true;
      if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisible);
      void ask();
    },
    stop() {
      running = false;
      if (timer !== null) clearTimeout(timer);
      timer = null;
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisible);
    },
    status: () => status,
    touched(atMs) {
      const wasIdle = Date.now() - lastTouch > POLL.idleAfter * 1000;
      lastTouch = atMs;
      // Somebody came back to an unattended screen: do not make them wait out the slow interval.
      if (wasIdle && running && status.state === 'live' && dueAt - Date.now() > POLL.active * 1000) schedule(POLL.active);
    },
  };
}
