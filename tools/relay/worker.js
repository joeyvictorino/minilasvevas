// A relay for the live aircraft: a Cloudflare Worker that asks for them on the page's behalf.
//
// READ THIS FIRST. It was deployed and tried on 30 November 2026, and from Cloudflare's network it
// reached none of its sources: connections to the OpenSky Network and to adsb.lol timed out, and
// adsb.fi answered 403. These services do not serve Cloudflare's Workers (nor, it seems, other data
// centres: the machine this exhibit was built on could not reach OpenSky either). So the exhibit
// is NOT built to use this relay, and nothing here is deployed. It is kept because the design is
// right if that changes, or for a host these services do accept: the page asks the OpenSky Network
// itself, from each visitor's browser, which is the kind of address they do answer.
//
// Why one would want it. A browser may refuse to let the page ask (cross-origin rules), a visitor's
// allowance of 400 requests a day may run out, and a crowd of visitors each asking for the same thing
// is unkind to a service that volunteers run. A relay asks once for everybody.
//
// What it does:
//   - it asks for the Las Vegas Valley only, whatever it is asked;
//   - ONE place asks, however many visitors there are and wherever in the world they are: a Durable
//     Object (Sky, below) holds the latest answer and fetches a new one at most every KEEP seconds.
//     Each of Cloudflare's locations also keeps its own copy for EDGE seconds, so the object itself
//     is asked little;
//   - it tries its sources in order and uses the first that answers. A source that fails is left
//     alone for ten minutes. Whatever the source, the answer has the OpenSky Network's shape
//     ({ time, states }), and the header X-Air-Source says where it came from;
//   - it answers with the header browsers want, for the sites named in ALLOWED_ORIGINS.
//
// Sources (SOURCES, a comma-separated list in the Worker's settings; the default is the first two):
//   opensky   https://opensky-network.org  ·  research and non-commercial use:
//             https://opensky-network.org/about/terms-of-use
//   adsblol   https://adsb.lol  ·  a community network of volunteer receivers. Read its terms, and
//             credit it wherever its aircraft are shown. (The page as built names only OpenSky as
//             its live source: if you use another, change what the page says: src/ui/chrome.ts,
//             src/app/app.ts, src/content/about.ts.)
//   adsbfi    https://adsb.fi  ·  another such network. NOT in the default list: its terms
//             (https://github.com/adsbfi/opendata) say "personal, non-commercial use only", ask for
//             no more than a request a second, and require that adsb.fi is cited with a link to its
//             home page. Add it only if your use is within those terms, or with its maintainers' agreement.
//
// To deploy (wrangler.toml):
//     name = "your-relay"
//     main = "worker.js"
//     compatibility_date = "2026-11-01"
//     [vars]
//     ALLOWED_ORIGINS = "https://your-exhibit.example"
//     [[durable_objects.bindings]]
//     name = "SKY"
//     class_name = "Sky"
//     [[migrations]]
//     tag = "v1"
//     new_sqlite_classes = ["Sky"]
// then `npx wrangler deploy`, and build the site with VITE_AIR_URL set to the Worker's address.
// Optional, for OpenSky's larger allowance: the secrets OPENSKY_CLIENT_ID and OPENSKY_CLIENT_SECRET
// (an API client from your OpenSky account).
//
// On Cloudflare's free plan a Worker answers 100,000 requests a day. A visitor asks three times a
// minute, so that is about 550 visitor-hours a day; past it the page goes over to its stand-in
// traffic, and says so.

/** The only box this relay will ask for: the Las Vegas Valley (the same numbers as src/air/opensky.ts). */
const BOX = { lamin: 35.68, lomin: -115.65, lamax: 36.48, lomax: -114.65 };
/** The same, as a circle for the sources that take one: its middle, and a radius in nautical miles that covers the box. */
const CIRCLE = { lat: 36.08, lon: -115.15, nm: 40 };
/** Seconds one answer serves everybody. */
const KEEP = 12;
/** Seconds each Cloudflare location keeps its own copy before asking the object again. */
const EDGE = 8;
/** Seconds a source that failed is left alone. */
const REST = 600;
/** Milliseconds a source is given to answer. */
const PATIENCE = 7000;

const OPENSKY_STATES = 'https://opensky-network.org/api/states/all';
const OPENSKY_TOKEN = 'https://auth.opensky-network.org/auth/realms/opensky-network/protocol/openid-connect/token';

