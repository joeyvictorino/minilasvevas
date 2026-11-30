// An optional relay for the live aircraft: a Cloudflare Worker that asks the OpenSky Network on the
// page's behalf. The exhibit works without it (README.md, "Live aircraft"). Use it when:
//
//   - a browser refuses to let the page ask opensky-network.org directly (cross-origin rules); or
//   - the exhibit runs all day on one screen, and 400 anonymous requests a day are not enough. With
//     an OpenSky account's API client the allowance is 4,000 a day (8,000 if you feed data to it).
//
// It does three things: passes the request on (for the Las Vegas box only, whatever it is asked);
// keeps each answer for ten seconds, so that any number of visitors cost one request; and answers
// with the header browsers want, for the sites you name.
//
// (One request for each of Cloudflare's locations, that is: each keeps its own copy. With visitors in
// one region that is one or two requests every ten seconds. With a crowd from all over the world at
// once it can be dozens, which the anonymous allowance will not cover for long: give the Worker an
// API client (step 3), and if that is still not enough raise KEEP to 20 or 30. The page draws well
// from a report every half minute.)
//
// To use it (nothing here is deployed for you):
//   1. npm create cloudflare@latest, choose "Hello World" worker, and replace its src with this file.
//   2. In the Worker's settings set ALLOWED_ORIGINS to the address(es) of your exhibit, comma-separated,
//      e.g. "https://example.org". Leave it unset only while trying things out: it then answers anyone.
//   3. Optional, for the larger allowance: create an API client in your OpenSky account and store its
//      id and secret as the secrets OPENSKY_CLIENT_ID and OPENSKY_CLIENT_SECRET (wrangler secret put …).
//   4. Build the site with VITE_AIR_URL set to the Worker's address:
//        VITE_AIR_URL=https://your-relay.example.workers.dev npm run build
//
// The OpenSky Network's data is for research and non-commercial use; keep to its terms of use:
// https://opensky-network.org/about/terms-of-use

const STATES = 'https://opensky-network.org/api/states/all';
const TOKEN = 'https://auth.opensky-network.org/auth/realms/opensky-network/protocol/openid-connect/token';
/** The only box this relay will ask for: the Las Vegas Valley (the same numbers as src/air/opensky.ts). */
const BOX = { lamin: 35.68, lomin: -115.65, lamax: 36.48, lomax: -114.65 };
/** Seconds an answer is kept. Anonymous data is ten seconds apart anyway. */
const KEEP = 10;

let token = null; // { value, until }

async function bearer(env) {
  if (!env.OPENSKY_CLIENT_ID || !env.OPENSKY_CLIENT_SECRET) return null;
  if (token && token.until > Date.now() + 60_000) return token.value;
  const res = await fetch(TOKEN, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'client_credentials', client_id: env.OPENSKY_CLIENT_ID, client_secret: env.OPENSKY_CLIENT_SECRET }),
  });
  if (!res.ok) return null;
  const body = await res.json();
  token = { value: body.access_token, until: Date.now() + (body.expires_in ?? 1800) * 1000 };
  return token.value;
}

function cors(request, env) {
  const origin = request.headers.get('origin') ?? '';
  const allowed = (env.ALLOWED_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  const allow = allowed.length === 0 ? '*' : allowed.includes(origin) ? origin : null;
  return allow ? { 'access-control-allow-origin': allow, vary: 'origin', 'access-control-expose-headers': 'X-Rate-Limit-Remaining, X-Rate-Limit-Retry-After-Seconds' } : null;
}

export default {
  async fetch(request, env, ctx) {
    const headers = cors(request, env);
    if (!headers) return new Response('This relay serves another site.', { status: 403 });
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...headers, 'access-control-allow-methods': 'GET' } });
    if (request.method !== 'GET') return new Response('GET only', { status: 405, headers });

    const upstream = `${STATES}?lamin=${BOX.lamin}&lomin=${BOX.lomin}&lamax=${BOX.lamax}&lomax=${BOX.lomax}&extended=1`;
    const cache = caches.default;
    const key = new Request(upstream);
    let answer = await cache.match(key);
    if (!answer) {
      const auth = await bearer(env);
      const res = await fetch(upstream, { headers: auth ? { authorization: `Bearer ${auth}` } : {} });
      const passed = new Headers({ 'content-type': 'application/json', 'cache-control': `public, max-age=${KEEP}` });
      for (const h of ['X-Rate-Limit-Remaining', 'X-Rate-Limit-Retry-After-Seconds']) if (res.headers.has(h)) passed.set(h, res.headers.get(h));
      answer = new Response(res.body, { status: res.status, headers: passed });
      // Only good answers are kept: a refusal should be asked again when its time is up.
      if (res.ok) ctx.waitUntil(cache.put(key, answer.clone()));
    }
    const out = new Response(answer.body, answer);
    for (const [k, v] of Object.entries(headers)) out.headers.set(k, v);
    return out;
  },
};