let token = null; // { value, until }

async function bearer(env) {
  if (!env.OPENSKY_CLIENT_ID || !env.OPENSKY_CLIENT_SECRET) return null;
  if (token && token.until > Date.now() + 60_000) return token.value;
  const res = await fetch(OPENSKY_TOKEN, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'client_credentials', client_id: env.OPENSKY_CLIENT_ID, client_secret: env.OPENSKY_CLIENT_SECRET }),
    signal: AbortSignal.timeout(PATIENCE),
  });
  if (!res.ok) return null;
  const body = await res.json();
  token = { value: body.access_token, until: Date.now() + (body.expires_in ?? 1800) * 1000 };
  return token.value;
}

/** The emitter category an aircraft broadcasts ("A3"), as the number the OpenSky Network gives it. */
const CATEGORY = { A1: 2, A2: 3, A3: 4, A4: 5, A5: 6, A6: 7, A7: 8, B1: 9, B2: 10, B3: 11, B4: 12, B6: 14, B7: 15, C1: 16, C2: 17, C3: 18 };
const FEET = 0.3048, KNOTS = 0.514444, FEET_PER_MINUTE = 0.00508;

/**
 * What a readsb-style source says ({ now, ac: [{ hex, flight, lat, lon, alt_baro, gs, track, … }] },
 * the form adsb.lol answers in), as the OpenSky Network would say it: { time, states: [[…17 fields…]] },
 * in metres, metres a second and seconds. Only aircraft inside the box, heard from in the last minute.
 */
export function statesFromReadsb(data) {
  const now = (data.now ?? Date.now()) / 1000;
  const states = [];
  for (const a of data.ac ?? data.aircraft ?? []) {
    if (typeof a.lat !== 'number' || typeof a.lon !== 'number' || typeof a.hex !== 'string' || a.hex.startsWith('~')) continue;
    if (a.lat < BOX.lamin || a.lat > BOX.lamax || a.lon < BOX.lomin || a.lon > BOX.lomax) continue;
    if ((a.seen_pos ?? 0) > 60) continue;
    const ground = a.alt_baro === 'ground';
    const baro = typeof a.alt_baro === 'number' ? a.alt_baro * FEET : ground ? 0 : null;
    const rate = typeof a.baro_rate === 'number' ? a.baro_rate : typeof a.geom_rate === 'number' ? a.geom_rate : null;
    states.push([
      a.hex.toLowerCase(),
      typeof a.flight === 'string' && a.flight.trim() ? a.flight.trim() : null,
      '',
      Math.round(now - (a.seen_pos ?? 0)),
      Math.round(now - (a.seen ?? 0)),
      a.lon,
      a.lat,
      baro,
      ground,
      typeof a.gs === 'number' ? a.gs * KNOTS : null,
      typeof a.track === 'number' ? a.track : null,
      rate === null ? null : rate * FEET_PER_MINUTE,
      null,
      typeof a.alt_geom === 'number' ? a.alt_geom * FEET : null,
      a.squawk ?? null,
      false,
      0,
      CATEGORY[a.category] ?? 0,
    ]);
  }
  return { time: Math.round(now), states };
}

/** Each source: asks, and gives back the answer as text in the OpenSky Network's shape, or throws. */
const SOURCES = {
  async opensky(env) {
    const auth = await bearer(env);
    const res = await fetch(`${OPENSKY_STATES}?lamin=${BOX.lamin}&lomin=${BOX.lomin}&lamax=${BOX.lamax}&lomax=${BOX.lomax}&extended=1`, { headers: auth ? { authorization: `Bearer ${auth}` } : {}, signal: AbortSignal.timeout(PATIENCE) });
    if (!res.ok) throw new Error(`opensky ${res.status}`);
    const body = await res.json();
    if (!body || typeof body.time !== 'number') throw new Error('opensky: not an answer');
    return JSON.stringify(body);
  },
  async adsblol() {
    const res = await fetch(`https://api.adsb.lol/v2/point/${CIRCLE.lat}/${CIRCLE.lon}/${CIRCLE.nm}`, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(PATIENCE) });
    if (!res.ok) throw new Error(`adsb.lol ${res.status}`);
    const body = await res.json();
    if (!body || !Array.isArray(body.ac)) throw new Error('adsb.lol: not an answer');
    return JSON.stringify(statesFromReadsb(body));
  },
  async adsbfi() {
    const res = await fetch(`https://opendata.adsb.fi/api/v3/lat/${CIRCLE.lat}/lon/${CIRCLE.lon}/dist/${CIRCLE.nm}`, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(PATIENCE) });
    if (!res.ok) throw new Error(`adsb.fi ${res.status}`);
    const body = await res.json();
    if (!body || !Array.isArray(body.ac)) throw new Error('adsb.fi: not an answer');
    return JSON.stringify(statesFromReadsb(body));
  },
};
/** The name each source is known by on the page (src/air/opensky.ts has the same list). */
const SOURCE_NAME = { opensky: 'opensky', adsblol: 'adsb.lol', adsbfi: 'adsb.fi' };

/** The one place that asks. Every request for aircraft, from anywhere, comes to this one object. */
export class Sky {
  constructor(state, env) {
    this.env = env;
    this.snap = null; // { body, source, at }
    this.asked = 0;
    this.pending = null;
    this.resting = {}; // source → when it may be tried again
    this.last = '';
  }

  async refresh() {
    this.asked = Date.now();
    const wanted = (this.env.SOURCES ?? 'opensky,adsblol').split(',').map((s) => s.trim()).filter((s) => SOURCES[s]);
    const errors = [];
    for (const name of wanted) {
      if ((this.resting[name] ?? 0) > Date.now()) continue;
      try {
        const body = await SOURCES[name](this.env);
        this.snap = { body, source: SOURCE_NAME[name], at: Date.now() };
        this.last = '';
        return;
      } catch (e) {
        this.resting[name] = Date.now() + REST * 1000;
        errors.push(String(e?.message ?? e));
      }
    }
    // (If every source is resting, they are all tried again when the first one's rest is over.)
    if (errors.length) this.last = errors.join('; ');
  }

  async fetch() {
    if (Date.now() - this.asked > KEEP * 1000 && !this.pending) this.pending = this.refresh().finally(() => (this.pending = null));
    // Whoever comes while there is nothing to give waits for the answer; after that everyone is given
    // the latest one at once, while a newer one is fetched behind them.
    if ((!this.snap || Date.now() - this.snap.at > 60_000) && this.pending) await this.pending;
    const s = this.snap;
    if (!s || Date.now() - s.at > 60_000) return new Response(JSON.stringify({ error: 'No source of aircraft answered.', detail: this.last }), { status: 502, headers: { 'content-type': 'application/json' } });
    return new Response(s.body, { headers: { 'content-type': 'application/json', 'x-air-source': s.source, 'x-air-age': String(Math.round((Date.now() - s.at) / 1000)) } });
  }
}

function cors(request, env) {
  const origin = request.headers.get('origin') ?? '';
  const allowed = (env.ALLOWED_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  const allow = allowed.length === 0 ? '*' : allowed.includes(origin) ? origin : null;
  return allow ? { 'access-control-allow-origin': allow, vary: 'origin', 'access-control-expose-headers': 'X-Air-Source, X-Air-Age' } : null;
}

export default {
  async fetch(request, env, ctx) {
    const headers = cors(request, env);
    if (!headers) return new Response('This relay serves another site.', { status: 403 });
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...headers, 'access-control-allow-methods': 'GET' } });
    if (request.method !== 'GET') return new Response('GET only', { status: 405, headers });

    const cache = caches.default;
    const key = new Request(new URL('/states', request.url).href);
    let answer = await cache.match(key);
    if (!answer) {
      const sky = await env.SKY.get(env.SKY.idFromName('las-vegas')).fetch('https://sky/');
      const passed = new Headers({ 'content-type': 'application/json', 'cache-control': `public, max-age=${EDGE}` });
      for (const h of ['x-air-source', 'x-air-age']) if (sky.headers.has(h)) passed.set(h, sky.headers.get(h));
      answer = new Response(sky.body, { status: sky.status, headers: passed });
      // Only good answers are kept: a failure should be asked about again.
      if (sky.ok) ctx.waitUntil(cache.put(key, answer.clone()));
    }
    const out = new Response(answer.body, answer);
    for (const [k, v] of Object.entries(headers)) out.headers.set(k, v);
    return out;
  },
};
